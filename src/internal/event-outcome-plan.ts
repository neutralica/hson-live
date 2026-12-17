import { check_data_construction, construct_data, type DataConstruction } from "./data-construction.js";
import { hson_data_from_value, type HsonDataValue } from "../api/data/hson-data.js";
import { AUTHORED_EVENT_OUTCOMES, type AuthoredEventOutcomeName } from "../core/authored-event-names.js";
import { is_valid_hson_data_name } from "../core/hson-name.js";
import { is_ordered_projected_object, ordered_projected_array, ordered_projected_object, type OrderedProjectedValue } from "../core/ordered-projected-value.js";
import { EVENT_ARGUMENT_QUALIFIERS, is_event_argument_value, type EventArgumentQualifier } from "./event-argument-plan.js";
import { event_outcome_lookup, type EventOutcomeRoot, type EventOutcomeScope } from "./event-outcomes.js";
import { is_part_parameter_name } from "./part-placeholder.js";

type Path = readonly (string | number)[];
type OutcomeContextual = Readonly<{ source: "contextual"; root: EventOutcomeRoot; path: Path; optional: boolean }>;
type OutcomeLexical = Readonly<{ source: "lexical"; value: OrderedProjectedValue | undefined }>;
type OutcomeSlot = OutcomeContextual | OutcomeLexical;
export type EventOutcomeOperand =
  | Readonly<{ source: "literal"; value: OrderedProjectedValue }>
  | OutcomeSlot
  | Readonly<{ source: "projection"; construction: DataConstruction<OutcomeSlot> }>;

export function outcome_needs_scope(operand: EventOutcomeOperand): boolean {
  return operand.source === "contextual" || (operand.source === "projection"
    && operand.construction.slots.some(slot => slot.operand.source === "contextual"));
}

export function outcome_captures_lexical(operand: EventOutcomeOperand): boolean {
  return operand.source === "lexical" || (operand.source === "projection"
    && operand.construction.slots.some(slot => slot.operand.source === "lexical"));
}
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

function encode_slot(operand: OutcomeSlot): readonly OrderedProjectedValue[] {
  if (operand.source === "contextual") return ["contextual", operand.root, ordered_projected_array(operand.path), operand.optional];
  // Preserve lexical provenance even when an optional source is absent.
  return ["lexical", ordered_projected_array(operand.value === undefined ? [] : [operand.value])];
}

export function encode_event_outcomes(plan: readonly EventOutcomePlan[]): OrderedProjectedValue {
  return ordered_projected_array(plan.map(({ name, key, fields }) => ordered_projected_array([name, key,
    ordered_projected_array(fields.map(({ name: field, qualifier, operand }) => {
      if (operand.source === "literal") return ordered_projected_array([field, qualifier, operand.value]);
      if (operand.source !== "projection") return ordered_projected_array([field, qualifier, ...encode_slot(operand)]);
      const { shape, slots } = operand.construction;
      return ordered_projected_array([field, qualifier, "projection", shape,
        ordered_projected_array(slots.map(slot => ordered_projected_array([ordered_projected_array(slot.path), ...encode_slot(slot.operand)])))]);
    })),
    true,
  ])));
}

function is_path_key(key: unknown): key is string | number {
  return is_valid_hson_data_name(key) || (typeof key === "number" && Number.isSafeInteger(key) && key >= 0 && !Object.is(key, -0));
}

function read_slot(input: readonly OrderedProjectedValue[], phase: AuthoredEventOutcomeName,
  qualifier: EventArgumentQualifier = "data"): OutcomeSlot {
  const [source, payload, path, optional] = input;
  if (input.length === 2 && source === "lexical" && Array.isArray(payload)
    && payload.length <= 1 && (payload[0] === undefined || is_event_argument_value(qualifier, payload[0]))) {
    return { source, value: payload[0] };
  }
  if (input.length === 4 && source === "contextual" && typeof optional === "boolean"
    && Array.isArray(path) && path.every(is_path_key) && (payload === "args" || payload === "result" && phase === "ok"
      || payload === "settlement" && (path.length === 0 || path.length === 1 && path[0] === "status"))) {
    return { source, root: payload, path, optional };
  }
  throw new TypeError("Invalid canonical Event outcome operand.");
}

