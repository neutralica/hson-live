import assert from "node:assert/strict";
import { test } from "node:test";
import { Hson, hsonLiveMap, read_transform_error_details } from "../src/index.ts";
import { observe_authored_query, parse_authored_query } from "../src/internal/authored-queries.ts";
import { discover_hson_tagged_templates } from "../src/internal/embedded-hson/discover-hson-tagged-templates.ts";

const firstSlide = Hson.query`
<hson:query
  ?{deckData «slides.0»}
>
`;

const activeSlide = Hson.query`
<hson:query
  data:slides=?{deckData «slides»}
  num:current=?{deckState «currentSlide»}
  <pick
    for::ix=^{slides}
    where={^{ix} IS ^{current}}
  >
>
`;

function deck_sources() {
  return {
    deckData: { json: { slides: [{ title: "first", column1: [{ kind: "heading", content: "one" }] },
      { title: "second", column1: [{ kind: "paragraph", content: "two" }] }] } },
    deckState: { json: { currentSlide: 0 } },
  };
}

test("the approved Deck Query selects each complete canonical slide and follows edits without index changes", () => {
  const map = hsonLiveMap.create({ ...deck_sources(), presentation: { queries: { activeSlide, firstSlide } } });
  const active = () => map.queries.read("presentation/activeSlide")!;
  const first = active();
  assert.deepEqual(map.queries.names(), ["presentation/activeSlide", "presentation/firstSlide"]);
  assert.ok(Object.isFrozen(map.queries.names()));
  assert.equal(map.queries.read("presentation/activeSlide", ["column1", 0, "content"])?.toHson(), '"one"');
  assert.equal(map.queries.read("presentation/activeSlide", ["column1", "0"]), undefined);
  assert.equal(map.queries.read("presentation/activeSlide", ["absent"]), undefined);
  assert.deepEqual(first.materialize(), { title: "first", column1: [{ kind: "heading", content: "one" }] });
  assert.deepEqual(map.queries.read("presentation/firstSlide")?.materialize(), first.materialize());
  assert.equal(map.rev, 0);
  map.data.must("deckState").at(["currentSlide"]).set(1);
  assert.deepEqual(active().materialize(), { title: "second", column1: [{ kind: "paragraph", content: "two" }] });
  map.data.must("deckData").at(["slides", 1, "title"]).set("edited");
  assert.deepEqual(active().materialize(), { title: "edited", column1: [{ kind: "paragraph", content: "two" }] });
  assert.equal(map.data.must("deckState").snap(["currentSlide"]), 1);
  assert.equal(first.entries()?.[0]?.[1].scalar(), "first");
  assert.ok(!map.capture().libraries.some(library => library.name === "presentation"));
});

test("ordered batch resolution accepts forward dependencies and rejects conflicting or unresolved definitions atomically", () => {
  const map = hsonLiveMap.create();
  const title = Hson.query`<hson:query ?{presentation/activeSlide «title»}>`;
  const missing = Hson.query`<hson:query ?{unknown «value»}>`;
  assert.throws(() => map.admit({ ...deck_sources(), views: { queries: { title, missing } },
    presentation: { queries: { activeSlide } } }), /Unknown Data Library/);
  assert.equal(map.rev, 0);
  assert.equal(map.queries.read("views/title"), undefined);
  assert.throws(() => map.data.must("deckData"), /unknown LiveMap Library/i);
  const receipt = map.admit({ views: { queries: { title } }, presentation: { queries: { activeSlide } }, ...deck_sources() });
  assert.equal(receipt.commit.rev, 1);
  assert.deepEqual(Object.keys(receipt.libraries).sort(), ["deckData", "deckState"]);
  assert.equal(map.queries.read("views/title")?.scalar(), "first");
  assert.throws(() => map.admit({ presentation: { queries: { activeSlide } } }), /already established/);
  const next = Hson.query`<hson:query ?{presentation/activeSlide «column1.0.content»}>`;
  const made = map.admit({ presentation: { queries: { next } } });
  assert.equal(made.commit.changed, false);
  assert.equal(made.commit.rev, 1);
  assert.equal(map.queries.read("presentation/next")?.scalar(), "one");
});

