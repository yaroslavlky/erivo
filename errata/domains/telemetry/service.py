"""Сервис чтения телеметрии."""

from uuid import UUID

from errata.core.db import Database
from errata.domains.identity.entities import AuthenticatedUser
from errata.domains.issues.access import IssueAccess
from errata.domains.organizations.access import OrganizationAccess
from errata.domains.projects.access import ProjectAccess
from errata.domains.telemetry.models import (
    CheckIn,
    LogRecord,
    Transaction,
    UserReport,
)
from errata.domains.telemetry.repository import TelemetryRepository


class TelemetryService:
    def __init__(self, database: Database) -> None:
        self._database = database

    async def transactions(
        self,
        user: AuthenticatedUser,
        organization_ref: str,
        project_ref: str,
        limit: int = 100,
    ) -> list[Transaction]:
        async with self._database.session() as session:
            project = await ProjectAccess(session).require(
                user,
                organization_ref,
                project_ref,
            )
            return await TelemetryRepository(session).transactions(project.id, limit)

    async def transaction(
        self,
        user: AuthenticatedUser,
        organization_ref: str,
        project_ref: str,
        transaction_id: UUID,
    ) -> Transaction | None:
        async with self._database.session() as session:
            project = await ProjectAccess(session).require(
                user,
                organization_ref,
                project_ref,
            )
            return await TelemetryRepository(session).transaction(project.id, transaction_id)

    async def logs(
        self,
        user: AuthenticatedUser,
        organization_ref: str,
        project_ref: str | None,
        level: str | None,
        limit: int = 100,
    ) -> list[LogRecord]:
        async with self._database.session() as session:
            repository = TelemetryRepository(session)
            if project_ref:
                project = await ProjectAccess(session).require(
                    user,
                    organization_ref,
                    project_ref,
                )
                return await repository.logs(project.id, limit, level)
            organization = await OrganizationAccess(session).require(
                user,
                organization_ref,
            )
            return await repository.logs_for_organization(
                organization.organization.id,
                limit,
                level,
            )

    async def check_ins(
        self,
        user: AuthenticatedUser,
        organization_ref: str,
        monitor_slug: str | None,
        limit: int = 100,
    ) -> list[CheckIn]:
        async with self._database.session() as session:
            organization = await OrganizationAccess(session).require(
                user,
                organization_ref,
            )
            return await TelemetryRepository(session).check_ins(
                organization.organization.id,
                limit,
                monitor_slug,
            )

    async def user_reports(
        self,
        user: AuthenticatedUser,
        issue_id: int,
        organization_ref: str | None,
        limit: int = 100,
    ) -> list[UserReport]:
        async with self._database.session() as session:
            await IssueAccess(session).require(user, issue_id, organization_ref)
            return await TelemetryRepository(session).user_reports_for_issue(
                issue_id,
                limit,
            )
