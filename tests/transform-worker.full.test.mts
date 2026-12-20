import assert from "node:assert/strict";
import { create_test_event_emitter } from "./test-events.mjs";
import { hsonTransform } from "../src/api/transform/index.ts";
import { assertCanonicalClosure } from "../src/diagnostics/transform-test-oracle.ts";
import { hsonCalc } from "../src/number.ts";
import { read_transform_error_details, TransformError } from "../src/core/errors.ts";
import type { HsonNode } from "../src/core/types.ts";
import {
  ADJACENT_DUPLICATE_JSON_ERROR,
  ADJACENT_DUPLICATE_JSON_SOURCE,
  DIRECT_INTEGER_KEY_SOURCE,
  directIntegerKeyFixture,
} from "./fixtures/structural-json-order-fixtures.mts";
import { detach_hson_root_value } from "../src/api/transform/utils/node-utils/detach-hson-root-value.ts";
import { canonical_hson_graph_equal } from "../src/core/canonical-hson-equal.ts";


const Q1 = "000000001";

const testEvents = create_test_event_emitter("transform.worker", undefined, import.meta.url);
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

function walk(node: HsonNode, visit: (current: HsonNode) => void): void {
  visit(node);
  for (const child of node.$_content) {
    if (typeof child === "object" && child !== null) walk(child, visit);
  }
}

check("the transform facade exposes calc and seven synchronous constructors", () => {
  assert.deepEqual(Object.keys(hsonTransform), [
    "calc",
    "fromHson",
    "fromBinary",
    "fromJson",
    "fromJsonValue",
    "fromNode",
    "fromTrustedHtml",
    "fromUntrustedHtml",
  ]);
});

check("Transform outputs omit browser-dependent post-output sanitation", () => {
  for (const output of [
    hsonTransform.fromHson(`<worker/>`),
    hsonTransform.fromJson({ ready: true }),
    hsonTransform.fromJsonValue("true"),
    hsonTransform.fromNode({ $_tag: "_hson_elem", $_content: [{ $_tag: "worker", $_content: [] }] }),
  ]) assert.equal("sanitizeBEWARE" in output, false);
});

check("Worker-safe generic Transform keeps zero-length source invalid", () => {
  assert.throws(
    () => hsonTransform.fromHson("").toNode(),
    (cause) => cause instanceof TransformError && cause.code === "HSON_SOURCE_EMPTY",
  );
  assert.equal(hsonTransform.fromHson(`""`).toNode().$_tag, "_hson_str");
});

check("the numeric leaf entrypoint is Worker-safe and preserves negative zero", () => {
  assert.equal(Object.is(hsonCalc(-0), -0), true);
  assert.equal(Object.is(hsonCalc(() => -0), -0), true);
});

check("Worker-safe Transform produces identity-free readable and compact Hson", () => {
  const node = hsonTransform
    .fromHson(`<worker "ready"/>`)
    .toNode();
  assert.equal(
    hsonTransform.fromNode(node).toHson().serialize(),
    `<worker "ready"/>`,
  );
  assert.equal(
    hsonTransform.fromNode(node).toHson().noBreak().serialize(),
    `<worker "ready"/>`,
  );
  assert.equal(
    hsonTransform.fromNode(node).toHson().serialize(),
    `<worker "ready"/>`,
  );
});

check("Worker-safe Transform oracle proves strict closure without Node support", () => {
  const result = assertCanonicalClosure({
    launcher: "transform-worker",
    caseId: "worker-strict-closure",
    ingress: "hson-source",
    source: `<worker "ready"/>`,
    cycles: 3,
  });
  assert.equal(result.serialized, `<worker "ready"/>`);
});

