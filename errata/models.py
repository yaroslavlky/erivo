"""Регистрация всех ORM-моделей в метаданных Alembic."""

from errata.core.db import Base as Base
from errata.domains.alerts.models import (
    AlertDelivery as AlertDelivery,
)
from errata.domains.alerts.models import (
    AlertRule as AlertRule,
)
from errata.domains.alerts.models import (
    NotificationOutbox as NotificationOutbox,
)
from errata.domains.events.models import (
    Attachment as Attachment,
)
from errata.domains.events.models import (
    Event as Event,
)
from errata.domains.events.models import (
    EventReceipt as EventReceipt,
)
from errata.domains.identity.models import ApiToken as ApiToken
from errata.domains.identity.models import User as User
from errata.domains.issues.models import (
    Issue as Issue,
)
from errata.domains.issues.models import (
    IssueFingerprint as IssueFingerprint,
)
from errata.domains.issues.models import (
    IssueStatBucket as IssueStatBucket,
)
from errata.domains.issues.models import (
    IssueTagValue as IssueTagValue,
)
from errata.domains.organizations.models import (
    Invitation as Invitation,
)
from errata.domains.organizations.models import (
    Membership as Membership,
)
from errata.domains.organizations.models import (
    Organization as Organization,
)
from errata.domains.organizations.models import (
    Team as Team,
)
from errata.domains.organizations.models import (
    TeamMember as TeamMember,
)
from errata.domains.outcomes.models import Outcome as Outcome
from errata.domains.projects.models import (
    Project as Project,
)
from errata.domains.projects.models import (
    ProjectKey as ProjectKey,
)
from errata.domains.projects.models import (
    ProjectTeam as ProjectTeam,
)
from errata.domains.releases.models import (
    ArtifactBundle as ArtifactBundle,
)
from errata.domains.releases.models import (
    FileBlob as FileBlob,
)
from errata.domains.releases.models import (
    Release as Release,
)
from errata.domains.releases.models import (
    ReleaseFile as ReleaseFile,
)
from errata.domains.releases.models import (
    ReleaseProject as ReleaseProject,
)

metadata = Base.metadata
