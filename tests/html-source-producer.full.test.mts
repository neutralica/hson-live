// @hson-live-external-test
import assert from "node:assert/strict";
import { hsonTransform } from "../src/api/transform/transform.facade.ts";
import { canonical_hson_graph_equal } from "../src/core/canonical-hson-equal.ts";
import { is_Node } from "../src/core/node-guards.ts";
import { TransformError } from "../src/core/errors.ts";
import type { HsonNode } from "../src/core/types.ts";
import { create_test_event_emitter } from "./test-events.mjs";
import { repository_typescript_worker } from "./helpers/repository-typescript-worker.mts";
import {
  htmlQuotingFixtures, invalidHtmlQuotingFixtures, scalarHtmlFixtures, memberHtmlFixtures,
  arrayHtmlFixtures, mixedSvgFixtures, invalidHtmlFixtures, invalidSvgFixtures, svgSourceFixtures,
  root, obj, elem, str, val, named,
} from "./fixtures/html-source-producer-fixtures.mts";
import { htmlXmlTrusted, htmlXmlRejected, htmlXmlRejectedIdentity, htmlXmlUntrusted, htmlAttributeRoundTrips } from "./fixtures/html-xml-contract.mts";

const events = create_test_event_emitter("transform.html-source-producer", undefined, import.meta.url);
let checks = 0;
async function check(name: string, run: () => void | Promise<void>): Promise<void> {
  events.case_begin(name, name);
  try {
    await run();
    events.case_end(name, "pass");
    console.log("ok " + ++checks + " - " + name);
  } catch (error) {
    events.case_end(name, "fail");
    events.terminal("fail");
    throw error;
  }
}
function complete(graph: HsonNode): HsonNode {
  assert.equal(graph.$_tag, "_hson_root");
  assert.equal(graph.$_content.length, 1);
  const child = graph.$_content[0];
  assert.ok(is_Node(child));
  return child;
}
function same(actual: HsonNode, expected: HsonNode, label?: string): void {
  assert.equal(canonical_hson_graph_equal(actual, expected), true, label);
}

await check("quoted and unquoted HTML agree in decoded graphs and canonical terminals", () => {
  for (const fixture of htmlQuotingFixtures) {
    const expected = hsonTransform.fromNode(complete(fixture.graph));
    for (const input of [fixture.source, fixture.quoted]) {
      const outputs = [hsonTransform.fromTrustedHtml(input)];
      if (fixture.untrusted) outputs.push(hsonTransform.fromUntrustedHtml(input));
      for (const output of outputs) {
        same(output.toNode(), fixture.graph, fixture.id);
        assert.equal(output.toHson().noBreak().serialize(), expected.toHson().noBreak().serialize(), fixture.id);
        assert.equal(output.toHtml().serialize(), expected.toHtml().serialize(), fixture.id);
        assert.deepEqual(output.toBinary().serialize(), expected.toBinary().serialize(), fixture.id);
      }
    }
  }
  assert.equal(hsonTransform.fromTrustedHtml('<div class=column></div>').toHson().serialize(), '<div class="column"/>');
});

await check("only supported source entities decode", () => {
  const literal = "&constructor; &toString; &hasOwnProperty; &valueOf; &__proto__; &unknownEntity;";
  for (const reference of literal.split(" ")) {
    assert.throws(() => hsonTransform.fromTrustedHtml("<p>" + reference + "</p>"), TransformError);
  }
  const source = '<p>&amp;constructor; &amp;amp;constructor; &amp;copy; &amp; &#169; &#x96EA; &eacute; a&nbsp;b</p>';
  same(hsonTransform.fromTrustedHtml(source).toNode(),
    root(elem(named("p", elem(str("&constructor; &amp;constructor; &copy; & © 雪 é a\u00a0b"))))));
});

await check("the shared HTML/XML contract admits exact resource, context and lexical witnesses", () => {
  for (const [input, graph] of htmlXmlTrusted) same(hsonTransform.fromTrustedHtml(input).toNode(), graph, input);
  for (const [input, graph] of htmlXmlUntrusted) same(hsonTransform.fromUntrustedHtml(input).toNode(), graph, input);
  for (const input of htmlXmlRejected) {
    for (const parse of [hsonTransform.fromTrustedHtml, hsonTransform.fromUntrustedHtml]) {
      assert.throws(() => parse(input), TransformError, input);
    }
  }
  const forbiddenIdentity = (error: unknown) => error instanceof TransformError
    && error.code === "PORTABLE_RUNTIME_QUID_FORBIDDEN" && error.stage === "source-admission";
  for (const input of htmlXmlRejectedIdentity) {
    assert.throws(() => hsonTransform.fromTrustedHtml(input), forbiddenIdentity, input);
    assert.throws(() => hsonTransform.fromUntrustedHtml(input), forbiddenIdentity, input);
  }
});

