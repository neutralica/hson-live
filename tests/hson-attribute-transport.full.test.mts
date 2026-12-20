import { Hson } from "../src/hson-authoring.ts";
import { create_test_event_emitter } from "./test-events.mjs";
import assert from "node:assert/strict";
import {
  assertCanonicalSerializedClosure,
  assert_canonical_oracle_graph_equal,
} from "../src/diagnostics/transform-test-oracle.ts";
import { hsonTransform } from "../src/api/transform/index.ts";
import { convert_html_element, convert_html_branch } from "../src/api/transform/parsers/parse-html.ts";
import { serialize_html } from "../src/api/transform/serializers/serialize-html.ts";
import { detach_hson_root_value } from "../src/api/transform/utils/node-utils/detach-hson-root-value.ts";
import { normalize_detached_hson_semantic_value } from "../src/core/normalize-hson-semantic-value.ts";
import {
  decode_ordinary_attr_transit_name,
  ordinary_attr_transit_name,
} from "../src/api/transform/utils/html-preflights/ordinary-attribute-transit.ts";
import type { HsonNode } from "../src/core/types.ts";
import { canonical_hson_graph_equal } from "../src/core/canonical-hson-equal.ts";


const Q1 = "000000001";
const ORDINARY_PRIVATE = "_hson_attr_transit_613a62";
const METADATA_PRIVATE = "_hson_meta_attr_71756964";
const HTML_NS = "http://www.w3.org/1999/xhtml";
const SVG_NS = "http://www.w3.org/2000/svg";

const testEvents = create_test_event_emitter("hson.attribute-transport", undefined, import.meta.url);
let checks = 0;
function check(name: string, fn: () => void): void {
  testEvents.case_begin(name, name);
  try {
    fn();
    testEvents.case_end(name, "pass");
  } catch (error) {
    const message = error instanceof Error ? error.message : "Check failed.";
    testEvents.diagnostic(name, "assertion", message.slice(0, 1_000));
    testEvents.case_end(name, "fail");
    testEvents.terminal("fail");
    throw error;
  }
  checks += 1;
  process.stdout.write(`ok ${checks} - ${name}\n`);
}

function is_node(value: HsonNode["$_content"][number]): value is HsonNode {
  return typeof value === "object" && value !== null && "$_tag" in value;
}

function nodes(root: HsonNode): HsonNode[] {
  const result: HsonNode[] = [];
  const visit = (node: HsonNode): void => {
    result.push(node);
    for (const child of node.$_content) if (is_node(child)) visit(child);
  };
  visit(root);
  return result;
}

function must_tag(root: HsonNode, tag: string): HsonNode {
  const found = nodes(root).find((node) => node.$_tag === tag);
  assert.ok(found, `expected <${tag}>`);
  return found;
}

type DomAttr = Readonly<{ name: string; value: string }>;

function direct_element(
  tag: string,
  attrs: readonly DomAttr[],
  namespaceURI = HTML_NS,
): Element {
  return {
    nodeType: 1,
    tagName: tag,
    namespaceURI,
    attributes: [...attrs],
    childNodes: [],
    textContent: "",
  } as unknown as Element;
}

function trusted(source: string): HsonNode {
  return hsonTransform.fromTrustedHtml(source).toNode();
}

check("ordinary transit codec is deterministic, injective, and UTF-8 reversible", () => {
  const colon = ordinary_attr_transit_name("a:b");
  const literal = ordinary_attr_transit_name("a__COLON__b");
  assert.notEqual(colon, literal);
  assert.equal(ordinary_attr_transit_name("a:b"), colon);
  assert.equal(decode_ordinary_attr_transit_name(colon), "a:b");
  assert.equal(decode_ordinary_attr_transit_name(ordinary_attr_transit_name("xmlish:name")), "xmlish:name");
  assert.equal(decode_ordinary_attr_transit_name("_hson_attr_transit_"), undefined);
  assert.equal(decode_ordinary_attr_transit_name("_hson_attr_transit_0"), undefined);
  assert.equal(decode_ordinary_attr_transit_name("_hson_attr_transit_GG"), undefined);
});

