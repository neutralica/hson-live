import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { join, relative } from "node:path";
import { test } from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import { brotliCompressSync, gzipSync } from "node:zlib";
import { build_hosted_bootstrap } from "../scripts/hosted-bootstrap-build.mjs";
import { withChrome } from "../scripts/pilot/chrome.mjs";
import { load_installed_hosted_generation } from "../dist/api/livehost/node/livehost.node-hosted-generation.js";
import { encode_hosted_release, start_node_hosted_release } from "../dist/api/livehost/node/livehost.node-hosted-release.js";
import { internal_livemap_aggregate_authority } from "../dist/api/livemap/livemap.internal.js";
import { browserLocalBinding } from "../dist/api/livemap/closed/browser-local-binding.js";
import { fromEventCarrier } from "../dist/api/livemap/closed/events-core.js";
import { locus_map_internal } from "../dist/internal/governor-maps.js";
import { projected_value_from_hson_node } from "../dist/core/projected-value-graph.js";
import { interaction_descriptors_from_root } from "../dist/internal/interaction-partitions.js";

const digest = value => createHash("sha256").update(value).digest("hex");
const size = value => ({raw: Buffer.byteLength(value), gzip: gzipSync(value, {level: 9}).length,
  brotli: brotliCompressSync(value).length, digest: digest(value)});
const applicationFixture = new URL("./fixtures/browser-local-release-application.mjs", import.meta.url);
const executableFixture = new URL("./fixtures/browser-local-release-executable.mjs", import.meta.url);
const display = '["index","index-copy","label"].map(id=>document.getElementById(id)?.textContent)';
const click = (id, index) => `document.querySelector("#${id}").dispatchEvent(new MouseEvent("click",{bubbles:true,clientX:${index}}))`;
const pick = index => click("pick", index);
const result = index => `document.querySelector("#result").dispatchEvent(new CustomEvent("Deck:Result",{bubbles:true,detail:{rows:[{index:${index}}]}}))`;
const pending = key => `document.querySelector("#later").dispatchEvent(new KeyboardEvent("keydown",{bubbles:true,key:${JSON.stringify(key)}}))`;
const lifecycle = (event, persisted) => `dispatchEvent(new PageTransitionEvent(${JSON.stringify(event)},{persisted:${persisted}}))`;

function discover({locus}, generation, applicationDigest) {
  const authority = internal_livemap_aggregate_authority(locus_map_internal(locus));
  const page = authority.libraryBindings().find(({name}) => name === "page");
  const index = new Map();
  function visit(value, path = []) {
    if (typeof value !== "object" || value === null) return;
    const id = value.$_attrs?.id;
    if (id !== undefined) index.set(id, {path, tag: value.$_tag, id});
    value.$_content?.forEach((child, ordinal) => visit(child, [...path, ordinal]));
  }
  visit(authority.root(page.identity));
  const specs = interaction_descriptors_from_root(projected_value_from_hson_node(authority.systemRoot(authority.interactionSystem())))
    .map(fromEventCarrier).filter(spec => spec.kind === "browser");
  const capabilities = {PICK: ["select"], RESULT: ["read", "propose"], LATER: ["propose"], FOCUS: ["focus"]};
  assert.deepEqual(specs.map(spec => spec.key).sort(), Object.keys(capabilities).sort());
  return {abi: 1, receiver: generation.id, application: applicationDigest, route: "/linked", document: "page",
    collection: {...index.get("rows"), member: []},
    outputs: ["index", "index-copy", "label"].map(id => ({...index.get(id), kind: id === "label" ? "label" : "index"})),
    definitions: Object.entries(capabilities).map(([name, rights]) => ({name, version: "v1", capabilities: rights,
      bindings: specs.filter(spec => spec.key === name).map(browserLocalBinding)}))};
}

function ignition(html) {
  const match = html.match(/<script type="module" src="([^"]+)" data-hson-ignition="([^"]+)"/);
  assert.ok(match);
  return {path: match[1], record: JSON.parse(Buffer.from(match[2], "base64url"))};
}

