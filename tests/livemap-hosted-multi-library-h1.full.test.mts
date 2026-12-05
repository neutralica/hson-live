import { publish_test_writes, capture_current_test_snapshot } from "./helpers/authority-current.mts";
import { interaction_schema_internal } from "../src/api/interactions/interactions.projection.ts";
import { sha256_sync } from "../src/core/sha256-sync.ts";
import assert from "node:assert/strict";
import {
  Hson,
  hsonLiveMap,
  type HsonSchema,
} from "../src/index.ts";
import { validate_document_path } from "../src/api/livemap/index.ts";
import { internal_livemap_aggregate_authority } from "../src/api/livemap/livemap.internal.ts";
import {
  encode_hosted_root,
  make_hosted_commit,
  make_hosted_registry,
  make_portable_aggregate_commit,
} from "../src/api/livemap/livemap.hosted.ts";
import { livemap_identity_epoch_accounting } from "../src/api/livemap/livemap.identity-epoch.ts";
import { create_echo_aggregate_replica_capability_internal } from "../src/api/echo/echo.aggregate-replica.lifecycle.ts";
import { make_livemap_client_composition_from_portable_aggregate_internal } from "../src/api/livemap/livemap.libraries.ts";
import { create_test_event_emitter } from "./test-events.mjs";

const DataSchema: HsonSchema = Hson.schema`<hson:schema:data <object <'negativeZero' <number> 'ordered' <object <'a' <number> 'b' <number>>> 'items' <array <number>> 'count' <number int min="0">>>>`;
const FlagSchema: HsonSchema = Hson.schema`<hson:schema:data <object <'enabled' <boolean>>>>`;
const DocumentSchema: HsonSchema = Hson.schema.fromHson(`<schema "hson:schema" type "document" tag "html" content <sequence [<tag "head" content "empty">, <tag "body" content <sequence [<tag "main" content <repeat <tag "item" content "empty">>>]>>]>>` as Parameters<typeof Hson.schema.fromHson>[0]);
const Q_RETIRED = "000008001";
const Q_ACTIVE = "000008002";

const testEvents = create_test_event_emitter("livemap.hosted-multi-library-h1", undefined, import.meta.url);
let checks = 0;

function check(name: string, run: () => void): void {

  testEvents.case_begin(name, name);
  try {
    run();
    testEvents.case_end(name, "pass");
  } catch (error) {
    const message = error instanceof Error ? error.message : "Check failed.";
    testEvents.diagnostic(name, "assertion", message.slice(0, 1_000));
    testEvents.case_end(name, "fail");
    testEvents.terminal("fail");
    throw error;
  }
  checks += 1;
  process.stdout.write(`ok ${checks} - ${name}\n`);
}

function makeMap() {
  return hsonLiveMap.fromLibraries({
    alpha: { json: { negativeZero: 0, ordered: { a: 1, b: 2 }, items: [1, 2], count: 0 }, schema: DataSchema },
    beta: { json: { enabled: true }, schema: FlagSchema },
    page: { document: "<main/>", schema: DocumentSchema },
    modal: { document: "<main/>", schema: DocumentSchema },
  });
}

function graphInsert(quid: string, index = 0) {
  return {
    domain: "graph" as const,
    op: "insert-content" as const,
    target: { kind: "path" as const, path: validate_document_path([0, 0, 1, 0, 0]) },
    index,
    content: {
      $_tag: "_hson_elem",
      $_content: [{ $_tag: "item", $_meta: { quid }, $_content: [] }],
    },
  };
}

function graphRemove(index = 0) {
  return {
    domain: "graph" as const,
    op: "remove-content" as const,
    target: { kind: "path" as const, path: validate_document_path([0, 0, 1, 0, 0]) },
    index,
  };
}

