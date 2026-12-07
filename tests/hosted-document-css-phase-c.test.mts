import { document_authoring } from "../src/api/livemap/livemap.document.authoring.ts";
import { create_locus_fixture, authority_definitions_from_catalog_fixture, authority_definitions_from_map_fixture, authority_definition_from_fixture_options } from "./helpers/locus-definition-fixture.mts";
import { test_echo_transport } from "./helpers/echo-websocket-transport.mts";
import { bind_locus_websocket } from "../src/api/locus/locus.websocket.ts";
import { client_projection_map } from "./helpers/client-projection.mts";
import assert from "node:assert/strict";
import { hsonLiveMap, type LocusWebSocketLike } from "../src/index.ts";
import { create_echo_aggregate_client_internal } from "../src/api/echo/echo.aggregate-replica.ts";
import { local_initializers } from "./helpers/client-projection.mts";
import { create_locus_hosted_aggregate_authority_internal } from "../src/api/locus/locus.aggregate.authority.ts";
import { opaque_document_stylesheet } from "../src/internal/css/opaque-stylesheet.ts";
import { test } from "node:test";

await test("Hosted document CSS projection and revocation through continuation", async () => {
  function pair() {
    const serverListeners = new Set<(raw: string) => void>();
    const clientListeners = new Set<(raw: string) => void>();
    const sent: string[] = [];
    const client: LocusWebSocketLike = {
      send(raw) { for (const listener of [...serverListeners]) listener(raw); }, close() {},
      onMessage(listener) { clientListeners.add(listener); return () => { clientListeners.delete(listener); }; },
      onClose() { return () => {}; },
    };
    const server: LocusWebSocketLike = {
      send(raw) { sent.push(raw); for (const listener of [...clientListeners]) listener(raw); }, close() {},
      onMessage(listener) { serverListeners.add(listener); return () => { serverListeners.delete(listener); }; },
      onClose() { return () => {}; },
    };
    return { client, server, sent, deliver(raw: string) { for (const listener of [...clientListeners]) listener(raw); } };
  }

  const map = hsonLiveMap.create({
    page: { document: '<html <head/> <body <p "Hello"/>/>/>' },
    privatePage: { document: '<html <head/> <body/>/>' },
    ungrantedPage: { document: '<html <head/> <body/>/>' },
  });
  const page = map.doc.must("page"), privatePage = map.doc.must("privatePage"), ungranted = map.doc.must("ungrantedPage");
  if (page.mode !== "document" || privatePage.mode !== "document" || ungranted.mode !== "document") throw new Error("Expected documents.");
  const fidelitySource = String.raw`p { color: rgb(1, 2, 3) !important; }
  @layer { .layer { CoLoR: red !important; } .layer { c\6f lor: blue !important; } }
  @media screen { @layer { #t\ { font-family: foo\ ; } } }
  @layer { @media screen { .escaped-newline { --x:"review\
word"; font-family:var(--x); } } }
  @keyframes fidelity { 0% { opacity: .2; } from { opacity: .8; } }`;
  page.css.stylesheet(fidelitySource);
  const fidelityRecord = map.capture().libraries.find(entry => entry.name === "page")?.css;
  assert.ok(fidelityRecord);
  assert.deepEqual(fidelityRecord,opaque_document_stylesheet(fidelitySource));
  privatePage.css.stylesheet(`.PRIVATE_CSS_SENTINEL { color: red; --blob: ${"x".repeat(25_000)}; }`);
  ungranted.css.stylesheet(".UNGRANTED_CSS_SENTINEL { color: blue; }");
  const locus = create_locus_fixture({ ...authority_definitions_from_map_fixture(map, [
      { name: "page", ownership: "shared" },
      { name: "privatePage", ownership: "private" },
      { name: "ungrantedPage", ownership: "shared" },
    ]), defaultProjection: { libraries: ["page"] }, authorizeProjection: ({ requested }) => ({ libraries: requested.libraries, writableDocuments: ["page"] }) });
  const managedPage = locus.doc.must("page");
  if (managedPage.mode !== "document") throw new Error("Expected managed document.");
  const wire = pair();
  let detach = bind_locus_websocket(locus, wire.server, { principalId: "alice" });
  const echo = create_echo_aggregate_client_internal({ transport: test_echo_transport(wire.client), logicalMapId: locus.logicalMapId,
    localAuthoring: document_authoring,
    initializers: local_initializers({ localPage: { document: '<html <head/> <body/>/>' } }) });
  await echo.connect();
  const client = echo.map;
  if (client === undefined) throw new Error("Missing client map.");
  const clientPage = client.doc.must("page"), localPage = client.doc.must("localPage");
  if (clientPage.mode !== "document" || localPage.mode !== "document") throw new Error("Expected client documents.");
  const initial = clientPage.css.snapshot();
  assert.match(initial, /rgb\(1, 2, 3\)/);
  assert.deepEqual(client.capture().libraries.find(entry => entry.name === "page")?.css, fidelityRecord);
  const noopRev = locus.rev;
  await locus.stage(draft => { const selected=draft.doc.must("page"); if ("graph" in selected) selected.css({domain:"css",kind:"replace",stylesheet:opaque_document_stylesheet(fidelitySource)}); });
  assert.equal(locus.rev, noopRev);
  assert.deepEqual(client.capture().libraries.find(entry => entry.name === "page")?.css, fidelityRecord);
  assert.throws(() => clientPage.css.clearAll(), /hosted|managed|projection|authority/i);
  assert.equal(typeof managedPage.css.clearAll, "function", "Governed CSS authoring is exposed through authority submission");
  localPage.css.stylesheet("body { color: green; }");
  const localCss = localPage.css.snapshot();
  const localRev = client.rev;
  const sessionId = echo.session.sessionId;
  if (sessionId === undefined) throw new Error("Missing Echo session.");
  const cut = locus.session.get(sessionId)!.now({ html: "page" });
  assert.match(cut.html, /rgb\(1, 2, 3\)/);
  assert.deepEqual(cut.libs.libraries.find((entry) => entry.name === "page")?.css, map.capture().libraries.find((entry) => entry.name === "page")?.css);
  assert.throws(() => client_projection_map({ authority: cut.libs,
    local: { page: { document: '<html <head/> <body/>/>' } } }), /collid|duplicat|conflict/i);
  for (const raw of [...wire.sent, JSON.stringify(cut)]) {
    assert.equal(raw.includes("PRIVATE_CSS_SENTINEL"), false);
    assert.equal(raw.includes("UNGRANTED_CSS_SENTINEL"), false);
  }
  assert.ok(wire.sent.every((raw) => raw.length < 10_000), "Private CSS must not inflate the projected bootstrap.");
  const rejectedBefore=locus.rev, rejectedRecord=client.capture();
  let rejectedCodeInvocations=0;
  for (const entries of [Array(1), Object.defineProperty([], "0", {get(){rejectedCodeInvocations++;throw Error("must not execute");},enumerable:true}), Object.assign([], {map(){rejectedCodeInvocations++;throw Error("must not execute map");}})]) {
    const malformed={rules:[],properties:[],keyframes:[],order:[{kind:"group",header:"@layer",entries}]};
    await assert.rejects(()=>locus.stage(draft=>{const selected=draft.doc.must("page");if("graph" in selected) selected.css({domain:"css",kind:"replace",stylesheet:malformed as unknown as NonNullable<typeof fidelityRecord>});}));
    assert.equal(locus.rev,rejectedBefore);
    assert.deepEqual(client.capture(),rejectedRecord);
  }
  const rejectedWireCount=wire.sent.length;
  for(const operations of [Array(1),[, {domain:"css",kind:"clear-all"}], Object.defineProperty([],"0",{get(){rejectedCodeInvocations++;throw Error("executed batch getter")},enumerable:true}), Object.assign([{domain:"css",kind:"clear-all"}],{map(){rejectedCodeInvocations++;return []}})]) {
    await assert.rejects(()=>locus.stage(draft=>{const selected=draft.doc.must("page");if("graph" in selected) selected.css({domain:"css",kind:"batch",operations} as never);}));
    assert.equal(locus.rev,rejectedBefore);assert.deepEqual(client.capture(),rejectedRecord);assert.equal(wire.sent.length,rejectedWireCount);
  }
  const retainedRule={ruleKey:"absent",selector:".absent",scopes:[],declarations:[["color","red"]] as const};
  await locus.stage(draft=>{const selected=draft.doc.must("page");if("graph" in selected) selected.css({domain:"css",kind:"batch",operations:[{domain:"css",kind:"rule",ruleKey:retainedRule.ruleKey,scopes:retainedRule.scopes,}]});});
  assert.equal(locus.rev,rejectedBefore);assert.deepEqual(client.capture(),rejectedRecord);assert.equal(wire.sent.length,rejectedWireCount);
  const batchRule=(color:string)=>({domain:"css" as const,kind:"rule" as const,ruleKey:"batch-proof",scopes:[],rule:{ruleKey:"batch-proof",selector:".batch-proof",scopes:[],declarations:[["color",color] as const]}});
  await locus.stage(draft=>{const selected=draft.doc.must("page");if("graph" in selected) selected.css({domain:"css",kind:"batch",operations:[batchRule("red"),batchRule("blue")]});});
  assert.equal(locus.rev,rejectedBefore+1);assert.equal(client.rev,localRev+1);
  assert.equal(wire.sent.length,rejectedWireCount+1);
  assert.match(wire.sent.at(-1) ?? "",/hson-document-css-op/);
  for(const snapshot of [locus.session.get(sessionId)!.now({html:"page"}).libs,client.capture()]) {
    assert.deepEqual(snapshot.libraries.find(entry=>entry.name==="page")?.css?.entries.filter(entry => entry.kind === "rule").find(rule=>rule.ruleKey==="batch-proof")?.declarations,[["color","blue"]]);
  }
  assert.equal(rejectedCodeInvocations,0);
  const append = (css: string, existing: readonly string[] = []) => ({ domain: "css" as const, kind: "append" as const,
    stylesheet: opaque_document_stylesheet(css) });
  await locus.stage((draft) => { const selected = draft.doc.must("page"); if ("graph" in selected) selected.css(append("@media screen { p { background: navy; } }", page.css.list())); });
  assert.match(clientPage.css.snapshot(), /background: navy/);
  assert.equal(client.rev, localRev + 2);
  assert.deepEqual(client.capture().libraries.find(entry => entry.name === "page")?.css, locus.session.get(sessionId)!.now({html:"page"}).libs.libraries.find(entry => entry.name === "page")?.css);
  const live = wire.sent.at(-1) ?? "";
  assert.match(live, /hson-document-css-op/);
  assert.equal(live.includes("PRIVATE_CSS_SENTINEL"), false);
  assert.equal(live.includes("UNGRANTED_CSS_SENTINEL"), false);
  const beforeHidden = wire.sent.length;
  const localRevBeforeHidden = client.rev;
  await locus.stage((draft) => { const selected = draft.doc.must("privatePage"); if ("graph" in selected) selected.css(append(".PRIVATE_LIVE_CSS_SENTINEL { color: black; }", privatePage.css.list())); });
  await locus.stage((draft) => { const selected = draft.doc.must("ungrantedPage"); if ("graph" in selected) selected.css(append(".UNGRANTED_LIVE_CSS_SENTINEL { color: yellow; }", ungranted.css.list())); });
  for (const raw of wire.sent.slice(beforeHidden)) {
    assert.equal(raw.includes("PRIVATE_LIVE_CSS_SENTINEL"), false);
    assert.equal(raw.includes("UNGRANTED_LIVE_CSS_SENTINEL"), false);
  }
  assert.equal(clientPage.css.snapshot().includes("PRIVATE_LIVE_CSS_SENTINEL"), false);
  assert.equal(client.rev, localRevBeforeHidden);
  assert.equal(echo.lastAppliedRev, locus.rev);
  const authored = await echo.action("document.css", { library: "page",
    operation: { domain: "css", kind: "property", name: "--phase",
      definition: { name: "--phase", syn: "<number>", inh: false, init: "0" } } });
  assert.equal(authored.type, "ack");
  assert.match(clientPage.css.snapshot(), /@property --phase/);
  const forbidden = await echo.action("document.css", { library: "ungrantedPage",
    operation: { domain: "css", kind: "clear-all" } });
  assert.equal(forbidden.type, "error");
  if (forbidden.type === "error") assert.equal(forbidden.error.code, "LOCUS_ACTION_FORBIDDEN");
  assert.match(ungranted.css.snapshot(), /UNGRANTED_CSS_SENTINEL/);
  echo.disconnect(); detach();
  await locus.stage((draft) => { const selected = draft.doc.must("page"); if ("graph" in selected) selected.css(append("@keyframes pulse { from { opacity: 0; } to { opacity: 1; } }", page.css.list())); });
  detach = bind_locus_websocket(locus, wire.server, { principalId: "alice" });
  const recovered = await echo.connect();
  assert.equal(recovered.outcome, "reconcile");
  assert.match(clientPage.css.snapshot(), /@keyframes pulse/);
  assert.equal(localPage.css.snapshot(), localCss);
  echo.disconnect(); detach();
  await locus.session.get(sessionId)!.update({ libraries: ["page", "ungrantedPage"] }, { principalId: "alice" });
  detach = bind_locus_websocket(locus, wire.server, { principalId: "alice" });
  assert.ok(["current", "reconcile"].includes((await echo.connect()).outcome));
  const expanded = client.doc.must("ungrantedPage");
  if (expanded.mode !== "document") throw new Error("Expected expanded document.");
  assert.match(expanded.css.snapshot(), /UNGRANTED_CSS_SENTINEL/);
  assert.match(expanded.css.snapshot(), /UNGRANTED_LIVE_CSS_SENTINEL/);
  echo.disconnect(); detach();
  await locus.session.get(sessionId)!.update({ libraries: ["ungrantedPage"] }, { principalId: "alice" });
  detach = bind_locus_websocket(locus, wire.server, { principalId: "alice" });
  assert.ok(["current", "reconcile"].includes((await echo.connect()).outcome));
  assert.throws(() => client.doc.must("page"), /Unknown/);
  assert.throws(() => clientPage.css.snapshot());
  wire.deliver(live);
  assert.throws(() => client.doc.must("page"), /Unknown/);
  assert.equal(localPage.css.snapshot(), localCss);
  assert.throws(() => locus.session.get(sessionId)!.now({ html: "page" }), /unavailable/);
  echo.disconnect(); detach();
  await locus.session.get(sessionId)!.update({ libraries: ["page", "ungrantedPage"] }, { principalId: "alice" });
  detach = bind_locus_websocket(locus, wire.server, { principalId: "alice" });
  assert.ok(["current", "reconcile"].includes((await echo.connect()).outcome));
  const regranted = client.doc.must("page");
  if (regranted.mode !== "document") throw new Error("Expected regranted document.");
  assert.notEqual(regranted, clientPage);
  assert.match(regranted.css.snapshot(), /@keyframes pulse/);
  assert.throws(() => clientPage.css.snapshot());
  echo.dispose(); detach(); locus.dispose();

  const definitions = { page: { document: '<html <head/> <body/>/>' } } as const;
  const source = hsonLiveMap.locus.create(definitions);
  await source.doc.must("page").css.stylesheet("body { color: purple; } @layer { .x { color: red !important; } .x { color: blue !important; } }");
  await source.stage(w => w.doc.must("page").css(append("body { background: teal; }", source.doc.must("page").css.list())));
  const saved = source.cut();
  source.dispose();
  const restored = hsonLiveMap.locus.create(definitions, { restore: saved });
  assert.match(restored.doc.must("page").css.snapshot(), /color: purple/);
  assert.match(restored.doc.must("page").css.snapshot(), /background: teal/);
  assert.deepEqual(restored.cut().libs.libraries, saved.libs.libraries);
  restored.dispose();

  const fallbackMap = hsonLiveMap.create({
    page: { document: '<html <head/> <body/>/>' },
    hidden: { document: '<html <head/> <body/>/>' },
  });
  const fallbackPage = fallbackMap.doc.must("page"), fallbackHidden = fallbackMap.doc.must("hidden");
  if (fallbackPage.mode !== "document" || fallbackHidden.mode !== "document") throw new Error("Expected fallback documents.");
  fallbackPage.css.stylesheet("body { color: olive; }");
  fallbackHidden.css.stylesheet(".HIDDEN_FALLBACK_CSS_SENTINEL { color: red; }");
  const fallbackHost = create_locus_hosted_aggregate_authority_internal({ map: fallbackMap,
    libraries: [{ name: "page", ownership: "shared" }, { name: "hidden", ownership: "private" }],
    defaultProjection: { libraries: ["page"] },
    authorizeProjection: () => ({ libraries: ["page"] }) });
  const fallbackWire = pair();
  let stopFallback = bind_locus_websocket(fallbackHost, fallbackWire.server);
  const fallbackEcho = create_echo_aggregate_client_internal({ transport: test_echo_transport(fallbackWire.client), logicalMapId: fallbackHost.logicalMapId,
    localAuthoring: document_authoring,
    initializers: local_initializers({ localPage: { document: '<html <head/> <body/>/>' } }) });
  await fallbackEcho.connect();
  const fallbackClient = fallbackEcho.map;
  if (fallbackClient === undefined) throw new Error("Missing fallback client.");
  const fallbackLocal = fallbackClient.doc.must("localPage");
  if (fallbackLocal.mode !== "document") throw new Error("Expected local fallback document.");
  fallbackLocal.css.stylesheet("body { color: cyan; }");
  const fallbackLocalCss = fallbackLocal.css.snapshot();
  fallbackEcho.disconnect(); stopFallback();
  await fallbackHost.stage((draft) => { const selected = draft.doc.must("page"); if ("graph" in selected) selected.css(append("@media screen { body { background: coral; } }", fallbackPage.css.list())); });
  await fallbackHost.stage((draft) => { const selected = draft.doc.must("hidden"); if ("graph" in selected) selected.css(append(".HIDDEN_FALLBACK_TAIL_SENTINEL { color: blue; }", fallbackHidden.css.list())); });
  stopFallback = bind_locus_websocket(fallbackHost, fallbackWire.server);
  assert.equal((await fallbackEcho.connect()).outcome, "reconcile");
  const fallbackProjected = fallbackClient.doc.must("page");
  if (fallbackProjected.mode !== "document") throw new Error("Expected fallback projected document.");
  assert.match(fallbackProjected.css.snapshot(), /background: coral/);
  assert.equal(fallbackLocal.css.snapshot(), fallbackLocalCss);
  for (const raw of fallbackWire.sent) {
    assert.equal(raw.includes("HIDDEN_FALLBACK_CSS_SENTINEL"), false);
    assert.equal(raw.includes("HIDDEN_FALLBACK_TAIL_SENTINEL"), false);
  }
  fallbackEcho.dispose(); stopFallback(); fallbackHost.dispose();

  const restartInput = () => hsonLiveMap.create({ page: { document: '<html <head/> <body/>/>' } });
  const restartMap = restartInput();
  const restartPage = restartMap.doc.must("page");
  if (restartPage.mode !== "document") throw new Error("Expected restart document.");
  const restartOptions = {
    logicalMapId: "hosted-css-restart",
    libraries: [{ name: "page", ownership: "shared" as const }],
    defaultProjection: { libraries: ["page"] },
    authorizeProjection: () => ({ libraries: ["page"] }),
  };
  const firstAuthority = create_locus_fixture(authority_definition_from_fixture_options({ map: restartMap, ...restartOptions }));
  const managedRestartPage = firstAuthority.doc.must("page");
  if (managedRestartPage.mode !== "document") throw new Error("Expected managed restart document.");
  await firstAuthority.stage((draft) => { draft.doc.must("page").css(append("body { color: maroon; } @layer { .x { color: red !important; } .x { color: blue !important; } }")); });
  const restartWire = pair();
  let stopRestart = bind_locus_websocket(firstAuthority, restartWire.server);
  const restartEcho = create_echo_aggregate_client_internal({ transport: test_echo_transport(restartWire.client), logicalMapId: firstAuthority.logicalMapId,
    localAuthoring: document_authoring,
    initializers: local_initializers({ localPage: { document: '<html <head/> <body/>/>' } }) });
  await restartEcho.connect();
  const restartClient = restartEcho.map;
  if (restartClient === undefined) throw new Error("Missing restart client.");
  const restartLocal = restartClient.doc.must("localPage");
  if (restartLocal.mode !== "document") throw new Error("Expected restart local document.");
  restartLocal.css.stylesheet("body { color: lime; }");
  const restartLocalCss = restartLocal.css.snapshot();
  const restartGroupRecord = restartClient.capture().libraries.find(entry => entry.name === "page")?.css;
  assert.equal(restartGroupRecord?.entries[0]?.kind, "text");
  restartEcho.disconnect(); stopRestart();
  await firstAuthority.stage((draft) => { draft.doc.must("page").css(append("body { background: silver; }", managedRestartPage.css.list())); });
  const restartCut = firstAuthority.cut();
  restartEcho.dispose();
  firstAuthority.dispose();
  const restarted = hsonLiveMap.locus.create({ page: { document: "<html <head/> <body/>/>", access: "shared" } }, { logicalMapId: restartOptions.logicalMapId, defaultProjection: restartOptions.defaultProjection, authorizeProjection: restartOptions.authorizeProjection, restore: restartCut });
  stopRestart = bind_locus_websocket(restarted, restartWire.server);
  const resumedEcho = create_echo_aggregate_client_internal({ transport: test_echo_transport(restartWire.client), map: restartClient,
    logicalMapId: restarted.logicalMapId });
  assert.equal((await resumedEcho.connect()).outcome, "reconcile");
  assert.deepEqual(restartClient.capture().libraries.find(entry => entry.name === "page")?.css?.entries.slice(0,restartGroupRecord?.entries.length), restartGroupRecord?.entries);
  const restartedProjected = restartClient.doc.must("page");
  if (restartedProjected.mode !== "document") throw new Error("Expected restarted projected document.");
  assert.match(restartedProjected.css.snapshot(), /color: maroon/);
  assert.match(restartedProjected.css.snapshot(), /background: silver/);
  assert.equal(restartLocal.css.snapshot(), restartLocalCss);
  resumedEcho.dispose(); stopRestart(); restarted.dispose();

  // Construction and client-local initializers use the same occurrence-bearing record.
  const initialGroups = hsonLiveMap.locus.create({ "page": { document:'<html <head/> <body/>/>', stylesheet:fidelitySource, access: "shared" } }, { local: [{name:"local", initializer:{document:'<html <head/> <body/>/>'}, stylesheet:fidelitySource}], defaultProjection:{libraries:["page","local"]}, authorizeProjection:()=>({libraries:["page","local"]}) });
  const initialSession=await initialGroups.session.create({libraries:["page","local"]});
  const initialCut=initialSession.now({html:"page"});
  assert.deepEqual(initialCut.libs.libraries.find(entry=>entry.name==="page")?.css, fidelityRecord);
  assert.deepEqual(initialCut.local.find(entry=>entry.name==="local")?.css, fidelityRecord);
  assert.equal(initialGroups.rev, 0);
  initialGroups.dispose();

  console.log("Hosted document CSS Phase C acceptance passed.");
});
