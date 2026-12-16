import assert from "node:assert/strict";
import { test } from "node:test";
import { Hson, hsonLiveMap } from "../src/index.ts";
import { internal_livemap_aggregate_authority } from "../src/api/livemap/livemap.internal.ts";
import type { QueryChange, QueryReference } from "../src/api/livemap/livemap.queries.ts";
import { evaluate_queries, indexed_query_source, transparent_query_source } from "../src/api/livemap/livemap.queries.ts";
import { ordered_projected_array, ordered_projected_object } from "../src/core/ordered-projected-value.js";
import { projected_value_to_hson_root } from "../src/core/projected-value-graph.js";
import { create_locus_hosted_aggregate_internal } from "../src/api/locus/locus.aggregate.ts";
import type { LivePath } from "../src/types/livemap.types.ts";

function fixture() {
  const map = hsonLiveMap.create({
    deck: { json: { index: 0, slides: [{ title: "first" }, { title: "second" }], number: 0, nullable: null } },
  });
  const engine = internal_livemap_aggregate_authority(map);
  const library = engine.libraryBindings().find(binding => binding.name === "deck")!.identity;
  const data = (path: LivePath): QueryReference => ({ kind: "data", library, path });
  const copy = (name: string, source: QueryReference): QueryChange => ({
    kind: "establish", name, plan: { kind: "reference", source },
  });
  const slide: QueryChange = {
    kind: "establish", name: "presentation/slide",
    plan: { kind: "index", array: data(["slides"]), index: data(["index"]) },
  };
  const write = (value: number) => ({ target: engine.target(library, ["index"]), kind: "set" as const, value });
  return { map, engine, data, copy, slide, write };
}

test("withdrawn indexed sources cannot attest an occurrence through a recovered name", () => {
  const { data, copy, slide } = fixture();
  const independent = fixture();
  const array = data(["slides"]);
  const otherArray = independent.data(["slides"]);
  assert.equal(array.kind, "data");
  assert.equal(otherArray.kind, "data");
  const root = projected_value_to_hson_root(ordered_projected_object([
    ["index", 0], ["slides", ordered_projected_array([ordered_projected_object([["title", "Equal"]])])],
  ]));
  const installed = evaluate_queries(new Map(), () => root, [
    slide,
    copy("presentation/title", { kind: "query", name: slide.name, path: ["title"] }),
    copy("presentation/direct", array),
    copy("presentation/independent", otherArray),
  ]);
  const identify = (results: typeof installed, name: string) => indexed_query_source(results, name, () => 0);
  assert.deepEqual(identify(installed, "presentation/title"), { ...array, path: ["slides", 0, "title"] });

  const after = evaluate_queries(installed, library => library === otherArray.library ? root : undefined, [], undefined, {
    data: library => library === array.library, queries: new Set(),
  });
  assert.ok(after.has(slide.name));
  assert.equal(transparent_query_source(after, "presentation/direct"), undefined);
  assert.equal(identify(after, slide.name), undefined);
  assert.equal(identify(after, "presentation/title"), undefined);
  assert.deepEqual(identify(after, "presentation/independent"), otherArray);

  const successor = fixture().data(["slides"]);
  assert.equal(successor.kind, "data");
  const recovered = evaluate_queries(after, library => library === successor.library || library === otherArray.library ? root : undefined);
  assert.equal(identify(recovered, slide.name), undefined);
  assert.equal(identify(recovered, "presentation/title"), undefined);
  assert.deepEqual(identify(recovered, "presentation/independent"), otherArray);
  assert.deepEqual(identify(installed, slide.name), { ...array, path: ["slides", 0] });
});

test("fixed producers establish whole selected values and preserve detached captures", () => {
  const { map, engine, data, copy, slide } = fixture();
  const title = copy("presentation/title", { kind: "query", name: "presentation/slide", path: ["title"] });
  const transition = engine.prepareQueryChanges([title, slide, copy("presentation/null", data(["nullable"]))]);
  assert.equal(engine.readQuery("presentation/slide"), undefined);
  assert.equal(engine.accept(transition).commit.changed, false);
  const initial = engine.readQuery("presentation/slide")!;
  assert.deepEqual(initial.materialize(), { title: "first" });
  assert.ok(Object.isFrozen(initial));
  assert.equal(engine.readQuery("presentation/null")?.scalar(), null);
  assert.equal(engine.readQuery("presentation/title")?.scalar(), "first");
  assert.deepEqual(engine.libraryBindings().map(binding => binding.name), ["deck"]);
  const result = map.data.must("deck").at(["index"]).set(1);
  assert.equal(result.rev, 1);
  assert.deepEqual(engine.readQuery("presentation/slide")?.materialize(), { title: "second" });
  assert.equal(engine.readQuery("presentation/title")?.scalar(), "second");
  assert.deepEqual(initial.materialize(), { title: "first" });
});

