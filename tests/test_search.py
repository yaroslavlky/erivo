import pytest
from sqlalchemy import select
from sqlalchemy.dialects import postgresql

from errata.api.errors import DomainError
from errata.domains.issues.models import Issue
from errata.domains.issues.search import Term, compile_terms, parse


def test_parse_quoted_and_negated():
    assert parse('is:unresolved !environment:"test lab" plain') == (
        Term("is", "unresolved"),
        Term("environment", "test lab", True),
        Term(None, "plain"),
    )


def test_invalid_quotes_raise():
    with pytest.raises(DomainError):
        parse('tag:"unfinished')


def test_sql_uses_bound_parameters():
    statement = select(Issue.id).where(
        compile_terms(parse('tag:"x OR 1=1" !has:release assigned:me'), 2)
    )
    compiled = statement.compile(dialect=postgresql.dialect())
    assert "x OR 1=1" not in str(compiled)
    assert "x OR 1=1" in compiled.params.values()