function watchNetwork({events}) {
  for (const method of ["requestWillBeSent", "loadingFinished", "dataReceived", "webSocketFrameSent"]) {
    events.set("Network." + method, []);
  }
  return () => {
    const requests = events.get("Network.requestWillBeSent");
    return {requests: requests.length, posts: requests.filter(({request}) => request.method === "POST").length,
      completedEncoded: events.get("Network.loadingFinished").reduce((total, entry) => total + entry.encodedDataLength, 0),
      received: events.get("Network.dataReceived").reduce((total, entry) => total + entry.encodedDataLength, 0),
      websocketFrames: events.get("Network.webSocketFrameSent").length};
  };
}

async function warm(browser, url, name) {
  const {command, until, evaluate} = browser;
  const network = watchNetwork(browser);
  await command("Network.enable");
  await command("Network.setExtraHTTPHeaders", {headers: {"x-hson-witness": name}});
  await command("Page.enable");
  await command("Page.navigate", {url: url + "/linked"});
  await until('globalThis.__p14?.phase === "ready"', name + " ready");
  assert.deepEqual(await evaluate(display), ["0", "0", "Amber"], JSON.stringify(await evaluate("__p14.errors")));
  return {network, ready: await evaluate("({ready:__p14.readyMs,adopt:__p14.presentationMs})")};
}

async function performanceSample(browser, count) {
  const {command, evaluate} = browser;
  await command("Performance.enable");
  await command("HeapProfiler.startSampling", {samplingInterval: 32768,
    includeObjectsCollectedByMajorGC: true, includeObjectsCollectedByMinorGC: true});
  const before = await command("Performance.getMetrics");
  const start = await evaluate("({ ...__p14.metrics })");
  for (let index = 0; index < count; index++) await evaluate(pick(index % 3));
  const done = await evaluate("({ ...__p14.metrics })");
  const after = await command("Performance.getMetrics");
  const {profile} = await command("HeapProfiler.stopSampling");
  const sampledBytes = profile.samples.reduce((sum, sample) => sum + sample.size, 0);
  const task = ({metrics}) => metrics.find(({name}) => name === "TaskDuration").value;
  return {count, taskMs: (task(after) - task(before)) * 1000, sampledBytes,
    invocationMs: done.localInvocationMs - start.localInvocationMs,
    acceptanceMs: done.localAcceptanceMs - start.localAcceptanceMs,
    planMs: done.localPlanMs - start.localPlanMs, preacceptNativeVerifyMs: done.localVerifyMs - start.localVerifyMs,
    presentationMs: done.nativeMs - start.nativeMs,
    nativePlanningMs: done.nativePlanningMs - start.nativePlanningMs,
    nativeQualificationMs: done.nativeQualificationMs - start.nativeQualificationMs,
    nativeQualifications: done.nativeQualifications - start.nativeQualifications,
    localRevisions: done.localRevision - start.localRevision, end: done};
}

