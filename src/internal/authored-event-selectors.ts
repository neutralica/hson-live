import type { NativeEventFamily } from "./native-event-profiles.js";

export type AuthoredEventSelector = Readonly<{ selector: string; event: string; family: NativeEventFamily }>;

// A term is the semantic path, followed by its exact registration string when different.
const vocabulary = {
  dom: "dom:content:loaded=DOMContentLoaded",
  media: "media:load:abort=abort media:can:play=canplay media:can:play:through=canplaythrough media:duration:change=durationchange media:emptied=emptied media:ended=ended media:error=error media:loaded:data=loadeddata media:loaded:metadata=loadedmetadata media:load:start=loadstart media:pause=pause media:play=play media:playing=playing media:progress=progress media:rate:change=ratechange media:seeked=seeked media:seeking=seeking media:stalled=stalled media:suspend=suspend media:time:update=timeupdate media:volume:change=volumechange media:waiting=waiting media:waiting:for:key=waitingforkey",
  print: "print:after=afterprint print:before=beforeprint",
  animation: "animation:cancel=animationcancel animation:end=animationend animation:iteration=animationiteration animation:start=animationstart",
  click: "click:aux=auxclick click click:double=dblclick",
  "before-input": "input:before=beforeinput",
  match: "match:before=beforematch",
  toggle: "toggle:before=beforetoggle toggle",
  unload: "unload:before=beforeunload",
  focus: "focus:loss=blur focus:gain=focus focus:in=focusin focus:out=focusout",
  cancel: "cancel",
  change: "change",
  close: "close",
  composition: "composition:end=compositionend composition:start=compositionstart composition:update=compositionupdate",
  context2d: "context:lost=contextlost context:restored=contextrestored",
  context: "context:menu=contextmenu",
  clipboard: "clipboard:copy=copy clipboard:cut=cut clipboard:paste=paste",
  "media-track": "media:cue:change=cuechange",
  "device-motion": "device:motion=devicemotion",
  "device-orientation": "device:orientation=deviceorientation device:orientation:absolute=deviceorientationabsolute",
  drag: "drag drag:end=dragend drag:enter=dragenter drag:leave=dragleave drag:over=dragover drag:start=dragstart drag:drop=drop",
  "media-encrypted": "media:encrypted=encrypted",
  "media-pip": "media:picture:in:picture:enter=enterpictureinpicture media:picture:in:picture:leave=leavepictureinpicture",
  "page-error": "page:error=error",
  resource: "resource:error=error resource:load=load",
  formdata: "formdata",
  fullscreen: "fullscreen:change=fullscreenchange fullscreen:error=fullscreenerror",
  gamepad: "gamepad:connected=gamepadconnected gamepad:disconnected=gamepaddisconnected",
  pointer: "pointer:capture:got=gotpointercapture pointer:capture:lost=lostpointercapture pointer:cancel=pointercancel pointer:down=pointerdown pointer:enter=pointerenter pointer:leave=pointerleave pointer:move=pointermove pointer:out=pointerout pointer:over=pointerover pointer:raw:update=pointerrawupdate pointer:up=pointerup",
  "history-hash": "history:hash:change=hashchange",
  input: "input",
  invalid: "invalid",
  key: "key:down=keydown key:up=keyup",
  language: "language:change=languagechange",
  "page-load": "page:load=load",
  message: "message message:error=messageerror",
  mouse: "mouse:down=mousedown mouse:enter=mouseenter mouse:leave=mouseleave mouse:move=mousemove mouse:out=mouseout mouse:over=mouseover mouse:up=mouseup",
  network: "network:offline=offline network:online=online",
  page: "page:hide=pagehide page:show=pageshow",
  "page-reveal": "page:reveal=pagereveal",
  "page-swap": "page:swap=pageswap",
  "pointer-lock": "pointer:lock:change=pointerlockchange pointer:lock:error=pointerlockerror",
  history: "history:pop:state=popstate",
  ready: "ready:state:change=readystatechange",
  rejection: "rejection:handled=rejectionhandled rejection:unhandled=unhandledrejection",
  reset: "reset",
  "media-video": "media:resize=resize",
  viewport: "viewport:resize=resize",
  visibility: "page:resume=resume visibility:change=visibilitychange page:freeze=freeze",
  scroll: "scroll scroll:end=scrollend",
  security: "security:policy:violation=securitypolicyviolation",
  "selection-control": "selection:control:select=select selection:control:change=selectionchange",
  "selection-document": "selection:document:change=selectionchange",
  "selection-start": "selection:start=selectstart",
  slot: "slot:change=slotchange",
  storage: "storage",
  submit: "submit",
  touch: "touch:cancel=touchcancel touch:end=touchend touch:move=touchmove touch:start=touchstart",
  transition: "transition:cancel=transitioncancel transition:end=transitionend transition:run=transitionrun transition:start=transitionstart",
  wheel: "wheel",
  install: "app:installed=appinstalled",
  command: "command",
  "content-visibility": "visibility:content:auto:change=contentvisibilityautostatechange",
  "scroll-snap": "scroll:snap:change=scrollsnapchange scroll:snap:changing=scrollsnapchanging",
  webgl: "webgl:context:lost=webglcontextlost webgl:context:restored=webglcontextrestored webgl:context:creation:error=webglcontextcreationerror",
  "file-cancel": "cancel:file=cancel",
} as const satisfies Record<NativeEventFamily, string>;

