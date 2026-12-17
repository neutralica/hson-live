import { graft } from "../../dist/api/livetree/creation/graft.js";
import { hsonLiveMap, hsonLiveTree } from "../../dist/index.js";
import { eventOwner } from "../../dist/api/livetree/closed/browser-events.js";
import { admitEventCut } from "../../dist/api/livemap/closed/events-core.js";
import { decodeEvent, encodeEvent } from "../../dist/api/livemap/closed/event-terms.js";

function check(condition, message) {
  if (!condition) throw new Error(message);
}

const wait = milliseconds => new Promise(resolve => setTimeout(resolve, milliseconds));

function checkNativeScalarBrowserDifferences() {
  const button = document.body.appendChild(document.createElement("button"));
  const frame = document.body.appendChild(document.createElement("iframe"));
  const checkbox = document.body.appendChild(document.createElement("input"));
  checkbox.type = "checkbox";
  const tree = graft(button, { unsafe: false });
  const inputTree = graft(checkbox, { unsafe: false });
  const failures = [], calls = [];
  const onError = error => {
    if (error.error?.message.includes("could not extract Event arguments")) {
      failures.push(error.error.cause.message);
      error.preventDefault();
    }
  };
  window.addEventListener("error", onError);
  tree.actions.define("TAKE", (_, args) => calls.push(args.materialize()));
  try {
    const pointer = tree.listen.event("<hson:event on:pointer:move num:argument_x=^{pointer.pageX} num:argument_y=^{pointer.pageY} {local:TAKE(<'x' ^{argument_x} 'y' ^{argument_y}>)}>");
    const click = tree.listen.event("<hson:event on:click num:argument_x=^{click.pageX} num:argument_y=^{click.pageY} {local:TAKE(<'x' ^{argument_x} 'y' ^{argument_y}>)}>");
    const foreign = frame.contentWindow;
    for (const occurrence of [
      new MouseEvent("click", { clientX: 46, clientY: 22 }),
      new foreign.MouseEvent("click", { clientX: 52, clientY: 17 }),
      new PointerEvent("pointermove", { clientX: 21, clientY: 18 }),
    ]) {
      const { pageX, pageY } = occurrence;
      Object.defineProperty(occurrence, "pageX", { get() { throw Error("Own coordinate accessor ran."); } });
      button.dispatchEvent(occurrence);
      check(calls.at(-1)?.x === pageX && calls.at(-1)?.y === pageY, "Qualified page coordinates differ from the native values.");
    }
    let activation;
    button.addEventListener("click", event => { activation = [event.pageX, event.pageY]; }, { once: true });
    button.click();
    check(calls.length === 4 && calls.at(-1).x === activation[0] && calls.at(-1).y === activation[1],
      "Native button activation did not supply page coordinates.");
    const fakeClick = new UIEvent("click");
    Object.defineProperty(fakeClick, "pageX", { value: 46 });
    button.dispatchEvent(fakeClick);
    check(calls.length === 4 && failures.length === 1, "A UIEvent passed MouseEvent qualification.");
    click.off();
    pointer.off();

    let input;
    const observed = inputTree.listen.onInput(event => { input = event; });
    checkbox.click();
    check(input?.type === "input", "The input convenience did not forward a native checkbox occurrence.");
    observed.off();

    const motion = tree.listen.event("<hson:event on:device:motion data:argument_x=^{device.acceleration.x} data:argument_beta=^{device.rotationRate.beta} {local:TAKE(<'x' ^{argument_x} 'beta' ^{argument_beta}>)}>");
    for (const realm of [window, foreign]) {
      let occurrence;
      try {
        occurrence = new realm.DeviceMotionEvent("devicemotion", {
          acceleration: { x: 2 }, rotationRate: { beta: 3 },
        });
      } catch { continue; }  // Some engines do not expose a constructible motion event.
      check(occurrence.acceleration?.x === 2 && occurrence.rotationRate?.beta === 3,
        "Constructed device motion must carry the fixture values.");
      Object.defineProperty(occurrence, "acceleration", { get() { throw Error("Own motion accessor ran."); } });
      window.dispatchEvent(occurrence);
      check(calls.at(-1)?.x === 2 && calls.at(-1)?.beta === 3, "The qualified motion components were lost.");
      calls.pop();
    }
    const fakeMotion = new Event("devicemotion");
    Object.defineProperty(fakeMotion, "acceleration", { value: { x: 2 } });
    window.dispatchEvent(fakeMotion);
    check(calls.length === 4 && failures.length === 2, "An ordinary object passed the device motion relationship check.");
    motion.off();

    const math = document.createElementNS("http://www.w3.org/1998/Math/MathML", "math");
    button.appendChild(math);
    const descendant = tree.listen.onCustom("math-probe", event => { input = event; });
    math.dispatchEvent(new Event("math-probe", { bubbles: true }));
    check(input?.target === math, "The HTML ancestor did not observe the bubbling MathML occurrence.");
    descendant.off();
    math.remove();
  } finally {
    window.removeEventListener("error", onError);
    tree.remove();
    inputTree.remove();
    frame.remove();
  }
}

