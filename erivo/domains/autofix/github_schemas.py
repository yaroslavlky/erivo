from pydantic import BaseModel, ConfigDict, Field, SecretStr


class GitHubAuthorizeIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    repository: str = Field(pattern=r"^[A-Za-z0-9-]{1,39}/[A-Za-z0-9_-][A-Za-z0-9_.-]{0,99}$")


class GitHubAuthorizeOut(BaseModel):
    url: str


class GitHubConnectIn(BaseModel):
    model_config = ConfigDict(extra="forbid", hide_input_in_errors=True)
    state: SecretStr = Field(min_length=1, max_length=2048)
    code: SecretStr = Field(min_length=1, max_length=512)


class GitHubManifestIn(GitHubAuthorizeIn):
    origin: str = Field(max_length=512)
    organization: bool = Field(default=False, strict=True)


class GitHubManifestOut(GitHubAuthorizeOut):
    manifest: str
