import assert from "node:assert/strict";
import { test } from "node:test";
import { install_fake_document } from "./helpers/fake-document.mts";
import { Hson, add_interaction, hsonLiveTree } from "../src/index.ts";
import { runtime_for_tree } from "../src/api/livetree/runtime/livetree-runtime.ts";
import { CssRuntimeManager } from "../src/api/livetree/managers/css-manager.ts";
import { install_client_local_initializers_internal } from "../src/api/locus/locus.local-initializer.ts";
import { selection_host } from "./fixtures/livemap-receiving-data.mts";
import { mixed_publications, registration } from "./fixtures/livemap-mixed-observation-cases.mts";
import { project_test_transition, publish_test_stage, capture_current_test_snapshot, open_test_managed_replica, open_test_projected_replica, restore_test_projected_cut } from "./helpers/authority-current.mts";
import { compose_client_portable_aggregate_internal, local_initializers } from "./helpers/client-projection.mts";
import { hsonLiveMap } from "../src/api/livemap/livemap.facade.ts";
import { internal_livemap_aggregate_authority as core } from "../src/api/livemap/livemap.internal.ts";
import { acquire_document_identity, acquire_projected_identity } from "./helpers/livemap-identity-internal.mts";
import { make_test_receiving_replica } from "./helpers/semantic-restore.mts";
import { make_locus_hosted_projection_policy, normalize_locus_effective_projection } from "../src/api/locus/locus.projection.ts";
import { capture_selected_authority_projection_snapshot } from "../src/api/locus/locus.authority-projection-snapshot.ts";
import { decode_locus_live_projected_envelope_internal, LOCUS_LIVE_PROJECTED_WIRE_FORMAT } from "../src/api/locus/locus.live-projection.ts";
import { encode_authoritative_scoped_commit } from "../src/api/livemap/livemap.hosted.ts";
import { acceptPackedDocument, preparePackedDocument } from "../src/api/livemap/closed/semantic-document.js";
import { packOperation, packTerm } from "../src/api/livemap/closed/document-term.js";
import { resolve_document_path, validate_document_path } from "../src/api/livemap/livemap.document.path.ts";

test("strict delivery survives queued local writes, local admission and reserved progress reentry", async () => {
  const { start, cut, next } = await mixed_publications();
  const replica = open_test_projected_replica(start, local_initializers({ ui: { json: { index: 0, other: 0 } } }));
  const map = replica.map!, a = core(map);
  const ui = map.data.must("ui"), index = ui.at(["index"]), other = ui.at(["other"]);
  const delivered: string[] = [], refused: string[] = [];
  function attempt(phase: string, run: () => unknown) {
    try { run(); } catch { refused.push(phase); }
  }
  const stops = [
    a.observeReceivingConsequences(b => delivered.push(b.read().kind)),
    a.observeAuthorityPosition(() => {
      if (other.snap() === 1 && replica.clientProjection()!.revision === cut.revision) {
        attempt("admit", () => install_client_local_initializers_internal(map, local_initializers({ extra: { json: { value: 0 } } })));
      }
    }, "installed"),
    map.doc.must("page").commits.observe(event => {
      if (event.kind === "snapshot") attempt("restore", () => index.set(3));
    }),
    other.watch(() => {
      if (other.snap() !== 1) return;
      restore_test_projected_cut(replica, cut);
      attempt("queued", () => index.set(2));
    }),
  ];
  try {
    other.set(1);
    assert.deepEqual(delivered, ["cut"]);
    assert.deepEqual(refused, ["admit", "queued", "restore"]);
    assert.equal(index.snap(), 0);
    replica.replayHosted(next, next.prevRev);
    const target = a.target(a.libraryBindings().find(b => b.name === "ui")!.identity, ["index"]);
    const pending = a.prepare([{ target, kind: "set", value: 1 }]);
    const release = a.reserve(pending);
    const p = replica.clientProjection()!;
    stops.push(a.observeAuthorityPosition(() => attempt("reserved", () => a.accept(pending)), "installed"));
    try { replica.advanceHostedProgress({ ...p.authority, registryDigest: p.registry.digest, prevRev: p.revision, rev: p.revision + 1 }); }
    finally { release(); }
    assert.deepEqual(delivered, ["cut", "update", "progress"]);
    assert.deepEqual(refused, ["admit", "queued", "restore", "reserved"]);
    index.set(4);
    assert.equal(index.snap(), 4);
  } finally {
    for (const stop of stops) stop();
    replica.dispose();
  }
});

