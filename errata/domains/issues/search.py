"""AST поиска и компиляция в SQLAlchemy Core."""

import shlex
from dataclasses import dataclass
from typing import Any

from sqlalchemy import ColumnElement, and_, exists, func, not_, or_, select
from sqlalchemy.orm import InstrumentedAttribute

from errata.api.errors import DomainError
from errata.domains.issues.models import Issue, IssueTagValue


@dataclass(frozen=True, slots=True)
class Term:
    key: str | None
    value: str
    negated: bool = False


def parse(query: str) -> tuple[Term, ...]:
    try:
        tokens = shlex.split(query)
    except ValueError as exc:
        raise DomainError(400, "invalid_query", str(exc)) from exc
    if len(tokens) > 50:
        raise DomainError(400, "invalid_query", "Too many terms")

    terms: list[Term] = []
    for token in tokens:
        negated = token.startswith("!")
        if negated:
            token = token[1:]
        key, separator, value = token.partition(":")
        terms.append(
            Term(
                key=key if separator else None,
                value=value if separator else key,
                negated=negated,
            )
        )
    return tuple(terms)


def match(
    column: InstrumentedAttribute[Any],
    value: str,
    *,
    contains: bool = False,
) -> ColumnElement[bool]:
    escaped = value.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_").replace("*", "%")
    if contains:
        escaped = f"%{escaped}%"
    if contains or "*" in value:
        return column.ilike(escaped, escape="\\")
    return column == value


def compile_terms(terms: tuple[Term, ...], user_id: int) -> ColumnElement[bool]:
    conditions: list[ColumnElement[bool]] = []
    fields: dict[str, InstrumentedAttribute[Any]] = {
        "is": Issue.status,
        "level": Issue.level,
        "platform": Issue.platform,
        "release": Issue.last_release,
    }

    for term in terms:
        key = term.key
        value = term.value

        if key is None:
            condition = or_(
                match(Issue.title, value, contains=True),
                match(Issue.culprit, value, contains=True),
            )
        elif key in fields:
            condition = match(fields[key], value)
        elif key == "assigned":
            condition = _assignee_condition(value, user_id)
        elif key == "has":
            condition = exists(
                select(1)
                .select_from(IssueTagValue)
                .where(
                    IssueTagValue.issue_id == Issue.id,
                    IssueTagValue.key == value,
                )
            )
        else:
            condition = exists(
                select(1)
                .select_from(IssueTagValue)
                .where(
                    IssueTagValue.issue_id == Issue.id,
                    IssueTagValue.key == key,
                    match(IssueTagValue.value, value),
                )
            )

        conditions.append(not_(func.coalesce(condition, False)) if term.negated else condition)

    return and_(True, *conditions)


def _assignee_condition(value: str, user_id: int) -> ColumnElement[bool]:
    if value == "me":
        return Issue.assigned_to_user_id == user_id
    if value == "none":
        return Issue.assigned_to_user_id.is_(None)
    if value.isdigit():
        return Issue.assigned_to_user_id == int(value)
    raise DomainError(400, "invalid_query", "Unknown assignee")
