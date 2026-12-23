import assert from "node:assert/strict";
import { test } from "node:test";
import { Hson, hsonLiveMap } from "../src/index.ts";
import { internal_livemap_aggregate_authority } from "../src/api/livemap/livemap.internal.ts";
import { create_echo_aggregate_replica_capability_internal } from "../src/api/echo/echo.aggregate-replica.lifecycle.ts";
import type { LiveMap } from "../src/types/livemap.types.ts";
import type { LiveMapAggregateWrite } from "../src/api/livemap/livemap.library.ts";
import { observe_library_retirement_internal } from "../src/api/livemap/livemap.libraries.ts";
import { make_livemap_staged_writer } from "../src/api/livemap/livemap.staged.ts";
import { ordered_projected_value_at } from "../src/core/ordered-projected-value-mutation.ts";
import { locus_map_internal } from "../src/internal/governor-maps.ts";
import { validate_interaction_state_internal } from "../src/api/interactions/interactions.projection.ts";
import { deck } from "./fixtures/hson-queries-deck.mts";
import { client_projection_map } from "./helpers/client-projection.mts";
import { authority_projection_as_client_composition_internal } from "../src/api/locus/locus.authority-projection-snapshot.ts";

test("a facade selected during final cut acceptance observes that cut's retirement", async () => {
  const locus = hsonLiveMap.locus.create({
    page: { access: "shared", document: "<main/>" },
    other: { access: "shared", json: [1, 2] },
  }, { authorizeProjection: ({ requested }) => requested });
  try {
    const initial = (await locus.session.create({ libraries: ["page"] })).now().libs;
    const reduced = (await locus.session.create({ libraries: ["other"] })).now().libs;
    const map = client_projection_map({ authority: initial, local: {}, scoped: true });
    const replica = create_echo_aggregate_replica_capability_internal(map);
    const authority = internal_livemap_aggregate_authority(map);
    const stop = authority.observeReceivingConsequences(borrow => { borrow.read(); });
    let prepared = false;
    let retired = 0;
    let facade: object | undefined;
    try {
      replica.restoreHosted(authority_projection_as_client_composition_internal(reduced, true), () => {
        if (!prepared || facade !== undefined) return;
        facade = map.doc.must("page");
        observe_library_retirement_internal(facade, () => { retired += 1; });
      }, {
        get before() {
          prepared = true;
          return { digest: initial.projectionDigest, sequence: 0 };
        },
        after: { digest: reduced.projectionDigest, sequence: 1 },
        assertCurrent() {},
      });
      assert.ok(facade);
      assert.equal(map.doc("page"), undefined);
      assert.equal(retired, 1);
      const old = facade;
      assert.throws(() => observe_library_retirement_internal(old, () => {}), /binding has retired/);
    } finally { stop(); replica.dispose(); }
  } finally { locus.dispose(); }
});

const { deckData, deckState, components, presentation } = deck;
const privateDeck = { deckState: { json: deckState.json }, presentation, page: { document: deck.page.document } };
const active = "presentation/activeSlide", other = "peerSlides/activeSlide", retained = "peerSlides/retained";
const peerQuery = Hson.query`
<hson:query
  data:slides=?{deckData «slides»}
  num:current=?{peerState «currentSlide»}
  <pick for::ix=^{slides} where={^{ix} IS ^{current}}>
>`;
const peerDocument = Hson.document`
<html <head <title "Peer Deck"/>/> <body <main @:page id="peer"
  <hson-part @:current lib:at=components/slide :slide:data=?{peerSlides/activeSlide}/>
  <hson-part @:navigation lib:at=components/navigation/>
/>/>/>`;
const retainedQuery = Hson.query`<hson:query ?{deckData «secret»}>`;

function fixture() {
  const map = hsonLiveMap.create({
    deckData: { json: deckData.json }, components: { parts: components.parts }, ...privateDeck,
    peerState: { json: { currentSlide: 0 } },
    peerSlides: { queries: { activeSlide: peerQuery, retained: retainedQuery } },
    peer: { document: peerDocument },
  });
  const engine = internal_livemap_aggregate_authority(map);
  const binding = (name: string) => engine.libraryBindings().find(binding => binding.name === name)!;
  const query = (name: string) => ({ name, lifetime: engine.queryLifetime(name)! });
  const retire = (names: readonly string[], queries: readonly string[] = [], writes?: readonly LiveMapAggregateWrite[]) =>
    engine.accept(engine.prepareRetirement({ libraries: names.map(binding), queries: queries.map(query) }, writes)).commit;
  const events = (name: string) => validate_interaction_state_internal(engine.systemRoot(engine.interactionSystem()))
    .filter(descriptor => ordered_projected_value_at(descriptor, ["subject", "library"]) === name);
  return { map, engine, binding, query, retire, events };
}


