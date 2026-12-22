import { parse_exact_value_text, write_exact_value_text } from "./livemap.document.exact-text.js";
import { assert_invariants } from "../../core/assert-invariants.js";
import { capture_exact_hson_graph, qualify_exact_hson_graph_content } from "../../internal/exact-node-qualification.js";
import { is_Node } from "../../core/node-guards.js";
import type { HsonAttrs, HsonMeta, HsonNode, JsonValue, Primitive } from "../../core/types.js";
import {
  is_hson_metadata_key,
} from "../../core/hson-metadata.js";
import { parse_hson } from "../transform/parsers/parse-hson.js";
import { admit_native_json_value } from "../transform/parsers/parse-json.js";
import { serialize_canonical_hson_data } from "../../core/hson-data-canonical-codec.js";
import { json_value_from_node } from "../transform/serializers/serialize-json.js";
import { is_typed_css_value } from "../../core/inline-style.js";
import {
  ViewStateSnapshotCodecError,
  type ViewStateSnapshotCodecErrorCode,
} from "./livemap.document.view-state-codec.error.js";

const DEFAULT_MAX_PAYLOAD_BYTES = 4 * 1_024 * 1_024;
const DEFAULT_MAX_DEPTH = 256;
const DEFAULT_MAX_NODES = 100_000;
const textEncoder = new TextEncoder();

/** @internal Internal limits; overrides exist for focused boundary testing only. */
export type ViewStateSnapshotCodecOptions = Readonly<{
  maxPayloadBytes?: number;
  maxDepth?: number;
  maxNodes?: number;
}>;

type CodecLimits = Readonly<{
  maxPayloadBytes: number;
  maxDepth: number;
  maxNodes: number;
}>;

type CodecEntry = Readonly<{
  key: string;
  value: CodecValue;
}>;

type CodecBag =
  | Readonly<{ presence: "absent" }>
  | Readonly<{ presence: "present"; entries: readonly CodecEntry[] }>;

type CodecValue =
  | Readonly<{ type: "undefined" }>
  | Readonly<{ type: "node"; tag: string; attrs: CodecBag; meta: CodecBag; content: readonly CodecValue[] }>
  | Readonly<{ type: "string"; value: string }>
  | Readonly<{ type: "number"; value: number }>
  | Readonly<{ type: "boolean"; value: boolean }>
  | Readonly<{ type: "null" }>
  | Readonly<{ type: "array"; items: readonly CodecValue[] }>
  | Readonly<{ type: "record"; entries: readonly CodecEntry[] }>;

type ExactValuePayload = Readonly<{
  valueKind: "canonical-graph-content";
  value: CodecValue;
}>;

type Budget = {
  nodes: number;
  portableDocument?: boolean;
};

type DecodeBudget = Budget & { matchesWire: boolean };

/**
 * Internal exact-value primitive shared with Locus's graph-content boundary.
 * The returned string is deterministic Hson data, not source-style document Hson.
 */
export function encode_exact_hson_value(
  value: HsonNode | Primitive,
  options?: ViewStateSnapshotCodecOptions,
): string {
  const limits = codec_limits(options);
  let nonstandardContent = false;
  const owned = is_Node(value)
    ? validate_exact_graph_content(value, "encode_exact_hson_value", () => { nonstandardContent = true; })
    : value;
  // Preserve the structural JSON admission of externally supplied array
  // species. Ordinary content is written from the descriptor-owned graph.
  return nonstandardContent
    ? encode_exact_hson_value_representation(value, limits, serialize_exact_representation)
    : encode_exact_hson_value_representation(owned, limits, write_exact_value_text);
}

/** Write a closed receiver's graph using the private, qualified storage copy. */
export function encode_closed_exact_hson_value(
  value: HsonNode | Primitive,
  options?: ViewStateSnapshotCodecOptions,
): string {
  const limits = codec_limits(options);
  const owned = is_Node(value) ? validate_exact_graph_content(value, "encode_exact_hson_value") : value;
  return encode_exact_hson_value_representation(owned, limits, write_exact_value_text);
}

/** Current-wire fingerprint of an already qualified LiveMap Document. Apply
 * its portable field projection within the bounded exact representation walk. */
