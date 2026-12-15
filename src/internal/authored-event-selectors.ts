import { is_reserved_native_event_name } from "./native-event-names.js";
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
  "visual-viewport": "viewport:scroll=scroll viewport:scroll:end=scrollend",
  fonts: "fonts:loading=loading fonts:loading:done=loadingdone fonts:loading:error=loadingerror",
  orientation: "orientation:change=change",
  "text-tracks": "text:track:change=change text:track:add=addtrack text:track:remove=removetrack",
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
  "cookie-store": "cookie:change=change",
  "media-devices": "media:device:change=devicechange",
  "performance": "performance:resource:timing:full=resourcetimingbufferfull",
  "service-worker-container": "service:worker:controller:change=controllerchange",
  "service-worker-message": "service:worker:message=message service:worker:message:error=messageerror",
  "speech-synthesis": "speech:voices:change=voiceschanged",
  "remote-playback": "media:remote:connect=connect media:remote:connecting=connecting media:remote:disconnect=disconnect",
  "shadow-slot": "shadow:slot:change=slotchange",
  "navigation": "navigation:entry:change=currententrychange navigation:success=navigatesuccess",
  "audio-tracks": "audio:track:change=change audio:track:add=addtrack audio:track:remove=removetrack",
  "video-tracks": "video:track:change=change video:track:add=addtrack video:track:remove=removetrack",
  "navigation-start": "navigation:start=navigate",
  "navigation-error": "navigation:error=navigateerror",
} as const satisfies Record<Exclude<NativeEventFamily, "custom">, string>;

let catalogue: ReadonlyMap<string, AuthoredEventSelector> | undefined;

function selectors(): ReadonlyMap<string, AuthoredEventSelector> {
  if (catalogue !== undefined) return catalogue;
  const rows = new Map<string, AuthoredEventSelector>();
  for (const family of Object.keys(vocabulary) as Exclude<NativeEventFamily, "custom">[]) {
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

export function is_reserved_native_event(event: string): boolean {
  return is_reserved_native_event_name(event) || authored_event_selectors().some(entry => entry.event === event);
}