check("headless HTML preserves distinct colonized and lookalike ordinary names", () => {
  const source = `<main a:b="1" a__COLON__b="2" c:d="3" hson-foo="ordinary"/>`;
  const node = must_tag(trusted(source), "main");
  assert.equal(node.$_attrs?.["a:b"], "1");
  assert.equal(node.$_attrs?.a__colon__b, "2");
  assert.equal(node.$_attrs?.["c:d"], "3");
  assert.equal(node.$_attrs?.["hson-foo"], "ordinary");
  assert.equal(Object.keys(node.$_attrs ?? {}).some((key) => key.startsWith("_hson_")), false);
});

check("data--attrmap is ordinary application data", () => {
  const root = trusted(`<main data--attrmap="application-owned"/>`);
  assert.equal(must_tag(root, "main").$_attrs?.["data--attrmap"], "application-owned");
});

check("authored XML namespace attributes retain their graph values", () => {
  const source = `<main xml:lang="en" xmlns:app="urn:app"/>`;
  const root = trusted(source);
  assert.deepEqual({ ...must_tag(root, "main").$_attrs }, { "xml:lang": "en", "xmlns:app": "urn:app" });
});

check("invalid canonical ordinary names reject instead of being renamed", () => {
  assert.throws(() => trusted(`<main @bad="1"/>`), /invalid Hson attribute name "@bad"/);
  assert.throws(
    () => convert_html_element(direct_element("main", [{ name: "@bad", value: "1" }])),
    /invalid Hson attribute name "@bad"/,
  );
});

check("authored private names reject in headless source and direct Element ingress", () => {
  for (const privateName of [
    ORDINARY_PRIVATE,
    "_hson_attr_transit_bad",
    "_HSON_ATTR_TRANSIT_613a62",
    METADATA_PRIVATE,
  ]) {
    assert.throws(() => trusted(`<main ${privateName}="secret"/>`),
      /externally authored private/,
    );
    assert.throws(
      () => convert_html_element(direct_element("main", [{ name: privateName, value: "secret" }])),
      /externally authored private/,
    );
  }
});

check("direct SVG Element ingress rejects both private transit domains without mutation", () => {
  for (const privateName of [ORDINARY_PRIVATE, METADATA_PRIVATE]) {
    const attrs = [{ name: privateName, value: "secret" }];
    const element = direct_element("svg", attrs, SVG_NS);
    assert.throws(() => convert_html_branch(element, false), /externally authored private/);
    assert.deepEqual(attrs, [{ name: privateName, value: "secret" }]);
  }
});

check("raw canonical private attrs reject before serializer egress", () => {
  for (const privateName of [ORDINARY_PRIVATE, METADATA_PRIVATE]) {
    const graph: HsonNode = {
      $_tag: "_hson_root",
      $_content: [{
        $_tag: "_hson_elem",
        $_content: [{ $_tag: "main", $_attrs: { [privateName]: "secret" }, $_content: [] }],
      }],
    };
    assert.throws(() => hsonTransform.fromNode(graph), /_hson_root is an internal attachment carrier/);
    const complete = graph.$_content[0];
    assert.ok(is_node(complete));
    assert.throws(() => hsonTransform.fromNode(complete), /invalid or reserved attribute name/);
    assert.throws(() => serialize_html(graph), /private .* transit name is forbidden/);
  }
});

check("ordinary duplicates are last-wins and case-equivalent in HTML", () => {
  const source = `<main id="a" ID="b" title="first" TITLE="last"/>`;
  const root = trusted(source);
  assert.equal(canonical_hson_graph_equal(must_tag(root, "main"), {
    $_tag: 'main', $_attrs: { id: 'b', title: 'last' }, $_content: [],
  }), true);
});

