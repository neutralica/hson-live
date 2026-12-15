import assert from "node:assert/strict";
import { test } from "node:test";
import { Hson, hsonLiveMap } from "../src/index.ts";
import { STR_TAG } from "../src/core/constants.ts";
import { is_Node } from "../src/core/node-guards.ts";
import { internal_livemap_aggregate_authority } from "../src/api/livemap/livemap.internal.ts";
import { resolve_document_path, validate_document_path } from "../src/api/livemap/livemap.document.path.ts";
import type { LiveMapAggregateCommit } from "../src/api/livemap/livemap.library.ts";
import { locus_map_internal } from "../src/internal/governor-maps.ts";

const parts = {
  pane: { document: Hson.document`<section hson:part data:rows=?{model «rows»}
    <hson-part @:caption part:optional at=parts/caption label=?{model «v»}/>
    <ul <li for:item=^{rows} "^{item.label}"/>/>
    <button @:control event:activate "Keep"/>
  />`, css: { color: "navy" },
  events: { activate: Hson.event`<hson:event on:click once {local:ACTIVATE}>` } },
  caption: { document: Hson.document`<h2 hson:part "%{label}"/>` },
};
const model = { v: "first", rows: [{ label: "A" }, { label: "A" }] };
const page = Hson.document`<main <hson-part @:one at=parts/pane/> <hson-part @:two at=parts/pane/>/>`;

function replacements(commit: LiveMapAggregateCommit) {
  return commit.operations.flatMap(({ operation }) =>
    "op" in operation && operation.op === "replace-content" ? [operation] : []);
}

test("each disjoint owner narrows one covered use, retains its scopes and rejects independent writes", () => {
  const map = hsonLiveMap.create({ model: { json: model }, parts: { parts }, page: { document: page } });
  const doc = map.doc.must("page"), source = map.data.must("model");
  const a = internal_livemap_aggregate_authority(map);
  const identity = a.libraryBindings().find(b => b.name === "page")!.identity;
  const panes = ["one", "two"].map(name => doc.q(name)!);
  const headings = panes.map(pane => pane.q("caption")!);
  const controls = panes.map(pane => pane.q("control")!);
  const lifetimes = () => a.documentScopes(identity)!.occurrences.map(item => item.lifetime);
  const initial = lifetimes(), issued = a.identityEpoch().issued().size;
  const css = doc.css.snapshot(), system = a.systemRoot(a.interactionSystem());
  const commits: LiveMapAggregateCommit[] = [];
  const stop = a.observe(commit => commits.push(commit));
  try {
    for (const v of ["next", "⛄", "third"]) {
      const before = a.root(identity);
      source.at(["v"]).set(v);
      const commit = commits.at(-1)!;
      assert.equal(commit.operations.length, 3);
      const steps = replacements(commit);
      assert.equal(steps.length, 2);
      assert.notDeepEqual(steps[0]!.target.path, steps[1]!.target.path);
      for (const step of steps) {
        assert.ok(is_Node(step.replacement));
        assert.equal(step.replacement.$_tag, STR_TAG);
        const path = validate_document_path([...step.target.path, step.index]);
        const retired = resolve_document_path(before, "document", path);
        const current = resolve_document_path(a.root(identity), "document", path);
        assert.notEqual(retired, current);
        assert.ok(is_Node(current));
        assert.deepEqual(current.$_content, [v]);
      }
      assert.equal(lifetimes().length, initial.length);
      lifetimes().forEach((value, i) => assert.equal(value, initial[i]));
      assert.equal(a.identityEpoch().issued().size, issued);
      assert.equal(doc.css.snapshot(), css);
      assert.equal(a.systemRoot(a.interactionSystem()), system);
      for (const handle of [...panes, ...headings, ...controls]) assert.equal(handle.active, true);
    }
    const rev = map.rev, root = a.root(identity);
    assert.throws(() => doc.at(headings[0]!.path()!).asElement()!.attrs.set("title", "bypass"), /independent write/);
    assert.throws(() => source.at(["v"]).replace({ invalid: true }), /scalar|primitive/i);
    assert.equal(map.rev, rev);
    assert.equal(a.root(identity), root);
    assert.equal(source.snap(["v"]), "third");
    const saved = structuredClone(map.capture());
    source.at(["rows", 0, "label"]).set("B");
    assert.equal(panes[0]!.active, false);
    assert.equal(headings[1]!.active, false);
    map.restore(saved);
    const restored = doc.q("one")!;
    source.at(["v"]).set("after");
    assert.equal(restored.active, true);
    assert.equal(panes[0]!.active, false);
    assert.equal(doc.hson().match(/after/g)?.length, 2);
  } finally { stop(); }
});

