import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import { brotliCompressSync } from "node:zlib";
import ts from "typescript";
import { build_hosted_executable } from "../scripts/hosted-bootstrap-build.mjs";
import { withChrome } from "../scripts/pilot/chrome.mjs";
import { encode_hosted_release, start_node_hosted_release } from "../dist/api/livehost/node/livehost.node-hosted-release.js";
import { load_installed_hosted_generation } from "../dist/api/livehost/node/livehost.node-hosted-generation.js";
import { compileBrowserExecutable } from "../dist/api/locus/closed/compile-browser-executable.js";
import { internal_livemap_aggregate_authority } from "../dist/api/livemap/livemap.internal.js";
import { locus_map_internal } from "../dist/internal/governor-maps.js";
import { projected_value_from_hson_node } from "../dist/core/projected-value-graph.js";
import { admit_projected_value } from "../dist/core/projected-value-admission.js";
import { interaction_descriptors_from_root } from "../dist/internal/interaction-partitions.js";
import { fromEventCarrier } from "../dist/api/livemap/closed/events-core.js";
import { browserLocalBinding } from "../dist/api/livemap/closed/browser-local-binding.js";
import { document_authoring } from "../dist/api/livemap/livemap.document.authoring.js";
import { validate_part_member } from "../dist/api/livemap/livemap.parts.js";
import { browserLocalPlan } from "../dist/internal/browser-local-plan.js";

const digest = bytes => createHash("sha256").update(bytes).digest("hex");
const applicationFile = new URL("./fixtures/bl07-maintained-application.mjs", import.meta.url);
const executable = fileURLToPath(new URL("./fixtures/bl07-maintained-entry.mts", import.meta.url));
const outputs = '["label","caption","step","order","selected"].map(id => document.getElementById(id)?.textContent)';
const counts = text => `(globalThis.countWork ?? []).filter(job => job.text === ${JSON.stringify(text)}).length`;
const calls = name => `(globalThis.graphCalls?.${name} ?? 0)`;
const textAt = (id, text) => `document.getElementById(${JSON.stringify(id)}).textContent === ${JSON.stringify(text)}`;

async function edit(browser, value) {
  await browser.evaluate(`(() => {
    const draft = document.getElementById("draft");
    draft.value = ${JSON.stringify(value)};
    draft.dispatchEvent(new InputEvent("input", {bubbles: true}));
  })()`);
}
async function finish(browser, text, name, result) {
  await browser.evaluate(`countWork.findLast(job => job.text === ${JSON.stringify(text)} && job.name === ${JSON.stringify(name)})
    .finish(${JSON.stringify(result) ?? ""})`);
}
async function step(browser, text, value) {
  await browser.evaluate(`streamWork.findLast(job => job.text === ${JSON.stringify(text)}).emit(${JSON.stringify(value)})`);
}
async function warm(browser, url, visitor) {
  await browser.command("Network.enable");
  const tracked = Object.fromEntries(["requestWillBeSent", "dataReceived", "webSocketFrameSent", "webSocketFrameReceived"].map(event => {
    const records = [];
    browser.events.set("Network." + event, records);
    return [event, records];
  }));
  await browser.command("Network.setExtraHTTPHeaders", {headers: {"x-writing-visitor": visitor}});
  await browser.command("Page.enable");
  await browser.command("Page.navigate", {url});
  await browser.until(`globalThis.__p14?.phase === "ready" && ${counts("one two")} === 2`, visitor + " initial demand");
  assert.deepEqual(await browser.evaluate(outputs), ["Counting", "waiting", "pending", "waiting", "backup"]);
  await browser.evaluate('globalThis.peers = ["draft", "label", "caption", "step", "order"].map(id => document.getElementById(id))');
  return () => Object.values(tracked).map(records => records.length);
}

