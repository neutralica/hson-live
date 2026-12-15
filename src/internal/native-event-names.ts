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

export function is_reserved_native_event_name(event: string): boolean {
  return (reserved ??= reserved_platform_events()).has(event);
}