await test("reviewed static browser-local definitions use one hosted receiver for two visitors", {timeout: 90000}, async t => {
  const generation = load_installed_hosted_generation();
  const dir = await mkdtemp(join(process.cwd(), ".browser-local-"));
  let host;
  try {
    const source = await readFile(applicationFixture);
    const entry = digest(source);
    const disposable = await import(applicationFixture.href);
    let plan;
    try { plan = discover(disposable, generation, entry); }
    finally { await disposable.application.dispose(); }
    const executable = join(dir, "browser.mjs");
    const appFile = join(dir, "application.mjs");
    await Promise.all([writeFile(executable, await readFile(executableFixture)), writeFile(appFile, source)]);
    const routes = [];
    async function evidence(path, execution, extraction) {
      const record = JSON.stringify({format: 1, receiver: generation.id, application: entry, path, document: "page",
        events: "authorized", ...(execution && {execution}), ...(extraction && {extraction}),
        ordinaryCpuMsPerSecond: 2, economicalCpuMsPerSecond: 1, cpuBudgetMsPerSecond: 2});
      const id = digest(record);
      await writeFile(join(dir, id + ".json"), record);
      routes.push({path, document: "page", events: "authorized", evidence: id, ...(execution && {execution}), ...(extraction && {extraction})});
    }
    async function link(input) {
      const body = JSON.stringify(input) + "\n";
      const linked = await build_hosted_bootstrap("browser-local", {plan: body, entry: executable});
      const {contents} = linked.outputFiles[0];
      const execution = {plan: digest(body), asset: digest(contents)};
      await Promise.all([
        writeFile(join(dir, execution.plan + ".json"), body),
        writeFile(join(dir, "bootstrap-" + execution.asset + ".js"), contents),
      ]);
      return {execution, body, contents, linked};
    }
    await assert.rejects(link({...plan, definitions: [...plan.definitions, plan.definitions[0]]}), /Duplicate browser-local definition/);
    const definitions = plan.definitions.map((definition, index) => index === 0 ? {...definition, name: "Unavailable",
      bindings: definition.bindings.map(binding => binding.replaceAll("PICK", "Unavailable"))} : definition);
    await assert.rejects(link({...plan, definitions}), /No matching export|not declared\/exported/);
    const original = await readFile(executable);
    await writeFile(executable, Buffer.concat([original, Buffer.from('\nexport function elsewhere(url) { return import(url); }\nglobalThis.browserLocalControl = elsewhere;')]));
    await assert.rejects(link(plan), /imports must be static/);
    await writeFile(executable, original);
    const first = plan.definitions[0];
    const [subject, fingerprint] = JSON.parse(first.bindings[0]);
    const fields = JSON.parse(fingerprint);
    fields[7] = JSON.stringify([...JSON.parse(fields[7]), ["captured", "str", "withheld-value"]]);
    await assert.rejects(link({...plan, definitions: [{...first, bindings: [JSON.stringify([subject, JSON.stringify(fields)])]},
      ...plan.definitions.slice(1)]}), /unsupported operands/);
    await assert.rejects(link({...plan, extraction: []}), /lacks the structured Event extraction capability/);
    const linked = await link({...plan, extraction: ["structured"]});
    const selective = (await build_hosted_bootstrap("closed", {extraction: []})).outputFiles[0].contents;
    const extraction = {capabilities: [], asset: digest(selective)};
    await writeFile(join(dir, "bootstrap-" + extraction.asset + ".js"), selective);
    await evidence("/scalar", undefined, extraction);

    await evidence("/linked", linked.execution);
    const unresolved = await link({...plan, route: "/unresolved", definitions: plan.definitions.slice(1)});
    await evidence("/unresolved", unresolved.execution);
    await evidence("/stock");
    const release = encode_hosted_release(generation.id, [{entry: "application.mjs", digest: entry, name: "browser-local-release", routes}]);
    const releasePath = join(dir, "release.json");
    await writeFile(releasePath, release);
    const assetPath = join(dir, "bootstrap-" + linked.execution.asset + ".js");
    await writeFile(assetPath, Buffer.concat([linked.contents, Buffer.from(" ")]));
    await assert.rejects(start_node_hosted_release(releasePath, digest(release), {port: 0}), /differs from its reviewed identity/);
    await writeFile(assetPath, linked.contents);
    host = await start_node_hosted_release(releasePath, digest(release), {port: 0});
    const url = host.httpUrl;
    const fetchPage = async path => {
      const response = await fetch(url + path);
      assert.equal(response.status, 200);
      const html = await response.text();
      assert.doesNotMatch(html, /authority-only-marker/);
      return ignition(html);
    };
    const [configuredPage, stockPage, ordinaryPage] = await Promise.all(["/linked", "/stock", "/ordinary"].map(fetchPage));
    assert.equal(configuredPage.record.mode, "canonical");
    assert.equal((await fetch(url + "/unresolved")).status, 500);
    const configuredBytes = Buffer.from(await (await fetch(url + configuredPage.path)).arrayBuffer());
    const stockBytes = Buffer.from(await (await fetch(url + stockPage.path)).arrayBuffer());
    const ordinaryBytes = Buffer.from(await (await fetch(url + ordinaryPage.path)).arrayBuffer());
    assert.equal(digest(configuredBytes), linked.execution.asset);
    assert.ok(configuredBytes.includes("hson-browser-local-plan:" + linked.execution.plan));
    assert.equal("bootstrap-" + digest(stockBytes) + ".js", generation.economical.filename);
    assert.ok(!stockBytes.includes("hson-browser-local-plan:"));
    assert.equal("bootstrap-" + digest(ordinaryBytes) + ".js", generation.ordinary.filename);
    assert.equal((await fetch(url + stockPage.path.replace(generation.economical.filename,
      "bootstrap-" + linked.execution.asset + ".js"))).status, 404);
    const change = async command => assert.equal((await fetch(url + "/change", {
      method: "POST", headers: {"content-type": "application/json"}, body: JSON.stringify(command),
    })).status, 204);
    const stats = async () => (await fetch(url + "/statistics")).json();
    await withChrome(async a => {
      const initialA = await warm(a, url, "visitor-a");
      await withChrome(async b => {
        const initialB = await warm(b, url, "visitor-b");
        const beforeStats = await stats(), beforeNetwork = [initialA.network(), initialB.network()];
        assert.deepEqual(beforeStats, {rev: 0, hostCalls: 0});
        await a.evaluate(pick(2));
        await b.evaluate(result(1));
        assert.deepEqual(await a.evaluate(display), ["2", "2", "Coral"]);
        assert.deepEqual(await b.evaluate(display), ["1", "1", "Blue"]);
        await a.evaluate('document.querySelector("#focus").dispatchEvent(new PointerEvent("pointerdown",{bubbles:true,pointerType:"pen"}))');
        assert.equal(await a.evaluate("document.activeElement.id"), "focus");
        assert.equal(await b.evaluate("document.activeElement.id"), "");
        const unchanged = await a.evaluate("__p14.metrics.localRevision");
        await a.evaluate(result(99));
        await a.evaluate(pick(97));
        await a.evaluate(pick(95));
        assert.equal(await a.evaluate("escapedBrowserLocalWitness"), "retired");
        await a.evaluate('document.querySelector("#result").dispatchEvent(new Event("Deck:Result",{bubbles:true}))');
        await a.evaluate('document.querySelector("#result").dispatchEvent(new CustomEvent("deck:Result",{bubbles:true,detail:{rows:[{index:0}]}}))');
        assert.equal(await a.evaluate("__p14.metrics.localRevision"), unchanged);
        assert.equal(await a.evaluate("__p14.local.some(item=>item.proposal==='rejected')"), true);

        const reentered = await a.evaluate(`(() => {
          const descriptor = Object.getOwnPropertyDescriptor(CharacterData.prototype, "data");
          let fired = false;
          Object.defineProperty(CharacterData.prototype, "data",{...descriptor,set(value){
            if (!fired) { fired = true; ${pick(0)}; }
            return descriptor.set.call(this,value);
          }});
          try { ${pick(1)}; } finally {Object.defineProperty(CharacterData.prototype,"data",descriptor);}
          return fired;
        })()`);
        assert.equal(reentered, true);
        assert.deepEqual(await a.evaluate(display), ["1", "1", "Blue"]);
        await a.evaluate(result(96));
        assert.deepEqual(await a.evaluate(display), ["2", "2", "Coral"]);
        assert.equal(await a.evaluate("__p14.local.at(-1).execution"), "failed");
        assert.equal(await a.evaluate("__p14.local.at(-1).proposal"), "result-accepted");
        await a.evaluate(pick(1));
        await a.evaluate(pending("hold"));
        await a.evaluate(pick(2));
        await a.evaluate(pick(1));
        await a.evaluate("releaseBrowserLocalWitness(); delete globalThis.releaseBrowserLocalWitness;");
        await delay(50);
        assert.deepEqual(await a.evaluate(display), ["1", "1", "Blue"]);
        assert.equal(await a.evaluate("__p14.local.some(item=>item.name==='LATER'&&item.execution==='cancelled')"), true);
        const performance = await performanceSample(a, Number(process.env.HSON_BL02_WITNESS_INVOCATIONS ?? "20"));
        assert.deepEqual(await stats(), beforeStats);
        assert.deepEqual([initialA.network(), initialB.network()], beforeNetwork);

        await a.evaluate('document.dispatchEvent(new Event("HostConfirm"))');
        await a.until("__p14.settlements.some(s=>s.name==='CONFIRM'&&s.state==='succeeded')", "host action still executes");
        assert.deepEqual(await stats(), {rev: 0, hostCalls: 1});
        await a.evaluate(pick(1));
        const threwDuringDisplay = await a.evaluate(`(() => {
          const descriptor = Object.getOwnPropertyDescriptor(CharacterData.prototype, "data");
          let fired = false;
          Object.defineProperty(CharacterData.prototype, "data",{...descriptor,set(value){
            descriptor.set.call(this,value);
            if (!fired) { fired = true; throw new Error("witness native-fault"); }
          }});
          try { ${pick(2)}; } finally {Object.defineProperty(CharacterData.prototype,"data",descriptor);}
          return fired;
        })()`);
        assert.equal(threwDuringDisplay, true);
        await a.until('__p14.phase === "ready" && document.querySelector("#label")?.textContent === "Coral"', "accepted selection survives native compensation");
        assert.equal(await a.evaluate("__p14.local.some(item=>item.proposal==='mutation-accepted'&&item.native==='failed')"), true);
        await a.evaluate(pending("hold"));
        await change({rows: ["North", "South"]});
        await a.until('__p14.acceptedRev === 1 && __p14.realizedRev === 1', "authority received at A");
        await b.until('__p14.acceptedRev === 1 && __p14.realizedRev === 1', "authority received at B");
        assert.deepEqual(await a.evaluate(display), ["2", "2", "fallback"]);
        await change({rows: ["Amber", "Blue", "Coral"]});
        await a.until('__p14.acceptedRev === 2 && __p14.realizedRev === 2', "authority returns to A");
        await b.until('__p14.acceptedRev === 2 && __p14.realizedRev === 2', "authority returns to B");
        await a.evaluate("releaseBrowserLocalWitness(); delete globalThis.releaseBrowserLocalWitness;");
        assert.equal(await a.evaluate("__p14.local.at(-1).reason"), "authority");
        assert.deepEqual(await a.evaluate(display), ["2", "2", "Coral"]);
        assert.deepEqual(await b.evaluate(display), ["1", "1", "Blue"]);

        await b.evaluate(pending("0"));
        await b.evaluate(lifecycle("pagehide", true));
        assert.deepEqual(await b.evaluate(display), ["default", "default", "fallback"]);
        await change({rows: ["April", "May", "June"]});
        await a.until('__p14.acceptedRev === 3', "A receives while B suspended");
        await b.evaluate(lifecycle("pageshow", true));
        await b.until('__p14.phase === "ready" && __p14.acceptedRev === 3', "B recovers on fresh cut");
        assert.deepEqual(await b.evaluate(display), ["1", "1", "May"]);

        await b.evaluate(lifecycle("pagehide", true));
        await change({events: false});
        await b.evaluate(lifecycle("pageshow", true));
        await b.until('__p14.phase === "ready" && __p14.metrics.registeredEvents === 0', "B recovers on grant change");
        assert.deepEqual(await b.evaluate(display), ["default", "default", "fallback"]);
        await b.evaluate(pick(2));
        await change({events: true});
        await b.evaluate(lifecycle("pagehide", true));
        await b.evaluate(lifecycle("pageshow", true));
        await b.until('__p14.phase === "ready" && __p14.metrics.registeredEvents === 5', "B recovers with reauthorized Events");
        assert.deepEqual(await b.evaluate(display), ["1", "1", "May"]);

        await a.evaluate(pending("hold"));
        const beforeDispose = await a.command("Runtime.getHeapUsage");
        await a.evaluate(lifecycle("pagehide", false));
        await a.until('__p14.phase === "disposed" && __p14.metrics.admittedPeers === 0 && __p14.metrics.registeredEvents === 0', "A disposed");
        assert.equal(await a.evaluate("__p14.metrics.localAttempts"), 0);
        await a.command("HeapProfiler.collectGarbage");
        const afterDispose = await a.command("Runtime.getHeapUsage");
        await a.evaluate("releaseBrowserLocalWitness(); delete globalThis.releaseBrowserLocalWitness;");
        await b.evaluate(pending("0"));
        await b.evaluate(lifecycle("pagehide", true));
        await change({page: false});
        await b.evaluate(lifecycle("pageshow", true));
        await b.until('__p14.phase === "withdrawn" && __p14.metrics.admittedPeers === 0 && __p14.metrics.registeredEvents === 0', "B withdrawn");
        assert.equal(await b.evaluate('document.querySelector("#rows")'), null);
        t.diagnostic(JSON.stringify({
          bytes: {stock: size(stockBytes), configured: size(configuredBytes), ordinary: size(ordinaryBytes), scalarOnly: size(selective),
            executableSource: size(await readFile(executable)), plan: size(linked.body),
            executableContribution: Object.values(linked.linked.metafile.outputs)[0].inputs[relative(process.cwd(), executable)]?.bytesInOutput},
          startup: [initialA.ready, initialB.ready], beforeNetwork, performance,
          retention: {beforeDispose, afterDispose}, authority: await stats(),
        }));
      });
    });
    await change({page: true, events: true});
    const visit = async (browser, route, name) => {
      await browser.command("Page.enable");
      await browser.command("Network.enable");
      await browser.command("Network.setExtraHTTPHeaders", {headers: {"x-hson-witness": name}});
      await browser.command("Page.navigate", {url: url + route});
    };
    await withChrome(async browser => {
      await visit(browser, "/scalar", "selective-live");
      await browser.until('globalThis.__p14?.phase === "ready"', "scalar-only receiver ready");
      const sample = tab => tab.evaluate('({accepted: __p14.acceptedRev, realized: __p14.realizedRev, added: __p14.metrics.listenerAdds, removed: __p14.metrics.listenerRemoves})');
      const before = await sample(browser);
      await withChrome(async returning => {
        await visit(returning, "/scalar", "selective-recovery");
        await returning.until('globalThis.__p14?.phase === "ready"', "scalar-only recovery predecessor ready");
        const old = await sample(returning);
        await returning.evaluate(lifecycle("pagehide", true));
        await returning.until('globalThis.__p14?.phase === "suspended"', "selective recovery suspended");
        const authority = await stats();
        await change({addTransfer: true});
        assert.equal((await stats()).rev, authority.rev + 1);
        await browser.until('globalThis.__p14?.phase === "incompatible" && __p14.unavailableExtraction === "transfer"', "live extraction refusal");
        assert.deepEqual(await sample(browser), before);
        await returning.evaluate(lifecycle("pageshow", true));
        await returning.until('globalThis.__p14?.phase === "incompatible" && __p14.unavailableExtraction === "transfer"', "recovery extraction refusal");
        assert.deepEqual(await sample(returning), old);
      });
    });
    await withChrome(async browser => {
      await visit(browser, "/scalar", "selective-initial");
      await browser.until('globalThis.__p14?.phase === "incompatible" && __p14.unavailableExtraction === "transfer"', "initial extraction refusal");
      assert.deepEqual(await browser.evaluate('[__p14.acceptedRev, __p14.realizedRev, __p14.metrics.listenerAdds]'), [null, null, 0]);
    });
    await withChrome(async browser => {
      await visit(browser, "/stock", "compatible-generation");
      await browser.until('globalThis.__p14?.phase === "ready" && __p14.metrics.registeredEvents === 2', "full reviewed receiver accepts the authorized authority");
    });
  } finally {
    try { await host?.dispose(); }
    finally { await rm(dir, {recursive: true, force: true}); }
  }
});
