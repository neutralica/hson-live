import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { once } from "node:events";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Worker, isMainThread, parentPort } from "node:worker_threads";
import { hsonTransform } from "hson-live/transform";
import { assert_canonical_oracle_graph_equal } from "hson-live/diagnostics/transform-test-oracle";

function runtime_checks() {
  const run = html => [hsonTransform.fromTrustedHtml(html).toNode(), hsonTransform.fromUntrustedHtml(html).toNode()];
  let malformedRejected = false;
  try { run("<a><b></a>"); } catch { malformedRejected = true; }
  const safe = hsonTransform.fromUntrustedHtml("<article id=safe><script>removed()</script><p>ready</p></article>").toHtml().serialize();
  return { domParser: typeof DOMParser, window: typeof window, workerScope: typeof WorkerGlobalScope,
    trustedAndUntrusted: run("<p>ready</p>"), safe, malformedRejected };
}

async function browser_dedicated_worker(browser, executable, workerCode) {
  const profile = await mkdtemp(join(tmpdir(), "hson-iiid-installed-worker-"));
  const page = '<script type="module">const worker = new Worker("/worker.js", { type:"module" });'
    + 'const report = data => fetch("/report",{ method:"POST", body: JSON.stringify(data) });'
    + 'worker.onmessage = ({data}) => report(data); worker.onerror = ({message}) => report({error:message});</script>';
  let resolveReport;
  const report = new Promise(resolve => { resolveReport = resolve; });
  const server = createServer(async (request, response) => {
    if (request.url === "/report" && request.method === "POST") {
      let raw = "";
      for await (const chunk of request) raw += chunk;
      response.writeHead(204).end();
      resolveReport(JSON.parse(raw));
    } else if (request.url === "/worker.js") {
      response.writeHead(200, { "Content-Type": "text/javascript" }).end(workerCode);
    } else if (request.url === "/") {
      response.writeHead(200, { "Content-Type": "text/html" }).end(page);
    } else response.writeHead(404).end();
  });
  let child;
  let exited;
  let timeout;
  try {
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    const url = "http://127.0.0.1:" + server.address().port + "/";
    const args = browser === "firefox" ? ["--headless", "--no-remote", "--profile", profile]
      : ["--headless=new", "--disable-gpu", "--no-first-run", "--no-default-browser-check",
        "--disable-background-networking", "--user-data-dir=" + profile];
    child = spawn(executable, [...args, url], { env: { ...process.env, MOZ_DISABLE_UPDATE_PROCESSING: "1" }, stdio: "ignore" });
    exited = once(child, "close");
    const timed = new Promise((_, reject) => {
      timeout = setTimeout(() => reject(new Error(browser + " sent no Worker result")), 30_000);
    });
    return await Promise.race([report, timed, exited.then(([code]) => {
      throw new Error(browser + " exited before reporting Worker results (" + code + ")");
    })]);
  } finally {
    clearTimeout(timeout);
    if (child?.exitCode === null) child.kill("SIGTERM");
    if (exited) await exited.catch(() => {});
    server.closeAllConnections();
    server.close();
    await rm(profile, { recursive: true, force: true, maxRetries: 5 });
  }
}

if (!isMainThread) {
  parentPort.postMessage(runtime_checks());
} else {
  const [kind, workerPath] = process.argv.slice(2);
  assert.ok(kind === "baseline" || kind === "candidate");
  const browsers = {
    chrome: process.env.HSON_CHROME_BIN ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    firefox: process.env.HSON_FIREFOX_BIN ?? "/Applications/Firefox.app/Contents/MacOS/firefox",
  };
  const runtimes = { node: process.version };
  const results = {
    node: runtime_checks(),
    nodeWorker: (await once(new Worker(new URL(import.meta.url)), "message"))[0],
  };
  const workerCode = await readFile(workerPath);
  for (const [browser, executable] of Object.entries(browsers)) {
    const version = spawnSync(executable, ["--version"], { encoding: "utf8" });
    assert.equal(version.status, 0, browser + " is required for the installed Worker witness");
    runtimes[browser] = version.stdout.trim();
    results[browser + "DedicatedWorker"] = await browser_dedicated_worker(browser, executable, workerCode);
  }
  for (const [runtime, result] of Object.entries(results)) {
    assert.equal(result.error, undefined, runtime);
    assert.equal(result.domParser, "undefined", runtime);
    assert.equal(result.window, "undefined", runtime);
    assert.equal(result.workerScope, runtime.endsWith("DedicatedWorker") ? "function" : "undefined", runtime);
    assert.equal(result.safe, '<article id="safe"><p>ready</p></article>', runtime);
    assert.equal(result.malformedRejected, kind === "candidate", runtime);
    assert.equal(result.trustedAndUntrusted.length, 2, runtime);
    const expected = {
      $_tag: "_hson_root",
      $_content: [{ $_tag: "_hson_elem", $_content: [
        { $_tag: "p", $_content: [{ $_tag: "_hson_elem", $_content: [{ $_tag: "_hson_str", $_content: ["ready"] }] }] },
      ] }],
    };
    for (const [index, actual] of result.trustedAndUntrusted.entries()) {
      assert_canonical_oracle_graph_equal({
        launcher: runtime, caseId: "packed-runtime-p",
        operation: index === 0 ? "fromTrustedHtml" : "fromUntrustedHtml", expected, actual,
      });
    }
  }
  console.log(JSON.stringify({ runtimes, results }, null, 2));
}
