import { is_ordered_projected_object, type OrderedProjectedValue } from "../core/ordered-projected-value.js";

export const DECLARATIVE_DATA_QUALIFIERS = ["str", "num", "bool", "arr", "obj", "data"] as const;
export type DeclarativeDataQualifier = typeof DECLARATIVE_DATA_QUALIFIERS[number];

export function declarative_data_qualifier(value: unknown): DeclarativeDataQualifier | undefined {
  return DECLARATIVE_DATA_QUALIFIERS.find(kind => kind === value);
}

/** Qualify an already admitted value. Source ingestion and disclosure belong to the caller. */
export function is_declarative_data_value(kind: DeclarativeDataQualifier, value: OrderedProjectedValue): boolean {
  switch (kind) {
    case "data": return true;
    case "obj": return is_ordered_projected_object(value);
    case "arr": return Array.isArray(value);
    case "str": return typeof value === "string";
    case "num": return typeof value === "number" && Number.isFinite(value);
    case "bool": return typeof value === "boolean";
  }
}
