import assert from "node:assert/strict";
import test from "node:test";
import { Hson, hsonLiveMap, hsonTransform } from "../src/index.js";
import { scan_part_reference, whole_part_reference } from "../src/internal/part-placeholder.js";
import { parse_authored_query } from "../src/internal/authored-queries.js";
import { read_executable_application } from "../src/internal/executable-application.js";
import { observe_authored_event } from "../src/api/transform/parsers/tokenize-hson.js";
import { observed_event_local_reads } from "../src/internal/authored-events.js";
import { complete_authored_event } from "../src/internal/editor-introspection/event-completion.js";
import { local_hson_schema_symbols, rename_hson_schema_definition, schema_target_at } from "../editors/vscode-hson/src/hson-schema-symbols.js";

test("simple governed references share the braced selector semantics", () => {
  for (const [bare, explicit] of [
    ["^slide.title", "^{slide.title}"], ["%index", "%{index}"],
    ["^spec.expiry?", "^{spec.expiry?}"], ["^item-name._value", "^{item-name._value}"],
    ["^slides.0.title", "^{slides.0.title}"],
  ]) {
    const a = whole_part_reference(bare), b = whole_part_reference(explicit);
    assert.ok(a, bare); assert.ok(b, explicit);
    assert.deepEqual([a.namespace, a.name, a.path, a.optional], [b.namespace, b.name, b.path, b.optional]);
    assert.equal(scan_part_reference(bare + " ", 0)?.end, bare.length);
  }
  for (const value of ["^slide/child", "^slide.01", '^slide."title"', "^slide."]) {
    assert.equal(whole_part_reference(value), undefined, value);
  }
});

test("standalone references forward typed values and quoted shorthand remains literal", () => {
  const child = Hson.part`<hson:part:p str:value=%value "^{value}"/>`;
  const parent = Hson.part`<hson:part:section data:slide=%slide str:title=^slide.title
    <hson-part lib:at=child :value:str=^title/>
    <span "Hello, ^title! ^filename.txt"/>
    <span "Hello, ^{title}!"/>
  />`;
  const map = hsonLiveMap.create({ui: {parts: {parent, child}},
    page: {document: '<hson-part lib:at=ui/parent :slide:data={<title "Ready">}/>'}});
  const html = map.doc.must("page").render();
  assert.match(html, /<p>Ready<\/p>/);
  assert.match(html, /Hello, \^title! \^filename\.txt/);
  assert.match(html, /Hello, Ready!/);
});

test("quoted incoming shorthand is text, and an iterator cannot execute it", () => {
  const literal = Hson.part`<hson:part:p str:value="%index" "^{value}"/>`;
  const map = hsonLiveMap.create({ui: {parts: {literal}}, page: {document: '<hson-part lib:at=ui/literal/>'}});
  assert.match(map.doc.must("page").render(), /<p>%index<\/p>/);
  assert.throws(() => Hson.part`<hson:part:section arr:rows=%rows <p for:item="^rows"/>/>`, /reference/i);
  assert.doesNotThrow(() => Hson.part`<hson:part:section arr:rows=%rows <p for:item="^{rows}"/>/>`);
});

test("Part shorthand preserves normalized identities and survives producer and iterator reconstruction", () => {
  const bare = '<hson:part:ul arr:rows=%rows <li for:item=^rows "^{item}"/>/>';
  const braced = '<hson:part:ul arr:rows=%{rows} <li for:item=^{rows} "^{item}"/>/>';
  const a = hsonTransform.fromHson(bare), b = hsonTransform.fromHson(braced);
  assert.deepEqual(a.toNode(), b.toNode());
  const source = Object.freeze(Object.assign([bare], {raw: Object.freeze([bare])}));
  const produced = Hson.part(source);
  const reconstructions = [produced.document, hsonTransform.fromNode(a.toNode()).toHson().noBreak().serialize(),
    hsonTransform.fromJson(a.toJson().serialize()).toHson().noBreak().serialize()];
  for (const document of reconstructions) {
    const strings = Object.freeze(Object.assign([document], {raw: Object.freeze([document])}));
    const map = hsonLiveMap.create({ui: {parts: {part: Hson.part(strings)}},
      page: {document: '<hson-part lib:at=ui/part :rows:arr={«"one", "two"»}/>'}});
    assert.match(map.doc.must("page").render(), /<li>one<\/li><li>two<\/li>/);
  }
  const literal = Hson.part`<hson:part:p str:value="%rows" "^{value}"/>`;
  assert.match(literal.document, /"%rows"/);
});

