import {spawn} from "node:child_process";
import {once} from "node:events";
import {packTerm} from "../dist/api/livemap/closed/document-term.js";
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {mkdtemp, readFile, rm, writeFile} from "node:fs/promises";
import {join} from "node:path";
import {fileURLToPath} from "node:url";
import {test} from "node:test";
import ts from "typescript";
import {Hson, hsonTransform} from "hson-live";
import {build_hosted_executable} from "../scripts/hosted-bootstrap-build.mjs";
import {hostedOutageRelay} from "./fixtures/hosted-outage-relay.mjs";
import {withChrome} from "../scripts/pilot/chrome.mjs";
import {encode_hosted_release, start_node_hosted_release} from "../dist/api/livehost/node/livehost.node-hosted-release.js";
import {load_installed_hosted_generation} from "../dist/api/livehost/node/livehost.node-hosted-generation.js";
import {admit_projected_value} from "../dist/core/projected-value-admission.js";
import {document_authoring} from "../dist/api/livemap/livemap.document.authoring.js";
import {validate_part_member} from "../dist/api/livemap/livemap.parts.js";
import {composed_interaction_value} from "../dist/api/interactions/interactions.descriptor.js";
import {authoredOccurrenceBinding, browserLocalBinding, qualifyBrowserLocalRoles} from "../dist/api/livemap/closed/browser-local-binding.js";
import {internal_livemap_aggregate_authority} from "../dist/api/livemap/livemap.internal.js";
import {locus_map_internal} from "../dist/internal/governor-maps.js";
import {fromEventCarrier} from "../dist/api/livemap/closed/events-core.js";

const fixture = new URL("./fixtures/bl-visitor-region-application.mjs", import.meta.url);
const entry = fileURLToPath(new URL("./fixtures/bl-visitor-region-entry.mts", import.meta.url));
const digest = value => createHash("sha256").update(value).digest("hex");

async function restartedRelease(manifest, proof) {
  const receiver = new URL("../dist/api/livehost/node/livehost.node-hosted-release.js", import.meta.url);
  const child = spawn(process.execPath, ["--input-type=module", "--eval", `
    import { start_node_hosted_release } from ${JSON.stringify(receiver.href)};
    const host = await start_node_hosted_release(process.argv[1], process.argv[2], {port: 0});
    process.once("message", async () => { await host.dispose(); process.disconnect(); });
    process.send(host.httpUrl);
  `, manifest, proof], {stdio: ["ignore", "inherit", "inherit", "ipc"]});
  const exited = once(child, "exit");
  try {
    const [httpUrl] = await Promise.race([
      once(child, "message", {signal: AbortSignal.timeout(10_000)}),
      exited.then(([code]) => { throw new Error("Restarted visitor release exited: " + code); }),
    ]);
    return {httpUrl, async dispose() {
      if (child.connected) child.send("dispose");
      assert.deepEqual(await exited, [0, null]);
    }};
  } catch (cause) {
    child.kill();
    await exited;
    throw cause;
  }
}

