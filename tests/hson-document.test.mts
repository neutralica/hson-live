import { read_livemap_document_logical_location } from "../src/api/livemap/livemap.document.location.ts";
import { document_hson_value } from "./helpers/document-hson-value.mts";
import assert from "node:assert/strict";

import * as publicApi from "../src/index.ts";
import { ANY_DOCUMENT, Hson, hsonLiveMap, hsonLiveTree, hsonTransform, type HsonDocument } from "../src/index.ts";
import { canonical_hson_graph_equal } from "../src/core/canonical-hson-equal.ts";
import { serialize_hson_owned_document_content } from "../src/api/transform/serializers/serialize-hson.ts";
import type { HsonCanonical } from "../src/api/transform/transform.types.ts";
import type { HsonNode } from "../src/core/types.ts";
import { create_test_event_emitter } from "./test-events.mjs";

const HtmlPageSchema = Hson.schema.fromHson(`<schema "hson:schema" type "document" tag "html" content <sequence [<tag "head" content <sequence [<tag "style" content "string">]>>, <tag "body" content "empty">]>>` as Parameters<typeof Hson.schema.fromHson>[0]);
const ScriptSchema = Hson.schema.fromHson(`<schema "hson:schema" type "document" tag "script" attrs <props <src "string">> content "empty">` as Parameters<typeof Hson.schema.fromHson>[0]);
const StyleSchema = Hson.schema.fromHson(`<schema "hson:schema" type "document" tag "style" content "string">` as Parameters<typeof Hson.schema.fromHson>[0]);


const testEvents = create_test_event_emitter("hson.hson-document", undefined, import.meta.url);
let checks = 0;

