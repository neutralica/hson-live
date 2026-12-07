import assert from "node:assert/strict";
import { test } from "node:test";
import { Hson, add_interaction, hsonLiveMap } from "../src/index.ts";
import { hsonLiveMap as nativeLiveMap } from "../src/api/livemap/data.ts";
import { documentAuthoring } from "../src/api/livemap/authoring.ts";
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
    const map = nativeLiveMap.create({
      state: { json: { rows: [{ z: 1, a: -0 }, { n: 2 }], count: -0 }, schema: governing },
    });
    const state = map.data.must("state");
    const graph = internal_livemap_aggregate_authority(map);
    assert.equal(graph.systemState(INTERACTION_RESERVED_LIBRARY_KEY), undefined);
    assert.equal(state.schema.get(), governing);
    const initial = state.snap();
    assert.ok(initial !== null && typeof initial === "object");
    assert.deepEqual(Object.keys(initial), ["rows", "count"]);
    assert.ok(Object.is(state.snap(["count"]), -0));

    set_livemap_projected_quid_candidate_source_for_tests(state, () => "0000089ab");
    const retained = acquire_projected_identity(state, ["rows", 0]);
    const revisions: number[] = [];
    const observed: unknown[] = [];
    graph.observe(commit => {
      assert.equal("hosted" in commit, false);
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
    map.admit({ flags: { json: { enabled: true } } });
    assert.equal(map.data.must("flags").snap(["enabled"]), true);
    assert.equal(graph.systemState(INTERACTION_RESERVED_LIBRARY_KEY), undefined);
    assert.deepEqual(revisions, [1, 2, 3]);
  } finally {
    HsonSchema.fromHson = compile;
    Object.defineProperty(globalThis, "crypto", crypto);
  }
});

test("the first portable capture issues its fixed system Schema without parsing Schema text", () => {
  const map = hsonLiveMap.create({ state: { json: 0 } });
  const compile = HsonSchema.fromHson;
  HsonSchema.fromHson = () => { throw new Error("Unexpected portable Schema compilation."); };
  try {
    const snapshot = map.capture();
    assert.equal(snapshot.libraries.at(-1)!.name, INTERACTION_RESERVED_LIBRARY_KEY);
    assert.equal(map.rev, 0);
  } finally {
    HsonSchema.fromHson = compile;
  }
});

