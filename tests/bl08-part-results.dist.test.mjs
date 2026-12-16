import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import ts from "typescript";
import { Hson } from "../dist/index.js";
import { build_hosted_executable } from "../scripts/hosted-bootstrap-build.mjs";
import { withChrome } from "../scripts/pilot/chrome.mjs";
import { encode_hosted_release, start_node_hosted_release } from "../dist/api/livehost/node/livehost.node-hosted-release.js";
import { load_installed_hosted_generation } from "../dist/api/livehost/node/livehost.node-hosted-generation.js";
import { internal_livemap_aggregate_authority } from "../dist/api/livemap/livemap.internal.js";
import { locus_map_internal } from "../dist/internal/governor-maps.js";
import { projected_value_from_hson_node } from "../dist/core/projected-value-graph.js";
import { admit_projected_value } from "../dist/core/projected-value-admission.js";
import { interaction_descriptors_from_root } from "../dist/internal/interaction-partitions.js";
import { fromEventCarrier } from "../dist/api/livemap/closed/events-core.js";
import { authoredOccurrenceBinding } from "../dist/api/livemap/closed/browser-local-binding.js";
import { document_authoring } from "../dist/api/livemap/livemap.document.authoring.js";
import { validate_part_member } from "../dist/api/livemap/livemap.parts.js";

const digest = source => createHash("sha256").update(source).digest("hex");
const fixture = new URL("./fixtures/bl08-part-application.mjs", import.meta.url);
const executable = fileURLToPath(new URL("./fixtures/bl08-part-entry.mts", import.meta.url));

