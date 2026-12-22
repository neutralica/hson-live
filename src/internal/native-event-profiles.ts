import { is_named_native_getter } from "./native-getter-proof.js";
import { is_reserved_native_event_name } from "./native-event-names.js";

/** Portable profiles carry registration names and native reads. Authored selector paths live separately. */
type ScalarKind = "number" | "string" | "boolean";
export type NativeEventValueKind = ScalarKind | `${ScalarKind} or null` | "array" | "object" | "data";
type Scalars = Readonly<Partial<Record<Exclude<NativeEventValueKind, "array" | "object" | "data">, string>>>;
type NativeInterface = readonly [brand: string, fields?: Scalars, inherits?: string];

const modifiers = "altKey ctrlKey metaKey shiftKey";

const interfaces: Readonly<Record<string, NativeInterface>> = {
  CustomEvent: ["detail", {}, "Event"],
  Event: ["type", {
    string: "type", boolean: "bubbles cancelable composed defaultPrevented isTrusted", number: "eventPhase timeStamp",
  }],
  UIEvent: ["detail", { number: "detail" }, "Event"],
  MouseEvent: ["clientX", {
    number: "clientX clientY screenX screenY pageX pageY offsetX offsetY movementX movementY button buttons",
    boolean: modifiers,
  }, "UIEvent"],
  PointerEvent: ["pointerType", {
    string: "pointerType", boolean: "isPrimary",
    number: "pointerId width height pressure tangentialPressure tiltX tiltY twist altitudeAngle azimuthAngle",
  }, "MouseEvent"],
  FocusEvent: ["relatedTarget", {}, "UIEvent"],
  KeyboardEvent: ["key", {
    string: "key code", number: "location", boolean: `repeat isComposing ${modifiers}`,
  }, "UIEvent"],
  CompositionEvent: ["data", { string: "data" }, "UIEvent"],
  WheelEvent: ["deltaMode", { number: "deltaMode deltaX deltaY deltaZ" }, "MouseEvent"],
  TouchEvent: ["touches", { boolean: modifiers }, "UIEvent"],
  TouchList: ["length", { number: "length" }],
  InputEvent: ["inputType", { string: "inputType", boolean: "isComposing", "string or null": "data" }, "UIEvent"],
  SubmitEvent: ["submitter", {}, "Event"],
  FormDataEvent: ["formData", {}, "Event"],
  DragEvent: ["dataTransfer", {}, "MouseEvent"],
  DataTransfer: ["dropEffect", { string: "dropEffect effectAllowed" }],
  ClipboardEvent: ["clipboardData", {}, "Event"],
  AnimationEvent: ["animationName", { string: "name pseudoElement", number: "elapsedTime" }, "Event"],
  TransitionEvent: ["propertyName", { string: "propertyName pseudoElement", number: "elapsedTime" }, "Event"],
  MediaEncryptedEvent: ["initDataType", { string: "initDataType" }, "Event"],
  PictureInPictureEvent: ["pictureInPictureWindow", {}, "Event"],
  PictureInPictureWindow: ["width", { number: "width height" }],
  TimeRanges: ["length", { number: "length" }],
  ToggleEvent: ["newState", { string: "oldState newState" }, "Event"],
  PageTransitionEvent: ["persisted", { boolean: "persisted" }, "Event"],
  BeforeUnloadEvent: ["returnValue", {}, "Event"],
  ErrorEvent: ["message", { string: "message filename", number: "lineno colno" }, "Event"],
  HashChangeEvent: ["newURL", { string: "oldURL newURL" }, "Event"],
  PopStateEvent: ["state", { boolean: "hasUAVisualTransition" }, "Event"],
  StorageEvent: ["key", { "string or null": "key oldValue newValue", string: "url" }, "Event"],
  MessageEvent: ["origin", { string: "origin lastEventId" }, "Event"],
  PromiseRejectionEvent: ["promise", {}, "Event"],
  PageRevealEvent: ["viewTransition", {}, "Event"],
  PageSwapEvent: ["activation", {}, "Event"],
  SecurityPolicyViolationEvent: ["disposition", {
    string: "blockedURI disposition documentURI effectiveDirective originalPolicy referrer sample sourceFile violatedDirective",
    number: "columnNumber lineNumber statusCode",
  }, "Event"],
  DeviceOrientationEvent: ["absolute", { boolean: "absolute", "number or null": "alpha beta gamma" }, "Event"],
  DeviceMotionEvent: ["interval", { number: "interval" }, "Event"],
  DeviceMotionEventAcceleration: ["x", { "number or null": "x y z" }],
  DeviceMotionEventRotationRate: ["alpha", { "number or null": "alpha beta gamma" }],
  GamepadEvent: ["gamepad", {}, "Event"],
  Gamepad: ["index", { number: "index timestamp", boolean: "connected", string: "id mapping" }],
  WebGLContextEvent: ["statusMessage", { string: "statusMessage" }, "Event"],
  CommandEvent: ["command", { string: "command" }, "Event"],
  ContentVisibilityAutoStateChangeEvent: ["skipped", { boolean: "skipped" }, "Event"],
  SnapEvent: ["snapTargetBlock", {}, "Event"],

  Element: ["tagName", { string: "tagName id", number: "scrollTop scrollLeft" }],
  Document: ["readyState", { string: "readyState visibilityState", boolean: "hidden" }],
  HTMLMediaElement: ["readyState", {
    number: "currentTime playbackRate defaultPlaybackRate volume readyState networkState duration",
    boolean: "paused muted defaultMuted ended seeking loop controls autoplay",
  }],
  HTMLVideoElement: ["videoWidth", { number: "videoWidth videoHeight" }],
  HTMLTrackElement: ["kind", { string: "kind label src srclang", number: "readyState", boolean: "default" }],
  HTMLInputElement: ["value", { string: "value name type", boolean: "checked" }],
  HTMLTextAreaElement: ["value", { string: "value name type" }],
  HTMLSelectElement: ["value", { string: "value name type", number: "selectedIndex", boolean: "multiple" }],
  HTMLButtonElement: ["value", { string: "value name type" }],
  HTMLFieldSetElement: ["name", { string: "name type" }],
  HTMLFormElement: ["name", { string: "name" }],
  HTMLObjectElement: ["name", { string: "name type" }],
  HTMLOptionElement: ["value", { string: "value" }],
  HTMLOutputElement: ["value", { string: "value name type" }],
  HTMLDialogElement: ["open", { boolean: "open", string: "returnValue" }],
  HTMLDetailsElement: ["open", { boolean: "open" }],
  HTMLCanvasElement: ["width", { number: "width height" }],
  HTMLImageElement: ["naturalWidth", { number: "naturalWidth naturalHeight", boolean: "complete" }],
  ValidityState: ["valid", {
    boolean: "valid badInput customError patternMismatch rangeOverflow rangeUnderflow stepMismatch tooLong tooShort typeMismatch valueMissing",
  }],
  HTMLCollection: ["length", { number: "length" }],
  /* native-placement:start */
  VisualViewport: ["width", { number: "width height scale offsetLeft offsetTop pageLeft pageTop" }],
  FontFaceSet: ["status", { string: "status" }],
  ScreenOrientation: ["angle", { number: "angle", string: "type" }],
  TextTrackList: ["length", { number: "length" }],
  AudioTrackList: ["length", { number: "length" }],
  VideoTrackList: ["length", { number: "length" }],
  CookieStore: ["onchange"],
  MediaDevices: ["ondevicechange"],
  Performance: ["timeOrigin", { number: "timeOrigin" }],
  ServiceWorkerContainer: ["controller"],
  SpeechSynthesis: ["speaking", { boolean: "speaking pending paused" }],
  RemotePlayback: ["state", { string: "state" }],
  ShadowRoot: ["mode", { string: "mode" }],
  Navigation: ["currentEntry", { boolean: "canGoBack canGoForward" }],
  NavigateEvent: ["navigationType", { string: "navigationType", boolean: "canIntercept hashChange userInitiated" }, "Event"],
  NavigationDestination: ["sameDocument", { string: "url", number: "index", boolean: "sameDocument" }],
  /* native-placement:end */
  Window: ["window", { number: "scrollX scrollY innerWidth innerHeight devicePixelRatio" }],
};

