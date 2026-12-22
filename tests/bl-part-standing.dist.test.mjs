import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { createHash } from "node:crypto";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import ts from "typescript";
import { build_hosted_executable } from "../scripts/hosted-bootstrap-build.mjs";
import { withChrome } from "../scripts/pilot/chrome.mjs";
import { encode_hosted_release, start_node_hosted_release } from "../dist/api/livehost/node/livehost.node-hosted-release.js";
import { openCanonical } from "../dist/api/livemap/closed/canonical-receiver.js";
import { load_installed_hosted_generation } from "../dist/api/livehost/node/livehost.node-hosted-generation.js";
import { admit_projected_value } from "../dist/core/projected-value-admission.js";
import { document_authoring } from "../dist/api/livemap/livemap.document.authoring.js";
import { validate_part_member } from "../dist/api/livemap/livemap.parts.js";

const fixture = new URL("./fixtures/bl-part-standing-application.mjs", import.meta.url);
const entry = fileURLToPath(new URL("./fixtures/bl-part-standing-entry.mts", import.meta.url));
const digest = source => createHash("sha256").update(source).digest("hex");
const output = '[...document.querySelectorAll("article")].map(row => [...row.children].slice(0, 2).map(leaf => leaf.textContent))';
const fallback = ["waiting", "pending"];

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
      exited.then(([code]) => { throw new Error("Restarted Part release exited: " + code); }),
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

