import { HsonSchema as SchemaHandle } from "../src/api/schema/hson-schema.js";
import { complete_html } from "./helpers/document-library.mts";
import { create_locus_fixture } from "./helpers/locus-definition-fixture.mts";
import { authority_definitions_from_catalog_fixture, authority_definitions_from_map_fixture } from "./helpers/locus-definition-fixture.mts";
import { bind_locus_websocket } from "../src/api/locus/locus.websocket.ts";
import { client_projection_map } from "./helpers/client-projection.mts";
import { decode_hosted_root } from "../src/api/livemap/livemap.hosted.ts";
import { test_application_catalog } from "./helpers/hosted-catalog.mts";
import assert from "node:assert/strict";
import { DocumentSsrError, Hson, hsonTransform, encode_ssr_bootstrap, decode_ssr_bootstrap, add_interaction, enable_interactions, hsonLiveMap, type HsonSchema } from "../src/index.ts";
import type { LocusWebSocketLike, Locus } from "../src/types/locus.types.ts";
import { install_libraries_snapshot } from "../src/api/livemap/index.ts";
import { internal_livemap_aggregate_authority } from "../src/api/livemap/livemap.internal.ts";
import { INTERACTION_RESERVED_LIBRARY_KEY } from "../src/internal/interaction-storage.ts";
import { parse_hson_exact_runtime } from "../src/internal/exact-runtime-hson-codec.ts";
import { admit_exact_runtime_livemap_libraries } from "../src/internal/exact-runtime-node-admission.ts";
import { create_test_event_emitter } from "./test-events.mjs";
import { detach_hson_root_value } from "../src/api/transform/utils/node-utils/detach-hson-root-value.ts";
import { canonical_hson_graph_equal } from "../src/core/canonical-hson-equal.ts";
import type { HsonNode } from "../src/core/types.ts";
import { orderedRootReconstructionFixtures, forbid_structural_js_enumeration } from "./fixtures/structural-json-order-fixtures.mts";

const StateSchema: HsonSchema = Hson.schema`<hson:schema:data <object <'count' <number>>>>`;
const PageSchema: HsonSchema = SchemaHandle.fromHson(`<schema "hson:schema" type "document" tag "html" content <sequence [<tag "head" content "empty">, <tag "body" content <sequence [<tag "main" attrs <props <title <optional "string">>> content <repeat <tag "item" content "empty">>>]>>]>>`);
const AdminSchema: HsonSchema = SchemaHandle.fromHson(`<schema "hson:schema" type "document" tag "html" content <sequence [<tag "head" content "empty">, <tag "body" content <sequence [<tag "aside" content "empty">]>>]>>`);
const QUID = "000009701";

const testEvents = create_test_event_emitter("libraries.ssr", undefined, import.meta.url);
let checks = 0;
async function check(name: string, run: () => void | Promise<void>): Promise<void> {
  testEvents.case_begin(name, name);
  try { await run(); testEvents.case_end(name, "pass"); }
  catch (error) { testEvents.case_end(name, "fail"); testEvents.terminal("fail"); throw error; }
  process.stdout.write(`ok ${++checks} - ${name}\n`);
}

function map_fixture(multiple = false) {
  return admit_exact_runtime_livemap_libraries({
    state: { json: { count: 0 }, schema: StateSchema },
    page: { document: parse_hson_exact_runtime(`<html <head/> <body <main title="zero" <item @${QUID}/>/>/>/>`, { allowTopLevelDocumentText: true }), schema: PageSchema },
    ...(multiple ? { admin: { document: "<html <head/> <body <aside/>/>/>", schema: AdminSchema } } : {}),
  });
}

function hosted_map_fixture(multiple = false) {
  return hsonLiveMap.fromLibraries({
    state: { json: { count: 0 }, schema: StateSchema },
    page: { document: '<main title="zero" <item/>/>', schema: PageSchema },
    ...(multiple ? { admin: { document: "<html <head/> <body <aside/>/>/>", schema: AdminSchema } } : {}),
  });
}

function expect_phase(phase: "select" | "realize", operation: () => unknown): void {
  assert.throws(operation, (cause) => cause instanceof DocumentSsrError && cause.phase === phase);
}