type Origin = "AudioTrackList" | "VideoTrackList" | "CookieStore" | "MediaDevices" | "Performance" | "ServiceWorkerContainer"
  | "SpeechSynthesis" | "RemotePlayback" | "ShadowRoot" | "Navigation" | "VisualViewport" | "FontFaceSet" | "ScreenOrientation" | "TextTrackList" | "media" | "video" | "track" | "resource" | "document" | "control" | "window" | "window-document" | "dialog" | "file";
type Profile = readonly [names: string, brand: string, relationships?: string, origin?: Origin, root?: string];

const controls = "HTMLInputElement HTMLTextAreaElement HTMLSelectElement HTMLButtonElement HTMLFieldSetElement HTMLFormElement HTMLObjectElement HTMLOptionElement HTMLOutputElement";
const validatable = "HTMLInputElement HTMLTextAreaElement HTMLSelectElement HTMLButtonElement HTMLFieldSetElement HTMLObjectElement HTMLOutputElement";

/** Exact registration names accepted for each portable profile, including legacy plan identities. */
const profiles = {
  custom: ["", "CustomEvent", undefined, undefined, "event"],
  click: ["click auxclick dblclick", "MouseEvent"],
  pointer: ["pointerdown pointermove pointerup pointercancel pointerover pointerout pointerenter pointerleave gotpointercapture lostpointercapture pointerrawupdate", "PointerEvent"],
  "pointer-lock": ["pointerlockchange pointerlockerror", "Event", "currentTarget.pointerLockElement:Element<Document>", "document", "pointer"],
  mouse: ["mousedown mouseup mousemove mouseover mouseout mouseenter mouseleave", "MouseEvent"],
  context: ["contextmenu", "MouseEvent"],
  key: ["keydown keyup", "KeyboardEvent"],
  composition: ["compositionstart compositionupdate compositionend", "CompositionEvent"],
  animation: ["animationstart animationend animationiteration animationcancel", "AnimationEvent"],
  transition: ["transitionrun transitionstart transitionend transitioncancel", "TransitionEvent"],
  focus: ["focus blur focusin focusout", "FocusEvent"],
  wheel: ["wheel", "WheelEvent"],
  touch: ["touchstart touchmove touchend touchcancel", "TouchEvent", "touches:TouchList targetTouches:TouchList changedTouches:TouchList"],
  input: ["input", "Event", "target:control"],
  "before-input": ["beforeinput", "InputEvent", "target:control", undefined, "input"],
  change: ["change", "Event", "target:control"],
  submit: ["submit", "SubmitEvent", "target:control submitter:control"],
  formdata: ["formdata", "FormDataEvent", "target:control"],
  invalid: ["invalid", "Event", "target.validity:ValidityState<validatable>"],
  reset: ["reset", "Event", "target:HTMLFormElement"],
  "selection-control": ["select selectionchange", "Event", "target:selection", "control", "selection"],
  "selection-document": ["selectionchange", "Event", "target:Document", "document", "selection"],
  "selection-start": ["selectstart", "Event", "", undefined, "selection"],
  drag: ["drag dragstart dragenter dragover dragleave drop dragend", "DragEvent", "dataTransfer:DataTransfer"],
  clipboard: ["copy cut paste", "ClipboardEvent"],
  media: ["abort canplay canplaythrough durationchange emptied ended error loadeddata loadedmetadata loadstart pause play playing progress ratechange seeked seeking stalled suspend timeupdate volumechange waiting waitingforkey", "Event",
    "target:HTMLMediaElement target:HTMLVideoElement target.buffered:TimeRanges<HTMLMediaElement> target.played:TimeRanges<HTMLMediaElement> target.seekable:TimeRanges<HTMLMediaElement>", "media"],
  "media-video": ["resize", "Event", "target:HTMLMediaElement target:HTMLVideoElement", "video", "media"],
  "media-track": ["cuechange", "Event", "target:HTMLTrackElement", "track", "media"],
  "media-encrypted": ["encrypted", "MediaEncryptedEvent", "target:HTMLMediaElement", "media", "media"],
  "media-pip": ["enterpictureinpicture leavepictureinpicture", "PictureInPictureEvent", "target:HTMLMediaElement target:HTMLVideoElement pictureInPictureWindow:PictureInPictureWindow", "video", "media"],
  scroll: ["scroll scrollend", "Event", "target:scroll currentTarget:Window"],
  "scroll-snap": ["scrollsnapchange scrollsnapchanging", "SnapEvent", "snapTargetBlock:Element snapTargetInline:Element", undefined, "scroll"],
  viewport: ["resize", "Event", "currentTarget:Window", "window"],
  /* native-placement:start */
  "visual-viewport": ["resize scroll scrollend", "Event", "currentTarget:VisualViewport", "VisualViewport", "viewport"],
  fonts: ["loading loadingdone loadingerror", "Event", "currentTarget:FontFaceSet", "FontFaceSet"],
  orientation: ["change", "Event", "currentTarget:ScreenOrientation", "ScreenOrientation"],
  "text-tracks": ["change addtrack removetrack", "Event", "currentTarget:TextTrackList", "TextTrackList", "textTracks"],
  "cookie-store": ["change", "Event", "", "CookieStore"],
  "media-devices": ["devicechange", "Event", "", "MediaDevices"],
  performance: ["resourcetimingbufferfull", "Event", "currentTarget:Performance", "Performance"],
  "service-worker-container": ["controllerchange", "Event", "", "ServiceWorkerContainer", "serviceWorker"],
  "service-worker-message": ["message messageerror", "MessageEvent", "", "ServiceWorkerContainer", "serviceWorker"],
  "speech-synthesis": ["voiceschanged", "Event", "currentTarget:SpeechSynthesis", "SpeechSynthesis", "speech"],
  "remote-playback": ["connect connecting disconnect", "Event", "currentTarget:RemotePlayback", "RemotePlayback", "media"],
  "shadow-slot": ["slotchange", "Event", "currentTarget:ShadowRoot", "ShadowRoot", "slot"],
  "audio-tracks": ["change addtrack removetrack", "Event", "currentTarget:AudioTrackList", "AudioTrackList", "audioTracks"],
  "video-tracks": ["change addtrack removetrack", "Event", "currentTarget:VideoTrackList", "VideoTrackList", "videoTracks"],
  navigation: ["currententrychange navigatesuccess", "Event", "currentTarget:Navigation", "Navigation"],
  "navigation-start": ["navigate", "NavigateEvent", "currentTarget:Navigation destination:NavigationDestination", "Navigation", "navigation"],
  "navigation-error": ["navigateerror", "ErrorEvent", "currentTarget:Navigation", "Navigation", "navigation"],
  /* native-placement:end */
  match: ["beforematch", "Event"],
  toggle: ["beforetoggle toggle", "ToggleEvent", "target:HTMLDetailsElement target:HTMLDialogElement source:Element"],
  cancel: ["cancel", "Event", "target:HTMLDialogElement", "dialog"],
  "file-cancel": ["cancel", "Event", "target:HTMLInputElement", "file", "cancel"],
  close: ["close", "Event", "target:HTMLDialogElement", "dialog"],
  command: ["command", "CommandEvent", "source:Element"],
  "content-visibility": ["contentvisibilityautostatechange", "ContentVisibilityAutoStateChangeEvent", "", undefined, "visibility"],
  fullscreen: ["fullscreenchange fullscreenerror", "Event", "currentTarget.fullscreenElement:Element<Document>"],
  slot: ["slotchange", "Event"],
  context2d: ["contextlost contextrestored", "Event", "target:HTMLCanvasElement", undefined, "context"],
  webgl: ["webglcontextlost webglcontextrestored webglcontextcreationerror", "WebGLContextEvent", "target:HTMLCanvasElement"],
  resource: ["load error", "Event", "target:HTMLImageElement", "resource"],
  dom: ["DOMContentLoaded", "Event", "target:Document", "document"],
  ready: ["readystatechange", "Event", "target:Document", "document"],
  visibility: ["visibilitychange freeze resume", "Event", "target:Document", "document"],
  print: ["beforeprint afterprint", "Event", "", "window"],
  unload: ["beforeunload", "BeforeUnloadEvent", "", "window"],
  "page-load": ["load", "Event", "target:Document", "window-document", "page"],
  "page-error": ["error", "ErrorEvent", "", "window", "page"],
  page: ["pageshow pagehide", "PageTransitionEvent", "target:Document", "window-document"],
  "page-reveal": ["pagereveal", "PageRevealEvent", "", "window", "page"],
  "page-swap": ["pageswap", "PageSwapEvent", "", "window-document", "page"],
  history: ["popstate", "PopStateEvent", "", "window"],
  "history-hash": ["hashchange", "HashChangeEvent", "", "window", "history"],
  network: ["online offline", "Event", "", "window"],
  language: ["languagechange", "Event", "", "window"],
  message: ["message messageerror", "MessageEvent", "", "window"],
  rejection: ["rejectionhandled unhandledrejection", "PromiseRejectionEvent", "", "window"],
  storage: ["storage", "StorageEvent", "", "window"],
  security: ["securitypolicyviolation", "SecurityPolicyViolationEvent"],
  "device-orientation": ["deviceorientation deviceorientationabsolute", "DeviceOrientationEvent", "", "window", "device"],
  "device-motion": ["devicemotion", "DeviceMotionEvent",
    "acceleration:DeviceMotionEventAcceleration accelerationIncludingGravity:DeviceMotionEventAcceleration rotationRate:DeviceMotionEventRotationRate", "window", "device"],
  gamepad: ["gamepadconnected gamepaddisconnected", "GamepadEvent", "gamepad:Gamepad", "window"],
  install: ["appinstalled", "Event", "", "window"],
} as const satisfies Record<string, Profile>;