test("inferred source sends retain their normalized identity without converting quoted text", () => {
  const bare = '<hson:part:section str:title=%title <hson-part lib:at=child :value=^title/>/>';
  const braced = '<hson:part:section str:title=%{title} <hson-part lib:at=child :value=^{title}/>/>';
  const source = hsonTransform.fromHson(bare);
  assert.deepEqual(source.toNode(), hsonTransform.fromHson(braced).toNode());
  const tagged = (text: string) => Object.freeze(Object.assign([text], {raw: Object.freeze([text])}));
  const parent = Hson.part(tagged(bare));
  const child = Hson.part`<hson:part:p str:value=%value "^{value}"/>`;
  const quotedPart = '<hson:part:section str:title=%{title} <hson-part lib:at=child :value="^{title}"/>/>';
  assert.deepEqual(source.toNode(), hsonTransform.fromHson(quotedPart).toNode());

  const map = hsonLiveMap.create({ stable: { document: '<main "Existing"/>' } });
  const stable = map.doc.must("stable");
  const original = stable.render();
  let publications = 0;
  map.commits.observe(() => { publications++; });
  for (const detached of [
    hsonTransform.fromNode(source.toNode()),
    hsonTransform.fromJson(source.toJson().serialize()),
  ]) {
    const document = detached.toHson().noBreak().serialize();
    assert.match(document, /:value="\^\{title\}"/);
    assert.throws(() => map.admit({
      unrelated: { document: "<aside/>" },
      ui: {parts: { parent: { document }, child }},
      page: {document: '<hson-part lib:at=ui/parent :title:str="Ready"/>'},
    }), /kind|infer|evidence/i);
    assert.equal(map.rev, 0);
    assert.equal(publications, 0);
    assert.equal(map.doc("unrelated"), undefined);
    assert.equal(stable.render(), original);
  }

  for (const document of [bare, braced, parent.document, Hson.document(tagged(bare))]) {
    const authored = hsonLiveMap.create({ui: {parts: {parent: {document}, child}}});
    const invocation = authored.parts.ui.parent.write({title: "Ready"});
    authored.admit({page: {document: Hson.document`${invocation}`}});
    assert.match(authored.doc.must("page").render(), /<p>Ready<\/p>/);
  }
  const literal = hsonTransform.fromHson('<hson-part :value="^title"/>');
  assert.match(hsonTransform.fromNode(literal.toNode()).toHson().noBreak().serialize(), /:value="\^title"/);
  for (const quotedSource of ['<hson-part lib:at=child :value="^{title}"/>', String.raw`<hson-part lib:at=child :value="\u005e{title}"/>`]) {
    const quotedStrings = Object.freeze(Object.assign([quotedSource], {raw: Object.freeze([quotedSource])}));
    assert.doesNotMatch(Hson.document(quotedStrings), /:value=\^/);
  }
  const html = hsonTransform.fromTrustedHtml('<hson-part at="child" :value="^{title}"></hson-part>');
  const quoted = hsonTransform.fromHson('<hson-part lib:at=child :value="^{title}"/>');
  for (const value of [html, quoted, hsonTransform.fromNode(quoted.toNode()), hsonTransform.fromJson(quoted.toJson().serialize())]) {
    assert.match(value.toHson().noBreak().serialize(), /:value="\^\{title\}"/);
  }
});

test("bare native attributes resolve references, while quoted structured text stays literal", () => {
  const parent = Hson.part`<hson:part:section str:value="Actual" title=^value
    <hson-part lib:at=child :payload:data="^unbound"/>/>`;
  const child = Hson.part`<hson:part:p data:payload=%payload "^{payload}"/>`;
  const map = hsonLiveMap.create({ui: {parts: {parent, child}}, page: {document: '<hson-part lib:at=ui/parent/>'}});
  assert.match(map.doc.must("page").render(), /<section title="Actual"><p>\^unbound<\/p><\/section>/);
  assert.throws(() => Hson.part`<hson:part:button str:value="x" onclick=^value/>`, /event-handler/i);
});

