"""Схемы сводного дашборда."""

from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field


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


class DashboardIngestionPoint(BaseModel):
    bucket: datetime
    count: int
    accepted: int


class DashboardIngestionSeries(BaseModel):
    interval_seconds: int
    points: list[DashboardIngestionPoint]


class DashboardOut(BaseModel):
    period: str
    issues: DashboardIssueCounts
    events: int
    transactions: DashboardTransactionStats
    logs: int
    outcomes: list[DashboardOutcomeOut]
    ingestion: DashboardIngestionSeries | None = None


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
        "issue_status",
        "latency",
        "error_rate",
        "formula",
    ]
    title: str
    project_slug: str | None = None
    metric_name: str | None = None
    metric_type: str | None = None
    metric_unit: str | None = None
    display: Literal["auto", "number", "line", "bars", "distribution", "donut"] = "auto"
    width: Literal["auto", "half", "full"] = "auto"
    formula: str | None = Field(default=None, max_length=256)
    number_format: Literal["decimal", "percent", "duration"] = "decimal"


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