/** Native dispatch type without a DOM library requirement for declaration consumers. */
export type NativeEvent = typeof globalThis extends { Event: { prototype: infer TEvent } } ? TEvent : never;

export type NativeEventFamily = keyof typeof profiles;

export function is_native_event_family(family: unknown): family is NativeEventFamily {
  return typeof family === "string" && Object.hasOwn(profiles, family);
}
export function supports_native_event(family: NativeEventFamily, event: string): boolean {
  if (family === "custom") return event.length > 0 && !is_reserved_native_event_name(event);
  return profiles[family][0].split(" ").includes(event);
}
export function native_event_root(family: NativeEventFamily): string {
  return profile(family)[4] ?? family;
}
export function native_event_class(family: NativeEventFamily): string {
  return profile(family)[1];
}
export function native_default_target(family: NativeEventFamily): "window" | "document" | undefined {
  const origin = profile(family)[3];
  if (origin === "window" || origin === "window-document") return "window";
  if (family === "pointer-lock" || family === "selection-document" || family === "dom" || family === "ready" || family === "visibility") return "document";
  return undefined;
}
function profile(family: NativeEventFamily): Profile {
  return profiles[family];
}

// Resolve only declared native interface accessors. Never read a property from the observed object.
export function native_getter(interfaceName: string, property: string): (() => unknown) | undefined {
  const ctor: unknown = Reflect.get(globalThis, interfaceName);
  const proto: unknown = typeof ctor === "function" ? ctor.prototype : undefined;
  const getter = proto && typeof proto === "object" ? Object.getOwnPropertyDescriptor(proto, property)?.get : undefined;
  // Some Window members and Event.isTrusted are Web IDL unforgeable attributes.
  if (interfaceName === "Window" && typeof window !== "undefined") return getter ?? Object.getOwnPropertyDescriptor(window, property)?.get;
  return getter;
}