test("unbraced references occupy complete array and object value positions", () => {
  const parent = Hson.part`<hson:part:section str:name="ready" num:count=3
    <hson-part lib:at=child :payload:data={<name ^name values «^count, ^name»>}/>/>`;
  const child = Hson.part`<hson:part:p data:value=%payload "^{value.name}:^{value.values.0}:^{value.values.1}"/>`;
  const map = hsonLiveMap.create({ui: {parts: {parent, child}}, page: {document: '<hson-part lib:at=ui/parent/>'}});
  assert.match(map.doc.must("page").render(), /ready:3:ready/);
  assert.throws(() => Hson.part`<hson:part:section str:name="ready" <hson-part lib:at=child :payload:data={«^name? »}/>/>`, /optional reference/i);
});

test("a standalone Document reference retains structural ownership", () => {
  const part = Hson.part`<hson:part:section doc:content=%content <hson-part ^content/>/>`;
  const map = hsonLiveMap.create({ui: {parts: {part}},
    page: {document: '<hson-part lib:at=ui/part :content:doc="<strong/>"/>'}});
  assert.match(map.doc.must("page").render(), /<section><strong><\/strong><\/section>/);
});

test("Schema reference shorthand produces the existing portable definition", () => {
  const source = (body: string) => Object.freeze(Object.assign([body], {raw: Object.freeze([body])}));
  const definitions = "def:Identifiable <'id' <string>> def:Adjustable <'value' <number>> ";
  const braced = "<hson:schema:data <" + definitions + "def:Control <join [^{Identifiable}, ^{Adjustable}]> root ^{Control}>>";
  const bare = "<hson:schema:data <" + definitions + "def:Control <join [^Identifiable, ^Adjustable]> root ^Control>>";
  assert.equal(Hson.schema(source(bare)).toHson(), Hson.schema(source(braced)).toHson());
});

test("Schema rename preserves braced and unbraced reference ownership and UTF-16 ranges", () => {
  const text = 'import { Hson } from "hson-live";\r\n// 🧭\r\nconst S = Hson.schema`<hson:schema:data <def:Thing <string> def:Other ^Thing root ^{Thing}>>`;';
  const symbols = local_hson_schema_symbols('/workspace/schema.ts', text);
  const definition = symbols.definitions.find(item => item.name === 'Thing');
  assert.ok(definition);
  assert.equal(symbols.references.filter(item => item.targetId === definition.id).length, 2);
  for (const reference of symbols.references.filter(item => item.targetId === definition.id)) {
    assert.equal(text.slice(reference.range.start, reference.range.end), 'Thing');
    assert.equal(schema_target_at(symbols, reference.range.start + 1)?.id, definition.id);
  }
  const rename = rename_hson_schema_definition(symbols, definition.range.start, 'Label');
  assert.ok(rename);
  const result = rename.edits.reduceRight((value, edit) => value.slice(0, edit.start) + edit.text + value.slice(edit.end), text);
  assert.match(result, /def:Label/);
  assert.match(result, /\^Label/);
  assert.match(result, /\^\{Label\}/);
});

test("predicate, Event, Query and executable operands use the shared reference grammar", () => {
  const event = Hson.event`<hson:event on:key:down bool:isShift=^key.shiftKey when={^isShift IS true} :passed:bool=true>`;
  assert.ok(event);
  const query = '<hson:query arr:recipes=?{recipes} <pick for:recipe=^recipes where={^recipe.category IS "prep"}>>';
  assert.doesNotThrow(() => parse_authored_query(query));
  const application = read_executable_application('?{local:LOG_KEYSTROKES(\n ^keypress\n ^keycode\n) OR 0}', true);
  assert.deepEqual(application.operands.map(operand => operand.kind === "lexical" ? operand.reference.name : undefined), ["keypress", "keycode"]);
});

test("Event shorthand retains native ownership and exact source ranges", () => {
  const source = '<hson:event on:key:down bool:isShift=^key.shiftKey :passed:bool=^isShift>';
  const observation = observe_authored_event(source);
  assert.ok(observation.spans.some(span => span.role === 'nativeRoot' && source.slice(span.start, span.end) === 'key'));
  assert.ok(observation.spans.some(span => span.role === 'nativeProperty' && source.slice(span.start, span.end) === 'shiftKey'));
  const [read] = observed_event_local_reads(source, observation);
  assert.equal(source.slice(read!.origin.start, read!.origin.end), 'isShift');
  assert.equal(source.slice(read!.target.start, read!.target.end), 'isShift');
  const partial = '<hson:event on:key:down bool:isShift=^key.sh';
  assert.ok(complete_authored_event(partial, partial.length).some(({candidate}) => candidate.label === 'key.shiftKey'));
});
