"""Нативная символикация через Symbolic и SymCache."""

import asyncio
import io
import logging
from typing import Any, cast

import orjson
from cachetools import LRUCache
from prometheus_client import Counter
from symbolic.common import parse_addr
from symbolic.debuginfo import Archive, ObjectLookup
from symbolic.symcache import SymCache

from errata.api.errors import DomainError, not_found
from errata.core.db import Database
from errata.core.sql import insert_for
from errata.domains.events.storage import FileStorage
from errata.domains.identity.entities import AuthenticatedUser
from errata.domains.projects.access import ProjectAccess
from errata.domains.releases.models import DebugFile
from errata.domains.releases.repository import ReleaseRepository

logger = logging.getLogger(__name__)
ERRORS = Counter("errata_native_symbolication_errors_total", "Failed native symbolication")


class NativeSymbolicationService:
    def __init__(self, database: Database, storage: FileStorage) -> None:
        self._database = database
        self._storage = storage

    async def upload(
        self,
        user: AuthenticatedUser,
        organization_ref: str,
        project_ref: str,
        data: bytes,
    ) -> list[DebugFile]:
        async with self._database.transaction() as session:
            project = await ProjectAccess(session).require(
                user,
                organization_ref,
                project_ref,
                write=True,
            )
            try:
                built = await asyncio.to_thread(_build_symcaches, data)
            except Exception as exc:
                raise DomainError(400, "invalid_debug_file", str(exc)) from exc
            if not built:
                raise DomainError(400, "invalid_debug_file", "No debug objects found")
            files: list[DebugFile] = []
            for debug_id, arch, file_format, symcache in built:
                key = f"symcache/{project.id}/{debug_id}/{arch}"
                await self._storage.put(key, symcache)
                statement = (
                    insert_for(session, DebugFile)
                    .values(
                        project_id=project.id,
                        debug_id=debug_id,
                        arch=arch,
                        file_format=file_format,
                        storage_key=key,
                        size=len(symcache),
                    )
                    .on_conflict_do_update(
                        index_elements=[
                            DebugFile.project_id,
                            DebugFile.debug_id,
                            DebugFile.arch,
                        ],
                        set_={
                            "storage_key": key,
                            "size": len(symcache),
                            "file_format": file_format,
                        },
                    )
                    .returning(DebugFile)
                )
                files.append(cast(DebugFile, await session.scalar(statement)))
            return files

    async def list(
        self,
        user: AuthenticatedUser,
        organization_ref: str,
        project_ref: str,
    ) -> list[DebugFile]:
        async with self._database.session() as session:
            project = await ProjectAccess(session).require(
                user,
                organization_ref,
                project_ref,
            )
            return await ReleaseRepository(session).all_debug_files(project.id)

    async def delete(
        self,
        user: AuthenticatedUser,
        organization_ref: str,
        project_ref: str,
        file_id: int,
    ) -> None:
        async with self._database.transaction() as session:
            project = await ProjectAccess(session).require(
                user,
                organization_ref,
                project_ref,
                write=True,
            )
            file = await ReleaseRepository(session).find_debug_file(project.id, file_id)
            if file is None:
                raise not_found()
            await ReleaseRepository(session).delete_debug_file(file)


def _build_symcaches(data: bytes) -> list[tuple[str, str, str, bytes]]:
    archive = Archive.from_bytes(data)
    result: list[tuple[str, str, str, bytes]] = []
    for obj in archive.iter_objects():
        symcache = obj.make_symcache()
        buffer = io.BytesIO()
        symcache.dump_into(buffer)
        result.append((symcache.debug_id, symcache.arch, obj.file_format, buffer.getvalue()))
    return result


class NativeSymbolicator:
    def __init__(self, database: Database, storage: FileStorage) -> None:
        self._database = database
        self._storage = storage
        self._cache: LRUCache[tuple[str, str], SymCache] = LRUCache(maxsize=512)

    async def symbolicate(self, project_id: int, payload: bytes) -> bytes:
        try:
            data = cast("dict[str, Any]", orjson.loads(payload))
            frames = _native_frames(data)
            if not frames:
                return payload
            lookup = ObjectLookup((data.get("debug_meta") or {}).get("images") or [])
            debug_ids = [str(value) for value in lookup.iter_debug_ids() if value]
            async with self._database.session() as session:
                files = await ReleaseRepository(session).debug_files(project_id, debug_ids)
            by_debug = {(file.debug_id, file.arch): file for file in files}
            if not by_debug:
                return payload
            changed = await self._apply(frames, lookup, by_debug)
            return orjson.dumps(data) if changed else payload
        except Exception:
            ERRORS.inc()
            logger.exception("native_symbolication_failed")
            return payload

    async def _apply(
        self,
        frames: list[dict[str, Any]],
        lookup: ObjectLookup,
        by_debug: dict[tuple[str, str], DebugFile],
    ) -> bool:
        changed = False
        for frame in frames:
            obj = lookup.find_object(frame.get("instruction_addr"))
            if obj is None:
                continue
            key = (obj.debug_id, obj.arch or "")
            file = by_debug.get(key) or by_debug.get((obj.debug_id, ""))
            if file is None:
                continue
            symcache = await self._symcache(key, file)
            if symcache is None:
                continue
            address = (
                parse_addr(frame["instruction_addr"])
                - parse_addr(obj.addr)
                + parse_addr(obj.vmaddr or 0)
            )
            matches = symcache.lookup(address)
            if not matches:
                continue
            match = matches[0]
            frame["function"] = match.symbol
            if match.full_path:
                frame["filename"] = match.full_path
            if match.line:
                frame["lineno"] = match.line
            changed = True
        return changed

    async def _symcache(self, key: tuple[str, str], file: DebugFile) -> SymCache | None:
        cached = self._cache.get(key)
        if cached is not None:
            return cached
        raw = await self._storage.get(file.storage_key)
        cache = SymCache.from_bytes(raw)
        self._cache[key] = cache
        return cache


def _native_frames(data: dict[str, Any]) -> list[dict[str, Any]]:
    result: list[dict[str, Any]] = []
    for exception in (data.get("exception") or {}).get("values") or []:
        stacktrace = exception.get("stacktrace") or {}
        result.extend(
            frame for frame in stacktrace.get("frames") or [] if frame.get("instruction_addr")
        )
    return result
