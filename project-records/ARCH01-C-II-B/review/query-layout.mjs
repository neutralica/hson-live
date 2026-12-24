import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";
import { resolve } from "node:path";
import { setImmediate as tick } from "node:timers/promises";

const repo = resolve(process.argv[2]);
const load = path => import(pathToFileURL(resolve(repo, "dist", path)).href);
const { browserQueryResults } = await load("api/continuation/closed/browser-query-results.js");
const { browserExecutableGraph } = await load("api/continuation/closed/browser-executable-graph.js");
const { readBrowserQueryLayout } = await load("internal/browser-query-plan.js");
const { is_hson_data_value } = await load("api/data/hson-data.js");

const owner = n => String(n).repeat(64);
const input = (name, serial) => ({kind: "data", name, owner: owner(serial), path: [], libraries: [name]});
const num = {name: "n", type: "num"};
const exact = {name: "exact", exactData: true, type: "data"};
const trailing = {name: "trailing", type: "num", optional: true};
const signature = (...parameters) => ({parameters, result: "num", successive: false});
const wireSite = (key, name, operands, signature, serial) => ({
  library: "results", key, name, owner: owner(serial), operands, signature,
});
const numeric = signature(num);
const primary = signature(num, exact, trailing);
const parsePlan = (inputs, sites) => readBrowserQueryLayout(JSON.stringify({inputs, sites, events: [], parts: [[], []], outputs: []}));
const empty = parsePlan([], []);
const a = input("input", 1);
const d = input("independent", 2);
const source = (index, serial = 3) => wireSite("copy", "SOURCE", [["input", index], '{\n  "kept": -0,\n  "n": null\n}'], primary, serial);
const dep = index => wireSite("derived", "DERIVE", [["answer", index]], numeric, 4);
const spare = index => wireSite("spare", "SPARE", [["input", index]], numeric, 5);
const early = parsePlan([a, d], [source(0), dep(0), spare(1)]);
const moved = parsePlan([d, a], [spare(0), source(1), dep(1)]);
const renewed = parsePlan([d, a], [spare(0), source(1, 6), dep(1)]);

const trace = [];
const next = [];
const errors = [];
const host = browserQueryResults(empty, {
  SOURCE(...args) {
    assert.equal(args.length, 2);
    assert.ok(is_hson_data_value(args[1]));
    assert.ok(Object.is(args[1].materialize().kept, -0));
    assert.equal(args[1].materialize().n, null);
    trace.push(["SOURCE", args[0]]);
    const deferred = Promise.withResolvers();
    next.push(deferred);
    return deferred.promise;
  },
  DERIVE(value) { trace.push(["DERIVE", value]); return value * 2; },
  SPARE(value) { trace.push(["SPARE", value]); return value; },
}, {
  ready: () => true,
  report: cause => errors.push(String(cause)),
  publish({answers}, check, installed) {
    check();
    trace.push(["publish", [...answers].map(([site, value]) => [site.key, value])]);
    installed();
  },
}, browserExecutableGraph);

const answer = index => host.select(["answer", index]);
const current = index => host.producersReady(answer(index).producers);
const display = (layout, inputs, grant = true) => host.display(inputs, [], grant, undefined, layout);
display(empty, []);
host.schedule();
await tick();
assert.deepEqual(trace, []);
display(early, ["2", "90"]);
host.schedule();
await tick();
assert.deepEqual(trace.slice(0, 2), [["SOURCE", 2], ["SPARE", 90]]);
display(moved, ["90", "2"]);
await tick();
assert.equal(next.length, 1);
next[0].resolve(5);
await tick();
assert.equal(answer(1).value, 5);
assert.equal(answer(2).value, 10);
assert.ok(current(1));
assert.ok(current(2));

display(moved, ["90", "3"]);
await tick();
assert.equal(next.length, 2);
next[1].reject(new Error("accepted answer stands"));
await tick();
assert.equal(answer(1).value, 5);
assert.equal(answer(2).value, 10);
assert.equal(current(1), false);
assert.equal(current(2), false);

display(moved, ["90", "4"]);
await tick();
display(moved, ["90", "2"]);
await tick();
assert.equal(next.length, 4);
next[2].resolve(101);
await tick();
assert.equal(answer(1).value, 5);
next[3].resolve(6);
await tick();
assert.equal(answer(2).value, 12);

display(moved, ["90", "5"]);
await tick();
display(renewed, ["90", "5"]);
await tick();
assert.equal(next.length, 6);
assert.equal(answer(1).value, undefined);
assert.equal(answer(2).value, undefined);
next[4].resolve(103);
await tick();
assert.equal(answer(1).value, undefined);
next[5].resolve(7);
await tick();
assert.equal(answer(2).value, 14);

display(renewed, ["90", "8"]);
await tick();
display(renewed, ["90", "8"], false);
assert.equal(answer(1).value, undefined);
assert.equal(answer(2).value, undefined);
next[6].resolve(134);
await tick();
assert.equal(answer(1).value, undefined);
display(renewed, ["90", "8"]);
host.schedule();
await tick();
assert.equal(next.length, 8);
next[7].resolve(9);
await tick();
assert.equal(answer(2).value, 18);
assert.deepEqual(errors, ["Error: accepted answer stands"]);
console.log(JSON.stringify({trace, errors}));
