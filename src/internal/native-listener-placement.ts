import type { InteractionListener } from "../types/interaction.descriptor.types.js";
import { require_event_extraction, type EventExtractionCapability } from "./event-extraction-capability.js";

type NativeListenerTarget = InteractionListener["target"];
export const NATIVE_LISTENER_TARGETS = ["element", "document", "window", "viewport", "fonts", "orientation", "textTracks"] as const satisfies readonly NativeListenerTarget[];

declare const __HSON_LINKED_NATIVE_PLACEMENT__: boolean;

export function is_native_listener_target(value: unknown): value is NativeListenerTarget {
  return NATIVE_LISTENER_TARGETS.some(target => target === value);
}

export function is_related_listener_target(target: unknown): boolean {
  return target === "viewport" || target === "fonts" || target === "orientation" || target === "textTracks";
}

export function native_placement_family(target: unknown): string | undefined {
  switch (target) {
    case "viewport": return "visual-viewport";
    case "fonts": return "fonts";
    case "orientation": return "orientation";
    case "textTracks": return "text-tracks";
  }
}

export function is_related_placement_family(family: unknown): boolean {
  return family !== undefined && NATIVE_LISTENER_TARGETS.some(target => native_placement_family(target) === family);
}

export function validate_native_placement(target: unknown, event: unknown, missing: unknown, documentSubject: boolean,
  plan: unknown, approved?: readonly EventExtractionCapability[]): void {
  if (!is_native_listener_target(target)) throw new TypeError("Invalid native listener placement.");
  if (documentSubject && (target === "element" || target === "textTracks")) {
    throw new TypeError("A Document interaction subject cannot use element listener placement.");
  }
  const family = native_placement_family(target);
  const origin: unknown = Array.isArray(plan) && Array.isArray(plan[0]) && plan[0].length === 1 ? plan[0][0] : undefined;
  if (family === undefined) {
    if (is_related_placement_family(origin)) {
      throw new TypeError("This Event profile requires its corresponding native placement.");
    }
    return;
  }
  require_event_extraction("native-placement", approved);
  if (missing !== "throw" || origin !== family || !native_placement_event(target, event)) {
    throw new TypeError("Native listener placement requires its matching Event profile and a resolved target.");
  }
}

// Kept separate from the authoring selector catalogue.
function native_placement_event(target: NativeListenerTarget, event: unknown): boolean {
  switch (target) {
    case "viewport": return event === "resize" || event === "scroll" || event === "scrollend";
    case "fonts": return event === "loading" || event === "loadingdone" || event === "loadingerror";
    case "orientation": return event === "change";
    case "textTracks": return event === "change" || event === "addtrack" || event === "removetrack";
    default: return false;
  }
}

function getter(realm: object, interfaceName: string, key: string, receiver: object): unknown {
  const ctor: unknown = Reflect.get(realm, interfaceName);
  const prototype: unknown = typeof ctor === "function" ? ctor.prototype : undefined;
  const read = prototype && typeof prototype === "object" ? Object.getOwnPropertyDescriptor(prototype, key)?.get : undefined;
  const native = read ?? (interfaceName === "Window" ? Object.getOwnPropertyDescriptor(realm, key)?.get : undefined);
  return native === undefined ? undefined : Reflect.apply(native, receiver, []);
}

/** Resolve from the actual realization. Web IDL getters qualify both ends of a recipe. */
export function resolve_related_listener_target(target: NativeListenerTarget, document: Document | undefined,
  element?: Element): EventTarget | undefined {
  if (typeof __HSON_LINKED_NATIVE_PLACEMENT__ === "undefined" || __HSON_LINKED_NATIVE_PLACEMENT__) {
    try {
      const owner = element === undefined ? document : getter(globalThis, "Node", "ownerDocument", element);
      if (owner === null || typeof owner !== "object") return undefined;
      const realm = getter(globalThis, "Document", "defaultView", owner);
      if (realm === null || typeof realm !== "object" || getter(realm, "Window", "document", realm) !== owner) return undefined;
      const owned = (value: unknown, interfaceName: string, brand: string): EventTarget | undefined => {
        if (value === null || typeof value !== "object" || getter(realm, interfaceName, brand, value) === undefined) return undefined;
        return value as EventTarget;
      };
      switch (target) {
        case "viewport": return owned(getter(realm, "Window", "visualViewport", realm), "VisualViewport", "width");
        case "fonts": return owned(getter(realm, "Document", "fonts", owner), "FontFaceSet", "status");
        case "orientation": {
          const screen = getter(realm, "Window", "screen", realm);
          return screen !== null && typeof screen === "object"
            ? owned(getter(realm, "Screen", "orientation", screen), "ScreenOrientation", "angle") : undefined;
        }
        case "textTracks": return element === undefined ? undefined
          : owned(getter(realm, "HTMLMediaElement", "textTracks", element), "TextTrackList", "length");
      }
    } catch { return undefined; }
  }
}
