import orjson

from errata.domains.releases.sourcemap import SourceMap, vlq


def test_vlq_negative():
    assert vlq("AD") == [0, -1]


def test_source_map_maps_position_and_context():
    sm = SourceMap(
        orjson.dumps(
            {
                "version": 3,
                "sources": ["a.ts"],
                "names": ["main"],
                "mappings": "AAAAA",
                "sourcesContent": ["throw Error()\nnext()"],
            }
        )
    )
    assert sm.lookup(1, 1) == {
        "filename": "a.ts",
        "lineno": 1,
        "colno": 1,
        "function": "main",
        "context_line": "throw Error()",
        "pre_context": [],
        "post_context": ["next()"],
    }
    assert sm.lookup(2, 1) is None