export function encode_qualified_document_fingerprint_graph(root: HsonNode): string {
  return encode_exact_hson_value_representation(root, codec_limits(), write_exact_value_text, true);
}

type ExactValueWriter = (value: ExactValuePayload) => string;

function serialize_exact_representation(value: ExactValuePayload): string {
  return serialize_canonical_hson_data(admit_native_json_value(value), { noBreak: true });
}

function encode_exact_hson_value_representation(
  value: HsonNode | Primitive,
  limits: CodecLimits,
  write: ExactValueWriter,
  portableDocument = false,
): string {
  const payloadValue: ExactValuePayload = {
    valueKind: "canonical-graph-content",
    value: encode_value(value, 1, { nodes: 0, portableDocument }, limits),
  };
  let payload: string;
  try {
    payload = write(payloadValue);
  } catch (cause) {
    throw codec_error(
      "VIEW_STATE_SNAPSHOT_REPRESENTATION_INVALID",
      "Exact Hson value representation could not be serialized.",
      cause,
    );
  }
  assert_payload_size(payload, limits);
  return payload;
}

/** Internal inverse of `encode_exact_hson_value`. */
export function decode_exact_hson_value(
  payload: string,
  options?: ViewStateSnapshotCodecOptions,
): HsonNode | Primitive {
  const limits = codec_limits(options);
  assert_payload_size(payload, limits);
  let machine: ReturnType<typeof parse_exact_value_text> | undefined;
  try { machine = parse_exact_value_text(payload); }
  catch { /* The Hson parser supplies the established diagnostics for other spellings. */ }
  if (machine?.canonical) {
    return decode_exact_value_representation(machine.value, payload, limits, true, write_exact_value_text);
  }
  let parsedNode: HsonNode;
  try {
    parsedNode = parse_hson(payload);
  } catch (cause) {
    throw codec_error(
      "VIEW_STATE_SNAPSHOT_SYNTAX_INVALID",
      "Exact Hson value payload is not valid Hson.",
      cause,
    );
  }
  return decode_exact_value_representation(json_value_from_node(parsedNode), payload, limits, false, serialize_exact_representation);
}

/** The closed hosted asset only admits the machine grammar. */
export function decode_closed_exact_hson_value(
  payload: string,
  options?: ViewStateSnapshotCodecOptions,
): HsonNode | Primitive {
  const limits = codec_limits(options);
  assert_payload_size(payload, limits);
  let machine: ReturnType<typeof parse_exact_value_text>;
  try {
    machine = parse_exact_value_text(payload);
  } catch (cause) {
    throw codec_error(
      "VIEW_STATE_SNAPSHOT_SYNTAX_INVALID",
      "Exact Hson value payload is not valid Hson.",
      cause,
    );
  }
  return decode_exact_value_representation(machine.value, payload, limits, machine.canonical, write_exact_value_text);
}

function decode_exact_value_representation(
  representation: JsonValue, payload: string, limits: CodecLimits, canonicalText: boolean, write: ExactValueWriter,
): HsonNode | Primitive {
  const budget: DecodeBudget = { nodes: 0, matchesWire: canonicalText };
  const record = exact_record(representation, ["valueKind", "value"], budget);
  if (record.valueKind !== "canonical-graph-content") {
    throw invalid_representation();
  }
  const value = decode_value(record.value, 1, budget, limits);
  if (!is_Node(value) && !is_primitive(value)) throw invalid_representation();
  // The reader proves scalar spellings and separators. Tagged admission proves
  // field order and sorted bag entries, and defers to the writer if decoding
  // could change a tag or if an undefined CSS unit needs contextual checking.
  if (!budget.matchesWire && encode_exact_hson_value_representation(value, limits, write) !== payload) {
    throw codec_error(
      "VIEW_STATE_SNAPSHOT_ROUND_TRIP_MISMATCH",
      "Exact Hson value payload is not deterministic.",
    );
  }
  if (!is_Node(value)) return value;
  validate_exact_graph_content(value, "decode_exact_hson_value");
  return value;
}

