"""ORM-модели релизов и artifact bundle."""

from datetime import datetime
from typing import Any

from sqlalchemy import (
    BigInteger,
    DateTime,
    ForeignKey,
    ForeignKeyConstraint,
    Index,
    Text,
    UniqueConstraint,
    func,
    text,
)
from sqlalchemy.orm import Mapped, mapped_column

from errata.core.db import Base
from errata.core.types import bigint_pk_type, json_type


class Release(Base):
    __tablename__ = "releases"
    __table_args__ = (UniqueConstraint("organization_id", "version"),)

    id: Mapped[int] = mapped_column(bigint_pk_type(), primary_key=True)
    organization_id: Mapped[int] = mapped_column(
        BigInteger,
        ForeignKey("organizations.id", ondelete="CASCADE"),
    )
    version: Mapped[str] = mapped_column(Text)
    date_created: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        server_default=func.now(),
    )
    date_released: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    ref: Mapped[str | None] = mapped_column(Text)


class ReleaseProject(Base):
    __tablename__ = "release_projects"

    release_id: Mapped[int] = mapped_column(
        BigInteger,
        ForeignKey("releases.id", ondelete="CASCADE"),
        primary_key=True,
    )
    project_id: Mapped[int] = mapped_column(
        BigInteger,
        ForeignKey("projects.id", ondelete="CASCADE"),
        primary_key=True,
    )


class FileBlob(Base):
    __tablename__ = "file_blobs"

    organization_id: Mapped[int] = mapped_column(
        BigInteger,
        ForeignKey("organizations.id", ondelete="CASCADE"),
        primary_key=True,
    )
    sha1: Mapped[str] = mapped_column(Text, primary_key=True)
    size: Mapped[int] = mapped_column(BigInteger)
    storage_key: Mapped[str] = mapped_column(Text)


class ReleaseFile(Base):
    __tablename__ = "release_files"
    __table_args__ = (
        ForeignKeyConstraint(
            ["organization_id", "sha1"],
            ["file_blobs.organization_id", "file_blobs.sha1"],
        ),
        UniqueConstraint(
            "organization_id",
            "release_id",
            "debug_id",
            "name",
            "dist",
            postgresql_nulls_not_distinct=True,
        ),
        Index("release_files_debug", "organization_id", "debug_id"),
    )

    id: Mapped[int] = mapped_column(bigint_pk_type(), primary_key=True)
    organization_id: Mapped[int] = mapped_column(
        BigInteger,
        ForeignKey("organizations.id", ondelete="CASCADE"),
    )
    release_id: Mapped[int | None] = mapped_column(
        BigInteger,
        ForeignKey("releases.id", ondelete="CASCADE"),
    )
    debug_id: Mapped[str | None] = mapped_column(Text)
    name: Mapped[str] = mapped_column(Text)
    dist: Mapped[str] = mapped_column(Text, default="", server_default=text("''"))
    sha1: Mapped[str] = mapped_column(Text)
    headers: Mapped[dict[str, Any]] = mapped_column(
        json_type(),
        default=dict,
        server_default=text("'{}'"),
    )


class DebugFile(Base):
    __tablename__ = "debug_files"
    __table_args__ = (
        UniqueConstraint("project_id", "debug_id", "arch"),
        Index("debug_files_project", "project_id", "debug_id"),
    )

    id: Mapped[int] = mapped_column(bigint_pk_type(), primary_key=True)
    project_id: Mapped[int] = mapped_column(
        BigInteger,
        ForeignKey("projects.id", ondelete="CASCADE"),
    )
    debug_id: Mapped[str] = mapped_column(Text)
    arch: Mapped[str] = mapped_column(Text)
    file_format: Mapped[str] = mapped_column(Text)
    storage_key: Mapped[str] = mapped_column(Text)
    size: Mapped[int] = mapped_column(BigInteger)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        server_default=func.now(),
    )


class ArtifactBundle(Base):
    __tablename__ = "artifact_bundles"

    organization_id: Mapped[int] = mapped_column(
        BigInteger,
        ForeignKey("organizations.id", ondelete="CASCADE"),
        primary_key=True,
    )
    checksum: Mapped[str] = mapped_column(Text, primary_key=True)
    state: Mapped[str] = mapped_column(Text)
