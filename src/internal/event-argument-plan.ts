import { ordered_projected_value_at } from "../core/ordered-projected-value-mutation.js";
import { capture_modifier_state, capture_structured_native_value, capture_transfer_text, charge_projected_capture, is_native_event_path_part, native_capture_budget,
  qualify_structured_native_path, structured_native_event_paths, type NativeEventPath } from "./native-event-structured.js";
import { is_valid_hson_data_name } from "../core/hson-name.js";
import { is_ordered_projected_object, ordered_projected_array, ordered_projected_object, type OrderedProjectedValue } from "../core/ordered-projected-value.js";
import { hson_data_from_value, type HsonDataValue } from "../api/data/hson-data.js";
import { is_part_parameter_name } from "./part-placeholder.js";
import { DECLARATIVE_DATA_QUALIFIERS, declarative_data_qualifier, is_declarative_data_value, type DeclarativeDataQualifier } from "./declarative-data-qualifier.js";

import { is_native_event_family, matches_native_event_origin, native_event_reads, native_getter, native_origin_rule,
  qualify_native_event, read_native_event_value, supports_native_event, type NativeEventFamily, type NativeEventValueKind } from "./native-event-profiles.js";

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
type BoundedEventOperation = readonly [family: NativeEventFamily, "call", method: "getModifierState" | "getData", argument: string];
type NativeEventLookup = NativeScalarLookup | FormDataOperationLookup | StructuredEventLookup | BoundedEventOperation;
const modifier_families = new Set(["key", "mouse", "pointer", "click", "context", "wheel", "drag"]);

