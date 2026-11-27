"""Запросы пользователей и API-токенов."""

from datetime import UTC, datetime, timedelta

from sqlalchemy import delete, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from errata.domains.identity.entities import AuthenticatedUser
from errata.domains.identity.models import ApiToken, User


class IdentityRepository:
    def __init__(self, session: AsyncSession) -> None:
        self._session = session

    async def find_active_user_by_email(self, email: str) -> User | None:
        statement = select(User).where(User.email == email, User.is_active.is_(True))
        return await self._session.scalar(statement)

    async def find_user_by_email(self, email: str) -> User | None:
        statement = select(User).where(User.email == email)
        return await self._session.scalar(statement)

    async def create_user(
        self,
        email: str,
        password_hash: str,
        *,
        is_superuser: bool,
    ) -> User:
        user = User(
            email=email,
            password_hash=password_hash,
            is_superuser=is_superuser,
        )
        self._session.add(user)
        await self._session.flush()
        return user

    async def create_token(
        self,
        user_id: int,
        name: str,
        token_hash: str,
        scopes: list[str],
        expires_at: datetime | None,
    ) -> ApiToken:
        token = ApiToken(
            user_id=user_id,
            name=name,
            token_hash=token_hash,
            scopes=scopes,
            expires_at=expires_at,
        )
        self._session.add(token)
        await self._session.flush()
        return token

    async def find_authenticated(self, token_hash: str) -> AuthenticatedUser | None:
        now = datetime.now(UTC)
        statement = (
            select(User, ApiToken)
            .join(ApiToken, ApiToken.user_id == User.id)
            .where(
                ApiToken.token_hash == token_hash,
                User.is_active.is_(True),
                (ApiToken.expires_at.is_(None)) | (ApiToken.expires_at > now),
            )
        )
        row = (await self._session.execute(statement)).first()
        if row is None:
            return None
        user = row[0]
        token = row[1]
        return AuthenticatedUser(
            user_id=user.id,
            email=user.email,
            is_superuser=user.is_superuser,
            token_id=token.id,
            scopes=token.scopes,
        )

    async def touch_token(self, token_id: int) -> None:
        now = datetime.now(UTC)
        stale_before = now - timedelta(minutes=1)
        statement = (
            update(ApiToken)
            .where(
                ApiToken.id == token_id,
                (ApiToken.last_used_at.is_(None)) | (ApiToken.last_used_at < stale_before),
            )
            .values(last_used_at=now)
        )
        await self._session.execute(statement)

    async def delete_token(self, token_id: int, user_id: int | None = None) -> None:
        statement = delete(ApiToken).where(ApiToken.id == token_id)
        if user_id is not None:
            statement = statement.where(ApiToken.user_id == user_id)
        await self._session.execute(statement)

    async def list_tokens(self, user_id: int) -> list[ApiToken]:
        statement = select(ApiToken).where(ApiToken.user_id == user_id).order_by(ApiToken.id)
        return list((await self._session.scalars(statement)).all())