test("invalid index, missing path and wrong required kind roll back the complete candidate", () => {
  const map = hsonLiveMap.create({ ...deck_sources(), presentation: { queries: { activeSlide } } });
  const state = map.data.must("deckState").at(["currentSlide"]);
  const prior = map.queries.read("presentation/activeSlide");
  for (const index of [-0, -1, 1.5, 2, Number.MAX_SAFE_INTEGER]) {
    assert.throws(() => state.set(index), /no matching array member/);
    assert.equal(map.rev, 0);
  }
  assert.throws(() => map.batch(writer => {
    writer.data.must("deckData").at(["slides", 0, "title"]).set("unaccepted");
    writer.data.must("deckState").at(["currentSlide"]).replace("1");
  }), /requires num Data/);
  assert.throws(() => map.data.must("deckState").at(["currentSlide"]).delete(), /required source or path/);
  assert.throws(() => map.data.must("deckData").at(["slides"]).replace({ "0": { title: "wrong kind" } }), /requires an array/);
  assert.equal(map.rev, 0);
  assert.equal(map.queries.read("presentation/activeSlide"), prior);
  assert.equal(map.data.must("deckData").snap(["slides", 0, "title"]), "first");
});

test("path lowering respects canonical shape, exact object keys and quote boundaries", () => {
  const dotted = Hson.query`<hson:query ?{items «"a.b/»}"."0"."01"»}>`;
  const whole = Hson.query`<hson:query ?{items}>`;
  const literal = Hson.query`<hson:query ?{items «literal»}>`;
  assert.throws(() => Hson.query`<hson:query ?{items «array.01»}>`, /maintained|reference/i);
  const map = hsonLiveMap.create({
    items: { json: { "a.b/»}": { "0": { "01": null } }, array: ["x"], literal: "?{fake «path»}" } },
    results: { queries: { dotted, whole, literal } },
  });
  assert.equal(map.queries.read("results/dotted")?.scalar(), null);
  assert.equal(map.queries.read("results/whole")?.entries()?.[0]?.[0], "a.b/»}");
  assert.equal(map.queries.read("results/literal")?.scalar(), "?{fake «path»}");
  assert.match(Hson.document`<p "?{fake «path»}"/>`, /\?\{fake «path»\}/u);
  for (const source of [
    Hson.query`<hson:query ?{items «array."0"»}>`,
    Hson.query`<hson:query ?{items «literal."_hson_str"»}>`,
  ]) {
    assert.throws(() => map.admit({ bad: { queries: { source } } }), /required source or path/);
  }
});

test("maintained addresses admit optional horizontal and vertical whitespace before a guillemet path", () => {
  const adjacent = Hson.query`<hson:query ?{items/selected«value»}>`;
  const tabbed = Hson.query`<hson:query ?{items/selected	«value»}>`;
  const spaced = Hson.query`<hson:query ?{items/selected  «value»}>`;
  const split = Hson.query`<hson:query ?{items/selected
«value»}>`;
  const map = hsonLiveMap.create({
    input: { json: { value: 7 } }, items: { queries: { selected: Hson.query`<hson:query ?{input}>` } },
    output: { queries: { adjacent, tabbed, spaced, split } },
  });
  for (const name of ["adjacent", "tabbed", "spaced", "split"]) assert.equal(map.queries.read("output/" + name)?.scalar(), 7);
  assert.throws(() => Hson.query`<hson:query ?{input [value]}>`, /maintained reference/);
  assert.throws(() => Hson.query`<hson:query ?{items /selected «value»}>`, /maintained reference/);
});

