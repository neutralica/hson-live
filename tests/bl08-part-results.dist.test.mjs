import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { createHash } from "node:crypto";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import ts from "typescript";
import { Hson, hsonTransform } from "../dist/index.js";
import { packTerm } from "../dist/api/livemap/closed/document-term.js";
import { build_hosted_executable } from "../scripts/hosted-bootstrap-build.mjs";
import { withChrome } from "../scripts/pilot/chrome.mjs";
import { encode_hosted_release } from "../dist/api/livehost/node/livehost.node-hosted-release.js";
import { load_installed_hosted_generation } from "../dist/api/livehost/node/livehost.node-hosted-generation.js";
import { internal_livemap_aggregate_authority } from "../dist/api/livemap/livemap.internal.js";
import { locus_map_internal } from "../dist/internal/governor-maps.js";
import { projected_value_from_hson_node } from "../dist/core/projected-value-graph.js";
import { admit_projected_value } from "../dist/core/projected-value-admission.js";
import { interaction_descriptors_from_root } from "../dist/internal/interaction-partitions.js";
import { fromEventCarrier } from "../dist/api/livemap/closed/events-core.js";
import { admit_data_input } from "../dist/api/data/hson-data.js";
import { action_event_arguments } from "../dist/internal/action-args.js";
import { browserLocalPlan } from "../dist/internal/browser-local-plan.js";
import { authoredOccurrenceBinding, pinHostedOccurrences } from "../dist/api/livemap/closed/browser-local-binding.js";
import { document_authoring } from "../dist/api/livemap/livemap.document.authoring.js";
import { validate_part_member } from "../dist/api/livemap/livemap.parts.js";

const term = source => JSON.stringify(packTerm(hsonTransform.fromHson(source).toNode().$_content[0]));
const digest = source => createHash("sha256").update(source).digest("hex");
const fixture = new URL("./fixtures/bl08-part-application.mjs", import.meta.url);
const executable = fileURLToPath(new URL("./fixtures/bl08-part-entry.mts", import.meta.url));

async function restartHostedRelease(manifest, reviewed) {
  const module = new URL("../dist/api/livehost/node/livehost.node-hosted-release.js", import.meta.url);
  const child = spawn(process.execPath, ["--input-type=module", "--eval", `
    import { start_node_hosted_release } from ${JSON.stringify(module.href)};
    const host = await start_node_hosted_release(process.argv[1], process.argv[2], {port: 0});
    process.on("message", async message => {
      if (message !== "dispose") return;
      await host.dispose();
      process.disconnect();
    });
    process.send({url: host.httpUrl});
  `, manifest, reviewed], {stdio: ["ignore", "inherit", "inherit", "ipc"]});
  const exited = once(child, "exit");
  const signal = AbortSignal.timeout(10_000);
  const message = once(child, "message", {signal});
  try {
    const [ready] = await Promise.race([message, exited.then(([code]) => { throw new Error("Restarted release exited: " + code); })]);
    return {httpUrl: ready.url, async dispose() {
      if (child.connected) child.send("dispose");
      assert.deepEqual(await exited, [0, null]);
    }};
  } catch (error) {
    child.kill();
    await exited;
    throw error;
  }
}

test("reviewed Event argument decoding retains exact positional and named Data", () => {
  const signature = {parameters: [
    {name: "value", type: {object: [{name: "zero", type: "num"}, {name: "label", type: "str"}]}},
    {name: "note", type: {union: ["null", "str"]}, optional: true},
  ]};
  const value = {zero: -0, label: ""};
  const read = payload => action_event_arguments(admit_data_input(payload), signature)?.materialize();
  assert.deepEqual(read([[value], []]), {value});
  assert.deepEqual(read([[value], [null]]), {value, note: null});
  assert.deepEqual(read({value, note: "named"}), {value, note: "named"});
  assert.throws(() => read([[], []]), /Missing Action argument value/);
  assert.throws(() => read([[value, value]]), /Invalid positional Action argument packet/);
  assert.throws(() => read([[value], [false]]), /Invalid Action argument note/);
  assert.throws(() => read({value, undeclared: 1}), /Extra Action argument/);
});