function data(map: ReturnType<typeof install_libraries_snapshot>["map"], name: string) {
  const selected = map.data.must(name);
  if (String(selected.mode) === "document") throw new Error(`Expected data Library ${name}.`);
  return selected;
}

function document(map: ReturnType<typeof install_libraries_snapshot>["map"], name: string) {
  const selected = map.doc.must(name);
  if (selected.mode !== "document") throw new Error(`Expected document Library ${name}.`);
  return selected;
}

async function authorized_session<TMap extends import("../src/types/livemap.types.ts").LiveMap>(locus: Locus<TMap>, libraries: string[]) {
  let receive: ((raw: string) => void) | undefined;
  let sessionId: string | undefined;
  const socket: LocusWebSocketLike = {
    send(raw) { const message = JSON.parse(raw); if (message.type === "session-created") sessionId = message.sessionId; },
    close() {},
    onMessage(listener) { receive = listener; return () => { receive = undefined; }; },
    onClose() { return () => {}; },
  };
  const close = bind_locus_websocket(locus, socket);
  receive?.(JSON.stringify({ type: "session-create", id: "ssr", projection: {
    libraries,
  } }));
  await new Promise<void>((resolve) => setImmediate(resolve));
  if (sessionId === undefined) throw new Error("Session authorization failed.");
  return { sessionId, close };
}

await check("capture and local install preserve the complete detached aggregate snapshot", () => {
  const map = map_fixture();
  enable_interactions(map);
  const snapshot = map.capture();
  const retained = JSON.stringify(snapshot);
  assert.equal(snapshot.revision, map.rev);
  assert.deepEqual(snapshot.registry.libraries.map((entry) => entry.name), [
    "state", "page", INTERACTION_RESERVED_LIBRARY_KEY,
  ]);
  assert.equal(snapshot.registry.libraries[2]?.scope, "hson-internal");
  map.data.must("state").at(["count"]).set(1);
  map.doc.must("page").at([1, 0]).asElement()!.attrs.set("title", "source-moved");
  assert.equal(JSON.stringify(snapshot), retained);

  const installed = install_libraries_snapshot(snapshot);
  assert.notEqual(installed.map, map);
  assert.notEqual(installed.map.doc.must("page"), map.doc.must("page"));
  assert.deepEqual(installed.map.capture(), snapshot);
  assert.equal(installed.map.rev, snapshot.revision);
  assert.equal(data(installed.map, "state").snap(["count"]), 0);
  assert.equal(document(installed.map, "page").at([1, 0]).asElement()!.attrs.get("title"), "zero");
  assert.throws(() => installed.map.data.must(INTERACTION_RESERVED_LIBRARY_KEY), /Library name .*must not contain/);
  data(installed.map, "state").at(["count"]).set(2);
  assert.equal(JSON.stringify(snapshot), retained);
});

await check("explicit HTML cut transfers all families by default", () => {
  const map = map_fixture();
  enable_interactions(map);
  const ssr = map.cut({ html: "page" });
  const repeated = map.cut({ html: "page" });
  assert.equal(ssr.document, "page");
  assert.equal(repeated.html, ssr.html);
  assert.deepEqual(repeated.libs, ssr.libs);
  assert.match(ssr.html, /^<!doctype html><html><head><\/head><body><main/);
  assert.equal(ssr.libs.libraries.length, 3);
  assert.equal(ssr.libs.registry.libraries.some((entry) => entry.name === "state"), true);
  assert.equal(ssr.libs.registry.libraries.some((entry) => entry.scope === "hson-internal"), true);
});

await check("HTML selection switches realization while retaining default state", () => {
  const map = map_fixture(true);
  const page = map.cut({ html: "page" });
  const admin = (map as import("../src/types/livemap.types.ts").LiveMap).cut({ html: "admin" });
  assert.equal(page.document, "page");
  assert.equal(admin.document, "admin");
  assert.match(page.html, /^<!doctype html><html><head><\/head><body><main/);
  assert.match(admin.html, /^<!doctype html><html><head><\/head><body><aside/);
  assert.deepEqual(page.libs, admin.libs);
  assert.equal(install_libraries_snapshot(page.libs).map.doc.must("admin").mode, "document");
  assert.throws(() => map.cut({ html: "state" } as any));
  assert.throws(() => map.cut({ html: "missing" } as any));
});

