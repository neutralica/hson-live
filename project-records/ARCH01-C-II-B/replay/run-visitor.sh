#!/bin/bash
set -euo pipefail
assignment=$1
replay_dir="$(cd "$(dirname "$0")" && pwd)"
for arm in baseline final; do
  (
    cd "$assignment/$arm"
    probe=tests/.eco05-visitor-episodes.mjs
    test ! -e "$probe"
    trap 'rm -f "$probe"' EXIT
    python3 "$replay_dir/visitor-episodes.py" "$PWD"
    ECO04_ARM="$arm" node --test "$probe"
  ) > "$assignment/$arm-visitor-replay.log" 2>&1
done