test("one shared transition for restricted and general visitor Data, with distinct authority progress", async () => {
  const host = await selection_host();
  const general = host.visitor(false), restricted = host.visitor(true);
  const peers = [general, restricted];
  try {
    assert.equal("prepare" in restricted.a, false);
    for (const v of peers) {
      assert.throws(() => v.a.bindReceivingSelection!(v.owner, v.source, v.local), /ownership/);
      assert.throws(() => v.a.bindReceivingSelection!({}, v.local, v.source), /management/);
      assert.throws(() => v.a.bindReceivingSelection!(v.owner, v.local, general === v ? restricted.source : general.source));
      assert.throws(() => v.selection.capture()(3));
      assert.deepEqual(v.read(), [0, "A"]);
    }
    for (const i of [0, 1, 2, 2, 0, 1]) {
      const expected = general.map!.data.must("ui").at(["index"]);
      const a = core(general.map!);
      const before = a.revision();
      expected.set(i);
      const actual = restricted.selection.capture()(i);
      assert.equal(actual.changed, before !== a.revision());
      assert.equal(actual.rev, a.revision());
      assert.deepEqual(restricted.read(), general.read());
      if (i === 2) assert.deepEqual(restricted.read(), [2, null]);
    }
    const field = general.map!.data.must("ui").at(["index"]);
    for (const invalid of [3, -1, -0, 0.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1]) {
      const rev = general.a.revision();
      assert.throws(() => field.set(invalid));
      assert.throws(() => restricted.selection.capture()(invalid));
      assert.equal(general.a.revision(), rev);
      assert.equal(restricted.a.revision(), rev);
    }
    assert.throws(() => general.map!.data.must("catalog").at(["rows"]).set([]));
    const observed: unknown[] = [];
    const stop = general.a.observeAuthorityPosition(() => observed.push(general.read()), "installed");
    const first = await host.publish("C");
    const stale = restricted.selection.capture();
    for (const v of peers) {
      v.replay(first);
      assert.deepEqual(v.read(), [1, "invalid"]);
      assert.equal(v.a.clientProjection()!.revision, first.rev);
    }
    assert.throws(() => stale(0));
    field.set(1);
    assert.equal(restricted.selection.capture()(1).changed, false);
    const ui = general.map!.data.must("ui").at([]).asObject();
    assert.ok(ui);
    assert.throws(() => ui.object.renameKey("index", "other"), /ordinal/);
    ui.object.renameKey("note", "memo");
    restricted.selection.capture()(0);
    const second = await host.publish("D", "E");
    for (const v of peers) v.replay(second);
    assert.deepEqual(restricted.read(), [0, "D"]);
    assert.deepEqual(general.read(), [1, "E"]);
    assert.deepEqual(observed, [[1, "invalid"], [1, "invalid"], [1, "E"]]);
    stop();
    await host.publish();
    for (const v of peers) {
      const previous = v.read()[0];
      v.restore();
      assert.deepEqual(v.read(), [previous, "invalid"]);
      assert.throws(() => v.restore(host.conflict));
      assert.deepEqual(v.read(), [previous, "invalid"]);
    }
    await host.publish("F", "G");
    for (const v of peers) {
      v.restore();
      const i = v === general ? 1 : 0;
      assert.deepEqual(v.read(), [i, i === 1 ? "G" : "F"]);
      const old = v.selection.capture();
      v.restore(host.none);
      assert.deepEqual(v.read(), ["unavailable"]);
      assert.throws(() => old(0));
      v.restore();
      assert.deepEqual(v.read(), ["unavailable"]);
      const fresh = v.bind();
      assert.equal(fresh.read().kind, "present");
      fresh.dispose();
    }
  } finally { for (const v of peers) v.dispose(); host.dispose(); }
});

