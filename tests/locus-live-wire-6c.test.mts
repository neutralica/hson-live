import { publish_test_writes, capture_current_test_snapshot, project_test_transition } from "./helpers/authority-current.mts";
import { create_locus_fixture } from "./helpers/locus-definition-fixture.mts";
import { validate_document_path } from "../src/api/livemap/livemap.document.path.ts";
import { authority_definitions_from_map_fixture } from "./helpers/locus-definition-fixture.mts";
import { exact_tagged_payload, invalid_tagged_graphs } from "./helpers/tagged-codec-fixture.mts";
import { canonical_hson_graph_equal } from "../src/core/canonical-hson-equal.ts";
import { local_initializers } from "./helpers/client-projection.mts";
import { test_echo_transport } from "./helpers/echo-websocket-transport.mts";
import { bind_locus_websocket } from "../src/api/locus/locus.websocket.ts";
import assert from "node:assert/strict";
import { Hson, add_interaction, enable_interactions, hsonLiveMap, type HsonSchema } from "../src/index.ts";
import { encode_locus_client_message } from "../src/api/locus/locus.protocol.ts";
import type { LocusWebSocketLike } from "../src/types/locus.types.ts";
import { LOCUS_HOSTED_AGGREGATE_SOCKET_FORMAT } from "../src/api/locus/locus.aggregate.protocol.ts";
import { DEFAULT_LOCUS_HOSTED_AGGREGATE_MAX_WIRE_BYTES, type LocusHostedAggregateStageWriter } from "../src/api/locus/locus.aggregate.ts";
import { create_echo_aggregate_client_internal } from "../src/api/echo/echo.aggregate-replica.ts";
import { internal_livemap_aggregate_authority } from "../src/api/livemap/livemap.internal.ts";
import { make_locus_hosted_projection_policy, normalize_locus_effective_projection } from "../src/api/locus/locus.projection.ts";
import { LOCUS_LIVE_PROJECTED_WIRE_FORMAT } from "../src/api/locus/locus.live-projection.ts";
import { create_locus_hosted_aggregate_authority_internal } from "../src/api/locus/locus.aggregate.authority.ts";
import { test } from "node:test";

