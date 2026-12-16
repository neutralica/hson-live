import { is_named_native_getter } from "./native-getter-proof.js";
import { hson_data_value, is_hson_data_value } from "../api/data/hson-data-state.js";
import { ordered_projected_value_at } from "../core/ordered-projected-value-mutation.js";
import { is_valid_hson_data_name } from "../core/hson-name.js";
import { is_ordered_projected_object, ordered_projected_array, type OrderedProjectedValue } from "../core/ordered-projected-value.js";
import { admit_projected_value } from "../core/projected-value-admission.js";
import { is_native_event_scalar, native_getter, native_event_reads, qualify_native_receiver_member, type NativeEvent, type NativeEventFamily, type NativeEventValueKind } from "./native-event-profiles.js";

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

type Getter = readonly [interfaceName: string | readonly string[], property: string, nullable?: true];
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
  finishMethod?: readonly [interfaceName: string, method: string];
  countArray?: true;
  historyEntry?: true;
}>;
type ReadPlan = Readonly<{ kind: NativeEventValueKind; read: (receiver: unknown) => unknown; dataPath?: NativeEventPath }>;
const structuredReads = new Map<NativeEventFamily, ReadonlyMap<string, Read>>();

/** Initialize only the structured paths of the Event family being qualified. */
function structured_reads(family: NativeEventFamily): ReadonlyMap<string, Read> {
  const cached = structuredReads.get(family);
  if (cached !== undefined) return cached;
  const reads = new Map<string, Read>();
  const define = (name: string, read: Read) => { reads.set(name, read); };

  if (family === "touch") for (const list of ["touches", "targetTouches", "changedTouches"]) {
    const start: Getter[] = [["TouchEvent", list]];
    const index: Index = ["TouchList", "length", "item"];
    define(`${list}.length`, { kind: "number", start, finish: ["TouchList", "length"] });
    for (const member of "identifier screenX screenY clientX clientY pageX pageY radiusX radiusY rotationAngle force".split(" ")) {
      define(`${list}.#.${member}`, { kind: "number", start, index, finish: ["Touch", member] });
    }
    for (const member of ["id", "tagName"]) define(`${list}.#.target.${member}`,
      { kind: "string", start, index, finish: ["Touch", "target"] });
  }

  if (family === "input" || family === "before-input" || family === "change") {
    const selectOptions: Getter[] = [["Event", "target"], ["HTMLSelectElement", "selectedOptions"]];
    for (const member of ["value", "label", "text", "selected", "disabled", "index"]) {
      const kind = member === "index" ? "number" : member === "selected" || member === "disabled" ? "boolean" : "string";
      define(`target.selectedOptions.#.${member}`,
        { kind, start: selectOptions, index: ["HTMLCollection", "length", "item"], finish: ["HTMLOptionElement", member] });
    }
  }

  if (family === "storage") define("storageArea.length", {
    kind: "number", start: [["StorageEvent", "storageArea", true]], finish: ["Storage", "length"],
  });

  if (family === "submit" || family === "reset" || family === "formdata") {
    const elements: Getter[] = [["Event", "target"], ["HTMLFormElement", "elements"]];
    for (const member of ["id", "tagName"]) define(`target.elements.#.${member}`, {
      kind: "string", start: elements, index: ["HTMLCollection", "length", "item"], finish: ["Element", member],
    });
    for (const [name, kind, interfaces] of [
      ["name", "string", ["HTMLInputElement", "HTMLSelectElement", "HTMLTextAreaElement", "HTMLButtonElement", "HTMLOutputElement", "HTMLFieldSetElement", "HTMLObjectElement"]],
      ["type", "string", ["HTMLInputElement", "HTMLSelectElement", "HTMLTextAreaElement", "HTMLButtonElement", "HTMLOutputElement", "HTMLFieldSetElement", "HTMLObjectElement"]],
      ["value", "string", ["HTMLInputElement", "HTMLSelectElement", "HTMLTextAreaElement", "HTMLButtonElement", "HTMLOutputElement"]],
      ["checked", "boolean", ["HTMLInputElement"]],
      ["disabled", "boolean", ["HTMLInputElement", "HTMLSelectElement", "HTMLTextAreaElement", "HTMLButtonElement", "HTMLFieldSetElement"]],
    ] as const) define(`target.elements.#.${name}`, {
      kind, start: elements, index: ["HTMLCollection", "length", "item"], finish: [interfaces, name],
    });
    define("target.elements.length", { kind: "number", start: elements, finish: ["HTMLCollection", "length"] });
  }

  if (family === "input" || family === "change" || family === "file-cancel") {
    const inputFiles: Getter[] = [["Event", "target"], ["HTMLInputElement", "files", true]];
    define("target.files.length", { kind: "number", start: inputFiles, finish: ["FileList", "length"] });
    for (const [interfaceName, name, kind] of fileMetadata) define(`target.files.#.${name}`, {
      kind, start: inputFiles, index: ["FileList", "length", "item"], finish: [interfaceName, name],
    });
  }

  if (family === "input" || family === "before-input") {
    define("targetRanges.length", {
      kind: "number", start: [], method: ["InputEvent", "getTargetRanges"], countArray: true,
    });
    for (const [name, kind] of [["startOffset", "number"], ["endOffset", "number"], ["collapsed", "boolean"]] as const) {
      define(`targetRanges.#.${name}`, {
        kind, start: [], method: ["InputEvent", "getTargetRanges"], index: "array", finish: ["AbstractRange", name],
      });
    }
  }

  const media = family === "media" || family === "media-video" || family === "media-encrypted" || family === "media-pip";
  if (media) for (const list of ["buffered", "played", "seekable"]) {
    const start: Getter[] = [["Event", "target"], ["HTMLMediaElement", list]];
    define(`target.${list}.length`, { kind: "number", start, finish: ["TimeRanges", "length"] });
    for (const method of ["start", "end"]) define(`target.${list}.#.${method}`, {
      kind: "number", start, index: ["TimeRanges", "length", method],
    });
  }
  for (const [transferFamily, interfaceName, property] of [
    ["drag", "DragEvent", "dataTransfer"], ["clipboard", "ClipboardEvent", "clipboardData"], ["input", "InputEvent", "dataTransfer"],
    ["before-input", "InputEvent", "dataTransfer"],
  ] as const) {
    if (family !== transferFamily) continue;
    const start: Getter[] = [[interfaceName, property, true], ["DataTransfer", "types"]];
    define(`${property}.types`, { kind: "array", start });
    define(`${property}.types.#`, { kind: "string", start, index: "array" });
    const items: Getter[] = [[interfaceName, property, true], ["DataTransfer", "items"]];
    define(`${property}.items.length`, { kind: "number", start: items, finish: ["DataTransferItemList", "length"] });
    for (const member of ["kind", "type"]) define(`${property}.items.#.${member}`, {
      kind: "string", start: items, index: ["DataTransferItemList", "length"], finish: ["DataTransferItem", member],
    });
    const files: Getter[] = [[interfaceName, property, true], ["DataTransfer", "files"]];
    define(`${property}.files.length`, { kind: "number", start: files, finish: ["FileList", "length"] });
    for (const [interfaceName, member, kind] of fileMetadata) {
      define(`${property}.files.#.${member}`, { kind, start: files, index: ["FileList", "length", "item"], finish: [interfaceName, member] });
    }
  }
  if (family === "pointer") for (const [path, method] of [["coalescedEvents", "getCoalescedEvents"], ["predictedEvents", "getPredictedEvents"]]) {
    define(`${path}.length`, { kind: "number", start: [], method: ["PointerEvent", method!], countArray: true });
    for (const member of ["clientX", "clientY", "pressure", "timeStamp"]) define(`${path}.#.${member}`, {
      kind: "number", start: [], method: ["PointerEvent", method!], index: "array",
      finish: [member === "timeStamp" ? "Event" : member === "pressure" ? "PointerEvent" : "MouseEvent", member],
    });
  }
  if (media) {
    const mediaError: Getter[] = [["Event", "target"], ["HTMLMediaElement", "error", true]];
    define("target.error.code", { kind: "number", start: mediaError, finish: ["MediaError", "code"] });
    define("target.error.message", { kind: "string", start: mediaError, finish: ["MediaError", "message"] });
    const textTracks: Getter[] = [["Event", "target"], ["HTMLMediaElement", "textTracks"]];
    for (const member of ["id", "kind", "label", "language", "mode"]) define(`target.textTracks.#.${member}`, {
      kind: "string", start: textTracks, index: ["TextTrackList", "length"], finish: ["TextTrack", member],
    });
    define("target.textTracks.length", { kind: "number", start: textTracks, finish: ["TextTrackList", "length"] });
  }

  if (family === "selection-document") {
    const selection: Pick<Read, "start" | "method"> = { start: [["Event", "target"]], method: ["Document", "getSelection", true] };
    for (const [name, kind] of [
      ["anchorOffset", "number"], ["focusOffset", "number"], ["rangeCount", "number"], ["isCollapsed", "boolean"],
      ["type", "string"], ["direction", "string"],
    ] as const) define(`target.selection.${name}`, { ...selection, kind, finish: ["Selection", name] });
    for (const [name, kind] of [["startOffset", "number"], ["endOffset", "number"], ["collapsed", "boolean"]] as const) {
      define(`target.selection.ranges.#.${name}`, {
        ...selection, kind, index: ["Selection", "rangeCount", "getRangeAt"], finish: ["AbstractRange", name],
      });
    }
    define("target.selection.text", { ...selection, kind: "string", finishMethod: ["Selection", "toString"] });
    define("target.selection.ranges.#.text", {
      ...selection, kind: "string", index: ["Selection", "rangeCount", "getRangeAt"], finishMethod: ["Range", "toString"],
    });
    for (const relation of ["anchorNode", "focusNode"]) {
      for (const [member, kind] of [["nodeName", "string"], ["nodeType", "number"]] as const) {
        define(`target.selection.${relation}.${member}`, {
          ...selection, kind, finish: ["Selection", relation, true], after: ["Node", member],
        });
      }
    }
  }

  if (family === "gamepad") {
    for (const [name, kind] of [["pressed", "boolean"], ["touched", "boolean"], ["value", "number"]] as const) {
      define(`gamepad.buttons.#.${name}`, { kind, start: [["GamepadEvent", "gamepad"], ["Gamepad", "buttons"]],
        index: "array", finish: ["GamepadButton", name] });
    }
    define("gamepad.axes.#", { kind: "number", start: [["GamepadEvent", "gamepad"], ["Gamepad", "axes"]], index: "array" });
  }

  /* native-placement:start */
  if (family === "cookie-store") {
    for (const member of ["changed", "deleted"]) {
      define(member + ".length", { kind: "number", start: [["CookieChangeEvent", member]], countArray: true });
    }
  }
  if (family === "fonts") {
    const start: Getter[] = [["FontFaceSetLoadEvent", "fontfaces"]];
    define("fontfaces.length", { kind: "number", start, countArray: true });
    for (const member of ["family", "style", "weight", "stretch", "status", "unicodeRange"]) {
      define("fontfaces.#." + member, { kind: "string", start, index: "array", finish: ["FontFace", member] });
    }
  }

  if (family === "text-tracks" || family === "audio-tracks" || family === "video-tracks") {
    const list: Getter[] = [["Event", "currentTarget"]];
    const track: Getter[] = [["TrackEvent", "track", true]];
    const [type, field, fieldKind] = family === "text-tracks" ? ["TextTrack", "mode", "string"] as const
      : family === "audio-tracks" ? ["AudioTrack", "enabled", "boolean"] as const : ["VideoTrack", "selected", "boolean"] as const;
    for (const member of ["id", "kind", "label", "language", field]) {
      const kind = member === field ? fieldKind : "string";
      define("currentTarget.#." + member, { kind, start: list,
        index: [type + "List", "length"], finish: [type, member] });
      define("track." + member, { kind, start: track, finish: [type, member] });
    }
  }

  /* native-placement:end */

  if (family === "page-swap") {
    const activation: Getter[] = [["PageSwapEvent", "activation", true]];
    define("activation.navigationType", { kind: "string", start: activation, finish: ["NavigationActivation", "navigationType"] });
    for (const relationship of ["entry", "from"]) {
      const start: Getter[] = [...activation, ["NavigationActivation", relationship, true]];
      for (const [member, kind] of [["url", "string or null"], ["index", "number"], ["sameDocument", "boolean"]] as const) {
        define("activation." + relationship + "." + member, { kind, start, finish: ["NavigationHistoryEntry", member], historyEntry: true });
      }
    }
  }

  structuredReads.set(family, reads);
  return reads;
}