await check("exact attribute strings and presence survive serializer-owned HTML", () => {
  for (const [format, input, expected] of htmlAttributeRoundTrips) {
    const source = format === "hson" ? hsonTransform.fromHson(input) : hsonTransform.fromTrustedHtml(input);
    same(source.toNode(), format === "hson" ? expected : root(expected), input);
    same(hsonTransform.fromTrustedHtml(source.toHtml().serialize()).toNode(), root(expected), input);
    if (format === "hson") {
      same(hsonTransform.fromHson(source.toHson().serialize()).toNode(), expected, input);
      same(hsonTransform.fromJson(source.toJson().serialize()).toNode(), root(expected), input);
      same(hsonTransform.fromBinary(source.toBinary().serialize()).toNode(), expected, input);
    }
  }
  const mixedCase = hsonTransform.fromHson('<button TITLE="TITLE" a:B="a:B"/>');
  same(hsonTransform.fromTrustedHtml(mixedCase.toHtml().serialize()).toNode(),
    root(elem({ ...named("button"), $_attrs: { title: "TITLE", "a:b": "a:B" } })));
});

await check("dangling HTML values and unsupported carriers still reject; Hson literals stay quoted", () => {
  for (const input of [...invalidHtmlQuotingFixtures, ...invalidHtmlFixtures]) {
    assert.throws(() => hsonTransform.fromTrustedHtml(input), TransformError, input);
  }
  assert.throws(() => hsonTransform.fromHson('<div class=column/>').toNode(), error =>
    error instanceof TransformError && error.code === 'HSON_ATTRIBUTE_QUOTES_REQUIRED');
  assert.equal(hsonTransform.fromHson('<div class="column"/>').toHson().serialize(), '<div class="column"/>');
});

await check("HTML source constructs exact object and array relationships before terminals", () => {
  for (const fixture of [...memberHtmlFixtures, ...arrayHtmlFixtures]) {
    const source = hsonTransform.fromTrustedHtml(fixture.source);
    same(source.toNode(), fixture.graph, fixture.id);
    same(hsonTransform.fromHson(source.toHson().serialize()).toNode(), complete(fixture.graph));
    same(hsonTransform.fromBinary(source.toBinary().serialize()).toNode(), complete(fixture.graph));
  }
  assert.throws(() => hsonTransform.fromNode(obj(named("a", val(1)))));
});

await check("HTML complete scalar carriers lower to exact primitives", () => {
  for (const fixture of scalarHtmlFixtures) {
    const source = hsonTransform.fromTrustedHtml(fixture.source);
    same(source.toNode(), fixture.graph, fixture.id);
    const first = source.toNode();
    const second = source.toNode();
    assert.notEqual(first, second);
    complete(first).$_content[0] = "changed";
    same(second, fixture.graph);
    same(source.toNode(), fixture.graph);
    same(hsonTransform.fromHson(source.toHson().serialize()).toNode(), complete(fixture.graph));
    same(hsonTransform.fromBinary(source.toBinary().serialize()).toNode(), complete(fixture.graph));
    assert.throws(() => hsonTransform.fromNode(obj(complete(fixture.graph))));
    same(hsonTransform.fromTrustedHtml("<_hson_root>" + fixture.source + "</_hson_root>").toNode(), fixture.graph);
  }
});

await check("authorized empty source ROOT ownership is retained", () => {
  same(hsonTransform.fromTrustedHtml("").toNode(), root());
  same(hsonTransform.fromTrustedHtml("<_hson_root/>").toNode(), root());
  assert.throws(() => hsonTransform.fromNode(root()));
});

await check("full source routing preserves SVG siblings and surrounding content", () => {
  for (const fixture of mixedSvgFixtures) {
    const source = hsonTransform.fromTrustedHtml(fixture.source);
    same(source.toNode(), fixture.graph, fixture.id);
    same(hsonTransform.fromHson(source.toHson().serialize()).toNode(), complete(fixture.graph));
    same(hsonTransform.fromBinary(source.toBinary().serialize()).toNode(), complete(fixture.graph));
  }
  same(hsonTransform.fromUntrustedHtml('<svg/><p/>').toNode(), root(elem(named('p'))));
  same(hsonTransform.fromUntrustedHtml('<p/><svg/>').toNode(), root(elem(named('p'))));
  same(hsonTransform.fromUntrustedHtml('<svg/>tail').toNode(), root(str('tail')));
  same(hsonTransform.fromUntrustedHtml('lead<svg/>').toNode(), root(str('lead')));
  same(hsonTransform.fromUntrustedHtml('<svg/><p></p><span></span>').toNode(), root(elem(named('p'), named('span'))));
});

