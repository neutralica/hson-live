#!/bin/bash
set -euo pipefail
if [[ $# != 3 ]]; then
  echo "Usage: bash reproduce.sh <candidate-sha> <historical-repository> <new-evidence-directory>" >&2
  exit 2
fi
repo="$(cd "$(dirname "$0")/../.." && pwd)"
candidate="$(git -C "$repo" rev-parse "$1^{commit}")"
historical="$(cd "$2" && pwd)"
base=f2cf3191cf21bdf0ad6dfb329dda55c5463c691e
[[ "$(git -C "$repo" rev-parse "$base^{tree}")" == 7f7e819f7980c2cdfa55e2927bc48fcde488cdfe ]]
git -C "$repo" merge-base --is-ancestor "$base" "$candidate"
mkdir "$3"
out="$(cd "$3" && pwd)"
scratch="$(mktemp -d "${TMPDIR:-/tmp}/hson-m8b-replay.XXXXXX")"
trap 'rm -rf "$scratch"' EXIT
git -C "$repo" archive "$candidate" | tar -x -C "$scratch"
fixture=audit-reports/p14-a-ordinary-recipient/counter.mjs
printf '%s  %s\n' fe2d7293fa29ebaec933ad3f7151087df575ef184649de51c7f2f92d507303d3 "$historical/$fixture" | shasum -a 256 -c
mkdir -p "$scratch/$(dirname "$fixture")"
cp "$historical/$fixture" "$scratch/$fixture"
historical_m8="$historical/project-records/hson-p14-m8/evidence"
(cd "$historical_m8" && shasum -a 256 -c SHA256SUMS >/dev/null)
cd "$scratch"
npm ci --no-audit --no-fund
./node_modules/.bin/tsc -p tsconfig.json
old=project-records/hson-p14-m7
b=project-records/hson-p14-m7b
c=project-records/hson-p14-m7c
m8a=project-records/hson-p14-m8a
m8b=project-records/hson-p14-m8b

node "$m8b/prepare-witnesses.mjs"
node "$m8b/schema-differential.mjs" "$historical_m8/transcript.ndjson.gz" > "$out/schema.json"
node scripts/run-node-tests.mjs --files 'tests/locus-graph-content-codec.test.mts'
node --import=tsx "$c/deployments.mjs" provision "$out/pins.json"
HSON_P14_M7_CANDIDATE=1 HSON_P14_SCHEMA_IMAGES=1 HSON_P14_SCHEMA_DEFINITIONS="$m8a/definitions.mjs" node scripts/build-hson-schema-cli.mjs
test ! -e dist/hosted-document-compatibility.js
node "$b/assets.mjs" "$out/assets.json"
export P14_ASSET_LEDGER="$out/assets.json"
node --import=tsx "$c/deployments.mjs" generated "$out/deployments.json"
P14_EXACT_LIVE=1 node --import=tsx "$b/promotion.mjs" "$out/exact-live.json"
node --import=tsx "$b/envelopes.mjs" "$out/envelopes.json"
node --max-old-space-size=4096 --import=tsx "$c/wire-ceiling.mjs" "$out/wire-ceiling.json"
node --import=tsx "$c/native-overlap.mjs" "$out/native-overlap.json"
node --import=tsx "$c/mapped-custody.mjs" "$out/mapped-custody.json"
node --import=tsx "$old/qualification.mjs" "$out/qualification.json"
node --import=tsx "$old/browser-faults.mjs" "$out/faults.json" canonical
P14_MODES=canonical node --import=tsx "$old/canonical-event-browser.mjs" "$out/events.json"
node --import=tsx "$b/lifetime.mjs" "$out/lifetime.json" canonical
P14_ROUNDS=1 P14_MODES=control,canonical P14_RESULTS="$out/hosted.json" node "$old/measure.mjs"

HSON_P14_M7_CANDIDATE=1 HSON_P14_SCHEMA_PINS="$out/pins.json" node scripts/build-hson-schema-cli.mjs
node "$b/assets.mjs" "$out/pins-only-assets.json"
P14_ASSET_LEDGER="$out/pins-only-assets.json" node --import=tsx "$c/deployments.mjs" verify "$out/pins-only-deployments.json"
