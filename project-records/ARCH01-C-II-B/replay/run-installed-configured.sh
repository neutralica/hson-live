#!/bin/bash
set -euo pipefail
assignment=$1
producer="$assignment/final"
archive="$producer/tmp/validation-artifacts/hson-live.tgz"
consumer="$(mktemp -d "$assignment/npm-configured.XXXXXXXX")"
trap 'rm -rf "$consumer"' EXIT
printf '{"private":true,"type":"module"}\n' > "$consumer/package.json"
native_esbuild=$(node -p 'require(process.argv[1]).packages[`node_modules/@esbuild/${process.platform}-${process.arch}`].resolved' "$producer/package-lock.json")
npm --prefix "$consumer" --cache "$assignment/offline-cache" install --offline --ignore-scripts --no-audit --no-fund --save-exact \
  "$archive" typescript@5.9.3 "$native_esbuild"
installed="$consumer/node_modules/hson-live"
mkdir -p "$installed/tests" "$installed/scripts/pilot"
cp -R "$producer/tests/fixtures" "$installed/tests/fixtures"
cp "$producer/scripts/pilot/chrome.mjs" "$installed/scripts/pilot/"
cp "$producer/scripts/validation-host-flags.mjs" "$installed/scripts/"
for file in ordinary-part-execution bl07-maintained-execution bl-part-standing maintained-graphics; do
  cp "$producer/tests/$file.dist.test.mjs" "$installed/tests/"
done
cmp "$producer/dist/hosted-document-closed.js" "$installed/dist/hosted-document-closed.js"
printf 'Installed archive: '; shasum -a 256 "$archive"
printf 'Installed closed receiver: '; shasum -a 256 "$installed/dist/hosted-document-closed.js"
cd "$installed"
node --test --test-concurrency=1 \
  --test-name-pattern='maintains independent Part computations|unsigned hosted executable Query|cross-Library maintained execution|activate independently' \
  tests/ordinary-part-execution.dist.test.mjs tests/maintained-graphics.dist.test.mjs \
  tests/bl07-maintained-execution.dist.test.mjs tests/bl-part-standing.dist.test.mjs
cmp "$producer/dist/hosted-document-closed.js" "$installed/dist/hosted-document-closed.js"
