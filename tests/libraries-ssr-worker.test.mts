import { HsonSchema as SchemaHandle } from "../src/api/schema/hson-schema.js";
import assert from "node:assert/strict";
import { strict_tagged_receiver_controls } from "./helpers/strict-tagged-receivers.mts";
import { Hson, encode_ssr_bootstrap, hsonLiveMap, type HsonSchema } from "../src/index.ts";
import { install_libraries_snapshot } from "../src/api/livemap/index.ts";
import { repository_typescript_worker } from "./helpers/repository-typescript-worker.mts";
import { parse_hson_exact_runtime } from "../src/internal/exact-runtime-hson-codec.ts";
import { admit_exact_runtime_livemap_libraries } from "../src/internal/exact-runtime-node-admission.ts";
import { test } from "node:test";

await test("Libraries SSR state and page parity in Node and Worker", async () => {
  const StateSchema: HsonSchema = Hson.schema`<hson:schema:data <object <'count' <number>>>>`;
  const PageSchema: HsonSchema = SchemaHandle.fromHson(`<schema "hson:schema" type "document" tag "html" content <sequence [<tag "head" content "empty">, <tag "body" content <sequence [<tag "main" content <sequence [<tag "p" content "string">]>>]>>]>>`);
  const map = admit_exact_runtime_livemap_libraries({
    state: { json: { count: 4 }, schema: StateSchema },
    omitted: { json: true },
    page: { document: parse_hson_exact_runtime('<html <head/> <body <main <p @000009711 "worker"/>/>/>/>', { allowTopLevelDocumentText: true }), schema: PageSchema },
  });
  const node = map.cut({ data: ["state"], documents: ["page"], html: "page" });
  const installed = install_libraries_snapshot(node.libs).map;
  const state = installed.data.must("state");
  if (String(state.mode) === "document") throw new Error("Expected installed data Library.");
  const worker = await new Promise<any>((resolve, reject) => {
    const instance = repository_typescript_worker(new URL("./fixtures/libraries-ssr.worker.mts", import.meta.url));
    instance.once("message", resolve);
    instance.once("error", reject);
    instance.once("exit", (code) => { if (code !== 0) reject(new Error(`Libraries SSR Worker exited with code ${code}.`)); });
  });

  assert.equal(worker.hasDocument, false);
  assert.deepEqual(worker.strictTagged, strict_tagged_receiver_controls());
  assert.deepEqual(worker.strictTagged, { snapshotRejections: 5, actionRejections: 14, replayRejections: 7 });
  assert.deepEqual(worker.runtimeAdmission, {
    rev: 1, html: "<!doctype html><html><head></head><body><main>worker</main></body></html>", digest: worker.runtimeAdmission.digest,
    replayDigest: worker.runtimeAdmission.digest,
  });
  assert.equal(worker.html, node.html);
  assert.doesNotMatch(worker.html, /hson:quid|000009711/);
  assert.doesNotMatch(JSON.stringify(worker.libs), /000009711|identityEpoch|issuedQuids|"identity"|"quid"/);
  assert.equal(worker.document, node.document);
  assert.deepEqual(worker.libs, node.libs);
  assert.equal(worker.encoded, encode_ssr_bootstrap(node.libs));
  assert.deepEqual(worker.decoded, { kind: "libraries", bootstrap: node.libs });
  assert.equal(worker.revision, installed.rev);
  assert.deepEqual(worker.state, state.snap());
  assert.deepEqual(worker.page, installed.doc.must("page").root());
  process.stdout.write("Libraries SSR Node/Worker parity acceptance passed.\n");
});
