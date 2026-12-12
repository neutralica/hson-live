import { publish_test_stage, capture_current_test_snapshot } from "./helpers/authority-current.mts";
import type { LiveMapLibraryAddOperation } from "../src/types/livemap.types.ts";
import { local_initializer_css_cases } from "./fixtures/local-initializer-css-cases.mts";
import { repository_typescript_worker } from "./helpers/repository-typescript-worker.mts";
import { orderedRootReconstructionFixtures, forbid_structural_js_enumeration } from "./fixtures/structural-json-order-fixtures.mts";
import { canonical_hson_graph_equal } from "../src/core/canonical-hson-equal.ts";
import type { HsonNode } from "../src/core/types.ts";
import { admit_locus_local_initializers } from "../src/api/locus/locus.local-initializer.ts";
import { install_test_client_local_initializers as install_client_local_initializers_internal } from "./helpers/client-projection.mts";
import { corrupt_tagged_payload } from "./helpers/tagged-codec-fixture.mts";
import { sha256_sync } from "../src/core/sha256-sync.ts";
import { echo_map_internal } from "../src/internal/governor-maps.js";
import { locus_map_internal } from "../src/internal/governor-maps.js";
import { create_locus_fixture, authority_definition_from_fixture_options } from "./helpers/locus-definition-fixture.mts";
import { test_echo_transport } from "./helpers/echo-websocket-transport.mts";
import { bind_locus_websocket } from "../src/api/locus/locus.websocket.ts";
import { create_recovery_test_driver } from "./helpers/replica-driver.mts";
import { capture_internal_document } from "./helpers/document-capture.mts";
import assert from "node:assert/strict";
import { Hson, hsonLiveMap, hsonTransform, type HsonSchema } from "../src/index.ts";
import type { LocusWebSocketLike } from "../src/types/locus.types.ts";
import { test_public_projection } from "./helpers/hosted-catalog.mts";
import { internal_livemap_aggregate_authority } from "../src/api/livemap/livemap.internal.ts";
import { compose_client_portable_aggregate_internal } from "./helpers/client-projection.mts";
import { local_initializers } from "./helpers/client-projection.mts";
import { encode_hosted_root, make_portable_aggregate_commit } from "../src/api/livemap/livemap.hosted.ts";

import { create_echo_aggregate_replica_capability_internal } from "../src/api/echo/echo.aggregate-replica.lifecycle.ts";
import { acquire_livemap_document_identity } from "../src/api/livemap/livemap.document.identity-handle.ts";
import { validate_livemap_document_admission } from "../src/api/livemap/livemap.document.capture.ts";
import { livemap_identity_epoch_accounting } from "../src/api/livemap/livemap.identity-epoch.ts";
import { capture_selected_authority_projection_snapshot, authority_projection_as_client_composition_internal } from "../src/api/locus/locus.authority-projection-snapshot.ts";
import { make_locus_hosted_projection_policy, normalize_locus_effective_projection } from "../src/api/locus/locus.projection.ts";
import { test } from "node:test";

