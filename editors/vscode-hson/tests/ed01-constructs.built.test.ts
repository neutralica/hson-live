import assert from "node:assert/strict";
import { resolve } from "node:path";
import { test } from "node:test";
import { AppearanceSpanCache } from "../src/appearance-spans.js";
import type { Construct, Context } from "../src/appearance-constructs.js";
import { produce_document_diagnostics } from "../src/document-diagnostics.js";
import { load_hson_grammar } from "../src/highlighting.js";
import { rawRegions } from "../src/raw-regions.js";
import { scratchpadCompletions } from "../src/scratchpad-completion.js";

const event = '<hson:event on:pointer:down local:deck.move once x:num=^{pointer.clientX} y:str=%{label} z:data={<label null>}>';
const form = '<hson:event on:formdata host:save field:str=^{formdata:get("email")}>';
const schema = '<hson:schema:data <defs <\'Age\' <number int min="0"> \'User\' <object <\'age\' <ref "Age">>>>> <ref "User">>';
const documentSchema = '<hson:schema:document any>';
const query = '<hson:query data:slides=?{deckData «slides»} num:current=?{deckState «currentSlide»} <pick for::ix=^{slides} where={ix IS current}>>';
const document = '<section @:deck hson:part part:optional data:user=%{who} meta:title="Intro" disabled "^{user.title?}" <hson-part at=cards/slide id:num=?{state «ix»}/> / >'.replace(' ', '');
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
    has("hson:", "declaration.prefix", "base", at);
    has(name, id, "base", at);
  }

  has(":data", "schema.subject", "base", text.indexOf(schema));
  has(":document", "schema.subject", "base");
  has("object", "schema.operation", "base");
  has("'Age'", "schema.definition", "base");
  has("'age'", "schema.member", "base");
  has('"Age"', "schema.reference", "base");
  has("min", "schema.constraint", "base");
  has('"0"', "schema.operand", "base");
  has("any", "schema.modifier", "base");
  has("deckData", "reference.address", "base");
  has("«", "reference.pathDelimiters", "base", text.indexOf("deckData"));
  has("slides", "query.binding", "base", text.indexOf("data:slides"));
  has("pick", "query.operation", "base");
  has("for", "iteration.keyword", "base", text.indexOf("pick"));
  has("ix", "iteration.name", "base", text.indexOf("for::"));
  has("where", "query.condition", "base");
  has("IS", "query.operator", "base");
  has("}", "query.predicate", "base", text.indexOf(" IS "));
  has("section", "element.name", "document");
  has("@:", "identity.prefix", "document");
  has("deck", "identity.quad", "document", text.indexOf("@:"));
  has("hson:", "declaration.prefix", "document", text.indexOf("section"));
  has("part", "part.declaration", "document", text.indexOf("section"));
  has("part:optional", "part.directive", "document");
  has("user", "part.receivingArgument", "document", text.indexOf("data:user"));
  has("hson-part", "part.invocation", "document");
  has("cards", "part.selector.library", "document");
  has("slide", "part.selector.member", "document", text.indexOf("cards/"));
  has("id", "part.sendingArgument", "document", text.indexOf(" id:num"));
  has("Intro", "value.attributeString", "document");
  has("disabled", "flag.name", "document");
  has("catalog", "data.member", "data");
  has("false", "value.boolean", "data", text.indexOf("falseValue") + "falseValue".length);
  has("nothing", "data.member", "data");
  has("null", "value.null", "data", text.indexOf("nothing"));
  has("^{row}", "value.string", "data");
  has("clientX", "event.nativeProperty", "base");
  has("deck.move", "event.action", "base");
  has("label", "reference.incoming.content", "base", text.indexOf("%{label}"));
  has("label", "data.member", "data", text.indexOf("{<label"));
  has("null", "value.null", "data", text.indexOf("{<label"));
  has("email", "event.field", "base");
  const host = text.indexOf("${prose}");
  assert.ok(spans.every(span => span.range.end <= host || span.range.start >= host + "${prose}".length));
  assert.ok(spans.every(span => span.range.start > text.indexOf('const prose')));
});

test("mixed Scratchpad classifies bounded regions, without reclassifying dual-valid text", () => {
  const text = ['// <hson:event on:click local:save>', '"^{row}"', document, data, event, query, documentSchema].join("\r\n");
  const regions = rawRegions(text);
  assert.deepEqual(regions.map(region => region.kind), ["common", "part", "data", "event", "query", "schema"]);
  assert.ok(regions.every(region => region.closed));
  assert.equal(text.slice(regions[4]!.start, regions[4]!.end), query);
  assert.deepEqual(produce_document_diagnostics({text, fileName: "/scratch.hson", languageId:"hson", mixedScratchpad:true}), []);
  const broken = '<hson:event on:pointer:down local:go qty:num="bad">';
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
  assert.equal(rawRegions('"missing\n<hson:event on:click local:save>')[0]!.closed, false);
  const partial = data + "\r\n<hson:";
  assert.deepEqual(scratchpadCompletions(partial, partial.length).map(item => item.candidate.label), [
    "hson:event", "hson:query", "hson:schema:data", "hson:schema:document",
  ]);
  assert.deepEqual(scratchpadCompletions("<hson:qu>", 8).map(item => item.candidate.label), ["hson:query"]);
  assert.deepEqual(rawRegions("<x ]>\n" + event).map(region => region.kind), ["common", "event"]);
  const escape = produce_document_diagnostics({text: escaped, fileName: "/scratch.hson", languageId: "hson", mixedScratchpad: true})[0]!;
  assert.equal(escaped.slice(escape.range.start, escape.range.end), "\\q");
  assert.equal(escape.precision, "exact");
  assert.equal(scratchpadCompletions('"ref <hson:"', 10).length, 0);
});
