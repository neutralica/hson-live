#!/bin/bash
set -euo pipefail
export PATH=/Users/philliphanson/.nvm/versions/node/v22.20.0/bin:$PATH
cd "$(dirname "$0")"
for n in 1 10 50 100 200 383; do
  for arm in baseline candidate; do
    ln -sfn "../../$arm" hson-canon/node_modules/hson-live
    (cd hson-canon && node --expose-gc exact-dist/probe.js "$n" mutation memory ../profiles) >> "metrics/$arm-idle-exact.ndjson"
    (cd hson-canon && node exact-dist/probe.js "$n" mutation time ../profiles) >> "metrics/$arm-CPU-exact.ndjson"
  done
done
