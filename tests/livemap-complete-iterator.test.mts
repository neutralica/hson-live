import { browserLocalPlan } from "../src/internal/browser-local-plan.js";
import type { EventPlacements } from "../src/api/locus/closed/closed-publication.types.js";
import { compileBrowserQueries, reviewIteratorQuery } from "../src/api/locus/closed/compile-browser-queries.js";
import { matchBrowserInformation } from "../src/api/livemap/closed/browser-local-binding.js";
import { matchesBrowserQueryFallback } from "../src/api/continuation/closed/browser-query-results.js";
import { provisionBrowserLocal } from "../src/api/continuation/closed/browser-local.js";
import { digest as closedDigest, position as closedBinding } from "../src/api/livemap/closed/interchange.js";
import assert from "node:assert/strict";
import type { JsonValue } from "../src/core/types.ts";
import { openCanonical } from "../src/api/livemap/closed/canonical-receiver.js";
import { decodeCompatibilityValue } from "../src/api/continuation/closed/compatibility-decoder.js";
import { publishClosedCut, publishClosedTransition } from "../src/api/locus/closed/authority-publication.js";
import type { AuthorityEventProjection } from "../src/api/interactions/interactions.projection.js";
import { descriptor_array, descriptor_id } from "../src/api/interactions/interactions.descriptor.js";
import { local_initializers } from "./helpers/client-projection.mts";
import { projected_registry_digest } from "../src/api/locus/locus.live-projection.ts";
import { test } from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import { install_fake_document } from "./helpers/fake-document.mts";
import { make_livemap_staged_writer } from "../src/api/livemap/livemap.staged.ts";
import { Hson, hsonLiveMap, hsonLiveTree } from "../src/index.ts";
import { canonical_hson_graph_equal } from "../src/core/canonical-hson-equal.ts";
import { compare_document_paths } from "../src/api/livemap/livemap.document.path.ts";
import { internal_livemap_aggregate_authority as authority } from "../src/api/livemap/livemap.internal.ts";
import { iteratorPublication } from "../src/api/livemap/livemap.iterator-publication.ts";
import { decode_hosted_root } from "../src/api/livemap/livemap.hosted.ts";
import { cut_locus_libraries_internal } from "../src/api/livemap/livemap.libraries.ts";
import { read_iterator_registration_review } from "../src/api/livemap/livemap.iterator-review.ts";
import { make_locus_hosted_projection_policy, normalize_locus_effective_projection } from "../src/api/locus/locus.projection.ts";
import { capture_selected_authority_projection_snapshot } from "../src/api/locus/locus.authority-projection-snapshot.ts";
import { publish_test_stage, open_test_projected_replica, project_test_transition } from "./helpers/authority-current.mts";
import { LOCUS_LIVE_PROJECTED_WIRE_FORMAT, decode_locus_live_projected_envelope_internal,
  prepare_locus_live_representation, project_prepared_locus_live_transition } from "../src/api/locus/locus.live-projection.ts";
import { acquire_projected_identity } from "./helpers/livemap-identity-internal.mts";
import { interaction_descriptors_from_root } from "../src/internal/interaction-partitions.ts";
import { ordered_projected_array } from "../src/core/ordered-projected-value.js";
import { projected_value_from_hson_node } from "../src/core/projected-value-graph.ts";
import { ordered_projected_value_at } from "../src/core/ordered-projected-value-mutation.ts";
import type { LiveMap, LiveMapStagedWriter } from "../src/types/livemap.types.ts";

const row = { label: "same", private: "WITHHELD" };

function fixture(initial: JsonValue = [row, row, row], iterator = '<article for:item=^{rows} <input/> <span "^{item.label}"/>/>',
  prefix = '<p "Before"/>', suffix = '<p "After"/>', styled = false) {
  return hsonLiveMap.create({
    source: { json: { rows: initial } },
    parts: { parts: { view: {
      document: '<hson:part:main data:rows=?{source «rows»} '+prefix+' '+iterator+' '+suffix+'/>',
      ...(styled && { css: { "& article": { color: "navy" } } }),
    } } },
    page: { document: '<hson-part @:view lib:at=parts/view/>' },
  });
}

type Aggregate = ReturnType<typeof authority>;
function rows(a: Aggregate) {
  const id = a.libraryBindings().find(binding => binding.name === "page")!.identity;
  const scopes = a.documentScopes(id)!;
  const overlay = a.documentOverlay(id)!;
  return scopes.occurrences.filter(s => s.parent !== null).map(s => ({
    lifetime: s.lifetime, path: overlay.pathForQuid(s.rootQuid)!,
  })).sort((a,b) => a.path.at(-1)!-b.path.at(-1)!);
}

async function recipients(map: LiveMap, grants = [["page","source"],["page"]]) {
  const a = authority(map), registry = a.hostedRegistry(), fence = a.hostedPosition().authority;
  return Promise.all(grants.map(async libraries => {
    const requested = { libraries };
    const policy = make_locus_hosted_projection_policy(registry, fence, registry.libraries.filter(entry => !entry.scope)
      .map(entry => ({ name: entry.name, ownership: "shared" as const })), requested, () => requested);
    const grant = await normalize_locus_effective_projection(policy, requested);
    const r = open_test_projected_replica(capture_selected_authority_projection_snapshot(map, grant, true));
    return { grant, r, receive(commit: ReturnType<typeof publish_test_stage>["hosted"]) {
      const outbound = project_test_transition(commit, grant);
      if (outbound.kind === "progress") r.advanceHostedProgress(outbound.progress);
      else {
        const env = { format: LOCUS_LIVE_PROJECTED_WIRE_FORMAT, ...grant.authority,
          registryDigest: outbound.commit.registryDigest, commit: outbound.commit };
        r.replayHosted(decode_locus_live_projected_envelope_internal(JSON.parse(JSON.stringify(env)), {
          ...grant.authority, registryDigest: outbound.commit.registryDigest,
        }), commit.prevRev);
      }
      assert.equal(r.clientProjection()?.revision, commit.rev);
      if (libraries.includes("page")) {
        assert.ok(canonical_hson_graph_equal(r.map!.doc.must("page").root(), map.doc.must("page").root()));
      }
      return outbound;
    }};
  }));
}

test("equal move and equal replacement follow accepted Data lineage, with or without a claim", async () => {
  for (const observed of [false,true]) {
    const map = fixture(), a = authority(map), page = map.doc.must("page"), owner = page.q("view")!;
    const [both, only] = await recipients(map);
    const [oldBoth, oldOnly, initial] = [rows(authority(both!.r.map!)), rows(authority(only!.r.map!)), rows(a)];
    const claim = observed ? acquire_projected_identity(map.data.must("source"), ["rows",0]) : undefined;
    try {
      assert.ok(owner.active);
      assert.equal(initial.length,3);
      const move = publish_test_stage(map,w=> w.data.must("source").at(["rows"]).asArray().array.move(0,2),true);
      assert.deepEqual(rows(a).map(r=>r.lifetime), [initial[1]!.lifetime,initial[2]!.lifetime,initial[0]!.lifetime]);
      assert.deepEqual(move.commit.operations.map(o=>"op" in o.operation ? o.operation.op : o.operation.kind), ["move","move-content"]);
      assert.equal(both!.receive(move.hosted).kind,"commit");
      const hidden = only!.receive(move.hosted);
      assert.equal(hidden.kind,"progress");
      assert.doesNotMatch(JSON.stringify(hidden),/WITHHELD|source|rows|move-content/i);
      assert.deepEqual(rows(authority(both!.r.map!)).map(r=>r.lifetime),[oldBoth[1]!.lifetime,oldBoth[2]!.lifetime,oldBoth[0]!.lifetime]);
      assert.deepEqual(rows(authority(only!.r.map!)).map(r=>r.lifetime),oldOnly.map(r=>r.lifetime));
      const replacement = publish_test_stage(map,w=> {
        const data=w.data.must("source");
        data.at(["rows",2]).replace(row);
        data.at(["rows"]).asArray().array.move(2,0);
      },true);
      assert.ok(owner.active);
      if (claim) assert.equal(claim.active,false);
      const final = rows(a);
      assert.ok(!initial.some(r=>r.lifetime===final[0]!.lifetime));
      assert.deepEqual(final.slice(1).map(r=>r.lifetime),initial.slice(1).map(r=>r.lifetime));
      assert.equal(both!.receive(replacement.hosted).kind,"commit");
      assert.equal(only!.receive(replacement.hosted).kind,"progress");
      const visible = publish_test_stage(map,w=>w.data.must("source").at(["rows",1,"label"]).set("visible"),true);
      assert.deepEqual(rows(a).map(r=>r.lifetime),final.map(r=>r.lifetime));
      assert.equal(both!.receive(visible.hosted).kind,"commit");
      const pageOnly = only!.receive(visible.hosted);
      assert.equal(pageOnly.kind,"commit");
      assert.doesNotMatch(JSON.stringify(pageOnly),/WITHHELD|source|rows|move-content/i);
      assert.ok(owner.active);
    } finally { both!.r.dispose(); only!.r.dispose(); }
  }
});

test("hosted iterators with fixed owner CSS keep the source-grant boundary through live replay and cuts", async () => {
  const map = fixture(undefined, undefined, "", "", true), a = authority(map);
  const [full, restricted, sourceOnly] = await recipients(map, [["page", "source"], ["page"], ["source"]]);
  const owner = map.doc.must("page").q("view")!;
  const css = map.doc.must("page").css.snapshot(), first = rows(a);
  const fullRows = rows(authority(full!.r.map!)), restrictedRows = rows(authority(restricted!.r.map!));
  const ordinary = { document: "page", eventActions: undefined, onLocalActionOmitted: undefined, onEventOmitted: undefined };
  const digest = projected_registry_digest(restricted!.grant);
  const id = "iterator-css", cut = publishClosedCut(a, restricted!.grant, ordinary, digest, id, 0);
  const closed = openCanonical(cut.cut, cut.grant, cut.opening);
  const system = a.systemRoot(a.interactionSystem());
  let position = cut;
  try {
    for (const turn of ["move", "replace", "compound", "remove"]) {
      const { hosted } = publish_test_stage(map, w => {
        const source = w.data.must("source"), array = source.at(["rows"]).asArray().array;
        if (turn === "move") array.move(0, 2);
        if (turn === "replace") source.at(["rows", 2]).replace(row);
        if (turn === "compound") {
          array.move(2, 0);
          array.splice(1, 0, row);
          source.at(["rows", 0, "label"]).set("visible");
        }
        if (turn === "remove") array.splice(1, 1);
      }, true);
      assert.ok(iteratorPublication.has(hosted));
      if (turn === "compound") {
        const output = project_test_transition(hosted, full!.grant);
        assert.equal(output.kind, "commit");
        assert.ok(output.commit.operations.filter(op => "effect" in op).length > 1);
        const env = { format: LOCUS_LIVE_PROJECTED_WIRE_FORMAT, ...full!.grant.authority,
          registryDigest: output.commit.registryDigest, commit: {
            ...output.commit, operations: output.commit.operations.map((op, index, all) =>
              index === all.length - 1 && "effect" in op ? { ...op, effect: { ...op.effect, after: "0".repeat(64) } } : op),
          } };
        const replica = authority(full!.r.map!);
        const binding = replica.libraryBindings().find(entry => entry.name === "page")!.identity;
        const before = replica.root(binding);
        assert.throws(() => full!.r.replayHosted(decode_locus_live_projected_envelope_internal(env, {
          ...full!.grant.authority, registryDigest: output.commit.registryDigest,
        }), hosted.prevRev));
        assert.equal(full!.r.clientProjection()?.revision, hosted.prevRev);
        assert.equal(replica.root(binding), before);
      }
      assert.equal(full!.receive(hosted).kind, "commit");
      assert.doesNotMatch(JSON.stringify(sourceOnly!.receive(hosted)), /move-content|navy|descriptors/);
      const hidden = restricted!.receive(hosted);
      assert.equal(hidden.kind, turn === "move" || turn === "replace" ? "progress" : "commit");
      assert.doesNotMatch(JSON.stringify(hidden), /WITHHELD|source|move-content/);
      const { frame, next } = publishClosedTransition({ aggregate: a, effective: restricted!.grant, ordinary, registryDigest: digest,
        id, sequence: 0, prior: position, commit: hosted, beforeSystem: system, afterSystem: system });
      assert.equal(JSON.parse(frame)[0], hidden.kind === "progress" ? 2 : 1);
      assert.equal(closed.prepare(frame).install().successor.revision, hosted.rev);
      position = { ...next, cut: cut.cut };
      assert.ok(owner.active);
      assert.equal(map.doc.must("page").css.snapshot(), css);
      assert.match(full!.r.map!.doc.must("page").css.snapshot(), /navy/);
      assert.match(restricted!.r.map!.doc.must("page").css.snapshot(), /navy/);
      if (turn === "move") {
        assert.deepEqual(rows(a).map(entry => entry.lifetime), [first[1]!.lifetime, first[2]!.lifetime, first[0]!.lifetime]);
        assert.deepEqual(rows(authority(full!.r.map!)).map(entry => entry.lifetime),
          [fullRows[1]!.lifetime, fullRows[2]!.lifetime, fullRows[0]!.lifetime]);
      }
      if (hidden.kind === "progress") assert.deepEqual(rows(authority(restricted!.r.map!)), restrictedRows);
    }
    const fresh = publishClosedCut(a, restricted!.grant, ordinary, digest, id, 0);
    assert.equal(fresh.seal, position.seal);
  } finally {
    closed.withdraw();
    full!.r.dispose();
    restricted!.r.dispose();
    sourceOnly!.r.dispose();
  }
});

