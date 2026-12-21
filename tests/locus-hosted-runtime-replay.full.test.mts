import { install_fake_document } from "./helpers/fake-document.mts";
import { observe_consequences } from "./helpers/receiving-consequence.mts";
import { publish_test_topology, capture_current_test_snapshot, project_test_transition } from "./helpers/authority-current.mts";
import { create_locus_fixture } from "./helpers/locus-definition-fixture.mts";
import { locus_map_internal } from "../src/internal/governor-maps.js";
import { authority_definitions_from_map_fixture } from "./helpers/locus-definition-fixture.mts";
import { test_echo_transport } from "./helpers/echo-websocket-transport.mts";
import { bind_locus_websocket } from "../src/api/locus/locus.websocket.ts";
import { client_projection_map } from "./helpers/client-projection.mts";
import assert from "node:assert/strict";
import { Hson, add_interaction, enable_interactions, hsonLiveMap, hsonLiveTree, type LocusWebSocketLike } from "../src/index.ts";
import { create_echo_aggregate_client_internal } from "../src/api/echo/echo.aggregate-replica.ts";
import { local_initializers } from "./helpers/client-projection.mts";
import { create_echo_aggregate_replica_capability_internal } from "../src/api/echo/echo.aggregate-replica.lifecycle.ts";
import { internal_livemap_aggregate_authority } from "../src/api/livemap/livemap.internal.ts";
import { capture_selected_authority_projection_snapshot } from "../src/api/locus/locus.authority-projection-snapshot.ts";
import { make_locus_hosted_projection_policy, normalize_locus_effective_projection } from "../src/api/locus/locus.projection.ts";
import { LOCUS_LIVE_PROJECTED_WIRE_FORMAT, decode_locus_live_projected_envelope_internal } from "../src/api/locus/locus.live-projection.ts";

import type { LiveMap } from "../src/types/livemap.types.ts";
import { create_locus_hosted_aggregate_authority_internal } from "../src/api/locus/locus.aggregate.authority.ts";
import { test } from "node:test";