test("completion rechecks after native access, progress, A to B to A, equal cut and release", async () => {
  const host = await selection_host();
  try {
    for (const restricted of [false, true]) {
      const v = host.visitor(restricted);
      const capture = v.selection.capture;
      try {
        const old = capture();
        capture()(1);
        capture()(0);
        assert.throws(() => old(1));
        const stale = capture();
        v.restore();
        await assert.rejects(Promise.resolve().then(() => stale(1)));
        let verification = 0;
        const work = capture(() => {
          if (++verification === 3) capture()(1);
          return true;
        });
        assert.throws(() => work(2));
        assert.deepEqual(v.read(), [1, "B"]);
        const changed = capture();
        const p = v.a.clientProjection()!;
        v.a.advanceHostedProgressManaged(v.owner, { ...p.authority, registryDigest: p.registry.digest, prevRev: p.revision, rev: p.revision + 1 });
        assert.throws(() => changed(0));
        const late = capture();
        v.selection.dispose();
        assert.throws(() => late(0));
        assert.deepEqual(v.read(), ["unavailable"]);
        const fresh = v.bind(), pending = fresh.capture();
        v.dispose();
        assert.equal(fresh.read().kind, "unavailable");
        assert.throws(() => pending(2));
      } finally { v.dispose(); }
    }
  } finally { host.dispose(); }
});

test("editable maintained writes cannot be smuggled into hosted acceptance", async () => {
  const host = await selection_host();
  try {
    const map = hsonLiveMap.create({
      catalog: { json: { rows: [{ label: "A" }, { label: "B" }, { label: null }] } },
      ui: { json: { index: 0, note: "" } },
      choice: { queries: { selected: Hson.query`<hson:query data:rows=?{catalog «rows»} num:i=?{ui «index»} <pick for::ix=^{rows} where={^{ix} IS ^{i}}>>` } },
    });
    assert.throws(() => core(map).configureClientComposition(host.current(), true), /editable maintained/);
    const a = core(hsonLiveMap.create({ catalog: { json: { rows: [{ label: "A" }, { label: "B" }, { label: null }] } } }));
    const target = a.target(a.libraryBindings()[0]!.identity, ["rows", 0, "label"]);
    const pending = a.prepare([{ target, kind: "set", value: "stale" }]);
    const release = a.reserve(pending);
    assert.throws(() => a.configureClientComposition(host.current(), true), /reservation/);
    release();
    a.configureClientComposition(host.current(), true);
    assert.throws(() => a.accept(pending), /stale/);
  } finally { host.dispose(); }
});

