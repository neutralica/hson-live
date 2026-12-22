import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import { brotliCompressSync } from "node:zlib";
import ts from "typescript";
import { Hson, hsonLiveMap } from "../dist/index.js";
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

const digest = bytes => createHash("sha256").update(bytes).digest("hex");
const appSource = new URL("./fixtures/bl06-writing-application.mjs", import.meta.url);
const executable = fileURLToPath(new URL("./fixtures/bl06-writing-entry.mts", import.meta.url));
const labels = '["title","words","total"].map(id => document.getElementById(id).textContent)';
const edits = value => `(() => {
  const draft = document.getElementById("draft");
  draft.value = ${JSON.stringify(value)};
  draft.dispatchEvent(new InputEvent("input", {bubbles: true}));
})()`;
const pending = text => `(globalThis.writingWork ?? []).filter(job => job.text === ${JSON.stringify(text)}).length === 2`;

test("BL06-III authored writing graph links positional exports for two independent hosted visitors", {timeout: 45000}, async t => {
  const dir = await mkdtemp(join(process.cwd(), ".bl06-writing-"));
  const specimen = await import(appSource.href);
  let host;
  try {
    const appBytes = await readFile(appSource);
    const application = digest(appBytes), receiver = load_installed_hosted_generation().id;
    const engine = internal_livemap_aggregate_authority(locus_map_internal(specimen.locus));
    const interactionRoot = projected_value_from_hson_node(engine.systemRoot(engine.interactionSystem()));
    const edit = interaction_descriptors_from_root(interactionRoot).map(fromEventCarrier).find(spec => spec.key === "EDIT_DRAFT");
    assert.ok(edit);
    const composition = document_authoring.compose("page", document_authoring.parse(specimen.page),
      (_, name) => validate_part_member(name, admit_projected_value(specimen.parts[name])),
      ({library, member, path}) => library === "seed" ? specimen.seed[path[0]]
        : member === "title" ? specimen.initial.summary : specimen.initial[path[0]]);
    const project = ts.createProgram([executable], {strict: true, target: ts.ScriptTarget.ES2022,
      module: ts.ModuleKind.NodeNext, skipLibCheck: true, types: []});
    assert.deepEqual(ts.getPreEmitDiagnostics(project), []);
    const entry = project.getSourceFile(executable);
    const options = {local: "stats", projectedText: {draft: {id: "draft-seed", member: "text"}}, queries: specimen.queries,
      uses: [{id: "title", from: "?{view/title}"}, {id: "words", from: "?{stats «count»}"}, {id: "total", from: "?{stats «count»}"}]};
    const authored = {source: specimen.stats, typescript: ts, project, entry,
      edit: {name: edit.key, binding: browserLocalBinding(edit), source: 0, field: "text"}};
    const {document, plan, asset} = await build_hosted_executable({application: specimen.application,
      path: "/", applicationBytes: appBytes, composition, bindings: options, authoring: authored});
    const obsolete = hsonLiveMap.create({
      page: { document: Hson.document`<textarea event:edit={<hson:event on:input str:argument_value=^{input.target.value}
        {local:EDIT_DRAFT(<'value' ^{argument_value}>)}>}/>` },
    });
    const obsoleteEngine = internal_livemap_aggregate_authority(obsolete);
    const obsoleteRoot = projected_value_from_hson_node(obsoleteEngine.systemRoot(obsoleteEngine.interactionSystem()));
    const obsoleteEdit = interaction_descriptors_from_root(obsoleteRoot).map(fromEventCarrier).find(spec => spec.key === edit.key);
    assert.ok(obsoleteEdit);
    await assert.rejects(build_hosted_executable({ application: specimen.application, path: "/", applicationBytes: appBytes,
      composition, bindings: options, authoring: { ...authored, edit: { ...authored.edit, binding: browserLocalBinding(obsoleteEdit) } },
    }), /reviewed draft edit requires a single element input value/);
    assert.deepEqual(JSON.parse(plan).graph.sites.map(({key, name}) => [key, name]),
      [["count", "COUNT_WORDS"], ["lines", "LINES"], ["summary", "LABEL"]]);
    assert.throws(() => compileBrowserExecutable(composition, options, {
      ...authored, source: specimen.stats.replace('?{stats «count»}', '?{stats «summary»}'),
    }), /graph/i);
    assert.throws(() => compileBrowserExecutable(composition, options, {
      ...authored, source: specimen.stats.replace("COUNT_WORDS", "UNLINKED"),
    }), /static executable export/i);
    assert.throws(() => compileBrowserExecutable(composition, options, {
      ...authored, source: specimen.stats.replace("OR 0", 'OR "0"'),
    }), /fallback does not satisfy/i);
    await specimen.application.dispose();

    const execution = {plan: digest(plan), asset: digest(asset)};
    const proof = JSON.stringify({format: 1, receiver, application, path: "/", document, events: "authorized",
      execution, ordinaryCpuMsPerSecond: 2, economicalCpuMsPerSecond: 1, cpuBudgetMsPerSecond: 2});
    const route = {path: "/", document, events: "authorized", evidence: digest(proof), execution};
    const release = encode_hosted_release(receiver, [{name: "writing", entry: "deck.mjs", digest: application, routes: [route]}]);
    const manifest = join(dir, "release.json");
    await Promise.all([
      writeFile(join(dir, "deck.mjs"), appBytes), writeFile(join(dir, execution.plan + ".json"), plan),
      writeFile(join(dir, digest(proof) + ".json"), proof), writeFile(join(dir, "bootstrap-" + execution.asset + ".js"), asset),
      writeFile(manifest, release),
    ]);
    host = await start_node_hosted_release(manifest, digest(release), {port: 0});
    const url = host.httpUrl;
    const response = await fetch(url, {headers: {"x-writing-visitor": "writer-a"}});
    const ignition = (await response.text()).match(/data-hson-ignition="([^"]+)"/);
    assert.ok(ignition);
    assert.equal(JSON.parse(Buffer.from(ignition[1], "base64url")).grant.standingExecution, execution.plan);
    const denied = await fetch(url, {headers: {"x-writing-visitor": "denied"}});
    const deniedIgnition = (await denied.text()).match(/data-hson-ignition="([^"]+)"/);
    assert.ok(deniedIgnition);
    assert.equal(JSON.parse(Buffer.from(deniedIgnition[1], "base64url")).grant.standingExecution, undefined);
    const sessions = async () => (await fetch(url + "/sessions")).json();
    async function warm(browser, name) {
      await browser.command("Network.enable");
      const traffic = Object.fromEntries(["requestWillBeSent", "dataReceived", "webSocketFrameSent", "webSocketFrameReceived"]
        .map(event => {
          const records = [];
          browser.events.set("Network." + event, records);
          return [event, records];
        }));
      await browser.command("Network.setExtraHTTPHeaders", {headers: {"x-writing-visitor": name}});
      await browser.command("Page.enable");
      await browser.command("Page.navigate", {url});
      try {
        await browser.until(`globalThis.__p14?.phase === "ready" && ${pending("one two")}`, name + " initial demand");
      } catch (cause) {
        t.diagnostic(JSON.stringify(await browser.evaluate('({phase:globalThis.__p14?.phase, errors:globalThis.__p14?.errors, attempts:globalThis.writingWork?.map(job=>job.text), seed:document.getElementById("draft-seed")?.textContent, metrics:globalThis.__p14?.metrics})')));
        throw cause;
      }
      assert.deepEqual(await browser.evaluate(labels), ["Counting", "0", "0"]);
      await browser.evaluate('globalThis.writingPeers = ["draft", "title", "words", "total"].map(id => document.getElementById(id))');
      return () => Object.values(traffic).map(records => records.length);
    }
    async function finish(browser, text, name, stale) {
      await browser.evaluate(`writingWork.findLast(job => job.text === ${JSON.stringify(text)} && job.name === ${JSON.stringify(name)})
        .finish(${stale ?? ""})`);
    }
    await withChrome(async a => {
      const aNet = await warm(a, "writer-a");
      const [id] = await sessions();
      await withChrome(async b => {
        const bNet = await warm(b, "writer-b");
        const before = [aNet(), bNet()];
        for (const browser of [a,b]) {
          await finish(browser, "one two", "lines");
          assert.deepEqual(await browser.evaluate(labels), ["Counting", "0", "0"]);
          await finish(browser, "one two", "words");
          await browser.until(`${labels}[0] === "2 words / 1 line"`, "dependent label");
        }
        await a.evaluate(edits("three\nfour five"));
        await a.until(pending("three\nfour five"), "independent draft edit starts both counters");
        await a.evaluate(edits("one"));
        await finish(a, "three\nfour five", "words", 999);
        await finish(a, "three\nfour five", "lines", 99);
        await a.until(pending("one"), "latest edited draft starts after displaced work");
        assert.deepEqual(await a.evaluate(labels), ["2 words / 1 line", "2", "2"]);
        await finish(a, "one", "lines");
        await finish(a, "one", "words");
        await a.until(`JSON.stringify(${labels}) === '["1 word / 1 line","1","1"]'`, "one result updates the two Parts and Query heading");
        assert.deepEqual(await b.evaluate(labels), ["2 words / 1 line", "2", "2"]);
        assert.deepEqual([aNet(), bNet()], before);
        for (const browser of [a,b]) {
          assert.ok(await browser.evaluate('writingPeers.every(peer => document.getElementById(peer.id) === peer)'));
          assert.equal(await browser.evaluate('__p14.acceptedRev'), 0);
        }
        t.diagnostic(JSON.stringify({localPublications: await Promise.all([a,b].map(browser => browser.evaluate('__p14.metrics.localRevision'))),
          localTraffic: [aNet(), bNet()].map((traffic, index) => traffic.map((count, kind) => count - before[index][kind])),
          authorityRevisions: [0,0]}));
        await a.evaluate(edits("pending"));
        await a.until(pending("pending"), "pending work before withdrawal");
        const response = await fetch(url + "/standing", {method: "POST", body: JSON.stringify({id, granted: false})});
        assert.equal(response.status, 200);
        assert.equal((await response.json()).rev, 0);
        await a.until(`__p14.phase === "ready" && ${labels}[0] === "Counting"`, "withdrawal returns to independent fallback");
        await finish(a, "pending", "lines", 99);
        await finish(a, "pending", "words", 99);
        assert.deepEqual(await a.evaluate(labels), ["Counting", "0", "0"]);
        assert.deepEqual(await b.evaluate(labels), ["2 words / 1 line", "2", "2"]);
        const fresh = await fetch(url + "/standing", {method: "POST", body: JSON.stringify({id, granted: true})});
        assert.equal(fresh.status, 200);
        await a.until('writingWork.filter(job => job.text === "one two").length === 4', "regrant demands equal inputs anew");
        await finish(a, "one two", "lines");
        assert.deepEqual(await a.evaluate(labels), ["Counting", "0", "0"]);
        await finish(a, "one two", "words");
        await a.until(`${labels}[0] === "2 words / 1 line"`, "fresh writers restore the equal result");
        assert.deepEqual(await b.evaluate(labels), ["2 words / 1 line", "2", "2"]);
        assert.deepEqual(bNet(), before[1]);
      });
    });
    t.diagnostic(JSON.stringify({assetBytes: asset.length, brotli: brotliCompressSync(asset).length, planBytes: Buffer.byteLength(plan)}));
  } finally {
    await host?.dispose();
    await specimen.application.dispose();
    await rm(dir, {recursive: true, force: true});
  }
});
