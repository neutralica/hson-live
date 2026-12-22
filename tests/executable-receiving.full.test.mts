import assert from "node:assert/strict";
import { test } from "node:test";
import { setImmediate } from "node:timers/promises";
import { parse_authored_data_library } from "../src/api/livemap/livemap.data.authoring.js";
import type { OrderedProjectedValue } from "../src/core/ordered-projected-value.js";
import { ordered_projected_value_at } from "../src/core/ordered-projected-value-mutation.js";
import { optional_ordered_projected_value_equal } from "../src/core/ordered-projected-value.js";
import { executable_receiving } from "../src/internal/executable-receiving.js";

const count = { library: "out", key: "count" }, caption = { library: "out", key: "caption" };
const signature = {parameters: [{name: "n", type: "num"}], result: "num", successive: false} as const;
const tick = () => setImmediate();
const declaration = `<front true count ?{local:COUNT(
  ?{ input }
) OR 0} caption ?{local:CAPTION(?{out «count»}) OR 0} tail null>`;

test("the receiving source preserves authored positions and keeps ordinary Data inert", () => {
  const source = parse_authored_data_library(declaration, "executable");
  assert.deepEqual(source.members, ["front", "count", "caption", "tail"]);
  assert.equal(ordered_projected_value_at(source.value, ["count"]), 0);
  assert.equal(source.applications[0].application.operands[0].kind, "maintained");
  assert.equal(source.applications[1].application.key, "CAPTION");
  assert.throws(() => parse_authored_data_library(declaration));
  assert.throws(() => parse_authored_data_library("<nested <x ?{local:COUNT(1)}>>", "executable"));
});

test("equal acceptance advances freshness and dependent computations without a duplicate publication", async () => {
  const source = parse_authored_data_library(declaration, "executable");
  const sites = source.applications.map(site => ({library: "out", ...site}));
  const values = new Map<string, OrderedProjectedValue>();
  values.set("count", 0);
  values.set("caption", 0);
  let input = 1;
  const resolutions: Array<(value: number) => void> = [];
  const outputs: unknown[] = [], calls: unknown[] = [];
  const errors: unknown[] = [];
  const graph = executable_receiving(sites, name => name === "COUNT" ? {
    signature, invoke(value) {
      calls.push(value);
      return new Promise<number>(resolve => resolutions.push(resolve));
    },
  } : {signature, invoke: value => {calls.push(["caption", value]); return 10; }}, {
    resolve(operand) {
      if (operand.kind === "maintained" && operand.reference.library === "input") return {read: () => input, producers: []};
      return {read: () => values.get("count"), producers: [count]};
    },
    publish(site, value, assertCurrent, installed) {
      assertCurrent();
      if (!optional_ordered_projected_value_equal(values.get(site.key), value)) {
        values.set(site.key, value);
        outputs.push([site.key, value]);
      }
      installed();
    },
    withdraw() {values.clear(); },
    report(_site, cause) {errors.push(cause); },
  });
  graph.refresh();
  await tick();
  assert.deepEqual(calls, [1]);
  assert.equal(graph.current(count), false);
  assert.equal(values.get("count"), 0);
  resolutions.shift()!(5);
  await tick();
  assert.equal(graph.current(count), true);
  assert.equal(graph.current(caption), true);
  assert.deepEqual(outputs, [["count", 5], ["caption", 10]]);
  input = 2;
  graph.refresh();
  assert.equal(graph.current(count), false);
  assert.equal(graph.current(caption), false);
  assert.equal(values.get("count"), 5);
  await tick();
  input = 3;
  graph.refresh();
  input = 2;
  graph.refresh();
  resolutions.shift()!(99);
  await tick();
  assert.equal(values.get("count"), 5);
  assert.equal(graph.current(count), false);
  resolutions.shift()!(5);
  await tick();
  assert.equal(graph.current(count), true);
  assert.equal(graph.current(caption), true);
  assert.deepEqual(outputs, [["count", 5], ["caption", 10]]);
  assert.deepEqual(calls, [1, ["caption", 5], 2, 2, ["caption", 5]]);
  assert.deepEqual(errors, []);
  input = 4;
  graph.refresh();
  await tick();
  graph.dispose();
  resolutions.shift()!(198);
  await tick();
  assert.equal(graph.current(count), false);
  assert.deepEqual([...values], []);
});

