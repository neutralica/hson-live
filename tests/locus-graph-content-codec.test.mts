import assert from "node:assert/strict";
import { create_test_event_emitter } from "./test-events.mjs";
import { parse_hson_exact_runtime } from "../src/internal/exact-runtime-hson-codec.ts";
import { detach_hson_root_value } from "../src/api/transform/utils/node-utils/detach-hson-root-value.ts";
import { canonical_hson_graph_equal } from "../src/core/canonical-hson-equal.ts";
import { is_Node } from "../src/core/node-guards.ts";
import { decodeCompatibilityValue } from "../src/api/continuation/closed/compatibility-decoder.ts";
import { ViewStateSnapshotCodecError } from "../src/api/livemap/livemap.document.view-state-codec.error.ts";
import type { HsonNode } from "../src/core/types.ts";
import { exact_tagged_payload, invalid_tagged_graphs } from "./helpers/tagged-codec-fixture.mts";
import { decode_closed_exact_hson_value, decode_exact_hson_value, encode_closed_exact_hson_value, encode_exact_hson_value } from "../src/api/livemap/livemap.document.view-state-codec.ts";
import {
  decode_locus_graph_content,
  decode_locus_portable_graph_content,
  encode_locus_portable_graph_content,
  encode_locus_graph_content,
  is_locus_encoded_graph_content,
  LocusGraphContentCodecError,
} from "../src/api/locus/locus.graph-content-codec.ts";


const testEvents = create_test_event_emitter("locus.graph-content-codec", undefined, import.meta.url);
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

function expect_rejection(value: unknown, code: string): void {
  assert.throws(
    () => decode_locus_graph_content(value),
    (cause) => cause instanceof LocusGraphContentCodecError && cause.code === code,
  );
}

check("exact graph payload round-trips nested nodes, typed attributes, structured style, and runtime QUIDs", () => {
  const source = detach_hson_root_value(parse_hson_exact_runtime(
    `<main @000000001 <input @000000002 checked="false"/>/>`,
  ));
  assert.equal(source.$_tag, "_hson_elem");
  const main = source.$_content[0];
  if (!is_Node(main)) throw new Error("Expected main");
  main.$_attrs = { style: { color: "red", width: { value: 2, unit: "px" } } };
  const encoded = encode_locus_graph_content(source);
  const decoded = decode_locus_graph_content(encoded);
  assert.equal(is_Node(decoded), true);
  if (!is_Node(decoded)) throw new Error("Expected node");
  assert.equal(canonical_hson_graph_equal(decoded, source), true);
  assert.notEqual(decoded, source);
  assert.deepEqual(Object.keys(encoded).sort(), ["format", "payload"]);
  assert.equal(encoded.format, "hson-graph");
  assert.equal(JSON.stringify(encoded).includes("$_tag"), false);
  assert.match(encoded.payload, /000000001/);
  const portable = encode_locus_portable_graph_content(source);
  assert.equal(portable.format, "hson-graph-portable");
  assert.doesNotMatch(portable.payload, /@00000000/);
  assert.ok(is_Node(decode_locus_portable_graph_content(portable)));
  assert.throws(() => decode_locus_graph_content(portable), /format is unknown/);
  assert.throws(() => decode_locus_portable_graph_content(encoded), /format is unknown/);
  assert.throws(() => decode_locus_portable_graph_content({ ...portable, payload: encoded.payload }), /content is invalid/);

});

check("canonical primitives round-trip without JSON-node projection", () => {
  for (const value of ["text", "", 0, -0, false, true, null] as const) {
    assert.deepEqual(decode_locus_graph_content(encode_locus_graph_content(value)), value);
  }
});

check("direct malformed machine graphs reject without selecting recovery", () => {
  for (const invalid of invalid_tagged_graphs) {
    const payload = exact_tagged_payload(invalid.value);
    assert.throws(() => decode_exact_hson_value(payload), invalid.name);
    expect_rejection({ format: "hson-graph", payload }, "LOCUS_GRAPH_CONTENT_PAYLOAD_INVALID");
    assert.equal(is_locus_encoded_graph_content({ format: "hson-graph", payload }), false, invalid.name);
    assert.throws(() => decode_locus_portable_graph_content({ format: "hson-graph-portable", payload }), invalid.name);
  }
  const invalidGraphs: HsonNode[] = [
    { $_tag: "span", $_content: [], $_meta: {} },
    { $_tag: "_hson_elem", $_content: [{ $_tag: "span", $_content: [], $_meta: {} }] },
    { $_tag: "_hson_obj", $_content: [{ $_tag: "_hson_obj", $_content: [] }] },
  ];
  for (const invalid of invalidGraphs) {
    assert.throws(() => encode_exact_hson_value(invalid));
    assert.throws(() => encode_locus_graph_content(invalid));
  }
});

