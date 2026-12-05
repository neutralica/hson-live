import { project_test_transition, publish_test_stage, test_interaction_root, publish_test_writes, capture_current_test_snapshot } from "./helpers/authority-current.mts";
import { client_projection_map } from "./helpers/client-projection.mts";
import assert from "node:assert/strict";
import { Hson, add_interaction, enable_interactions, hsonLiveMap, type HsonSchema } from "../src/index.ts";
import { internal_livemap_aggregate_authority } from "../src/api/livemap/livemap.internal.ts";
import { make_locus_hosted_projection_policy, normalize_locus_effective_projection } from "../src/api/locus/locus.projection.ts";
import { capture_selected_authority_projection_snapshot } from "../src/api/locus/locus.authority-projection-snapshot.ts";
import { decode_locus_live_projected_envelope_internal, LOCUS_LIVE_PROJECTED_WIRE_FORMAT } from "../src/api/locus/locus.live-projection.ts";
import { create_echo_aggregate_replica_capability_internal } from "../src/api/echo/echo.aggregate-replica.lifecycle.ts";
import { projected_value_from_hson_node } from "../src/core/projected-value-graph.ts";
import { materialize_projected_value } from "../src/core/projected-value-materialization.ts";
import { INTERACTION_RESERVED_LIBRARY_KEY } from "../src/internal/interaction-storage.ts";
import { make_echo_document_authority } from "../src/api/echo/echo.document-authority.ts";
import { test } from "node:test";