test("successive results keep accepted intermediate answers and retire an outstanding iterator", async () => {
  const source = parse_authored_data_library("<count ?{local:STREAM(?{input}) OR 0}>", "executable");
  const sites = source.applications.map(site => ({library: "out", ...site}));
  const values: OrderedProjectedValue[] = [];
  const outputs: Array<(result: IteratorResult<number>) => void> = [];
  let closed = 0;
  const graph = executable_receiving(sites, () => ({
    signature: {...signature, successive: true},
    invoke() {
      return {
        [Symbol.asyncIterator]() { return this; },
        next() { return new Promise<IteratorResult<number>>(resolve => outputs.push(resolve)); },
        return() {closed++; return Promise.resolve({done: true}); },
      };
    },
  }), {
    resolve: () => ({read: () => 1, producers: []}),
    publish(_site, value, assertCurrent, installed) {assertCurrent(); values.push(value); installed(); },
    withdraw() {values.length = 0; },
    report(_site, cause) {assert.fail(String(cause)); },
  });
  graph.refresh();
  await tick();
  outputs.shift()!({done: false, value: 4});
  await tick();
  outputs.shift()!({done: false, value: 8});
  await tick();
  assert.deepEqual(values, [4, 8]);
  graph.dispose();
  await tick();
  assert.equal(closed, 1);
  outputs.shift()!({done: false, value: 12});
  await tick();
  assert.deepEqual(values, []);
  assert.equal(closed, 1);
});

test("the successive result bound refuses an extra value and closes the iterator", {timeout: 2000}, async () => {
  const source = parse_authored_data_library("<count ?{local:STREAM(1) OR 0}>", "executable");
  const reported = Promise.withResolvers<unknown>();
  const values: OrderedProjectedValue[] = [];
  let closed = 0;
  const graph = executable_receiving(source.applications.map(site => ({library: "out", ...site})), () => ({
    signature: {...signature, successive: true},
    async *invoke() {
      try {
        for (let value = 1; value <= 1025; value++) yield value;
      } finally { closed++; }
    },
  }), {
    resolve() { assert.fail("No maintained inputs are required"); },
    publish(_site, value, assertCurrent, installed) { assertCurrent(); values.push(value); installed(); },
    withdraw() {},
    report(_site, cause) { reported.resolve(cause); },
  });
  try {
    graph.refresh();
    await tick();
    assert.match(String(await reported.promise), /result sequence exceeds its bound/);
    assert.deepEqual(values, Array.from({length: 1024}, (_, index) => index + 1));
    assert.equal(closed, 1);
  } finally { graph.dispose(); }
});

test("a whole receiving-member dependency cycle is refused before any invocation", () => {
  const source = parse_authored_data_library("<count ?{local:COUNT(?{out}) OR 0}>", "executable");
  assert.throws(() => executable_receiving(source.applications.map(site => ({library: "out", ...site})), () => ({
    signature, invoke() { assert.fail("A cyclic producer ran"); },
  }), {
    resolve: () => ({read: () => 0, producers: [count]}),
    publish() { assert.fail("A cyclic producer published"); },
    withdraw() {},
    report() {},
  }), /dependency cycle/);
});

