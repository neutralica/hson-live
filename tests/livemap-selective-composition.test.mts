import assert from "node:assert/strict";
import { test } from "node:test";
import { Hson, hsonLiveMap } from "../src/index.ts";
import { descriptor_array, descriptor_id } from "../src/api/interactions/interactions.descriptor.js";
import { projected_value_from_hson_node } from "../src/core/projected-value-graph.js";
import { interaction_descriptors_from_root } from "../src/internal/interaction-partitions.js";
import { STR_TAG } from "../src/core/constants.ts";
import { is_Node } from "../src/core/node-guards.ts";
import { internal_livemap_aggregate_authority } from "../src/api/livemap/livemap.internal.ts";
import { resolve_document_path, validate_document_path } from "../src/api/livemap/livemap.document.path.ts";
import type { LiveMapAggregateCommit } from "../src/api/livemap/livemap.library.ts";
import { locus_map_internal } from "../src/internal/governor-maps.ts";
import { publish_test_stage } from "./helpers/authority-current.mts";
import { make_test_receiving_replica } from "./helpers/semantic-restore.mts";
import { encode_authoritative_scoped_commit } from "../src/api/livemap/livemap.hosted.ts";

const parts = {
  pane: { document: Hson.document`<section hson:part data:rows=?{model «rows»}
    <hson-part @:caption part:optional lib:at=parts/caption :label:str=?{model «v»}/>
    <ul <li for:item=^{rows} "^{item.label}"/>/>
    <button @:control event:activate "Keep"/>
  />`, css: { color: "navy" },
  events: { activate: Hson.event`<hson:event on:click once {local:ACTIVATE()}>` } },
  caption: { document: Hson.document`<h2 hson:part "%{label}"/>` },
};
const model = { v: "first", rows: [{ label: "A" }, { label: "A" }] };
const page = Hson.document`<main <hson-part @:one lib:at=parts/pane/> <hson-part @:two lib:at=parts/pane/>/>`;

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
    assert.throws(() => source.at(["v"]).replace({ invalid: true }), /does not satisfy str|scalar|primitive/i);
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

test("selection and absence preserve the surrounding pane and retire the omitted subject", () => {
  const map = hsonLiveMap.create({
    state: { json: { i: 0, items: [{ v: "first" }, { v: "second" }], x: "same" } },
    read: { queries: { current: Hson.query`<hson:query data:items=?{state «items»} num:i=?{state «i»}
      <pick for::n=^{items} where={^{n} IS ^{i}}>>` } },
    parts: { parts: { pane: { document: Hson.document`<article hson:part
      <p @:selected part:optional "?{read/current «v»}"/>
      <i "?{state «x»}"/> <b "?{state «x»}"/>
    />` } } },
    page: { document: Hson.document`<main <hson-part @:pane lib:at=parts/pane/>/>` },
  });
  const doc = map.doc.must("page"), state = map.data.must("state"), pane = () => doc.q("pane")!;
  const first = pane();
  state.at(["items", 0, "v"]).set("edited");
  assert.ok(first.active);
  assert.match(doc.hson(), /edited/);
  state.at(["items", 1, "v"]).set("other");
  assert.ok(first.active);
  state.at(["i"]).set(1);
  assert.ok(first.active);
  const selected = first.q("selected")!;
  assert.throws(() => state.at(["i"]).set(9), /no matching/);
  assert.ok(selected.active);
  state.at(["items", 1, "v"]).delete();
  assert.ok(first.active);
  assert.equal(selected.active, false);
  assert.doesNotMatch(doc.hson(), /<p/);
  state.at(["items", 1]).set({ v: "again" });
  assert.equal(selected.active, false);
  assert.ok(first.q("selected")?.active);
  state.at(["x"]).set("both");
  assert.ok(first.active);
  assert.equal(doc.hson().match(/both/g)?.length, 2);
});

