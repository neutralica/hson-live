import assert from "node:assert/strict";
import { writeFile } from "node:fs/promises";
import { decodeClosedRecord } from "../../src/api/echo/closed/closed-recovery.js";
import { encode_downstream_message } from "../../src/api/locus/locus.semantic-codec.internal.ts";
import { HOSTED_MAX_SNAPSHOT_BYTES } from "../../src/api/livemap/livemap.hosted-limits.internal.ts";
import { DEFAULT_LOCUS_HOSTED_AGGREGATE_MAX_WIRE_BYTES } from "../../src/api/locus/locus.aggregate.protocol.ts";

const evidence = [];
for (const [type, key, limit, negotiated] of [
  ["closed-update", "frame", 4096, 4096],
  ["closed-update", "frame", DEFAULT_LOCUS_HOSTED_AGGREGATE_MAX_WIRE_BYTES, DEFAULT_LOCUS_HOSTED_AGGREGATE_MAX_WIRE_BYTES],
  ["closed-cut", "cut", HOSTED_MAX_SNAPSHOT_BYTES, 4096],
]) {
  const seed = { type, id: "test", [key]: '雪"\\' };
  const overhead = Buffer.byteLength(encode_downstream_message(seed, Number.MAX_SAFE_INTEGER));
  seed[key] += "x".repeat(limit - overhead);
  const raw = encode_downstream_message(seed, limit);
  assert.equal(Buffer.byteLength(raw), limit);
  assert.equal(decodeClosedRecord(raw, negotiated)[key], seed[key]);
  seed[key] += "x";
  assert.throws(() => encode_downstream_message(seed, limit), /byte limit/u);
  const oversize = encode_downstream_message(seed, Number.MAX_SAFE_INTEGER);
  assert.throws(() => decodeClosedRecord(oversize, negotiated), /byte budget/u);
  evidence.push({ type, negotiated, acceptedBytes: limit, refusedBytes: limit + 1 });
}
await writeFile(process.argv[2], JSON.stringify(evidence,null,2)+"\n");
