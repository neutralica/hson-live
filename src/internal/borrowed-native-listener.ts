import type { BorrowedListenerBuilder, BorrowedNativeEvents, BorrowedNativeInterface, ListenerSub } from "../types/listen.types.js";
import { is_named_native_getter } from "./native-getter-proof.js";
import { native_realm_getter, resolve_listener_realm } from "./native-listener-placement.js";

// Each entry names a side-effect-free Web IDL getter and the admitted events.
export const borrowed_native_profiles = {
  AbortSignal: ["aborted", "abort"],
  Animation: ["playState", "cancel finish remove"],
  AudioDecoder: ["state", "dequeue"],
  AudioEncoder: ["state", "dequeue"],
  AudioScheduledSourceNode: ["onended", "ended"],
  AudioTrackList: ["length", "addtrack change removetrack"],
  AudioWorkletNode: ["onprocessorerror", "processorerror"],
  BaseAudioContext: ["state", "statechange"],
  BroadcastChannel: ["name", "message messageerror"],
  CookieStore: ["onchange", "change"],
  EventSource: ["readyState", "error message open"],
  FileReader: ["readyState", "abort error load loadend loadstart progress"],
  FontFaceSet: ["status", "loading loadingdone loadingerror"],
  IDBDatabase: ["name", "abort close error versionchange"],
  IDBOpenDBRequest: ["onupgradeneeded", "blocked error success upgradeneeded"],
  IDBRequest: ["readyState", "error success"],
  IDBTransaction: ["mode", "abort complete error"],
  MIDIAccess: ["sysexEnabled", "statechange"],
  MIDIInput: ["onmidimessage", "midimessage statechange"],
  MIDIPort: ["state", "statechange"],
  MediaDevices: ["ondevicechange", "devicechange"],
  MediaKeySession: ["sessionId", "keystatuseschange message"],
  MediaQueryList: ["matches", "change"],
  MediaRecorder: ["state", "dataavailable error pause resume start stop"],
  MediaSource: ["readyState", "sourceclose sourceended sourceopen"],
  MediaStream: ["id", "addtrack removetrack"],
  MediaStreamTrack: ["id", "ended mute unmute"],
  MessagePort: ["onmessage", "message messageerror"],
  Navigation: ["currentEntry", "currententrychange navigate navigateerror navigatesuccess"],
  NavigationHistoryEntry: ["sameDocument", "dispose"],
  Notification: ["title", "click close error show"],
  OfflineAudioContext: ["length", "complete statechange"],
  OffscreenCanvas: ["width", "contextlost contextrestored"],
  PaymentRequest: ["id", "paymentmethodchange shippingaddresschange shippingoptionchange"],
  PaymentResponse: ["requestId", "payerdetailchange"],
  Performance: ["timeOrigin", "resourcetimingbufferfull"],
  PermissionStatus: ["state", "change"],
  PictureInPictureWindow: ["width", "resize"],
  RTCDTMFSender: ["toneBuffer", "tonechange"],
  RTCDataChannel: ["readyState", "bufferedamountlow close closing error message open"],
  RTCDtlsTransport: ["state", "error statechange"],
  RTCIceTransport: ["state", "gatheringstatechange selectedcandidatepairchange statechange"],
  RTCPeerConnection: ["signalingState", "connectionstatechange datachannel icecandidate icecandidateerror iceconnectionstatechange icegatheringstatechange negotiationneeded signalingstatechange track"],
  RTCSctpTransport: ["state", "statechange"],
  RemotePlayback: ["state", "connect connecting disconnect"],
  ScreenOrientation: ["angle", "change"],
  ScriptProcessorNode: ["bufferSize", "audioprocess"],
  ServiceWorker: ["state", "error statechange"],
  ServiceWorkerContainer: ["controller", "controllerchange message messageerror"],
  ServiceWorkerRegistration: ["scope", "updatefound"],
  SharedWorker: ["port", "error"],
  ShadowRoot: ["mode", "slotchange"],
  SourceBuffer: ["updating", "abort error update updateend updatestart"],
  SourceBufferList: ["length", "addsourcebuffer removesourcebuffer"],
  SpeechSynthesis: ["speaking", "voiceschanged"],
  SpeechSynthesisUtterance: ["text", "boundary end error mark pause resume start"],
  TextTrack: ["mode", "cuechange"],
  TextTrackCue: ["startTime", "enter exit"],
  TextTrackList: ["length", "addtrack change removetrack"],
  VideoDecoder: ["state", "dequeue"],
  VideoEncoder: ["state", "dequeue"],
  VideoTrackList: ["length", "addtrack change removetrack"],
  VisualViewport: ["width", "resize scroll scrollend"],
  WakeLockSentinel: ["released", "release"],
  WebSocket: ["readyState", "close error message open"],
  Worker: ["onmessage", "error message messageerror"],
  XMLHttpRequest: ["readyState", "abort error load loadend loadstart progress readystatechange timeout"],
  XMLHttpRequestUpload: ["onprogress", "abort error load loadend loadstart progress timeout"],
} as const;