check("trusted HTML strings preserve exact values in special own attributes", () => {
  const root = trusted(
    '<main __proto__="  first   value  " constructor="ctor"><a __PROTO__="first" __proto__="" title="next"/></main>',
  );
  assert.deepEqual({ ...must_tag(root, "main").$_attrs }, {
    ["__proto__"]: "  first   value  ",
    constructor: "ctor",
  });
  assert.deepEqual({ ...must_tag(root, "a").$_attrs }, {
    ["__proto__"]: "",
    title: "next",
  });
  const sibling = trusted('<main><i __proto__="literal"/><b title="neighbor"/></main>');
  assert.deepEqual({ ...must_tag(sibling, "b").$_attrs }, { title: "neighbor" });
});

check("untrusted HTML filters the same attributes after source admission", () => {
  const source = '<main __proto__="literal" title="kept" style="color:red"></main>';
  const root = hsonTransform.fromUntrustedHtml(source).toNode();
  assert.deepEqual({ ...must_tag(root, "main").$_attrs }, { title: "kept" });
});

check("trusted HTML egress emits independently admitted special own attributes", () => {
  const graph: HsonNode = { $_tag: "_hson_elem", $_content: [
    { $_tag: "main", $_attrs: { ["__proto__"]: "literal", title: "neighbor" }, $_content: [] },
  ] };
  const wire = hsonTransform.fromNode(graph).toHtml().serialize();
  assert.equal(wire, '<main __proto__="literal" title="neighbor"></main>');
  const element = graph.$_content[0];
  assert.ok(is_node(element));
  assert.equal(canonical_hson_graph_equal(element, must_tag(trusted(wire), "main")), true);
});

check("direct HTML elements and SVG Elements retain special own attributes", () => {
  const main = convert_html_element(direct_element("main", [
    { name: "__PROTO__", value: "literal" },
    { name: "toString", value: "neighbor" },
  ]));
  assert.deepEqual({ ...must_tag(main, "main").$_attrs }, {
    ["__proto__"]: "literal",
    tostring: "neighbor",
  });

  const expected = { ["__proto__"]: "literal", viewBox: "0 0 10 10" };
  const source = '<svg __proto__="literal" viewBox="0 0 10 10"/>';
  const dom = direct_element("svg", [
    { name: "__proto__", value: "literal" },
    { name: "viewBox", value: "0 0 10 10" },
  ], SVG_NS);
  for (const root of [trusted(source), trusted("<main>" + source + "</main>"), convert_html_branch(dom, false)]) {
    assert.deepEqual({ ...must_tag(root, "svg").$_attrs }, expected);
  }
});

check("duplicate colonized ordinary attrs use semantic identity and never suffix", () => {
  const source = `<main a:b="first" A:B="last"/>`;
  const root = trusted(source);
  const attrs = must_tag(root, "main").$_attrs;
  assert.equal(canonical_hson_graph_equal(must_tag(root, "main"), {
    $_tag: 'main', $_attrs: { 'a:b': 'last' }, $_content: [],
  }), true);
  assert.equal(Object.keys(attrs ?? {}).some((key) => key.endsWith("__1")), false);
});

check("duplicate class declarations merge stable unique tokens", () => {
  const source = `<main class="a b" CLASS="b c" class/>`;
  const root = trusted(source);
  assert.equal(must_tag(root, "main").$_attrs?.class, "a b c class");
});

check("duplicate minimized and valued attrs follow the same last-wins rule", () => {
  const minimized = trusted('<main disabled="custom" disabled/>');
  const valued = trusted('<main disabled disabled="custom"/>');
  assert.equal(must_tag(minimized, "main").$_attrs?.disabled, "disabled");
  assert.equal(must_tag(valued, "main").$_attrs?.disabled, "custom");
});

check("duplicate metadata declarations reject before ordinary duplicate policy", () => {
  assert.throws(() => trusted(`<main hson:quid="${Q1}" hson:quid="${Q1}"/>`),
    /duplicate Hson metadata attribute "hson:quid"/,
  );
  assert.throws(() => trusted(`<_hson_arr><_hson_ii hson:index="0" hson:index="0"><a/></_hson_ii></_hson_arr>`),
    /duplicate Hson metadata attribute "hson:index"/,
  );
});

