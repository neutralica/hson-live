import assert from "node:assert/strict";
import test from "node:test";
import { Hson, hsonLiveMap, hsonTransform } from "../src/index.js";
import { observe_element_header } from "../src/api/transform/parsers/tokenize-hson.js";
import { authored_event_args, parse_named_document_event } from "../src/internal/authored-events.js";
import { observe_authored_query, parse_authored_query } from "../src/internal/authored-queries.js";
import { is_Node } from "../src/core/node-guards.js";
import { part_bare_operand, part_literal_sigils } from "../src/internal/part-scalar-source.js";
import { ordered_projected_array, ordered_projected_object } from "../src/core/ordered-projected-value.js";

function authored<T>(tag: (strings: TemplateStringsArray) => T, source: string): T {
  return tag(Object.freeze(Object.assign([source], {raw: Object.freeze([source])})));
}

function render(part: ReturnType<typeof Hson.part>, query?: ReturnType<typeof Hson.query>) {
  return hsonLiveMap.create({
    ui: {parts: {part}},
    page: {document: "<hson-part lib:at=ui/part/>"},
    ...(query === undefined ? {} : {view: {queries: {selected: query}}}),
  }).doc.must("page").render().replace(/<!--.*?-->/g, "");
}

test("eligible scalar bindings and outgoing operands agree on kind and textual identity", () => {
  for (const [kind, operand, value, wrong] of [
    ["str", '"foo"', "foo", "123"],
    ["str", '""', "", "false"],
    ["str", '"123"', "123", "123"],
    ["num", "16", 16, '"16"'],
    ["num", "-0", -0, '"-0"'],
    ["bool", "false", false, '"false"'],
  ] as const) {
    const text = Object.is(value, -0) ? "-0" : String(value);
    const declaration = `${kind}:x=${operand}`;
    const query = authored(Hson.query, `<hson:query ${declaration} ^{x}>`);
    assert.ok(render(authored(Hson.part, `<i hson:part ${declaration} "value:^{x}"/>`)).includes(`<i>value:${text}</i>`));
    assert.ok(render(Hson.part`<i hson:part "value:?{view/selected}"/>`, query).includes(`<i>value:${text}</i>`));
    const event = parse_named_document_event(`<hson:event on:click ${declaration} :value:${kind}=${operand}>`);
    assert.deepEqual(event.bindings[0]?.operand, {kind: "literal", value});
    assert.deepEqual(event.args[0]?.operand, {kind: "literal", value});
    assert.equal(authored(Hson.document, `<hson-part lib:at=ui/item :value:${kind}=${operand}/>`),
      `<hson-part lib:at=ui/item :value:${kind}=${operand}/>`);
    for (const [tag, source] of [
      [Hson.part, `<i hson:part ${kind}:x=${wrong}/>`],
      [Hson.query, `<hson:query ${kind}:x=${wrong} ^{x}>`],
      [Hson.event, `<hson:event on:click :value:${kind}=${wrong}>`],
      [Hson.document, `<hson-part lib:at=ui/item :value:${kind}=${wrong}/>`],
    ] as const) assert.throws(() => authored<unknown>(tag, source), source);
  }
});

test("bare references preserve the value kind and quotes construct text", () => {
  for (const [source, expected] of [['^{x}', 'Deck'], ['"^{x}"', 'Deck'], ['"Title: ^{x}"', 'Title: Deck']] as const) {
    const querySource = `<hson:query str:x="Deck" str:y=${source} ^{y}>`;
    assert.ok(render(authored(Hson.part, `<i hson:part str:x="Deck" str:y=${source} "^{y}"/>`)).includes(`<i>${expected}</i>`));
    assert.ok(render(Hson.part`<i hson:part "?{view/selected}"/>`, authored(Hson.query, querySource)).includes(`<i>${expected}</i>`));
    const event = parse_named_document_event(`<hson:event on:click :y:str=${source}>`);
    const packet = authored_event_args(event.args, () => "Deck", message => { throw new Error(message); }, () => {});
    assert.deepEqual(packet.data, ordered_projected_object([["y", expected]]));
    const reads = observe_authored_query(querySource, "construct").filter(span => span.role === "read");
    assert.deepEqual(reads.map(span => querySource.slice(span.start, span.end)), ["^{x}", "^{y}"]);
    assert.equal(querySource.slice(reads[0]?.declaration?.start, reads[0]?.declaration?.end), "x");
  }
  assert.throws(() => Hson.event`<hson:event on:key:down :x:str="Key ^{key.key}">`, /whole|entire/);
  assert.throws(() => render(
    Hson.part`<i hson:part "?{view/selected}"/>`, Hson.query`<hson:query num:x=16 str:y=^{x} ^{y}>`), /requires str/);
  const incomplete = '<hson:query str:x="Deck" str:y="Title: ^{x}';
  const spans = observe_authored_query(incomplete, "construct");
  assert.deepEqual(spans.filter(span => span.role === "binding").map(span => incomplete.slice(span.start, span.end)), ["x", "y"]);
  assert.equal(spans.some(span => span.role === "terminator"), false);
  const nested = parse_authored_query('<hson:query str:x="Value: ?{data «title» OR "Untitled"}" ^{x}>');
  assert.equal(nested.locals[0]?.operand.kind, "interpolation");
});

