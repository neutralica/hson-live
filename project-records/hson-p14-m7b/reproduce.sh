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
scratch="$(mktemp -d "${TMPDIR:-/tmp}/hson-m7b-replay.XXXXXX")"
trap 'rm -rf "$scratch"' EXIT

baseline=69f26bd508a4f66d21f72a1bbff4271aa2b2b59f
old=project-records/hson-p14-m7
new=project-records/hson-p14-m7b
[[ "$(git -C "$historical" rev-parse "$baseline^{tree}")" == 55cc0e17db0f21bbc58f30831361555fdebc58f7 ]]
(cd "$historical" && shasum -a 256 -c "$candidate/$old/historical-inputs.sha256")
mkdir "$scratch/candidate" "$scratch/m4a"
git -C "$candidate" archive HEAD | tar -x -C "$scratch/candidate"
git -C "$historical" archive "$baseline" | tar -x -C "$scratch/m4a"
for root in "$scratch/candidate" "$scratch/m4a"; do
  while read -r checksum fixture; do
    mkdir -p "$root/$(dirname "$fixture")"
    cp "$historical/$fixture" "$root/$fixture"
  done < "$candidate/$old/historical-inputs.sha256"
done
mkdir -p "$scratch/m4a/$old/evidence" "$scratch/m4a/$new"
cp "$scratch/candidate/$old/"*.mjs "$scratch/m4a/$old/"
cp "$scratch/candidate/$new/"*.mjs "$scratch/m4a/$new/"
cmp "$scratch/candidate/package-lock.json" "$scratch/m4a/package-lock.json"
(cd "$scratch/candidate" && npm ci --prefer-offline)
ln -s "$scratch/candidate/node_modules" "$scratch/m4a/node_modules"

(
  cd "$scratch/candidate"
  unset HSON_P14_M7_CANDIDATE HSON_P14_SCHEMA_PINS
  npm run build
  node --import=tsx "$new/provision.mjs" "$scratch/pins.json"
  HSON_P14_M7_CANDIDATE=1 HSON_P14_SCHEMA_PINS="$scratch/pins.json" node scripts/build-hson-schema-cli.mjs
  node "$new/assets.mjs" "$result/assets.json"
  export P14_ASSET_LEDGER="$result/assets.json"
  node --import=tsx "$new/envelopes.mjs" "$result/envelopes.json"
  node --import=tsx "$new/promotion.mjs" "$result/promotion.json"
  node --import=tsx "$new/lifetime.mjs" "$result/lifetime.json" canonical
  node --import=tsx "$old/qualification.mjs" "$result/qualification.json"
  node --import=tsx "$old/browser-faults.mjs" "$result/faults.json" canonical
  P14_MODES=canonical node --import=tsx "$old/canonical-event-browser.mjs" "$result/events.json"
  P14_MODES=control,canonical P14_ROUNDS="${P14_ROUNDS:-3}" P14_RESULTS="$result/paired.json" node --import=tsx "$old/measure.mjs"
  node "$old/summarize.mjs" "$result/paired.json" "$result/medians.json"
  node --import=tsx "$old/issuer-work.mjs" "$result/issuer-work.json"
  node --import=tsx "$old/graph-work.mjs" "$result/graph-work.json"
)
(
  cd "$scratch/m4a"
  unset HSON_P14_M7_CANDIDATE HSON_P14_SCHEMA_PINS
  npm run build
  node "$old/measure-assets.mjs" control
  cp "$old/evidence/assets.json" "$result/m4a-assets.json"
  node --import=tsx "$new/lifetime.mjs" "$result/m4a-lifetime.json" control
)
for fixture in project-records/hson-p14-preparatory-integration/reproduce-event-after-reentrant-quid.mjs \
  project-records/hson-p14-preparatory-integration/reproduce-mixed-native-reentry.mjs \
  project-records/hson-p14-preparatory-integration/reproduce-once-readmission-during-reentry.mjs \
  project-records/hson-p14-0a/reproduce-document-once.mjs; do
  label="$(basename "$fixture" .mjs)"
  (cd "$scratch/m4a" && node "$fixture") > "$result/$label-m4a.json"
  (cd "$scratch/candidate" && node "$fixture") > "$result/$label-m7.json"
done
node "$candidate/$old/compare-historical.mjs" "$result" "$result/historical.json"
