#!/bin/bash
set -euo pipefail
if [[ $# != 2 ]]; then
  echo "Usage: bash reproduce.sh /path/to/historical-repository /path/to/new-evidence-directory" >&2
  exit 2
fi

candidate="$(cd "$(dirname "$0")/../.." && pwd)"
historical="$(cd "$1" && pwd)"
mkdir "$2"
result="$(cd "$2" && pwd)"
scratch="$(mktemp -d "${TMPDIR:-/tmp}/hson-m7c-replay.XXXXXX")"
trap 'rm -rf "$scratch"' EXIT
baseline=21d5f9d91ec8521adb38e026e12268323c79ef37
old=project-records/hson-p14-m7
b=project-records/hson-p14-m7b
c=project-records/hson-p14-m7c
fixture=audit-reports/p14-a-ordinary-recipient/counter.mjs
[[ "$(git -C "$historical" rev-parse "$baseline^{tree}")" == 6257f8429c907105d91b865e9fc41c68db8571c3 ]]
(cd "$historical" && shasum -a 256 -c "$candidate/$old/historical-inputs.sha256")
mkdir "$scratch/candidate" "$scratch/baseline"
git -C "$candidate" archive HEAD | tar -x -C "$scratch/candidate"
git -C "$historical" archive "$baseline" | tar -x -C "$scratch/baseline"
for root in "$scratch/candidate" "$scratch/baseline"; do
  mkdir -p "$root/$(dirname "$fixture")"
  cp "$historical/$fixture" "$root/$fixture"
done
mkdir -p "$scratch/baseline/$c"
cp "$scratch/candidate/$c/issuer-phases.mjs" "$scratch/baseline/$c/"
cp "$scratch/candidate/$old/host.mjs" "$scratch/baseline/$old/"
cmp "$scratch/candidate/package-lock.json" "$scratch/baseline/package-lock.json"
(cd "$scratch/candidate" && npm ci --prefer-offline)
ln -s "$scratch/candidate/node_modules" "$scratch/baseline/node_modules"
(
  cd "$scratch/candidate"
  npx tsc -p tsconfig.json
  node --import=tsx "$c/deployments.mjs" provision "$result/deployment-pins.json"
  HSON_P14_M7_CANDIDATE=1 HSON_P14_SCHEMA_PINS="$result/deployment-pins.json" node scripts/build-hson-schema-cli.mjs
  node "$b/assets.mjs" "$result/assets.json"
  export P14_ASSET_LEDGER="$result/assets.json"
  node --import=tsx "$c/deployments.mjs" verify "$result/deployments.json"
  P14_EXACT_LIVE=1 node --import=tsx "$b/promotion.mjs" "$result/exact-live.json"
  node --max-old-space-size=4096 --import=tsx "$c/wire-ceiling.mjs" "$result/wire-ceiling.json"
  node --import=tsx "$b/envelopes.mjs" "$result/envelopes.json"
  node --import=tsx "$c/native-overlap.mjs" "$result/native-overlap.json"
  node --import=tsx "$c/mapped-custody.mjs" "$result/mapped-custody.json"
  node --import=tsx "$old/qualification.mjs" "$result/qualification.json"
  node --import=tsx "$old/browser-faults.mjs" "$result/faults.json" canonical
  P14_MODES=canonical node --import=tsx "$old/canonical-event-browser.mjs" "$result/events.json"
  node --import=tsx "$b/lifetime.mjs" "$result/lifetime.json" canonical
)
(
  cd "$scratch/baseline"
  npx tsc -p tsconfig.json
  HSON_P14_M7_CANDIDATE=1 HSON_P14_SCHEMA_PINS="$result/deployment-pins.json" node scripts/build-hson-schema-cli.mjs
  node --import=tsx "$c/issuer-phases.mjs" "$result/issuer-baseline.json"
)
(cd "$scratch/candidate" && P14_CPU_REVERSE=1 node --import=tsx "$c/issuer-phases.mjs" "$result/issuer-candidate.json")