const fileMetadata = [["File", "name", "string"], ["File", "lastModified", "number"],
    ["Blob", "size", "number"], ["Blob", "type", "string"]] as const;

export function qualify_formdata_file_result(operation: "get" | "getAll", path: NativeEventPath): ReadPlan | undefined {
  const [part, member] = path;
  const index = operation === "getAll" && typeof part === "number" ? part : undefined;
  const fieldName = operation === "get" && path.length === 1 ? part : index !== undefined && path.length === 2 ? member : undefined;
  const field = fileMetadata.find(([, name]) => name === fieldName);
  if (fieldName === undefined || field === undefined) return undefined;
  const [native, property, kind] = field;
  return { kind, read(entry) {
    const value = index === undefined ? entry : selectedIndex(entry, index, "array");
    return value == null ? undefined : getter([native, property], value);
  } };
}

const composedMembers: ReadonlyMap<string, Getter> = new Map([
  ["nodeName", ["Node", "nodeName"]],
  ["nodeType", ["Node", "nodeType"]],
  ["id", ["Element", "id"]],
  ["tagName", ["Element", "tagName"]],
]);

function composed_path_member(member: string | number | undefined): ReadPlan | undefined {
  const field = typeof member === "string" ? composedMembers.get(member) : undefined;
  if (field === undefined) return undefined;
  return { kind: member === "nodeType" ? "number" : "string", read: receiver => getter(field, receiver) };
}

