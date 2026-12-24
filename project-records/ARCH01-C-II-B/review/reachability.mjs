import assert from "node:assert/strict";
import { fileURLToPath, pathToFileURL } from "node:url";
import { resolve } from "node:path";
const repo = resolve(process.argv[2]);
const { build_hosted_bootstrap } = await import(pathToFileURL(resolve(repo, "scripts/hosted-bootstrap-build.mjs")).href);
const entry = fileURLToPath(import.meta.url).replace(/reachability\.mjs$/, "late-handler.mjs");
const signature = {parameters: [{name: "n", type: "num"}], result: "num", successive: false};
const receiver = "a".repeat(64);
const query = {inputs: [], events: [{id: "document-event/info/click", proof: receiver}], sites: [], outputs: [], parts: [[], []]};
const plan = {abi: 4, receiver, application: "b".repeat(64), route: "/", document: "page", presentation: "scalar", definitions: [], query};
const inspected = ["internal/executable-receiving.js", "internal/executable-authored-binding.js",
  "internal/executable-invocation.js", "api/continuation/closed/browser-executable-graph.js",
  "api/continuation/closed/browser-part-execution.js", "api/continuation/closed/browser-query-results.js",
  "internal/browser-query-plan.js", "api/livemap/livemap.core.js"];
const stats = {};
for (const [name, deployment] of [
  ["packetOnly", plan],
  ["lateScalar", {...plan, definitions: [{name: "RUN", version: "v1", bindings: [], signature}]}],
]) {
  const bundler = await build_hosted_bootstrap("browser-local", {plan: JSON.stringify(deployment), entry});
  const output = Object.values(bundler.metafile.outputs)[0];
  const reachability = Object.fromEntries(inspected.map(path =>
    [path, output.inputs["dist/" + path]?.bytesInOutput ?? 0]));
  assert.ok(reachability["api/continuation/closed/browser-query-results.js"] > 0);
  assert.ok(reachability["internal/browser-query-plan.js"] > 0);
  assert.equal(reachability["internal/executable-authored-binding.js"], 0);
  assert.equal(reachability["api/livemap/livemap.core.js"], 0);
  for (const path of ["internal/executable-receiving.js", "api/continuation/closed/browser-executable-graph.js",
    "api/continuation/closed/browser-part-execution.js"]) {
    if (name === "packetOnly") assert.equal(reachability[path], 0);
    else assert.ok(reachability[path] > 0);
  }
  stats[name] = reachability;
}
assert.equal(stats.packetOnly["internal/executable-invocation.js"], 0);
console.log(JSON.stringify(stats, null, 2));
