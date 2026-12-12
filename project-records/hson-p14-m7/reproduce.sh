#!/bin/bash
set -euo pipefail
if [[ $# != 2 ]]; then
  echo "Usage: bash reproduce.sh /path/to/pinned-repository /path/to/new-evidence-directory" >&2
  exit 2
fi
record="$(cd "$(dirname "$0")" && pwd)"
candidate="$(cd "$record/../.." && pwd)"
repo="$(cd "$1" && pwd)"
mkdir "$2"
result="$(cd "$2" && pwd)"
scratch="$(mktemp -d "${TMPDIR:-/tmp}/hson-m7-replay.XXXXXX")"
trap 'rm -rf "$scratch"' EXIT
baseline=69f26bd508a4f66d21f72a1bbff4271aa2b2b59f
[[ "$(git -C "$repo" rev-parse "$baseline^{tree}")" == 55cc0e17db0f21bbc58f30831361555fdebc58f7 ]]
(cd "$repo" && shasum -a 256 -c "$record/historical-inputs.sha256")

for variant in m4a m7; do
  root="$scratch/$variant"
  mkdir -p "$root"
  git -C "$repo" archive "$baseline" | tar -x -C "$root"
  witnesses="$root/project-records/hson-p14-m7"
  mkdir -p "$witnesses/evidence"
  cp "$record/"*.mjs "$witnesses/"
  while read -r checksum fixture; do
    mkdir -p "$root/$(dirname "$fixture")"
    cp "$repo/$fixture" "$root/$fixture"
  done < "$record/historical-inputs.sha256"
done
m7="$scratch/m7"
m4a="$scratch/m4a"
rsync -a "$candidate/src/" "$m7/src/"
cp "$candidate/tsconfig.json" "$m7/"
cp "$candidate/scripts/build-hson-schema-cli.mjs" "$candidate/scripts/hosted-bootstrap-build.mjs" "$m7/scripts/"
cmp "$repo/package-lock.json" "$m7/package-lock.json"
if [[ -d "$repo/node_modules/esbuild" ]]; then
  ln -s "$repo/node_modules" "$m7/node_modules"
else
  (cd "$m7" && npm ci)
fi
ln -s "$m7/node_modules" "$m4a/node_modules"

export P14_MODES=control,canonical
export P14_ROUNDS="${P14_ROUNDS:-3}"
folder=project-records/hson-p14-m7
(
  cd "$m7"
  HSON_P14_M7_CANDIDATE=1 npm run build
  node "$folder/measure-assets.mjs"
  cp "$folder/evidence/assets.json" "$result/asset.json"
  P14_RESULTS="$result/paired.json" node --import=tsx "$folder/measure.mjs"
  node --import=tsx "$folder/qualification.mjs" "$result/qualification.json"
  P14_MODES=canonical node --import=tsx "$folder/canonical-event-browser.mjs" "$result/events.json"
  node --import=tsx "$folder/enhancement.mjs" "$result/enhancement.json"
  node --import=tsx "$folder/browser-faults.mjs" "$result/faults.json" canonical
  node --import=tsx "$folder/limits.mjs" "$result/limits.json"
  node --import=tsx "$folder/issuer-work.mjs" "$result/issuer-work.json"
  node --import=tsx "$folder/graph-work.mjs" "$result/graph-work.json"
)
(
  cd "$m4a"
  npm run build
  node "$folder/measure-assets.mjs" control
  cp "$folder/evidence/assets.json" "$result/m4a-asset.json"
  P14_MODES=control P14_ROUNDS=1 P14_RESULTS="$result/m4a.json" node --import=tsx "$folder/measure.mjs"
)


for fixture in project-records/hson-p14-preparatory-integration/reproduce-event-after-reentrant-quid.mjs   project-records/hson-p14-preparatory-integration/reproduce-mixed-native-reentry.mjs   project-records/hson-p14-preparatory-integration/reproduce-once-readmission-during-reentry.mjs   project-records/hson-p14-0a/reproduce-document-once.mjs; do
  label="$(basename "$fixture" .mjs)"
  (cd "$m4a" && node "$fixture") > "$result/$label-m4a.json"
  (cd "$m7" && node "$fixture") > "$result/$label-m7.json"
done
node "$record/compare-historical.mjs" "$result" "$result/historical.json"
node "$record/summarize.mjs" "$result/paired.json" "$result/medians.json"