function composed_path_item(event: unknown, index: number): unknown {
  return selectedIndex(method("Event", "composedPath", event, []), index, "array");
}

function target_relationship_reader(family: NativeEventFamily, prefix: NativeEventPath): Getter | undefined {
  const [member] = prefix;
  if (prefix.length !== 1 || (member !== "target" && member !== "currentTarget"
    && member !== "relatedTarget" && member !== "submitter")) return undefined;
  const reader = native_event_reads(family).get(member + ".id")?.[1][0];
  if (reader !== undefined && reader.property === member) return [reader.interfaces, member, true];
}

const dataMembers = {
  custom: ["CustomEvent", "detail"],
  history: ["PopStateEvent", "state"],
  message: ["MessageEvent", "data"],
  "service-worker-message": ["MessageEvent", "data"],
  rejection: ["PromiseRejectionEvent", "reason"],
  "page-error": ["ErrorEvent", "error"],
} as const satisfies Partial<Record<NativeEventFamily, Getter>>;

function native_data_member(family: NativeEventFamily): Getter | undefined {
  return Object.hasOwn(dataMembers, family) ? Reflect.get(dataMembers, family) : undefined;
}

export function structured_native_event_paths(family: NativeEventFamily): ReadonlyMap<string, NativeEventValueKind> {
  const paths = new Map<string, NativeEventValueKind>([...(structured_reads(family))].map(([path, value]) => [path.replace(".#", ".0"), value.kind]));
  for (const [name] of composedMembers) paths.set(`composedPath.0.${name}`, name === "nodeType" ? "number" : "string");
  const data = native_data_member(family);
  if (data !== undefined) paths.set(data[1], "data");
  return paths;
}

