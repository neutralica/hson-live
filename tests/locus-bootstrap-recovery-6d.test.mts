import { retained_subject } from "./helpers/retained-livetree-subject.mts";
import { corrupt_tagged_payload } from "./helpers/tagged-codec-fixture.mts";
import { canonical_hson_graph_equal } from "../src/core/canonical-hson-equal.ts";
import { test_echo_transport } from "./helpers/echo-websocket-transport.mts";
import { bind_locus_websocket } from "../src/api/locus/locus.websocket.ts";
import { capture_internal_document } from "./helpers/document-capture.mts";
import assert from "node:assert/strict";
import { Hson, add_interaction, enable_interactions, hsonLiveMap, hsonMirror, type HsonSchema, type LiveMap } from "../src/index.ts";
import type { LocusWebSocketLike } from "../src/types/locus.types.ts";
import type { AuthorityProjectionSnapshot } from "../src/types/locus.projection.types.ts";
import { create_locus_hosted_aggregate_authority_internal } from "../src/api/locus/locus.aggregate.authority.ts";
import { create_echo_aggregate_client_internal } from "../src/api/echo/echo.aggregate-replica.ts";
import { local_initializers } from "./helpers/client-projection.mts";
import { make_echo_document_authority } from "../src/api/echo/echo.document-authority.ts";
import { LOCUS_HOSTED_AGGREGATE_SOCKET_FORMAT } from "../src/api/locus/locus.aggregate.protocol.ts";
import { internal_livemap_aggregate_authority } from "../src/api/livemap/livemap.internal.ts";
import { acquire_livemap_document_identity } from "../src/api/livemap/livemap.document.identity-handle.ts";
import { livemap_identity_epoch_accounting } from "../src/api/livemap/livemap.identity-epoch.ts";
import { validate_livemap_document_admission } from "../src/api/livemap/livemap.document.capture.ts";
import { validate_document_path } from "../src/api/livemap/livemap.document.path.ts";
import { encode_hosted_root } from "../src/api/livemap/livemap.hosted.ts";
import { INTERACTION_RESERVED_LIBRARY_KEY } from "../src/internal/interaction-storage.ts";
import { install_fake_document } from "./helpers/fake-document.mts";
import { test } from "node:test";

