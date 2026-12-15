import { is_valid_hson_data_name } from "../core/hson-name.js";
import { is_ordered_projected_object, ordered_projected_array, ordered_projected_object, type OrderedProjectedValue } from "../core/ordered-projected-value.js";
import { hson_data_from_value, type HsonDataValue } from "../api/data/hson-data.js";
import { is_part_parameter_name } from "./part-placeholder.js";
import { is_part_scalar_value } from "./part-scalar.js";

import { is_native_event_family, matches_native_event_origin, native_event_reads, native_getter, native_origin_rule,
  qualify_native_event, read_native_event_value, supports_native_event, type NativeEventFamily, type NativeEventValueKind } from "./native-event-profiles.js";

export const EVENT_ARGUMENT_QUALIFIERS = ["str", "num", "bool", "arr", "data"] as const;
export type EventArgumentQualifier = typeof EVENT_ARGUMENT_QUALIFIERS[number];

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

export function is_event_argument_value(qualifier: EventArgumentQualifier, value: OrderedProjectedValue): boolean {
  return qualifier === "data" || (qualifier === "arr" ? Array.isArray(value)
    : qualifier === "bool" ? typeof value === "boolean" : is_part_scalar_value(qualifier, value));
}

export function native_event_paths(family: NativeEventFamily): ReadonlyMap<string, NativeEventValueKind> {
  return new Map([...native_event_reads(family)].map(([path, [kind]]) => [path, kind]));
}

type NativeScalarLookup =
  | readonly [family: NativeEventFamily, first: string]
  | readonly [family: NativeEventFamily, first: string, second: string]
  | readonly [family: NativeEventFamily, first: string, second: string, third: string];
type NativeEventLookup = NativeScalarLookup | FormDataOperationLookup;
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

export function native_event_scalar_qualifier(kind: NativeEventValueKind): "num" | "str" | "bool" | "arr" | undefined {
  switch (kind) {
    case "number": return "num";
    case "string": return "str";
    case "boolean": return "bool";
    case "array": return "arr";
  }
}

export type DeferredEventArgument =
  // The leading one-member row keeps occurrence qualification with literal-only plans.
  | readonly [profile: NativeEventFamily]
  | readonly [name: string, qualifier: EventArgumentQualifier]
  | readonly [name: string, qualifier: EventArgumentQualifier, capture: OrderedProjectedValue]
  | readonly [name: string, qualifier: EventArgumentQualifier, ...lookup: NativeEventLookup];

export function event_argument_origin(plan: readonly DeferredEventArgument[] | undefined):
  ((event: Event) => boolean) | undefined {
  const header = plan?.[0];
  if (header?.length !== 1) return undefined;
  const [family] = header;
  return event => matches_native_event_origin(family, event);
}

export function encode_event_argument_plan(plan: readonly DeferredEventArgument[]): OrderedProjectedValue {
  return ordered_projected_array(plan.map(field => ordered_projected_array(field)));
}

/** Validate the portable plan before publication or listener materialization. */
export function read_event_argument_plan(event: unknown, value: OrderedProjectedValue): readonly DeferredEventArgument[] {
  if (typeof event !== "string" || !Array.isArray(value)) {
    throw new TypeError("A canonical event argument plan requires an array and a supported native Event listener.");
  }
  const names = new Set<string>();
  const fields: DeferredEventArgument[] = [];
  let planFamily: NativeEventFamily | undefined;
  for (const field of value) {
    if (fields.length === 0 && Array.isArray(field) && field.length === 1
      && is_native_event_family(field[0]) && supports_native_event(field[0], event) && native_origin_rule(field[0])) {
      planFamily = field[0];
      fields.push([planFamily]);
      continue;
    }
    if (!Array.isArray(field)) throw new TypeError("Invalid canonical event argument plan field.");
    const [name, qualifier, operand, ...path]: readonly OrderedProjectedValue[] = field;
    if (!is_valid_hson_data_name(name) || !is_part_parameter_name(name) || names.has(name)
      || qualifier !== "str" && qualifier !== "num" && qualifier !== "bool" && qualifier !== "arr" && qualifier !== "data") {
      throw new TypeError("Invalid or duplicate canonical event argument plan name or type.");
    }
    names.add(name);
    if (field.length === 2) fields.push([name, qualifier]);
    else if (field.length === 3 && operand !== undefined && is_event_argument_value(qualifier, operand)) {
      fields.push([name, qualifier, operand]);
    } else {
      if (!is_native_event_family(operand) || !supports_native_event(operand, event) || native_origin_rule(operand) && fields[0]?.length !== 1
        || planFamily !== undefined && planFamily !== operand) {
        throw new TypeError(`Invalid canonical event argument plan operand for ${JSON.stringify(name)}. Use one supported extraction profile for the native Event listener.`);
      }
      const operation = operand === "formdata" && path.length === 4 && path[0] === "formData"
        ? formdata_operation(path[1], path[2]) : undefined;
      const native = operation === undefined ? read_native_event_lookup(operand, path)
        : operation.lookup[4] === path[3] ? operation : undefined;
      if (native === undefined || qualifier !== "data" && qualifier !== native_event_scalar_qualifier(native.valueKind)) {
        throw new TypeError(`Invalid canonical event argument plan operand for ${JSON.stringify(name)}.`);
      }
      fields.push([name, qualifier, ...native.lookup]);
      planFamily = operand;
    }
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

/** Extract during dispatch. Native accessors check interface brands and ignore own lookalikes. */
export function extract_event_arguments(plan: readonly DeferredEventArgument[], event: Event): HsonDataValue | undefined {
  const first = plan[0];
  const family = first?.length === 1 ? first[0] : plan.find(field => field.length >= 4)?.[2];
  if (!is_native_event_family(family)) throw new TypeError("Event argument lookups require a deferred native lookup.");
  qualify_native_event(family, event);
  if (first?.length === 1 && plan.length === 1) return undefined;
  const entries: Array<readonly [string, OrderedProjectedValue]> = [];
  for (const field of plan) {
    if (field.length <= 2) continue;
    if (field.length === 3) { entries.push([field[0], field[2]]); continue; }
    const value = field.length === 7 ? read_native_formdata_operation(field[4], field[5], event)
      : read_native_event_value(family, field.slice(3).join("."), event);
    entries.push([field[0], value]);
  }
  return hson_data_from_value(ordered_projected_object(entries));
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