export async function checkOrderedOccurrences() {
  checkNativeScalarBrowserDifferences();
  const element = document.body.appendChild(document.createElement("button"));
  const tree = graft(element, { unsafe: false });
  const calls = [], failures = [];
  const report = event => {
    if (event.error?.message.includes("could not extract Event arguments")) {
      event.preventDefault();
      failures.push(event.error.cause.message);
    }
  };
  window.addEventListener("error", report);
  tree.actions.define("NOTE", ({ event }, args) => calls.push([event?.type, args?.materialize()]));
  const key = (shiftKey, code = "KeyK") =>
    element.dispatchEvent(new KeyboardEvent("keydown", { code, shiftKey, cancelable: true }));
  const sample = (detail, type = "sample") =>
    element.dispatchEvent(new CustomEvent(type, { detail, cancelable: true }));
  const bind = header => {
    const args = header.includes("num:value=") ? "<'value' ^{value}>" : "";
    return tree.listen.event(`<hson:event ${header} {local:NOTE(${args})}>`);
  };
  try {
    const gates = 'when={^{key.shiftKey} IS true} when={^{key.code} IS "KeyK"}';
    let sub = bind(`on:key:down preventDefault ${gates} once`);
    check(!key(false) && !key(true, "Other") && calls.length === 0, "Earlier cancellation or source-order short circuit failed.");
    check(!key(true) && calls.length === 1 && key(true), "A mismatch consumed a later once step.");
    sub.off();

    sub = bind(`on:key:down once ${gates} preventDefault`);
    check(key(false) && key(true) && calls.length === 1, "An early once did not consume at the first arrival.");
    sub.off();

    sub = bind('on="sample" num:value=^{event.detail.value} when={^{value} IS -0} preventDefault');
    check(sample({ value: 0 }) && !sample({ value: -0 }) && Object.is(calls.at(-1)[1].value, -0), "The condition lost signed zero or local capture.");
    sub.off();

    sub = bind('on="sample" when={^{event.detail.missing?} IS null} :bad:num=^{event.detail.required} preventDefault');
    check(sample({}) && calls.length === 2 && failures.length === 0, "Optional absence compared as null or read a later step.");
    sub.off();

    sub = bind('on="sample" :bad:num=^{event.detail.required} preventDefault');
    check(sample({}) && failures.length === 1, "A failed capture reached a later effect in a condition-free declaration.");
    sub.off();
    sub = bind('on="sample" preventDefault once :bad:num=^{event.detail.required}');
    check(!sample({}) && sample({ required: 1 }) && failures.length === 2, "An earlier effect or once reservation was lost on capture failure.");
    sub.off();

    sub = bind('on="sample" preventDefault once num:value=^{event.detail.value}');
    const reentrant = new CustomEvent("sample", { cancelable: true, detail: { value: 1 } });
    reentrant.preventDefault = () => { sample({ value: 2 }); };
    // Only the nested arrival reaches once first. The outer occurrence stops
    // before its own once and capture.
    element.dispatchEvent(reentrant);
    check(calls.at(-1)[1].value === 2 && calls.length === 3, "Reentry reused a once reservation.");
    sub.off();

    sub = bind('on="sample" once num:value=^{event.detail.value} debounce="18"');
    sample({ value: 3 });
    sample({ value: 4 });
    await wait(45);
    check(calls.length === 4 && calls.at(-1)[0] === undefined && calls.at(-1)[1].value === 3,
      "A prefix once lost its queued capture or let another arrival replace it.");
    sub.off();

    sub = bind('on="sample" when={^{event.detail.pass?} IS true} num:value=^{event.detail.value} debounce="18" once');
    sample({ pass: true, value: 5 });
    sample({ pass: true, value: 6 });
    sample({ pass: false, value: 7 });
    sample({ pass: true });
    await wait(45);
    check(calls.length === 5 && calls.at(-1)[1].value === 6 && failures.length === 3,
      "An invalid or unmatched arrival displaced a valid trailing capture.");
    sub.off();

    sub = bind('on="sample" once num:value=^{event.detail.value} debounce="18"');
    sample({ value: 8 });
    sub.off();
    await wait(45);
    check(calls.length === 5, "Explicit release missed a consumed registration’s pending capture.");
  } finally {
    window.removeEventListener("error", report);
    tree.remove();
    element.remove();
  }

  const map = hsonLiveMap.create({
    point: { hson: '<x ?{page/point «x»}>' },
    page: { document: "<main/>", events: {
      point: '<hson:event on:pointer:move window when={^{pointer.shiftKey} IS true} :x:num=^{pointer.clientX}>',
    } },
  });
  const mirror = hsonLiveTree.attach(map.doc.must("page"), { mount: document.body, interactions: {} });
  try {
    window.dispatchEvent(new PointerEvent("pointermove", { clientX: 91 }));
    check(Object.keys(map.data.must("point").snap()).length === 0, "An unmatched informational Event wrote Data.");
    window.dispatchEvent(new PointerEvent("pointermove", { shiftKey: true, clientX: 12 }));
    check(map.data.must("point").snap().x === 12, "A matched informational Event lost its maintained Data write.");
  } finally { mirror.disposeAttachment(); }

  const listener = { event: "ordered-proof", target: "document", capture: false, once: false, passive: false,
    missingTarget: "throw", preventDefault: false, stopPropagation: false, stopImmediatePropagation: false };
  const primary = { id: "primary", subject: { kind: "document", library: "page" }, kind: "locus", key: "PRIMARY", listener,
    eventArgs: '[["@effect","once"],["@effect","preventDefault"],["@time","debounce",18],["@apply",[]]]' };
  const sibling = { ...primary, id: "sibling", key: "SIBLING", eventArgs: '[["@time","debounce",18],["@apply",[]]]' };
  const grant = { disclose: true, document: "page", allowed: ["PRIMARY", "SIBLING"] };
  const generation = {}, sent = [];
  const owner = eventOwner({ verify() {} }, () => true, name => sent.push(name),
    { listenerAdds: 0, listenerRemoves: 0 }, cause => { throw cause; });
  try {
    const portable = decodeEvent(encodeEvent(primary));
    let implicit;
    try {
      admitEventCut([{...primary, eventArgs: '[["@effect","once"],["value","num",1]]'}],
        {disclose: true, document: "page"}, undefined, generation);
    } catch (cause) { implicit = cause; }
    check(implicit?.message.includes("requires an explicit application"), "The economical receiver admitted implicit application.");
    const cut = admitEventCut([sibling, portable], grant, undefined, generation);
    owner.reconcile(cut, () => {});
    check(!document.dispatchEvent(new Event(listener.event, { cancelable: true })), "The economical receiver missed eager cancellation.");
    const reordered = admitEventCut([portable, sibling], grant, undefined, generation, [], cut.records);
    owner.reconcile(reordered, () => {});
    await wait(45);
    check(sent.length === 2 && sent.includes("PRIMARY") && sent.includes("SIBLING"), "A continuing receiver discarded a queued capture.");
  } finally { owner.release(); }
  return { localInvocations: calls.length, qualificationFailures: failures.length, economicalDispatches: sent.length };
}