await test("Client library composition, authority and CSS in Node and Worker", async () => {
  const DataSchema: HsonSchema = Hson.schema`<hson:schema:data <object <'value' <number>>>>`;
  const PageSchema: HsonSchema = Hson.schema.fromHson(`<schema "hson:schema" type "document" tag "html" content <sequence [<tag "head" content "empty">, <tag "body" content <sequence [<tag "main" content "empty">]>>]>>` as Parameters<typeof Hson.schema.fromHson>[0]);
  const LocalSchema: HsonSchema = Hson.schema.fromHson(`<schema "hson:schema" type "document" tag "html" content <sequence [<tag "head" content "empty">, <tag "body" content <sequence [<tag "aside" content "empty">]>>]>>` as Parameters<typeof Hson.schema.fromHson>[0]);

  function authority() {
    return hsonLiveMap.create({
      state: { json: { value: 0 }, schema: DataSchema },
      page: { document: "<main/>", schema: PageSchema },
    });
  }

  function setup() {
    const server = authority();
    const snapshot = capture_current_test_snapshot(internal_livemap_aggregate_authority(server));
    const client = compose_client_portable_aggregate_internal(snapshot, local_initializers({
      ui: { json: { value: 0 }, schema: DataSchema },
      panel: { document: "<aside/>", schema: LocalSchema },
    }));
    const engine = internal_livemap_aggregate_authority(client);
    const replica = create_echo_aggregate_replica_capability_internal(client);
    return { server, snapshot, client, engine, replica };
  }

  function socket_pair(): Readonly<{ client: LocusWebSocketLike; server: LocusWebSocketLike; clientSent: string[]; serverSent: string[]; drop: () => void }> {
    const clientMessages = new Set<(raw: string) => void>();
    const serverMessages = new Set<(raw: string) => void>();
    const clientCloses = new Set<() => void>();
    const serverCloses = new Set<() => void>();
    const clientSent: string[] = [];
    const serverSent: string[] = [];
    return Object.freeze({
      client: Object.freeze({
        send(raw: string) { clientSent.push(raw); for (const listener of [...serverMessages]) listener(raw); },
        close() { for (const listener of [...serverCloses]) listener(); for (const listener of [...clientCloses]) listener(); },
        onMessage(listener: (raw: string) => void) { clientMessages.add(listener); return () => clientMessages.delete(listener); },
        onClose(listener: () => void) { clientCloses.add(listener); return () => clientCloses.delete(listener); },
      }),
      server: Object.freeze({
        send(raw: string) { serverSent.push(raw); for (const listener of [...clientMessages]) listener(raw); },
        close() { for (const listener of [...clientCloses]) listener(); for (const listener of [...serverCloses]) listener(); },
        onMessage(listener: (raw: string) => void) { serverMessages.add(listener); return () => serverMessages.delete(listener); },
        onClose(listener: () => void) { serverCloses.add(listener); return () => serverCloses.delete(listener); },
      }),
      clientSent,
      serverSent,
      drop() { for (const listener of [...serverCloses]) listener(); },
    });
  }

  {
    const { snapshot, replica } = setup();
    assert.throws(() => compose_client_portable_aggregate_internal(snapshot, local_initializers({
      state: { json: { value: 1 }, schema: DataSchema },
    })), /collides/i);
    replica.dispose();
  }

  {
    const { snapshot, client, engine, replica } = setup();
    const uiId = engine.libraries()[2]!;
    const prepared = engine.prepare([{ target: engine.target(uiId, ["value"]), kind: "set", value: 7 }]);
    replica.advanceHostedProgress({ ...snapshot.authority, registryDigest: snapshot.registryDigest, prevRev: 0, rev: 1 });
    engine.accept(prepared);
    assert.equal(client.rev, 1);
    assert.equal(client.data.must("ui").mode, "data-object");
    replica.dispose();
  }

  {
    const { server, client, engine, replica } = setup();
    const uiId = engine.libraries()[2]!;
    const prepared = engine.prepare([{ target: engine.target(uiId, ["value"]), kind: "set", value: 7 }]);
    const { hosted } = publish_test_stage(server, writer => writer.data.must("state").at(["value"]).set(1));
    if (hosted === undefined) throw new Error("Missing authority effect.");
    const effect = make_portable_aggregate_commit(hosted);
    if (effect === undefined) throw new Error("Missing projected effect.");
    replica.replayHosted(effect, 0);
    assert.equal(client.rev, 1);
    assert.throws(() => engine.accept(prepared), /stale|revision|base/i);
    replica.dispose();
  }

  // A transport interruption leaves the same client-owned registry, revision, and local document alive.
  {
    const server = authority();
    const initialState = server.data.must("state");
    initialState.at(["value"]).set(1);
    const locus = create_locus_fixture(authority_definition_from_fixture_options({ map: server, ...test_public_projection(server) }));
    const pair = socket_pair();
    bind_locus_websocket(locus, pair.server);
    const cut = capture_current_test_snapshot(internal_livemap_aggregate_authority(locus_map_internal(locus)));
    const requested = test_public_projection(server);
    const policy = make_locus_hosted_projection_policy(cut.registry, cut.authority,
      requested.libraries, requested.defaultProjection, requested.authorizeProjection);
    const effective = await normalize_locus_effective_projection(policy, requested.defaultProjection);
    const snapshot = authority_projection_as_client_composition_internal(capture_selected_authority_projection_snapshot(locus_map_internal(locus), effective));
    const client = compose_client_portable_aggregate_internal(snapshot, local_initializers({
      ui: { json: { value: 0 }, schema: DataSchema },
      panel: { document: "<aside/>", schema: LocalSchema },
    }));
    const ui = client.data.must("ui");
    const panel = client.doc.must("panel");
    if (String(ui.mode) === "document" || panel.mode !== "document") throw new Error("Wrong local library modes.");
    const receiving = internal_livemap_aggregate_authority(client);
    const localBinding = receiving.libraryBindings().find(binding => binding.name === "panel");
    assert.ok(localBinding);
    const initialLocal = receiving.currentLocalDocument(localBinding.identity);
    assert.ok(initialLocal);
    assert.equal(client.rev, 0);
    const echo = create_recovery_test_driver({ transport: test_echo_transport(pair.client), map: client });
    echo.connect();
    await echo.session.create();
    await echo.completeRecovery();
    const before = client.rev;
    const sentBefore = pair.clientSent.length;
    ui.at(["value"]).set(1);
    assert.equal(client.rev, before + 1);
    assert.equal(pair.clientSent.length, sentBefore);
    assert.equal(echo.sync.appliedRev, 0);
    echo.disconnect();
    const sentDuringOffline = pair.clientSent.length;
    pair.drop();
    ui.at(["value"]).set(2);
    panel.document.attrs.set({ kind: "path", path: [0] }, "title", "offline");
    assert.equal(client.rev, before + 3);
    assert.equal(pair.clientSent.length, sentDuringOffline);
    assert.equal(echo.sync.appliedRev, 0);
    const offline = receiving.currentLocalDocument(localBinding.identity);
    assert.ok(offline);
    assert.equal(offline.position.generation, initialLocal.position.generation);
    assert.notEqual(offline.document.root, initialLocal.document.root);
    await locus.stage((draft) => { draft.data.must("state").at(["value"]).set(3); });
    await locus.stage((draft) => { draft.data.must("state").at(["value"]).set(4); });
    const beforeReconnect = pair.serverSent.length;
    bind_locus_websocket(locus, pair.server);
    echo.connect();
    await echo.awaitReconnect();
    const graphFrames = pair.serverSent.slice(beforeReconnect).map(raw => JSON.parse(raw).type)
      .filter(type => type !== "session-attached");
    assert.deepEqual(graphFrames, ["recovery-plan", "recovery-snapshot", "recovery-caught-up"]);
    assert.equal(echo.map, client);
    assert.equal(echo.sync.status, "caught_up");
    assert.equal(echo.sync.appliedRev, 2);
    assert.equal(client.rev, before + 4);
    assert.equal(ui.at(["value"]).snap(), 2);
    const projectedState = client.data.must("state");
    if (String(projectedState.mode) === "document") throw new Error("Expected projected data library.");
    assert.equal(projectedState.snap(["value"]), 4);
    assert.equal(panel.document.attrs.get({ kind: "path", path: [0] }, "title"), "offline");
    const recovered = receiving.currentLocalDocument(localBinding.identity);
    assert.ok(recovered);
    assert.equal(recovered.position.generation, offline.position.generation);
    assert.equal(recovered.document.root, offline.document.root);
    assert.equal(recovered.document.overlay, offline.document.overlay);
    echo.dispose();
    locus.dispose();
  }

  {
    const { server, snapshot, client, engine, replica } = setup();
    const ui = client.data.must("ui");
    const state = client.data.must("state");
    const page = client.doc.must("page");
    const panel = client.doc.must("panel");
    if (String(ui.mode) === "document" || String(state.mode) === "document" || page.mode !== "document" || panel.mode !== "document") throw new Error("Wrong library modes.");
    assert.equal(client.rev, 0);
    ui.at(["value"]).set(1);
    assert.equal(client.rev, 1);
    assert.throws(() => state.at(["value"]).set(1), /authority/i);
    assert.throws(() => page.document.attrs.set({ kind: "path", path: [0] }, "title", "blocked"), /authority/i);
    panel.document.attrs.set({ kind: "path", path: [0] }, "title", "local");
    assert.equal(client.rev, 2);
    assert.equal(panel.document.attrs.get({ kind: "path", path: [0] }, "title"), "local");

    const ids = engine.libraries();
    const stateId = ids[0]!;
    const uiId = ids[2]!;
    assert.throws(() => engine.commit([
      { target: engine.target(uiId, ["value"]), kind: "set", value: 2 },
      { target: engine.target(stateId, ["value"]), kind: "set", value: 2 },
    ]), /authority/i);
    assert.equal(ui.at(["value"]).snap(), 1);
    assert.equal(state.at(["value"]).snap(), 0);
    const localEpoch = livemap_identity_epoch_accounting(panel).epoch;
    const projectedHandle = acquire_livemap_document_identity(page.document, { kind: "path", path: [0] });
    const localHandle = acquire_livemap_document_identity(panel.document, { kind: "path", path: [0] });
    const issuedBeforeFallback = livemap_identity_epoch_accounting(panel).issued;
    const [pageId, panelId] = [ids[1]!, ids[3]!];
    const localDocument = engine.currentLocalDocument(panelId);
    assert.ok(localDocument);
    const exact = capture_internal_document(client, "page", { identity: "same-epoch" });
    const localExact = capture_internal_document(client, "panel", { identity: "same-epoch" });
    let localRestoreEvents = 0;
    const stopLocal = panel.commits.observe((observation) => {
      if (observation.kind === "snapshot") localRestoreEvents += 1;
    });
    assert.equal(engine.documentCaptureContinuity(uiId), undefined);
    assert.equal(projectedHandle.active, true);
    assert.equal(localHandle.active, true);

    const { hosted } = publish_test_stage(server, writer => writer.data.must("state").at(["value"]).set(1));
    if (hosted === undefined) throw new Error("Missing hosted commit.");
    const portable = make_portable_aggregate_commit(hosted);
    if (portable === undefined) throw new Error("Missing client effect.");
    replica.replayHosted(portable, 0);
    assert.equal(client.rev, 3);
    assert.equal(state.at(["value"]).snap(), 1);
    assert.equal(ui.at(["value"]).snap(), 1);
    assert.equal(localHandle.active, true);
    assert.equal(projectedHandle.active, true);

    const { hosted: hostedPage } = publish_test_stage(server, writer =>
      writer.doc.must("page").at([1, 0]).asElement().attrs.set("title", "replayed"));
    if (hostedPage === undefined) throw new Error("Missing projected document effect.");
    const pageEffect = make_portable_aggregate_commit(hostedPage);
    if (pageEffect === undefined) throw new Error("Missing projected document replay.");
    replica.replayHosted(pageEffect, 1);
    assert.equal(client.rev, 4);
    assert.equal(projectedHandle.active, true);
    assert.equal(localHandle.active, true);
    assert.equal(page.at([1, 0]).asElement()!.attrs.get("title"), "replayed");
    assert.equal(engine.currentLocalDocument(panelId)?.document.root, localDocument.document.root);

    const progress = { ...snapshot.authority, registryDigest: snapshot.registryDigest, prevRev: 2, rev: 3 };
    const projectedBeforeProgress = engine.currentReceivingDocument("page");
    assert.ok(projectedBeforeProgress);
    const consequences: [string, number][] = [];
    const stopConsequences = engine.observeReceivingConsequences(borrow => {
      const value = borrow.read();
      consequences.push([value.kind, value.documents.length]);
    });
    let graphEvents = 0;
    const stopGraph = client.commits.observe(() => { graphEvents += 1; });
    try { replica.advanceHostedProgress(progress); }
    finally { stopGraph(); stopConsequences(); }
    assert.equal(client.rev, 4);
    assert.equal(graphEvents, 0);
    assert.deepEqual(consequences, [["progress", 0]]);
    assert.equal(engine.currentReceivingDocument("page")?.document.root, projectedBeforeProgress.document.root);
    assert.equal(engine.currentLocalDocument(panelId)?.document.root, localDocument.document.root);
    ui.at(["value"]).set(3);
    assert.equal(client.rev, 5);

    server.doc.must("page").document.attrs.set({ kind: "path", path: [0, 0, 1, 0, 0] }, "title", "authority");
    const fallbackBase = capture_current_test_snapshot(internal_livemap_aggregate_authority(server));
    const fallback = Object.freeze({ ...fallbackBase, revision: 4 });
    const malformed = Object.freeze({ ...fallback, libraries: Object.freeze([
      Object.freeze({ ...fallback.libraries[0]!, root: encode_hosted_root(hsonTransform.fromJson({ value: "wrong" }).toNode()) }),
      ...fallback.libraries.slice(1),
    ]) });
    assert.throws(() => replica.restoreHosted(malformed), /Schema|schema/);
    assert.equal(ui.at(["value"]).snap(), 3);
    assert.equal(page.document.attrs.get({ kind: "path", path: [0, 0, 1, 0, 0] }, "title"), "replayed");
    assert.equal(client.rev, 5);
    replica.restoreHosted(fallback);
    assert.equal(client.rev, 6);
    assert.equal(ui.at(["value"]).snap(), 3);
    assert.equal(localHandle.active, true);
    assert.equal(projectedHandle.active, false);
    assert.equal(livemap_identity_epoch_accounting(panel).epoch, localEpoch);
    assert.equal(livemap_identity_epoch_accounting(panel).issued, issuedBeforeFallback);
    assert.equal(engine.currentLocalDocument(panelId)?.document.root, localDocument.document.root);
    assert.equal(engine.currentLocalDocument(panelId)?.document.overlay, localDocument.document.overlay);
    assert.equal(page.at([1, 0]).asElement()!.attrs.get("title"), "authority");
    assert.equal(localRestoreEvents, 0);
    assert.throws(() => validate_livemap_document_admission(engine.identityEpoch(), exact, "same-epoch",
      () => engine.documentCaptureContinuity(pageId)), /earlier recovery continuity/i);
    assert.equal(validate_livemap_document_admission(engine.identityEpoch(), localExact, "same-epoch",
      () => engine.documentCaptureContinuity(ids[3]!)), "same-epoch");
    stopLocal();
    replica.dispose();
  }

  // An action-only session has no map; a local-only session uses a real local registry.
  {
    const server = authority();
    const base = capture_current_test_snapshot(internal_livemap_aggregate_authority(server));
    const registry = Object.freeze({ ...base.registry, libraries: Object.freeze([]),
      digest: sha256_sync(JSON.stringify({ format: base.registry.format, libraries: [] })) });
    const snapshot = Object.freeze({ ...base, registry, registryDigest: registry.digest,
      libraries: Object.freeze([]) });
    const local = compose_client_portable_aggregate_internal(snapshot, local_initializers({
      ui: { json: { value: 0 }, schema: DataSchema },
    }));
    const replica = create_echo_aggregate_replica_capability_internal(local);
    const ui = local.data.must("ui");
    if (String(ui.mode) === "document") throw new Error("Expected local data library.");
    ui.at(["value"]).set(1);
    assert.equal(local.rev, 1);
    replica.advanceHostedProgress({ ...snapshot.authority, registryDigest: snapshot.registryDigest, prevRev: 0, rev: 1 });
    assert.equal(local.rev, 1);
    replica.restoreHosted(Object.freeze({ ...snapshot, revision: 1 }));
    assert.equal(local.rev, 1);
    assert.equal(ui.at(["value"]).snap(), 1);
    replica.dispose();
    assert.throws(() => compose_client_portable_aggregate_internal(snapshot, []), /no LiveMap/i);
  }

  for (const fixture of orderedRootReconstructionFixtures) {
    const original: HsonNode = { $_tag: "_hson_root", $_content: [fixture.graph] };
    const server = hsonLiveMap.create({ state: { json: Hson.data.fromSource(fixture.expectedJson) } });
    const snapshot = capture_current_test_snapshot(internal_livemap_aggregate_authority(server));
    const seeds = local_initializers({ ui: { json: Hson.data.fromSource(fixture.expectedJson) } });
    const stopConstruction = forbid_structural_js_enumeration();
    let client;
    try { client = compose_client_portable_aggregate_internal(snapshot, seeds); }
    finally { stopConstruction(); }
    assert.equal(canonical_hson_graph_equal(client.data.must("state").root(), original), true);
    assert.equal(canonical_hson_graph_equal(client.data.must("ui").root(), original), true);
    const ui = client.data.must("ui");
    const shared = client.data.must("state");
    const engine = internal_livemap_aggregate_authority(client);
    const identities = engine.libraries();
    const accounting = livemap_identity_epoch_accounting(ui);
    const laterSeeds = local_initializers({ later: { json: Hson.data.fromSource(fixture.expectedJson) } });
    const stopLocal = forbid_structural_js_enumeration();
    try { install_client_local_initializers_internal(client, laterSeeds); }
    finally { stopLocal(); }
    assert.equal(canonical_hson_graph_equal(client.data.must("later").root(), original), true);
    assert.equal(client.data.must("ui"), ui);
    assert.equal(client.data.must("state"), shared);
    assert.deepEqual(engine.libraries().slice(0, identities.length), identities);
    assert.deepEqual(livemap_identity_epoch_accounting(ui), accounting);

    const replica = create_echo_aggregate_replica_capability_internal(client);
    const commit = server.admit({ zzAdded: { json: Hson.data.fromSource(fixture.expectedJson) } }).commit;
    const added = commit.operations[0];
    assert.ok(added && "kind" in added.operation && added.operation.kind === "library-add");
    const topology: LiveMapLibraryAddOperation = { library: added.library, operation: added.operation };
    const digest = internal_livemap_aggregate_authority(server).hostedRegistry().digest;
    const beforeInvalid = client.capture();
    assert.throws(() => replica.installProjectedTopology(topology, "0".repeat(64)));
    assert.throws(() => replica.installProjectedTopology({ ...topology, library: "mismatched" }, digest));
    assert.throws(() => replica.installProjectedTopology({ ...topology, operation: { ...topology.operation,
      libraries: topology.operation.libraries.map(entry => ({ ...entry, mode: entry.mode === "data-array" ? "data-object" : "data-array" })) } }, digest));
    assert.deepEqual(client.capture(), beforeInvalid);
    const stopTopology = forbid_structural_js_enumeration();
    try { replica.installProjectedTopology(topology, digest); }
    finally { stopTopology(); }
    assert.equal(canonical_hson_graph_equal(client.data.must("zzAdded").root(), original), true);
    assert.equal(client.capture().libraries.find(entry => entry.name === "zzAdded")!.root.payload,
      server.capture().libraries.find(entry => entry.name === "zzAdded")!.root.payload);
    assert.equal(client.data.must("ui"), ui);
    assert.equal(client.data.must("state"), shared);
    assert.deepEqual(livemap_identity_epoch_accounting(ui), accounting);
    replica.dispose();
  }

  {
    const { snapshot, client, engine, replica } = setup();
    const shared = client.data.must("state");
    const local = client.doc.must("panel");
    const before = client.capture();
    const identities = engine.libraries();
    const accounting = livemap_identity_epoch_accounting(local);
    let publications = 0;
    const stop = client.commits.observe(() => { publications += 1; });
    const seeds = local_initializers({ later: { json: { items: ["a", "b"] } } });
    for (const kind of ["empty metadata", "nested empty metadata", "permuted array"] as const) {
      const malformed = seeds.map(seed => ({ ...seed, root: { ...seed.root,
        payload: corrupt_tagged_payload(seed.root.payload, kind) } }));
      // Retain the valid outer fingerprint: old decoding repaired back to that seed.
      assert.equal(malformed[0]!.fingerprint, seeds[0]!.fingerprint);
      assert.throws(() => admit_locus_local_initializers(malformed));
      assert.throws(() => compose_client_portable_aggregate_internal(snapshot, malformed));
      assert.throws(() => install_client_local_initializers_internal(client, malformed));
      assert.deepEqual(client.capture(), before);
      assert.deepEqual(engine.libraries(), identities);
      assert.deepEqual(livemap_identity_epoch_accounting(local), accounting);
      assert.equal(client.data.must("state"), shared);
      assert.equal(client.doc.must("panel"), local);
      assert.equal(publications, 0);
    }
    for (const kind of ["empty metadata", "nested empty metadata"] as const) {
      const malformed = { ...snapshot, libraries: snapshot.libraries.map(entry => ({ ...entry,
        root: { ...entry.root, payload: corrupt_tagged_payload(entry.root.payload, kind) } })) };
      assert.throws(() => compose_client_portable_aggregate_internal(malformed, []));
      assert.throws(() => replica.restoreHosted(malformed));
      assert.deepEqual(client.capture(), before);
      assert.equal(publications, 0);
    }
    stop();
    install_client_local_initializers_internal(client, seeds);
    assert.equal(canonical_hson_graph_equal(client.data.must("later").root(), hsonTransform.fromJson({ items: ["a", "b"] }).toNode()), true);
    assert.equal(client.doc.must("panel"), local);
    replica.restoreHosted(snapshot);
    assert.equal(client.data.must("state"), shared);
    replica.dispose();
  }

  let cssCases = 0;
  local_initializer_css_cases((_name, run) => { run(); cssCases++; });
  const cssWorker = repository_typescript_worker(new URL("./fixtures/local-initializer-css.worker.mts", import.meta.url));
  try {
    const result = await new Promise((resolve, reject) => {
      cssWorker.once("message", resolve); cssWorker.once("error", reject);
      cssWorker.once("exit", code => reject(new Error(`Local initializer CSS Worker exited ${code}`)));
    });
    assert.deepEqual(result, { cases: cssCases });
  } finally { await cssWorker.terminate(); }
  process.stdout.write(`ok - client library composition 6A.5 (${cssCases} focused CSS Node and ${cssCases} Worker groups)\n`);
});

await test("canonical Echo seeds retain authored editing on client-local Libraries", () => {
  const source = hsonLiveMap.create({ state: { json: 1 } });
  const snapshot = capture_current_test_snapshot(internal_livemap_aggregate_authority(source));
  const seeds = local_initializers({
    localPage: { document: "<main <i/>/>" },
    localParts: { parts: { item: { document: '<button hson:part "Local"/>' } } },
  });
  for (const fresh of [true, false]) {
    const client = compose_client_portable_aggregate_internal(snapshot, fresh ? seeds : []);
    if (!fresh) install_client_local_initializers_internal(client, seeds);
    const page = client.doc.must("localPage");
    const connector = hsonTransform.fromHson('<hson-part lib="localParts" at="item"/>').toNode().$_content[0]!;
    const revision = client.rev;
    page.at([1, 0]).asElement()!.insert(1, connector);
    assert.match(page.render(), /<button[^>]*>Local<\/button>/);
    assert.equal(client.rev, revision + 1);
    assert.equal(client.data.must("state").snap(), 1);
  }
});
