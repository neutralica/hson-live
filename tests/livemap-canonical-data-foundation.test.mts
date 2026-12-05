import assert from "node:assert/strict";
import { test } from "node:test";
import { Hson, hsonLiveMap } from "../src/index.ts";
import { HsonSchema } from "../src/api/schema/hson-schema.ts";
import { create_locus_hosted_aggregate_internal } from "../src/api/locus/locus.aggregate.ts";
import { internal_livemap_aggregate_authority } from "../src/api/livemap/livemap.internal.ts";
import { INTERACTION_RESERVED_LIBRARY_KEY } from "../src/internal/interaction-storage.ts";
import { set_livemap_projected_quid_candidate_source_for_tests } from "../src/api/livemap/livemap.projected.identity-handle.ts";
import { acquire_projected_identity } from "./helpers/livemap-identity-internal.mts";

test("public Data construction and editing need neither hosted randomness nor the interaction domain", () => {
  const governing = Hson.schema`<hson:schema:data <object <'count' <number> 'rows' <array <any>>>>>`;
  const crypto = Object.getOwnPropertyDescriptor(globalThis, "crypto")!;
  const compile = HsonSchema.fromHson;
  Object.defineProperty(globalThis, "crypto", { value: undefined, configurable: true });
  HsonSchema.fromHson = () => { throw new Error("Unexpected portable Schema compilation."); };
  try {
    const map = hsonLiveMap.fromLibraries({
      state: { json: { rows: [{ z: 1, a: -0 }, { n: 2 }], count: -0 }, schema: governing },
    });
    const state = map.data.must("state");
    const graph = internal_livemap_aggregate_authority(map);
    assert.equal(graph.systemState(INTERACTION_RESERVED_LIBRARY_KEY), undefined);
    assert.equal(state.schema.get(), governing);
    assert.deepEqual(Object.keys(state.snap()), ["rows", "count"]);
    assert.ok(Object.is(state.snap(["count"]), -0));

    set_livemap_projected_quid_candidate_source_for_tests(state, () => "0000089ab");
    const retained = acquire_projected_identity(state, ["rows", 0]);
    const revisions: number[] = [];
    const observed: unknown[] = [];
    graph.observe(commit => {
      assert.equal(commit.hosted, undefined);
      revisions.push(commit.rev);
    });
    state.at(["count"]).watch(next => observed.push(next));
    const after = map.batch(stage => {
      const candidate = stage.data.must("state");
      candidate.at(["rows"]).asArray().array.move(0, 1);
      candidate.at(["rows", 0]).set({ n: 3 });
      candidate.at(["count"]).set(0);
    });
    assert.deepEqual([after.prevRev, after.rev, map.rev, state.rev], [0, 1, 1, 1]);
    assert.deepEqual(state.snap(["rows"]), [{ n: 3 }, { z: 1, a: -0 }]);
    assert.deepEqual(retained.path(), ["rows", 1]);
    assert.deepEqual(revisions, [1]);
    assert.deepEqual(observed, [0]);

    assert.throws(() => map.batch(stage => {
      const candidate = stage.data.must("state");
      candidate.at(["rows"]).asArray().array.remove(1);
      const count = candidate.at(["count"]);
      Reflect.apply(count.set, count, ["bad"]);
    }), /Schema/);
    assert.deepEqual(retained.path(), ["rows", 1]);
    assert.equal(map.rev, 1);
    assert.deepEqual(revisions, [1]);
    assert.deepEqual(observed, [0]);

    state.at(["rows"]).asArray()!.array.remove(1);
    assert.equal(retained.active, false);
    map.addLibraries({ flags: { json: { enabled: true } } });
    assert.equal(map.data.must("flags").snap(["enabled"]), true);
    assert.equal(graph.systemState(INTERACTION_RESERVED_LIBRARY_KEY), undefined);
    assert.deepEqual(revisions, [1, 2, 3]);
  } finally {
    HsonSchema.fromHson = compile;
    Object.defineProperty(globalThis, "crypto", crypto);
  }
});

test("portable Data capture and restore require no authority incarnation", () => {
  const crypto = Object.getOwnPropertyDescriptor(globalThis, "crypto")!;
  Object.defineProperty(globalThis, "crypto", { value: undefined, configurable: true });
  try {
    const map = hsonLiveMap.fromLibraries({ state: { json: { n: -0 } } });
    const zero = map.capture();
    assert.deepEqual(map.cut().libs, zero);
    map.data.state.at(["n"]).set(1);
    map.restore(zero);
    assert.equal(map.rev, 0);
    assert.ok(Object.is(map.data.state.snap(["n"]), -0));
    assert.throws(() => create_locus_hosted_aggregate_internal({ map }), /Web Crypto randomness/);
  } finally {
    Object.defineProperty(globalThis, "crypto", crypto);
  }
});

test("the hosted byte bound applies before Locus acceptance and standalone accepts the same edit", async () => {
  const make = () => hsonLiveMap.fromLibraries({ state: { json: { text: "" } } });
  const value = "x".repeat(9 * 1024 * 1024);
  const local = make();
  assert.equal(local.data.state.at(["text"]).set(value).rev, 1);
  assert.equal(local.data.state.snap(["text"]).length, value.length);

  const authoritative = make();
  let observations = 0;
  authoritative.commits.observe(() => { observations += 1; });
  const host = create_locus_hosted_aggregate_internal({ map: authoritative });
  try {
    await assert.rejects(host.stage(stage => stage.data.must("state").at(["text"]).set(value)), /Hosted commit.*bound/);
    assert.equal(authoritative.rev, 0);
    assert.equal(authoritative.data.state.snap(["text"]), "");
    assert.equal(observations, 0);
    await host.stage(stage => stage.data.must("state").at(["text"]).set("accepted"));
    assert.equal(authoritative.rev, 1);
    assert.equal(observations, 1);
  } finally { host.dispose(); }
});
