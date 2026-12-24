#!/bin/bash
set -euo pipefail
export PATH=/Users/philliphanson/.nvm/versions/node/v22.20.0/bin:$PATH
cd "$(dirname "$0")"
mkdir -p profilesQualified/{baseline,candidate}
for run in 1 2 3; do
  for n in 1 10 50 100 200 383; do
    arms=(baseline candidate)
    if [[ "$run" == 2 ]]; then arms=(candidate baseline); fi
    for arm in "${arms[@]}"; do
      ln -sfn "../../$arm" hson-canon/node_modules/hson-live
      (cd hson-canon && node exact-dist/probe.js "$n" mutation time ../profilesQualified) >> "metrics/$arm-times-qualified.ndjson"
    done
  done
done
for n in 1 10 50 100 200 383; do
  for arm in baseline candidate; do
    ln -sfn "../../$arm" hson-canon/node_modules/hson-live
    (cd hson-canon && node exact-dist/probe.js "$n" mutation alloc "../profilesQualified/$arm") >> "metrics/$arm-allocation-qualified.ndjson"
  done
done
