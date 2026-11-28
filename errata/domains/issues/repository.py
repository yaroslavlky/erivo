"""Запросы issues, поиска, тегов и статистики."""

from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from typing import Any

from sqlalchemy import String, cast, delete, func, or_, select, tuple_, update
from sqlalchemy.ext.asyncio import AsyncSession

from errata.domains.issues.models import Issue, IssueComment, IssueStatBucket, IssueTagValue
from errata.domains.issues.search import Term, compile_terms
from errata.domains.projects.models import Project


@dataclass(frozen=True, slots=True)
class IssueWithProject:
    issue: Issue
    project_slug: str
    project_name: str
    organization_id: int


@dataclass(frozen=True, slots=True)
class IssueSearchResult:
    items: list[IssueWithProject]
    stats: dict[int, list[tuple[datetime, int]]]
    has_extra: bool
    reverse: bool


class IssueRepository:
    def __init__(self, session: AsyncSession) -> None:
        self._session = session

    async def find(self, issue_id: int) -> IssueWithProject | None:
        statement = (
            select(Issue, Project.slug, Project.name, Project.organization_id)
            .join(Project, Project.id == Issue.project_id)
            .where(Issue.id == issue_id)
        )
        row = (await self._session.execute(statement)).first()
        if row is None:
            return None
        issue = row[0]
        slug = row[1]
        name = row[2]
        organization_id = row[3]
        return IssueWithProject(issue, slug, name, organization_id)

    async def search(
        self,
        user_id: int,
        organization_id: int,
        *,
        query: str,
        projects: list[str] | None,
        environments: list[str] | None,
        period: str | None,
        sort: str,
        limit: int,
        cursor: str | None,
    ) -> IssueSearchResult:
        terms = list(parse_query(query))
        sort_columns = {
            "date": Issue.last_seen,
            "new": Issue.first_seen,
            "freq": Issue.times_seen,
            "user": Issue.user_count,
        }
        sort_column = sort_columns.get(sort, Issue.last_seen)
        statement = (
            select(Issue, Project.slug, Project.name, Project.organization_id)
            .join(Project, Project.id == Issue.project_id)
            .where(
                Project.organization_id == organization_id,
                compile_terms(tuple(terms), user_id),
            )
        )

        if projects and "-1" not in projects:
            statement = statement.where(
                or_(
                    cast(Project.id, String).in_(projects),
                    Project.slug.in_(projects),
                )
            )
        if environments:
            statement = statement.where(
                or_(
                    *(
                        compile_terms((Term("environment", value),), user_id)
                        for value in environments
                    )
                )
            )
        if period:
            statement = statement.where(
                Issue.last_seen >= datetime.now(UTC) - timedelta(seconds=parse_period(period))
            )

        reverse = False
        if cursor:
            decoded = decode_cursor(cursor, sort_column.name)
            reverse = decoded.previous
            pair = tuple_(sort_column, Issue.id)
            marker = tuple_(decoded.value, decoded.identifier)
            statement = statement.where(pair > marker if reverse else pair < marker)

        statement = statement.order_by(
            sort_column.asc() if reverse else sort_column.desc(),
            Issue.id.asc() if reverse else Issue.id.desc(),
        ).limit(limit + 1)

        rows = (await self._session.execute(statement)).all()
        items = [IssueWithProject(row[0], row[1], row[2], row[3]) for row in rows]
        has_extra = len(items) > limit
        items = items[:limit]
        if reverse:
            items.reverse()

        stats = await self.stats_for_issues([item.issue.id for item in items])
        return IssueSearchResult(items, stats, has_extra, reverse)

    async def stats_for_issues(
        self,
        issue_ids: list[int],
    ) -> dict[int, list[tuple[datetime, int]]]:
        if not issue_ids:
            return {}
        since = datetime.now(UTC) - timedelta(hours=24)
        statement = (
            select(
                IssueStatBucket.issue_id,
                IssueStatBucket.bucket,
                IssueStatBucket.count,
            )
            .where(
                IssueStatBucket.issue_id.in_(issue_ids),
                IssueStatBucket.bucket >= since,
            )
            .order_by(IssueStatBucket.bucket)
        )
        rows = (await self._session.execute(statement)).all()
        result: dict[int, list[tuple[datetime, int]]] = {}
        for row in rows:
            issue_id, bucket, count = row[0], row[1], row[2]
            result.setdefault(issue_id, []).append((bucket, count))
        return result

    async def update(
        self,
        issue_id: int,
        *,
        status: str | None,
        assignee_id: int | None,
        set_assignee: bool,
    ) -> None:
        values: dict[str, Any] = {}
        if status is not None:
            values["status"] = status
        if set_assignee:
            values["assigned_to_user_id"] = assignee_id
        if not values:
            return
        await self._session.execute(update(Issue).where(Issue.id == issue_id).values(**values))

    async def delete_many(self, issue_ids: list[int]) -> None:
        if not issue_ids:
            return
        await self._session.execute(delete(Issue).where(Issue.id.in_(issue_ids)))

    async def set_user_count(self, issue_id: int, count: int) -> None:
        await self._session.execute(
            update(Issue).where(Issue.id == issue_id).values(user_count=count)
        )

    async def comments(self, issue_id: int) -> list[tuple[IssueComment, str | None]]:
        from errata.domains.identity.models import User

        statement = (
            select(IssueComment, User.email)
            .outerjoin(User, User.id == IssueComment.user_id)
            .where(IssueComment.issue_id == issue_id)
            .order_by(IssueComment.created_at.asc())
        )
        rows = (await self._session.execute(statement)).all()
        return [(row[0], row[1]) for row in rows]

    async def add_comment(self, issue_id: int, user_id: int, body: str) -> IssueComment:
        comment = IssueComment(issue_id=issue_id, user_id=user_id, body=body)
        self._session.add(comment)
        await self._session.flush()
        return comment

    async def delete_comment(self, issue_id: int, comment_id: int) -> bool:
        from sqlalchemy import delete

        deleted = await self._session.scalar(
            delete(IssueComment)
            .where(
                IssueComment.id == comment_id,
                IssueComment.issue_id == issue_id,
            )
            .returning(IssueComment.id)
        )
        return deleted is not None

    async def member_exists(self, organization_id: int, user_id: int) -> bool:
        from errata.domains.organizations.models import Membership

        statement = select(Membership.user_id).where(
            Membership.organization_id == organization_id,
            Membership.user_id == user_id,
        )
        return await self._session.scalar(statement) is not None

    async def tag_summary(self, issue_id: int) -> list[tuple[str, int, int]]:
        statement = (
            select(
                IssueTagValue.key,
                func.count(IssueTagValue.value),
                func.sum(IssueTagValue.count),
            )
            .where(IssueTagValue.issue_id == issue_id)
            .group_by(IssueTagValue.key)
            .order_by(IssueTagValue.key)
        )
        rows = (await self._session.execute(statement)).all()
        return [(row[0], int(row[1]), int(row[2])) for row in rows]

    async def tag_values(self, issue_id: int, key: str) -> list[IssueTagValue]:
        statement = (
            select(IssueTagValue)
            .where(IssueTagValue.issue_id == issue_id, IssueTagValue.key == key)
            .order_by(IssueTagValue.count.desc(), IssueTagValue.value)
        )
        return list((await self._session.scalars(statement)).all())

    async def stats(self, issue_id: int) -> list[IssueStatBucket]:
        statement = (
            select(IssueStatBucket)
            .where(IssueStatBucket.issue_id == issue_id)
            .order_by(IssueStatBucket.bucket)
        )
        return list((await self._session.scalars(statement)).all())


def parse_query(query: str) -> tuple[Term, ...]:
    from errata.domains.issues.search import parse

    return parse(query)


def parse_period(value: str) -> int:
    from errata.api.errors import DomainError

    try:
        number = int(value[:-1])
        unit = value[-1]
        seconds = number * {"h": 3600, "d": 86400, "m": 60, "w": 604800}[unit]
        if not 0 < seconds <= 366 * 86400:
            raise ValueError
    except (ValueError, KeyError):
        raise DomainError(400, "invalid_period", "Invalid statsPeriod") from None
    return seconds


def decode_cursor(cursor: str, column_name: str) -> Any:
    from errata.api.pagination import decode

    if column_name in ("first_seen", "last_seen"):
        return decode(cursor, datetime.fromisoformat)
    return decode(cursor, int)
