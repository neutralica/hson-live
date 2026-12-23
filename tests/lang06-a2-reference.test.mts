import assert from "node:assert/strict";
import test from "node:test";
import { Hson, hsonLiveMap } from "../src/index.js";
import { scan_part_reference, whole_part_reference } from "../src/internal/part-placeholder.js";
import { parse_authored_query } from "../src/internal/authored-queries.js";
import { read_executable_application } from "../src/internal/executable-application.js";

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
  const child = Hson.part`<p hson:part str:value=%value "^{value}"/>`;
  const parent = Hson.part`<section hson:part data:slide=%slide str:title=^slide.title
    <hson-part at=child :value:str=^title/>
    <span "Hello, ^title! ^filename.txt"/>
    <span "Hello, ^{title}!"/>
  />`;
  const map = hsonLiveMap.create({ui: {parts: {parent, child}},
    page: {document: '<hson-part at=ui/parent :slide:data={<title "Ready">}/>'}});
  const html = map.doc.must("page").render();
  assert.match(html, /<p>Ready<\/p>/);
  assert.match(html, /Hello, \^title! \^filename\.txt/);
  assert.match(html, /Hello, Ready!/);
});

test("Schema reference shorthand produces the existing portable definition", () => {
  const source = (body: string) => Object.freeze(Object.assign([body], {raw: Object.freeze([body])}));
  const definitions = "def:Identifiable <'id' <string>> def:Adjustable <'value' <number>> ";
  const braced = "<hson:schema:data <" + definitions + "def:Control <join [^{Identifiable}, ^{Adjustable}]> root ^{Control}>>";
  const bare = "<hson:schema:data <" + definitions + "def:Control <join [^Identifiable, ^Adjustable]> root ^Control>>";
  assert.equal(Hson.schema(source(bare)).toHson(), Hson.schema(source(braced)).toHson());
});

test("predicate, Event, Query and executable operands use the shared reference grammar", () => {
  const event = Hson.event`<hson:event on:key:down bool:isShift=^key.shiftKey when={^isShift IS true} :passed:bool=true>`;
  assert.ok(event);
  const query = '<hson:query arr:recipes=?{recipes} <pick for:recipe=^recipes where={^recipe.category IS "prep"}>>';
  assert.doesNotThrow(() => parse_authored_query(query));
  const application = read_executable_application('?{local:LOG_KEYSTROKES(\n ^keypress\n ^keycode\n) OR 0}', true);
  assert.deepEqual(application.operands.map(operand => operand.kind === "lexical" ? operand.reference.name : undefined), ["keypress", "keycode"]);
});