check("Worker-safe structural JSON preserves order and duplicate identity", () => {
  const baseline = hsonTransform.fromHson(DIRECT_INTEGER_KEY_SOURCE).toNode();
  const wire = hsonTransform.fromNode(baseline).toJson().serialize();
  assert.equal(wire, directIntegerKeyFixture.expectedJson);
  const reparsed = detach_hson_root_value(hsonTransform.fromJson(wire).toNode());
  assert.equal(canonical_hson_graph_equal(reparsed, baseline), true);
  let duplicate: TransformError | undefined;
  assert.throws(
    () => hsonTransform.fromJson(ADJACENT_DUPLICATE_JSON_SOURCE).toNode(),
    (cause) => {
      if (!(cause instanceof TransformError)) return false;
      duplicate = cause;
      return cause.code === "HSON_JSON_DUPLICATE_PROPERTY";
    },
  );
  assert.deepEqual(read_transform_error_details(duplicate), ADJACENT_DUPLICATE_JSON_ERROR);
});

check("trusted HTML parses without browser globals", () => {
  assert.equal("document" in globalThis, false);
  const node = hsonTransform
    .fromTrustedHtml(`<section onclick="run()"><script>alert(1)</script><b>ready</b></section>`)
    .toNode();
  let foundScript = false;
  let foundHandler = false;
  walk(node, (current) => {
    if (current.$_tag === "script") foundScript = true;
    if (current.$_attrs?.onclick === "run()") foundHandler = true;
  });
  assert.equal(foundScript, true);
  assert.equal(foundHandler, true);
});

check("untrusted HTML is sanitized without browser globals", () => {
  assert.equal("window" in globalThis, false);
  const node = hsonTransform
    .fromUntrustedHtml(
      `<section style="color:red" onclick="run()"><script>alert(1)</script><a href="javascript:bad()">ready</a></section>`,
    )
    .toNode();
  walk(node, (current) => {
    assert.notEqual(current.$_tag, "script");
    assert.equal(current.$_attrs?.style, undefined);
    assert.equal(current.$_attrs?.onclick, undefined);
    if (current.$_tag === "a") assert.equal(current.$_attrs?.href, undefined);
  });
});

check("existing HTML graphs are sanitized by explicit untrusted re-ingress", () => {
  const trusted = hsonTransform.fromTrustedHtml(
    `<section onclick="run()"><script>alert(1)</script><b>ready</b></section>`,
  );
  const html = trusted.toHtml().serialize();
  const sanitized = hsonTransform.fromUntrustedHtml(html).toNode();
  walk(sanitized, (current) => {
    assert.notEqual(current.$_tag, "script");
    assert.equal(current.$_attrs?.onclick, undefined);
  });
  assert.equal(hsonTransform.fromNode(detach_hson_root_value(sanitized)).toHtml().serialize().includes("ready"), true);
});

check("untrusted Worker parsing retains ordinary data while removing unsafe behavior", () => {
  const node = hsonTransform
    .fromUntrustedHtml(
      `<main><span data-_quid="application" onclick="run()">ready</span></main>`,
    )
    .toNode();
  let span: HsonNode | undefined;
  walk(node, (current) => {
    if (current.$_tag === "span") span = current;
  });
  assert.equal(span?.$_meta?.quid, undefined);
  assert.equal(span?.$_attrs?.["data-_quid"], "application");
  assert.equal(span?.$_attrs?.onclick, undefined);
});

check("untrusted Worker parsing routes malformed and unknown metadata to canonical admission", () => {
  for (const [source, reason] of [
    [`<main hson:quid="bad"/>`, /runtime QUID metadata is invalid/],
    [`<main hson:unknown="value"/>`, /unknown Hson metadata markup name "hson:unknown"/],
    [`<main hson:index="0"/>`, /metadata "index" is not defined for node "main"/],
  ] as const) {
    assert.throws(() => hsonTransform.fromUntrustedHtml(source), reason);
  }
});

check("untrusted Worker parsing admits valid wrapper metadata and rejects malformed indexes", () => {
  const node = hsonTransform
    .fromUntrustedHtml(
      `<_hson_arr><_hson_ii hson:index="0"><_hson_val>1</_hson_val></_hson_ii></_hson_arr>`,
    )
    .toNode();
  let wrapper: HsonNode | undefined;
  walk(node, (current) => {
    if (current.$_tag === "_hson_ii") wrapper = current;
  });
  assert.equal(wrapper?.$_meta?.index, "0");
  assert.throws(
    () => hsonTransform.fromUntrustedHtml(
      `<_hson_arr><_hson_ii hson:index="banana"><_hson_val>1</_hson_val></_hson_ii></_hson_arr>`,
    ),
    /not an exact canonical index/,
  );
});

