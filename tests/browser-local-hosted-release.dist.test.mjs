import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { test } from "node:test";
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
const applicationFixture = new URL("./fixtures/browser-local-release-application.mjs", import.meta.url);
const executableFixture = new URL("./fixtures/browser-local-release-executable.mjs", import.meta.url);
const click = (id, index) => `document.querySelector("#${id}").dispatchEvent(new MouseEvent("click",{bubbles:true,clientX:${index}}))`;
const pick = index => click("pick", index);
const result = index => `document.querySelector("#result").dispatchEvent(new CustomEvent("Deck:Result",{bubbles:true,detail:{rows:[{index:${index}}]}}))`;
const pending = key => `document.querySelector("#later").dispatchEvent(new KeyboardEvent("keydown",{bubbles:true,key:${JSON.stringify(key)}}))`;
const lifecycle = (event, persisted) => `dispatchEvent(new PageTransitionEvent(${JSON.stringify(event)},{persisted:${persisted}}))`;

function discover({locus}, generation, applicationDigest) {
  const authority = internal_livemap_aggregate_authority(locus_map_internal(locus));
  const specs = interaction_descriptors_from_root(projected_value_from_hson_node(authority.systemRoot(authority.interactionSystem())))
    .map(fromEventCarrier).filter(spec => spec.kind === "browser");
  return {abi: 4, receiver: generation.id, application: applicationDigest, route: "/linked", document: "page",
    definitions: specs.map(spec => ({name: spec.key, version: "v1", bindings: [browserLocalBinding(spec)]})),
    extraction: ["structured"]};
}

function arglessBinding(binding) {
  const [subject, fingerprint] = JSON.parse(binding);
  const fields = JSON.parse(fingerprint);
  fields[7] = null;
  return JSON.stringify([subject, JSON.stringify(fields)]);
}

function ignition(html) {
  const match = html.match(/<script type="module" src="([^"]+)" data-hson-ignition="([^"]+)"/);
  assert.ok(match);
  return {path: match[1], record: JSON.parse(Buffer.from(match[2], "base64url"))};
}

