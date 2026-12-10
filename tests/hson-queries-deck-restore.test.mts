import assert from "node:assert/strict";
import { test } from "node:test";
import { Hson, hsonLiveMap } from "../src/index.ts";
import { internal_livemap_aggregate_authority } from "../src/api/livemap/livemap.internal.ts";
import { locus_map_internal } from "../src/internal/governor-maps.ts";
import { decode_hosted_root, encode_hosted_root } from "../src/api/livemap/livemap.hosted.ts";
import { parse_authored_document_library } from "../src/api/livemap/livemap.document.quad-authoring.ts";
import { is_Node } from "../src/core/node-guards.ts";
import { admit_projected_value } from "../src/core/projected-value-admission.ts";
import { materialize_projected_value } from "../src/core/projected-value-materialization.ts";
import { projected_value_from_hson_node, projected_value_to_hson_root } from "../src/core/projected-value-graph.ts";
import { deck } from "./fixtures/hson-queries-deck.mts";

const { deckData, deckState, components, presentation } = deck;
const localDeck = { deckData: { json: deckData.json }, deckState: { json: deckState.json },
  components: { parts: components.parts }, presentation, page: { document: deck.page.document } };

const page = (value: ReturnType<typeof hsonLiveMap.create>) => value.doc.must("page");
const selected = (map: ReturnType<typeof hsonLiveMap.create>) => map.queries.read("presentation/activeSlide")?.materialize();
const snapshotState = (locus: ReturnType<typeof hsonLiveMap.locus.create>) => locus.cut({ data: ["deckState"], documents: ["page"] });

test("a compatible local restore rebinds maintained regions and rejects inconsistent candidates", () => {
  const map = hsonLiveMap.create(localDeck);
  const state = map.data.must("deckState");
  const exact = map.capture();
  const detached = structuredClone(exact);
  const initial = page(map).hson();
  const initialOccurrence = page(map).q("current")!;
  state.at(["currentSlide"]).set(1);
  const subsequent = map.capture();
  const oldOccurrence = page(map).q("current")!;
  const wrong = { ...detached, libraries: detached.libraries.map(entry => entry.name === "deckState"
    ? subsequent.libraries.find(value => value.name === entry.name)! : entry) };
  assert.throws(() => map.restore(wrong), /maintained region disagrees/i);
  assert.equal(map.rev, 1);
  assert.equal(oldOccurrence.active, true);
  state.at(["currentSlide"]).set(2);
  map.restore(detached);
  assert.equal(map.rev, exact.revision);
  assert.deepEqual(map.capture(), exact);
  assert.equal(page(map).hson(), initial);
  assert.equal(state.snap(["currentSlide"]), 0);
  assert.deepEqual(selected(map), deck.deckData.json.slides[0]);
  assert.equal(initialOccurrence.active, false);
  assert.equal(oldOccurrence.active, false);
  state.at(["currentSlide"]).set(3);
  assert.match(page(map).hson(), /<code language="html"/);
});

test("trusted configuration reconstructs omitted material and validates supplied derived state", async () => {
  const source = hsonLiveMap.locus.create(deck);
  try {
    await source.stage(writer => writer.data.must("deckState").at(["currentSlide"]).set(3));
    const both = structuredClone(snapshotState(source));
    const dataOnly = structuredClone(source.cut({ data: ["deckState"] }));
    const stale = structuredClone(both);
    const baseline = hsonLiveMap.locus.create(deck);
    try {
      const wrongIndex = snapshotState(baseline).libs.libraries.find(entry => entry.name === "deckState")!;
      const wrong = { ...stale, libs: { ...stale.libs, libraries: stale.libs.libraries.map(entry => entry.name === "deckState" ? wrongIndex : entry) } };
      assert.throws(() => hsonLiveMap.locus.create(deck, { restore: wrong }), /maintained region disagrees/i);
      const wrongStyles = { ...stale, libs: { ...stale.libs, libraries: stale.libs.libraries.map(entry =>
        entry.name === "page" ? { ...entry, css: { ...entry.css!, entries: entry.css!.entries.map(style =>
          style.kind === "rule" ? { ...style, declarations: style.declarations.map(([key, value]) =>
            [key, key === "color" ? "pink" : value] as const) } : style) } } : entry) } };
      assert.throws(() => hsonLiveMap.locus.create(deck, { restore: wrongStyles }), /maintained Part styles disagree/i);
    } finally { baseline.dispose(); }
    for (const restore of [both, dataOnly]) {
      const recovered = hsonLiveMap.locus.create(deck, { restore });
      try {
        const map = locus_map_internal(recovered);
        assert.match(page(map).hson(), /<code language="html"/);
        assert.deepEqual(selected(map), deck.deckData.json.slides[3]);
        assert.equal(recovered.rev, 0, "fresh reconstruction begins its own runtime position");
        await recovered.stage(writer => writer.data.must("deckState").at(["currentSlide"]).set(2));
        assert.match(page(map).hson(), /H.S.O.N/);
        assert.doesNotMatch(page(map).hson(), /<code/);
      } finally { recovered.dispose(); }
    }
  } finally { source.dispose(); }
});