function validate_exact_graph_content(value: HsonNode, operation: string, onNonstandardContent?: () => void): HsonNode {
  try {
    const captured = capture_exact_hson_graph(value, operation, false, onNonstandardContent);
    assert_invariants(captured, operation);
    qualify_exact_hson_graph_content(captured, operation);
    return captured;
  } catch (cause) {
    throw codec_error(
      "VIEW_STATE_SNAPSHOT_GRAPH_INVALID",
      "Exact Hson graph content is invalid.",
      cause,
    );
  }
}

function encode_value(
  value: unknown,
  depth: number,
  budget: Budget,
  limits: CodecLimits,
  allowUndefined = false,
): CodecValue {
  assert_depth(depth, limits);
  if (value === undefined && allowUndefined) return { type: "undefined" };
  if (is_Node(value)) {
    budget.nodes += 1;
    if (budget.nodes > limits.maxNodes) {
      throw codec_error(
        "VIEW_STATE_SNAPSHOT_NODE_LIMIT",
        "View-state snapshot graph exceeds the node-count limit.",
      );
    }
    return {
      type: "node",
      tag: value.$_tag,
      attrs: encode_bag(value, "$_attrs", value.$_attrs, depth + 1, budget, limits),
      meta: encode_bag(value, "$_meta", value.$_meta, depth + 1, budget, limits),
      content: value.$_content.map((item) => encode_value(item, depth + 1, budget, limits)),
    };
  }
  if (typeof value === "string") return { type: "string", value };
  if (typeof value === "number") {
    if (!Number.isFinite(value)) {
      throw codec_error(
        "VIEW_STATE_SNAPSHOT_NON_FINITE_NUMBER",
        "View-state snapshot contains a non-finite number.",
      );
    }
    return { type: "number", value };
  }
  if (typeof value === "boolean") return { type: "boolean", value };
  if (value === null) return { type: "null" };
  if (Array.isArray(value)) {
    return { type: "array", items: value.map((item) => encode_value(item, depth + 1, budget, limits)) };
  }
  if (is_plain_record(value)) {
    return { type: "record", entries: encode_entries(value, depth + 1, budget, limits) };
  }
  throw codec_error(
    "VIEW_STATE_SNAPSHOT_REPRESENTATION_INVALID",
    "View-state snapshot contains an unsupported value.",
  );
}

function encode_bag(
  owner: HsonNode,
  key: "$_attrs" | "$_meta",
  value: HsonAttrs | HsonMeta | undefined,
  depth: number,
  budget: Budget,
  limits: CodecLimits,
): CodecBag {
  if (!Object.hasOwn(owner, key)) return { presence: "absent" };
  if (!is_plain_record(value)) {
    throw codec_error(
      "VIEW_STATE_SNAPSHOT_GRAPH_INVALID",
      "View-state snapshot graph contains an invalid field bag.",
    );
  }
  if (budget.portableDocument) {
    // clone_hson_graph_without_quids historically elides empty node bags.
    if (key === "$_meta" && Object.hasOwn(value, "quid")) {
      const { quid, ...portable } = value;
      value = portable;
    }
    if (Object.keys(value).length === 0) return { presence: "absent" };
  }
  assert_depth(depth, limits);
  return { presence: "present", entries: encode_entries(value, depth + 1, budget, limits) };
}

function encode_entries(
  value: Readonly<Record<string, unknown>>,
  depth: number,
  budget: Budget,
  limits: CodecLimits,
): readonly CodecEntry[] {
  assert_depth(depth, limits);
  const typedCssValue = is_typed_css_value(value);
  return Object.keys(value).sort().map((key) => ({
    key,
    value: encode_value(value[key], depth + 1, budget, limits, typedCssValue && key === "unit"),
  }));
}

