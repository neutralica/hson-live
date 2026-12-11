import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { build_hosted_bootstrap } from "../scripts/hosted-bootstrap-build.mjs";
import { packedHsonFiles, unpackHson } from "./packed-hson.mjs";
import { create_test_event_emitter } from "./test-events.mjs";
import { hosted_delivery_cases } from "./hosted-delivery.cases.mts";

const events = create_test_event_emitter("continuation.hosted-bootstrap", undefined, import.meta.url);
events.case_begin("matched module", "Matched bootstrap is one browser asset");
const assets = [];
for (const profile of ["public", "ordinary"] as const) {
  const result = await build_hosted_bootstrap(profile);
  const [asset] = result.outputFiles;
  assert.ok(asset);
  assert.equal(asset.text, readFileSync(asset.path, "utf8"), "Published bootstrap differs from the source build");
  const [bundle] = Object.values(result.metafile.outputs);
  assert.ok(bundle);
  assert.equal(bundle.imports.length, 0);
  const included = Object.entries(bundle.inputs).filter(([, entry]) => entry.bytesInOutput > 0).map(([path]) => path);
  assert.equal(included.some(path => path.endsWith("/livetree/livetree.js")), false);
  assert.equal(included.some(path => /api\/livehost\/|locus\.(session|registry|aggregate\.authority)\.js|node_modules\/ws\//.test(path)), false);
  assets.push({ asset, file: profile === "ordinary" ? "dist/hosted-document-ordinary.js" : "dist/hosted-document.js" });
}

const temporary = mkdtempSync(resolve(tmpdir(), "hson-hosted-package-"));
try {
  const files = packedHsonFiles();
  assert.equal(files.some(path => /(?:^|\/)scout(?:[-/.]|$)/.test(path)), false);
  const root = unpackHson(temporary, "package");
  for (const [notice, source] of [
    ["LICENSE", "../LICENSE"],
    ["licenses/federicocarboni-saxe.txt", "../node_modules/@federicocarboni/saxe/LICENSE"],
  ]) {
    assert.ok(files.includes(notice), `Packed npm distribution is missing ${notice}`);
    assert.deepEqual(readFileSync(resolve(root, notice)), readFileSync(new URL(source, import.meta.url)));
  }
  for (const { asset, file } of assets) {
    assert.ok(files.includes(file));
    const installed = resolve(root, file);
    assert.equal(readFileSync(installed, "utf8"), asset.text);
    assert.deepEqual(Object.keys(await import(pathToFileURL(installed).href)), []);
  }
} finally {
  rmSync(temporary, { recursive: true, force: true });
}
events.case_end("matched module", "pass");

await hosted_delivery_cases();
events.terminal("pass");
