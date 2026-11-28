"""Проверки сборки SymCache для нативной символики."""

import shutil
import subprocess
from pathlib import Path

import pytest
from symbolic.symcache import SymCache

from errata.domains.releases.native import _build_symcaches

pytestmark = pytest.mark.skipif(shutil.which("gcc") is None, reason="gcc is required")


def test_build_symcache_and_lookup(tmp_path: Path) -> None:
    source = tmp_path / "sample.c"
    binary = tmp_path / "sample"
    source.write_text(
        "#include <stdio.h>\n"
        "int helper(int x) { return x * 2; }\n"
        'int main(void) { printf("%d\\n", helper(21)); return 0; }\n'
    )
    subprocess.run(
        ["gcc", "-g", "-O0", "-o", str(binary), str(source)],
        check=True,
        capture_output=True,
    )

    built = _build_symcaches(binary.read_bytes())
    assert built
    debug_id, arch, file_format, cache = built[0]
    assert debug_id
    assert arch
    assert file_format == "elf"

    address = 0
    for line in subprocess.check_output(["nm", str(binary)], text=True).splitlines():
        if line.endswith(" helper"):
            address = int(line.split()[0], 16)
            break
    assert address

    match = SymCache.from_bytes(cache).lookup(address)[0]
    assert match.symbol == "helper"
    assert match.line == 2