function getter([interfaceName, property]: Getter, receiver: unknown): unknown {
  if (typeof interfaceName !== "string") {
    for (const name of interfaceName) {
      const read = native_getter(name, property);
      if (read === undefined) continue;
      try { return Reflect.apply(read, receiver, []); }
      catch { /* Continue through the finite set of platform interfaces. */ }
    }
    throw new TypeError(`Native Event lookup has no qualified receiver for ${property}.`);
  }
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
  if (relationship === "composedPath" && path.length === 3 && typeof position === "number") {
    const plan = composed_path_member(member);
    if (plan === undefined) return undefined;
    return { kind: plan.kind, read(event) {
      const item = composed_path_item(event, position);
      return item === undefined ? undefined : plan.read(item);
    } };
  }
  const fixed = fixed_read(family, path);
  if (fixed === undefined) return undefined;
  return { kind: fixed.kind, read: event => read_finish(fixed, read_receiver(fixed, path, event), path) };
}

function fixed_read(family: NativeEventFamily, path: NativeEventPath): Read | undefined {
  if (path.length > MAX_PATH_PARTS || path.some(part => typeof part === "string" && (part.includes(".") || part === "#"))) return undefined;
  return structured_reads(family).get(path.map(part => typeof part === "number" ? "#" : part).join("."));
}