type Reader = Readonly<{ interfaces: readonly string[]; property: string }>;
type NativeRead = readonly [kind: NativeEventValueKind, readers: readonly Reader[]];
const reads = new Map<NativeEventFamily, ReadonlyMap<string, NativeRead>>();
const elementIdentity = { string: "tagName id" } as const;
const selection = { "string or null": "selectionDirection", "number or null": "selectionStart selectionEnd" } as const;

export function native_event_reads(family: NativeEventFamily): ReadonlyMap<string, NativeRead> {
  const previous = reads.get(family);
  if (previous !== undefined) return previous;
  const paths = new Map<string, NativeRead>();
  const [, brand, relationships] = profile(family);
  const add = (prefix: string, fields: Scalars | undefined, interfaceNames: readonly string[], preceding: readonly Reader[] = []) => {
    for (const [kind, members] of Object.entries(fields ?? {})) {
      for (const member of members.split(" ")) {
        const property = interfaceNames[0] === "AnimationEvent" && member === "name" ? "animationName" : member;
        const key = prefix + member;
        const existing = paths.get(key);
        const last = existing?.[1].at(-1);
        const alternatives = last === undefined ? interfaceNames : [...last.interfaces, ...interfaceNames];
        paths.set(key, [kind as NativeEventValueKind, [...preceding, { interfaces: alternatives, property }]]);
      }
    }
  };
  const chain: string[] = [];
  for (let cursor: string | undefined = brand; cursor !== undefined; cursor = interfaces[cursor]?.[2]) chain.unshift(cursor);
  // A platform can install an inherited accessor on the concrete interface as well.
  for (const [index, name] of chain.entries()) add("", interfaces[name]?.[1], chain.slice(index).reverse());
  if (family === "input") {
    add("", interfaces.InputEvent?.[1], ["InputEvent"]);
  }
  if (chain.includes("UIEvent") || family === "input") {
    add("view.", interfaces.Window?.[1], ["Window"], [{ interfaces: ["UIEvent"], property: "view" }]);
  }
  const relationship = (name: string, eventInterfaces: readonly string[], fields = elementIdentity): void =>
    add(name + ".", fields, ["Element"], [{ interfaces: eventInterfaces, property: name }]);
  relationship("target", ["Event"]);
  relationship("currentTarget", ["Event"]);
  if (family === "submit") relationship("submitter", ["SubmitEvent"]);
  const related = brand === "FocusEvent" ? "FocusEvent" : chain.includes("MouseEvent") ? "MouseEvent" : undefined;
  if (related !== undefined) relationship("relatedTarget", [related]);
  for (const token of (relationships ?? "").split(" ")) {
    if (token === "" || !token.includes(":")) continue;
    const [path, type] = token.split(":") as [string, string];
    const [first, second] = path.split(".") as [string, string?];
    const carrier = first === "target" || first === "currentTarget" ? "Event" : first === "submitter" ? "SubmitEvent" : brand;
    const [leaf, receiver] = type.replace(">", "").split("<") as [string, string?];
    const route: Reader[] = [{ interfaces: [carrier], property: first }];
    if (second !== undefined && receiver !== undefined) {
      route.push({ interfaces: receiver === "validatable" ? validatable.split(" ") : [receiver], property: second });
    }
    if (leaf === "selection") add(path + ".", selection, ["HTMLInputElement", "HTMLTextAreaElement"], route);
    else {
      const list = leaf === "control" ? controls.split(" ") : leaf === "scroll" ? ["Element"] : [leaf];
      for (const name of list) add(path + ".", second !== undefined && leaf === "Element" ? elementIdentity : interfaces[name]?.[1], [name], route);
    }
  }
  if (family === "input" || family === "before-input" || family === "change") {
    add("target.selectedOptions.", interfaces.HTMLCollection?.[1], ["HTMLCollection"], [
      { interfaces: ["Event"], property: "target" }, { interfaces: ["HTMLSelectElement"], property: "selectedOptions" },
    ]);
  }
  reads.set(family, paths);
  return paths;
}

