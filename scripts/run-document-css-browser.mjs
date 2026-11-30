import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { createServer } from "node:http";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import WebSocket from "ws";
import { compose_client_projection_internal } from "../src/api/echo/echo.projection.ts";
import { hsonLiveMap } from "../src/index.ts";
import { document_css_state_internal } from "../src/api/livemap/livemap.libraries.ts";
import { render_portable_document_stylesheet_carriers } from "../src/internal/css/portable-document-stylesheet.ts";
import { chromeIsolationArgs } from "./validation-host-flags.mjs";

await test("Native Chrome document CSS and CssMap without JavaScript", async () => {
  const candidates = [process.env.HSON_CHROME_BIN,
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/Applications/Chromium.app/Contents/MacOS/Chromium", "google-chrome", "chromium"]
    .filter((candidate) => candidate !== undefined);
  const chromeBinary = candidates.find((candidate) => (!candidate.includes("/") || existsSync(candidate))
    && spawnSync(candidate, ["--version"], { encoding: "utf8" }).status === 0);
  if (chromeBinary === undefined) throw new Error("Document CSS browser check requires Chrome or Chromium.");

  const map = hsonLiveMap.fromLibraries({ page: {
    document: '<html <head <title "CSS"/> <style "#home-screen{color:red;}"/>/> <body <main id="home-screen" "Styled"/> <p id="layer-first-paint"/> <p id="t " class="x"/> <p id="animation-first-paint"/> <p id="escaped-newline"/>/>/>',
  } });
  map.doc.must("page").css.stylesheet(String.raw`#home-screen { color: rgb(0, 0, 255); display: grid; }
  @layer { #layer-first-paint { color: red !important; } #layer-first-paint { color: blue !important; } }
  #t\ { CoLoR:red; font-family:foo\ ; }
  @layer { @media screen { #escaped-newline { --x:"review\
word"; font-family:var(--x); } } }
  @keyframes first { 0% { opacity:.2; } from { opacity:.8; } to { opacity:1; } }
  #animation-first-paint { animation: first 100s linear both paused; }
`);
  map.doc.must("page").css.scope("escaped", "@layer").media("screen").sel("#escaped-newline").setProp("--x", '"review\\\nword"');
  map.doc.must("page").css.scope("escaped", "@layer").media("screen").sel("#escaped-newline").setProp("font-family", "var(--x)");
  const html = map.doc.must("page").render();
  const expectedCarriers = render_portable_document_stylesheet_carriers(document_css_state_internal(map.doc.must("page")));
  assert.equal((html.match(/data-hson-managed-document-css/g) ?? []).length, expectedCarriers.length);

  const structuredDefinition = {
    document: '<html <head/> <body <main @:target id="structured-target"/>/>/>',
    stylesheet: { color: "rgb(1, 2, 3)", "--tone": "rgb(4, 5, 6)",
      "& > body": { padding: { value: 5, unit: "px" } },
      "@:target": { color: "var(--tone)", width: { value: 37, unit: "px" }, __before: { content: '"prefix"' } },
      $media: { screen: { "@:target": { display: "grid" } } },
    },
  };
  const structured = hsonLiveMap.fromLibraries({ page: structuredDefinition });
  const localLocus = hsonLiveMap.locus.create({}, { local: [{ name: "page", initializer: structuredDefinition }], authorizeProjection: () => ({ libraries: ["page"] }) });
  const localNow = (await localLocus.session.create({ libraries: ["page"] })).now();
  const localMap = compose_client_projection_internal(localNow.libs, JSON.parse(JSON.stringify(localNow.local)));
  const structuredHtml = localMap.doc.must("page").render();
  assert.equal(structuredHtml, structured.doc.must("page").render());
  localLocus.dispose();
  assert.match(structuredHtml, /hson:quad="target"/);
  const server = createServer((_request, response) => {
    response.writeHead(200, { "content-type": "text/html; charset=utf-8" });
    response.end((_request.url === "/structured" ? structuredHtml : html) + '<script>document.documentElement.dataset.scriptRan="yes"</script>');
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  if (address === null || typeof address === "string") throw new Error("Browser fixture server failed.");
  const profile = await mkdtemp(join(tmpdir(), "hson-document-css-browser-"));
  let chrome;
  let socket;
  try {
    chrome = spawn(chromeBinary, [
      "--headless=new", ...chromeIsolationArgs, "--disable-javascript", "--disable-gpu", "--no-first-run",
      "--no-default-browser-check", "--remote-debugging-port=0", `--user-data-dir=${profile}`,
      `http://127.0.0.1:${address.port}/`,
    ], { stdio: "ignore" });
    const deadline = Date.now() + 20_000;
    let debuggerPort;
    while (Date.now() < deadline) {
      try {
        debuggerPort = Number((await readFile(join(profile, "DevToolsActivePort"), "utf8")).split("\n")[0]);
        if (Number.isInteger(debuggerPort) && debuggerPort > 0) break;
      } catch { /* Chrome has not initialized its profile yet. */ }
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    if (!debuggerPort) throw new Error("Chrome did not open a DevTools endpoint.");
    let target;
    while (Date.now() < deadline) {
      const pages = await (await fetch(`http://127.0.0.1:${debuggerPort}/json/list`)).json();
      target = pages.find((entry) => entry.type === "page" && entry.url.includes(String(address.port)));
      if (target !== undefined) break;
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    if (target === undefined) throw new Error("Chrome did not load the rendered document.");
    socket = new WebSocket(target.webSocketDebuggerUrl);
    await new Promise((resolve, reject) => { socket.once("open", resolve); socket.once("error", reject); });
    let nextId = 0;
    const pending = new Map();
    socket.on("message", (raw) => {
      const message = JSON.parse(raw.toString());
      if (message.id === undefined) return;
      const task = pending.get(message.id);
      if (task === undefined) return;
      pending.delete(message.id);
      if (message.error) task.reject(new Error(message.error.message));
      else task.resolve(message.result);
    });
    const send = (method, params = {}) => new Promise((resolve, reject) => {
      const id = ++nextId;
      pending.set(id, { resolve, reject });
      socket.send(JSON.stringify({ id, method, params }));
    });
    await send("Page.enable");
    await send("Emulation.setScriptExecutionDisabled", { value: true });
    const loaded = new Promise(resolve => { const listener = raw => { if (JSON.parse(raw.toString()).method === "Page.loadEventFired") { socket.off("message", listener); resolve(); } }; socket.on("message", listener); });
    await send("Page.reload"); await loaded;
    await send("DOM.enable");
    await send("CSS.enable");
    const { root } = await send("DOM.getDocument");
    let home;
    while (Date.now() < deadline) {
      ({ nodeId: home } = await send("DOM.querySelector", { nodeId: root.nodeId, selector: "#home-screen" }));
      if (home) break;
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    assert.ok(home, "rendered body reached Chrome with JavaScript disabled");
    const { computedStyle } = await send("CSS.getComputedStyleForNode", { nodeId: home });
    const property = (name) => computedStyle.find((entry) => entry.name === name)?.value;
    assert.equal(property("display"), "grid");
    assert.equal(property("color"), "rgb(0, 0, 255)");
    const { nodeIds: managed } = await send("DOM.querySelectorAll", {
      nodeId: root.nodeId, selector: "style[data-hson-managed-document-css='managed']",
    });
    assert.equal(managed.length, expectedCarriers.length);
    const actualCarriers = await send("Runtime.evaluate", { expression: "JSON.stringify([...document.querySelectorAll('style[data-hson-managed-document-css=managed]')].map(style => style.textContent))", returnByValue: true });
    assert.deepEqual(JSON.parse(actualCarriers.result.value), expectedCarriers);
    const { nodeId: htmlNode } = await send("DOM.querySelector", { nodeId: root.nodeId, selector: "html" });
    const { attributes } = await send("DOM.getAttributes", { nodeId: htmlNode });
    assert.equal(attributes.includes("data-script-ran"), false, "script execution is explicitly disabled");
    for (const [selector, values] of [["#layer-first-paint", {color:"rgb(0, 0, 255)"}], [".x", {color:"rgb(255, 0, 0)", "font-family":'"foo "'}], ["#animation-first-paint", {opacity:"0.8"}], ["#escaped-newline", {"font-family":"reviewword"}]]) {
      const {nodeId} = await send("DOM.querySelector", {nodeId:root.nodeId, selector});
      assert.ok(nodeId);
      const {computedStyle} = await send("CSS.getComputedStyleForNode", {nodeId});
      for (const [name, value] of Object.entries(values)) assert.equal(computedStyle.find(item => item.name === name)?.value, value, selector + " SSR " + name);
    }
    const structuredLoaded = new Promise(resolve => { const listener = raw => { if (JSON.parse(raw.toString()).method === "Page.loadEventFired") { socket.off("message", listener); resolve(); } }; socket.on("message", listener); });
    await send("Page.navigate", { url: `http://127.0.0.1:${address.port}/structured` }); await structuredLoaded;
    const { root: structuredRoot } = await send("DOM.getDocument");
    for (const [selector, expected] of [["html", { color: "rgb(1, 2, 3)" }], ["body", { "padding-top": "5px" }],
      ["#structured-target", { color: "rgb(4, 5, 6)", width: "37px", display: "grid" }]]) {
      const { nodeId } = await send("DOM.querySelector", { nodeId: structuredRoot.nodeId, selector }); assert.ok(nodeId);
      const { computedStyle } = await send("CSS.getComputedStyleForNode", { nodeId });
      for (const [name, value] of Object.entries(expected)) assert.equal(computedStyle.find(item => item.name === name)?.value, value, `structured SSR ${selector} ${name}`);
    }
    const { nodeId: structuredHtmlNode } = await send("DOM.querySelector", { nodeId: structuredRoot.nodeId, selector: "html" });
    assert.equal((await send("DOM.getAttributes", { nodeId: structuredHtmlNode })).attributes.includes("data-script-ran"), false);
    console.log("Document CSS text and CssMap native Chrome/no-JavaScript acceptance passed.");
  } finally {
    socket?.close();
    if (chrome !== undefined && chrome.exitCode === null) {
      const closed = new Promise((resolve) => chrome.once("close", resolve));
      chrome.kill("SIGTERM");
      await closed;
    }
    await new Promise((resolve) => server.close(resolve));
    await rm(profile, { recursive: true, force: true });
  }
});
