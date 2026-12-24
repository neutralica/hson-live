#!/bin/bash
set -euo pipefail
archive_root=$1
replay_dir="$(cd "$(dirname "$0")" && pwd)"
cd "$archive_root"
node "$replay_dir/strict-assets.mjs" baseline final > evidence/strict-assets.json
for arm in baseline final; do
  (
    cd "$archive_root/$arm"
    node --import=tsx --test --test-concurrency=1 tests/production-dependency-boundary.editor-dist.test.mts \
      tests/ssr-bootstrap-codec-memory.test.mts tests/ssr-bootstrap-codec-memory-near-limit.full.test.mts
  ) > "$arm-resource.log" 2>&1
done
for run in 1 2 3; do
  if ((run == 2)); then arms=(final baseline); else arms=(baseline final); fi
  for arm in "${arms[@]}"; do
    (
      cd "$archive_root/$arm"
      node --max-old-space-size=256 --expose-gc --import=tsx tests/fixtures/ssr-bootstrap-codec-memory.mts --child 6291456
      printf '\n'
    ) > "$archive_root/$arm-moderate-$run.json"
    node --expose-gc "$replay_dir/measure-graph.mjs" "$archive_root/$arm" > "$archive_root/$arm-graph-$run.ndjson"
  done
done
