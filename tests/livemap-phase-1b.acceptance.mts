import { orderedRootReconstructionFixtures, forbid_structural_js_enumeration } from "./fixtures/structural-json-order-fixtures.mts";
import { corrupt_tagged_payload } from "./helpers/tagged-codec-fixture.mts";
import { canonical_hson_graph_equal } from "../src/core/canonical-hson-equal.ts";
import type { HsonNode } from "../src/core/types.ts";
import { document_html, complete_html } from "./helpers/document-library.mts";
import assert from "node:assert/strict";
import { ANY_DATA, ANY_DOCUMENT, Hson, add_interaction, enable_interactions, hsonLiveMap } from "../src/index.ts";
import { install_libraries_snapshot, type LiveMapCommit } from "../src/api/livemap/index.ts";
import { internal_livemap_aggregate_authority } from "../src/api/livemap/livemap.internal.ts";
import { livemap_identity_epoch_accounting } from "../src/api/livemap/livemap.identity-epoch.ts";
import { INTERACTION_RESERVED_LIBRARY_KEY } from "../src/internal/interaction-storage.ts";
import { is_Node } from "../src/core/node-guards.ts";
import { parse_hson } from "../src/api/transform/parsers/parse-hson.ts";
import { create_test_event_emitter } from "./test-events.mjs";

export const HSON_LIVE_TEST_METADATA = Object.freeze({
  id: "livemap-phase-1b",
  title: "Local LiveMap library admission",
  category: "LiveMap",
  runtime: "node",
  tags: Object.freeze(["livemap", "topology", "capture", "replay"]),
});

const events = create_test_event_emitter("livemap-phase-1b");
function check(name: string, run: () => void): void {
  events.case_begin(name, name);
  try { run(); events.case_end(name, "pass"); }
  catch (error) {
    events.diagnostic(name, "assertion", error instanceof Error ? error.message : "Check failed.");
    events.case_end(name, "fail"); events.terminal("fail"); throw error;
  }
}

const page = Hson.document`<main "Hello"/>`;

check("missing library fails at lookup", () => {
  const map = hsonLiveMap.create();
  assert.throws(() => map.data.must("missing"), /Unknown LiveMap Library "missing"/);
});

check("map admission keeps one map and commit evidence", () => {
  const map = hsonLiveMap.create();
  const original = map;
  const commits: LiveMapCommit[] = [];
  const stop = map.commits.observe((commit) => { commits.push(commit); });
  map.addLibraries({ home: { document: page } });
  assert.equal(map, original);
  assert.equal(map.rev, 1);
  assert.equal(map.doc.must("home").mode, "document");
  const home = map.doc.must("home");
  map.addLibraries({ state: { json: { count: 0 } } });
  assert.equal(map.rev, 2);
  assert.equal(map.doc.must("home"), home);
  const state = map.data.must("state");
  if (String(state.mode) === "document") throw new Error("Expected a data Library.");
  assert.deepEqual(state.snap(), { count: 0 });
  assert.throws(() => Reflect.get(state, "css"), /data Library; document CSS is unavailable/);
  assert.equal("add" in map.data, false);
  assert.equal("addLibraries" in hsonLiveMap, false);
  const beforeFailure = map.capture();
  const duplicateName: string = "home";
  assert.throws(() => map.addLibraries({
    extra: { json: 1 }, [duplicateName]: { json: 2 },
  }), /duplicated/);
  assert.deepEqual(map.capture(), beforeFailure);
  assert.equal(commits.length, 2);
  map.doc.must("home").css.stylesheet("body { margin: 0; }");
  assert.match(map.doc.must("home").css.snapshot(), /margin/);
  assert.equal(commits.length, 3);
  const styled = map.capture();
  const replayed = hsonLiveMap.create();
  for (const commit of commits) replayed.replay(commit);
  assert.deepEqual(replayed.capture(), styled);
  const foreign = hsonLiveMap.fromLibraries({ other: { json: 1 } }).capture();
  assert.throws(() => map.restore(foreign), /current Library topology/);
  assert.deepEqual(map.capture(), styled);
  map.restore(styled);
  assert.deepEqual(map.capture(), styled);
  stop();
});