function decode_value(
  input: unknown,
  depth: number,
  budget: DecodeBudget,
  limits: CodecLimits,
): unknown {
  assert_depth(depth, limits);
  const tagged = require_record(input);
  const type = tagged.type;
  if (type === "undefined") {
    require_exact_keys(tagged, ["type"], budget);
    budget.matchesWire = false;
    return undefined;
  }
  if (type === "null") {
    require_exact_keys(tagged, ["type"], budget);
    return null;
  }
  if (type === "string") {
    require_exact_keys(tagged, ["type", "value"], budget);
    if (typeof tagged.value !== "string") throw invalid_representation();
    return tagged.value;
  }
  if (type === "number") {
    require_exact_keys(tagged, ["type", "value"], budget);
    if (typeof tagged.value !== "number") throw invalid_representation();
    if (!Number.isFinite(tagged.value)) {
      throw codec_error(
        "VIEW_STATE_SNAPSHOT_NON_FINITE_NUMBER",
        "View-state snapshot contains a non-finite number.",
      );
    }
    return tagged.value;
  }
  if (type === "boolean") {
    require_exact_keys(tagged, ["type", "value"], budget);
    if (typeof tagged.value !== "boolean") throw invalid_representation();
    return tagged.value;
  }
  if (type === "array") {
    require_exact_keys(tagged, ["type", "items"], budget);
    if (!Array.isArray(tagged.items)) throw invalid_representation();
    const items = tagged.items.map((item) => decode_value(item, depth + 1, budget, limits));
    budget.matchesWire &&= !is_Node(items);
    return items;
  }
  if (type === "record") {
    require_exact_keys(tagged, ["type", "entries"], budget);
    const record = decode_entries(tagged.entries, depth + 1, budget, limits);
    budget.matchesWire &&= !is_Node(record);
    return record;
  }
  if (type === "node") {
    require_exact_keys(tagged, ["type", "tag", "attrs", "meta", "content"], budget);
    if (typeof tagged.tag !== "string" || !Array.isArray(tagged.content)) throw invalid_representation();
    budget.nodes += 1;
    if (budget.nodes > limits.maxNodes) {
      throw codec_error(
        "VIEW_STATE_SNAPSHOT_NODE_LIMIT",
        "View-state snapshot graph exceeds the node-count limit.",
      );
    }
    const attrs = decode_bag(tagged.attrs, depth + 1, budget, limits);
    const meta = decode_bag(tagged.meta, depth + 1, budget, limits);
    const content = tagged.content.map((item) => decode_value(item, depth + 1, budget, limits));
    const output: HsonNode = { $_tag: tagged.tag, $_content: content as HsonNode["$_content"] };
    if (attrs !== undefined) output.$_attrs = decode_attrs(attrs);
    if (meta !== undefined) output.$_meta = decode_meta(meta);
    budget.matchesWire &&= is_Node(output);
    return output;
  }
  throw invalid_representation();
}

function decode_bag(
  input: unknown,
  depth: number,
  budget: DecodeBudget,
  limits: CodecLimits,
): Record<string, unknown> | undefined {
  assert_depth(depth, limits);
  const bag = require_record(input);
  if (bag.presence === "absent") {
    require_exact_keys(bag, ["presence"], budget);
    return undefined;
  }
  if (bag.presence !== "present") throw invalid_representation();
  require_exact_keys(bag, ["presence", "entries"], budget);
  return decode_entries(bag.entries, depth + 1, budget, limits);
}

function decode_entries(
  input: unknown,
  depth: number,
  budget: DecodeBudget,
  limits: CodecLimits,
): Record<string, unknown> {
  assert_depth(depth, limits);
  if (!Array.isArray(input)) throw invalid_representation();
  const output: Record<string, unknown> = {};
  let previous: string | undefined;
  for (const item of input) {
    const entry = exact_record(item, ["key", "value"], budget);
    if (typeof entry.key !== "string" || (previous !== undefined && entry.key <= previous)) {
      throw invalid_representation();
    }
    previous = entry.key;
    Object.defineProperty(output, entry.key, {
      value: decode_value(entry.value, depth + 1, budget, limits),
      enumerable: true,
      writable: true,
      configurable: true,
    });
  }
  return output;
}

function decode_attrs(value: Record<string, unknown>): HsonAttrs {
  const attrs: HsonAttrs = {};
  for (const [key, item] of Object.entries(value)) {
    if (is_primitive(item)) {
      Object.defineProperty(attrs, key, {
        value: item,
        enumerable: true,
        writable: true,
        configurable: true,
      });
      continue;
    }
    if (key === "style" && is_style_record(item, new WeakSet<object>())) {
      attrs.style = item;
      continue;
    }
    throw invalid_representation();
  }
  return attrs;
}