check("registry order and digest are deterministic and cover name, mode, and exact Schema source", () => {
  const identityA = Object.freeze({});
  const identityB = Object.freeze({});
  const base = [
    { name: "a", identity: identityA, mode: "data-object" as const, schema: DataSchema },
    { name: "b", identity: identityB, mode: "document" as const, schema: DocumentSchema },
  ];
  const left = make_hosted_registry(base);
  const right = make_hosted_registry(base.map((entry) => ({ ...entry })));
  assert.equal(left.format, "hson-hosted-registry");
  assert.equal(left.digest, right.digest);
  assert.deepEqual(left.libraries.map((entry) => entry.name), ["a", "b"]);
  assert.notEqual(left.digest, make_hosted_registry([{ ...base[0]!, name: "renamed" }, base[1]!]).digest);
  assert.notEqual(left.digest, make_hosted_registry([{ ...base[0]!, mode: "data-array" }, base[1]!]).digest);
  assert.notEqual(left.digest, make_hosted_registry([{ ...base[0]!, schema: FlagSchema }, base[1]!]).digest);
  assert.throws(() => make_hosted_registry([base[0]!, { ...base[1]!, name: "a" }]), /duplicated/i);
  assert.equal(sha256_sync("abc"), "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
});

check("one hosted commit carries ordered qualified semantics plus one exact witness per operation", () => {
  const map = makeMap();
  const aggregate = internal_livemap_aggregate_authority(map);
  const [alpha, beta, page] = aggregate.libraries();
  if (alpha === undefined || beta === undefined || page === undefined) throw new Error("Expected four hosted Libraries");
  const { hosted } = publish_test_writes(aggregate, [
    { target: aggregate.target(alpha, ["negativeZero"]), kind: "set", value: -0 },
    { target: aggregate.target(beta, ["enabled"]), kind: "set", value: false },
    { target: aggregate.target(alpha, ["ordered"]), kind: "replace", value: { b: 2, a: 1 } },
    { target: aggregate.target(alpha, ["items"]), kind: "replace", value: [2, -0, 3] },
    { target: aggregate.target(page, [0]), kind: "graph", operation: graphInsert(Q_ACTIVE) },
  ]);
  assert.equal(hosted.format, "hson-hosted-commit");
  assert.deepEqual(hosted.operations.map((entry) => entry.library), ["alpha", "beta", "alpha", "alpha", "page"]);
  assert.deepEqual(hosted.replay.operations.map((entry) => entry.library), ["alpha", "beta", "alpha", "alpha", "page"]);
  assert.deepEqual(hosted.replay.operations.map((entry) => entry.domain), ["data", "data", "data", "data", "graph"]);
  assert.equal(hosted.replay.operations[4]?.format, "hson-hosted-graph-op");
  assert.equal(Object.is(map.data.must("alpha").snap(["negativeZero"]), -0), true);
  assert.deepEqual(Object.keys(map.data.must("alpha").snap(["ordered"]) as object), ["b", "a"]);
  assert.equal(Object.is((map.data.must("alpha").snap(["items"]) as number[])[1], -0), true);
  assert.equal(map.doc.must("page").document.byQuid(Q_ACTIVE)?.$_tag, "item");
});

check("invalid later-Library replay rejects every staged Library and publishes nothing", () => {
  const target = makeMap();
  const authority = internal_livemap_aggregate_authority(target);
  const snapshot = capture_current_test_snapshot(authority);
  const identities = authority.libraries();
  const bindings = new Map(identities.map((identity, index) => {
    const entry = snapshot.registry.libraries[index]!;
    return [identity, Object.freeze({ name: entry.name, identity, mode: entry.mode, schema: Hson.schema.fromHson(entry.schema) })] as const;
  }));
  const [alpha, beta] = identities;
  if (alpha === undefined || beta === undefined) throw new Error("Expected data Libraries");
  const commit = make_hosted_commit(snapshot.authority, snapshot.registry, bindings, {
    changed: true,
    prevRev: 0,
    rev: 1,
    operations: [
      {
        target: { library: alpha },
        operation: { kind: "set", path: ["count"], prev: 0, next: 1 },
      },
      {
        target: { library: beta },
        operation: { kind: "set", path: ["enabled"], prev: true, next: 1 },
      },
    ],
  });
  let publications = 0;
  const receiving = make_livemap_client_composition_from_portable_aggregate_internal(snapshot);
  const receiver = internal_livemap_aggregate_authority(receiving);
  const replica = create_echo_aggregate_replica_capability_internal(receiving);
  const off = receiver.observe(() => { publications += 1; });
  try {
    const before = capture_current_test_snapshot(receiver);
    const portable = make_portable_aggregate_commit(commit)!;
    assert.throws(() => replica.replayHosted(portable, snapshot.revision), /Schema/i);
    assert.deepEqual(capture_current_test_snapshot(receiver), before);
    assert.equal(publications, 0);
  } finally { off(); replica.dispose(); }
});

check("current capture carries roots, Schema contracts, and revision while the issued ledger stays local", () => {
  const map = makeMap();
  const aggregate = internal_livemap_aggregate_authority(map);
  assert.equal("addLibrary" in aggregate, false);
  const [, , page] = aggregate.libraries();
  if (page === undefined) throw new Error("Expected page Library");
  aggregate.commit([{ target: aggregate.target(page, [0]), kind: "graph", operation: graphInsert(Q_RETIRED) }]);
  aggregate.commit([{ target: aggregate.target(page, [0]), kind: "graph", operation: graphRemove() }]);
  const snapshot = capture_current_test_snapshot(aggregate);
  assert.equal(snapshot.revision, 2);
  assert.equal(snapshot.registryDigest, aggregate.hostedRegistry().digest);
  assert.deepEqual(snapshot.libraries.map((entry) => entry.name),
    ["alpha", "beta", "page", "modal", "@hson/canonical-interactions"]);
  assert.deepEqual(snapshot.libraries.map((entry) => entry.schema), [
    DataSchema.toHson(),
    FlagSchema.toHson(),
    DocumentSchema.toHson(),
    DocumentSchema.toHson(),
    interaction_schema_internal().toHson(),
  ]);
  assert.ok(aggregate.identityEpoch().issued().has(Q_RETIRED));
  assert.ok(!JSON.stringify(snapshot).includes(Q_RETIRED));
});

check("retired QUID remains issued after current capture and ABA reuse still rejects", () => {
  const source = makeMap();
  const sourceAuthority = internal_livemap_aggregate_authority(source);
  const page = sourceAuthority.libraries()[2]!;
  sourceAuthority.commit([{ target: sourceAuthority.target(page, [0]), kind: "graph", operation: graphInsert(Q_RETIRED) }]);
  sourceAuthority.commit([{ target: sourceAuthority.target(page, [0]), kind: "graph", operation: graphRemove() }]);
  assert.equal(sourceAuthority.resolveQuid(Q_RETIRED), undefined);

  const target = source;
  const targetAuthority = sourceAuthority;
  capture_current_test_snapshot(sourceAuthority);
  assert.equal(targetAuthority.resolveQuid(Q_RETIRED), undefined);
  assert.deepEqual(livemap_identity_epoch_accounting(target.doc.must("page")), { epoch: 0, issued: 1 });
  const modal = targetAuthority.libraries()[3]!;
  const before = target.rev;
  assert.throws(() => targetAuthority.commit([
    { target: targetAuthority.target(modal, [0]), kind: "graph", operation: graphInsert(Q_RETIRED) },
  ]), /retired|reuse/i);
  assert.equal(target.rev, before);
});

check("fresh receivers reject generated QUID claims and incompatible Library material", () => {
  const source = makeMap();
  const owner = internal_livemap_aggregate_authority(source);
  const page = owner.libraries()[2]!;
  owner.commit([{ target: owner.target(page, [0]), kind: "graph", operation: graphInsert(Q_ACTIVE) }]);
  const snapshot = capture_current_test_snapshot(owner);
  const received = make_livemap_client_composition_from_portable_aggregate_internal(snapshot);
  const receivingOwner = internal_livemap_aggregate_authority(received);
  assert.equal(receivingOwner.resolveQuid(Q_ACTIVE), undefined);
  assert.equal(receivingOwner.identityEpoch().issued().size, 0);
  assert.equal(received.doc.must("page").snap(), source.doc.must("page").snap());

  const forged = structuredClone(snapshot);
  const layout = owner.root(page);
  Reflect.set(forged.libraries[2]!, "root", encode_hosted_root(layout));
  assert.throws(() => make_livemap_client_composition_from_portable_aggregate_internal(forged), /QUID|identity/i);
  const incomplete = { ...snapshot, libraries: snapshot.libraries.slice(1) };
  assert.throws(() => make_livemap_client_composition_from_portable_aggregate_internal(incomplete), /registry|Library/i);
  assert.equal(source.rev, 1);
  assert.equal(owner.resolveQuid(Q_ACTIVE)?.library, page);
});

process.stdout.write(`1..${checks}\n`);
testEvents.terminal("pass");
