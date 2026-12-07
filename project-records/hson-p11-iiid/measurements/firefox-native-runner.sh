#!/bin/sh
# Adapt runners that launch Chrome and receive their verdict from a loopback
# callback. From the repository root, set HSON_CHROME_BIN=$PWD/path/to/this-file
# and run scripts/run-document-ssr-browser.mjs or run-browser-realization-parser-closure.mjs.
# The runner labels are unchanged. Use this launcher's --version for the receipt.
set -eu

firefox_bin=${HSON_FIREFOX_BIN:-/Applications/Firefox.app/Contents/MacOS/firefox}
if [ "$#" -eq 1 ] && [ "$1" = --version ]; then
  exec "$firefox_bin" --version
fi

profile=
page=
for argument do
  case "$argument" in
    --user-data-dir=*) profile=${argument#*=} ;;
    http://127.0.0.1:*) page=$argument ;;
  esac
done
test -n "$profile"
test -n "$page"
mkdir -p "$profile"
MOZ_DISABLE_UPDATE_PROCESSING=1 exec "$firefox_bin" --headless --no-remote --profile "$profile" "$page"