function read_receiver(read: Read, path: NativeEventPath, receiver: unknown): unknown {
  let value: unknown = receiver;
  for (const step of read.start) {
    value = getter(step, value);
    if (value === null && step[2]) return undefined;
  }
  if (read.method !== undefined) {
    value = method(read.method[0], read.method[1], value, []);
    if (read.method[2] && value === null) return undefined;
  }
  const index = path.find(part => typeof part === "number");
  if (index !== undefined && read.index !== undefined) value = selectedIndex(value, index, read.index);
  return value;
}

// Safari exposes these entry objects through the native PageSwap relationship
// even when it does not expose their constructor. Only that proven route
// (including an occurrence alias made by it) may use the hidden accessor.
function page_swap_entry_member(member: string, entry: unknown): unknown {
  const exposed = native_getter("NavigationHistoryEntry", member);
  if (exposed !== undefined) return Reflect.apply(exposed, entry, []);
  if (entry !== null && typeof entry === "object") {
    const prototype = Object.getPrototypeOf(entry);
    const hidden = prototype === null ? undefined : Object.getOwnPropertyDescriptor(prototype, member)?.get;
    if (is_named_native_getter(member, hidden)) {
      return Reflect.apply(hidden, entry, []);
    }
  }
  throw new TypeError("Native NavigationHistoryEntry." + member + " is unavailable.");
}

function read_finish(read: Read, receiver: unknown, path: NativeEventPath): unknown {
  if (receiver === undefined) return undefined;
  let value: unknown = receiver;
  if (read.finish !== undefined) {
    value = read.historyEntry ? page_swap_entry_member(read.finish[1], value) : getter(read.finish, value);
    if (value === null && read.finish[2]) return undefined;
  }
  if (read.after !== undefined) value = getter(read.after, value);
  if (read.finishMethod !== undefined) value = method(...read.finishMethod, value, []);
  if (read.countArray) {
    if (!Array.isArray(value)) throw new TypeError("Native Event lookup requires an indexed platform array.");
    return value.length;
  }
  if (read.finish?.[0] === "Touch" && read.finish[1] === "target") {
    if (value === null) return undefined;
    return getter(["Element", String(path.at(-1))], value);
  }
  return value;
}