test("the complete candidate governs source order, required evaluation and pending upstream reads", () => {
  const { map, engine, slide, write, copy } = fixture();
  const title = copy("presentation/title", { kind: "query", name: "presentation/slide", path: ["title"] });
  const establishing = engine.prepareQueryChanges([title, slide], [write(8), write(1)]);
  assert.equal(engine.readQuery("presentation/title"), undefined);
  const commit = engine.accept(establishing).commit;
  assert.equal(commit.rev, 1);
  assert.equal(commit.operations.length, 2);
  assert.equal(engine.readQuery("presentation/title")?.scalar(), "second");
  assert.throws(() => engine.commit([write(0), write(9)]), /required source or path/);
  assert.equal(map.rev, 1);
  assert.equal(map.data.must("deck").snap(["index"]), 1);
  assert.equal(engine.readQuery("presentation/title")?.scalar(), "second");
  assert.throws(() => engine.commit([write(-0)]), /valid array index/);
});

test("equal assignment and retirement reuse the Query result, while ordered keys and signed zero survive", () => {
  const map = hsonLiveMap.create({ source: { hson: Hson.data`<v <'10' -0 '2' 2>>` } });
  const engine = internal_livemap_aggregate_authority(map);
  const library = engine.libraryBindings()[0]!.identity;
  engine.accept(engine.prepareQueryChanges([{ kind: "establish", name: "queries/v",
    plan: { kind: "reference", source: { kind: "data", library, path: ["v"] } } }]));
  const v = () => engine.readQuery("queries/v")!;
  const edit = (source: ReturnType<typeof Hson.data>) =>
    map.data.must("source").at(["v"]).replace(Hson.data.fromSource(source));
  const first = v();
  assert.deepEqual(v().entries()!.map(([name, value]) => [name, value.scalar()]), [["10", -0], ["2", 2]]);
  const same = Hson.data`<'10' -0 '2' 2>`;
  assert.equal(map.data.must("source").at(["v"]).set(Hson.data.fromSource(same)).rev, 0);
  assert.equal(v(), first);
  const replacement = edit(same);
  assert.equal(replacement.rev, 1);
  assert.deepEqual(replacement.operations.map(entry => entry.operation.kind), ["replace"]);
  assert.equal(v(), first);
  assert.equal(edit(Hson.data`<'10' 0 '2' 2>`).rev, 2);
  assert.notEqual(v(), first);
  assert.ok(Object.is(v().entries()![0]![1].scalar(), 0));
  assert.equal(edit(Hson.data`<'2' 2 '10' 0>`).rev, 3);
  assert.deepEqual(v().entries()!.map(([name]) => name), ["2", "10"]);
});

test("unresolved paths, internal primitive carriers, duplicates and cycles reject the whole batch", () => {
  const { engine, copy, data, slide } = fixture();
  assert.throws(() => engine.prepareQueryChanges([slide, slide]), /conflicting/i);
  assert.throws(() => engine.prepareQueryChanges([slide, copy("presentation/missing", data(["number", "_hson_val"]))]),
    /required source or path/);
  const peer = (name: string): QueryReference => ({ kind: "query", name, path: [] });
  assert.throws(() => engine.prepareQueryChanges([copy("a/a", peer("a/b")), copy("a/b", peer("a/a"))]), /cycle/);
  assert.throws(() => engine.prepareQueryChanges([copy("a/a", peer("a/b"))]), /missing Query/);
  assert.equal(engine.readQuery("presentation/slide"), undefined);
});

test("private establishment and retirement fence preparations at equal public positions", () => {
  const { map, engine, data, copy, write } = fixture();
  const name = "presentation/scalar";
  const definition = copy(name, data(["number"]));
  const staleWrite = engine.prepare([write(0)]);
  const establishing = engine.prepareQueryChanges([definition]);
  const release = engine.reserve(establishing);
  try {
    assert.throws(() => engine.accept(staleWrite), /fenced by another installation reservation/i);
    assert.equal(engine.accept(establishing).commit.changed, false);
  } finally { release(); }
  assert.throws(() => engine.accept(staleWrite), /stale/i);
  const lifetime = engine.queryLifetime(name)!;
  const staleRetirement = engine.prepareQueryChanges([{ kind: "retire", name, lifetime }]);
  const peer = copy("presentation/peer", { kind: "query", name, path: [] });
  engine.accept(engine.prepareQueryChanges([peer]));
  assert.throws(() => engine.accept(staleRetirement), /stale/i);
  assert.throws(() => engine.prepareQueryChanges([{ kind: "retire", name, lifetime }]), /missing Query/);
  const peerLifetime = engine.queryLifetime("presentation/peer")!;
  const beforeRetirement = engine.prepare([write(0)]);
  engine.accept(engine.prepareQueryChanges([{ kind: "retire", name: "presentation/peer", lifetime: peerLifetime },
    { kind: "retire", name, lifetime }]));
  assert.equal(engine.readQuery(name), undefined);
  assert.throws(() => engine.accept(beforeRetirement), /stale/i);
  engine.accept(engine.prepareQueryChanges([definition]));
  assert.notEqual(engine.queryLifetime(name), lifetime);
  assert.throws(() => engine.prepareQueryChanges([{ kind: "retire", name, lifetime }]), /stale lifetime/);
  assert.equal(map.rev, 0);
});

