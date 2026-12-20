import { authored_event_attachment } from "./authored-event-occurrence.js";
import { EVENT_OCCURRENCE_EFFECTS, type EventOccurrenceEffect } from "../core/authored-event-names.js";
import { is_projected_scalar, same_scalar } from "../core/exact-scalar.js";
import type { Primitive } from "../core/types.js";
import type { InteractionTiming } from "../types/interaction.descriptor.types.js";
import { read_interaction_timing } from "./event-timing.js";
import { is_related_placement_family, validate_native_placement } from "./native-listener-placement.js";
import { require_event_extraction, type EventExtractionCapability } from "./event-extraction-capability.js";
import { check_data_construction, construct_data } from "./data-construction.js";
import { ordered_projected_value_at } from "../core/ordered-projected-value-mutation.js";
import { capture_modifier_state, capture_structured_native_value, capture_transfer_text, charge_projected_capture, is_native_event_path_part, native_capture_budget,
  qualify_formdata_file_result, qualify_native_alias_member, qualify_native_relationship, qualify_structured_native_path, structured_native_event_paths, type NativeEventPath } from "./native-event-structured.js";
import { is_valid_hson_data_name } from "../core/hson-name.js";
import { is_ordered_projected_object, ordered_projected_array, ordered_projected_object, type OrderedProjectedValue } from "../core/ordered-projected-value.js";
import { hson_data_from_value, type HsonDataValue } from "../api/data/hson-data.js";
import { is_part_parameter_name } from "./part-placeholder.js";
import { DECLARATIVE_DATA_QUALIFIERS, declarative_data_qualifier, is_declarative_data_value, type DeclarativeDataQualifier } from "./declarative-data-qualifier.js";

import { is_native_event_family, matches_native_event_origin, native_event_reads, native_getter, native_origin_rule,
  qualify_native_event, read_native_event_value, supports_native_event, native_event_root, type NativeEvent, type NativeEventFamily, type NativeEventValueKind } from "./native-event-profiles.js";

export const EVENT_ARGUMENT_QUALIFIERS = DECLARATIVE_DATA_QUALIFIERS;
export type EventArgumentQualifier = DeclarativeDataQualifier;

export { native_event_class, native_event_root, type NativeEventFamily } from "./native-event-profiles.js";

export const FORMDATA_OPERATIONS = ["get", "getAll", "has"] as const;
export type FormDataOperation = typeof FORMDATA_OPERATIONS[number];
/** Native entry results include Files; Data projection is a separate admission step. */
type FormDataOperationLookup =
  | readonly [family: "formdata", receiver: "formData", method: "get", name: string, result: "entry-or-null"]
  | readonly [family: "formdata", receiver: "formData", method: "getAll", name: string, result: "entries"]
  | readonly [family: "formdata", receiver: "formData", method: "has", name: string, result: "boolean"];

export function formdata_operation(method: unknown, name: unknown):
  Readonly<{ lookup: FormDataOperationLookup; valueKind: NativeEventValueKind }> | undefined {
  if (typeof name !== "string") return undefined;
  switch (method) {
    case "get": return { lookup: ["formdata", "formData", method, name, "entry-or-null"], valueKind: "string" };
    case "getAll": return { lookup: ["formdata", "formData", method, name, "entries"], valueKind: "array" };
    case "has": return { lookup: ["formdata", "formData", method, name, "boolean"], valueKind: "boolean" };
    default: return undefined;
  }
}

export const is_event_argument_value = is_declarative_data_value;

export function native_event_paths(family: NativeEventFamily): ReadonlyMap<string, NativeEventValueKind> {
  const paths = new Map([...native_event_reads(family)].map(([path, [kind]]) => [path, kind]));
  for (const [path, kind] of structured_native_event_paths(family)) paths.set(path, kind);
  return paths;
}

type NativeScalarLookup =
  | readonly [family: NativeEventFamily, first: string]
  | readonly [family: NativeEventFamily, first: string, second: string]
  | readonly [family: NativeEventFamily, first: string, second: string, third: string];
type StructuredEventLookup = readonly [family: NativeEventFamily, "read", path: NativeEventPath, optional: boolean];
type FormDataFileLookup = readonly [family: "formdata", "entry", method: "get" | "getAll",
  name: string, path: NativeEventPath, optional: boolean];
type BoundedEventOperation = readonly [family: NativeEventFamily, "call", method: "getModifierState" | "getData", argument: string];
export type NativeEventLookup = NativeScalarLookup | FormDataOperationLookup | FormDataFileLookup | StructuredEventLookup | BoundedEventOperation;
const modifier_families = new Set(["key", "mouse", "pointer", "click", "context", "wheel", "drag"]);