await check("hidden storage travels automatically and cannot be selected", () => {
  const map = map_fixture();
  enable_interactions(map);
  const ssr = map.cut({ html: "page" });
  assert.equal(ssr.document, "page");
  assert.throws(() => map.cut({ html: INTERACTION_RESERVED_LIBRARY_KEY } as any));
  const hidden = ssr.libs.registry.libraries.find((entry) => entry.name === INTERACTION_RESERVED_LIBRARY_KEY);
  assert.equal(hidden?.scope, "hson-internal");
});

await check("retired server QUID history stays outside local SSR/install", () => {
  const map = map_fixture();
  map.doc.must("page").at([1, 0]).at([0]).delete();
  const ssr = map.cut({ html: "page" });
  assert.equal("identity" in ssr.libs, false);
  assert.equal(JSON.stringify(ssr.libs).includes(QUID), false);
  assert.doesNotMatch(JSON.stringify(ssr.libs), /identityEpoch|issuedQuids|"quid"/);
  assert.doesNotMatch(ssr.html, /hson:quid/);
  assert.equal(ssr.html.includes(QUID), false);
  const installed = install_libraries_snapshot(ssr.libs).map;
  assert.equal("identity" in installed.capture(), false);
  assert.equal(installed.rev, ssr.libs.revision);
});

await check("schema and registry tampering fails closed", () => {
  const snapshot = map_fixture(true).cut().libs;
  const mutations: Array<(value: any) => void> = [
    (value) => { value.registry.libraries[0].schema = PageSchema; },
    (value) => { value.registry.libraries[0].schemaDigest = "0".repeat(64); },
    (value) => { value.registry.libraries[0].mode = "document"; },
    (value) => { value.registry.libraries[0].name = "renamed"; },
    (value) => { value.registry.libraries.reverse(); },
    (value) => { value.registryDigest = "0".repeat(64); },
  ];
  for (const mutate of mutations) {
    const tampered = structuredClone(snapshot) as any;
    mutate(tampered);
    assert.throws(() => install_libraries_snapshot(tampered));
  }
});

await check("cut retains its HTML, data and interactions after source mutation", () => {
  const map = map_fixture();
  enable_interactions(map);
  const before = map.capture();
  const ssr = map.cut({ html: "page" });
  map.doc.must("page").at([1, 0]).asElement()!.attrs.set("title", "one");
  map.data.must("state").at(["count"]).set(1);
  add_interaction(map, Object.freeze({
    id: "after-cut",
    subject: Object.freeze({ library: "page", path: [0, 0, 1, 0, 0, 0, 0] }),
    listener: Object.freeze({
      event: "click", target: "element", capture: false, once: false, passive: false,
      missingTarget: "ignore", preventDefault: false, stopPropagation: false, stopImmediatePropagation: false,
    }),
    kind: "browser",
    key: "noop",
    args: Hson.data.from(null),
  }));
  assert.deepEqual(ssr.libs, before);
  assert.match(ssr.html, /title="zero"/);
  assert.equal(data(install_libraries_snapshot(ssr.libs).map, "state").snap(["count"]), 0);
  assert.equal(map.rev, 3);
});

await check("state-only defaults and explicit family empties reconstruct as independent topologies", () => {
  const map = hsonLiveMap.fromLibraries({ state: { json: { count: 7 }, schema: StateSchema },
    page: { document: "<main/>", schema: PageSchema }, admin: { document: "<html <head/> <body <aside/>/>/>", schema: AdminSchema } });
  const names = (libs: import("../src/types/livemap.types.ts").LiveMapSnapshot) => libs.registry.libraries.map(entry => entry.name);
  assert.deepEqual(Object.keys(map.cut()), ["libs"]);
  assert.deepEqual(map.cut().libs, map.capture());
  const selections = [
    { options: { documents: [] }, names: ["state"] },
    { options: { data: [] }, names: ["page", "admin"] },
    { options: { data: [], documents: ["page"] }, names: ["page"] },
    { options: { data: ["state"], documents: ["admin"] }, names: ["state", "admin"] },
    { options: { data: [], documents: [] }, names: [] },
  ];
  for (const selection of selections) {
    const { libs } = (map as import("../src/types/livemap.types.ts").LiveMap).cut(selection.options);
    const expected = [...selection.names, INTERACTION_RESERVED_LIBRARY_KEY];
    assert.deepEqual(names(libs), expected);
    assert.deepEqual(libs.libraries.map(entry => entry.name), expected);
    assert.equal(libs.registryDigest, libs.registry.digest);
    assert.notEqual(libs.registryDigest, map.capture().registryDigest);
    assert.deepEqual(install_libraries_snapshot(libs).map.capture(), libs);
    assert.equal("htmlDocument" in libs, false);
  }
  assert.deepEqual(map.cut({ data: [], documents: ["admin", "page"] }).libs,
    map.cut({ data: [], documents: ["page", "admin"] }).libs);
});

