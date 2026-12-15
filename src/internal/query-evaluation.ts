import { is_ordered_projected_object, type OrderedProjectedValue } from "../core/ordered-projected-value.js";
import { ordered_projected_value_at } from "../core/ordered-projected-value-mutation.js";
import type { OrderedProjectedPath } from "../core/ordered-projected-value-mutation.js";
import { is_projected_scalar, same_scalar } from "../core/exact-scalar.js";
import type { Primitive } from "../core/types.js";

export function query_path_value(root: OrderedProjectedValue | undefined, path: OrderedProjectedPath,
  charge: (amount: number) => void): OrderedProjectedValue | undefined {
  let value = root;
  for (const part of path) {
    if (value === undefined) break;
    charge(1 + (typeof part === "string" && is_ordered_projected_object(value)
      ? value.entries.length * (part.length + 1) : 0));
    value = ordered_projected_value_at(value, [part]);
  }
  return value;
}

export function query_index(value: OrderedProjectedValue | undefined): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0 && !Object.is(value, -0);
}

export function query_pick(array: OrderedProjectedValue, left: (item: OrderedProjectedValue, index: number) => OrderedProjectedValue | undefined,
  right: (item: OrderedProjectedValue, index: number) => OrderedProjectedValue | undefined, charge: (amount: number) => void,
  invalid: (operand: "array" | "left" | "right") => never): OrderedProjectedValue | undefined {
  if (!Array.isArray(array)) return invalid("array");
  const scalar = (value: OrderedProjectedValue | undefined, operand: "left" | "right"): Primitive => {
    if (!is_projected_scalar(value)) return invalid(operand);
    if (typeof value === "string") charge(value.length);
    return value;
  };
  for (let index = 0; index < array.length; index += 1) {
    charge(1);
    const item: OrderedProjectedValue = array[index];
    if (same_scalar(scalar(left(item, index), "left"), scalar(right(item, index), "right"))) return item;
  }
  return undefined;
}
