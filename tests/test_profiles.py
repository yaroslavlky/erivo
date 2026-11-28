"""Проверки выбора Lite/Pro и аналитического движка."""

import pytest
from pydantic import ValidationError

from errata.core.settings import Settings


def test_sqlite_sets_lite() -> None:
    settings = Settings(DATABASE_URL="sqlite+aiosqlite:///./data/errata.db", VALKEY_URL="")
    assert settings.lite is True


def test_postgres_is_not_lite() -> None:
    settings = Settings(DATABASE_URL="postgresql+asyncpg://errata:errata@localhost/errata")
    assert settings.lite is False


def test_duckdb_rejected_for_sqlite() -> None:
    with pytest.raises(ValidationError):
        Settings(
            DATABASE_URL="sqlite+aiosqlite:///./data/errata.db",
            VALKEY_URL="",
            ANALYTICS_ENGINE="duckdb",
        )


def test_duckdb_allowed_for_postgres() -> None:
    settings = Settings(
        DATABASE_URL="postgresql+asyncpg://errata:errata@localhost/errata",
        ANALYTICS_ENGINE="duckdb",
    )
    assert settings.ANALYTICS_ENGINE == "duckdb"
