"""Порт записи outcomes без зависимости ingest от SQL."""

from typing import Protocol


class OutcomeSink(Protocol):
    def add(
        self,
        project_id: int,
        category: str,
        outcome: str,
        reason: str,
        count: int = 1,
    ) -> None: ...
