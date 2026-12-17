import { hsonLiveMap } from "../../dist/api/livemap/index.js";
import { hsonLiveTree } from "../../dist/api/livetree/index.js";
import { graft } from "../../dist/api/livetree/creation/graft.js";

const check = (ok, message) => { if (!ok) throw new Error(message); };
const dispatch = (target, type, realm = window) => target.dispatchEvent(new realm.Event(type));
const nextTask = () => new Promise(resolve => setTimeout(resolve, 40));
const throws = (operation, pattern) => {
  try { operation(); }
  catch (error) { if (pattern.test(String(error))) return; throw error; }
  throw new Error("Expected refusal " + pattern);
};

export async function checkEventCompletion() {
  const frame = document.body.appendChild(document.createElement("iframe"));
  const view = frame.contentWindow;
  const doc = view.document;
  doc.body.innerHTML = "<main><video id=video></video><button id=one></button><button id=two></button></main>";
  const host = doc.querySelector("main"), media = doc.querySelector("video");
  const subject = graft(host, { unsafe: false });
  const video = subject.find.must.byId("video");
  const deliveries = [];
  subject.actions.define("RECORD", (context, data) => deliveries.push([context.subject.dom.el(), data?.materialize()]));
  const placements = {};
  try {
    const root = host.attachShadow({ mode: "open" });
    const slot = root.appendChild(doc.createElement("slot"));
    const specimens = [
      [subject, view.cookieStore, "change", "on:cookie:change cookieStore"],
      [subject, view.navigator.mediaDevices, "devicechange", "on:media:device:change mediaDevices"],
      [subject, view.performance, "resourcetimingbufferfull", "on:performance:resource:timing:full performance num:argument_value=^{performance.currentTarget.timeOrigin}", view.performance.timeOrigin],
      [subject, view.navigator.serviceWorker, "message", "on:service:worker:message serviceWorker str:argument_value=^{serviceWorker.data.status}", "active"],
      [subject, view.speechSynthesis, "voiceschanged", "on:speech:voices:change speechSynthesis bool:argument_value=^{speech.currentTarget.speaking}", view.speechSynthesis?.speaking],
      [video, media.remote, "connecting", "on:media:remote:connecting remotePlayback str:argument_value=^{media.currentTarget.state}", media.remote?.state],
      [video, media.audioTracks, "change", "on:audio:track:change audioTracks num:argument_value=^{audioTracks.currentTarget.length}", media.audioTracks?.length],
      [video, media.videoTracks, "change", "on:video:track:change videoTracks num:argument_value=^{videoTracks.currentTarget.length}", media.videoTracks?.length],
      [subject, view.navigation, "currententrychange", "on:navigation:entry:change navigation bool:argument_value=^{navigation.currentTarget.canGoBack}", view.navigation?.canGoBack],
      [subject, slot, "slotchange", "on:shadow:slot:change shadowRoot str:argument_value=^{slot.currentTarget.mode}", "open"],
    ];
    for (const [owner, target, type, head, expected] of specimens) {
      const argument = head.includes(":argument_value=") ? "<'value' ^{argument_value}>" : "";
      const source = "<hson:event " + head + " {local:RECORD(" + argument + ")}>";
      const placement = head.split(" ")[1];
      placements[placement] = target ? "delivered" : "unavailable";
      if (!target) {
        throws(() => owner.listen.event(source), /placement is unavailable/);
        continue;
      }
      const count = deliveries.length;
      const sub = owner.listen.event(source);
      dispatch(host, type, view);
      const event = type === "message" ? new view.MessageEvent(type, { data: { status: "active" } })
        : new view.Event(type, { bubbles: target === slot });
      target.dispatchEvent(event);
      check(deliveries.length === count + 1 && deliveries.at(-1)[0] === owner.dom.el()
        && deliveries.at(-1)[1]?.value === expected, "Wrong exact delivery for " + head);
      sub.off();
      target.dispatchEvent(event);
      check(deliveries.length === count + 1, "Released placement delivered " + placement);
    }

    const fonts = subject.listen.event("<hson:event on:fonts:loading:done fonts str:argument_family=^{fonts.fontfaces.0.family} {local:RECORD(<'family' ^{argument_family}>)}>");
    const beforeFont = deliveries.length;
    if (typeof view.FontFaceSetLoadEvent === "function") {
      const face = new view.FontFace("EV test font", 'local("Arial")');
      doc.fonts.dispatchEvent(new view.FontFaceSetLoadEvent("loadingdone", { fontfaces: [face] }));
      check(deliveries.length === beforeFont + 1 && deliveries.at(-1)[1].family === face.family, "FontFaceSetLoadEvent capture failed.");
    }
    fonts.off();
    const beforeTrack = deliveries.length;
    const tracks = video.listen.event("<hson:event on:text:track:add textTracks native:t=^{textTracks.track} str:argument_label=^{t.label} {local:RECORD(<'label' ^{argument_label}>)}>");
    media.addTextTrack("captions", "EV test track", "en");
    await nextTask();
    check(deliveries.length === beforeTrack + 1 && deliveries.at(-1)[1].label === "EV test track", "Native TrackEvent did not project.");
    tracks.off();

    let old = 0, replacement = 0;
    const first = matchMedia("(min-width: 0px)");
    const second = view.matchMedia("(min-width: 0px)");
    Object.defineProperty(first, "addEventListener", { value() { throw new Error("shadowed add"); } });
    Object.defineProperty(first, "removeEventListener", { value() { throw new Error("shadowed remove"); } });
    const source = subject.listen.borrow("MediaQueryList", first);
    const original = source.on("change", event => { check(event.currentTarget === first, "Wrong borrowed instance."); old++; });
    throws(() => source.on("change", () => {}), /one registration/);
    dispatch(second, "change", view);
    dispatch(first, "change");
    original.off();
    original.off();
    const next = subject.listen.once().borrow("MediaQueryList", second).on("change", () => {
      replacement++;
      dispatch(second, "change", view);
    });
    dispatch(first, "change");
    dispatch(second, "change", view);
    dispatch(second, "change", view);
    next.off();
    check(old === 1 && replacement === 1, "Exact replacement or native once reentry failed.");
    throws(() => subject.listen.borrow("MediaQueryList", { matches: true }).on("change", () => {}), /native MediaQueryList/);
    throws(() => subject.listen.borrow("MediaQueryList", new view.EventTarget()).on("change", () => {}), /native MediaQueryList/);
    throws(() => subject.listen.borrow("AbortSignal", first).on("abort", () => {}), /native AbortSignal/);
    throws(() => subject.listen.borrow("MediaQueryList", first).on("message", () => {}), /Unsupported borrowed Event/);
    throws(() => subject.listen.until({ aborted: false }), /native AbortSignal/);
    const NativeQuery = view.MediaQueryList;
    try {
      view.MediaQueryList = class extends view.EventTarget { get matches() { return true; } };
      throws(() => subject.listen.borrow("MediaQueryList", new view.MediaQueryList()).on("change", () => {}), /native MediaQueryList/);
    } finally { view.MediaQueryList = NativeQuery; }

    const life = new AbortController();
    life.signal.addEventListener("abort", event => event.stopImmediatePropagation());
    const prior = deliveries.length;
    const builder = subject.listen;
    builder.until(life.signal).event("<hson:event on:click once debounce=\"15\" {local:RECORD()}>");
    dispatch(host, "click", view);
    life.abort();
    await nextTask();
    check(deliveries.length === prior, "Public lifetime failed to retire a queued prefix once.");
    builder.until(life.signal).event("pre-abort bypasses declaration resolution").off();
    builder.until(life.signal).borrow("MessagePort", first).on("message", () => {}).off();
    builder.onClick(() => replacement++).off();

    let observed = 0;
    const observedSignal = new view.AbortController();
    subject.listen.borrow("AbortSignal", observedSignal.signal).on("abort", () => observed++);
    subject.listen.until(observedSignal.signal).borrow("AbortSignal", observedSignal.signal).on("abort", () => observed += 100);
    observedSignal.abort();
    subject.listen.borrow("AbortSignal", observedSignal.signal).on("abort", () => observed += 100);
    check(observed === 1, "Abort observer replayed or survived its identical lifetime.");

    const channel = new MessageChannel();
    const nativeMessages = [];
    const borrowedMessages = [];
    try {
      const lifetime = new view.AbortController();
      channel.port1.addEventListener("message", event => nativeMessages.push(event.data));
      subject.listen.borrow("MessagePort", channel.port1).until(lifetime.signal)
        .on("message", event => borrowedMessages.push(event.data));
      channel.port2.postMessage("queued");
      await nextTask();
      check(nativeMessages.length === 0 && borrowedMessages.length === 0, "Borrow started the MessagePort.");
      channel.port1.start();
      for (let i = 0; i < 10 && !nativeMessages.length; i++) await nextTask();
      check(nativeMessages[0] === "queued" && borrowedMessages[0] === "queued", "Started port did not deliver.");
      lifetime.abort();
      channel.port2.postMessage("owner");
      for (let i = 0; i < 10 && nativeMessages.length < 2; i++) await nextTask();
      check(nativeMessages[1] === "owner" && borrowedMessages.length === 1, "Retirement operated the MessagePort.");
    } finally { channel.port1.close(); channel.port2.close(); }

    const sample = [
      ["Animation", new view.Animation(), "finish"],
      ["Performance", view.performance, "resourcetimingbufferfull"],
      ["FileReader", new view.FileReader(), "loadend"],
      ["XMLHttpRequest", new view.XMLHttpRequest(), "progress"],
      ["XMLHttpRequestUpload", new view.XMLHttpRequest().upload, "progress"],
      ["TextTrackList", media.textTracks, "change"],
      ["ShadowRoot", root, "slotchange"],
    ];
    for (const [name, instance, type] of sample) {
      let count = 0;
      const sub = subject.listen.borrow(name, instance).on(type, () => count++);
      dispatch(instance, type, view);
      sub.off();
      dispatch(instance, type, view);
      check(count === 1, "Executable listener missed " + name);
    }

    const realmNative = view.EventTarget.prototype;
    const nativeAdd = realmNative.addEventListener;
    const nativeRemove = realmNative.removeEventListener;
    const reentrant = new AbortController();
    const reentered = view.matchMedia("(min-width: 0px)");
    let duringAdd = 0;
    realmNative.addEventListener = function (...args) {
      Reflect.apply(nativeAdd, this, args);
      if (this === reentered) dispatch(this, "change", view);
    };
    try {
      const accepted = subject.listen.once().borrow("MediaQueryList", reentered).on("change", () => duringAdd++);
      check(duringAdd === 0, "An unaccepted borrowed registration invoked a callback.");
      dispatch(reentered, "change", view);
      dispatch(reentered, "change", view);
      check(duringAdd === 1, "Reentrant add consumed a borrowed once registration.");
      accepted.off();
    } finally { realmNative.addEventListener = nativeAdd; }
    realmNative.addEventListener = function (type, callback, options) {
      if (this === reentered) reentrant.abort();
      return nativeAdd.call(this, type, callback, options);
    };
    try {
      subject.listen.until(reentrant.signal).borrow("MediaQueryList", reentered).on("change", () => observed += 1000).off();
    } finally { realmNative.addEventListener = nativeAdd; }
    dispatch(reentered, "change", view);
    let attempts = 0;
    realmNative.removeEventListener = function (...args) {
      if (this === reentered && ++attempts === 1) {
        dispatch(reentered, "change", view);
        throw new Error("controlled removal refusal");
      }
      return Reflect.apply(nativeRemove, this, args);
    };
    try {
      const retry = subject.listen.borrow("MediaQueryList", reentered).on("change", () => observed += 1000);
      throws(() => retry.off(), /controlled removal refusal/);
      dispatch(reentered, "change", view);
      retry.off();
      check(attempts === 2 && observed === 1, "Reentry or retry resurrected a listener.");
    } finally { realmNative.removeEventListener = nativeRemove; }

    const group = subject.findAll.byTag("button").listen.borrow("MediaQueryList", second).on("change", () => observed++);
    dispatch(second, "change", view);
    check(observed === 3, "A selected tree did not own its borrowed registration.");
    group.off();
    subject.listen.borrow("MediaQueryList", second).on("change", () => observed += 100);
    subject.remove();
    dispatch(second, "change", view);
    check(observed === 3, "Removed graft retained native delivery.");
    const map = hsonLiveMap.create({ page: { document: "<aside/>" } });
    const attached = hsonLiveTree.attach(map.doc.must("page"), { mount: document.body });
    try {
      attached.listen.borrow("MediaQueryList", second).on("change", () => observed++);
      dispatch(second, "change", view);
      check(observed === 4, "Attachment did not own the borrowed registration.");
      attached.disposeAttachment();
      dispatch(second, "change", view);
      check(observed === 4, "Disposed attachment retained native delivery.");
    } finally { attached.disposeAttachment(); }
    return { placements, borrowedSamples: sample.map(([name]) => name), retired: true };
  } finally {
    subject.remove();
    frame.remove();
  }
}