await test("Live socket wire preserves projected state and authority", async () => {
  const Schema: HsonSchema = Hson.schema`<hson:schema:data <object <'value' <string>>>>`;
  const map = hsonLiveMap.fromLibraries({
    A: { json: { value: "A0" }, schema: Schema },
    B: { json: { value: "B0" }, schema: Schema },
    PRIVATE_NAME_SENTINEL: { json: { value: "PRIVATE_ROOT_SENTINEL" }, schema: Schema },
    UNSELECTED_NAME_SENTINEL: { json: { value: "UNSELECTED_ROOT_SENTINEL" }, schema: Schema },
  });
  const server = create_locus_hosted_aggregate_authority_internal({ map, libraries: [
    { name: "A", ownership: "shared" },
    { name: "B", ownership: "shared" },
    { name: "PRIVATE_NAME_SENTINEL", ownership: "private" },
    { name: "UNSELECTED_NAME_SENTINEL", ownership: "shared" },
  ], defaultProjection: { libraries: ["A"] }, authorizeProjection: () => ({ libraries: ["A", "B"] }) });
  function data(draft: LocusHostedAggregateStageWriter, name: string) {
    const library = draft.data.must(name);
    if (String(library.mode) === "document") throw new Error("Expected data library.");
    return library;
  }
  function pair(transform: (raw: string) => string = raw => raw) {
    const toServer = new Set<(raw: string) => void>();
    const toClient = new Set<(raw: string) => void>();
    const received: string[] = [];
    const closures: Array<{ code?: number; reason?: string }> = [];
    const closeListeners = new Set<(code?: number, reason?: string) => void>();
    const close = (code?: number, reason?: string) => {
      closures.push({ code, reason });
      for (const listener of [...closeListeners]) listener(code, reason);
    };
    const onClose = (listener: (code?: number, reason?: string) => void) => {
      closeListeners.add(listener);
      return () => { closeListeners.delete(listener); };
    };
    const client: LocusWebSocketLike = {
      send(raw) { for (const listener of toServer) listener(raw); }, close,
      onMessage(listener) { toClient.add(listener); return () => { toClient.delete(listener); }; },
      onClose,
    };
    const socket: LocusWebSocketLike = {
      send(raw) { received.push(raw); for (const listener of toClient) listener(transform(raw)); }, close,
      onMessage(listener) { toServer.add(listener); return () => { toServer.delete(listener); }; },
      onClose,
    };
    return { client, socket, received, closures };
  }
  async function settle() { await new Promise<void>((resolve) => setTimeout(resolve, 0)); }
  async function session(selection: string) {
    const connection = pair();
    bind_locus_websocket(server, connection.socket);
    connection.client.send(encode_locus_client_message({ type: "session-create", id: `create-${selection}`,
      projection: { libraries: [selection] } }));
    await settle();
    assert.ok(connection.received.some((raw) => JSON.parse(raw).type === "session-created"));
    connection.client.send(JSON.stringify({ type: "recover", id: `recover-${selection}`, logicalMapId: server.logicalMapId }));
    await settle();
    assert.ok(connection.received.some((raw) => JSON.parse(raw).type === "recovery-caught-up"));
    return connection;
  }
  const a = await session("A");
  const b = await session("B");
  function live(connection: Awaited<ReturnType<typeof session>>) {
    return connection.received.filter((raw) => {
      const message = JSON.parse(raw);
      return message.type === "commit" || message.type === "progress";
    });
  }
  await server.stage((draft) => {
    data(draft, "A").at(["value"]).set("VISIBLE_A_SENTINEL");
    data(draft, "B").at(["value"]).set("VISIBLE_B_SENTINEL");
    data(draft, "PRIVATE_NAME_SENTINEL").at(["value"]).set("PRIVATE_SENTINEL");
    data(draft, "UNSELECTED_NAME_SENTINEL").at(["value"]).set("UNSELECTED_SENTINEL");
  });
  assert.equal(live(a).length, 1);
  assert.equal(live(b).length, 1);
  const firstA = live(a)[0]!;
  const firstB = live(b)[0]!;
  assert.ok(firstA.includes("VISIBLE_A_SENTINEL"));
  assert.ok(firstB.includes("VISIBLE_B_SENTINEL"));
  for (const text of [firstA, firstB]) {
    for (const hidden of ["PRIVATE_NAME_SENTINEL", "PRIVATE_SENTINEL", "UNSELECTED_NAME_SENTINEL", "UNSELECTED_SENTINEL"]) {
      assert.equal(text.includes(hidden), false);
    }
    assert.equal(JSON.parse(text).format, LOCUS_HOSTED_AGGREGATE_SOCKET_FORMAT);
  }
  assert.equal(firstA.includes("VISIBLE_B_SENTINEL"), false);
  assert.equal(firstB.includes("VISIBLE_A_SENTINEL"), false);
  assert.equal(JSON.parse(firstA).commit.commit.rev, JSON.parse(firstB).commit.commit.rev);
  await server.stage((draft) => data(draft, "PRIVATE_NAME_SENTINEL").at(["value"]).set("PRIVATE_SENTINEL_2"));
  assert.equal(live(a).length, 2);
  assert.equal(live(b).length, 2);
  for (const connection of [a, b]) {
    const raw = live(connection)[1]!;
    const event = JSON.parse(raw);
    assert.equal(event.type, "progress");
    assert.equal(event.progress.prevRev, 1);
    assert.equal(event.progress.rev, 2);
    assert.deepEqual(Object.keys(event.progress).sort(), ["incarnationId", "logicalMapId", "prevRev", "registryDigest", "rev"]);
    assert.equal(raw.includes("PRIVATE"), false);
  }
  const echoPair = pair();
  bind_locus_websocket(server, echoPair.socket);
  const echo = create_echo_aggregate_client_internal({ transport: test_echo_transport(echoPair.client), logicalMapId: server.logicalMapId });
  assert.equal((await echo.connect()).revision, 2);
  assert.equal(echo.lastAppliedRev, 2);
  assert.equal(echo.map?.rev, 0);

  const wireLimit = DEFAULT_LOCUS_HOSTED_AGGREGATE_MAX_WIRE_BYTES;
  const privatePayload = `PRIVATE_OVERSIZE_WIRE_SENTINEL_${"x".repeat(4_500_000)}`;
  assert.ok(new TextEncoder().encode(privatePayload).byteLength > wireLimit);
  const privateCommit = await server.stage((draft) => {
    data(draft, "PRIVATE_NAME_SENTINEL").at(["value"]).set(privatePayload);
  });
  assert.ok(privateCommit);
  assert.equal(privateCommit.rev, 3);
  assert.ok(JSON.stringify(privateCommit).includes("PRIVATE_OVERSIZE_WIRE_SENTINEL"));
  assert.ok(new TextEncoder().encode(JSON.stringify(privateCommit)).byteLength > wireLimit);
  assert.equal(map.rev, 3);
  for (const connection of [a, b, echoPair]) {
    const raw = live(connection)[connection === echoPair ? 0 : 2]!;
    const event = JSON.parse(raw);
    assert.equal(event.type, "progress");
    assert.equal(event.progress.prevRev, 2);
    assert.equal(event.progress.rev, 3);
    assert.ok(new TextEncoder().encode(raw).byteLength < wireLimit);
    assert.deepEqual(Object.keys(event.progress).sort(), ["incarnationId", "logicalMapId", "prevRev", "registryDigest", "rev"]);
    assert.equal(raw.includes("PRIVATE_OVERSIZE_WIRE_SENTINEL"), false);
    assert.equal(raw.includes(privatePayload), false);
    assert.equal(raw.includes("PRIVATE_NAME_SENTINEL"), false);
  }
  assert.equal(echo.lastAppliedRev, 3);
  assert.equal(echo.map?.rev, 0);

  const mixedCommit = await server.stage((draft) => {
    data(draft, "PRIVATE_NAME_SENTINEL").at(["value"]).set("PRIVATE_AFTER_MIXED");
    data(draft, "A").at(["value"]).set("SMALL_A_MIXED_SENTINEL");
    data(draft, "B").at(["value"]).set("SMALL_B_MIXED_SENTINEL");
  });
  assert.ok(mixedCommit);
  assert.equal(mixedCommit.rev, 4);
  assert.ok(JSON.stringify(mixedCommit).includes("PRIVATE_OVERSIZE_WIRE_SENTINEL"));
  assert.ok(new TextEncoder().encode(JSON.stringify(mixedCommit)).byteLength > wireLimit);
  assert.equal(map.rev, 4);
  for (const [connection, index, visible, other] of [
    [a, 3, "SMALL_A_MIXED_SENTINEL", "SMALL_B_MIXED_SENTINEL"],
    [b, 3, "SMALL_B_MIXED_SENTINEL", "SMALL_A_MIXED_SENTINEL"],
    [echoPair, 1, "SMALL_A_MIXED_SENTINEL", "SMALL_B_MIXED_SENTINEL"],
  ] as const) {
    const raw = live(connection)[index]!;
    const event = JSON.parse(raw);
    assert.equal(event.type, "commit");
    assert.equal(event.commit.commit.prevRev, 3);
    assert.equal(event.commit.commit.rev, 4);
    assert.ok(new TextEncoder().encode(raw).byteLength < wireLimit);
    assert.ok(raw.includes(visible));
    assert.equal(raw.includes(other), false);
    assert.equal(raw.includes("PRIVATE_OVERSIZE_WIRE_SENTINEL"), false);
    assert.equal(raw.includes("PRIVATE_AFTER_MIXED"), false);
    assert.equal(raw.includes("PRIVATE_NAME_SENTINEL"), false);
  }
  assert.equal(echo.lastAppliedRev, 4);
  assert.equal(echo.map?.rev, 1);
  const echoA = echo.map?.data.must("A");
  if (echoA === undefined || String(echoA.mode) === "document") throw new Error("Expected projected A data library.");
  assert.equal(echoA.snap(["value"]), "SMALL_A_MIXED_SENTINEL");

  const oversizedVisible = `VISIBLE_OVERSIZE_WIRE_SENTINEL_${"y".repeat(4_500_000)}`;
  const beforeOverflow = live(a).length;
  const beforeOverflowB = live(b).length;
  const beforeOverflowEcho = live(echoPair).length;
  const accepted = await server.stage((draft) => {
    data(draft, "A").at(["value"]).set(oversizedVisible);
    data(draft, "B").at(["value"]).set("SMALL_B_WITH_OVERSIZE_A");
  });
  assert.ok(accepted);
  assert.equal(accepted.rev, 5);
  assert.equal(server.rev, 5);
  assert.equal(map.rev, 5);
  assert.equal(echo.lastAppliedRev, 4);
  assert.equal(echo.map.rev, 1);
  assert.equal(echoA.snap(["value"]), "SMALL_A_MIXED_SENTINEL");
  assert.equal(live(a).length, beforeOverflow);
  assert.equal(live(echoPair).length, beforeOverflowEcho);
  const overflow = { code: 1013, reason: "LOCUS_SYNC_FEED_OVERFLOW" };
  assert.deepEqual(a.closures, [overflow]);
  assert.deepEqual(echoPair.closures, [overflow]);
  assert.deepEqual(b.closures, []);
  const unaffected = JSON.parse(live(b)[beforeOverflowB]!);
  assert.equal(unaffected.type, "commit");
  assert.equal(unaffected.commit.commit.rev, 5);
  assert.match(JSON.stringify(unaffected), /SMALL_B_WITH_OVERSIZE_A/);
  const authorityB = map.data.must("B");
  if (!("snap" in authorityB)) throw new Error("Expected B data library.");
  assert.equal(authorityB.snap(["value"]), "SMALL_B_WITH_OVERSIZE_A");

  const ordinary = await server.stage((draft) => data(draft, "A").at(["value"]).set("SMALL_A_AFTER_OVERFLOW"));
  assert.ok(ordinary);
  assert.equal(ordinary.prevRev, 5);
  assert.equal(ordinary.rev, 6);
  assert.equal(JSON.parse(live(b)[beforeOverflowB + 1]!).progress.rev, 6);
  assert.equal(live(a).length, beforeOverflow);
  assert.equal(echo.lastAppliedRev, 4);
  const replacement = await session("A");
  const opening = replacement.received.map(raw => JSON.parse(raw));
  assert.equal(opening.find(message => message.type === "recovery-snapshot")?.snapshot.revision, 6);
  assert.match(JSON.stringify(opening), /SMALL_A_AFTER_OVERFLOW/);
  echo.dispose();
  server.dispose();

  // An envelope that only exceeds the recipient's frame limit invalidates that feed.
  const probeMap = hsonLiveMap.fromLibraries({ A: { json: { value: "A0" }, schema: Schema } });
  const probe = internal_livemap_aggregate_authority(probeMap);
  const probeInitial = capture_current_test_snapshot(probe);
  const probePolicy = make_locus_hosted_projection_policy(probeInitial.registry, probeInitial.authority,
    [{ name: "A", ownership: "shared" }], undefined, () => ({ libraries: ["A"] }));
  const probeEffective = await normalize_locus_effective_projection(probePolicy, { libraries: ["A"] });
  const probeCommit = publish_test_writes(probe, [{ target: probe.target(probe.libraries()[0]!, ["value"]), kind: "set", value: "A1" }]).hosted;
  assert.ok(probeCommit);
  const oldBytes = new TextEncoder().encode(JSON.stringify(probeCommit)).byteLength;
  const projected = project_test_transition(probeCommit, probeEffective);
  assert.equal(projected.kind, "commit");
  if (projected.kind !== "commit") throw new Error("Expected visible probe.");
  const projectedBytes = new TextEncoder().encode(JSON.stringify({ type: "commit", id: "recover-A",
    commit: { format: LOCUS_LIVE_PROJECTED_WIRE_FORMAT, logicalMapId: probeEffective.authority.logicalMapId,
      incarnationId: probeEffective.authority.incarnationId, registryDigest: projected.commit.registryDigest,
      commit: projected.commit }, format: LOCUS_HOSTED_AGGREGATE_SOCKET_FORMAT })).byteLength;
  assert.ok(projectedBytes > oldBytes + 1);
  const tightMap = hsonLiveMap.fromLibraries({ A: { json: { value: "A0" }, schema: Schema } });
  const tightServer = create_locus_hosted_aggregate_authority_internal({ map: tightMap, libraries: [{ name: "A", ownership: "shared" }],
    defaultProjection: { libraries: ["A"] }, authorizeProjection: () => ({ libraries: ["A"] }),
    maxWireBytes: oldBytes + 1 });
  const tightConnection = pair();
  bind_locus_websocket(tightServer, tightConnection.socket);
  tightConnection.client.send(encode_locus_client_message({ type: "session-create", id: "tight-create" }));
  await settle();
  tightConnection.client.send(JSON.stringify({ type: "recover", id: "tight-recover", logicalMapId: tightServer.logicalMapId }));
  await settle();
  assert.ok(tightConnection.received.some((raw) => JSON.parse(raw).type === "recovery-caught-up"));
  await tightServer.stage((draft) => {
    const library = draft.data.must("A");
    if (String(library.mode) === "document") throw new Error("Expected data library.");
    library.at(["value"]).set("A1");
  });
  assert.equal(tightMap.rev, 1);
  assert.deepEqual(tightConnection.closures, [overflow]);
  assert.equal(tightConnection.received.filter((raw) => ["commit", "progress"].includes(JSON.parse(raw).type)).length, 0);
  tightServer.dispose();

  const PageSchema: HsonSchema = Hson.schema.fromHson(`<schema "hson:schema" type "document" tag "html" content <sequence [<tag "head" content "empty">, <tag "body" content <sequence [<tag "main" content "empty">]>>]>>` as Parameters<typeof Hson.schema.fromHson>[0]);
  const interactionMap = hsonLiveMap.fromLibraries({
    page: { document: "<main/>", schema: PageSchema },
    hiddenDoc: { document: "<main/>", schema: PageSchema },
  });
  enable_interactions(interactionMap);
  const interactionServer = create_locus_fixture({ ...authority_definitions_from_map_fixture(interactionMap, [
    { name: "page", ownership: "shared" }, { name: "hiddenDoc", ownership: "private" },
  ]), defaultProjection: { libraries: ["page"], systemFeatures: ["interactions"] }, authorizeProjection: () => ({ libraries: ["page"], systemFeatures: ["interactions"] }) });
  const interactionConnection = pair();
  bind_locus_websocket(interactionServer, interactionConnection.socket);
  interactionConnection.client.send(encode_locus_client_message({ type: "session-create", id: "interaction-create" }));
  await settle();
  interactionConnection.client.send(JSON.stringify({ type: "recover", id: "interaction-recover", logicalMapId: interactionServer.logicalMapId }));
  await settle();
  const listener = Object.freeze({ event: "click", target: "element" as const, capture: false, once: false,
    passive: false, missingTarget: "ignore" as const, preventDefault: false, stopPropagation: false,
    stopImmediatePropagation: false });
  await interactionServer.stage((draft) => {
    add_interaction(draft, { id: "visible", subject: { library: "page", path: [99] }, listener,
      kind: "browser", key: "VISIBLE_INTERACTION_WIRE_SENTINEL", args: Hson.data.from(null) });
    add_interaction(draft, { id: "hidden", subject: { library: "hiddenDoc", path: [99] }, listener,
      kind: "browser", key: "HIDDEN_INTERACTION_WIRE_SENTINEL", args: Hson.data.from(null) });
  });
  const interactionWire = live(interactionConnection)[0]!;
  assert.equal(JSON.parse(interactionWire).type, "commit");
  assert.ok(interactionWire.includes("VISIBLE_INTERACTION_WIRE_SENTINEL"));
  assert.equal(interactionWire.includes("HIDDEN_INTERACTION_WIRE_SENTINEL"), false);
  assert.equal(interactionWire.includes("hiddenDoc"), false);
  await interactionServer.stage((draft) => {
    add_interaction(draft, { id: "hidden-two", subject: { library: "hiddenDoc", path: [98] }, listener,
      kind: "browser", key: "HIDDEN_INTERACTION_TWO_WIRE_SENTINEL", args: Hson.data.from(null) });
  });
  const interactionProgress = live(interactionConnection)[1]!;
  assert.equal(JSON.parse(interactionProgress).type, "progress");
  assert.equal(interactionProgress.includes("HIDDEN_INTERACTION_TWO_WIRE_SENTINEL"), false);
  interactionServer.dispose();
  for (const invalid of invalid_tagged_graphs) {
    const source = hsonLiveMap.fromLibraries({ page: { document: "<main/>", schema: Hson.schema`<hson:schema:document any>` } });
    const server = create_locus_hosted_aggregate_authority_internal({ map: source,
      libraries: [{ name: "page", ownership: "shared" }], defaultProjection: { libraries: ["page"] },
      authorizeProjection: () => ({ libraries: ["page"], writableDocuments: ["page"] }) });
    let corrupt = true;
    const connection = pair(raw => {
      const message = JSON.parse(raw);
      if (!corrupt || message.type !== "commit") return raw;
      for (const operation of message.commit.commit.operations) {
        const representation = JSON.parse(operation.payload);
        representation.content = exact_tagged_payload(invalid.value);
        operation.payload = JSON.stringify(representation);
      }
      return JSON.stringify(message);
    });
    let detach = bind_locus_websocket(server, connection.socket);
    const client = create_echo_aggregate_client_internal({ transport: test_echo_transport(connection.client), logicalMapId: server.logicalMapId,
      initializers: local_initializers({ local: { json: { value: "retained" }, schema: Schema } }) });
    await client.connect();
    const owned = client.map;
    if (!owned) throw new Error("Expected live replica.");
    const before = owned.capture();
    const local = owned.data.must("local");
    const page = owned.doc.must("page");
    let publications = 0;
    const stop = owned.commits.observe(() => { publications += 1; });
    await server.stage(draft => {
      const page = draft.doc.must("page");
      if (page.mode !== "document") throw new Error("Expected page.");
      page.content.insert({ kind: "path", path: validate_document_path([0, 0, 1, 0]) }, 1, { $_tag: "span", $_content: [] });
    });
    assert.deepEqual(owned.capture(), before, invalid.name);
    assert.equal(client.lastAppliedRev, 0, invalid.name);
    assert.equal(owned.doc.must("page"), page);
    assert.equal(owned.data.must("local"), local);
    assert.equal(publications, 0);
    corrupt = false;
    client.disconnect(); detach();
    detach = bind_locus_websocket(server, connection.socket);
    await client.connect();
    assert.equal(client.lastAppliedRev, 1);
    assert.equal(canonical_hson_graph_equal(owned.doc.must("page").root(), source.doc.must("page").root()), true);
    assert.equal(owned.data.must("local"), local);
    stop(); client.dispose(); detach(); server.dispose();
  }
  process.stdout.write("Step 6C live socket wire acceptance passed.\n");
});
