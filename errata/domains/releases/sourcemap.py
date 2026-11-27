"""Компактный Source Map v3 VLQ decoder (обычные карты, без indexed sections)."""
from bisect import bisect_right
from dataclasses import dataclass
import orjson
ALPHABET='ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'
DIGITS={char:index for index,char in enumerate(ALPHABET)}
def vlq(segment:str)->list[int]:
    values=[]; value=shift=0
    for char in segment:
        digit=DIGITS[char]; value|=(digit&31)<<shift
        if digit&32:
            shift+=5
            if shift>50: raise ValueError('VLQ overflow')
        else:
            values.append(-(value>>1) if value&1 else value>>1); value=shift=0
    if shift: raise ValueError('truncated VLQ')
    return values
@dataclass(frozen=True,slots=True)
class Mapping:
    column:int
    source:int|None
    line:int=0
    original_column:int=0
    name:int|None=None
class SourceMap:
    def __init__(self,raw:bytes):
        data=orjson.loads(raw)
        if data['version']!=3 or 'sections' in data: raise ValueError('unsupported sourcemap')
        self.sources=data['sources']; self.names=data.get('names',[]); self.contents=data.get('sourcesContent') or []; self.root=data.get('sourceRoot') or ''
        self.lines=[]; self.columns=[]; src=line=col=name=0
        for encoded_line in data['mappings'].split(';'):
            generated=0; mappings=[]
            for part in filter(None,encoded_line.split(',')):
                vals=vlq(part); generated+=vals[0]
                if len(vals)==1: mappings.append(Mapping(generated,None)); continue
                if len(vals) not in (4,5): raise ValueError('invalid mapping segment')
                src+=vals[1]; line+=vals[2]; col+=vals[3]
                if len(vals)==5: name+=vals[4]
                mappings.append(Mapping(generated,src,line,col,name if len(vals)==5 else None))
            self.lines.append(mappings); self.columns.append([m.column for m in mappings])
        self.size=len(raw)+sum(len(x)*112 for x in self.lines)
    def lookup(self,line:int,column:int)->dict|None:
        if not 1<=line<=len(self.lines): return None
        idx=bisect_right(self.columns[line-1],max(0,column-1))-1
        if idx<0: return None
        m=self.lines[line-1][idx]
        if m.source is None or not 0<=m.source<len(self.sources): return None
        result={'filename':self.root.rstrip('/')+'/'+self.sources[m.source] if self.root else self.sources[m.source],'lineno':m.line+1,'colno':m.original_column+1}
        if m.name is not None and 0<=m.name<len(self.names): result['function']=self.names[m.name]
        if m.source<len(self.contents) and self.contents[m.source]:
            lines=self.contents[m.source].splitlines()
            if 0<=m.line<len(lines): result.update(context_line=lines[m.line],pre_context=lines[max(0,m.line-5):m.line],post_context=lines[m.line+1:m.line+6])
        return result
