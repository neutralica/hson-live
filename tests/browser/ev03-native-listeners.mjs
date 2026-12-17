import { graft } from "../../dist/api/livetree/creation/graft.js";
import { install_livetree_listener } from "../../dist/api/livetree/managers/listener-builder.js";
import { authored_event_args, parse_authored_event } from "../../dist/internal/authored-events.js";
import { event_occurrence_policy, extract_event_arguments } from "../../dist/internal/event-argument-plan.js";
import { resolve_related_listener_target } from "../../dist/internal/native-listener-placement.js";
import { eventFingerprint } from "../../dist/api/livemap/closed/events-core.js";
import { eventOwner } from "../../dist/api/livetree/closed/browser-events.js";
import { emit_ordered_json, parse_ordered_json_text } from "../../dist/core/exact-data-codec.js";
import { encodeEvent, decodeEvent } from "../../dist/api/livemap/closed/event-terms.js";

const check = (condition, message) => { if (!condition) throw new Error(message); };
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
const dispatch = (target, type, realm = window) => target.dispatchEvent(new realm.Event(type));

export async function ev03NativeListeners() {
  const frame = document.body.appendChild(document.createElement("iframe"));
  const view = frame.contentWindow, doc = frame.contentDocument;
  doc.body.innerHTML = "<main><video id=media></video></main>";
  const host = doc.querySelector("main"), media = doc.querySelector("video");
  const tree = graft(host, { unsafe: false });
  const video = tree.find.must.byId("media");
  const seen = [];
  const record = (context, data) => seen.push([context.subject.dom.el(), data.materialize()]);
  tree.actions.define("RUN", record);
  const specimens = [
    [tree, view.visualViewport, "resize", "on:viewport:resize viewport", "width:num=^{viewport.currentTarget.width}", "width", view.visualViewport.width],
    [tree, doc.fonts, "loading", "on:fonts:loading fonts", "status:str=^{fonts.currentTarget.status}", "status", doc.fonts.status],
    [tree, view.screen.orientation, "change", "on:orientation:change orientation", "angle:num=^{orientation.currentTarget.angle}", "angle", view.screen.orientation.angle],
    [video, media.textTracks, "change", "on:text:track:change textTracks", "length:num=^{textTracks.currentTarget.length}", "length", media.textTracks.length],
    [tree, view, "resize", "on:viewport:resize", "width:num=^{viewport.currentTarget.innerWidth}", "width", view.innerWidth],
  ];
  for (const [subject, target, type, selector, argument, field, expected] of specimens) {
    const count = seen.length;
    const read = argument.slice(argument.indexOf("=") + 1);
    const sub = subject.listen.event(`<hson:event ${selector} {local:RUN(<'${field}' ${read}>)}>`);
    if (target !== view) dispatch(view, type, view);
    if (target !== host) dispatch(host, type, view);
    dispatch(target, type, view);
    check(seen.length === count + 1 && seen.at(-1)[0] === subject.dom.el() && seen.at(-1)[1][field] === expected,
      "Exact placement, cross-realm extraction or subject failed for " + selector);
    sub.off();
    dispatch(target, type, view);
    check(seen.length === count + 1, "Off did not retire " + selector);
  }

  // Ordinary own-property shadowing cannot substitute another document realm.
  Object.defineProperty(host, "ownerDocument", { value: document, configurable: true });
  Object.defineProperty(doc, "defaultView", { value: window, configurable: true });
  const exactViewport = view.visualViewport;
  try {
    const sub = tree.listen.event("<hson:event on:viewport:resize viewport num:argument_width=^{viewport.currentTarget.width} {local:RUN(<'width' ^{argument_width}>)}>");
    const count = seen.length;
    dispatch(window.visualViewport, "resize");
    dispatch(exactViewport, "resize", view);
    check(seen.length === count + 1, "A shadowed Document or realm redirected native placement.");
    sub.off();
  } finally { delete host.ownerDocument; delete doc.defaultView; }

  for (const [selector, pattern] of [
    ["on:text:track:change textTracks", /placement is unavailable/],
    ["on:click viewport", /matching Event profile/],
    ["on:orientation:change", /requires its corresponding native placement/],
    ["on:click passive active", /mutually exclusive/],
  ]) {
    let diagnosed = false;
    try { tree.listen.event(`<hson:event ${selector} {local:RUN()}>`).off(); }
    catch (cause) { diagnosed = pattern.test(String(cause)); }
    check(diagnosed, "Expected diagnostic for " + selector);
  }
  check(resolve_related_listener_target("viewport", doc.implementation.createHTMLDocument("")) === undefined, "Inactive document resolved a viewport.");

  const wheel = (target, cancelable) => {
    const ev = new view.WheelEvent("wheel", { cancelable });
    target.dispatchEvent(ev);
    return [ev.cancelable, ev.defaultPrevented];
  };
  const passive = {};
  for (const flags of ["", "active", "passive"]) {
    const sub = tree.listen.event(`<hson:event on:wheel document ${flags} preventDefault {local:RUN(<'n' ^{wheel.deltaX}>)}>`);
    passive[flags || "default"] = wheel(doc, true);
    check(wheel(doc, false).every(value => !value), "Noncancelable wheel became canceled.");
    sub.off();
  }
  check(passive.active[1] && !passive.passive[1], "Explicit passive choices were not honored.");
  const nativeDefault = event => event.preventDefault();
  doc.addEventListener("wheel", nativeDefault);
  check(passive.default[1] === wheel(doc, true)[1], "Omission diverged from the engine's native default.");
  doc.removeEventListener("wheel", nativeDefault);

  const aborted = new view.AbortController();
  aborted.abort();
  let delivered = 0, retired = 0, observation;
  const observe = (source, signal) => {
    const { listener, args, family, bindings, steps } = parse_authored_event(source);
    const unexpected = () => { throw new Error("Unexpected unresolved binding in the native lifetime witness."); };
    const { eventArgs } = authored_event_args(args, unexpected, unexpected, () => {}, family, bindings, steps);
    return install_livetree_listener(tree, listener, (event, _, __, capture, access) => {
      const data = extract_event_arguments(eventArgs, event, access);
      if (data !== null) capture(data, (_, live, observeRetirement) => {
        delivered++;
        observation = observeRetirement(() => retired++);
      });
    }, { signal, occurrence: event_occurrence_policy(eventArgs) });
  };
  const delayed = "<hson:event on:click once debounce=\"15\" {local:RUN()}>";
  observe(delayed, aborted.signal);
  dispatch(host, "click", view);
  const queued = new view.AbortController();
  queued.signal.addEventListener("abort", event => event.stopImmediatePropagation());
  observe(delayed, queued.signal);
  dispatch(host, "click", view);
  queued.abort();
  await wait(40);
  check(delivered === 0, "Aborted listener dispatched a consumed registration’s queued work.");
  const pending = new view.AbortController();
  observe("<hson:event on:click once {local:RUN()}>", pending.signal);
  dispatch(host, "click", view);
  check(delivered === 1 && observation.canDeliver(), "Once did not retain the current observation.");
  pending.abort();
  check(retired === 1 && !observation.canDeliver() && !observation.finish(), "Abort did not retire outcome observation.");

  // Exercise the closed listener owner through continuing, replaced and failed
  // preparations. Keep a native target reference to dispatch on withdrawn edges.
  let subject = document.createElement("video"), sends = 0;
  const token = {}, metrics = { listenerAdds: 0, listenerRemoves: 0 };
  const trackListener = parse_authored_event("<hson:event on:text:track:change textTracks once {host:RUN()}>").listener;
  const spec = { id: "tracks", subject: { library: "page", path: [0] }, listener: trackListener, kind: "locus", key: "RUN",
    eventArgs: emit_ordered_json(parse_ordered_json_text('[["text-tracks"],["@effect","once"],["@apply",[]]]')) };
  const legacyFingerprint = eventFingerprint({ ...spec, listener: {
    event: "change", target: "window", missingTarget: "throw", capture: true, once: false, passive: false,
    preventDefault: false, stopPropagation: true, stopImmediatePropagation: false,
  } });
  check(JSON.stringify(JSON.parse(legacyFingerprint)[1]) === '["change","window","throw",true,false,false,false,true,false]',
    "The legacy listener fields changed their reviewed fingerprint order.");
  const term = encodeEvent(spec);
  check(JSON.stringify(decodeEvent(term)) === JSON.stringify(spec), "Closed placement term did not round-trip.");
  const state = { records: [{ spec, token, operand: parse_ordered_json_text(spec.eventArgs) }] };
  const owner = eventOwner({ at: () => subject, verify() {} }, () => true, () => sends++, metrics, cause => { throw cause; });
  owner.reconcile(state, () => {});
  const prior = subject.textTracks;
  dispatch(prior, "change");
  owner.reconcile(state, () => {});
  dispatch(prior, "change");
  check(sends === 1 && metrics.listenerAdds === 1, "Continuing record reset its once state.");
  subject = document.createElement("video");
  owner.reconcile(state, () => {});
  const currentSubject = subject;
  subject = document.createElement("div");
  try { owner.reconcile(state, () => {}); throw new Error("Missing required placement accepted."); }
  catch (cause) { check(String(cause).includes("placement is unavailable"), String(cause)); }
  subject = currentSubject;
  dispatch(prior, "change");
  dispatch(subject.textTracks, "change");
  check(sends === 2 && metrics.listenerAdds === 2 && metrics.listenerRemoves === 2, "Replacement or failed preparation corrupted the listener edge.");
  owner.release();

  const trackArrival = new Promise(resolve => {
    tree.actions.define("TRACK", (_, data) => resolve(data.materialize()));
    const sub = video.listen.event("<hson:event on:text:track:add textTracks once bool:argument_trusted=^{textTracks.isTrusted} {local:TRACK(<'trusted' ^{argument_trusted}>)}>");
    media.addTextTrack("captions", "EV03 witness", "en");
    setTimeout(() => { sub.off(); resolve(undefined); }, 1000);
  });
  check((await trackArrival)?.trusted === true, "The browser's native track addition did not reach the related target.");

  const boundCount = seen.length;
  const oldViewport = tree.listen.event("<hson:event on:viewport:resize viewport num:argument_width=^{viewport.currentTarget.width} debounce=\"15\" {local:RUN(<'width' ^{argument_width}>)}>");
  dispatch(exactViewport, "resize", view);
  document.body.appendChild(host);
  dispatch(exactViewport, "resize", view);
  await wait(40);
  check(seen.length === boundCount, "The old native viewport dispatched after cross-realm adoption.");
  oldViewport.off();
  const newViewport = tree.listen.event("<hson:event on:viewport:resize viewport num:argument_width=^{viewport.currentTarget.width} {local:RUN(<'width' ^{argument_width}>)}>");
  dispatch(exactViewport, "resize", view);
  dispatch(window.visualViewport, "resize");
  check(seen.length === boundCount + 1, "Explicit reattachment did not use the new viewport.");
  newViewport.off();
  host.remove();
  frame.remove();
  return { agent: navigator.userAgent, nativePlacements: 5, trustedTrackAddition: true, passive, signal: { delivered, retired },
    closed: { sends, ...metrics } };
}