test("BL07-A qualifies cross-Library maintained execution in an ordinary Application release", {timeout: 60_000}, async t => {
  const dir = await mkdtemp(join(process.cwd(), ".bl07-maintained-"));
  const specimen = await import(applicationFile.href);
  let host;
  try {
    const applicationBytes = await readFile(applicationFile);
    const application = digest(applicationBytes), receiver = load_installed_hosted_generation().id;
    const engine = internal_livemap_aggregate_authority(locus_map_internal(specimen.locus));
    const graph = projected_value_from_hson_node(engine.systemRoot(engine.interactionSystem()));
    const draft = interaction_descriptors_from_root(graph).map(fromEventCarrier).find(spec => spec.key === "EDIT_DRAFT");
    assert.ok(draft);
    const composition = document_authoring.compose("page", document_authoring.parse(specimen.page),
      (_, name) => validate_part_member(name, admit_projected_value(specimen.panel)),
      ({library, path}) => (library === "seed" ? specimen.seed : library === "other" ? {text: "other"} : specimen.fallback[library])[path[0]]);
    const project = ts.createProgram([executable], {strict: true, target: ts.ScriptTarget.ES2022,
      module: ts.ModuleKind.NodeNext, skipLibCheck: true, types: []});
    assert.deepEqual(ts.getPreEmitDiagnostics(project), []);
    const bindings = {local: "stats", projectedText: {draft: {id: "draft-seed", member: "text"}},
      projectedData: {policy: "policy"}, queries: {}, uses: [
        {id: "label", from: "?{summary «label»}"}, {id: "caption", from: "?{caption «text»}"},
        {id: "step", from: "?{summary «step»}"}, {id: "order", from: "?{caption «order»}"},
        {id: "selected", from: "?{summary «selected»}"}, {id: "origin", from: "?{caption «origin»}"},
        {id: "count-only", from: "?{caption «countOnly»}"},
      ]};
    const authoring = {libraries: specimen.libraries, typescript: ts, project, entry: project.getSourceFile(executable),
      edit: {name: draft.key, binding: browserLocalBinding(draft), source: 0, field: "text"}};
    const {document, plan, asset} = await build_hosted_executable({
      application: specimen.application, path: "/", applicationBytes, composition, bindings, authoring,
    });
    const parsed = JSON.parse(plan);
    assert.deepEqual(parsed.graph.libraries.map(({name}) => name), Object.keys(specimen.libraries));
    assert.deepEqual(parsed.graph.libraries[0].members, ["count", "note", "lines", "progress"]);
    assert.equal(parsed.graph.copies.length, 4);
    assert.doesNotThrow(() => compileBrowserExecutable(composition, bindings, {...authoring,
      libraries: {...specimen.libraries, stats: specimen.libraries.stats.replace(/>\s*$/u,
        'sibling ?{local:COUNT_LABEL(?{bridge «snapshot.count»}) OR "sibling"}>')},
    }));
    const reject = (library, source, error) => assert.throws(() => compileBrowserExecutable(composition, bindings,
      {...authoring, libraries: {...specimen.libraries, [library]: source}}), error);
    reject("bridge", "<words ?{ summary «label» OR 0 }>", /dependency cycle/i);
    reject("bridge", "<words ?{ stats «count» OR ?{caption «text»} }>", /dependency cycle/i);
    reject("stats", specimen.libraries.stats.replace('note "visitor Data"', 'count "second writer"'), /duplicate/i);
    reject("stats", specimen.libraries.stats.replace("OR 0", 'OR "zero"'), /fallback does not satisfy/i);
    reject("stats", specimen.libraries.stats.replace("OR 0", "OR ?{stats «note»}"), /fallback does not satisfy/i);
    reject("bridge", "<words ?{ stats «count» OR ^{item} }>", /fallback|operand|expected|unexpected/i);
    reject("bridge", "<words ?{ stats «count» OR ?{hidden «value»} }>", /disclosed/i);
    const overlap = JSON.parse(plan);
    overlap.graph.copies.push({...overlap.graph.copies[0], library: "stats", key: "count"});
    assert.throws(() => browserLocalPlan(overlap), /graph/i);
    assert.throws(() => compileBrowserExecutable(composition, {...bindings, projectedData: {stats: "policy"}}, authoring), /conflicting/i);
    await specimen.application.dispose();

    const execution = {plan: digest(plan), asset: digest(asset)};
    const proof = JSON.stringify({format: 1, receiver, application, path: "/", document, events: "authorized",
      execution, ordinaryCpuMsPerSecond: 2, economicalCpuMsPerSecond: 1, cpuBudgetMsPerSecond: 2});
    const route = {path: "/", document, events: "authorized", evidence: digest(proof), execution};
    const release = encode_hosted_release(receiver, [{name: "maintained-writing", entry: "application.mjs", digest: application, routes: [route]}]);
    const manifest = join(dir, "release.json");
    await Promise.all([
      writeFile(join(dir, "application.mjs"), applicationBytes), writeFile(join(dir, execution.plan + ".json"), plan),
      writeFile(join(dir, digest(proof) + ".json"), proof), writeFile(join(dir, "bootstrap-" + execution.asset + ".js"), asset),
      writeFile(manifest, release),
    ]);
    host = await start_node_hosted_release(manifest, digest(release), {port: 0});
    const url = host.httpUrl;
    const denied = await fetch(url);
    const ignition = (await denied.text()).match(/data-hson-ignition="([^"]+)"/);
    assert.ok(ignition);
    assert.equal(JSON.parse(Buffer.from(ignition[1], "base64url")).grant.standingExecution, undefined);
    const request = async (path, body) => {
      const response = await fetch(url + path, body === undefined ? undefined : {method: "POST", body: JSON.stringify(body)});
      assert.equal(response.status, 200);
      return response.json();
    };
    await withChrome(async a => {
      const trafficA = await warm(a, url, "visitor-a");
      const [id] = await request("/sessions");
      await withChrome(async b => {
        const trafficB = await warm(b, url, "visitor-b");
        const before = [trafficA(), trafficB()];
        for (const browser of [a, b]) {
          await finish(browser, "one two", "lines");
          assert.equal(await browser.evaluate(calls("label")), 0);
          await finish(browser, "one two", "count");
          await browser.until(textAt("caption", "[Deck: 2 words / 1 lines]"), "transitive caption");
          await browser.until(textAt("count-only", "count 2"), "nested copy demand does not wait for a sibling producer");
          await step(browser, "one two", 1);
          await browser.until(textAt("order", "count,note,lines,progress"), "whole Library read preserves authored order");
          assert.equal(await browser.evaluate(calls("label")), 1);
        }
        await step(a, "one two", 2);
        await a.until(textAt("step", "step 2"), "second successive publication");
        await step(a, "one two", 2);
        await a.until(`${calls("step")} === 3`, "equal successive publication supplies a fresh proof");
        assert.equal(await b.evaluate(calls("step")), 1);
        await edit(a, "old work");
        await a.until(`${counts("old work")} === 2`, "obsolete generation started");
        await edit(a, "new words");
        await a.until(`${counts("new words")} === 2`, "replacement starts before old promises settle");
        assert.equal(await a.evaluate(calls("caption")), 1);
        assert.deepEqual((await a.evaluate(outputs)).slice(0, 3), ["Deck: 2 words / 1 lines", "[Deck: 2 words / 1 lines]", "step 2"]);
        await finish(a, "new words", "count");
        assert.equal(await a.evaluate(calls("label")), 1);
        await finish(a, "new words", "lines");
        await a.until(`${calls("caption")} === 2`, "equal values renew transitive freshness");
        await finish(a, "old work", "lines", 99);
        await finish(a, "old work", "count", 99);
        assert.equal(await a.evaluate(calls("label")), 2);
        assert.equal(await b.evaluate(calls("label")), 1);
        await a.until('streamWork.filter(job => job.cancelled).length === 2', "displaced streams cancelled");
        assert.deepEqual([trafficA(), trafficB()], before);
        assert.equal((await request("/authority")).rev, 0);
        assert.deepEqual((await request("/authority")).stats, specimen.fallback.stats);

        const independent = await request("/authority", {unrelated: "different authority"});
        for (const browser of [a, b]) {
          await browser.until(`__p14.realizedRev === ${independent.rev}`, "unrelated authorization position");
          assert.equal(await browser.evaluate(calls("caption")), browser === a ? 2 : 1);
          assert.ok(await browser.evaluate("peers.every(peer => document.getElementById(peer.id) === peer)"));
        }
        for (const browser of [a, b]) {
          await browser.evaluate('originWork[0].finish("authorized origin")');
          await browser.until(textAt("origin", "authorized origin"), "first ordinary OR selection is accepted");
        }
        const config = {prefix: "New", waiting: "Counting", backup: "backup", optional: 0, origin: 1};
        await request("/authority", {policy: config});
        for (const browser of [a, b]) {
          await browser.until(textAt("caption", "[New: 2 words / 1 lines]"), "mixed authority and visitor operands");
          assert.equal((await browser.evaluate(outputs))[4], "0");
        }
        const fresh = await fetch(url, {headers: {"x-writing-visitor": "visitor-b"}});
        const carrier = (await fresh.text()).match(/data-hson-ignition="([^"]+)"/);
        assert.ok(carrier);
        assert.equal(JSON.parse(Buffer.from(carrier[1], "base64url")).grant.standingExecution, execution.plan);
        for (const browser of [a, b]) {
          await browser.until('originWork.length === 2 && originWork[1].value === 1', "primary arm replacement pending");
          assert.ok(await browser.evaluate(textAt("origin", "authorized origin")));
        }
        const {origin: _primary, ...fallbackOnly} = config;
        await request("/authority", {policy: fallbackOnly});
        for (const browser of [a, b]) {
          await browser.until('originWork.length === 3 && originWork[2].value === 1', "equal OR fallback starts a fresh attempt");
          await browser.evaluate('originWork[1].finish("withdrawn origin")');
          assert.ok(await browser.evaluate(textAt("origin", "origin waiting")));
          await browser.evaluate('originWork[2].finish("independent fallback")');
          await browser.until(textAt("origin", "independent fallback"), "independent fallback may authorize new work");
        }
        await request("/authority", {policy: {...config, prefix: 17, waiting: false, optional: false}});
        for (const browser of [a, b]) {
          await browser.until(textAt("caption", "waiting"), "invalid authority withdraws both result and transitive consequence");
          assert.deepEqual((await browser.evaluate(outputs)).slice(0, 2), ["", "waiting"]);
          assert.equal((await browser.evaluate(outputs))[4], "false");
          assert.equal(await browser.evaluate(calls("caption")), browser === a ? 3 : 2);
        }
        await request("/authority", {policy: {...config, optional: null}});
        for (const browser of [a, b]) {
          await browser.until(textAt("caption", "[New: 2 words / 1 lines]"), "same valid input after invalidation makes new proof");
          assert.equal((await browser.evaluate(outputs))[4], "null");
        }
        await step(b, "one two", "invalid output");
        await b.until(textAt("step", "pending"), "invalid later publication withdraws the accepted dependent");
        assert.equal(await b.evaluate(calls("step")), 1);
        assert.equal((await b.evaluate(outputs))[3], "waiting");
        assert.ok(await b.evaluate(textAt("count-only", "count 2")));
        assert.equal(await b.evaluate(calls("countOnly")), 1);

        await request("/authority", {policy: JSON.parse(specimen.seed.policy)});
        await a.until(textAt("caption", "[Deck: 2 words / 1 lines]"), "original authority restored");
        await edit(a, "pending withdrawal");
        await a.until(`${counts("pending withdrawal")} === 2`, "work pending before withdrawal");
        assert.ok((await request("/standing", {id, granted: false})).rev > 0);
        await a.until(`__p14.phase === "ready" && ${textAt("label", "Counting")}`, "grant withdrawal");
        await finish(a, "pending withdrawal", "count", 999);
        await finish(a, "pending withdrawal", "lines", 999);
        assert.deepEqual(await a.evaluate(outputs), ["Counting", "waiting", "pending", "waiting", "backup"]);
        assert.equal((await b.evaluate(outputs))[0], "Deck: 2 words / 1 lines");
        await request("/standing", {id, granted: true});
        await a.until(`${counts("one two")} === 4`, "regrant starts new work from the original draft");
        await finish(a, "one two", "count");
        await finish(a, "one two", "lines");
        await a.until(textAt("caption", "[Deck: 2 words / 1 lines]"), "fresh proof after regrant");
        await edit(a, "disposed work");
        await a.until(`${counts("disposed work")} === 2`, "work pending before disposal");
        await a.evaluate('dispatchEvent(new PageTransitionEvent("pagehide", {persisted: false}))');
        await a.until('__p14.phase === "disposed" && streamWork.at(-1).cancelled', "attachment releases its pending stream");
        await finish(a, "disposed work", "count", 999);
        await finish(a, "disposed work", "lines", 999);
        assert.equal((await a.evaluate(outputs))[0], "Counting");
        assert.equal((await b.evaluate(outputs))[0], "Deck: 2 words / 1 lines");
        await edit(b, "retained recovery");
        await b.until(`${counts("retained recovery")} === 2 && streamWork.some(job => job.text === "retained recovery")`,
          "ordinary standing Data inputs are ready before suspension");
        await b.evaluate('dispatchEvent(new PageTransitionEvent("pagehide", {persisted: true}))');
        await b.until('__p14.phase === "suspended"', "standing Data publication suspends with the feed");
        await finish(b, "retained recovery", "count", 6);
        await finish(b, "retained recovery", "lines", 3);
        await step(b, "retained recovery", 42);
        assert.deepEqual(await b.evaluate(outputs), ["Counting", "waiting", "pending", "waiting", "backup"]);
        await b.evaluate('dispatchEvent(new PageTransitionEvent("pageshow", {persisted: true}))');
        await b.until(`__p14.phase === "ready" && ${textAt("caption", "[Deck: 6 words / 3 lines]")}`,
          "the original authorized standing work publishes on verified recovery");
        assert.equal(await b.evaluate(counts("retained recovery")), 2);
        assert.equal(await b.evaluate('streamWork.filter(job => job.text === "retained recovery" && !job.cancelled).length'), 1);
        t.diagnostic(JSON.stringify({assetBytes: asset.length, brotliBytes: brotliCompressSync(asset).length,
          planBytes: Buffer.byteLength(plan), localTraffic: [0, 0], localRevisions: await Promise.all([a, b]
            .map(browser => browser.evaluate("__p14.metrics.localRevision")))}));
      });
    });
  } finally {
    await host?.dispose();
    await specimen.application.dispose();
    await rm(dir, {recursive: true, force: true});
  }
});
