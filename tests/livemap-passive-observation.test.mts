import assert from "node:assert/strict";
import { test } from "node:test";
import { hsonLiveMap, hsonLiveTree } from "../src/index.ts";
import type { LiveMapLibraryFeedEvent } from "../src/api/livemap/index.ts";
import { is_Node } from "../src/core/node-guards.ts";
import { admit_projected_value } from "../src/core/projected-value-admission.ts";
import { internal_livemap_aggregate_authority as core } from "../src/api/livemap/livemap.internal.ts";
import { resolve_document_path, validate_document_path } from "../src/api/livemap/livemap.document.path.ts";
import { acquire_document_identity, acquire_projected_identity } from "./helpers/livemap-identity-internal.mts";

test("watch subscribes before its initial callback and disposes both observation paths on failure", () => {
  const map = hsonLiveMap.create({ state: { json: { n: 0 } }, page: { document: '<main/>' } });
  const n = map.data.must("state").at(["n"]);
  const seen: unknown[] = [];
  const stop = n.watch(value => {
    seen.push(value);
    if (value === 0) n.set(1);
  });
  assert.deepEqual(seen, [0, 1]);
  stop(); stop();
  n.set(2);
  assert.deepEqual(seen, [0, 1]);
  for (const location of [n, map.doc.must("page").at([1, 0])]) {
    let calls = 0;
    assert.throws(() => location.watch(() => {
      calls++;
      throw new Error("initial callback failed");
    }), /initial callback failed/);
    n.set(3);
    map.doc.must("page").at([1, 0]).asElement()!.attrs.set("title", "changed");
    map.restore(map.capture());
    assert.equal(calls, 1);
  }
  assert.equal(Object.hasOwn(Object.getPrototypeOf(hsonLiveTree.fromHson("<p/>")), "bind"), false);
});

test("feed reports transitions and watch reports exact state and restore", () => {
  const map = hsonLiveMap.create({ state: { json: { n: 0 } }, page: { document: '<main <p "same"/> <aside/>/>' } });
  const state = map.data.must("state");
  const n = state.at(["n"]), missing = state.at(["missing"]);
  const paragraph = map.doc.must("page").at([1, 0, 0]);
  const values: unknown[] = [], absent: unknown[] = [], paragraphs: unknown[] = [];
  const events: LiveMapLibraryFeedEvent[] = [];
  const offs = [
    n.watch(v => values.push(v)), missing.watch(v => absent.push(v)), paragraph.watch(v => paragraphs.push(v)),
    n.feed(event => events.push(event)),
  ];
  try {
    assert.deepEqual(values, [0]);
    assert.deepEqual(absent, [undefined]);
    assert.equal(events.length, 0);
    map.batch(writer => {
      const field = writer.data.must("state").at(["n"]);
      field.set(1); field.set(0);
      writer.doc.must("page").at([1, 0, 1]).asElement().attrs.set("title", "unrelated");
    });
    assert.equal(events.length, 1);
    assert.equal(Object.hasOwn(events[0]!, "value"), false);
    assert.deepEqual(events[0]!.ops.map(op => op.kind), ["set", "set"]);
    assert.deepEqual(events[0]!.commit.operations.map(entry => entry.library), ["state", "state", "page"]);
    assert.deepEqual(values, [0]);
    assert.deepEqual(paragraphs, ["<p>same</p>"]);
    n.set(-0);
    assert.equal(Object.is(values.at(-1), -0), true);
    state.at([]).asObject()!.object.setKey("missing", "present");
    missing.delete();
    map.restore(map.capture());
    assert.deepEqual(values, [0, -0, -0]);
    assert.deepEqual(absent, [undefined, "present", undefined, undefined]);
    assert.deepEqual(paragraphs, ["<p>same</p>", "<p>same</p>"]);
    assert.deepEqual(events.map(event => event.ops.map(op => op.kind)), [["set", "set"], ["set"]]);
  } finally { offs.forEach(stop => stop()); }
});