test("retiring a consumer permits producer retirement and a trusted capture can restore the consumer", () => {
  const map = hsonLiveMap.create(localDeck), authority = internal_livemap_aggregate_authority(map);
  const capture = map.capture(), shell = page(map).q("current");
  assert.ok(shell);
  const path = shell.path();
  assert.ok(path);
  page(map).at(path).delete();
  const lifetime = authority.queryLifetime("presentation/activeSlide");
  assert.ok(lifetime);
  const retirement = authority.prepareQueryChanges([{ kind: "retire", name: "presentation/activeSlide", lifetime }]);
  authority.accept(retirement);
  assert.equal(map.queries.read("presentation/activeSlide"), undefined);
  assert.throws(() => map.restore(capture), /unknown maintained reference root/i);
  map.admit({ presentation: deck.presentation });
  map.restore(capture);
  assert.equal(shell.active, false);
  map.data.must("deckState").at(["currentSlide"]).set(2);
  assert.match(page(map).hson(), /H.S.O.N/);
});

test("the original local capture retains an occurrence's recorded coordinates across movement", () => {
  const map = hsonLiveMap.create(localDeck), document = page(map), shell = document.q("page")!;
  const before = map.capture(), initial = document.q("current")!, original = document.hson();
  assert.ok(shell.path());
  shell.move(0, 1);
  assert.equal(initial.active, true);
  assert.notEqual(document.hson(), original);
  assert.throws(() => map.restore(structuredClone(before)), /maintained (?:region requires an admitted|region disagrees|Part scope disagrees)/i);
  map.restore(before);
  assert.equal(initial.active, false);
  map.data.must("deckState").at(["currentSlide"]).set(2);
  assert.match(document.hson(), /H.S.O.N/);
});

test("a same-process Locus cut cannot silently lose a dynamically established maintained occurrence", async () => {
  const config = { ...deck, page: { access: "shared", document: Hson.document`<html <head/> <body <main/>/>/>` } } as const;
  const locus = hsonLiveMap.locus.create(config);
  try {
    const node = parse_authored_document_library('<hson-part at=components/slide slide:data=?{presentation/activeSlide}/>').root.$_content[0];
    assert.ok(is_Node(node));
    await locus.stage(writer => writer.doc.must("page").at([1, 0]).asElement().insert(0, node));
    const capture = snapshotState(locus);
    assert.throws(() => hsonLiveMap.locus.create(config, { restore: capture }), /do not establish every maintained Part/i);
    const verified = hsonLiveMap.locus.create({ ...config, page: { access: "shared", document:
      Hson.document`<html <head/> <body <main <hson-part at=components/slide slide:data=?{presentation/activeSlide}/>/>/>/>` } },
    { restore: capture });
    try {
      await verified.stage(writer => writer.data.must("deckState").at(["currentSlide"]).set(2));
      assert.match(page(locus_map_internal(verified)).hson(), /H.S.O.N/);
    } finally { verified.dispose(); }
  } finally { locus.dispose(); }
});

test("restore rejects a stripped maintained text namespace", () => {
  const map = hsonLiveMap.create({
    d: { json: { title: "Visible" } },
    parts: { parts: {
      card: { kind: "document", document: Hson.document`<section hson:part <p @:title "?{d «title»}"/>/>` },
    } },
    page: { document: Hson.document`<hson-part @:card at=parts/card/>` },
  });
  const saved = map.capture();
  const stripped = { ...saved, libraries: saved.libraries.map(entry => entry.name === "page"
    ? { ...entry, scopes: { ...entry.scopes!, occurrences: entry.scopes!.occurrences.map(scope => ({ ...scope, bindings: [] })) } }
    : entry) };
  assert.throws(() => map.restore(stripped), /maintained Part scope disagrees/i);
  assert.ok(map.doc.must("page").q("card")?.q("title")?.active);
});

test("restore rejects missing or additional authored Events inside a maintained region", () => {
  const map = hsonLiveMap.create(localDeck);
  const saved = map.capture();
  const system = saved.libraries.at(-1)!;
  const original = materialize_projected_value(projected_value_from_hson_node(decode_hosted_root(system.root)));
  assert.ok(original && typeof original === "object" && "descriptors" in original && Array.isArray(original.descriptors));
  const heading = original.descriptors.find(descriptor => descriptor && typeof descriptor === "object" && "key" in descriptor && descriptor.key === "READ_BLOCK");
  assert.ok(heading && typeof heading === "object" && !Array.isArray(heading));
  for (const descriptors of [
    original.descriptors.filter(descriptor => descriptor !== heading),
    [...original.descriptors, { ...heading, id: "extra", key: "STALE_ACTION", payload: { marker: "PRIVATE_STALE_EVENT" } }],
  ]) {
    const root = encode_hosted_root(projected_value_to_hson_root(admit_projected_value({ descriptors })));
    assert.throws(() => map.restore({ ...saved, libraries: [...saved.libraries.slice(0, -1), { ...system, root }] }), /Part Events disagree/i);
    assert.equal(map.rev, 0);
  }
});

test("restore rejects a removed receiving alias for a maintained Deck region", () => {
  const map = hsonLiveMap.create(localDeck);
  const saved = map.capture();
  const stripped = { ...saved, libraries: saved.libraries.map(entry => entry.name === "page"
    ? { ...entry, scopes: { ...entry.scopes!, document: entry.scopes!.document.filter(binding => binding.name !== "current") } }
    : entry) };
  assert.throws(() => map.restore(stripped), /maintained Part scope disagrees/i);
  assert.ok(page(map).q("current")?.active);
});