test("standalone Deck retires a Document, then independently retires its Query", () => {
  const { map, engine, binding, query, retire, events } = fixture();
  const page = map.doc.must("page"), peer = map.doc.must("peer");
  const id = binding("page").identity, peerBinding = binding("peer");
  const nav = page.q("navigation")!, peerNav = peer.q("navigation")!;
  const picked = page.at(page.q("page")!.path()!).asElement()!;
  const chosen = engine.scopedDocumentState(id);
  assert.ok(chosen.scopes.occurrences.length > 0 && chosen.css.entries.length > 0 && events("page").length > 0);
  const detachedDoc = page.root(), detachedData = map.data.must("deckState").snap();
  const detachedQuery = map.queries.read(active)!;
  const material = map.capture(), materialCopy = structuredClone(material);
  const peerStyles = engine.stylesheet(peerBinding.identity), peerEvents = events("peer");
  const epoch = engine.identityEpoch().current();
  const quid = engine.documentScopes(id)!.document.find(binding => binding.name === "navigation")!.quid;
  assert.ok(engine.identityEpoch().issued().has(quid));
  let docCommits = 0, docWatches = 0, terminal = 0;
  const stopCommits = page.commits.observe(() => docCommits++);
  const stopWatch = picked.watch(() => docWatches++);
  const stopRetirement = observe_library_retirement_internal(page, () => {
    assert.equal(map.doc("page"), undefined);
    assert.deepEqual(events("page"), []);
    terminal++;
  });
  const accepted: number[] = [];
  map.commits.observe(commit => accepted.push(commit.rev));

  const commit = retire(["page"]);
  assert.equal(commit.rev, 1);
  assert.equal(commit.retirement?.libraries[0]?.identity, id);
  assert.deepEqual(commit.retirement?.queries, []);
  assert.equal(terminal, 1);
  assert.equal(engine.libraryBinding(id), undefined);
  assert.equal(engine.maintainedCoordinates("page"), undefined);
  for (const read of [() => engine.root(id), () => engine.documentOverlay(id), () => engine.documentScopes(id),
    () => engine.stylesheet(id), () => page.root(), () => picked.snap()]) assert.throws(read, /another map authority/);
  assert.equal(nav.active, false);
  assert.equal(nav.snap(), undefined);
  assert.equal(peerNav.active, true);
  assert.equal(engine.libraryBinding(peerBinding.identity), peerBinding);
  assert.equal(engine.stylesheet(peerBinding.identity), peerStyles);
  assert.deepEqual(events("peer"), peerEvents);
  assert.equal(engine.identityEpoch().current(), epoch);
  assert.ok(engine.identityEpoch().issued().has(quid));
  assert.equal(map.queries.read(active), detachedQuery);
  assert.equal(map.queries.read(retained)?.scalar(), deckData.json.secret);
  assert.ok(map.parts.must("components").navigation);
  assert.throws(() => map.restore(material), /current Library topology/);
  assert.throws(() => engine.restoreLibraries(material), /current Library topology/);
  assert.throws(() => map.restore(materialCopy), /current Library topology/);
  assert.deepEqual(accepted, [1]);

  const beforePrivateCut = map.capture();
  const oldQuery = query(active);
  const pending = engine.prepare([]);
  const privateCommit = retire([], [active]);
  assert.deepEqual([privateCommit.changed, privateCommit.prevRev, privateCommit.rev], [false, 1, 1]);
  assert.deepEqual(privateCommit.retirement?.queries, [oldQuery]);
  assert.throws(() => engine.accept(pending), /stale/);
  assert.throws(() => map.restore(beforePrivateCut), /current captured Query lifetimes/);
  assert.equal(map.queries.read(active), undefined);
  assert.equal(map.queries.read(other, ["id"])?.scalar(), "title");
  assert.deepEqual(accepted, [1]);
  map.data.must("peerState").at(["currentSlide"]).set(3);
  assert.match(peer.hson(), /<code language="html"/);
  assert.equal(peerNav.active, true);
  const compatible = map.capture();
  map.data.must("peerState").at(["currentSlide"]).set(1);
  map.restore(compatible);
  assert.deepEqual(map.capture(), compatible);
  assert.equal(nav.active, false);
  assert.deepEqual([docCommits, docWatches, terminal], [0, 1, 1]);
  assert.deepEqual(detachedQuery.materialize(), deckData.json.slides[0]);
  assert.deepEqual(detachedData, deckState.json);
  assert.deepEqual(material, materialCopy);
  assert.ok(detachedDoc.$_content.length > 0);
  stopCommits(); stopWatch(); stopRetirement();
});


