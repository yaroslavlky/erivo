"""Схемы HTTP-слоя организаций."""

from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field


class OrganizationCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: str = Field(min_length=1, max_length=100)
    slug: str = Field(pattern=r"^[a-z0-9][a-z0-9-]{0,62}$")


class OrganizationUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: str | None = None
    settings: dict[str, Any] | None = None


class InvitationCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    email: str = Field(min_length=3, max_length=254)
    role: Literal["manager", "member"] = "member"


class InvitationAccept(BaseModel):
    token: str


class MemberUpdate(BaseModel):
    role: Literal["manager", "member"]


class OrganizationSummary(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str
    slug: str


class OrganizationDetail(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str
    slug: str
    settings: dict[str, Any]
    role: str | None = None


class MemberOut(BaseModel):
    id: int
    email: str
    role: str


class MembershipOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    organization_id: int
    user_id: int
    role: str


class InvitationOut(BaseModel):
    id: int
    email: str
    role: str
    token: str
