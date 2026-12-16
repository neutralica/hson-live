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
  | readonly [name: string, qualifier: EventArgumentQualifier, ...lookup: EventLookup | EventProjectionLookup];
export type EventOccurrenceStep =
  | readonly [kind: "@data", value: OrderedProjectedValue]
  | readonly [kind: "@effect", effect: EventOccurrenceEffect]
  | readonly [kind: "@time", mode: InteractionTiming["kind"], milliseconds: number]
  | readonly [kind: "@when", matches: boolean]
  | readonly [kind: "@when", literal: Primitive, ...lookup: EventLookup];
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

function is_event_binding_row(field: DeferredEventArgument): field is readonly ["@bind", EventArgumentField] {
  return field.length === 2 && field[0] === "@bind" && Array.isArray(field[1]);
}

function is_occurrence_step(row: DeferredEventArgument): row is EventOccurrenceStep {
  return row[0] === "@data" || row[0] === "@effect" || row[0] === "@time" || row[0] === "@when";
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
    || row.length !== 1 && row[0] !== "@effect" && row[0] !== "@time");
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
  return ordered_projected_array(plan.map(field => is_event_binding_row(field)
    ? ordered_projected_array(["@bind", encode(field[1])]) : field.length === 1 || is_event_alias_row(field) || is_occurrence_step(field) ? ordered_projected_array(field) : encode(field)));
}