export function watchPageSwap(report) {
  const container = document.body.appendChild(document.createElement("main"));
  const tree = graft(container, { unsafe: false });
  const result = { constructor: typeof globalThis.PageSwapEvent, historyEntry: typeof globalThis.NavigationHistoryEntry };
  tree.actions.define("SWAP", (_, data) => { result.hson = data.materialize(); });
  window.addEventListener("pageswap", event => {
    const { activation } = event;
    result.native = {
      type: activation?.navigationType,
      to: activation?.entry?.url,
      from: activation?.from?.url,
      windowTarget: event.target === window,
      documentTarget: event.target === document,
      trusted: event.isTrusted,
      entryGetters: activation?.entry ? Object.fromEntries(["url", "index", "sameDocument"].map(key => [
        key, String(Object.getOwnPropertyDescriptor(Object.getPrototypeOf(activation.entry), key)?.get),
      ])) : {},
    };
    if (activation?.entry) Object.defineProperty(activation.entry, "url", { value: "shadowed", configurable: true });
  });
  tree.listen.event("<hson:event on:page:swap native:entry=^{page.activation.entry?} str:argument_type=^{page.activation.navigationType?} data:argument_to=^{entry.url?} data:argument_from=^{page.activation.from.url?} {local:SWAP(<'type' ^{argument_type?} 'to' ^{argument_to?} 'from' ^{argument_from?}>)}>");
  window.addEventListener("pageswap", () => report(result));
  return result;
}
