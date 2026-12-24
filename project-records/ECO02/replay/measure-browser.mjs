import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { brotliCompressSync, gzipSync } from "node:zlib";

const [root, witness, pass, mode = "all"] = process.argv.slice(2);
const library = file => import(pathToFileURL(resolve(root, file)));
const sizes = bytes => [bytes.length, gzipSync(bytes, { level: 9 }).length, brotliCompressSync(bytes).length];
const digest = bytes => createHash("sha256").update(bytes).digest("hex");
const { withChrome } = await library("scripts/pilot/chrome.mjs");
const { start_node_application_host } = await library("dist/api/livehost/node/livehost.node-application-host.js");
const { hosted_release_approval } = await library("dist/api/livehost/node/livehost.node-hosted-approval.js");
const { provision_local_app_browser_actions } = await library("scripts/local-app-browser-actions.mjs");
const instrument = witness === "deck-instrument";
const app = resolve(root, "..", "fixtures", root.split("/").at(-1), "eco02-" + (instrument ? "deck" : witness));
const entry = resolve(app, "dist/main.js");
const { application } = await import(pathToFileURL(entry));
const options = { applications: [application], host: "127.0.0.1", port: 0 };
await provision_local_app_browser_actions(options, entry, app);
const approval = hosted_release_approval.get(options)?.approvals.get(application)?.[0];
assert.ok(approval?.browserLocal);
const asset = approval.browserLocal.receiver;
const stock = Object.fromEntries(await Promise.all(["hosted-document", "hosted-document-closed", "hosted-document-ordinary"].map(async key =>
  [key, sizes(await readFile(resolve(root, "dist", key + ".js")))])));

async function fixture({ kind, n, wide, instrument }) {
  const { errors } = globalThis.__p14;
  const input = wide
    ? [...document.querySelectorAll("section")].find(e => e.querySelector("h2")?.textContent === "Temperature converter")?.querySelector("input[type=range]")
    : document.querySelector((instrument ? ".instrument" : ".graphics") + " input[type=range]");
  const peer = input?.closest("section");
  const pointer = document.querySelector(".tracking-surface");
  const passive = [...document.querySelectorAll(".eco-passive")];
  if (!input || !peer || !pointer) throw Error("fixture missing");
  const verify = value => {
    if (wide && !peer.textContent.includes("Fahrenheit: " + Math.round((value * 9) / 5 + 32) + " °F")) {
      throw Error("temperature mismatch " + peer.textContent + " " + JSON.stringify(errors));
    }
    if (instrument && (peer.querySelectorAll("circle")[2].getAttribute("r") !== String(value)
      || peer.querySelector("g").getAttribute("transform") !== "rotate(" + value + " 120 120)"
      || peer.querySelector("svg text").textContent !== value + "°")) {
      throw Error("instrument mismatch " + peer.outerHTML.slice(0, 1200) + " " + JSON.stringify(errors));
    }
    if (!wide && !instrument && (peer.querySelector("circle").getAttribute("r") !== String(value)
      || peer.querySelector("p").textContent !== "Radius: " + value
      || peer.querySelector("p").getAttribute("title") !== "Current value: " + value
      || peer.style.getPropertyValue("--level").trim() !== String(value))) {
      throw Error("graphics mismatch " + peer.outerHTML.slice(0, 1200) + " " + JSON.stringify(errors));
    }
  };
  const fire = i => {
    if (kind === "blocked") pointer.dispatchEvent(new PointerEvent("pointermove", { bubbles: true, clientX: i, clientY: 4 }));
    else {
      const value = kind === "equal" ? 14 : i % 2 ? 15 : 36;
      input.value = String(value);
      input.dispatchEvent(new Event("input", { bubbles: true }));
    }
  };
  const flush = async () => { for (let i = 0; i < 8; i++) await Promise.resolve(); };
  if (kind === "blocked") { fire(3); await flush(); }
  else for (let i = 0; i < 12; i++) { fire(i); await flush(); }
  if (kind !== "blocked") verify(kind === "equal" ? 14 : 15);
  const before = globalThis.__p14.metrics, errorCount = errors.length, pointerBefore = pointer.textContent;
  const records = [];
  const observer = new MutationObserver(batch => { records.push(...batch); });
  observer.observe(document.body, { subtree: true, childList: true, attributes: true, characterData: true });
  const samples = [], settledSamples = [];
  for (let i = 0; i < n; i++) {
    const start = performance.now();
    fire(kind === "blocked" ? i + 4 : i);
    samples.push(performance.now() - start);
    if (kind !== "blocked") await flush();
    settledSamples.push(performance.now() - start);
  }
  records.push(...observer.takeRecords());
  observer.disconnect();
  if (!input.isConnected || !peer.isConnected || passive.some(node => !node.isConnected) || errors.length !== errorCount) {
    throw Error("native continuity failed " + JSON.stringify(errors));
  }
  if (kind === "blocked") {
    if (pointer.textContent !== pointerBefore || records.length) throw Error("a throttled Event reached native output");
  } else verify(kind === "equal" ? 14 : (n - 1) % 2 ? 15 : 36);
  if (kind === "equal" && records.length) throw Error("equal Event changed native output");
  if (kind === "changing" && records.length === 0) throw Error("changing Event had no native effect");
  const counters = {}, metrics = globalThis.__p14.metrics;
  for (const key of Object.keys(metrics)) if (typeof metrics[key] === "number") counters[key] = metrics[key] - (before[key] ?? 0);
  const native = records.reduce((acc, { type }) => ({ ...acc, [type]: (acc[type] ?? 0) + 1 }), {});
  return { kind, n, samples, settledSamples, counters, native, count: passive.length };
}

