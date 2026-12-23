from datetime import datetime
from typing import Literal
from uuid import UUID

from pydantic import AwareDatetime, BaseModel, ConfigDict, Field

Recommendation = Literal[
    "inspect_application_frames",
    "inspect_saved_event",
    "collect_stack_trace",
    "collect_event_sample",
    "compare_releases",
    "compare_environments",
    "verify_regression",
]
Trigger = Literal["manual", "auto"]
ProviderStatus = Literal["disabled", "completed", "unavailable"]


class FrameEvidence(BaseModel):
    filename: str | None
    function: str | None
    line: int | None
    in_app: bool


class EventEvidence(BaseModel):
    event_id: UUID
    timestamp: AwareDatetime
    frames: list[FrameEvidence]


class DeploymentEvidence(BaseModel):
    environment: str | None
    release: str | None


class InvestigationLinks(BaseModel):
    organization_id: int
    project_slug: str
    issue_id: int
    event_ids: list[UUID]
    releases: list[str]


class InvestigationReport(BaseModel):
    times_seen: int
    first_seen: AwareDatetime
    last_seen: AwareDatetime
    events: list[EventEvidence]
    deployments: list[DeploymentEvidence]
    last_regression_at: AwareDatetime | None
    multiple_sampled_releases: bool
    recommendations: list[Recommendation]
    links: InvestigationLinks
    provider_status: ProviderStatus = "disabled"
    provider_priorities: list[Recommendation] = Field(default_factory=list[Recommendation])


class InvestigationOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    issue_id: int
    trigger: Trigger
    status: Literal["running", "completed", "interrupted"]
    created_at: datetime
    finished_at: datetime | None
    report: InvestigationReport | None


class ChatMessage(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    role: Literal["user", "assistant"]
    content: str = Field(min_length=1, max_length=8000)


class ChatIn(BaseModel):
    model_config = ConfigDict(extra="forbid")

    issue_id: int | None = Field(default=None, gt=0, strict=True)
    messages: list[ChatMessage] = Field(min_length=1, max_length=9)


class ChatOut(BaseModel):
    answer: str = Field(min_length=1, max_length=8000)


class ChatStatus(BaseModel):
    enabled: bool
    provider: str | None = None
    model: str | None = None