await test("reviewed browser Actions and independent extraction use the qualified hosted receivers", {timeout: 90000}, async () => {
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
    const definitions = plan.definitions.map(definition => definition.name === "PICK" ? {...definition, name: "Unavailable",
      bindings: definition.bindings.map(binding => binding.replaceAll("PICK", "Unavailable"))} : definition);
    await assert.rejects(link({...plan, definitions}), /No matching export|not declared\/exported/);
    const original = await readFile(executable);
    await writeFile(executable, Buffer.concat([original, Buffer.from('\nexport function elsewhere(url) { return import(url); }\nglobalThis.browserLocalControl = elsewhere;')]));
    await assert.rejects(link(plan), /imports must be static/);
    await writeFile(executable, original);
    const first = plan.definitions.find(definition => definition.name === "PICK");
    const [subject, fingerprint] = JSON.parse(first.bindings[0]);
    const fields = JSON.parse(fingerprint);
    fields[7] = JSON.stringify([...JSON.parse(fields[7]), ["captured", "str", "withheld-value"]]);
    await assert.rejects(link({...plan, definitions: [{...first, bindings: [JSON.stringify([subject, JSON.stringify(fields)])]},
      ...plan.definitions.filter(definition => definition !== first)]}), /unsupported operands/);
    await assert.rejects(link({...plan, extraction: []}), /lacks the structured Event extraction capability/);
    const legacyDefinitions = plan.definitions.map(definition => ({...definition, capabilities: [], reads: []}));
    const [pickDefinition, resultDefinition, laterDefinition, focusDefinition] = ["PICK", "RESULT", "LATER", "FOCUS"]
      .map(name => legacyDefinitions.find(definition => definition.name === name));
    const legacy = {...plan, abi: 2, definitions: legacyDefinitions,
      maintained: [[], [[[], ["literal", "null"], null]], [], [], true, []]};
    const assignment = {name: pickDefinition.name, mode: "return", inputs: [], result: {kind: "data", fields: []}};
    const rejected = [
      {label: "ABI 3 receiving plan", plan: {...plan, abi: 3}},
      {label: "ABI 1 selection", plan: {abi: 1, receiver: plan.receiver, application: plan.application, route: plan.route,
        document: plan.document, collection: {path: [1, 0, 8], tag: "ul", id: "rows", member: []},
        outputs: [{path: [1, 0, 4], tag: "output", id: "index", kind: "index"}],
        definitions: [{name: pickDefinition.name, version: "v1", bindings: pickDefinition.bindings, capabilities: ["select"]}]}},
      {label: "contextual reads", plan: {...legacy, definitions: [pickDefinition, {...resultDefinition, reads: [["answer", 0]]}]}},
      {label: "contextual publication", plan: {...legacy, definitions: [{...pickDefinition, capabilities: ["publish"]}]}},
      {label: "contextual focus", plan: {...legacy, definitions: [{...focusDefinition, capabilities: ["focus"]}]}},
      {label: "one-shot assignment", plan: {...legacy, assignment}},
      ...["current", "producer"].map(mode => ({label: mode + " assignment", plan: {...legacy,
        definitions: [{...laterDefinition, bindings: [arglessBinding(laterDefinition.bindings[0])]}],
        assignment: {...assignment, name: laterDefinition.name, mode, inputs: [["operand", 0]]}}})),
      {label: "standing assignment", plan: {...legacy, definitions: [{...pickDefinition, bindings: []}],
        assignment: {...assignment, mode: "producer", standing: true}}},
      {label: "private observation", plan: {...legacy, definitions: [{...pickDefinition, bindings: []}],
        observations: [{name: pickDefinition.name, initial: true, previous: true, source: {query: 0}}]}},
      ...[{assignment}, {observations: []}, {definitions: legacyDefinitions}].map(fields =>
        ({label: "obsolete fields in current envelope", plan: {...plan, ...fields}})),
    ];
    for (const specimen of rejected) {
      const body = JSON.stringify(specimen.plan) + "\n";
      const invalidPlan = /Invalid browser-local (receiving plan|definition)/;
      await assert.rejects(build_hosted_bootstrap("browser-local", {plan: body, entry: executable}), invalidPlan, specimen.label);

      const planId = digest(body);
      const linkedBytes = "// hson-browser-local-plan:" + planId + "\n";
      const execution = {plan: planId, asset: digest(linkedBytes)};
      const proof = JSON.stringify({format: 1, receiver: plan.receiver, application: entry, path: plan.route, document: plan.document,
        events: "authorized", execution, ordinaryCpuMsPerSecond: 2, economicalCpuMsPerSecond: 1, cpuBudgetMsPerSecond: 2});
      const review = encode_hosted_release(plan.receiver, [{entry: "application.mjs", digest: entry, name: "browser-local-release",
        routes: [{path: plan.route, document: plan.document, events: "authorized", evidence: digest(proof), execution}]}]);
      const invalidRelease = join(dir, "invalid-release.json");
      await Promise.all([
        writeFile(join(dir, planId + ".json"), body), writeFile(join(dir, digest(proof) + ".json"), proof),
        writeFile(join(dir, "bootstrap-" + execution.asset + ".js"), linkedBytes), writeFile(invalidRelease, review),
      ]);
      await assert.rejects(start_node_hosted_release(invalidRelease, digest(review), {port: 0}), invalidPlan, specimen.label);
    }
    const linked = await link(plan);
    const linkedModules = Object.values(linked.linked.metafile.outputs)[0].inputs;
    const includes = module => Object.entries(linkedModules)
      .some(([path, {bytesInOutput}]) => path.endsWith("/" + module + ".js") && bytesInOutput > 0);
    assert.ok(includes("browser-action-bindings"));
    for (const module of ["browser-maintained", "browser-scalar-presentation", "browser-query-results",
      "browser-executable-graph", "browser-part-execution", "browser-visitor-regions", "browser-draft-edit",
      "browser-occurrence-returns", "browser-reviewed-outcomes"]) {
      assert.equal(includes(module), false, module);
    }
    const selective = (await build_hosted_bootstrap("closed", {extraction: []})).outputFiles[0].contents;
    const extraction = {capabilities: [], asset: digest(selective)};
    await writeFile(join(dir, "bootstrap-" + extraction.asset + ".js"), selective);
    await evidence("/scalar", undefined, extraction);

    await evidence("/linked", linked.execution);
    const unresolved = await link({...plan, route: "/unresolved", definitions: plan.definitions.filter(definition => definition.name !== "PICK")});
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
    const visit = async (browser, route, name) => {
      await browser.command("Page.enable");
      await browser.command("Network.enable");
      await browser.command("Network.setExtraHTTPHeaders", {headers: {"x-hson-witness": name}});
      await browser.command("Page.navigate", {url: url + route});
    };
    await withChrome(async a => {
      await visit(a, "/linked", "visitor-a");
      await a.until('globalThis.__p14?.phase === "ready" && __p14.metrics.registeredEvents === 5', "configured receiver ready");
      await withChrome(async b => {
        await visit(b, "/linked", "visitor-b");
        await b.until('globalThis.__p14?.phase === "ready"', "independent recipient ready");
        await a.evaluate(pick(2));
        await b.evaluate(result(1));
        await a.until('__p14.local.at(-1)?.execution === "succeeded"', "named local Action settled");
        await b.until('__p14.local.at(-1)?.execution === "succeeded"', "structured native operand settled");
        assert.deepEqual(await a.evaluate("localCalls"), [["pick", 2]]);
        assert.deepEqual(await b.evaluate("localCalls"), [["result", 1]]);
        assert.deepEqual(await stats(), {rev: 0, hostCalls: 0});
        await a.evaluate('document.dispatchEvent(new Event("HostConfirm"))');
        await a.until('__p14.settlements.some(row => row.name === "CONFIRM" && row.state === "succeeded")', "independent hosted Event delivered");
        assert.equal((await stats()).hostCalls, 1);

        await a.evaluate(pending("hold"));
        await a.until('__p14.metrics.localAttempts === 1', "pending context-free Action");
        const progress = (await stats()).rev + 1;
        await change({progress: true});
        await a.until(`__p14.realizedRev === ${progress}`, "private authority progress");
        assert.equal(await a.evaluate("__p14.metrics.localAttempts"), 1);
        await a.evaluate("releaseLocalAction()");
        await a.until('__p14.local.at(-1)?.execution === "succeeded" && __p14.metrics.localAttempts === 0', "pending Action settles through progress");

        await b.evaluate(lifecycle("pagehide", true));
        await change({events: false});
        await b.evaluate(lifecycle("pageshow", true));
        await b.until('__p14.phase === "ready" && __p14.metrics.registeredEvents === 0', "disclosure withdrawal removes native listeners");
        await b.evaluate(result(2));
        assert.deepEqual(await b.evaluate("localCalls"), [["result", 1]]);
        await change({events: true});
        await b.evaluate(lifecycle("pagehide", true));
        await b.evaluate(lifecycle("pageshow", true));
        await b.until('__p14.phase === "ready" && __p14.metrics.registeredEvents === 5', "requalified disclosure installs fresh listeners");

        await a.evaluate(pending("hold"));
        await a.evaluate(lifecycle("pagehide", false));
        await a.until('__p14.phase === "disposed" && __p14.metrics.localAttempts === 0 && __p14.metrics.registeredEvents === 0', "disposal revokes pending Action");
        assert.equal(await a.evaluate("lastLocalSignal.aborted"), true);
        const settled = await a.evaluate("__p14.local.length");
        await a.evaluate("releaseLocalAction()");
        assert.equal(await a.evaluate("__p14.local.length"), settled);
      });
    });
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
