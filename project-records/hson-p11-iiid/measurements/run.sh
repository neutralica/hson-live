#!/usr/bin/env bash
set -euo pipefail

if (( $# != 3 )) || [[ "$1" != baseline && "$1" != candidate ]]; then
  echo "Usage: run.sh <baseline|candidate> <revision> <existing receipt directory>" >&2
  exit 2
fi
kind=$1 revision=$2
destination=$(cd "$3" && pwd)
here=$(cd "$(dirname "$0")" && pwd)
root=$(git -C "$here" rev-parse --show-toplevel)
commit=$(git -C "$root" rev-parse --verify "$revision^{commit}")
tree=$(git -C "$root" rev-parse --verify "$commit^{tree}")
temporary_root=${TMPDIR:-/tmp}
if [[ -d /private/tmp ]]; then temporary_root=/private/tmp; fi
scratch=$(mktemp -d "$temporary_root/hson-p11-iiid-measure.XXXXXX")
scratch=$(cd "$scratch" && pwd -P)
trap 'rm -rf -- "$scratch"' EXIT
source="$scratch/source"
installed="$scratch/installed"
out="$scratch/receipts"
mkdir -p "$source" "$installed/node_modules/hson-live" "$scratch/profiles" "$out"
export npm_config_logs_max=0 npm_config_update_notifier=false
git -C "$root" archive "$commit" | tar -xf - -C "$source"
(
  cd "$source"
  npm ci --offline --no-audit --no-fund
  npm run build
) >&2
(
  cd "$source"
  npm pack --ignore-scripts --cache "$scratch/npm" --pack-destination "$scratch" --json
) > "$scratch/pack.json"
package="$scratch/$(node --input-type=module -e 'import {readFileSync} from "node:fs"; console.log(JSON.parse(readFileSync(process.argv[1]))[0].filename)' "$scratch/pack.json")"
sha=$(shasum -a 256 "$package" | cut -d ' ' -f1)
printf '%s\n' "$sha" > "$out/$kind-pack.sha256"
tar -xzf "$package" -C "$installed/node_modules/hson-live" --strip-components=1
for dependency in "$source/node_modules/"*; do
  ln -s "$dependency" "$installed/node_modules/$(basename "$dependency")"
done
node "$here/../../hson-p11-receiving/measurements/bundles.mjs" "$installed" "$source" data dataLifecycle editable assembled hosted > "$out/$kind-iii-c-bundles.json"
GOMEMLIMIT=96MiB GOGC=35 node "$here/packed-bundles.mjs" "$kind" "$installed" "$source" "$installed/worker-witness.js" > "$out/$kind-bundles.json"
cp "$here/packed-runtime.mjs" "$installed/"
TMPDIR="$scratch/profiles" node "$installed/packed-runtime.mjs" "$kind" "$installed/worker-witness.js" > "$out/$kind-runtime.json"
(
  cd "$source"
  TMPDIR="$scratch/profiles" HSON_P11_MEASURE_BROWSER=1 node scripts/run-scout-auto-browser.mjs
) | awk '/^P11_BROWSER_RESOURCES / { sub(/^P11_BROWSER_RESOURCES /, ""); print }' > "$out/$kind-scout-browser.json"
test -s "$out/$kind-scout-browser.json"
node --input-type=module - "$out" "$kind" "$commit" "$tree" "$sha" "$(npm --version)" <<'JS' > "$out/$kind-run.json"
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
const [out, kind, commit, tree, packSHA256, npm] = process.argv.slice(2);
const load = name => JSON.parse(readFileSync(join(out, kind + "-" + name + ".json")));
const { scout } = load("bundles");
const { installed } = load("iii-c-bundles");
const journey = load("scout-browser");
const milestones = ["authorized-continuation", "first-native-action", "reconnected-action"];
assert.deepEqual(journey.map(entry => entry.milestone), milestones);
for (const sample of journey) {
  assert.equal(sample.resources.length, 2);
  for (const [filename, asset] of [["scout-auto.js", scout.bootstrap], ["scout-hosted.js", scout.runtime]]) {
    const resource = sample.resources.find(entry => entry.path.endsWith("/" + filename));
    assert.equal(resource?.encoded, asset.gzip);
    assert.equal(resource?.decoded, asset.raw);
  }
}
if (kind === "baseline") {
  assert.equal(packSHA256, "72caa834f546b0c202f3ae58d3f7fdbbfc172fd6028a1b2c24153d289db38156");
  assert.equal(installed.hosted.active.gzip, 351372);
  assert.equal(scout.bootstrap.gzip + scout.runtime.gzip, 362111);
}
console.log(JSON.stringify({ commit, tree, packSHA256, npm,
  initialHostedGzip: installed.hosted.initial.gzip, activatedHostedGzip: installed.hosted.active.gzip,
  actualScoutGzip: scout.bootstrap.gzip + scout.runtime.gzip, milestones,
}, null, 2));
JS
for receipt in "$out/"*; do
  mv "$receipt" "$destination/$(basename "$receipt")"
done