function native_value(names: readonly string[], property: string, receiver: unknown): unknown {
  for (const name of names) {
    const getter = native_getter(name, property);
    if (getter === undefined) continue;
    try { return Reflect.apply(getter, receiver, []); }
    catch { /* Qualification failed for this native interface. */ }
  }
  if ((property === "pageX" || property === "pageY") && names.includes("MouseEvent")) {
    // WebKit exposes these two coordinates on UIEvent. Keep the MouseEvent brand.
    const brand = native_getter("MouseEvent", "clientX");
    const read = native_getter("UIEvent", property);
    if (is_named_native_getter("clientX", brand) && is_named_native_getter(property, read)) {
      try {
        Reflect.apply(brand, receiver, []);
        return Reflect.apply(read, receiver, []);
      } catch { /* The receiver did not qualify. */ }
    }
  }
  // isTrusted is an own accessor in some engines and its get may be unbranded.
  if (names.includes("Event") && property === "isTrusted" && typeof receiver === "object" && receiver !== null) {
    const genuine = native_getter("Event", "type");
    if (genuine !== undefined) Reflect.apply(genuine, receiver, []);
    const own = Object.getOwnPropertyDescriptor(receiver, property);
    if (own !== undefined && own.configurable === false && own.get !== undefined) return Reflect.apply(own.get, receiver, []);
  }
  return undefined;
}