export type NativeListenerOperations = Readonly<{
  add: EventTarget["addEventListener"];
  remove: EventTarget["removeEventListener"];
}>;

export function qualify_borrowed_target(name: BorrowedNativeInterface, instance: EventTarget,
  document: Document | undefined, element?: Element): NativeListenerOperations {
  const realm = resolve_listener_realm(document, element);
  if (realm === undefined) throw new TypeError("Borrowed Event placement requires a realized subject in an accessible Window.");
  const [brand] = borrowed_native_profiles[name];
  const prototype = name === "XMLHttpRequestUpload" ? "XMLHttpRequestEventTarget" : name;
  try {
    // The shared XMLHttpRequestEventTarget brand also accepts XMLHttpRequest.
    if (name === "XMLHttpRequestUpload") {
      const readState = native_realm_getter(realm, "XMLHttpRequest", "readyState");
      if (!is_named_native_getter("readyState", readState)) throw new TypeError();
      let isRequest = false;
      try { Reflect.apply(readState, instance, []); isRequest = true; }
      catch { /* The concrete XMLHttpRequest brand refused the receiver. */ }
      if (isRequest) throw new TypeError();
    }
    const getter = native_realm_getter(realm, prototype, brand);
    if (!is_named_native_getter(brand, getter)) throw new TypeError();
    Reflect.apply(getter, instance, []);
    const { addEventListener, removeEventListener } = realm.EventTarget.prototype;
    return {
      add: (type, callback, options) => Reflect.apply(addEventListener, instance, [type, callback, options]),
      remove: (type, callback, options) => Reflect.apply(removeEventListener, instance, [type, callback, options]),
    };
  } catch {
    throw new TypeError(`Borrowed Event placement requires an accessible native ${name}.`);
  }
}

type AttachBorrowed<K extends BorrowedNativeInterface> = <E extends keyof BorrowedNativeEvents[K] & string>(
  event: E, handler: (event: BorrowedNativeEvents[K][E]) => void, signal: AbortSignal | undefined,
) => ListenerSub;

export function borrowed_listener<K extends BorrowedNativeInterface>(name: K, signal: AbortSignal | undefined,
  attach: AttachBorrowed<K> | undefined, qualifySignal: (signal: AbortSignal) => boolean): BorrowedListenerBuilder<K> {
  const used = () => new TypeError("Borrowed Event placement configures one registration.");
  const api: BorrowedListenerBuilder<K> = {
    until(next) {
      if (attach === undefined) throw used();
      qualifySignal(next);
      signal = next;
      return api;
    },
    on(type, handler) {
      const register = attach;
      const lifetime = signal;
      attach = undefined;
      signal = undefined;
      if (register === undefined) throw used();
      if (!Object.hasOwn(borrowed_native_profiles, name) || !borrowed_native_profiles[name][1].split(" ").includes(type)) {
        throw new TypeError("Unsupported borrowed Event " + type + " for " + name + ".");
      }
      return register(type, handler, lifetime);
    },
  };
  return api;
}