test("a changed Event capture renews its registration while the subject continues", () => {
  const map = hsonLiveMap.create({
    model: { json: { count: 1 } },
    parts: { parts: { pane: {
      document: Hson.document`<section hson:part num:n=?{model «count»} <p "^{n}"/> <button event:send "Send"/>/>`,
      events: { send: Hson.event`<hson:event on:click num:argument_n=^{n} {local:SEND(<'n' ^{argument_n}>)}>` },
    } } },
    page: { document: Hson.document`<main <hson-part @:pane lib:at=parts/pane/>/>` },
  });
  const before = map.doc.must("page").q("pane")!;
  const authority = internal_livemap_aggregate_authority(map);
  const id = () => descriptor_id(descriptor_array(interaction_descriptors_from_root(projected_value_from_hson_node(
    authority.systemRoot(authority.interactionSystem()))))[0]!);
  const original = id();
  map.data.must("model").at(["count"]).set(2);
  assert.ok(before.active);
  assert.notEqual(id(), original);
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
        <span "^{x.caption}"/> <hson-part part:optional lib:at=p/card :info:data=^{x.info?}/> />` },
      card: { document: Hson.document`<aside hson:part part:optional data:info=%{info} "^{info.title?}"/>` },
    } },
    page: { document: Hson.document`<hson-part @:view lib:at=p/view/>` },
  });
  const view = map.doc.must("page").q("view")!, d = map.data.must("d");
  const remove = d.at(["info"]).delete();
  assert.equal(remove.operations.length, 1);
  assert.ok(view.active);
  d.at(["caption"]).set("b");
  assert.ok(view.active);
  assert.match(map.doc.must("page").hson(), /"b"/);
});

test("a scalar ordinal stays in place across an independent visible edit", () => {
  const map = hsonLiveMap.create({
    d: { json: { items: [1], v: "before" } },
    p: { parts: {
      view: { document: Hson.document`<main hson:part data:items=?{d «items»}
        <hson-part for:item=^{items} lib:at=p/item/> />` },
      item: { document: Hson.document`<p hson:part "?{d «v»}"/>` },
    } },
    page: { document: Hson.document`<hson-part @:view lib:at=p/view/>` },
  });
  const doc = map.doc.must("page"), view = doc.q("view")!;
  map.data.must("d").at(["v"]).set("after");
  assert.equal(view.active, true);
  assert.match(doc.hson(), /after/);
});

function compound() {
  const map = hsonLiveMap.create({
    model: { json: { first: "A", last: "B", rows: ["row"] } },
    parts: { parts: {
      pane: {
        document: Hson.document`<section hson:part data:rows=?{model «rows»}
          <hson-part @:left lib:at=parts/card :a:str=?{model «first»} :b:str=?{model «last»}/>
          <hson-part @:right lib:at=parts/card :a:str=?{model «last»} :b:str=?{model «first»}/>
          <ul <li for:item=^{rows} "^{item}"/>/> <button event:send "Send"/>/>`,
        css: { color: "navy" },
        events: { send: Hson.event`<hson:event on:click once {local:SEND()}>` },
      },
      card: { document: Hson.document`<article hson:part <i "%{a}"/> <b "%{b}"/>/>` },
    } },
    page: { document: page },
  });
  const a = internal_livemap_aggregate_authority(map);
  const doc = map.doc.must("page");
  const commits: LiveMapAggregateCommit[] = [];
  const stop = a.observe(c => commits.push(c));
  return { map, a, doc, commits, stop };
}

test("a single ordered proposal covers nested uses per owner and is reusable after restore", () => {
  const { map, a, doc, commits, stop } = compound();
  const id = a.libraryBindings().find(b => b.name === "page")!.identity;
  const scopes = () => a.documentScopes(id)!.occurrences.map(o => o.lifetime);
  const initial = scopes(), system = a.systemRoot(a.interactionSystem()), css = doc.css.snapshot();
  const handles = ["one", "two"].flatMap(name => ["left", "right"].map(child => doc.q(name)!.q(child)!));
  try {
    map.batch(w => {
      const model = w.data.must("model");
      model.at(["last"]).set("D");
      model.at(["first"]).set("temporary");
      model.at(["first"]).set("C");
    });
    assert.equal(commits.length, 1);
    const steps = replacements(commits[0]!);
    assert.deepEqual(steps.map(s => is_Node(s.replacement) && s.replacement.$_content[0]),
      ["C", "D", "D", "C", "C", "D", "D", "C"]);
    assert.equal(new Set(steps.map(s => JSON.stringify(s.target.path))).size, 8);
    assert.ok(handles.every(h => h.active));
    scopes().forEach((l, i) => assert.equal(l, initial[i]));
    assert.equal(doc.css.snapshot(), css);
    assert.equal(a.systemRoot(a.interactionSystem()), system);
    assert.throws(() => doc.at(handles[0]!.path()!).asElement()!.attrs.set("title", "bypass"), /independent write/);
    const saved = structuredClone(map.capture());
    const source = map.data.must("model");
    source.at([]).set({ last: "F", first: "E" });
    assert.deepEqual(replacements(commits[1]!).map(s => s.target.path), steps.map(s => s.target.path));
    map.batch(w => {
      const model = w.data.must("model");
      model.at(["first"]).set("G");
      model.at(["last"]).set("H");
      model.at(["rows", 0]).set("updated");
    });
    assert.equal(replacements(commits[2]!).length, 2);
    assert.ok(handles.every(h => !h.active));
    assert.match(doc.hson(), /updated/);
    map.restore(saved);
    const current = doc.q("one")!;
    source.at([]).set({ first: "I", last: "J" });
    assert.ok(current.active && handles.every(h => !h.active));
    assert.equal(replacements(commits.at(-1)!).length, 8);
    assert.equal(doc.hson().match(/"J"/g)?.length, 4);
  } finally { stop(); }
});

test("stale preparation and a rejected later write publish nothing, reentry sees complete turns", () => {
  const { map, a, doc, commits, stop } = compound();
  const model = a.libraryBindings().find(b => b.name === "model")!.identity;
  const write = (name: string, value: string) => ({ kind: "set" as const, target: a.target(model, [name]), value });
  const before = doc.hson(), pane = doc.q("one")!;
  try {
    const prepared = a.prepare([write("last", "old"), write("first", "stale")]);
    assert.throws(() => map.batch(w => {
      const d = w.data.must("model");
      d.at(["first"]).set("discard");
      d.at(["last"]).set("discard");
      d.at(["rows", 99]).set("invalid");
    }));
    assert.equal(map.rev, 0);
    assert.equal(commits.length, 0);
    assert.equal(doc.hson(), before);
    const source = map.data.must("model");
    const seen: string[] = [];
    const off = a.observe(() => {
      seen.push(doc.hson());
      if (seen.length === 1) source.at([]).set({ first: "newer", last: "later" });
    });
    try { source.at([]).set({ first: "fresh", last: "current" }); }
    finally { off(); }
    assert.equal(seen.length, 2);
    assert.match(seen[0]!, /fresh.*current/s);
    assert.match(seen[1]!, /newer.*later/s);
    assert.throws(() => a.accept(prepared), /stale/i);
    assert.equal(commits.length, 2);
    assert.ok(commits.every(c => replacements(c).length === 8));
    assert.equal(map.rev, 2);
    assert.equal(doc.hson(), seen[1]);
    assert.ok(pane.active);
  } finally { stop(); }
});

test("changed capture and two display edits retain the enclosing occurrence", () => {
  const map = hsonLiveMap.create({
    model: { json: { count: 1, v: "before" } },
    parts: { parts: { pane: {
      document: Hson.document`<section hson:part num:n=?{model «count»} <p "^{n}"/>
        <output "?{model «v»}"/> <button event:send "Send"/>/>`,
      events: { send: Hson.event`<hson:event on:click num:argument_n=^{n} {local:SEND(<'n' ^{argument_n}>)}>` },
    } } },
    page: { document: Hson.document`<main <hson-part @:pane lib:at=parts/pane/>/>` },
  });
  const doc = map.doc.must("page"), pane = doc.q("pane")!;
  const commits: LiveMapAggregateCommit[] = [];
  const off = internal_livemap_aggregate_authority(map).observe(c => commits.push(c));
  try {
    map.data.must("model").at([]).set({ count: 2, v: "after" });
    assert.ok(pane.active);
    assert.equal(replacements(commits[0]!).length, 2);
    assert.match(doc.hson(), /2.*after/s);
  } finally { off(); }
});

test("dense changes preserve qualified surroundings beyond eight edits", () => {
  for (const extra of ["", '<b "?{model «v»}"/>', '<b for:item=^{rows} "?{model «v»}"/>']) {
    const map = hsonLiveMap.create({
      model: { json: { v: "first", rows: ["x"] } },
      parts: { parts: { pane: { document: '<section hson:part data:rows=?{model «rows»} <u for:item=^{rows} "^{item}"/>' +
        '<i "?{model «v»}"/>'.repeat(8) + extra + '/>' } } },
      page: { document: Hson.document`<main <hson-part @:pane lib:at=parts/pane/>/>` },
    });
    const doc = map.doc.must("page"), pane = doc.q("pane")!;
    const commits: LiveMapAggregateCommit[] = [];
    const off = internal_livemap_aggregate_authority(map).observe(c => commits.push(c));
    try {
      map.data.must("model").at(["v"]).set("next");
      assert.equal(pane.active, true, doc.hson());
      assert.equal(replacements(commits[0]!).length, extra ? 9 : 8);
      assert.equal(doc.hson().match(/next/g)?.length, extra ? 9 : 8);
    } finally { off(); }
  }
});

test("a rejected final scoped effect leaves the receiving predecessor available for valid replay", () => {
  const { map, doc, stop } = compound();
  const replica = make_test_receiving_replica(map);
  const receiver = internal_livemap_aggregate_authority(replica.map);
  const pageId = receiver.libraryBindings().find(b => b.name === "page")!.identity;
  const before = receiver.root(pageId), overlay = receiver.documentOverlay(pageId);
  const scopes = receiver.documentScopes(pageId), ledger = receiver.identityEpoch().issued().size;
  const commits: LiveMapAggregateCommit[] = [];
  const off = receiver.observe(c => commits.push(c));
  try {
    const { hosted } = publish_test_stage(map, w => w.data.must("model").at([]).set({ first: "x", last: "y" }), true);
    const good = encode_authoritative_scoped_commit(hosted);
    const bad = structuredClone(good);
    const steps = bad.operations.filter(op => op.domain === "document");
    assert.equal(steps.length, 8);
    Object.assign(steps[7]!.effect, { after: "0".repeat(64) });
    assert.throws(() => replica.replay(bad));
    assert.equal(replica.map.rev, 0);
    assert.equal(commits.length, 0);
    assert.equal(receiver.root(pageId), before);
    assert.equal(receiver.documentOverlay(pageId), overlay);
    assert.equal(receiver.documentScopes(pageId), scopes);
    assert.equal(receiver.identityEpoch().issued().size, ledger);
    assert.equal(replica.map.data.must("model").snap(["first"]), "A");
    assert.equal(replica.replay(good), 1);
    assert.equal(commits.length, 1);
    assert.equal(replica.map.doc.must("page").hson(), doc.hson());
  } finally { off(); replica.dispose(); stop(); }
});

test("dense compound text keeps both structural regions and recovers from a rejected last effect", () => {
  const fields = Object.fromEntries(Array.from({length: 24}, (_, index) => [`v${index}`, "before"]));
  const text = Object.keys(fields).map(name => `<span "?{model «${name}»}"/>`).join(" ");
  const map = hsonLiveMap.create({
    model: {json: {...fields, rows: ["fixed"]}},
    parts: {parts: {pane: {document: `<section hson:part data:rows=?{model «rows»}
      <i for:item=^{rows} "^{item}"/> <input @:draft/> ${text} />`, css: {color: "navy"}}}},
    page: {document: page},
  });
  const doc = map.doc.must("page");
  const replica = make_test_receiving_replica(map);
  const reader = internal_livemap_aggregate_authority(replica.map);
  const target = reader.libraryBindings().find(binding => binding.name === "page")!.identity;
  const peer = replica.map.doc.must("page");
  const handles = [doc, peer].flatMap(page => ["one", "two"].flatMap(name => {
    const pane = page.q(name)!;
    return [pane, pane.q("draft")!];
  }));
  const css = peer.css.snapshot(), identities = reader.identityEpoch().issued().size;
  const scopes = () => reader.documentScopes(target)!.occurrences.map(scope => scope.lifetime);
  const originalScopes = scopes();
  try {
    for (const [turn, count] of [8, 9, 24, 1].entries()) {
      const {hosted} = publish_test_stage(map, writer => {
        const source = writer.data.must("model");
        for (const name of Object.keys(fields).slice(0, count).reverse()) source.at([name]).set(`after${turn}`);
      }, true);
      const good = encode_authoritative_scoped_commit(hosted);
      const operations = good.operations.filter(operation => operation.domain === "document");
      assert.equal(operations.length, count * 2);
      if (count === 24) {
        const before = peer.hson(), root = reader.root(target), overlay = reader.documentOverlay(target);
        const malformed = structuredClone(good);
        const last = malformed.operations.filter(operation => operation.domain === "document").at(-1)!;
        Object.assign(last.effect, {after: "0".repeat(64)});
        assert.throws(() => replica.replay(malformed));
        assert.equal(replica.map.rev, turn);
        assert.equal(peer.hson(), before);
        assert.equal(reader.root(target), root);
        assert.equal(reader.documentOverlay(target), overlay);
        assert.deepEqual(scopes(), originalScopes);
        assert.ok(handles.every(handle => handle.active));
      }
      assert.equal(replica.replay(good), turn + 1);
      assert.equal(peer.hson(), doc.hson());
      assert.equal(peer.hson().match(new RegExp(`after${turn}`, "g"))?.length, count * 2);
      assert.equal(peer.css.snapshot(), css);
      assert.equal(reader.identityEpoch().issued().size, identities);
      assert.deepEqual(scopes(), originalScopes);
      assert.ok(handles.every(handle => handle.active));
    }
  } finally { replica.dispose(); }
});