test("empty carriers, reinsertion and equal splice retain the owner", () => {
  const map=fixture([row,row], undefined, "", ""), a=authority(map), page=map.doc.must("page");
  const owner=page.q("view")!;
  const old=rows(a);
  for (const [remove, insert, count] of [[2,0,0],[0,2,2],[2,2,2]] as const) {
    const pre=rows(a);
    const {commit,hosted}=publish_test_stage(map,w=>w.data.must("source").at(["rows"]).asArray().array.splice(0,remove,
      ...Array.from({length:insert},()=>row)),true);
    assert.ok(iteratorPublication.has(hosted));
    assert.equal(commit.operations.length,2);
    assert.equal(rows(a).length,count);
    assert.ok(rows(a).every(r=>old.concat(pre).every(previous=>previous.lifetime!==r.lifetime)));
    assert.ok(owner.active);
  }
});

test("object rename follows the member through key-dependent text and an interior write", async () => {
  const map = fixture({ a: row, b: row, c: row }, '<article per:key:item=^{rows} <input/> <span "^{key} ^{item.label}"/>/>',
    undefined, undefined, true);
  const a = authority(map), before = rows(a), owner = map.doc.must("page").q("view")!;
  const [both, only] = await recipients(map);
  try {
    const { hosted, commit } = publish_test_stage(map, w => {
      const source = w.data.must("source");
      source.at(["rows"]).asObject().object.renameKey("b", "new");
      source.at(["rows", "new", "label"]).set("changed");
    }, true);
    assert.deepEqual(rows(a).map(row => row.lifetime), before.map(row => row.lifetime));
    assert.match(map.doc.must("page").hson(), /new changed/);
    assert.deepEqual(commit.operations.map(o => "op" in o.operation ? o.operation.op : o.operation.kind),
      ["rename", "set", "replace-content"]);
    assert.equal(both!.receive(hosted).kind,"commit");
    assert.equal(only!.receive(hosted).kind,"commit");
    assert.ok(owner.active);
  } finally { both!.r.dispose(); only!.r.dispose(); }
});

test("a failed later command or stale preparation cannot install correspondence", () => {
  const map = fixture(), a = authority(map), before = rows(a), source = map.data.must("source");
  const key = a.libraryBindings().find(b => b.name === "source")!.identity;
  const effect = { target: a.target(key, ["rows"]), kind: "move" as const, from: 0, to: 2 };
  const planned = a.prepare([effect]);
  assert.throws(() => a.prepare([effect, { target: a.target(key, ["missing"]), kind: "delete" }]));
  assert.deepEqual(rows(a),before);
  assert.equal(map.rev,0);
  const claim = acquire_projected_identity(source, ["rows",0]);
  assert.throws(() => a.accept(planned), { code: "LIVEMAP_TRANSITION_STALE" });
  assert.deepEqual(rows(a),before);
  assert.equal(map.rev,0);
  assert.equal(a.commit([effect]).rev,1);
  assert.deepEqual(claim.path(),["rows",2]);
  const saved = map.capture();
  map.restore(saved);
  assert.equal(claim.active,false);
  assert.ok(rows(a).every(r=>before.every(previous=>r.lifetime!==previous.lifetime)));
  const fresh = rows(a);
  a.commit([effect]);
  assert.deepEqual(rows(a).map(row=>row.lifetime), [fresh[1]!.lifetime,fresh[2]!.lifetime,fresh[0]!.lifetime]);
});

test("a resource-bearing object row renews only its changed capture after rename", () => {
  const map = hsonLiveMap.create({
    source: { json: { rows: { a: row, b: row } } },
    parts: { parts: { view: {
      document: '<hson:part:main data:rows=?{source «rows»} <article per:key:item=^{rows} <button event:item event:key/>/>/>',
      events: { item: "<hson:event on:click once {local:TAKE()}>", key: "<hson:event on:click str:argument_key=^{key} {local:TAKE(<'key' ^{argument_key}>)}>" },
      css: { color: "navy" },
    } } },
    page: { document: '<hson-part @:view lib:at=parts/view/>' },
  });
  const a = authority(map), source = map.data.must("source"), before = rows(a);
  const system = () => a.systemRoot(a.interactionSystem());
  const ids = () => interaction_descriptors_from_root(projected_value_from_hson_node(system()))
    .map(descriptor => ordered_projected_value_at(descriptor, ["id"]));
  const initial = system(), original = ids();
  const key = a.libraryBindings().find(b => b.name === "source")!.identity;
  const rename = { target: a.target(key, ["rows"]), kind: "collection" as const,
    command: { collection: "object" as const, method: "renameKey" as const, args: ["a", "other"] } };
  const pending = a.prepare([rename]);
  assert.throws(() => a.prepare([rename, { target: a.target(key, ["missing"]), kind: "delete" }]));
  assert.equal(system(), initial);
  const claim = acquire_projected_identity(source, ["rows", "b"]);
  assert.throws(() => a.accept(pending), { code: "LIVEMAP_TRANSITION_STALE" });
  assert.equal(system(), initial);
  assert.deepEqual(rows(a), before);
  assert.equal(map.rev, 0);
  a.commit([rename]);
  assert.deepEqual(rows(a), before);
  assert.equal(claim.active, true);
  assert.equal(ids()[0], original[0]);
  assert.notEqual(ids()[1], original[1]);
  assert.deepEqual(ids().slice(2), original.slice(2));
  assert.match(map.doc.must("page").css.snapshot(), /navy/);
});

test("page and interactions without source see no row registration change on a private equal move", async () => {
  const map = hsonLiveMap.create({
    source: { json: { rows: [row, row, row] } },
    parts: { parts: { view: {
      document: '<hson:part:main data:rows=?{source «rows»} <article for:item=^{rows} <button event:take/> <span "^{item.label}"/>/>/>',
      events: { take: "<hson:event on:click once {host:TAKE()}>" },
    } } },
    page: { document: '<hson-part lib:at=parts/view/>' },
  });
  const a = authority(map), registry = a.hostedRegistry(), fence = a.hostedPosition().authority;
  const requested = { libraries: ["page"], systemFeatures: ["interactions" as const] };
  const policy = make_locus_hosted_projection_policy(registry, fence, registry.libraries.filter(entry => !entry.scope)
    .map(entry => ({ name: entry.name, ownership: entry.name === "page" ? "shared" as const : "private" as const })), requested, () => requested);
  const effective = await normalize_locus_effective_projection(policy, requested);
  const ordinary = { document: "page", eventActions: undefined, onLocalActionOmitted: undefined, onEventOmitted: undefined };
  const digest = projected_registry_digest(effective), system = () => a.systemRoot(a.interactionSystem());
  const id = "iterator-events";
  const cut = publishClosedCut(a, effective, ordinary, digest, id, 0);
  const receiver = openCanonical(cut.cut, cut.grant, cut.opening);
  let position = cut;
  const page = a.libraryBindings().find(binding => binding.name === "page")!.identity;
  for (const visible of [false, true, false]) {
    const beforeSystem = system(), before = a.root(page);
    const { hosted } = publish_test_stage(map, w => {
      const source = w.data.must("source");
      if (visible) source.at(["rows", 0, "label"]).set("visible");
      else source.at(["rows"]).asArray().array.move(1, 2);
    }, true);
    assert.equal(iteratorPublication.has(hosted), false);
    const steps = hosted.operations.flatMap(entry => entry.library === "page"
      && "op" in entry.operation && entry.operation.op === "replace-content"
      ? [{ operation: entry.operation, before, after: a.root(page) }] : []);
    assert.equal(steps.length, visible ? 1 : 0);
    const { frame, next } = publishClosedTransition({ aggregate: a, effective, ordinary, registryDigest: digest,
      id, sequence: 0, prior: position, commit: hosted, beforeSystem, afterSystem: system(), graphSteps: new Map([[page, steps]]) });
    assert.equal(JSON.parse(frame)[0], visible ? 1 : 2);
    assert.equal(receiver.prepare(frame).install().successor.revision, map.rev);
    assert.doesNotMatch(frame, /WITHHELD|move-content/i);
    position = { ...next, cut: cut.cut };
  }
  receiver.withdraw();
});

test("filtered captures cannot force renewal through direct, nested, optional or dynamic placement", async t => {
  const placements = ["direct", "nested", "optional", "dynamic"] as const;
  for (const placement of placements) await t.test(placement, () => filtered_capture_placement(placement));
});