test("LiveMap reserves receiving members and commits accepted results through Queries and copies", async () => {
  const { Hson, hsonLiveMap } = await import("../src/index.js");
  const { document_authoring } = await import("../src/api/livemap/livemap.document.authoring.js");
  const { register_live_map_authoring } = await import("../src/api/livemap/livemap.authoring-capability.js");
  const { executable_receiving_control } = await import("../src/api/livemap/livemap.executable-receiving.js");
  const called: number[] = [];
  const errors: unknown[] = [];
  const authoring = register_live_map_authoring({...document_authoring, executableReceiving: {
    resolve(key, target) {
      if (target.library !== "out") return undefined;
      return key === "COUNT" ? {signature, invoke: value => Number(value) % 2}
        : {signature, invoke: value => {called.push(Number(value)); return Number(value) * 10; }};
    },
    report(_site, error) {errors.push(error); },
  }});
  const libraries = {
    input: {json: 1},
    out: {hson: '<count ?{local:COUNT(?{input}) OR 0} caption ?{local:CAPTION(?{copy «n»}) OR 0}>'},
    copy: {hson: '<n ?{metrics/state}>'},
    metrics: {queries: {state: Hson.query`<hson:query ?{out «count»}>`}},
  } as const;
  assert.throws(() => hsonLiveMap.create(libraries), /maintained Data reference/);
  const map = hsonLiveMap.create(libraries, authoring);
  const control = executable_receiving_control(map)!;
  const out = map.data.must("out");
  assert.deepEqual(out.snap(), {count: 0, caption: 0});
  assert.equal(control.current(count), false);
  assert.throws(() => out.at(["count"]).set(4), /maintained Data/i);
  assert.throws(() => out.at([]).set({count: 0, caption: 0}), /maintained Data/i);
  await tick();
  assert.deepEqual(out.snap(), {count: 1, caption: 10});
  assert.deepEqual(called, [1]);
  assert.equal(control.current(caption), true);
  map.data.must("input").at([]).set(3);
  const revision = out.rev;
  assert.equal(control.current(count), false);
  assert.equal(control.current(caption), false);
  assert.deepEqual(out.snap(), {count: 1, caption: 10});
  await tick();
  assert.deepEqual(called, [1, 1]);
  assert.equal(out.rev, revision);
  assert.deepEqual(errors, []);
  control.dispose();
  assert.deepEqual(out.snap(), {count: 0, caption: 0});
  assert.deepEqual(map.data.must("copy").snap(), {n: 0});
  assert.equal(control.current(caption), false);
  await tick();
  assert.deepEqual(called, [1, 1]);
});

test("a rejected LiveMap result preserves the previous accepted value and its independently stale proof", async () => {
  const { Hson, hsonLiveMap } = await import("../src/index.js");
  const { document_authoring } = await import("../src/api/livemap/livemap.document.authoring.js");
  const { register_live_map_authoring } = await import("../src/api/livemap/livemap.authoring-capability.js");
  const { executable_receiving_control } = await import("../src/api/livemap/livemap.executable-receiving.js");
  const errors: unknown[] = [];
  const authoring = register_live_map_authoring({...document_authoring, executableReceiving: {
    resolve: () => ({signature, invoke: value => value}),
    report(_site, error) {errors.push(error); },
  }});
  const schema = Hson.schema`<hson:schema:data <root <'count' <number max=5>>>>`;
  const map = hsonLiveMap.create({input: {json: 2}, out: {
    hson: "<count ?{local:COUNT(?{input}) OR 0}>", schema,
  }}, authoring);
  const control = executable_receiving_control(map)!;
  await tick();
  const out = map.data.must("out");
  assert.deepEqual(out.snap(), {count: 2});
  assert.equal(control.current(count), true);
  map.data.must("input").at([]).set(8);
  await tick();
  assert.deepEqual(out.snap(), {count: 2});
  assert.equal(control.current(count), false);
  assert.equal(errors.length, 1);
  map.data.must("input").at([]).set(4);
  await tick();
  assert.deepEqual(out.snap(), {count: 4});
  assert.equal(control.current(count), true);
  control.dispose();
  assert.deepEqual(out.snap(), {count: 0});
});