test("retire Document, private Data and Query atomically, then readmit equal names as new lifetimes", () => {
  const { map, engine, binding, query, retire, events } = fixture();
  const page = map.doc.must("page"), state = map.data.must("deckState");
  const path = state.at(["currentSlide"]), nav = page.q("navigation")!;
  const oldDocument = binding("page"), oldState = binding("deckState"), oldQuery = query(active);
  const before = map.capture();
  const oldQuid = engine.documentScopes(oldDocument.identity)!.document.find(binding => binding.name === "navigation")!.quid;
  const staged = make_livemap_staged_writer(engine);
  const stagedDoc = staged.writer.doc.must("page").at(page.q("page")!.path()!).asElement();
  const stagedData = staged.writer.data.must("deckState").at(["currentSlide"]);
  stagedDoc.attrs.set("title", "first pass");
  stagedData.set(2);
  const oldWrites = staged.writes();
  let watched = 0, fed = 0, documentPositions = 0;
  const closeWatch = path.watch(() => watched++);
  const closeFeed = path.feed(() => fed++);
  const closeDoc = page.commits.observe(() => documentPositions++);
  const observations: string[][] = [];
  map.commits.observe(() => observations.push([map.doc("page")?.mode ?? "missing", map.data("deckState")?.mode ?? "missing",
    map.queries.read(active) === undefined ? "missing" : "present"]));
  const commit = retire(["page", "deckState"], [active]);
  assert.deepEqual(commit.retirement, { libraries: [oldDocument, oldState], queries: [oldQuery] });
  assert.deepEqual(observations, [["missing", "missing", "missing"]]);
  assert.deepEqual(events("page"), []);
  assert.equal(map.queries.read(retained)?.scalar(), deckData.json.secret);

  const dynamicMap: LiveMap = map;
  const admitted = dynamicMap.admit(privateDeck);
  assert.equal(admitted.commit.rev, commit.rev + 1);
  assert.notEqual(map.doc.must("page"), page);
  assert.notEqual(map.data.must("deckState"), state);
  assert.notEqual(binding("page").identity, oldDocument.identity);
  assert.notEqual(binding("deckState").identity, oldState.identity);
  assert.notEqual(query(active).lifetime, oldQuery.lifetime);
  assert.equal(nav.active, false);
  const nextQuid = engine.documentScopes(binding("page").identity)!.document.find(binding => binding.name === "navigation")!.quid;
  assert.notEqual(nextQuid, oldQuid);
  assert.throws(() => map.restore(before), /current Library topology/);
  assert.throws(() => engine.commit(oldWrites), /another map authority/);
  assert.throws(() => stagedDoc.attrs.set("title", "second pass"), /another map authority/);
  assert.throws(() => stagedData.set(2), /another map authority/);
  for (const read of [() => path.snap(), () => page.root(), () => path.set(1), () => page.at([]).snap(),
    () => path.watch(() => {}), () => page.commits.observe(() => {})]) assert.throws(read, /another map authority/);
  assert.throws(() => engine.prepareRetirement({ libraries: [oldDocument], queries: [] }), /current Library binding/);
  assert.throws(() => engine.prepareRetirement({ libraries: [], queries: [oldQuery] }), /stale lifetime/);
  assert.equal(map.queries.read(active, ["id"])?.scalar(), "title");
  assert.ok(events("page").length > 0);
  let newFeed = 0;
  const closeNew = map.data.must("deckState").at(["currentSlide"]).feed(() => newFeed++);
  map.data.must("deckState").at(["currentSlide"]).set(1);
  assert.equal(newFeed, 1);
  assert.equal(map.queries.read(active, ["id"])?.scalar(), "intro");
  assert.equal(map.queries.read(other, ["id"])?.scalar(), "title");
  assert.deepEqual([watched, fed, documentPositions], [1, 0, 0]);
  staged.close(); closeWatch(); closeFeed(); closeDoc(); closeNew();
});

