import { appendFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { createHash } from "node:crypto";
import { brotliCompressSync, gzipSync } from "node:zlib";
import { basename } from "node:path";
import assert from "node:assert/strict";

const output = process.env.ARCH01_LINK_OUTPUT;
assert.ok(output);
const seen = new Set();
const digest = bytes => createHash("sha256").update(bytes).digest("hex");
globalThis.__arch01CaptureLink = (profile, deployment, asset) => {
  const plan = profile === "browser-local" ? JSON.parse(deployment.plan) : undefined;
  const bytes = asset.outputFiles[0].contents;
  const sha256 = digest(bytes);
  if (seen.has(sha256)) return;
  seen.add(sha256);
  const modules = Object.fromEntries(Object.entries(Object.values(asset.metafile.outputs)[0].inputs)
    .filter(([, info]) => info.bytesInOutput > 0).map(([name, info]) => [name, info.bytesInOutput])
    .sort(([left], [right]) => left.localeCompare(right)));
  appendFileSync(output, JSON.stringify({fixture: basename(process.argv[1] ?? "stock"), profile,
    sha256, extraction: deployment?.extraction, planSha256: plan === undefined ? undefined : digest(deployment.plan),
    plan: plan === undefined ? undefined : {route: plan.route, document: plan.document, scoped: plan.extraction,
      definitions: plan.definitions.map(({name, signature}) => [name, signature !== undefined]),
      events: plan.query?.events.length, querySites: plan.query?.sites.length, late: plan.query?.parts !== undefined,
      graphSites: plan.graph?.sites.length, draft: plan.graph?.edit !== undefined, regions: plan.graph?.regions?.length},
    raw: bytes.length, gzip: gzipSync(bytes).length, gzip9: gzipSync(bytes, {level: 9}).length,
    brotli: brotliCompressSync(bytes).length, modules}) + "\n");
};
registerHooks({
  load(url, context, nextLoad) {
    const loaded = nextLoad(url, context);
    if (!url.endsWith("/scripts/hosted-bootstrap-build.mjs")) return loaded;
    const source = String(loaded.source);
    const anchor = "  return asset;\n}";
    assert.equal(source.split(anchor).length, 2);
    return {...loaded, source: source.replace(anchor, "  globalThis.__arch01CaptureLink(profile, deployment, asset);\n" + anchor)};
  },
});