test("requalify skipped moves without retiring a continuing button, CSS or consumed once listener", async () => {
  const { start, first, cut, next } = await mixed_publications();
  for (const [outer, inner] of [["progress", ""], ["progress", "progress"], ["move", ""], ["move", "progress"],
    ["move", "again"], ["cut", ""], ["cut", "again"], ["cut", "progress"]]) {
    install_fake_document();
    const replica = open_test_projected_replica(start), map = replica.map!, a = core(map);
    let events = 0, done = false;
    map.actions.define("SHARED", () => { events++; });
    const t = hsonLiveTree.attach(map.doc.must("page"), { interactions: {} });
    const act = (kind: string) => {
      const p = a.clientProjection()!;
      if (kind === "progress") return replica.advanceHostedProgress({
        ...p.authority, registryDigest: p.registry.digest, prevRev: p.revision, rev: p.revision + 1,
      });
      if (kind === "cut") return restore_test_projected_cut(replica, cut);
      const c = kind === "move" ? first : next;
      return replica.replayHosted(c, c.prevRev);
    };
    const stop = a.observeAuthorityPosition(() => {
      if (!done && inner) { done = true; act(inner); }
    }, "installed");
    try {
      const button = () => t.currentRoot()!.find.must.byTag("button");
      const old = button(), el = old.dom.must.el(), id = old.quid;
      const manager = CssRuntimeManager.forRuntime(runtime_for_tree(t));
      old.css.set.color("red");
      assert.ok(manager.getAllForQuid(id));
      el.dispatchEvent(new Event("click"));
      assert.equal(events, 1);
      act(outer!);
      const current = button(), after = current.dom.must.el();
      after.dispatchEvent(new Event("click"));
      after.dispatchEvent(new Event("click"));
      const retained = outer !== "cut";
      assert.deepEqual([t.realization?.status, !old.isDisposed, id === current.quid, el === after,
        !!manager.getAllForQuid(id), events], ["active", retained, retained, retained, retained, retained ? 1 : 2],
        [outer, inner].join("/"));
    } finally { stop(); t.disposeAttachment(); replica.dispose(); }
  }
});

test("reentrant successor publication is FIFO, including when no consequence was observed", async () => {
  const host = await selection_host();
  try {
    for (const restricted of [false, true]) {
      const v = host.visitor(restricted);
      const order: number[] = [];
      let nested = false;
      const original = host.current();
      const first = await host.publish(restricted ? "C" : "D");
      const second = await host.publish(restricted ? "E" : "F");
      const off = v.a.observeAuthorityPosition(r => order.push(r));
      const stop = v.a.observeAuthorityPosition(() => {
        if (!nested) { nested = true; v.replay(second); }
      }, "installed");
      try {
        v.replay(first);
        assert.deepEqual(order, [1, 2]);
        assert.equal(v.a.clientProjection()?.revision, original.revision + 2);
      } finally { stop(); off(); v.dispose(); }
    }
  } finally { host.dispose(); }
});

test("authority preparation cannot overwrite nested progress or drop an accepted cut on preflight failure", async () => {
  for (const restricted of [false, true]) {
    const host = await selection_host(), v = host.visitor(restricted), p = v.a.clientProjection()!;
    const cut = host.current(), input = await host.publish("new");
    const deliveries: string[] = [];
    let entered = false, attempts = 0, refused = false;
    const stop = v.a.observeReceivingConsequences(b => deliveries.push(b.read().kind));
    const off = v.a.observeAuthorityPosition(() => {
      if (entered) return;
      entered = true;
      try {
        v.a.replayClientHostedManaged(v.owner, input, p.revision, true, () => {
          if (++attempts === 6) throw new Error("Late preflight refusal");
        });
      } catch { refused = true; }
    }, "installed");
    try {
      v.a.restoreClientHostedManaged(v.owner, cut, undefined, true);
      assert.ok(refused);
      assert.deepEqual(deliveries, ["cut"]);
      let once = false;
      assert.throws(() => v.a.replayClientHostedManaged(v.owner, input, p.revision, true, () => {
        if (once) return;
        once = true;
        for (const prevRev of [0, 1]) v.a.advanceHostedProgressManaged(v.owner,
          { ...p.authority, registryDigest: p.registry.digest, prevRev, rev: prevRev + 1 });
      }));
      assert.equal(v.a.clientProjection()!.revision, 2);
      assert.deepEqual(v.read(), [0, "A"]);
    } finally { stop(); off(); v.dispose(); host.dispose(); }
  }
});

