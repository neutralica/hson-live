import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { decode_ssr_bootstrap, encode_ssr_bootstrap } from "../../src/api/ssr/index.ts";
import { Hson, hsonTransform, type HsonSchema } from "../../src/index.ts";
import { encode_hosted_root } from "../../src/api/livemap/livemap.hosted.ts";
import { hson_schema_digest } from "../../src/api/schema/hson-schema.ts";
import { locus_projection_contract_digest } from "../../src/api/locus/locus.projection.ts";
import { locus_local_initializer_digest } from "../../src/api/locus/locus.local-initializer.ts";

export const MIB = 1_024 * 1_024;
const mode = process.argv[2];

if (mode === "--child") {
  const requestedEncodedBytes = Number(process.argv[3]);
  assert(Number.isSafeInteger(requestedEncodedBytes) && requestedEncodedBytes > 2_048);
  // Base64 expands each payload by 4/3. Account for the per-library envelope
  // as well so the 60 MiB case measures memory instead of failing setup.
  const payloadChunks = Math.ceil(requestedEncodedBytes * 3 / 4 / (2 * MIB));
  const hsonBytes = Math.floor(requestedEncodedBytes * 3 / 4) - 1_300 - 800 * payloadChunks;
  const schema: HsonSchema = Hson.schema`<hson:schema:data <object <'value' <string>>>>`;
  const schemaText = schema.toHson();
  const authority = { logicalMapId: "memory-map", incarnationId: "memory-incarnation" };
  const rootTemplate = encode_hosted_root(hsonTransform.fromJson({ value: "xxx" }).toNode()).payload;
  const contracts = [];
  const libraries = [];
  let remaining = hsonBytes - 10;
  for (let index = 0; remaining > 0; index += 1) {
    const size = Math.min(remaining, 2 * MIB);
    remaining -= size;
    const contract = { name: `large${String(index).padStart(3, "0")}`, mode: "data-object" as const,
      schema: schemaText, schemaDigest: hson_schema_digest(schema), rootCodec: "hson-exact-value" as const };
    contracts.push(contract);
    libraries.push({ ...contract, root: { format: "hson-exact-value" as const,
      payload: rootTemplate.replace('"xxx"', `"${"x".repeat(size)}"`) } });
  }
  const libs = { format: "hson-authority-projection-snapshot" as const, authority, revision: 0, projectionDigest: locus_projection_contract_digest(authority, contracts, [], []), libraries, systemFeatures: [], writableDocuments: [], system: null };
  const bootstrap = { format: "hson-locus-session-now" as const, sessionBinding: "0".repeat(32), libs, local: [], initializerDigest: locus_local_initializer_digest([]) };
  globalThis.gc?.();
  const baselineRssMiB = process.memoryUsage().rss / MIB;
  const encoded = encode_ssr_bootstrap(bootstrap);
  assert(encoded.length >= requestedEncodedBytes - 16_384 && encoded.length <= requestedEncodedBytes + 16_384,
    `Requested ${requestedEncodedBytes}, encoded ${encoded.length}.`);
  globalThis.gc?.();
  const decoded = decode_ssr_bootstrap(encoded);
  assert.equal(decoded.kind, "hosted-projection");
  if (decoded.kind !== "hosted-projection") throw new Error("Memory fixture decoded as the wrong family.");
  assert.equal(decoded.bootstrap.libs.libraries.length, libraries.length);
  globalThis.gc?.();
  assert.equal(encode_ssr_bootstrap(decoded.bootstrap), encoded);
  process.stdout.write(JSON.stringify({
    encodedBytes: encoded.length,
    baselineRssMiB,
    maxRssMiB: process.resourceUsage().maxRSS / 1_024,
    finalHeapMiB: process.memoryUsage().heapUsed / MIB,
  }));
  process.exit(0);
}

type Measurement = Readonly<{ encodedBytes: number; baselineRssMiB: number; maxRssMiB: number; finalHeapMiB: number }>;
export function measure(encodedMiB: number, heapMiB: number): Measurement {
  const child = spawnSync(process.execPath, [
    `--max-old-space-size=${heapMiB}`,
    "--expose-gc",
    "--import=tsx",
    fileURLToPath(import.meta.url),
    "--child",
    String(encodedMiB * MIB),
  ], { encoding: "utf8", maxBuffer: MIB });
  assert.equal(child.status, 0, `Memory child failed for ${encodedMiB} MiB under ${heapMiB} MiB heap:\n${child.stderr}`);
  return JSON.parse(child.stdout) as Measurement;
}
