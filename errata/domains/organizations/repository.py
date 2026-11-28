"""Запросы организаций, участников и приглашений."""

from datetime import UTC, datetime
from typing import Any

from sqlalchemy import String, cast, delete, literal, or_, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from errata.core.sql import insert_for
from errata.domains.identity.models import User
from errata.domains.organizations.models import Invitation, Membership, Organization


class OrganizationRepository:
    def __init__(self, session: AsyncSession) -> None:
        self._session = session

    async def list_for_user(
        self,
        user_id: int,
        *,
        is_superuser: bool,
    ) -> list[Organization]:
        statement = (
            select(Organization)
            .outerjoin(
                Membership,
                (Membership.organization_id == Organization.id) & (Membership.user_id == user_id),
            )
            .where(or_(literal(is_superuser), Membership.user_id.is_not(None)))
            .order_by(Organization.id)
        )
        return list((await self._session.scalars(statement)).all())

    async def find_by_ref(self, reference: str) -> Organization | None:
        statement = select(Organization).where(
            or_(
                Organization.slug == reference,
                cast(Organization.id, String) == reference,
            )
        )
        return await self._session.scalar(statement)

    async def find_membership(self, organization_id: int, user_id: int) -> Membership | None:
        statement = select(Membership).where(
            Membership.organization_id == organization_id,
            Membership.user_id == user_id,
        )
        return await self._session.scalar(statement)

    async def create(self, name: str, slug: str) -> Organization:
        organization = Organization(name=name, slug=slug)
        self._session.add(organization)
        await self._session.flush()
        return organization

    async def add_member(self, organization_id: int, user_id: int, role: str) -> None:
        statement = (
            insert_for(self._session, Membership)
            .values(organization_id=organization_id, user_id=user_id, role=role)
            .on_conflict_do_nothing()
        )
        await self._session.execute(statement)

    async def update(
        self,
        organization_id: int,
        *,
        name: str | None,
        settings: dict[str, Any] | None,
    ) -> Organization | None:
        values: dict[str, Any] = {}
        if name is not None:
            values["name"] = name
        if settings is not None:
            values["settings"] = settings
        if not values:
            return await self._session.get(Organization, organization_id)
        statement = (
            update(Organization)
            .where(Organization.id == organization_id)
            .values(**values)
            .returning(Organization)
        )
        return await self._session.scalar(statement)

    async def members(self, organization_id: int) -> list[tuple[User, str]]:
        statement = (
            select(User, Membership.role)
            .join(Membership, Membership.user_id == User.id)
            .where(Membership.organization_id == organization_id)
            .order_by(User.id)
        )
        rows = (await self._session.execute(statement)).all()
        return [(row[0], row[1]) for row in rows]

    async def upsert_invitation(
        self,
        organization_id: int,
        email: str,
        role: str,
        token_hash: str,
        expires_at: datetime,
    ) -> Invitation:
        statement = (
            insert_for(self._session, Invitation)
            .values(
                organization_id=organization_id,
                email=email,
                role=role,
                token_hash=token_hash,
                expires_at=expires_at,
            )
            .on_conflict_do_update(
                index_elements=[Invitation.organization_id, Invitation.email],
                set_={
                    "role": role,
                    "token_hash": token_hash,
                    "expires_at": expires_at,
                },
            )
            .returning(Invitation)
        )
        invitation = await self._session.scalar(statement)
        if invitation is None:
            raise RuntimeError("invitation was not created")
        return invitation

    async def accept_invitation(self, token_hash: str, email: str) -> Invitation | None:
        now = datetime.now(UTC)
        statement = (
            delete(Invitation)
            .where(
                Invitation.token_hash == token_hash,
                Invitation.email == email,
                Invitation.expires_at > now,
            )
            .returning(Invitation)
        )
        return await self._session.scalar(statement)

    async def update_member_role(
        self,
        organization_id: int,
        user_id: int,
        role: str,
    ) -> Membership | None:
        statement = (
            update(Membership)
            .where(
                Membership.organization_id == organization_id,
                Membership.user_id == user_id,
                Membership.role != "owner",
            )
            .values(role=role)
            .returning(Membership)
        )
        return await self._session.scalar(statement)

    async def delete_member(self, organization_id: int, user_id: int) -> None:
        statement = delete(Membership).where(
            Membership.organization_id == organization_id,
            Membership.user_id == user_id,
            Membership.role != "owner",
        )
        await self._session.execute(statement)