check("direct Element admission preserves unique semantic names at its post-token boundary", () => {
  const attrs = [
    { name: "a:b", value: "1" },
    { name: "a__colon__b", value: "2" },
    { name: "data--attrmap", value: "application-owned" },
  ];
  const node = convert_html_element(direct_element("main", attrs));
  assert.deepEqual(must_tag(node, "main").$_attrs, {
    "a:b": "1",
    a__colon__b: "2",
    "data--attrmap": "application-owned",
  });
  assert.deepEqual(attrs, [
    { name: "a:b", value: "1" },
    { name: "a__colon__b", value: "2" },
    { name: "data--attrmap", value: "application-owned" },
  ]);
});

check("nested SVG xlink alias preserves supported spelling and attribute case", () => {
  const source = `<main><svg viewBox="0 0 10 10"><a xlink:href="/x"/></svg></main>`;
  const root = trusted(source);
  assert.equal(must_tag(root, "svg").$_attrs?.viewBox, "0 0 10 10");
  const link = must_tag(root, "a");
  assert.equal(link.$_attrs?.href, "/x");
  assert.equal(link.$_attrs?.["xlink:href"], undefined);
});

check("HTML runtime QUID metadata rejects case-insensitively", () => {
  const source = `<main Hson:QUID="${Q1}"/>`;
  assert.throws(() => trusted(source), /runtime QUID metadata is invalid in portable Transform input/);
});

check("standalone SVG and direct SVG Element use the same xlink alias rule", () => {
  const standalone = trusted(
    `<svg viewBox="0 0 10 10" xmlns:xlink="http://www.w3.org/1999/xlink"><a xlink:href="/x"/></svg>`,
  );
  const directLink = direct_element("a", [{ name: "xlink:href", value: "/x" }], SVG_NS);
  assert.equal(must_tag(standalone, "a").$_attrs?.href, "/x");
  assert.equal(must_tag(standalone, "a").$_attrs?.["xlink:href"], undefined);
  assert.equal(convert_html_branch(directLink, false).$_attrs?.href, "/x");
  assert.equal(convert_html_branch(directLink, false).$_attrs?.["xlink:href"], undefined);
  assert.equal(
    must_tag(trusted(`<svg><a xlink:href="/x" href="/native"/></svg>`), "a").$_attrs?.href,
    "/native",
  );
  assert.equal(
    convert_html_branch(direct_element("a", [
      { name: "xlink:href", value: "/x" },
      { name: "href", value: "/native" },
    ], SVG_NS), false).$_attrs?.href,
    "/native",
  );
});

check("transport-sensitive attrs satisfy parse/serialize/parse closure", () => {
  const source = `<main a:b="1" c:d="2" data--attrmap="owned" disabled/>`;
  const first = trusted(source);
  const wire = serialize_html(first);
  assert.equal(wire.includes("_hson_attr_transit_"), false);
  assert.equal(wire.includes("_hson_meta_attr_"), false);
  assert_canonical_oracle_graph_equal({
    launcher: "hson.attribute-transport",
    caseId: "html-transport-closure",
    operation: "parse-serialize-parse",
    expected: first,
    actual: trusted(wire),
  });
});

check("transport-sensitive attrs retain canonical equality through Hson text", () => {
  const first = trusted(`<main a:b="1" a__COLON__b="2" data--attrmap="owned"/>`);
  const semantic = detach_hson_root_value(first);
  const hsonText = hsonTransform.fromNode(semantic).toHson().serialize();
  const reparsed = hsonTransform.fromHson(hsonText).toNode();
  assertCanonicalSerializedClosure({
    launcher: "hson.attribute-transport",
    caseId: "hson-attribute-transport-closure",
    node: semantic,
    serialized: hsonText,
  });
  assert.equal(must_tag(reparsed, "main").$_attrs?.["a:b"], "1");
  assert.equal(must_tag(reparsed, "main").$_attrs?.a__colon__b, "2");
});

