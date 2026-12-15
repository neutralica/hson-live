import type { OrderedProjectedValue } from "../core/ordered-projected-value.js";
import { ordered_projected_value_at } from "../core/ordered-projected-value-mutation.js";
import { is_declarative_data_value, type DeclarativeDataQualifier } from "./declarative-data-qualifier.js";

export type ExecutableResultContract = Readonly<{
  kind: DeclarativeDataQualifier;
  fields: readonly (readonly [readonly (string | number)[], DeclarativeDataQualifier])[];
}>;

/** Check a complete snapshot before it becomes a destination proposal. */
export function qualifyExecutableResult(contract: ExecutableResultContract, value: OrderedProjectedValue | undefined): asserts value is OrderedProjectedValue {
  if (value === undefined || !is_declarative_data_value(contract.kind, value)) {
    throw new TypeError("Missing or invalid executable result.");
  }
  for (const [path, kind] of contract.fields) {
    const field = ordered_projected_value_at(value, path);
    if (field === undefined || !is_declarative_data_value(kind, field)) {
      throw new TypeError("Missing or invalid executable result field.");
    }
  }
}