let host;
try {
  host = await start_node_application_host(options);
  const url = host.httpUrl + "/";
  const html = Buffer.from(await (await fetch(url)).text());
  const results = [];
  const chrome = await withChrome(async browser => {
    const { command, evaluate, until, events } = browser;
    await command("Network.enable");
    const responses = [];
    events.set("Network.responseReceived", responses);
    await command("Page.enable");
    await command("Page.navigate", { url });
    await until("globalThis.__p14?.phase === 'ready'", "closed Deck continuation ready");
    assert(responses.some(({ response }) => response.url.endsWith(asset.filename)), "linked asset served");
    const served = Buffer.from(await (await fetch(new URL(responses.find(({ response }) => response.url.endsWith(asset.filename)).response.url))).arrayBuffer());
    assert.equal(digest(served), digest(asset.bytes));
    const wide = witness !== "deck" && !instrument;
    const batch = (kind, n) => evaluate(`(${fixture})(${JSON.stringify({ kind, n, wide, instrument })})`);
    const sum = node => node.selfSize + node.children.reduce((total, child) => total + sum(child), 0);
    for (const kind of ["changing", "equal", "blocked"]) {
      const n = kind === "blocked" ? 36 : 64;
      const timing = await batch(kind, n);
      assert.equal(timing.count, wide ? Number(witness) : 0);
      const row = { ...timing };
      if (mode === "all") {
        if (!wide && kind === "blocked") await new Promise(resolve => setTimeout(resolve, 30));
        await command("HeapProfiler.collectGarbage");
        await command("HeapProfiler.startSampling", { samplingInterval: 16384,
          includeObjectsCollectedByMajorGC: true, includeObjectsCollectedByMinorGC: true });
        await batch(kind, n);
        row.allocation = sum((await command("HeapProfiler.stopSampling")).profile.head);
        if (!wide && kind === "blocked") await new Promise(resolve => setTimeout(resolve, 30));
        const trace = [], complete = [];
        events.set("Tracing.dataCollected", trace);
        events.set("Tracing.tracingComplete", complete);
        await command("Tracing.start", { categories: "devtools.timeline,v8", transferMode: "ReportEvents" });
        await batch(kind, n);
        await command("Tracing.end");
        for (let i = 0; !complete.length && i < 160; i++) await new Promise(resolve => setTimeout(resolve, 25));
        assert(complete.length, "GC tracing completed");
        events.delete("Tracing.dataCollected");
        events.delete("Tracing.tracingComplete");
        const gc = trace.flatMap(({ value }) => value).filter(e => e.ph === "X" && ["MinorGC", "MajorGC"].includes(e.name));
        row.gc = { minor: gc.filter(e => e.name === "MinorGC").length, major: gc.filter(e => e.name === "MajorGC").length,
          ms: gc.reduce((total, e) => total + e.dur / 1000, 0) };
      }
      results.push(row);
    }
  });
  assert.equal(results.length, 3);
  const parts = await readFile(resolve(app, "dist/markup/parts2.js"));
  console.log("ECO02_BROWSER " + JSON.stringify({ arm: root.split("/").at(-1), witness, pass, chrome: chrome.version,
    stock, linked: sizes(asset.bytes), linkedDigest: digest(asset.bytes), html: sizes(html), partsDigest: digest(parts), results }));
} finally {
  await host?.dispose();
  if (!host) await application.dispose();
}