check("reserved text boundaries decode intentionally in trusted source", () => {
  const source = '<main><!--hson-text:0061-->a<!--hson-text:--><!--hson-text:0062-->b</main>';
  const graph = trusted(source);
  const cluster = must_tag(graph, "main").$_content[0] as HsonNode;
  assert.deepEqual(cluster.$_content.map((child) => (child as HsonNode).$_content[0]), ["a", "", "b"]);
  assert.throws(() => trusted('<main><!--hson-text:zz--></main>'), /malformed reserved Hson text payload/);
  assert.throws(() => trusted('<main><!--hson-text--></main>'), /malformed reserved Hson text boundary/);
  const planComment = trusted('<main><!--hson-boundary:plan:between:0-->a</main>');
  assert.ok(canonical_hson_graph_equal(planComment, trusted("<main>a</main>")));
  assert.throws(() => trusted("<main/><!--"), /unterminated XML comment/);
});

check("reserved RAWTEXT tokens decode in trusted source", () => {
  const source = "<style>/*hson-raw:0061003c002f007300740079006c0065003e0062*/</style>";
  const graph = trusted(source);
  const style = must_tag(graph, "style");
  const cluster = style.$_content[0] as HsonNode;
  assert.equal((cluster.$_content[0] as HsonNode).$_content[0], "a</style>b");
  assert.throws(() => trusted("<style>/*hson-raw:zz*/</style>"), /malformed reserved Hson raw-text token/);
  const literal = '<style>x/*hson-raw:0061*/</style>';
  const body = must_tag(trusted(literal), "style").$_content[0] as HsonNode;
  assert.equal((body.$_content[0] as HsonNode).$_content[0], "x/*hson-raw:0061*/");
  const segmented = '<style>/*hson-raw:a:005b002200610022002c00220022002c002200620022005d*/</style>';
  const leaves = (must_tag(trusted(segmented), "style").$_content[0] as HsonNode).$_content;
  assert.deepEqual(leaves.map((leaf) => (leaf as HsonNode).$_content[0]), ["a", "", "b"]);
  assert.throws(() => trusted("<style>/*hson-raw:a:zz*/</style>"), /malformed reserved Hson raw-text token/);
});

check("HTML QUID ingress rejects every structural carrier in portable source", () => {
  const cases = [
    `<_hson_root hson:quid="${Q1}"></_hson_root>`,
    `<_hson_obj hson:quid="${Q1}"></_hson_obj>`,
    `<_hson_elem hson:quid="${Q1}"></_hson_elem>`,
    `<_hson_arr hson:quid="${Q1}"></_hson_arr>`,
    `<_hson_ii hson:quid="${Q1}" hson:index="0"><_hson_val>1</_hson_val></_hson_ii>`,
    `<_hson_str hson:quid="${Q1}">&quot;x&quot;</_hson_str>`,
    `<_hson_val hson:quid="${Q1}">1</_hson_val>`,
  ];
  for (const source of cases) {
    const placement = /runtime QUID metadata is invalid in portable Transform input/;
    assert.throws(() => trusted(source), placement);
  }
});

check("structural HTML typed scalars use only the detached object carrier", () => {
  for (const [source, expected] of [
    [`<_hson_obj><_hson_val>false</_hson_val></_hson_obj>`, false],
    [`<_hson_obj><_hson_val>-0</_hson_val></_hson_obj>`, -0],
  ] as const) {
    const scalar = normalize_detached_hson_semantic_value(
      detach_hson_root_value(trusted(source)),
      "attribute-transport",
    );
    assert.equal(scalar.$_tag, "_hson_val");
    assert.equal(Object.is(scalar.$_content[0], expected), true);
  }

  assert.throws(() => trusted(`<_hson_elem><_hson_val>1</_hson_val></_hson_elem>`),
    /obsolete Hson HTML carrier/,
  );
});