async function filtered_capture_placement(placement: "direct" | "nested" | "optional" | "dynamic") {
  const member = (hidden: string) => ({ label: "same", hidden, shown: "before" });
  const optional = placement === "optional" ? " part:optional" : "";
  const row = `<article for:item=^{rows} <button${optional} event:take event:shown event:hidden/> <span "^{item.label}"/>/>`;
  const nested = '<hson-part @:body lib:at=parts/rows :rows:data=^{rows}/>';
  const body = placement === "direct" ? row : placement === "nested" ? nested : placement === "optional"
    ? '<aside part:optional "?{source «omitted»}"/> ' + nested
    : '<hson-part @:body lib:at=^{kind} :rows:data=^{rows}/>';
  const events = {
    take: "<hson:event on:click once {host:TAKE()} ok {local:REACT(<'secret' ^{item.hidden}>)}>",
    shown: "<hson:event on:click str:argument_shown=^{item.shown} debounce=40 {host:SHOW(<'shown' ^{argument_shown}>)}>",
    hidden: "<hson:event on:click str:argument_secret=^{item.hidden} {local:HIDDEN(<'secret' ^{argument_secret}>)}>",
  };
  const map = hsonLiveMap.create({
    source: { json: { rows: [member("PRIVATE_A"), member("PRIVATE_B"), member("PRIVATE_C")], noise: 0, footer: "static", kind: "rows" } },
    parts: { parts: {
      summary: { document: '<hson:part:footer "?{source «footer»}"/>' },
      view: { document: `<hson:part:main data:rows=?{source «rows»} ${placement === "dynamic" ? 'str:kind=?{source «kind»}' : ""} ${body}/>`,
        ...(placement === "direct" ? { events } : {}) },
      rows: { document: `<hson:part:div data:rows=%{rows} ${row}/>`, events },
    } },
    page: { document: '<section <hson-part lib:at=parts/summary/> <hson-part @:view lib:at=parts/view/>/>' },
  });
  const a = authority(map), registry = a.hostedRegistry(), fence = a.hostedPosition().authority;
  const page = a.libraryBindings().find(binding => binding.name === "page")!.identity;
  const system = () => a.systemRoot(a.interactionSystem());
  const list = (root: ReturnType<typeof system>) => descriptor_array(
    interaction_descriptors_from_root(projected_value_from_hson_node(root)));
  const originalIds = list(system()).map(descriptor_id);
  const stock = { document: "page", eventActions: undefined, onLocalActionOmitted: undefined, onEventOmitted: undefined };
  const partial = { ...stock, eventActions: ["TAKE"] };
  async function grant(libraries: string[], events: boolean) {
    const request = { libraries, systemFeatures: events ? ["interactions" as const] : [] };
    const policy = make_locus_hosted_projection_policy(registry, fence, registry.libraries.filter(entry => !entry.scope)
      .map(({ name }) => ({ name, ownership: "shared" })), request, () => request);
    return normalize_locus_effective_projection(policy, request);
  }
  const docOnly = await grant(["page"], false), withEvents = await grant(["page"], true),
    full = await grant(["page", "source"], true);
  const openGeneral = (effective: typeof withEvents, route?: AuthorityEventProjection, draft?: string) => {
    const cut = () => capture_selected_authority_projection_snapshot(map, effective, true, route);
    const r = open_test_projected_replica(cut(), draft === undefined ? []
      : local_initializers({ scratch: { json: { draft } } }));
    const view = authority(r.map!);
    const projectedEvents = () => list(view.systemRoot(view.interactionSystem()));
    return { effective, route, cut, r, view, projectedEvents, initial: projectedEvents() };
  };
  const clients = [
    openGeneral(docOnly), openGeneral(withEvents, partial),
    openGeneral(withEvents, stock, "draftA"), openGeneral(withEvents, stock, "draftB"),
    openGeneral(full),
  ];
  const closed = (["compact", "exact"] as const).map(profile => {
    const id = "filtered-" + profile, digest = projected_registry_digest(withEvents);
    const cut = () => publishClosedCut(a, withEvents, stock, digest, id, 0, undefined, profile);
    const opening = cut();
    return { id, digest, cut, position: opening, receiver: openCanonical(opening.cut, opening.grant, opening.opening,
      undefined, undefined, { profile, decodeValue: profile === "exact" ? decodeCompatibilityValue : undefined }) };
  });
  const writes: readonly ((writer: LiveMapStagedWriter<LiveMap, void>) => void)[] = [
    w => w.data.must("source").at(["noise"]).set(1),
    w => w.data.must("source").at(["rows", 0, "hidden"]).set("PRIVATE_D"),
    w => w.data.must("source").at(["rows"]).asArray().array.move(0, 2),
    w => w.data.must("source").at(["rows", 0]).replace(member("PRIVATE_B")),
    w => w.data.must("source").at(["rows", 0, "shown"]).set("after"),
    w => {
      w.doc.must("page").at([1, 0]).asElement().attrs.set("title", "changed");
      w.data.must("source").at(["rows"]).asArray().array.move(1, 2);
    },
    w => w.data.must("source").at(["rows", 1, "label"]).set("visible"),
  ];
  try {
    for (const [index, update] of writes.entries()) {
      const beforeSystem = system(), before = a.root(page);
      const { hosted } = publish_test_stage(map, update, true);
      const after = a.root(page), expectedGraph = index >= 5;
      assert.equal(iteratorPublication.has(hosted), false);
      assert.equal(before !== after, expectedGraph);
      if (index < 6) assert.deepEqual(list(system()).map(descriptor_id), originalIds);
      const steps = hosted.operations.flatMap(({ library, operation }) => library === "page"
        && "op" in operation && (operation.op === "replace-content" || operation.op === "set-attr") ? [{ operation, before, after }] : []);
      assert.equal(steps.length, expectedGraph ? 1 : 0);
      if (index === 5) assert.equal(steps[0]?.operation.op, "set-attr");

      const representation = prepare_locus_live_representation(hosted);
      for (const [clientIndex, c] of clients.entries()) {
        const outbound = project_prepared_locus_live_transition(hosted, representation, c.effective, beforeSystem, system(), c.route);
        const expectedCommit = clientIndex === 4 || expectedGraph || (index === 4 && (clientIndex === 2 || clientIndex === 3));
        assert.equal(outbound.kind, expectedCommit ? "commit" : "progress");
        if (clientIndex < 4) assert.doesNotMatch(JSON.stringify(outbound), /PRIVATE_|HIDDEN|REACT|move-content/);
        if (outbound.kind === "progress") {
          if (index < 4) {
            const control = project_prepared_locus_live_transition(hosted, representation, c.effective, beforeSystem, beforeSystem, c.route);
            assert.equal(JSON.stringify(outbound), JSON.stringify(control));
          }
          c.r.advanceHostedProgress(outbound.progress);
        } else {
          const expected = { ...c.effective.authority, registryDigest: projected_registry_digest(c.effective) };
          const wire = { format: LOCUS_LIVE_PROJECTED_WIRE_FORMAT, ...expected, commit: outbound.commit };
          c.r.replayHosted(decode_locus_live_projected_envelope_internal(JSON.parse(JSON.stringify(wire)), expected), hosted.prevRev);
        }
        assert.equal(c.r.clientProjection()?.revision, hosted.rev);
        assert.ok(canonical_hson_graph_equal(c.r.map!.doc.must("page").root(), after));
        const fresh = open_test_projected_replica(c.cut());
        try {
          const f = authority(fresh.map!);
          assert.deepEqual(c.projectedEvents(), list(f.systemRoot(f.interactionSystem())));
        } finally { fresh.dispose(); }
        if (index < 4 && clientIndex < 4) assert.deepEqual(c.projectedEvents(), c.initial);
      }
      assert.match(clients[2]!.r.map!.data.must("scratch").hson(), /draftA/);
      assert.match(clients[3]!.r.map!.data.must("scratch").hson(), /draftB/);

      for (const c of closed) {
        const { frame, next } = publishClosedTransition({ aggregate: a, effective: withEvents, ordinary: stock, registryDigest: c.digest,
          id: c.id, sequence: 0, prior: c.position, commit: hosted, beforeSystem, afterSystem: system(), graphSteps: new Map([[page, steps]]) });
        const packet = JSON.parse(frame);
        assert.equal(packet[0], index < 4 ? 2 : 1);
        if (index < 4) {
          const control = publishClosedTransition({ aggregate: a, effective: withEvents, ordinary: stock, registryDigest: c.digest,
            id: c.id, sequence: 0, prior: c.position, commit: hosted, beforeSystem, afterSystem: beforeSystem, graphSteps: new Map([[page, steps]]) });
          assert.equal(frame, control.frame);
          assert.equal(packet[3], c.position.seal);
        }
        if (index === 4) {
          assert.deepEqual(packet[4], []);
          assert.equal(packet[5].length, 1);
          const corrupt = [...packet];
          corrupt[6] = c.position.seal;
          const installed = c.receiver.read();
          assert.throws(() => c.receiver.prepare(JSON.stringify(corrupt)), /wrong combined successor/);
          assert.equal(c.receiver.read(), installed);
        }
        if (index === 5) {
          assert.equal(packet[4].length, 1);
          assert.deepEqual(packet[5], []);
        }
        assert.doesNotMatch(frame, /PRIVATE_|HIDDEN|REACT|move-content/);
        const receipt = c.receiver.prepare(frame).install();
        assert.equal(receipt.successor.revision, hosted.rev);
        assert.equal(receipt.successor.seal, c.cut().seal);
        c.position = { ...next, cut: c.position.cut };
      }
    }
  } finally {
    for (const c of clients) c.r.dispose();
    for (const c of closed) c.receiver.withdraw();
  }
}

test("an optional site substitution retires its binding independently of filtered capture equality", async () => {
  for (const capture of ["before", "after"]) {
    const map = hsonLiveMap.create({
      source: { json: { a: { capture: "before" }, b: {} } },
      parts: { parts: {
        view: { document: `<hson:part:main data:a=?{source «a»} data:b=?{source «b»}
          <hson-part lib:at=parts/optional :present:data=^{a}/>
          <hson-part lib:at=parts/optional :present:data=^{b}/>
        />` },
        optional: { document: '<hson:part:button part:optional data:present=%{present} event:show "Equal"/>',
          events: { show: "<hson:event on:click str:argument_value=^{present.capture?} {host:SHOW(<'value' ^{argument_value?}>)}>" } },
      } },
      page: { document: '<hson-part lib:at=parts/view/>' },
    });
    const a = authority(map);
    const events = () => descriptor_array(interaction_descriptors_from_root(projected_value_from_hson_node(a.systemRoot(a.interactionSystem()))));
    assert.equal(events().length, 1);
    const [before] = events().map(descriptor_id);
    const rendered = map.doc.must("page").hson();
    const [reader] = await recipients(map, [["page"]]);
    try {
      const { commit, hosted } = publish_test_stage(map, w => {
        w.data.must("source").at(["a", "capture"]).delete();
        w.data.must("source").at(["b"]).replace({ capture });
      }, true);
      assert.equal(map.doc.must("page").hson(), rendered);
      assert.equal(events().length, 1);
      assert.notEqual(descriptor_id(events()[0]!), before);
      assert.deepEqual(commit.operations.flatMap(({ operation }) => "op" in operation ? [operation.op] : []), ["replace-content"]);
      const frame = reader!.receive(hosted);
      assert.equal(frame.kind, "commit");
      assert.equal(frame.commit.operations.length, 1);
      assert.doesNotMatch(JSON.stringify(frame), /capture|SHOW/);
    } finally { reader!.r.dispose(); }
  }
});

test("hosted placement of a visible edit is independent of the shape of filtered Data", async () => {
  const runs = [];
  for (const secret of [null, { hidden: "classified" }]) {
    const map = hsonLiveMap.create({
      source: { json: { secret, shown: "before", rows: [0] } },
      parts: { parts: {
        view: { document: `<hson:part:main data:secret=?{source «secret»} str:shown=?{source «shown»} data:rows=?{source «rows»}
          <hson-part @:body lib:at=parts/body :secret:data=^{secret} :shown:str=^{shown}/>
          <i for:row=^{rows}/>
        />` },
        body: { document: '<hson:part:div data:secret=%{secret} str:shown=%{shown} <p title=^{shown}/> <button event:local "Act"/>/>',
          events: { local: "<hson:event on:click data:argument_secret=^{secret} {local:PRIVATE(<'secret' ^{argument_secret}>)}>" } },
      } },
      page: { document: '<section <hson-part @:view lib:at=parts/view/>/>' },
    });
    const [reader] = await recipients(map, [["page"]]);
    try {
      const page = reader!.r.map!.doc.must("page");
      const handle = page.q("view")!.q("body")!;
      const before = page.hson();
      const { commit, hosted } = publish_test_stage(map, w => w.data.must("source").at(["shown"]).set("after"), true);
      const frame = reader!.receive(hosted);
      assert.equal(frame.kind, "commit");
      const operations = commit.operations.flatMap(({ operation }) => "op" in operation ? [operation.op] : []);
      assert.doesNotMatch(JSON.stringify(frame), /hidden|classified|PRIVATE|secret/);
      assert.match(page.hson(), /title="after"/);
      runs.push({ before, after: page.hson(), active: handle.active, operations });
    } finally { reader!.r.dispose(); }
  }
  assert.deepEqual(runs[0], runs[1]);
});

test("hosted text and progress are independent of filtered writes with fixed Document operands", async () => {
  const cases = [
    { document: false, event: true, text: true },
    { document: true, event: true, text: true },
    { document: true, event: false, text: true },
    { document: true, event: true, text: false },
    { document: true, event: true, text: true, optional: true },
  ];
  for (const example of cases) {
    const frames = [];
    for (const hidden of [undefined, "PRIVATE_AFTER", { nested: "PRIVATE_AFTER" }, false]) {
      const map = hsonLiveMap.create({
        source: { json: { secret: { hidden: "PRIVATE_BEFORE", label: "Public" }, shown: "Before", rows: [0], noise: 0, selection: 0 } },
        unrelated: { queries: { unused: Hson.query`<hson:query data:rows=?{source «rows»} num:ix=?{source «selection»}
          <pick for::i=^{rows} where={^{i} IS ^{ix}}>>` } },
        parts: { parts: {
          view: { document: `<hson:part:main data:arg=?{source «secret»} data:rows=?{source «rows»}
            <hson-part @:target lib:at=parts/target :arg:data=${example.optional ? "^{arg.hidden?}" : "^{arg}"}/>
            ${example.document ? '<hson-part @:panel lib:at=parts/panel :fragment:doc="<em/>"/>' : ""}
            <i for:item=^{rows}/>
          />` },
          panel: { document: '<hson:part:section doc:fragment=%{fragment} <hson-part ^{fragment}/> />' },
          target: {
            document: `<hson:part:p ${example.optional ? "data:arg=%{arg?}" : "data:arg=%{arg} title=^{arg.label}"}
              ${example.event ? "event:check" : ""} "?{source «shown»}"/>`,
            ...(example.event ? { events: { check: `<hson:event on:click once {host:CHECK(<'check' ${example.optional ? "^{arg?}" : "^{arg}"}>)}>` } } : {}),
          },
        } },
        page: { document: '<hson-part @:view lib:at=parts/view/>' },
      });
      const a = authority(map);
      const events = () => descriptor_array(interaction_descriptors_from_root(projected_value_from_hson_node(a.systemRoot(a.interactionSystem()))));
      const [before] = events();
      const [reader] = await recipients(map, [["page"]]);
      try {
        const page = reader!.r.map!.doc.must("page"), view = page.q("view")!, handle = view.q("target")!, panel = view.q("panel");
        const { commit, hosted } = publish_test_stage(map, writer => {
          writer.data.must("source").at(["noise"]).set(1);
          if (example.text) writer.data.must("source").at(["shown"]).set("After");
          if (hidden === false) writer.data.must("source").at(["secret", "hidden"]).delete();
          else if (hidden !== undefined) writer.data.must("source").at(["secret", "hidden"]).set(hidden);
        }, true);
        const operations = commit.operations.flatMap(({ operation }) => "op" in operation && operation.op === "replace-content"
          ? [operation.replacement] : []);
        const frame = reader!.receive(hosted);
        assert.deepEqual(operations, example.text ? [{ $_tag: "_hson_str", $_content: ["After"] }] : []);
        assert.equal(frame.kind, example.text ? "commit" : "progress");
        if (frame.kind === "commit") assert.equal(frame.commit.operations.length, 1);
        assert.doesNotMatch(JSON.stringify(frame), /PRIVATE|CHECK/);
        assert.ok(view.active && handle.active && (!example.document || panel?.active));
        const [after] = events();
        if (example.event) {
          assert.equal(descriptor_id(before!), descriptor_id(after!));
          assert.equal(JSON.stringify(after).includes("PRIVATE_AFTER"), hidden !== undefined && hidden !== false);
        }
        frames.push({ operations, kind: frame.kind, output: page.hson() });
      } finally { reader!.r.dispose(); }
    }
    for (const frame of frames.slice(1)) assert.deepEqual(frame, frames[0]);
  }
});