await test("Hosted runtime replacement preserves ownership and fences revoked delivery", async () => {
  install_fake_document();
  function pair() {
    const toServer = new Set<(raw: string) => void>();
    const toClient = new Set<(raw: string) => void>();
    const serverSent: string[] = [];
    const closeClient = new Set<(code?: number, reason?: string) => void>();
    const client: LocusWebSocketLike & {
      onClose(listener: (code?: number, reason?: string) => void): () => void;
    } = {
      send(raw) { for (const listener of [...toServer]) listener(raw); }, close() {},
      onMessage(listener) { toClient.add(listener); return () => { toClient.delete(listener); }; },
      onClose(listener) { closeClient.add(listener); return () => { closeClient.delete(listener); }; },
    };
    const server: LocusWebSocketLike = {
      send(raw) { serverSent.push(raw); for (const listener of [...toClient]) listener(raw); },
      close(code, reason) { for (const listener of [...closeClient]) listener(code, reason); },
      onMessage(listener) { toServer.add(listener); return () => { toServer.delete(listener); }; },
      onClose() { return () => {}; },
    };
    return { client, server, serverSent };
  }
  function require_map(client: Readonly<{ map: LiveMap | undefined }>): LiveMap {
    const map = client.map;
    if (map === undefined) throw new Error("Expected a composed client map.");
    return map;
  }

  const authority = hsonLiveMap.create({ page: { document: Hson.document`<main <p "Existing"/>/>` } });
  const locus = create_locus_fixture({ ...authority_definitions_from_map_fixture(authority, [{ name: "page", ownership: "shared" }]), defaultProjection: { libraries: ["page"] }, authorizeProjection: ({ requested }) => ({ libraries: requested.libraries }) });
  const wire = pair();
  let detach = bind_locus_websocket(locus, wire.server, { principalId: "alice" });
  const echo = create_echo_aggregate_client_internal({ transport: test_echo_transport(wire.client), logicalMapId: locus.logicalMapId,
    initializers: local_initializers({ preferences: { json: { theme: "dark" } } }) });
  await echo.connect();
  const clientMap = echo.map;
  assert.ok(clientMap);
  const page = clientMap.doc.must("page");
  if (page.mode !== "document") throw new Error("Expected document Library.");
  const preferences = clientMap.data.must("preferences");
  const mirror = hsonLiveTree.attach(page);
  const tree = mirror.dom.el();
  assert.ok(tree);
  const startingClientRev = clientMap.rev;
  const sessionId = echo.session.sessionId;
  assert.ok(sessionId);
  echo.disconnect();
  detach();

  await locus.admit({ "newState": { json: { value: 1 }, access: "shared" } });
  await locus.stage((draft) => {
    const state = draft.data.must("newState");
    if (String(state.mode) === "document") throw new Error("Expected data Library.");
    state.at(["value"]).set(2);
  });
  await locus.admit({ "privateState": { json: { secret: "PRIVATE_REPLAY_ROOT_SENTINEL",
      PRIVATE_REPLAY_SCHEMA_SENTINEL: "private" }, schema: Hson.schema`<hson:schema:data <object <'secret' <string> 'PRIVATE_REPLAY_SCHEMA_SENTINEL' <string>>>>`, access: "private" }, "nextState": { json: { value: 3 }, access: "shared" }, "ungrantedState": { json: { secret: "UNGRANTED_REPLAY_ROOT_SENTINEL",
      UNGRANTED_REPLAY_SCHEMA_SENTINEL: "ungranted" }, schema: Hson.schema`<hson:schema:data <object <'secret' <string> 'UNGRANTED_REPLAY_SCHEMA_SENTINEL' <string>>>>`, access: "shared" } });
  await locus.stage((draft) => {
    const next = draft.data.must("nextState"), hidden = draft.data.must("privateState");
    if (String(next.mode) === "document" || String(hidden.mode) === "document") throw new Error("Expected data Libraries.");
    next.at(["value"]).set(4);
    hidden.at(["secret"]).set("PRIVATE_REPLAY_WRITE_SENTINEL");
  });
  const authorityRevBeforeProjection = locus.rev;
  await assert.rejects(locus.session.get(sessionId)!.update({ libraries: ["page", "newState", "nextState"] }, { principalId: "mallory" }), /projection.*unavailable/i);
  const projection = await locus.session.get(sessionId)!.update({ libraries: ["page", "newState", "nextState"] }, { principalId: "alice" });
  assert.equal(projection.changed, true);
  assert.equal(projection.authorityRev, authorityRevBeforeProjection);
  assert.equal(locus.rev, authorityRevBeforeProjection);
  const beforeReplay = wire.serverSent.length;
  detach = bind_locus_websocket(locus, wire.server, { principalId: "alice" });
  const recovery = await echo.connect();
  assert.equal(recovery.outcome, "reconcile");
  assert.equal(echo.map, clientMap);
  assert.equal(echo.lastAppliedRev, locus.rev);
  assert.equal(clientMap.rev, startingClientRev + 1);
  assert.equal(clientMap.doc.must("page"), page);
  assert.equal(clientMap.data.must("preferences"), preferences);
  assert.throws(() => mirror.dom.el(), /Attached LiveTree subject is unavailable/);
  const recoveredTree = mirror.currentRoot()!.dom.must.el();
  assert.equal(recoveredTree, tree);
  assert.match(page.render(), /<p>Existing<\/p>/);
  const local = preferences;
  if (!("snap" in local)) throw new Error("Expected local data Library.");
  assert.equal(local.snap(["theme"]), "dark");
  const state = clientMap.data.must("newState"), next = clientMap.data.must("nextState");
  if (!("snap" in state) || !("snap" in next)) throw new Error("Expected recovered data Libraries.");
  assert.equal(state.snap(["value"]), 2);
  assert.equal(next.snap(["value"]), 4);
  assert.throws(() => clientMap.data.must("privateState"), /Unknown/);
  assert.throws(() => clientMap.data.must("ungrantedState"), /Unknown/);
  const replayWire = wire.serverSent.slice(beforeReplay);
  const privateRegistryDigest = capture_current_test_snapshot(internal_livemap_aggregate_authority(locus_map_internal(locus))).registry.digest;
  for (const encoded of replayWire) {
    assert.equal(encoded.includes(privateRegistryDigest), false);
    for (const hidden of ["privateState", "ungrantedState", "PRIVATE_REPLAY_ROOT_SENTINEL",
      "PRIVATE_REPLAY_WRITE_SENTINEL", "UNGRANTED_REPLAY_ROOT_SENTINEL",
      "PRIVATE_REPLAY_SCHEMA_SENTINEL", "UNGRANTED_REPLAY_SCHEMA_SENTINEL"]) {
      assert.equal(encoded.includes(hidden), false, hidden);
    }
  }
  const types = replayWire.map((raw) => JSON.parse(raw).type as string);
  assert.ok(types.indexOf("recovery-snapshot") < types.indexOf("recovery-caught-up"));
  assert.equal(types.some(type => type === "commit" || type === "progress"), false);
  echo.dispose();
  detach();
  mirror.disposeAttachment();
  locus.dispose();
  process.stdout.write("ok - reconnect installs current grant after hidden edits without rebuilding the client\n");

  const currentAuthority = hsonLiveMap.create({ anchor: { json: { value: 1 } } });
  const currentServer = create_locus_fixture({ ...authority_definitions_from_map_fixture(currentAuthority, [{ name: "anchor", ownership: "shared" }]), defaultProjection: { libraries: ["anchor"] }, authorizeProjection: ({ requested }) => ({ libraries: requested.libraries }) });
  const currentWire = pair();
  let detachCurrent = bind_locus_websocket(currentServer, currentWire.server, { principalId: "alice" });
  const currentEcho = create_echo_aggregate_client_internal({ transport: test_echo_transport(currentWire.client),
    logicalMapId: currentServer.logicalMapId });
  await currentEcho.connect();
  const currentMap = require_map(currentEcho);
  const currentSession = currentEcho.session.sessionId;
  assert.ok(currentSession);
  await currentServer.admit({ "later": { json: { value: 9 }, access: "shared" } });
  assert.equal(currentEcho.lastAppliedRev, currentServer.rev);
  assert.throws(() => currentMap.data.must("later"), /Unknown/);
  currentEcho.disconnect();
  detachCurrent();
  const currentAuthorityRev = currentServer.rev;
  const currentMapRev = currentMap.rev;
  const currentGrant = await currentServer.session.get(currentSession)!.update({ libraries: ["anchor", "later"] }, { principalId: "alice" });
  assert.equal(currentGrant.authorityRev, currentAuthorityRev);
  detachCurrent = bind_locus_websocket(currentServer, currentWire.server, { principalId: "alice" });
  assert.equal((await currentEcho.connect()).outcome, "reconcile");
  assert.equal(currentEcho.map, currentMap);
  assert.equal(currentEcho.lastAppliedRev, currentAuthorityRev);
  assert.equal(currentMap.rev, currentMapRev + 1);
  const currentLater = currentMap.data.must("later");
  if (!("snap" in currentLater)) throw new Error("Expected current grant data Library.");
  assert.equal(currentLater.snap(["value"]), 9);
  currentEcho.dispose();
  detachCurrent();
  currentServer.dispose();
  process.stdout.write("ok - a disconnected grant expansion reconciles even with no missed authority revision\n");

  const topologySource = hsonLiveMap.create();
  const sourceAggregate = internal_livemap_aggregate_authority(topologySource);
  const beforeTopology = capture_current_test_snapshot(sourceAggregate);
  const emptyPolicy = make_locus_hosted_projection_policy(beforeTopology.registry, beforeTopology.authority, [],
    { libraries: [] }, ({ requested }) => ({ libraries: requested.libraries }));
  const emptyProjection = normalize_locus_effective_projection(emptyPolicy, { libraries: [] });
  if (emptyProjection instanceof Promise) throw new Error("Expected synchronous projection.");
  const topologyClient = client_projection_map({
    authority: capture_selected_authority_projection_snapshot(topologySource, emptyProjection),
    local: { preferences: { json: { value: "local" } } },
  });
  const topologyLocal = topologyClient.data.must("preferences");
  const topologyReplica = create_echo_aggregate_replica_capability_internal(topologyClient);
  const { hosted: topologyCommit } = publish_test_topology(topologySource,
    { visible: { json: { value: 1 } }, page: { document: "<main/>" }, hidden: { json: { secret: "PURE_HIDDEN_SENTINEL" } } });
  const afterTopology = capture_current_test_snapshot(sourceAggregate);
  const visiblePolicy = make_locus_hosted_projection_policy(afterTopology.registry, afterTopology.authority,
    [{ name: "visible", ownership: "shared" }, { name: "page", ownership: "shared" }, { name: "hidden", ownership: "private" }],
    { libraries: ["visible", "page"] }, ({ requested }) => ({ libraries: requested.libraries }));
  const visibleProjection = normalize_locus_effective_projection(visiblePolicy, { libraries: ["visible", "page"] });
  if (visibleProjection instanceof Promise || topologyCommit === undefined) throw new Error("Missing topology projection.");
  const projectedAdd = project_test_transition(topologyCommit, visibleProjection);
  assert.equal(projectedAdd.kind, "commit");
  if (projectedAdd.kind !== "commit" || projectedAdd.commit.topology === undefined) throw new Error("Missing projected add.");
  assert.deepEqual(projectedAdd.commit.topology.operation.libraries.map((entry) => entry.name), ["visible", "page"]);
  assert.equal(JSON.stringify(projectedAdd).includes("PURE_HIDDEN_SENTINEL"), false);
  const admittedTopology = decode_locus_live_projected_envelope_internal(Object.freeze({
    format: LOCUS_LIVE_PROJECTED_WIRE_FORMAT,
    logicalMapId: beforeTopology.authority.logicalMapId,
    incarnationId: beforeTopology.authority.incarnationId,
    registryDigest: projectedAdd.commit.registryDigest,
    commit: projectedAdd.commit,
  }), Object.freeze({ logicalMapId: beforeTopology.authority.logicalMapId,
    incarnationId: beforeTopology.authority.incarnationId,
    registryDigest: projectedAdd.commit.previousRegistryDigest ?? "" }));
  assert.deepEqual(admittedTopology.topology, projectedAdd.commit.topology);
  const clientRevBeforeAdd = topologyClient.rev;
  const receiverAuthority = internal_livemap_aggregate_authority(topologyClient);
  const consequences = observe_consequences(receiverAuthority);
  consequences.inspect(value => {
    assert.equal(value.kind, "topology");
    assert.equal(value.before.revision, 0); assert.equal(value.after.revision, 1);
    assert.equal(value.before.registryDigest, projectedAdd.commit.previousRegistryDigest);
    assert.equal(value.after.registryDigest, projectedAdd.commit.registryDigest);
    assert.equal(value.documents.length, 1);
    const [introduced] = value.documents;
    assert.equal(introduced?.before, undefined);
    assert.equal(introduced?.after?.binding.name, "page");
    assert.equal(introduced?.after?.root, receiverAuthority.root(introduced.after.binding.identity));
    assert.equal(introduced?.reset, true);
  });
  try {
    const token = topologyReplica.installProjectedTopology(projectedAdd.commit.topology, projectedAdd.commit.registryDigest);
    assert.ok(token);
    assert.equal(consequences.count, 0);
    topologyReplica.advanceHostedProgress({ logicalMapId: beforeTopology.authority.logicalMapId,
      incarnationId: beforeTopology.authority.incarnationId,
      registryDigest: projectedAdd.commit.registryDigest, prevRev: 0, rev: 1 }, undefined, undefined, token);
    const position = { digest: visibleProjection.digest, sequence: 0 };
    topologyReplica.publishReceivingTopology(token, { before: position, after: position, assertCurrent() {} });
    assert.equal(consequences.count, 1); consequences.expired();
  } finally { consequences.stop(); }
  assert.equal(topologyClient.rev, clientRevBeforeAdd + 1);
  assert.equal(topologyClient.data.must("preferences"), topologyLocal);
  assert.equal(topologyClient.data.must("visible").mode, "data-object");
  assert.throws(() => topologyClient.data.must("hidden"), /Unknown/);
  topologyReplica.dispose();
  process.stdout.write("ok - retained topology projector filters one atomic library-add and installs it in place\n");

  let cuts = 0;
  let enteredCut = (): void => {};
  let releaseCut = (): void => {};
  const cutEntered = new Promise<void>((resolve) => { enteredCut = resolve; });
  const cutGate = new Promise<void>((resolve) => { releaseCut = resolve; });
  const tailAuthority = hsonLiveMap.create({ anchor: { json: { value: 0 } } });
  const tailServer = create_locus_hosted_aggregate_authority_internal({ map: tailAuthority,
    libraries: [{ name: "anchor", ownership: "shared" }],
    defaultProjection: { libraries: ["anchor"] },
    authorizeProjection: ({ requested }) => ({ libraries: requested.libraries }),
    internal: { afterRecoveryCut: async () => { cuts += 1; if (cuts === 2) { enteredCut(); await cutGate; } } },
  });
  const tailWire = pair();
  let detachTail = bind_locus_websocket(tailServer, tailWire.server, { principalId: "alice" });
  const tailEcho = create_echo_aggregate_client_internal({ transport: test_echo_transport(tailWire.client),
    logicalMapId: tailServer.logicalMapId });
  await tailEcho.connect();
  const tailMap = tailEcho.map;
  assert.ok(tailMap);
  const tailSession = tailEcho.session.sessionId;
  assert.ok(tailSession);
  tailEcho.disconnect();
  detachTail();
  await tailServer.add_libraries({ added: { json: { value: 1 } } }, { added: "shared" });
  await tailServer.stage((draft) => {
    const added = draft.data.must("added");
    if (String(added.mode) === "document") throw new Error("Expected added data Library.");
    added.at(["value"]).set(2);
  });
  await tailServer.sessions.updateProjection(tailSession, { libraries: ["anchor", "added"] },
    { principalId: "alice" });
  const beforeTailWire = tailWire.serverSent.length;
  detachTail = bind_locus_websocket(tailServer, tailWire.server, { principalId: "alice" });
  const tailRecovery = tailEcho.connect();
  await cutEntered;
  assert.equal((await tailServer.sessions.updateProjection(tailSession,
    { libraries: ["anchor", "added"] }, { principalId: "alice" })).changed, false);
  await tailServer.stage((draft) => {
    const added = draft.data.must("added");
    if (String(added.mode) === "document") throw new Error("Expected added data Library.");
    added.at(["value"]).set(3);
  });
  await tailServer.add_libraries({ hiddenTail: { json: { secret: "HIDDEN_TAIL_SENTINEL" } } });
  releaseCut();
  assert.equal((await tailRecovery).outcome, "reconcile");
  assert.equal(tailEcho.map, tailMap);
  for (let turn = 0; turn < 30 && tailEcho.lastAppliedRev !== tailServer.rev; turn++) await Promise.resolve();
  assert.equal(tailEcho.lastAppliedRev, tailServer.rev);
  const tailAdded = tailMap.data.must("added");
  if (!("snap" in tailAdded)) throw new Error("Expected recovered data Library.");
  assert.equal(tailAdded.snap(["value"]), 3);
  assert.throws(() => tailMap.data.must("hiddenTail"), /Unknown/);
  const tailMessages = tailWire.serverSent.slice(beforeTailWire).map((raw) => JSON.parse(raw));
  assert.deepEqual(tailMessages.filter((message) => ["recovery-snapshot",
    "recovery-caught-up", "commit", "progress"].includes(message.type)).map((message) => message.type),
    ["recovery-snapshot", "recovery-caught-up", "commit", "progress"]);
  assert.equal(tailMessages.some((message) => JSON.stringify(message).includes("HIDDEN_TAIL_SENTINEL")), false);
  tailEcho.dispose();
  detachTail();
  tailServer.dispose();
  process.stdout.write("ok - queued live writes and hidden topology follow the current cut in order\n");

  const emptyAuthority = hsonLiveMap.create();
  const emptyServer = create_locus_fixture({ ...authority_definitions_from_map_fixture(emptyAuthority, []), authorizeProjection: ({ requested }) => ({ libraries: requested.libraries }) });
  const emptyWire = pair();
  let detachEmpty = bind_locus_websocket(emptyServer, emptyWire.server, { principalId: "alice" });
  const emptyEcho = create_echo_aggregate_client_internal({ transport: test_echo_transport(emptyWire.client),
    logicalMapId: emptyServer.logicalMapId });
  await emptyEcho.connect();
  assert.equal(emptyEcho.map, undefined);
  const emptySession = emptyEcho.session.sessionId;
  assert.ok(emptySession);
  emptyEcho.disconnect();
  detachEmpty();
  await emptyServer.admit({ "first": { json: { value: 7 }, access: "shared" } });
  await emptyServer.session.get(emptySession)!.update({ libraries: ["first"] }, { principalId: "alice" });
  detachEmpty = bind_locus_websocket(emptyServer, emptyWire.server, { principalId: "alice" });
  assert.equal((await emptyEcho.connect()).outcome, "reconcile");
  const recoveredEmptyMap = require_map(emptyEcho);
  const firstLibrary = recoveredEmptyMap.data.must("first");
  if (!("snap" in firstLibrary)) throw new Error("Expected first recovered Library.");
  assert.equal(firstLibrary.snap(["value"]), 7);
  assert.equal(emptyEcho.lastAppliedRev, emptyServer.rev);
  emptyEcho.dispose();
  detachEmpty();
  emptyServer.dispose();
  process.stdout.write("ok - an empty projected client gains its first Library through current replacement\n");

  const interactionAuthority = hsonLiveMap.create({ basePage: { document: Hson.document`<main/>` } });
  enable_interactions(interactionAuthority);
  const interactionServer = create_locus_fixture({ ...authority_definitions_from_map_fixture(interactionAuthority, [{ name: "basePage", ownership: "shared" }]), defaultProjection: { libraries: ["basePage"], systemFeatures: ["interactions"] }, authorizeProjection: ({ requested }) => ({ libraries: requested.libraries,
      systemFeatures: requested.systemFeatures }) });
  const interactionWire = pair();
  let detachInteraction = bind_locus_websocket(interactionServer, interactionWire.server, { principalId: "alice" });
  const interactionEcho = create_echo_aggregate_client_internal({ transport: test_echo_transport(interactionWire.client),
    logicalMapId: interactionServer.logicalMapId });
  await interactionEcho.connect();
  const interactionMap = interactionEcho.map;
  assert.ok(interactionMap);
  const basePage = interactionMap.doc.must("basePage");
  if (basePage.mode !== "document") throw new Error("Expected document Library.");
  const baseMirror = hsonLiveTree.attach(basePage);
  const baseTree = baseMirror.dom.el();
  assert.ok(baseTree);
  const interactionSession = interactionEcho.session.sessionId;
  assert.ok(interactionSession);
  interactionEcho.disconnect();
  detachInteraction();
  await interactionServer.admit({ "nextPage": { document: Hson.document`<main <button "Next"/>/>`, access: "shared" } });
  await interactionServer.stage((draft) => add_interaction(draft, {
    id: "recovered-button", subject: { library: "nextPage", path: [99] },
    listener: { event: "click", target: "element", capture: false, once: false, passive: false,
      missingTarget: "ignore", preventDefault: false, stopPropagation: false, stopImmediatePropagation: false },
    kind: "browser", key: "RECOVERED_INTERACTION_SENTINEL", args: Hson.data.from(null),
  }));
  await interactionServer.session.get(interactionSession)!.update({ libraries: ["basePage", "nextPage"], systemFeatures: ["interactions"] }, { principalId: "alice" });
  const beforeInteractionReplay = interactionWire.serverSent.length;
  detachInteraction = bind_locus_websocket(interactionServer, interactionWire.server, { principalId: "alice" });
  assert.equal((await interactionEcho.connect()).outcome, "reconcile");
  assert.equal(interactionEcho.map, interactionMap);
  assert.equal(interactionMap.doc.must("basePage"), basePage);
  assert.throws(() => baseMirror.dom.el(), /Attached LiveTree subject is unavailable/);
  assert.equal(baseMirror.currentRoot()!.dom.must.el(), baseTree);
  const nextPage = interactionMap.doc.must("nextPage");
  if (nextPage.mode !== "document") throw new Error("Expected recovered document Library.");
  const nextMirror = hsonLiveTree.attach(nextPage);
  assert.ok(nextMirror.dom.el());
  const interactionMessages = interactionWire.serverSent.slice(beforeInteractionReplay).map((raw) => JSON.parse(raw));
  assert.ok(interactionMessages.some(message => message.type === "recovery-snapshot"
    && JSON.stringify(message).includes("RECOVERED_INTERACTION_SENTINEL")));
  interactionEcho.dispose();
  detachInteraction();
  nextMirror.disposeAttachment();
  baseMirror.disposeAttachment();
  interactionServer.dispose();
  process.stdout.write("ok - recovered document topology precedes projected interaction realization\n");

  let revokeCuts = 0;
  let enteredRevocationCut = (): void => {};
  let releaseRevocationCut = (): void => {};
  const revocationCutEntered = new Promise<void>((resolve) => { enteredRevocationCut = resolve; });
  const revocationCutGate = new Promise<void>((resolve) => { releaseRevocationCut = resolve; });
  const revokeAuthority = hsonLiveMap.create({ base: { json: { value: 0 } } });
  const revokeServer = create_locus_hosted_aggregate_authority_internal({ map: revokeAuthority,
    libraries: [{ name: "base", ownership: "shared" }],
    defaultProjection: { libraries: ["base"] },
    authorizeProjection: ({ requested }) => ({ libraries: requested.libraries }),
    internal: { afterRecoveryCut: async () => { revokeCuts += 1;
      if (revokeCuts === 2) { enteredRevocationCut(); await revocationCutGate; } } },
  });
  const revokeWire = pair();
  let detachRevoke = bind_locus_websocket(revokeServer, revokeWire.server, { principalId: "alice" });
  const revokeEcho = create_echo_aggregate_client_internal({ transport: test_echo_transport(revokeWire.client),
    logicalMapId: revokeServer.logicalMapId });
  await revokeEcho.connect();
  const revokeSession = revokeEcho.session.sessionId;
  assert.ok(revokeSession);
  revokeEcho.disconnect();
  detachRevoke();
  await revokeServer.add_libraries({ withheld: { json: { secret: "REVOKED_REPLAY_SENTINEL" } } });
  const beforeRevokedReplay = revokeWire.serverSent.length;
  detachRevoke = bind_locus_websocket(revokeServer, revokeWire.server, { principalId: "alice" });
  const revokedRecovery = revokeEcho.connect();
  await revocationCutEntered;
  assert.equal(revokeServer.sessions.revoke(revokeSession), true);
  releaseRevocationCut();
  await assert.rejects(revokedRecovery);
  const revokedMessages = revokeWire.serverSent.slice(beforeRevokedReplay);
  assert.equal(revokedMessages.some((raw) => raw.includes("REVOKED_REPLAY_SENTINEL")), false);
  assert.equal(revokedMessages.some((raw) => ["recovery-snapshot", "commit", "progress", "projection-change"]
    .includes(JSON.parse(raw).type)), false);
  revokeEcho.dispose();
  detachRevoke();
  revokeServer.dispose();
  process.stdout.write("ok - revocation fences a prepared current cut\n");
});
