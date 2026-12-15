import type { InteractionListener } from "../types/interaction.descriptor.types.js";
import { require_event_extraction, type EventExtractionCapability } from "./event-extraction-capability.js";

type NativeListenerTarget = InteractionListener["target"];
export const NATIVE_LISTENER_TARGETS = ["element", "document", "window", "viewport", "fonts", "orientation", "textTracks",
  "cookieStore", "mediaDevices", "performance", "serviceWorker", "speechSynthesis", "remotePlayback", "shadowRoot", "navigation", "audioTracks", "videoTracks"] as const satisfies readonly NativeListenerTarget[];

declare const __HSON_LINKED_NATIVE_PLACEMENT__: boolean;

export function is_native_listener_target(value: unknown): value is NativeListenerTarget {
  return NATIVE_LISTENER_TARGETS.some(target => target === value);
}

export function is_related_listener_target(target: unknown): boolean {
  return native_placement_family(target) !== undefined;
}

export function is_element_listener_target(target: unknown): boolean {
  return target === "element" || target === "textTracks" || target === "remotePlayback" || target === "shadowRoot"
    || target === "audioTracks" || target === "videoTracks";
}

export function native_placement_family(target: unknown): string | undefined {
  switch (target) {
    case "viewport": return "visual-viewport";
    case "fonts": return "fonts";
    case "orientation": return "orientation";
    case "textTracks": return "text-tracks";
    case "cookieStore": return "cookie-store";
    case "mediaDevices": return "media-devices";
    case "performance": return "performance";
    case "serviceWorker": return "service-worker-container";
    case "speechSynthesis": return "speech-synthesis";
    case "remotePlayback": return "remote-playback";
    case "shadowRoot": return "shadow-slot";
    case "navigation": return "navigation";
    case "audioTracks": return "audio-tracks";
    case "videoTracks": return "video-tracks";
  }
}

export function is_related_placement_family(family: unknown): boolean {
  return family === "navigation-start" || family === "navigation-error" || family === "service-worker-message"
    || family !== undefined && NATIVE_LISTENER_TARGETS.some(target => native_placement_family(target) === family);
}

