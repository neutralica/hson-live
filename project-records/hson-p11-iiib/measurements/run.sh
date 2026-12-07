#!/usr/bin/env bash
set -euo pipefail

if (( $# != 2 )); then
  echo "Usage: run.sh <candidate revision> <existing receipt directory>" >&2
  exit 2
fi
ref=$1
outdir=$(cd "$2" && pwd)
here=$(cd "$(dirname "$0")" && pwd)
root=$(git -C "$here" rev-parse --show-toplevel)
baseline=7cb22d987e6c6dea06ab0414b082f8bd3f66ea71
scratch=$(mktemp -d /private/tmp/hson-p11-iiib-measure.XXXXXX)
trap 'rm -rf -- "$scratch"' EXIT

measure() {
  local label=$1 revision=$2 dir src consumer package
  dir="$scratch/$label"
  src="$dir/source"
  consumer="$dir/installed"
  mkdir -p "$src" "$consumer/node_modules/hson-live" "$dir/profiles"
  git -C "$root" archive "$revision" | tar -xf - -C "$src"
  (
    cd "$src"
    npm ci --offline --no-audit --no-fund
    npm run build
    npm pack --ignore-scripts --cache "$dir/npm" --pack-destination "$dir"
  ) >&2
  package="$dir/hson-live-3.5.0.tgz"
  shasum -a 256 "$package" | cut -d ' ' -f1 > "$outdir/$label-pack.sha256"
  tar -xzf "$package" -C "$consumer/node_modules/hson-live" --strip-components=1
  for dependency in "$src/node_modules/"*; do
    ln -s "$dependency" "$consumer/node_modules/$(basename "$dependency")"
  done
  cp "$here"/deck-{client,witness}.mjs "$consumer/"
  (cd "$consumer" && node "$root/project-records/hson-p11-receiving/measurements/bundles.mjs" "$consumer" "$src" data editable assembled hosted) > "$outdir/$label-bundles.json"
  cp "$root/scripts/run-scout-auto-browser.mjs" "$src/scripts/run-scout-auto-browser.mjs"
  (cd "$src" && node scripts/measure-scout-browser.mjs) > "$outdir/$label-scout-assets.json"
  (
    cd "$src"
    TMPDIR="$dir/profiles" HSON_P11_MEASURE_BROWSER=1 node scripts/run-scout-auto-browser.mjs
  ) | awk '/^P11_BROWSER_RESOURCES / { sub(/^P11_BROWSER_RESOURCES /, ""); print }' > "$outdir/$label-scout-browser.json"
  test -s "$outdir/$label-scout-browser.json"
  (
    cd "$consumer"
    export TMPDIR="$dir/profiles" HSON_WITNESS_SCHEMA=1 HSON_CSS_MODE=managed
    env -u HSON_FIREFOX_BIN node deck-witness.mjs > "$outdir/$label-chrome-deck.json"
    HSON_WITNESS_COVERAGE=1 env -u HSON_FIREFOX_BIN node deck-witness.mjs > "$outdir/$label-chrome-coverage.json"
    if [[ "$label" == candidate ]]; then
      HSON_WITNESS_CASCADE=1 env -u HSON_FIREFOX_BIN node deck-witness.mjs > "$outdir/candidate-chrome-cascade.json"
      if [[ -n "${HSON_FIREFOX_BIN:-}" ]]; then
        HSON_WITNESS_CASCADE=1 node deck-witness.mjs > "$outdir/candidate-firefox-deck.json"
      fi
    fi
  )
}

if [[ ${HSON_MEASURE_CANDIDATE_ONLY:-0} != 1 ]]; then measure baseline "$baseline"; fi
measure candidate "$ref"
