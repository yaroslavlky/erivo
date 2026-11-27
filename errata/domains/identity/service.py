"""Пароли, сессии и API-токены."""

import asyncio
import hashlib
import secrets
from datetime import UTC, datetime, timedelta

from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerificationError
from redis.asyncio import Redis

from errata.api.errors import DomainError
from errata.core.db import Database
from errata.core.settings import Settings
from errata.domains.identity.entities import AuthenticatedUser, IssuedToken
from errata.domains.identity.models import ApiToken, User
from errata.domains.identity.repository import IdentityRepository


def digest(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


class IdentityService:
    def __init__(self, database: Database, redis: Redis, settings: Settings) -> None:
        self._database = database
        self._redis = redis
        self._settings = settings
        self._passwords = PasswordHasher()

    async def create_user(
        self,
        email: str,
        password: str,
        *,
        is_superuser: bool = False,
    ) -> User:
        password_hash = await asyncio.to_thread(self._passwords.hash, password)
        async with self._database.transaction() as session:
            return await IdentityRepository(session).create_user(
                email.strip().lower(),
                password_hash,
                is_superuser=is_superuser,
            )

    async def issue_token(
        self,
        user_id: int,
        name: str,
        scopes: list[str],
        expires_at: datetime | None = None,
    ) -> IssuedToken:
        token = secrets.token_urlsafe(32)
        async with self._database.transaction() as session:
            row = await IdentityRepository(session).create_token(
                user_id=user_id,
                name=name,
                token_hash=digest(token),
                scopes=scopes,
                expires_at=expires_at,
            )
        return IssuedToken(id=row.id, name=row.name, scopes=row.scopes, token=token)

    async def login(self, email: str, password: str, ip: str) -> IssuedToken:
        await self._check_login_rate(ip)
        async with self._database.session() as session:
            user = await IdentityRepository(session).find_active_user_by_email(
                email.strip().lower()
            )
        if user is None or not await self._verify_password(user, password):
            raise DomainError(401, "invalid_credentials", "Invalid credentials")

        expires_at = datetime.now(UTC) + timedelta(seconds=self._settings.SESSION_TTL_SECONDS)
        return await self.issue_token(user.id, "session", ["*"], expires_at)

    async def authenticate(self, token: str) -> AuthenticatedUser:
        async with self._database.transaction() as session:
            repository = IdentityRepository(session)
            user = await repository.find_authenticated(digest(token))
            if user is None:
                raise DomainError(401, "unauthorized", "Invalid token")
            await repository.touch_token(user.token_id)
            return user

    async def logout(self, user: AuthenticatedUser) -> None:
        async with self._database.transaction() as session:
            await IdentityRepository(session).delete_token(user.token_id)

    async def list_tokens(self, user: AuthenticatedUser) -> list[ApiToken]:
        async with self._database.session() as session:
            return await IdentityRepository(session).list_tokens(user.id)

    async def revoke_token(self, user: AuthenticatedUser, token_id: int) -> None:
        async with self._database.transaction() as session:
            await IdentityRepository(session).delete_token(token_id, user.id)

    async def _verify_password(self, user: User, password: str) -> bool:
        try:
            return await asyncio.to_thread(
                self._passwords.verify,
                user.password_hash,
                password,
            )
        except (VerificationError, InvalidHashError):
            return False

    async def _check_login_rate(self, ip: str) -> None:
        key = f"login:{digest(ip)}"
        script = (
            "local n=redis.call('INCR',KEYS[1]); "
            "if n==1 then redis.call('EXPIRE',KEYS[1],60) end; "
            "return n"
        )
        attempts = int(await self._redis.eval(script, 1, key))
        if attempts > 15:
            raise DomainError(429, "rate_limited", "Too many login attempts")
