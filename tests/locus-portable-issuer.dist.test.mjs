import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { test } from "node:test";
import { build } from "esbuild";
import { locus, echo } from "hson-live/livemap";
import { bind_locus_http } from "hson-live/locus";
import { deliver_hosted_document } from "hson-live/ssr";
import { ordinary_hosted_locus } from "../dist/internal/ordinary-hosted-locus.js";
import { select_delivery_document } from "../dist/internal/delivery-document.js";
import { withChrome } from "../scripts/pilot/chrome.mjs";

async function exercise({ locus, echo, bind_locus_http, continue_hosted_document }, host) {
  const check = (condition, message) => { if (!condition) throw new Error(host + ": " + message); };
  if (host === "Window") check(typeof window === "object" && window === globalThis, "expected Window");
  if (host === "DedicatedWorker") {
    check(typeof DedicatedWorkerGlobalScope === "function" && self instanceof DedicatedWorkerGlobalScope,
      "expected a real DedicatedWorker");
  }
  check(host === "Node" ? typeof process === "object" : typeof process === "undefined" && !("process" in globalThis),
    "expected native Node or unshimmed browser globals");
  const authority = locus.create({
    page: { document: '<main "Portable issuer"/>', access: "shared" },
    hidden: { document: '<main "Private marker"/>', access: "private" },
  }, { authorizeProjection: ({ requested }) => requested });
  const endpoint = "/portable-issuer";
  const binding = bind_locus_http(authority, { endpoint });
  const transport = echo.transport.http({
    endpoint: "http://fixture.test" + endpoint,
    fetch: (input, options) => binding.handle(new Request(input, options), {}),
  });
  let receiver, tree, frame;
  try {
    const session = await authority.session.create({ libraries: ["page"] });
    const plain = session.now();
    check(plain.format === "hson-locus-session-now" && plain.libs.libraries.length === 1
      && plain.libs.libraries[0].name === "page" && !("html" in plain), "plain authorized cut");
    let denied = false;
    try { session.now({ html: "hidden" }); }
    catch (error) { denied = /requested session HTML document is unavailable/.test(error.message); }
    check(denied, "private HTML selection refused");

    const now = session.now({ html: "page" });
    check(now.document === "page" && now.html.includes("Portable issuer") && !now.html.includes("Private marker"),
      "selected HTML matches the authorized cut");
    check(JSON.stringify(now.libs) === JSON.stringify(plain.libs), "plain and HTML snapshot agree");
    const credential = session.credential;
    check(typeof credential === "string", "session has a credential");
    if (host === "Window") {
      frame = document.createElement("iframe");
      const loaded = new Promise((resolve, reject) => { frame.onload = resolve; frame.onerror = reject; });
      frame.srcdoc = now.html;
      document.body.append(frame);
      await loaded;
      const root = frame.contentDocument.documentElement;
      ({ echo: receiver, tree } = await continue_hosted_document({ now, credential, transport, root }));
      check(tree.realization.status === "active" && tree.dom.el() === root, "native continuation adopts existing page");
    } else {
      receiver = await echo.create({ now: structuredClone(now), credential, transport });
    }
    const installed = receiver.doc.must("page");
    check(installed.snap().includes("Portable issuer"), "receiver installed the selected Document");
    await authority.stage(stage => stage.doc.must("page").at([]).asElement().attrs.set("lang", "pt"));
    for (let attempt = 0; receiver.sync.appliedRev !== authority.rev && attempt < 150; attempt += 1) {
      await new Promise(resolve => setTimeout(resolve, 20));
    }
    check(authority.rev === 1 && receiver.sync.appliedRev === 1 && installed.at([]).attrs.get("lang") === "pt",
      "receiving continued through a later accepted change");
    if (tree) check(frame.contentDocument.documentElement.lang === "pt", "accepted change reached native Document");
    return { host, revision: receiver.sync.appliedRev };
  } finally {
    tree?.disposeAttachment();
    receiver?.dispose();
    frame?.remove();
    transport.dispose();
    binding.dispose();
    authority.dispose();
  }
}

test("Node portable issuer capture and ordinary receiving", async () => {
  assert.deepEqual(await exercise({ locus, echo, bind_locus_http }, "Node"), { host: "Node", revision: 1 });
});