export function qualify_native_event(family: NativeEventFamily, event: NativeEvent): void {
  const prototype = native_event_class(family);
  const brand = interfaces[prototype]![0];
  if (native_value([prototype], brand, event) === undefined) throw new TypeError(`Event argument lookups require a native ${prototype}.`);
}

export function native_origin_rule(family: NativeEventFamily): boolean {
  return profile(family)[3] !== undefined;
}

/** Distinguish native contracts that share a registration string before consuming the listener. */
export function matches_native_event_origin(family: NativeEventFamily, event: NativeEvent): boolean {
  const origin = profile(family)[3];
  if (origin === undefined) return true;
  const target = native_value(["Event"], "target", event);
  const has = (name: string, value: unknown = target) => {
    if (value === null || value === undefined) return false;
    const branded = native_value([name], interfaces[name]![0], value);
    return name === "Window" ? branded === value : branded !== undefined;
  };
  switch (origin) {
    /* native-placement:start */
    case "VisualViewport": case "FontFaceSet": case "ScreenOrientation": case "TextTrackList":
    case "CookieStore": case "MediaDevices": case "Performance": case "ServiceWorkerContainer":
    case "SpeechSynthesis": case "RemotePlayback": case "Navigation": case "AudioTrackList": case "VideoTrackList":
      return target === native_value(["Event"], "currentTarget", event) && has(origin);
    case "ShadowRoot":
      return has(origin, native_value(["Event"], "currentTarget", event))
        && native_value(["HTMLSlotElement"], "name", target) !== undefined;
    /* native-placement:end */
    case "media": return has("HTMLMediaElement");
    case "video": return has("HTMLVideoElement");
    case "track": return has("HTMLTrackElement");
    case "resource": return has("Element") && !has("HTMLMediaElement");
    case "document": return has("Document");
    case "control": return has("HTMLInputElement") || has("HTMLTextAreaElement");
    case "window": return has("Window");
    case "window-document": {
      const current = native_value(["Event"], "currentTarget", event);
      // Window load and page transitions use DOM's legacy Document target override.
      return current !== undefined && has("Window", current)
        && (target === current || target === native_value(["Window"], "document", current));
    }
    case "dialog": return has("HTMLDialogElement");
    case "file": return native_value(["HTMLInputElement"], "type", target) === "file";
  }
}