test("nested Parts forward direct maintained scalar operands without rescanning the result", () => {
  const map = hsonLiveMap.create({
    input: { json: { label: "?{unbound}", amount: 7 } },
    parts: { parts: {
      wrapper: { document: Hson.document`<hson:part:main <hson-part lib:at=parts/leaf :label:str=?{input«label»} :amount:num=?{input «amount»}/>/>` },
      leaf: { document: Hson.document`<hson:part:p str:l=%{label} num:n=%{amount} "^{l}:^{n}"/>` },
    } },
    page: { document: Hson.document`<hson-part lib:at=parts/wrapper/>` },
  });
  assert.match(map.doc.must("page").render(), /\?\{unbound\}:7/);
  map.data.must("input").at(["amount"]).set(8);
  map.data.must("input").at(["label"]).set("^{alsoUnbound}");
  assert.match(map.doc.must("page").render(), /\^\{alsoUnbound\}:8/);
  assert.throws(() => map.data.must("input").at(["amount"]).replace("8"), /does not satisfy num/);
  assert.equal(map.data.must("input").at(["amount"]).snap(), 8);
});

test("pick selects the first match in canonical order and uses exact scalar equality", () => {
  const any = Hson.query`<hson:query data:items=?{state «objects»} num:expected=?{state «desired»}
    <pick for::ix=^{items} where={^{expected} IS ^{expected}}>>`;
  const scalar = Hson.query`<hson:query data:items=?{state «scalars»} num:expected=?{state «desired»}
    <pick for:item=^{items} where={^{item} IS ^{expected}}>>`;
  const map = hsonLiveMap.create({
    state: { json: { objects: [{ name: "first" }, { name: "second" }], scalars: ["0", -0, 0, 0], desired: 0 } },
    results: { queries: { any, scalar } },
  });
  assert.deepEqual(map.queries.read("results/any")?.materialize(), { name: "first" });
  assert.ok(Object.is(map.queries.read("results/scalar")?.scalar(), 0));
  map.data.must("state").at(["desired"]).set(-0);
  assert.ok(Object.is(map.queries.read("results/scalar")?.scalar(), -0));
  assert.throws(() => map.data.must("state").at(["desired"]).set(2), /no matching/);
});

test("Query syntax diagnostics and editor evidence use the authored UTF-16 source", () => {
  const head = "// 😀\r\n<hson:query data:rows=?{rows} num:current=?{state} ";
  const body = "<pick for::ix=^{rows} where={^{ix} IS ^{unknown}}>>";
  const source = head + body;
  assert.throws(() => parse_authored_query(source), error => {
    const details = read_transform_error_details(error);
    return details?.code === "HSON_QUERY_SOURCE_INVALID" && details.source?.index === source.indexOf("unknown");
  });
  assert.throws(() => parse_authored_query("<hson:query ?{data}/>"), /Expected ">"/);
  assert.throws(() => parse_authored_query("<hson:query result=?{data}>"), /Query locals/);
  assert.throws(() => parse_authored_query("<hson:query <select at=?{data} index=0>>"), /Expected pick/);
  assert.deepEqual(observe_authored_query(source).map(({ start, end }) => source.slice(start, end)),
    ["hson:query", "?{rows}", "?{state}", "pick", "^{rows}", "^{ix}", "IS", "^{unknown}"]);
  const host = 'import { Hson } from "hson-live";\nconst result = Hson.query`' + source + '`;';
  assert.equal(discover_hson_tagged_templates("/tmp/query-example.ts", host).sources[0]?.authoringKind, "query");
});