check("empty map admits a document and data atomically with top Schemas", () => {
  const map = hsonLiveMap.create();
  const before = map.capture();
  const observations: Array<{ rev: number; names: string[] }> = [];
  const stop = map.commits.observe((commit) => observations.push({
    rev: commit.rev, names: map.capture().registry.libraries.map((entry) => entry.name),
  }));
  const commit = map.addLibraries({ page: { document: page }, state: { json: { count: 0 } } }).commit;
  stop();
  assert.deepEqual([commit.prevRev, commit.rev, commit.changed], [0, 1, true]);
  assert.equal(commit.operations.length, 1);
  const operation = commit.operations[0]?.operation;
  assert.equal(operation !== undefined && "kind" in operation && operation.kind, "library-add");
  assert.deepEqual(observations, [{ rev: 1, names: ["page", "state", INTERACTION_RESERVED_LIBRARY_KEY] }]);
  assert.equal(map.doc.must("page").schema.get(), ANY_DOCUMENT);
  assert.equal(map.data.must("state").schema.get(), ANY_DATA);
  const explicit = hsonLiveMap.create();
  explicit.addLibraries({ page: { document: page, schema: ANY_DOCUMENT },
    state: { json: { count: 0 }, schema: ANY_DATA } });
  assert.equal(explicit.capture().registry.digest, map.capture().registry.digest);
  assert.equal(document_html(map.doc.must("page")), complete_html("<main>Hello</main>"));
  assert.notEqual(map.capture().registry.digest, before.registry.digest);
  assert.equal(map.capture().revision, 1);
  let emptyObservations = 0;
  const stopEmpty = map.commits.observe(() => { emptyObservations += 1; });
  assert.deepEqual(map.addLibraries({}).commit.operations, []);
  stopEmpty();
  assert.equal(map.rev, 1);
  assert.equal(emptyObservations, 0);
});

check("existing handles survive unrelated admission and explicit Schema governs", () => {
  const schema = Hson.schema`<hson:schema:data <object <'count' <number>>>>`;
  const map = hsonLiveMap.fromLibraries({ state: { json: { count: 2 } } });
  const state = map.data.must("state");
  const root = state.at([]);
  const epoch = livemap_identity_epoch_accounting(state).epoch;
  const commit = map.addLibraries({ page: { document: page }, exact: { json: { count: 4 }, schema } }).commit;
  assert.equal(commit.rev, 1);
  assert.equal(map.data.must("state"), state);
  assert.equal(livemap_identity_epoch_accounting(state).epoch, epoch);
  assert.deepEqual(root.snap(), { count: 2 });
  assert.deepEqual(state.snap(), { count: 2 });
  assert.equal(map.data.must("exact").schema.get(), schema);
  assert.throws(() => map.addLibraries({ invalid: { json: { count: "no" }, schema } }), /Schema|number/i);
  assert.equal(map.rev, 1);
});

check("primitive data families remain scalar under runtime admission", () => {
  const map = hsonLiveMap.create();
  const commit = map.addLibraries({
    text: { json: "hello" }, number: { json: 3 }, flag: { json: true }, empty: { json: null },
  }).commit;
  assert.equal(commit.rev, 1);
  for (const [name, value, mode] of [
    ["text", "hello", "data-string"], ["number", 3, "data-number"],
    ["flag", true, "data-boolean"], ["empty", null, "data-null"],
  ] as const) {
    const selected = map.data.must(name);
    if (!("snap" in selected)) throw new Error("Expected data Library.");
    assert.deepEqual(selected.snap(), value);
    assert.equal(selected.mode, mode);
    assert.equal(selected.at([]).kind(), "scalar");
  }
});