test("issued Node HTML keeps ordinary default, explicit opt-in, and ineligible-cut fallback", async () => {
  const paths = {
    endpoint: "/session",
    module: "/ordinary.js",
    closed: { module: "/closed.js", pins: [], liveRecordLimit: 1_048_576 },
  };
  const previous = process.env.HSON_P14_M7_CANDIDATE;
  try {
    for (const control of [
      { label: "default", enabled: false, stale: false, asset: "ordinary.js" },
      { label: "opt-in", enabled: true, stale: false, asset: "closed.js" },
      { label: "stale capture fallback", enabled: true, stale: true, asset: "ordinary.js" },
    ]) {
      if (control.enabled) process.env.HSON_P14_M7_CANDIDATE = "1";
      else delete process.env.HSON_P14_M7_CANDIDATE;
      const authority = locus.create({ page: { document: "<main/>", access: "shared" } },
        { authorizeProjection: ({ requested }) => requested });
      let owned;
      try {
        owned = await ordinary_hosted_locus(authority).create({
          selected: select_delivery_document(authority.doc.must("page")), requested: { libraries: ["page"] },
          deliveryScope: {}, applicationIdentity: {}, signal: new AbortController().signal,
        });
        const now = owned.session.now({ html: "page" });
        if (control.stale) {
          await authority.stage(writer => writer.doc.must("page").at([]).asElement().attrs.set("lang", "pt"));
        }
        const body = await deliver_hosted_document(owned.session, now, paths).text();
        const selected = /<script type="module" src="\/([^"]+)" /.exec(body)?.[1];
        assert.equal(selected, control.asset, control.label);
      } finally {
        owned?.release();
        authority.dispose();
      }
    }
  } finally {
    if (previous === undefined) delete process.env.HSON_P14_M7_CANDIDATE;
    else process.env.HSON_P14_M7_CANDIDATE = previous;
  }
});

async function browser_bundle(host) {
  const inWindow = host === "Window";
  const windowImport = inWindow
    ? 'import { continue_hosted_document } from "hson-live";'
    : "const continue_hosted_document = undefined;";
  const launch = inWindow ? "globalThis.exerciseIssuer = run;" : "run().then(postMessage, error => postMessage({ error: String(error) }));";
  const compiled = await build({
    stdin: { contents: `
      import { locus, echo } from "hson-live/livemap";
      import { bind_locus_http } from "hson-live/locus";
      ${windowImport}
      const run = () => (${exercise.toString()})({ locus, echo, bind_locus_http, continue_hosted_document }, ${JSON.stringify(host)});
      ${launch}
    `, resolveDir: process.cwd() },
    bundle: true, format: "iife", platform: "browser", write: false,
    conditions: inWindow ? [] : ["worker"],
  });
  return compiled.outputFiles[0].text;
}

async function run_worker(source) {
  const url = URL.createObjectURL(new Blob([source], { type: "text/javascript" }));
  const worker = new Worker(url);
  try {
    return await new Promise((resolve, reject) => {
      worker.onmessage = event => resolve(event.data);
      worker.onerror = event => reject(new Error(event.message));
    });
  } finally {
    worker.terminate();
    URL.revokeObjectURL(url);
  }
}

test("real Window and DedicatedWorker issue without process and continue ordinary delivery", async () => {
  const directory = await mkdtemp(join(tmpdir(), "hson-portable-issuer-"));
  try {
    const file = join(directory, "index.html");
    await writeFile(file, "<!doctype html><html><head></head><body></body></html>");
    const [windowSource, workerSource] = await Promise.all([browser_bundle("Window"), browser_bundle("DedicatedWorker")]);
    const chrome = await withChrome(async ({ command, evaluate, until }) => {
      await command("Page.enable");
      await command("Page.navigate", { url: pathToFileURL(file).href });
      await until('location.protocol === "file:" && document.readyState === "complete"', "portable issuer host loaded");
      await evaluate(windowSource + "\ntrue");
      const windowResult = await evaluate("exerciseIssuer().catch(error => ({ error: String(error) }))");
      const workerResult = await evaluate(`(${run_worker.toString()})(${JSON.stringify(workerSource)})`);
      assert.deepEqual([windowResult, workerResult], [
        { host: "Window", revision: 1 }, { host: "DedicatedWorker", revision: 1 },
      ]);
    });
    assert.match(chrome.version, /^Chrome\//);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