test("portable Data capture and restore require no authority incarnation", () => {
  const crypto = Object.getOwnPropertyDescriptor(globalThis, "crypto")!;
  Object.defineProperty(globalThis, "crypto", { value: undefined, configurable: true });
  try {
    const map = hsonLiveMap.create({ state: { json: { n: -0 } } });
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

test("canonical in-place restore reuses its authenticated Schema definitions", () => {
  const schema = Hson.schema`<hson:schema:data <object <'count' <number>>>>`;
  const map = hsonLiveMap.create({ state: { json: { count: -0 }, schema } });
  const snapshot = structuredClone(map.capture());
  map.data.state.at(["count"]).set(1);
  const compile = HsonSchema.fromHson;
  HsonSchema.fromHson = () => { throw new Error("Unexpected portable Schema compilation."); };
  try {
    map.restore(snapshot);
    assert.equal(map.data.state.schema.get(), schema);
    assert.ok(Object.is(map.data.state.snap(["count"]), -0));
  } finally {
    HsonSchema.fromHson = compile;
  }
});

test("the hosted byte bound applies before Locus acceptance and standalone accepts the same edit", async () => {
  const make = () => hsonLiveMap.create({ state: { json: { text: "" } } });
  const value = "x".repeat(9 * 1024 * 1024);
  const local = make();
  assert.equal(local.data.state.at(["text"]).set(value).rev, 1);
  const written = local.data.state.snap(["text"]);
  assert.ok(typeof written === "string");
  assert.equal(written.length, value.length);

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

test("rejected portable registry capture retains topology and interactions installed through reentry", () => {
  const map = hsonLiveMap.create({ first: { json: 0 } });
  const readDescriptor = Object.getOwnPropertyDescriptor;
  const descriptor = readDescriptor(Object, "getOwnPropertyDescriptor")!;
  let reentered = false;
  Object.defineProperty(Object, "getOwnPropertyDescriptor", { ...descriptor, value(input: object, key: PropertyKey) {
    if (!reentered && key === "validation" && Reflect.get(input, "name") === "first") {
      reentered = true;
      map.admit({ second: { json: 1 }, page: { document: "<main/>" } });
      add_interaction(map, {
        id: "kept", subject: { library: "page", path: [0] }, kind: "browser", key: "run",
        listener: {
          event: "click", target: "element", capture: false, once: false, passive: false,
          missingTarget: "warn", preventDefault: false, stopPropagation: false, stopImmediatePropagation: false,
        },
      });
    }
    return readDescriptor(input, key);
  } });
  try { assert.throws(() => map.capture(), /changed during capture/); }
  finally { Object.defineProperty(Object, "getOwnPropertyDescriptor", descriptor); }
  assert.equal(reentered, true);
  assert.equal(map.rev, 2);
  assert.equal(map.data.must("second").snap(), 1);
  assert.deepEqual(map.capture().registry.libraries.map(entry => entry.name),
    ["first", "second", "page", INTERACTION_RESERVED_LIBRARY_KEY]);
  assert.match(map.capture().libraries.at(-1)!.root.payload, /kept/);
});


test("portable registry digests are stable under inherited serialization hooks", () => {
  const map = hsonLiveMap.create({ state: { json: 0 } });
  const descriptor = Object.getOwnPropertyDescriptor(Object.prototype, "toJSON");
  Object.defineProperty(Object.prototype, "toJSON", { configurable: true, value(this: object) {
    return Reflect.get(this, "format") === "hson-hosted-registry" ? null : this;
  } });
  let snapshot: ReturnType<typeof map.capture>;
  try { snapshot = map.capture(); }
  finally {
    if (descriptor === undefined) Reflect.deleteProperty(Object.prototype, "toJSON");
    else Object.defineProperty(Object.prototype, "toJSON", descriptor);
  }
  map.restore(snapshot);
  assert.equal(map.data.state.snap(), 0);
});

test("a native LiveMap admits authored Libraries into its existing owner", () => {
  const map = nativeLiveMap.create({ state: { json: { count: -0 } } });
  assert.equal(nativeLiveMap.create().rev, 0);
  assert.equal(map.rev, 0);
  const state = map.data.must("state");
  const graph = internal_livemap_aggregate_authority(map);
  const commits: number[] = [];
  const counts: unknown[] = [];
  map.commits.observe(commit => commits.push(commit.rev));
  state.at(["count"]).watch(value => counts.push(value));
  assert.equal(map.admit({}).commit.changed, false);
  const added = map.admit({ more: { json: { n: 1 } } });
  assert.equal(added.libraries.more, map.data.must("more"));
  assert.throws(() => map.admit({ page: { document: "<main/>" } }), /authoring capability/);
  const before = map.capture();
  assert.throws(() => map.admit({ page: { document: "<main/>" }, bad: { json: { count: "bad" },
    schema: Hson.schema`<hson:schema:data <object <'count' <number>>>>` } }, documentAuthoring));
  assert.deepEqual(map.capture(), before);
  assert.deepEqual(commits, [1]);
  const admitted = map.admit({
    page: { document: '<main <hson-part lib="parts" at="panel"/>/>' },
    parts: { parts: { panel: { kind: "document", document: '<button hson:part "Ready"/>' } } },
  }, documentAuthoring);
  assert.equal(admitted.libraries.page, map.doc.must("page"));
  assert.equal(internal_livemap_aggregate_authority(map), graph);
  assert.equal(map.data.must("state"), state);
  assert.ok(Object.is(state.snap(["count"]), -0));
  map.batch(writer => {
    writer.doc.must("page").at([1, 0, 0]).asElement().attrs.set("title", "current");
    writer.data.must("state").at(["count"]).set(1);
  });
  assert.match(admitted.libraries.page.snap()!, /title="current"/);
  assert.deepEqual(counts, [1]);
  assert.deepEqual(commits, [1, 2, 3]);
});

test("empty Locus admission is a no-op subject to authority lifecycle", async () => {
  const locus = hsonLiveMap.locus.create({ state: { json: 1, access: "shared" } });
  await locus.admit({});
  assert.equal(locus.rev, 0);
  await locus.admit({ next: { json: 2, access: "shared" } });
  await locus.admit({});
  assert.equal(locus.rev, 1);
  assert.equal(locus.data.must("next").snap(), 2);
  locus.dispose();
  await assert.rejects(locus.admit({}), /disposed/i);
});