check("generic carriers preserve lawful runtime distinctions with independent graph oracles", () => {
  const str = (value: string): HsonNode => ({ $_tag: "_hson_str", $_content: [value] });
  const graphs: HsonNode[] = [
    { $_tag: "_hson_root", $_content: [{ $_tag: "_hson_obj", $_content: [] }] },
    { $_tag: "_hson_root", $_content: [{ $_tag: "_hson_arr", $_content: [] }] },
    { $_tag: "_hson_root", $_content: [{ $_tag: "_hson_val", $_content: [-0] }] },
    { $_tag: "_hson_root", $_content: [{ $_tag: "_hson_elem", $_content: [str("")] }] },
    { $_tag: "_hson_arr", $_content: [] },
    { $_tag: "_hson_val", $_content: [-0] },
    { $_tag: "_hson_elem", $_content: [str("")] },
    { $_tag: "span", $_content: [{ $_tag: "_hson_elem", $_content: [str(""), str(" "), str("tail")] }],
      $_attrs: { checked: false, count: -0, optional: null, style: { width: { value: 2, unit: undefined } } }, $_meta: { quid: "000000001" } },
    { $_tag: "span", $_content: [], $_attrs: { style: {} } },
    { $_tag: "member", $_content: [{ $_tag: "_hson_obj", $_content: [str("")] }] },
  ];
  for (const graph of graphs) {
    const wire = encode_locus_graph_content(graph);
    const decoded = decode_locus_graph_content(wire);
    assert.ok(is_Node(decoded));
    assert.equal(canonical_hson_graph_equal(decoded, graph), true);
    assert.equal(is_locus_encoded_graph_content(wire), true);
    assert.equal(encode_locus_graph_content(decoded).payload, wire.payload);
    if (graph.$_meta?.quid) {
      assert.throws(() => decode_locus_portable_graph_content({ format: "hson-graph-portable", payload: wire.payload }));
      const style = decoded.$_attrs?.style;
      assert.ok(typeof style === "object" && style !== null && "width" in style);
      const width = style.width;
      assert.ok(typeof width === "object" && width !== null);
      assert.equal(Object.hasOwn(width, "unit"), true);
    }
  }
});

check("multiNodeDocument and empty-multiNodeDocument roots retain exact structure", () => {
  for (const source of [`"before" <em "middle"/> "after"`, ``]) {
    const root = source === ""
      ? { $_tag: "_hson_root", $_content: [] }
      : parse_hson_exact_runtime(source, { allowTopLevelDocumentText: true });
    const decoded = decode_locus_graph_content(encode_locus_graph_content(root));
    assert.equal(is_Node(decoded), true);
    if (!is_Node(decoded)) throw new Error("Expected node");
    assert.equal(canonical_hson_graph_equal(decoded, root), true);
  }
});

check("strict envelopes reject missing, extra, and malformed Hson fields", () => {
  expect_rejection(
    { format: "hson-graph" },
    "LOCUS_GRAPH_CONTENT_ENVELOPE_INVALID",
  );
  expect_rejection(
    { format: "hson-graph", payload: "", extra: true },
    "LOCUS_GRAPH_CONTENT_ENVELOPE_INVALID",
  );
  expect_rejection(
    { format: "hson-graph", payload: "<broken" },
    "LOCUS_GRAPH_CONTENT_PAYLOAD_INVALID",
  );
  expect_rejection(
    { format: "hson-graph", payload: "<main @0000000000000001/>" },
    "LOCUS_GRAPH_CONTENT_PAYLOAD_INVALID",
  );
});

check("duplicate runtime QUIDs and structurally invalid canonical nodes are rejected", () => {
  const valid = encode_locus_graph_content(
    detach_hson_root_value(parse_hson_exact_runtime(`<main @000000001 <p @000000002/>/>`)),
  );
  expect_rejection(
    { ...valid, payload: valid.payload.replace("000000002", "000000001") },
    "LOCUS_GRAPH_CONTENT_GRAPH_INVALID",
  );
  assert.throws(
    () => encode_locus_graph_content({ $_tag: "bad" } as never),
    (cause) => cause instanceof LocusGraphContentCodecError
      && cause.code === "LOCUS_GRAPH_CONTENT_GRAPH_INVALID",
  );
});

