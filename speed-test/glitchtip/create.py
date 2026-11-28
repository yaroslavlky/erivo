from django.contrib.auth import get_user_model
from apps.organizations_ext.models import Organization, OrganizationUserRole
from apps.projects.models import Project, ProjectKey
from apps.api_tokens.models import APIToken

User = get_user_model()
email = "bench@glitchtip.local"
user, _ = User.objects.get_or_create(email=email, defaults={"name": "Bench"})
user.set_password("bench-password")
user.is_active = True
user.save()
org, _ = Organization.objects.get_or_create(slug="bench", defaults={"name": "Bench Org"})
org.add_user(user, role=OrganizationUserRole.OWNER)
project, _ = Project.objects.get_or_create(
    organization=org,
    slug="bench",
    defaults={"name": "Bench Project", "platform": "python"},
)
key = ProjectKey.objects.filter(project=project).first() or ProjectKey.objects.create(
    project=project
)
token = APIToken.objects.filter(user=user, label="bench").first() or APIToken.objects.create(
    user=user, label="bench"
)
token.add_permissions(
    [
        "project:read",
        "project:write",
        "project:admin",
        "project:releases",
        "team:read",
        "team:write",
        "team:admin",
        "event:read",
        "event:write",
        "event:admin",
        "org:read",
        "org:write",
        "org:admin",
        "member:read",
        "member:write",
        "member:admin",
    ]
)
print(
    {
        "org": org.slug,
        "project": project.slug,
        "project_id": project.id,
        "key": str(key.public_key),
        "token": token.token,
    }
)
