import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { join, relative } from "node:path";
import { pathToFileURL } from "node:url";
import { test } from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import { brotliCompressSync, gzipSync } from "node:zlib";
import { build_hosted_bootstrap, build_hosted_presentation } from "../scripts/hosted-bootstrap-build.mjs";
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

async function performanceSample(browser, count, invoke = index => pick(index % 3), spacingMs = 0) {
  const {command, evaluate} = browser;
  await command("Performance.enable");
  await command("HeapProfiler.startSampling", {samplingInterval: 32768,
    includeObjectsCollectedByMajorGC: true, includeObjectsCollectedByMinorGC: true});
  const before = await command("Performance.getMetrics");
  const start = await evaluate("({ ...__p14.metrics })");
  const wallStart = performance.now();
  for (let index = 0; index < count; index++) {
    if (spacingMs) {
      const remaining = wallStart + spacingMs * index - performance.now();
      if (remaining > 0) await delay(remaining);
    }
    await evaluate(invoke(index));
  }
  const elapsedMs = performance.now() - wallStart;
  const done = await evaluate("({ ...__p14.metrics })");
  const after = await command("Performance.getMetrics");
  const {profile} = await command("HeapProfiler.stopSampling");
  const sampledBytes = profile.samples.reduce((sum, sample) => sum + sample.size, 0);
  const task = ({metrics}) => metrics.find(({name}) => name === "TaskDuration").value;
  return {count, elapsedMs, taskMs: (task(after) - task(before)) * 1000, sampledBytes,
    ...(done.localQueryMs === undefined ? {} : {
      dataMs: done.localDataMs - start.localDataMs,
      queryMs: done.localQueryMs - start.localQueryMs,
      queryReuses: (done.localQueryReuses ?? 0) - (start.localQueryReuses ?? 0),
      invalidationMs: (done.localInvalidationMs ?? 0) - (start.localInvalidationMs ?? 0),
      compositionMs: done.localCompositionMs - start.localCompositionMs,
      publicationMs: done.localPublicationMs - start.localPublicationMs,
    }),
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

        // A filtered write should advance only authority progress. The
        // already-started handler keeps its own authorization and must use
        // the latest realized position when it publishes.
        await a.evaluate(pending("hold"));
        const progress = (await stats()).rev + 1;
        await change({progress: true});
        for (const visitor of [a, b]) {
          await visitor.until(`__p14.acceptedRev === ${progress} && __p14.realizedRev === ${progress}`, "private progress");
        }
        assert.equal(await a.evaluate("__p14.metrics.localAttempts"), 1);
        await a.evaluate("releaseBrowserLocalWitness(); delete globalThis.releaseBrowserLocalWitness;");
        await a.until(`${display}[0] === "1" && __p14.metrics.localAttempts === 0`, "continuing work publishes after progress");
        assert.equal(await a.evaluate("__p14.local.at(-1).native"), "realized");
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

await test("compiled Deck Queries maintain ordinary Part text through one closed attachment per visitor", {timeout: 90000}, async t => {
  const {compileBrowserMaintained} = await import("../dist/api/locus/closed/compile-browser-maintained.js");
  const {document_authoring} = await import("../dist/api/livemap/livemap.document.authoring.js");
  const {validate_part_member} = await import("../dist/api/livemap/livemap.parts.js");
  const {admit_projected_value} = await import("../dist/core/projected-value-admission.js");
  const applicationSource = new URL("./fixtures/browser-maintained-release-application.mjs", import.meta.url);
  const executableSource = new URL("./fixtures/browser-maintained-release-executable.mjs", import.meta.url);
  const specimen = await import(applicationSource.href);
  const {locus, title, rows, documentSource, parts} = specimen;
  const directory = await mkdtemp(join(process.cwd(), ".browser-maintained-"));
  let host;
  try {
    const generation = load_installed_hosted_generation();
    const source = await readFile(applicationSource);
    const applicationDigest = digest(source);
    const authority = internal_livemap_aggregate_authority(locus_map_internal(locus));
    const page = authority.libraryBindings().find(({name}) => name === "deck");
    const interaction = authority.systemRoot(authority.interactionSystem());
    const specs = interaction_descriptors_from_root(projected_value_from_hson_node(interaction)).map(fromEventCarrier);
    const fallback = {title, rows, footer: "Deck footer"};
    const composition = document_authoring.compose("deck", document_authoring.parse(documentSource),
      (_, key) => validate_part_member(key, admit_projected_value(parts[key])),
      ({library, member, path}) => library === "presentation" && member === "display" ? title : fallback[path[0]]);
    const {canonical_hson_graph_equal} = await import("../dist/core/canonical-hson-equal.js");
    assert.ok(canonical_hson_graph_equal(authority.root(page.identity), composition.root));
    const options = {
      local: "visitor",
      projectedText: {authorized: "authority-title"},
      projectedData: {authorizedRows: "authority-rows"},
      queries: {presentation: {
        frame: "<hson:query ?{visitor}>",
        frameTitle: "<hson:query str:t=?{presentation/frame «title»} ^{t}>",
        display: "<hson:query ?{presentation/frameTitle}>",
        width: "<hson:query num:w=?{presentation/frame «width»} ^{w}>",
        tone: "<hson:query str:t=?{presentation/frame «tone»} ^{t}>",
        selection: "<hson:query arr:xs=?{authorizedRows} num:n=?{visitor «index»} <pick for::ix=^{xs} where={ix IS n}>>",
      }},
      fallbacks: {"presentation/display": "?{authorized}"},
      uses: [
        {id: "deck-title", from: "?{presentation/display}"},
        {id: "ruler", attribute: "width", from: "?{presentation/width}", optional: true},
        {id: "deck", attribute: "style:--tone", from: "?{presentation/tone}", optional: true},
      ],
      requiredOnWrite: ["presentation/frameTitle", "presentation/selection"],
    };
    assert.throws(() => compileBrowserMaintained(composition, {...options, projectedText: {authorized: "authority-only-never-ship"}}), /role/i);
    assert.throws(() => compileBrowserMaintained(composition, {...options, fallbacks: {"presentation/display": "?{presentation/display}"}}), /cycle/i);
    assert.throws(() => compileBrowserMaintained(composition, {...options, uses: [{id: "deck-title", from: "?{presentation/frameTitle}"}]}), /Part consequence/i);
    const {program, querySlot} = compileBrowserMaintained(composition, options);
    const plan = {abi: 2, receiver: generation.id, application: applicationDigest, route: "/deck", document: "deck", maintained: program, extraction: ["structured"],
      definitions: ["WRITE", "READ", "POINT"].map(name => ({name, version: "v1", capabilities: name === "READ" ? [] : ["publish"],
        bindings: specs.filter(spec => spec.key === name).map(browserLocalBinding),
        reads: name === "READ" ? ["display", "frame", "selection"].map(alias => [alias, querySlot("presentation/" + alias)])
          : [["display", querySlot("presentation/display")]],
      })),
    };
    const {qualifyBrowserLocalRoles} = await import("../dist/api/livemap/closed/browser-local-binding.js");
    const coordinates = authority.maintainedCoordinates("deck");
    qualifyBrowserLocalRoles(plan, authority.root(page.identity), coordinates);
    assert.throws(() => qualifyBrowserLocalRoles(plan, authority.root(page.identity), {...coordinates,
      textProofs: coordinates.textProofs.map(row => ({...row, direct: row.direct && {
        ...row.direct, reference: {...row.direct.reference, member: "equalButDifferent"},
      }})),
    }), /reviewed Part consequence/i);
    await specimen.application.dispose();
    const app = join(directory, "application.mjs");
    const executable = join(directory, "executable.mjs");
    await Promise.all([writeFile(app, source), writeFile(executable, await readFile(executableSource))]);
    const planText = JSON.stringify(plan) + "\n";
    const linked = await build_hosted_bootstrap("browser-local", {plan: planText, entry: executable});
    const asset = linked.outputFiles[0].contents;
    assert.doesNotMatch(Buffer.from(asset).toString(), /authority-only-never-ship/);
    for (const proof of program[5]) assert.ok(!Buffer.from(asset).includes(proof));
    const execution = {plan: digest(planText), asset: digest(asset)};
    const proof = JSON.stringify({format: 1, receiver: generation.id, application: applicationDigest, path: "/deck", document: "deck",
      events: "authorized", execution, ordinaryCpuMsPerSecond: 2, economicalCpuMsPerSecond: 1, cpuBudgetMsPerSecond: 2});
    const release = encode_hosted_release(generation.id, [{entry: "application.mjs", digest: applicationDigest, name: "browser-maintained-release",
      routes: [{path: "/deck", document: "deck", events: "authorized", evidence: digest(proof), execution}]}]);
    const releasePath = join(directory, "release.json");
    await Promise.all([writeFile(releasePath, release), writeFile(join(directory, digest(proof) + ".json"), proof),
      writeFile(join(directory, execution.plan + ".json"), planText), writeFile(join(directory, "bootstrap-" + execution.asset + ".js"), asset)]);
    host = await start_node_hosted_release(releasePath, digest(release), {port: 0});
    const url = host.httpUrl;
    const change = async values => assert.equal((await fetch(url + "/change", {method: "POST", body: JSON.stringify(values)})).status, 204);
    const stats = async () => (await fetch(url + "/statistics")).json();
    const fetchDeck = await fetch(url + "/deck");
    assert.equal(fetchDeck.status, 200);
    const html = await fetchDeck.text();
    assert.doesNotMatch(html, /authority-only-never-ship/);
    const boot = ignition(html);
    const assetResponse = await fetch(url + boot.path);
    assert.equal(digest(Buffer.from(await assetResponse.arrayBuffer())), execution.asset);
    const current = 'document.getElementById("deck-title")?.textContent';
    const read = 'document.getElementById("read").click()';
    const write = frame => 'document.getElementById("write").dispatchEvent(new CustomEvent("Deck:Local",{bubbles:true, detail:{frame:' + JSON.stringify(frame) + '}}))';
    async function warmDeck(browser, name) {
      const network = watchNetwork(browser);
      await browser.command("Network.enable");
      await browser.command("Network.setExtraHTTPHeaders", {headers: {"x-hson-witness": name}});
      await browser.command("Page.enable");
      await browser.command("Page.navigate", {url: url + "/deck"});
      await browser.until('globalThis.__p14?.phase === "ready"', name);
      assert.equal(await browser.evaluate(current), title);
      return {network, startup: await browser.evaluate("({adopt:__p14.presentationMs,ready:__p14.readyMs})")};
    }
    await withChrome(async a => {
      const first = await warmDeck(a, "deck-a");
      await withChrome(async b => {
        const second = await warmDeck(b, "deck-b");
        const before = [first.network(), second.network()];
        const hardwarePeers = '({heading: document.getElementById("deck-title"), text: document.getElementById("deck-title").firstChild})';
        await a.evaluate("globalThis.deckInitialPeers = " + hardwarePeers);
        await a.evaluate(read);
        assert.deepEqual(await a.evaluate("deckRead"), {display: title, negativeZero: false});
        const frame = {title: "vıew 👩‍🚀", index: 0, width: 5, tone: "tomato", extra: {null: null, empty: ""}};
        await a.evaluate(write(frame));
        await b.evaluate(write({...frame, title: "vie█", index: 1}));
        assert.equal(await a.evaluate(current), frame.title, JSON.stringify(await a.evaluate("__p14")));
        assert.equal(await b.evaluate(current), "vie█");
        await a.evaluate(read);
        assert.deepEqual(await a.evaluate("deckRead"), {display: frame.title, whole: frame, selected: "Intro", negativeZero: true});
        assert.equal(await a.evaluate("deckDenied"), true);
        assert.equal(await a.evaluate('document.getElementById("ruler").namespaceURI'), "http://www.w3.org/2000/svg");
        assert.equal(await a.evaluate('document.getElementById("ruler").getAttribute("width")'), "5");
        assert.equal(await a.evaluate('getComputedStyle(document.getElementById("tone")).color'), "rgb(255, 99, 71)");
        for (const invalid of [{bad: true}, {large: true}, {reserved: true}, {...frame, index: 7}]) {
          await a.evaluate(write(invalid));
          assert.equal(await a.evaluate(current), frame.title, JSON.stringify(await a.evaluate("__p14")));
          assert.equal(await a.evaluate("__p14.local.at(-1).proposal"), "rejected");
        }
        assert.equal(await a.evaluate("deckInitialPeers.heading === (" + hardwarePeers + ").heading && deckInitialPeers.text === (" + hardwarePeers + ").text"), true);
        await a.evaluate(write({...frame, title: ""}));
        assert.equal(await a.evaluate(current), "");
        await a.evaluate(write(frame));
        await a.evaluate("globalThis.deckInitialPeers = " + hardwarePeers);
        assert.deepEqual(await stats(), {rev: 0, title});
        assert.deepEqual([first.network(), second.network()], before);
        await change({footer: "Authoritative successor"});
        for (const browser of [a, b]) await browser.until('__p14.acceptedRev === 1 && __p14.realizedRev === 1', "continued authority delivery");
        assert.equal(await a.evaluate(current), frame.title, JSON.stringify(await a.evaluate("__p14")));
        assert.equal(await b.evaluate(current), "vie█");
        assert.equal(await a.evaluate('document.getElementById("footer").textContent'), "Authoritative successor");
        assert.equal(await a.evaluate("deckInitialPeers.heading === (" + hardwarePeers + ").heading && deckInitialPeers.text === (" + hardwarePeers + ").text"), true);

        await a.evaluate(write({...frame, hold: true}));
        await change({rows: "[]"});
        await a.until("__p14.acceptedRev === 2 && __p14.realizedRev === 2", "remote invalid selection advances");
        await a.evaluate(read);
        assert.equal(await a.evaluate("deckRead.selected"), undefined);
        assert.equal(await a.evaluate("(() => {try { deckEscapedQuery(); return false; } catch {return true;}})()"), true);
        await a.evaluate("deckReleaseWriter(); delete globalThis.deckReleaseWriter; delete globalThis.deckEscapedQuery;");
        await change({rows});
        await a.until("__p14.acceptedRev === 3 && __p14.realizedRev === 3", "remote selection current again");
        await a.evaluate(read);
        assert.equal(await a.evaluate("deckRead.selected"), "Intro");

        const measurementNetwork = first.network();
        const performance = await performanceSample(a, Number(process.env.HSON_BL03_WITNESS_INVOCATIONS ?? "240"),
          index => write({...frame, title: "sample " + index}));
        assert.equal((await stats()).rev, 3);
        assert.deepEqual(first.network(), measurementNetwork);
        await a.evaluate(write({clear: true}));
        assert.equal(await a.evaluate(current), title);
        assert.equal(await a.evaluate('getComputedStyle(document.getElementById("tone")).color'), "rgb(0, 0, 128)");
        const point = index => 'document.getElementById("pointer").dispatchEvent(new PointerEvent("pointermove",{bubbles:true,clientX:' + index + '}))';
        const pointerBefore = first.network();
        const pointer = await performanceSample(a, 72, point, 1000 / 120);
        assert.deepEqual(first.network(), pointerBefore);
        await a.evaluate(write({clear: true}));
        // A valid authoritative successor can remove a required operand without
        // withholding its revision or fetching recovery for the local failure.
        const priorCuts = await a.evaluate("__p14.metrics.cuts");
        await change({role: "detached-authority-title", path: program[0][0][0][0]});
        await a.until('__p14.acceptedRev === 4 && __p14.realizedRev === 4 && ' + current + ' === ""', "required local operand unavailable");
        assert.equal(await a.evaluate('getComputedStyle(document.documentElement).display !== "none"'), true);
        assert.equal(await a.evaluate('document.getElementById("footer").textContent'), "Authoritative successor");
        await a.evaluate(read);
        assert.equal(await a.evaluate("deckRead.display"), undefined);
        assert.equal(await a.evaluate("__p14.metrics.cuts"), priorCuts);
        await change({role: "authority-title", path: program[0][0][0][0]});
        await a.until('__p14.acceptedRev === 5 && __p14.realizedRev === 5 && getComputedStyle(document.documentElement).display !== "none"', "required local operand restored");
        assert.equal(await a.evaluate(current), title);
        await a.evaluate(`(() => {
          const desc = Object.getOwnPropertyDescriptor(CharacterData.prototype, "data");
          let fired = false;
          Object.defineProperty(CharacterData.prototype, "data", {...desc, set(value) {
            desc.set.call(this, value);
            if (!fired) { fired = true; throw new Error("Deck native fault"); }
          }});
          try { ${write(frame)}; } finally { Object.defineProperty(CharacterData.prototype, "data", desc); }
          return fired;
        })()`);
        await a.until('__p14.phase === "ready" && ' + current + ' === ' + JSON.stringify(frame.title), "native failure recovered accepted local Data");
        assert.equal(await a.evaluate("__p14.local.some(row => row.native === 'failed' && row.proposal === 'mutation-accepted')"), true);
        await b.evaluate(lifecycle("pagehide", true));
        assert.equal(await b.evaluate(current), title);
        await change({events: false});
        await b.evaluate(lifecycle("pageshow", true));
        await b.until('__p14.phase === "ready" && __p14.metrics.registeredEvents === 0', "grant-only withdrawal");
        await b.evaluate(write(frame));
        assert.equal(await b.evaluate(current), title);
        assert.deepEqual(await stats(), {rev: 5, title});
        await b.evaluate(lifecycle("pagehide", true));
        await change({events: true, role: "detached-authority-title", path: program[0][0][0][0]});
        await b.evaluate(lifecycle("pageshow", true));
        await b.until('__p14.phase === "ready" && __p14.acceptedRev === 6 && __p14.metrics.registeredEvents === 0',
          "fresh cut admits authority but withholds the unqualified local association");
        assert.equal(await b.evaluate(current), title);
        assert.equal(await b.evaluate('getComputedStyle(document.documentElement).display === "none"'), false);
        await a.evaluate("delete globalThis.deckInitialPeers; delete globalThis.deckRead;");
        const beforeDispose = await a.command("Runtime.getHeapUsage");
        await a.evaluate(lifecycle("pagehide", false));
        await a.until('__p14.phase === "disposed" && __p14.metrics.admittedPeers === 0 && __p14.metrics.registeredEvents === 0', "disposed");
        await a.command("HeapProfiler.collectGarbage");
        const afterDispose = await a.command("Runtime.getHeapUsage");
        t.diagnostic(JSON.stringify({bytes: {configured: size(asset), plan: size(planText), executable: size(await readFile(executable)),
          contentEncoding: assetResponse.headers.get("content-encoding"), contentLength: assetResponse.headers.get("content-length")},
          startup: [first.startup, second.startup], before, performance, pointer, beforeDispose, afterDispose, authority: await stats()}));
      });
    });
  } finally {
    await host?.dispose();
    await specimen.application.dispose();
    await rm(directory, {recursive: true, force: true});
  }
});

await test("maintained Data and optional Part consequences share the economical hosted attachment", {timeout: 90000}, async t => {
  const {compileBrowserMaintained} = await import("../dist/api/locus/closed/compile-browser-maintained.js");
  const {document_authoring} = await import("../dist/api/livemap/livemap.document.authoring.js");
  const {validate_part_member} = await import("../dist/api/livemap/livemap.parts.js");
  const {qualifyBrowserLocalRoles} = await import("../dist/api/livemap/closed/browser-local-binding.js");
  const {admit_projected_value} = await import("../dist/core/projected-value-admission.js");
  const {ordered_projected_value_at} = await import("../dist/core/ordered-projected-value-mutation.js");
  const source = new URL("./fixtures/browser-composition-release-application.mjs", import.meta.url);
  const executable = new URL("./fixtures/browser-composition-release-executable.mjs", import.meta.url);
  const specimen = await import(source.href);
  const directory = await mkdtemp(join(process.cwd(), ".browser-composition-"));
  let host;
  try {
    const {locus, parts, documentSource, copySource, rows, panel, selected} = specimen;
    const generation = load_installed_hosted_generation();
    const contents = await readFile(source);
    const applicationDigest = digest(contents);
    const authority = internal_livemap_aggregate_authority(locus_map_internal(locus));
    const page = authority.libraryBindings().find(({name}) => name === "page");
    const specs = interaction_descriptors_from_root(projected_value_from_hson_node(
      authority.systemRoot(authority.interactionSystem()))).map(fromEventCarrier);
    const seed = admit_projected_value({rows, panel, footer: "Initial footer"});
    const initialPanel = admit_projected_value(JSON.parse(panel));
    const initialMirror = admit_projected_value({label: selected.label, selected, stable: "independent"});
    const composition = document_authoring.compose("page", document_authoring.parse(documentSource),
      (_, key) => validate_part_member(key, admit_projected_value(parts[key])),
      ({library, path}) => ordered_projected_value_at(
        library === "seed" ? seed : library === "presentation" ? initialPanel : initialMirror, path));
    const {program, querySlot} = compileBrowserMaintained(composition, {
      local: "visitor",
      projectedData: {rows: "rows", defaultPanel: "panel-data"},
      dataCopies: {mirror: copySource},
      queries: {presentation: {
        panel: "<hson:query obj:p=?{visitor «panel»} ^{p}>",
        first: "<hson:query arr:xs=?{rows} num:n=?{defaultPanel «first»} <pick for::ix=^{xs} where={ix IS n}>>",
        selection: "<hson:query arr:xs=?{rows} num:n=?{visitor «index»} <pick for::ix=^{xs} where={ix IS n}>>",
        record: "<hson:query ?{mirror}>",
        selected: "<hson:query ?{mirror «selected»}>",
        stable: "<hson:query ?{mirror «stable»}>",
        width: "<hson:query ?{visitor «widths.current»}>",
      }},
      fallbacks: {"presentation/panel": "?{defaultPanel}", "presentation/selection": "?{presentation/first}"},
      uses: [
        {id: "headline", from: "?{mirror «label»}"},
        {id: "detail", from: "?{mirror «label»}"},
        {id: "optional", from: "?{presentation/panel «caption»}", optional: true},
        {id: "ruler", from: "?{presentation/width}", attribute: "width", optional: true},
      ],
      requiredOnWrite: ["presentation/selection"],
    });
    const plan = {abi: 2, receiver: generation.id, application: applicationDigest, route: "/composition", document: "page",
      maintained: program, extraction: ["structured"], definitions: ["WRITE", "READ", "HOLD", "ONCE", "OPTIONAL"].map(name => ({
        name, version: "v1", capabilities: ["WRITE", "HOLD"].includes(name) ? ["publish"] : [],
        bindings: specs.filter(spec => spec.key === name).map(browserLocalBinding),
        reads: (name === "READ" ? ["record", "selected", "stable"] : name === "HOLD" ? ["record"] : [])
          .map(alias => [alias, querySlot("presentation/" + alias)]),
      }))};
    qualifyBrowserLocalRoles(plan, authority.root(page.identity), authority.maintainedCoordinates("page"));
    const proofless = {textProofs: authority.maintainedCoordinates("page").textProofs.filter(proof => !proof.optionalLeaf)};
    assert.throws(() => qualifyBrowserLocalRoles(plan, authority.root(page.identity), proofless), /reviewed Part consequence/);
    await specimen.application.dispose();
    const entry = join(directory, "executable.mjs");
    await Promise.all([writeFile(join(directory, "application.mjs"), contents), writeFile(entry, await readFile(executable))]);
    const planText = JSON.stringify(plan) + "\n";
    const asset = (await build_hosted_bootstrap("browser-local", {plan: planText, entry})).outputFiles[0].contents;
    assert.doesNotMatch(Buffer.from(asset).toString(), /composition-private-unprojected/);
    const execution = {plan: digest(planText), asset: digest(asset)};
    const evidence = JSON.stringify({format: 1, receiver: generation.id, application: applicationDigest, path: "/composition", document: "page",
      events: "authorized", execution, ordinaryCpuMsPerSecond: 2, economicalCpuMsPerSecond: 1, cpuBudgetMsPerSecond: 2});
    const release = encode_hosted_release(generation.id, [{entry: "application.mjs", digest: applicationDigest, name: "browser-composition-release",
      routes: [{path: "/composition", document: "page", events: "authorized", evidence: digest(evidence), execution}]}]);
    const releasePath = join(directory, "release.json");
    await Promise.all([writeFile(releasePath, release), writeFile(join(directory, digest(evidence) + ".json"), evidence),
      writeFile(join(directory, execution.plan + ".json"), planText), writeFile(join(directory, "bootstrap-" + execution.asset + ".js"), asset)]);
    host = await start_node_hosted_release(releasePath, digest(release), {port: 0});
    const url = host.httpUrl;
    const initial = await fetch(url + "/composition");
    const initialHtml = await initial.text();
    assert.equal(initial.status, 200, initialHtml);
    assert.doesNotMatch(initialHtml, /composition-private-unprojected/);
    assert.equal(ignition(initialHtml).path.endsWith(execution.asset + ".js"), true);
    async function change(values) {
      assert.equal((await fetch(url + "/change", {method: "POST", body: JSON.stringify(values)})).status, 204);
    }
    async function warmComposition(browser, name) {
      const network = watchNetwork(browser);
      await browser.command("Network.enable");
      await browser.command("Network.setExtraHTTPHeaders", {headers: {"x-hson-witness": name}});
      await browser.command("Page.enable");
      await browser.command("Page.navigate", {url: url + "/composition"});
      try { await browser.until('globalThis.__p14?.phase === "ready"', name + " ready"); }
      catch (cause) { throw new Error(JSON.stringify(await browser.evaluate('({status:globalThis.__p14,url:location.href,body:document.body?.innerText.slice(0,500)})')), {cause}); }
      return network;
    }
    const write = value => 'document.getElementById("write").dispatchEvent(new CustomEvent("Sample:Local",{detail:' + JSON.stringify(value) + '}))';
    const labels = '["headline","detail","optional","footer"].map(id=>document.getElementById(id)?.textContent ?? null)';
    const read = 'document.getElementById("read").click()';
    const inspect = browser => ({...browser, async evaluate(expression) {
      try { return await browser.evaluate(expression); }
      catch (cause) { throw new Error(cause.message + " during " + expression, {cause}); }
    }});
    await withChrome(async first => {
      const a = inspect(first);
      const network = await warmComposition(a, "composition-a");
      await withChrome(async second => {
        const b = inspect(second);
        await warmComposition(b, "composition-b");
        await b.evaluate('void (globalThis.initialPanel = document.getElementById("optional"))');
        assert.deepEqual(await a.evaluate(labels), ["Amber", "Amber", "Initial panel", "Initial footer"]);
        await a.evaluate(`globalThis.independentOnce = document.getElementById("once");
          globalThis.originalOptional = document.getElementById("optional");
          globalThis.retainedInput = document.getElementById("retained");
          retainedInput.value = "native"; retainedInput.focus(); originalOptional.click(); independentOnce.click()`);
        const before = network();
        await a.evaluate(write({index: 1, panel: {}, widths: {current: 5}}));
        assert.deepEqual(await a.evaluate(labels), ["Blue", "Blue", null, "Initial footer"], JSON.stringify(await a.evaluate("__p14")));
        assert.deepEqual(await b.evaluate(labels), ["Amber", "Amber", "Initial panel", "Initial footer"]);
        await a.evaluate(`originalOptional.click(); independentOnce.click(); ${read}`);
        assert.equal(await a.evaluate('originalOptional.isConnected || document.activeElement !== retainedInput || retainedInput.value !== "native"'), false);
        assert.deepEqual(await a.evaluate("[compositionOnce, optionalOnce]"), [1, 1]);
        assert.deepEqual(await a.evaluate("compositionRead"), {
          record: {label: "Blue", selected: {label: "Blue", rank: 1}, stable: "independent"},
          selected: {label: "Blue", rank: 1}, stable: "independent",
        });
        for (const value of [{index: 1, panel: {}, widths: null}, {index: 1, panel: {caption: {}}, widths: {current: 7}},
          {index: 8, panel: {caption: "rejected"}}]) {
          const revision = await a.evaluate("__p14.metrics.localRevision");
          await a.evaluate(write(value));
          assert.equal(await a.evaluate("__p14.metrics.localRevision"), revision);
          assert.equal(await a.evaluate("__p14.local.at(-1).proposal"), "rejected");
        }
        await a.evaluate(write({index: 1, panel: {caption: "Visitor A"}, widths: {current: 5}}));
        assert.equal(await a.evaluate('document.getElementById("optional") !== originalOptional'), true);
        await a.evaluate('document.getElementById("optional").click(); independentOnce.click()');
        assert.deepEqual(await a.evaluate("[compositionOnce, optionalOnce]"), [1, 2]);
        assert.equal(await a.evaluate('getComputedStyle(document.getElementById("optional")).color'), "rgb(0, 0, 128)");
        assert.equal(await a.evaluate('document.getElementById("ruler").getAttribute("width")'), "5");
        assert.deepEqual(network(), before);
        await a.evaluate('document.getElementById("hold").click()');
        await a.evaluate(`(() => {
          const descriptor = Object.getOwnPropertyDescriptor(CharacterData.prototype, "data");
          globalThis.restoreCompositionSetter = () => Object.defineProperty(CharacterData.prototype, "data", descriptor);
          globalThis.reentrantCompositionWrites = 0;
          Object.defineProperty(CharacterData.prototype, "data", {...descriptor, set(value) {
            descriptor.set.call(this, value);
            reentrantCompositionWrites++;
            ${read};
          }});
        })()`);
        await change({rows: "[]", panel: JSON.stringify({first: 0}, null, 2), footer: "Authority advanced"});
        for (const browser of [a, b]) await browser.until("__p14.acceptedRev === 1 && __p14.realizedRev === 1", "authority loss accepted");
        assert.deepEqual(await a.evaluate(labels), ["", "", "Visitor A", "Authority advanced"]);
        assert.deepEqual(await b.evaluate(labels), ["", "", null, "Authority advanced"]);
        assert.equal(await a.evaluate("reentrantCompositionWrites > 0 && compositionReads === 1"), true);
        await a.evaluate("void restoreCompositionSetter()");
        assert.equal(await a.evaluate("(() => {try { oldCompositionRead(); return false; } catch {return true;}})()"), true);
        await a.evaluate("finishComposition()");
        await a.until("globalThis.oldCompositionRejected === true", "obsolete executable publication");
        await a.evaluate(read);
        assert.deepEqual(await a.evaluate("compositionRead"), {stable: "independent"});
        await change({rows, panel, footer: "Authority restored"});
        for (const browser of [a, b]) await browser.until("__p14.acceptedRev === 2 && __p14.realizedRev === 2", "operands restored");
        assert.deepEqual(await a.evaluate(labels), ["Blue", "Blue", "Visitor A", "Authority restored"]);
        assert.deepEqual(await b.evaluate(labels), ["Amber", "Amber", "Initial panel", "Authority restored"]);
        assert.equal(await b.evaluate('!initialPanel.isConnected && initialPanel !== document.getElementById("optional")'), true);
        assert.equal(await a.evaluate('document.getElementById("once") === independentOnce && document.getElementById("retained") === retainedInput'), true);
        const workload = await performanceSample(a, Number(process.env.HSON_BL03B_WITNESS_INVOCATIONS ?? "24"),
          index => write({index: index % 2, panel: index % 2 ? {caption: "Visitor A"} : {}, widths: {current: 5}}));
        await a.evaluate(lifecycle("pagehide", false));
        await a.until('__p14.phase === "disposed" && __p14.metrics.registeredEvents === 0', "disposed composition");
        t.diagnostic(JSON.stringify({configured: size(asset), workload}));
      });
    });
  } finally {
    await host?.dispose();
    await specimen.application.dispose();
    await rm(directory, {recursive: true, force: true});
  }
});

await test("BL04 executable returns, maintained attempts and producers use economical hosted delivery", {timeout: 90000}, async t => {
  const {compileBrowserMaintained} = await import("../dist/api/locus/closed/compile-browser-maintained.js");
  const {document_authoring} = await import("../dist/api/livemap/livemap.document.authoring.js");
  const {validate_part_member} = await import("../dist/api/livemap/livemap.parts.js");
  const {admit_projected_value} = await import("../dist/core/projected-value-admission.js");
  const {browserLocalPlan} = await import("../dist/internal/browser-local-plan.js");
  const source = new URL("./fixtures/bl04-hosted-application.mjs", import.meta.url);
  const executableSource = new URL("./fixtures/bl04-hosted-executable.mjs", import.meta.url);
  const specimen = await import(source.href);
  const directory = await mkdtemp(join(process.cwd(), ".bl04-executable-"));
  let host;
  try {
    const [sourceBytes, executableBytes] = await Promise.all([readFile(source), readFile(executableSource)]);
    const application = digest(sourceBytes);
    const generation = load_installed_hosted_generation();
    const {locus, parts, documentSource, copySource, seed} = specimen;
    const authority = internal_livemap_aggregate_authority(locus_map_internal(locus));
    const specs = interaction_descriptors_from_root(projected_value_from_hson_node(
      authority.systemRoot(authority.interactionSystem()))).map(fromEventCarrier);
    const composition = document_authoring.compose("page", document_authoring.parse(documentSource),
      (_, key) => validate_part_member(key, admit_projected_value(parts[key])),
      ({library, member, path}) => library === "seed" ? seed[path[0]]
        : member === "seedOptional" ? seed.optional : seed.fallback);
    const {program, querySlot} = compileBrowserMaintained(composition, {
      local: "visitor",
      projectedData: {source: "operand"},
      projectedText: {fallback: "fallback"},
      dataCopies: {mirror: copySource},
      queries: {presentation: {
        selected: "<hson:query ?{source «selected»}>",
        title: "<hson:query str:t=?{visitor «title»} ^{t}>",
        whole: "<hson:query ?{visitor}>",
        copy: "<hson:query ?{mirror}>",
        seedOptional: "<hson:query ?{visitor «caption»}>",
        downstream: "<hson:query num:value=?{visitor «downstream»} ^{value}>",
      }},
      fallbacks: {
        "presentation/title": "?{source «fallback»}",
        "presentation/seedOptional": "?{source «optional»}",
      },
      uses: [
        {id: "headline", from: "?{mirror «title»}"},
        {id: "detail", from: "?{presentation/title}"},
        {id: "optional", from: "?{presentation/seedOptional}", optional: true},
      ],
      requiredOnWrite: ["presentation/downstream"],
    });
    const slot = name => querySlot("presentation/" + name);
    const base = {abi: 2, receiver: generation.id, application, document: "page", maintained: program,
      extraction: ["native-placement"],
      definitions: ["ASSIGN", "COMPUTE", "READ", "VIEW"].map(name => ({
        name, version: "v1", capabilities: [],
        bindings: specs.filter(spec => spec.key === name).map(browserLocalBinding),
        reads: (name === "READ" ? ["whole", "title", "copy"] : name === "VIEW" ? ["title"] : [])
          .map(alias => [alias, slot(alias)]),
      }))};
    const fields = [[["title"], "str"], [["empty"], "str"], [["number"], "num"], [["flag"], "bool"]];
    const plan = (mode, input = "selected") => ({
      ...base, route: "/" + mode, maintained: mode === "return" ? program : program.with(4, true),
      assignment: {
        name: mode === "return" ? "ASSIGN" : "COMPUTE",
        mode,
        inputs: mode === "return" ? [] : [["selected", slot(input)]],
        result: {kind: "obj", fields},
      },
    });
    assert.throws(() => browserLocalPlan(structuredClone({...plan("return"), extraction: []})), /native-placement/);
    const standingPlan = {
      ...plan("producer"), route: "/standing", extraction: [],
      assignment: {...plan("producer").assignment, standing: true},
      definitions: [{name: "COMPUTE", version: "v1", capabilities: [], bindings: [], reads: []}],
    };
    assert.doesNotThrow(() => browserLocalPlan(structuredClone(standingPlan)));
    assert.doesNotThrow(() => browserLocalPlan(structuredClone({...standingPlan, assignment: {...standingPlan.assignment, inputs: []}})));
    for (const invalid of [
      {...standingPlan, assignment: {...standingPlan.assignment, mode: "return", inputs: []}},
      {...standingPlan, definitions: base.definitions.filter(definition => definition.name === "COMPUTE")},
      {...standingPlan, assignment: {...standingPlan.assignment, inputs: [["selected", slot("copy")]]}},
    ]) assert.throws(() => browserLocalPlan(structuredClone(invalid)));
    const relatedWriter = base.definitions.map(row => row.name === "VIEW" ? {...row, reads: []} : row);
    assert.throws(() => browserLocalPlan(structuredClone({...plan("return"), definitions: relatedWriter,
      assignment: {...plan("return").assignment, name: "VIEW"}})), /Document, Window or element/);
    const conflictingDefinitions = base.definitions.map(row => row.name === "ASSIGN" ? {...row, capabilities: ["publish"]} : row);
    assert.throws(() => browserLocalPlan(structuredClone({...plan("current"), definitions: conflictingDefinitions})));
    for (const cyclicInput of ["whole", "copy"]) {
      assert.throws(() => browserLocalPlan(structuredClone(plan("current", cyclicInput))));
    }
    await specimen.application.dispose();
    const executable = join(directory, "executable.mjs");
    await Promise.all([writeFile(join(directory, "application.mjs"), sourceBytes), writeFile(executable, executableBytes)]);
    const routes = [];
    const packaged = {};
    async function evidence(path, execution, events = "authorized") {
      const body = JSON.stringify({format: 1, receiver: generation.id, application, path, document: "page",
        events, ...(execution && {execution}), ordinaryCpuMsPerSecond: 2,
        economicalCpuMsPerSecond: 1, cpuBudgetMsPerSecond: 2});
      const id = digest(body);
      await writeFile(join(directory, id + ".json"), body);
      routes.push({path, document: "page", events, evidence: id, ...(execution && {execution})});
    }
    for (const mode of ["return", "current", "producer", "standing"]) {
      const input = mode === "standing" ? standingPlan : plan(mode);
      const planText = JSON.stringify(input) + "\n";
      const asset = (await build_hosted_bootstrap("browser-local", {plan: planText, entry: executable})).outputFiles[0].contents;
      const execution = {plan: digest(planText), asset: digest(asset)};
      packaged[mode] = {configured: size(asset), plan: size(planText)};
      await Promise.all([writeFile(join(directory, execution.plan + ".json"), planText),
        writeFile(join(directory, "bootstrap-" + execution.asset + ".js"), asset),
        evidence(input.route, execution, mode === "standing" ? "withheld" : "authorized")]);
    }
    const withoutAssignment = await build_hosted_bootstrap("browser-local", {
      plan: JSON.stringify({...base, route: "/producer"}) + "\n", entry: executable,
    });
    const stock = (await build_hosted_bootstrap("closed")).outputFiles[0].contents;
    packaged.withoutAssignment = size(withoutAssignment.outputFiles[0].contents);
    packaged.stock = size(stock);
    packaged.executable = size(executableBytes);
    await evidence("/stock");
    const release = encode_hosted_release(generation.id, [{entry: "application.mjs", digest: application,
      name: "bl04-hosted-witness", routes}]);
    const releasePath = join(directory, "release.json");
    await writeFile(releasePath, release);
    host = await start_node_hosted_release(releasePath, digest(release), {port: 0});
    const url = host.httpUrl;

    async function change(values) {
      if (values.operand !== undefined) {
        const operand = JSON.parse(values.operand);
        if (!values.invalidFallback) operand.fallback = "Fallback";
        values = {...values, operand: JSON.stringify(operand, null, 2)};
      }
      const response = await fetch(url + "/change", {method: "POST", body: JSON.stringify(values)});
      assert.equal(response.status, 200);
      return (await response.json()).rev;
    }
    async function warmBL04(browser, mode, visitor) {
      const network = watchNetwork(browser);
      await browser.command("Network.enable");
      await browser.command("Network.setExtraHTTPHeaders", {headers: {"x-hson-witness": visitor}});
      await browser.command("Page.enable");
      const response = await fetch(url + "/" + mode, {headers: {"x-hson-witness": "inspect-" + visitor}});
      assert.equal(response.status, 200);
      const html = await response.text();
      assert.doesNotMatch(html, /BL04_PRIVATE_AUTHORITY_MATERIAL/);
      const {path, record} = ignition(html);
      assert.equal(record.mode, "canonical");
      assert.ok(path.endsWith(packaged[mode].configured.digest + ".js"));
      await browser.command("Page.navigate", {url: url + "/" + mode});
      await browser.until('globalThis.__p14?.phase === "ready"', mode + " ready");
      await browser.evaluate("void (globalThis.bl04Visitor = " + JSON.stringify(visitor) + ")");
      return network;
    }
    const labels = '["headline","detail","optional"].map(id=>document.getElementById(id)?.textContent ?? null)';
    const read = 'document.getElementById("read").click(); bl04Read';
    const assign = code => click("assign", code);
    const runs = "(globalThis.bl04Attempts?.length ?? 0)";
    const localRevision = "__p14.metrics.localRevision";
    const complete = (index, title) => `void bl04Attempts[${index}].complete(${JSON.stringify(title)})`;
    const readyAt = (browser, revision) => browser.until(
      `__p14.acceptedRev === ${revision} && __p14.realizedRev === ${revision}`, "authority revision " + revision);
    const invokePublisher = (index, ordinal, expression) => `(() => {
      try { bl04Attempts[${index}].publish(${ordinal}, ${expression}); return "returned"; }
      catch (error) { return String(error.message); }
    })()`;
    async function readWhole(browser, title) {
      const value = await browser.evaluate(read);
      assert.equal(value.title, title);
      assert.equal(value.containsWhole && value.containsCopy, true);
      assert.equal(value.signedZero, true);
      assert.equal(value.whole.number, 0);
      assert.equal(value.whole.flag, false);
      assert.equal(value.whole.empty, "");
      assert.equal(value.whole.nullValue, null);
      assert.equal(value.copy.title, title);
      assert.deepEqual(value.copy.result, value.whole);
    }
    async function absent(browser) {
      assert.deepEqual(await browser.evaluate(labels), ["Fallback", "Fallback", null]);
      assert.deepEqual(await browser.evaluate(read), {
        title: "Fallback", containsWhole: false, containsCopy: false, signedZero: false,
      });
    }

    const evidenceByMode = {};
    await withChrome(async a => {
      const returnNet = await warmBL04(a, "return", "return-visitor");
      const firstReturnNet = returnNet();
      assert.deepEqual(await a.evaluate(labels), ["Fallback", "Fallback", "Available"]);
      await a.evaluate(assign(0));
      await a.until(`${localRevision} === 1`, "one-shot result accepted");
      assert.deepEqual(await a.evaluate(labels), ["Returned", "Returned", "Returned"]);
      await readWhole(a, "Returned");
      assert.equal(await a.evaluate(`(delete globalThis.bl04Viewport, window.dispatchEvent(new Event("resize")),
        globalThis.bl04Viewport === undefined)`), true);
      assert.deepEqual(await a.evaluate(`(visualViewport.dispatchEvent(new Event("resize")), bl04Viewport)`),
        {width: await a.evaluate("visualViewport.width"), title: "Returned"});
      assert.equal(await a.evaluate(localRevision), 1);
      const assignments = '__p14.local.filter(row => row.name === "ASSIGN").length';
      for (const code of [1, 2, 3, 4, 5]) {
        const before = await a.evaluate(assignments);
        await a.evaluate(assign(code));
        await a.until(`${assignments} === ${before + 1}`, "return disposition " + code);
        assert.equal(await a.evaluate(localRevision), 1);
        await readWhole(a, "Returned");
        assert.equal(await a.evaluate('__p14.local.filter(row => row.name === "ASSIGN").at(-1).execution'),
          code === 3 ? "failed" : "succeeded");
      }
      await a.evaluate(assign(9));
      await a.until(`${localRevision} === 2`, "replacement with an empty value");
      assert.deepEqual(await a.evaluate(labels), ["", "", "Empty title"]);
      await readWhole(a, "");
      assert.deepEqual(returnNet(), firstReturnNet);
      assert.deepEqual(await (await fetch(url + "/statistics")).json(), {rev: 0});
      evidenceByMode.return = {network: returnNet(), metrics: await a.evaluate("__p14.metrics")};

      const currentNet = await warmBL04(a, "current", "visitor-a");
      await withChrome(async b => {
        const otherNet = await warmBL04(b, "current", "visitor-b");
        const browsers = [a, b];
        assert.deepEqual(await Promise.all(browsers.map(browser => browser.evaluate(runs))), [0, 0]);
        let revision = await change({operand: '{"selected":"A"}'});
        for (const browser of browsers) {
          await readyAt(browser, revision);
          await browser.until(`${runs} === 1`, "required operand became ready");
          await absent(browser);
        }
        const beforeLocal = [currentNet(), otherNet()];
        for (const browser of browsers) await browser.evaluate(complete(0));
        await a.until(`${localRevision} === 1`, "visitor A result");
        await b.until(`${localRevision} === 1`, "visitor B result");
        await readWhole(a, "visitor-a:A");
        await readWhole(b, "visitor-b:A");
        assert.deepEqual([currentNet(), otherNet()], beforeLocal);
        // The anchor proves disclosure but native occurrences do not start associated computation.
        await a.evaluate('document.getElementById("compute").click()');
        assert.equal(await a.evaluate(runs), 1);

        revision = await change({operand: '{"selected":"B"}'});
        await readyAt(a, revision);
        await a.until(`${runs} === 2`, "B starts");
        await absent(a);
        for (const selected of ["A", "B"]) {
          revision = await change({operand: JSON.stringify({selected})});
          await readyAt(a, revision);
        }
        assert.equal(await a.evaluate("bl04Attempts[1].signal.aborted"), true);
        await absent(a);
        // The stale handler deliberately ignores cancellation while accepted input progresses.
        await a.command("HeapProfiler.startSampling", {samplingInterval: 32768,
          includeObjectsCollectedByMajorGC: true, includeObjectsCollectedByMinorGC: true});
        const burstStarted = performance.now();
        for (let index = 0; index < 24; index++) {
          revision = await change({operand: JSON.stringify({selected: index === 23 ? "B" : "burst-" + index})});
        }
        await readyAt(a, revision);
        const {profile: burstHeap} = await a.command("HeapProfiler.stopSampling");
        const burst = {count: 24, elapsedMs: performance.now() - burstStarted,
          sampledBytes: burstHeap.samples.reduce((sum, sample) => sum + sample.size, 0),
          starts: await a.evaluate("__p14.metrics.resultStarts"),
          running: await a.evaluate("__p14.metrics.resultRunning"),
          pending: await a.evaluate("__p14.metrics.resultPending")};
        assert.deepEqual([burst.starts, burst.running, burst.pending], [2, 1, 1]);
        await a.evaluate(complete(1, "Obsolete original B"));
        await a.until(`${runs} >= 3 && bl04Attempts.at(-1).selected === "B"`, "latest B becomes executable");
        assert.equal(await a.evaluate(localRevision), 1, "old B did not become current when B returned");
        await absent(a);

        const stillCurrent = await a.evaluate(`${runs} - 1`);
        const speculativeBroadInvalidations = [];
        for (const input of [{footer: "Unrelated progress"}, {operand: '{"selected":"B","different":true}'}]) {
          const previous = revision;
          revision = await change(input);
          await readyAt(a, revision);
          speculativeBroadInvalidations.push(revision > previous);
          assert.equal(await a.evaluate(runs), stillCurrent + 1);
          assert.equal(await a.evaluate(`bl04Attempts[${stillCurrent}].signal.aborted`), false);
        }
        await a.evaluate(complete(stillCurrent, "Current B after unrelated progress"));
        await a.until(`${localRevision} > 1`, "current B result accepted");
        await readWhole(a, "Current B after unrelated progress");

        revision = await change({operand: '{"selected":"Grant"}'});
        await readyAt(a, revision);
        await a.until('bl04Attempts.at(-1).selected === "Grant"', "grant-bound work entered");
        const granted = await a.evaluate(`${runs} - 1`);
        await a.evaluate(lifecycle("pagehide", true));
        assert.equal(await a.evaluate(`bl04Attempts[${granted}].signal.aborted`), true);
        await change({events: false});
        await a.evaluate(lifecycle("pageshow", true));
        await a.until('__p14.phase === "ready" && __p14.metrics.registeredEvents === 0', "grant lost");
        assert.equal(await a.evaluate(`(delete globalThis.bl04Viewport, visualViewport.dispatchEvent(new Event("resize")),
          globalThis.bl04Viewport === undefined)`), true);
        const prior = await a.evaluate(localRevision);
        await a.evaluate(complete(granted, "Obsolete after withdrawal"));
        assert.equal(await a.evaluate(localRevision), prior);
        assert.ok(!(await a.evaluate(labels)).includes("Obsolete after withdrawal"));
        const priorCuts = await a.evaluate("__p14.metrics.cuts");
        await a.evaluate(lifecycle("pagehide", true));
        await change({events: true, operand: '{"optional":"Available"}'});
        await a.evaluate(lifecycle("pageshow", true));
        await a.until(`__p14.phase === "ready" && __p14.metrics.cuts > ${priorCuts}
          && __p14.metrics.registeredEvents === 4`, "fresh cut and grant restoration");
        assert.equal(await a.evaluate(localRevision), prior);
        assert.deepEqual(await a.evaluate(labels), ["Fallback", "Fallback", "Available"]);
        assert.deepEqual(await a.evaluate(`(visualViewport.dispatchEvent(new Event("resize")), bl04Viewport)`),
          {width: await a.evaluate("visualViewport.width"), title: "Fallback"});
        // Only A relinquishes its live result. The now-absent fallback is
        // withheld for A while B keeps its independently accepted result.
        const finalRevision = await change({operand: '{"selected":"Final"}'});
        for (const browser of browsers) {
          await readyAt(browser, finalRevision);
          await browser.evaluate('if (bl04Attempts.at(-1)?.selected !== "Final") void bl04Attempts.at(-1)?.finish()');
          await browser.until('bl04Attempts.at(-1).selected === "Final"', "final visitor attempt");
          const index = await browser.evaluate(`${runs} - 1`);
          await browser.evaluate(complete(index, browser === a ? "A private result" : "B private result"));
          await browser.until(`${labels}[0] === ${JSON.stringify(browser === a ? "A private result" : "B private result")}`,
            "final visitor result");
        }
        revision = await change({operand: '{"selected":"Final"}', invalidFallback: true});
        for (const browser of browsers) await readyAt(browser, revision);
        await a.evaluate('void (globalThis.withdrawalFooter = document.getElementById("footer"))');
        await a.evaluate(lifecycle("pagehide", true));
        assert.deepEqual(await a.evaluate(labels), ["", "", null]);
        assert.deepEqual(await b.evaluate(labels), ["B private result", "B private result", "B private result"]);
        assert.equal(await a.evaluate('withdrawalFooter === document.getElementById("footer")'), true);
        const finalIndex = await a.evaluate(`${runs} - 1`);
        await a.evaluate(complete(finalIndex, "obsolete after pagehide"));
        await a.evaluate(lifecycle("pageshow", true));
        await a.until('__p14.phase === "ready" && bl04Attempts.length > ' + (finalIndex + 1), "reconnection starts fresh work");
        assert.deepEqual(await a.evaluate(labels), ["", "", null]);
        await a.evaluate(complete(finalIndex + 1, "A private result"));
        await a.until(`${labels}[0] === "A private result"`, "equal-value result reauthorized");
        evidenceByMode.current = {burst, broadFenceInvalidations: speculativeBroadInvalidations.filter(Boolean).length,
          selectiveFalseInvalidations: 0, network: [currentNet(), otherNet()], metrics: await a.evaluate("__p14.metrics")};
      });

      const producerRevision = await change({operand: '{"selected":"P","optional":"Available"}'});
      const producerNet = await warmBL04(a, "producer", "producer-visitor");
      await readyAt(a, producerRevision);
      await a.until(`${runs} === 1`, "producer starts on initial readiness");
      const beforeProducer = producerNet();
      await a.evaluate(invokePublisher(0, 2, '"Sequence gap"'));
      assert.equal(await a.evaluate(localRevision), 0);
      await a.evaluate(invokePublisher(0, 1, '"Partial snapshot"'));
      await readWhole(a, "Partial snapshot");
      const partial = await a.evaluate(localRevision);
      for (const [ordinal, proposal] of [[1, '"Duplicate ordinal"'], [2, '{title:"Missing fields"}']]) {
        await a.evaluate(invokePublisher(0, ordinal, proposal));
        assert.equal(await a.evaluate(localRevision), partial);
        await readWhole(a, "Partial snapshot");
      }
      const reentrant = `new Proxy({title:"Corrected snapshot",caption:"Corrected snapshot",number:-0,flag:false,empty:"",nullValue:null,downstream:5}, {
        ownKeys(target) {
          ${invokePublisher(0, 2, '"Nested write"')};
          return Reflect.ownKeys(target);
        }
      })`;
      await a.evaluate(invokePublisher(0, 2, reentrant));
      assert.equal(await a.evaluate(localRevision), partial + 1);
      await readWhole(a, "Corrected snapshot");
      const publicationCost = await performanceSample(a, 32, index => invokePublisher(0, index + 3, '"Progress ' + index + '"'));
      assert.equal(publicationCost.localRevisions, 32);
      assert.deepEqual(producerNet(), beforeProducer);
      await a.evaluate("void bl04Attempts[0].fail()");
      await a.until('__p14.local.some(row => row.name === "COMPUTE" && row.execution === "failed")', "producer failure settled");
      await readWhole(a, "Progress 31");
      const terminal = await a.evaluate(localRevision);
      await a.evaluate(invokePublisher(0, 35, '"Post-terminal proposal"'));
      assert.equal(await a.evaluate(localRevision), terminal);
      await readyAt(a, await change({operand: '{"selected":"Succeeded"}'}));
      await a.until(`${runs} === 2`, "producer restarted after failure");
      await absent(a);
      await a.evaluate(invokePublisher(1, 1, '"Terminal success snapshot"'));
      await a.evaluate("void bl04Attempts[1].finish()");
      await a.until('__p14.local.some(row => row.name === "COMPUTE" && row.execution === "succeeded")', "producer success settled");
      await a.evaluate(invokePublisher(1, 2, '"After success"'));
      await readWhole(a, "Terminal success snapshot");

      await readyAt(a, await change({operand: '{"selected":"Interrupted","optional":"Available"}'}));
      await a.until(`${runs} === 3`, "third producer started");
      const beforeReentry = await a.evaluate(localRevision);
      const getterRan = await a.evaluate(`(() => {
        const descriptor = Object.getOwnPropertyDescriptor(CharacterData.prototype, "data");
        let interrupted = false;
        Object.defineProperty(CharacterData.prototype, "data", {...descriptor, get() {
          if (!interrupted) {
            interrupted = true;
            ${lifecycle("pagehide", true)};
          }
          return descriptor.get.call(this);
        }});
        try { ${invokePublisher(2, 1, '"Obsolete during verification"')}; }
        finally { Object.defineProperty(CharacterData.prototype, "data", descriptor); }
        return interrupted;
      })()`);
      assert.equal(getterRan, true);
      assert.equal(await a.evaluate(localRevision), beforeReentry);
      await a.evaluate("void bl04Attempts[2].finish()");
      await a.evaluate(lifecycle("pageshow", true));
      await a.until('__p14.phase === "ready" && bl04Attempts.at(-1).selected === "Interrupted" && bl04Attempts.length === 4',
        "a new attempt follows attachment recovery");
      assert.ok(!(await a.evaluate(labels)).includes("Obsolete during verification"));

      const setterRan = await a.evaluate(`(() => {
        const descriptor = Object.getOwnPropertyDescriptor(CharacterData.prototype, "data");
        let failed = false;
        Object.defineProperty(CharacterData.prototype, "data", {...descriptor, set(value) {
          descriptor.set.call(this, value);
          if (!failed) { failed = true; throw new Error("Witness native realization failed"); }
        }});
        try { ${invokePublisher(3, 1, '"Native fault snapshot"')}; }
        finally { Object.defineProperty(CharacterData.prototype, "data", descriptor); }
        return failed;
      })()`);
      assert.equal(setterRan, true);
      assert.equal(await a.evaluate(localRevision), beforeReentry + 1);
      assert.equal(await a.evaluate('__p14.local.some(row => row.name === "COMPUTE" && row.proposal === "result-accepted" && row.native === "failed")'), true);
      await a.until('__p14.phase === "ready" || __p14.phase === "failed"', "native recovery disposition");

      await a.command("HeapProfiler.collectGarbage");
      const beforeDispose = await a.command("Runtime.getHeapUsage");
      await a.evaluate(lifecycle("pagehide", false));
      await a.until('__p14.phase === "disposed" && __p14.metrics.admittedPeers === 0 && __p14.metrics.registeredEvents === 0', "disposed executable receiver");
      assert.ok(!(await a.evaluate(labels)).includes("Native fault snapshot"));
      const disposedRevision = await a.evaluate(localRevision);
      await a.evaluate(invokePublisher(3, 2, '"Post-disposal proposal"'));
      assert.equal(await a.evaluate(localRevision), disposedRevision);
      await a.evaluate('delete globalThis.bl04Attempts; delete globalThis.bl04Read');
      await a.command("HeapProfiler.collectGarbage");
      evidenceByMode.producer = {performance: publicationCost, beforeDispose, afterDispose: await a.command("Runtime.getHeapUsage"),
        authority: await (await fetch(url + "/statistics")).json(), network: producerNet(),
        disposedMetrics: await a.evaluate("__p14.metrics")};
    });
    await t.test("standing execution follows the recipient grant with Events withheld", async () => {
      const revision = await change({operand: '{"selected":"Equal","optional":"Available"}'});
      const sessions = async () => (await fetch(url + "/standing-sessions")).json();
      const headline = 'document.getElementById("headline")';
      const reauthorize = (allow, sessionId) => change({standing: {visitor: "standing-a", allow, sessionId}});
      const available = '__p14.phase === "ready" && __p14.metrics.registeredEvents === 0';
      const capture = async visitor => {
        const response = await fetch(url + "/standing", {headers: {"x-hson-witness": visitor}});
        assert.equal(response.status, 200);
        return ignition(await response.text()).record;
      };
      const deniedCut = await capture("standing-a"), admittedCut = await capture("standing-b");
      const denied = deniedCut.grant, admitted = admittedCut.grant;
      const {openCanonical} = await import("../dist/api/livemap/closed/canonical-receiver.js");
      assert.throws(() => openCanonical(deniedCut.cut, {...denied, standingExecution: admitted.standingExecution},
        deniedCut.opening), /cut position/);
      assert.equal(denied.disclose, false);
      assert.equal(admitted.disclose, false);
      assert.equal(denied.standingExecution, undefined);
      assert.equal(admitted.standingExecution, packaged.standing.plan.digest);

      await withChrome(async a => {
        const priorSessions = await sessions();
        await warmBL04(a, "standing", "standing-a");
        await readyAt(a, revision);
        const added = (await sessions()).filter(id => !priorSessions.includes(id));
        assert.equal(added.length, 1);
        const [sessionId] = added;
        assert.equal(await a.evaluate(runs), 0);
        assert.deepEqual(await a.evaluate(labels), ["Fallback", "Fallback", "Available"]);
        await withChrome(async b => {
          const otherNet = await warmBL04(b, "standing", "standing-b");
          await b.until(`${available} && ${runs} === 1`, "B standing grant starts without Events");
          const beforeB = otherNet();
          assert.equal(await b.evaluate(invokePublisher(0, 1, '"B only"')), "returned");
          await b.until(`${headline}.textContent === "B only"`, "B result accepted");
          assert.deepEqual(otherNet(), beforeB);

          await reauthorize(true, sessionId);
          await a.until(`${available} && ${runs} === 1`, "A standing grant admitted on its current feed");
          assert.equal(await a.evaluate(invokePublisher(0, 1, '"A only"')), "returned");
          await a.until(`${headline}.textContent === "A only"`, "A result accepted");
          assert.equal(await b.evaluate(`${headline}.textContent`), "B only");

          await reauthorize(false, sessionId);
          await a.until(`${available} && bl04Attempts[0].signal.aborted && ${headline}.textContent === "Fallback"`,
            "A standing grant withdrew while the producer remained pending");
          assert.match(await a.evaluate(invokePublisher(0, 2, '"Obsolete"')), /obsolete/i);
          assert.equal(await b.evaluate(`${headline}.textContent`), "B only");
          assert.equal(await b.evaluate("bl04Attempts[0].signal.aborted"), false);
          assert.deepEqual(otherNet(), beforeB);

          const beforeRestoration = await a.evaluate(localRevision);
          await reauthorize(true, sessionId);
          await a.until(`${available} && ${runs} === 2`, "A re-establishes at the same input while old work remains pending");
          assert.equal(await a.evaluate(`${headline}.textContent`), "Fallback");
          await a.evaluate("void bl04Attempts[0].finish()");
          assert.equal(await a.evaluate(localRevision), beforeRestoration);
          assert.equal(await a.evaluate(invokePublisher(1, 1, '"A only"')), "returned");
          await a.until(`${headline}.textContent === "A only"`, "equal result requires fresh acceptance");
          assert.equal((await (await fetch(url + "/statistics")).json()).rev, revision);
          await a.evaluate(lifecycle("pagehide", false));
          await a.until('__p14.phase === "disposed" && __p14.metrics.admittedPeers === 0', "A disposal retires standing work");
          assert.match(await a.evaluate(invokePublisher(1, 2, '"Late result"')), /obsolete/i);
          assert.equal(await b.evaluate(`${headline}.textContent`), "B only");
          evidenceByMode.standing = {authorityRev: revision, bNetworkDelta: Object.fromEntries(Object.entries(otherNet()).map(([key, count]) => [key, count - beforeB[key]])),
            aMetrics: await a.evaluate("__p14.metrics"), bMetrics: await b.evaluate("__p14.metrics")};
        });
      });
    });
    t.diagnostic(JSON.stringify({bl04: {packaged, ...evidenceByMode}}));
  } finally {
    await host?.dispose();
    await specimen.application.dispose();
    await rm(directory, {recursive: true, force: true});
  }
});

await test("one authored presentation export keeps independent native role lifetimes", { timeout: 45000 }, async () => {
  const path = "/";
  const receiver = load_installed_hosted_generation().id;
  const directory = await mkdtemp(join(process.cwd(), ".browser-presentation-"));
  const entry = join(directory, "application.mjs");
  const executable = join(directory, "browser.mjs");
  let host, building;
  try {
    const source = `
      import { hsonLiveMap, hsonLiveHost } from "hson-live";
      export const locus = hsonLiveMap.locus.create({
        source: { json: { first: "First", second: "Second" } },
        parts: { parts: { page: {
          document: '<main hson:part <h1 part:optional id="first" "?{source «first»}"/> <p id="second" "?{source «second»}"/>/>',
        } } },
        page: { access: "shared", document: '<hson-part at=parts/page/>' },
      }, { authorizeProjection: ({ requested }) => ({ libraries: requested.libraries.filter(name => name === "page") }) });
      export const application = hsonLiveHost.create({ name: "roles", dispose: () => locus.dispose(),
        presentation: { "/": { first: "WRITE", second: "WRITE" } } });
      application.bind(locus);
      application.GET("/", locus.doc.must("page"));
      export const security = { origin: () => ({ ok: true }), authorize: () => ({ ok: true }),
        authenticate: () => ({ ok: true, value: { anonymous: true } }) };
      globalThis[Symbol.for("bl06.native.roles")] = locus;`;
    await Promise.all([
      writeFile(entry, source),
      writeFile(executable, `export function WRITE(context) {
        const value = context.value().materialize();
        (globalThis.roleCalls ??= []).push(value);
        context.onCleanup(() => (globalThis.roleCleanups ??= []).push(value));
        context.frame(value);
        return new Promise(() => {});
      }`),
    ]);
    building = (await import(pathToFileURL(entry).href)).application;
    const linked = await build_hosted_presentation({ application: building, path, applicationBytes: source, entry: executable });
    await building.dispose();
    building = undefined;
    const application = digest(source);
    const execution = { plan: digest(linked.plan), asset: digest(linked.asset) };
    const evidence = JSON.stringify({ format: 1, receiver, application, path, document: linked.document, events: "withheld", execution,
      ordinaryCpuMsPerSecond: 2, economicalCpuMsPerSecond: 1, cpuBudgetMsPerSecond: 2 });
    const approval = digest(evidence);
    const release = encode_hosted_release(receiver, [{ name: "roles", entry: "application.mjs", digest: application,
      routes: [{ path, document: linked.document, events: "withheld", evidence: approval, execution }] }]);
    const manifest = join(directory, "release.json");
    await Promise.all([
      writeFile(join(directory, execution.plan + ".json"), linked.plan),
      writeFile(join(directory, "bootstrap-" + execution.asset + ".js"), linked.asset),
      writeFile(join(directory, approval + ".json"), evidence),
      writeFile(manifest, release),
    ]);
    host = await start_node_hosted_release(manifest, digest(release), { port: 0, host: "127.0.0.1" });
    const locus = globalThis[Symbol.for("bl06.native.roles")];
    await withChrome(async ({ command, evaluate, until }) => {
      await command("Page.enable");
      await command("Page.navigate", { url: host.httpUrl });
      await until('globalThis.__p14?.phase === "ready" && __p14.metrics.observationActive === 2', "Both native roles active");
      assert.deepEqual(await evaluate("roleCalls"), ["First", "Second"]);
      await evaluate('globalThis.firstPeer = document.getElementById("first"); globalThis.secondPeer = document.getElementById("second"); true');
      await locus.stage(writer => writer.data.must("source").at(["first"]).delete());
      await until('!firstPeer.isConnected && globalThis.roleCleanups?.length === 1', "First native role retires alone");
      assert.deepEqual(await evaluate("roleCleanups"), ["First"]);
      assert.equal(await evaluate('secondPeer === document.getElementById("second") && __p14.metrics.observationActive === 1'), true);
      await locus.stage(writer => writer.data.must("source").at(["second"]).set("Continues"));
      await until('globalThis.roleCalls?.at(-1) === "Continues" && globalThis.roleCleanups?.length === 2', "Second role continues");
      assert.equal(await evaluate('secondPeer === document.getElementById("second")'), true);
      assert.equal(await evaluate("__p14.metrics.localRevision"), 0);
    });
  } finally {
    try {
      await host?.dispose();
      await building?.dispose();
    } finally {
      delete globalThis[Symbol.for("bl06.native.roles")];
      await rm(directory, { recursive: true, force: true });
    }
  }
});