await check("cut rejects invalid names, families, duplicates and HTML outside transferred documents", () => {
  const map = hsonLiveMap.fromLibraries({ state: { json: 1 }, page: { document: "<main/>" }, admin: { document: "<aside/>" } });
  const cut: (options: unknown) => unknown = options => map.cut(options as any);
  for (const options of [null, [], { data: "state" }, { documents: "page" }, { data: ["missing"] },
    { documents: ["missing"] }, { data: ["state", "state"] }, { documents: ["page", "page"] },
    { data: ["page"] }, { documents: ["state"] }, { data: [INTERACTION_RESERVED_LIBRARY_KEY] },
    { documents: [INTERACTION_RESERVED_LIBRARY_KEY] }, { html: "missing" }, { html: "state" },
    { html: INTERACTION_RESERVED_LIBRARY_KEY }, { html: 1 }, { documents: [], html: "page" },
    { documents: ["admin"], html: "page" }, { internal: [] }]) assert.throws(() => cut(options));
  assert.equal(map.rev, 0);
});

await check("HTML selection is normalized once before detached state capture", () => {
  const map = hsonLiveMap.fromLibraries({ page: { document: "<main/>" }, admin: { document: "<aside/>" } });
  let reads = 0;
  const options = { get html(): "page" | "admin" { reads += 1; return reads === 1 ? "page" : "admin"; } };
  const cut = map.cut(options);
  assert.equal(reads, 1);
  assert.equal(cut.document, "page");
  assert.equal(cut.html, complete_html("<main></main>"));
});

await check("runtime admissions and dynamic strings retain cut admission and reconstruction", () => {
  const map = hsonLiveMap.fromLibraries({ state: { json: 1 }, page: { document: "<main/>" } });
  map.addLibraries({ later: { document: "<aside/>" }, laterState: { json: 2 } });
  const selected = map.cut({ data: ["laterState"], documents: ["later"], html: "later" });
  const name: "later" = selected.document;
  assert.equal(name, "later");
  assert.equal(selected.html, complete_html("<aside></aside>"));
  assert.deepEqual(selected.libs.registry.libraries.map(entry => entry.name), ["later", "laterState", INTERACTION_RESERVED_LIBRARY_KEY]);
  assert.deepEqual(install_libraries_snapshot(selected.libs).map.cut().libs, selected.libs);
  const documentName: string = "page";
  const dataName: string = "laterState";
  assert.equal(map.cut({ data: [dataName], documents: [documentName], html: documentName }).html, complete_html("<main></main>"));
  for (const invalid of ["missing", "state", INTERACTION_RESERVED_LIBRARY_KEY]) {
    const dynamicName: string = invalid;
    assert.throws(() => map.cut({ documents: [dynamicName], html: dynamicName }));
  }
  assert.throws(() => map.cut({ data: [documentName] }));
  assert.equal(map.rev, 1);
});

