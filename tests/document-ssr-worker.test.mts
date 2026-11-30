import { HsonSchema as SchemaHandle } from "../src/api/schema/hson-schema.js";
import assert from "node:assert/strict";
import { hsonLiveMap } from "../src/api/livemap/index.ts";
import { Hson } from "../src/hson-authoring.ts";
import { encode_ssr_bootstrap } from "../src/api/ssr/index.ts";
import { repository_typescript_worker } from "./helpers/repository-typescript-worker.mts";
import { test } from "node:test";

await test("Document SSR Worker parity including large bootstrap and invalid admission", async () => {
  const map = hsonLiveMap.fromLibraries({ page: { document: `<main <p "worker"/>/>`, schema: SchemaHandle.fromHson(`<schema "hson:schema" type "document" tag "html" content <sequence [<tag "head" content "empty">, <tag "body" content <sequence [<tag "main" content <sequence [<tag "p" content "string">]>>]>>]>>`) } });
  const node = map.cut({ html: "page" });
  const largeMap = hsonLiveMap.fromLibraries({ page: { document: `<main "worker-large:${"x".repeat(5 * 1_024 * 1_024)}"/>`, schema: SchemaHandle.fromHson(`<schema "hson:schema" type "document" tag "html" content <sequence [<tag "head" content "empty">, <tag "body" content <sequence [<tag "main" content "string">]>>]>>`) } });
  const largeLibs = largeMap.cut({ html: "page" }).libs;
  const worker = await new Promise<Readonly<{
    html: string;
    libs: unknown;
    encoded: string;
    decoded: unknown;
    largeEncoded: string;
    largeDecoded: unknown;
    emptyAdmissionRejected: boolean;
    hasDocument: boolean;
  }>>((resolve, reject) => {
    const instance = repository_typescript_worker(new URL("./fixtures/document-ssr.worker.mts", import.meta.url));
    instance.once("message", resolve);
    instance.once("error", reject);
    instance.once("exit", (code) => {
      if (code !== 0) reject(new Error(`Document SSR Worker exited with code ${code}.`));
    });
  });

  assert.equal(worker.hasDocument, false);
  assert.equal(worker.html, node.html);
  assert.doesNotMatch(worker.html, /hson:quid|000005301/);
  assert.doesNotMatch(JSON.stringify(worker.libs), /000005301|"quid"/);
  assert.deepEqual(worker.libs, node.libs);
  assert.equal(worker.encoded, encode_ssr_bootstrap(node.libs));
  assert.deepEqual(worker.decoded, { kind: "libraries", bootstrap: node.libs });
  assert.equal(worker.largeEncoded, encode_ssr_bootstrap(largeLibs));
  assert.deepEqual(worker.largeDecoded, { kind: "libraries", bootstrap: largeLibs });
  assert.equal(worker.emptyAdmissionRejected, true);
  process.stdout.write("Document SSR Worker parity acceptance passed.\n");
});