test("exact text replay leaves a changed typed item slot unqualified", async () => {
  for (const operand of ["?{query/active}", "?{source «slides.0»}"]) {
    const readout = operand === "?{query/active}" ? "?{query/active «title»}" : "?{source «slides.0.title»}";
    const map = hsonLiveMap.create({
      source: { json: { slides: [{ title: "First", label: "Same" }, { title: "Second", label: "Same" }], index: 0 } },
      query: { queries: { active: Hson.query`<hson:query data:slides=?{source «slides»} num:ix=?{source «index»}
        <pick for::i=^{slides} where={^{i} IS ^{ix}}>>` } },
      parts: { parts: {
        view: { document: `<hson:part:main data:slides=?{source «slides»}
          <hson-part @:readout lib:at=parts/readout :title:str=${readout}/>
          <hson-part @:slot lib:at=parts/slide :slide:data=${operand}/>
          <nav @:nav "Deck"/>
          <i for:item=^{slides} "^{item.label}"/>
        />` },
        readout: { document: '<hson:part:output str:title=%{title} "^{title}"/>' },
        slide: { document: '<hson:part:section data:slide=%{slide} <h1 "^{slide.title}"/>/>' },
      } },
      page: { document: '<hson-part @:view lib:at=parts/view/>' },
    });
    const [reader] = await recipients(map, [["page"]]);
    try {
      const page = reader!.r.map!.doc.must("page"), view = page.q("view")!, slot = view.q("slot")!, nav = view.q("nav")!;
      const display = view.q("readout")!;
      const { hosted } = publish_test_stage(map, w => {
        const source = w.data.must("source");
        if (operand === "?{query/active}") source.at(["index"]).set(1);
        else source.at(["slides"]).asArray().array.move(0, 1);
      }, true);
      assert.equal(reader!.receive(hosted).kind, "commit");
      assert.ok(view.active && nav.active && display.active);
      assert.match(page.hson(), /<output "Second"/);
      assert.equal(slot.active, false);
      assert.ok(view.q("slot")!.active);
      assert.match(page.hson(), /<h1 "Second"/);
    } finally { reader!.r.dispose(); }
  }
});

test("a moved maintained owner carries its registration across a filtered capture change", async () => {
  for (const editHiddenCapture of [false, true]) {
    const map = hsonLiveMap.create({
      source: { json: { hidden: "PRIVATE_BEFORE", rows: [0] } },
      parts: { parts: { view: {
        document: '<hson:part:main str:hidden=?{source «hidden»} data:rows=?{source «rows»} <input @:draft/> <button for:row=^{rows} event:local "Act"/>/>',
        events: { local: "<hson:event on:click str:argument_hidden=^{hidden} {local:PRIVATE(<'hidden' ^{argument_hidden}>)}>" },
      } } },
      page: { document: '<section <hson-part @:view lib:at=parts/view/> <p "Sibling"/>/>' },
    });
    const [reader] = await recipients(map, [["page"]]);
    try {
      const page = reader!.r.map!.doc.must("page");
      const region = page.q("view")!, draft = region.q("draft")!;
      const { commit, hosted } = publish_test_stage(map, w => {
        if (editHiddenCapture) w.data.must("source").at(["hidden"]).set("PRIVATE_AFTER");
        w.doc.must("page").at([1, 0]).asElement().move(0, 1);
      }, true);
      assert.deepEqual(commit.operations.flatMap(({ operation }) => "op" in operation ? [operation.op] : []), ["move-content"]);
      const frame = reader!.receive(hosted);
      assert.equal(frame.kind, "commit");
      assert.equal(frame.commit.operations.length, 1);
      assert.doesNotMatch(JSON.stringify(frame), /PRIVATE|hidden/);
      assert.ok(region.active && draft.active);
    } finally { reader!.r.dispose(); }
  }
});

test("an opaque Query origin does not retire an editable row across unrelated writes", () => {
  const map = hsonLiveMap.create({
    source: { json: { sets: [{ rows: [{ text: "Unchanged" }] }], index: 0, display: "Before" } },
    unrelated: { json: { noise: 0 } },
    query: { queries: { chosen: Hson.query`<hson:query data:sets=?{source «sets»} num:ix=?{source «index»}
      <pick for::i=^{sets} where={^{i} IS ^{ix}}>>` } },
    parts: { parts: { view: {
      document: '<hson:part:main data:rows=?{query/chosen «rows»} <button for:item=^{rows} event:click "^{item.text}"/> <p "?{source «display»}"/>/>',
      events: { click: "<hson:event on:click once {host:VISIT()}>" },
    } } },
    page: { document: '<hson-part @:view lib:at=parts/view/>' },
  });
  const a = authority(map), before = rows(a);
  const events = a.systemRoot(a.interactionSystem());
  const noise = map.data.must("unrelated").at(["noise"]).set(1);
  assert.deepEqual(noise.operations.map(operation => operation.library), ["unrelated"]);
  const visible = map.data.must("source").at(["display"]).set("After");
  assert.equal(visible.operations.map(({ library }): string | undefined => library).filter(library => library === "page").length, 1);
  assert.match(map.doc.must("page").hson(), /After/);
  assert.deepEqual(rows(a), before);
  assert.equal(a.systemRoot(a.interactionSystem()), events);
});

test("an unrelated edit does not infer retirement through a Document operand", () => {
  for (const hosted of [false, true]) {
    const map = hsonLiveMap.create({
      source: { json: { rows: [{ text: "Unchanged" }] } },
      unrelated: { json: { noise: 0 } },
      parts: { parts: {
        view: { document: `<hson:part:main data:rows=?{source «rows»}
          <hson-part @:panel lib:at=parts/panel :fragment:doc="<em/>"/>
          <i for:item=^{rows} "^{item.text}"/>
          <button event:click "Act"/>
        />`, events: { click: "<hson:event on:click once {host:VISIT()}>" } },
        panel: { document: '<hson:part:section doc:fragment=%{fragment} <hson-part ^{fragment}/> />' },
      } },
      page: { document: '<hson-part @:view lib:at=parts/view/>' },
    });
    const a = authority(map), page = map.doc.must("page"), panel = page.q("view")!.q("panel")!;
    const name = a.libraryBindings().find(binding => binding.name === "page")!.identity;
    const before = a.root(name), events = a.systemRoot(a.interactionSystem());
    if (hosted) {
      const { hosted: turn } = publish_test_stage(map, writer => writer.data.must("unrelated").at(["noise"]).set(1), true);
      assert.deepEqual(turn.operations.map(operation => operation.library), ["unrelated"]);
    } else {
      const turn = map.data.must("unrelated").at(["noise"]).set(1);
      assert.deepEqual(turn.operations.map(operation => operation.library), ["unrelated"]);
    }
    assert.equal(a.root(name), before);
    assert.equal(a.systemRoot(a.interactionSystem()), events);
    assert.ok(panel.active);
  }
});

test("nested scalar ordinals follow their continuing parent through an outer move", () => {
  const map = hsonLiveMap.create({
    source: { json: { rows: [{ children: [1, 2] }, { children: [1, 2] }] } },
    parts: { parts: { view: {
      document: `<hson:part:main data:rows=?{source «rows»}
        <div for:row=^{rows} <button for:child=^{row.children} event:click "Same"/>/>
      />`,
      events: { click: "<hson:event on:click once {host:VISIT()}>" },
    } } },
    page: { document: '<hson-part lib:at=parts/view/>' },
  });
  const a = authority(map);
  const page = a.libraryBindings().find(binding => binding.name === "page")!.identity;
  const lifetimes = () => {
    const overlay = a.documentOverlay(page)!;
    return [...a.documentScopes(page)!.occurrences].sort((left, right) =>
      compare_document_paths(overlay.pathForQuid(left.rootQuid)!, overlay.pathForQuid(right.rootQuid)!)).map(scope => scope.lifetime);
  };
  const eventIds = () => descriptor_array(interaction_descriptors_from_root(projected_value_from_hson_node(a.systemRoot(a.interactionSystem())))).map(descriptor_id);
  const source = map.data.must("source");
  const before = lifetimes(), beforeIds = eventIds();
  const move = source.at(["rows"]).asArray()!.array.move(0, 1);
  assert.deepEqual(move.operations.flatMap(({ operation }) => "op" in operation ? [operation.op] : []), ["move-content"]);
  const moved = lifetimes();
  assert.deepEqual(moved.map(lifetime => before.indexOf(lifetime)), [0, 4, 5, 6, 1, 2, 3]);
  assert.deepEqual(eventIds(), [...beforeIds.slice(2), ...beforeIds.slice(0, 2)]);

  source.at(["rows", 0, "children"]).asArray()!.array.move(0, 1);
  assert.deepEqual(lifetimes().map(lifetime => moved.indexOf(lifetime)), [0, 1, -1, -1, 4, 5, 6]);
});


test("a projected maintained Data binding proves movement without changing scalar reads", () => {
  const item = { label: "Same" };
  const map = hsonLiveMap.create({
    source: { json: { record: { title: "Before", rows: [item, item, item] } } },
    parts: { parts: {
      view: { document: `<hson:part:main data:record=?{source «record»} data:rows=^{record.rows}
        <hson-part @:heading lib:at=parts/heading :label:str=^{record.title}/>
        <button for:item=^{rows} event:click "^{item.label}"/>
      />`, events: { click: "<hson:event on:click once {host:VISIT()}>" } },
      heading: { document: '<hson:part:h1 str:label=%{label} title=^{label} "^{label}"/>' },
    } },
    page: { document: '<hson-part @:view lib:at=parts/view/>' },
  });
  const a = authority(map);
  const page = map.doc.must("page"), heading = page.q("view")!.q("heading")!;
  const source = map.data.must("source");
  const before = rows(a).map(row => row.lifetime);
  const ids = () => descriptor_array(interaction_descriptors_from_root(
    projected_value_from_hson_node(a.systemRoot(a.interactionSystem())))).map(descriptor_id);
  const [one, two, three] = ids();

  const commit = map.batch(w => {
    const data = w.data.must("source");
    data.at(["record", "rows"]).asArray().array.move(0, 1);
    data.at(["record", "title"]).set("After");
  });
  assert.equal(commit.operations.filter(({ operation }) => "op" in operation && operation.op === "move-content").length, 1);
  const moved = rows(a).map(row => row.lifetime);
  assert.deepEqual(moved.map(lifetime => before.indexOf(lifetime)), [0, 2, 1, 3]);
  assert.deepEqual(ids(), [two, one, three]);
  assert.ok(heading.active);
  assert.match(page.hson(), /<h1 title="After" "After"/);

  source.at(["record", "rows", 1]).replace(item);
  const after = rows(a).map(row => row.lifetime);
  assert.deepEqual(after.map(lifetime => moved.indexOf(lifetime)), [0, 1, -1, 3]);
  assert.deepEqual([ids()[0], ids()[2]], [two, three]);
  assert.notEqual(ids()[1], one);
});

test("an occupied primary collection keeps its item correspondence in a maintained choice", () => {
  const items = [{ label: "Same" }, { label: "Same" }];
  const map = hsonLiveMap.create({
    source: { json: { primary: items, alternate: items } },
    parts: { parts: { view: { document: `<hson:part:main
      data:rows=?{source «primary» OR ?{source «alternate»}}
      <i for:item=^{rows} "^{item.label}"/> <b for:item=^{rows} "^{item.label}"/>
    />` } } },
    page: { document: '<hson-part lib:at=parts/view/>' },
  });
  const a = authority(map), data = map.data.must("source");
  const lifetimes = () => rows(a).map(row => row.lifetime);
  const before = lifetimes();
  const inactive = data.at(["alternate"]).asArray()!.array.move(0, 1);
  assert.ok(inactive.operations.every(entry => entry.library !== "page"));
  assert.ok(lifetimes().every((lifetime, index) => lifetime === before[index]));

  const active = data.at(["primary"]).asArray()!.array.move(0, 1);
  assert.deepEqual(active.operations.flatMap(({ operation }) => "op" in operation ? [operation.op] : []),
    ["move-content", "move-content"]);
  assert.deepEqual(lifetimes().map(lifetime => before.indexOf(lifetime)), [1, 0, 3, 2]);
});