function decode_meta(value: Record<string, unknown>): HsonMeta {
  const meta: HsonMeta = {};
  for (const [key, item] of Object.entries(value)) {
    if (!is_hson_metadata_key(key) || typeof item !== "string") {
      throw invalid_representation();
    }
    Object.defineProperty(meta, key, {
      value: item,
      enumerable: true,
      writable: true,
      configurable: true,
    });
  }
  return meta;
}

function codec_limits(options?: ViewStateSnapshotCodecOptions): CodecLimits {
  return {
    maxPayloadBytes: bounded_option(options?.maxPayloadBytes, DEFAULT_MAX_PAYLOAD_BYTES),
    maxDepth: bounded_option(options?.maxDepth, DEFAULT_MAX_DEPTH),
    maxNodes: bounded_option(options?.maxNodes, DEFAULT_MAX_NODES),
  };
}

function bounded_option(value: number | undefined, fallback: number): number {
  if (value === undefined) return fallback;
  if (Number.isInteger(value) && value >= 0) return value;
  throw codec_error(
    "VIEW_STATE_SNAPSHOT_REPRESENTATION_INVALID",
    "View-state snapshot codec limit is invalid.",
  );
}

function assert_payload_size(payload: string, limits: CodecLimits): void {
  // Every UTF-16 unit costs at least one and at most three UTF-8 bytes.
  // Reserve byte materialization for lengths whose bound is inconclusive.
  const maximum = limits.maxPayloadBytes;
  if (payload.length > maximum
    || (payload.length * 3 > maximum && textEncoder.encode(payload).byteLength > maximum)) {
    throw codec_error(
      "VIEW_STATE_SNAPSHOT_PAYLOAD_TOO_LARGE",
      "View-state snapshot payload exceeds the UTF-8 byte limit.",
    );
  }
}

function assert_depth(depth: number, limits: CodecLimits): void {
  if (depth > limits.maxDepth) {
    throw codec_error(
      "VIEW_STATE_SNAPSHOT_DEPTH_LIMIT",
      "View-state snapshot graph exceeds the depth limit.",
    );
  }
}

function exact_record(value: unknown, keys: readonly string[], budget: DecodeBudget): Record<string, unknown> {
  const record = require_record(value);
  require_exact_keys(record, keys, budget);
  return record;
}

function require_record(value: unknown): Record<string, unknown> {
  if (!is_plain_record(value)) throw invalid_representation();
  return value;
}

function require_exact_keys(record: Readonly<Record<string, unknown>>, keys: readonly string[], budget: DecodeBudget): void {
  const actual = Object.keys(record);
  if (actual.length === keys.length) {
    if (keys.every((key, index) => actual[index] === key)) return;
    if (keys.every((key) => Object.hasOwn(record, key))) {
      budget.matchesWire = false;
      return;
    }
  }
  throw invalid_representation();
}

function is_plain_record(value: unknown): value is Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

function is_primitive(value: unknown): value is Primitive {
  return value === null || typeof value === "string" || typeof value === "boolean"
    || typeof value === "number";
}

function is_style_record(value: unknown, ancestors: WeakSet<object>): value is HsonAttrs["style"] {
  if (!is_plain_record(value) || ancestors.has(value)) return false;
  if (is_typed_css_value(value)) return true;
  ancestors.add(value);
  for (const item of Object.values(value)) {
    if (is_primitive(item)) continue;
    if (!is_style_record(item, ancestors)) {
      ancestors.delete(value);
      return false;
    }
  }
  ancestors.delete(value);
  return true;
}

function invalid_representation(): ViewStateSnapshotCodecError {
  return codec_error(
    "VIEW_STATE_SNAPSHOT_REPRESENTATION_INVALID",
    "View-state snapshot payload has an invalid representation.",
  );
}

function codec_error(
  code: ViewStateSnapshotCodecErrorCode,
  message: string,
  cause?: unknown,
): ViewStateSnapshotCodecError {
  return new ViewStateSnapshotCodecError(code, message, cause);
}