export function native_event_operation(family: unknown, method: unknown, argument: unknown, event?: string): NativeEventOperand | undefined {
  if (!is_native_event_family(family) || typeof argument !== "string") return undefined;
  if (family === "formdata") return formdata_operation(method, argument);
  if (argument.length > 256) return undefined;
  if (method === "getModifierState" && modifier_families.has(family)) {
    return { lookup: [family, "call", method, argument], valueKind: "boolean" };
  }
  if (method === "getData" && (family === "drag" || family === "clipboard" || family === "before-input")
    && (event === undefined || (family === "drag" ? event === "dragstart" || event === "drop"
      : family === "clipboard" ? event === "paste" : event === "beforeinput"))
    && /^[a-z0-9][a-z0-9!#$&^_.+-]*\/[a-z0-9][a-z0-9!#$&^_.+-]*$/.test(argument)) {
    return { lookup: [family, "call", method, argument], valueKind: "string" };
  }
}

export function formdata_file_operation(method: unknown, name: unknown, path: readonly unknown[], optional: boolean): NativeEventOperand | undefined {
  if ((method !== "get" && method !== "getAll") || typeof name !== "string" || !path.every(is_native_event_path_part)) return undefined;
  const result = qualify_formdata_file_result(method, path);
  if (result !== undefined) return { lookup: ["formdata", "entry", method, name,
    ordered_projected_array(path) as NativeEventPath, optional], valueKind: result.kind };
}

export function native_event_lookup_optional(lookup: NativeEventLookup): boolean {
  return lookup[1] === "read" && lookup[3] === true || lookup.length === 6 && lookup[5];
}

export function event_native_accepts_qualifier(qualifier: EventArgumentQualifier, kind: NativeEventValueKind): boolean {
  return qualifier === "data" || kind === "data" || qualifier === native_event_scalar_qualifier(kind);
}

export function read_event_path(family: NativeEventFamily, path: readonly unknown[], optional: boolean): NativeEventOperand | undefined {
  if (path.length === 0 || !path.every(is_native_event_path_part)) return undefined;
  const scalar = read_native_event_lookup(family, path);
  if (scalar !== undefined && !optional) return scalar;
  const kind = scalar?.valueKind ?? qualify_structured_native_path(family, path)?.kind;
  if (kind === undefined) return undefined;
  return { lookup: [family, "read", ordered_projected_array(path) as NativeEventPath, optional], valueKind: kind };
}
export type NativeEventOperand = Readonly<{ lookup: NativeEventLookup; valueKind: NativeEventValueKind }>;

export function read_native_event_lookup(family: NativeEventFamily, path: readonly unknown[]):
  Readonly<{ lookup: NativeScalarLookup; valueKind: NativeEventValueKind }> | undefined {
  const [first, second, third] = path;
  if (path.length > 3 || !path.every(segment => typeof segment === "string" && !segment.includes("."))
    || typeof first !== "string") return undefined;
  const valueKind = native_event_reads(family).get(path.join("."))?.[0];
  if (valueKind === undefined) return undefined;
  if (typeof second !== "string") return { lookup: [family, first], valueKind };
  return { lookup: typeof third === "string" ? [family, first, second, third] : [family, first, second], valueKind };
}

export function native_event_scalar_qualifier(kind: NativeEventValueKind): "num" | "str" | "bool" | "arr" | "obj" | undefined {
  switch (kind) {
    case "number": return "num";
    case "string": return "str";
    case "boolean": return "bool";
    case "array": return "arr";
    case "object": return "obj";
  }
}

export type EventLocalLookup = readonly [source: "@local", binding: string, path: NativeEventPath, optional: boolean];
export type EventNativeAlias = readonly [tag: "@native", name: string, family: NativeEventFamily, path: NativeEventPath, optional: boolean];
export type EventAliasLookup = readonly [source: "@alias", binding: string, path: NativeEventPath, optional: boolean];
export type EventLookup = readonly ["@invalid", null] | NativeEventLookup | EventLocalLookup | EventAliasLookup;

export function event_native_alias(name: string, family: NativeEventFamily, path: NativeEventPath, optional: boolean): EventNativeAlias | undefined {
  if (qualify_native_relationship(family, path) === undefined) return undefined;
  return ["@native", name, family, ordered_projected_array(path) as NativeEventPath, optional];
}

export function event_alias_lookup(alias: EventNativeAlias, path: NativeEventPath, optional: boolean, qualifier: EventArgumentQualifier): Readonly<{ lookup: EventAliasLookup; valueKind: NativeEventValueKind }> | undefined {
  const member = qualify_native_alias_member(alias[2], alias[3], path, optional);
  if (member === undefined || !event_native_accepts_qualifier(qualifier, member.kind)) return undefined;
  return { lookup: ["@alias", alias[1], ordered_projected_array(path) as NativeEventPath, optional], valueKind: member.kind };
}
export type EventProjectionSlot = readonly [path: NativeEventPath, lookup: EventLookup];
type EventProjectionLookup = readonly [source: "@project", shape: OrderedProjectedValue, slots: readonly EventProjectionSlot[]];
export type EventArgumentField =
  | readonly [name: string, qualifier: EventArgumentQualifier]
  | readonly [name: string, qualifier: EventArgumentQualifier, capture: OrderedProjectedValue]
  | readonly [name: string, qualifier: EventArgumentQualifier, operand: "@literal", value: OrderedProjectedValue]
  | readonly [name: string, qualifier: EventArgumentQualifier, ...lookup: EventLookup | EventProjectionLookup];
export type EventOccurrenceStep =
  | readonly [kind: "@apply", bindings: readonly string[]]
  | readonly [kind: "@data", value: OrderedProjectedValue]
  | readonly [kind: "@dispatch", imperative: true]
  | readonly [kind: "@effect", effect: EventOccurrenceEffect]
  | readonly [kind: "@time", mode: InteractionTiming["kind"], milliseconds: number]
  | readonly [kind: "@when", matches: boolean]
  | readonly [kind: "@when", literal: Primitive, ...lookup: EventLookup]
  | readonly [kind: "@when", left: EventLookup, right: EventLookup | readonly []];
export type EventOccurrencePolicy = Readonly<{ once?: "prefix" | "selected"; timing?: InteractionTiming }>;
export type EventOccurrenceAccess = Readonly<{ current: () => boolean; consume: () => void }>;

// The selective receiver can omit predicate admission and evaluation.
declare const __HSON_LINKED_EVENT_PREDICATE__: boolean;

export type DeferredEventArgument =
  | readonly [profile: NativeEventFamily]
  | EventNativeAlias
  | EventOccurrenceStep
  | readonly [binding: "@bind", field: EventArgumentField]
  | EventArgumentField;

function is_event_alias_row(field: DeferredEventArgument): field is EventNativeAlias {
  return field[0] === "@native";
}

export function is_event_binding_row(field: DeferredEventArgument): field is readonly ["@bind", EventArgumentField] {
  return field.length === 2 && field[0] === "@bind" && Array.isArray(field[1]);
}

function is_occurrence_step(row: DeferredEventArgument): row is EventOccurrenceStep {
  return row[0] === "@apply" || row[0] === "@dispatch" || row[0] === "@data" || row[0] === "@effect" || row[0] === "@time" || row[0] === "@when";
}

export function event_occurrence_policy(plan: readonly DeferredEventArgument[] | undefined): EventOccurrencePolicy {
  let timing: InteractionTiming | undefined, once: EventOccurrencePolicy["once"];
  for (const row of plan ?? []) {
    if (!is_occurrence_step(row)) continue;
    if (row[0] === "@time") timing = { kind: row[1], milliseconds: row[2] };
    else if (row[0] === "@effect" && row[1] === "once") once = timing === undefined ? "prefix" : "selected";
  }
  return { once, timing };
}

/** Route policies can admit controls and timing without disclosing operand values. */
export function event_plan_discloses_operands(plan: OrderedProjectedValue): boolean {
  return !Array.isArray(plan) || plan.some(row => !Array.isArray(row)
    || row.length !== 1 && row[0] !== "@effect" && row[0] !== "@time" && row[0] !== "@apply" && row[0] !== "@dispatch");
}

export function reject_unordered_event_controls(once: unknown, prevent: unknown, stop: unknown, immediate: unknown, timing: unknown): void {
  if (once === true || prevent === true || stop === true || immediate === true || timing !== undefined) {
    throw new TypeError("Obsolete canonical Event controls. Reauthor the declaration to encode its ordered occurrence steps.");
  }
}

export function event_local_path_possible(from: EventArgumentQualifier, to: EventArgumentQualifier, path: NativeEventPath): boolean {
  const first = path[0];
  if (first === undefined) return from === to || from === "data" || to === "data";
  return from === "data" || (typeof first === "number" ? from === "arr" : from === "obj");
}

export function event_local_lookup(binding: string, path: NativeEventPath, optional: boolean): EventLocalLookup {
  return ["@local", binding, ordered_projected_array(path) as NativeEventPath, optional];
}

export function event_argument_origin(plan: readonly DeferredEventArgument[] | undefined):
  ((event: NativeEvent) => boolean) | undefined {
  const header = plan?.[0];
  if (header?.length !== 1) return undefined;
  const [family] = header;
  return event => matches_native_event_origin(family, event);
}

export function encode_event_argument_plan(plan: readonly DeferredEventArgument[]): OrderedProjectedValue {
  const encode = (field: EventArgumentField) => {
    if (field.length === 5 && field[2] === "@project") {
      return ordered_projected_array([field[0], field[1], "@project", field[3],
        ordered_projected_array(field[4].map(([path, lookup]) =>
          ordered_projected_array([ordered_projected_array(path), ordered_projected_array(lookup)])))]);
    }
    return ordered_projected_array(field);
  };
  return ordered_projected_array(plan.map(field => {
    if (is_occurrence_step(field)) {
      if (field[0] === "@apply") return ordered_projected_array([field[0], ordered_projected_array(field[1])]);
      if (field[0] === "@when" && field.length === 3) {
        return ordered_projected_array([field[0], ordered_projected_array(field[1]), ordered_projected_array(field[2])]);
      }
      return ordered_projected_array(field);
    }
    if (is_event_binding_row(field)) return ordered_projected_array(["@bind", encode(field[1])]);
    return field.length === 1 || is_event_alias_row(field) ? ordered_projected_array(field) : encode(field);
  }));
}

/** Validate the portable plan before publication or listener materialization. */
export function read_event_argument_plan(event: unknown, value: OrderedProjectedValue, approved?: readonly EventExtractionCapability[]): readonly DeferredEventArgument[] {
  if (typeof event !== "string" || !Array.isArray(value)) {
    throw new TypeError("A canonical event argument plan requires an array and a supported native Event listener.");
  }
  const names = new Set<string>(), bindings = new Map<string, EventArgumentQualifier>();
  const fields: DeferredEventArgument[] = [];
  let planFamily: NativeEventFamily | undefined, ordered = false, wholeData = false, applied = false, dispatch = false;
  let timing: InteractionTiming["kind"] | undefined;
  const effects = new Set<EventOccurrenceEffect>();
  const aliases = new Map<string, EventNativeAlias>();
  const supports = (family: unknown): family is NativeEventFamily =>
    is_native_event_family(family) && supports_native_event(family, event) && (!native_origin_rule(family) || fields[0]?.length === 1)
      && (planFamily === undefined || planFamily === family);

  const readLookup = (name: string, qualifier: EventArgumentQualifier, operand: OrderedProjectedValue | undefined,
    path: readonly OrderedProjectedValue[], scalar = false): EventLookup => {
    if (operand === "@invalid" && path.length === 1 && path[0] === null) { ordered = true; return ["@invalid", null]; }
    if (timing === "debounce" && operand !== "@local") {
      throw new TypeError("Native Event access must precede debounce. Capture immutable Data before scheduling.");
    }
    const localQualifier = typeof path[0] === "string" ? bindings.get(path[0]) : undefined;
    if (operand === "@local" && path.length === 3 && typeof path[0] === "string" && localQualifier !== undefined
      && Array.isArray(path[1]) && path[1].length <= 24 && path[1].every(is_native_event_path_part) && typeof path[2] === "boolean"
      && event_local_path_possible(localQualifier, qualifier, path[1])
      && !(scalar && path[1].length === 0 && (localQualifier === "obj" || localQualifier === "arr"))) {
      return event_local_lookup(path[0], path[1], path[2]);
    }
    if (operand === "@alias" && path.length === 3 && typeof path[0] === "string"
      && Array.isArray(path[1]) && path[1].every(is_native_event_path_part) && typeof path[2] === "boolean") {
      require_event_extraction("alias", approved);
      const alias = aliases.get(path[0]);
      const lookup = alias === undefined ? undefined : event_alias_lookup(alias, path[1], path[2], qualifier);
      if (lookup !== undefined && !(scalar && !predicate_value_kind(lookup.valueKind))) return lookup.lookup;
    }
    if (!supports(operand)) {
      throw new TypeError(`Invalid canonical event argument plan operand for ${JSON.stringify(name)}. Use one supported extraction profile for the native Event listener.`);
    }
    let native: NativeEventOperand | undefined;
    if (path[0] === "read" && path.length === 3 && Array.isArray(path[1]) && typeof path[2] === "boolean") {
      if (read_native_event_lookup(operand, path[1]) === undefined) require_event_extraction("structured", approved);
      native = read_event_path(operand, path[1], path[2]);
      if (native?.lookup[1] !== "read") native = undefined; // Keep one canonical encoding per read.
    } else if (path[0] === "call" && path.length === 3) {
      native = native_event_operation(operand, path[1], path[2], event);
      if (native?.lookup[1] === "call") require_event_extraction(path[1] === "getData" ? "transfer" : "modifier", approved);
      if (native?.lookup[1] !== "call") native = undefined;
    } else if (operand === "formdata" && path.length === 5 && path[0] === "entry" && Array.isArray(path[3]) && typeof path[4] === "boolean") {
      require_event_extraction("structured", approved);
      native = formdata_file_operation(path[1], path[2], path[3], path[4]);
    } else if (operand === "formdata" && path.length === 4 && path[0] === "formData") {
      const operation = formdata_operation(path[1], path[2]);
      if (operation?.lookup[4] === path[3]) native = operation;
    } else native = read_native_event_lookup(operand, path);
    if (native === undefined || !event_native_accepts_qualifier(qualifier, native.valueKind)
      || scalar && (!predicate_value_kind(native.valueKind) || native.lookup[1] === "call" || native.lookup.length >= 5)) {
      throw new TypeError(`Invalid canonical event argument plan operand for ${JSON.stringify(name)}.`);
    }
    planFamily = operand;
    return native.lookup;
  };
  for (const entry of value) {
    const binding = Array.isArray(entry) && entry.length === 2 && entry[0] === "@bind";
    const field = binding ? entry[1] : entry;
    if (!binding && fields.length === 0 && Array.isArray(field) && field.length === 1) {
      const family = field[0];
      if (is_related_placement_family(family)) require_event_extraction("native-placement", approved);
      if (is_native_event_family(family) && supports_native_event(family, event) && native_origin_rule(family)) {
        planFamily = family;
        fields.push([planFamily]);
        continue;
      }
    }
    if (!Array.isArray(field)) throw new TypeError("Invalid canonical event argument plan field.");
    if (!binding && field[0] === "@effect") {
      const effect = EVENT_OCCURRENCE_EFFECTS.find(candidate => candidate === field[1]);
      if (field.length !== 2 || effect === undefined || effects.has(effect) || timing === "debounce" && effect !== "once") {
        throw new TypeError("Invalid canonical Event occurrence effect or effect after timing.");
      }
      effects.add(effect);
      fields.push(["@effect", effect]);
      ordered = true;
      continue;
    }
    if (!binding && field[0] === "@apply") {
      const args = field[1];
      if (applied || field.length !== 2 || !Array.isArray(args) || args.length > 64
        || !args.every((name): name is string => typeof name === "string" && bindings.has(name))) {
        throw new TypeError("Invalid canonical Event executable arguments.");
      }
      fields.push(["@apply", args]);
      applied = ordered = true;
      continue;
    }
    if (!binding && field[0] === "@dispatch") {
      if (field.length !== 2 || field[1] !== true || dispatch) throw new TypeError("Invalid imperative Event dispatch.");
      fields.push(["@dispatch", true]);
      dispatch = ordered = true;
      continue;
    }
    if (!binding && field[0] === "@data") {
      if (field.length !== 2 || field[1] === undefined || wholeData || names.size !== 0) {
        throw new TypeError("A canonical Event can capture one whole Data value or named arguments.");
      }
      wholeData = true;
      fields.push(["@data", field[1]]);
      continue;
    }
    if (!binding && field[0] === "@time") {
      if (field.length !== 3 || timing !== undefined) throw new TypeError("Invalid canonical Event timing step.");
      const selected = read_interaction_timing({ kind: field[1], milliseconds: field[2] });
      fields.push(["@time", selected.kind, selected.milliseconds]);
      timing = selected.kind;
      ordered = true;
      continue;
    }
    if ((typeof __HSON_LINKED_EVENT_PREDICATE__ === "undefined" || __HSON_LINKED_EVENT_PREDICATE__) && !binding && field[0] === "@when") {
      require_event_extraction("predicate", approved);
      if (field.length === 3 && Array.isArray(field[1]) && Array.isArray(field[2])) {
        const lookup = ([root, ...path]: readonly OrderedProjectedValue[]) => readLookup("when", "data", root, path, true);
        fields.push(["@when", lookup(field[1]), field[2].length === 0 ? [] : lookup(field[2])]);
      } else {
        const [, literal, root, ...path]: readonly OrderedProjectedValue[] = field;
        if (!is_projected_scalar(literal)) throw new TypeError("A canonical Event condition requires a scalar literal.");
        if (field.length === 2 && typeof literal === "boolean") fields.push(["@when", literal]);
        else fields.push(["@when", literal, ...readLookup("when", "data", root, path, true)]);
      }
      ordered = true;
      continue;
    }
    if (!binding && field[0] === "@when") require_event_extraction("predicate", approved);
    if (!binding && field[0] === "@native") {
      const [, name, family, path, optional]: readonly OrderedProjectedValue[] = field;
      if (field.length !== 5 || timing === "debounce" || !is_valid_hson_data_name(name) || !is_part_parameter_name(name) || !supports(family) || aliases.has(name) || bindings.has(name)
        || !Array.isArray(path) || !path.every(is_native_event_path_part) || typeof optional !== "boolean"
        || name === native_event_root(family)) throw new TypeError("Invalid canonical native Event alias.");
      require_event_extraction("alias", approved);
      const alias = event_native_alias(name, family, path, optional);
      if (alias === undefined) throw new TypeError("Unsupported canonical native Event relationship.");
      aliases.set(name, alias);
      planFamily = family;
      fields.push(alias);
      continue;
    }
    const [name, type, operand, ...path]: readonly OrderedProjectedValue[] = field;
    const qualifier = declarative_data_qualifier(type);
    const scope = binding ? bindings : names;
    const append = (read: EventArgumentField): void => { fields.push(binding ? ["@bind", read] : read); };
    if (!is_valid_hson_data_name(name) || !is_part_parameter_name(name) || scope.has(name)
      || qualifier === undefined || binding && aliases.has(name) || !binding && wholeData) {
      throw new TypeError("Invalid or duplicate canonical event argument plan name or type.");
    }
    if (field.length === 2) append([name, qualifier]);
    else if (field.length === 3 && operand !== undefined && is_event_argument_value(qualifier, operand)) {
      append([name, qualifier, operand]);
    } else if (binding && operand === "@literal" && field.length === 4 && path[0] !== undefined && is_event_argument_value(qualifier, path[0])) {
      append([name, qualifier, "@literal", path[0]]);
    } else if (operand === "@project" && field.length === 5) {
      const [shape, input] = path;
      if (shape === undefined || !is_event_argument_value(qualifier, shape)
        || !Array.isArray(input) || input.length === 0 || input.length > 256) {
        throw new TypeError("Invalid canonical structured Event argument.");
      }
      const slots = input.map((slot): EventProjectionSlot => {
        if (!Array.isArray(slot) || slot.length !== 2 || !Array.isArray(slot[0]) || !slot[0].every(is_native_event_path_part)
          || !Array.isArray(slot[1]) || slot[1].length < 2) throw new TypeError("Invalid canonical structured Event slot.");
        const [root, ...tail]: readonly OrderedProjectedValue[] = slot[1];
        const read = readLookup(name, "data", root, tail);
        const optional = read[0] === "@local" || read[0] === "@alias" ? read[3]
          : read[0] !== "@invalid" && native_event_lookup_optional(read);
        if (optional && typeof slot[0].at(-1) === "number") throw new TypeError("A structured Event array item cannot be optional.");
        return [slot[0], read];
      });
      check_data_construction({ shape, slots: slots.map(([path, operand]) => ({ path, operand })) });
      append([name, qualifier, "@project", shape, slots]);
    } else append([name, qualifier, ...readLookup(name, qualifier, operand, path)]);
    if (binding) { bindings.set(name, qualifier); ordered = true; }
    else names.add(name);
  }
  if (dispatch && (fields.at(-1)?.[0] !== "@dispatch" || applied || names.size || bindings.size || aliases.size
    || fields.some(row => row[0] === "@when")) || wholeData && !dispatch) {
    throw new TypeError("Imperative Event dispatch requires its own Data carrier and controls.");
  }
  if (planFamily !== undefined && bindings.has(native_event_root(planFamily))) {
    throw new TypeError("A canonical Event-local binding cannot shadow its native profile.");
  }
  if (planFamily === undefined && !ordered) throw new TypeError("A canonical event argument plan requires a deferred native lookup.");
  return fields;
}

export function predicate_value_kind(kind: NativeEventValueKind): boolean {
  return kind !== "array" && kind !== "object";
}

export function validate_descriptor_event_plan(value: OrderedProjectedValue): void {
  if (!is_ordered_projected_object(value)) throw new TypeError("Canonical interaction descriptor is malformed.");
  const plan = value.entries.find(([name]) => name === "eventArgs")?.[1];
  if (plan !== undefined && value.entries.some(([name]) => name === "args" || name === "payload")) {
    throw new TypeError("A canonical event argument plan cannot accompany resolved args or payload.");
  }
  const listener = value.entries.find(([name]) => name === "listener")?.[1];
  const subject = value.entries.find(([name]) => name === "subject")?.[1];
  if (!is_ordered_projected_object(listener) || !is_ordered_projected_object(subject)) {
    throw new TypeError("Canonical interaction subject or listener is malformed.");
  }
  const option = (key: string) => listener.entries.find(([name]) => name === key)?.[1];
  const event = option("event");
  reject_unordered_event_controls(option("once"), option("preventDefault"), option("stopPropagation"),
    option("stopImmediatePropagation"), option("timing"));
  validate_native_placement(option("target"), event, option("missingTarget"),
    subject.entries.some(([name, value]) => name === "kind" && value === "document"), plan);
  validate_event_application(plan === undefined ? undefined : read_event_argument_plan(event, plan),
    value.entries.find(([name]) => name === "key")?.[1] === "",
    value.entries.find(([name]) => name === "id")?.[1]);
}

export function validate_event_application(plan: readonly DeferredEventArgument[] | undefined, informational: boolean, id?: unknown): void {
  const authored = typeof id === "string" && (id.startsWith("document-event/") || authored_event_attachment(id) !== undefined);
  const application = plan?.some(row => row[0] === "@apply") === true;
  const imperative = !authored && (plan === undefined || plan.some(row => row[0] === "@dispatch"));
  if (informational ? application || plan?.some(row => row[0] === "@dispatch") : !application && !imperative) {
    throw new TypeError("An executable Event requires an explicit application.");
  }
}

export function read_event_local_value(value: OrderedProjectedValue | undefined, path: NativeEventPath,
  optional: boolean, qualifier: EventArgumentQualifier): OrderedProjectedValue | undefined {
  for (const key of path) {
    if (value === undefined) break;
    if (typeof key === "number" ? !Array.isArray(value) : !is_ordered_projected_object(value)) {
      throw new TypeError("Event-local lookup encountered an incompatible Data container.");
    }
    value = ordered_projected_value_at(value, [key]);
  }
  if (value === undefined ? !optional : !is_event_argument_value(qualifier, value)) {
    throw new TypeError(`Event-local lookup cannot supply ${qualifier}: the required value is absent or incompatible.`);
  }
  return value;
}

function positional_event_packet(values: readonly (OrderedProjectedValue | undefined)[]): HsonDataValue | undefined {
  return values.length === 0 ? undefined : hson_data_from_value(ordered_projected_array(values.map(value =>
    ordered_projected_array(value === undefined ? [] : [value]))));
}

/** A closed literal application can be qualified before the listener is installed. */
export function fixed_event_application(plan: readonly DeferredEventArgument[]): Readonly<{ data: HsonDataValue | undefined }> | undefined {
  const application = plan.find(row => is_occurrence_step(row) && row[0] === "@apply");
  if (application === undefined || !is_occurrence_step(application) || application[0] !== "@apply") return undefined;
  const bindings = new Map(plan.filter(is_event_binding_row).map(([, field]) => [field[0], field] as const));
  const values: (OrderedProjectedValue | undefined)[] = [];
  for (const name of application[1]) {
    const field = bindings.get(name);
    if (field?.length === 2 || field?.length === 3) values.push(field[2]);
    else if (field?.length === 4 && field[2] === "@literal") values.push(field[3]);
    else return undefined;
  }
  return { data: positional_event_packet(values) };
}

type EventProgramState = {
  bindings: Map<string, OrderedProjectedValue | undefined>;
  entries: Array<readonly [string, OrderedProjectedValue]>;
  aliases: Map<string, Readonly<{ declaration: EventNativeAlias; receiver: unknown }>>;
  family?: NativeEventFamily;
  charge?: ReturnType<typeof native_capture_budget>;
  wholeData?: OrderedProjectedValue;
  outgoing?: true;
};
type EventProgramEffects = Readonly<{
  apply: (data: HsonDataValue | undefined, event: NativeEvent | undefined) => void;
  mayApply?: () => boolean;
  mayPublish?: () => boolean;
  publish: (data: HsonDataValue | undefined) => void;
}>;
export type SelectEventSuffix = <Capture>(capture: Capture,
  resume: (capture: Capture, event: NativeEvent | undefined, access: EventOccurrenceAccess) => void) => void;

function event_program_state(): EventProgramState {
  return { bindings: new Map(), entries: [], aliases: new Map() };
}

function outgoing_event_data(state: EventProgramState): HsonDataValue | undefined {
  return state.outgoing ? hson_data_from_value(ordered_projected_object(state.entries)) : undefined;
}

function is_outgoing_row(row: DeferredEventArgument): boolean {
  return row.length > 1 && !is_event_alias_row(row) && !is_event_binding_row(row) && !is_occurrence_step(row);
}

function last_outgoing_index(plan: readonly DeferredEventArgument[]): number {
  for (let index = plan.length - 1; index >= 0; index--) if (is_outgoing_row(plan[index]!)) return index;
  return -1;
}

/** Evaluate the native prefix and select the remaining operations at the authored timing boundary. */
export function run_event_occurrence(plan: readonly DeferredEventArgument[], event: NativeEvent,
  access: EventOccurrenceAccess, select: SelectEventSuffix, effects: EventProgramEffects): void {
  const state = event_program_state();
  const timing = plan.findIndex(row => row[0] === "@time");
  const output = last_outgoing_index(plan);
  const header = plan[0];
  if (header?.length === 1) qualify_native_event(header[0], event);
  if (!run_event_segment(plan, 0, timing < 0 ? plan.length : timing, state, event, access, effects, output)) return;
  if (timing < 0 || timing === plan.length - 1) return;
  if (plan[timing]?.[1] === "debounce") state.aliases.clear();
  select(state, (capture, native, guard) => {
    run_event_segment(plan, timing + 1, plan.length, capture, native, guard, effects, output, false);
  });
}

/** Inspect one capture plan without installing a listener. */
export function extract_event_arguments(plan: readonly DeferredEventArgument[], event: NativeEvent,
  access?: EventOccurrenceAccess): HsonDataValue | undefined | null {
  const state = event_program_state();
  const header = plan[0];
  if (header?.length === 1) qualify_native_event(header[0], event);
  const timing = plan.findIndex(row => row[0] === "@time");
  return run_event_segment(plan, 0, timing < 0 ? plan.length : timing, state, event, access)
    ? outgoing_event_data(state) : null;
}

function run_event_segment(plan: readonly DeferredEventArgument[], start: number, end: number, state: EventProgramState,
  event: NativeEvent | undefined, access: EventOccurrenceAccess | undefined, effects?: EventProgramEffects, output = -1, exposeEvent = true): boolean {
  const { bindings, entries, aliases } = state;
  const publishOutgoing = output < 0 || effects?.mayPublish?.() !== false;
  const nativeEvent = (): NativeEvent => {
    if (event === undefined) throw new TypeError("Native Event access is unavailable after debounce.");
    return event;
  };
  const qualify = (next: NativeEventFamily) => {
    if (state.family !== undefined) return;
    qualify_native_event(next, nativeEvent());
    state.family = next;
  };
  const capture = (lookup: EventLookup, qualifier: EventArgumentQualifier, name: string): OrderedProjectedValue | undefined => {
    if (lookup[0] === "@invalid") throw new TypeError("Event-local lookup cannot supply its required qualified value.");
    if (lookup[0] === "@local") return read_event_local_value(bindings.get(lookup[1]), lookup[2], lookup[3], qualifier);
    if (lookup[0] === "@alias") {
      const alias = aliases.get(lookup[1]);
      if (alias === undefined) throw new TypeError("Undeclared native Event alias.");
      const plan = qualify_native_alias_member(alias.declaration[2], alias.declaration[3], lookup[2], lookup[3]);
      if (plan === undefined) throw new TypeError("Unknown qualified native Event alias member.");
      const value = alias.receiver === undefined ? undefined : capture_structured_native_value(plan, alias.receiver, state.charge ??= native_capture_budget());
      if (value === undefined ? !lookup[3] : !is_event_argument_value(qualifier, value)) {
        throw new TypeError(`Native Event alias argument ${JSON.stringify(name)} is absent or incompatible.`);
      }
      return value;
    }
    const family = lookup[0];
    qualify(family);
    let value: OrderedProjectedValue | undefined;
    if (lookup[1] === "read" && Array.isArray(lookup[2]) && typeof lookup[3] === "boolean") {
      const path = lookup[2] as NativeEventPath;
      if (read_native_event_lookup(family, path) !== undefined) {
        value = read_native_event_value(family, path.join("."), nativeEvent(), lookup[3]);
      } else {
        const structured = qualify_structured_native_path(family, path);
        if (structured === undefined) throw new TypeError("Unknown structured native Event lookup.");
        value = capture_structured_native_value(structured, nativeEvent(), state.charge ??= native_capture_budget());
      }
      if (value === undefined && lookup[3]) return undefined;
      if (value === undefined) throw new TypeError(`Required native Event argument ${JSON.stringify(name)} is absent.`);
      if (!is_event_argument_value(qualifier, value)) throw new TypeError(`Native Event argument ${JSON.stringify(name)} requires ${qualifier}.`);
    } else if (lookup[1] === "call" && typeof lookup[3] === "string") {
      value = lookup[2] === "getModifierState" ? capture_modifier_state(family, lookup[3], nativeEvent())
        : (family === "drag" || family === "clipboard" || family === "before-input") ? capture_transfer_text(family, lookup[3], nativeEvent(), state.charge ??= native_capture_budget()) : undefined;
      if (value === undefined) throw new TypeError(`Required native Event operation ${JSON.stringify(lookup[2])} selected an unavailable value.`);
    } else if (lookup.length === 6) {
      const result = qualify_formdata_file_result(lookup[2], lookup[4]);
      if (result === undefined) throw new TypeError("Unknown FormData File result member.");
      value = capture_structured_native_value(result, call_native_formdata_operation(lookup[2], lookup[3], nativeEvent()),
        state.charge ??= native_capture_budget());
      if (value === undefined && lookup[5]) return undefined;
    } else if (lookup.length === 5) value = read_native_formdata_operation(lookup[2], lookup[3], nativeEvent());
    else value = read_native_event_value(family, lookup.slice(1).join("."), nativeEvent());
    if (value === undefined) throw new TypeError("Required native Event value is absent.");
    return value;
  };
  for (let index = start; index < end; index++) {
    const row = plan[index]!;
    if (access?.current() === false) return false;
    if (row.length === 1) continue; // Native origin was checked before the ordered prefix.
    if (is_occurrence_step(row)) {
      if (row[0] === "@time") throw new TypeError("Unexpected second Event timing stage.");
      if (row[0] === "@apply") {
        if (effects !== undefined && effects.mayApply?.() !== false) {
          effects.apply(positional_event_packet(row[1].map(name => bindings.get(name))), exposeEvent ? event : undefined);
        }
        continue;
      }
      if (row[0] === "@effect") {
        switch (row[1]) {
          case "once": access?.consume(); break;
          case "preventDefault": nativeEvent().preventDefault(); break;
          case "stopProp": nativeEvent().stopPropagation(); break;
          case "stopImmediateProp": nativeEvent().stopImmediatePropagation(); break;
        }
      } else if (row[0] === "@data") {
        state.wholeData = row[1];
      } else if (row[0] === "@dispatch") {
        if (effects !== undefined && effects.mayApply?.() !== false) {
          effects.apply(state.wholeData === undefined ? undefined : hson_data_from_value(state.wholeData), exposeEvent ? event : undefined);
        }
      } else if (typeof __HSON_LINKED_EVENT_PREDICATE__ === "undefined" || __HSON_LINKED_EVENT_PREDICATE__) {
        if (row.length === 2) { if (!row[1]) return false; continue; }
        const scalar = (lookup: EventLookup): Primitive | undefined => {
          const value = capture(lookup, "data", "when");
          if (value !== undefined && !is_projected_scalar(value)) throw new TypeError("Event condition requires a scalar value.");
          return value;
        };
        if (row.length === 3) {
          const left = scalar(row[1]);
          if (left === undefined || row[2].length === 0) return false;
          const right = scalar(row[2]);
          if (right === undefined || !same_scalar(left, right)) return false;
        } else {
          const [, literal, ...lookup] = row;
          const value = scalar(lookup);
          if (value === undefined || !same_scalar(value, literal)) return false;
        }
      }
      continue;
    }
    if (is_event_alias_row(row)) {
      const [, name, profile, path, optional] = row;
      qualify(profile);
      const read = qualify_native_relationship(profile, path);
      if (read === undefined) throw new TypeError("Unknown native Event relationship.");
      const receiver = read(nativeEvent());
      if (receiver === undefined && !optional) throw new TypeError(`Required native Event alias ${JSON.stringify(name)} is absent.`);
      aliases.set(name, { declaration: row, receiver });
      continue;
    }
    const local = is_event_binding_row(row);
    const field = local ? row[1] : row;
    if (!local && !publishOutgoing) continue;
    if (!local) state.outgoing = true;
    const [name, qualifier] = field;
    let value: OrderedProjectedValue | undefined;
    if (field.length === 2) value = undefined;
    else if (field.length === 3) value = field[2];
    else if (field.length === 4 && field[2] === "@literal") value = field[3];
    else if (field.length === 5 && field[2] === "@project") {
      const [, , , shape, slots] = field;
      value = construct_data({ shape, slots: slots.map(([path, operand]) => ({ path, operand })) },
        lookup => capture(lookup, "data", name));
      charge_projected_capture(value, state.charge ??= native_capture_budget());
    } else {
      const [, , ...lookup] = field;
      value = capture(lookup, qualifier, name);
      if (!local && lookup[0] === "@local" && value !== undefined) charge_projected_capture(value, state.charge ??= native_capture_budget());
    }
    if (local) bindings.set(name, value);
    else if (value !== undefined) entries.push([name, value]);
    if (index === output && access?.current() !== false) effects?.publish(outgoing_event_data(state));
  }
  return access?.current() !== false;
}

function call_native_formdata_operation(method: FormDataOperation, name: string, event: NativeEvent): unknown {
  const getter = native_getter("FormDataEvent", "formData");
  const receiver = getter === undefined ? undefined : Reflect.apply(getter, event, []);
  const operation: unknown = Object.getOwnPropertyDescriptor(globalThis.FormData?.prototype ?? {}, method)?.value;
  const label = `formdata:${method}(${JSON.stringify(name)})`;
  let value: unknown;
  try {
    if (typeof operation !== "function") throw new TypeError("Native FormData method is unavailable.");
    value = Reflect.apply(operation, receiver, [name]);
  } catch (cause) { throw new TypeError(`Event operation ${label} requires native FormDataEvent.formData and FormData.${method}.`, { cause }); }
  return value;
}

function read_native_formdata_operation(method: FormDataOperation, name: string, event: NativeEvent): OrderedProjectedValue {
  const value = call_native_formdata_operation(method, name, event);
  if (method === "has" && typeof value === "boolean") return value;
  if (method === "get" && (value === null || typeof value === "string")) return value;
  if (method === "getAll" && Array.isArray(value) && value.every(entry => typeof entry === "string")) {
    return ordered_projected_array(value);
  }
  throw new TypeError(`Event operation formdata:${method}(${JSON.stringify(name)}) selected an unsupported value (File entries cannot enter HSON Data). Select string fields or use formdata:has to test presence; resource support is not available.`);
}
