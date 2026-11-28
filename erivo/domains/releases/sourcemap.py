"""Декодер Source Map v3 без indexed sections."""

from bisect import bisect_right
from dataclasses import dataclass
from typing import Any, cast

import orjson

ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/"
DIGITS = {character: index for index, character in enumerate(ALPHABET)}


def vlq(segment: str) -> list[int]:
    values: list[int] = []
    value = 0
    shift = 0
    for character in segment:
        digit = DIGITS[character]
        value |= (digit & 31) << shift
        if digit & 32:
            shift += 5
            if shift > 50:
                raise ValueError("VLQ overflow")
        else:
            values.append(-(value >> 1) if value & 1 else value >> 1)
            value = 0
            shift = 0
    if shift:
        raise ValueError("truncated VLQ")
    return values


@dataclass(frozen=True, slots=True)
class Mapping:
    column: int
    source: int | None
    line: int = 0
    original_column: int = 0
    name: int | None = None


class SourceMap:
    def __init__(self, raw: bytes) -> None:
        data = cast("dict[str, Any]", orjson.loads(raw))
        if data["version"] != 3 or "sections" in data:
            raise ValueError("unsupported sourcemap")

        self.sources: list[str] = data["sources"]
        self.names: list[str] = data.get("names", [])
        self.contents: list[str] = data.get("sourcesContent") or []
        self.root: str = data.get("sourceRoot") or ""

        self.lines: list[list[Mapping]] = []
        self.columns: list[list[int]] = []
        source = 0
        line = 0
        column = 0
        name = 0

        for encoded_line in data["mappings"].split(";"):
            generated = 0
            mappings: list[Mapping] = []
            for part in filter(None, encoded_line.split(",")):
                values = vlq(part)
                generated += values[0]
                if len(values) == 1:
                    mappings.append(Mapping(generated, None))
                    continue
                if len(values) not in (4, 5):
                    raise ValueError("invalid mapping segment")
                source += values[1]
                line += values[2]
                column += values[3]
                if len(values) == 5:
                    name += values[4]
                mappings.append(
                    Mapping(
                        generated,
                        source,
                        line,
                        column,
                        name if len(values) == 5 else None,
                    )
                )
            self.lines.append(mappings)
            self.columns.append([mapping.column for mapping in mappings])

        self.size = len(raw) + sum(len(line) * 112 for line in self.lines)

    def lookup(self, line: int, column: int) -> dict[str, Any] | None:
        if not 1 <= line <= len(self.lines):
            return None
        index = bisect_right(self.columns[line - 1], max(0, column - 1)) - 1
        if index < 0:
            return None
        mapping = self.lines[line - 1][index]
        if mapping.source is None or not 0 <= mapping.source < len(self.sources):
            return None

        filename = self.sources[mapping.source]
        if self.root:
            filename = f"{self.root.rstrip('/')}/{filename}"
        result: dict[str, Any] = {
            "filename": filename,
            "lineno": mapping.line + 1,
            "colno": mapping.original_column + 1,
        }
        if mapping.name is not None and 0 <= mapping.name < len(self.names):
            result["function"] = self.names[mapping.name]
        if mapping.source < len(self.contents) and self.contents[mapping.source]:
            lines = self.contents[mapping.source].splitlines()
            if 0 <= mapping.line < len(lines):
                result.update(
                    context_line=lines[mapping.line],
                    pre_context=lines[max(0, mapping.line - 5) : mapping.line],
                    post_context=lines[mapping.line + 1 : mapping.line + 6],
                )
        return result