test("exact grants fence both managed and unmanaged prepared obligations across reservation", () => {
  const { engine, data, copy } = fixture();
  const name = "presentation/scalar", definition = copy(name, data(["number"])), owner = {};
  const standalone = engine.prepareQueryChanges([definition]);
  const releaseStandalone = engine.reserve(standalone);
  try {
    engine.claimManagement(owner);
    assert.throws(() => engine.accept(standalone), /management position/i);
  } finally { releaseStandalone(); }
  const managed = engine.prepareQueryChanges([definition], [], owner);
  const releaseManaged = engine.reserve(managed);
  try {
    engine.releaseManagement(owner);
    engine.claimManagement(owner);
    assert.throws(() => engine.accept(managed), /management authority/i);
    assert.equal(engine.readQuery(name), undefined);
  } finally { releaseManaged(); engine.releaseManagement(owner); }

  const reentrant = new Proxy(definition, {
    get(target, key, receiver) {
      if (key === "plan") { engine.claimManagement(owner); engine.releaseManagement(owner); }
      return Reflect.get(target, key, receiver);
    },
  });
  assert.throws(() => engine.prepareQueryChanges([reentrant]), /management position/i);
  assert.equal(engine.readQuery(name), undefined);
});

test("installed-position observers see Query ownership before reentrant preparation", () => {
  const { engine, slide, write } = fixture();
  const name = "presentation/slide";
  let next: ReturnType<typeof engine.prepareQueryChanges> | undefined;
  let seen: unknown;
  const original = engine.prepareQueryChanges([slide], [write(1)]);
  const stop = engine.observeAuthorityPosition(() => {
    seen = engine.readQuery(name)?.materialize();
    const lifetime = engine.queryLifetime(name);
    if (lifetime !== undefined) next = engine.prepareQueryChanges([{ kind: "retire", name, lifetime }]);
  }, "installed");
  try { engine.accept(original); } finally { stop(); }
  assert.deepEqual(seen, { title: "second" });
  assert.ok(next);
  assert.equal(engine.accept(next).commit.changed, false);
  assert.equal(engine.readQuery(name), undefined);
});

test("Locus uses the candidate obligation and healthy disposal preserves it on the map", async () => {
  const { map, engine, slide } = fixture();
  engine.accept(engine.prepareQueryChanges([slide]));
  const locus = create_locus_hosted_aggregate_internal({ map });
  const published: unknown[] = [];
  locus.on_commit(commit => published.push([commit.rev, engine.readQuery("presentation/slide")?.materialize()]));
  try {
    await locus.stage(writer => writer.data.must("deck").at(["index"]).set(1));
    await assert.rejects(locus.stage(writer => writer.data.must("deck").at(["index"]).set(9)), /required source or path/);
    assert.deepEqual(published, [[1, { title: "second" }]]);
    assert.equal(map.rev, 1);
  } finally { locus.dispose(); }
  map.data.must("deck").at(["index"]).set(0);
  assert.deepEqual(engine.readQuery("presentation/slide")?.materialize(), { title: "first" });
});

test("compatible restore reconstructs omitted results and verifies supplied results before installation", () => {
  const { map, engine, slide } = fixture();
  const before = map.capture();
  engine.accept(engine.prepareQueryChanges([slide]));
  map.data.must("deck").at(["index"]).set(1);
  const current = map.capture();
  const other = fixture().map;
  other.data.must("deck").at(["index"]).set(9);
  const observed: number[] = [];
  engine.observeRestore(event => observed.push(event.revision));
  assert.throws(() => map.restore(other.capture()), /required source or path/);
  assert.throws(() => engine.restoreLibraries(before, undefined, true,
    new Map([["presentation/slide", Hson.data.fromSource('<title "false">')]])), /saved Query result/i);
  assert.deepEqual(map.capture(), current);
  assert.deepEqual(observed, []);
  const initial = Hson.data.fromSource('<title "first">');
  engine.restoreLibraries(before, undefined, true, new Map([["presentation/slide", initial]]));
  map.data.must("deck").at(["index"]).set(1);
  observed.length = 0;
  map.restore(before);
  assert.deepEqual(map.capture(), before);
  assert.deepEqual(engine.readQuery("presentation/slide")?.materialize(), { title: "first" });
  assert.deepEqual(observed, [0]);
  map.data.must("deck").at(["index"]).set(1);
  assert.deepEqual(engine.readQuery("presentation/slide")?.materialize(), { title: "second" });
});

test("a candidate with oversized selected material rejects without installing a producer", () => {
  const map = hsonLiveMap.create({ source: { json: { value: "x".repeat(4_000_000) } } });
  const engine = internal_livemap_aggregate_authority(map);
  const library = engine.libraryBindings()[0]!.identity;
  assert.throws(() => engine.prepareQueryChanges([{ kind: "establish", name: "a/value",
    plan: { kind: "reference", source: { kind: "data", library, path: ["value"] } } }]), /material limit/);
  assert.equal(engine.readQuery("a/value"), undefined);
  assert.equal(map.rev, 0);
});