check("reserved HTML transport lowering preserves exact canonical semantics", () => {
  const sources = [
    `<value><_hson_val>-0</_hson_val></value>`,
    `<div><!--hson-text:0061-->a<!--hson-text:--><!--hson-text:0062-->b</div>`,
  ];
  for (const [index, source] of sources.entries()) {
    const graph = trusted(source);
      }

  const scalar = detach_hson_root_value(trusted(sources[0]!));
  assert.equal(scalar.$_tag, "_hson_obj");
  const expectedScalar: HsonNode = {
    $_tag: '_hson_obj', $_content: [{ $_tag: 'value', $_content: [{
      $_tag: '_hson_obj', $_content: [{ $_tag: '_hson_val', $_content: [-0] }],
    }] }],
  };
  assert.equal(canonical_hson_graph_equal(scalar, expectedScalar), true);
  const output = hsonTransform.fromTrustedHtml(sources[0]!);
  assert.equal(canonical_hson_graph_equal(hsonTransform.fromHson(output.toHson().serialize()).toNode(), expectedScalar), true);
  assert.equal(canonical_hson_graph_equal(hsonTransform.fromBinary(output.toBinary().serialize()).toNode(), expectedScalar), true);
  const property = scalar.$_content[0] as HsonNode;
  const relationship = property.$_content[0] as HsonNode;
  assert.equal(relationship.$_tag, '_hson_obj');
  const value = relationship.$_content[0] as HsonNode;
  assert.equal(value.$_tag, "_hson_val");
  assert.equal(Object.is(value.$_content[0], -0), true);

  const text = ((detach_hson_root_value(trusted(sources[1]!)).$_content[0] as HsonNode).$_content[0] as HsonNode);
  assert.deepEqual(
    text.$_content.map((child) => (child as HsonNode).$_content[0]),
    ["a", "", "b"],
  );
  assert.throws(() => trusted(`<_hson_str data-x="lost">&quot;text&quot;</_hson_str>`),
    /obsolete Hson HTML carrier/,
  );
});

check("typed data quoted transport escapes Unicode separators and preserves exact multiline source", () => {
  const value = { text: '  first  \n\n\tsecond "quoted" \\ literal\\n </> «» [] {} %{literal} // &amp;\r\nlast  ',
    unicode: "雪😀 é \u0085 \u2028 \u2029", nested: [null, false, -0, { empty: "", blank: "  \n " }] };
  const data = Hson.data.from(value);
  const authored = Hson.document`<hson-part lib="parts" at="nav" :slide:data="${(data).toHson()}"/>`;
  assert.doesNotMatch(authored, /[\u0085\u2028\u2029]/);
  for (const escape of ["\\u0085", "\\u2028", "\\u2029"]) assert.ok(authored.includes(escape));
  const parsed = nodes(hsonTransform.fromHson(authored).toNode()).find(node => node.$_tag === "hson-part")!;
  assert.equal(parsed.$_attrs?.[":slide:data"], data.toHson());
  assert.deepEqual((data).materialize(), value);
  const compact = hsonTransform.fromHson((data).toHson()).toHson().noBreak().serialize();
  const literal = `<hson-part lib="parts" at="nav" :slide:data=${JSON.stringify(compact)}/>`;
  const decoded = nodes(hsonTransform.fromHson(literal).toNode()).find(node => node.$_tag === "hson-part")!.$_attrs?.[":slide:data"];
  assert.equal(decoded, compact);
  assert.equal(typeof decoded, "string");
  if (typeof decoded !== "string") throw Error("Expected data string");
  assert.deepEqual((Hson.data.fromSource(compact)).materialize(), value);
  for (const raw of ["\n", "\r", "\r\n", "\t"]) {
    const value = must_tag(hsonTransform.fromHson(`<p x="a${raw}b"/>`).toNode(), "p").$_attrs?.x;
    assert.equal(value, `a${raw === "\t" ? "\t" : "\n"}b`);
  }
  assert.throws(() => hsonTransform.fromHson('<p x="a\u0001b"/>').toNode(), {code: "HSON_STRING_CONTROL_UNESCAPED"});
  assert.throws(() => Hson.document`<hson-part :x:data=${(data).toHson()}/>`);
  assert.throws(() => Hson.document`<main ${(data).toHson()}/>`);
});

process.stdout.write(`# ${checks} ordinary attribute transport checks passed\n`);
testEvents.terminal("pass");
