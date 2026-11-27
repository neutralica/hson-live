import { HsonSchema as SchemaHandle } from "../../src/api/schema/hson-schema.js";
import { document_html } from "../helpers/document-library.mts";
import { strict_tagged_receiver_controls } from "../helpers/strict-tagged-receivers.mts";
import { parentPort } from "node:worker_threads";
import { Hson, decode_ssr_bootstrap, encode_ssr_bootstrap, hsonLiveMap, type HsonSchema } from "../../src/index.ts";
import { install_libraries_snapshot } from "../../src/api/livemap/index.ts";
import { parse_hson_exact_runtime } from "../../src/internal/exact-runtime-hson-codec.ts";
import { admit_exact_runtime_livemap_libraries } from "../../src/internal/exact-runtime-node-admission.ts";

const StateSchema: HsonSchema = Hson.schema`<hson:schema:data <object <'count' <number>>>>`;
const PageSchema: HsonSchema = SchemaHandle.fromHson(`<schema "hson:schema" type "document" tag "html" content <sequence [<tag "head" content "empty">, <tag "body" content <sequence [<tag "main" content <sequence [<tag "p" content "string">]>>]>>]>>`);
const map = admit_exact_runtime_livemap_libraries({
  state: { json: { count: 4 }, schema: StateSchema },
  omitted: { json: true },
  page: { document: parse_hson_exact_runtime('<html <head/> <body <main <p @000009711 "worker"/>/>/>/>', { allowTopLevelDocumentText: true }), schema: PageSchema },
});
const result = map.cut({ data: ["state"], documents: ["page"], html: "page" });
const encoded = encode_ssr_bootstrap(result.libs);
const installed = install_libraries_snapshot(result.libs).map;
const state = installed.data.must("state");
if (String(state.mode) === "document") throw new Error("Expected installed data Library.");
const runtime = hsonLiveMap.create();
const runtimeCommit = runtime.addLibraries({ runtimePage: { document: Hson.document`<main "worker"/>` },
  runtimeData: { json: true } }).commit;
const runtimeReplay = hsonLiveMap.create();
runtimeReplay.replay(runtimeCommit);
parentPort?.postMessage(Object.freeze({
  html: result.html,
  document: result.document,
  libs: result.libs,
  encoded,
  decoded: decode_ssr_bootstrap(encoded),
  revision: installed.rev,
  state: state.snap(),
  page: installed.doc.must("page").root(),
  hasDocument: "document" in globalThis,
  strictTagged: strict_tagged_receiver_controls(),
  runtimeAdmission: Object.freeze({ rev: runtime.rev, html: document_html(runtime.doc.must("runtimePage")),
    replayDigest: runtimeReplay.capture().registry.digest, digest: runtime.capture().registry.digest }),
}));
