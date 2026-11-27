import pytest
from errata.domains.issues.search import parse,compile_terms,Term
from errata.api.errors import DomainError
from sqlalchemy import select
from sqlalchemy.dialects import postgresql
from errata.domains.issues.search import I

def test_parse_quoted_and_negated():
    assert parse('is:unresolved !environment:"test lab" plain')==(Term('is','unresolved'),Term('environment','test lab',True),Term(None,'plain'))
def test_invalid_quotes_raise():
    with pytest.raises(DomainError): parse('tag:"unfinished')
def test_sql_uses_bound_parameters():
    statement=select(I.c.id).where(compile_terms(parse('tag:"x OR 1=1" !has:release assigned:me'),2))
    compiled=statement.compile(dialect=postgresql.dialect())
    assert 'x OR 1=1' not in str(compiled)
    assert 'x OR 1=1' in compiled.params.values()
