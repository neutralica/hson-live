import { hson_data_value, is_hson_data_value } from "../api/data/hson-data-state.js";
import { ordered_projected_value_at } from "../core/ordered-projected-value-mutation.js";
import { is_valid_hson_data_name } from "../core/hson-name.js";
import { is_ordered_projected_object, ordered_projected_array, type OrderedProjectedValue } from "../core/ordered-projected-value.js";
import { admit_projected_value } from "../core/projected-value-admission.js";
import { is_native_event_scalar, native_getter, type NativeEventFamily, type NativeEventValueKind } from "./native-event-profiles.js";

export type NativeEventPath = readonly (string | number)[];
export const is_native_event_path_part = (value: unknown): value is string | number =>
  is_valid_hson_data_name(value) || typeof value === "number" && Number.isSafeInteger(value) && value >= 0 && !Object.is(value, -0);

const MAX_CAPTURE_UNITS = 64 * 1024;
export function native_capture_budget() {
  let remaining = MAX_CAPTURE_UNITS;
  return (units: number): void => {
    if ((remaining -= units) < 0) throw new RangeError("Native Event Data capture exceeds its work limit.");
  };
}
/** Account for each outgoing use even when immutable captures share storage. */
export function charge_projected_capture(value: OrderedProjectedValue, charge: (units: number) => void): void {
  charge(typeof value === "string" ? value.length * 6 + 1 : 1);
  if (Array.isArray(value)) {
    for (const item of value) charge_projected_capture(item, charge);
  } else if (is_ordered_projected_object(value)) {
    for (const [name, item] of value.entries) {
      charge(name.length * 6 + 1);
      charge_projected_capture(item, charge);
    }
  }
}
const MAX_COLLECTION_ITEMS = 1024;
const MAX_PATH_PARTS = 24;

type Getter = readonly [interfaceName: string, property: string, nullable?: true];
type Index =
  | readonly [interfaceName: string, length: string, method?: string]
  | "array";
type Read = Readonly<{
  kind: NativeEventValueKind;
  start: readonly Getter[];
  method?: readonly [interfaceName: string, method: string, nullable?: true];
  index?: Index;
  finish?: Getter;
  after?: Getter;
}>;
type ReadPlan = Readonly<{ kind: NativeEventValueKind; read: (event: Event) => unknown; dataPath?: NativeEventPath }>;
let structuredReads: ReadonlyMap<NativeEventFamily, ReadonlyMap<string, Read>> | undefined;