/** Validate the portable plan before publication or listener materialization. */
export function read_event_argument_plan(event: unknown, value: OrderedProjectedValue, approved?: readonly EventExtractionCapability[]): readonly DeferredEventArgument[] {
  if (typeof event !== "string" || !Array.isArray(value)) {
    throw new TypeError("A canonical event argument plan requires an array and a supported native Event listener.");
  }
  const names = new Set<string>(), bindings = new Map<string, EventArgumentQualifier>();
  const fields: DeferredEventArgument[] = [];
  let planFamily: NativeEventFamily | undefined, ordered = false, timed = false, wholeData = false;
  const effects = new Set<EventOccurrenceEffect>();
  const aliases = new Map<string, EventNativeAlias>();
  const supports = (family: unknown): family is NativeEventFamily =>
    is_native_event_family(family) && supports_native_event(family, event) && (!native_origin_rule(family) || fields[0]?.length === 1)
      && (planFamily === undefined || planFamily === family);

  const readLookup = (name: string, qualifier: EventArgumentQualifier, operand: OrderedProjectedValue | undefined,
    path: readonly OrderedProjectedValue[], scalar = false): EventLookup => {
    if (operand === "@invalid" && path.length === 1 && path[0] === null) { ordered = true; return ["@invalid", null]; }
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
      if (field.length !== 2 || effect === undefined || effects.has(effect) || timed && effect !== "once") {
        throw new TypeError("Invalid canonical Event occurrence effect or effect after timing.");
      }
      effects.add(effect);
      fields.push(["@effect", effect]);
      ordered = true;
      continue;
    }
    if (timed) throw new TypeError("Only selected-dispatch once may follow canonical Event timing.");
    if (!binding && field[0] === "@data") {
      if (field.length !== 2 || field[1] === undefined || wholeData || names.size !== 0) {
        throw new TypeError("A canonical Event can capture one whole Data value or named arguments.");
      }
      wholeData = true;
      fields.push(["@data", field[1]]);
      continue;
    }
    if (!binding && field[0] === "@time") {
      if (field.length !== 3) throw new TypeError("Invalid canonical Event timing step.");
      const timing = read_interaction_timing({ kind: field[1], milliseconds: field[2] });
      fields.push(["@time", timing.kind, timing.milliseconds]);
      timed = ordered = true;
      continue;
    }
    if ((typeof __HSON_LINKED_EVENT_PREDICATE__ === "undefined" || __HSON_LINKED_EVENT_PREDICATE__) && !binding && field[0] === "@when") {
      require_event_extraction("predicate", approved);
      const [, literal, root, ...path]: readonly OrderedProjectedValue[] = field;
      if (!is_projected_scalar(literal)) throw new TypeError("A canonical Event condition requires a scalar literal.");
      if (field.length === 2 && typeof literal === "boolean") fields.push(["@when", literal]);
      else fields.push(["@when", literal, ...readLookup("when", "data", root, path, true)]);
      ordered = true;
      continue;
    }
    if (!binding && field[0] === "@when") require_event_extraction("predicate", approved);
    if (!binding && field[0] === "@native") {
      const [, name, family, path, optional]: readonly OrderedProjectedValue[] = field;
      if (field.length !== 5 || !is_valid_hson_data_name(name) || !is_part_parameter_name(name) || !supports(family) || aliases.has(name) || bindings.has(name)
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
  if (plan !== undefined) read_event_argument_plan(event, plan);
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

/** Extract during dispatch. Native accessors check interface brands and ignore own lookalikes. */
export function extract_event_arguments(plan: readonly DeferredEventArgument[], event: NativeEvent,
  access?: EventOccurrenceAccess): HsonDataValue | undefined | null {
  const header = plan[0];
  const origin = header?.length === 1 ? header[0] : undefined;
  let family: NativeEventFamily | undefined;
  const bindings = new Map<string, OrderedProjectedValue | undefined>();
  const entries: Array<readonly [string, OrderedProjectedValue]> = [];
  let outgoing = false;
  let wholeData: OrderedProjectedValue | undefined;
  let charge: ReturnType<typeof native_capture_budget> | undefined;

  const aliases = new Map<string, Readonly<{ declaration: EventNativeAlias; receiver: unknown }>>();
  const qualify = (next: NativeEventFamily) => {
    if (family !== undefined) return;
    qualify_native_event(next, event);
    family = next;
  };
  const capture = (lookup: EventLookup, qualifier: EventArgumentQualifier, name: string): OrderedProjectedValue | undefined => {
    if (lookup[0] === "@invalid") throw new TypeError("Event-local lookup cannot supply its required qualified value.");
    if (lookup[0] === "@local") return read_event_local_value(bindings.get(lookup[1]), lookup[2], lookup[3], qualifier);
    if (lookup[0] === "@alias") {
      const alias = aliases.get(lookup[1]);
      if (alias === undefined) throw new TypeError("Undeclared native Event alias.");
      const plan = qualify_native_alias_member(alias.declaration[2], alias.declaration[3], lookup[2], lookup[3]);
      if (plan === undefined) throw new TypeError("Unknown qualified native Event alias member.");
      const value = alias.receiver === undefined ? undefined : capture_structured_native_value(plan, alias.receiver, charge ??= native_capture_budget());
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
        value = read_native_event_value(family, path.join("."), event, lookup[3]);
      } else {
        const structured = qualify_structured_native_path(family, path);
        if (structured === undefined) throw new TypeError("Unknown structured native Event lookup.");
        value = capture_structured_native_value(structured, event, charge ??= native_capture_budget());
      }
      if (value === undefined && lookup[3]) return undefined;
      if (value === undefined) throw new TypeError(`Required native Event argument ${JSON.stringify(name)} is absent.`);
      if (!is_event_argument_value(qualifier, value)) throw new TypeError(`Native Event argument ${JSON.stringify(name)} requires ${qualifier}.`);
    } else if (lookup[1] === "call" && typeof lookup[3] === "string") {
      value = lookup[2] === "getModifierState" ? capture_modifier_state(family, lookup[3], event)
        : (family === "drag" || family === "clipboard" || family === "before-input") ? capture_transfer_text(family, lookup[3], event, charge ??= native_capture_budget()) : undefined;
      if (value === undefined) throw new TypeError(`Required native Event operation ${JSON.stringify(lookup[2])} selected an unavailable value.`);
    } else if (lookup.length === 6) {
      const result = qualify_formdata_file_result(lookup[2], lookup[4]);
      if (result === undefined) throw new TypeError("Unknown FormData File result member.");
      value = capture_structured_native_value(result, call_native_formdata_operation(lookup[2], lookup[3], event),
        charge ??= native_capture_budget());
      if (value === undefined && lookup[5]) return undefined;
    } else if (lookup.length === 5) value = read_native_formdata_operation(lookup[2], lookup[3], event);
    else value = read_native_event_value(family, lookup.slice(1).join("."), event);
    if (value === undefined) throw new TypeError("Required native Event value is absent.");
    return value;
  };
  for (const row of plan) {
    if (access?.current() === false) return null;
    if (row.length === 1) continue; // Native origin was checked before the ordered prefix.
    if (is_occurrence_step(row)) {
      if (row[0] === "@time") break;
      if (row[0] === "@effect") {
        switch (row[1]) {
          case "once": access?.consume(); break;
          case "preventDefault": event.preventDefault(); break;
          case "stopProp": event.stopPropagation(); break;
          case "stopImmediateProp": event.stopImmediatePropagation(); break;
        }
      } else if (row[0] === "@data") wholeData = row[1];
      else if (typeof __HSON_LINKED_EVENT_PREDICATE__ === "undefined" || __HSON_LINKED_EVENT_PREDICATE__) {
        if (row.length === 2) { if (!row[1]) return null; continue; }
        const [, literal, ...lookup] = row;
        const value = capture(lookup, "data", "when");
        if (value === undefined) return null;
        if (!is_projected_scalar(value)) throw new TypeError("Event condition requires a scalar value.");
        if (!same_scalar(value, literal)) return null;
      }
      continue;
    }
    if (is_event_alias_row(row)) {
      const [, name, profile, path, optional] = row;
      qualify(profile);
      const read = qualify_native_relationship(profile, path);
      if (read === undefined) throw new TypeError("Unknown native Event relationship.");
      const receiver = read(event);
      if (receiver === undefined && !optional) throw new TypeError(`Required native Event alias ${JSON.stringify(name)} is absent.`);
      aliases.set(name, { declaration: row, receiver });
      continue;
    }
    const local = is_event_binding_row(row);
    const field = local ? row[1] : row;
    if (!local) outgoing = true;
    const [name, qualifier] = field;
    let value: OrderedProjectedValue | undefined;
    if (field.length === 2) value = undefined;
    else if (field.length === 3) value = field[2];
    else if (field.length === 5 && field[2] === "@project") {
      const [, , , shape, slots] = field;
      value = construct_data({ shape, slots: slots.map(([path, operand]) => ({ path, operand })) },
        lookup => capture(lookup, "data", name));
      charge_projected_capture(value, charge ??= native_capture_budget());
    } else {
      const [, , ...lookup] = field;
      value = capture(lookup, qualifier, name);
      if (!local && lookup[0] === "@local" && value !== undefined) charge_projected_capture(value, charge ??= native_capture_budget());
    }
    if (local) bindings.set(name, value);
    else if (value !== undefined) entries.push([name, value]);
  }
  if (access?.current() === false) return null;
  if (origin !== undefined) qualify(origin);
  if (access?.current() === false) return null;
  if (wholeData !== undefined) return hson_data_from_value(wholeData);
  return outgoing ? hson_data_from_value(ordered_projected_object(entries)) : undefined;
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