test("Complete Parts lower inline Events into separate one-shot hosted destinations", {timeout: 45_000}, async () => {
  assert.throws(() => Hson.part`<section hson:part
    <button event:pick={<hson:event on:click {local:SELECT}>}/>
    <button event:pick={<hson:event on:click {local:SELECT}>}/>
  />`, /duplicate inline/i);
  assert.throws(() => Hson.part`<button event:go={<hson:event on:click {local:SELECT}>}/>`, /definition root/i);
  assert.throws(() => Hson.part`<button hson:part event:go={<hson:event on:click :label:str=^{missing} {local:SELECT}>}/>`, /missing|binding/i);
  const specimen = await import(fixture);
  const directory = await mkdtemp(join(process.cwd(), ".bl08-parts-"));
  let host;
  try {
    const engine = internal_livemap_aggregate_authority(locus_map_internal(specimen.locus));
    const interactions = projected_value_from_hson_node(engine.systemRoot(engine.interactionSystem()));
    const specs = interaction_descriptors_from_root(interactions).map(fromEventCarrier);
    assert.deepEqual(specs.map(spec => spec.key), ["SELECT", "CAPTURE", "PING", "PING", "SELECT", "CAPTURE", "PING", "PING"]);
    const composition = document_authoring.compose("page", document_authoring.parse(specimen.page),
      (_, name) => validate_part_member(name, admit_projected_value(specimen[name])),
      ({library, path}) => library === "progress" ? 0 : specimen.initial[path[0]]);
    const project = ts.createProgram([executable], {strict: true, target: ts.ScriptTarget.ES2022,
      module: ts.ModuleKind.NodeNext, skipLibCheck: true, types: []});
    assert.deepEqual(ts.getPreEmitDiagnostics(project), []);
    const applicationBytes = await readFile(fixture);
    const receiver = load_installed_hosted_generation().id, application = digest(applicationBytes);
    const {document, plan, asset} = await build_hosted_executable({
      application: specimen.application, path: "/", applicationBytes, composition,
      bindings: {local: "answers", queries: {}, uses: [
        {id: "left", from: "?{answers «left»}"}, {id: "right", from: "?{answers «right»}"},
        {id: "left-x", from: "?{answers «leftX»}"}, {id: "right-x", from: "?{answers «rightX»}"},
        {id: "left-first", from: "?{answers «leftFirst»}"}, {id: "left-second", from: "?{answers «leftSecond»}"},
      ]},
      authoring: {source: '<left "Waiting" right "Waiting" leftX 0 rightX 0 leftFirst 0 leftSecond 0 rightFirst 0 rightSecond 0>', typescript: ts, project, entry: project.getSourceFile(executable),
        returns: specs.map((spec, index) => ({
          name: spec.key, binding: authoredOccurrenceBinding(spec), library: "answers", key: ["left", "leftX", "leftFirst", "leftSecond", "right", "rightX", "rightFirst", "rightSecond"][index],
        }))},
    });
    await specimen.application.dispose();
    assert.equal(JSON.parse(plan).graph.returns.length, 8);
    assert.ok(!plan.includes("Left") && !plan.includes("Right"));
    const execution = {plan: digest(plan), asset: digest(asset)};
    const evidence = JSON.stringify({format: 1, receiver, application, path: "/", document, events: "authorized",
      execution, ordinaryCpuMsPerSecond: 2, economicalCpuMsPerSecond: 1, cpuBudgetMsPerSecond: 2});
    const release = encode_hosted_release(receiver, [{name: "part-results", entry: "application.mjs", digest: application,
      routes: [{path: "/", document, events: "authorized", evidence: digest(evidence), execution}]}]);
    const manifest = join(directory, "release.json");
    await Promise.all([
      writeFile(join(directory, "application.mjs"), applicationBytes), writeFile(join(directory, execution.plan + ".json"), plan),
      writeFile(join(directory, digest(evidence) + ".json"), evidence),
      writeFile(join(directory, "bootstrap-" + execution.asset + ".js"), asset), writeFile(manifest, release),
    ]);
    host = await start_node_hosted_release(manifest, digest(release), {port: 0});
    const url = host.httpUrl;
    const ignition = async headers => {
      const response = await fetch(url, {headers});
      const carrier = (await response.text()).match(/data-hson-ignition="([^"]+)"/);
      assert.ok(carrier);
      return JSON.parse(Buffer.from(carrier[1], "base64url")).grant;
    };
    assert.equal((await ignition({})).standingExecution, undefined);
    assert.equal((await ignition({"x-writer": "writer"})).standingExecution, execution.plan);
    await withChrome(async browser => {
      await browser.command("Network.enable");
      await browser.command("Network.setExtraHTTPHeaders", {headers: {"x-writer": "writer"}});
      await browser.command("Page.enable");
      await browser.command("Page.navigate", {url});
      await browser.until('globalThis.__p14?.phase === "ready"', "authorized Part delivery");
      await browser.evaluate('globalThis.buttons = [...document.querySelectorAll("button")]; buttons[0].click(); buttons[1].dispatchEvent(new MouseEvent("click",{clientX:9})); buttons[0].click()');
      await browser.until('globalThis.jobs?.length === 3', "independent lexical occurrences");
      assert.deepEqual(await browser.evaluate('delivery'), ["select Left 0", "capture 0", "select Right 9", "capture 9", "select Left 0", "capture 0"]);
      assert.equal(await browser.evaluate('document.querySelector("#right-x").textContent'), "9");
      assert.deepEqual(await browser.evaluate('["#left-first","#left-second"].map(id => document.querySelector(id).textContent)'), ["5", "6"]);
      assert.deepEqual(await browser.evaluate('jobs.map(job => job.label)'), ["Left", "Right", "Left"]);
      await browser.evaluate('jobs[1].finish("right result"); jobs[0].finish("stale")');
      await browser.until('document.querySelector("#right").textContent === "right result"', "right owns its result");
      assert.equal(await browser.evaluate('document.querySelector("#left").textContent'), "Waiting");
      const changed = await (await fetch(url + "/progress", {method: "POST"})).json();
      await browser.until(`__p14.realizedRev === ${changed.rev}`, "unrelated authority update");
      const moved = await fetch(url + "/move", {method: "POST"});
      assert.equal(moved.status, 200);
      const position = await moved.json();
      await browser.until(`__p14.realizedRev === ${position.rev}`, "retained move realized");
      await withChrome(async fresh => {
        await fresh.command("Network.enable");
        await fresh.command("Network.setExtraHTTPHeaders", {headers: {"x-writer": "writer"}});
        await fresh.command("Page.enable");
        await fresh.command("Page.navigate", {url});
        await fresh.until('globalThis.__p14?.phase === "ready"', "fresh cut after a movement");
        await fresh.evaluate('document.querySelector("button").click()');
        assert.equal(await fresh.evaluate('__p14.metrics.registeredEvents'), 8);
        await fresh.until('globalThis.jobs?.length === 1 && jobs[0].label === "Right"', "fresh moved Event has its original binding");
        await fresh.evaluate('jobs[0].finish("fresh right")');
        await fresh.until('document.querySelector("#right").textContent === "fresh right"', "fresh result uses the original destination");
        assert.equal(await fresh.evaluate('document.querySelector("#left").textContent'), "Waiting");
      });
      await browser.evaluate('jobs[2].finish("left result")');
      await browser.until('document.querySelector("#left").textContent === "left result"', "retained Part completes");
      assert.ok(await browser.evaluate('buttons.every((button, index) => button === document.querySelectorAll("button")[1 - index])'));
      await browser.evaluate('buttons[0].click()');
      await browser.until('jobs.length === 4', "pending before replacement");
      const replaced = await fetch(url + "/replace", {method: "POST"});
      assert.equal(replaced.status, 200);
      const {rev} = await replaced.json();
      await browser.until(`__p14.realizedRev === ${rev}`, "replacement realized");
      await browser.evaluate('jobs[3].finish("obsolete"); document.querySelectorAll("button")[1].click()');
      assert.equal(await browser.evaluate('jobs.length'), 4);
      assert.equal(await browser.evaluate('document.querySelector("#left").textContent'), "Waiting");
      assert.ok(await browser.evaluate('buttons[0] !== document.querySelectorAll("button")[1] && buttons[1] === document.querySelector("button")'));
      await browser.evaluate('buttons[1].click()');
      await browser.until('jobs.length === 5', "pending before disposal");
      await browser.evaluate('dispatchEvent(new PageTransitionEvent("pagehide", {persisted: false})); jobs[4].finish("obsolete")');
      await browser.until('__p14.phase === "disposed"', "disposed");
      assert.equal(await browser.evaluate('document.querySelector("#left")?.textContent'), "Waiting");
    });
  } finally {
    await host?.dispose();
    await specimen.application.dispose();
    await rm(directory, {recursive: true, force: true});
  }
});