test("rich executable inputs follow ordered alternatives and retain equal-value source freshness", async () => {
  const { Hson, hsonLiveMap } = await import("../src/index.js");
  const { document_authoring } = await import("../src/api/livemap/livemap.document.authoring.js");
  const { register_live_map_authoring } = await import("../src/api/livemap/livemap.authoring-capability.js");
  const { executable_receiving_control } = await import("../src/api/livemap/livemap.executable-receiving.js");
  const called: unknown[] = [], errors: unknown[] = [];
  const authoring = register_live_map_authoring({...document_authoring, executableReceiving: {
    resolve: () => ({signature, invoke: value => {called.push(value); return value;}}),
    report(_site, cause) {errors.push(cause);},
  }});
  const map = hsonLiveMap.create({
    choice: {json: {primary: {}, backup: 3}},
    read: {queries: {backup: Hson.query`<hson:query ?{choice «backup» OR -0}>`}},
    out: {hson: "<count ?{local:COUNT(?{choice «primary.n» OR ?{read/backup OR -0}}) OR 9}>"},
  }, authoring);
  const control = executable_receiving_control(map)!;
  try {
    const choice = map.data.must("choice");
    const out = map.data.must("out");
    await tick();
    assert.deepEqual(called, [3]);
    choice.at(["primary"]).set({n: 3});
    await tick();
    assert.deepEqual(called, [3, 3]);
    choice.at(["primary"]).set(null);
    await tick();
    assert.deepEqual(called, [3, 3]);
    assert.equal(errors.length, 1);
    assert.deepEqual(out.snap(), {count: 3});
    choice.at(["primary"]).delete();
    choice.at(["backup"]).delete();
    await tick();
    assert.deepEqual(called, [3, 3, -0]);
    assert.deepEqual(out.snap(), {count: -0});
  } finally { control.dispose(); }
});

test("a rich executable receives its independent maintained fallback before activation and after withdrawal", async () => {
  const { Hson, hsonLiveMap } = await import("../src/index.js");
  const { document_authoring } = await import("../src/api/livemap/livemap.document.authoring.js");
  const { register_live_map_authoring } = await import("../src/api/livemap/livemap.authoring-capability.js");
  const { executable_receiving_control } = await import("../src/api/livemap/livemap.executable-receiving.js");
  const calls: unknown[] = [];
  const authoring = register_live_map_authoring({...document_authoring, executableReceiving: {
    resolve: () => ({signature, invoke: value => {calls.push(value); return value;}}),
  }});
  const libraries = {
    input: {json: {}},
    fallback: {json: {value: 7}},
    published: {queries: {backup: Hson.query`<hson:query ?{fallback}>`}},
    out: {hson: '<before false count ?{local:COUNT(?{input «n»}) OR ?{published/backup «value» OR -0}} after null>'},
  } as const;
  assert.throws(() => hsonLiveMap.create(libraries), /maintained Data reference/i);
  const map = hsonLiveMap.create(libraries, authoring);
  const control = executable_receiving_control(map)!;
  const out = map.data.must("out");
  const fallback = map.data.must("fallback");
  try {
    const initial = out.snap();
    assert.ok(initial !== null && typeof initial === "object");
    assert.deepEqual(Object.keys(initial), ["before", "count", "after"]);
    assert.deepEqual(out.snap(), {before: false, count: 7, after: null});
    await tick();
    assert.deepEqual(calls, []);
    fallback.at(["value"]).set(8);
    await tick();
    assert.deepEqual(out.snap(), {before: false, count: 8, after: null});
    assert.deepEqual(calls, []);
    map.data.must("input").at([]).set({n: 3});
    await tick();
    assert.deepEqual(out.snap(), {before: false, count: 3, after: null});
    fallback.at(["value"]).delete();
    assert.deepEqual(out.snap(), {before: false, count: 3, after: null});
    control.dispose();
    assert.deepEqual(out.snap(), {before: false, count: -0, after: null});
    assert.deepEqual(calls, [3]);
    assert.throws(() => hsonLiveMap.create({...libraries, out: {hson: "<count ?{local:COUNT(1) OR ?{out «count»}}>"}}, authoring), /cycle|independent/i);
  } finally { control.dispose(); }
});