/** Initialize platform routes only when a structured descriptor or author needs them. */
function structured_reads(): ReadonlyMap<NativeEventFamily, ReadonlyMap<string, Read>> {
  if (structuredReads !== undefined) return structuredReads;
  const maps = new Map<NativeEventFamily, Map<string, Read>>();
  function define(families: readonly NativeEventFamily[], name: string, read: Read) {
    for (const family of families) {
      const map = maps.get(family) ?? new Map<string, Read>();
      map.set(name, read);
      maps.set(family, map);
    }
  }

  for (const list of ["touches", "targetTouches", "changedTouches"]) {
    const start: Getter[] = [["TouchEvent", list]];
    const index: Index = ["TouchList", "length", "item"];
    for (const member of "identifier screenX screenY clientX clientY pageX pageY radiusX radiusY rotationAngle force".split(" ")) {
      define(["touch"], `${list}.#.${member}`, { kind: "number", start, index, finish: ["Touch", member] });
    }
    for (const member of ["id", "tagName"]) define(["touch"], `${list}.#.target.${member}`,
      { kind: "string", start, index, finish: ["Touch", "target"] });
  }

  const selectOptions: Getter[] = [["Event", "target"], ["HTMLSelectElement", "selectedOptions"]];
  for (const member of ["value", "label", "text", "selected", "disabled", "index"]) {
    const kind = member === "index" ? "number" : member === "selected" || member === "disabled" ? "boolean" : "string";
    define(["input", "before-input", "change"], `target.selectedOptions.#.${member}`,
      { kind, start: selectOptions, index: ["HTMLCollection", "length", "item"], finish: ["HTMLOptionElement", member] });
  }
  define(["storage"], "storageArea.length", {
    kind: "number", start: [["StorageEvent", "storageArea", true]], finish: ["Storage", "length"],
  });

  const forms = ["submit", "reset", "formdata"] as const;
  const elements: Getter[] = [["Event", "target"], ["HTMLFormElement", "elements"]];
  for (const member of ["id", "tagName"]) define(forms, `target.elements.#.${member}`, {
    kind: "string", start: elements, index: ["HTMLCollection", "length", "item"], finish: ["Element", member],
  });
  define(forms, "target.elements.length", { kind: "number", start: elements, finish: ["HTMLCollection", "length"] });

  const inputFamilies = ["input", "before-input"] as const;
  for (const [name, kind] of [["startOffset", "number"], ["endOffset", "number"], ["collapsed", "boolean"]] as const) {
    define(inputFamilies, `targetRanges.#.${name}`, {
      kind, start: [], method: ["InputEvent", "getTargetRanges"], index: "array", finish: ["AbstractRange", name],
    });
  }
  for (const list of ["buffered", "played", "seekable"]) for (const method of ["start", "end"]) {
    define(["media", "media-video", "media-encrypted", "media-pip"], `target.${list}.#.${method}`, {
      kind: "number", start: [["Event", "target"], ["HTMLMediaElement", list]], index: ["TimeRanges", "length", method],
    });
  }
  for (const [family, interfaceName, property] of [
    ["drag", "DragEvent", "dataTransfer"], ["clipboard", "ClipboardEvent", "clipboardData"], ["input", "InputEvent", "dataTransfer"],
    ["before-input", "InputEvent", "dataTransfer"],
  ] as const) {
    const start: Getter[] = [[interfaceName, property, true], ["DataTransfer", "types"]];
    define([family], `${property}.types`, { kind: "array", start });
    define([family], `${property}.types.#`, { kind: "string", start, index: "array" });
    const items: Getter[] = [[interfaceName, property, true], ["DataTransfer", "items"]];
    define([family], `${property}.items.length`, { kind: "number", start: items, finish: ["DataTransferItemList", "length"] });
    for (const member of ["kind", "type"]) define([family], `${property}.items.#.${member}`, {
      kind: "string", start: items, index: ["DataTransferItemList", "length"], finish: ["DataTransferItem", member],
    });
    const files: Getter[] = [[interfaceName, property, true], ["DataTransfer", "files"]];
    define([family], `${property}.files.length`, { kind: "number", start: files, finish: ["FileList", "length"] });
    for (const [interfaceName, member, kind] of [["File", "name", "string"], ["File", "lastModified", "number"],
      ["Blob", "size", "number"], ["Blob", "type", "string"]] as const) {
      define([family], `${property}.files.#.${member}`, { kind, start: files, index: ["FileList", "length", "item"], finish: [interfaceName, member] });
    }
  }
  for (const [path, method] of [["coalescedEvents", "getCoalescedEvents"], ["predictedEvents", "getPredictedEvents"]]) {
    for (const member of ["clientX", "clientY", "pressure", "timeStamp"]) define(["pointer"], `${path}.#.${member}`, {
      kind: "number", start: [], method: ["PointerEvent", method!], index: "array",
      finish: [member === "timeStamp" ? "Event" : member === "pressure" ? "PointerEvent" : "MouseEvent", member],
    });
  }
  const mediaFamilies = ["media", "media-video", "media-encrypted", "media-pip"] as const;
  const mediaError: Getter[] = [["Event", "target"], ["HTMLMediaElement", "error", true]];
  define(mediaFamilies, "target.error.code", { kind: "number", start: mediaError, finish: ["MediaError", "code"] });
  define(mediaFamilies, "target.error.message", { kind: "string", start: mediaError, finish: ["MediaError", "message"] });
  const textTracks: Getter[] = [["Event", "target"], ["HTMLMediaElement", "textTracks"]];
  for (const member of ["id", "kind", "label", "language", "mode"]) define(mediaFamilies, `target.textTracks.#.${member}`, {
    kind: "string", start: textTracks, index: ["TextTrackList", "length"], finish: ["TextTrack", member],
  });
  define(mediaFamilies, "target.textTracks.length", { kind: "number", start: textTracks, finish: ["TextTrackList", "length"] });

  const selection: Pick<Read, "start" | "method"> = { start: [["Event", "target"]], method: ["Document", "getSelection", true] };
  for (const [name, kind] of [
    ["anchorOffset", "number"], ["focusOffset", "number"], ["rangeCount", "number"], ["isCollapsed", "boolean"],
    ["type", "string"], ["direction", "string"],
  ] as const) define(["selection-document"], `target.selection.${name}`, { ...selection, kind, finish: ["Selection", name] });
  for (const [name, kind] of [["startOffset", "number"], ["endOffset", "number"], ["collapsed", "boolean"]] as const) {
    define(["selection-document"], `target.selection.ranges.#.${name}`, {
      ...selection, kind, index: ["Selection", "rangeCount", "getRangeAt"], finish: ["AbstractRange", name],
    });
  }
  for (const relation of ["anchorNode", "focusNode"]) {
    for (const [member, kind] of [["nodeName", "string"], ["nodeType", "number"]] as const) {
      define(["selection-document"], `target.selection.${relation}.${member}`, {
        ...selection, kind, finish: ["Selection", relation, true], after: ["Node", member],
      });
    }
  }
  for (const [name, kind] of [["pressed", "boolean"], ["touched", "boolean"], ["value", "number"]] as const) {
    define(["gamepad"], `gamepad.buttons.#.${name}`, { kind, start: [["GamepadEvent", "gamepad"], ["Gamepad", "buttons"]],
      index: "array", finish: ["GamepadButton", name] });
  }
  define(["gamepad"], "gamepad.axes.#", { kind: "number", start: [["GamepadEvent", "gamepad"], ["Gamepad", "axes"]], index: "array" });

  return structuredReads = maps;
}