export function read_event_outcomes(value: OrderedProjectedValue, primary?: "browser" | "locus"): readonly EventOutcomePlan[] {
  if (!Array.isArray(value) || value.length === 0 || value.length > AUTHORED_EVENT_OUTCOMES.length) {
    throw new TypeError("A canonical Event outcome plan requires one or more distinct outcomes.");
  }
  const names = new Set<AuthoredEventOutcomeName>();
  return value.map((entry): EventOutcomePlan => {
    if (!Array.isArray(entry) || entry.length !== 4 || entry[3] !== true) {
      throw new TypeError("A canonical Event outcome requires an explicit application.");
    }
    const [phase, key, fields]: readonly OrderedProjectedValue[] = entry;
    const name = AUTHORED_EVENT_OUTCOMES.find(outcome => phase === outcome);
    if (name === undefined || names.has(name) || !is_part_parameter_name(key) || !Array.isArray(fields)) {
      throw new TypeError("Invalid or duplicate canonical Event outcome.");
    }
    if (name === "unk" && primary === "browser") throw new TypeError("An unk Event outcome requires a host Action.");
    names.add(name);
    const fieldNames = new Set<string>();
    return { name, key, fields: fields.map(field => {
      if (!Array.isArray(field)) throw new TypeError("Invalid canonical Event outcome argument.");
      const [nameInput, type, source, shape, slots]: readonly OrderedProjectedValue[] = field;
      const qualifier = EVENT_ARGUMENT_QUALIFIERS.find(value => value === type);
      if (!is_valid_hson_data_name(nameInput) || !is_part_parameter_name(nameInput) || qualifier === undefined || fieldNames.has(nameInput)) {
        throw new TypeError("Invalid or duplicate canonical Event outcome argument name or type.");
      }
      fieldNames.add(nameInput);
      let operand: EventOutcomeOperand;
      if (field.length === 3 && source !== undefined && is_event_argument_value(qualifier, source)) {
        operand = { source: "literal", value: source };
      } else if (field.length === 5 && source === "projection" && shape !== undefined && is_event_argument_value(qualifier, shape)
        && Array.isArray(slots) && slots.length > 0 && slots.length <= 256) {
        const construction = { shape, slots: slots.map(slot => {
          if (!Array.isArray(slot) || !Array.isArray(slot[0]) || !slot[0].every(is_path_key)) {
            throw new TypeError("Invalid canonical Event outcome projection slot.");
          }
          const path: Path = slot[0];
          const operand = read_slot(slot.slice(1), name);
          if (typeof path.at(-1) === "number" && (operand.source === "contextual" ? operand.optional : operand.value === undefined)) {
            throw new TypeError("A structured Event outcome array item cannot be absent.");
          }
          return { path, operand };
        }) };
        check_data_construction(construction);
        operand = { source, construction };
      } else operand = read_slot(field.slice(2), name, qualifier);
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

function resolve_slot(scope: EventOutcomeScope, operand: OutcomeSlot): OrderedProjectedValue | undefined {
  if (operand.source === "lexical") return operand.value;
  const value = event_outcome_lookup(scope, operand.root, operand.path);
  if (value === undefined && !operand.optional) throw new TypeError(`Event outcome could not resolve its ${operand.root} reference.`);
  return value;
}

/** Prepare an explicit secondary payload from an admitted plan and one correlated result. */
export function event_outcome_arguments(plan: EventOutcomePlan, scope: EventOutcomeScope): HsonDataValue | undefined {
  if (plan.fields.length === 0) return undefined;
  const slots: OrderedProjectedValue[] = [];
  for (const { name, qualifier, operand } of plan.fields) {
    const value = operand.source === "literal" ? operand.value : operand.source === "projection"
      ? construct_data(operand.construction, slot => resolve_slot(scope, slot)) : resolve_slot(scope, operand);
    if (value !== undefined && !is_event_argument_value(qualifier, value)) {
      throw new TypeError(`Event outcome argument ${JSON.stringify(name)} requires ${qualifier}.`);
    }
    slots.push(ordered_projected_array(value === undefined ? [] : [value]));
  }
  return hson_data_from_value(ordered_projected_array(slots));
}
