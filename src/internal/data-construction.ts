import { ordered_projected_value_at, type OrderedProjectedPath } from "../core/ordered-projected-value-mutation.js";
import { is_ordered_projected_object, ordered_projected_array, ordered_projected_object, type OrderedProjectedValue } from "../core/ordered-projected-value.js";
import { assert_canonical_hson_data_value } from "../core/projected-value-graph.js";

type ConstructionSlot<T> = Readonly<{ path: OrderedProjectedPath; operand: T }>;
export type DataConstruction<T> = Readonly<{
  shape: OrderedProjectedValue;
  slots: readonly ConstructionSlot<T>[];
}>;

/** Only the explicit slot paths denote holes. All other nulls are literal Data. */
export function check_data_construction<T>(construction: DataConstruction<T>): void {
  const { shape, slots } = construction;
  assert_canonical_hson_data_value(shape);
  const seen = new Set<string>();
  for (const { path } of slots) {
    const key = JSON.stringify(path);
    if (path.length === 0 || seen.has(key) || ordered_projected_value_at(shape, path) !== null) {
      throw new TypeError("Invalid or duplicate structured Data slot.");
    }
    seen.add(key);
  }
}

export function construct_data<T>({ shape, slots }: DataConstruction<T>,
  resolve: (operand: T, index: number) => OrderedProjectedValue | undefined): OrderedProjectedValue {
  const values = new Map(slots.map(({ path, operand }, index) => [JSON.stringify(path), resolve(operand, index)]));
  const path: (string | number)[] = [];
  const visit = (value: OrderedProjectedValue): OrderedProjectedValue | undefined => {
    if (value === null) {
      const key = JSON.stringify(path);
      return values.has(key) ? values.get(key) : null;
    }
    if (Array.isArray(value)) return ordered_projected_array(value.map((child, index) => {
      path.push(index);
      const result = visit(child);
      path.pop();
      if (result === undefined) throw new TypeError("A structured Data array item cannot be absent.");
      return result;
    }));
    if (is_ordered_projected_object(value)) return ordered_projected_object(value.entries.flatMap(([key, child]) => {
      path.push(key);
      const result = visit(child);
      path.pop();
      return result === undefined ? [] : [[key, result] as const];
    }));
    return value;
  };
  const result = visit(shape);
  if (result === undefined) throw new TypeError("Structured Data cannot omit the root.");
  assert_canonical_hson_data_value(result);
  return result;
}

/** Deployment links can publish authored shape with dynamic slots, without publishing captured values. */
export function construction_has_only_slots({ shape, slots }: DataConstruction<unknown>): boolean {
  const paths = new Set(slots.map(({ path }) => JSON.stringify(path)));
  const visit = (value: OrderedProjectedValue, path: OrderedProjectedPath): boolean => {
    if (Array.isArray(value)) return value.length > 0 && value.every((child, index) => visit(child, [...path, index]));
    if (is_ordered_projected_object(value)) {
      return value.entries.length > 0 && value.entries.every(([key, child]) => visit(child, [...path, key]));
    }
    return value === null && paths.has(JSON.stringify(path));
  };
  return visit(shape, []);
}
