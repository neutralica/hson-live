import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { fileURLToPath, pathToFileURL } from "node:url";
import { resolve } from "node:path";

const root = resolve(process.argv[2]);
const fromArm = path => import(pathToFileURL(resolve(root, path)).href);
const {Hson, hsonLiveMap, hsonLiveHost} = await fromArm("dist/index.js");
const {provision_local_app_browser_actions} = await fromArm("scripts/local-app-browser-actions.mjs");
const {start_node_application_host} = await fromArm("dist/api/livehost/node/livehost.node-application-host.js");
const {withChrome} = await fromArm("scripts/pilot/chrome.mjs");

const meter = Hson.part`<output hson:part id="meter"
  event:track={<hson:event on:pointer:move :x:num=^{pointer.clientX}>}
  "?{track «x» OR 0}"/>`;
const locus = hsonLiveMap.locus.create({
  ui: {parts: {meter}},
  packet: {access: "shared", document: '<main <hson-part at=ui/meter/>/>'},
}, {authorizeProjection: ({requested}) => ({
  libraries: requested.libraries, systemFeatures: requested.systemFeatures, eventInformation: true,
})});
const application = hsonLiveHost.create({name: "arch01-information-packet", dispose: () => locus.dispose()});
application.bind(locus);
application.GET("/packet-pointer", locus.doc.must("packet"));
const options = {port: 0, host: "127.0.0.1", applications: [application]};
let host;
try {
  await provision_local_app_browser_actions(options, fileURLToPath(import.meta.url), root);
  host = await start_node_application_host(options);
  const page = new URL("packet-pointer", host.httpUrl);
  const html = await (await fetch(page)).text();
  const path = html.match(/<script type="module" src="([^"]+)" data-hson-ignition=/)[1];
  const response = await fetch(new URL(path, page));
  assert.equal(response.status, 200);
  const bytes = Buffer.from(await response.arrayBuffer());
  const sha256 = createHash("sha256").update(bytes).digest("hex");
  await withChrome(async ({command, evaluate, until}) => {
    await command("Page.navigate", {url: page.href});
    await until('globalThis.__p14?.phase === "ready"', "packet-only ready");
    const rendered = () => evaluate('document.getElementById("meter").textContent');
    assert.equal(await rendered(), "0");
    await evaluate('globalThis.packetPeer = document.getElementById("meter").firstChild');
    for (const x of [27, 37]) {
      await evaluate(`document.getElementById("meter").dispatchEvent(new PointerEvent("pointermove", {clientX: ${x}}))`);
      await until(`document.getElementById("meter").textContent === "${x}"`, "informational packet installed");
    }
    assert.equal(await evaluate('packetPeer === document.getElementById("meter").firstChild'), true);
    assert.equal(await evaluate("__p14.metrics.registeredEvents"), 1);
    assert.equal(await evaluate("__p14.errors.length"), 0);
    console.log(JSON.stringify({status: "passed", sha256, raw: bytes.length, answers: [0, 27, 37], retainedText: true}));
  });
} finally {
  await host?.dispose();
  await application.dispose();
}
