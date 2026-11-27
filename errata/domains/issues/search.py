"""AST поиска и безопасная компиляция в SQLAlchemy Core."""
import shlex
from dataclasses import dataclass
from sqlalchemy import table,column,and_,or_,not_,exists,select,func
from errata.api.errors import DomainError

@dataclass(frozen=True,slots=True)
class Term:
    key: str | None
    value: str
    negated: bool=False

I=table('issues',*[column(n) for n in ('id','title','culprit','status','level','platform','last_release','assigned_to_user_id','last_seen','first_seen','times_seen','user_count','project_id','short_id')])
T=table('issue_tag_values',column('issue_id'),column('key'),column('value'))

def parse(query:str)->tuple[Term,...]:
    try: tokens=shlex.split(query)
    except ValueError as exc: raise DomainError(400,'invalid_query',str(exc)) from exc
    if len(tokens)>50: raise DomainError(400,'invalid_query','Too many terms')
    result=[]
    for token in tokens:
        negative=token.startswith('!')
        if negative: token=token[1:]
        key,sep,value=token.partition(':')
        result.append(Term(key if sep else None,value if sep else key,negative))
    return tuple(result)

def match(col,value,contains=False):
    escaped=value.replace('\\','\\\\').replace('%','\\%').replace('_','\\_').replace('*','%')
    if contains: escaped='%'+escaped+'%'
    return col.ilike(escaped,escape='\\') if contains or '*' in value else col==value

def compile_terms(terms:tuple[Term,...],uid:int):
    conditions=[]
    fields={'is':I.c.status,'level':I.c.level,'platform':I.c.platform,'release':I.c.last_release}
    for term in terms:
        k,v=term.key,term.value
        if k is None: condition=or_(match(I.c.title,v,True),match(I.c.culprit,v,True))
        elif k in fields: condition=match(fields[k],v)
        elif k=='assigned':
            if v=='me': condition=I.c.assigned_to_user_id==uid
            elif v=='none': condition=I.c.assigned_to_user_id.is_(None)
            elif v.isdigit(): condition=I.c.assigned_to_user_id==int(v)
            else: raise DomainError(400,'invalid_query','Unknown assignee')
        elif k=='has': condition=exists(select(1).select_from(T).where(T.c.issue_id==I.c.id,T.c.key==v))
        else: condition=exists(select(1).select_from(T).where(T.c.issue_id==I.c.id,T.c.key==k,match(T.c.value,v)))
        conditions.append(not_(func.coalesce(condition,False)) if term.negated else condition)
    return and_(True,*conditions)
