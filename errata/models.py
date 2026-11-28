"""Регистрация всех ORM-моделей в метаданных Alembic."""

from errata.core.db import Base
from errata.domains.alerts.models import (
    AlertDelivery,
    AlertRule,
    NotificationOutbox,
)
from errata.domains.dashboard.models import Dashboard
from errata.domains.events.models import Attachment, Event, EventReceipt
from errata.domains.identity.models import ApiToken, User
from errata.domains.issues.models import (
    Issue,
    IssueComment,
    IssueFingerprint,
    IssueStatBucket,
    IssueTagValue,
    IssueView,
)
from errata.domains.organizations.models import (
    Invitation,
    Membership,
    Organization,
    Team,
    TeamMember,
)
from errata.domains.outcomes.models import Outcome
from errata.domains.projects.models import OwnershipRule, Project, ProjectKey, ProjectTeam
from errata.domains.releases.models import (
    ArtifactBundle,
    DebugFile,
    FileBlob,
    Release,
    ReleaseFile,
    ReleaseProject,
)
from errata.domains.telemetry.models import (
    CheckIn,
    LogRecord,
    MetricPoint,
    ProfileRecord,
    ReplaySegment,
    Session,
    Transaction,
    UptimeMonitor,
    UserReport,
)

metadata = Base.metadata

__all__ = [
    "AlertDelivery",
    "AlertRule",
    "ApiToken",
    "ArtifactBundle",
    "Attachment",
    "CheckIn",
    "Dashboard",
    "DebugFile",
    "Event",
    "EventReceipt",
    "FileBlob",
    "Invitation",
    "Issue",
    "IssueComment",
    "IssueFingerprint",
    "IssueStatBucket",
    "IssueTagValue",
    "IssueView",
    "LogRecord",
    "Membership",
    "MetricPoint",
    "NotificationOutbox",
    "Organization",
    "Outcome",
    "OwnershipRule",
    "ProfileRecord",
    "Project",
    "ProjectKey",
    "ProjectTeam",
    "Release",
    "ReleaseFile",
    "ReleaseProject",
    "ReplaySegment",
    "Session",
    "Team",
    "TeamMember",
    "Transaction",
    "UptimeMonitor",
    "User",
    "UserReport",
]