check("closed exact text preserves canonical numbers, escapes, and graph attribute storage", () => {
  for (const value of [null, true, false, -0, 1e-7, Number.MIN_VALUE, Number.MAX_VALUE,
    "", '"\\<«>»\n\r\t\u0000\u2028\uFEFF😀\ud800\udfff']) {
    const payload = encode_exact_hson_value(value);
    assert.equal(encode_closed_exact_hson_value(value), payload);
    assert.equal(payload, exact_tagged_payload(value === null ? { type: "null" } : { type: typeof value, value }));
    assert(Object.is(decode_exact_hson_value(payload), value));
    assert(Object.is(decodeCompatibilityValue(payload), value));
  }
  const graph = detach_hson_root_value(parse_hson_exact_runtime('<main <input checked="false"/>/>'));
  const main = graph.$_content[0];
  assert(is_Node(main));
  main.$_attrs = { style: { width: { value: -0, unit: undefined } } };
  const payload = encode_exact_hson_value(graph);
  assert.equal(encode_closed_exact_hson_value(graph), payload);
  const decoded = decodeCompatibilityValue(payload);
  assert(is_Node(decoded));
  assert(canonical_hson_graph_equal(decoded, graph));
  const node = decoded.$_content[0];
  assert(is_Node(node));
  const style = node.$_attrs?.style;
  assert(style && typeof style === "object");
  const width = style.width;
  assert(width && typeof width === "object" && "value" in width);
  assert(Object.is(width.value, -0));
  assert(Object.hasOwn(width, "unit"));
  assert.equal(width.unit, undefined);
});

check("closed exact text refuses noncanonical spellings, invalid tagged graphs, and portable QUIDs", () => {
  const payload = encode_exact_hson_value(0);
  for (const invalid of [
    payload + " ",
    payload.replace("value 0", "value 0.0"),
    payload.replace("value 0", "value 1e9999"),
    payload.replace("value 0", "value 0 value 0"),
    payload.replace('type "number"', 'type "boolean"'),
    payload.replace("value 0", 'value "bad\\q"'),
    payload.slice(0, -1),
    ...invalid_tagged_graphs.map(graph => exact_tagged_payload(graph.value)),
  ]) {
    assert.throws(() => decode_exact_hson_value(invalid), invalid);
    assert.throws(() => decodeCompatibilityValue(invalid), invalid);
  }

  const claim = encode_exact_hson_value(detach_hson_root_value(parse_hson_exact_runtime("<main @000000001/>")));
  const closed = decode_closed_exact_hson_value(claim);
  const legacy = decode_exact_hson_value(claim);
  assert(is_Node(closed) && is_Node(legacy));
  assert(canonical_hson_graph_equal(closed, legacy));
  assert.throws(() => decodeCompatibilityValue(claim), error =>
    error instanceof Error && "code" in error && error.code === "PORTABLE_RUNTIME_QUID_FORBIDDEN");
});

check("exact wire admission verifies scalar spellings and field order before returning a value", () => {
  const wire = (body: string) => `<valueKind "canonical-graph-content" value ${body}>`;
  const spellings = [
    wire('<type "number" value -0.0>'),
    wire('<type "number" value 5.0e-324>'),
    wire('<type "string" value "\\u0061">'),
    wire('<type "string" value "\\uD800">'),
    wire('<type "string" value "\\uD83D\\uDE00">'),
    wire('<type "string" value "\\/">'),
    wire('<value "a" type "string">'),
    '<value <type "string" value "a"> valueKind "canonical-graph-content">',
    wire('<type "node" tag "span" attrs <entries «<value <type "string" value "x"> key "id">» presence "present"> meta <presence "absent"> content «»>'),
  ];
  for (const decode of [decode_exact_hson_value, decode_closed_exact_hson_value]) {
    for (const payload of spellings) {
      assert.throws(() => decode(payload), error => error instanceof ViewStateSnapshotCodecError
        && error.code === "VIEW_STATE_SNAPSHOT_ROUND_TRIP_MISMATCH", payload);
    }
    const text = '\u0000\n\r\t\u2028\u2029\uFEFFa\ud800b\udfff😀\\%"';
    const utf8Bytes = Buffer.byteLength(wire(`<type "string" value ${JSON.stringify(text)}>`));
    const payload = encode_exact_hson_value(text, { maxPayloadBytes: utf8Bytes });
    assert.equal(decode(payload, { maxPayloadBytes: utf8Bytes }), text);
  }
});

