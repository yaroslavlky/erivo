"""Схемы сводного дашборда."""

from typing import Literal

from pydantic import BaseModel, ConfigDict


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


class WidgetIn(BaseModel):
    type: Literal[
        "issues",
        "events",
        "transactions",
        "p50",
        "p95",
        "p99",
        "logs",
        "outcomes",
        "metric",
    ]
    title: str
    project_slug: str | None = None
    metric_name: str | None = None


class DashboardIn(BaseModel):
    name: str
    widgets: list[WidgetIn]
    shared: bool = False


class DashboardConfigOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str
    widgets: list[dict[str, object]]
    shared: bool
    user_id: int
