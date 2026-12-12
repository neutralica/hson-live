#!/bin/bash
set -euo pipefail
if [[ $# != 3 ]]; then
  echo "Usage: bash reproduce.sh <candidate-sha> <historical-repository> <new-evidence-directory>" >&2
  exit 2
fi
repo="$(cd "$(dirname "$0")/../.." && pwd)"
candidate="$(git -C "$repo" rev-parse "$1^{commit}")"
historical="$(cd "$2" && pwd)"
base=53e2e1fce690f531c6ce8d049c92cbf397fb684f
[[ "$(git -C "$repo" rev-parse "$base^{tree}")" == 1f991e92419d776f34aa603d508397ab76d86397 ]]
git -C "$repo" merge-base --is-ancestor "$base" "$candidate"
mkdir "$3"
out="$(cd "$3" && pwd)"
scratch="$(mktemp -d "${TMPDIR:-/tmp}/hson-m8a-replay.XXXXXX")"
trap 'rm -rf "$scratch"' EXIT
git -C "$repo" archive "$candidate" | tar -x -C "$scratch"
fixture=audit-reports/p14-a-ordinary-recipient/counter.mjs
printf '%s  %s\n' fe2d7293fa29ebaec933ad3f7151087df575ef184649de51c7f2f92d507303d3 "$historical/$fixture" | shasum -a 256 -c
mkdir -p "$scratch/$(dirname "$fixture")"
cp "$historical/$fixture" "$scratch/$fixture"
cd "$scratch"
npm ci --no-audit --no-fund
./node_modules/.bin/tsc -p tsconfig.json
node project-records/hson-p14-m8a/prepare-witnesses.mjs
old=project-records/hson-p14-m7
b=project-records/hson-p14-m7b
c=project-records/hson-p14-m7c
a=project-records/hson-p14-m8a

node scripts/run-node-tests.mjs --files 'tests/locus-graph-content-codec.test.mts'
node --import=tsx "$c/deployments.mjs" provision "$out/pins.json"
HSON_P14_M7_CANDIDATE=1 HSON_P14_SCHEMA_PINS="$out/pins.json" node scripts/build-hson-schema-cli.mjs
test ! -e dist/hosted-document-compatibility.js
node "$b/assets.mjs" "$out/assets.json"
export P14_ASSET_LEDGER="$out/assets.json"
node --import=tsx "$c/deployments.mjs" verify "$out/deployments.json"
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
HSON_P14_M7_CANDIDATE=1 HSON_P14_SCHEMA_DEFINITIONS="$a/definitions.mjs" node scripts/build-hson-schema-cli.mjs
node "$b/assets.mjs" "$out/generated-assets.json"
P14_ASSET_LEDGER="$out/generated-assets.json" node --import=tsx "$c/deployments.mjs" generated "$out/generated-deployments.json"
