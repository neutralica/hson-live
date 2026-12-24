#!/bin/sh
set -eu
window=/private/tmp/hson-exclusive-resource-window
if ! mkdir "$window" 2>/dev/null; then
  cat "$window/owner" >&2
  exit 75
fi
trap 'rm -f "$window/owner"; rmdir "$window"' EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
printf '%s\n' "ECO02 shell $$ running $*" > "$window/owner"
date -u '+%FT%TZ start'
"$@"
date -u '+%FT%TZ done'
