import assert from "node:assert/strict";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import { withChrome } from "./pilot/chrome.mjs";

await test("authored Event occurrences maintain browser-local Data", async () => {
  const fixture = fileURLToPath(new URL("../tests/browser/livemap-occurrence-data.entry.mjs", import.meta.url));
  const bundle = await build({ entryPoints: [fixture], write: false, bundle: true, platform: "browser",
    format: "iife", globalName: "witness", target: "es2022" });
  const browser = await withChrome(async ({ evaluate, command, events }) => {
    const requests = [];
    events.set("Network.requestWillBeSent", requests);
    await command("Network.enable");
    await evaluate(bundle.outputFiles[0].text + "\ntrue");
    await evaluate("globalThis.demo = witness.start(); true");
    const sample = "({pos:demo.map.data.pos.snap(),rev:demo.map.rev,text:document.querySelector('output').textContent})";
    assert.deepEqual(await evaluate(sample), { pos: {}, rev: 0, text: "" });
    await command("Input.dispatchMouseEvent", { type: "mouseMoved", x: 117, y: 93 });
    assert.deepEqual(await evaluate(sample), { pos: { x: 117, y: 93 }, rev: 1, text: "x: 117 y: 93" });
    await evaluate("demo.dispose(); delete globalThis.demo");
    for (const scenario of ["admission", "transfer", "restore", "lifetime", "ambiguity", "selection", "multipleReceivers", "once", "interleavedQueries", "displayCorrespondence", "completeIteratorContinuity", "resourceBearingIterator", "executableQueryText"]) {
      console.log(scenario, await evaluate("witness." + scenario + "()"));
    }
    assert.equal(requests.length, 0);
  });
  console.log(browser.version, "finished maintained occurrence Data checks with zero page requests");
});