test("Visitor Data establishes, moves and retires nested styled Parts and their native Events", {timeout: 60000}, async () => {
  const specimen = await import(fixture.href);
  const directory = await mkdtemp(join(process.cwd(), ".visitor-region-"));
  let host, relay;
  try {
    const readPart = (_, key) => validate_part_member(key, admit_projected_value(specimen[key]));
    const composition = document_authoring.compose("page", document_authoring.parse(specimen.page), readPart,
      ({library}) => library === "visitor" ? specimen.note : specimen.initial);
    const branch = key => document_authoring.expand("catalog",
      () => document_authoring.parse(key === "primary" ? Hson.document`<hson-part lib:at=ui/primary/>`
        : Hson.document`<hson-part lib:at=ui/secondary/>`), document_authoring.options(undefined), readPart, "content",
      () => "Example title");
    const child = document_authoring.expand("subcatalog", () => document_authoring.parse(Hson.document`<hson-part lib:at=ui/child :origin:str="nested Part"/>`),
      document_authoring.options(undefined), readPart, "content", () => "Example child");
    const childRegion = {id: "kids", from: "?{item «children»}", key: ["id"], branches: {child}};
    const preview = composition.interactions.find(site => site.key === "PREVIEW");
    const previewBinding = authoredOccurrenceBinding(fromEventCarrier(composed_interaction_value("page", preview)));
    const term = source => JSON.stringify(packTerm(hsonTransform.fromHson(source).toNode().$_content[0]));
    const edit = browserLocalBinding(fromEventCarrier(composed_interaction_value("page", composition.interactions[0], "edit")));
    const project = ts.createProgram([entry], {strict: true, target: ts.ScriptTarget.ES2022,
      module: ts.ModuleKind.NodeNext, skipLibCheck: true, types: []});
    assert.deepEqual(ts.getPreEmitDiagnostics(project), []);
    const applicationBytes = await readFile(fixture);
    const {document, plan, asset} = await build_hosted_executable({
      application: specimen.application, path: "/", applicationBytes, composition,
      bindings: {local: "visitor", queries: {presentation: {rows: Hson.query`<hson:query ?{visitor «items»}>`}}, projectedText: {draft: {id: "seed", member: "text"}}, uses: [{id: "note", from: "?{visitor «caption»}", optional: true}]},
      authoring: {
        hostedOutcomes: ["SUBMIT"],
        source: `<items ?{local:ROWS(?{draft «text»}) OR []} caption ?{visitor «items.2.title»} preview ${JSON.stringify(term('<p "Preview waiting"/>'))}>`,
        returns: [{name: "PREVIEW", binding: previewBinding, library: "visitor", key: "preview", document: {result: "preview"}}],
        typescript: ts, project, entry: project.getSourceFile(entry),
        edit: {name: "EDIT", binding: edit, source: 0, field: "text"},
        regions: [{id: "rows", from: "?{presentation/rows}", key: ["id"], variant: ["variant"],
          branches: {primary: branch("primary"), secondary: branch("secondary")},
          children: {primary: [childRegion], secondary: [childRegion]}}],
      },
    });
    const reviewed = JSON.parse(plan);
    const authority = internal_livemap_aggregate_authority(locus_map_internal(specimen.locus));
    const coordinates = authority.maintainedCoordinates("page");
    const root = specimen.locus.doc.must("page").root();
    qualifyBrowserLocalRoles(reviewed, root, coordinates);
    assert.ok(coordinates.textProofs.some(proof => proof.optionalLeaf));
    assert.throws(() => qualifyBrowserLocalRoles(reviewed, root, {
      ...coordinates, textProofs: coordinates.textProofs.filter(proof => !proof.optionalLeaf),
    }), /reviewed Part consequence/i);
    assert.throws(() => qualifyBrowserLocalRoles(reviewed, root, {
      ...coordinates, textProofs: coordinates.textProofs.map(proof => ({...proof, direct: proof.direct && {
        ...proof.direct, reference: {...proof.direct.reference, member: "differentMember"},
      }})),
    }), /reviewed Part consequence/i);
    await specimen.application.dispose();
    const application = digest(applicationBytes), receiver = load_installed_hosted_generation().id;
    const execution = {plan: digest(plan), asset: digest(asset)};
    const evidence = JSON.stringify({format: 1, receiver, application, path: "/", document, events: "authorized",
      execution, ordinaryCpuMsPerSecond: 2, economicalCpuMsPerSecond: 1, cpuBudgetMsPerSecond: 2});
    const release = encode_hosted_release(receiver, [{name: "visitor-regions", entry: "application.mjs", digest: application,
      routes: [{path: "/", document, events: "authorized", evidence: digest(evidence), execution}]}]);
    const manifest = join(directory, "release.json");
    await Promise.all([
      writeFile(join(directory, "application.mjs"), applicationBytes),
      writeFile(join(directory, execution.plan + ".json"), plan),
      writeFile(join(directory, digest(evidence) + ".json"), evidence),
      writeFile(join(directory, "bootstrap-" + execution.asset + ".js"), asset),
      writeFile(manifest, release),
    ]);
    host = await start_node_hosted_release(manifest, digest(release), {port: 0});
    relay = await hostedOutageRelay(host.httpUrl);
    const open = async (browser, principal, url = host.httpUrl) => {
      await browser.command("Network.enable");
      await browser.command("Network.setExtraHTTPHeaders", {headers: {"x-writer": principal}});
      await browser.command("Page.enable");
      await browser.command("Page.navigate", {url});
      await browser.until('globalThis.__p14?.phase === "ready"', "reviewed route ready");
    };
    await withChrome(async browser => {
      await browser.command("Page.enable");
      await browser.command("Page.addScriptToEvaluateOnNewDocument", {source: `{
        const nativeFetch = globalThis.fetch;
        globalThis.fetch = async (...args) => {
          const reply = await nativeFetch(...args);
          const request = typeof args[1]?.body === "string" ? JSON.parse(args[1].body) : undefined;
          if (request?.name === "SUBMIT" && JSON.parse(request.payloadData)?.[0]?.[0]?.x === 29) {
            throw new TypeError("Simulated loss of one finite Action reply.");
          }
          return reply;
        };
      }`});
      await open(browser, "writer", relay.url);
      await browser.evaluate(`for (const x of [17, 22, 29]) document.querySelector("#submit")
        .dispatchEvent(new MouseEvent("click", {clientX: x}));`);
      await browser.until('globalThis.hostedOutcomes?.length === 6', "original hosted attempts deliver three correlated completions");
      assert.deepEqual((await browser.evaluate("hostedOutcomes")).sort((a, b) => a[1] - b[1]),
        [["pend", 17, null], ["ok", 17, "Accepted 17"], ["pend", 22, null], ["fail", 22, null], ["pend", 29, null], ["unk", 29, null]]);
      await browser.until('__p14.settlements.some(entry => entry.via === "status" && entry.state === "succeeded")',
        "status proves the uncertain primary without repeating its outcome");
      assert.equal(await browser.evaluate("hostedOutcomes.length"), 6);
      await browser.evaluate('document.dispatchEvent(new KeyboardEvent("keyup", {key: "m"}))');
      await browser.until('hostedOutcomes.length === 7', "named Document Event delivers its reviewed host outcome");
      assert.deepEqual(await browser.evaluate('hostedOutcomes.at(-1)'), ["ok", 77, "Accepted 77"]);
      await browser.until('document.querySelectorAll("#rows article").length === 2 && !document.getElementById("note")',
        "initial visitor branches and independently omitted sibling");
      await browser.until('globalThis.visitorJobs?.length === 2', "standing execution activates after visitor occurrences are admitted");
      assert.deepEqual(await browser.evaluate("visitorJobs.map(job => job.title)"), ["First", "Second"]);
      await browser.evaluate(`globalThis.original = [...document.querySelectorAll("#rows article")];
        globalThis.picks = [];
        globalThis.deepPeers = [...document.querySelectorAll("#rows li")];
        original[0].querySelector("button").dispatchEvent(new MouseEvent("click", {clientX: 12}));`);
      assert.deepEqual(await browser.evaluate("picks"), [12]);
      assert.deepEqual(await browser.evaluate("deepPeers.map(peer => [peer.textContent, getComputedStyle(peer).color])"),
        [["One", "rgb(0, 130, 0)"], ["Two", "rgb(0, 130, 0)"], ["Three", "rgb(0, 130, 0)"]]);
      await browser.evaluate('globalThis.previewFallback = document.querySelector("#preview p"); document.querySelector("#preview-trigger").click()');
      await browser.until('typeof globalThis.visitorPreview === "function"', "reviewed one-shot starts separately");
      await relay.interrupt();
      await browser.until('__p14.phase === "recovering"', "visitor transport interrupted");
      await browser.evaluate(`visitorPreview(${JSON.stringify(term('<section "Composed preview"/>'))})`);
      await browser.until('document.querySelector("#preview section")?.textContent === "Composed preview" && !previewFallback.isConnected',
        "one-shot Document material accepts onto its independent receiving role");
      assert.ok(await browser.evaluate('original[0] === document.querySelector("#rows article") && deepPeers[0] === document.querySelector("#rows li")'));
      assert.deepEqual(await browser.evaluate("original.map(row => getComputedStyle(row).color)"), ["rgb(180, 0, 0)", "rgb(0, 0, 180)"]);
      assert.deepEqual(await browser.evaluate("original.map(row => row.querySelector('h3').textContent)"), ["First · 0", "Second · 0"]);

      const setItems = async items => {
        await browser.evaluate(`(() => {
          const input = document.getElementById("editor");
          input.value = ${JSON.stringify(JSON.stringify(items))};
          input.dispatchEvent(new InputEvent("input"));
        })()`);
      };
      const a = {id: "a", variant: "primary", title: "Renamed", score: 17,
        children: [{id: "peer", title: "Two"}, {id: "shared", title: "New title"}, {id: "new", title: "New descendant"}]};
      const b = {id: "b", variant: "secondary", title: "Second", children: [{id: "shared", title: "Three"}]};
      await setItems([b, a, {id: "c", variant: "secondary", title: "Third"}]);
      await browser.until('document.querySelectorAll("#rows article").length === 3 && document.querySelector("#rows article") === original[1]',
        "new occurrence and verified move");
      assert.ok(await browser.evaluate('document.querySelectorAll("#rows article")[1] === original[0]'));
      assert.equal(await browser.evaluate('document.getElementById("note").textContent'), "Third");
      assert.deepEqual(await browser.evaluate('[...document.querySelectorAll("#rows li")].map(peer => [deepPeers.indexOf(peer), peer.textContent])'),
        [[2, "Three"], [1, "Two"], [0, "New title"], [-1, "New descendant"]]);
      assert.deepEqual(await browser.evaluate('(() => { const title = original[0].querySelector("h3"); return [title.textContent, title.title]; })()'),
        ["Renamed · 17", "Renamed"]);
      assert.deepEqual(await browser.evaluate(`[...document.querySelectorAll("#rows .headline")].map(row => [
        getComputedStyle(row).opacity, row.style.getPropertyValue("--marker").trim()
      ])`), [["0.2", "score-0"], ["0.37", "score-17"], ["0.2", "score-0"]]);
      await browser.until('visitorJobs.length === 4', "fresh input and a new occurrence each establish one attempt");
      await browser.evaluate('visitorJobs[0].finish("Obsolete"); visitorJobs[1].finish("Second accepted")');
      await browser.until('original[1].querySelector("output").textContent === "Result Second accepted"', "pending result follows the same visitor occurrence");
      assert.equal(await browser.evaluate('original[0].querySelector("output").textContent'), "Result Waiting");
      assert.equal(await browser.evaluate('original[1].querySelector("output").title'), "Result Second accepted");
      await browser.evaluate('original[0].querySelector("button").dispatchEvent(new MouseEvent("click", {clientX: 31}))');
      assert.deepEqual(await browser.evaluate("picks"), [12]);
      assert.deepEqual(await (await fetch(host.httpUrl + "/revision")).json(), {rev: 0});
      const beforeResume = await browser.evaluate("__p14.metrics");
      const draft = await browser.evaluate('document.querySelector("#editor").value');
      await relay.restore();
      await browser.evaluate('dispatchEvent(new Event("online"))');
      await browser.until('__p14.phase === "ready"', "visitor reattached to the same authorized cut");
      assert.ok(await browser.evaluate('document.querySelectorAll("#rows article")[1] === original[0] && document.querySelector("#rows li") === deepPeers[2]'));
      assert.equal(await browser.evaluate('document.querySelector("#editor").value'), draft);
      assert.equal(await browser.evaluate('document.querySelector("#preview section").textContent'), "Composed preview");
      for (const key of ["listenerAdds", "listenerRemoves", "nativeAllocations", "localRevision"]) {
        assert.equal(await browser.evaluate(`__p14.metrics[${JSON.stringify(key)}]`), beforeResume[key], key);
      }
      await browser.evaluate('original[0].querySelector("button").dispatchEvent(new MouseEvent("click", {clientX: 32}))');
      assert.deepEqual(await browser.evaluate("picks"), [12]);
      assert.equal(await browser.evaluate("visitorJobs.length"), 4);

      const moved = await (await fetch(host.httpUrl + "/move", {method: "POST"})).json();
      await browser.until(`__p14.realizedRev === ${moved.rev} && document.querySelector("#rows article") === original[1]`, "authority holder move");
      await setItems([b]);
      await browser.until('!original[0].isConnected', "visitor occurrence retired");
      await browser.evaluate('visitorJobs.find(job => job.title === "Renamed").finish("Retired")');
      await setItems([b, a]);
      await browser.until('document.querySelectorAll("#rows article").length === 2 && visitorJobs.filter(job => job.title === "Renamed").length === 2',
        "reinserted key establishes a fresh occurrence");
      assert.deepEqual(await browser.evaluate('[...document.querySelectorAll("#rows article output")].map(output => output.textContent)'),
        ["Result Second accepted", "Result Waiting"]);
      await browser.evaluate('document.querySelectorAll("#rows article")[1].querySelector("button").dispatchEvent(new MouseEvent("click", {clientX: 43}))');
      assert.deepEqual(await browser.evaluate("picks"), [12, 43]);
      await browser.evaluate('document.querySelectorAll("#rows li")[2].dispatchEvent(new MouseEvent("click", {clientX: 99}))');
      assert.deepEqual(await browser.evaluate("picks"), [12, 43, 99]);
      assert.deepEqual(await browser.evaluate("nestedOutcomes"), [[99, "nested Part"]]);
      assert.ok(await browser.evaluate('!deepPeers[0].isConnected && document.querySelector("#rows li") === deepPeers[2]'));
      const jobs = await browser.evaluate('visitorJobs.length');
      await browser.evaluate('dispatchEvent(new PageTransitionEvent("pagehide", {persisted: true})); visitorJobs.at(-1).finish("Recovered visitor result")');
      assert.equal(await browser.evaluate('document.querySelector("#rows").children.length'), 0);
      await browser.evaluate('dispatchEvent(new PageTransitionEvent("pageshow", {persisted: true}))');
      await browser.until('__p14.phase === "ready" && document.querySelectorAll("#rows article")[1]?.querySelector("output").textContent === "Result Recovered visitor result"',
        "the qualified visitor occurrence publishes its buffered result after recovery");
      assert.equal(await browser.evaluate('visitorJobs.length'), jobs);
      await browser.evaluate('document.querySelectorAll("#rows li")[2].dispatchEvent(new MouseEvent("click", {clientX: 101}))');
      assert.deepEqual(await browser.evaluate("picks"), [12, 43, 99]);
    });
    await withChrome(async browser => {
      await open(browser, "writer");
      await browser.until('document.querySelectorAll(".visitor-style-probe").length === 6', "visitor style probes composed");
      await browser.evaluate('globalThis.visitorProbes = [...document.querySelector("#rows article").querySelectorAll(".visitor-style-probe")]');
      const read = () => browser.evaluate(`visitorProbes.map(node =>
        [node.hasAttribute("style"), Array.from(node.style).includes("--probe"), getComputedStyle(node).opacity])`);
      const absent = [[true, false, "0.5"], [true, false, "0.5"], [false, false, "0.5"]];
      assert.deepEqual(await read(), absent);
      const [first, second] = JSON.parse(specimen.initial);
      for (const [probe, opacity] of [[".25", "0.25"], ["", "1"], [" \t\r\n", "1"], [null, "0.5"], [".25", "0.25"], [undefined, "0.5"]]) {
        await browser.evaluate(`(() => {
          const input = document.getElementById("editor");
          input.value = ${JSON.stringify(JSON.stringify([{...first, probe}, second]))};
          input.dispatchEvent(new InputEvent("input"));
        })()`);
        const expected = probe === null || probe === undefined ? absent : Array.from({length: 3}, () => [true, true, opacity]);
        await browser.until(`JSON.stringify(visitorProbes.map(node =>
          [node.hasAttribute("style"), Array.from(node.style).includes("--probe"), getComputedStyle(node).opacity]))
          === ${JSON.stringify(JSON.stringify(expected))}`, "visitor scalar and style presence realized");
        assert.deepEqual(await read(), expected);
      }
      assert.equal(await browser.evaluate(`visitorProbes.every((node, index) =>
        node === document.querySelector("#rows article").querySelectorAll(".visitor-style-probe")[index])`), true);
    });
    await withChrome(async browser => {
      await open(browser, "guest");
      await browser.evaluate('document.querySelector("#submit").dispatchEvent(new MouseEvent("click", {clientX: 33}))');
      await browser.until('__p14.settlements.some(entry => entry.state === "succeeded")', "ordinary primary remains independently authorized");
      assert.equal(await browser.evaluate("globalThis.hostedOutcomes"), undefined);
      assert.equal(await browser.evaluate('document.querySelector("#rows").children.length'), 0);
      assert.equal(await browser.evaluate('document.getElementById("note").textContent'), specimen.note);
    });
    await withChrome(async browser => {
      await open(browser, "writer");
      await browser.until('document.querySelectorAll("#rows article").length === 2 && globalThis.visitorJobs?.length === 2',
        "fresh grant opens the moved structural role through its authority evidence");
      assert.deepEqual(await browser.evaluate("visitorJobs.map(job => job.title)"), ["First", "Second"]);
    });
    assert.deepEqual((await (await fetch(host.httpUrl + "/calls")).json()).sort((a, b) => a - b), [17, 22, 29, 33, 77]);
    const saved = await (await fetch(host.httpUrl + "/cut")).text();
    await writeFile(join(directory, "saved-visitor-cut.json"), saved);
    await host.dispose();
    host = await restartedRelease(manifest, digest(release));
    await withChrome(async browser => {
      await open(browser, "writer");
      await browser.until('document.querySelectorAll("#rows article").length === 2 && globalThis.visitorJobs?.length === 2',
        "trusted scoped alias opens the moved empty holder after a process restart");
      assert.deepEqual(await browser.evaluate("visitorJobs.map(job => job.title)"), ["First", "Second"]);
      assert.equal(await browser.evaluate('document.querySelector("#rows article output").textContent'), "Result Waiting");
      await browser.evaluate('document.dispatchEvent(new KeyboardEvent("keyup", {key: "m"}))');
      await browser.until('globalThis.hostedOutcomes?.length === 1', "restored named Event has independent authorization");
    });
  } finally {
    await relay?.interrupt();
    await host?.dispose();
    await specimen.application.dispose();
    await rm(directory, {recursive: true, force: true});
  }
});
