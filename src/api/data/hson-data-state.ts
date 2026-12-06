import { emit_ordered_json } from "../../core/exact-data-codec.js";
import type { OrderedProjectedValue } from "../../core/ordered-projected-value.js";
import type { HsonDataValue } from "./hson-data.js";

const hson_data_values = new WeakMap<object, OrderedProjectedValue>();

/** @internal Authenticate before ordinary-object classification. */
export function is_hson_data_value(value: unknown): value is HsonDataValue {
  return typeof value === "object" && value !== null && hson_data_values.has(value);
}

/** Called only by the exact Data carrier constructor. @internal */
export function register_hson_data_value(handle: HsonDataValue, value: OrderedProjectedValue): void {
  if (hson_data_values.has(handle)) throw new TypeError("Exact Hson Data is already qualified.");
  hson_data_values.set(handle, value);
}

/** @internal Read the private carrier after runtime nominal validation. */
export function hson_data_value(value: HsonDataValue): OrderedProjectedValue {
  const carrier = hson_data_values.get(value);
  if (carrier === undefined) throw new TypeError("Expected an exact HsonDataValue value.");
  return carrier;
}

/** @internal Deterministic transport/fingerprint encoding for exact action data. */
export function encode_hson_data_internal(value: HsonDataValue): string {
  return emit_ordered_json(hson_data_value(value));
}
