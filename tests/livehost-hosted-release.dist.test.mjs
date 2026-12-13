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
const event = Hson.event\`<hson:event on:click value:str="TEST_CAPTURE_SENTINEL" {host:TEST_PRIVATE_ACTION}>\`;
const defaultLoc = hsonLiveMap.locus.create({
  page: { document: '<hson-part at="ui/main"/>', access: "shared" },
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
