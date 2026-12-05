import { compose_client_portable_aggregate_internal } from "../src/api/echo/echo.projection.ts";
import { open_test_ordinary_receiver, publish_test_writes, capture_current_test_snapshot } from "./helpers/authority-current.mts";
import assert from "node:assert/strict";
import { inspect } from "node:util";
import type { LiveMapProjectedDataOp } from "../src/api/livemap/livemap.transport.ts";
import { create_test_event_emitter } from "./test-events.mjs";


const events = create_test_event_emitter("livemap-canonical-wildcard", undefined, import.meta.url);
async function check(name: string, run: () => void | Promise<void>): Promise<void> {
  events.case_begin(name, name);
  try {
    await run();
    events.case_end(name, "pass");
    console.log(`ok - ${name}`);
  } catch (error) {
    events.diagnostic(name, "assertion", String(error).slice(0, 1000));
    events.case_end(name, "fail");
    events.terminal("fail");
    throw error;
  }
}

const { Hson, hsonLiveMap } = await import("../src/index.ts");
const { HsonSchemaError } = await import("../src/api/livemap/livemap.error.ts");
const { internal_livemap_aggregate_authority: authority } = await import("../src/api/livemap/livemap.internal.ts");
const { make_portable_aggregate_commit } = await import("../src/api/livemap/livemap.hosted.ts");
const { encode_livemap_replay_transport } = await import("../src/api/livemap/livemap.transport.ts");

const schema = Hson.schema`<hson:schema:data
  <defs <'Entry' <object <
    'items' <array <number min="0">>
    'unique' <array unique={<by "key" cases [["left",["L"]],["right",["R"]],["a",["K"]],["b",["K"]]]>} <object <'key' <string>>>>
  >>>>
  <object <'id' optional <string> 'flex' optional <ref "Entry"> any <ref "Entry">>>
>`;
const value = { items: [1, 2], unique: [{ key: "left" }, { key: "right" }] };
const makeMap = () => hsonLiveMap.fromLibraries({ state: { json: { id: "a", flex: value, x: value }, schema } });
const operation = (projected: LiveMapProjectedDataOp) => ({
  library: "state", domain: "data" as const, kind: projected.kind, ...encode_livemap_replay_transport([projected]),
});
const validWrite = operation({ kind: "set", path: ["x", "items", 1], prev: 2, next: 7 });
const invalidWrite = operation({ kind: "set", path: ["x", "items", 0], prev: 1, next: -1 });
const isSchemaFailure = (path: readonly (string | number)[], opIndex?: number, relatedPath?: readonly (string | number)[]) =>
  (error: unknown): boolean => {
    assert.ok(error instanceof HsonSchemaError, inspect(error));
    assert.equal(error.code, "SCHEMA_VALIDATION");
    assert.deepEqual(error.path, path);
    assert.equal(error.opIndex, opIndex);
    assert.deepEqual(error.issues[0]?.relatedPath, relatedPath);
    return true;
  };

await check("initial admission, insertion, replacement and rename use the destination Schema", () => {
  assert.throws(() => hsonLiveMap.fromLibraries({ state: { json: { x: false }, schema } }), isSchemaFailure(["x"]));
  const map = makeMap();
  const state = map.data.must("state");
  const root = state.at([]).asObject()!.object;
  root.setKey("extra", value);
  state.at(["extra"]).replace({ ...value, items: [-0] });
  assert.ok(Object.is(state.at(["extra", "items", 0]).snap(), -0));
  root.renameKey("flex", "moved");
  root.renameKey("moved", "flex");
  assert.deepEqual(state.at(["flex"]).snap(), value);

  let published = 0;
  const stop = map.commits.observe(() => { published += 1; });
  const owner = authority(map), id = owner.libraries()[0]!;
  const before = owner.root(id), rev = state.rev;
  try {
    assert.throws(() => root.setKey("bad", 1), isSchemaFailure(["bad"]));
    assert.throws(() => state.at(["extra"]).replace({ items: [] }), isSchemaFailure(["extra", "unique"]));
    assert.throws(() => root.renameKey("id", "wrong"), isSchemaFailure(["wrong"]));
    assert.throws(() => root.renameKey("extra", "id"), isSchemaFailure(["id"]));
    assert.equal(owner.root(id), before);
    assert.equal(state.rev, rev);
    assert.equal(published, 0);
  } finally { stop(); }
});

for (const route of ["hosted"] as const) {
  await check(`${route} replay attributes independent leaves and leaves composite failures unindexed`, () => {
    const sender = authority(makeMap());
    const snapshot = capture_current_test_snapshot(sender);
    const id = sender.libraries()[0]!;
    const { hosted } = publish_test_writes(sender, [{ target: sender.target(id, ["x", "items", 1]), kind: "set", value: 7 }]);
    const valid = make_portable_aggregate_commit(hosted);
    assert.ok(valid);

    const map = compose_client_portable_aggregate_internal(snapshot, []), receiver = authority(map);
    const receiving = open_test_ordinary_receiver(map);
    const state = map.data.must("state");
    const receivedId = receiver.libraries()[0]!;
    const replay = (operations: typeof valid.operations) => {
      receiving.replay({ ...valid, operations });
    };
    const before = receiver.root(receivedId), rev = state.rev;
    let published = 0;
    const stop = map.commits.observe(() => { published += 1; });
    try {
      assert.throws(() => replay([validWrite, invalidWrite]), isSchemaFailure(["x", "items", 0], 1));
      assert.throws(() => replay([
        operation({ kind: "set", path: ["x", "unique", 0, "key"], prev: "left", next: "a" }),
        operation({ kind: "set", path: ["x", "unique", 1, "key"], prev: "right", next: "b" }),
      ]), isSchemaFailure(["x", "unique", 1, "key"], undefined, ["x", "unique", 0, "key"]));
      assert.equal(receiver.root(receivedId), before);
      assert.equal(state.rev, rev);
      assert.equal(published, 0);
      replay(valid.operations);
      assert.equal(state.rev, rev + 1);
      assert.deepEqual(state.at(["x", "items"]).snap(), [1, 7]);
      assert.equal(published, 1);
    } finally { stop(); }
  });
}



events.terminal("pass");
