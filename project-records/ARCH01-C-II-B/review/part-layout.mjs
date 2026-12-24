import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";
import { resolve } from "node:path";
import { setImmediate as tick } from "node:timers/promises";

const repo = resolve(process.argv[2]);
const load = path => import(pathToFileURL(resolve(repo, "dist", path)).href);
const { browserPartExecution } = await load("api/continuation/closed/browser-part-execution.js");
const { readBrowserQueryLayout } = await load("internal/browser-query-plan.js");
const { is_hson_data_value } = await load("api/data/hson-data.js");

const exact = {name: "record", exactData: true, type: "data"};
const optional = {name: "missing", type: "data", optional: true};
const num = {name: "n", type: "num"};
const signature = (...parameters) => ({parameters, result: "num", successive: false});
const hash = n => String(n).repeat(64);
const root = index => [1, index];
const source = index => ["source", ["input", index]];
const site = (local, owner, proof, operands, signature, selected = [], captures = 0) =>
  ({local, owner, proof, operands, signature, qualifier: "num", name: local.toUpperCase(), captures, optional: selected, text: []});
const input = (name, serial) => ({kind: "data", name, owner: hash(serial), path: [], libraries: [name]});
const a = input("input", 1);
const omit = input("missing", 2);
const base = (ordinal, sourceSlot, omitSlot) => site("first", root(ordinal), hash(3), [
  ["construct", '{"zero":null,"literal":null,"absent":null}', [
    [["zero"], source(sourceSlot)],
    [["absent"], source(omitSlot)],
  ]],
  ["capture", 0],
], signature(exact, optional), [1], 1);
const follow = (ordinal, dependee) => site("derived", root(ordinal), hash(4), [["result", dependee, []]], signature(num));
const spare = ordinal => site("other", root(ordinal), hash(5), [["literal", "0"]], signature(num));
const opening = (site, permit) => [site.owner, [], site.captures === 1 ? [null] : [], hash(permit)];
const parse = (inputs, parts) => readBrowserQueryLayout(JSON.stringify({
  inputs, events: [], outputs: [], sites: [], parts: [parts.map(([site]) => site), parts.map(([site, permit]) => opening(site, permit))],
}));
const first = parse([a, omit], [[base(0, 0, 1), 6], [follow(1, 0), 7], [spare(2), 8]]);
const moved = parse([omit, a], [[spare(0), 8], [base(2, 1, 0), 6], [follow(1, 1), 7]]);
const replaced = parse([omit, a], [[spare(0), 8], [base(2, 1, 0), 9], [follow(1, 1), 7]]);
let ready = true;
let currentInputs;
const trace = [];
const requests = [];
const errors = [];
const receiver = browserPartExecution([], {
  FIRST(...args) {
    assert.equal(args.length, 2);
    assert.ok(is_hson_data_value(args[0]));
    assert.equal(args[1], undefined);
    const data = args[0].materialize();
    assert.equal(data.literal, null);
    assert.equal(Object.hasOwn(data, "absent"), false);
    trace.push(["FIRST", Object.is(data.zero, -0) ? "-0" : data.zero]);
    const pending = Promise.withResolvers();
    requests.push(pending);
    return pending.promise;
  },
  DERIVED(value) { trace.push(["DERIVED", value]); return value * 2; },
  OTHER(value) { trace.push(["OTHER", value]); return value; },
}, {
  ready: () => ready,
  report: error => errors.push(String(error)),
  sourceLost: () => false,
  select: ([_kind, slot]) => ({producers: [], value: currentInputs[slot]}),
  publish(lane, result, check, installed) {
    check();
    trace.push(["publish", lane.site.local, lane.path, result?.value ?? "withdrawn"]);
    installed();
    queueMicrotask(() => receiver.refresh());
  },
});
function display(generation, plan, values) {
  currentInputs = values;
  const [sites, openings] = plan.parts;
  const state = {generation, doc: {scopes: {occurrences: sites.map(({owner: root}) => ({root}))}}};
  receiver.prepare(state, openings, sites);
  receiver.refresh();
}
display(1, first, [-0, undefined]);
await tick();
assert.deepEqual(trace.slice(0, 2), [["FIRST", "-0"], ["OTHER", 0]]);
ready = false;
receiver.pause();
display(2, moved, [undefined, -0]);
requests[0].resolve(7);
await tick();
assert.equal(receiver.read(1), undefined);
ready = true;
receiver.refresh();
await tick();
assert.equal(requests.length, 1);
assert.equal(receiver.read(1).value, 7);
assert.equal(receiver.read(2).value, 14);
assert.ok(trace.some(entry => entry[0] === "publish" && entry[1] === "first" && entry[2][1] === 2));

display(2, moved, [undefined, 4]);
await tick();
assert.equal(requests.length, 2);
requests[1].resolve("outside signature");
await tick();
assert.equal(receiver.read(1), undefined);
assert.equal(receiver.read(2), undefined);

display(2, moved, [undefined, 9]);
await tick();
assert.equal(requests.length, 3);
display(3, replaced, [undefined, 9]);
await tick();
assert.equal(requests.length, 4);
requests[2].resolve(15);
await tick();
assert.equal(receiver.read(1), undefined);
requests[3].resolve(10);
await tick();
assert.equal(receiver.read(1).value, 10);
assert.equal(receiver.read(2).value, 20);
assert.deepEqual(errors, ["TypeError: Executable FIRST returned an invalid value."]);
receiver.clear();
console.log(JSON.stringify({trace, errors}));