check("failed admission leaves revision, registry, observers and identity alone", () => {
  const map = hsonLiveMap.fromLibraries({ existing: { json: { count: 1 } } });
  const old = map.data.must("existing");
  const baseline = map.capture();
  const epoch = livemap_identity_epoch_accounting(old);
  let observations = 0;
  const stop = map.commits.observe(() => { observations += 1; });
  const narrow = Hson.schema.fromHson(`<schema "hson:schema" type "document" tag "html" content <sequence [<tag "head" content "empty">, <tag "body" content <sequence [<tag "main" content "empty">]>>]>>` as Parameters<typeof Hson.schema.fromHson>[0]);
  const claimed = parse_hson("<main/>", { allowTopLevelDocumentText: true });
  const child = claimed.$_content[0];
  if (!is_Node(child)) throw new Error("Expected document child.");
  child.$_meta = { quid: "000009111" };
  const bad: unknown[] = [
    { existing: { json: 2 } },
    { "@hson/canonical-interactions": { json: {} } },
    { invalid: { json: undefined } },
    { wrong: { json: 1, schema: ANY_DOCUMENT } },
    { wrong: { document: "<main/>", schema: ANY_DATA } },
    { wrong: { document: "<article/>", schema: narrow } },
    { claimed: { document: claimed } },
    { valid: { json: 1 }, invalid: { document: "<article/>", schema: narrow } },
  ];
  for (const [index, input] of bad.entries()) {
    assert.throws(() => map.addLibraries(input as never), /./, `Failure case ${index} was admitted.`);
    assert.deepEqual(map.capture(), baseline);
    assert.equal(map.data.must("existing"), old);
    assert.deepEqual(livemap_identity_epoch_accounting(old), epoch);
    assert.equal(observations, 0);
  }
  stop();
});

check("portable replay and fresh install preserve topology guarantees", () => {
  const map = hsonLiveMap.create();
  const before = map.capture();
  const commit = map.addLibraries({ page: { document: page }, state: { json: { count: 0 } } }).commit;
  const after = map.capture();
  const installed = install_libraries_snapshot(after).map;
  assert.equal(installed.rev, 1);
  assert.equal(installed.capture().registry.digest, after.registry.digest);
  assert.equal(document_html(installed.doc.must("page")), complete_html("<main>Hello</main>"));
  const replayed = hsonLiveMap.create();
  const replayCommit = replayed.replay(JSON.parse(JSON.stringify(commit)));
  assert.deepEqual(replayCommit.operations, commit.operations);
  assert.equal(replayed.capture().registry.digest, after.registry.digest);
  const invalidReplay = JSON.parse(JSON.stringify(commit));
  invalidReplay.operations[0].operation.libraries[0].mode = "data-object";
  const rejectedReplica = hsonLiveMap.create();
  const rejectedBefore = rejectedReplica.capture();
  assert.throws(() => rejectedReplica.replay(invalidReplay));
  assert.deepEqual(rejectedReplica.capture(), rejectedBefore);
  const oldPage = map.doc.must("page");
  assert.throws(() => map.restore(before), /current Library topology/);
  assert.deepEqual(map.capture(), after);
  assert.equal(map.doc.must("page"), oldPage);
  assert.deepEqual(install_libraries_snapshot(before).map.capture(), before);
  const invalidRestore = JSON.parse(JSON.stringify(after));
  invalidRestore.libraries[0].root.payload = "<not-valid";
  assert.throws(() => map.restore(invalidRestore));
  assert.deepEqual(map.capture(), after);
  map.restore(after);
  assert.equal(map.rev, 1);
  assert.equal(map.capture().registry.digest, after.registry.digest);
  assert.equal(document_html(map.doc.must("page")), complete_html("<main>Hello</main>"));
  assert.equal(map.doc.must("page"), oldPage);
});