// Each prefix describes a fixed interface established by its existing native
// route. The leaf is an existing, branded getter on that interface.
const aliasRoutes = [
  [["touch"], /^(?:touches|targetTouches|changedTouches)\.#$/, "identifier"],
  [["pointer"], /^(?:coalescedEvents|predictedEvents)\.#$/, "pressure"],
  [["input", "before-input", "change"], /^target\.selectedOptions\.#$/, "index"],
  [["input", "change", "file-cancel"], /^target\.files\.#$/, "name"],
  [["input", "before-input"], /^targetRanges\.#$/, "collapsed"],
  [["submit", "reset", "formdata"], /^target\.elements\.#$/, "tagName"],
  [["selection-document"], /^target\.selection$/, "rangeCount"],
  [["selection-document"], /^target\.selection\.ranges\.#$/, "collapsed"],
  [["media", "media-video", "media-encrypted", "media-pip"], /^target\.(?:buffered|played|seekable)$/, "length"],
  [["media", "media-video", "media-encrypted", "media-pip"], /^target\.textTracks\.#$/, "mode"],
  /* native-placement:start */
  [["fonts"], /^fontfaces\.#$/, "family"],
  [["text-tracks"], /^(?:track|currentTarget\.#)$/, "mode"],
  [["audio-tracks"], /^(?:track|currentTarget\.#)$/, "enabled"],
  [["video-tracks"], /^(?:track|currentTarget\.#)$/, "selected"],
  /* native-placement:end */
  [["page-swap"], /^activation$/, "navigationType"],
  [["page-swap"], /^activation\.(?:from|entry)$/, "sameDocument"],
] as const satisfies readonly (readonly [readonly NativeEventFamily[], RegExp, string])[];

type NativeRelationship = Readonly<{ anchor: Read; brand: Getter }>;

function native_relationship(family: NativeEventFamily, path: NativeEventPath): NativeRelationship | undefined {
  if (path.some(part => typeof part === "string" && (part.includes(".") || part === "#"))) return undefined;
  const key = path.map(part => typeof part === "number" ? "#" : part).join(".");
  for (const [families, pattern, leaf] of aliasRoutes) {
    if (!(families as readonly NativeEventFamily[]).includes(family) || !pattern.test(key)) continue;
    const anchor = fixed_read(family, [...path, leaf]);
    if (anchor?.finish !== undefined) return { anchor, brand: anchor.finish };
  }
}

export function qualify_native_relationship(family: NativeEventFamily, path: NativeEventPath) {
  // Native Event access provides the common EventTarget contract. Specific
  // Node, Element and control interfaces are qualified by member access.
  const target = target_relationship_reader(family, path);
  if (target !== undefined) return (event: NativeEvent): unknown => getter(target, event) ?? undefined;
  const [relationshipName, index] = path;
  if (relationshipName === "composedPath" && path.length === 2 && typeof index === "number") {
    return (event: NativeEvent): unknown => composed_path_item(event, index);
  }
  const relationship = native_relationship(family, path);
  if (relationship === undefined) return undefined;
  return (event: NativeEvent): unknown => {
    const value = read_receiver(relationship.anchor, path, event);
    if (value === undefined || value === null && relationship.anchor.index !== undefined) return undefined;
    read_finish(relationship.anchor, value, path);
    return value;
  };
}

export function qualify_native_alias_member(family: NativeEventFamily, prefix: NativeEventPath, suffix: NativeEventPath,
  optional = false): ReadPlan | undefined {
  if (prefix[0] === "composedPath" && prefix.length === 2 && typeof prefix[1] === "number") {
    return suffix.length === 1 ? composed_path_member(suffix[0]) : undefined;
  }
  const target = target_relationship_reader(family, prefix);
  if (target !== undefined && suffix.length > 0) {
    if (suffix.length === 1 && (suffix[0] === "nodeType" || suffix[0] === "nodeName")) return composed_path_member(suffix[0]);
    const absolute = [...prefix, ...suffix];
    const scalar = suffix.every(part => typeof part === "string" && !part.includes("."))
      ? qualify_native_receiver_member(family, absolute.join("."), optional) : undefined;
    if (scalar !== undefined) return scalar;
    const read = fixed_read(family, absolute);
    if (read?.start[0]?.[0] === "Event" && read.start[0][1] === target[1]) {
      const remaining = { ...read, start: read.start.slice(1) };
      return { kind: read.kind, read: receiver => read_finish(read, read_receiver(remaining, suffix, receiver), absolute) };
    }
    return undefined;
  }
  const relationship = native_relationship(family, prefix);
  if (relationship === undefined || suffix.length === 0) return undefined;
  const absolute = [...prefix, ...suffix];
  const read = fixed_read(family, absolute);
  if (read === undefined) return undefined;
  // The form collection proves Element. Other control fields rely on a
  // concrete interface and remain available through their direct routes.
  if (relationship.brand[0] === "Element" && read.finish?.[0] !== "Element") return undefined;
  const { anchor } = relationship;
  if (anchor.start.length > read.start.length
    || anchor.start.some((step, i) => step[0] !== read.start[i]?.[0] || step[1] !== read.start[i]?.[1])
    || anchor.method !== undefined && (read.method?.[0] !== anchor.method[0] || read.method[1] !== anchor.method[1])
    || anchor.index !== undefined && JSON.stringify(anchor.index) !== JSON.stringify(read.index)) return undefined;
  const remaining = { ...read, start: read.start.slice(anchor.start.length),
    method: anchor.method === undefined ? read.method : undefined, index: anchor.index === undefined ? read.index : undefined };
  return { kind: read.kind, read: receiver => read_finish(read, read_receiver(remaining, suffix, receiver), absolute) };
}

export function native_relationship_paths(family: NativeEventFamily): readonly string[] {
  const index = new Set<string>(["composedPath.0"]);
  for (const name of ["target", "currentTarget", "relatedTarget", "submitter"]) {
    if (target_relationship_reader(family, [name]) !== undefined) index.add(name);
  }
  for (const path of structured_reads(family).keys()) {
    const prefix = path.split(".").slice(0, -1);
    const authored = prefix.map(part => part === "#" ? 0 : part);
    if (native_relationship(family, authored) !== undefined) index.add(authored.join("."));
  }
  return [...index];
}

export function capture_structured_native_value(plan: ReadPlan, event: unknown, charge: (units: number) => void): OrderedProjectedValue | undefined {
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

/** Synchronous text reads are qualified by the dispatch-visible transfer phase. */
export function capture_transfer_text(family: "drag" | "clipboard" | "before-input", format: string,
  event: NativeEvent, charge: (units: number) => void): string | undefined {
  const phase = getter(["Event", "type"], event);
  if (family === "drag" ? phase !== "drop" && phase !== "dragstart" : family === "clipboard" ? phase !== "paste" : phase !== "beforeinput") {
    throw new TypeError("Native transfer text requires a readable Event phase.");
  }
  if (family === "before-input") {
    const inputType = getter(["InputEvent", "inputType"], event);
    if (inputType !== "insertFromPaste" && inputType !== "insertFromPasteAsQuotation" && inputType !== "insertFromDrop"
      && inputType !== "insertReplacementText" && inputType !== "insertFromYank") return undefined;
  }
  const receiver = getter(family === "drag" ? ["DragEvent", "dataTransfer"]
    : family === "clipboard" ? ["ClipboardEvent", "clipboardData"] : ["InputEvent", "dataTransfer"], event);
  if (receiver === null) return undefined;
  const available = getter(["DataTransfer", "types"], receiver);
  if (!Array.isArray(available) || available.length > MAX_COLLECTION_ITEMS) throw new TypeError("Invalid native transfer types.");
  if (!available.includes(format)) return undefined;
  const value = method("DataTransfer", "getData", receiver, [format]);
  if (typeof value !== "string") throw new TypeError("Native transfer text requires a string.");
  charge(value.length * 6 + 1);
  return value;
}

export function capture_modifier_state(family: NativeEventFamily, key: string, event: NativeEvent): boolean {
  const type = family === "key" ? "KeyboardEvent" : "MouseEvent";
  const granted = method(type, "getModifierState", event, [key]);
  if (typeof granted !== "boolean") throw new TypeError("Native modifier state must be Boolean.");
  return granted;
}

export function native_alias_paths(family: NativeEventFamily, prefix: NativeEventPath): ReadonlyMap<string, NativeEventValueKind> {
  const terms = prefix.map(part => typeof part === "number" ? "#" : part);
  const paths = new Map<string, NativeEventValueKind>();
  if (prefix[0] === "composedPath" && prefix.length === 2 && typeof prefix[1] === "number") {
    for (const member of composedMembers.keys()) paths.set(member, composed_path_member(member)!.kind);
    return paths;
  }
  if (target_relationship_reader(family, prefix) !== undefined) {
    paths.set("nodeType", "number");
    paths.set("nodeName", "string");
    for (const [path, [kind]] of native_event_reads(family)) {
      if (path.startsWith(prefix[0] + ".")) paths.set(path.slice(String(prefix[0]).length + 1), kind);
    }
  }
  for (const path of structured_reads(family).keys()) {
    const keys = path.split(".");
    if (!terms.every((term, index) => term === keys[index])) continue;
    const suffix = keys.slice(terms.length).map(part => part === "#" ? 0 : part);
    const member = qualify_native_alias_member(family, prefix, suffix);
    if (member !== undefined) paths.set(suffix.join("."), member.kind);
  }
  return paths;
}
