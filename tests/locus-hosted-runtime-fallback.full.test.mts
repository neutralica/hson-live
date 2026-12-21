import { install_fake_document } from "./helpers/fake-document.mts";
import { observe_consequences } from "./helpers/receiving-consequence.mts";
import { internal_livemap_aggregate_authority } from "../src/api/livemap/livemap.internal.ts";
import { create_locus_fixture } from "./helpers/locus-definition-fixture.mts";
import { authority_definitions_from_map_fixture } from "./helpers/locus-definition-fixture.mts";
import { test_echo_transport } from "./helpers/echo-websocket-transport.mts";
import { bind_locus_websocket } from "../src/api/locus/locus.websocket.ts";
import assert from "node:assert/strict";
import { Hson, add_interaction, enable_interactions, hsonLiveMap, hsonLiveTree, type LocusWebSocketLike } from "../src/index.ts";
import { create_echo_aggregate_client_internal } from "../src/api/echo/echo.aggregate-replica.ts";
import { create_locus_hosted_aggregate_authority_internal } from "../src/api/locus/locus.aggregate.authority.ts";
import { local_initializers } from "./helpers/client-projection.mts";
import { test } from "node:test";

await test("Hosted runtime fallback reconciles large retained roots within snapshot bounds", async () => {
  install_fake_document();
  function pair() {
    const toServer = new Set<(raw: string) => void>();
    const toClient = new Set<(raw: string) => void>();
    const serverSent: string[] = [];
    const client: LocusWebSocketLike = {
      send(raw) { for (const listener of [...toServer]) listener(raw); }, close() {},
      onMessage(listener) { toClient.add(listener); return () => { toClient.delete(listener); }; },
      onClose() { return () => {}; },
    };
    const server: LocusWebSocketLike = {
      send(raw) { serverSent.push(raw); for (const listener of [...toClient]) listener(raw); }, close() {},
      onMessage(listener) { toServer.add(listener); return () => { toServer.delete(listener); }; },
      onClose() { return () => {}; },
    };
    return { client, server, serverSent };
  }

  const authority = hsonLiveMap.create({ page: { document: Hson.document`<main <p "Original"/>/>` } });
  const server = create_locus_hosted_aggregate_authority_internal({ map: authority,
    libraries: [{ name: "page", ownership: "shared" }],
    defaultProjection: { libraries: ["page"] },
    authorizeProjection: ({ requested }) => ({ libraries: requested.libraries }),
  });
  const wire = pair();
  let detach = bind_locus_websocket(server, wire.server, { principalId: "alice" });
  const echo = create_echo_aggregate_client_internal({ transport: test_echo_transport(wire.client), logicalMapId: server.logicalMapId,
    initializers: local_initializers({ preferences: { json: { theme: "dark" } } }) });
  await echo.connect();
  const map = echo.map;
  assert.ok(map);
  const page = map.doc.must("page");
  if (page.mode !== "document") throw new Error("Expected document Library.");
  const local = map.data.must("preferences");
  const mirror = hsonLiveTree.attach(page);
  const tree = mirror.dom.el();
  assert.ok(tree);
  const sessionId = echo.session.sessionId;
  assert.ok(sessionId);
  echo.disconnect();
  detach();
  await server.add_libraries({ added: { json: { value: 1 } },
    hidden: { json: { secret: "HIDDEN_FALLBACK_SENTINEL" } } }, { added: "shared" });
  await server.stage((draft) => {
    const added = draft.data.must("added");
    if (String(added.mode) === "document") throw new Error("Expected data Library.");
    added.at(["value"]).set(2);
  });
  await server.add_libraries({ batchHidden: { json: { secret: "BATCH_HIDDEN_FALLBACK_SENTINEL" } },
    batchVisible: { json: { value: 6 } } }, { batchVisible: "shared" });
  await server.stage((draft) => {
    const visible = draft.data.must("batchVisible");
    if (String(visible.mode) === "document") throw new Error("Expected batch data Library.");
    visible.at(["value"]).set(7);
  });
  await server.sessions.updateProjection(sessionId,
    { libraries: ["page", "added", "batchVisible"] }, { principalId: "alice" });
  const beforeFallback = wire.serverSent.length;
  detach = bind_locus_websocket(server, wire.server, { principalId: "alice" });
  assert.equal((await echo.connect()).outcome, "reconcile");
  assert.equal(echo.map, map);
  assert.equal(map.doc.must("page"), page);
  assert.equal(map.data.must("preferences"), local);
  assert.throws(() => mirror.dom.el(), /Attached LiveTree subject is unavailable/);
  const recoveredTree = mirror.currentRoot()!.dom.must.el();
  assert.equal(recoveredTree, tree);
  assert.match(page.render(), /<p>Original<\/p>/);
  assert.equal(echo.lastAppliedRev, server.rev);
  const added = map.data.must("added");
  if (!("snap" in added) || !("snap" in local)) throw new Error("Expected data Libraries.");
  assert.equal(added.snap(["value"]), 2);
  const batchVisible = map.data.must("batchVisible");
  if (!("snap" in batchVisible)) throw new Error("Expected batch data Library.");
  assert.equal(batchVisible.snap(["value"]), 7);
  assert.equal(local.snap(["theme"]), "dark");
  assert.throws(() => map.data.must("hidden"), /Unknown/);
  assert.throws(() => map.data.must("batchHidden"), /Unknown/);
  assert.equal(wire.serverSent.slice(beforeFallback).some((raw) =>
    raw.includes("HIDDEN_FALLBACK_SENTINEL") || raw.includes("BATCH_HIDDEN_FALLBACK_SENTINEL")), false);
  process.stdout.write("ok - changed-topology fallback reconciles authority only\n");

  const reopen = async () => {
    echo.disconnect();
    detach();
    detach = bind_locus_websocket(server, wire.server, { principalId: "alice" });
    await echo.connect();
  };
  const authorityRev = server.rev;
  const authorityMapRev = authority.rev;
  const clientRev = map.rev;
  const oldAdded = map.data.must("added");
  const receiving = internal_livemap_aggregate_authority(map), consequences = observe_consequences(receiving);
  const pageBinding = receiving.libraryBindings().find(binding => binding.name === "page")!;
  consequences.inspect(value => {
    assert.equal(value.kind, "cut");
    assert.equal(value.before.revision, value.after.revision);
    assert.notEqual(value.delivery?.before.digest, value.delivery?.after.digest);
    const [document] = value.documents;
    assert.equal(document?.before?.binding.identity, pageBinding.identity);
    assert.equal(document?.after?.root, document?.before?.root);
    assert.equal(document?.reset, undefined);
  });
  const contraction = await server.sessions.updateProjection(sessionId,
    { libraries: ["page"] });
  assert.equal(contraction.changed, true);
  await reopen();
  assert.equal(consequences.count, 1); consequences.expired();
  assert.equal(contraction.authorityRev, authorityRev);
  assert.equal(server.rev, authorityRev);
  assert.equal(authority.rev, authorityMapRev);
  assert.equal(map.rev, clientRev + 1);
  assert.throws(() => map.data.must("added"), /Unknown/);
  assert.throws(() => map.data.must("batchVisible"), /Unknown/);
  if (!("snap" in oldAdded)) throw new Error("Expected stale data Library.");
  assert.throws(() => oldAdded.snap(["value"]), /authority|map/i);
  assert.equal(map.doc.must("page"), page);
  assert.equal(map.data.must("preferences"), local);
  assert.equal(mirror.currentRoot()!.dom.must.el(), recoveredTree);
  process.stdout.write("ok - live contraction removes only projected authority state\n");

  consequences.inspect(value => {
    assert.equal(value.kind, "topology");
    assert.equal(value.before.revision, value.after.revision);
    assert.deepEqual(value.documents, []);
    assert.notEqual(value.delivery?.before.digest, value.delivery?.after.digest);
  });
  const regrant = await server.sessions.updateProjection(sessionId,
    { libraries: ["page", "added"] });
  assert.equal(regrant.changed, true);
  assert.equal(consequences.count, 2);
  const newAdded = map.data.must("added");
  assert.notEqual(newAdded, oldAdded);
  if (!("snap" in newAdded)) throw new Error("Expected regranted data Library.");
  assert.equal(newAdded.snap(["value"]), 2);
  assert.throws(() => oldAdded.snap(["value"]), /authority|map/i);
  consequences.inspect(value => {
    assert.equal(value.kind, "cut");
    const [document] = value.documents;
    assert.equal(document?.before?.binding.identity, pageBinding.identity);
    assert.equal(document?.after, undefined);
    assert.equal(document?.reset, true);
  });
  await server.sessions.updateProjection(sessionId, { libraries: [] });
  try { await reopen(); } finally { consequences.stop(); }
  assert.equal(consequences.count, 3); consequences.expired();
  assert.throws(() => map.doc.must("page"), /Unknown/);
  assert.throws(() => map.data.must("added"), /Unknown/);
  assert.throws(() => map.data.must("batchVisible"), /Unknown/);
  assert.equal(map.data.must("preferences"), local);
  assert.equal(local.snap(["theme"]), "dark");
  assert.equal(mirror.realization?.status, "disposed");
  assert.throws(() => page.root(), /authority|map/i);
  process.stdout.write("ok - regrant does not revive stale handles and empty projection preserves local state\n");

  echo.dispose();
  detach();
  mirror.disposeAttachment();
  server.dispose();

  const configuration = { logicalMapId: "runtime-fallback-restart",
    authorizeProjection: ({ requested }: Parameters<NonNullable<import("../src/types/locus.core.types.ts").LocusDefinitionOptions["authorizeProjection"]>>[0]) => ({ libraries: requested.libraries }) };
  const anchor = { anchor: { json: { value: 1 }, access: "shared" } } as const;
  const persistent = hsonLiveMap.locus.create(anchor, { ...configuration, defaultProjection: { libraries: ["anchor"] } });
  const restartWire = pair();
  const detachBeforeRestart = bind_locus_websocket(persistent, restartWire.server, { principalId: "alice" });
  const beforeRestartEcho = create_echo_aggregate_client_internal({ transport: test_echo_transport(restartWire.client),
    logicalMapId: persistent.logicalMapId,
    initializers: local_initializers({ preferences: { json: { theme: "light" } } }) });
  await beforeRestartEcho.connect();
  const continuedMap = beforeRestartEcho.map;
  assert.ok(continuedMap);
  const continuedLocal = continuedMap.data.must("preferences");
  beforeRestartEcho.disconnect();
  detachBeforeRestart();
  const addedDefinitions = { visible: { json: { value: 4 }, access: "shared" },
    hidden: { json: { secret: `SAVED_HIDDEN_FALLBACK_SENTINEL${"x".repeat(1024 * 1024)}` }, access: "private" } } as const;
  await persistent.admit(addedDefinitions);
  await persistent.stage((draft) => {
    const publicLibrary = draft.data.must("visible");
    if (String(publicLibrary.mode) === "document") throw new Error("Expected durable public data Library.");
    publicLibrary.at(["value"]).set(5);
  });
  const saved = persistent.cut();
  beforeRestartEcho.dispose();
  persistent.dispose();
  const resumed = hsonLiveMap.locus.create({ ...anchor, ...addedDefinitions }, {
    ...configuration, defaultProjection: { libraries: ["anchor", "visible"] }, restore: saved,
  });
  const resumedWire = pair();
  const detachResumed = bind_locus_websocket(resumed, resumedWire.server, { principalId: "alice" });
  const resumedEcho = create_echo_aggregate_client_internal({ transport: test_echo_transport(resumedWire.client),
    logicalMapId: resumed.logicalMapId, map: continuedMap });
  assert.equal((await resumedEcho.connect()).outcome, "reconcile");
  assert.equal(resumedEcho.map, continuedMap);
  assert.equal(continuedMap.data.must("preferences"), continuedLocal);
  if (!("snap" in continuedLocal)) throw new Error("Expected local data Library.");
  assert.equal(continuedLocal.snap(["theme"]), "light");
  const durablePublic = continuedMap.data.must("visible");
  if (!("snap" in durablePublic)) throw new Error("Expected restored public data Library.");
  assert.equal(durablePublic.snap(["value"]), 5);
  assert.throws(() => continuedMap.data.must("hidden"), /Unknown/);
  assert.equal(resumedWire.serverSent.some((raw) => raw.includes("SAVED_HIDDEN_FALLBACK_SENTINEL")), false);
  const restartFallback = resumedWire.serverSent.find((raw) => JSON.parse(raw).type === "recovery-snapshot");
  assert.ok(restartFallback);
  assert.ok(restartFallback.length < 20_000);
  resumedEcho.dispose();
  detachResumed();
  resumed.dispose();
  process.stdout.write("ok - direct restoration fallback preserves the composed client map and local state\n");

  const detachedAuthority = hsonLiveMap.create({ alpha: { json: { value: 1 } },
    beta: { json: { value: 2 } } });
  const detachedServer = create_locus_fixture({ ...authority_definitions_from_map_fixture(detachedAuthority, [{ name: "alpha", ownership: "shared" }, { name: "beta", ownership: "shared" }]), defaultProjection: { libraries: ["alpha", "beta"] }, authorizeProjection: ({ requested }) => ({ libraries: requested.libraries }) });
  const detachedWire = pair();
  let detachDetached = bind_locus_websocket(detachedServer, detachedWire.server, { principalId: "alice" });
  const detachedEcho = create_echo_aggregate_client_internal({ transport: test_echo_transport(detachedWire.client),
    logicalMapId: detachedServer.logicalMapId,
    initializers: local_initializers({ preferences: { json: { theme: "local" } } }) });
  await detachedEcho.connect();
  const detachedMap = detachedEcho.map;
  assert.ok(detachedMap);
  const detachedLocal = detachedMap.data.must("preferences");
  const retiredAlpha = detachedMap.data.must("alpha");
  const detachedSession = detachedEcho.session.sessionId;
  assert.ok(detachedSession);
  detachedEcho.disconnect();
  detachDetached();
  const revBeforeDetachedContraction = detachedServer.rev;
  await detachedServer.session.get(detachedSession)!.update({ libraries: [] }, { principalId: "alice" });
  detachDetached = bind_locus_websocket(detachedServer, detachedWire.server, { principalId: "alice" });
  assert.equal((await detachedEcho.connect()).outcome, "reconcile");
  assert.equal(detachedEcho.map, detachedMap);
  assert.equal(detachedEcho.lastAppliedRev, revBeforeDetachedContraction);
  assert.throws(() => detachedMap.data.must("alpha"), /Unknown/);
  assert.throws(() => detachedMap.data.must("beta"), /Unknown/);
  assert.equal(detachedMap.data.must("preferences"), detachedLocal);
  if (!("snap" in detachedLocal) || !("snap" in retiredAlpha)) throw new Error("Expected data Libraries.");
  assert.equal(detachedLocal.snap(["theme"]), "local");
  assert.throws(() => retiredAlpha.snap(["value"]), /authority|map/i);
  detachedEcho.dispose();
  detachDetached();
  detachedServer.dispose();
  process.stdout.write("ok - disconnected contraction falls back to an empty projected authority\n");

  const cutAuthority = hsonLiveMap.create({ firstPage: { document: Hson.document`<main <p "First"/>/>` },
    secondPage: { document: Hson.document`<main <p "Second"/>/>` } });
  const cutServer = create_locus_fixture({ ...authority_definitions_from_map_fixture(cutAuthority, [{ name: "firstPage", ownership: "shared" },
      { name: "secondPage", ownership: "shared" }]), defaultProjection: { libraries: ["firstPage", "secondPage"] }, authorizeProjection: ({ requested }) => ({ libraries: requested.libraries }) });
  const cutWire = pair();
  let detachCut = bind_locus_websocket(cutServer, cutWire.server);
  const cutEcho = create_echo_aggregate_client_internal({ transport: test_echo_transport(cutWire.client),
    logicalMapId: cutServer.logicalMapId });
  await cutEcho.connect();
  const cutSession = cutEcho.session.sessionId;
  assert.ok(cutSession);
  assert.match(cutServer.session.get(cutSession)!.now({ html: "secondPage" }).html, /Second/);
  const cutAuthorityRev = cutServer.rev;
  await cutServer.session.get(cutSession)!.update({ libraries: ["firstPage"] });
  cutEcho.disconnect(); detachCut();
  detachCut = bind_locus_websocket(cutServer, cutWire.server);
  await cutEcho.connect();
  assert.equal(cutServer.rev, cutAuthorityRev);
  assert.match(cutServer.session.get(cutSession)!.now({ html: "firstPage" }).html, /First/);
  assert.throws(() => cutServer.session.get(cutSession)!.now({ html: "secondPage" }), /unavailable|authorized/i);
  assert.equal(JSON.stringify(cutServer.session.get(cutSession)!.now({ html: "firstPage" }).libs).includes("secondPage"), false);
  assert.throws(() => cutEcho.map?.doc.must("secondPage"), /Unknown/);
  cutEcho.dispose();
  detachCut();
  cutServer.dispose();
  process.stdout.write("ok - hosted cuts and bootstrap omit a revoked document immediately\n");

  const collisionAuthority = hsonLiveMap.create({ anchor: { json: { value: 1 } } });
  const collisionServer = create_locus_hosted_aggregate_authority_internal({ map: collisionAuthority,
    libraries: [{ name: "anchor", ownership: "shared" }],
    defaultProjection: { libraries: ["anchor"] },
    authorizeProjection: ({ requested }) => ({ libraries: requested.libraries }),
  });
  const collisionWire = pair();
  let detachCollision = bind_locus_websocket(collisionServer, collisionWire.server, { principalId: "alice" });
  const collisionEcho = create_echo_aggregate_client_internal({ transport: test_echo_transport(collisionWire.client),
    logicalMapId: collisionServer.logicalMapId,
    initializers: local_initializers({ preferences: { json: { owner: "local" } } }) });
  await collisionEcho.connect();
  const collisionMap = collisionEcho.map;
  assert.ok(collisionMap);
  const collisionLocal = collisionMap.data.must("preferences");
  const collisionAnchor = collisionMap.data.must("anchor");
  const collisionSession = collisionEcho.session.sessionId;
  assert.ok(collisionSession);
  collisionEcho.disconnect();
  detachCollision();
  await collisionServer.add_libraries({ preferences: { json: { owner: "authority" } } },
    { preferences: "shared" });
  await collisionServer.sessions.updateProjection(collisionSession,
    { libraries: ["anchor", "preferences"] }, { principalId: "alice" });
  const collisionRevision = collisionMap.rev;
  detachCollision = bind_locus_websocket(collisionServer, collisionWire.server, { principalId: "alice" });
  await assert.rejects(collisionEcho.connect(), /collid/i);
  assert.equal(collisionMap.rev, collisionRevision);
  assert.equal(collisionMap.data.must("preferences"), collisionLocal);
  assert.equal(collisionMap.data.must("anchor"), collisionAnchor);
  if (!("snap" in collisionLocal)) throw new Error("Expected local data Library.");
  assert.equal(collisionLocal.snap(["owner"]), "local");
  collisionEcho.dispose();
  detachCollision();
  collisionServer.dispose();
  process.stdout.write("ok - fallback collision fails before changing either ownership domain\n");

  let cutCount = 0;
  let enteredCut = (): void => {};
  let releaseCut = (): void => {};
  const cutEntered = new Promise<void>((resolve) => { enteredCut = resolve; });
  const cutGate = new Promise<void>((resolve) => { releaseCut = resolve; });
  const tailAuthority = hsonLiveMap.create({ anchor: { json: { value: 1 } } });
  const tailServer = create_locus_hosted_aggregate_authority_internal({ map: tailAuthority,
    libraries: [{ name: "anchor", ownership: "shared" }],
    defaultProjection: { libraries: ["anchor"] },
    authorizeProjection: ({ requested }) => ({ libraries: requested.libraries }),
    internal: { afterRecoveryCut: async () => { cutCount += 1;
      if (cutCount === 2) { enteredCut(); await cutGate; } } },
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
  await tailServer.add_libraries({ target: { json: { value: 2 } } }, { target: "shared" });
  await tailServer.sessions.updateProjection(tailSession,
    { libraries: ["anchor", "target"] }, { principalId: "alice" });
  const tailStart = tailWire.serverSent.length;
  detachTail = bind_locus_websocket(tailServer, tailWire.server, { principalId: "alice" });
  const recoveringTail = tailEcho.connect();
  await cutEntered;
  await tailServer.stage((draft) => {
    const target = draft.data.must("target");
    if (String(target.mode) === "document") throw new Error("Expected queued target data Library.");
    target.at(["value"]).set(3);
  });
  await tailServer.add_libraries({ hiddenTail: { json: { secret: "HIDDEN_FALLBACK_TAIL_SENTINEL" } } });
  releaseCut();
  assert.equal((await recoveringTail).outcome, "reconcile");
  for (let attempt = 0; attempt < 100 && (tailEcho.lastAppliedRev ?? -1) < tailServer.rev; attempt++) {
    await new Promise<void>((resolve) => setImmediate(resolve));
  }
  assert.equal(tailEcho.map, tailMap);
  assert.equal(tailEcho.lastAppliedRev, tailServer.rev);
  const tailTarget = tailMap.data.must("target");
  if (!("snap" in tailTarget)) throw new Error("Expected queued target data Library.");
  assert.equal(tailTarget.snap(["value"]), 3);
  assert.throws(() => tailMap.data.must("hiddenTail"), /Unknown/);
  const tailMessages = tailWire.serverSent.slice(tailStart).map((raw) => JSON.parse(raw));
  assert.deepEqual(tailMessages.filter((message) => ["recovery-snapshot", "recovery-caught-up", "commit", "progress"]
    .includes(message.type)).map((message) => message.type),
  ["recovery-snapshot", "recovery-caught-up", "commit", "progress"]);
  assert.equal(tailMessages.some((message) => JSON.stringify(message).includes("HIDDEN_FALLBACK_TAIL_SENTINEL")), false);
  tailEcho.dispose();
  detachTail();
  tailServer.dispose();
  process.stdout.write("ok - queued writes follow fallback topology and hidden tail remains opaque\n");

  const interactionAuthority = hsonLiveMap.create({ keep: { document: Hson.document`<main/>` },
    revoke: { document: Hson.document`<main <button "Revoke"/>/>` } });
  enable_interactions(interactionAuthority);
  const interactionServer = create_locus_fixture({ ...authority_definitions_from_map_fixture(interactionAuthority, [{ name: "keep", ownership: "shared" },
      { name: "revoke", ownership: "shared" }]), defaultProjection: { libraries: ["keep", "revoke"], systemFeatures: ["interactions"] }, authorizeProjection: ({ requested }) => ({ libraries: requested.libraries,
      systemFeatures: requested.systemFeatures }) });
  const interactionWire = pair();
  let detachInteraction = bind_locus_websocket(interactionServer, interactionWire.server);
  const interactionEcho = create_echo_aggregate_client_internal({ transport: test_echo_transport(interactionWire.client),
    logicalMapId: interactionServer.logicalMapId });
  await interactionEcho.connect();
  const interactionMap = interactionEcho.map;
  assert.ok(interactionMap);
  const keep = interactionMap.doc.must("keep"), revoke = interactionMap.doc.must("revoke");
  if (keep.mode !== "document" || revoke.mode !== "document") throw new Error("Expected document Libraries.");
  const keepMirror = hsonLiveTree.attach(keep), revokedMirror = hsonLiveTree.attach(revoke);
  const keepTree = keepMirror.dom.el();
  assert.ok(keepTree);
  await interactionServer.stage((draft) => add_interaction(draft, {
    id: "revoked-listener", subject: { library: "revoke", path: [99] },
    listener: { event: "click", target: "element", capture: false, once: false, passive: false,
      missingTarget: "ignore", preventDefault: false, stopPropagation: false, stopImmediatePropagation: false },
    kind: "browser", key: "REVOKED_INTERACTION_SENTINEL", args: Hson.data.from(null),
  }));
  const obsoleteCommitRaw = interactionWire.serverSent.findLast((raw) => JSON.parse(raw).type === "commit");
  assert.ok(obsoleteCommitRaw);
  const interactionSession = interactionEcho.session.sessionId;
  assert.ok(interactionSession);
  const interactionStart = interactionWire.serverSent.length;
  await interactionServer.session.get(interactionSession)!.update({ libraries: ["keep"], systemFeatures: ["interactions"] });
  interactionEcho.disconnect(); detachInteraction();
  detachInteraction = bind_locus_websocket(interactionServer, interactionWire.server);
  await interactionEcho.connect();
  assert.equal(interactionMap.doc.must("keep"), keep);
  assert.equal(keepMirror.dom.el(), keepTree);
  assert.equal(keepMirror.realization?.status, "active");
  assert.equal(revokedMirror.realization?.status, "disposed");
  assert.throws(() => interactionMap.doc.must("revoke"), /Unknown/);
  const contractionWire = interactionWire.serverSent.slice(interactionStart);
  assert.equal(contractionWire.some((raw) => raw.includes("REVOKED_INTERACTION_SENTINEL")), false);
  const obsoleteCommit = JSON.parse(obsoleteCommitRaw);
  const obsoleteAuthorityRev = interactionEcho.lastAppliedRev;
  if (obsoleteAuthorityRev === undefined) throw new Error("Expected the Echo authority cursor.");
  obsoleteCommit.commit.commit.prevRev = obsoleteAuthorityRev;
  obsoleteCommit.commit.commit.rev = obsoleteAuthorityRev + 1;
  interactionWire.server.send(JSON.stringify(obsoleteCommit));
  await new Promise<void>((resolve) => setImmediate(resolve));
  assert.equal(interactionEcho.diagnostics().status, "live");
  assert.equal(interactionEcho.lastAppliedRev, obsoleteAuthorityRev);
  assert.throws(() => interactionMap.doc.must("revoke"), /Unknown/);
  interactionEcho.dispose();
  detachInteraction();
  revokedMirror.disposeAttachment();
  keepMirror.disposeAttachment();
  interactionServer.dispose();
  process.stdout.write("ok - revoked Document attachment terminates and unrelated interaction resources survive\n");

  const replaceAuthority = hsonLiveMap.create({ A: { json: { value: 1 } },
    B: { json: { value: 2 } }, C: { json: { value: 3 } } });
  const replaceServer = create_locus_hosted_aggregate_authority_internal({ map: replaceAuthority,
    libraries: [{ name: "A", ownership: "shared" },
      { name: "B", ownership: "shared" }, { name: "C", ownership: "shared" }],
    defaultProjection: { libraries: ["A", "B"] },
    authorizeProjection: ({ requested }) => ({ libraries: requested.libraries }),
  });
  const replaceWire = pair();
  let detachReplace = bind_locus_websocket(replaceServer, replaceWire.server, { principalId: "alice" });
  const replaceEcho = create_echo_aggregate_client_internal({ transport: test_echo_transport(replaceWire.client),
    logicalMapId: replaceServer.logicalMapId,
    initializers: local_initializers({ preferences: { json: { value: "local" } } }) });
  await replaceEcho.connect();
  const replaceMap = replaceEcho.map;
  assert.ok(replaceMap);
  const retainedA = replaceMap.data.must("A");
  const retiredB = replaceMap.data.must("B");
  const retainedLocal = replaceMap.data.must("preferences");
  const replaceRev = replaceMap.rev;
  const replaceSession = replaceEcho.session.sessionId;
  assert.ok(replaceSession);
  replaceEcho.disconnect();
  detachReplace();
  await replaceServer.sessions.updateProjection(replaceSession, { libraries: ["A", "C"] },
    { principalId: "alice" });
  detachReplace = bind_locus_websocket(replaceServer, replaceWire.server, { principalId: "alice" });
  assert.equal((await replaceEcho.connect()).outcome, "reconcile");
  assert.equal(replaceEcho.map, replaceMap);
  assert.equal(replaceMap.rev, replaceRev + 1);
  assert.equal(replaceMap.data.must("A"), retainedA);
  assert.equal(replaceMap.data.must("preferences"), retainedLocal);
  assert.throws(() => replaceMap.data.must("B"), /Unknown/);
  if (!("snap" in retiredB)) throw new Error("Expected the retired data Library.");
  assert.throws(() => retiredB.snap(["value"]), /authority|map/i);
  const projectedC = replaceMap.data.must("C");
  if (!("snap" in projectedC)) throw new Error("Expected projected C data Library.");
  assert.equal(projectedC.snap(["value"]), 3);
  assert.equal(replaceEcho.lastAppliedRev, replaceServer.rev);
  replaceEcho.dispose();
  detachReplace();
  replaceServer.dispose();
  process.stdout.write("ok - fallback replaces authority projection A,B with A,C atomically\n");

  const boundedAuthority = hsonLiveMap.create({ retained: { json: { payload: "r".repeat(4096) } },
    revoked: { json: { value: 1 } } });
  const boundedServer = create_locus_hosted_aggregate_authority_internal({ map: boundedAuthority,
    libraries: [{ name: "retained", ownership: "shared" },
      { name: "revoked", ownership: "shared" }],
    defaultProjection: { libraries: ["retained", "revoked"] },
    authorizeProjection: ({ requested }) => ({ libraries: requested.libraries }),
    maxWireBytes: 2048,
  });
  const boundedWire = pair();
  let detachBounded = bind_locus_websocket(boundedServer, boundedWire.server);
  const boundedEcho = create_echo_aggregate_client_internal({ transport: test_echo_transport(boundedWire.client),
    logicalMapId: boundedServer.logicalMapId });
  await boundedEcho.connect();
  const boundedMap = boundedEcho.map;
  assert.ok(boundedMap);
  const retainedLarge = boundedMap.data.must("retained");
  const boundedSession = boundedEcho.session.sessionId;
  assert.ok(boundedSession);
  await boundedServer.sessions.updateProjection(boundedSession, { libraries: ["retained"] });
  boundedEcho.disconnect(); detachBounded();
  detachBounded = bind_locus_websocket(boundedServer, boundedWire.server);
  await boundedEcho.connect();
  assert.equal(boundedMap.data.must("retained"), retainedLarge);
  assert.throws(() => boundedMap.data.must("revoked"), /Unknown/);
  assert.equal(boundedEcho.diagnostics().status, "live");
  boundedEcho.dispose();
  detachBounded();
  boundedServer.dispose();
  process.stdout.write("ok - contraction reconciliation uses the snapshot bound for retained large roots\n");
});
