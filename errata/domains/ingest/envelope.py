"""Разбор framing без декодирования событий."""
from dataclasses import dataclass
from uuid import UUID, uuid4
import msgspec

class EnvelopeError(ValueError): ...
class TooLarge(EnvelopeError): ...

class Header(msgspec.Struct, forbid_unknown_fields=False):
    event_id: str | None = None
    dsn: str | None = None

class ItemHeader(msgspec.Struct):
    type: str
    length: int | None = None
    filename: str | None = None

@dataclass(frozen=True, slots=True)
class Item:
    type: str
    payload: memoryview
    filename: str | None = None

@dataclass(frozen=True, slots=True)
class Envelope:
    event_id: str
    dsn: str | None
    items: tuple[Item, ...]

def normalize_id(value: str | None) -> str:
    try:
        return UUID(value).hex if value else uuid4().hex
    except (ValueError, AttributeError) as exc:
        raise EnvelopeError('invalid event_id') from exc

def parse_envelope(data: bytes, max_event: int, max_attachment: int) -> Envelope:
    view = memoryview(data)
    end = data.find(b'\n')
    if end < 0: raise EnvelopeError('missing envelope header delimiter')
    try:
        header = msgspec.json.decode(view[:end], type=Header)
        items = []
        offset = end + 1
        attachment_size = 0
        while offset < len(data):
            end = data.find(b'\n', offset)
            if end < 0: raise EnvelopeError('missing item delimiter')
            if end == offset:
                offset += 1
                continue
            item = msgspec.json.decode(view[offset:end], type=ItemHeader)
            start = end + 1
            end = start + item.length if item.length is not None else data.find(b'\n', start)
            if item.length is None and end < 0: end = len(data)
            if not start <= end <= len(data): raise EnvelopeError('invalid item length')
            if end < len(data) and data[end] != 10: raise EnvelopeError('invalid item separator')
            if item.type == 'event' and end-start > max_event: raise TooLarge('event too large')
            if item.type == 'attachment':
                attachment_size += end-start
                if attachment_size > max_attachment: raise TooLarge('attachments too large')
            items.append(Item(item.type, view[start:end], item.filename))
            offset = end + 1
        return Envelope(normalize_id(header.event_id), header.dsn, tuple(items))
    except msgspec.DecodeError as exc:
        raise EnvelopeError('invalid envelope JSON header') from exc
