import { binding_definition_at, HsonBindingCache } from "../src/binding-intelligence.js";
import assert from "node:assert/strict";
import { resolve } from "node:path";
import { test } from "node:test";
import { AppearanceSpanCache } from "../src/appearance-spans.js";
import type { Construct, Context } from "../src/appearance-constructs.js";
import { produce_document_diagnostics } from "../src/document-diagnostics.js";
import { load_hson_grammar } from "../src/highlighting.js";
import { rawRegions } from "../src/raw-regions.js";
import { scratchpadCompletions } from "../src/scratchpad-completion.js";

const event = "<hson:event on:pointer:down once num:argument_x=^{pointer.clientX} str:argument_y=%{label} data:argument_z={<label null>} {local:deck-move(<'x' ^{argument_x} 'y' ^{argument_y} 'z' ^{argument_z}>)}>";
const form = "<hson:event on:formdata str:argument_field=^{formdata:get(\"email\")} {host:save(<'field' ^{argument_field}>)}>";
const schema = '<hson:schema:data <def:Age <number int min=0> def:User <\'age\' ^{Age}> root ^{User}>>';
const documentSchema = '<hson:schema:document any>';
const query = '<hson:query data:slides=?{deckData «slides»} num:current=?{deckState «currentSlide» OR ?{defaults «start» OR 0}} <pick for::ix=^{slides} where={^{ix} IS ^{current}}>>';
const document = '<hson:part:section @:deck part:optional data:user=%{who} meta:title="Intro" disabled "^{user.title?}" <hson-part lib:at=cards/slide :id:num=?{state «ix»}/> / >'.replace(' ', '');
const data = '<catalog <title "Book" colors «1,2» enabled true falseValue false nothing null literal "^{row}">>';

test("ED01 construct ranges, contexts and protected host text", async () => {
  const root = resolve(__dirname, "..");
  const grammar = await load_hson_grammar(root);
  const cache = new AppearanceSpanCache();
  const tag = (method: string, body: string) => "Hson." + method + "`" + body + "`;";
  const text = ['import { Hson } from "hson-live";', 'const prose = "<hson:event>";',
    tag("event", event), tag("event", form), tag("schema", schema), tag("schema", documentSchema), tag("query", query),
    tag("document", document), tag("data", data), tag("document", '<p "left ${prose} right"/>')].join("\r\n");
  const spans = cache.getConstructs(grammar, {text, fileName: "/ed01.ts", languageId: "typescript", version: 1, uri: "file:///ed01.ts"});
  const has = (fragment: string, construct: Construct, context: Context, offset = 0) => {
    const start = text.indexOf(fragment, offset);
    assert.ok(start >= 0, fragment);
    const paint = spans.find(span => span.range.start <= start && span.range.end >= start + fragment.length);
    assert.deepEqual(paint && [paint.construct, paint.context], [construct, context],
      fragment + " ﹘ " + JSON.stringify(paint));
  };
  for (const [body, name, id] of [[event, "event", "event.head"], [query, "query", "query.head"],
    [schema, "schema", "schema.declaration"], [documentSchema, "schema", "schema.declaration"]] as const) {
    const at = text.indexOf(body);
    has("hson", "declaration.prefix", "base", at);
    has(name, id, "base", at);
  }

  has("data", "schema.subject", "base", text.indexOf(schema) + "<hson:schema:".length);
  has("document", "schema.subject", "base");
  has("number", "schema.operation", "base");
  has("Age", "schema.definition", "base");
  has("age", "schema.member", "base");
  has("Age", "schema.reference", "base", text.indexOf("^{Age}"));
  has("min", "schema.constraint", "base");
  has("0", "schema.operand", "base", text.indexOf("min="));
  has("any", "schema.modifier", "base");
  has("deckData", "reference.address", "base");
  has("«", "reference.pathDelimiters", "base", text.indexOf("deckData"));
  has("slides", "query.binding", "base", text.indexOf("data:slides"));
  has("OR", "query.operator", "base", text.indexOf("currentSlide"));
  has("defaults", "reference.address", "base");
  has("start", "reference.path", "base", text.indexOf("defaults"));
  has("OR", "query.operator", "base", text.indexOf("defaults"));
  has("pick", "query.operation", "base");
  has("for", "iteration.keyword", "base", text.indexOf("pick"));
  has("ix", "iteration.name", "base", text.indexOf("for::"));
  has("where", "query.condition", "base");
  has("IS", "query.operator", "base");
  has("}", "query.predicate", "base", text.indexOf("^{current}") + "^{current}".length);
  has("section", "element.name", "document");
  has("@", "identity.prefix", "document");
  has("deck", "identity.quad", "document", text.indexOf("@:"));
  has("hson", "declaration.prefix", "document", text.indexOf("<hson:part:section"));
  has("part", "part.declaration", "document", text.indexOf("<hson:part:section"));
  has("part", "part.directivePrefix", "document", text.indexOf("part:optional"));
  has("optional", "part.directive", "document");
  has("user", "part.receivingArgument", "document", text.indexOf("data:user"));
  has("hson-part", "part.invocation", "document");
  has("cards", "part.selector.library", "document");
  has("slide", "part.selector.member", "document", text.indexOf("cards/"));
  has("id", "argument.name", "document", text.indexOf(":id:num"));
  has("Intro", "value.attributeString", "document");
  has("disabled", "flag.name", "document");
  has("catalog", "data.member", "data");
  has("false", "value.boolean", "data", text.indexOf("falseValue") + "falseValue".length);
  has("nothing", "data.member", "data");
  has("null", "value.null", "data", text.indexOf("nothing"));
  has("^{row}", "value.string", "data");
  has("clientX", "event.nativeProperty", "base");
  has("deck-move", "event.action", "base");
  has("label", "reference.incoming.content", "base", text.indexOf("%{label}"));
  has("label", "data.member", "data", text.indexOf("{<label"));
  has("null", "value.null", "data", text.indexOf("{<label"));
  has("email", "event.field", "base");
  const host = text.indexOf("${prose}");
  assert.ok(spans.every(span => span.range.end <= host || span.range.start >= host + "${prose}".length));
  assert.ok(spans.every(span => span.range.start > text.indexOf('const prose')));
});