test("moving a recovered occurrence route keeps executable inputs lexical", () => {
  const item = { label: "Same" };
  const map = hsonLiveMap.create({
    source: { json: { rows: [item, item], shown: "visible" } },
    parts: { parts: {
      view: { document: `<hson:part:main data:rows=?{source «rows»}
        <div for:row=^{rows} <hson-part lib:at=parts/child :input:data=^{row}/> <span "^{row.label} ?{source «shown»}"/>/>
      />` },
      child: { document: '<hson:part:output data:input=%{input} str:text=?{local:SHOW(^{input.label}) OR "waiting"} "^{text}"/>' },
    } },
    page: { document: '<hson-part lib:at=parts/view/>' },
  });
  const a = authority(map);
  const owners = () => a.maintainedCoordinates("page")!.textProofs!.flatMap(proof => proof.executionOwners ?? []);
  const first = owners();
  assert.equal(first.length, 2);
  assert.deepEqual(first.map(({ declaration }) => [...declaration.reads.values()]),
    [[{ kind: "captured", value: "Same" }], [{ kind: "captured", value: "Same" }]]);

  const commit = map.data.must("source").at(["rows"]).asArray()!.array.move(0, 1);
  assert.deepEqual(commit.operations.flatMap(({ operation }) => "op" in operation ? [operation.op] : []), ["move-content"]);
  const moved = owners();
  assert.deepEqual(moved.map(entry => entry.owner), first.map(entry => entry.owner).reverse());
  assert.deepEqual(moved.map(({ declaration }) => [...declaration.reads.values()]),
    first.map(({ declaration }) => [...declaration.reads.values()]).reverse());
});

test("scalars, nested iterators and two adjacent sites use existing composition", () => {
  for (const map of [
    fixture(["a","b"],'<article for:item=^{rows} "^{item}"/>'),
    fixture([{ ...row, children: [1] },{ ...row, label: "other", children: [2] }],
      '<article for:item=^{rows} <span for:child=^{item.children} "^{child}"/>/>'),
    fixture([row,row],'<article for:item=^{rows} "^{item.label}"/> <section for:item=^{rows} "^{item.label}"/>'),
  ]) {
    const { hosted } = publish_test_stage(map, w => w.data.must("source").at(["rows"]).asArray().array.move(0,1),true);
    assert.equal(iteratorPublication.has(hosted),false);
  }
});

test("generated compound batches agree with an independent label model on equal material", () => {
  const map = fixture(Array.from({length:12},()=>row)), a = authority(map);
  let model = Array.from({length:12},(_,i)=>i), nextLabel=12, seed=251215;
  const labels = new Map(rows(a).map((r,i)=>[model[i]!,r.lifetime]));
  const random = (max: number) => {
    seed = (Math.imul(seed,1664525)+1013904223) >>> 0;
    return (seed >>> 8) % max;
  };
  for (let turn=0;turn<28;turn++) {
    const staged = model.slice();
    let moves = 0;
    const result = publish_test_stage(map,w => {
      const data = w.data.must("source"), array=data.at(["rows"]).asArray().array;
      for (let command=0;command<5;command++) {
        const n=staged.length, index=random(n);
        const kind = n<2 ? 0 : n>15 ? 2 : random(4);
        if (kind===0) {
          array.splice(index,0,row); staged.splice(index,0,nextLabel++);
        } else if (kind===1) {
          const dest=random(n); if (dest!==index) moves++;
          array.move(index,dest); staged.splice(dest,0,staged.splice(index,1)[0]!);
        } else if (kind===2) {
          array.splice(index,1); staged.splice(index,1);
        } else {
          data.at(["rows",index]).replace(row); staged[index]=nextLabel++;
        }
      }
    },true);
    const found=rows(a);
    assert.equal(found.length,staged.length);
    for (const [i,label] of staged.entries()) {
      const lifetime=found[i]!.lifetime;
      if (labels.has(label)) assert.equal(lifetime,labels.get(label));
      else {
        assert.ok(![...labels.values()].includes(lifetime));
        labels.set(label,lifetime);
      }
    }
    assert.ok(result.commit.operations.filter(o=>"op" in o.operation && o.operation.op==="move-content").length<=moves);
    model=staged;
  }
});

test("the economical verifier receives progress and a stock replacement without a source grant", async () => {
  const map = fixture(), a = authority(map);
  const registry = a.hostedRegistry(), fence = a.hostedPosition().authority;
  const requested = { libraries: ["page"] };
  const policy = make_locus_hosted_projection_policy(registry, fence, registry.libraries.filter(e=>!e.scope)
    .map(e=>({ name:e.name, ownership:e.name==="page"?"shared" as const:"private" as const })),requested,()=>requested);
  const effective = await normalize_locus_effective_projection(policy,requested);
  const registryDigest = projected_registry_digest(effective);
  const ordinary = { document:"page", eventActions:undefined, onLocalActionOmitted:undefined, onEventOmitted:undefined };
  const system = () => a.systemRoot(a.interactionSystem());
  let position = publishClosedCut(a,effective,ordinary,registryDigest,"iterator",0);
  const receiver = openCanonical(position.cut,position.grant,position.opening);
  for (const [turn, visible] of [false,true,false].entries()) {
    const beforeSystem = system();
    const { hosted } = publish_test_stage(map,w=>{
      const source = w.data.must("source");
      if (visible) source.at(["rows",0,"label"]).set("public value");
      else source.at(["rows"]).asArray().array.move(turn === 0 ? 0 : 1,2);
    },true);
    const { frame, next } = publishClosedTransition({ aggregate:a,effective,ordinary,registryDigest,
      id:"iterator",sequence:0,prior:position,commit:hosted,beforeSystem,afterSystem:system() });
    assert.equal(JSON.parse(frame)[0],visible?1:2);
    assert.doesNotMatch(frame,/WITHHELD|source|rows|move-content/i);
    const receipt = receiver.prepare(frame).install();
    assert.equal(receipt.successor.revision,map.rev);
    assert.equal(receipt.steps.length,visible?1:0);
    assert.ok(canonical_hson_graph_equal(receipt.successor.doc.root,map.doc.must("page").root()));
    assert.throws(()=>receiver.prepare(frame),/predecessor|generation/);
    position = { ...next, cut:position.cut };
  }
  receiver.withdraw();
  assert.equal(receiver.read(),undefined);
});


test("an optional lexical row field is never admitted to fixed row continuity", () => {
  const map = fixture([row,row], '<article for:item=^{rows} <span "^{item.label?}"/>/>');
  const first = publish_test_stage(map,w=>w.data.must("source").at(["rows"]).asArray().array.move(0,1),true);
  assert.equal(iteratorPublication.has(first.hosted),false);
  const removed = publish_test_stage(map,w=>w.data.must("source").at(["rows",0,"label"]).delete(),true);
  assert.equal(iteratorPublication.has(removed.hosted),false);
  assert.equal(map.rev,2);
});

test("a row with a separate maintained operand stays outside the initial eligibility", () => {
  const map = hsonLiveMap.create({
    source: { json: { rows: [row,row] } },
    other: { json: { title: "first" } },
    parts: { parts: { view: { document: '<hson:part:main data:rows=?{source «rows»} <article for:item=^{rows} <span "?{other «title»}"/>/>/>' } } },
    page: { document: '<hson-part @:view lib:at=parts/view/>' },
  });
  const move = publish_test_stage(map,w=>w.data.must("source").at(["rows"]).asArray().array.move(0,1),true);
  assert.equal(iteratorPublication.has(move.hosted),false);
  const change = publish_test_stage(map,w=>w.data.must("other").at(["title"]).set("second"),true);
  assert.equal(iteratorPublication.has(change.hosted),false);
  assert.match(map.doc.must("page").hson(),/second/);
});
test("a submitted equal Document write leaves an effective Data-only turn qualified", () => {
  const map = hsonLiveMap.create({
    source: { json: { rows: [row,row,row] } },
    parts: { parts: { view: { document: '<hson:part:main data:rows=?{source «rows»} <article for:item=^{rows} "^{item.label}"/>/>' } } },
    page: { document: '<section title="initial" <hson-part @:view lib:at=parts/view/>/>' },
  });
  const before = rows(authority(map));
  const result = publish_test_stage(map,w=>{
    w.data.must("source").at(["rows"]).asArray().array.move(0,2);
    w.doc.must("page").at([1,0]).asElement().attrs.set("title","initial");
  },true);
  assert.equal(iteratorPublication.has(result.hosted),true);
  assert.deepEqual(rows(authority(map)).map(row=>row.lifetime),[before[1]!.lifetime,before[2]!.lifetime,before[0]!.lifetime]);
});

test("direct typed initializers preserve array indexes and quoted numeric object keys", () => {
  for (const shape of ["arr", "obj"] as const) {
    const input = shape === "arr" ? "groups.0.rows" : 'numbered."0".rows';
    const iterator = shape === "arr"
      ? '<article for:item=^{rows} "^{item.label}"/>'
      : '<article per:key:item=^{rows} "^{key} ^{item.label}"/>';
    const map = hsonLiveMap.create({
      source: { json: { groups: [{ rows: [row,row] }], numbered: { "0": { rows: { first: row, second: row } } } } },
      parts: { parts: { view: { document: `<hson:part:main ${shape}:rows=?{source «${input}»} ${iterator}/>` } } },
      page: { document: '<hson-part @:view lib:at=parts/view/>' },
    });
    const before = rows(authority(map));
    const result = publish_test_stage(map,w=>{
      const src = w.data.must("source");
      if (shape === "arr") src.at(["groups",0,"rows"]).asArray().array.move(0,1);
      else src.at(["numbered","0","rows"]).asObject().object.renameKey("first","third");
    },true);
    assert.equal(iteratorPublication.has(result.hosted),true);
    const after = rows(authority(map)).map(row=>row.lifetime);
    assert.deepEqual(after, (shape === "arr" ? before.slice().reverse() : before).map(row=>row.lifetime));
    if (shape === "obj") assert.match(map.doc.must("page").hson(), /third same/);
  }
});

