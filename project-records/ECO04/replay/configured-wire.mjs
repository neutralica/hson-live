import assert from "node:assert/strict";
import {resolve} from "node:path";
import {pathToFileURL} from "node:url";

const arm = process.argv[2];
const load = file => import(pathToFileURL(resolve(arm, file)));
const {hsonLiveMap} = await load("dist/api/livemap/index.js");
const {hsonLiveHost} = await load("dist/api/livehost/index.js");
const {create_registry_locus_internal} = await load("dist/api/locus/locus.registry.js");
const {start_node_application_host} = await load("dist/api/livehost/node/index.js");
const {hosted_release_approval} = await load("dist/api/livehost/node/livehost.node-hosted-approval.js");
const {load_installed_hosted_generation} = await load("dist/api/livehost/node/livehost.node-hosted-generation.js");
const {withChrome} = await load("scripts/pilot/chrome.mjs");
const map = hsonLiveMap.create({page: {
  document: '<html <head/> <body <main <button id="fixed" "fixed"/> <p id="payload" "initial"/>/>/>/>',
  stylesheet: "button { animation: eco04-fade 3s linear infinite; } @keyframes eco04-fade { from { opacity: 0.6; } to { opacity: 1; } }",
}});
const liveLimit = 2048;
const {locus} = create_registry_locus_internal({map, libraries: [{name: "page", ownership: "shared"}],
  authorizeProjection: ({requested}) => requested}, {scopedDocuments: "auto", maxWireBytes: liveLimit});
const app = hsonLiveHost.create({name: "eco04-wire-limit"});
app.bind(locus);
app.GET("/bounded", locus.doc.must("page"));
const options = {applications: [app], host: "127.0.0.1", port: 0};
const installed = load_installed_hosted_generation();
hosted_release_approval.set(options, {installed, id: installed.id, approvals: new Map([[app,
  [{path: "/bounded", document: "page", events: "withheld", evidence: installed.id}]]])});
let host;
try {
  host = await start_node_application_host(options);
  const url = host.httpUrl + "/bounded";
  const served = await (await fetch(url)).text();
  const marker = served.match(/data-hson-ignition="([^"]+)"/);
  assert.ok(marker, "configured route emits closed ignition");
  const ignition = JSON.parse(Buffer.from(marker[1], "base64url").toString());
  assert.equal(ignition.liveRecordLimit, liveLimit);
  const setTitle = (index, title) =>
    locus.stage(stage => stage.doc.must("page").at([1, 0, index]).asElement().attrs.set("title", title));
  let result;
  const chrome = await withChrome(async ({command, evaluate, until}) => {
    await command("Page.enable");
    await command("Page.navigate", {url});
    await until('globalThis.__p14?.phase === "ready"', "bounded closed receiver ready");
    const before = await evaluate(`({metrics: __p14.metrics, revision: __p14.realizedRev})`);
    await evaluate('globalThis.fixedBefore = document.querySelector("#fixed")');
    await setTitle(1, "x".repeat(6000));
    const recoveryRev = locus.rev;
    await until(`__p14.phase === "ready" && __p14.realizedRev === ${recoveryRev}`, "snapshot realizes oversized successor", 15_000);
    const recovered = await evaluate(`({accepted: __p14.acceptedRev, realized: __p14.realizedRev, metrics: __p14.metrics,
      sameFixed: fixedBefore === document.querySelector("#fixed"), length: document.querySelector("#payload").title.length})`);
    assert.equal(recovered.length, 6000);
    assert.equal(recovered.accepted, recoveryRev);
    assert.ok(recovered.metrics.cuts > before.metrics.cuts);
    assert.equal(recovered.metrics.updates, before.metrics.updates, "over-limit operation was not accepted as live");
    await until('document.querySelector("#fixed").getAnimations()[0]?.startTime !== null && document.querySelector("#fixed").getAnimations().length === 1',
      "post-cut managed CSS animation started");
    await evaluate(`globalThis.fixedAfter = document.querySelector("#fixed");
      globalThis.animationBefore = fixedAfter.getAnimations()[0];
      globalThis.animationStart = animationBefore.startTime;
      globalThis.animationTime = animationBefore.currentTime;`);

    await setTitle(0, "continued");
    await until(`__p14.phase === "ready" && __p14.realizedRev === ${locus.rev}`, "first post-cut live successor");
    const live = await evaluate(`({accepted: __p14.acceptedRev, realized: __p14.realizedRev, metrics: __p14.metrics,
      sameFixed: fixedAfter === document.querySelector("#fixed"), title: document.querySelector("#fixed").title,
      animationContinued: fixedAfter.getAnimations()[0] === animationBefore && animationBefore.startTime === animationStart
        && animationBefore.currentTime >= animationTime})`);
    assert.equal(live.title, "continued");
    assert.equal(live.sameFixed, true);
    assert.equal(live.animationContinued, true);
    assert.equal(live.metrics.cuts, recovered.metrics.cuts);
    assert.equal(live.metrics.updates, recovered.metrics.updates + 1);
    result = {liveLimit, before, recovered, live};
  });
  console.log("ECO04_WIRE " + JSON.stringify({arm, browser: chrome.version, ...result}));
} finally {
  if (host) await host.dispose();
  await app.dispose();
  locus.dispose();
}
