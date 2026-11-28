"""Схемы сводного дашборда."""

from pydantic import BaseModel


class DashboardIssueCounts(BaseModel):
    unresolved: int
    resolved: int
    ignored: int


class DashboardTransactionStats(BaseModel):
    count: int
    p50_ms: int | None
    p95_ms: int | None
    p99_ms: int | None
    error_rate: float


class DashboardOutcomeOut(BaseModel):
    outcome: str
    count: int


class DashboardOut(BaseModel):
    period: str
    issues: DashboardIssueCounts
    events: int
    transactions: DashboardTransactionStats
    logs: int
    outcomes: list[DashboardOutcomeOut]
