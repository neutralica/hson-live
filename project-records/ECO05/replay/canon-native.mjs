import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
const [arm, count] = process.argv.slice(2);
process.env.ECO05_CANON_SIZE = count;
const library = file => import(pathToFileURL(resolve(arm, file)));
const {withChrome} = await library("scripts/pilot/chrome.mjs");
const {start_node_application_host} = await library("dist/api/livehost/node/livehost.node-application-host.js");
const {application} = await import("./hson-canon/native-dist/native-probe.js");
const options = {applications:[application], port:0, security: new Map([[application.name, { origin: () => ({ok:true}), authorize: () => ({ok:true}), authenticate: () => ({ok:true, value:{id:"canon-local", anonymous:false}}) }]]), log(event) { if (event.error || event.type.includes("diagnostic")) console.error(event.code, event.error ?? event.message); }};
if (process.env.ECO05_CANON_CLOSED === "1") {
  const {hosted_release_approval} = await library("dist/api/livehost/node/livehost.node-hosted-approval.js");
  const {load_installed_hosted_generation} = await library("dist/api/livehost/node/livehost.node-hosted-generation.js");
  const installed = load_installed_hosted_generation();
  hosted_release_approval.set(options, {installed, id:installed.id, approvals:new Map([[application,[{path:"/", document:"page", events:"withheld", evidence:installed.id}]]])});
}
const host = await start_node_application_host(options);
const rows = [];
const initial = await fetch(host.httpUrl);
await initial.arrayBuffer();
try {
  assert.equal(initial.status, 200, "Canon SSR admission");
  const version = await withChrome(async browser => {
    await browser.command("Page.enable");
    await browser.command("Page.navigate", {url: host.httpUrl});
    await browser.until('document.querySelector(".name") && document.readyState === "complete"', "Canon SSR")
      .catch(async error => { console.error(await browser.evaluate("document.body.textContent.slice(0, 550)")); throw error; });
    const write = operation => fetch(host.httpUrl + "/write?operation=" + operation, {method: "POST"}).then(res => res.json());
    const warmup = await write("warmup");
    assert.equal(warmup.accepted, true, JSON.stringify(warmup));
    await browser.until('document.querySelector(".name")?.textContent === "Native warmup"', "Canon live warmup");
    await browser.evaluate(`{
      globalThis.canonObserved = [];
      globalThis.canonObserver = new MutationObserver(records => canonObserved.push(...records));
      canonObserver.observe(document.body, {subtree:true, childList:true, characterData:true, attributes:true});
      globalThis.canonPeers = [...document.querySelectorAll("body > ul *")];
      globalThis.canonText = canonPeers.map(element => element.firstChild);
    }`);
    for (const [operation, condition] of [
      ["scalar", 'document.querySelector(".name")?.textContent === "ECO03 brine"'],
      ["nested", 'document.querySelector(".amount")?.textContent === "101"'],
      ["unrelated", "true"], ["unchanged", "true"], ["rejected", "true"],
    ]) {
      const reply = await write(operation);
      assert.equal(reply.accepted, operation !== "rejected", JSON.stringify(reply));
      await browser.until(condition, "Canon " + operation);
      await browser.evaluate("new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))");
      const data = await browser.evaluate(`(() => {
        const nodes = [...document.querySelectorAll("body > ul *")];
        canonObserved.push(...canonObserver.takeRecords());
        const changes = canonObserved.map(record => [record.type, record.target.nodeName, record.attributeName,
          record.addedNodes.length, record.removedNodes.length]);
        canonObserved.length = 0;
        const result = {nodes:nodes.length, sameElements:nodes.filter((node,index) => node === canonPeers[index]).length,
          sameFirstChild:nodes.filter((node,index) => node.firstChild === canonText[index]).length,
          content:document.querySelector("body > ul").textContent, changes};
        canonPeers = nodes;
        canonText = nodes.map(element => element.firstChild);
        return result;
      })()`);
      const digest = createHash("sha256").update(data.content).digest("hex");
      delete data.content;
      rows.push({operation, ...reply, ...data, digest});
    }
  });
  console.log(JSON.stringify({arm, count:Number(count), node:process.version, profile:process.env.ECO05_CANON_CLOSED === "1" ? "closed" : "ordinary", chrome:version.version, rows}));
} finally {
  await host.dispose();
}
