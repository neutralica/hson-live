import assert from "node:assert/strict";
import { test } from "node:test";
import { MIB, measure } from "./fixtures/ssr-bootstrap-codec-memory.mts";

test("SSR bootstrap codec memory stays bounded near the admission limit", () => {
  const nearLimit = measure(60, 1_024);
  assert(nearLimit.encodedBytes > 59 * MIB);
  // Measured setup RSS absorbs Node/tsx startup and allocator variation. The
  // 725 MiB growth ceiling is below the cost of another two full-size copies.
  assert(nearLimit.maxRssMiB - nearLimit.baselineRssMiB < 725,
    `Near-limit peak RSS grew ${(nearLimit.maxRssMiB - nearLimit.baselineRssMiB).toFixed(1)} MiB from its measured baseline.`);
  process.stdout.write(`SSR bootstrap near-limit memory acceptance passed: ${JSON.stringify(nearLimit)}\n`);
});