export function validate_native_placement(target: unknown, event: unknown, missing: unknown, documentSubject: boolean,
  plan: unknown, approved?: readonly EventExtractionCapability[]): void {
  if (!is_native_listener_target(target)) throw new TypeError("Invalid native listener placement.");
  if (documentSubject && is_element_listener_target(target)) {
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
  const matches = target === "navigation" ? origin === navigation_family(event)
    : target === "serviceWorker" && event !== "controllerchange" ? origin === "service-worker-message" : origin === family;
  if (missing !== "throw" || !matches || !native_placement_event(target, event)) {
    throw new TypeError("Native listener placement requires its matching Event profile and a resolved target.");
  }
}

function navigation_family(event: unknown): string | undefined {
  switch (event) {
    case "navigate": return "navigation-start";
    case "navigateerror": return "navigation-error";
    case "currententrychange": case "navigatesuccess": return "navigation";
  }
}

// Kept separate from the authoring selector catalogue.
function native_placement_event(target: NativeListenerTarget, event: unknown): boolean {
  switch (target) {
    case "viewport": return event === "resize" || event === "scroll" || event === "scrollend";
    case "fonts": return event === "loading" || event === "loadingdone" || event === "loadingerror";
    case "orientation": return event === "change";
    case "textTracks": case "audioTracks": case "videoTracks": return event === "change" || event === "addtrack" || event === "removetrack";
    case "cookieStore": return event === "change";
    case "mediaDevices": return event === "devicechange";
    case "performance": return event === "resourcetimingbufferfull";
    case "serviceWorker": return event === "controllerchange" || event === "message" || event === "messageerror";
    case "speechSynthesis": return event === "voiceschanged";
    case "remotePlayback": return event === "connect" || event === "connecting" || event === "disconnect";
    case "shadowRoot": return event === "slotchange";
    case "navigation": return navigation_family(event) !== undefined;
    default: return false;
  }
}

export function native_realm_getter(realm: object, interfaceName: string, key: string): (() => unknown) | undefined {
  const ctor: unknown = Reflect.get(realm, interfaceName);
  const prototype: unknown = typeof ctor === "function" ? ctor.prototype : undefined;
  const read = prototype && typeof prototype === "object" ? Object.getOwnPropertyDescriptor(prototype, key)?.get : undefined;
  return read ?? (interfaceName === "Window" ? Object.getOwnPropertyDescriptor(realm, key)?.get : undefined);
}

function getter(realm: object, interfaceName: string, key: string, receiver: object): unknown {
  const native = native_realm_getter(realm, interfaceName, key);
  return native === undefined ? undefined : Reflect.apply(native, receiver, []);
}

/** Discover the Window from qualified Document and Node relations. */
export function resolve_listener_realm(document: Document | undefined, element?: Element): (Window & typeof globalThis) | undefined {
  try {
    const owner = element === undefined ? document : getter(globalThis, "Node", "ownerDocument", element);
    if (owner === null || typeof owner !== "object") return undefined;
    const realm = getter(globalThis, "Document", "defaultView", owner);
    if (realm !== null && typeof realm === "object" && getter(realm, "Window", "document", realm) === owner) {
      return realm as Window & typeof globalThis;
    }
  } catch { /* Inaccessible or unrealized subject. */ }
}

/** Resolve from the actual realization. Web IDL getters qualify both ends of a recipe. */
export function resolve_related_listener_target(target: NativeListenerTarget, document: Document | undefined,
  element?: Element): EventTarget | undefined {
  if (typeof __HSON_LINKED_NATIVE_PLACEMENT__ === "undefined" || __HSON_LINKED_NATIVE_PLACEMENT__) {
    try {
      const realm = resolve_listener_realm(document, element);
      if (realm === undefined) return undefined;
      const owned = (value: unknown, interfaceName: string, brand: string): EventTarget | undefined => {
        if (value === null || typeof value !== "object" || getter(realm, interfaceName, brand, value) === undefined) return undefined;
        return value as EventTarget;
      };
      const navigatorTarget = (member: string, interfaceName: string, brand: string) => {
        const value = getter(realm, "Window", "navigator", realm);
        return typeof value === "object" && value !== null
          ? owned(getter(realm, "Navigator", member, value), interfaceName, brand) : undefined;
      };
      switch (target) {
        case "viewport": return owned(getter(realm, "Window", "visualViewport", realm), "VisualViewport", "width");
        case "fonts": return owned(getter(realm, "Document", "fonts", getter(realm, "Window", "document", realm) as Document), "FontFaceSet", "status");
        case "orientation": {
          const screen = getter(realm, "Window", "screen", realm);
          return screen !== null && typeof screen === "object"
            ? owned(getter(realm, "Screen", "orientation", screen), "ScreenOrientation", "angle") : undefined;
        }
        case "textTracks": return element === undefined ? undefined
          : owned(getter(realm, "HTMLMediaElement", "textTracks", element), "TextTrackList", "length");
        case "cookieStore": return owned(getter(realm, "Window", "cookieStore", realm), "CookieStore", "onchange");
        case "mediaDevices": return navigatorTarget("mediaDevices", "MediaDevices", "ondevicechange");
        case "performance": return owned(getter(realm, "Window", "performance", realm), "Performance", "timeOrigin");
        case "serviceWorker": return navigatorTarget("serviceWorker", "ServiceWorkerContainer", "controller");
        case "speechSynthesis": return owned(getter(realm, "Window", "speechSynthesis", realm), "SpeechSynthesis", "speaking");
        case "remotePlayback": return element === undefined ? undefined
          : owned(getter(realm, "HTMLMediaElement", "remote", element), "RemotePlayback", "state");
        case "shadowRoot": return element === undefined ? undefined
          : owned(getter(realm, "Element", "shadowRoot", element), "ShadowRoot", "mode");
        case "navigation": return owned(getter(realm, "Window", "navigation", realm), "Navigation", "currentEntry");
        case "audioTracks": return element === undefined ? undefined
          : owned(getter(realm, "HTMLMediaElement", "audioTracks", element), "AudioTrackList", "length");
        case "videoTracks": return element === undefined ? undefined
          : owned(getter(realm, "HTMLMediaElement", "videoTracks", element), "VideoTrackList", "length");
      }
    } catch { return undefined; }
  }
}
