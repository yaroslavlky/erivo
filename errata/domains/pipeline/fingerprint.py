"""Стабильная группировка: последнее исключение, in-app стек, шаблон сообщения."""
import hashlib
import re
from dataclasses import dataclass

VARIABLES=re.compile(r'\b[0-9a-f]{8}-[0-9a-f-]{27,}\b|\b(?:0x[0-9a-f]+|[a-f0-9]{12,})\b|\b\d+(?:\.\d+)?\b|\?[^\s]+',re.I)
BUILD_HASH=re.compile(r'([.-])[a-f0-9]{6,}(?=\.)',re.I)

def normalize_message(value: str) -> str:
    return ' '.join(VARIABLES.sub('<var>',value).split())

@dataclass(frozen=True,slots=True)
class Group:
    hash: bytes
    title: str
    culprit: str
    type: str
    metadata: dict

def fingerprint(event: dict) -> Group:
    exceptions=(event.get('exception') or {}).get('values') or []
    exc=exceptions[-1] if exceptions else {}
    exc_type=str(exc.get('type') or 'Error')
    value=str(exc.get('value') or '')
    log=event.get('logentry') or {}
    message=str(log.get('message') or event.get('message') or log.get('formatted') or 'Unknown error')
    frames=(exc.get('stacktrace') or {}).get('frames') or []
    eligible=[f for f in frames if not any(x in str(f.get('filename','')) for x in ('importlib/_bootstrap','<frozen importlib','node:internal','/lib/python'))]
    chosen=[f for f in eligible if f.get('in_app') is True] or eligible
    if exc and chosen:
        parts=[exc_type]
        for f in chosen:
            filename=BUILD_HASH.sub(r'\1<build>',str(f.get('module') or f.get('filename') or ''))
            function=str(f.get('function') or '')
            if function in ('','?','<anonymous>'): function=re.sub(r'[\s\d]+','',str(f.get('context_line') or ''))
            parts.extend((filename,function))
    elif exc: parts=[exc_type,normalize_message(value)]
    else: parts=[normalize_message(message)]
    custom=event.get('fingerprint') or []
    if custom:
        parts=[p for item in custom for p in (parts if item=='{{ default }}' else [str(item)])]
    last=chosen[-1] if chosen else {}
    metadata={'type':exc_type,'value':value,'filename':last.get('filename'),'function':last.get('function')} if exc else {'value':message}
    title=(f'{exc_type}: {value}' if exc else message)[:512]
    culprit=str(event.get('transaction') or ' in '.join(str(last[k]) for k in ('function','filename') if last.get(k)))[:512]
    return Group(hashlib.blake2b('\0'.join(parts).encode(),digest_size=16).digest(),title,culprit,'error' if exc else 'default',metadata)
