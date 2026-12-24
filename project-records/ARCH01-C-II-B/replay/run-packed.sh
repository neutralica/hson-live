#!/bin/bash
set -uo pipefail
node --import=tsx --test --test-concurrency=1 \
  tests/hosted-bootstrap.packed.test.mts \
  tests/hson-schema-compiler-project.packed.test.mts \
  tests/hson-schema-public-declarations.packed.test.mjs \
  tests/livehost-action-declarations.packed.test.mts \
  tests/public-entrypoint-surface.packed.test.mts \
  tests/vscode-schema-tooling.packed.test.mts
standard=$?
node --import=tsx --test --test-concurrency=1 \
  tests/hson-schema-packaged-types.packed-full.test.mts \
  tests/livehost-ordinary-delivery.packed-full.test.mjs
broader=$?
printf 'standard packed terminal %s\nbroader packed terminal %s\n' "$standard" "$broader"
exit "$standard"
