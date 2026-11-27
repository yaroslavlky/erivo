"""Операции организаций и участников."""

import secrets
from datetime import UTC, datetime, timedelta
from typing import Any

from errata.api.errors import forbidden, not_found
from errata.core.db import Database
from errata.domains.identity.entities import AuthenticatedUser
from errata.domains.identity.models import User
from errata.domains.identity.service import digest
from errata.domains.organizations.access import OrganizationAccess, OrganizationAccessInfo
from errata.domains.organizations.models import Invitation, Membership, Organization
from errata.domains.organizations.repository import OrganizationRepository


class OrganizationService:
    def __init__(self, database: Database) -> None:
        self._database = database

    async def list_organizations(self, user: AuthenticatedUser) -> list[Organization]:
        async with self._database.session() as session:
            return await OrganizationRepository(session).list_for_user(
                user.id,
                is_superuser=user.is_superuser,
            )

    async def create(self, user: AuthenticatedUser, name: str, slug: str) -> Organization:
        async with self._database.transaction() as session:
            repository = OrganizationRepository(session)
            organization = await repository.create(name, slug)
            await repository.add_member(organization.id, user.id, "owner")
            return organization

    async def get(self, user: AuthenticatedUser, reference: str) -> OrganizationAccessInfo:
        async with self._database.session() as session:
            return await OrganizationAccess(session).require(user, reference)

    async def update(
        self,
        user: AuthenticatedUser,
        reference: str,
        *,
        name: str | None,
        settings: dict[str, Any] | None,
    ) -> Organization:
        async with self._database.transaction() as session:
            access = await OrganizationAccess(session).require(user, reference, write=True)
            organization = await OrganizationRepository(session).update(
                access.organization.id,
                name=name,
                settings=settings,
            )
            if organization is None:
                raise not_found()
            return organization

    async def members(self, user: AuthenticatedUser, reference: str) -> list[tuple[User, str]]:
        async with self._database.session() as session:
            access = await OrganizationAccess(session).require(user, reference)
            return await OrganizationRepository(session).members(access.organization.id)

    async def invite(
        self,
        user: AuthenticatedUser,
        reference: str,
        email: str,
        role: str,
    ) -> tuple[Invitation, str]:
        token = secrets.token_urlsafe(32)
        async with self._database.transaction() as session:
            access = await OrganizationAccess(session).require(user, reference, owner=True)
            invitation = await OrganizationRepository(session).upsert_invitation(
                organization_id=access.organization.id,
                email=email.lower(),
                role=role,
                token_hash=digest(token),
                expires_at=datetime.now(UTC) + timedelta(days=7),
            )
            return invitation, token

    async def accept_invitation(self, user: AuthenticatedUser, token: str) -> None:
        async with self._database.transaction() as session:
            repository = OrganizationRepository(session)
            invitation = await repository.accept_invitation(digest(token), user.email)
            if invitation is None:
                raise not_found()
            await repository.add_member(
                invitation.organization_id,
                user.id,
                invitation.role,
            )

    async def update_member(
        self,
        user: AuthenticatedUser,
        reference: str,
        member_id: int,
        role: str,
    ) -> Membership:
        async with self._database.transaction() as session:
            access = await OrganizationAccess(session).require(user, reference, owner=True)
            membership = await OrganizationRepository(session).update_member_role(
                access.organization.id,
                member_id,
                role,
            )
            if membership is None:
                raise forbidden()
            return membership

    async def delete_member(
        self,
        user: AuthenticatedUser,
        reference: str,
        member_id: int,
    ) -> None:
        async with self._database.transaction() as session:
            access = await OrganizationAccess(session).require(user, reference, owner=True)
            await OrganizationRepository(session).delete_member(
                access.organization.id,
                member_id,
            )