test("mixed Scratchpad classifies bounded regions, without reclassifying dual-valid text", () => {
  const text = ["// <hson:event on:click {local:save()}>", '"^{row}"', document, data, event, query, documentSchema].join("\r\n");
  const regions = rawRegions(text);
  assert.deepEqual(regions.map(region => region.kind), ["common", "part", "data", "event", "query", "schema"]);
  assert.ok(regions.every(region => region.closed));
  assert.equal(text.slice(regions[4]!.start, regions[4]!.end), query);
  assert.deepEqual(produce_document_diagnostics({text, fileName: "/scratch.hson", languageId:"hson", mixedScratchpad:true}), []);
  const broken = "<hson:event on:pointer:down num:argument_qty=\"bad\" {local:go(<'qty' ^{argument_qty}>)}>";
  const malformed = [data, broken, documentSchema].join("\r\n");
  assert.deepEqual(rawRegions(malformed).map(region => region.kind), ["data", "event", "schema"]);
  const issues = produce_document_diagnostics({text: malformed, fileName: "/scratch.hson", languageId:"hson", mixedScratchpad:true});
  assert.equal(issues.length, 1);
  assert.ok(issues[0]!.range.start >= malformed.indexOf(broken));
  const escaped = '<p "invalid \\q"/>\r\n' + event;
  const multiline = '<p "one\ntwo"/>\n' + event;
  assert.deepEqual(rawRegions(escaped).map(region => [region.kind, region.closed]), [["common", true], ["event", true]]);
  assert.deepEqual(rawRegions(multiline).map(region => [region.kind, region.closed]), [["document", true], ["event", true]]);
  const invalidClaim = produce_document_diagnostics({text: "@012345678\n" + event, fileName: "/scratch.hson", languageId:"hson", mixedScratchpad:true});
  assert.equal(invalidClaim.length, 1);
  assert.equal(rawRegions("\"missing\n<hson:event on:click {local:save()}>")[0]!.closed, false);
  const partial = data + "\r\n<hson:";
  assert.deepEqual(scratchpadCompletions(partial, partial.length).map(item => item.candidate.label), [
    "hson:event", "hson:query", "hson:schema:data", "hson:schema:document",
  ]);
  assert.deepEqual(scratchpadCompletions("<hson:qu>", 8).map(item => item.candidate.label), ["hson:query"]);
  assert.deepEqual(rawRegions("<x ]>\n" + event).map(region => region.kind), ["common", "event"]);
  assert.deepEqual(rawRegions("<hson-part ^{control} lib:at=parts/card/>\n" + event).map(region => region.kind), ["document", "event"]);
  const escape = produce_document_diagnostics({text: escaped, fileName: "/scratch.hson", languageId: "hson", mixedScratchpad: true})[0]!;
  assert.equal(escaped.slice(escape.range.start, escape.range.end), "\\q");
  assert.equal(escape.precision, "exact");
  assert.equal(scratchpadCompletions('"ref <hson:"', 10).length, 0);
});

