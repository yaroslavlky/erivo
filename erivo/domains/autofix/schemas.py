from datetime import UTC, datetime
from typing import Annotated, Literal

from pydantic import AfterValidator, BaseModel, ConfigDict, Field, SecretStr, field_validator

from erivo.core.crypto import ENCRYPTED_PREFIX

AutoFixMode = Literal["disabled", "analyze", "suggest", "draft_pr"]
KeyProvider = Literal["openai", "anthropic", "openrouter", "compatible"]
AutoFixProvider = KeyProvider | Literal["chatgpt"]
Harness = Literal["native", "hermes"]
Verification = Literal["static", "runner", "ci"]


def _check_api_key(value: SecretStr) -> SecretStr:
    key = value.get_secret_value()
    if key.startswith(ENCRYPTED_PREFIX) or any(not 33 <= ord(ch) <= 126 for ch in key):
        raise ValueError("Invalid API key")
    return value


ApiKey = Annotated[SecretStr, Field(max_length=4096), AfterValidator(_check_api_key)]
MODEL_PATTERN = r"^[a-zA-Z0-9_./:+-]*$"


class ModelDiscoveryIn(BaseModel):
    model_config = ConfigDict(extra="forbid", hide_input_in_errors=True)

    provider: KeyProvider
    compatible_url: str | None = None
    api_key: ApiKey = Field(min_length=1, repr=False)


class _Settings(BaseModel):
    version: int = Field(ge=0, strict=True)
    mode: AutoFixMode
    chat_enabled: bool = Field(default=False, strict=True)
    provider: AutoFixProvider
    model: str = Field(max_length=200, pattern=MODEL_PATTERN)
    harness: Harness = "native"
    verification: Verification = "static"
    profile: str = Field(default="", max_length=100, pattern=r"^[a-zA-Z0-9_.-]*$")
    consent: bool = Field(strict=True)


class AutoFixSettingsIn(_Settings):
    model_config = ConfigDict(extra="forbid", hide_input_in_errors=True)

    compatible_url: str | None = None
    api_key: ApiKey | None = Field(default=None, repr=False)


class AutoFixSettingsOut(_Settings):
    has_api_key: bool
    profiles: list[str]
    github_bound: bool
    github_connectable: bool
    github_setup_available: bool
    github_app_registered: bool
    github_connected: bool
    github_install_url: str | None
    gateway_ready: bool
    compatible_url: str | None


class AutoFixRunOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    issue_id: int
    trigger: str
    attempt: int
    status: Literal["queued", "running", "succeeded", "failed", "cancelled"]
    reason: str | None
    summary: str | None
    pr_url: str | None
    patch: str | None = None
    base_sha: str | None = None
    harness: Harness | None = None
    model: str | None = None
    mode: AutoFixMode | None = None
    verification: Verification | None = None
    check_status: Literal["not_run", "passed", "failed", "pending_ci"] | None = None
    created_at: datetime
    finished_at: datetime | None

    @field_validator("created_at", "finished_at")
    @classmethod
    def utc(cls, value: datetime | None) -> datetime | None:
        if value is None:
            return None
        return value.replace(tzinfo=UTC) if value.tzinfo is None else value.astimezone(UTC)


class AutoFixHistoryOut(BaseModel):
    items: list[AutoFixRunOut]
    mode: AutoFixMode
    can_start: bool