test("invalid removal leaves roots, dependencies, identities and observations unchanged", () => {
  const { map, engine, binding, query, retire, events } = fixture();
  const unrelated = fixture();
  const before = map.capture(), result = map.queries.read(active), issued = engine.identityEpoch().issued();
  const page = map.doc.must("page"), nav = page.q("navigation")!, peerBinding = binding("peer");
  const style = engine.stylesheet(peerBinding.identity), descriptors = events("page");
  let commits = 0;
  map.commits.observe(() => commits++);
  const invalid: LiveMapAggregateWrite = { target: engine.target(binding("peerState").identity, ["currentSlide"]),
    kind: "splice", start: 0, deleteCount: 1, items: [] };
  const valid: LiveMapAggregateWrite = { target: invalid.target, kind: "set", value: 1 };
  const rejected = (attempt: () => unknown, reason: RegExp) => {
    assert.throws(attempt, reason);
    assert.deepEqual(map.capture(), before);
    assert.equal(map.queries.read(active), result);
    assert.equal(engine.identityEpoch().issued(), issued);
    assert.equal(engine.stylesheet(peerBinding.identity), style);
    assert.deepEqual(events("page"), descriptors);
    assert.equal(nav.active, true);
    assert.equal(commits, 0);
  };
  rejected(() => retire(["deckState"]), /required source or path/);
  rejected(() => retire(["deckData"]), /required source or path/);
  rejected(() => retire([], [active]), /unknown maintained reference root/i);
  rejected(() => retire(["components"]), /Unknown Part collection/);
  rejected(() => engine.prepareRetirement({ libraries: [binding("page"), unrelated.binding("deckState")], queries: [] }), /current Library binding/);
  rejected(() => engine.prepareRetirement({ libraries: [binding("page"), binding("page")], queries: [] }), /distinct current Library binding/);
  rejected(() => engine.prepareRetirement({ libraries: [binding("page")], queries: [query(active), unrelated.query(other)] }), /stale lifetime/);
  rejected(() => retire(["page", "deckState"], [active], [valid, invalid]), /array/i);
  rejected(() => retire(["page", "peerState"], [active, other], [valid]), /targets a selected Library/);
});


test("a surviving Document may remove its consuming occurrence in the same transaction", () => {
  const { map, engine, binding, retire, events } = fixture();
  const page = map.doc.must("page"), peer = map.doc.must("peer");
  const current = page.q("current")!, nav = page.q("navigation")!, pageBinding = binding("page");
  const staged = make_livemap_staged_writer(engine);
  staged.writer.doc.must("page").at(current.path()!).delete();
  staged.writer.data.must("peerState").at(["currentSlide"]).set(2);
  const writes = staged.writes();
  staged.close();

  const oldEvents = events("page").length;
  const commit = retire(["deckState"], [active], writes);
  assert.equal(commit.rev, 1);
  assert.equal(binding("page"), pageBinding);
  assert.equal(current.active, false);
  assert.equal(nav.active, true);
  assert.equal(map.queries.read(active), undefined);
  assert.ok(events("page").length > 0 && events("page").length < oldEvents);
  assert.match(peer.hson(), /H.S.O.N/);
});

test("retirement requires an unmanaged map at preparation and acceptance", () => {
  const locus = hsonLiveMap.locus.create(deck), owned = internal_livemap_aggregate_authority(locus_map_internal(locus));
  try {
    const library = owned.libraryBindings().find(binding => binding.name === "page")!;
    assert.throws(() => owned.prepareRetirement({ libraries: [library], queries: [] }), /exclusive Locus authority/);
    assert.equal(owned.libraryBinding(library.identity), library);
    assert.equal(locus.rev, 0);
  } finally { locus.dispose(); }

  const { map, engine, binding } = fixture();
  const localSelection = { libraries: [binding("page")], queries: [] };
  const pending = engine.prepareRetirement(localSelection);
  assert.throws(() => engine.prepareHostedPublication(pending), /publication evidence is unavailable/);
  const owner = {};
  engine.claimManagement(owner);
  try { assert.throws(() => engine.accept(pending), /stale|management position changed/); }
  finally { engine.releaseManagement(owner); }
  const beforeBatch = engine.prepareRetirement(localSelection);
  assert.throws(() => map.batch(() => engine.accept(beforeBatch)), /stale|active batch/);
  assert.equal(map.rev, 0);
  assert.ok(map.doc("page"));
});

test("reentrant retirement preserves the older accepted operation's Library coordinate", () => {
  const { map, retire } = fixture();
  const state = map.data.must("deckState");
  const operations: string[][] = [];
  const stopFirst = map.commits.observe(commit => {
    if (commit.rev === 1) retire(["page", "deckState"], [active]);
  });
  const stopSecond = map.commits.observe(commit => operations.push(commit.operations.map(entry => entry.library)));
  state.at(["currentSlide"]).set(1);
  assert.deepEqual(operations, [["deckState", "page", "page"], []]);
  assert.equal(map.rev, 2);
  assert.equal(map.doc("page"), undefined);
  stopFirst(); stopSecond();
});