await test("Live authority projection updates connected replicas", async () => {
  const DataSchema: HsonSchema = Hson.schema`<hson:schema:data <object <'value' <string>>>>`;
  const PageSchema: HsonSchema = Hson.schema.fromHson(`<schema "hson:schema" type "document" tag "html" content <sequence [<tag "head" content "empty">, <tag "body" content <sequence [<tag "main" content "empty">]>>]>>` as Parameters<typeof Hson.schema.fromHson>[0]);
  const LocalSchema: HsonSchema = Hson.schema`<hson:schema:data <object <'value' <string>>>>`;
  const authority = hsonLiveMap.fromLibraries({
    visibleA: { json: { value: "A0" }, schema: DataSchema },
    visibleB: { json: { value: "B0" }, schema: DataSchema },
    PRIVATE_NAME_SENTINEL: { json: { value: "PRIVATE_ROOT_SENTINEL" }, schema: DataSchema },
    UNSELECTED_NAME_SENTINEL: { json: { value: "UNSELECTED_ROOT_SENTINEL" }, schema: DataSchema },
    page: { document: "<main/>", schema: PageSchema },
    hiddenDoc: { document: "<main/>", schema: PageSchema },
  });
  enable_interactions(authority);
  const engine = internal_livemap_aggregate_authority(authority);
  const initial = capture_current_test_snapshot(engine);
  const libraries = initial.registry.libraries.filter((entry) => entry.scope !== "hson-internal").map((entry) => ({
    name: entry.name, ownership: entry.name === "PRIVATE_NAME_SENTINEL" || entry.name === "hiddenDoc" ? "private" as const : "shared" as const,
  }));
  const policy = make_locus_hosted_projection_policy(initial.registry, initial.authority, libraries, undefined,
    () => ({ libraries: ["visibleA", "visibleB", "page"], systemFeatures: ["interactions"] }));
  const selectedA = await normalize_locus_effective_projection(policy,
    { libraries: ["visibleA", "page"], systemFeatures: ["interactions"] });
  const selectedB = await normalize_locus_effective_projection(policy, { libraries: ["visibleB"] });
  const selectedBoth = await normalize_locus_effective_projection(policy, { libraries: ["visibleA", "visibleB"] });
  const snapshotA = capture_selected_authority_projection_snapshot(authority, selectedA);
  const snapshotB = capture_selected_authority_projection_snapshot(authority, selectedB);
  const authorityProgress = project_test_transition(Object.freeze({
    format: "hson-hosted-commit", authority: initial.authority, registryDigest: initial.registryDigest,
    changed: false, prevRev: initial.revision, rev: initial.revision + 1,
    operations: Object.freeze([]), replay: Object.freeze({ operations: Object.freeze([]) }),
  }), selectedA, test_interaction_root(initial), test_interaction_root(initial));
  assert.equal(authorityProgress.kind, "progress");
  const clientA = client_projection_map({ authority: snapshotA,
    local: { local: { json: { value: "LOCAL" }, schema: LocalSchema } } });
  const clientB = client_projection_map({ authority: snapshotB,
    local: { local: { json: { value: "LOCAL" }, schema: LocalSchema } } });
  const replicaA = create_echo_aggregate_replica_capability_internal(clientA);
  const replicaB = create_echo_aggregate_replica_capability_internal(clientB);
  let before = initial;
  let cursorA = initial.revision;
  let cursorB = initial.revision;
  const ids = new Map(initial.registry.libraries.filter((entry) => entry.scope !== "hson-internal")
    .map((entry, index) => [entry.name, engine.libraries()[index]!]));
  function set(name: string, value: string) {
    const identity = ids.get(name);
    if (identity === undefined) throw new Error("Missing library identity.");
    return { target: engine.target(identity, ["value"]), kind: "set" as const, value };
  }
  function deliver(commit: import("../src/api/livemap/livemap.hosted.ts").HostedAggregateCommit) {
    const after = capture_current_test_snapshot(engine);
    const a = project_test_transition(commit, selectedA, test_interaction_root(before), test_interaction_root(after));
    const b = project_test_transition(commit, selectedB);
    for (const [event, projection, replica, cursor] of [[a, selectedA, replicaA, cursorA], [b, selectedB, replicaB, cursorB]] as const) {
      const projectedRegistry = replica.clientProjection()?.registry.digest;
      assert.ok(projectedRegistry);
      const encoded = JSON.stringify(event.kind === "commit" ? {
        format: LOCUS_LIVE_PROJECTED_WIRE_FORMAT, logicalMapId: projection.authority.logicalMapId,
        incarnationId: projection.authority.incarnationId, registryDigest: event.commit.registryDigest, commit: event.commit,
      } : event.progress);
      for (const sentinel of ["PRIVATE_NAME_SENTINEL", "PRIVATE_SENTINEL", "UNSELECTED_NAME_SENTINEL", "UNSELECTED_SENTINEL", "HIDDEN_INTERACTION_SENTINEL"]) {
        assert.equal(encoded.includes(sentinel), false, `Hidden sentinel crossed: ${sentinel}`);
      }
      assert.equal(encoded.toLowerCase().includes("quid"), false);
      if (event.kind === "commit") {
        assert.equal(event.commit.prevRev, cursor);
        assert.equal(event.commit.rev, after.revision);
        const decoded = decode_locus_live_projected_envelope_internal(JSON.parse(encoded), {
          logicalMapId: projection.authority.logicalMapId, incarnationId: projection.authority.incarnationId,
          registryDigest: projectedRegistry,
        });
        replica.replayHosted(decoded, cursor);
      } else {
        assert.equal(event.progress.prevRev, cursor);
        assert.equal(event.progress.rev, after.revision);
        assert.deepEqual(Object.keys(JSON.parse(encoded)).sort(), ["incarnationId", "logicalMapId", "prevRev", "registryDigest", "rev"]);
        replica.advanceHostedProgress(event.progress);
      }
    }
    cursorA = after.revision;
    cursorB = after.revision;
    before = after;
    return { a, b };
  }

  const first = publish_test_writes(engine, [set("visibleA", "VISIBLE_SENTINEL"), set("visibleB", "B1"),
    set("PRIVATE_NAME_SENTINEL", "PRIVATE_SENTINEL"), set("UNSELECTED_NAME_SENTINEL", "UNSELECTED_SENTINEL")]).hosted;
  assert.ok(first);
  const both = project_test_transition(first, selectedBoth);
  assert.equal(both.kind, "commit");
  if (both.kind === "commit") {
    assert.equal(both.commit.rev, first.rev);
    assert.deepEqual(both.commit.operations.map((entry) => entry.library), ["visibleA", "visibleB"]);
  }
  const mixed = deliver(first);
  assert.equal(mixed.a.kind, "commit");
  assert.equal(mixed.b.kind, "commit");
  if (mixed.a.kind === "commit" && mixed.b.kind === "commit") {
    assert.deepEqual(mixed.a.commit.operations.map((entry) => entry.library), ["visibleA"]);
    assert.deepEqual(mixed.b.commit.operations.map((entry) => entry.library), ["visibleB"]);
    assert.equal(mixed.a.commit.rev, mixed.b.commit.rev);
  }
  const dataA = clientA.data.must("visibleA");
  const dataB = clientB.data.must("visibleB");
  const localA = clientA.data.must("local");
  if (String(dataA.mode) === "document" || String(dataB.mode) === "document" || String(localA.mode) === "document") throw new Error("Expected data libraries.");
  assert.equal(dataA.snap(["value"]), "VISIBLE_SENTINEL");
  assert.equal(dataB.snap(["value"]), "B1");
  assert.equal(clientA.rev, 1);
  assert.equal(clientB.rev, 1);

  const completionListeners = new Set<(revision: number) => void>();
  const completion = make_echo_document_authority(
    async () => Object.freeze({ accepted: true, completionRev: 2 }),
    () => cursorA,
    (listener) => { completionListeners.add(listener); return () => { completionListeners.delete(listener); }; },
    () => true, replicaA.onDispose, async () => {},
    () => selectedA.authority, replicaA.onStateChange, () => replicaA.failure,
  );
  let completed = false;
  const waiting = completion.enqueue(() => Object.freeze({ name: "document.attrs.clear" as const,
    payload: { target: { kind: "path" as const, path: [0] } } }));
  void waiting.then(() => { completed = true; });
  for (let turn = 0; turn < 8 && completion.pendingRevisionWaits() === 0; turn += 1) await Promise.resolve();
  assert.equal(completion.pendingRevisionWaits(), 1);

  localA.at(["value"]).set("LOCAL_MUTATION");
  assert.equal(clientA.rev, 2);
  assert.equal(completed, false);
  const privateOnly = publish_test_writes(engine, [set("PRIVATE_NAME_SENTINEL", "PRIVATE_SENTINEL_2")]).hosted;
  assert.ok(privateOnly);
  const hidden = deliver(privateOnly);
  assert.equal(hidden.a.kind, "progress");
  assert.equal(hidden.b.kind, "progress");
  assert.equal(clientA.rev, 2);
  assert.equal(clientB.rev, 1);
  assert.equal(localA.snap(["value"]), "LOCAL_MUTATION");
  assert.equal(cursorA, 2);
  for (const listener of completionListeners) listener(cursorA);
  await waiting;
  assert.equal(completed, true);
  assert.equal(completion.pendingRevisionWaits(), 0);
  completion.dispose();

  const unselectedOnly = publish_test_writes(engine, [set("UNSELECTED_NAME_SENTINEL", "UNSELECTED_SENTINEL_2")]).hosted;
  assert.ok(unselectedOnly);
  assert.equal(deliver(unselectedOnly).a.kind, "progress");
  const nextVisible = publish_test_writes(engine, [set("visibleA", "A2")]).hosted;
  assert.ok(nextVisible);
  const subsequent = deliver(nextVisible);
  assert.equal(subsequent.a.kind, "commit");
  assert.equal(subsequent.b.kind, "progress");
  assert.equal(clientA.rev, 3);
  assert.equal(localA.snap(["value"]), "LOCAL_MUTATION");
  assert.equal(cursorA, 4);

  const listener = Object.freeze({ event: "click", target: "element" as const, capture: false, once: false,
    passive: false, missingTarget: "ignore" as const, preventDefault: false, stopPropagation: false,
    stopImmediatePropagation: false });
  const { hosted: observed } = publish_test_stage(authority, writer => add_interaction(writer, { id: "visible", subject: { library: "page", path: [99] }, listener,
    kind: "browser", key: "VISIBLE_INTERACTION_SENTINEL", args: Hson.data.from(null) }));
  assert.ok(observed);
  const visibleInteraction = deliver(observed);
  assert.equal(visibleInteraction.a.kind, "commit");
  assert.equal(visibleInteraction.b.kind, "progress");
  if (visibleInteraction.a.kind === "commit") {
    assert.deepEqual(visibleInteraction.a.commit.operations.map((entry) => entry.library), ["@hson/canonical-interactions"]);
    assert.ok(JSON.stringify(visibleInteraction.a).includes("VISIBLE_INTERACTION_SENTINEL"));
  }
  const { hosted: hiddenCommit } = publish_test_stage(authority, writer => add_interaction(writer,
    { id: "hidden", subject: { library: "hiddenDoc", path: [99] }, listener,
      kind: "browser", key: "HIDDEN_INTERACTION_SENTINEL", args: Hson.data.from(null) }));
  const hiddenInteraction = deliver(hiddenCommit);
  assert.equal(hiddenInteraction.a.kind, "progress");
  assert.equal(hiddenInteraction.b.kind, "progress");
  const system = engine.systemState(INTERACTION_RESERVED_LIBRARY_KEY);
  assert.ok(system);
  const interactionState = materialize_projected_value(projected_value_from_hson_node(engine.systemRoot(system)));
  const descriptors = JSON.parse(JSON.stringify(interactionState)).descriptors;
  const extra = { ...descriptors[0], id: "visible-two", key: "VISIBLE_INTERACTION_TWO_SENTINEL" };
  const mixedSystem = publish_test_writes(engine, [set("visibleA", "A_SYSTEM"), {
    target: engine.systemTarget(system, ["descriptors"]), kind: "replace", value: [...descriptors, extra],
  }]).hosted;
  assert.ok(mixedSystem);
  const mixedSystemEvent = deliver(mixedSystem);
  assert.equal(mixedSystemEvent.a.kind, "commit");
  assert.equal(mixedSystemEvent.b.kind, "progress");
  if (mixedSystemEvent.a.kind === "commit") {
    assert.deepEqual(mixedSystemEvent.a.commit.operations.map((entry) => entry.library), ["visibleA", INTERACTION_RESERVED_LIBRARY_KEY]);
    const wire = JSON.stringify(mixedSystemEvent.a);
    assert.ok(wire.includes("VISIBLE_INTERACTION_TWO_SENTINEL"));
    assert.equal(wire.includes("HIDDEN_INTERACTION_SENTINEL"), false);
  }
  const { hosted: documentChange } = publish_test_stage(authority, writer =>
    writer.doc.must("page").at([]).asElement().attrs.set("title", "VISIBLE_DOCUMENT_SENTINEL"));
  const documentEffect = deliver(documentChange);
  assert.equal(documentEffect.a.kind, "commit");
  assert.equal(documentEffect.b.kind, "progress");
  if (documentEffect.a.kind === "commit") {
    const documentDigest = documentEffect.a.commit.registryDigest;
    assert.deepEqual(documentEffect.a.commit.operations.map((entry) => entry.library), ["page"]);
    assert.ok(JSON.stringify(documentEffect.a).includes("VISIBLE_DOCUMENT_SENTINEL"));
    const forged = JSON.parse(JSON.stringify({ format: LOCUS_LIVE_PROJECTED_WIRE_FORMAT,
      logicalMapId: selectedA.authority.logicalMapId, incarnationId: selectedA.authority.incarnationId,
      registryDigest: documentDigest, commit: documentEffect.a.commit }));
    forged.commit.prevRev = cursorA;
    forged.commit.rev = cursorA + 1;
    forged.commit.operations[0].kind = "ensure-quid";
    forged.commit.operations[0].payload = JSON.stringify({ ...JSON.parse(forged.commit.operations[0].payload), quid: "000000001" });
    const prior = clientA.rev;
    assert.throws(() => replicaA.replayHosted(decode_locus_live_projected_envelope_internal(forged, {
      ...selectedA.authority, registryDigest: documentDigest,
    }), cursorA));
    assert.equal(clientA.rev, prior);
  }
  const atomic = publish_test_writes(engine, [set("visibleA", "A3"), set("visibleA", "A4")]).hosted;
  assert.ok(atomic);
  const afterAtomic = capture_current_test_snapshot(engine);
  const atomicA = project_test_transition(atomic, selectedA, test_interaction_root(before), test_interaction_root(afterAtomic));
  assert.equal(atomicA.kind, "commit");
  if (atomicA.kind === "commit") {
    assert.equal(atomicA.commit.operations.length, 2);
    const wire = { format: LOCUS_LIVE_PROJECTED_WIRE_FORMAT,
      logicalMapId: selectedA.authority.logicalMapId, incarnationId: selectedA.authority.incarnationId,
      registryDigest: atomicA.commit.registryDigest, commit: atomicA.commit };
    const priorRev = clientA.rev;
    const priorValue = dataA.snap(["value"]);
    const wrongRole = JSON.parse(JSON.stringify(wire));
    wrongRole.commit.format = "hson-portable-aggregate-commit";
    assert.throws(() => decode_locus_live_projected_envelope_internal(wrongRole, {
      ...selectedA.authority, registryDigest: atomicA.commit.registryDigest,
    }));
    const hostile = JSON.parse(JSON.stringify(wire));
    hostile.commit.operations[1].payload = "MALFORMED_SENTINEL";
    assert.throws(() => replicaA.replayHosted(decode_locus_live_projected_envelope_internal(hostile, {
      ...selectedA.authority, registryDigest: atomicA.commit.registryDigest,
    }), cursorA));
    assert.equal(clientA.rev, priorRev);
    assert.equal(dataA.snap(["value"]), priorValue);
    const localTarget = JSON.parse(JSON.stringify(wire));
    localTarget.commit.operations[0].library = "local";
    assert.throws(() => replicaA.replayHosted(decode_locus_live_projected_envelope_internal(localTarget, {
      ...selectedA.authority, registryDigest: atomicA.commit.registryDigest,
    }), cursorA));
    assert.equal(clientA.rev, priorRev);
    assert.equal(localA.snap(["value"]), "LOCAL_MUTATION");
  }
  deliver(atomic);

  replicaA.dispose();
  replicaB.dispose();
  process.stdout.write("Step 6C live projection acceptance passed.\n");
});