test("management release during any delivery check ends the borrow", async () => {
  for (const restricted of [true, false]) for (const mode of ["progress", "cut", "replay"]) for (const when of [1, 2, 3]) {
    const host = await selection_host(), v = host.visitor(restricted), p = v.a.clientProjection()!;
    const c = await host.publish("X"), old = v.selection.capture();
    let checks = 0, seen = 0, stale = 0;
    const stop = v.a.observeReceivingConsequences(b => {
      for (let i = 0; i < 2; i++) try { b.read(); seen++; } catch { stale++; }
    });
    const delivery = { before: { digest: undefined, sequence: 0 }, after: { digest: undefined, sequence: 1 },
      assertCurrent() { if (++checks === when) v.dispose(); } };
    try {
      if (mode === "cut") v.a.restoreClientHostedManaged(v.owner, host.current(), undefined, true, undefined, delivery);
      if (mode === "progress") v.a.advanceHostedProgressManaged(v.owner, {
        ...p.authority, registryDigest: p.registry.digest, prevRev: p.revision, rev: p.revision + 1,
      }, undefined, delivery);
      if (mode === "replay") v.a.replayClientHostedManaged(v.owner, c, 0, true, undefined, delivery);
      assert.deepEqual([checks, seen, stale], [when, when === 3 ? 1 : 0, when === 1 ? 0 : when === 2 ? 2 : 1]);
      assert.deepEqual(v.read(), ["unavailable"]);
      assert.throws(() => old(1));
    } finally { stop(); v.dispose(); host.dispose(); }
  }
});

test("nested progress after flat cuts preserves exactly the retained button lifetime", () => {
  for (const change of ["equal", "data", "css", "replacement"]) {
    install_fake_document();
    const server = hsonLiveMap.create({ page: { document: "<main <button/>/>" }, count: { json: { n: 0 } } });
    const page = server.doc.must("page");
    add_interaction(server, registration("SHARED", "page", page.root()));
    const snapshot = () => capture_current_test_snapshot(core(server));
    const map = compose_client_portable_aggregate_internal(snapshot(), []);
    const replica = open_test_managed_replica(map), a = core(map);
    let events = 0, done = false;
    map.actions.define("SHARED", () => { events++; });
    const t = hsonLiveTree.attach(map.doc.must("page"), { interactions: {} });
    const stop = a.observeAuthorityPosition(() => {
      if (done) return;
      done = true;
      const p = a.clientProjection()!;
      replica.advanceHostedProgress({ ...p.authority, registryDigest: p.registry.digest, prevRev: p.revision, rev: p.revision + 1 });
    }, "installed");
    try {
      const button = () => t.currentRoot()!.find.must.byTag("button");
      const old = button(), el = old.dom.must.el(), id = old.quid;
      const manager = CssRuntimeManager.forRuntime(runtime_for_tree(t));
      old.css.set.color("red");
      el.dispatchEvent(new Event("click"));
      if (change === "data") server.data.must("count").at(["n"]).set(1);
      if (change === "css") page.css.stylesheet("button { background: blue; }");
      if (change === "replacement") {
        const element = page.at([1, 0, 0]).asElement();
        assert.ok(element);
        element.attrs.set("title", "changed");
      }
      replica.restoreHosted(snapshot(), replica.captureRestorationFence());
      const current = button(), after = current.dom.must.el(), retained = change === "equal";
      after.dispatchEvent(new Event("click"));
      assert.deepEqual([done, t.realization?.status, !old.isDisposed, id === current.quid, el === after,
        !!manager.getAllForQuid(id), events], [true, "active", retained, retained, retained, retained, retained ? 1 : 2], change);
      if (change === "css") assert.match(map.doc.must("page").css.snapshot(), /background: blue/);
    } finally { stop(); t.disposeAttachment(); replica.dispose(); }
  }
});