const composedMembers: ReadonlyMap<string, Getter> = new Map([
  ["nodeName", ["Node", "nodeName"]],
  ["nodeType", ["Node", "nodeType"]],
  ["id", ["Element", "id"]],
  ["tagName", ["Element", "tagName"]],
]);

const dataMembers = {
  custom: ["CustomEvent", "detail"],
  history: ["PopStateEvent", "state"],
  message: ["MessageEvent", "data"],
  rejection: ["PromiseRejectionEvent", "reason"],
  "page-error": ["ErrorEvent", "error"],
} as const satisfies Partial<Record<NativeEventFamily, Getter>>;

function native_data_member(family: NativeEventFamily): Getter | undefined {
  return Object.hasOwn(dataMembers, family) ? Reflect.get(dataMembers, family) : undefined;
}

export function structured_native_event_paths(family: NativeEventFamily): ReadonlyMap<string, NativeEventValueKind> {
  const paths = new Map<string, NativeEventValueKind>([...(structured_reads().get(family) ?? [])].map(([path, value]) => [path.replace(".#", ".0"), value.kind]));
  for (const [name] of composedMembers) paths.set(`composedPath.0.${name}`, name === "nodeType" ? "number" : "string");
  const data = native_data_member(family);
  if (data !== undefined) paths.set(data[1], "data");
  return paths;
}

function getter([interfaceName, property]: Getter, receiver: unknown): unknown {
  const read = native_getter(interfaceName, property);
  if (read === undefined) throw new TypeError(`Native ${interfaceName}.${property} is unavailable.`);
  return Reflect.apply(read, receiver, []);
}