test("reviewed managed slots and source items retain their distinct ownership and projection", async () => {
  for (const scenario of ["slot", "item", "slot-captured"] as const) {
    const role = scenario === "item" ? "item" : "slot";
    const restrictedAdmitsEvents = scenario === "slot";
    const map = hsonLiveMap.create({
      source: { json: { rows: [{ id: "PRIVATE_A", label: "Same" }, { id: "PRIVATE_B", label: "Same" }], noise: 0 } },
      parts: { parts: { view: {
        document: '<hson:part:main data:rows=?{source «rows»} <article for:item:ordinal=^{rows} <button event:open/> <span "^{item.label}"/>/>/>',
        events: { open: scenario === "slot" ? "<hson:event on:click num:argument_slot=^{ordinal} {host:OPEN(<'slot' ^{argument_slot}>)}>"
          : "<hson:event on:click str:argument_itemId=^{item.id} {host:OPEN(<'itemId' ^{argument_itemId}>)}>" },
      } } },
      page: { document: '<hson-part lib:at=parts/view/>' },
    });
    const a = authority(map);
    const document = a.libraryBindings().find(entry => entry.name === "page")!.identity;
    const currentSystem = () => a.systemRoot(a.interactionSystem());
    const events = (root: ReturnType<typeof currentSystem>) => descriptor_array(ordered_projected_array(
      interaction_descriptors_from_root(projected_value_from_hson_node(root))));
    const review = read_iterator_registration_review("page", { source: "source", bindings: [{ path: [0, 0], attachment: "open", role }] });
    assert.throws(() => a.provisionIteratorRegistrations([read_iterator_registration_review("page", {
      source: "source", bindings: [{ path: [0, 0], attachment: "not-open", role }],
    })]), /Unqualified reviewed iterator Event attachment/);
    const stale = a.prepare([]);
    a.provisionIteratorRegistrations([review]);
    assert.throws(() => a.accept(stale), /Prepared LiveMap authority transition is stale/);
    assert.throws(() => a.provisionIteratorRegistrations([review]), /precede hosted delivery/);

    const requested = { libraries: ["page", "source"], systemFeatures: ["interactions" as const] };
    const policy = make_locus_hosted_projection_policy(a.hostedRegistry(), a.hostedPosition().authority,
      a.hostedRegistry().libraries.filter(entry => !entry.scope).map(({ name }) => ({ name, ownership: "shared" as const })),
      requested, ({ requested }) => requested);
    const grants = await Promise.all([
      normalize_locus_effective_projection(policy, requested),
      normalize_locus_effective_projection(policy, { ...requested, libraries: ["page"] }),
      normalize_locus_effective_projection(policy, { libraries: ["page"], systemFeatures: [] }),
    ]);
    const ordinary = { document: "page", eventActions: undefined };
    const ids = events(currentSystem()).map(descriptor_id);
    const peers = grants.map(grant => ({
      grant,
      replica: open_test_projected_replica(capture_selected_authority_projection_snapshot(map, grant, true)),
      digest: projected_registry_digest(grant),
    }));
    const cut = (id: string, profile: "compact" | "exact") =>
      publishClosedCut(a, grants[1]!, ordinary, peers[1]!.digest, id, 0, undefined, profile);
    const closed = (["compact", "exact"] as const).map(profile => {
      const id = "reviewed-" + profile, position = cut(id, profile);
      const options = profile === "exact" ? {profile, decodeValue: decodeCompatibilityValue} : {profile};
      return { id, profile, position, replica: openCanonical(position.cut, position.grant, position.opening, undefined, undefined, options) };
    });
    const installedEvents = (r: typeof peers[number]["replica"]) => {
      const receiving = authority(r.map!);
      return events(receiving.systemRoot(receiving.interactionSystem()));
    };

    try {
      assert.deepEqual(installedEvents(peers[0]!.replica).map(descriptor_id), ids);
      assert.deepEqual(installedEvents(peers[1]!.replica).map(descriptor_id), restrictedAdmitsEvents ? ids : []);
      const fullCut = cut_locus_libraries_internal(map, { documents: ["page"], data: ["source"] }).libs;
      const restrictedCut = cut_locus_libraries_internal(map, { documents: ["page"], data: [] }).libs;
      assert.deepEqual(events(decode_hosted_root(fullCut.libraries.at(-1)!.root)).map(descriptor_id), ids);
      assert.deepEqual(events(decode_hosted_root(restrictedCut.libraries.at(-1)!.root)).map(descriptor_id),
        restrictedAdmitsEvents ? ids : []);
      for (const peer of closed) assert.equal(peer.replica.read().events.records.length, restrictedAdmitsEvents ? 2 : 0);

      const accepted = (change: "noise" | "move" | "visible" | "replace") => {
        const before = a.root(document), systemBefore = currentSystem();
        const { hosted } = publish_test_stage(map, stage => {
          const source = stage.data.must("source");
          if (change === "noise") source.at(["noise"]).set(1);
          if (change === "move") source.at(["rows"]).asArray().array.move(0, 1);
          if (change === "visible") source.at(["rows", 0, "label"]).set("Visible");
          if (change === "replace") source.at(["rows", 1]).replace({ id: "PRIVATE_NEW", label: "Same" });
        }, true);
        const after = a.root(document), systemAfter = currentSystem();
        const expectedIds = change === "noise" ? ids
          : role === "slot" ? ids : [ids[1], ids[0]];
        if (change === "replace" && role === "item") {
          assert.equal(descriptor_id(events(systemAfter)[0]!), ids[1]);
          assert.ok(!ids.includes(descriptor_id(events(systemAfter)[1]!)));
        } else assert.deepEqual(events(systemAfter).map(descriptor_id), expectedIds);
        for (const [index, peer] of peers.entries()) {
          const outbound = project_prepared_locus_live_transition(hosted, prepare_locus_live_representation(hosted),
            peer.grant, systemBefore, systemAfter, undefined, a.iteratorEventSources());
          assert.equal(outbound.kind, index === 0 || change === "visible" ? "commit" : "progress");
          if (index > 0) assert.doesNotMatch(JSON.stringify(outbound), /PRIVATE_|move-content/);
          if (outbound.kind === "progress") peer.replica.advanceHostedProgress(outbound.progress);
          else peer.replica.replayHosted(decode_locus_live_projected_envelope_internal({
            format: LOCUS_LIVE_PROJECTED_WIRE_FORMAT, ...peer.grant.authority, registryDigest: peer.digest, commit: outbound.commit,
          }, { ...peer.grant.authority, registryDigest: peer.digest }), hosted.prevRev);
          assert.ok(canonical_hson_graph_equal(peer.replica.map!.doc.must("page").root(), after));
          if (index < 2) {
            const fresh = open_test_projected_replica(capture_selected_authority_projection_snapshot(map, peer.grant, true));
            try {
              assert.deepEqual(installedEvents(peer.replica), installedEvents(fresh));
              if (index === 1 && !restrictedAdmitsEvents) assert.deepEqual(installedEvents(fresh), []);
            } finally { fresh.dispose(); }
          }
        }
        for (const peer of closed) {
          const graphSteps = new Map([[document, hosted.operations.flatMap(({ library, operation }) =>
            library === "page" && "op" in operation && operation.domain === "graph" && operation.op === "replace-content"
              ? [{operation, before, after}] : [])]]);
          const live = publishClosedTransition({ aggregate: a, effective: grants[1]!, ordinary,
            registryDigest: peers[1]!.digest, id: peer.id, sequence: 0, prior: peer.position, commit: hosted,
            beforeSystem: systemBefore, afterSystem: systemAfter, graphSteps });
          assert.equal(JSON.parse(live.frame)[0], change === "visible" ? 1 : 2);
          assert.doesNotMatch(live.frame, /PRIVATE_|move-content/);
          if (change === "visible") {
            const before = peer.replica.read(), corrupted = JSON.parse(live.frame);
            corrupted[6] = before.seal;
            assert.throws(() => peer.replica.prepare(JSON.stringify(corrupted)), /wrong combined successor/);
            assert.equal(peer.replica.read(), before);
          }
          const receipt = peer.replica.prepare(live.frame).install();
          assert.equal(receipt.successor.seal, cut(peer.id, peer.profile).seal);
          peer.position = { ...live.next, cut: peer.position.cut };
        }
      };
      for (const change of ["noise", "move", "visible", "replace"] as const) accepted(change);
      const revision = a.hostedPosition().revision;
      assert.throws(() => publish_test_stage(map, stage => stage.data.must("source").at(["rows"]).asArray().array.splice(0, 1), true),
        /outside its fixed presentation/);
      for (const name of ["page", "source", "parts"]) {
        const binding = a.libraryBindings().find(entry => entry.name === name)!;
        assert.throws(() => a.prepareRetirement({ libraries: [binding], queries: [] }), /displace a reviewed iterator registration/);
      }
      assert.equal(a.hostedPosition().revision, revision);
    } finally {
      for (const peer of peers) peer.replica.dispose();
      for (const peer of closed) peer.replica.withdraw();
    }
  }
});

test("reviewed item registrations reject missing lineage even when rendering and captures stay equal", () => {
  const make = (rows: string[] | { marker: string }[]) => hsonLiveMap.create({
    source: { json: { rows } },
    unrelated: { json: {} },
    parts: { parts: { view: {
      document: '<hson:part:main data:rows=?{source «rows»} <article for:item=^{rows} <button event:open "Same"/>/>/>',
      events: { open: "<hson:event on:click str:argument_value=\"common\" debounce=100 once {host:OPEN(<'value' ^{argument_value}>)}>" },
    } } },
    page: { document: '<hson-part lib:at=parts/view/>' },
  });
  const review = read_iterator_registration_review("page", {
    source: "source", bindings: [{ attachment: "open", path: [0, 0], role: "item" }],
  });
  const missing = /lacks qualified source and row correspondence/;
  const scalar = authority(make(["a", "b"]));
  assert.throws(() => scalar.provisionIteratorRegistrations([review]), missing);
  const map = make([{marker: "a"}, {marker: "b"}]);
  const a = authority(map);
  a.provisionIteratorRegistrations([review]);
  const installed = a.systemRoot(a.interactionSystem());
  const source = map.data.must("source").snap();
  const revision = a.hostedPosition().revision;
  assert.throws(() => publish_test_stage(map, stage =>
    stage.data.must("source").at(["rows", 0]).replace("scalar"), true), missing);
  const pending = make_livemap_staged_writer(a);
  pending.writer.data.must("source").at(["rows"]).asArray().array.move(0, 1);
  pending.close();
  const other = a.libraryBindings().find(binding => binding.name === "unrelated")!;
  const owner = {};
  a.claimManagement(owner);
  try {
    assert.throws(() => a.prepareRetirementManaged(owner, {libraries: [other], queries: []}, pending.writes()), missing);
  } finally {
    a.releaseManagement(owner);
  }
  assert.equal(a.hostedPosition().revision, revision);
  assert.equal(a.systemRoot(a.interactionSystem()), installed);
  assert.deepEqual(map.data.must("source").snap(), source);
  assert.ok(a.libraryBindings().includes(other));

  const ids = (root: typeof installed) => descriptor_array(ordered_projected_array(
    interaction_descriptors_from_root(projected_value_from_hson_node(root)))).map(descriptor_id);
  publish_test_stage(map, stage => stage.data.must("source").at(["rows"]).asArray().array.move(0, 1), true);
  assert.deepEqual(ids(a.systemRoot(a.interactionSystem())), ids(installed).toReversed());
});

test("mixed reviewed Events reassociate by slot while the native row follows its item", async () => {
  for (const separate of [false, true]) {
    const map = hsonLiveMap.create({
      source: {json: {rows: [{label: "Same", key: "PRIVATE_A"}, {label: "Same", key: "PRIVATE_B"}]}},
      parts: {parts: {view: {
        document: `<hson:part:main data:rows=?{source «rows»}
          <article for:item:slot=^{rows} <button event:slot ${separate ? "" : "event:item"} event:deferred "Slot"/>
            ${separate ? '<button event:item "Item"/>' : ""} <span "^{item.label}"/>/>
        />`,
        events: {
          slot: "<hson:event on:click num:argument_slot=^{slot} once {host:SLOT(<'slot' ^{argument_slot}>)}>",
          item: "<hson:event on:click str:argument_key=^{item.key} debounce=250 {host:ITEM(<'key' ^{argument_key}>)}>",
          deferred: "<hson:event on=\"Deferred\" num:argument_slot=^{slot} debounce=250 {host:DEFERRED(<'slot' ^{argument_slot}>)}>",
        },
      }}},
      page: {document: '<hson-part lib:at=parts/view/>'},
    });
    const a = authority(map);
    const bindings = [
      {path: [0, 0], attachment: "slot", role: "slot"},
      {path: [0, separate ? 1 : 0], attachment: "item", role: "item"},
      {path: [0, 0], attachment: "deferred", role: "slot"},
    ];
    assert.throws(() => read_iterator_registration_review("page", {source: "source", bindings: [bindings[0], bindings[0]]}),
      /distinct attachment sites/);
    a.provisionIteratorRegistrations([read_iterator_registration_review("page", {source: "source", bindings})]);
    const lifetimes = rows(a).map(row => row.lifetime);
    const descriptors = () => descriptor_array(ordered_projected_array(
      interaction_descriptors_from_root(projected_value_from_hson_node(a.systemRoot(a.interactionSystem())))));
    const before = descriptors();
    const roleRecords = (values: typeof before, key: string) => values
      .filter(event => ordered_projected_value_at(event, ["key"]) === key);
    const ids = (values: typeof before, key: string) => roleRecords(values, key).map(descriptor_id);
    assert.deepEqual(before.map(event => ordered_projected_value_at(event, ["key"])),
      separate ? ["SLOT", "DEFERRED", "ITEM", "SLOT", "DEFERRED", "ITEM"] : ["SLOT", "ITEM", "DEFERRED", "SLOT", "ITEM", "DEFERRED"]);

    publish_test_stage(map, stage => {
      const source = stage.data.must("source");
      source.at(["rows", 0, "key"]).set("PRIVATE_CHANGED");
      source.at(["rows", 0, "label"]).set("Changed");
    }, true);
    const after = descriptors();
    assert.deepEqual(rows(a).map(row => row.lifetime), lifetimes);
    assert.deepEqual(after.map(descriptor_id), before.map(descriptor_id));
    assert.deepEqual(after[0], before[0]);
    assert.match(JSON.stringify(roleRecords(after, "ITEM")[0]), /PRIVATE_CHANGED/);
    const full = cut_locus_libraries_internal(map, {documents: ["page"], data: ["source"]}).libs;
    const filtered = cut_locus_libraries_internal(map, {documents: ["page"], data: []}).libs;
    assert.match(JSON.stringify(full.libraries.map(library => decode_hosted_root(library.root))), /PRIVATE_CHANGED/);
    assert.doesNotMatch(JSON.stringify(filtered.libraries.map(library => decode_hosted_root(library.root))), /PRIVATE_CHANGED|"ITEM"/);

    const request = {libraries: ["page", "source"], systemFeatures: ["interactions" as const]};
    const registry = a.hostedRegistry();
    const policy = make_locus_hosted_projection_policy(registry, a.hostedPosition().authority,
      registry.libraries.filter(entry => !entry.scope).map(({name}) => ({name, ownership: "shared" as const})),
      request, ({requested}) => requested);
    const grant = await normalize_locus_effective_projection(policy, request);
    const hiddenGrant = await normalize_locus_effective_projection(policy, {...request, libraries: ["page"]});
    const load = (reader: typeof grant) => open_test_projected_replica(capture_selected_authority_projection_snapshot(map, reader, true));
    const rich = load(grant), hidden = load(hiddenGrant);
    install_fake_document();
    const calls: Array<[string, unknown]> = [];
    const tree = hsonLiveTree.attach(rich.map!.doc.must("page"), {
      interactions: {async dispatch(key, data) { calls.push([key, data?.materialize()]); }},
    });
    const buttons = () => {
      const nodes = [tree.currentRoot()!.dom.must.el() as Node], result: Element[] = [];
      for (let node = nodes.shift(); node !== undefined; node = nodes.shift()) {
        if (node.nodeType === 1 && (node as Element).localName === "button") result.push(node as Element);
        nodes.unshift(...node.childNodes);
      }
      return result;
    };
    const system = () => a.systemRoot(a.interactionSystem());
    function advance(write: (stage: LiveMapStagedWriter<LiveMap, void>) => void) {
      const old = system();
      const {hosted} = publish_test_stage(map, write, true);
      const representation = prepare_locus_live_representation(hosted);
      for (const [reader, receiver] of [[grant, rich], [hiddenGrant, hidden]] as const) {
        const frame = project_prepared_locus_live_transition(hosted, representation, reader, old, system(),
          undefined, a.iteratorEventSources());
        if (reader === hiddenGrant) assert.doesNotMatch(JSON.stringify(frame), /PRIVATE_|move-content|DEFERRED/);
        if (frame.kind === "progress") receiver.advanceHostedProgress(frame.progress);
        else receiver.replayHosted(decode_locus_live_projected_envelope_internal({
          format: LOCUS_LIVE_PROJECTED_WIRE_FORMAT, ...reader.authority, registryDigest: frame.commit.registryDigest, commit: frame.commit,
        }, {...reader.authority, registryDigest: frame.commit.registryDigest}), hosted.prevRev);
      }
      const fresh = load(grant), replica = authority(rich.map!), freshAuthority = authority(fresh.map!);
      try {
        assert.ok(canonical_hson_graph_equal(replica.systemRoot(replica.interactionSystem()),
          freshAuthority.systemRoot(freshAuthority.interactionSystem())));
      } finally { fresh.dispose(); }
    }
    try {
      const original = buttons(), stride = separate ? 2 : 1;
      original[0]!.dispatchEvent(new Event("click"));
      original[0]!.dispatchEvent(new Event("Deferred"));
      if (separate) original[1]!.dispatchEvent(new Event("click"));
      assert.deepEqual(calls, [["SLOT", [[{slot: 0}]]]]);

      advance(stage => stage.data.must("source").at(["rows"]).asArray().array.move(0, 1));
      const moved = descriptors();
      assert.deepEqual(rows(a).map(row => row.lifetime), lifetimes.toReversed());
      assert.deepEqual(ids(moved, "SLOT"), ids(before, "SLOT"));
      assert.deepEqual(ids(moved, "DEFERRED"), ids(before, "DEFERRED"));
      assert.deepEqual(ids(moved, "ITEM"), ids(before, "ITEM").toReversed());
      assert.deepEqual(buttons(), [...original.slice(stride), ...original.slice(0, stride)]);
      await delay(320);
      assert.deepEqual(calls, [["SLOT", [[{slot: 0}]]], ["ITEM", [[{key: "PRIVATE_CHANGED"}]]]],
        "only the continuing item keeps its pending native work");

      original[stride]!.dispatchEvent(new Event("click"));
      original[stride]!.dispatchEvent(new Event("click"));
      await delay(320);
      assert.deepEqual(calls.slice(2), separate ? [["SLOT", [[{slot: 0}]]]] : [["SLOT", [[{slot: 0}]]], ["ITEM", [[{key: "PRIVATE_B"}]]]]);

      const beforeEqual = hidden.map!.rev;
      advance(stage => stage.data.must("source").at(["rows", 0]).replace({label: "Same", key: "PRIVATE_B"}));
      const replaced = descriptors();
      assert.deepEqual(ids(replaced, "SLOT"), ids(before, "SLOT"));
      assert.notEqual(ids(replaced, "ITEM")[0], ids(moved, "ITEM")[0]);
      assert.notEqual(rows(a)[0]!.lifetime, lifetimes[1]);
      assert.equal(rows(a)[1]!.lifetime, lifetimes[0]);
      assert.equal(hidden.map!.rev, beforeEqual);
      assert.notEqual(buttons()[0], original[stride]);

      const revision = map.rev, installed = system();
      assert.throws(() => publish_test_stage(map, stage => stage.data.must("source").at(["rows"]).asArray().array.splice(0, 1), true),
        /outside its fixed presentation/);
      assert.equal(map.rev, revision);
      assert.equal(system(), installed);
    } finally { tree.disposeAttachment(); rich.dispose(); hidden.dispose(); }
  }
});