await check("SVG source owns the complete document branch with exact attributes and order", () => {
  for (const markup of invalidSvgFixtures) {
    assert.throws(() => hsonTransform.fromTrustedHtml(markup), error => error instanceof TransformError
      && error.code === 'HSON_CANONICAL_INVARIANT_VIOLATION' && error.stage === 'source-admission');
  }
  for (const fixture of svgSourceFixtures) {
    const source = hsonTransform.fromTrustedHtml(fixture.source);
    same(source.toNode(), fixture.graph, fixture.id);
    const expectedBranch = complete(fixture.graph).$_content[0];
    assert.ok(is_Node(expectedBranch));
    assert.throws(() => hsonTransform.fromNode(expectedBranch));
    // Raw SVG style and Hson style notation have deferred storage closure.
    if (fixture.id !== "SVG attributes, order and nesting") {
      same(hsonTransform.fromHson(source.toHson().serialize()).toNode(), complete(fixture.graph));
    }
    same(hsonTransform.fromBinary(source.toBinary().serialize()).toNode(), complete(fixture.graph));
  }
  for (const svg of ["<svg/>", "<svg><g/></svg>"]) {
    assert.throws(() => hsonTransform.fromUntrustedHtml(svg), /all content removed by sanitizer/);
  }
});

await check("HTML and RCDATA text boundaries and UTF-16 survive actual producer round trips", () => {
  for (const tag of ["p", "title", "textarea"]) {
    const completeValue = elem(named(tag, elem(str(""), str("a"), str(""), str("\ud800\u0000\udfff"), str("b"))));
    const source = hsonTransform.fromNode(completeValue).toHtml().serialize();
    same(hsonTransform.fromTrustedHtml(source).toNode(), root(completeValue), tag);
  }
  const markup = '<p title="  kept  " style="color:red">x</p>';
  const expected = root(elem({ ...named("p", elem(str("x"))), $_attrs: { title: "  kept  ", style: "color:red" } }));
  same(hsonTransform.fromTrustedHtml(markup).toNode(), expected);
});

await check("HTML and SVG source snapshots isolate every terminal observation", async () => {
  for (const fixture of [memberHtmlFixtures[8], svgSourceFixtures[0], arrayHtmlFixtures[0], mixedSvgFixtures[0]]) {
    for (const reverse of [false, true]) {
      const source = hsonTransform.fromTrustedHtml(fixture.source);
      const jsonFirst = reverse ? source.toJson() : undefined;
      const html = source.toHtml(), binary = source.toBinary(), hson = source.toHson().noBreak();
      const json = jsonFirst ?? source.toJson();
      const before = { node: source.toNode(), hson: hson.serialize(), json: json.serialize(), html: html.serialize(), bytes: binary.serialize() };
      const hashes = await Promise.all([hson.sha256(), json.sha256(), html.sha256(), binary.sha256()]);
      source.toNode().$_content.length = 0;
      const jsonCopy = json.value();
      if (typeof jsonCopy === "object" && jsonCopy !== null) Reflect.set(jsonCopy, "changed", true);
      binary.serialize().fill(0);
      same(source.toNode(), before.node);
      assert.equal(source.toHson().noBreak().serialize(), before.hson);
      assert.equal(hson.serialize(), before.hson);
      assert.equal(source.toJson().serialize(), before.json);
      assert.equal(json.serialize(), before.json);
      assert.equal(source.toHtml().serialize(), before.html);
      assert.equal(html.serialize(), before.html);
      assert.deepEqual(source.toBinary().serialize(), before.bytes);
      assert.deepEqual(binary.serialize(), before.bytes);
      assert.deepEqual(await Promise.all([hson.sha256(), json.sha256(), html.sha256(), binary.sha256()]), hashes);
    }
  }
});

await check("Node worker thread preserves the same source producer graphs", async () => {
  const fixtures = [...scalarHtmlFixtures, ...memberHtmlFixtures, ...arrayHtmlFixtures, ...mixedSvgFixtures, ...svgSourceFixtures];
  const expected = fixtures.map(fixture => fixture.graph);
  const observed = await new Promise<HsonNode[]>((resolve, reject) => {
    const worker = repository_typescript_worker(new URL("./fixtures/html-source-producer.worker.mts", import.meta.url));
    worker.once("message", resolve);
    worker.once("error", reject);
    worker.once("exit", code => { if (code !== 0) reject(new Error("HTML source Worker exited " + code)); });
  });
  assert.deepEqual(observed, expected);
});

events.terminal("pass");
console.log("1.." + checks);
