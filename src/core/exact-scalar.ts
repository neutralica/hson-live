import type { Primitive } from "./types.js";
import type { OrderedProjectedValue } from "./ordered-projected-value.js";

export function is_projected_scalar(value: OrderedProjectedValue | undefined): value is Primitive {
  return value !== undefined && (value === null || typeof value !== "object");
}

export function same_scalar(left: Primitive, right: Primitive): boolean {
  return Object.is(left, right);
}
