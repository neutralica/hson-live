// Isolated loopback controls. Start via the same private deployment launcher used in a release.
import assert from "node:assert/strict";
import { mkdtemp, writeFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { test } from "node:test";
import { createHash } from "node:crypto";
import { load_installed_hosted_generation } from "../dist/api/livehost/node/livehost.node-hosted-generation.js";
import { encode_hosted_release, start_node_hosted_release } from "../dist/api/livehost/node/livehost.node-hosted-release.js";
import { withChrome } from "../scripts/pilot/chrome.mjs";

const securitySource = 'export const security = {origin:()=>({ok:true}),authenticate:()=>({ok:true,value:{anonymous:true}}),authorize:()=>({ok:true})};\n';
const digest = value => createHash("sha256").update(value).digest("hex");

await test("reviewed hosted release binds policy, receiver and application before listening", { timeout: 45000 }, async () => {
  const generation = load_installed_hosted_generation();
  const directory = await mkdtemp(join(process.cwd(), ".c08-test-"));
  const entry = securitySource + `import { Hson, hsonLiveHost, hsonLiveMap } from "hson-live";
const custom = Hson.schema.fromHson('<schema "hson:schema" type "document" tag "html" attrs <props <data-example <optional <exact "PRIVATE_RULE_CONTROL">>>>>');
const visible = marker => ({document: '<main' + marker + ' "Visible"/>', access: "shared"});
const auth = ({requested}) => requested;
const part = Hson.document\`<main hson:part data-p14-ignition="authored" <button type="button" event:captured "Visible"/>/>\`;
const event = Hson.event\`<hson:event on:click str:argument_value="TEST_CAPTURE_SENTINEL" {host:TEST_PRIVATE_ACTION(<'value' ^{argument_value}>)}>\`;
const defaultLoc = hsonLiveMap.locus.create({
  page: { document: '<hson-part lib:at=ui/main/>', access: "shared" },
  ui: { parts: { main: { document: part, events: {captured:event} } } },
  specialized: {...visible(""), schema:custom},
  privateUnused: {...visible(""), schema:custom, access:"private"}
}, {authorizeProjection: auth});
export const application = hsonLiveHost.create({name:"release-witness",dispose:()=>defaultLoc.dispose()});
application.bind(defaultLoc);
application.GET("/", defaultLoc.doc.must("page"));
application.GET("/custom", defaultLoc.doc.must("specialized"));
application.GET("/ordinary", defaultLoc.doc.must("page"));
application.POST("/test-change", async () => {
  await defaultLoc.stage(s=>s.doc.must("page").at([]).asElement().attrs.set("lang","en"));
  return new Response(null,{status:204});
});
`;
  const imports = [];
  function module(name, source, application, paths) {
    const entry = digest(source);
    return { name: application, entry: name, digest: entry,
      routes: paths.map(([path, document]) => {
        const evidence = JSON.stringify({
          format: 1, receiver: generation.id, application: entry, path, document, events: "withheld",
          ordinaryCpuMsPerSecond: 2, economicalCpuMsPerSecond: 1, cpuBudgetMsPerSecond: 2,
        });
        const evidenceId = digest(evidence);
        imports.push(writeFile(join(directory, evidenceId + ".json"), evidence));
        return { path, document, events: "withheld", evidence: evidenceId };
      }) };
  }
  const main = module("main.mjs", entry, "release-witness", [["/", "page"], ["/custom", "specialized"]]);
  // Keep the two authorities independent and preserve normal source outside the fixture directory.
  const longSource = securitySource + `import { hsonLiveHost, hsonLiveMap } from "hson-live";
const long = hsonLiveMap.locus.create({page:{access:"shared",document:'<main "Visible"/>'}}, {logicalMapId:"x".repeat(2049),authorizeProjection:({requested})=>({libraries:requested.libraries})});
export const application = hsonLiveHost.create({name:"long",dispose:()=>long.dispose()});
application.bind(long);
application.GET("/long", long.doc.must("page"));`;
  const longApp = module("long.mjs", longSource, "long", [["/long", "page"]]);
  const plan = join(directory, "release.json");
  const source = encode_hosted_release(generation.id, [main, longApp]);
  assert.equal(source, encode_hosted_release(generation.id, [{ ...main, routes: [...main.routes].reverse() }, longApp].reverse()));
  let host;
  try {
    await Promise.all([...imports, writeFile(join(directory, "main.mjs"), entry), writeFile(join(directory, "long.mjs"), longSource)]);
    const wrongReceiver = encode_hosted_release("0".repeat(64), [main, longApp]);
    await writeFile(plan, wrongReceiver);
    await assert.rejects(start_node_hosted_release(plan, digest(source), { port: 0 }), /reviewed identity/);
    await assert.rejects(start_node_hosted_release(plan, digest(wrongReceiver), { port: 0 }), /does not match/);
    await writeFile(plan, source);
    await writeFile(join(directory, "main.mjs"), entry + "\n");
    await assert.rejects(start_node_hosted_release(plan, digest(source), { port: 0 }), /entry differs/);
    await writeFile(join(directory, "main.mjs"), entry);
    const events = [];
    host = await start_node_hosted_release(plan, digest(source), { port: 0, log: event => events.push(event.code) });

    await assert.rejects(start_node_hosted_release(plan, digest(source), { port: 0 }), /fresh application modules/);

    function ignition(html) {
      const match = html.match(/<script type="module" src="([^"]+)" data-hson-ignition="([^"]+)"/);
      assert.ok(match);
      return { path: match[1], record: JSON.parse(Buffer.from(match[2], "base64url")) };
    }
    const responses = await Promise.all(["/", "/custom", "/ordinary", "/long"].map(async path => {
      const response = await fetch(host.httpUrl + path);
      assert.equal(response.status, 200);
      return ignition(await response.text());
    }));
    assert.deepEqual(responses.map(({record})=>record.mode??"ordinary"), ["canonical", "ordinary", "ordinary", "ordinary"]);
    assert.equal(responses[0].record.grant.disclose, false);
    const cut = JSON.parse(responses[0].record.cut);
    assert.equal(cut[3][1], 0);
    assert.deepEqual(cut[6], []);
    assert.doesNotMatch(responses[0].record.cut, /TEST_CAPTURE_SENTINEL|TEST_PRIVATE_ACTION/);
    const script = await (await fetch(host.httpUrl + responses[0].path)).text();
    assert.equal("bootstrap-" + digest(script) + ".js", generation.economical.filename);
    assert.doesNotMatch(script, /PRIVATE_RULE_CONTROL|privateUnused/);
    const crossMount = responses[2].path.replace(generation.ordinary.filename, generation.economical.filename);
    assert.equal((await fetch(host.httpUrl + crossMount)).status, 404);
    assert.ok(events.includes("LIVEHOST_DELIVERY_ORDINARY_SCHEMA"));
    assert.ok(events.includes("LIVEHOST_DELIVERY_ORDINARY_ENVELOPE"));
    assert.ok(events.includes("LIVEHOST_DELIVERY_ECONOMICAL"));

    await withChrome(async ({ command, until }) => {
      await command("Page.enable");
      await command("Page.navigate", { url: host.httpUrl + "/" });
      await until('globalThis.__p14?.phase === "ready" && document.querySelector("main").getAttribute("data-p14-ignition")==="authored"', "authored marker remains live");
      assert.equal((await fetch(host.httpUrl + "/test-change", { method: "POST" })).status, 204);
      await until('document.documentElement.lang==="en"', "qualified successor");
    });
  } finally {
    try { await host?.dispose(); }
    finally { await rm(directory, { recursive: true, force: true }); }
  }
});

await test("matched hosted receivers deliver native focus, storage, CSS, click and custom Events", { timeout: 45000 }, async () => {
  const generation = load_installed_hosted_generation();
  const directory = await mkdtemp(join(process.cwd(), ".event-release-test-"));
  const entrySource = securitySource + `import { hsonLiveHost, hsonLiveMap } from "hson-live";
const locus = hsonLiveMap.locus.create({
  page: { document: '<main <button id="point" "Point"/>/>', access: "shared", events: {
    css: ${JSON.stringify(`<hson:event on:animation:end str:argument_label=^{animation.name} {host:NOTE(<'label' ^{argument_label}>)}>`)},
    focus: ${JSON.stringify(`<hson:event on:focus:gain capture str:argument_id=^{focus.target.id} bool:argument_trusted=^{focus.isTrusted} {host:NOTE(<'id' ^{argument_id} 'trusted' ^{argument_trusted}>)}>`)},
    storage: ${JSON.stringify(`<hson:event on:storage data:argument_value=^{storage.newValue} {host:NOTE(<'value' ^{argument_value}>)}>`)},
    click: ${JSON.stringify(`<hson:event on:click num:argument_x=^{click.clientX} str:argument_node=^{click.composedPath.0.id} {host:NOTE(<'x' ^{argument_x} 'node' ^{argument_node}>)}>`)},
    custom: ${JSON.stringify(`<hson:event on="Deck:Ready" once obj:row=^{event.detail.rows.0} str:argument_id=^{row.id} {host:NOTE(<'id' ^{argument_id}>)}>`)},
  } },
}, { authorizeProjection: ({ requested }) => requested });
const samples = [];
export const application = hsonLiveHost.create({ name: "event-release-witness", dispose: () => locus.dispose(),
  actions: { NOTE: { target: "host", authority: "locus", authorize: () => true, handler(context, args) { samples.push(args?.materialize() ?? null); } } },
});
application.bind(locus);
application.GET("/closed", locus.doc.must("page"));
application.GET("/ordinary", locus.doc.must("page"));
application.GET("/samples", () => Response.json(samples));
let turn = 0;
application.POST("/barrier", async () => {
  await locus.stage(stage => stage.doc.must("page").at([]).asElement().attrs.set("data-witness", String(++turn)));
  return new Response(null, { status: 204 });
});
`;
  const entry = digest(entrySource), document = "page", path = "/closed";
  const evidence = JSON.stringify({
    format: 1, receiver: generation.id, application: entry, path, document, events: "authorized",
    ordinaryCpuMsPerSecond: 2, economicalCpuMsPerSecond: 1, cpuBudgetMsPerSecond: 2,
  });
  const evidenceId = digest(evidence);
  const plan = join(directory, "release.json");
  const source = encode_hosted_release(generation.id, [{
    name: "event-release-witness", entry: "event.mjs", digest: entry,
    routes: [{ path, document, events: "authorized", evidence: evidenceId }],
  }]);
  let host;
  try {
    await Promise.all([writeFile(join(directory, "event.mjs"), entrySource),
      writeFile(join(directory, evidenceId + ".json"), evidence), writeFile(plan, source)]);
    host = await start_node_hosted_release(plan, digest(source), { port: 0, host: "127.0.0.1" });
    const base = host.httpUrl;
    await withChrome(async ({ command, evaluate, until }) => {
      for (const [route, receiver, turn] of [["/ordinary", generation.ordinary, 1], ["/closed", generation.economical, 2]]) {
        const html = await fetch(base + route).then(r => r.text());
        assert.ok(html.includes(receiver.filename), "wrong receiver asset for " + route);
        await command("Page.navigate", { url: base + route });
        await command("Emulation.setFocusEmulationEnabled", { enabled: true });
        await until(`location.pathname === ${JSON.stringify(route)} && document.readyState === "complete" && !document.querySelector("[data-hson-ignition]")`, "ignition completes");
        assert.equal((await fetch(base + "/barrier", { method: "POST" })).status, 204);
        await until(`document.documentElement.dataset.witness === "${turn}"`, "active receiver follows publication");
        await evaluate(`(() => {
          const b = document.getElementById("point");
          b.blur();
          b.focus();
          window.dispatchEvent(new StorageEvent("storage", { key: "test", oldValue: "old", newValue: null }));
          b.dispatchEvent(new AnimationEvent("animationend", { bubbles: true, animationName: "CaseCSS" }));
          b.dispatchEvent(new PointerEvent("click", { bubbles: true, clientX: 42 }));
          b.dispatchEvent(new CustomEvent("deck:ready", { bubbles: true }));
          b.dispatchEvent(new CustomEvent("Deck:Ready", { bubbles: true, detail: { rows: [{ id: "first", secret: "withheld" }] } }));
          b.dispatchEvent(new CustomEvent("Deck:Ready", { bubbles: true, detail: { rows: [{ id: "second" }] } }));
        })()`);
        await until(`fetch("/samples").then(r => r.json()).then(samples => samples.length === ${turn * 5})`, "five exact host packets");
        assert.deepEqual((await fetch(base + "/samples").then(r => r.json())).slice(-5), [
          { id: "point", trusted: true }, { value: null }, { label: "CaseCSS" }, { x: 42, node: "point" }, { id: "first" },
        ]);
      }
    });
  } finally {
    try { await host?.dispose(); }
    finally { await rm(directory, { recursive: true, force: true }); }
  }
});