check("exact graph channels reject nested inline rules and non-finite values with bounded errors", () => {
  const invalid: HsonNode = { $_tag: "p", $_content: [], $_attrs: { style: { _hover: { color: "private-blue" } } } };
  const malformed = exact_tagged_payload({
    type: "node", tag: "p", content: [], meta: { presence: "absent" },
    attrs: { presence: "present", entries: [{ key: "style",
      value: { type: "record", entries: [{ key: "_hover",
        value: { type: "record", entries: [{ key: "color", value: { type: "string", value: "private-blue" } }] },
      }] },
    }] },
  });
  for (const run of [
    () => encode_exact_hson_value(invalid), () => encode_locus_graph_content(invalid),
    () => decode_exact_hson_value(malformed), () => decodeCompatibilityValue(malformed),
  ]) {
    assert.throws(run, (error: unknown) => error instanceof Error && !error.message.includes("private-blue"));
  }
  for (const value of [NaN, Infinity, -Infinity]) {
    assert.throws(() => encode_exact_hson_value(value), (error: unknown) =>
      error instanceof ViewStateSnapshotCodecError && error.code === "VIEW_STATE_SNAPSHOT_NON_FINITE_NUMBER"
      && !/NaN|Infinity/.test(error.message));
  }
});

check("exact graph decoders reject malformed runtime identities without echoing them", () => {
  const input = encode_exact_hson_value(parse_hson_exact_runtime("<main @000000001/>"));
  for (const invalid of ["malformed-quid", "0000000000000001"]) {
    const malformed = input.replace("000000001", invalid);
    assert.notEqual(malformed, input);
    for (const decode of [decode_exact_hson_value, decode_closed_exact_hson_value]) {
      assert.throws(() => decode(malformed), (error: unknown) =>
        error instanceof ViewStateSnapshotCodecError && error.code === "VIEW_STATE_SNAPSHOT_GRAPH_INVALID"
        && !error.message.includes(invalid));
    }
  }
});

check("closed exact ingress shares byte, node, and graph depth gates", () => {
  const graph = detach_hson_root_value(parse_hson_exact_runtime('<main <p "界𝄞"/>/>'));
  const payload = encode_exact_hson_value(graph);
  const maxPayloadBytes = Buffer.byteLength(payload);
  const failures = [
    [{ maxPayloadBytes: maxPayloadBytes - 1 }, "VIEW_STATE_SNAPSHOT_PAYLOAD_TOO_LARGE"],
    [{ maxNodes: 1 }, "VIEW_STATE_SNAPSHOT_NODE_LIMIT"],
    [{ maxDepth: 1 }, "VIEW_STATE_SNAPSHOT_DEPTH_LIMIT"],
  ] as const;
  for (const encode of [encode_exact_hson_value, encode_closed_exact_hson_value]) {
    assert.equal(encode(graph, { maxPayloadBytes }), payload);
    for (const [limits, code] of failures) {
      assert.throws(() => encode(graph, limits), error =>
        error instanceof ViewStateSnapshotCodecError && error.code === code);
    }
  }
  for (const parse of [decode_exact_hson_value, decode_closed_exact_hson_value]) {
    const decoded = parse(payload, { maxPayloadBytes });
    assert(is_Node(decoded));
    assert(canonical_hson_graph_equal(decoded, graph));
    for (const [limits, code] of failures) {
      assert.throws(() => parse(payload, limits), error =>
        error instanceof ViewStateSnapshotCodecError && error.code === code);
    }
  }

  // This boundary belongs to the expanded machine representation, separately
  // from the graph depth of the authored operand.
  let accepted = 0, refused = 0;
  for (const levels of [61, 62, 63, 64]) {
    const source = '<div '.repeat(levels).concat('"leaf"', '/>'.repeat(levels));
    const graph = detach_hson_root_value(parse_hson_exact_runtime(source));
    let payload: string;
    try {
      payload = encode_exact_hson_value(graph);
    } catch (error) {
      assert(error instanceof ViewStateSnapshotCodecError && error.code === "VIEW_STATE_SNAPSHOT_REPRESENTATION_INVALID");
      assert.throws(() => encode_closed_exact_hson_value(graph), cause =>
        cause instanceof ViewStateSnapshotCodecError && cause.code === error.code);
      refused++;
      continue;
    }
    assert.equal(encode_closed_exact_hson_value(graph), payload);
    const closed = decode_closed_exact_hson_value(payload);
    const legacy = decode_exact_hson_value(payload);
    assert(is_Node(closed) && is_Node(legacy));
    assert(canonical_hson_graph_equal(closed, legacy));
    accepted++;
  }
  assert(accepted > 0 && refused > 0);
});

check("public exact graph encoding retains structural JSON rejection", () => {
  class Content extends Array<unknown> {}
  const graph = parse_hson_exact_runtime('<span "x"/>');
  Object.setPrototypeOf(graph.$_content, Content.prototype);
  assert.throws(() => encode_locus_graph_content(graph), error =>
    error instanceof LocusGraphContentCodecError && error.code === "LOCUS_GRAPH_CONTENT_PAYLOAD_INVALID");
});

process.stdout.write(`# ${checks} Locus graph-content codec checks passed\n`);
testEvents.terminal("pass");