export function read_native_event_value(family: NativeEventFamily, path: string, event: NativeEvent,
  optional = false): string | number | boolean | null | undefined {
  const lookup = `${native_event_root(family)}.${path}`;
  const read = native_event_reads(family).get(path);
  if (read === undefined) throw new TypeError(`Unsupported Event lookup ${lookup}.`);
  return read_native_scalar(read, lookup, event, optional);
}

export function qualify_native_receiver_member(family: NativeEventFamily, path: string, optional: boolean) {
  const read = native_event_reads(family).get(path);
  if (read === undefined || read[1].length < 2) return undefined;
  const [kind, steps] = read;
  const remainder: NativeRead = [kind, steps.slice(1)];
  return { kind, read: (receiver: unknown) => read_native_scalar(remainder, path, receiver, optional) };
}

function read_native_scalar([kind, steps]: NativeRead, lookup: string, receiver: unknown,
  optional: boolean): string | number | boolean | null | undefined {
  let value = receiver;
  const motion = steps.length === 2 && steps[0]!.interfaces[0] === "DeviceMotionEvent";
  for (const [index, { interfaces: expected, property }] of steps.entries()) {
    if (value === null && optional && nullable_relationships.has(steps[index - 1]!.property)) return undefined;
    if (value === null) throw new TypeError(`Event lookup ${lookup} is inapplicable: a native relationship is null and cannot be traversed.`);
    if (motion && index === 0) {
      const get = native_getter("DeviceMotionEvent", property);
      value = is_named_native_getter(property, get) ? Reflect.apply(get, value, []) : undefined;
    } else if (motion && native_getter(expected[0]!, property) === undefined && typeof value === "object") {
      // Gecko returns a native motion component with no exposed constructor.
      // Only the branded event getter can supply this receiver. Inspect its
      // immediate prototype for the named native component accessor.
      const prototype: object | null = Object.getPrototypeOf(value);
      const get = prototype === null ? undefined : Object.getOwnPropertyDescriptor(prototype, property)?.get;
      value = is_named_native_getter(property, get) ? Reflect.apply(get, value, []) : undefined;
    } else {
      value = native_value(expected, property, value);
    }
    if (value === undefined) {
      throw new TypeError(`Event lookup ${lookup} requires a native ${expected.join(" or ")} receiver that supplies a ${kind} value through ${property}.`);
    }
  }
  if (is_native_event_scalar(kind, value)) return value;
  throw new TypeError(`Event lookup ${lookup} must produce a ${kind} in HSON Data.`);
}

const nullable_relationships = new Set(["view", "relatedTarget", "submitter", "fullscreenElement", "pointerLockElement",
  "source", "snapTargetBlock", "snapTargetInline", "dataTransfer", "acceleration", "accelerationIncludingGravity", "rotationRate"]);

/** The optional scalar read can omit a value only through a nullable receiver.
 * A nullable final value is still a scalar in its own right. */
export function native_scalar_receiver_may_be_absent(family: NativeEventFamily, path: string): boolean | undefined {
  const read = native_event_reads(family).get(path);
  return read?.[1].slice(0, -1).some(step => nullable_relationships.has(step.property));
}

export function is_native_event_scalar(kind: NativeEventValueKind, value: unknown): value is string | number | boolean | null {
  if (value === null) return kind.endsWith(" or null");
  const type = typeof value;
  return (type === kind || kind === `${type} or null`) && (type !== "number" || Number.isFinite(value));
}