await check("interaction storage follows selected documents and preserves the empty canonical store", () => {
  const map = hsonLiveMap.fromLibraries({ state: { json: 1 }, page: { document: "<main <button/>/>" }, admin: { document: "<aside <button/>/>" } });
  assert.equal(map.cut({ data: [], documents: [] }).libs.libraries.length, 1);
  for (const library of ["page", "admin"]) add_interaction(map, {
    id: `${library}-click`, subject: { library, path: [0, 0, 1, 0, 0, 0, 0] },
    listener: { event: "click", target: "element", capture: false, once: false, passive: false,
      missingTarget: "ignore", preventDefault: false, stopPropagation: false, stopImmediatePropagation: false },
    kind: "browser", key: "noop", args: Hson.data.from(null),
  });
  const descriptors = (libs: import("../src/types/livemap.types.ts").LiveMapSnapshot) => {
    const installed = install_libraries_snapshot(libs).map;
    const aggregate = internal_livemap_aggregate_authority(installed);
    const system = aggregate.systemState(INTERACTION_RESERVED_LIBRARY_KEY);
    assert.ok(system);
    return hsonTransform.fromNode(detach_hson_root_value(aggregate.systemRoot(system))).toJson().serialize();
  };
  const selected = map.cut({ data: [], documents: ["page"] });
  assert.deepEqual(selected.libs.registry.libraries.map(entry => entry.name), ["page", INTERACTION_RESERVED_LIBRARY_KEY]);
  assert.match(descriptors(selected.libs), /page-click/);
  assert.doesNotMatch(descriptors(selected.libs), /admin-click/);
  const empty = map.cut({ data: [], documents: [] });
  assert.equal(empty.libs.libraries.length, 1);
  assert.equal(empty.libs.registry.libraries[0]?.scope, "hson-internal");
  assert.deepEqual(JSON.parse(descriptors(empty.libs)), { descriptors: [] });
  assert.deepEqual(install_libraries_snapshot(empty.libs).map.capture(), empty.libs);
  assert.equal(empty.libs.revision, map.rev);
});

await check("subset contracts retain the Schema fixed at admission", () => {
  const map = hsonLiveMap.fromLibraries({ state: { json: { count: 3 }, schema: StateSchema }, page: { document: "<main/>" } });
  const before = map.cut({ documents: [] });
  data(map, "state").at(["count"]).set(4);
  const { libs } = map.cut({ documents: [] });
  assert.equal(libs.revision, map.rev);
  assert.equal(libs.libraries[0]?.schema, StateSchema.toHson());
  assert.equal(libs.registryDigest, before.libs.registryDigest);
  assert.equal(libs.libraries[0]?.schemaDigest, libs.registry.libraries[0]?.schemaDigest);
  const installed = install_libraries_snapshot(libs).map;
  assert.equal(data(installed, "state").schema.get().toHson(), StateSchema.toHson());
  assert.throws(() => data(installed, "state").at(["count"]).set("invalid"));
});

await check("aggregate-scale roots are consumable without changing ordinary exact-value limits", () => {
  const payload = "x".repeat(5 * 1024 * 1024);
  const map = hsonLiveMap.fromLibraries({ large: { json: { payload } }, page: { document: `<main "${payload}"/>` }, omitted: { json: false } });
  assert.equal(map.doc.must("page").render(), complete_html(`<main>${payload}</main>`));
  const cut = map.cut({ data: ["large"], documents: ["page"], html: "page" });
  assert.ok(cut.libs.libraries.slice(0, 2).every(entry => entry.root.payload.length > 4 * 1024 * 1024));
  assert.equal(cut.libs.libraries.at(-1)?.name, INTERACTION_RESERVED_LIBRARY_KEY);
  const installed = install_libraries_snapshot(cut.libs).map;
  assert.deepEqual(installed.cut().libs.registry, cut.libs.registry);
  assert.equal(data(installed, "large").snap(["payload"]), payload);
  assert.equal(document(installed, "page").render(), cut.html);
  installed.restore(cut.libs);
  assert.equal(data(installed, "large").snap(["payload"]), payload);
  const encoded = encode_ssr_bootstrap(cut.libs);
  const decoded = decode_ssr_bootstrap(encoded);
  assert.equal(decoded.kind, "libraries");
  assert.deepEqual(decoded.bootstrap, cut.libs);
  const root = cut.libs.libraries[0]!.root;
  assert.throws(() => decode_hosted_root(root), /bound|limit/i);
});

await check("hosted rendering preserves its fence and produces the existing aggregate recovery cursor", async () => {
  const map = hosted_map_fixture();
  enable_interactions(map);
  const locus = create_locus_fixture({ ...authority_definitions_from_map_fixture(map, test_application_catalog(map)), authorizeProjection: () => ({ libraries: ["state", "page"] }) });
  const session = await authorized_session(locus, ["state", "page"]);
  const ssr = locus.session.get(session.sessionId)!.now({ html: "page" });
  assert.equal(ssr.document, "page");
  assert.equal(ssr.libs.authority.logicalMapId, locus.logicalMapId);
  assert.equal(ssr.libs.authority.incarnationId, locus.incarnationId);
  const installed = client_projection_map({ authority: ssr.libs, local: {} });
  assert.equal(installed.rev, 0);
  session.close();
  locus.dispose();
});