test("braced Data preserves nested scalar and structure identity across producers and readers", () => {
  const value = Hson.data.parse`<name "01" count -0 items «false, <empty <> nested «»>»>`;
  const part = Hson.part`<p hson:part obj:payload=%{payload} "^{payload.name}:^{payload.count}:^{payload.items.0}"/>`;
  const map = hsonLiveMap.create({ui: {parts: {part}}});
  const written = map.parts.ui.part.write({payload: value});
  const authoredSource = Hson.document`<hson-part lib:at=ui/part :payload:obj={${value.toHson()}}/>`;
  map.admit({written: {document: written}, authoredSource: {document: authoredSource}});
  assert.equal(map.doc.must("written").render(), map.doc.must("authoredSource").render());
  assert.match(map.doc.must("authoredSource").render(), /<p>01:-0:false<\/p>/);
  const attrs = observe_element_header(authoredSource);
  assert.equal(attrs.items.find(item => item.name === ":payload:obj")?.value?.form, "structured");
  assert.throws(() => Hson.document`<hson-part lib:at=ui/part :payload:obj={${'<name "01"> extra'}}/>`);
  assert.throws(() => Hson.document`<hson-part lib:at=ui/part :payload:obj={${""}}/>`);
  const event = parse_named_document_event('<hson:event on:click obj:x={<count -0 list «false,»>} :x:obj=^{x}>');
  assert.deepEqual(event.bindings[0]?.operand, {kind: "literal", value: ordered_projected_object([["count", -0], ["list", ordered_projected_array([false])]])});
  assert.match(render(Hson.part`<i hson:part obj:x={<count -0 list «false»>} "^{x.count}:^{x.list.0}"/>`), /<i>-0:false<\/i>/);
  const query = Hson.query`<hson:query obj:x={<count -0 list «false»>} str:y="^{x.count}:^{x.list.0}" ^{y}>`;
  assert.match(render(Hson.part`<i hson:part "?{view/selected}"/>`, query), /<i>-0:false<\/i>/);
});

test("Schema constraints and native attributes keep their destination-specific admission", () => {
  for (const scalar of ["16", "-0", "3.6e2"]) {
    const source = `<hson:schema:data <root <number min=${scalar}>>>`;
    const schema = authored(Hson.schema, source);
    assert.equal(Hson.schema.fromHson(schema.toHson()).toHson(), schema.toHson());
    assert.throws(() => authored(Hson.schema, source.replace(scalar, JSON.stringify(scalar))));
    assert.throws(() => authored(Hson.document, `<span num:x=${scalar}/>`));
    assert.equal(authored(Hson.document, `<span num:x="${scalar}"/>`), `<span num:x="${scalar}"/>`);
  }
  assert.doesNotThrow(() => Hson.document`<hson-part lib=ui lib:at=part/>`);
  assert.doesNotThrow(() => Hson.document`<hson-part lib:at=ui/part/>`);
  assert.throws(() => Hson.document`<hson-part lib:at="ui/part"/>`, /written bare/);
  assert.doesNotThrow(() => Hson.document`<span at="ui/part" author:flag/>`);
  assert.throws(() => Hson.document`<span part: optional/>`, /metadata/);
  assert.doesNotThrow(() => Hson.part`<span hson:part str:unused="ok" part:optional/>`);
});

test("same-runtime source observations retain value-bound operand intent", () => {
  const transform = hsonTransform.fromHson(String.raw`<hson-part lib:at=ui/item :value:str="\u005e{old}"/>`);
  const connector = transform.toNode().$_content[0];
  assert.ok(is_Node(connector) && connector.$_attrs !== undefined);
  assert.equal(part_bare_operand(connector.$_attrs, "at"), true);
  assert.deepEqual([...part_literal_sigils(connector.$_attrs, ":value:str") ?? []], [0]);
  connector.$_attrs.at = "ui/other";
  connector.$_attrs[":value:str"] = "^{new}";
  assert.equal(part_bare_operand(connector.$_attrs, "at"), false);
  assert.equal(part_literal_sigils(connector.$_attrs, ":value:str"), undefined);
  const wording = hsonTransform.fromHson(String.raw`<p "\u005e{old}"/>`).toNode().$_content[0];
  assert.ok(is_Node(wording));
  const content = wording.$_content[0];
  assert.ok(is_Node(content));
  const leaf = content.$_content[0];
  assert.ok(is_Node(leaf));
  assert.deepEqual([...part_literal_sigils(leaf, "") ?? []], [0]);
  leaf.$_content[0] = "^{new}";
  assert.equal(part_literal_sigils(leaf, ""), undefined);
});
