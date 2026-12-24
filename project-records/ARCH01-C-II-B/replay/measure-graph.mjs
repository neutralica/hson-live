import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { Session } from "node:inspector/promises";
import { performance } from "node:perf_hooks";
import { setImmediate } from "node:timers/promises";
import { pathToFileURL } from "node:url";
import { resolve } from "node:path";

const root = resolve(process.argv[2]);
const runtime = existsSync(resolve(root, "dist/internal/executable-invocation.js"));
const load = path => import(pathToFileURL(resolve(root, "dist", path)).href);
const {browserExecutableGraph} = await load("api/continuation/closed/browser-executable-graph.js");
const {prepareBrowserGraph} = await load("internal/browser-executable-graph.js");
const {ordered_projected_value_at} = await load("core/ordered-projected-value-mutation.js");
const session = new Session();
session.connect();

const signature = {parameters: [{name: "input", type: "num"}, {name: "other", type: "num"}], result: "num", successive: false};
const scalarSite = {library: "result", key: "item", signature, name: "F", operands: [[0, []], "3"]};
const richSites = Array.from({length: 16}, (_, at) => ({...scalarSite, key: "r" + at,
  operands: [{shape: '{"input":null,"previous":null}', slots: [
    {path: ["input"], operand: [0, []]}, {path: ["previous"], operand: at === 0 ? "0" : [1, ["result", "r" + (at - 1)]]},
  ]}, "3"],
  signature: {...signature, parameters: [{name: "input", type: "data"}, signature.parameters[1]]}}));
const richPlan = {library: "result", libraries: [{name: "result", members: richSites.map(site => site.key), initial: "{}"}],
  copies: [], sites: richSites};
const input = {producers: []};
const median = values => [...values].sort((a, b) => a - b)[values.length >> 1];
const summary = values => ({median: median(values), min: Math.min(...values), max: Math.max(...values)});

async function run(profile) {
  const sites = profile === "scalar" ? [scalarSite] : richSites;
  const link = profile === "rich" ? prepareBrowserGraph(richPlan, 1) : undefined;
  const accepted = new Map();
  let sample, pending, expected, graph, published = 0, total = 0;
  function refreshMaterial() {
    if (link) sample = link.sample([input.value], accepted);
  }
  const handlers = {F(value, increment) {
    const answer = typeof value === "number" ? value + increment : value.input + value.previous + increment;
    return Promise.resolve(answer);
  }};
  const owner = {
    producers(operand) { return link?.producers(operand) ?? []; },
    select(...args) {
      const [operand, type] = runtime ? [args[0].operands[args[1]], args[2]] : args;
      return sample?.select(operand, type) ?? input;
    },
    publish(site, value, check, installed) {
      check();
      if (link) {
        accepted.set(site, {value, provenance: []});
        refreshMaterial();
      }
      published++;
      installed();
      if (site === sites.at(-1)) {
        assert.equal(value, expected);
        if (sample) assert.equal(ordered_projected_value_at(sample.data, ["result", site.key]), expected);
        total += value;
        pending();
      }
    },
    fail() { assert.fail("Unexpected failure"); },
    report(cause) { throw cause; },
  };
  const startMount = performance.now();
  graph = browserExecutableGraph(runtime ? sites : {sites}, handlers, owner);
  const mountMs = performance.now() - startMount;
  async function batch(turns, timings) {
    for (let at = 0; at < turns; at++) {
      input.value = (input.value ?? 0) + 1;
      expected = sites.length * (input.value + 3);
      const before = performance.now();
      const settled = new Promise(resolve => { pending = resolve; });
      refreshMaterial();
      graph.refresh();
      const submitted = performance.now();
      await settled;
      const done = performance.now();
      if (timings !== undefined) {
        timings.submission.push(submitted - before);
        timings.settlement.push(done - before);
      }
    }
  }
  await batch(40);
  const timings = {submission: [], settlement: []};
  const turns = profile === "scalar" ? 1000 : 200;
  const beforeTimings = published;
  await batch(turns, timings);
  assert.equal(published - beforeTimings, turns * sites.length);
  await setImmediate();
  globalThis.gc();
  await session.post("HeapProfiler.startSampling", {samplingInterval: 4096, includeObjectsCollectedByMajorGC: true,
    includeObjectsCollectedByMinorGC: true});
  await batch(turns);
  const {profile: heap} = await session.post("HeapProfiler.stopSampling");
  const byModule = {};
  function attribute(node) {
    const name = node.callFrame.url.replace(/^.*\/dist\//, "dist/");
    if (node.selfSize && name.startsWith("dist/")) byModule[name] = (byModule[name] ?? 0) + node.selfSize;
    let bytes = node.selfSize;
    for (const child of node.children) bytes += attribute(child);
    return bytes;
  }
  const allocation = attribute(heap.head);
  graph.dispose(false);
  return {profile, sites: sites.length, turns, mountMs, submissionMs: summary(timings.submission),
    settlementMs: summary(timings.settlement), allocation, byModule, published, total};
}
console.log(JSON.stringify(await run("scalar")));
console.log(JSON.stringify(await run("rich")));
session.disconnect();
