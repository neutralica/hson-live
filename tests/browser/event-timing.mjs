import { graft } from "../../dist/api/livetree/creation/graft.js";
import { hsonLiveMap, hsonLiveTree } from "../../dist/index.js";

const pause = milliseconds => new Promise(resolve => setTimeout(resolve, milliseconds));
const check = (condition, message) => { if (!condition) throw new Error(message); };

async function until(condition, message) {
  for (let attempt = 0; attempt < 100 && !condition(); attempt++) await pause(5);
  check(condition(), message);
}

export async function checkAuthoredEventTiming() {
  const map = hsonLiveMap.create({
    parts: { parts: { input: {
      document: '<input hson:part event:record/>',
      events: { record: "<hson:event on:input preventDefault str:argument_value=^{input.target.value} debounce=35 once {local:RECORD(<'value' ^{argument_value}>)}>" },
    } } },
    page: { document: "<main <hson-part lib:at=parts/input/><hson-part lib:at=parts/input/><hson-part lib:at=parts/input/><hson-part lib:at=parts/input/><hson-part lib:at=parts/input/>/>" },
  });
  const calls = [];
  map.actions.define("RECORD", (context, args) => {
    calls.push({ context, value: args.materialize().value });
  });
  const page = map.doc.must("page");
  const frame = document.createElement("iframe");
  let attachment;
  try {
    const loaded = new Promise(resolve => frame.addEventListener("load", resolve, { once: true }));
    frame.srcdoc = page.render();
    document.body.append(frame);
    await loaded;
    const inner = frame.contentDocument, win = frame.contentWindow;
    const [first, sibling, replaced, retained, cancelled] = inner.querySelectorAll("input");
    const input = (element, value) => {
      element.value = value;
      return !element.dispatchEvent(new win.Event("input", { bubbles: true, cancelable: true }));
    };
    attachment = hsonLiveTree.attach(page, { adopt: inner.documentElement, interactions: {} });
    check(input(first, "initial") && input(first, "latest") && input(sibling, "sibling"),
      "Debounce deferred native preventDefault instead of applying it during each emission.");
    first.value = "mutated after dispatch";
    sibling.value = "also mutated";
    check(calls.length === 0, "Debounce invoked within native dispatch.");
    await until(() => calls.length === 2, "Debounce did not invoke each Part attachment independently.");
    const bySubject = new Map(calls.map(({ context, value }) => [context.subject.dom.el(), [value, context.event]]));
    check(bySubject.get(first)?.[0] === "latest" && bySubject.get(sibling)?.[0] === "sibling"
      && [...bySubject.values()].every(([, event]) => event === undefined),
    "Debounce did not retain the last synchronous operand snapshot without its native Event.");
    check(!input(first, "consumed") && !input(sibling, "consumed"), "Debounce once remained active after selected dispatch.");
    check(input(replaced, "replaced") && input(retained, "retained"),
      "Unused attachments shared a peer's once state.");
    page.at([1, 0, 2]).asElement().replace({ $_tag: "button", $_content: [] });
    check(!replaced.isConnected && inner.querySelector("main button") !== null,
      "The pending Event subject was never replaced.");
    await until(() => calls.length >= 3, "The unrelated input lost its pending dispatch after replacement.");
    check(calls.length === 3 && calls[2].context.subject.dom.el() === retained,
      "Replacement delivered its retired Event.");
    check(input(cancelled, "cancelled"), "The unused Debounce no longer owned its listener.");
    attachment.disposeAttachment();
    await pause(60);
    check(calls.length === 3, "A disposed attachment dispatched its pending Debounce.");
  } finally {
    attachment?.disposeAttachment();
    frame.remove();
  }

  const element = document.createElement("button");
  document.body.append(element);
  const tree = graft(element, { unsafe: false });
  const leading = [];
  const emit = x => {
    const event = new PointerEvent("pointermove", { clientX: x, cancelable: true });
    element.dispatchEvent(event);
    return event;
  };
  try {
    tree.actions.define("LEAD", ({ event }, args) => {
      leading.push({ event, x: args.materialize().x });
      if (leading.length === 1) check(emit(99).defaultPrevented, "Reentrant suppressed occurrence skipped its modifier.");
    });
    const sub = tree.listen.event("<hson:event on:pointer:move preventDefault num:argument_x=^{pointer.clientX} throttle=100 {local:LEAD(<'x' ^{argument_x}>)}>");
    try {
      emit(10);
      check(emit(11).defaultPrevented, "Suppressed native occurrence skipped preventDefault.");
      check(leading.length === 1 && leading[0].event === undefined && leading[0].x === 10,
        "Throttle failed to reserve its leading slot before Action reentry.");
      await pause(130);
      check(leading.length === 1, "Leading throttle dispatched a trailing occurrence.");
      check(emit(12).defaultPrevented && leading.length === 2 && leading[1].x === 12,
        "Throttle failed to permit a new leading occurrence after the interval.");
    } finally { sub.off(); }
  } finally { tree.remove(); element.remove(); }
}
