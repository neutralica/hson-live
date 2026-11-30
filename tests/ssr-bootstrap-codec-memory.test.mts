import assert from "node:assert/strict";
import { test } from "node:test";
import { MIB, measure } from "./fixtures/ssr-bootstrap-codec-memory.mts";

test("SSR bootstrap codec memory scales with payload size", () => {
  const small = measure(1.5, 256);
  const moderate = measure(6, 256);
  const constrained = measure(12, 256);
  const large = measure(26, 384);

  assert(constrained.encodedBytes > 11.19 * MIB);
  assert(large.encodedBytes > 25 * MIB);
  assert(small.maxRssMiB - small.baselineRssMiB < 115,
    `Small peak RSS grew ${(small.maxRssMiB - small.baselineRssMiB).toFixed(1)} MiB from its measured baseline.`);
  assert(moderate.maxRssMiB - moderate.baselineRssMiB < 190,
    `Moderate peak RSS grew ${(moderate.maxRssMiB - moderate.baselineRssMiB).toFixed(1)} MiB from its measured baseline.`);
  assert(constrained.maxRssMiB - constrained.baselineRssMiB < 260,
    `Constrained peak RSS grew ${(constrained.maxRssMiB - constrained.baselineRssMiB).toFixed(1)} MiB from its measured baseline.`);
  // Three post-calibration runs grew 346-356 MiB; 400 MiB leaves process noise
  // room while catching two additional 26 MiB buffers.
  assert(large.maxRssMiB - large.baselineRssMiB < 400,
    `Large peak RSS grew ${(large.maxRssMiB - large.baselineRssMiB).toFixed(1)} MiB from its measured baseline.`);
  // The old character-array/rope implementations exceeded these ceilings and
  // died under the 256 MiB heap. This generous slope tolerates CI RSS variance.
  assert((large.maxRssMiB - small.maxRssMiB) / 24.5 < 16, "Peak RSS did not scale proportionally to encoded size.");

  process.stdout.write(`SSR bootstrap codec memory acceptance passed: ${JSON.stringify({ small, moderate, constrained, large })}\n`);
});
