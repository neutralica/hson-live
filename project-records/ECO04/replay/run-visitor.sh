#!/bin/sh
set -eu

for arm in baseline candidate; do
  (
    cd "$arm"
    specimen="tests/.eco04-visitor-measure.mjs"
    test ! -e "$specimen"
    trap 'rm -f "$specimen"' EXIT
    python3 - "$specimen" <<'PY'
from pathlib import Path
import sys

source = Path("tests/bl-visitor-regions.dist.test.mjs").read_text()
include = Path("../visitor-measure.inc").read_text()
marker = '      for (const [probe, opacity] of'
assert source.count(marker) == 1
offset = source.index(marker)
Path(sys.argv[1]).write_text(source[:offset] + include + source[offset:])
PY
    ECO04_ARM="$arm" node --test "$specimen"
  )
done