await test("Projected bootstrap and retained replay recover the expected state", async () => {
  const VisibleSchema: HsonSchema = Hson.schema`<hson:schema:data <object <'value' <string>>>>`;
  const PrivateSchema: HsonSchema = Hson.schema`<hson:schema:data <object <'PRIVATE_SCHEMA_SENTINEL' <string>>>>`;
  const UnselectedSchema: HsonSchema = Hson.schema`<hson:schema:data <object <'UNSELECTED_SCHEMA_SENTINEL' <string>>>>`;
  const LocalSchema: HsonSchema = Hson.schema`<hson:schema:data <object <'value' <string>>>>`;

  for (const kind of ["empty metadata", "nested empty metadata", "permuted array"] as const) {
    const authority = hsonLiveMap.fromLibraries({ state: { json: { items: ["a", "b"] } } });
    const server = create_locus_hosted_aggregate_authority_internal({ map: authority,
      libraries: [{ name: "state", ownership: "shared" }], defaultProjection: { libraries: ["state"] },
      authorizeProjection: () => ({ libraries: ["state"] }), maxHistoryBytes: 1 });
    const pair = socket_pair();
    const corrupt = (message: Record<string, unknown>) => {
      if (message.type !== "recovery-snapshot") return message;
      const snapshot = message.snapshot as AuthorityProjectionSnapshot;
      return { ...message, snapshot: { ...snapshot, libraries: snapshot.libraries.map(entry => ({ ...entry,
        root: { ...entry.root, payload: corrupt_tagged_payload(entry.root.payload, kind) } })) } };
    };
    pair.transformServer(corrupt);
    let detach = bind_locus_websocket(server, pair.server);
    const client = create_echo_aggregate_client_internal({ transport: test_echo_transport(pair.client), logicalMapId: server.logicalMapId,
      initializers: local_initializers({ local: { json: { value: "LOCAL_UNCHANGED" }, schema: LocalSchema } }) });
    await assert.rejects(client.connect());
    const rejectedInitialMap = client.map;
    assert.equal(rejectedInitialMap, undefined);
    pair.transformServer(message => message);
    await client.connect();
    const owned = client.map;
    if (!owned) throw new Error("Expected composed map.");
    const shared = owned.data.must("state");
    const local = owned.data.must("local");
    const before = owned.capture();
    const engine = internal_livemap_aggregate_authority(owned);
    const identities = engine.libraries();
    const accounting = livemap_identity_epoch_accounting(local);
    let published = 0;
    const stop = owned.commits.observe(() => { published += 1; });
    client.disconnect(); detach();
    await server.stage(draft => {
      const state = draft.data.must("state");
      if (String(state.mode) === "document") throw new Error("Expected data state.");
      state.at(["items", 0]).set("new");
    });
    pair.transformServer(corrupt);
    detach = bind_locus_websocket(server, pair.server);
    await assert.rejects(client.connect());
    assert.equal(client.map, owned);
    assert.deepEqual(owned.capture(), before);
    assert.deepEqual(engine.libraries(), identities);
    assert.deepEqual(livemap_identity_epoch_accounting(local), accounting);
    assert.equal(owned.data.must("state"), shared);
    assert.equal(owned.data.must("local"), local);
    assert.equal(client.lastAppliedRev, 0);
    assert.equal(published, 0);
    pair.transformServer(message => message);
    await client.connect();
    assert.equal(client.lastAppliedRev, 1);
    assert.equal(canonical_hson_graph_equal(owned.data.must("state").root(), authority.data.must("state").root()), true);
    assert.equal(owned.data.must("local"), local);
    stop(); client.dispose(); detach(); server.dispose();
  }

  function fixture(maxHistoryBytes?: number, afterRecoveryCut?: () => void | Promise<void>) {
    const map = hsonLiveMap.fromLibraries({
      visible: { json: { value: "VISIBLE_BOOTSTRAP_SENTINEL" }, schema: VisibleSchema },
      PRIVATE_NAME_SENTINEL: { json: { PRIVATE_SCHEMA_SENTINEL: "PRIVATE_ROOT_SENTINEL" }, schema: PrivateSchema },
      UNSELECTED_NAME_SENTINEL: { json: { UNSELECTED_SCHEMA_SENTINEL: "UNSELECTED_ROOT_SENTINEL" }, schema: UnselectedSchema },
    });
    const server = create_locus_hosted_aggregate_authority_internal({ map,
      libraries: [
        { name: "visible", ownership: "shared" },
        { name: "PRIVATE_NAME_SENTINEL", ownership: "private" },
        { name: "UNSELECTED_NAME_SENTINEL", ownership: "shared" },
      ],
      defaultProjection: { libraries: ["visible"] },
      authorizeProjection: () => ({ libraries: ["visible"] }),
      ...(maxHistoryBytes === undefined ? {} : { maxHistoryBytes }),
      ...(afterRecoveryCut === undefined ? {} : { internal: { afterRecoveryCut } }),
    });
    return { map, server };
  }

  function socket_pair() {
    const serverListeners = new Set<(raw: string) => void>();
    const clientListeners = new Set<(raw: string) => void>();
    const serverSent: string[] = [];
    const clientSent: string[] = [];
    let transformServer: ((message: Record<string, unknown>) => Record<string, unknown>) | undefined;
    const client: LocusWebSocketLike = {
      send(raw) { clientSent.push(raw); for (const listener of [...serverListeners]) listener(raw); }, close() {},
      onMessage(listener) { clientListeners.add(listener); return () => { clientListeners.delete(listener); }; },
      onClose() { return () => {}; },
    };
    const server: LocusWebSocketLike = {
      send(raw) {
        serverSent.push(raw);
        const message = JSON.parse(raw) as Record<string, unknown>;
        const delivered = JSON.stringify(transformServer?.(message) ?? message);
        for (const listener of [...clientListeners]) listener(delivered);
      }, close() {},
      onMessage(listener) { serverListeners.add(listener); return () => { serverListeners.delete(listener); }; },
      onClose() { return () => {}; },
    };
    return { client, server, serverSent, clientSent,
      transformServer(next: (message: Record<string, unknown>) => Record<string, unknown>) { transformServer = next; } };
  }

  function messages(raw: readonly string[]) { return raw.map((entry) => JSON.parse(entry) as Record<string, unknown>); }
  function hidden_absent(raw: string) {
    for (const sentinel of ["PRIVATE_NAME_SENTINEL", "PRIVATE_SCHEMA_SENTINEL", "PRIVATE_ROOT_SENTINEL",
      "UNSELECTED_NAME_SENTINEL", "UNSELECTED_SCHEMA_SENTINEL", "UNSELECTED_ROOT_SENTINEL"]) {
      assert.equal(raw.includes(sentinel), false, sentinel);
    }
    assert.equal(raw.includes("issuedQuids"), false);
    assert.equal(raw.includes("identityEpoch"), false);
  }
  function data_library(map: LiveMap | undefined, name: string) {
    const library = map?.data.must(name);
    if (library === undefined || String(library.mode) === "document") throw new Error("Expected data Library.");
    return library;
  }

  {
    const { server } = fixture(1);
    const pair = socket_pair();
    const snapshots: AuthorityProjectionSnapshot[] = [];
    pair.transformServer(message => {
      if (message.type !== "recovery-snapshot") return message;
      const snapshot = message.snapshot as AuthorityProjectionSnapshot;
      snapshots.push(snapshot);
      const presented = { ...snapshot, libraries: snapshot.libraries.map(entry => ({ ...entry,
        schema: `// equivalent contract\n ${entry.schema} ` as typeof entry.schema })) };
      hidden_absent(JSON.stringify(presented));
      return { ...message, snapshot: presented };
    });
    let detachServer = bind_locus_websocket(server, pair.server);
    const client = create_echo_aggregate_client_internal({ transport: test_echo_transport(pair.client), logicalMapId: server.logicalMapId });
    assert.equal((await client.connect()).outcome, "reconcile");
    const sameMap = client.map;
    client.disconnect();
    detachServer();
    await server.stage(draft => { const library = draft.data.must("visible"); if (String(library.mode) !== "document") library.at(["value"]).set("EQUIVALENT_SOURCE_RECOVERY"); });
    detachServer = bind_locus_websocket(server, pair.server);
    assert.equal((await client.connect()).outcome, "reconcile");
    assert.equal(client.map, sameMap);
    assert.equal(client.lastAppliedRev, 1);
    assert.equal(data_library(client.map, "visible").snap(["value"]), "EQUIVALENT_SOURCE_RECOVERY");
    assert.equal(snapshots.length, 2);
    assert.deepEqual(snapshots[1]!.authority, snapshots[0]!.authority);
    assert.equal(snapshots[1]!.projectionDigest, snapshots[0]!.projectionDigest);
    assert.deepEqual(snapshots[1]!.writableDocuments, snapshots[0]!.writableDocuments);
    assert.deepEqual(snapshots[1]!.libraries.map(({ root: _root, ...contract }) => contract),
      snapshots[0]!.libraries.map(({ root: _root, ...contract }) => contract));
    const created = messages(pair.serverSent).find(message => message.type === "session-created");
    assert.ok(created);
    assert.equal(typeof created.sessionId, "string");
    const resumed = messages(pair.serverSent).find(message => message.type === "session-attached");
    assert.ok(resumed);
    assert.equal(resumed.sessionId, created.sessionId);
    client.dispose();
    detachServer();
    server.dispose();
  }

  {
    const { map, server } = fixture();
    await server.stage((draft) => { const library = draft.data.must("PRIVATE_NAME_SENTINEL"); if (String(library.mode) !== "document") library.at(["PRIVATE_SCHEMA_SENTINEL"]).set("PRIVATE_REV_ONE"); });
    const pair = socket_pair();
    let detachServer = bind_locus_websocket(server, pair.server);
    const client = create_echo_aggregate_client_internal({ transport: test_echo_transport(pair.client), logicalMapId: server.logicalMapId,
      initializers: local_initializers({ local: { json: { value: "LOCAL_BOOTSTRAP" }, schema: LocalSchema } }) });
    const initial = await client.connect();
    assert.equal(initial.outcome, "reconcile");
    assert.equal(client.lastAppliedRev, 1);
    assert.equal(client.map?.rev, 1);
    assert.equal(data_library(client.map, "visible").snap(["value"]), "VISIBLE_BOOTSTRAP_SENTINEL");
    assert.equal(data_library(client.map, "local").snap(["value"]), "LOCAL_BOOTSTRAP");
    const initialSnapshot = pair.serverSent.find((raw) => JSON.parse(raw).type === "recovery-snapshot");
    assert.ok(initialSnapshot);
    assert.equal(JSON.parse(initialSnapshot).snapshot.format, "hson-authority-projection-snapshot");
    assert.equal(JSON.parse(initialSnapshot).format, LOCUS_HOSTED_AGGREGATE_SOCKET_FORMAT);
    hidden_absent(initialSnapshot);
    const local = data_library(client.map, "local");
    const localHandle = local.at(["value"]);
    client.disconnect();
    detachServer();
    localHandle.set("LOCAL_DISCONNECTED");
    assert.equal(client.lastAppliedRev, 1);
    await server.stage((draft) => { const library = draft.data.must("visible"); if (String(library.mode) !== "document") library.at(["value"]).set("VISIBLE_REPLAY_SENTINEL"); });
    await server.stage((draft) => { const library = draft.data.must("PRIVATE_NAME_SENTINEL"); if (String(library.mode) !== "document") library.at(["PRIVATE_SCHEMA_SENTINEL"]).set("PRIVATE_REPLAY_SENTINEL"); });
    await server.stage((draft) => { const library = draft.data.must("UNSELECTED_NAME_SENTINEL"); if (String(library.mode) !== "document") library.at(["UNSELECTED_SCHEMA_SENTINEL"]).set("UNSELECTED_REPLAY_SENTINEL"); });
    detachServer = bind_locus_websocket(server, pair.server);
    const recovered = await client.connect();
    assert.equal(recovered.outcome, "replay");
    assert.equal(client.lastAppliedRev, 4);
    assert.equal(data_library(client.map, "visible").snap(["value"]), "VISIBLE_REPLAY_SENTINEL");
    assert.equal(localHandle.snap(), "LOCAL_DISCONNECTED");
    assert.equal(client.map?.data.must("local"), local);
    const replay = pair.serverSent.filter((raw) => ["recovery-commit", "recovery-progress"].includes(JSON.parse(raw).type));
    assert.deepEqual(replay.map((raw) => JSON.parse(raw).type), ["recovery-commit", "recovery-progress", "recovery-progress"]);
    assert.deepEqual(replay.map((raw) => { const message = JSON.parse(raw); return message.commit?.commit?.rev ?? message.progress?.rev; }), [2, 3, 4]);
    for (const raw of replay) hidden_absent(raw);
    assert.ok(replay[0]?.includes("VISIBLE_REPLAY_SENTINEL"));
    client.dispose();
    detachServer();
    server.dispose();
    void map;
  }

  {
    let afterCuts = 0;
    let mutateDuringCut: (() => Promise<void>) | undefined;
    const { server } = fixture(1, async () => {
      afterCuts += 1;
      if (afterCuts === 2) await mutateDuringCut?.();
    });
    mutateDuringCut = async () => {
      await server.stage((draft) => {
        const visible = draft.data.must("visible");
        const hidden = draft.data.must("PRIVATE_NAME_SENTINEL");
        if (String(visible.mode) !== "document") visible.at(["value"]).set("VISIBLE_TAIL_SENTINEL");
        if (String(hidden.mode) !== "document") hidden.at(["PRIVATE_SCHEMA_SENTINEL"]).set("PRIVATE_TAIL_SENTINEL");
      });
    };
    const pair = socket_pair();
    let detachServer = bind_locus_websocket(server, pair.server);
    const client = create_echo_aggregate_client_internal({ transport: test_echo_transport(pair.client), logicalMapId: server.logicalMapId,
      initializers: local_initializers({ local: { json: { value: "LOCAL_FALLBACK" }, schema: LocalSchema } }) });
    await client.connect();
    const sameMap = client.map;
    const local = data_library(client.map, "local");
    const localHandle = local.at(["value"]);
    client.disconnect();
    detachServer();
    localHandle.set("LOCAL_DURING_FALLBACK");
    await server.stage((draft) => { const library = draft.data.must("visible"); if (String(library.mode) !== "document") library.at(["value"]).set("VISIBLE_FALLBACK_SENTINEL"); });
    await server.stage((draft) => { const library = draft.data.must("PRIVATE_NAME_SENTINEL"); if (String(library.mode) !== "document") library.at(["PRIVATE_SCHEMA_SENTINEL"]).set("PRIVATE_FALLBACK_SENTINEL"); });
    detachServer = bind_locus_websocket(server, pair.server);
    const result = await client.connect();
    assert.equal(result.outcome, "reconcile");
    assert.equal(client.map, sameMap);
    for (let turn = 0; turn < 30 && client.lastAppliedRev !== 3; turn++) await Promise.resolve();
    assert.equal(client.lastAppliedRev, 3);
    assert.equal(localHandle.snap(), "LOCAL_DURING_FALLBACK");
    assert.equal(data_library(client.map, "visible").snap(["value"]), "VISIBLE_TAIL_SENTINEL");
    const fallbackFrames = pair.serverSent.filter((raw) => ["recovery-snapshot", "commit", "progress"].includes(JSON.parse(raw).type));
    assert.equal(fallbackFrames.filter((raw) => JSON.parse(raw).type === "recovery-snapshot").length, 2);
    const secondSnapshot = fallbackFrames.filter((raw) => JSON.parse(raw).type === "recovery-snapshot")[1]!;
    assert.equal(JSON.parse(secondSnapshot).snapshot.revision, 2);
    assert.ok(secondSnapshot.includes("VISIBLE_FALLBACK_SENTINEL"));
    const tail = fallbackFrames.find((raw) => JSON.parse(raw).type === "commit");
    assert.ok(tail);
    assert.equal(JSON.parse(tail).commit.commit.rev, 3);
    assert.ok(tail.includes("VISIBLE_TAIL_SENTINEL"));
    for (const raw of [secondSnapshot, tail]) hidden_absent(raw);
    client.dispose();
    detachServer();
    server.dispose();
  }

  {
    const map = hsonLiveMap.fromLibraries({
      PRIVATE_NAME_SENTINEL: { json: { PRIVATE_SCHEMA_SENTINEL: "PRIVATE_ROOT_SENTINEL" }, schema: PrivateSchema },
    });
    const server = create_locus_hosted_aggregate_authority_internal({ map,
      libraries: [{ name: "PRIVATE_NAME_SENTINEL", ownership: "private" }],
      defaultProjection: { libraries: [] },
    });
    const pair = socket_pair();
    let detachServer = bind_locus_websocket(server, pair.server);
    const client = create_echo_aggregate_client_internal({ transport: test_echo_transport(pair.client), logicalMapId: server.logicalMapId });
    await client.connect();
    assert.equal(client.map, undefined);
    assert.equal(client.lastAppliedRev, 0);
    client.disconnect();
    detachServer();
    await server.stage((draft) => { const library = draft.data.must("PRIVATE_NAME_SENTINEL"); if (String(library.mode) !== "document") library.at(["PRIVATE_SCHEMA_SENTINEL"]).set("PRIVATE_ENDPOINT_SENTINEL"); });
    detachServer = bind_locus_websocket(server, pair.server);
    const recovered = await client.connect();
    assert.equal(recovered.outcome, "replay");
    assert.equal(client.map, undefined);
    assert.equal(client.lastAppliedRev, 1);
    const progress = pair.serverSent.find((raw) => JSON.parse(raw).type === "recovery-progress");
    assert.ok(progress);
    hidden_absent(progress);
    client.dispose();
    detachServer();
    server.dispose();
  }

  {
    const map = hsonLiveMap.fromLibraries({
      PRIVATE_NAME_SENTINEL: { json: { PRIVATE_SCHEMA_SENTINEL: "PRIVATE_ROOT_SENTINEL" }, schema: PrivateSchema },
    });
    const server = create_locus_hosted_aggregate_authority_internal({ map,
      libraries: [{ name: "PRIVATE_NAME_SENTINEL", ownership: "private" }],
      defaultProjection: { libraries: [] }, maxHistoryBytes: 1 });
    const pair = socket_pair();
    let detach = bind_locus_websocket(server, pair.server);
    const client = create_echo_aggregate_client_internal({ transport: test_echo_transport(pair.client), logicalMapId: server.logicalMapId,
      initializers: local_initializers({ local: { json: { value: "LOCAL_ONLY_INITIAL" }, schema: LocalSchema } }) });
    await client.connect();
    const sameMap = client.map;
    const handle = data_library(sameMap, "local").at(["value"]);
    client.disconnect(); detach();
    handle.set("LOCAL_ONLY_DISCONNECTED");
    await server.stage((draft) => {
      const hidden = draft.data.must("PRIVATE_NAME_SENTINEL");
      if (String(hidden.mode) !== "document") hidden.at(["PRIVATE_SCHEMA_SENTINEL"]).set("PRIVATE_LOCAL_ONLY_SENTINEL");
    });
    detach = bind_locus_websocket(server, pair.server);
    assert.equal((await client.connect()).outcome, "reconcile");
    assert.equal(client.map, sameMap);
    assert.equal(client.lastAppliedRev, 1);
    assert.equal(handle.snap(), "LOCAL_ONLY_DISCONNECTED");
    assert.equal(pair.serverSent.some((raw) => raw.includes("PRIVATE_LOCAL_ONLY_SENTINEL")), false);
    client.dispose(); detach(); server.dispose();
  }

  {
    const { server } = fixture();
    const pair = socket_pair();
    bind_locus_websocket(server, pair.server);
    pair.client.send(JSON.stringify({ type: "session-create", id: "create-projection-mismatch" }));
    await Promise.resolve();
    const initial = messages(pair.serverSent).find((message) => message.type === "session-created");
    assert.ok(initial);
    pair.client.send(JSON.stringify({ type: "recover", id: "initial-projection-mismatch", logicalMapId: server.logicalMapId }));
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
    const plan = messages(pair.serverSent).find((message) => message.type === "recovery-plan");
    assert.ok(plan);
    pair.client.send(JSON.stringify({ type: "recover", id: "bad-projection", logicalMapId: server.logicalMapId,
      incarnationId: plan.incarnationId, registryDigest: plan.registryDigest,
      projectionDigest: "a".repeat(64), projectionSequence: 0, lastAppliedRev: 0 }));
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
    const bad = messages(pair.serverSent).find((message) => message.type === "recovery-plan"
      && message.id === "bad-projection" && message.outcome === "reconcile"
      && message.reason === "projection_changed");
    assert.ok(bad);
    pair.client.send(JSON.stringify({ type: "recover", id: "bad-projection-sequence", logicalMapId: server.logicalMapId,
      incarnationId: plan.incarnationId, registryDigest: plan.registryDigest,
      projectionDigest: plan.projectionDigest, projectionSequence: 1, lastAppliedRev: 0 }));
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
    const staleSequence = messages(pair.serverSent).find((message) => message.type === "recovery-plan"
      && message.id === "bad-projection-sequence" && message.outcome === "reconcile"
      && message.reason === "projection_changed");
    assert.ok(staleSequence);
    assert.equal(pair.serverSent.some((raw) => raw.includes("PRIVATE_NAME_SENTINEL")), false);
    server.dispose();
  }

  {
    const DocumentSchema: HsonSchema = Hson.schema.fromHson(`<schema "hson:schema" type "document" tag "html" content <sequence [<tag "head" content "empty">, <tag "body" content <sequence [<tag "main" content "empty">]>>]>>` as Parameters<typeof Hson.schema.fromHson>[0]);
    const map = hsonLiveMap.fromLibraries({
      page: { document: "<main/>", schema: DocumentSchema },
      PRIVATE_NAME_SENTINEL: { document: "<main/>", schema: DocumentSchema },
    });
    enable_interactions(map);
    const server = create_locus_hosted_aggregate_authority_internal({ map,
      libraries: [{ name: "page", ownership: "shared" },
        { name: "PRIVATE_NAME_SENTINEL", ownership: "private" }],
      defaultProjection: { libraries: ["page"], systemFeatures: ["interactions"] },
      authorizeProjection: () => ({ libraries: ["page"], systemFeatures: ["interactions"] }),
    });
    const pair = socket_pair();
    let detachServer = bind_locus_websocket(server, pair.server);
    const client = create_echo_aggregate_client_internal({ transport: test_echo_transport(pair.client), logicalMapId: server.logicalMapId });
    await client.connect();
    client.disconnect();
    detachServer();
    const listener = Object.freeze({ event: "click", target: "element" as const, capture: false, once: false,
      passive: false, missingTarget: "ignore" as const, preventDefault: false, stopPropagation: false,
      stopImmediatePropagation: false });
    await server.stage((draft) => {
      add_interaction(draft, { id: "visible", subject: { library: "page", path: [99] }, listener,
        kind: "browser", key: "VISIBLE_INTERACTION_REPLAY_SENTINEL", args: Hson.data.from(null) });
      add_interaction(draft, { id: "hidden", subject: { library: "PRIVATE_NAME_SENTINEL", path: [99] }, listener,
        kind: "browser", key: "PRIVATE_INTERACTION_REPLAY_SENTINEL", args: Hson.data.from(null) });
    });
    await server.stage((draft) => {
      add_interaction(draft, { id: "hidden-again", subject: { library: "PRIVATE_NAME_SENTINEL", path: [98] }, listener,
        kind: "browser", key: "PRIVATE_INTERACTION_ONLY_SENTINEL", args: Hson.data.from(null) });
    });
    detachServer = bind_locus_websocket(server, pair.server);
    const result = await client.connect();
    assert.equal(result.outcome, "replay");
    assert.equal(client.lastAppliedRev, 2);
    const replay = pair.serverSent.filter((raw) => ["recovery-commit", "recovery-progress"].includes(JSON.parse(raw).type));
    assert.deepEqual(replay.map((raw) => JSON.parse(raw).type), ["recovery-commit", "recovery-progress"]);
    assert.ok(replay[0]?.includes("VISIBLE_INTERACTION_REPLAY_SENTINEL"));
    for (const raw of replay) {
      assert.equal(raw.includes("PRIVATE_INTERACTION_REPLAY_SENTINEL"), false);
      assert.equal(raw.includes("PRIVATE_INTERACTION_ONLY_SENTINEL"), false);
      assert.equal(raw.includes("PRIVATE_NAME_SENTINEL"), false);
    }
    client.dispose();
    detachServer();
    server.dispose();
  }

  {
    const { server } = fixture(4_000);
    const pairs = [socket_pair(), socket_pair(), socket_pair()];
    let detach = pairs.map((pair) => bind_locus_websocket(server, pair.server));
    const clients = pairs.map((pair, index) => create_echo_aggregate_client_internal({
      transport: test_echo_transport(pair.client), logicalMapId: server.logicalMapId,
      initializers: local_initializers({ local: { json: { value: `LOCAL_${index}` }, schema: LocalSchema } }),
    }));
    await Promise.all(clients.map((client) => client.connect()));
    const [live, replay, fallback] = clients;
    if (live === undefined || replay === undefined || fallback === undefined) throw new Error("Expected three clients.");
    fallback.disconnect();
    detach[2]?.();
    data_library(fallback.map, "local").at(["value"]).set("LOCAL_FALLBACK_DIVERGENCE");
    await server.stage((draft) => { const library = draft.data.must("visible"); if (String(library.mode) !== "document") library.at(["value"]).set("VISIBLE_ONE"); });
    await server.stage((draft) => { const library = draft.data.must("PRIVATE_NAME_SENTINEL"); if (String(library.mode) !== "document") library.at(["PRIVATE_SCHEMA_SENTINEL"]).set("PRIVATE_LARGE_" + "x".repeat(6_000)); });
    replay.disconnect();
    detach[1]?.();
    data_library(replay.map, "local").at(["value"]).set("LOCAL_REPLAY_DIVERGENCE");
    data_library(live.map, "local").at(["value"]).set("LOCAL_LIVE_DIVERGENCE");
    await server.stage((draft) => { const library = draft.data.must("visible"); if (String(library.mode) !== "document") library.at(["value"]).set("VISIBLE_FINAL"); });
    detach[1] = bind_locus_websocket(server, pairs[1]!.server);
    detach[2] = bind_locus_websocket(server, pairs[2]!.server);
    const replayResult = await replay.connect();
    const fallbackResult = await fallback.connect();
    assert.equal(replayResult.outcome, "replay");
    assert.equal(fallbackResult.outcome, "reconcile");
    for (const client of clients) {
      assert.equal(client.lastAppliedRev, 3);
      assert.equal(data_library(client.map, "visible").snap(["value"]), "VISIBLE_FINAL");
    }
    assert.equal(data_library(live.map, "local").snap(["value"]), "LOCAL_LIVE_DIVERGENCE");
    assert.equal(data_library(replay.map, "local").snap(["value"]), "LOCAL_REPLAY_DIVERGENCE");
    assert.equal(data_library(fallback.map, "local").snap(["value"]), "LOCAL_FALLBACK_DIVERGENCE");
    for (const pair of pairs) for (const raw of pair.serverSent.filter((entry) => ["recovery-snapshot", "recovery-commit", "commit"].includes(JSON.parse(entry).type))) hidden_absent(raw);
    for (const client of clients) client.dispose();
    for (const stop of detach) stop();
    server.dispose();
  }

  {
    const PageSchema: HsonSchema = Hson.schema.fromHson(`<schema "hson:schema" type "document" tag "html" content <sequence [<tag "head" content "empty">, <tag "body" content <sequence [<tag "main" content "empty">]>>]>>` as Parameters<typeof Hson.schema.fromHson>[0]);
    const map = hsonLiveMap.fromLibraries({
      page: { document: "<main/>", schema: PageSchema },
      PRIVATE_NAME_SENTINEL: { document: "<main/>", schema: PageSchema },
      privateData: { json: { value: "initial" }, schema: LocalSchema },
    });
    enable_interactions(map);
    const server = create_locus_hosted_aggregate_authority_internal({ map,
      libraries: [{ name: "page", ownership: "shared" },
        { name: "PRIVATE_NAME_SENTINEL", ownership: "private" },
        { name: "privateData", ownership: "private" }],
      defaultProjection: { libraries: ["page"], systemFeatures: ["interactions"] },
      authorizeProjection: () => ({ libraries: ["page"], systemFeatures: ["interactions"] }),
      maxHistoryBytes: 200_000 });
    const listener = Object.freeze({ event: "click", target: "element" as const, capture: false, once: false,
      passive: false, missingTarget: "ignore" as const, preventDefault: false, stopPropagation: false,
      stopImmediatePropagation: false });
    const add = (draft: Parameters<Parameters<typeof server.stage>[0]>[0], id: string, library: string, key: string) =>
      add_interaction(draft, { id, subject: { library, path: [99] }, listener,
        kind: "browser", key, args: Hson.data.from(null) });
    await server.stage((draft) => {
      add(draft, "visible-start", "page", "VISIBLE_INTERACTION_BOOTSTRAP_SENTINEL");
      add(draft, "hidden-start", "PRIVATE_NAME_SENTINEL", "PRIVATE_INTERACTION_BOOTSTRAP_SENTINEL");
    });
    const pairs = [socket_pair(), socket_pair(), socket_pair()];
    const detach = pairs.map((pair) => bind_locus_websocket(server, pair.server));
    const clients = pairs.map((pair) => create_echo_aggregate_client_internal({ transport: test_echo_transport(pair.client),
      logicalMapId: server.logicalMapId }));
    await Promise.all(clients.map((client) => client.connect()));
    const [live, replay, fallback] = clients;
    if (live === undefined || replay === undefined || fallback === undefined) throw new Error("Expected three interaction clients.");
    for (const pair of pairs) {
      const bootstrap = pair.serverSent.find((raw) => JSON.parse(raw).type === "recovery-snapshot");
      assert.ok(bootstrap?.includes("VISIBLE_INTERACTION_BOOTSTRAP_SENTINEL"));
      if (bootstrap === undefined) throw new Error("Missing interaction bootstrap.");
      assert.equal(bootstrap.includes("PRIVATE_INTERACTION_BOOTSTRAP_SENTINEL"), false);
    }
    fallback.disconnect(); detach[2]?.();
    await server.stage((draft) => add(draft, "visible-second", "page", "VISIBLE_INTERACTION_SECOND_SENTINEL"));
    await server.stage((draft) => {
      const privateData = draft.data.must("privateData");
      if (String(privateData.mode) !== "document") privateData.at(["value"]).set("PRIVATE_EVICTION_SENTINEL" + "x".repeat(250_000));
    });
    replay.disconnect(); detach[1]?.();
    await server.stage((draft) => add(draft, "visible-third", "page", "VISIBLE_INTERACTION_THIRD_SENTINEL"));
    await server.stage((draft) => add(draft, "hidden-second", "PRIVATE_NAME_SENTINEL", "PRIVATE_INTERACTION_TAIL_SENTINEL"));
    bind_locus_websocket(server, pairs[1]!.server);
    bind_locus_websocket(server, pairs[2]!.server);
    assert.equal((await replay.connect()).outcome, "replay");
    assert.equal((await fallback.connect()).outcome, "reconcile");
    const projectedSystem = (client: typeof live) => {
      if (client.map === undefined) throw new Error("Missing composed interaction map.");
      const engine = internal_livemap_aggregate_authority(client.map);
      const state = engine.systemState(INTERACTION_RESERVED_LIBRARY_KEY);
      if (state === undefined) throw new Error("Missing projected interaction state.");
      return encode_hosted_root(engine.systemRoot(state)).payload;
    };
    assert.equal(live.lastAppliedRev, 5);
    assert.equal(replay.lastAppliedRev, 5);
    assert.equal(fallback.lastAppliedRev, 5);
    assert.equal(projectedSystem(replay), projectedSystem(live));
    assert.equal(projectedSystem(fallback), projectedSystem(live));
    assert.ok(projectedSystem(live).includes("VISIBLE_INTERACTION_THIRD_SENTINEL"));
    assert.equal(projectedSystem(live).includes("PRIVATE_INTERACTION_TAIL_SENTINEL"), false);
    const fallbackSnapshots = pairs[2]!.serverSent.filter((raw) => JSON.parse(raw).type === "recovery-snapshot");
    assert.equal(fallbackSnapshots.length, 2);
    for (const raw of [fallbackSnapshots[1]!, ...pairs[1]!.serverSent.filter((entry) =>
      ["recovery-commit", "recovery-progress"].includes(JSON.parse(entry).type))]) {
      assert.equal(raw.includes("PRIVATE_INTERACTION_BOOTSTRAP_SENTINEL"), false);
      assert.equal(raw.includes("PRIVATE_INTERACTION_TAIL_SENTINEL"), false);
      assert.equal(raw.includes("PRIVATE_EVICTION_SENTINEL"), false);
    }
    for (const client of clients) client.dispose();
    server.dispose();
  }

  for (const mode of ["reconcile", "replay"] as const) {
    const { server } = fixture(mode === "reconcile" ? 1 : undefined);
    const pair = socket_pair();
    let detachServer = bind_locus_websocket(server, pair.server);
    const client = create_echo_aggregate_client_internal({ transport: test_echo_transport(pair.client), logicalMapId: server.logicalMapId,
      initializers: local_initializers({ local: { json: { value: "LOCAL_UNCHANGED" }, schema: LocalSchema } }) });
    await client.connect();
    const sameMap = client.map;
    const original = data_library(client.map, "visible").snap(["value"]);
    client.disconnect();
    detachServer();
    await server.stage((draft) => { const library = draft.data.must("visible"); if (String(library.mode) !== "document") library.at(["value"]).set("VISIBLE_MALFORMED_SOURCE"); });
    pair.transformServer((message) => {
      if (mode === "reconcile" && message.type === "recovery-snapshot") {
        const snapshot = message.snapshot as Record<string, unknown>;
        return { ...message, snapshot: { ...snapshot, projectionDigest: "0".repeat(64) } };
      }
      if (mode === "replay" && message.type === "recovery-commit") {
        const envelope = message.commit as Record<string, unknown>;
        return { ...message, commit: { ...envelope, format: "retired-complete-recovery-format" } };
      }
      return message;
    });
    detachServer = bind_locus_websocket(server, pair.server);
    await assert.rejects(client.connect());
    assert.equal(client.map, sameMap);
    assert.equal(client.lastAppliedRev, 0);
    assert.equal(data_library(client.map, "visible").snap(["value"]), original);
    assert.equal(data_library(client.map, "local").snap(["value"]), "LOCAL_UNCHANGED");
    client.dispose();
    detachServer();
    server.dispose();
  }

  {
    let cuts = 0;
    let createTail: (() => Promise<void>) | undefined;
    const { server } = fixture(1, async () => { cuts += 1; if (cuts === 2) await createTail?.(); });
    createTail = async () => {
      await server.stage((draft) => {
        const visible = draft.data.must("visible");
        if (String(visible.mode) !== "document") visible.at(["value"]).set("VISIBLE_TAIL_FAILURE_SENTINEL");
      });
    };
    const pair = socket_pair();
    let detach = bind_locus_websocket(server, pair.server);
    const client = create_echo_aggregate_client_internal({ transport: test_echo_transport(pair.client), logicalMapId: server.logicalMapId });
    await client.connect();
    client.disconnect(); detach();
    await server.stage((draft) => {
      const visible = draft.data.must("visible");
      if (String(visible.mode) !== "document") visible.at(["value"]).set("VISIBLE_SNAPSHOT_BEFORE_BAD_TAIL");
    });
    pair.transformServer((message) => message.type === "commit"
      ? { ...message, commit: { ...(message.commit as Record<string, unknown>), format: "invalid-tail-format" } }
      : message);
    detach = bind_locus_websocket(server, pair.server);
    const result = await client.connect();
    assert.equal(result.outcome, "reconcile");
    assert.equal(result.revision, 1);
    assert.equal(client.lastAppliedRev, 1);
    assert.equal(data_library(client.map, "visible").snap(["value"]), "VISIBLE_SNAPSHOT_BEFORE_BAD_TAIL");
    for (let turn = 0; turn < 30 && client.diagnostics().status !== "failed"; turn++) await Promise.resolve();
    assert.equal(client.diagnostics().status, "failed");
    client.dispose(); detach(); server.dispose();
  }

  {
    install_fake_document();
    const PageSchema: HsonSchema = Hson.schema.fromHson(`<schema "hson:schema" type "document" tag "html" content <sequence [<tag "head" content "empty">, <tag "body" content <sequence [<tag "main" content "empty">]>>]>>` as Parameters<typeof Hson.schema.fromHson>[0]);
    const PanelSchema: HsonSchema = Hson.schema.fromHson(`<schema "hson:schema" type "document" tag "html" content <sequence [<tag "head" content "empty">, <tag "body" content <sequence [<tag "aside" content "empty">]>>]>>` as Parameters<typeof Hson.schema.fromHson>[0]);
    const map = hsonLiveMap.fromLibraries({ page: { document: "<main/>", schema: PageSchema } });
    const server = create_locus_hosted_aggregate_authority_internal({ map,
      libraries: [{ name: "page", ownership: "shared" }],
      defaultProjection: { libraries: ["page"] }, authorizeProjection: () => ({ libraries: ["page"] }), maxHistoryBytes: 1 });
    const pair = socket_pair();
    let detach = bind_locus_websocket(server, pair.server);
    const client = create_echo_aggregate_client_internal({ transport: test_echo_transport(pair.client),
      logicalMapId: server.logicalMapId,
      initializers: local_initializers({ panel: { document: "<aside/>", schema: PanelSchema } }) });
    await client.connect();
    const sameMap = client.map;
    const page = sameMap?.doc.must("page");
    const panel = sameMap?.doc.must("panel");
    if (sameMap === undefined || page?.mode !== "document" || panel?.mode !== "document") throw new Error("Expected projected and local documents.");
    const pageMirror = hsonMirror(page);
    const panelMirror = hsonMirror(panel);
    const localTree = retained_subject(panelMirror.tree);
    const projectedHandle = acquire_livemap_document_identity(page.document, { kind: "path", path: [0,0,1,0,0] });
    const localHandle = acquire_livemap_document_identity(panel.document, { kind: "path", path: [0,0,1,0,0] });
    const projectedExact = capture_internal_document(sameMap, "page", { identity: "same-epoch" });
    const engine = internal_livemap_aggregate_authority(sameMap);
    const projectedId = engine.libraries()[0]!;
    const localEpoch = livemap_identity_epoch_accounting(panel).epoch;
    const localQuid = panelMirror.tree.find.must.byTag("aside").quid;
    client.disconnect();
    detach();
    const completion = make_echo_document_authority(
      async () => Object.freeze({ accepted: true, completionRev: 1 }),
      () => client.lastAppliedRev ?? 0,
      (listener) => client.observeAuthorityPosition(listener),
      () => true,
      undefined,
      undefined,
      () => ({ logicalMapId: server.logicalMapId, incarnationId: client.incarnationId }),
    );
    let completionSettled = false;
    const pendingCompletion = completion.enqueue(() => Object.freeze({
      name: "document.attrs.clear" as const,
      payload: { target: { kind: "path" as const, path: validate_document_path([0,0,1,0,0]) } },
    }));
    void pendingCompletion.then(() => { completionSettled = true; });
    for (let turn = 0; turn < 8 && completion.pendingRevisionWaits() === 0; turn += 1) await Promise.resolve();
    assert.equal(completion.pendingRevisionWaits(), 1);
    panel.document.attrs.set({ kind: "path", path: [0,0,1,0,0] }, "title", "LOCAL_DOCUMENT_DISCONNECTED");
    assert.equal(completionSettled, false);
    await server.stage((draft) => {
      const projected = draft.doc.must("page");
      if ("graph" in projected) projected.graph({ domain: "graph", op: "set-attr", target: { kind: "path", path: validate_document_path([0,0,1,0,0]) }, name: "title", value: "PROJECTED_DOCUMENT_FALLBACK" });
    });
    const localUpdates = panelMirror.diagnostics().updatesApplied;
    detach = bind_locus_websocket(server, pair.server);
    const result = await client.connect();
    await pendingCompletion;
    assert.equal(completionSettled, true);
    assert.equal(result.outcome, "reconcile");
    assert.equal(client.map, sameMap);
    assert.equal(client.lastAppliedRev, 1);
    assert.equal(panel.document.attrs.get({ kind: "path", path: [0,0,1,0,0] }, "title"), "LOCAL_DOCUMENT_DISCONNECTED");
    assert.equal(page.document.attrs.get({ kind: "path", path: [0,0,1,0,0] }, "title"), "PROJECTED_DOCUMENT_FALLBACK");
    assert.equal(retained_subject(panelMirror.tree), localTree);
    assert.equal(panelMirror.diagnostics().updatesApplied, localUpdates);
    assert.equal(localHandle.active, true);
    assert.equal(panelMirror.tree.find.must.byTag("aside").quid, localQuid);
    assert.equal(projectedHandle.active, false);
    assert.equal(livemap_identity_epoch_accounting(panel).epoch, localEpoch);
    assert.throws(() => validate_livemap_document_admission(engine.identityEpoch(), projectedExact, "same-epoch",
      () => engine.documentCaptureContinuity(projectedId)), /earlier recovery continuity/i);
    assert.equal(pageMirror.tree.find.must.byTag("main").attrs.get("title"), "PROJECTED_DOCUMENT_FALLBACK");
    pageMirror.dispose();
    panelMirror.dispose();
    completion.dispose();
    client.dispose();
    detach();
    server.dispose();
  }

  {
    const PageSchema: HsonSchema = Hson.schema.fromHson(`<schema "hson:schema" type "document" tag "html" content <sequence [<tag "head" content "empty">, <tag "body" content <sequence [<tag "main" content "empty">]>>]>>` as Parameters<typeof Hson.schema.fromHson>[0]);
    const PanelSchema: HsonSchema = Hson.schema.fromHson(`<schema "hson:schema" type "document" tag "html" content <sequence [<tag "head" content "empty">, <tag "body" content <sequence [<tag "aside" content "empty">]>>]>>` as Parameters<typeof Hson.schema.fromHson>[0]);
    const map = hsonLiveMap.fromLibraries({
      page: { document: "<main/>", schema: PageSchema },
      PRIVATE_NAME_SENTINEL: { document: "<main/>", schema: PageSchema },
    });
    const server = create_locus_hosted_aggregate_authority_internal({ map,
      libraries: [{ name: "page", ownership: "shared" },
        { name: "PRIVATE_NAME_SENTINEL", ownership: "private" }],
      defaultProjection: { libraries: ["page"] }, authorizeProjection: () => ({ libraries: ["page"] }) });
    const pair = socket_pair();
    let detach = bind_locus_websocket(server, pair.server);
    const client = create_echo_aggregate_client_internal({ transport: test_echo_transport(pair.client),
      logicalMapId: server.logicalMapId,
      initializers: local_initializers({ panel: { document: "<aside/>", schema: PanelSchema } }) });
    await client.connect();
    const page = client.map?.doc.must("page");
    const panel = client.map?.doc.must("panel");
    if (page?.mode !== "document" || panel?.mode !== "document") throw new Error("Expected two document Libraries.");
    const projectedMirror = hsonMirror(page);
    const localMirror = hsonMirror(panel);
    const localTree = retained_subject(localMirror.tree);
    const localQuid = localMirror.tree.find.must.byTag("aside").quid;
    client.disconnect(); detach();
    panel.document.attrs.set({ kind: "path", path: [0,0,1,0,0] }, "title", "LOCAL_DOCUMENT_REPLAY_SURVIVES");
    await server.stage((draft) => {
      const projected = draft.doc.must("page");
      if ("graph" in projected) projected.graph({ domain: "graph", op: "set-attr",
        target: { kind: "path", path: validate_document_path([0,0,1,0,0]) }, name: "title", value: "PROJECTED_DOCUMENT_REPLAY" });
    });
    await server.stage((draft) => {
      const hidden = draft.doc.must("PRIVATE_NAME_SENTINEL");
      if ("graph" in hidden) hidden.graph({ domain: "graph", op: "set-attr",
        target: { kind: "path", path: validate_document_path([0,0,1,0,0]) }, name: "title", value: "PRIVATE_DOCUMENT_REPLAY" });
    });
    const localUpdates = localMirror.diagnostics().updatesApplied;
    detach = bind_locus_websocket(server, pair.server);
    assert.equal((await client.connect()).outcome, "replay");
    assert.equal(client.lastAppliedRev, 2);
    assert.equal(projectedMirror.tree.find.must.byTag("main").attrs.get("title"), "PROJECTED_DOCUMENT_REPLAY");
    assert.equal(localMirror.tree.find.must.byTag("aside").attrs.get("title"), "LOCAL_DOCUMENT_REPLAY_SURVIVES");
    assert.equal(retained_subject(localMirror.tree), localTree);
    assert.equal(localMirror.tree.find.must.byTag("aside").quid, localQuid);
    assert.equal(localMirror.diagnostics().updatesApplied, localUpdates);
    const replayFrames = pair.serverSent.filter((raw) => ["recovery-commit", "recovery-progress"].includes(JSON.parse(raw).type));
    assert.deepEqual(replayFrames.map((raw) => JSON.parse(raw).type), ["recovery-commit", "recovery-progress"]);
    for (const raw of replayFrames) assert.equal(raw.includes("PRIVATE_DOCUMENT_REPLAY"), false);
    projectedMirror.dispose(); localMirror.dispose(); client.dispose(); detach(); server.dispose();
  }

  {
    const { server } = fixture();
    const pair = socket_pair();
    bind_locus_websocket(server, pair.server);
    pair.client.send(JSON.stringify({ type: "session-create", id: "create-revoked" }));
    await Promise.resolve();
    const created = messages(pair.serverSent).find((message) => message.type === "session-created");
    assert.ok(created);
    assert.equal(server.sessions.revoke(created.sessionId as string), true);
    const before = pair.serverSent.length;
    pair.client.send(JSON.stringify({ type: "recover", id: "revoked-recovery", logicalMapId: server.logicalMapId }));
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
    assert.equal(pair.serverSent.slice(before).some((raw) => JSON.parse(raw).type === "recovery-snapshot"), false);
    server.dispose();
  }

  process.stdout.write("Step 6D projected bootstrap and retained replay acceptance passed.\n");
});