function method(interfaceName: string, name: string, receiver: unknown, args: readonly unknown[]): unknown {
  const ctor: unknown = Reflect.get(globalThis, interfaceName);
  const operation = typeof ctor === "function" ? Object.getOwnPropertyDescriptor(ctor.prototype, name)?.value : undefined;
  if (typeof operation !== "function") throw new TypeError(`Native ${interfaceName}.${name} is unavailable.`);
  return Reflect.apply(operation, receiver, args);
}

function selectedIndex(value: unknown, index: number, source: Index): unknown {
  if (source === "array") {
    if (!Array.isArray(value)) throw new TypeError("Native Event lookup requires an indexed platform array.");
    if (value.length > MAX_COLLECTION_ITEMS) throw new RangeError("Native Event collection exceeds the capture limit.");
    return index < value.length ? value[index] : undefined;
  }
  const [type, length, operation] = source;
  const size = getter([type, length], value);
  if (typeof size !== "number" || !Number.isSafeInteger(size) || size < 0) throw new TypeError(`Invalid native ${type} length.`);
  if (index >= size) return undefined;
  if (operation !== undefined) return method(type, operation, value, [index]);
  if (typeof value !== "object" || value === null) throw new TypeError(`Invalid native ${type} receiver.`);
  const item = Object.getOwnPropertyDescriptor(value, index);
  if (item === undefined) return undefined;
  if (!Object.hasOwn(item, "value")) throw new TypeError(`Invalid native ${type} indexed property.`);
  return item.value;
}

function rawDataTraversal(value: unknown, path: NativeEventPath): unknown {
  for (const part of path) {
    if (value === undefined) return value;
    if (typeof part === "number" ? !Array.isArray(value)
      : typeof value !== "object" || value === null || Array.isArray(value)
        || ![Object.prototype, null].includes(Object.getPrototypeOf(value))) {
      throw new TypeError("Native Data lookup encountered an incompatible container.");
    }
    if (typeof part === "number" && (!Array.isArray(value) || Object.getPrototypeOf(value) !== Array.prototype)) {
      throw new TypeError("Native Data lookup requires a plain array.");
    }
    if (typeof part === "number") {
      const length: unknown = Object.getOwnPropertyDescriptor(value, "length")?.value;
      if (typeof length !== "number" || !Number.isInteger(length) || length < 0 || length > 0xffffffff) {
        throw new TypeError("Native Data has an invalid array length.");
      }
      if (part >= length) return undefined;
    }
    const field = Object.getOwnPropertyDescriptor(value, part);
    if (field === undefined) return undefined;
    if (!field.enumerable || !Object.hasOwn(field, "value")) throw new TypeError("Native Data lookup requires an enumerable own data property.");
    value = field.value;
    if (value === undefined) throw new TypeError("Native Data has a present undefined field.");
  }
  return value;
}

/** A fixed read can select a native relationship. Arbitrary keys are limited to admitted data carriers. */
export function qualify_structured_native_path(family: NativeEventFamily, path: NativeEventPath): ReadPlan | undefined {
  if (path.length > MAX_PATH_PARTS) return undefined;
  const data = native_data_member(family);
  if (data !== undefined && data[1] === path[0]) {
    return { kind: "data", dataPath: path.slice(1), read: event => getter(data, event) };
  }
  const [relationship, position, member] = path;
  if (relationship === "composedPath" && path.length === 3 && typeof position === "number" && typeof member === "string") {
    const field = composedMembers.get(member);
    if (field === undefined) return undefined;
    return { kind: member === "nodeType" ? "number" : "string", read(event) {
      const item = selectedIndex(method("Event", "composedPath", event, []), position, "array");
      return item === undefined ? undefined : getter(field, item);
    } };
  }
  if (path.some(part => typeof part === "string" && (part.includes(".") || part === "#"))) return undefined;
  const index = path.find(part => typeof part === "number");
  const read = structured_reads().get(family)?.get(path.map(part => typeof part === "number" ? "#" : part).join("."));
  if (read === undefined) return undefined;
  return { kind: read.kind, read(event) {
    let value: unknown = event;
    for (const step of read.start) {
      value = getter(step, value);
      if (value === null && step[2]) return undefined;
    }
    if (read.method !== undefined) {
      value = method(read.method[0], read.method[1], value, []);
      if (read.method[2] && value === null) return undefined;
    }
    if (index !== undefined && read.index !== undefined) {
      value = selectedIndex(value, index, read.index);
      if (value === undefined) return undefined;
    }
    if (read.finish !== undefined) {
      value = getter(read.finish, value);
      if (value === null && read.finish[2]) return undefined;
    }
    if (read.after !== undefined) value = getter(read.after, value);
    if (read.finish?.[0] === "Touch" && read.finish[1] === "target") {
      if (value === null) return undefined;
      return getter(["Element", String(path.at(-1))], value);
    }
    return value;
  } };
}