await check("every admitted document satisfies parser realization before selection", async () => {
  const map = hsonLiveMap.fromLibraries({ page: { document: "<main/>" } });
  const before = map.capture();
  assert.throws(() => map.addLibraries({ broken: { document: '<p <div "direct DOM only"/>/>' } }), /implicitly close/);
  assert.deepEqual(map.capture(), before);
  assert.equal(map.cut({ html: "page" }).document, "page");
});

await check("HTML cut retains complete transferable state", async () => {
  const map = map_fixture();
  enable_interactions(map);
  const rendered = map.cut({ html: "page" });
  assert.deepEqual(Object.keys(rendered).sort(), ["document", "html", "libs"]);
  assert.equal(rendered.document, "page");
  assert.equal(rendered.libs.registry.libraries.some((entry) => entry.name === "state"), true);
  assert.equal(rendered.libs.registry.libraries.some((entry) => entry.scope === "hson-internal"), true);
  map.data.must("state").at(["count"]).set(1);
  assert.equal(data(install_libraries_snapshot(rendered.libs).map, "state").snap(["count"]), 0);
  assert.equal(typeof encode_ssr_bootstrap(rendered.libs), "string");
  const hostedMap = hosted_map_fixture();
  const locus = create_locus_fixture({ ...authority_definitions_from_map_fixture(hostedMap, test_application_catalog(hostedMap)), authorizeProjection: () => ({ libraries: ["state", "page"] }) });
  const session = await authorized_session(locus, ["state", "page"]);
  const hosted = locus.session.get(session.sessionId)!.now({ html: "page" });
  assert.equal(hosted.document, "page");
  assert.equal(hosted.libs.libraries.some((entry) => entry.name === "state"), true);
  assert.equal(typeof encode_ssr_bootstrap(hosted), "string");
  session.close();
  locus.dispose();
});

await check("Libraries rendering selection and hosted cuts preserve the aggregate fence", async () => {
  const map = map_fixture(true);
  assert.notEqual(map.cut({ html: "page" }).html, (map as import("../src/types/livemap.types.ts").LiveMap).cut({ html: "admin" }).html);
  const hostedMap = hosted_map_fixture(true);
  const locus = create_locus_fixture({ ...authority_definitions_from_map_fixture(hostedMap, test_application_catalog(hostedMap)), authorizeProjection: () => ({ libraries: ["page", "admin"] }) });
  const session = await authorized_session(locus, ["page", "admin"]);
  assert.deepEqual(Object.keys(locus.session.get(session.sessionId)!.now()).sort(), ["format", "initializerDigest", "libs", "local", "sessionBinding"]);
  const cut = locus.session.get(session.sessionId)!.now({ html: "page" });
  assert.equal(cut.libs.revision, hostedMap.rev);
  session.close();
  locus.dispose();
});

for (const fixture of orderedRootReconstructionFixtures) {
  await check(`SSR cut and bootstrap retain independent source order: ${fixture.id}`, () => {
    const expected: HsonNode = { $_tag: "_hson_root", $_content: [fixture.graph] };
    const source = hsonLiveMap.fromLibraries({ state: { json: Hson.data.fromSource(fixture.expectedJson) }, page: { document: "<main/>" } });
    assert.equal(canonical_hson_graph_equal(source.data.must("state").root(), expected), true);
    const cut = source.cut({ html: "page" });
    const decoded = decode_ssr_bootstrap(encode_ssr_bootstrap(cut.libs));
    assert.equal(decoded.kind, "libraries");
    assert.deepEqual(decoded.bootstrap, cut.libs);
    const stop = forbid_structural_js_enumeration();
    try {
      const installed = install_libraries_snapshot(decoded.bootstrap).map;
      assert.equal(canonical_hson_graph_equal(installed.data.must("state").root(), expected), true);
      assert.deepEqual(installed.cut().libs.libraries.find(entry => entry.name === "state")?.root,
        cut.libs.libraries.find(entry => entry.name === "state")?.root);
      assert.equal(document(installed, "page").render(), cut.html);
    } finally { stop(); }
  });
}

process.stdout.write(`1..${checks}\n`);
testEvents.terminal("pass");