test("first receiving subscriber at installation cannot lose strict publication to a local write", async () => {
  for (const restricted of [true, false]) for (const kind of ["progress", "cut"]) {
    const host = await selection_host(), v = host.visitor(restricted), p = v.a.clientProjection()!;
    const seen: string[] = [];
    let stop: (() => void) | undefined;
    const off = v.a.observeAuthorityPosition(() => {
      stop = v.a.observeReceivingConsequences(b => seen.push(b.read().kind));
      try { v.selection.capture()(1); } catch { seen.push("refused"); }
    }, "installed");
    try {
      if (kind === "cut") v.restore();
      else v.a.advanceHostedProgressManaged(v.owner, { ...p.authority, registryDigest: p.registry.digest, prevRev: 0, rev: 1 });
      assert.deepEqual(seen, ["refused", kind]);
    } finally { stop?.(); off(); v.dispose(); host.dispose(); }
  }
});

test("receiving work belongs to the captured session position even at an unchanged revision", async () => {
  const host = await selection_host();
  try {
    for (const restricted of [false, true]) {
      const v = host.visitor(restricted);
      let sequence = 0, ready = true, changed = () => {};
      const session = {
        grantInvalidated: false,
        replica: {
          get ready() { return ready; },
          onStateChange(listener: () => void) { changed = listener; return () => { changed = () => {}; }; },
        },
        captureCssActionPosition() {
          const at = sequence;
          return { assertCurrent() { if (sequence !== at) throw new Error("Changed projection"); } };
        },
      };
      const plan = v.a.bindReceivingSelection!(v.owner, v.local, v.source, ["label"], session);
      try {
        const earlier = plan.capture();
        sequence++;
        assert.throws(() => earlier(1), /projection/);
        const interrupted = plan.capture();
        ready = false; changed();
        assert.throws(() => plan.capture());
        ready = true; changed();
        assert.throws(() => interrupted(1));
        assert.deepEqual(v.read(), [0, "A"]);
        plan.capture()(1);
        assert.deepEqual(v.read(), [1, "B"]);
      } finally { plan.dispose(); v.dispose(); }
    }
  } finally { host.dispose(); }
});

test("private retirements publish progress while equal Query output keeps the installed Part", async () => {
  for (const observed of [false, true]) {
    const row = { label: "same", hidden: "PRIVATE_VALUE" };
    const map = hsonLiveMap.create({
      source: { json: { rows: [row] } },
      read: { queries: {
        row: Hson.query`<hson:query ?{source «rows.0»}>`,
        label: Hson.query`<hson:query ?{read/row «label»}>`,
      } },
      parts: { parts: { pane: { document: Hson.document`<main hson:part <p "?{read/label}"/>/>` } } },
      page: { document: Hson.document`<hson-part @:pane at=parts/pane/>` },
    });
    const a = core(map), registry = a.hostedRegistry(), authority = a.hostedPosition().authority;
    const catalog = registry.libraries.filter(e => !e.scope).map(e => ({
      name: e.name, ownership: e.name === "page" ? "shared" as const : "private" as const,
    }));
    const request = { libraries: ["page"] };
    const policy = make_locus_hosted_projection_policy(registry, authority, catalog, request, () => request);
    const grant = await normalize_locus_effective_projection(policy, request);
    const replica = open_test_projected_replica(capture_selected_authority_projection_snapshot(map, grant, true));
    const page = map.doc.must("page"), pane = page.q("pane")!, root = page.root();
    const label = a.readQuery("read/label");
    assert.equal(label?.scalar(), "same");
    try {
      for (const hidden of ["PRIVATE_VALUE", "PRIVATE_NEXT"]) {
        const old = observed ? acquire_projected_identity(map.data.must("source"), ["rows", 0]) : undefined;
        const previous = a.readQuery("read/row");
        const { commit, hosted } = publish_test_stage(map, w =>
          w.data.must("source").at(["rows", 0]).replace({ ...row, hidden }), true);
        assert.deepEqual(commit.operations.map(o => o.projected?.kind), ["replace"]);
        assert.equal(previous === a.readQuery("read/row"), hidden === row.hidden);
        assert.equal(label, a.readQuery("read/label"));
        assert.ok(pane.active);
        assert.deepEqual(page.root(), root);
        if (old) assert.equal(old.active, false);
        const event = project_test_transition(hosted, grant);
        assert.equal(event.kind, "progress");
        assert.deepEqual(Object.keys(event.progress).sort(), ["incarnationId", "logicalMapId", "prevRev", "registryDigest", "rev"]);
        assert.doesNotMatch(JSON.stringify(event), /PRIVATE|source|rows|quid/i);
        replica.advanceHostedProgress(event.progress);
        assert.equal(replica.clientProjection()?.revision, map.rev);
        assert.equal(replica.map!.rev, 0);
        assert.deepEqual(replica.map!.doc.must("page").root(), root);
      }
      assert.equal(map.rev, 2);
    } finally { replica.dispose(); }
  }
});