test("editable selection retires a proven displaced item even when its interior renders equally", () => {
  const record = {label: "Same"};
  for (const nested of [true, false]) {
    const connector = '<hson-part @:detail lib:at=parts/detail :item:data=?{source «records.0»}/>';
    const map = hsonLiveMap.create({
      source: {json: {records: [record, record], noise: 0}},
      parts: {parts: {
        view: {document: `<hson:part:main <header @:fixed/> ${connector}
          <p part:optional "?{source «optional»}"/>
        />`},
        detail: {document: '<hson:part:section data:item=%{item} <input/> <p part:optional "^{item.label?}"/>/>'},
      }},
      page: {document: nested ? '<hson-part @:view lib:at=parts/view/>' : `<main <header @:fixed/> ${connector}/>`},
    });
    const page = map.doc.must("page"), view = nested ? page.q("view")! : page;
    const source = map.data.must("source"), fixed = view.q("fixed")!;
    const shown = page.hson();
    for (const change of ["move", "replace"] as const) {
      const previous = view.q("detail")!, revision = map.rev;
      assert.equal(previous.active, true);
      source.at(["noise"]).set(revision + 1);
      assert.equal(previous.active, true);
      if (change === "move") {
        const records = source.at(["records"]).asArray();
        assert.ok(records);
        records.array.move(0, 1);
      } else source.at(["records", 0]).replace(record);
      assert.equal(page.hson(), shown);
      assert.equal(previous.active, false, "the one uncertain interior cannot inherit a displaced record");
      assert.ok(view.q("detail")?.active && fixed.active);
      if ("active" in view) assert.equal(view.active, true);
    }
  }
});

test("indexed pick of an equally rendered record separates the readout from item continuity", () => {
  const map = hsonLiveMap.create({
    source: {json: {rows: [{label: "Same"}, {label: "Same"}], selected: 0, status: "a"}},
    query: {queries: {selection: Hson.query`<hson:query data:rows=?{source «rows»} num:selected=?{source «selected»}
      <pick for::index=^{rows} where={^{index} IS ^{selected}}>>`}},
    parts: {parts: {
      view: {document: `<hson:part:main
        <output @:readout "?{query/selection «label»}"/>
        <hson-part @:detail lib:at=parts/detail :row:data=?{query/selection}/>
        <aside part:optional "?{source «extra»}"/>
      />`},
      detail: {document: '<hson:part:article data:row=%{row} <input/> <p "^{row.label}"/>/>'},
    }},
    page: {document: '<hson-part @:view lib:at=parts/view/>'},
  });
  const page = map.doc.must("page"), view = page.q("view")!;
  const readout = view.q("readout")!, initial = view.q("detail")!;
  const display = page.hson();
  map.batch(stage => {
    const source = stage.data.must("source");
    source.at(["rows"]).asArray().array.move(0, 1);
    source.at(["selected"]).set(1);
  });
  assert.ok(initial.active && readout.active, "the same selected item moved to index one");
  map.data.must("source").at(["selected"]).set(0);
  assert.equal(page.hson(), display);
  assert.equal(initial.active, false, "equal Query output cannot qualify the other item");
  const successor = view.q("detail")!;
  assert.ok(view.active && readout.active && successor.active);
  map.data.must("source").at(["status"]).set("b");
  assert.ok(successor.active && readout.active);
});

test("equal item displacement replaces its styled interior at the original cascade position", () => {
  const map = hsonLiveMap.create({
    source: {json: {rows: ["first", "second", "third"].map(style => ({label: "Same", style}))}},
    parts: {parts: {
      view: {document: `<hson:part:main
        <header @:readout/>
        <hson-part @:detail lib:at=parts/detail :row:data=?{source «rows.0»}/>
        <hson-part @:tail lib:at=parts/tail/>
        <aside part:optional "?{source «extra»}"/>
      />`},
      detail: {document: '<hson:part:article data:row=%{row} <input/> <p "^{row.label}"/> <hson-part lib:at=^{row.style}/> />'},
      first: {document: '<hson:part:section "Same"/>', css: {color: "red"}},
      second: {document: '<hson:part:section "Same"/>', css: {color: "green"}},
      third: {document: '<hson:part:section "Same"/>', css: {color: "teal", "& p": {color: "purple"}}},
      tail: {document: '<hson:part:footer "Tail"/>', css: {color: "blue"}},
    }},
    page: {document: '<hson-part @:view lib:at=parts/view/>', stylesheet: "/* independent sheet */"},
  });
  const page = map.doc.must("page"), view = page.q("view")!;
  const initial = view.q("detail")!, tail = view.q("tail")!, readout = view.q("readout")!;
  const colors = () => page.css.snapshot().match(/independent sheet|color:(?:red|green|teal|purple|blue)/g);
  const markup = page.hson();
  assert.deepEqual(colors(), ["independent sheet", "color:red", "color:blue"]);
  const location = map.data.must("source").at(["rows"]).asArray();
  assert.ok(location);
  const rows = location.array;
  rows.move(0, 1);
  assert.equal(page.hson(), markup);
  assert.equal(initial.active, false);
  assert.ok(view.active && tail.active && readout.active && view.q("detail")?.active);
  assert.deepEqual(colors(), ["independent sheet", "color:green", "color:blue"]);
  const second = view.q("detail")!;
  rows.move(2, 0);
  assert.equal(page.hson(), markup);
  assert.equal(second.active, false);
  assert.ok(view.active && tail.active && readout.active);
  assert.deepEqual(colors(), ["independent sheet", "color:teal", "color:purple", "color:blue"]);
  const installed = view.q("detail")!;
  rows.move(0, 0);
  assert.ok(installed.active && tail.active);
  assert.deepEqual(colors(), ["independent sheet", "color:teal", "color:purple", "color:blue"]);
});

test("a displaced CSS block can change width beside interleaved independent CSS", () => {
  const map = hsonLiveMap.create({
    source: {json: {details: ["red", "wide"].map(style => ({style})), tails: ["blue", "lime"].map(style => ({style}))}},
    parts: {parts: {
      view: {document: `<hson:part:main
        <header @:readout/>
        <hson-part @:detail lib:at=parts/detail :row:data=?{source «details.0»}/>
        <hson-part @:tail lib:at=parts/detail :row:data=?{source «tails.0»}/>
        <aside part:optional "?{source «extra»}"/>
      />`},
      detail: {document: '<hson:part:article data:row=%{row} <hson-part lib:at=^{row.style}/> />'},
      red: {document: '<hson:part:section "Same"/>', css: {color: "red"}},
      wide: {document: '<hson:part:section "Same"/>', css: {color: "teal", "& p": {color: "purple"}}},
      blue: {document: '<hson:part:section "Same"/>', css: {color: "blue"}},
      lime: {document: '<hson:part:section "Same"/>', css: {color: "lime"}},
    }},
    page: {document: '<hson-part @:view lib:at=parts/view/>'},
  });
  const page = map.doc.must("page"), view = page.q("view")!;
  const detail = view.q("detail")!, readout = view.q("readout")!, markup = page.hson();
  const colors = () => page.css.snapshot().match(/color:(?:red|blue|teal|purple|black|lime)/g);
  const source = map.data.must("source");
  const tails = source.at(["tails"]).asArray(), details = source.at(["details"]).asArray();
  assert.ok(tails && details);
  page.css.rule("external", ".external").set.color("black");
  tails.array.move(0, 1);
  const tail = view.q("tail")!;
  assert.deepEqual(colors(), ["color:red", "color:black", "color:lime"]);
  details.array.move(0, 1);
  assert.equal(page.hson(), markup);
  assert.equal(detail.active, false);
  assert.ok(view.active && readout.active && tail.active);
  assert.deepEqual(colors(), ["color:teal", "color:purple", "color:black", "color:lime"]);
  const successor = view.q("detail")!;
  details.array.move(0, 1);
  assert.equal(successor.active, false);
  assert.ok(view.active && readout.active && tail.active);
  assert.deepEqual(colors(), ["color:red", "color:black", "color:lime"]);
});

