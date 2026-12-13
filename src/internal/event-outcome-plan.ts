import { hson_data_from_value, type HsonDataValue } from "../api/data/hson-data.js";
import { AUTHORED_EVENT_OUTCOMES, type AuthoredEventOutcomeName } from "../core/authored-event-names.js";
import { is_valid_hson_data_name } from "../core/hson-name.js";
import { is_ordered_projected_object, ordered_projected_array, ordered_projected_object, type OrderedProjectedValue } from "../core/ordered-projected-value.js";
import { EVENT_ARGUMENT_QUALIFIERS, is_event_argument_value, type EventArgumentQualifier } from "./event-argument-plan.js";
import { event_outcome_lookup, type EventOutcomeRoot, type EventOutcomeScope } from "./event-outcomes.js";
import { is_part_parameter_name } from "./part-placeholder.js";

type Path = readonly (string | number)[];
export type EventOutcomeOperand =
  | Readonly<{ source: "literal"; value: OrderedProjectedValue }>
  | Readonly<{ source: "lexical"; value: OrderedProjectedValue | undefined }>
  | Readonly<{ source: "contextual"; root: EventOutcomeRoot; path: Path; optional: boolean }>;
export type EventOutcomeField = Readonly<{
  name: string;
  qualifier: EventArgumentQualifier;
  operand: EventOutcomeOperand;
}>;
export type EventOutcomePlan = Readonly<{
  name: AuthoredEventOutcomeName;
  key: string;
  fields: readonly EventOutcomeField[];
}>;

export function encode_event_outcomes(plan: readonly EventOutcomePlan[]): OrderedProjectedValue {
  return ordered_projected_array(plan.map(({ name, key, fields }) => ordered_projected_array([name, key,
    ordered_projected_array(fields.map(({ name: field, qualifier, operand }) => {
      if (operand.source === "contextual") {
        return ordered_projected_array([field, qualifier, "contextual", operand.root, ordered_projected_array(operand.path), operand.optional]);
      }
      if (operand.source === "lexical") {
        // The lexical marker survives missing optional data so egress policy is independent of its presence.
        return ordered_projected_array([field, qualifier, "lexical",
          ordered_projected_array(operand.value === undefined ? [] : [operand.value])]);
      }
      return ordered_projected_array([field, qualifier, operand.value]);
    })),
  ])));
}

function is_path_key(key: unknown): key is string | number {
  return is_valid_hson_data_name(key) || (typeof key === "number" && Number.isSafeInteger(key) && key >= 0 && !Object.is(key, -0));
}

export function read_event_outcomes(value: OrderedProjectedValue, primary?: "browser" | "locus"): readonly EventOutcomePlan[] {
  if (!Array.isArray(value) || value.length === 0 || value.length > AUTHORED_EVENT_OUTCOMES.length) {
    throw new TypeError("A canonical Event outcome plan requires one or more distinct outcomes.");
  }
  const names = new Set<AuthoredEventOutcomeName>();
  return value.map((entry): EventOutcomePlan => {
    if (!Array.isArray(entry) || entry.length !== 3) throw new TypeError("Invalid canonical Event outcome.");
    const [phase, key, fields]: readonly OrderedProjectedValue[] = entry;
    const name = AUTHORED_EVENT_OUTCOMES.find(outcome => phase === outcome);
    if (name === undefined || names.has(name) || typeof key !== "string" || key.length === 0 || !Array.isArray(fields)) {
      throw new TypeError("Invalid or duplicate canonical Event outcome.");
    }
    if (name === "unk" && primary === "browser") throw new TypeError("An unk Event outcome requires a host Action.");
    names.add(name);
    const fieldNames = new Set<string>();
    return { name, key, fields: fields.map(field => {
      if (!Array.isArray(field)) throw new TypeError("Invalid canonical Event outcome argument.");
      const [nameInput, type, source, payload, path, optional]: readonly OrderedProjectedValue[] = field;
      const qualifier = EVENT_ARGUMENT_QUALIFIERS.find(value => value === type);
      if (!is_valid_hson_data_name(nameInput) || !is_part_parameter_name(nameInput) || qualifier === undefined || fieldNames.has(nameInput)) {
        throw new TypeError("Invalid or duplicate canonical Event outcome argument name or type.");
      }
      fieldNames.add(nameInput);
      let operand: EventOutcomeOperand;
      if (field.length === 3 && source !== undefined && is_event_argument_value(qualifier, source)) {
        operand = { source: "literal", value: source };
      } else if (field.length === 4 && source === "lexical" && Array.isArray(payload)
        && payload.length <= 1 && (payload[0] === undefined || is_event_argument_value(qualifier, payload[0]))) {
        operand = { source, value: payload[0] };
      } else if (field.length === 6 && source === "contextual" && typeof optional === "boolean"
        && Array.isArray(path) && path.every(is_path_key) && (payload === "args" || payload === "result" && name === "ok"
          || payload === "settlement" && (path.length === 0 || path.length === 1 && path[0] === "status"))) {
        operand = { source, root: payload, path, optional };
      } else throw new TypeError("Invalid canonical Event outcome operand.");
      return { name: nameInput, qualifier, operand };
    }) };
  });
}

export function validate_descriptor_event_outcomes(value: OrderedProjectedValue): void {
  if (!is_ordered_projected_object(value)) throw new TypeError("Canonical interaction descriptor is malformed.");
  const plan = value.entries.find(([key]) => key === "eventOutcomes")?.[1];
  if (plan !== undefined) {
    const primary = value.entries.find(([key]) => key === "kind")?.[1];
    if (primary !== "browser" && primary !== "locus") throw new TypeError("Invalid primary Event destination.");
    read_event_outcomes(plan, primary);
  }
}

/** Prepare an explicit secondary payload from an admitted plan and one correlated result. */
export function event_outcome_arguments(plan: EventOutcomePlan, scope: EventOutcomeScope): HsonDataValue | undefined {
  if (plan.fields.length === 0) return undefined;
  const entries: Array<readonly [string, OrderedProjectedValue]> = [];
  for (const { name, qualifier, operand } of plan.fields) {
    const value = operand.source === "contextual" ? event_outcome_lookup(scope, operand.root, operand.path) : operand.value;
    if (value === undefined) {
      if (operand.source === "contextual" && !operand.optional) {
        throw new TypeError(`Event outcome argument ${JSON.stringify(name)} could not resolve its ${operand.root} reference.`);
      }
      continue;
    }
    if (!is_event_argument_value(qualifier, value)) throw new TypeError(`Event outcome argument ${JSON.stringify(name)} requires ${qualifier}.`);
    entries.push([name, value]);
  }
  return hson_data_from_value(ordered_projected_object(entries));
}
