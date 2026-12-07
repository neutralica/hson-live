#!/usr/bin/env bash
set -euo pipefail

if (( $# != 3 )); then
  echo "Usage: run.sh <revision> <label> <existing receipt directory>" >&2
  exit 2
fi
revision=$1 label=$2
out=$(cd "$3" && pwd)
here=$(cd "$(dirname "$0")" && pwd)
root=$(git -C "$here" rev-parse --show-toplevel)
prior="$here/../../hson-p11-iiib/measurements"
scratch=$(mktemp -d /private/tmp/hson-p11-iiic-measure.XXXXXX)
trap 'rm -rf -- "$scratch"' EXIT
source="$scratch/source"
installed="$scratch/installed"
mkdir -p "$source" "$installed/node_modules/hson-live" "$scratch/profiles"
git -C "$root" archive "$revision" | tar -xf - -C "$source"
(
  cd "$source"
  npm ci --offline --no-audit --no-fund
  npm run build
  npm pack --ignore-scripts --cache "$scratch/npm" --pack-destination "$scratch"
) >&2
package="$scratch/hson-live-3.5.0.tgz"
shasum -a 256 "$package" | cut -d ' ' -f1 > "$out/$label-pack.sha256"
tar -xzf "$package" -C "$installed/node_modules/hson-live" --strip-components=1
for dependency in "$source/node_modules/"*; do
  ln -s "$dependency" "$installed/node_modules/$(basename "$dependency")"
done
node "$here/../../hson-p11-receiving/measurements/bundles.mjs" "$installed" "$source" data dataLifecycle editable assembled hosted > "$out/$label-bundles.json"
cp "$here/data-runtime.mjs" "$installed/"
node "$installed/data-runtime.mjs" > "$out/$label-data-runtime.json"
(
  cd "$source"
  node scripts/measure-scout-browser.mjs
) > "$out/$label-scout-assets.json"
(
  cd "$source"
  TMPDIR="$scratch/profiles" HSON_P11_MEASURE_BROWSER=1 node scripts/run-scout-auto-browser.mjs
) | awk '/^P11_BROWSER_RESOURCES / { sub(/^P11_BROWSER_RESOURCES /, ""); print }' > "$out/$label-scout-browser.json"
test -s "$out/$label-scout-browser.json"
cp "$prior"/deck-{client,witness}.mjs "$installed/"
(
  cd "$installed"
  export TMPDIR="$scratch/profiles" HSON_WITNESS_SCHEMA=1 HSON_CSS_MODE=managed
  env -u HSON_FIREFOX_BIN node deck-witness.mjs > "$out/$label-chrome-deck.json"
  node --input-type=module <<'NODE'
import { readFileSync, writeFileSync } from "node:fs";
const file = "deck-client.mjs";
const source = readFileSync(file, "utf8");
writeFileSync(file, source.replace("import { continue_hosted_document, hsonLiveMap } from 'hson-live';",
  "import { continue_hosted_document } from 'hson-live';\nimport { echo } from 'hson-live/livemap';")
  .replace("hsonLiveMap.echo.transport.http", "echo.transport.http"));
NODE
  env -u HSON_FIREFOX_BIN node deck-witness.mjs > "$out/$label-chrome-deck-named.json"
  HSON_WITNESS_COVERAGE=1 env -u HSON_FIREFOX_BIN node deck-witness.mjs > "$out/$label-chrome-coverage.json"
)
