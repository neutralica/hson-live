import assert from "node:assert/strict";
import { build } from "esbuild";
import { bind_locus_http, hsonLiveHost, hsonLiveMap } from "hson-live";
import { start_node_application_host } from "hson-live/livehost/node";
import { withChrome } from "../../scripts/pilot/chrome.mjs";

const locus = hsonLiveMap.locus.create({
  page: { document: '<html <head/> <body <h1 "Useful SSR"/> <input id="draft" value="default"/> <hson-part lib:at=controls/count/>/>/>',
    access: "shared" },
  controls: { parts: { count: { document: '<hson:part:button id="count" event:count "Count"/>',
    events: { count: `<hson:event on:click
      num:x=^{click.clientX}
      {host:COUNT(^{x} false)}
      :x:num=^{x}
    >` } } }, access: "private" },
}, { authorizeProjection: ({ requested }) => requested });
let calls = 0;
const app = hsonLiveHost.create({ name: "pilot-web", actions: {
  COUNT: { target: "host", authority: "locus",
    signature: { parameters: [{ name: "horizontal", type: "num" }, { name: "flag", type: "bool" }], result: "data", successive: false },
    authorize(_context, args) {
      const value = args.materialize();
      return typeof value.horizontal === "number" && value.flag === false && Object.keys(value).length === 2;
    },
    handler({ stage }, args) {
      assert.equal(args.materialize().flag, false);
      stage.doc.must("page").at([]).asElement().attrs.set("data-count", String(++calls));
    } },
} });
app.bind(locus);
app.GET("/page", locus.doc.must("page"));

const binding = bind_locus_http(locus, { endpoint: "/pilot" });
const client = { principalId: "pilot-manual" };
let manualAttaches = 0;
for (const path of ["/pilot", "/pilot/sync"]) {
  app.POST(path, async request => {
    const message = await request.clone().json();
    if (message.type === "session-attach" && ++manualAttaches === 1) return new Response(null, { status: 403 });
    return binding.handle(request, client);
  });
}

const manualBundle = await build({
  stdin: { contents: `
    import { continue_hosted_document, hsonLiveMap } from "hson-live";
    export async function continuePage(root) {
      const setup = await fetch("/manual-setup").then(response => response.json());
      const transport = hsonLiveMap.echo.transport.http({ endpoint: location.origin + "/pilot" });
      try {
        const result = await continue_hosted_document({ ...setup, root, transport, interactions: {} });
        return { active: result.tree.realization.status === "active",
          adopted: result.tree.dom.el() === root, dispose() { result.tree.disposeAttachment(); result.echo.dispose(); transport.dispose(); } };
      } catch (error) { transport.dispose(); throw error; }
    }`, resolveDir: process.cwd() },
  bundle: true, format: "esm", platform: "browser", write: false,
});
const maintainedDataBundle = await build({
  entryPoints: ["tests/pilot/maintained-data-browser.mjs"],
  bundle: true, format: "iife", globalName: "maintainedDataTest", platform: "browser", minify: true, write: false,
});
const session = await locus.session.create({ libraries: ["page"] }, { connection: client });
const now = session.now({ html: "page" });
app.GET("/manual", () => new Response(now.html, { headers: { "content-type": "text/html" } }));
app.GET("/manual-setup", () => Response.json({ now, credential: session.credential }));
app.GET("/manual.js", () => new Response(manualBundle.outputFiles[0].text, { headers: { "content-type": "text/javascript" } }));
const host = await start_node_application_host({ applications: [app], host: "127.0.0.1", port: 0 });
let chrome;
try {
  chrome = await withChrome(async ({ command, evaluate, until, events }) => {
    const paused = [];
    events.set("Fetch.requestPaused", paused);
    await command("Page.enable");
    await command("Fetch.enable", { patterns: [{ urlPattern: "*.js*", requestStage: "Request" }] });
    await command("Page.navigate", { url: host.httpUrl + "/page" });
    await until("document.querySelector('h1')?.textContent === 'Useful SSR' && document.querySelector('[data-hson-ignition]')",
      "useful SSR before continuation");
    assert.equal(calls, 0);
    for (let turn = 0; paused.length === 0 && turn < 50; turn++) await evaluate("new Promise(r => setTimeout(r, 25))");
    assert.equal(paused.length, 1, "the actual content-addressed bootstrap was held");
    assert.match(paused[0].request.url, /[a-f0-9]{64}/);
    await evaluate(`globalThis.original = document.getElementById("draft");
      original.focus(); original.select(); true`);
    await command("Input.insertText", { text: "dirty draft" });
    assert.equal(await evaluate("original.value"), "dirty draft");
    await command("Fetch.continueRequest", { requestId: paused[0].requestId });
    await command("Fetch.disable");
    await until("!document.querySelector('[data-hson-ignition]')", "automatic LiveHost continuation");
    await locus.stage(stage => stage.doc.must("page").at([]).asElement().attrs.set("data-published", "yes"));
    await until("document.documentElement.dataset.published === 'yes'", "authority publication proves active continuation");
    assert.equal(await evaluate("document.getElementById('draft') === original && original.value === 'dirty draft'"), true);
    await evaluate("globalThis.trusted = false; document.querySelector('button').addEventListener('click', e => trusted = e.isTrusted); true");
    const point = await evaluate(`(() => {
      const box = document.querySelector("button").getBoundingClientRect();
      return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    })()`);
    for (const type of ["mousePressed", "mouseReleased"]) {
      await command("Input.dispatchMouseEvent", { type, ...point, button: "left", clickCount: 1 });
    }
    await until("trusted && document.documentElement.dataset.count === '1'", "native Event updated the document");
    assert.equal(calls, 1, "exactly one authorized Action execution");

    await command("Page.navigate", { url: host.httpUrl + "/manual" });
    await until("location.pathname === '/manual' && document.readyState === 'complete'", "manual first-attachment fixture");
    const result = await evaluate(`(async () => {
      const { continuePage } = await import('/manual.js');
      const root = document.documentElement, input = document.getElementById('draft');
      input.value = 'manual dirty draft';
      const markup = root.outerHTML;
      let failure;
      try { await continuePage(root); } catch (error) { failure = String(error); }
      const preserved = root === document.documentElement && root.outerHTML === markup &&
        input === document.getElementById('draft') && input.value === 'manual dirty draft';
      const retry = await continuePage(root);
      try { return { failure, preserved, adopted: retry.adopted, active: retry.active,
        dirty: document.getElementById('draft') === input && input.value === 'manual dirty draft' }; }
      finally { retry.dispose(); }
    })()`);
    assert.equal(manualAttaches, 2, "failed first attachment and valid retry both reached authority transport");
    assert.match(result.failure, /attach|continuation/i);
    assert.deepEqual({ ...result, failure: undefined }, {
      failure: undefined, preserved: true, adopted: true, active: true, dirty: true,
    });
    await command("Page.navigate", { url: "about:blank" });
    await until("location.href === 'about:blank' && document.readyState === 'complete'", "standalone maintained Data fixture");
    const standalone = await evaluate(maintainedDataBundle.outputFiles[0].text + "\nmaintainedDataTest.run()");
    assert.deepEqual(standalone, {
      initial: "0,0", rendered: "19,21", stable: true, calls: 3, rev: 2,
      data: {name:"Pointer",x:19,y:21,visible:true}, detached: true, requests: 0,
    });
  });
} finally {
  binding.dispose();
  await host.dispose();
  locus.dispose();
}
process.send?.({ witness: "native-livehost", ...chrome });