export function native_event_operation(family: unknown, method: unknown, argument: unknown, event?: string): NativeEventOperand | undefined {
  if (!is_native_event_family(family) || typeof argument !== "string") return undefined;
  if (family === "formdata") return formdata_operation(method, argument);
  if (argument.length > 256) return undefined;
  if (method === "getModifierState" && modifier_families.has(family)) {
    return { lookup: [family, "call", method, argument], valueKind: "boolean" };
  }
  if (method === "getData" && (family === "drag" || family === "clipboard")
    && (event === undefined || (family === "drag" ? event === "dragstart" || event === "drop" : event === "paste"))
    && /^[a-z0-9][a-z0-9!#$&^_.+-]*\/[a-z0-9][a-z0-9!#$&^_.+-]*$/.test(argument)) {
    return { lookup: [family, "call", method, argument], valueKind: "string" };
  }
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
export type EventArgumentField =
  | readonly [name: string, qualifier: EventArgumentQualifier]
  | readonly [name: string, qualifier: EventArgumentQualifier, capture: OrderedProjectedValue]
  | readonly [name: string, qualifier: EventArgumentQualifier, ...lookup: NativeEventLookup | EventLocalLookup];
export type DeferredEventArgument =
  | readonly [profile: NativeEventFamily]
  | readonly [binding: "@bind", field: EventArgumentField]
  | EventArgumentField;

function is_event_binding_row(field: DeferredEventArgument): field is readonly ["@bind", EventArgumentField] {
  return field.length === 2 && field[0] === "@bind" && Array.isArray(field[1]);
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
  ((event: Event) => boolean) | undefined {
  const header = plan?.[0];
  if (header?.length !== 1) return undefined;
  const [family] = header;
  return event => matches_native_event_origin(family, event);
}

export function encode_event_argument_plan(plan: readonly DeferredEventArgument[]): OrderedProjectedValue {
  return ordered_projected_array(plan.map(field => is_event_binding_row(field)
    ? ordered_projected_array(["@bind", ordered_projected_array(field[1])]) : ordered_projected_array(field)));
}

/** Validate the portable plan before publication or listener materialization. */
export function read_event_argument_plan(event: unknown, value: OrderedProjectedValue): readonly DeferredEventArgument[] {
  if (typeof event !== "string" || !Array.isArray(value)) {
    throw new TypeError("A canonical event argument plan requires an array and a supported native Event listener.");
  }
  const names = new Set<string>(), bindings = new Map<string, EventArgumentQualifier>();
  const fields: DeferredEventArgument[] = [];
  let planFamily: NativeEventFamily | undefined;
  for (const entry of value) {
    const binding = Array.isArray(entry) && entry.length === 2 && entry[0] === "@bind";
    const field = binding ? entry[1] : entry;
    if (!binding && fields.length === 0 && Array.isArray(field) && field.length === 1
      && is_native_event_family(field[0]) && supports_native_event(field[0], event) && native_origin_rule(field[0])) {
      planFamily = field[0];
      fields.push([planFamily]);
      continue;
    }
    if (!Array.isArray(field)) throw new TypeError("Invalid canonical event argument plan field.");
    const [name, type, operand, ...path]: readonly OrderedProjectedValue[] = field;
    const qualifier = declarative_data_qualifier(type);
    const scope = binding ? bindings : names;
    const localQualifier = typeof path[0] === "string" ? bindings.get(path[0]) : undefined;
    const append = (read: EventArgumentField): void => { fields.push(binding ? ["@bind", read] : read); };
    if (!is_valid_hson_data_name(name) || !is_part_parameter_name(name) || scope.has(name)
      || qualifier === undefined) {
      throw new TypeError("Invalid or duplicate canonical event argument plan name or type.");
    }
    if (!binding && field.length === 2) append([name, qualifier]);
    else if (!binding && field.length === 3 && operand !== undefined && is_event_argument_value(qualifier, operand)) {
      append([name, qualifier, operand]);
    } else if (operand === "@local" && path.length === 3 && typeof path[0] === "string" && localQualifier !== undefined
      && Array.isArray(path[1]) && path[1].length <= 24 && path[1].every(is_native_event_path_part) && typeof path[2] === "boolean"
      && event_local_path_possible(localQualifier, qualifier, path[1])) {
      append([name, qualifier, ...event_local_lookup(path[0], path[1], path[2])]);
    } else {
      if (!is_native_event_family(operand) || !supports_native_event(operand, event) || native_origin_rule(operand) && fields[0]?.length !== 1
        || planFamily !== undefined && planFamily !== operand) {
        throw new TypeError(`Invalid canonical event argument plan operand for ${JSON.stringify(name)}. Use one supported extraction profile for the native Event listener.`);
      }
      let native: NativeEventOperand | undefined;
      if (path[0] === "read" && path.length === 3 && Array.isArray(path[1]) && typeof path[2] === "boolean") {
        native = read_event_path(operand, path[1], path[2]);
        if (native?.lookup[1] !== "read") native = undefined; // Keep one canonical encoding per read.
      } else if (path[0] === "call" && path.length === 3) {
        native = native_event_operation(operand, path[1], path[2], event);
        if (native?.lookup[1] !== "call") native = undefined;
      } else if (operand === "formdata" && path.length === 4 && path[0] === "formData") {
        const operation = formdata_operation(path[1], path[2]);
        if (operation?.lookup[4] === path[3]) native = operation;
      } else native = read_native_event_lookup(operand, path);
      if (native === undefined || !event_native_accepts_qualifier(qualifier, native.valueKind)) {
        throw new TypeError(`Invalid canonical event argument plan operand for ${JSON.stringify(name)}.`);
      }
      append([name, qualifier, ...native.lookup]);
      planFamily = operand;
    }
    if (binding) bindings.set(name, qualifier);
    else names.add(name);
  }
  if (planFamily === undefined) throw new TypeError("A canonical event argument plan requires a deferred native lookup.");
  return fields;
}

export function validate_descriptor_event_plan(value: OrderedProjectedValue): void {
  if (!is_ordered_projected_object(value)) throw new TypeError("Canonical interaction descriptor is malformed.");
  const plan = value.entries.find(([name]) => name === "eventArgs")?.[1];
  if (plan === undefined) return;
  if (value.entries.some(([name]) => name === "args" || name === "payload")) {
    throw new TypeError("A canonical event argument plan cannot accompany resolved args or payload.");
  }
  const listener = value.entries.find(([name]) => name === "listener")?.[1];
  const event = is_ordered_projected_object(listener) ? listener.entries.find(([name]) => name === "event")?.[1] : undefined;
  read_event_argument_plan(event, plan);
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
export function extract_event_arguments(plan: readonly DeferredEventArgument[], event: Event): HsonDataValue | undefined {
  const first = plan[0];
  let family = first?.length === 1 ? first[0] : undefined;
  const bindings = new Map<string, OrderedProjectedValue | undefined>();
  const entries: Array<readonly [string, OrderedProjectedValue]> = [];
  let outgoing = false;
  let charge: ReturnType<typeof native_capture_budget> | undefined;
  if (family !== undefined) qualify_native_event(family, event);
  for (const row of plan) {
    if (row.length === 1) continue;
    const local = is_event_binding_row(row);
    const field = local ? row[1] : row;
    if (!local) outgoing = true;
    const append = (value: OrderedProjectedValue | undefined): void => {
      if (local) bindings.set(field[0], value);
      else if (value !== undefined) entries.push([field[0], value]);
    };
    if (field.length === 2) { append(undefined); continue; }
    if (field.length === 3) { append(field[2]); continue; }
    if (field[2] === "@local") {
      const value = read_event_local_value(bindings.get(field[3]), field[4], field[5], field[1]);
      if (!local && value !== undefined) charge_projected_capture(value, charge ??= native_capture_budget());
      append(value);
      continue;
    }
    if (family === undefined) {
      family = field[2];
      qualify_native_event(family, event);
    }
    let value: OrderedProjectedValue | undefined;
    if (field[3] === "read" && Array.isArray(field[4]) && typeof field[5] === "boolean") {
      const path = field[4] as NativeEventPath;
      if (read_native_event_lookup(family, path) !== undefined) {
        value = read_native_event_value(family, path.join("."), event, field[5]);
      } else {
        const structured = qualify_structured_native_path(family, path);
        if (structured === undefined) throw new TypeError("Unknown structured native Event lookup.");
        value = capture_structured_native_value(structured, event, charge ??= native_capture_budget());
      }
      if (value === undefined && field[5]) { append(undefined); continue; }
      if (value === undefined) throw new TypeError(`Required native Event argument ${JSON.stringify(field[0])} is absent.`);
      if (!is_event_argument_value(field[1], value)) throw new TypeError(`Native Event argument ${JSON.stringify(field[0])} requires ${field[1]}.`);
    } else if (field[3] === "call" && typeof field[5] === "string") {
      value = field[4] === "getModifierState" ? capture_modifier_state(family, field[5], event)
        : family === "drag" || family === "clipboard" ? capture_transfer_text(family, field[5], event, charge ??= native_capture_budget()) : undefined;
      if (value === undefined) throw new TypeError(`Required native Event operation ${JSON.stringify(field[4])} selected an unavailable value.`);
    } else if (field.length === 7) value = read_native_formdata_operation(field[4], field[5], event);
    else value = read_native_event_value(family, field.slice(3).join("."), event);
    if (value === undefined) throw new TypeError("Required native Event value is absent.");
    append(value);
  }
  return outgoing ? hson_data_from_value(ordered_projected_object(entries)) : undefined;
}

function read_native_formdata_operation(method: FormDataOperation, name: string, event: Event): OrderedProjectedValue {
  const getter = native_getter("FormDataEvent", "formData");
  const receiver = getter === undefined ? undefined : Reflect.apply(getter, event, []);
  const operation: unknown = Object.getOwnPropertyDescriptor(globalThis.FormData?.prototype ?? {}, method)?.value;
  const label = `formdata:${method}(${JSON.stringify(name)})`;
  let value: unknown;
  try {
    if (typeof operation !== "function") throw new TypeError("Native FormData method is unavailable.");
    value = Reflect.apply(operation, receiver, [name]);
  } catch (cause) { throw new TypeError(`Event operation ${label} requires native FormDataEvent.formData and FormData.${method}.`, { cause }); }
  if (method === "has" && typeof value === "boolean") return value;
  if (method === "get" && (value === null || typeof value === "string")) return value;
  if (method === "getAll" && Array.isArray(value) && value.every(entry => typeof entry === "string")) {
    return ordered_projected_array(value);
  }
  throw new TypeError(`Event operation ${label} selected an unsupported value (File entries cannot enter HSON Data). Select string fields or use formdata:has to test presence; resource support is not available.`);
}