test("Locus accepts private Query-only admission and later source-only writes without changing public topology", async () => {
  const locus = hsonLiveMap.locus.create(deck_sources());
  const revision = locus.rev;
  const inspection = locus.queries;
  try {
    assert.deepEqual(inspection.names(), []);
    await locus.admit({ presentation: { queries: { activeSlide } } });
    assert.deepEqual(inspection.names(), ["presentation/activeSlide"]);
    const prior = inspection.read("presentation/activeSlide", ["title"]);
    assert.equal(prior?.scalar(), "first");
    assert.equal(locus.rev, revision);
    await locus.stage(writer => {
      writer.data.must("deckState").at(["currentSlide"]).set(1);
      assert.equal(inspection.read("presentation/activeSlide", ["title"])?.scalar(), "first");
    });
    assert.equal(locus.rev, revision + 1);
    assert.equal(inspection.read("presentation/activeSlide", ["title"])?.scalar(), "second");
    await assert.rejects(locus.stage(writer => { writer.data.must("deckState").at(["currentSlide"]).set(3); }), /no matching/);
    assert.equal(inspection.read("presentation/activeSlide", ["title"])?.scalar(), "second");
    assert.equal(prior?.scalar(), "first");
    assert.equal(locus.rev, revision + 1);
  } finally { locus.dispose(); }
  assert.throws(() => inspection.names(), /Disposed Locus/);
  assert.throws(() => inspection.read("presentation/activeSlide"), /Disposed Locus/);
});

test("Query authoring evidence follows the runtime scopes without changing admission", () => {
  const query = '<hson:query data:items=?{data «items»} num:target=?{data «target»} <pick for::items=^{items} where={^{items} IS ^{target}}>>';
  const evidence = (text: string) => observe_authored_query(text, "construct")
    .filter(span => span.role === "read" || span.role === "local").map(span => [text.slice(span.start, span.end), span.binding]);
  assert.deepEqual(evidence(query), [["^{items}", "binding"], ["^{items}", "iterationName"], ["^{target}", "binding"]]);
  const map = hsonLiveMap.create({ data: { json: { items: ["first", "second"], target: 1 } },
    picks: { queries: { selected: Hson.query`<hson:query data:items=?{data «items»} num:target=?{data «target»} <pick for::items=^{items} where={^{items} IS ^{target}}>>` } } });
  assert.equal(map.queries.read("picks/selected")?.scalar(), "second");
  const unresolved = query.replace("where={^{items}", "where={^{unknown}");
  assert.deepEqual(evidence(unresolved), [["^{items}", "binding"], ["^{unknown}", undefined], ["^{target}", "binding"]]);
  assert.throws(() => parse_authored_query(unresolved), /Unknown Query predicate binding/);
  const selfReference = '<hson:query data:items=^{items} ^{items}>';
  assert.deepEqual(evidence(selfReference), [["^{items}", undefined]]);
  assert.throws(() => parse_authored_query(selfReference), /previously bound local/);
});

test("predicate admission distinguishes legacy names, incomplete operands, and exact source ranges", () => {
  const header = '<hson:query arr:rows=?{rows} bool:true=?{state} <pick for:r=^{rows} where=';
  for (const condition of ["{r IS true}", "{^{r?} IS true}", "{^{r.01} IS true}", "{true IS true}", "{^{r} == true}",
    "{^{r} IS Infinity}", '{^{r} IS <"x">}', "{^{r} I}", "{^{r} IS ", "{^{r} IS true", '{^{r} IS "no']) {
    assert.throws(() => parse_authored_query(header + condition + ">>"), condition);
  }
  const partial = header + '{^{r."a.b".0} IS ';
  const facts = observe_authored_query(partial, "construct").flatMap(span => span.predicate ? [span.predicate] : []);
  assert.deepEqual(facts.map(fact => fact.role), ["open", "left", "operator", "right"]);
  const left = facts[1]!;
  assert.ok("segments" in left);
  assert.deepEqual(left.segments?.filter(segment => ["root", "key", "index"].includes(segment.kind))
    .map(segment => partial.slice(segment.start, segment.end)), ["r", '"a.b"', "0"]);
  const right = facts[3]!;
  assert.ok("occupancy" in right && right.occupancy === "empty" && !right.confirmed);
  assert.equal(facts[2]?.owner.start, partial.indexOf("where"));
});