test("Query reads map to visible declaration colors without taking over reference punctuation", async () => {
  const grammar = await load_hson_grammar(resolve(__dirname, ".."));
  const cache = new AppearanceSpanCache();
  const shadowed = '<hson:query data:rows=?{list} num:target=?{state}\r\n<pick for::rows=^{rows.items.0} where={^{rows} IS ^{target}}>>';
  const unresolved = '<hson:query data:rows=?{list} <pick for:row=^{rows} where={^{target} IS ^{row}}>>';
  const initializer = '<hson:query data:rows=^{rows} ^{rows}>';
  const explicit = '<hson:query data:rows=?{list} ^{rows.items}>';
  const unfinished = '<hson:query data:rows=?{list} ^{rows.';
  const unknownRoot = '<hson:query ^{unknown';
  const bodyWithRanges = (body: string, languageId: 'hson' | 'typescript' | 'markdown') => {
    const text = languageId === 'typescript' ? 'import { Hson } from "hson-live";\r\nconst query = Hson.query`' + body + '`;'
      : languageId === 'markdown' ? '```hson\r\n' + body + '\r\n```'
      : ['// 😀 comment', '<p "Literal ^{rows}"/>', body].join('\r\n');
    const document = { text, languageId, uri: 'untitled:' + languageId, fileName: '/look.' + (languageId === 'typescript' ? 'ts' : languageId), version: 1 };
    return { text, spans: cache.getConstructs(grammar, document), legacy: cache.get(grammar, document) };
  };
  const check = (input: ReturnType<typeof bodyWithRanges>, part: string, startInPart: number, length: number,
    construct: Construct, foregroundFrom?: Construct) => {
    const start = input.text.indexOf(part) + startInPart;
    assert.ok(start >= startInPart, part);
    const end = start + length;
    const span = input.spans.find(span => span.range.start <= start && span.range.end >= end);
    assert.deepEqual(span && [span.construct, span.foregroundFrom, span.context], [construct, foregroundFrom, 'base'], JSON.stringify({language: input.text.slice(0, 46), part, span}));
    return { start, end };
  };
  for (const language of ['typescript', 'hson', 'markdown'] as const) {
    const input = bodyWithRanges(shadowed, language);
    check(input, 'data:rows', 5, 4, 'query.binding');
    check(input, '::rows=', 2, 4, 'iteration.name');
    const explicitRoot = check(input, '^{rows.items.0}', 2, 4, 'reference.local.content', 'query.binding');
    const predicateRoot = check(input, 'where={^{rows}', 9, 4, 'reference.local.content', 'iteration.name');
    check(input, 'IS ^{target}', 5, 6, 'reference.local.content', 'query.binding');
    check(input, '^{rows.items.0}', 0, 1, 'reference.local.marker');
    check(input, '^{rows.items.0}', 1, 1, 'reference.braces');
    check(input, '.items', 0, 1, 'reference.separator');
    check(input, '.items', 1, 5, 'reference.member');
    check(input, '.0}', 0, 1, 'reference.separator');
    check(input, '.0}', 1, 1, 'reference.index');
    check(input, '.0}', 2, 1, 'reference.braces');
    assert.equal(input.legacy.find(span => span.range.start === explicitRoot.start)?.role, 'part.receivingArgument');
    assert.equal(input.legacy.find(span => span.range.start === predicateRoot.start)?.role, 'iteration.name');
  }
  const separate = bodyWithRanges([explicit, unresolved, initializer, unfinished].join('\r\n'), 'hson');
  check(separate, '^{rows.items}', 2, 4, 'reference.local.content', 'query.binding');
  check(separate, 'where={^{target}', 9, 6, 'reference.local.content');
  check(separate, 'IS ^{row}', 5, 3, 'reference.local.content', 'iteration.name');
  check(separate, '^{rows} ^{rows}', 2, 4, 'reference.local.content');
  const end = bodyWithRanges(unfinished, 'hson');
  check(end, '^{rows.', 2, 4, 'reference.local.content', 'query.binding');
  check(bodyWithRanges(unknownRoot, 'hson'), '^{unknown', 2, 7, 'reference.local.content');
  assert.ok(separate.spans.every(span => span.range.start < span.range.end));
});

