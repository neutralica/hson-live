#!/bin/bash
set -euo pipefail
archive_root=$1
arm=$2
replay_dir="$(cd "$(dirname "$0")" && pwd)"
cd "$archive_root/$arm"
export ARCH01_LINK_OUTPUT="$archive_root/$arm-links.ndjson"
node --import "$replay_dir/link-measurement.mjs" --input-type=module -e '
  import {build_hosted_bootstrap} from "./scripts/hosted-bootstrap-build.mjs";
  for (const deployment of [undefined, {extraction: []}]) await build_hosted_bootstrap("closed", deployment);
'
node --import "$replay_dir/link-measurement.mjs" --test --test-concurrency=1 \
  --test-name-pattern='qualified hosted receivers|maintains independent Part computations|unsigned hosted executable Query|pointer-driven CSS|cross-Library maintained execution|Visitor Data establishes' \
  tests/browser-local-hosted-release.dist.test.mjs \
  tests/ordinary-part-execution.dist.test.mjs \
  tests/maintained-graphics.dist.test.mjs \
  tests/bl07-maintained-execution.dist.test.mjs \
  tests/bl-visitor-regions.dist.test.mjs