check("untrusted Worker parsing rejects metadata duplicates before decoding", () => {
  for (const source of [
    `<main hson:quid="${Q1}" hson:quid="000000002"/>`,
    `<main Hson:QUID="${Q1}" hson:quid="000000002"/>`,
    `<_hson_arr><_hson_ii hson:index="0" hson:index="1"/></_hson_arr>`,
  ]) {
    assert.throws(
      () => hsonTransform.fromUntrustedHtml(source),
      /duplicate Hson metadata attribute/,
    );
  }
});

check("untrusted Worker parsing rejects both authored private transit domains", () => {
  for (const source of [
    `<main _hson_meta_attr_71756964="${Q1}"/>`,
    `<main _HSON_META_ATTR_authored="value"/>`,
    `<main _hson_attr_transit_613a62="value"/>`,
    `<main _HSON_ATTR_TRANSIT_authored="value"/>`,
  ]) {
    assert.throws(
      () => hsonTransform.fromUntrustedHtml(source),
      /externally authored private (?:Hson metadata|ordinary-attribute) transit name/,
    );
  }
});

check("untrusted Worker parsing keeps data-* application-owned", () => {
  const node = hsonTransform.fromUntrustedHtml(
    `<main data-_quid="q" data-_index="i" data--attrmap="map" hson-foo="ordinary"/>`,
  ).toNode();
  let main: HsonNode | undefined;
  walk(node, (current) => {
    if (current.$_tag === "main") main = current;
  });
  assert.deepEqual(Object.entries(main?.$_attrs ?? {}), [
    ["data-_quid", "q"],
    ["data-_index", "i"],
    ["data--attrmap", "map"],
  ]);
  assert.equal(main?.$_meta, undefined);
});

check("trusted standalone SVG owns complete content while retaining branch attributes", () => {
  const branch: HsonNode = {
    $_tag: "svg", $_attrs: { viewBox: "0 0 10 10" },
    $_content: [{ $_tag: "_hson_elem", $_content: [{ $_tag: "path", $_attrs: { "stroke-width": "2" }, $_content: [] }] }],
  };
  const complete: HsonNode = { $_tag: "_hson_elem", $_content: [branch] };
  const expected: HsonNode = { $_tag: "_hson_root", $_content: [complete] };
  const source = hsonTransform.fromTrustedHtml(`<svg viewBox="0 0 10 10"><path stroke-width="2"/></svg>`);
  assert.equal(canonical_hson_graph_equal(source.toNode(), expected), true);
  assert.equal(canonical_hson_graph_equal(hsonTransform.fromBinary(source.toBinary().serialize()).toNode(), complete), true);
  assert.equal(canonical_hson_graph_equal(hsonTransform.fromHson(source.toHson().serialize()).toNode(), complete), true);
  assert.throws(() => hsonTransform.fromNode(branch));
});

check("HTML lexical host names preserve structural object member ownership", () => {
  for (const key of ["br", "input", "script", "style", "svg", "textarea", "title"]) {
    const original = hsonTransform.fromJsonValue({ [key]: -0 });
    const restored = hsonTransform.fromTrustedHtml(original.toHtml().serialize());
    assert.equal(canonical_hson_graph_equal(restored.toNode(), original.toNode()), true, key);
  }
});

check("HTML transport validates literal XML names before serializing graph tags", () => {
  for (const name of ["img src=x onerror=probe()", "p><img src=x><p", "a:b:c", "p\n"]) {
    const graph: HsonNode = { $_tag: "_hson_elem", $_content: [{ $_tag: name, $_content: [] }] };
    assert.throws(() => hsonTransform.fromNode(graph).toHtml().serialize(), /element tag cannot be serialized as an XML name/);
  }
  for (const source of [
    '<svg><linearGradient/></svg>',
    '<x:グラフ xmlns:x="urn:test"><x:子/></x:グラフ>',
  ]) {
    const accepted = hsonTransform.fromTrustedHtml(source);
    const serialized = accepted.toHtml().serialize();
    const roundTrip = hsonTransform.fromTrustedHtml(serialized);
    assert.equal(canonical_hson_graph_equal(roundTrip.toNode(), accepted.toNode()), true);
  }
});

