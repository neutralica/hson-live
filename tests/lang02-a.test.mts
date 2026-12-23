import assert from "node:assert/strict";
import test from "node:test";
import { ordered_projected_object } from "../src/core/ordered-projected-value.js";
import { Hson, hsonLiveMap } from "../src/index.js";
import { authored_event_args, parse_named_document_event } from "../src/internal/authored-events.js";
import { observe_authored_event, observe_element_header } from "../src/api/transform/parsers/tokenize-hson.js";
import { observe_hson_schema_source } from "../src/internal/hson-schema/authored/editor-source.js";

function literal<T>(tag: (strings: TemplateStringsArray) => T, source: string): T {
  const raw = Object.freeze([source]);
  return tag(Object.freeze(Object.assign([source], { raw })));
}

test("Schema numeric constraints use exact bare scalar tokens and retain portable meaning", () => {
  const source = '<hson:schema:data <root <\'size\' <number min=-0 under=3.6e2> \'label\' <string minlen=2>>>>';
  const schema = literal(Hson.schema, source);
  assert.equal(Hson.schema.fromHson(schema.toHson()).toHson(), schema.toHson());
  const { spans } = observe_hson_schema_source(source);
  assert.deepEqual(spans.filter(span => span.role === "operand").map(span => source.slice(span.start, span.end)), ["-0", "3.6e2", "2"]);
  for (const operand of ['"0"', "01", "+1", "1e999", "1e", "true", "null", "{0}"]) {
    assert.throws(() => literal(Hson.schema, `<hson:schema:data <root <number min=${operand}>>>`), /bare finite number/);
  }
  for (const operand of ["-1", "2.5"]) {
    assert.throws(() => literal(Hson.schema, `<hson:schema:data <root <string minlen=${operand}>>>`));
  }
  for (const operand of ["1e", '"0"']) {
    const incomplete = `<hson:schema:data <root <number min=${operand} ..>>>`;
    assert.ok(!observe_hson_schema_source(incomplete).spans.some(span => span.role === "operand" || span.role === "terminator"));
  }
});

test("Event scalar operands preserve type and regulate timing independently", () => {
  const source = '<hson:event on:click throttle=16 num:x=-0 :x:num=^{x} :y:num=1e2 :enabled:bool=false :note:str="" :nil:data={null} ..>';
  assert.equal(literal(Hson.event, source), source);
  const event = parse_named_document_event(source);
  const values = event.args.flatMap(arg => arg.operand.kind === "literal" ? [arg.operand.value] : []);
  assert.deepEqual(values, [100, false, "", null]);
  assert.deepEqual(event.bindings[0]!.operand, { kind: "literal", value: -0 });
  const observation = observe_authored_event(source);
  assert.deepEqual(observation.spans.filter(span => span.role === "number" || span.role === "boolean")
    .map(span => source.slice(span.start, span.end)), ["16", "-0", "1e2", "false"]);
  assert.doesNotThrow(() => parse_named_document_event("<hson:event on:click debounce=2147483647 :flag:bool=true>"));
  for (const invalid of [':a:num="0"', ':a:bool="false"', ":a:bool={false}", ":a:bool=False", "num:x=1e999",
    "throttle=0", "throttle=2147483648", "throttle=01", "throttle=1e2", "throttle=2.5", 'throttle="16"', "debounce=-0"]) {
    assert.throws(() => parse_named_document_event(`<hson:event on:click ${invalid} :flag:bool=true>`));
  }
  for (const body of ["throttle=", "throttle=1e", ":a:num=", ":a:bool=fa", ':a:num="1"', ':a:bool="false"']) {
    const incomplete = observe_authored_event(`<hson:event on:click ${body} ..>`);
    assert.ok(!incomplete.spans.some(span => span.role === "terminator"), body);
  }
});

test("Event recovery retains bounded bare scalar suffixes after a damaged quote", () => {
  for (const gap of [" ", "\r\n "]) {
    const source = '<hson:event on:key:up :bad:bool="tr' + gap
      + ':n:num=7 :flag:bool=false :native:bool=^{key.repeat} throttle=16 once>';
    const { spans, close } = observe_authored_event(source);
    assert.equal(close, source.length - 1);
    assert.deepEqual(spans.filter(span => ["number", "boolean", "nativeProperty", "option"].includes(span.role))
      .map(span => source.slice(span.start, span.end)), ["7", "false", "repeat", "throttle", "16", "once"]);
    assert.throws(() => parse_named_document_event(source));
  }
});