let catalogue: ReadonlyMap<string, AuthoredEventSelector> | undefined;

function selectors(): ReadonlyMap<string, AuthoredEventSelector> {
  if (catalogue !== undefined) return catalogue;
  const rows = new Map<string, AuthoredEventSelector>();
  for (const family of Object.keys(vocabulary) as NativeEventFamily[]) {
    for (const term of vocabulary[family].split(" ")) {
      const [path, event = path] = term.split("=") as [string, string?];
      const selector = "on:" + path;
      rows.set(selector, { selector, event, family });
    }
  }
  catalogue = rows;
  return rows;
}

/** Source vocabulary. Multiple semantic profiles can share a registration string. */
export function authored_event_selectors(): readonly AuthoredEventSelector[] {
  return [...selectors().values()];
}

export function authored_event_selector(selector: string): AuthoredEventSelector | undefined {
  return selectors().get(selector);
}

// Exact reviewed native names, including platform spellings outside the current authored subset.
// Derived from the December 14 Event inventory and the DOM legacy invocation table.
function reserved_platform_events(): ReadonlySet<string> {
  return new Set(`
DOMContentLoaded abort addsourcebuffer addtrack afterprint animationcancel animationend animationiteration
animationstart appinstalled audioprocess auxclick beforeinput beforeinstallprompt beforematch beforeprint
beforetoggle beforeunload beforexrselect blocked blur boundary bufferedamountlow cancel canplay
canplaythrough change click close closing command complete compositionend compositionstart
compositionupdate connect connecting connectionstatechange contentvisibilityautostatechange contextlost
contextmenu contextrestored controllerchange copy cuechange currententrychange cut dataavailable
datachannel dblclick dequeue devicechange devicemotion deviceorientation deviceorientationabsolute
disconnect dispose drag dragend dragenter dragleave dragover dragstart drop durationchange emptied
encrypted end ended enter enterpictureinpicture error exit finish focus focusin focusout formdata freeze
fullscreenchange fullscreenerror gamepadconnected gamepaddisconnected gatheringstatechange
gotpointercapture hashchange icecandidate icecandidateerror iceconnectionstatechange
icegatheringstatechange input invalid keydown keypress keystatuseschange keyup languagechange
leavepictureinpicture load loadeddata loadedmetadata loadend loading loadingdone loadingerror loadstart
lostpointercapture mark message messageerror midimessage mousedown mouseenter mouseleave mousemove
mouseout mouseover mouseup mute navigate navigateerror navigatesuccess negotiationneeded offline online
open orientationchange pagehide pagereveal pageshow pageswap paste pause payerdetailchange
paymentmethodchange play playing pointercancel pointerdown pointerenter pointerleave pointerlockchange
pointerlockerror pointermove pointerout pointerover pointerrawupdate pointerup popstate processorerror
progress ratechange readystatechange rejectionhandled release remove removesourcebuffer removetrack reset
resize resourcetimingbufferfull resume scroll scrollend scrollsnapchange scrollsnapchanging
securitypolicyviolation seeked seeking select selectedcandidatepairchange selectionchange selectstart
shippingaddresschange shippingoptionchange show signalingstatechange slotchange sourceclose sourceended
sourceopen stalled start statechange stop storage submit success suspend timeout timeupdate toggle
tonechange touchcancel touchend touchmove touchstart track transitioncancel transitionend transitionrun
transitionstart unhandledrejection unload unmute update updateend updatefound updatestart upgradeneeded
versionchange visibilitychange voiceschanged volumechange waiting waitingforkey webglcontextcreationerror
webglcontextlost webglcontextrestored webkitAnimationEnd webkitAnimationIteration webkitAnimationStart
webkitTransitionEnd webkitanimationend webkitanimationiteration webkitanimationstart webkittransitionend
wheel
`.trim().split(/\s+/u));
}

let reserved: ReadonlySet<string> | undefined;

export function is_reserved_native_event(event: string): boolean {
  return (reserved ??= reserved_platform_events()).has(event) || authored_event_selectors().some(entry => entry.event === event);
}
