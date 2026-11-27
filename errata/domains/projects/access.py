"""Проверка доступа к проекту внутри транзакции."""

from sqlalchemy.ext.asyncio import AsyncSession

from errata.api.errors import not_found
from errata.domains.identity.entities import AuthenticatedUser
from errata.domains.organizations.access import OrganizationAccess
from errata.domains.projects.models import Project
from errata.domains.projects.repository import ProjectRepository


class ProjectAccess:
    def __init__(self, session: AsyncSession) -> None:
        self._organizations = OrganizationAccess(session)
        self._projects = ProjectRepository(session)

    async def require(
        self,
        user: AuthenticatedUser,
        organization_ref: str,
        project_ref: str,
        *,
        write: bool = False,
    ) -> Project:
        organization = await self._organizations.require(
            user,
            organization_ref,
            write=write,
        )
        project = await self._projects.find_by_ref(
            organization.organization.id,
            project_ref,
        )
        if project is None:
            raise not_found()
        return project