test("flat and scoped equal element edits reach both claimed and unclaimed receivers", () => {
  for (const scoped of [false, true]) for (const observed of [false, true]) {
    const map = scoped ? hsonLiveMap.create({
      parts: { parts: { aside: { document: Hson.document`<aside hson:part/>` } } },
      page: { document: Hson.document`<main <button/> <button/> <hson-part at=parts/aside/>/>` },
    }) : hsonLiveMap.create({ page: { document: "<main <button/> <button/>/>" } });
    const target = { kind: "path" as const, path: validate_document_path([0, 0, 1, 0, 0, 0]) };
    const path = (index: number) => ({ kind: "path" as const, path: [...target.path, index] });
    const page = map.doc.must("page"), before = page.root();
    const original = observed ? acquire_document_identity(page.document, path(0)) : undefined;
    const clients = [make_test_receiving_replica(map), make_test_receiving_replica(map)];
    try {
      const handle = acquire_document_identity(clients[1]!.map.doc.must("page").document, path(0));
      for (const kind of ["move", "replace"]) {
        const { commit, hosted } = publish_test_stage(map, w => {
          const content = w.doc.must("page").content;
          if (kind === "move") content.move(target, 0, 1);
          else content.replace(target, 1, { $_tag: "button", $_content: [] });
        }, true);
        assert.equal(commit.operations.length, 1);
        const wire = encode_authoritative_scoped_commit(hosted);
        assert.doesNotMatch(JSON.stringify(wire), /quid/i);
        for (const client of clients) {
          client.replay(wire);
          assert.equal(client.map.rev, kind === "move" ? 1 : 2);
          assert.deepEqual(client.map.doc.must("page").root(), before);
        }
        assert.deepEqual(handle.path(), kind === "move" ? path(1).path : undefined);
        if (original) assert.deepEqual(original.path(), handle.path());
      }
    } finally { clients.forEach(client => client.dispose()); }
  }
});

test("closed receivers distinguish unclaimed equal effects from complete same-path lineage", () => {
  const map = hsonLiveMap.create({ page: { document: "<main <button/> <button/>/>" } });
  const root = map.doc.must("page").root();
  const before = acceptPackedDocument({ term: packTerm(root, undefined, undefined), subjects: [] }, undefined);
  const target = { kind: "path", path: validate_document_path([0, 0, 1, 0, 0]) };
  const path = validate_document_path([...target.path, 0]);
  const carrier = resolve_document_path(root, "document", path);
  const replace = { domain: "graph", op: "replace-content", target, index: 0, replacement: carrier };
  const move = { domain: "graph", op: "move-content", target: { kind: "path", path }, from: 0, to: 1 };
  const pair = (i: number, j = i) => ({ source: [i], destination: [j] });
  for (const [op, effective] of [
    [move, true], [{ ...move, to: 0 }, false], [replace, true],
    [{ ...replace, lineage: [pair(0)] }, true],
    [{ ...replace, lineage: [pair(0), pair(1)] }, false],
    [{ ...replace, lineage: [pair(0, 1), pair(1, 0)] }, true],
  ] as const) {
    const packed = packOperation(op, undefined);
    const plain = preparePackedDocument(before, [["p", packed]]);
    assert.equal(plain.changed, effective);
    assert.equal(plain.steps.length, Number(effective));
    const flat = () => preparePackedDocument(before, [["f", [packed]]]);
    if (effective) assert.equal(flat().steps.length, 1);
    else assert.throws(flat, /unaccepted flat no-op/);
  }
  const invalid = packOperation({ ...replace, lineage: [pair(0), pair(1, 0)] }, undefined);
  assert.throws(() => preparePackedDocument(before, [["p", packOperation(move, undefined)], ["p", invalid]]));
  assert.deepEqual(before.root, root);
  assert.equal(before.ids.size, 0);
});

