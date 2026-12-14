import type { LiveMapProjectedDataOp } from "./livemap.data-operation.js";
import { is_valid_hson_data_name } from "../../core/hson-name.js";
export { materialize_livemap_projected_op, type LiveMapProjectedDataOp } from "./livemap.data-operation.js";
import {
  is_ordered_projected_object,
  ordered_projected_array,
  ordered_projected_object,
  ordered_projected_value_equal,
  type OrderedProjectedObject,
  type OrderedProjectedValue,
} from "../../core/ordered-projected-value.js";
import type {
  LiveMapStructuralJsonEnvelope,
  LivePath,
} from "../../types/livemap.types.js";
import {
  emit_ordered_json,
  parse_ordered_json_text,
} from "../transform/utils/json-utils/ordered-json.js";

export const LIVEMAP_STRUCTURAL_JSON_FORMAT = "structural-json" as const;

export class LiveMapTransportCodecError extends Error {
  readonly reason: string;
  readonly opIndex: number | undefined;

  constructor(reason: string, opIndex?: number, options?: ErrorOptions) {
    super(reason, options);
    this.name = "LiveMapTransportCodecError";
    this.reason = reason;
    this.opIndex = opIndex;
  }
}

/** Emit one immutable carrier directly as the canonical JSON-text envelope. */
export function encode_projected_value_transport(
  value: OrderedProjectedValue,
): LiveMapStructuralJsonEnvelope {
  return Object.freeze({
    format: LIVEMAP_STRUCTURAL_JSON_FORMAT,
    payload: emit_ordered_json(value),
  });
}

/** Parse an exact structural payload directly into the immutable carrier. */
export function decode_projected_value_payload(payload: string): OrderedProjectedValue {
  try {
    return parse_ordered_json_text(payload);
  } catch (cause) {
    throw new LiveMapTransportCodecError("payload is not valid structural JSON", undefined, { cause });
  }
}

/** Emit one carrier-native operation sequence without materializing object values. */
export function encode_livemap_replay_transport(
  ops: readonly LiveMapProjectedDataOp[],
): LiveMapStructuralJsonEnvelope {
  return encode_projected_value_transport(ordered_projected_array(ops.map(projected_op_to_carrier)));
}

/** Compare complete operation evidence in exact carrier space. @internal */
export function livemap_projected_operation_equal(left: LiveMapProjectedDataOp, right: LiveMapProjectedDataOp): boolean {
  return ordered_projected_value_equal(projected_op_to_carrier(left), projected_op_to_carrier(right));
}

/** Parse and validate one exact operation sequence entirely in carrier space. */
export function decode_livemap_replay_payload(payload: string): readonly LiveMapProjectedDataOp[] {
  const decoded = decode_projected_value_payload(payload);
  if (!Array.isArray(decoded)) {
    throw new LiveMapTransportCodecError("payload root is not an operation array");
  }
  return Object.freeze(decoded.map(carrier_to_projected_op));
}

/** Materialize one public semantic operation from its exact carrier witness. */
function projected_op_to_carrier(op: LiveMapProjectedDataOp): OrderedProjectedObject {
  if (op.kind === "splice") {
    return ordered_projected_object([
      ["kind", op.kind],
      ["path", ordered_projected_array(op.path)],
      ["start", op.start],
      ["removed", ordered_projected_array(op.removed)],
      ["inserted", ordered_projected_array(op.inserted)],
      ["prev", ordered_projected_array(op.prev)],
      ["next", ordered_projected_array(op.next)],
    ]);
  }
  if (op.kind === "rename" || op.kind === "move") {
    return ordered_projected_object([
      ["kind", op.kind],
      ["path", ordered_projected_array(op.path)],
      ["from", op.from],
      ["to", op.to],
      ["prev", op.prev],
      ["next", op.next],
    ]);
  }
  const fields: Array<readonly [string, OrderedProjectedValue]> = [
    ["kind", op.kind],
    ["path", ordered_projected_array(op.path)],
    ["prev", optional_to_carrier(op.prev)],
    ["next", optional_to_carrier(op.next)],
  ];
  if (op.kind === "set" && op.before !== undefined) fields.push(["before", op.before]);
  return ordered_projected_object(fields);
}

