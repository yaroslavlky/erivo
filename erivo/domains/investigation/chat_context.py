from datetime import UTC, datetime
from typing import Any

from sqlalchemy.ext.asyncio import AsyncSession

from erivo.domains.investigation.chat_repository import ChatRepository


async def chat_context(
    session: AsyncSession, project_id: int, issue_id: int | None
) -> dict[str, Any]:
    """Project counters and issue flags only. Never include event strings or identifiers."""
    repo = ChatRepository(session, project_id, datetime.now(UTC))
    context: dict[str, Any] = {
        **await repo.errors(),
        **await repo.telemetry(),
        "latest_unresolved": await repo.latest_unresolved(issue_id),
    }
    if issue_id is not None and (selected := await repo.selected_issue(issue_id)):
        context["selected_issue"] = {**selected, **await repo.errors(issue_id)}
    return context