check("topology tagged payload contradictions reject atomically and valid retry succeeds", () => {
  const source = hsonLiveMap.fromLibraries({ existing: { json: { count: 1 } } });
  const target = install_libraries_snapshot(source.capture()).map;
  const existing = target.data.must("existing");
  const before = target.capture();
  const epoch = livemap_identity_epoch_accounting(existing);
  let published = 0;
  const stop = target.commits.observe(() => { published += 1; });
  const valid = source.addLibraries({ added: { json: { items: ["a", "b"] } } }).commit;
  const operation = valid.operations[0];
  assert.ok(operation && "kind" in operation.operation && operation.operation.kind === "library-add");
  for (const kind of ["empty metadata", "nested empty metadata", "permuted array"] as const) {
    const invalid = { ...valid, operations: [{ ...operation, operation: { ...operation.operation,
      libraries: operation.operation.libraries.map(entry => ({ ...entry, root: { ...entry.root,
        payload: corrupt_tagged_payload(entry.root.payload, kind) } })) } }] };
    assert.throws(() => target.replay(invalid));
    assert.deepEqual(target.capture(), before);
    assert.equal(target.data.must("existing"), existing);
    assert.deepEqual(livemap_identity_epoch_accounting(existing), epoch);
    assert.equal(published, 0);
  }
  target.replay(valid);
  assert.equal(published, 1);
  assert.equal(target.data.must("existing"), existing);
  assert.equal(canonical_hson_graph_equal(target.data.must("added").root(), source.data.must("added").root()), true);
  stop();
});

check("forward replay and compatible restore preserve shared library handles", () => {
  const source = hsonLiveMap.fromLibraries({ state: { json: { count: 1 } } });
  const initial = source.capture();
  const state = source.data.must("state");
  const transition = source.addLibraries({ page: { document: page } }).commit;
  const later = source.capture();
  const replica = install_libraries_snapshot(initial).map;
  replica.replay(transition);
  assert.equal(replica.capture().registry.digest, later.registry.digest);
  assert.throws(() => source.restore(initial), /current Library topology/);
  assert.equal(source.data.must("state"), state);
  assert.deepEqual(source.capture(), later);
  assert.deepEqual(install_libraries_snapshot(initial).map.capture(), initial);
  source.restore(later);
  assert.equal(source.data.must("state"), state);
  assert.deepEqual(state.snap(), { count: 1 });
});

check("interaction state can target a document admitted after enabling it", () => {
  const map = hsonLiveMap.create();
  enable_interactions(map);
  map.addLibraries({ page: { document: Hson.document`<main <button/>/>` } });
  const descriptor = Object.freeze({
    id: "new-page", subject: Object.freeze({ library: "page", path: Object.freeze([0, 0, 1, 0, 0, 0, 0]) }),
    listener: Object.freeze({ event: "click", target: "element" as const, capture: false, once: false,
      passive: false, missingTarget: "ignore" as const, preventDefault: false, stopPropagation: false,
      stopImmediatePropagation: false }),
    kind: "browser" as const, key: "run", args: {},
  });
  add_interaction(map, descriptor);
  assert.equal(map.rev, 2);
  assert.equal(internal_livemap_aggregate_authority(map).hostedRegistry().libraries.length, 2);
});

for (const fixture of orderedRootReconstructionFixtures) {
  check(`topology replay retains original ordered roots: ${fixture.id}`, () => {
    const original: HsonNode = { $_tag: "_hson_root", $_content: [fixture.graph] };
    const source = hsonLiveMap.fromLibraries({ control: { document: "<main/>" } });
    const receiver = hsonLiveMap.fromLibraries({ control: { document: "<main/>" } });
    const control = receiver.doc.must("control");
    const engine = internal_livemap_aggregate_authority(receiver);
    const beforeIdentity = engine.inspect().libraries[0]!.identity;
    const beforeRoot = control.root();
    const beforeAccounting = livemap_identity_epoch_accounting(control);
    const commit = source.addLibraries({ ordered: { json: Hson.data.fromSource(fixture.expectedJson) } }).commit;
    const stop = forbid_structural_js_enumeration();
    try {
      const replayed = receiver.replay(commit);
      assert.deepEqual(replayed.operations, commit.operations);
      assert.equal(canonical_hson_graph_equal(receiver.data.must("ordered").root(), original), true);
      assert.equal(receiver.capture().libraries.find(entry => entry.name === "ordered")!.root.payload,
        source.capture().libraries.find(entry => entry.name === "ordered")!.root.payload);
      assert.equal(receiver.doc.must("control"), control);
      assert.equal(engine.inspect().libraries[0]!.identity, beforeIdentity);
      assert.equal(canonical_hson_graph_equal(control.root(), beforeRoot), true);
      assert.deepEqual(livemap_identity_epoch_accounting(control), beforeAccounting);
    } finally { stop(); }
  });
}

events.terminal("pass");
