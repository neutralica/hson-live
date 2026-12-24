#!/bin/sh
set -eu
root=$(cd "$(dirname "$0")" && pwd)
deck=$1
mkdir -p "$root/deck-deps/node_modules"
rsync -a --exclude=hson-live --exclude=.vite-temp "$deck/node_modules/" "$root/deck-deps/node_modules/"
for arm in baseline candidate; do
  for witness in deck 0 192 500 1000; do
    app="$root/fixtures/$arm/eco02-$witness"
    mkdir -p "$app/node_modules"
    cp -R "$deck/src" "$app/"
    cp "$deck/package.json" "$deck/vite.config.ts" "$deck/tsconfig.json" "$app/"
    ln -sfn "$root/$arm" "$app/node_modules/hson-live"
    ln -sfn "$root/deck-deps/node_modules/vite" "$app/node_modules/vite"
    if [ "$witness" != deck ]; then
      python3 - "$app/src/markup/parts2.ts" "$witness" <<'PY'
from pathlib import Path
import sys
path = Path(sys.argv[1])
source = path.read_text()
marker = "    // <hson-part at=ui/temperature/>"
assert source.count(marker) == 1
path.write_text(source.replace(marker, "    <hson-part at=ui/temperature/>\n" +
    '    <p class="eco-passive" "other"/>\n' * int(sys.argv[2])).replace("throttle=16", "throttle=60000"))
PY
    fi
    (cd "$app" && node node_modules/vite/bin/vite.js build --ssr src/main.ts)
  done
done