test("ED03 keeps Part input and maintained-path ownership during incomplete authoring", async () => {
  const grammar = await load_hson_grammar(resolve(__dirname, ".."));
  const cache = new AppearanceSpanCache();
  const cases = [
    ['<hson:part:section data:num="foo"/>', 'num', 'part.receivingArgument', 'document'],
    ['<hson:part:section data:num=%{foo}/>', 'num', 'part.receivingArgument', 'document'],
    ['<hson:part:section data:num=', 'num', 'part.receivingArgument', 'document'],
    ['<hson:part:section data:num=%{foo', 'num', 'part.receivingArgument', 'document'],
    ["<hson:event on:click num:argument_qty=1 {local:go(<'qty' ^{argument_qty}>)}>", 'qty', 'argument.name', 'base'],
    ['<hson-part lib:at=parts/card :qty:num=?{state «ix', '«', 'reference.pathDelimiters', 'document'],
    ['<hson:query ?{store «path»', '»', 'reference.pathDelimiters', 'base'],
    ['<section data:num="foo"/>', 'num', 'attribute.name', 'document'],
  ] as const;
  for (const [text, needle, role, context] of cases) {
    const spans = cache.getConstructs(grammar, {text, fileName: "/scratch.hson", languageId: "hson", uri: text, version: 1});
    const offset = text.indexOf(needle);
    const span = spans.find(span => span.range.start <= offset && span.range.end >= offset + needle.length);
    assert.deepEqual(span && [span.construct, span.context], [role, context], text);
  }
});

test("predicate navigation maps Query aliases and Event locals to exact host ranges", () => {
  const query = '<hson:query arr:r=?{rows} str:goal=?{selected} <pick for:r=^{r} where={^{r.RID} IS ^{goal}}>>';
  const event = '<hson:event on:key:down bool:goal=true when={^{key.shiftKey} IS ^{goal}} preventDefault>';
  const text = 'import { Hson } from "hson-live";\r\n// 😀\r\nconst q = Hson.query`' + query
    + '`;\r\nconst e = Hson.event`' + event + '`;';
  const snapshot = new HsonBindingCache().get({text, languageId: "typescript", uri: "untitled:predicates", fileName: "/predicates.ts", version: 1});
  for (const [origin, target, length] of [
    [text.indexOf("^{r.RID}") + 2, text.indexOf("for:r=") + 4, 1],
    [text.indexOf("IS ^{goal}") + 5, text.indexOf("str:goal") + 4, 4],
    [text.lastIndexOf("IS ^{goal}") + 5, text.indexOf("bool:goal") + 5, 4],
  ]) {
    const definition = binding_definition_at(snapshot, origin!);
    assert.deepEqual(definition?.origin, {start: origin, end: origin! + length!});
    assert.deepEqual(definition?.target, {start: target, end: target! + length!});
  }
});