test("whole-root replay and an equal gap cut retire projected claims while preserving independent visitor Data", async () => {
  for (const kind of ["root", "gap"] as const) {
    const item = {label: "same"}, value = {rows: [item]};
    const host = hsonLiveMap.create({ remote: {json: value} }), a = core(host);
    const request = {libraries: ["remote"]};
    const policy = make_locus_hosted_projection_policy(a.hostedRegistry(), a.hostedPosition().authority,
      [{name: "remote", ownership: "shared"}], request, () => request);
    const grant = await normalize_locus_effective_projection(policy, request);
    const cut = () => capture_selected_authority_projection_snapshot(host, grant, true);
    const initial = cut();
    const locals = local_initializers({scratch: {json: {draft: {text: ""}}}});
    const replicas = [open_test_projected_replica(initial, locals), open_test_projected_replica(initial, locals)];
    try {
      const visitors = replicas.map((replica, index) => {
        const map = replica.map!, aggregate = core(map), remote = map.data.must("remote"), scratch = map.data.must("scratch");
        const local = acquire_projected_identity(scratch, ["draft"]);
        scratch.at(["draft", "text"]).set("visitor-" + index);
        const claim = acquire_projected_identity(remote, ["rows", 0]);
        return {replica, map, aggregate, claim, local, remote};
      });
      const {hosted} = publish_test_stage(host, stage => {
        const remote = stage.data.must("remote");
        if (kind === "root") remote.at([]).replace(value);
        else remote.at(["rows", 0]).replace(item);
      }, true);
      const transfer = project_test_transition(hosted, grant);
      assert.equal(transfer.kind, "commit");
      const envelope = {...grant.authority, registryDigest: transfer.commit.registryDigest};
      const commit = decode_locus_live_projected_envelope_internal(JSON.parse(JSON.stringify({
        format: LOCUS_LIVE_PROJECTED_WIRE_FORMAT, ...envelope, commit: transfer.commit,
      })), envelope);
      for (const [index, visitor] of visitors.entries()) {
        const {replica, aggregate, claim, local, remote} = visitor;
        const useCut = kind === "gap" && index === 1;
        assert.throws(() => useCut
          ? restore_test_projected_cut(replica, {...cut(), projectionDigest: "0".repeat(64)})
          : replica.replayHosted(commit, 1));
        assert.equal(replica.clientProjection()!.revision, 0);
        assert.equal(claim.active, true);
        assert.equal(local.active, true);
        const binding = aggregate.libraryBindings().find(({name}) => name === "scratch")!;
        const prepared = aggregate.prepare([{target: aggregate.target(binding.identity, ["draft", "text"]), kind: "set", value: "stale"}]);
        if (useCut) restore_test_projected_cut(replica, cut());
        else replica.replayHosted(commit, 0);
        assert.throws(() => aggregate.accept(prepared), /stale|changed/i);
        assert.equal(replica.clientProjection()!.revision, 1);
        assert.equal(claim.active, false);
        assert.equal(local.active, true);
        assert.deepEqual(local.snap(), {text: "visitor-" + index});
        const current = acquire_projected_identity(remote, ["rows", 0]);
        restore_test_projected_cut(replica, cut());
        assert.equal(current.active, true, "an equivalent same-position cut leaves the flat claim live");
        assert.equal(claim.active, false);
      }
    } finally { replicas.forEach(replica => replica.dispose()); }
  }
});