test("index selection, absence and multiple changed uses keep structural replacement", () => {
  const map = hsonLiveMap.create({
    state: { json: { i: 0, items: [{ v: "first" }, { v: "second" }], x: "same" } },
    read: { queries: { current: Hson.query`<hson:query data:items=?{state «items»} num:i=?{state «i»}
      <pick for::n=^{items} where={n IS i}>>` } },
    parts: { parts: { pane: { document: Hson.document`<article hson:part
      <p part:optional "?{read/current «v»}"/>
      <i "?{state «x»}"/> <b "?{state «x»}"/>
    />` } } },
    page: { document: Hson.document`<main <hson-part @:pane at=parts/pane/>/>` },
  });
  const doc = map.doc.must("page"), state = map.data.must("state"), pane = () => doc.q("pane")!;
  const first = pane();
  state.at(["items", 0, "v"]).set("edited");
  assert.ok(first.active);
  assert.match(doc.hson(), /edited/);
  state.at(["items", 1, "v"]).set("other");
  assert.ok(first.active);
  state.at(["i"]).set(1);
  assert.ok(!first.active);
  const second = pane();
  assert.throws(() => state.at(["i"]).set(9), /no matching/);
  assert.ok(second.active);
  state.at(["items", 1, "v"]).delete();
  assert.ok(!second.active);
  assert.doesNotMatch(doc.hson(), /<p/);
  const absent = pane();
  state.at(["items", 1]).set({ v: "again" });
  assert.ok(!absent.active && !second.active);
  const visible = pane();
  state.at(["x"]).set("both");
  assert.ok(!visible.active);
  assert.equal(doc.hson().match(/both/g)?.length, 2);
});

test("a changed Event capture prevents a narrow edit even with exactly one text difference", () => {
  const map = hsonLiveMap.create({
    model: { json: { count: 1 } },
    parts: { parts: { pane: {
      document: Hson.document`<section hson:part num:n=?{model «count»} <p "^{n}"/> <button event:send "Send"/>/>`,
      events: { send: Hson.event`<hson:event on:click n:num=^{n} {local:SEND}>` },
    } } },
    page: { document: Hson.document`<main <hson-part @:pane at=parts/pane/>/>` },
  });
  const before = map.doc.must("page").q("pane")!;
  map.data.must("model").at(["count"]).set(2);
  assert.ok(!before.active);
  assert.match(map.doc.must("page").hson(), /2/);
});

test("a hosted edit narrows the canonical change without projecting private input or activity", async () => {
  const source = hsonLiveMap.locus.create({
    model: { access: "private", json: { ...model, privateNote: "WITHHELD" } },
    parts: { access: "private", parts },
    page: { access: "shared", document: page },
  }, { authorizeProjection: () => ({ libraries: ["page"] }) });
  const a = internal_livemap_aggregate_authority(locus_map_internal(source));
  const commits: LiveMapAggregateCommit[] = [];
  const stop = a.observe(c => commits.push(c));
  try {
    const session = await source.session.create({ libraries: ["page"] });
    const first = source.doc.must("page").q("one")!;
    await source.stage(w => w.data.must("model").at(["v"]).set("published"));
    const steps = replacements(commits.at(-1)!);
    assert.equal(steps.length, 2);
    assert.ok(steps.every(s => is_Node(s.replacement) && s.replacement.$_tag === STR_TAG));
    assert.ok(first.active);
    const now = session.now({ html: "page" });
    assert.match(now.html, /published/);
    assert.doesNotMatch(JSON.stringify(now), /WITHHELD|ACTIVATE|privateNote/);
  } finally { stop(); source.dispose(); }
});

test("an invisible change to an optional root refreshes proof without replacing the region", () => {
  const map = hsonLiveMap.create({
    d: { json: { caption: "a", info: {} } },
    p: { parts: {
      view: { document: Hson.document`<main hson:part data:x=?{d}
        <span "^{x.caption}"/> <hson-part part:optional at=p/card info:data=^{x.info?}/> />` },
      card: { document: Hson.document`<aside hson:part part:optional data:info=%{info} "^{info.title?}"/>` },
    } },
    page: { document: Hson.document`<hson-part @:view at=p/view/>` },
  });
  const view = map.doc.must("page").q("view")!, d = map.data.must("d");
  const remove = d.at(["info"]).delete();
  assert.equal(remove.operations.length, 1);
  assert.ok(view.active);
  d.at(["caption"]).set("b");
  assert.ok(view.active);
  assert.match(map.doc.must("page").hson(), /"b"/);
});

test("one row still belongs to an iteration even if its Part reads a separate scalar", () => {
  const map = hsonLiveMap.create({
    d: { json: { items: [1], v: "before" } },
    p: { parts: {
      view: { document: Hson.document`<main hson:part data:items=?{d «items»}
        <hson-part for:item=^{items} at=p/item/> />` },
      item: { document: Hson.document`<p hson:part "?{d «v»}"/>` },
    } },
    page: { document: Hson.document`<hson-part @:view at=p/view/>` },
  });
  const doc = map.doc.must("page"), view = doc.q("view")!;
  map.data.must("d").at(["v"]).set("after");
  assert.equal(view.active, false);
  assert.match(doc.hson(), /after/);
});