test("quoted presentation uses one rule for whole and mixed interpolation", () => {
  const leaf = Hson.part`<hson:part:p str:value=%{value} "^{value}"/>`;
  const parent = Hson.part`<hson:part:section num:n=?{numbers «n»}
    <hson-part lib:at=leaf :value:str="^{n}"/>
    <hson-part lib:at=leaf :value:str="Value: ^{n}"/>
    <hson-part lib:at=leaf :value:str="\u005e{n}"/>
  />`;
  const map = hsonLiveMap.create({
    numbers: { json: { n: -0 } }, ui: { parts: { parent, leaf } }, page: { document: '<hson-part lib:at=ui/parent/>' },
  });
  assert.match(map.doc.must("page").render(), /<p>-0<\/p><p>Value: -0<\/p><p>\^\{n}<\/p>/);
  const event = parse_named_document_event('<hson:event on:click :a:str="^{n}" :b:str="Value: ^{n}">');
  const lowered = authored_event_args(event.args, () => -0, message => { throw new Error(message); }, () => {});
  assert.deepEqual(lowered.data, ordered_projected_object([["a", "-0"], ["b", "Value: -0"]]));
  for (const source of [
    '<hson:event on:key:down :a:str="^{key.key}">',
    '<hson:event on:key:down :a:str="Value: ^{key.key}">',
    '<hson:event on:click num:n=0 :a:str="^{n}">',
    '<hson:event on:click num:n=0 :a:str="Value: ^{n}">',
  ]) assert.throws(() => parse_named_document_event(source), /whole|entire/);
  assert.throws(() => Hson.part`<hson:part:main num:n=%{n} <hson-part lib:at=leaf :value:str=^{n}/> />`, /str|binding/);
});

test("Part.write preserves signed zero, false, literal sigils and structured Data", () => {
  const p = Hson.part`<hson:part:section num:n=%{n} bool:f=%{f} str:s=%{s} obj:o=%{o} data:a=%{a?}
    "^{n}:^{f}:^{s}:^{o.value}" <i part:optional "^{a}"/>
  />`;
  const map = hsonLiveMap.create({ ui: { parts: { p } } });
  const write = map.parts.ui.p.write;
  const absent = write({ n: -0, f: false, s: "^{unbound}", o: { value: "01" } });
  const present = write({ n: -0, f: false, s: "", o: { value: "01" }, a: null });
  assert.match(absent, /:n:num=-0 :f:bool=false :s:str="\\u005e\{unbound\}" :o:obj=\{</);
  assert.match(present, /:a:data=\{null\}/);
  assert.equal(literal(Hson.document, absent), absent);
  map.admit({ absent: { document: absent }, present: { document: present } });
  assert.match(map.doc.must("absent").render(), /-0:false:\^\{unbound\}:01<\/section>/);
  assert.match(map.doc.must("present").render(), /-0:false::01<i>null<\/i>/);
  const header = observe_element_header(absent);
  assert.deepEqual(header.items.filter(item => item.value?.form === "scalar").map(item => item.name), [":n:num", ":f:bool"]);
  for (const send of [':n:num="-0"', ':f:bool="false"', ':f:bool={false}', ":n:num=1e"]) {
    assert.throws(() => literal(Hson.document, `<hson-part lib:at=ui/p ${send}/>`));
  }
  assert.doesNotThrow(() => Hson.part`<hson:part:p num:n=0 "^{n}"/>`);
});

test("comment trivia keeps delimiter-looking text outside a Part scalar operand", () => {
  for (const comment of ['note "/>', "note >", 'note <bad "']) {
    const plain = literal(Hson.document, '<hson-part lib:at=ui/p :n:num=1/>');
    const source = '<hson-part lib:at=ui/p :n:num=1//' + comment + '\n/>';
    assert.equal(literal(Hson.document, source), plain);
    assert.equal(Hson.canonical`<hson-part lib:at=ui/p :n:num=1// comment >
/>`, Hson.canonical`<hson-part lib:at=ui/p :n:num=1/>`);
  }
});

test("authored serialization and re-admission preserve bare structured forwarding", () => {
  for (const kind of ["data", "obj", "arr", "doc"]) {
    const parent = literal(Hson.part, `<hson:part:section ${kind}:x=%{x} <hson-part lib:at=leaf :x:${kind}=^{x}/>/>`);
    assert.ok(parent.document.includes(`:x:${kind}=^{x}`), parent.document);
    assert.equal(literal(Hson.part, parent.document).document, parent.document);
  }
  const parent = Hson.part`<hson:part:section obj:x=%{x} <hson-part lib:at=leaf :x:obj=^{x}/>/>`;
  const leaf = Hson.part`<hson:part:b obj:x=%{x} "^{x.value}"/>`;
  const map = hsonLiveMap.create({ ui: { parts: { parent, leaf } } });
  map.admit({ page: { document: map.parts.ui.parent.write({x:{ value: -0 }}) } });
  assert.match(map.doc.must("page").render(), /<section><b>-0<\/b><\/section>/);
});

test("existing Query operands and native markup keep their receiving contracts", () => {
  const q = Hson.query`<hson:query ?{local:READ(-0 false "" null) OR -0}>`;
  assert.equal(typeof q, "string");
  assert.doesNotThrow(() => Hson.query`<hson:query num:x=0 ^{x}>`);
  assert.deepEqual(Hson.data.parse(Hson.data`["false","^{x}","0"]`).items()?.map(item => item.scalar()), ["false", "^{x}", "0"]);
  const doc = Hson.document`<div <input min="0" disabled/> <svg viewBox="0 0 20 20" <rect width="20"/>/>/>`;
  assert.match(doc, /min="0" disabled/);
  assert.match(doc, /width="20"/);
  assert.throws(() => Hson.document`<input min=0 disabled/>`, /double quotes/);
});