export function capture_structured_native_value(plan: ReadPlan, event: Event, charge: (units: number) => void): OrderedProjectedValue | undefined {
  let value = plan.read(event);
  if (plan.dataPath !== undefined) {
    if (is_hson_data_value(value)) {
      let selected: OrderedProjectedValue | undefined = hson_data_value(value);
      for (const key of plan.dataPath) {
        if (selected === undefined) return undefined;
        if (typeof key === "number" ? !Array.isArray(selected) : !is_ordered_projected_object(selected)) {
          throw new TypeError("Native Data lookup encountered an incompatible container.");
        }
        selected = ordered_projected_value_at(selected, [key]);
      }
      if (selected !== undefined) charge_projected_capture(selected, charge);
      return selected;
    }
    if (value === undefined) throw new TypeError("Native Data has a present undefined value.");
    value = rawDataTraversal(value, plan.dataPath);
  }
  if (value === undefined) return undefined;
  if (plan.kind === "array") {
    if (!Array.isArray(value) || value.length > MAX_COLLECTION_ITEMS) throw new TypeError("Native Event lookup requires a bounded array.");
    for (const item of value) {
      if (typeof item !== "string") throw new TypeError("Native Event array requires strings.");
      charge(item.length * 6 + 1);
    }
    return ordered_projected_array(value);
  }
  if (plan.kind === "data") return admit_projected_value(value, [], charge);
  if (is_native_event_scalar(plan.kind, value)) {
    charge(typeof value === "string" ? value.length * 6 + 1 : 1);
    return value;
  }
  throw new TypeError(`Native Event lookup requires a ${plan.kind} value.`);
}

/** The sole name-based operation on transfer data follows the native readable phase. */
export function capture_transfer_text(family: "drag" | "clipboard", format: string, event: Event, charge: (units: number) => void): string | undefined {
  const phase = getter(["Event", "type"], event);
  if (family === "drag" ? phase !== "drop" && phase !== "dragstart" : phase !== "paste") {
    throw new TypeError("Native transfer text requires a readable Event phase.");
  }
  const receiver = family === "drag" ? getter(["DragEvent", "dataTransfer"], event) : getter(["ClipboardEvent", "clipboardData"], event);
  if (receiver === null) return undefined;
  const available = getter(["DataTransfer", "types"], receiver);
  if (!Array.isArray(available) || available.length > MAX_COLLECTION_ITEMS) throw new TypeError("Invalid native transfer types.");
  if (!available.includes(format)) return undefined;
  const value = method("DataTransfer", "getData", receiver, [format]);
  if (typeof value !== "string") throw new TypeError("Native transfer text requires a string.");
  charge(value.length * 6 + 1);
  return value;
}

export function capture_modifier_state(family: NativeEventFamily, key: string, event: Event): boolean {
  const type = family === "key" ? "KeyboardEvent" : "MouseEvent";
  const granted = method(type, "getModifierState", event, [key]);
  if (typeof granted !== "boolean") throw new TypeError("Native modifier state must be Boolean.");
  return granted;
}