function check(name: string, run: () => void): void {
  testEvents.case_begin(name, name);
  try {
    run();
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

function canonical(source: string): HsonCanonical {
  return source as HsonCanonical;
}

function node(tag: string, content: HsonNode["$_content"] = []): HsonNode {
  return { $_tag: tag, $_content: content };
}

function root(...content: HsonNode[]): HsonNode {
  return node("_hson_root", content);
}

function str(value: string): HsonNode {
  return node("_hson_str", [value]);
}

function every_object_is_frozen(value: unknown, seen = new WeakSet<object>()): boolean {
  if (typeof value !== "object" || value === null || seen.has(value)) return true;
  seen.add(value);
  if (!Object.isFrozen(value)) return false;
  return Reflect.ownKeys(value).every((key) => {
    const descriptor = Reflect.getOwnPropertyDescriptor(value, key);
    return descriptor === undefined || !("value" in descriptor)
      || every_object_is_frozen(descriptor.value, seen);
  });
}

check("document Hson constructs one, many, text, quoted-empty, and mixed documents", () => {
  const fixtures = [
    Hson.canonical`<main/>`,
    Hson.canonical`<main/><aside/>`,
    Hson.canonical`"ordinary text"`,
    Hson.canonical`""`,
    Hson.document`"before"<main/>"after"`,
  ];
  const documents = fixtures.map((source) => Hson.document.fromHson(Hson.canonical`${source}`));
  assert.deepEqual(documents.map((document) => Hson.document.toNode(document).$_content.length), [1, 2, 1, 1, 3]);
  assert.equal(documents[3], `""`);
  for (const document of documents) {
    assert.equal(Hson.document.toNode(document).$_tag, "_hson_root");
    assert.equal(Hson.document.fromHson(document), document);
  }
});

check("all tokenless authored document sources reject consistently", () => {
  for (const source of ["", " ", "\t", "\n", "\r\n", "// comment", "// comment\n", " \t// comment\r\n // another\n"]) {
    const strings = Object.freeze(Object.assign([source], { raw: Object.freeze([source]) }));
    assert.throws(() => Hson.document(strings), {code: "HSON_DOCUMENT_EMPTY"}, JSON.stringify(source));
    assert.throws(() => Hson.document.fromHson(canonical(source)), {code: "HSON_SOURCE_EMPTY"}, JSON.stringify(source));
    assert.throws(() => Hson.canonical(strings), {code: "HSON_SOURCE_EMPTY"});
    assert.throws(() => Hson.data(strings));
    assert.throws(() => hsonTransform.fromHson(source).toNode(), {code: "HSON_SOURCE_EMPTY"});
  }
  assert.throws(() => Hson.document``);
  assert.throws(() => Hson.document.toNode("" as HsonDocument), {code: "HSON_SOURCE_EMPTY"});
  assert.equal(Hson.document.toNode(ANY_DOCUMENT.certify(Hson.document`""`)).$_content.length, 1);
});

check("attrs and structured style retain portable document closure", () => {
  const document = Hson.document.fromHson(
    Hson.canonical`<main class="shell" hidden style=<color "red" marginTop "2px"> <span "ready"/>/>`,
  );
  const first = Hson.document.toNode(document).$_content[0];
  assert.ok(typeof first === "object" && first !== null);
  assert.deepEqual(first.$_attrs, {
    class: "shell",
    hidden: "hidden",
    style: { color: "red", marginTop: "2px" },
  });
  assert.equal(first.$_meta?.quid, undefined);
  assert.doesNotMatch(document, /@000000001|@000000002/);
  assert.equal(Hson.document.fromHson(document), document);
});

check("fromNode accepts only established document boundary shapes and always roots them", () => {
  const ordinary = node("main");
  const detachedText = str("text");
  const detachedCluster = node("_hson_elem", [node("header"), str("middle"), node("footer")]);
  const attachedCluster = root(node("_hson_elem", [node("main")]));
  const attachedDirect = root(node("main"), str("tail"));
  for (const input of [ordinary, detachedText, detachedCluster, attachedCluster, attachedDirect]) {
    const document = Hson.document.fromNode(input);
    assert.equal(Hson.document.toNode(document).$_tag, "_hson_root");
    assert.equal(Hson.document.fromHson(document), document);
  }
});

check("own __proto__ attributes satisfy exact Document notation closure", () => {
  const graph = root({ $_tag: "item", $_attrs: { ["__proto__"]: "literal" }, $_content: [] });
  const document = Hson.document.fromNode(graph);
  assert.equal(document, '<item __proto__="literal"/>');
  assert.equal(Hson.document.fromHson(document), document);
  assert.equal(canonical_hson_graph_equal(graph, Hson.document.toNode(document)), true);
});

check("data and malformed structural graphs reject document admission", () => {
  const invalid: HsonNode[] = [
    node("_hson_obj"),
    node("_hson_arr"),
    node("_hson_ii", [str("x")]),
    node("_hson_val", [-0]),
    node("_hson_unknown"),
    node("_hson_str", []),
    node("_hson_elem", []),
    root(node("_hson_obj")),
    root(node("_hson_root")),
    { $_tag: "_hson_root", $_meta: { quid: "000000001" }, $_content: [] },
  ];
  for (const input of invalid) assert.throws(() => Hson.document.fromNode(input));
  for (const source of [Hson.canonical`<>`, Hson.canonical`[]`, Hson.canonical`true`, Hson.canonical`-0`]) {
    assert.throws(() => Hson.document.fromHson(source));
  }
  for (const source of [canonical(" "), canonical("\n"), canonical("// comment")]) {
    assert.throws(() => Hson.document.fromHson(source));
  }
});

check("fromNode rejects valid runtime graphs that are not exact notation values", () => {
  const runtimeAttrs = root({ $_tag: "main", $_attrs: { count: 2 }, $_content: [] });
  const rawStyleAttrs: NonNullable<HsonNode["$_attrs"]> = {};
  Reflect.set(rawStyleAttrs, "style", "color: red");
  const rawStyle = root({ $_tag: "main", $_attrs: rawStyleAttrs, $_content: [] });
  const typedStyle = root({
    $_tag: "main",
    $_attrs: { style: { width: { value: 2, unit: "px" } } },
    $_content: [],
  });
  const zeroStyle = root({ $_tag: "main", $_attrs: { style: { width: 0 } }, $_content: [] });
  const negativeZeroStyle = root({ $_tag: "main", $_attrs: { style: { width: -0 } }, $_content: [] });
  for (const input of [rawStyle, typedStyle, zeroStyle, negativeZeroStyle]) {
    assert.ok(canonical_hson_graph_equal(input, Hson.document.toNode(Hson.document.fromNode(input))));
  }
  const runtimeStyle = root({ $_tag: "main", $_attrs: { style: { width: { value: 2, unit: undefined } } }, $_content: [] });
  for (const input of [runtimeAttrs, runtimeStyle]) {
    assert.throws(
      () => Hson.document.fromNode(input),
      /notation|attribute|style|closure/i,
    );
  }
});

check("descriptor-safe admission rejects cycles, accessors, sparse arrays, symbols, and prototypes", () => {
  const cyclic = root(node("main"));
  cyclic.$_content.push(cyclic);

  let getterRuns = 0;
  const accessor = node("main");
  Object.defineProperty(accessor, "$_attrs", {
    enumerable: true,
    get() {
      getterRuns += 1;
      return { id: "x" };
    },
  });

  const sparse = root(node("main"));
  sparse.$_content = Array(1);

  const symbol = root(node("main"));
  Object.defineProperty(symbol.$_content[0] as object, Symbol("surprise"), {
    value: true,
    enumerable: true,
  });

  class CustomNode {
    $_tag = "main";
    $_content: HsonNode["$_content"] = [];
  }

  const extra = root(node("main"));
  Reflect.set(extra.$_content[0] as object, "unexpected", true);

  for (const input of [cyclic, accessor, sparse, symbol, new CustomNode() as HsonNode, extra]) {
    assert.throws(() => Hson.document.fromNode(input));
  }
  assert.equal(getterRuns, 0);
});

check("invalid attr, metadata, and QUID structures reject", () => {
  const invalid: HsonNode[] = [
    root({ $_tag: "main", $_attrs: {}, $_content: [] }),
    root({ $_tag: "main", $_attrs: { "bad^name": "x" }, $_content: [] }),
    root({ $_tag: "main", $_meta: {}, $_content: [] }),
    root({ $_tag: "main", $_meta: { quid: "invalid" }, $_content: [] }),
    root({ $_tag: "main", $_meta: { index: "0" }, $_content: [] }),
  ];
  for (const input of invalid) assert.throws(() => Hson.document.fromNode(input));
});

check("construction owns and deeply freezes a graph without freezing caller state", () => {
  const style = { color: "red" };
  const attrs = { id: "original", style };
  const child = { $_tag: "main", $_attrs: attrs, $_content: [node("_hson_elem", [str("before")])] };
  const input = root(child);
  const document = Hson.document.fromNode(input);
  assert.equal(Object.isFrozen(input), false);
  assert.equal(Object.isFrozen(child), false);
  assert.equal(Object.isFrozen(attrs), false);
  assert.equal(Object.isFrozen(style), false);

  attrs.id = "changed";
  style.color = "blue";
  child.$_content.length = 0;
  input.$_content.length = 0;
  assert.equal(document, `<main id="original" style=<color "red"> "before"/>`);
  assert.equal(typeof document, "string");
  assert.equal(Object.isFrozen(document), true);
});

check("toNode returns independent mutable deep clones", () => {
  const document = Hson.document.fromHson(Hson.canonical`<main style=<color "red"> <span "ready"/>/>`);
  const first = Hson.document.toNode(document);
  const second = Hson.document.toNode(document);
  assert.notEqual(first, second);
  assert.notEqual(first.$_content, second.$_content);
  assert.notEqual(first.$_content[0], second.$_content[0]);
  assert.equal(Object.isFrozen(first), false);
  const firstMain = first.$_content[0];
  const secondMainBefore = second.$_content[0];
  assert.ok(typeof firstMain === "object" && firstMain !== null);
  assert.ok(typeof secondMainBefore === "object" && secondMainBefore !== null);
  assert.notEqual(firstMain.$_attrs, secondMainBefore.$_attrs);
  assert.notEqual(firstMain.$_attrs?.style, secondMainBefore.$_attrs?.style);
  assert.equal(typeof firstMain.$_attrs?.style, "object");
  assert.equal(typeof secondMainBefore.$_attrs?.style, "object");
  if (typeof firstMain.$_attrs?.style === "object") Reflect.set(firstMain.$_attrs.style, "color", "blue");
  const secondStyle = secondMainBefore.$_attrs?.style;
  assert.equal(typeof secondStyle === "object" ? secondStyle.color : undefined, "red");
  first.$_content.length = 0;
  const secondMain = second.$_content[0];
  assert.ok(typeof secondMain === "object" && secondMain !== null);
  secondMain.$_tag = "changed";
  assert.equal(document, `<main style=<color "red">\n  <span "ready"/>\n/>`);
  assert.equal(Hson.document.fromHson(document), document);
});

check("public document values are primitive strings with validated helper boundaries", () => {
  const genuine = Hson.document.fromHson(Hson.canonical`<main/>`);
  assert.equal(typeof genuine, "string");
  assert.equal(Object.hasOwn(publicApi, "HsonDocument"), false);
  assert.throws(() => Hson.document.toNode({ value: genuine } as unknown as HsonDocument));
  const forged = "<main  />" as HsonDocument;
  assert.equal(Hson.document.fromHson(forged), genuine);
  assert.deepEqual(Hson.document.toNode(forged), Hson.document.toNode(genuine));
});

check("equality uses exact canonical graph distinctions", () => {
  const exact = Hson.document.fromHson(Hson.canonical`<a id="x"/><b/>`);
  assert.equal(exact, Hson.document.fromHson(exact));
  assert.notEqual(exact, Hson.document`<b/><a id="x"/>`);
  assert.notEqual(exact, Hson.document`<a id="y"/><b/>`);
  assert.throws(() => Hson.document.fromHson(canonical("")));
  assert.throws(() => Hson.document.fromNode(root()), /at least one content item/);
  assert.notEqual(Hson.document.fromNode(root(str("a"), str("b"))), Hson.document.fromNode(root(str("ab"))));
  assert.notEqual(Hson.document`<box/>`, Hson.document`<box ""/>`);
  assert.throws(() => Hson.document`<main @000000001/>`, /runtime QUID metadata is invalid/);
});

check("every accepted fixture has total exact readable serialization closure", () => {
  const fixtures = [
    Hson.document.fromHson(Hson.canonical`<main/>`),
    Hson.document.fromHson(Hson.canonical`<main/><aside/>`),
    Hson.document.fromHson(Hson.canonical`"text"`),
    Hson.document.fromHson(Hson.canonical`""`),
    Hson.document`"a"<b/>"c"`,
    Hson.document.fromHson(Hson.canonical`<main id="x" style="color: red"/>`),
    Hson.document.fromNode(root(str("a"), str("b"))),
  ];
  for (const document of fixtures) {
    const source = document;
    assert.equal(typeof source, "string");
    assert.equal(Hson.document.fromHson(Hson.canonical`${source}`), document);
  }
  assert.equal(fixtures[1], "<main/>\n<aside/>");
  assert.doesNotMatch(fixtures[1] ?? "", /_hson_root/);
});

check("every nonempty document root shape closes through generic Hson and exact document qualification", () => {
  const fixtures = [
    Hson.document`"a"`,
    Hson.document`"a" "b"`,
    Hson.document`""`,
    Hson.document`"" ""`,
    Hson.document`<p/>`,
    Hson.document`<p/><q/>`,
    Hson.document`"a"<p/>`,
    Hson.document`<p/>"a"`,
    Hson.document`"a"<p/>"b"`,
    Hson.document`"a" "" "b"`,
    Hson.document`<p "a" "" "b"/>`,
  ];
  for (const document of fixtures) {
    const owned = Hson.document.toNode(ANY_DOCUMENT.certify(document));
    const generic = hsonTransform.fromHson(document).toNode();
    assert.equal(canonical_hson_graph_equal(Hson.document.toNode(Hson.document.fromNode(generic)), owned), true);
    for (const noBreak of [false, true]) {
      const source = serialize_hson_owned_document_content(owned, { noBreak });
      const semantic = hsonTransform.fromHson(source).toNode();
      const qualified = Hson.document.toNode(Hson.document.fromNode(semantic));
      assert.equal(canonical_hson_graph_equal(qualified, owned), true, source);
      assert.equal(canonical_hson_graph_equal(Hson.document.toNode(ANY_DOCUMENT.certify(source)), owned), true);
    }
  }
});

check("generic mixed and text sequences retain lower-level representation but reject governed admission", () => {
  for (const document of [Hson.document`"a"<p/>"b"`, Hson.document`"a" "" "b"`]) {
    const semantic = hsonTransform.fromHson(document).toNode();
    const qualified = Hson.document.fromNode(semantic);
    const read = (index: number) => read_livemap_document_logical_location(Hson.document.toNode(qualified), "document", [index]);
    assert.equal(read(0), "a"); assert.equal(read(2), "b");
    if (document.includes("<p/>")) assert.deepEqual(read(1), node("p"));
    else assert.equal(read(1), "");
    assert.throws(() => hsonLiveMap.create({ page: { document: qualified, schema: ANY_DOCUMENT } }), /exactly one/);
  }
});

check("the core value has no DOM dependency or browser-realization surface", () => {
  const document = Hson.document.fromHson(Hson.canonical`<main/>`);
  for (const name of ["fromTrustedHtml", "fromUntrustedHtml", "toHtml", "toBrowserHtml", "toDom"]) {
    assert.equal(name in Hson.document, false);
    assert.equal(name in Object(document), false);
  }
});

check("single raw-text substitutions preserve ordinary and complete managed CSS", () => {
  assert.equal(typeof globalThis.document, "undefined");
  const tree = hsonLiveTree.fromHson("<main/>", { isolated: true });
  tree.css.global.sel("body").set.margin("0");
  tree.css.global.media({ maxWidth: 600 }).sel("body").set.margin("1rem");
  tree.css.selector("& > .label").set.color("white");
  tree.css.global.atProperty.register(["--phase", "<number>", "0"]);
  tree.css.global.keyframes.set({
    name: "fade", steps: { from: { opacity: "0" }, to: { opacity: "1" } },
  });
  assert.ok(tree.css.snapshot().includes("\n"));

  for (const cssText of [
    "body{margin:0}",
    tree.css.snapshot(),
    '.deck::before{content:"a:b;{c}";animation:fade 250ms ease-in-out;}',
    " \nbody{margin:0}\n ",
    'a::before{content:"</stylesheet> </script> 😀";}',
  ]) {
    const page = Hson.document`<html <head <style "${cssText}"/>/> <body/>/>`;
    const transport = hsonTransform.fromHson(page).toHtml().serialize();
    assert.equal(hsonTransform.fromTrustedHtml(transport).toHson().serialize(), page);
    assert.doesNotMatch(transport, /<\/?_hson_(?:elem|str)(?=[\s>])/);
    const map = hsonLiveMap.create({ page: { document: page, schema: HtmlPageSchema } });
    const browserHtml = map.doc.must("page").render();
    assert.ok(browserHtml.includes(`<style>${cssText}</style>`));
    assert.doesNotMatch(browserHtml, /hson-raw:/);
  }
  tree.remove();
});

check("external script admits, inline script rejects, and unsafe style closes reject browser realization", () => {
  const script = Hson.document`<script src="/app.js"/>`;
  assert.equal(hsonTransform.fromHson(script).toHtml().serialize(), '<script src="/app.js"></script>');
  assert.equal(hsonLiveMap.create({ page: { document: script, schema: ANY_DOCUMENT } }).doc.must("page").render(), '<!doctype html><html><head></head><body><script src="/app.js"></script></body></html>');
  for (const admit of [() => Hson.document`<script "go()"/>`, () => Hson.document`<script src="/app.js" "go()"/>`]) {
    assert.throws(admit, error => error instanceof Error && error.cause instanceof Error
      && /requires src and no content/.test(error.cause.message));
  }

  const unsafe = Hson.document`<style "${"a{} </style> body{}"}"/>`;
  assert.throws(() => hsonLiveMap.create({ page: { document: unsafe } }), /closing sentinel/);
});

check("single style leaf uses exact RAWTEXT lexical transport", () => {
  assert.equal(hsonTransform.fromHson(Hson.document`<style/>`).toHtml().serialize(), "<style></style>");
  const values = [
    "a{color:red}", "a\nb", " \nbody{margin:0}\n ", "a\rb", "a\r\nb",
    "\0", "\b", "\f", "\ud800", "\udc00", "<", "</style>", "</StYlE>",
    "<![CDATA[x]]>", "<!--", 'a{content:"<x>"}', "@property --x{syntax:'<number>'}",
    "@keyframes fade{from{opacity:0}to{opacity:1}}", "/*hson-raw:0061*/",
  ];
  for (const value of values) {
    const page = Hson.document`<style "${value}"/>`;
    const html = hsonTransform.fromHson(page).toHtml().serialize();
    assert.equal(hsonTransform.fromTrustedHtml(html).toHson().serialize(), page, JSON.stringify(value));
    assert.doesNotMatch(html, /<\/?_hson_(?:elem|str)(?=[\s>])/);
  }
  const closing = Hson.document`<style "${"a</style>b"}"/>`;
  const wire = hsonTransform.fromHson(closing).toHtml().serialize();
  assert.equal(wire, "<style>/*hson-raw:0061003c002f007300740079006c0065003e0062*/</style>");
  assert.equal(hsonTransform.fromTrustedHtml(wire).toHson().serialize(), closing);
});

check("document style and script semantic admission rejects invalid bodies", () => {
  const invalid = [
    '<style ""/>', '<style "a" "b"/>', '<style "" "b"/>',
    '<style <b "x"/>/>', '<script/>', '<script "go()"/>',
    '<script src="/app.js" "go()"/>', '<script src="/app.js" ""/>',
  ];
  for (const source of invalid) {
    const graph = hsonTransform.fromHson(source).toNode();
    assert.throws(() => Hson.document.fromNode(graph), /Document <(?:style|script)>/);
    assert.throws(() => Hson.document.fromHson(hsonTransform.fromHson(source).toHson().serialize()), /Document <(?:style|script)>/);
    assert.throws(() => hsonLiveMap.create({ page: { document: source, schema: source.includes("script") ? ScriptSchema : StyleSchema } }), /Document <(?:style|script)>|Browser realization/);
  }
  for (const tag of ["style", "script"]) {
    for (const payload of [
      node("_hson_obj", [node("x", [node("_hson_val", [1])])]),
      node("_hson_arr", [node("_hson_ii", [node("_hson_val", [1])])]),
      node("_hson_val", [1]),
    ]) {
      assert.throws(() => Hson.document.fromNode(root(node(tag, [payload]))));
    }
  }
  for (const [admit, tag] of [
    [() => Hson.document`<style ""/>`, "style"],
    [() => Hson.document`<style "a" "b"/>`, "style"],
    [() => Hson.document`<style <b "x"/>/>`, "style"],
    [() => Hson.document`<script/>`, "script"],
    [() => Hson.document`<script src="/app.js" ""/>`, "script"],
  ] as const) {
    assert.throws(admit, error => error instanceof Error
      && error.cause instanceof Error && error.cause.message.includes(`Document <${tag}>`));
  }
});

check("quoted text remains a string and unquoted document content composes structurally", () => {
  const ordinary = Hson.document`<main "${"a < b & c"}"/>`;
  assert.equal(hsonTransform.fromHson(ordinary).toHtml().serialize(), "<main>a &lt; b &amp; c</main>");

  const child = Hson.document`<style "body{margin:0}"/>`;
  const parent = Hson.document`<html <head ${child}/> <body/>/>`;
  const html = Hson.document.toNode(ANY_DOCUMENT.certify(parent)).$_content[0] as HsonNode;
  const head = ((html.$_content[0] as HsonNode).$_content[0] as HsonNode);
  assert.equal(head.$_tag, "head");
  assert.equal((head.$_content[0] as HsonNode).$_tag, "_hson_elem");
  assert.equal(((head.$_content[0] as HsonNode).$_content[0] as HsonNode).$_tag, "style");
});

process.stdout.write(`1..${checks}\n`);
testEvents.terminal("pass");