check("fully rejected untrusted markup reports sanitization failure", () => {
  assert.throws(
    () => hsonTransform.fromUntrustedHtml(`<script>alert(1)</script>`),
    /all content removed by sanitizer/,
  );
});

check("Worker-safe authored diagnostics retain portable codes and related positions", () => {
  assert.equal(hsonTransform.fromHson(`"a\tb"`).toNode().$_content[0], "a\tb");
  const multiline = '<a title=" a\t\r\n  b \r"/>';
  const normalized = hsonTransform.fromHson(multiline).toNode().$_content[0];
  assert(typeof normalized === "object" && normalized !== null);
  assert.equal(normalized.$_attrs?.title, " a\t\n  b \n");
  assert.throws(
    () => hsonTransform.fromHson('<a title="a\r\n\u0001b"/>').toNode(),
    (cause) => cause instanceof TransformError && cause.code === "HSON_STRING_CONTROL_UNESCAPED"
      && cause.source?.line === 2 && cause.source.column === 1,
  );
  let observed: TransformError | undefined;
  assert.throws(
    () => hsonTransform.fromHson(`<a 1 a 2>`).toNode(),
    (cause) => {
      if (!(cause instanceof TransformError)) return false;
      observed = cause;
      return cause.code === "HSON_OBJECT_DUPLICATE_MEMBER";
    },
  );
  assert.deepEqual(read_transform_error_details(observed), {
    operation: "tokenize-hson",
    code: "HSON_OBJECT_DUPLICATE_MEMBER",
    stage: "tokenization",
    source: { index: 5, line: 1, column: 6 },
    related: [{
      role: "first-declaration",
      source: { index: 1, line: 1, column: 2 },
    }],
  });
  assert.throws(
    () => hsonTransform.fromHson(`"a\u0001b"`).toNode(),
    (cause) => cause instanceof TransformError
      && cause.code === "HSON_STRING_CONTROL_UNESCAPED"
      && cause.source?.index === 2,
  );
  for (const [source, expected] of [
    ["01", {
      operation: "tokenize-hson",
      code: "HSON_NUMBER_LEADING_ZERO",
      stage: "tokenization",
      source: { index: 1, line: 1, column: 2 },
    }],
    ["+1", {
      operation: "tokenize-hson",
      code: "HSON_NUMBER_LEADING_PLUS",
      stage: "tokenization",
      source: { index: 0, line: 1, column: 1 },
    }],
  ] as const) {
    let numericError: TransformError | undefined;
    assert.throws(
      () => hsonTransform.fromHson(source).toNode(),
      (cause) => {
        if (!(cause instanceof TransformError)) return false;
        numericError = cause;
        return true;
      },
    );
    assert.deepEqual(read_transform_error_details(numericError), expected);
  }
});

const workerShaRepresentation = hsonTransform.fromHson(`<worker "ready"/>`).toHson();
const shaCase = "Worker-safe Transform hashes exact Hson output with WebCrypto";
testEvents.case_begin(shaCase, shaCase);
try {
  assert.equal(
    await workerShaRepresentation.sha256(),
    "673c50086ba4906100d29adeb6369f5b5761537f0c088cba73feb44f3ea0a70e",
  );
  testEvents.case_end(shaCase, "pass");
} catch (error) {
  const message = error instanceof Error ? error.message : "Check failed.";
  testEvents.diagnostic(shaCase, "assertion", message.slice(0, 1_000));
  testEvents.case_end(shaCase, "fail");
  testEvents.terminal("fail");
  throw error;
}
checks += 1;
process.stdout.write(`ok ${checks} - ${shaCase}\n`);
process.stdout.write(`# ${checks} DOM-free transform facade checks passed\n`);
testEvents.terminal("pass");
