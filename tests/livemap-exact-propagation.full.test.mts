// @hson-live-external-test
import assert from "node:assert/strict";
import { Hson, hsonLiveMap } from "../src/index.ts";
import { create_test_event_emitter } from "./test-events.mjs";
import { encode_exact_hson_value } from "../src/api/livemap/livemap.document.view-state-codec.ts";
import { acquire_projected_identity } from "./helpers/livemap-identity-internal.mts";
import type { JsonValue } from "../src/core/types.ts";


const events = create_test_event_emitter("livemap.exact-propagation", undefined, import.meta.url);
let checks = 0;
function check(name: string, run: () => void): void {
  events.case_begin(name, name);
  try { run(); events.case_end(name, "pass"); }
  catch (error) {
    events.diagnostic(name, "assertion", error instanceof Error ? error.message : String(error));
    events.case_end(name, "fail"); events.terminal("fail"); throw error;
  }
  process.stdout.write(`ok ${++checks} - ${name}\n`);
}
const Schema = Hson.schema`<hson:schema:data <object <'value' <any>>>>`;
const registry = (value: JsonValue) => hsonLiveMap.create({ state: { json: { value }, schema: Schema } });
const record = (entries: readonly (readonly [string, JsonValue])[]): Record<string, JsonValue> => {
  const result: Record<string, JsonValue> = Object.create(null);
  for (const [key, value] of entries) result[key] = value;
  return result;
};
const exact = (value: ReturnType<typeof registry>) => JSON.stringify(encode_exact_hson_value(value.data.must("state").root()));

check("feed publishes the accepted operation at the selected library path", () => {
  const map = registry({ a: 1 });
  let observed: unknown;
  map.data.must("state").at(["value"]).feed((event) => { observed = "next" in event.op ? event.op.next : undefined; });
  map.data.must("state").at(["value"]).replace({ a: 2 });
  assert.deepEqual(observed, { a: 2 });
});

check("feed publication preserves negative zero", () => {
  const map = registry(0);
  let observed: unknown;
  map.data.must("state").at(["value"]).feed((event) => { observed = "next" in event.op ? event.op.next : undefined; });
  map.data.must("state").at(["value"]).set(-0);
  assert.equal(Object.is(observed, -0), true);
  assert.equal(Object.is(map.data.must("state").snap(["value"]), -0), true);
});

check("each watch listener receives detached public material", () => {
  const map = registry({ a: 1 });
  let second: unknown;
  map.data.must("state").at(["value"]).watch((value) => { (value as { a: number }).a = 99; });
  map.data.must("state").at(["value"]).watch((value) => { second = (value as { a: number }).a; });
  map.data.must("state").at(["value"]).replace({ a: 2 });
  assert.equal(second, 2);
  assert.deepEqual(map.data.must("state").snap(["value"]), { a: 2 });
});

check("dangerous property names remain data rather than prototypes", () => {
  const map = registry(record([["__proto__", { safe: true }], ["constructor", 3], ["prototype", "x"]]));
  const value = map.data.must("state").snap(["value"]);
  assert.equal(Object.hasOwn(value as object, "__proto__"), true);
  assert.deepEqual(Object.keys(value as object), ["__proto__", "constructor", "prototype"]);
});

check("capture and restore preserve exact accepted data carrier", () => {
  const source = registry(record([["constructor", 3], ["prototype", "x"]]));
  const target = registry({});
  target.restore(source.capture());
  assert.equal(exact(target), exact(source));
});

check("array objects survive a portable registry round trip", () => {
  const source = registry([{ a: 1 }, { b: -0 }]);
  const target = registry([]);
  target.restore(source.capture());
  assert.deepEqual(target.data.must("state").snap(["value"]), [{ a: 1 }, { b: -0 }]);
});

check("equal assignment preserves a Data subject while explicit equal replacement retires it", () => {
  const map = registry({ a: -0 });
  const state = map.data.must("state");
  const subject = acquire_projected_identity(state, ["value"]);
  let publications = 0;
  map.commits.observe(() => { publications += 1; });
  state.at(["value"]).set({ a: -0 });
  assert.equal(map.rev, 0);
  assert.equal(publications, 0);
  assert.equal(subject.active, true);
  state.at(["value"]).replace({ a: -0 });
  assert.equal(map.rev, 1);
  assert.equal(publications, 1);
  assert.equal(subject.active, false);
  assert.equal(Object.is(state.snap(["value", "a"]), -0), true);
});

check("accepted changes publish one named global operation", () => {
  const map = registry(0);
  const commit = map.data.must("state").at(["value"]).set(1);
  assert.equal(commit.operations[0]?.library, "state");
  assert.equal(commit.rev, 1);
});

events.terminal("pass");
process.stdout.write(`# ${checks} registry exact carrier checks passed\n`);