test("a source-hidden mixed iterator has the same visible effect with or without a private move", async () => {
  const transfers = [];
  for (const move of [false, true]) {
    const map = hsonLiveMap.create({
      source: {json: {rows: [{label: "Same", id: "PRIVATE_A"}, {label: "Same", id: "PRIVATE_B"}]}},
      parts: {parts: {view: {
        document: '<hson:part:main data:rows=?{source «rows»} <button for:item:slot=^{rows} event:slot event:item "^{item.label}"/>/>',
        events: {
          slot: "<hson:event on:click num:argument_slot=^{slot} {host:SLOT(<'slot' ^{argument_slot}>)}>",
          item: "<hson:event on:click str:argument_id=^{item.id} {host:ITEM(<'id' ^{argument_id}>)}>",
        },
      }}},
      page: {document: '<hson-part lib:at=parts/view/>'},
    });
    const a = authority(map);
    a.provisionIteratorRegistrations([read_iterator_registration_review("page", {
      source: "source", bindings: [
        {path: [], attachment: "slot", role: "slot"}, {path: [], attachment: "item", role: "item"},
      ],
    })]);
    const request = {libraries: ["page"], systemFeatures: ["interactions" as const]};
    const registry = a.hostedRegistry();
    const policy = make_locus_hosted_projection_policy(registry, a.hostedPosition().authority,
      registry.libraries.filter(entry => !entry.scope).map(({name}) => ({name, ownership: "shared" as const})),
      request, ({requested}) => requested);
    const grant = await normalize_locus_effective_projection(policy, request);
    const before = a.systemRoot(a.interactionSystem());
    const {hosted} = publish_test_stage(map, stage => {
      const source = stage.data.must("source");
      if (move) source.at(["rows"]).asArray().array.move(0, 1);
      source.at(["rows", 0, "label"]).set("Shown");
    }, true);
    const result = project_prepared_locus_live_transition(hosted, prepare_locus_live_representation(hosted),
      grant, before, a.systemRoot(a.interactionSystem()), undefined, a.iteratorEventSources());
    assert.equal(result.kind, "commit");
    assert.doesNotMatch(JSON.stringify(result.commit.operations), /PRIVATE_|move-content|SLOT|ITEM/);
    transfers.push(result.commit.operations);
  }
  assert.deepEqual(transfers[0], transfers[1]);
});

test("reviewed Event cut rejects displaced, obsolete and invalid placements", async () => {
  const map = hsonLiveMap.create({
    source: {json: {rows: [row,row]}},
    parts: {parts: {view: {
      document: '<hson:part:main data:rows=?{source «rows»} <article for:item=^{rows} <button event:sample "?{sample «n» OR 0}"/> <span "other"/>/>/>',
      events: {sample: '<hson:event on:click num:n=^{click.detail} :n:num=^{n}>'},
    }}},
    page: {document: '<section <hson-part lib:at=parts/view/>/>'},
  });
  const aggregate = authority(map);
  const compiled = compileBrowserQueries(aggregate, "page")!;
  const query = reviewIteratorQuery(aggregate, "page", compiled, []);
  assert.notEqual(query, compiled);
  const plan = browserLocalPlan({abi: 4, receiver: "b".repeat(64), application: "c".repeat(64),
    route: "/", document: "page", presentation: "scalar", query, definitions: []});
  const requested = {libraries: ["page"], systemFeatures: ["interactions" as const]};
  const policy = make_locus_hosted_projection_policy(aggregate.hostedRegistry(), aggregate.hostedPosition().authority,
    [{name:"page",ownership:"shared"}, {name:"parts",ownership:"private"}, {name:"source",ownership:"private"}],
    requested, ({eventContinuity}) => ({...requested, eventContinuity: eventContinuity?.document === "page"}));
  const grant = await normalize_locus_effective_projection(policy, requested, undefined, {
    document: "page", documentBinding: {}, deliveryScope: {}, applicationIdentity: {},
    localExecution: {plan: "a".repeat(64), offer: {document:"page", route:"/", names: [], inputs: []},
      eventContinuity: true, informationLibraries: []},
  });
  const ordinary = {document:"page", eventActions:undefined, onLocalActionOmitted:undefined, onEventOmitted:undefined};
  const cut = () => publishClosedCut(aggregate,grant,ordinary,projected_registry_digest(grant),"reviewed",0,undefined,"compact",plan);
  const local = provisionBrowserLocal(plan, {}, "a".repeat(64), {matchInformation: matchBrowserInformation, matchesFallback: matchesBrowserQueryFallback});
  const initial = cut();
  assert.doesNotMatch(initial.cut, /WITHHELD|source/);
  assert.equal(query.events.length, 1, "the shared plan has one authored recipe for both occurrences");
  assert.equal(query.events[0]?.id, undefined, "the recipe carries no runtime registration");
  const first = initial.grant.eventPlacements!;
  assert.equal(first.length, 2);
  const receiver = openCanonical(initial.cut, initial.grant, initial.opening, undefined, undefined, {browserLocal: local.qualify, qualifyQuery: local.qualifyQuery});
  const page = aggregate.libraryBindings().find(binding => binding.name === "page")!.identity;
  const beforeSystem = aggregate.systemRoot(aggregate.interactionSystem()), before = aggregate.root(page);
  const {hosted} = publish_test_stage(map,w=>w.data.must("source").at(["rows"]).asArray().array.move(0,1),true);
  const steps = hosted.operations.flatMap(({library,operation}) => library === "page" && "op" in operation && operation.op === "move-content"
    ? [{operation,before,after:aggregate.root(page)}] : []);
  assert.equal(steps.length, 1);
  const live = publishClosedTransition({aggregate,effective:grant,ordinary,browserLocal:plan,
    registryDigest:projected_registry_digest(grant),id:initial.opening.id,sequence:initial.opening.sequence,
    prior:initial,commit:hosted,beforeSystem,afterSystem:aggregate.systemRoot(aggregate.interactionSystem()),graphSteps:new Map([[page,steps]])});
  const receipt = receiver.prepare(live.frame).install();
  const continuing: EventPlacements = receipt.successor.eventPlacements;
  assert.deepEqual(continuing.map(([, id]) => id), first.map(([, id]) => id));
  assert.deepEqual(continuing.map(([, , subject]) => subject), [first[1]![2],first[0]![2]]);
  assert.throws(() => receiver.prepare(live.frame), /predecessor/);
  receiver.withdraw();

  const moved = cut();
  const next = moved.grant.eventPlacements!;
  assert.equal(next.length, 2);
  const admit = (eventPlacements: unknown, rebind: boolean) => {
    const envelope = {...moved.grant, eventPlacements};
    const frame = JSON.parse(moved.cut);
    if (rebind) frame[1] = closedBinding(envelope,moved.opening);
    return openCanonical(JSON.stringify(frame),envelope,moved.opening,undefined,undefined,{browserLocal: local.qualify, qualifyQuery: local.qualifyQuery});
  };
  assert.throws(() => admit(first, false), /cut position/);
  assert.throws(() => admit(first, true), /invalid id or Action/);
  const [recipe, id, subject, text] = next[0]!;
  assert.throws(() => admit([[recipe,id,subject,next[1]![3]],next[1]], true), /placement|invalid id or Action/);
  assert.throws(() => admit([[recipe,id,subject,[999]],next[1]], true), /Invalid canonical LiveMap document path/);
  const otherLeaf = [...text];
  otherLeaf[query.events[0]!.row! + 2] = 1;
  assert.throws(() => admit([[recipe,id,subject,otherLeaf],next[1]], true), /invalid id or Action/);

  publish_test_stage(map,w=>w.data.must("source").at(["rows",1]).replace(row),true);
  const replaced = cut();
  assert.equal(replaced.grant.eventPlacements?.length, 2);
  assert.ok(replaced.grant.eventPlacements?.every(([, id]) => !next.some(pair => pair[1] === id)));
  openCanonical(replaced.cut,replaced.grant,replaced.opening,undefined,undefined,{browserLocal: local.qualify, qualifyQuery: local.qualifyQuery}).withdraw();

  publish_test_stage(map,w => {
    w.doc.must("page").at([0]).asElement().attrs.set("title","mixed edit");
    w.data.must("source").at(["rows",0]).replace(row);
  },true);
  const mixed = cut();
  assert.equal(mixed.grant.eventPlacements?.length, 2);
  assert.ok(mixed.grant.eventPlacements?.every(([, id]) => !replaced.grant.eventPlacements?.some(pair => pair[1] === id)));
  openCanonical(mixed.cut,mixed.grant,mixed.opening,undefined,undefined,{browserLocal: local.qualify, qualifyQuery: local.qualifyQuery}).withdraw();
});

test("reviewed lexical slice changes publish as qualified placement-only progress", async () => {
  const baseline = "A: 0 / X: 0 / B";
  const map = hsonLiveMap.create({
    source: {json: {rows: [{left: "A", right: "X: 0 / B"}, {left: "C", right: "D"}]}},
    parts: {parts: {view: {
      document: '<hson:part:main data:rows=?{source «rows»} <article for:item=^{rows} <button event:sample "^{item.left}: ?{sample «n» OR 0} / ^{item.right}"/>/>/>',
      events: {sample: '<hson:event on:click num:n=^{click.detail} :n:num=^{n}>'},
    }}},
    page: {document: '<section <hson-part lib:at=parts/view/>/>'},
  });
  const aggregate = authority(map);
  const query = reviewIteratorQuery(aggregate, "page", compileBrowserQueries(aggregate, "page")!, []);
  assert.equal(query.events.length, 1, "heterogeneous rows use one authored recipe");
  const plan = browserLocalPlan({abi: 4, receiver: "b".repeat(64), application: "c".repeat(64), route: "/", document: "page",
    presentation: "scalar", query, definitions: []});
  const requested = {libraries: ["page"], systemFeatures: ["interactions" as const]};
  const policy = make_locus_hosted_projection_policy(aggregate.hostedRegistry(), aggregate.hostedPosition().authority,
    [{name: "page", ownership: "shared"}, {name: "parts", ownership: "private"}, {name: "source", ownership: "private"}],
    requested, () => ({...requested, eventContinuity: true}));
  const grant = await normalize_locus_effective_projection(policy, requested, undefined, {
    document: "page", documentBinding: {}, deliveryScope: {}, applicationIdentity: {},
    localExecution: {plan: "a".repeat(64), offer: {document: "page", route: "/", names: [], inputs: []},
      eventContinuity: true, informationLibraries: []},
  });
  const ordinary = {document: "page", eventActions: undefined, onLocalActionOmitted: undefined, onEventOmitted: undefined};
  const registryDigest = projected_registry_digest(grant);
  const initial = publishClosedCut(aggregate, grant, ordinary, registryDigest, "reviewed-slices", 0, undefined, "compact", plan);
  const local = provisionBrowserLocal(plan, {}, "a".repeat(64), {matchInformation: matchBrowserInformation, matchesFallback: matchesBrowserQueryFallback});
  const options = {browserLocal: local.qualify, qualifyQuery: local.qualifyQuery};
  const receiver = openCanonical(initial.cut, initial.grant, initial.opening, undefined, undefined, options);
  const previous = receiver.read();
  const placements = initial.grant.eventPlacements!;
  const first = placements.findIndex(([, , , , spans]) => spans?.at(-1)?.[1] === baseline.length);
  assert.notEqual(first, -1);
  assert.deepEqual(placements[first]![4], [[0, 1], [7, 15]]);
  const malformed = (rows: EventPlacements): EventPlacements => rows.map((placement, index) =>
    index === first ? [placement[0], placement[1], placement[2], placement[3], [[0, 0], [0, 0]]] : placement);
  const invalidGrant = {...initial.grant, eventPlacements: malformed(placements)};
  const cutFrame = JSON.parse(initial.cut);
  cutFrame[1] = closedBinding(invalidGrant, initial.opening);
  assert.throws(() => openCanonical(JSON.stringify(cutFrame), invalidGrant, initial.opening, undefined, undefined, options),
    /Unqualified hosted Event fallback text/);

  const beforeSystem = aggregate.systemRoot(aggregate.interactionSystem());
  const {hosted} = publish_test_stage(map, stage => {
    stage.data.must("source").at(["rows", 0, "left"]).set("A: 0 / X");
    stage.data.must("source").at(["rows", 0, "right"]).set("B");
  }, true);
  assert.deepEqual(hosted.operations.map(operation => operation.library), ["source", "source"]);
  assert.equal(aggregate.systemRoot(aggregate.interactionSystem()), beforeSystem);
  const live = publishClosedTransition({aggregate, effective: grant, ordinary, browserLocal: plan, registryDigest,
    id: initial.opening.id, sequence: initial.opening.sequence, prior: initial, commit: hosted,
    beforeSystem, afterSystem: beforeSystem, graphSteps: new Map()});
  const [kind, body, , inputs, offered] = JSON.parse(live.frame);
  assert.equal(kind, 3, "reuse the placement envelope");
  assert.equal(body[0], 2, "the underlying revision has no Document operations or Event registration edits");
  assert.deepEqual(offered[first][4], [[0, 8], [14, 15]]);
  const frameWith = (rows: EventPlacements) =>
    JSON.stringify([kind, body, closedDigest([previous.queryInputs, inputs, placements, rows]), inputs, rows]);
  assert.throws(() => receiver.prepare(frameWith(malformed(offered))), /Unqualified hosted Event fallback text/);
  assert.throws(() => receiver.prepare(frameWith(offered.slice(1))), /Unqualified hosted Event placement lifetime/);
  assert.equal(receiver.read(), previous, "rejected successors do not install");

  const receipt = receiver.prepare(live.frame).install();
  assert.equal(receipt.progress, true);
  assert.equal(receipt.successor.doc, previous.doc);
  assert.equal(receipt.successor.events, previous.events);
  assert.deepEqual(receipt.successor.eventPlacements, offered);
  assert.throws(() => receiver.prepare(live.frame), /predecessor|placement successor/);
  receiver.withdraw();
});