test("Reviewed Part declarations activate independently, preserve moves and retire replacements", {timeout: 60_000}, async () => {
  const specimen = await import(fixture);
  const directory = await mkdtemp(join(process.cwd(), ".bl-part-standing-"));
  let host;
  try {
    const composition = document_authoring.compose("page", document_authoring.parse(specimen.page),
      (_, name) => validate_part_member(name, admit_projected_value(specimen[name])), ({library}) => library === "seed" ? specimen.policySeed : undefined);
    assert.equal(composition.executions.length, 4);
    assert.deepEqual(composition.executions.map(({text}) => text.length), [1, 2, 1, 2]);
    assert.equal(globalThis.partJobs, undefined);
    const project = ts.createProgram([entry], {strict: true, target: ts.ScriptTarget.ES2022,
      module: ts.ModuleKind.NodeNext, skipLibCheck: true, types: []});
    assert.deepEqual(ts.getPreEmitDiagnostics(project), []);
    const applicationBytes = await readFile(fixture);
    const linking = {
      application: specimen.application, applicationBytes, composition,
      bindings: {local: "results", queries: {}, projectedData: {seed: "policy"}, uses: []},
      authoring: {source: '<untouched "visitor Data">', typescript: ts, project, entry: project.getSourceFile(entry)},
    };
    const {document, plan, asset} = await build_hosted_executable({...linking, path: "/"});
    const withheld = await build_hosted_executable({...linking, path: "/withheld"});
    assert.equal(plan.includes("private first"), false);
    assert.equal(asset.includes("private first"), false);
    assert.deepEqual(JSON.parse(plan).graph.parts.map(site => site.name), ["FORMAT", "FINISH", "FORMAT", "FINISH"]);
    await specimen.locus.stage(writer => writer.doc.must("page").at([1, 0]).asElement().move(0, 1));
    const movedCut = JSON.stringify(specimen.locus.cut());
    await specimen.application.dispose();

    const application = digest(applicationBytes), receiver = load_installed_hosted_generation().id;
    async function reviewRoute(path, events, {document, plan, asset}) {
      const execution = {plan: digest(plan), asset: digest(asset)};
      const evidence = JSON.stringify({format: 1, receiver, application, path, document, events,
        execution, ordinaryCpuMsPerSecond: 2, economicalCpuMsPerSecond: 1, cpuBudgetMsPerSecond: 2});
      await Promise.all([
        writeFile(join(directory, execution.plan + ".json"), plan),
        writeFile(join(directory, digest(evidence) + ".json"), evidence),
        writeFile(join(directory, "bootstrap-" + execution.asset + ".js"), asset),
      ]);
      return {path, document, events, evidence: digest(evidence), execution};
    }
    const authorizedRoute = await reviewRoute("/", "authorized", {document, plan, asset});
    const withheldRoute = await reviewRoute("/withheld", "withheld", withheld);
    const release = encode_hosted_release(receiver, [{name: "standing-parts", entry: "application.mjs", digest: application,
      routes: [authorizedRoute, withheldRoute]}]);
    const manifest = join(directory, "release.json");
    await Promise.all([writeFile(join(directory, "application.mjs"), applicationBytes), writeFile(manifest, release)]);
    host = await start_node_hosted_release(manifest, digest(release), {port: 0});
    const url = host.httpUrl;
    const ignition = async (headers, path = "/") => {
      const response = await fetch(url + path, {headers});
      assert.equal(response.status, 200);
      const html = await response.text();
      assert.equal(html.includes("private first"), false);
      const carrier = html.match(/data-hson-ignition="([^"]+)"/);
      assert.ok(carrier);
      return JSON.parse(Buffer.from(carrier[1], "base64url"));
    };
    const writer = {"x-writer": "writer"};
    const denied = (await ignition({})).grant;
    const allowed = (await ignition(writer)).grant;
    assert.equal(denied.disclose, true);
    assert.equal(denied.standingExecution, undefined);
    assert.equal(denied.partExecution, undefined);
    assert.equal(allowed.disclose, true);
    assert.equal(allowed.standingExecution, authorizedRoute.execution.plan);
    assert.equal(allowed.partExecution.length, 4);
    assert.equal(new Set(allowed.partExecution.map(opening => opening[3])).size, 4);
    const withheldDenied = await ignition({}, "/withheld");
    const withheldAllowed = await ignition(writer, "/withheld");
    assert.equal(withheldDenied.grant.disclose, false);
    assert.equal(withheldDenied.grant.standingExecution, undefined);
    assert.equal(withheldDenied.grant.partExecution, undefined);
    assert.equal(withheldAllowed.grant.disclose, false);
    assert.equal(withheldAllowed.grant.standingExecution, withheldRoute.execution.plan);
    assert.throws(() => openCanonical(withheldDenied.cut, {
      ...withheldDenied.grant,
      standingExecution: withheldAllowed.grant.standingExecution,
      partExecution: withheldAllowed.grant.partExecution,
    }, withheldDenied.opening), /cut position/);

    async function mutation(path, body) {
      const response = await fetch(url + path, {method: "POST", body: JSON.stringify(body)});
      assert.equal(response.status, 200, response.ok ? undefined : await response.text());
      return (await response.json()).rev;
    }
    const sessions = async () => (await fetch(url + "/sessions")).json();
    const activeWithoutEvents = '__p14.phase === "ready" && __p14.metrics.registeredEvents === 0';
    const withheldUrl = url + "/withheld";
    async function openWithheld(browser, recipient) {
      await browser.command("Network.enable");
      await browser.command("Network.setExtraHTTPHeaders", {headers: {"x-writer": recipient}});
      await browser.command("Page.navigate", {url: withheldUrl});
      await browser.until("globalThis.__p14 && " + activeWithoutEvents, "withheld route ready");
    }
    const previousSessions = new Set(await sessions());
    await withChrome(async a => {
      await openWithheld(a, "late-writer");
      const [id] = (await sessions()).filter(id => !previousSessions.has(id));
      assert.ok(id);
      assert.equal(await a.evaluate("globalThis.partJobs?.length ?? 0"), 0);
      assert.deepEqual(await a.evaluate(output), [fallback, fallback]);
      const rights = grant => mutation("/rights", {id, grant, disclose: false});
      await withChrome(async b => {
        await openWithheld(b, "writer");
        const firstText = 'document.querySelector("article output").textContent';
        await b.until(activeWithoutEvents + ' && globalThis.partJobs?.length === 2', "granted standing Part starts without Events");
        await b.evaluate('partJobs[0].finish("B only"); document.dispatchEvent(new Event("PartNotice"))');
        await b.until(firstText + ' === "B only"', "B accepts an independent Part result");
        await rights(true);
        await a.until(activeWithoutEvents + ' && globalThis.partJobs?.length === 2', "execution grant admits A without Events");
        await a.evaluate('partJobs[0].finish("A only")');
        await a.until(firstText + ' === "A only"', "A accepts an independent Part result");
        await rights(false);
        await a.until(activeWithoutEvents + ' && ' + firstText + ' === "waiting"', "withdrawal restores A fallback");
        await rights(true);
        await a.until(activeWithoutEvents + ' && globalThis.partJobs?.length === 4', "same inputs requalify under a fresh grant");
        await a.evaluate('partJobs[1].finish("obsolete"); partJobs[2].finish("A only")');
        await a.until(firstText + ' === "A only"', "fresh A result is accepted");
        assert.deepEqual(await a.evaluate(output), [["A only", "[A only]"], fallback]);
        assert.equal(await b.evaluate(firstText), "B only");
        assert.equal(await (await fetch(url + "/notices")).json(), 0);
        await rights(false);
      });
    });
    const earlierSessions = new Set(await sessions());
    await withChrome(async browser => {
      await browser.command("Network.enable");
      await browser.command("Network.setExtraHTTPHeaders", {headers: {"x-writer": "late-writer"}});
      await browser.command("Page.enable");
      await browser.command("Page.navigate", {url});
      await browser.until('globalThis.__p14?.phase === "ready"', "guest fallback ready");
      assert.deepEqual(await browser.evaluate(output), [fallback, fallback]);
      assert.equal(await browser.evaluate("globalThis.partJobs?.length ?? 0"), 0);
      assert.equal(await browser.evaluate("__p14.metrics.registeredEvents"), 1);
      await browser.evaluate('document.dispatchEvent(new Event("PartNotice"))');
      await browser.until('__p14.settlements.some(row => row.name === "NOTICE" && row.state === "succeeded")',
        "withholding execution leaves the independently disclosed hosted Event available");
      const [id] = (await sessions()).filter(id => !earlierSessions.has(id));
      assert.ok(id);
      await mutation("/rights", {id, grant: true});
      await browser.until('globalThis.__p14?.phase === "ready" && globalThis.partJobs?.length === 2', "late Application grant activates occurrences");
      await browser.evaluate('partJobs[0].finish("authorized late")');
      await browser.until('document.querySelector("article output").textContent === "authorized late"', "late grant accepts a local result");
      await mutation("/rights", {id, grant: false});
      await browser.until('globalThis.__p14?.phase === "ready" && document.querySelector("article output").textContent === "waiting"',
        "withdrawn grant removes the accepted result");
      await browser.evaluate('partJobs[1].finish("withdrawn result")');
      assert.deepEqual(await browser.evaluate(output), [fallback, fallback]);
      await mutation("/rights", {id, grant: true});
      await browser.until('globalThis.__p14?.phase === "ready" && partJobs.length === 4', "fresh lifetimes after reauthorization");
    });
    await withChrome(async browser => {
      await browser.command("Network.enable");
      await browser.command("Network.setExtraHTTPHeaders", {headers: {"x-writer": "writer"}});
      await browser.command("Page.enable");
      await browser.command("Page.navigate", {url});
      await browser.until('globalThis.__p14?.phase === "ready" && globalThis.partJobs?.length === 2', "automatic occurrence starts");
      assert.deepEqual(await browser.evaluate("partJobs.map(job => job.input)"), ["private first", "private second"]);
      assert.deepEqual(await browser.evaluate(output), [fallback, fallback]);
      await browser.evaluate('globalThis.rows = [...document.querySelectorAll("article")]; globalThis.peers = rows.map(row => row.firstElementChild)');
      const moved = await mutation("/move");
      await browser.until(`__p14.realizedRev === ${moved} && document.querySelector("article") === rows[1]`, "verified native move");
      assert.equal(await browser.evaluate("partJobs.length"), 2);
      await browser.evaluate('dispatchEvent(new PageTransitionEvent("pagehide", {persisted: true}))');
      await browser.until('__p14.phase === "suspended"', "suspended standing publication");
      await browser.evaluate('partJobs[1].finish("second result")');
      assert.deepEqual(await browser.evaluate(output), [fallback, fallback]);
      await browser.evaluate('dispatchEvent(new PageTransitionEvent("pageshow", {persisted: true}))');
      await browser.until('__p14.phase === "ready" && peers[1].textContent === "second result" && rows[1].querySelector("span").textContent === "[second result]"',
        "the pending result and its dependent publish through authenticated recovery");
      assert.equal(await browser.evaluate("partJobs.length"), 2);
      assert.equal(await browser.evaluate('rows[1].querySelector("small").textContent'), "Status: [second result]! Again [second result].");
      assert.deepEqual(await browser.evaluate(output), [["second result", "[second result]"], fallback]);

      const revised = await mutation("/policy", "revised ");
      await browser.until(`__p14.realizedRev === ${revised} && partJobs.length === 4`, "accepted input refreshes each occurrence");
      assert.deepEqual(await browser.evaluate("partJobs.slice(2).map(job => job.input)"), ["revised private first", "revised private second"]);
      assert.deepEqual(await browser.evaluate(output), [["second result", "[second result]"], fallback]);
      await browser.evaluate('partJobs[0].finish("superseded result"); partJobs[3].fail()');
      await browser.until('peers[1].textContent === "waiting" && rows[1].querySelector("span").textContent === "pending"',
        "failed replacement withdraws both result and dependent consequence");
      assert.deepEqual(await browser.evaluate(output), [fallback, fallback]);
      await mutation("/policy", 17);
      await mutation("/policy", "");
      await browser.until('partJobs.length === 6', "valid input qualifies new work after withdrawal");
      await browser.evaluate('partJobs[5].finish("current result")');
      await browser.until('peers[1].textContent === "current result"', "qualified recovery through same native peer");
      const backup = await mutation("/policy", {backup: ""});
      await browser.until(`__p14.realizedRev === ${backup} && partJobs.length === 8 && peers[1].textContent === "waiting"
        && rows[1].querySelector("span").textContent === "pending"`, "equal fallback takes fresh work after the prior branch is withdrawn");
      await browser.evaluate('dispatchEvent(new PageTransitionEvent("pagehide", {persisted: true}))');
      const away = await mutation("/move");
      await browser.evaluate('partJobs[7].finish("current result")');
      assert.deepEqual(await browser.evaluate(output), [fallback, fallback]);
      await browser.evaluate('dispatchEvent(new PageTransitionEvent("pageshow", {persisted: true}))');
      await browser.until(`__p14.phase === "ready" && __p14.realizedRev === ${away}
        && document.querySelectorAll("article")[1].querySelector("span").textContent === "[current result]"`,
        "qualified moved occurrence accepts the same pending result after catch-up");
      assert.equal(await browser.evaluate("partJobs.length"), 8);
      const returned = await mutation("/move");
      await browser.until(`__p14.realizedRev === ${returned} && document.querySelector("article output").textContent === "current result"`,
        "returned movement preserves the recovered lexical result");
      await browser.evaluate('globalThis.rows = [...document.querySelectorAll("article")].reverse(); globalThis.peers = rows.map(row => row.firstElementChild)');
      const replaced = await mutation("/replace");
      await browser.until(`__p14.realizedRev === ${replaced} && !rows[0].isConnected`, "equal replacement retires original occurrence");
      await browser.evaluate('partJobs[2].finish("superseded result"); partJobs[4].finish("obsolete result"); partJobs[6].finish("displaced result")');
      assert.deepEqual(await browser.evaluate("partFinishes"), ["second result", "current result", "current result"]);
      assert.deepEqual(await browser.evaluate(output), [["current result", "[current result]"], fallback]);
      assert.ok(await browser.evaluate("peers[1].isConnected && rows[1].firstElementChild === peers[1]"));
    });
    await withChrome(async browser => {
      await browser.command("Network.enable");
      await browser.command("Network.setExtraHTTPHeaders", {headers: {"x-writer": "writer"}});
      await browser.command("Page.enable");
      await browser.command("Page.navigate", {url});
      await browser.until('globalThis.__p14?.phase === "ready" && globalThis.partJobs?.length === 1', "fresh moved occurrence lifetime");
      assert.deepEqual(await browser.evaluate("partJobs.map(job => job.input)"), ["private second"]);
    });
    await host.dispose();
    host = undefined;

    await writeFile(join(directory, "saved-cut.json"), movedCut);
    host = await restartedRelease(manifest, digest(release));
    await withChrome(async browser => {
      await browser.command("Network.enable");
      await browser.command("Network.setExtraHTTPHeaders", {headers: {"x-writer": "writer"}});
      await browser.command("Page.enable");
      await browser.command("Page.navigate", {url: host.httpUrl});
      await browser.until('globalThis.__p14?.phase === "ready" && globalThis.partJobs?.length === 2', "trusted restart requalifies moved occurrences");
      await browser.evaluate('partJobs[0].finish("restored first"); partJobs[1].finish("restored second")');
      await browser.until('document.querySelectorAll("output")[0].textContent === "restored second"', "restored report targets moved peer");
      await browser.until('document.querySelectorAll("output")[1].textContent === "restored first"', "restored report preserves authored custody");
    });
  } finally {
    await host?.dispose();
    await specimen.application.dispose();
    await rm(directory, {recursive: true, force: true});
  }
});
