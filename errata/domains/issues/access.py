"""Проверка доступа к issue внутри транзакции."""

from sqlalchemy.ext.asyncio import AsyncSession

from errata.api.errors import not_found
from errata.domains.identity.entities import AuthenticatedUser
from errata.domains.issues.repository import IssueRepository, IssueWithProject
from errata.domains.organizations.access import OrganizationAccess


class IssueAccess:
    def __init__(self, session: AsyncSession) -> None:
        self._issues = IssueRepository(session)
        self._organizations = OrganizationAccess(session)

    async def require(
        self,
        user: AuthenticatedUser,
        issue_id: int,
        organization_ref: str | None = None,
        *,
        write: bool = False,
    ) -> IssueWithProject:
        issue = await self._issues.find(issue_id)
        if issue is None:
            raise not_found()

        reference = organization_ref or str(issue.organization_id)
        organization = await self._organizations.require(user, reference, write=write)
        if organization.organization.id != issue.organization_id:
            raise not_found()
        return issue