test("Data history follows ordered commands through lazy, retired and differently ordered claims", () => {
  const row = { child: { v: 1 } };
  const initial = { rows: [row, row], empty: {}, mixed: [1, null, []], names: { a: row } };
  const paths = [[], ["rows"], ["rows", 0], ["rows", 0, "child"], ["rows", 1],
    ["empty"], ["mixed", 2], ["names", "a", "child"]] as const;
  let reference: unknown;
  for (const order of [[], [0], [1], [2], [3], [4], [0, 1, 2, 3, 4, 5, 6, 7], [7, 6, 5, 4, 3, 2, 1, 0]]) {
    const map = hsonLiveMap.create({ state: { json: initial } });
    const state = map.data.must("state"), a = core(map), id = a.libraries()[0]!;
    const claims = order.map(i => ({ i, handle: acquire_projected_identity(state, paths[i]!) }));
    const feeds: string[][] = [], observations: unknown[] = [];
    const off = state.at([]).feed(e => feeds.push(e.ops.map(op => op.kind)));
    const stop = state.at([]).watch(value => observations.push(value));
    try {
      const rows = state.at(["rows"]), first = state.at(["rows", 0]);
      const noop = map.batch(w => {
        const s = w.data.must("state");
        s.at(["rows"]).set(initial.rows);
        s.at(["rows", 0]).set(row);
        s.at(["mixed", 0]).replace(1);
        s.at(["mixed"]).asArray().array.splice(0, 2, 1, null);
        s.at(["rows"]).asArray().array.splice(0, 0);
        s.at(["rows"]).asArray().array.move(0, 0);
      });
      assert.equal(noop.changed, false);
      assert.equal(map.rev, 0);
      for (const { i, handle } of claims) assert.deepEqual(handle.path(), paths[i]);
      const compound = map.batch(w => {
        const s = w.data.must("state"), array = s.at(["rows"]).asArray().array;
        s.at(["rows", 0]).replace(row);
        array.move(0, 1);
        s.at(["rows", 1, "child", "v"]).set(2);
        s.at(["rows", 1, "child", "v"]).set(1);
        s.at(["mixed"]).asArray().array.splice(0, 3, 1, null, []);
        s.at(["empty"]).asObject().object.clear();
        s.at(["names"]).asObject().object.renameKey("a", "b");
      });
      assert.deepEqual(feeds, [["replace", "move", "set", "set", "splice", "replace", "rename"]]);
      const expected = [[], ["rows"], undefined, undefined, ["rows", 0], undefined, undefined, ["names", "b", "child"]];
      for (const { i, handle } of claims) assert.deepEqual(handle.path(), expected[i]);
      const next = map.batch(w => {
        const s = w.data.must("state");
        s.at(["rows"]).asArray().array.move(0, 1);
        s.at(["rows", 1]).replace(row);
        s.at(["names", "b"]).delete();
        s.at(["names"]).asObject().object.setKey("a", row);
      });
      assert.deepEqual(feeds[1], ["move", "replace", "delete", "set"]);
      assert.deepEqual(state.snap(), initial);
      for (const { i, handle } of claims) assert.equal(handle.active, i < 2);
      const splice = rows.asArray()!.array.replace(0, row);
      const replacement = rows.replace(initial.rows);
      assert.deepEqual(feeds.slice(2), [["splice"], ["replace"]]);
      assert.equal(observations.length, 3, "watch filters equal values even on retirement");
      assert.equal(map.rev, 4);
      assert.equal(a.projectedOverlay(id).size, Number(order.includes(0)));
      assert.equal(a.identityEpoch().issued().size, order.length);
      const history = [compound, next, splice, replacement, state.root()];
      reference ??= history;
      assert.deepEqual(history, reference);
      const fresh = acquire_projected_identity(state, ["rows", 0]);
      first.replace(row);
      assert.equal(fresh.active, false);
      const later = acquire_projected_identity(state, ["rows", 0]);
      rows.asArray()!.array.move(0, 1);
      assert.deepEqual(later.path(), ["rows", 1]);
      for (const { i, handle } of claims) assert.equal(handle.active, i === 0);
      later.dispose();
      assert.equal(later.active, false);
      assert.equal(state.at(["rows", 1]).replace(row).rev, 7);
    } finally { off(); stop(); }
  }
});

test("failed or superseded equal retirements leave the installed predecessor intact", () => {
  for (const observed of [false, true]) {
    const map = hsonLiveMap.create({ state: { json: { row: { v: 1 } } } });
    const a = core(map), id = a.libraries()[0]!, state = map.data.must("state");
    const claim = () => acquire_projected_identity(state, ["row"]);
    const old = observed ? claim() : undefined;
    const before = map.capture(), ledger = a.identityEpoch().issued(), overlay = a.projectedOverlay(id);
    const write = { target: a.target(id, ["row"]), kind: "replace" as const, value: admit_projected_value({ v: 1 }) };
    const discarded = a.prepare([write]);
    assert.equal(discarded.commit.operations.length, 1);
    a.discard(discarded);
    assert.throws(() => a.prepare([write, { target: a.target(id, ["missing"]), kind: "delete" }]));
    assert.deepEqual(map.capture(), before);
    assert.equal(a.identityEpoch().issued(), ledger);
    assert.equal(a.projectedOverlay(id), overlay);
    const stale = a.prepare([write]);
    const parent = acquire_projected_identity(state, []);
    assert.throws(() => a.accept(stale), { code: "LIVEMAP_TRANSITION_STALE" });
    assert.equal(map.rev, 0);
    if (old) assert.ok(old.active);
    const handle = claim();
    assert.equal(a.commit([write]).rev, 1);
    assert.ok(parent.active && !handle.active);
    const next = claim();
    map.restore(map.capture());
    assert.ok(!next.active && !parent.active);
    assert.equal(a.projectedOverlay(id).size, 0);
    const restored = claim();
    assert.equal(state.at([]).replace({ row: { v: 1 } }).rev, 2);
    assert.equal(restored.active, false);
  }
});

test("equal canonical Document edits distinguish element retirement and motion from equal text", () => {
  for (const observed of [false, true]) {
    const map = hsonLiveMap.create({ page: { document: '<main <button/> <button/> <p "hi"/>/>' } });
    const page = map.doc.must("page"), before = page.root();
    const target = (...suffix: number[]) => ({ kind: "path" as const, path: validate_document_path([0, 0, 1, 0, 0, ...suffix]) });
    const button = observed ? acquire_document_identity(page.document, target(0, 0)) : undefined;
    assert.equal(page.document.content.replace(target(0, 2, 0, 0), 0, "hi").changed, false);
    assert.equal(page.document.content.move(target(0), 0, 0).changed, false);
    assert.equal(page.document.content.move(target(0), 0, 1).rev, 1);
    if (button) assert.deepEqual(button.path(), target(0, 1).path);
    const buttons = resolve_document_path(before, "document", target(0).path);
    assert.ok(is_Node(buttons));
    assert.equal(page.document.content.replace(target(), 0, buttons).rev, 2);
    if (button) assert.equal(button.active, false);
    const root = map.batch(w => w.doc.must("page").graph({ domain: "graph", op: "replace-root", mode: "document", root: before }));
    assert.equal(root.rev, 3);
    assert.deepEqual(page.root(), before);
  }
});
