import { create_locus_fixture, resume_locus_fixture } from "./helpers/locus-definition-fixture.mts";
import { retained_subject } from "./helpers/retained-livetree-subject.mts";
import { locus_map_internal } from "../src/internal/governor-maps.js";
import { authority_definitions_from_map_fixture } from "./helpers/locus-definition-fixture.mts";
import { test_echo_transport } from "./helpers/echo-websocket-transport.mts";
import { bind_locus_websocket } from "../src/api/locus/locus.websocket.ts";
import assert from "node:assert/strict";
import { Hson, add_interaction, enable_interactions, hsonLiveMap, hsonMirror, type LocusWebSocketLike } from "../src/index.ts";
import { create_echo_aggregate_client_internal } from "../src/api/echo/echo.aggregate-replica.ts";
import { client_library_source_internal } from "../src/api/livemap/livemap.libraries.ts";
import { livemap_identity_epoch_accounting } from "../src/api/livemap/livemap.identity-epoch.ts";
import { MemoryCheckpointAdapter } from "./helpers/memory-checkpoint-adapter.mts";
import { test } from "node:test";

await test("Hosted runtime admission captures immutable inputs before queueing", async () => {
  function sockets() {
    const toServer = new Set<(raw: string) => void>();
    const toClient = new Set<(raw: string) => void>();
    const received: string[] = [];
    const sent: string[] = [];
    const client: LocusWebSocketLike = {
      send(raw) { sent.push(raw); for (const listener of toServer) listener(raw); }, close() {},
      onMessage(listener) { toClient.add(listener); return () => { toClient.delete(listener); }; },
      onClose() { return () => {}; },
    };
    const server: LocusWebSocketLike = {
      send(raw) { received.push(raw); for (const listener of toClient) listener(raw); }, close() {},
      onMessage(listener) { toServer.add(listener); return () => { toServer.delete(listener); }; },
      onClose() { return () => {}; },
    };
    return { client, server, received, sent };
  }

  const authority = hsonLiveMap.fromLibraries({ base: { json: { count: 1 } } });
  let allowNew = false;
  const locus = create_locus_fixture({ ...authority_definitions_from_map_fixture(authority, [{ name: "base", ownership: "shared" }]), defaultProjection: { libraries: ["base"] }, authorizeProjection: ({ requested }) => ({ libraries: requested.libraries.filter((name) =>
      allowNew || (name !== "newPublic" && name !== "page")) }) });
  const wire = sockets();
  bind_locus_websocket(locus, wire.server);
  const echo = create_echo_aggregate_client_internal({ transport: test_echo_transport(wire.client), logicalMapId: locus.logicalMapId });
  await echo.connect();
  const clientMap = echo.map;
  assert.ok(clientMap);
  const base = clientMap.data.must("base");
  const beforeClientRev = clientMap.rev;
  const beforeAuthorityRev = locus.rev;
  const beforeRegistry = clientMap.capture().registryDigest;
  const beforeIssued = livemap_identity_epoch_accounting(base).issued;
  const beforeSent = wire.sent.length;
  const observedCommits: unknown[] = [];
  const stopCommits = clientMap.commits.observe((commit) => observedCommits.push(commit));
  assert.throws(() => clientMap.addLibraries({ preferences: { json: { theme: "dark" } } }), /managed|authority|controlled/i);
  assert.throws(() => clientMap.addLibraries({ localPage: { document: Hson.document`<main/>` } }), /managed|authority|controlled/i);
  const replaySource = hsonLiveMap.create();
  const topologyCommit = replaySource.addLibraries({ replayed: { json: { value: 1 } } }).commit;
  assert.throws(() => clientMap.replay(topologyCommit), /managed|authority|controlled/i);
  stopCommits();
  assert.equal(clientMap.rev, beforeClientRev);
  assert.equal(locus.rev, beforeAuthorityRev);
  assert.equal(echo.lastAppliedRev, beforeAuthorityRev);
  assert.equal(clientMap.capture().registryDigest, beforeRegistry);
  assert.equal(livemap_identity_epoch_accounting(base).issued, beforeIssued);
  assert.deepEqual(observedCommits, []);
  assert.equal(wire.sent.length, beforeSent);
  for (const name of ["preferences", "localPage", "replayed"]) assert.throws(() => clientMap.data.must(name), /unknown/i);
  const beforeAdmissionWire = wire.received.length;
  await locus.admit({ "privateState": { json: { secret: "PRIVATE_ROOT_SENTINEL" }, access: "private" }, "newPublic": { json: { count: 2 }, access: "shared" }, "page": { document: Hson.document`<html <head/> <body <main <p "RUNTIME_PAGE_SENTINEL"/>/>/>/>`, stylesheet: "main { display: block; }", access: "shared" } });
  assert.equal(locus.rev, beforeAuthorityRev + 1);
  assert.equal(echo.lastAppliedRev, locus.rev);
  assert.equal(clientMap.rev, beforeClientRev);
  for (const encoded of wire.received.slice(beforeAdmissionWire)) {
    assert.equal(encoded.includes("newPublic"), false);
    assert.equal(encoded.includes("privateState"), false);
    assert.equal(encoded.includes("PRIVATE_ROOT_SENTINEL"), false);
  }
  const sessionId = echo.session.sessionId;
  assert.ok(sessionId);
  const rejected = await locus.session.get(sessionId)!.update({ libraries: ["base", "newPublic"] });
  assert.equal(rejected.changed, false);
  assert.equal(clientMap.rev, beforeClientRev);
  allowNew = true;
  const authorityMapRevBeforeProjection = locus.rev;
  const result = await locus.session.get(sessionId)!.update({ libraries: ["base", "newPublic", "page"] });
  assert.equal(result.changed, true);
  assert.equal(result.authorityRev, locus.rev);
  assert.equal(result.sequence, 1);
  assert.equal(locus.rev, authorityMapRevBeforeProjection);
  assert.equal(echo.map, clientMap);
  assert.equal(clientMap.rev, beforeClientRev + 1);
  assert.equal(clientMap.data.must("base"), base);
  assert.equal(clientMap.data.must("newPublic").mode, "data-object");
  assert.equal(client_library_source_internal(clientMap.data.must("newPublic")), "authority-projected");
  assert.equal(clientMap.doc.must("page").mode, "document");
  const projectedPage = clientMap.doc.must("page");
  if (projectedPage.mode !== "document") throw new Error("Expected projected document Library.");
  assert.equal(projectedPage.css.snapshot(), "main { display: block; }");
  assert.equal(wire.received.at(-1)?.includes("privateState"), false);
  const cut = locus.session.get(sessionId)!.now({ html: "page" });
  assert.match(cut.html, /RUNTIME_PAGE_SENTINEL/);
  assert.ok(JSON.stringify(cut.libs).includes("newPublic"));
  assert.equal(JSON.stringify(cut.libs).includes("PRIVATE_ROOT_SENTINEL"), false);
  await locus.stage((draft) => {
    const library = draft.data.must("newPublic");
    if (String(library.mode) === "document") throw new Error("Expected data Library.");
    library.at(["count"]).set(3);
  });
  assert.equal(echo.lastAppliedRev, locus.rev);
  const projected = clientMap.data.must("newPublic");
  if (!("snap" in projected)) throw new Error("Expected projected data Library.");
  assert.equal(projected.snap(["count"]), 3);
  assert.equal((await echo.recover()).outcome, "current");
  assert.equal(echo.map, clientMap);

  const sessionWire = sockets();
  bind_locus_websocket(locus, sessionWire.server);
  sessionWire.client.send(JSON.stringify({ type: "session-create", id: "new-session",
    projection: { libraries: ["newPublic", "page"] } }));
  await Promise.resolve();
  assert.ok(sessionWire.received.some((raw) => JSON.parse(raw).type === "session-created"));
  sessionWire.client.send(JSON.stringify({ type: "recover", id: "new-recover", logicalMapId: locus.logicalMapId }));
  await new Promise<void>((resolve) => setTimeout(resolve, 0));
  const newSnapshot = sessionWire.received.find((raw) => JSON.parse(raw).type === "recovery-snapshot");
  assert.ok(newSnapshot);
  assert.ok(newSnapshot.includes("newPublic"));
  assert.ok(newSnapshot.includes("RUNTIME_PAGE_SENTINEL"));
  assert.equal(newSnapshot.includes("privateState"), false);

  const beforeInvalid = locus.rev;
  await assert.rejects(locus.admit(new Proxy({ invalid: { json: 1 } }, { ownKeys: () => ["invalid", "invalid"] })), /duplicat/i);
  assert.equal(locus.rev, beforeInvalid);
  assert.throws(() => locus.data.must("invalid"), /Unknown/);
  const NumberSchema = Hson.schema`<hson:schema:data <object <'value' <number>>>>`;
  await assert.rejects(locus.admit({ "valid": { json: { value: 1 }, access: "private" }, "invalidSchema": { json: { value: "wrong" }, schema: NumberSchema, access: "private" } }), /Schema|schema|number/i);
  assert.equal(locus.rev, beforeInvalid);
  assert.throws(() => locus.data.must("valid"), /Unknown/);
  await locus.admit({ "explicitPrivate": { json: { secret: "EXPLICIT_PRIVATE_SENTINEL" }, access: "private" } });
  assert.equal(echo.lastAppliedRev, locus.rev);
  assert.equal(wire.received.at(-1)?.includes("explicitPrivate"), false);
  assert.equal(wire.received.at(-1)?.includes("EXPLICIT_PRIVATE_SENTINEL"), false);

  echo.dispose();
  locus.dispose();
  process.stdout.write("ok - public runtime admission and explicit live projection\n");

  const interactionMap = hsonLiveMap.fromLibraries({ basePage: { document: Hson.document`<main/>` } });
  enable_interactions(interactionMap);
  const interactionLocus = create_locus_fixture({ ...authority_definitions_from_map_fixture(interactionMap, [{ name: "basePage", ownership: "shared" }]), defaultProjection: { libraries: ["basePage"], systemFeatures: ["interactions"] }, authorizeProjection: ({ requested }) => ({ libraries: requested.libraries, systemFeatures: requested.systemFeatures }) });
  const interactionWire = sockets();
  bind_locus_websocket(interactionLocus, interactionWire.server);
  const interactionEcho = create_echo_aggregate_client_internal({ transport: test_echo_transport(interactionWire.client),
    logicalMapId: interactionLocus.logicalMapId });
  await interactionEcho.connect();
  const interactionClientMap = interactionEcho.map;
  assert.ok(interactionClientMap);
  const initialPage = interactionClientMap.doc.must("basePage");
  if (initialPage.mode !== "document") throw new Error("Expected initial document Library.");
  const existingMirror = hsonMirror(initialPage);
  const existingTree = retained_subject(existingMirror.tree);
  const existingMirrorUpdates = existingMirror.diagnostics().updatesApplied;
  await interactionLocus.admit({ "nextPage": { document: Hson.document`<main <button "Next"/>/>`, access: "shared" } });
  const listener = Object.freeze({ event: "click", target: "element" as const, capture: false, once: false,
    passive: false, missingTarget: "ignore" as const, preventDefault: false, stopPropagation: false,
    stopImmediatePropagation: false });
  await interactionLocus.stage((draft) => add_interaction(draft, {
    id: "next-button", subject: { library: "nextPage", path: [99] }, listener,
    kind: "browser", key: "NEW_INTERACTION_SENTINEL", args: Hson.data.from(null),
  }));
  assert.equal(interactionWire.received.at(-1)?.includes("NEW_INTERACTION_SENTINEL"), false);
  const interactionSessionId = interactionEcho.session.sessionId;
  assert.ok(interactionSessionId);
  await interactionLocus.session.get(interactionSessionId)!.update({ libraries: ["basePage", "nextPage"], systemFeatures: ["interactions"] });
  assert.equal(interactionEcho.map, interactionClientMap);
  assert.equal(interactionClientMap.doc.must("basePage"), initialPage);
  assert.equal(retained_subject(existingMirror.tree), existingTree);
  assert.equal(existingMirror.diagnostics().updatesApplied, existingMirrorUpdates);
  assert.equal(interactionClientMap.doc.must("nextPage").mode, "document");
  const nextPage = interactionClientMap.doc.must("nextPage");
  if (nextPage.mode !== "document") throw new Error("Expected runtime document Library.");
  const nextMirror = hsonMirror(nextPage);
  assert.ok(retained_subject(nextMirror.tree));
  assert.ok(interactionWire.received.at(-1)?.includes("NEW_INTERACTION_SENTINEL"));
  assert.match(interactionLocus.session.get(interactionSessionId)!.now({ html: "nextPage" }).html, /Next/);
  interactionEcho.dispose();
  nextMirror.dispose();
  existingMirror.dispose();
  interactionLocus.dispose();
  process.stdout.write("ok - projected runtime document interaction\n");

  const collisionMap = hsonLiveMap.fromLibraries({ base: { json: { value: 1 } } });
  const collisionLocus = create_locus_fixture({ ...authority_definitions_from_map_fixture(collisionMap, [{ name: "base", ownership: "shared" }]), defaultProjection: { libraries: ["base"] }, authorizeProjection: ({ requested }) => ({ libraries: requested.libraries }) });
  const collisionWire = sockets();
  bind_locus_websocket(collisionLocus, collisionWire.server);
  const collisionEcho = create_echo_aggregate_client_internal({ transport: test_echo_transport(collisionWire.client),
    logicalMapId: collisionLocus.logicalMapId });
  await collisionEcho.connect();
  const collisionClientMap = collisionEcho.map;
  assert.ok(collisionClientMap);
  await collisionLocus.admit({ "shared": { json: { owner: "authority" }, access: "shared" } });
  const localRev = collisionClientMap.rev;
  assert.throws(() => collisionClientMap.addLibraries({ shared: { json: { owner: "local" } } }), /managed|authority|controlled/i);
  assert.equal(collisionClientMap.rev, localRev);
  const collisionSessionId = collisionEcho.session.sessionId;
  assert.ok(collisionSessionId);
  await collisionLocus.session.get(collisionSessionId)!.update({ libraries: ["base", "shared"] });
  assert.equal(collisionEcho.diagnostics().status, "live");
  assert.equal(collisionClientMap.rev, localRev + 1);
  const projectedShared = collisionClientMap.data.must("shared");
  assert.equal(client_library_source_internal(projectedShared), "authority-projected");
  if (!("snap" in projectedShared)) throw new Error("Expected projected data Library.");
  assert.equal(projectedShared.snap(["owner"]), "authority");
  assert.equal((await collisionEcho.recover()).outcome, "current");
  collisionEcho.dispose();
  collisionLocus.dispose();
  process.stdout.write("ok - public client topology is fenced before future authority projection\n");

  const revokeMap = hsonLiveMap.fromLibraries({ base: { json: { value: 1 } } });
  let releaseAuthorization = (): void => {};
  let authorizationEntered = (): void => {};
  const entered = new Promise<void>((resolve) => { authorizationEntered = resolve; });
  const authorization = new Promise<void>((resolve) => { releaseAuthorization = resolve; });
  let sawCurrentContext = false;
  const revokeLocus = create_locus_fixture({ ...authority_definitions_from_map_fixture(revokeMap, [{ name: "base", ownership: "shared" }]), defaultProjection: { libraries: ["base"] }, authorizeProjection: async ({ requested, connection }) => {
      if (!requested.libraries.includes("later")) return { libraries: requested.libraries };
      sawCurrentContext = connection?.principalId === "alice" && connection.attachment !== undefined;
      authorizationEntered();
      await authorization;
      return { libraries: requested.libraries };
    } });
  const revokeWire = sockets();
  bind_locus_websocket(revokeLocus, revokeWire.server, { principalId: "alice", attachment: { role: "user" } });
  const revokeEcho = create_echo_aggregate_client_internal({ transport: test_echo_transport(revokeWire.client),
    logicalMapId: revokeLocus.logicalMapId });
  await revokeEcho.connect();
  await revokeLocus.admit({ "later": { json: { value: 2 }, access: "shared" } });
  const revokeSessionId = revokeEcho.session.sessionId;
  assert.ok(revokeSessionId);
  const pendingUpdate = revokeLocus.session.get(revokeSessionId)!.update({ libraries: ["base", "later"] });
  await entered;
  assert.equal(sawCurrentContext, true);
  assert.equal(revokeLocus.session.get(revokeSessionId)!.revoke(), true);
  releaseAuthorization();
  await assert.rejects(pendingUpdate, /projection.*unavailable/i);
  assert.equal(revokeWire.received.some((raw) => JSON.parse(raw).type === "projection-change"), false);
  revokeEcho.dispose();
  revokeLocus.dispose();
  process.stdout.write("ok - reauthorization uses current context and honors revocation\n");

  const durableMap = hsonLiveMap.create();

  const reservedAdapter = new MemoryCheckpointAdapter();
  const reservedMap = hsonLiveMap.create();
  const reserved = await resume_locus_fixture({ ...authority_definitions_from_map_fixture(reservedMap, [
      { name: "ui", ownership: "local", initializer: { json: { value: 0 } } },
    ]), persistence: reservedAdapter, logicalMapId: "local-name-reservation", authorizeProjection: ({ requested }) => ({ libraries: requested.libraries }) });
  const reservedSession = await reserved.session.create({ libraries: ["ui"] });
  const reservedInitial = reservedSession.now();
  assert.equal("map" in reserved, false);
  for (const ownership of ["private", "shared"] as const) {
    const beforeRev = reserved.rev;
    const beforeCommits = reservedAdapter.appendCalls.length;
    await assert.rejects(reserved.admit({ ui: { json: { value: 1 }, access: ownership } }), /local initializer|collides/i);
    assert.equal(reserved.rev, beforeRev);
    assert.equal(reservedAdapter.appendCalls.length, beforeCommits);
    assert.throws(() => reserved.data.must("ui"), /Unknown/i);
    assert.deepEqual(reservedSession.now().local, reservedInitial.local);
    assert.equal(reservedSession.now().initializerDigest, reservedInitial.initializerDigest);
  }
  reserved.dispose();

  const adapter = new MemoryCheckpointAdapter();
  const durable = await resume_locus_fixture({ ...authority_definitions_from_map_fixture(durableMap, []), persistence: adapter, logicalMapId: "public-hosted-admission" });
  await durable.admit({ "second": { json: { value: 2 }, access: "private" }, "first": { json: { value: 1 }, access: "shared" } });
  assert.equal(durable.rev, 1);
  assert.equal(adapter.state(durable.logicalMapId)?.commits.length, 1);
  adapter.failAppend = new Error("append failed");
  await assert.rejects(durable.admit({ "refused": { json: { value: 3 }, access: "shared" } }), /append/i);
  assert.equal(durable.rev, 1);
  assert.throws(() => durable.data.must("refused"), /Unknown/);
  durable.dispose();
  const resumedMap = hsonLiveMap.create();
  const resumed = await resume_locus_fixture({ ...authority_definitions_from_map_fixture(resumedMap, []),
    persistence: adapter, logicalMapId: "public-hosted-admission" });
  assert.equal(resumed.rev, 1);
  const resumedFirst = resumed.data.must("first");
  if (!("snap" in resumedFirst)) throw new Error("Expected restored data Library.");
  assert.equal(resumedFirst.snap(["value"]), 1);
  resumed.dispose();
  const sortedAdapter = new MemoryCheckpointAdapter();
  const sortedInitial = hsonLiveMap.fromLibraries({ middle: { json: { value: 1 } } });
  const sortedLocus = await resume_locus_fixture({ ...authority_definitions_from_map_fixture(sortedInitial, [{ name: "middle", ownership: "shared" }]), persistence: sortedAdapter, logicalMapId: "sorted-hosted-admission" });
  await sortedLocus.admit({ "aardvark": { json: { value: 2 }, access: "shared" } });
  sortedLocus.dispose();
  const sortedRestartMap = hsonLiveMap.fromLibraries({ middle: { json: { value: 0 } } });
  const sortedRestart = await resume_locus_fixture({ ...authority_definitions_from_map_fixture(sortedRestartMap, [
      { name: "middle", ownership: "shared" },
    ]), persistence: sortedAdapter, logicalMapId: "sorted-hosted-admission" });
  assert.equal(sortedRestart.data.must("aardvark").mode, "data-object");
  sortedRestart.dispose();
  process.stdout.write("ok - public admission uses the durable authority gate atomically\n");

  const capturedMap = hsonLiveMap.create();
  const capturedLocus = create_locus_fixture({ ...authority_definitions_from_map_fixture(capturedMap, []), authorizeProjection: ({ requested }) => ({ libraries: requested.libraries }) });
  const mutableBatch = { one: { json: { value: 1 } } };
  const pendingBatch = capturedLocus.admit({ "one": { ...mutableBatch.one, access: "shared" } });
  Object.assign(mutableBatch, { unclassified: { json: { secret: "LATE_LIBRARY_SENTINEL" } } });
  await pendingBatch;
  assert.equal(capturedLocus.rev, 1);
  assert.equal(capturedLocus.data.must("one").mode, "data-object");
  assert.throws(() => capturedLocus.data.must("unclassified"), /Unknown/);
  await capturedLocus.admit({ "inherited": { json: { secret: "INHERITED_EXPOSURE_SENTINEL" }, access: "private" } });
  const capturedWire = sockets();
  bind_locus_websocket(capturedLocus, capturedWire.server);
  capturedWire.client.send(JSON.stringify({ type: "session-create", id: "captured-session",
    projection: { libraries: ["one", "inherited"] } }));
  capturedWire.client.send(JSON.stringify({ type: "recover", id: "captured-recover",
    logicalMapId: capturedLocus.logicalMapId }));
  await new Promise<void>((resolve) => setTimeout(resolve, 0));
  const capturedSnapshot = capturedWire.received.find((raw) => JSON.parse(raw).type === "recovery-snapshot");
  assert.ok(capturedSnapshot);
  assert.ok(capturedSnapshot.includes('"one"'));
  assert.equal(capturedSnapshot.includes("INHERITED_EXPOSURE_SENTINEL"), false);
  capturedLocus.dispose();
  process.stdout.write("ok - admission captures names before queueing and ignores inherited ownership metadata\n");
});
