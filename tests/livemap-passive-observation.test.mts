import assert from "node:assert/strict";
import { test } from "node:test";
import { hsonLiveMap, hsonLiveTree } from "../src/index.ts";
import type { LiveMapLibraryFeedEvent } from "../src/api/livemap/index.ts";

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
