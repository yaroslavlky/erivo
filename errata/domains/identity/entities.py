"""Внутренние представления идентичности."""

from dataclasses import dataclass

from errata.api.errors import forbidden


@dataclass(frozen=True, slots=True)
class AuthenticatedUser:
    user_id: int
    email: str
    is_superuser: bool
    token_id: int
    scopes: list[str]

    @property
    def id(self) -> int:
        return self.user_id

    def require_scope(self, *scopes: str) -> None:
        if "*" in self.scopes or set(scopes).intersection(self.scopes):
            return
        raise forbidden()


@dataclass(frozen=True, slots=True)
class IssuedToken:
    id: int
    name: str
    scopes: list[str]
    token: str
