#!/bin/sh
set -u
root=$(cd "$(dirname "$0")" && pwd)
status=0
for pass in 1 2 3; do
  if [ "$pass" = 2 ]; then
    arms="candidate baseline"
    witnesses="1000 500 192 0 deck"
  else
    arms="baseline candidate"
    witnesses="deck 0 192 500 1000"
  fi
  mode=all
  if [ "$pass" = 3 ]; then mode=timing; fi
  for witness in $witnesses; do
    for arm in $arms; do
      printf '%s\n' "$(date -u '+%FT%TZ') $arm $witness pass $pass $mode"
      node "$root/measure-browser.mjs" "$root/$arm" "$witness" "$pass" "$mode" || status=1
    done
  done
  for arm in $arms; do
    printf '%s\n' "$(date -u '+%FT%TZ') $arm authority pass $pass"
    node "$root/measure-authority.mjs" "$root/$arm" "$pass" || status=1
  done
done
exit "$status"