test("Complete Parts lower inline Events into separate one-shot hosted destinations", {timeout: 45_000}, async () => {
  assert.throws(() => Hson.part`<section hson:part
    <button event:pick={<hson:event on:click {local:SELECT()}>}/>
    <button event:pick={<hson:event on:click {local:SELECT()}>}/>
  />`, /duplicate inline/i);
  assert.throws(() => Hson.part`<button event:go={<hson:event on:click {local:SELECT()}>}/>`, /definition root/i);
  assert.throws(() => Hson.part`<button hson:part event:go={<hson:event on:click str:argument_label=^{missing} {local:SELECT(<'label' ^{argument_label}>)}>}/>`, /missing|binding/i);
  const specimen = await import(fixture);
  const directory = await mkdtemp(join(process.cwd(), ".bl08-parts-"));
  let host;
  try {
    const engine = internal_livemap_aggregate_authority(locus_map_internal(specimen.locus));
    const interactions = projected_value_from_hson_node(engine.systemRoot(engine.interactionSystem()));
    const specs = interaction_descriptors_from_root(interactions).map(fromEventCarrier);
    assert.deepEqual(specs.map(spec => spec.key), ["STANDALONE", "SELECT", "CAPTURE", "PING", "PING", "SELECT", "CAPTURE", "PING", "PING", "PREVIEW", "CONDITION", "PACKET", "WINDOW_KEY", "VIEWPORT"]);
    const composition = document_authoring.compose("page", document_authoring.parse(specimen.page),
      (_, name) => validate_part_member(name, admit_projected_value(specimen[name])),
      ({library, path}) => library === "progress" ? 0 : library === "draft" ? "seed" : specimen.initial[path[0]]);
    const project = ts.createProgram([executable], {strict: true, target: ts.ScriptTarget.ES2022,
      module: ts.ModuleKind.NodeNext, skipLibCheck: true, types: []});
    assert.deepEqual(ts.getPreEmitDiagnostics(project), []);
    const applicationBytes = await readFile(fixture);
    const receiver = load_installed_hosted_generation().id, application = digest(applicationBytes);
    const {document, plan, asset} = await build_hosted_executable({
      application: specimen.application, path: "/", applicationBytes, composition, extraction: ["predicate", "native-placement"],
      bindings: {local: "answers", queries: {}, uses: [
        {id: "left", from: "?{answers «left»}"}, {id: "right", from: "?{answers «right»}"},
        {id: "left-x", from: "?{answers «leftX»}"}, {id: "right-x", from: "?{answers «rightX»}"},
        {id: "condition-result", from: "?{answers «condition»}"}, {id: "packet-result", from: "?{answers «packetSummary»}"},
        {id: "standalone-result", from: "?{answers «standalone»}"}, {id: "window-result", from: "?{answers «windowKey»}"},
        {id: "viewport-result", from: "?{answers «viewport»}"},
        {id: "left-first", from: "?{answers «leftFirst»}"}, {id: "left-second", from: "?{answers «leftSecond»}"},
      ]},
      authoring: {source: `<left "Waiting" right "Waiting" leftX 0 rightX 0 leftFirst 0 leftSecond 0 rightFirst 0 condition 0 packetSummary ?{local:PACKET_SUMMARY(?{answers «packet»}) OR "Waiting"} standalone "Waiting" windowKey "Waiting" viewport 0 document ${JSON.stringify(term(specimen.initial.document))}>`, typescript: ts, project, entry: project.getSourceFile(executable),
        returns: specs.map((spec, index) => ({
          name: spec.key, binding: authoredOccurrenceBinding(spec), library: "answers", key: ["standalone", "left", "leftX", "leftFirst", "leftSecond", "right", "rightX", "rightFirst", "rightSecond", "document", "condition", "packet", "windowKey", "viewport"][index],
          ...([8, 11].includes(index) ? {absent: true} : {}),
          ...(spec.key === "PREVIEW" ? {document: {result: "document-result", input: {name: "snapshot", id: "document-input"}}} : {}),
        }))},
    });
    assert.throws(() => pinHostedOccurrences(browserLocalPlan(JSON.parse(plan)), specs),
      /reviewed one-shot Event occurrence is unavailable/i,
      "a conventional Document descriptor ID cannot establish authoring custody");
    const saved = JSON.stringify(specimen.locus.cut());
    assert.ok(specs.every(spec => saved.includes(spec.id)));
    await specimen.locus.stage(writer => writer.doc.must("page").at([1, 0]).asElement().move(0, 1));
    const savedAfterMove = JSON.stringify(specimen.locus.cut());
    await specimen.application.dispose();
    const reviewed = JSON.parse(plan);
    assert.equal(reviewed.graph.returns.length, 14);
    const duplicate = structuredClone(reviewed);
    duplicate.graph.returns[1].key = duplicate.graph.returns[5].key;
    assert.throws(() => browserLocalPlan(duplicate), /invalid authored browser executable graph/i);
    const overlapping = structuredClone(reviewed);
    const previewReturn = overlapping.graph.returns.find(site => site.name === "PREVIEW");
    const [, tag, id] = previewReturn.document.target;
    previewReturn.document.target = [[...previewReturn.document.input.role[0], 0, 0], tag, id];
    assert.throws(() => browserLocalPlan(overlapping), /invalid authored browser executable graph/i);
    assert.ok(!plan.includes("Left") && !plan.includes("Right"));
    const execution = {plan: digest(plan), asset: digest(asset)};
    const evidence = JSON.stringify({format: 1, receiver, application, path: "/", document, events: "authorized",
      execution, ordinaryCpuMsPerSecond: 2, economicalCpuMsPerSecond: 1, cpuBudgetMsPerSecond: 2});
    const release = encode_hosted_release(receiver, [{name: "part-results", entry: "application.mjs", digest: application,
      routes: [{path: "/", document, events: "authorized", evidence: digest(evidence), execution}]}]);
    const manifest = join(directory, "release.json");
    await Promise.all([
      writeFile(join(directory, "application.mjs"), applicationBytes), writeFile(join(directory, "saved-fixture-cut.json"), saved), writeFile(join(directory, execution.plan + ".json"), plan),
      writeFile(join(directory, digest(evidence) + ".json"), evidence),
      writeFile(join(directory, "bootstrap-" + execution.asset + ".js"), asset), writeFile(manifest, release),
    ]);
    const savedCut = join(directory, "saved-fixture-cut.json");
    await writeFile(savedCut, savedAfterMove);
    host = await restartHostedRelease(manifest, digest(release));
    await withChrome(async browser => {
      await browser.command("Network.enable");
      await browser.command("Network.setExtraHTTPHeaders", {headers: {"x-writer": "writer"}});
      await browser.command("Page.enable");
      await browser.command("Page.navigate", {url: host.httpUrl});
      await browser.until('globalThis.__p14?.phase === "ready"', "authorized portable restart after authored Part movement");
      assert.deepEqual(await browser.evaluate('[...document.querySelectorAll("section button")].map(button => button.textContent)'), ["Right", "Left"]);
      await browser.evaluate('document.querySelector("section button").click()');
      await browser.until('globalThis.jobs?.length === 1 && jobs[0].label === "Right"', "fresh authored registration after a portable move");
      await browser.evaluate('jobs[0].finish("restored right")');
      await browser.until('document.querySelector("#right").textContent === "restored right"', "restored Event keeps its reviewed destination");
      assert.equal(await browser.evaluate('document.querySelector("#left").textContent'), "Waiting");
    });
    await host.dispose();
    host = undefined;
    await writeFile(savedCut, saved);
    host = await restartHostedRelease(manifest, digest(release));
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
      await browser.evaluate('globalThis.buttons = [...document.querySelectorAll("section button")]; buttons[0].click(); buttons[1].dispatchEvent(new MouseEvent("click",{clientX:9})); buttons[0].click()');
      await browser.until('globalThis.jobs?.length === 3', "independent lexical occurrences");
      assert.deepEqual(await browser.evaluate('delivery'), ["select Left 0", "capture 0", "select Right 9", "capture 9", "select Left 0", "capture 0"]);
      assert.equal(await browser.evaluate('document.querySelector("#right-x").textContent'), "9");
      assert.deepEqual(await browser.evaluate('["#left-first","#left-second"].map(id => document.querySelector(id).textContent)'), ["5", "6"]);
      assert.deepEqual(await browser.evaluate('jobs.map(job => job.label)'), ["Left", "Right", "Left"]);
      assert.deepEqual(await browser.evaluate('partOutcomes'), ["Left pend", "Right pend", "Left pend"]);
      await browser.evaluate('jobs[1].finish("right result"); jobs[0].finish("stale")');
      await browser.until('document.querySelector("#right").textContent === "right result"', "right owns its result");
      assert.equal(await browser.evaluate('document.querySelector("#left").textContent'), "Waiting");
      assert.deepEqual(await browser.evaluate('partOutcomes.slice(-2)'), ["Right ok right result", "Left ok stale"]);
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
        assert.equal(await fresh.evaluate('__p14.metrics.registeredEvents'), 14);
        await fresh.until('globalThis.jobs?.length === 1 && jobs[0].label === "Right"', "fresh moved Event has its original binding");
        await fresh.evaluate('jobs[0].finish("fresh right")');
        await fresh.until('document.querySelector("#right").textContent === "fresh right"', "fresh result uses the original destination");
        assert.equal(await fresh.evaluate('document.querySelector("#left").textContent'), "Waiting");
      });
      await browser.evaluate('jobs[2].finish("left result")');
      await browser.until('document.querySelector("#left").textContent === "left result"', "retained Part completes");
      assert.ok(await browser.evaluate('buttons.every((button, index) => button === document.querySelectorAll("section button")[1 - index])'));
      await browser.evaluate('buttons[0].click()');
      await browser.until('jobs.length === 4', "pending before replacement");
      const replaced = await fetch(url + "/replace", {method: "POST"});
      assert.equal(replaced.status, 200);
      const {rev} = await replaced.json();
      await browser.until(`__p14.realizedRev === ${rev}`, "replacement realized");
      await browser.evaluate('jobs[3].finish("obsolete"); document.querySelectorAll("section button")[1].click()');
      assert.equal(await browser.evaluate('jobs.length'), 4);
      assert.ok(await browser.evaluate('partOutcomes.includes("Left ok left result") && !partOutcomes.includes("Left ok obsolete")'));
      await browser.evaluate('buttons[1].click(); jobs[4].fail()');
      await browser.until('partOutcomes.at(-1) === "Right fail"', "rejected one-shot delivers its authored failure outcome");
      assert.equal(await browser.evaluate('document.querySelector("#left").textContent'), "Waiting");
      assert.ok(await browser.evaluate('buttons[0] !== document.querySelectorAll("section button")[1] && buttons[1] === document.querySelector("button")'));
      await browser.evaluate('document.querySelector("#predicate").dispatchEvent(new MouseEvent("click",{clientX:6}))');
      assert.equal(await browser.evaluate('document.querySelector("#condition-result").textContent'), "0");
      await browser.evaluate('document.querySelector("#predicate").dispatchEvent(new MouseEvent("click",{clientX:7}))');
      await browser.until('document.querySelector("#condition-result").textContent === "7"', "matching native predicate publishes");
      const packetResult = 'document.querySelector("#packet-result").textContent';
      assert.equal(await browser.evaluate(packetResult), "Waiting");
      const firePacket = x => browser.evaluate(`document.querySelector("#packet").dispatchEvent(new MouseEvent("click", {clientX:${x}}))`);
      await firePacket(0);
      await browser.until(packetResult + ' === "Reviewed packet title,empty,count -0"', "maintained consumer reads the exact accepted frame");
      const errors = await browser.evaluate("__p14.errors.length");
      for (const x of [1, 2]) {
        await firePacket(x);
        await browser.until(`__p14.errors.length >= ${errors + x}`, "inadmissible structured return is rejected");
        assert.equal(await browser.evaluate(packetResult), "Reviewed packet title,empty,count -0");
      }
      await firePacket(3);
      await browser.until(packetResult + ' === "Replacement title,empty,count -0"', "qualified replacement reaches the dependent");
      await firePacket(4);
      await browser.until(packetResult + ' === "Explicit null title,empty,count null"', "explicit null remains distinct from initial absence");
      await firePacket(5);
      await browser.until(packetResult + ' === "Waiting"', "explicit clear restores the authored fallback");
      await firePacket(0);
      await browser.until(packetResult + ' === "Reviewed packet title,empty,count -0"', "new accepted frame qualifies after clear");
      await browser.evaluate(`document.dispatchEvent(new KeyboardEvent("keyup", {key: "A"}));
        window.dispatchEvent(new KeyboardEvent("keydown", {key: "B"}));
        visualViewport.dispatchEvent(new Event("resize"))`);
      await browser.until('document.querySelector("#standalone-result").textContent === "document A"', "Document-owned authored Event");
      await browser.until('document.querySelector("#window-result").textContent === "window B"', "Window listener keeps its Part ownership");
      await browser.until('Number(document.querySelector("#viewport-result").textContent) === visualViewport.width',
        "related native target supplies the checked scalar");
      const preview = () => browser.evaluate('document.querySelector("#preview").click()');
      await preview();
      await browser.until('globalThis.documents?.length === 1', "qualified Document operand");
      assert.equal(await browser.evaluate('documents[0].snapshot'), term('<p "seed"/>'));
      const draft = await fetch(url + "/draft", {method: "POST", body: "revised"});
      assert.equal(draft.status, 200);
      await browser.until('document.querySelector("#document-input p").textContent === "revised"', "new Document operand");
      await preview();
      await browser.until('documents.length === 2', "replacement Document work");
      assert.equal(await browser.evaluate('documents[1].snapshot'), term('<p "revised"/>'));
      await browser.evaluate(`documents[0].finish(${JSON.stringify(term('<p "obsolete"/>'))})`);
      assert.equal(await browser.evaluate('document.querySelector("#document-result").textContent'), "Document waiting");
      await browser.evaluate('globalThis.inputRole = document.querySelector("#document-input"); globalThis.resultRole = document.querySelector("#document-result")');
      async function exchangeRoles() {
        const moved = await fetch(url + "/exchange-document-roles", {method: "POST"});
        assert.equal(moved.status, 200);
        const {rev: movedRevision} = await moved.json();
        await browser.until(`__p14.realizedRev === ${movedRevision}`, "Document role move realized");
        assert.ok(await browser.evaluate('inputRole === document.querySelector("#document-input") && resultRole === document.querySelector("#document-result")'));
      }
      await exchangeRoles();
      assert.equal(await browser.evaluate('resultRole.nextElementSibling === inputRole'), true);
      const writer = {"x-writer": "writer"};
      const reviewed = (await ignition(writer)).documentRoles;
      assert.ok(reviewed?.length === 2 && reviewed.every(path => Array.isArray(path)));
      assert.equal((await ignition({})).documentRoles, undefined);
      await withChrome(async fresh => {
        await fresh.command("Network.enable");
        await fresh.command("Network.setExtraHTTPHeaders", {headers: writer});
        await fresh.command("Page.enable");
        await fresh.command("Page.navigate", {url});
        await fresh.until('globalThis.__p14?.phase === "ready"', "fresh cut with moved Document roles");
        assert.equal(await fresh.evaluate('document.querySelector("#document-result").nextElementSibling.id'), "document-input");
        await fresh.evaluate('document.querySelector("#preview").click()');
        await fresh.until('globalThis.documents?.length === 1', "fresh cut qualifies the moved operand");
        assert.equal(await fresh.evaluate('documents[0].snapshot'), term('<p "revised"/>'));
        await fresh.evaluate(`documents[0].finish(${JSON.stringify(term('<p "independent result"/>'))})`);
        await fresh.until('document.querySelector("#document-result").textContent === "independent result"', "fresh cut qualifies the moved destination");
        assert.equal(await fresh.evaluate('document.querySelector("#document-input").textContent'), "revised");
      });
      const schemaChecks = await browser.evaluate('__p14.metrics.schemaChecks');
      await browser.evaluate(`documents[1].finish(${JSON.stringify(term('<article <strong "accepted"/>/>'))})`);
      await browser.until('document.querySelector("#document-result article strong")?.textContent === "accepted"', "qualified Document result");
      assert.ok(await browser.evaluate(`__p14.metrics.schemaChecks > ${schemaChecks}`));
      await browser.evaluate('globalThis.resultPeer = document.querySelector("#document-result article")');
      await exchangeRoles();
      assert.ok(await browser.evaluate('inputRole.nextElementSibling === resultRole && resultPeer === resultRole.firstElementChild'));
      const nextDraft = await fetch(url + "/draft", {method: "POST", body: "another"});
      assert.equal(nextDraft.status, 200);
      await browser.until('document.querySelector("#document-input p").textContent === "another"', "independent authority update");
      assert.ok(await browser.evaluate('resultPeer === document.querySelector("#document-result article")'));
      await preview();
      await browser.until('documents.length === 3', "next Document attempt");
      await browser.evaluate(`documents[2].finish(${JSON.stringify(term('<script src="/unsafe"/>'))})`);
      await browser.until('__p14.errors.length > 0', "inadmissible Document return rejected");
      assert.equal(await browser.evaluate('document.querySelector("#document-result").textContent'), "accepted");
      await browser.evaluate('buttons[1].click()');
      await browser.until('jobs.length === 6', "pending before disposal");
      assert.ok(await browser.evaluate('resultPeer === document.querySelector("#document-result article")'));
      await preview();
      await browser.until('documents.length === 4', "pending Document work before equal replacement");
      const replacedDraft = await fetch(url + "/replace-draft", {method: "POST"});
      assert.equal(replacedDraft.status, 200);
      const draftRevision = (await replacedDraft.json()).rev;
      await browser.until(`__p14.realizedRev === ${draftRevision}`, "equal Document input replacement");
      await browser.evaluate(`documents[3].finish(${JSON.stringify(term('<p "obsolete equal"/>'))})`);
      assert.equal(await browser.evaluate('document.querySelector("#document-result").textContent'), "Document waiting");
      await preview();
      await browser.until('documents.length === 5', "fresh authorized Document input lifetime");
      assert.equal(await browser.evaluate('documents[4].snapshot'), term('<p "another"/>'));
      await browser.evaluate(`documents[4].finish(${JSON.stringify(term('<p "fresh result"/>'))})`);
      await browser.until('document.querySelector("#document-result").textContent === "fresh result"', "a new lifetime can publish");
      const changedFallback = await fetch(url + "/document-fallback", {method: "POST"});
      assert.equal(changedFallback.status, 200);
      await withChrome(async fresh => {
        await fresh.command("Network.enable");
        await fresh.command("Network.setExtraHTTPHeaders", {headers: {"x-writer": "writer"}});
        await fresh.command("Page.enable");
        await fresh.command("Page.navigate", {url});
        await fresh.until('globalThis.__p14?.phase === "ready"', "fresh cut after Document fallback changed");
        assert.equal(await fresh.evaluate('document.querySelector("#document-result").textContent'), "Authority fallback");
        const beforeFault = await fresh.evaluate('({revision: __p14.metrics.localRevision, errors: __p14.errors.length})');
        const failedNative = await fresh.evaluate(`(() => {
          const descriptor = Object.getOwnPropertyDescriptor(CharacterData.prototype, "data");
          let faulted = false;
          Object.defineProperty(CharacterData.prototype, "data", {...descriptor, set(value) {
            descriptor.set.call(this, value);
            if (!faulted && value === "document accepted before native fault") {
              faulted = true;
              document.dispatchEvent(new KeyboardEvent("keyup", {key: "unqualified native reentry"}));
              throw new Error("Occurrence result native fault");
            }
          }});
          try {
            document.dispatchEvent(new KeyboardEvent("keyup", {key: "accepted before native fault"}));
          } finally {
            Object.defineProperty(CharacterData.prototype, "data", descriptor);
          }
          return {faulted, phase: __p14.phase, hidden: getComputedStyle(document.documentElement).display === "none",
            revision: __p14.metrics.localRevision};
        })()`);
        assert.deepEqual(failedNative, {faulted: true, phase: "failed", hidden: true, revision: beforeFault.revision + 1});
        await fresh.until(`__p14.errors.length > ${beforeFault.errors}`, "native failure is reported separately from semantic acceptance");
        await fresh.until('__p14.phase === "ready"', "receiver requalifies after failed native realization");
        assert.equal(await fresh.evaluate('document.querySelector("#standalone-result").textContent'), "Waiting");
        await fresh.evaluate('document.dispatchEvent(new KeyboardEvent("keyup", {key: "fresh after native fault"}))');
        await fresh.until('document.querySelector("#standalone-result").textContent === "document fresh after native fault"',
          "new occurrence work realizes normally after recovery");
        await fresh.evaluate('document.querySelector("section button").click(); document.querySelector("#preview").click()');
        await fresh.until('globalThis.jobs?.length === 1 && globalThis.documents?.length === 1', "independent scalar and Document lanes on a fresh cut");
        await fresh.evaluate(`jobs[0].finish("fresh scalar"); documents[0].finish(${JSON.stringify(term('<p "fresh Document"/>'))})`);
        await fresh.until('document.querySelector("#right").textContent === "fresh scalar" && document.querySelector("#document-result").textContent === "fresh Document"', "fresh cut keeps both publication rights");
      });
      const displaced = await fetch(url + "/replace-document-role", {method: "POST"});
      assert.equal(displaced.status, 200);
      const displacedRev = (await displaced.json()).rev;
      await browser.until(`__p14.realizedRev === ${displacedRev}`, "equal replacement of the Document role");
      const afterDisplacement = (await ignition(writer)).documentRoles;
      assert.equal(afterDisplacement[1], null);
      await withChrome(async fresh => {
        await fresh.command("Network.enable");
        await fresh.command("Network.setExtraHTTPHeaders", {headers: writer});
        await fresh.command("Page.enable");
        await fresh.command("Page.navigate", {url});
        await fresh.until('globalThis.__p14?.phase === "ready"', "fresh cut after Document role retirement");
        await fresh.evaluate('document.querySelector("#preview").click(); document.querySelector("section button").click()');
        await fresh.until('globalThis.jobs?.length === 1', "independent scalar occurrence remains qualified");
        assert.equal(await fresh.evaluate('globalThis.documents?.length ?? 0'), 0);
        assert.equal(await fresh.evaluate('document.querySelector("#document-result").textContent'), "Authority fallback");
      });
      await browser.evaluate('dispatchEvent(new PageTransitionEvent("pagehide", {persisted: false})); jobs[5].finish("obsolete")');
      await browser.until('__p14.phase === "disposed"', "disposed");
      assert.equal(await browser.evaluate('document.querySelector("#left")?.textContent'), "Waiting");
    });
  } finally {
    await host?.dispose();
    await specimen.application.dispose();
    await rm(directory, {recursive: true, force: true});
  }
});
