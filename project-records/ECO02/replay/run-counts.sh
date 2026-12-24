#!/bin/sh
set -eu
root=$(cd "$(dirname "$0")" && pwd)
cd "$root/baseline-counted"
npm run build
for witness in deck deck-instrument 0 192 500 1000; do
  node "$root/measure-browser.mjs" "$root/baseline-counted" "$witness" "counts" timing
done
node "$root/measure-authority.mjs" "$root/baseline-counted" "counts"

for pass in 1 2 3; do
  if [ "$pass" = 2 ]; then arms="candidate baseline"; else arms="baseline candidate"; fi
  if [ "$pass" = 3 ]; then mode=timing; else mode=all; fi
  for arm in $arms; do
    node "$root/measure-browser.mjs" "$root/$arm" deck-instrument "$pass" "$mode"
  done
done