function carrier_to_projected_op(value: OrderedProjectedValue, opIndex: number): LiveMapProjectedDataOp {
  const record = must_record(value, opIndex);
  const kind = record_value(record, "kind");
  if (kind !== "set" && kind !== "replace" && kind !== "delete" && kind !== "splice" && kind !== "rename" && kind !== "move") {
    throw new LiveMapTransportCodecError("kind is not supported", opIndex);
  }

  if (kind === "splice") {
    must_exact_keys(record, ["kind", "path", "start", "removed", "inserted", "prev", "next"], opIndex);
    const start = record_value(record, "start");
    if (typeof start !== "number" || !Number.isInteger(start) || start < 0) {
      throw new LiveMapTransportCodecError("splice start is not a non-negative integer", opIndex);
    }
    return Object.freeze({
      kind,
      path: must_path(record_value(record, "path"), opIndex),
      start,
      removed: must_array(record_value(record, "removed"), "removed", opIndex),
      inserted: must_array(record_value(record, "inserted"), "inserted", opIndex),
      prev: must_array(record_value(record, "prev"), "prev", opIndex),
      next: must_array(record_value(record, "next"), "next", opIndex),
    });
  }

  if (kind === "rename") {
    must_exact_keys(record, ["kind", "path", "from", "to", "prev", "next"], opIndex);
    return Object.freeze({
      kind,
      path: must_path(record_value(record, "path"), opIndex),
      from: must_string(record_value(record, "from"), "rename from", opIndex),
      to: must_string(record_value(record, "to"), "rename to", opIndex),
      prev: must_object(record_value(record, "prev"), "prev", opIndex),
      next: must_object(record_value(record, "next"), "next", opIndex),
    });
  }

  if (kind === "move") {
    must_exact_keys(record, ["kind", "path", "from", "to", "prev", "next"], opIndex);
    return Object.freeze({
      kind,
      path: must_path(record_value(record, "path"), opIndex),
      from: must_move_index(record_value(record, "from"), "move from", opIndex),
      to: must_move_index(record_value(record, "to"), "move to", opIndex),
      prev: must_array(record_value(record, "prev"), "prev", opIndex),
      next: must_array(record_value(record, "next"), "next", opIndex),
    });
  }

  const before = record_value(record, "before");
  const keys = ["kind", "path", "prev", "next"];
  if (kind === "set" && before !== undefined) keys.push("before");
  must_exact_keys(record, keys, opIndex);
  const path = must_path(record_value(record, "path"), opIndex);
  const prev = must_optional(record_value(record, "prev"), "prev", opIndex);
  const next = must_optional(record_value(record, "next"), "next", opIndex);
  if (kind === "delete") {
    if (next !== undefined) {
      throw new LiveMapTransportCodecError("delete next must be absent", opIndex);
    }
    return Object.freeze({ kind, path, prev, next: undefined });
  }
  if (next === undefined) {
    throw new LiveMapTransportCodecError(`${kind} next is absent`, opIndex);
  }
  if (kind === "set" && before !== undefined) {
    if (typeof before !== "string" || !is_valid_hson_data_name(before) || prev !== undefined || typeof path.at(-1) !== "string") {
      throw new LiveMapTransportCodecError("Ordered set requires an absent object member and a sibling key", opIndex);
    }
    return Object.freeze({ kind, path, prev, next, before });
  }
  return Object.freeze({ kind, path, prev, next });
}

function optional_to_carrier(value: OrderedProjectedValue | undefined): readonly OrderedProjectedValue[] {
  return value === undefined
    ? ordered_projected_array([])
    : ordered_projected_array([value]);
}

function must_optional(
  value: OrderedProjectedValue | undefined,
  field: string,
  opIndex: number,
): OrderedProjectedValue | undefined {
  if (!Array.isArray(value) || value.length > 1) {
    throw new LiveMapTransportCodecError(`${field} presence is invalid`, opIndex);
  }
  return value[0];
}

function must_array(
  value: OrderedProjectedValue | undefined,
  field: string,
  opIndex: number,
): readonly OrderedProjectedValue[] {
  if (!Array.isArray(value)) {
    throw new LiveMapTransportCodecError(`${field} is not an array`, opIndex);
  }
  return value;
}

function must_object(
  value: OrderedProjectedValue | undefined,
  field: string,
  opIndex: number,
): OrderedProjectedObject {
  if (is_ordered_projected_object(value)) return value;
  throw new LiveMapTransportCodecError(`${field} is not an object`, opIndex);
}

function must_string(
  value: OrderedProjectedValue | undefined,
  field: string,
  opIndex: number,
): string {
  if (typeof value === "string") return value;
  throw new LiveMapTransportCodecError(`${field} is not a string`, opIndex);
}

function must_move_index(
  value: OrderedProjectedValue | undefined,
  field: string,
  opIndex: number,
): number {
  if (typeof value === "number" && Number.isSafeInteger(value) && value >= 0) return value;
  throw new LiveMapTransportCodecError(`${field} is not a non-negative safe integer`, opIndex);
}

function must_path(value: OrderedProjectedValue | undefined, opIndex: number): LivePath {
  if (!Array.isArray(value)) {
    throw new LiveMapTransportCodecError("path is not valid", opIndex);
  }
  const path: Array<string | number> = [];
  for (const part of value) {
    if (typeof part === "string") {
      path.push(part);
      continue;
    }
    if (typeof part === "number" && Number.isInteger(part) && part >= 0) {
      path.push(part);
      continue;
    }
    throw new LiveMapTransportCodecError("path is not valid", opIndex);
  }
  return Object.freeze(path);
}

function must_record(value: OrderedProjectedValue, opIndex: number): OrderedProjectedObject {
  if (is_ordered_projected_object(value)) return value;
  throw new LiveMapTransportCodecError("operation is not an object", opIndex);
}

function must_exact_keys(
  value: OrderedProjectedObject,
  keys: readonly string[],
  opIndex: number,
): void {
  if (value.entries.length === keys.length
    && value.entries.every(([key], index) => key === keys[index])) return;
  throw new LiveMapTransportCodecError("operation fields are missing, unknown, or out of order", opIndex);
}

function record_value(
  value: OrderedProjectedObject,
  key: string,
): OrderedProjectedValue | undefined {
  return value.entries.find(([entryKey]) => entryKey === key)?.[1];
}
