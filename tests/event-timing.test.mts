import assert from "node:assert/strict";
import { test, type TestContext } from "node:test";
import { create_livetree } from "../src/api/livetree/creation/create-livetree.ts";
import { install_livetree_listener } from "../src/api/livetree/managers/listener-builder.ts";
import { link_node_to_el } from "../src/api/livetree/utils/node-map-helpers.ts";
import { eventOwner } from "../src/api/livetree/closed/browser-events.js";
import { admitEventCut } from "../src/api/livemap/closed/events-core.js";
import { decodeEvent, encodeEvent } from "../src/api/livemap/closed/event-terms.js";
import { DOCUMENT_CLICK_LISTENER } from "../src/internal/listener-config.ts";
import { FakeElement } from "./helpers/fake-document.mts";
import { retained_subject } from "./helpers/retained-livetree-subject.mts";

function withClock(t: TestContext) {
  let now = 0;
  t.mock.method(performance, "now", () => now);
  t.mock.timers.enable({ apis: ["setTimeout"] });
  return (duration: number) => {
    now += duration;
    t.mock.timers.tick(duration);
  };
}

function mountedButton(t: TestContext) {
  const tree = create_livetree({ $_tag: "button", $_content: [] });
  const target = new FakeElement("button");
  link_node_to_el(retained_subject(tree), target as unknown as Element);
  t.after(() => tree.remove());
  return { tree, target };
}

test("trailing debounce captures synchronously, selects the latest valid occurrence, and consumes once on delivery", t => {
  const advance = withClock(t);
  const { tree, target } = mountedButton(t);
  const captures = new Map<Event, () => string | undefined>();
  const delivered: Array<[string, Event | undefined]> = [];
  const invoke = (capture: string, event: Event | undefined) => {
    delivered.push([capture, event]);
    emit(() => "reentered during Action");
  };
  const emit = (capture: () => string | undefined) => {
    const event = new Event("click", { cancelable: true });
    captures.set(event, capture);
    target.dispatchEvent(event);
    captures.delete(event);
    return event;
  };
  let consumed = 0;
  const sub = install_livetree_listener(tree, {
    ...DOCUMENT_CLICK_LISTENER, once: true, preventDefault: true, timing: { kind: "debounce", milliseconds: 40 },
  }, (event, _consumeOnce, _observeRetirement, dispatch) => {
    const capture = captures.get(event)?.();
    if (capture !== undefined) dispatch(capture, invoke);
  }, { onNativeOnce: () => { consumed++; } });
  t.after(() => sub.off());
  assert.equal(emit(() => "first").defaultPrevented, true);
  advance(20);
  assert.equal(emit(() => {
    assert.equal(emit(() => "latest").defaultPrevented, true);
    return "older reentrant capture";
  }).defaultPrevented, true);
  advance(20);
  assert.equal(emit(() => undefined).defaultPrevented, true);
  assert.deepEqual(delivered, []);
  assert.equal(consumed, 0);
  advance(20);
  assert.deepEqual(delivered, [["latest", undefined]]);
  assert.equal(consumed, 1);
  assert.equal(emit(() => "after once").defaultPrevented, false);
});

test("a reentrant debounce capture wins over an older operand read and teardown cancels its timer", t => {
  const advance = withClock(t);
  const { tree, target } = mountedButton(t);
  const first = new Event("click"), second = new Event("click");
  const delivered: string[] = [];
  const invoke = (capture: string) => { delivered.push(capture); };
  const install = () => install_livetree_listener(tree, {
    ...DOCUMENT_CLICK_LISTENER, timing: { kind: "debounce", milliseconds: 20 },
  }, (event, _consumeOnce, _observeRetirement, dispatch) => {
    if (event === first) {
      target.dispatchEvent(second);
      dispatch("older operand", invoke);
    } else dispatch("newer operand", invoke);
  });
  const sub = install();
  t.after(() => sub.off());
  target.dispatchEvent(first);
  advance(20);
  assert.deepEqual(delivered, ["newer operand"]);
  target.dispatchEvent(second);
  sub.off();
  const replacement = install();
  t.after(() => replacement.off());
  advance(50);
  assert.deepEqual(delivered, ["newer operand"]);
  target.dispatchEvent(second);
  tree.remove();
  advance(30);
  assert.deepEqual(delivered, ["newer operand"]);
});

test("leading throttle reserves before action reentry, applies native modifiers immediately and has independent attachment state", t => {
  const advance = withClock(t);
  const buttons = [mountedButton(t), mountedButton(t)];
  const calls: Event[] = [];
  const captures: Event[] = [];
  for (const { tree, target } of buttons) {
    const invoke = (capture: Event, event: Event | undefined) => {
      assert.equal(capture, event);
      calls.push(capture);
      assert.equal(target.dispatchEvent(new Event("click", { cancelable: true })), false);
    };
    const sub = install_livetree_listener(tree, {
      ...DOCUMENT_CLICK_LISTENER, preventDefault: true, timing: { kind: "throttle", milliseconds: 16 },
    }, (event, _consumeOnce, _observeRetirement, dispatch) => {
      captures.push(event);
      dispatch(event, invoke);
    });
    t.after(() => sub.off());
  }
  const first = new Event("click", { cancelable: true }), second = new Event("click", { cancelable: true });
  assert.equal(buttons[0]!.target.dispatchEvent(first), false);
  assert.equal(buttons[1]!.target.dispatchEvent(second), false);
  assert.deepEqual(calls, [first, second]);
  assert.deepEqual(captures, [first, second]);
  advance(15);
  assert.equal(buttons[0]!.target.dispatchEvent(new Event("click", { cancelable: true })), false);
  assert.deepEqual(calls, [first, second]);
  advance(1);
  assert.deepEqual(calls, [first, second]);
  const later = new Event("click", { cancelable: true });
  assert.equal(buttons[0]!.target.dispatchEvent(later), false);
  assert.deepEqual(calls, [first, second, later]);
  assert.deepEqual(captures, [first, second, later]);
});

test("closed timed descriptors retain their portable option order and deferred dispatch follows release", t => {
  const advance = withClock(t);
  const original = Object.getOwnPropertyDescriptor(globalThis, "document");
  const target = new EventTarget();
  Object.defineProperty(globalThis, "document", { configurable: true, value: target });
  t.after(() => {
    if (original === undefined) Reflect.deleteProperty(globalThis, "document");
    else Object.defineProperty(globalThis, "document", original);
  });
  const { timing: _absent, ...baseListener } = DOCUMENT_CLICK_LISTENER;
  const spec = { id: "click", subject: { library: "page", kind: "document" }, listener: {
    ...baseListener, target: "document", preventDefault: true, timing: { milliseconds: 10, kind: "debounce" },
  }, kind: "locus", key: "RUN" };
  const legacy = { ...spec, listener: { ...baseListener, target: "document", preventDefault: true } };
  const legacyTerm = encodeEvent(legacy);
  assert.deepEqual(decodeEvent(legacyTerm), legacy);
  const term = encodeEvent(spec);
  assert.equal(term.length, 8);
  const restored = decodeEvent(term);
  assert.equal(JSON.stringify(restored), JSON.stringify(spec));
  const malformed = [...term];
  malformed[7] = [0, 0];
  assert.throws(() => decodeEvent(malformed), /integer duration/);
  const cut = admitEventCut([restored], { disclose: true, document: "page" }, undefined, {});
  const calls: string[] = [];
  const owner = eventOwner({ verify() {} }, () => true, (name: string) => calls.push(name),
    { listenerAdds: 0, listenerRemoves: 0 }, (cause: unknown) => { throw cause; });
  t.after(() => owner.release());
  owner.reconcile(cut, () => {});
  const event = new Event("click", { cancelable: true });
  assert.equal(target.dispatchEvent(event), false);
  advance(5);
  assert.equal(target.dispatchEvent(new Event("click", { cancelable: true })), false);
  advance(5);
  assert.deepEqual(calls, []);
  advance(5);
  assert.deepEqual(calls, ["RUN"]);
  target.dispatchEvent(new Event("click", { cancelable: true }));
  owner.release();
  advance(20);
  assert.deepEqual(calls, ["RUN"]);
});

test("closed same-target order repairs keep an unchanged suffix's debounce, throttle and once state", t => {
  const advance = withClock(t);
  const target = new EventTarget();
  const restore = Object.getOwnPropertyDescriptor(globalThis, "document");
  Object.defineProperty(globalThis, "document", { configurable: true, value: target });
  t.after(() => {
    if (restore === undefined) Reflect.deleteProperty(globalThis, "document");
    else Object.defineProperty(globalThis, "document", restore);
  });
  const common = { subject: { library: "page", kind: "document" }, kind: "locus" };
  const listener = { ...DOCUMENT_CLICK_LISTENER, target: "document" };
  const first = { ...common, id: "first", key: "FIRST", listener, payload: '"before"' };
  const later = { ...common, id: "later", key: "LATER", payload: '"selected"',
    listener: { ...listener, once: true, timing: { kind: "debounce", milliseconds: 40 } } };
  const rate = { ...common, id: "rate", key: "RATE",
    listener: { ...listener, timing: { kind: "throttle", milliseconds: 100 } } };
  const last = { ...common, id: "last", key: "LAST", listener };
  const grant = { disclose: true, document: "page" }, generation = {};
  const initial = admitEventCut([first, later, rate, last], grant, undefined, generation);
  const calls: Array<[string, string | undefined]> = [];
  const metrics = { listenerAdds: 0, listenerRemoves: 0 };
  const owner = eventOwner({ verify() {} }, () => true,
    (name: string, payload?: string) => calls.push([name, payload]), metrics, (cause: unknown) => { throw cause; });
  t.after(() => owner.release());
  const fence = () => {};
  owner.reconcile(initial, fence);
  target.dispatchEvent(new Event("click"));
  assert.deepEqual(calls, [["FIRST", '"before"'], ["RATE", undefined], ["LAST", undefined]]);
  advance(15);
  let refusedAdd: number | undefined;
  t.mock.method(target, "addEventListener", (type: string, callback: EventListener, options: AddEventListenerOptions) => {
    EventTarget.prototype.addEventListener.call(target, type, callback, options);
    target.dispatchEvent(new Event(type));
    if (refusedAdd !== undefined && --refusedAdd === 0) throw new Error("native add interrupted");
  });
  const next = admitEventCut([{ ...first, payload: '"after"' }, later, rate, last], grant, undefined, generation,
    undefined, initial.records);
  owner.reconcile(next, fence);
  assert.deepEqual(metrics, { listenerAdds: 8, listenerRemoves: 4 });
  advance(25);
  assert.deepEqual(calls.at(-1), ["LATER", '"selected"']);
  target.dispatchEvent(new Event("click"));
  advance(40);
  assert.deepEqual(calls.slice(3), [["LATER", '"selected"'], ["FIRST", '"after"'], ["LAST", undefined]]);
  assert.equal(owner.size, 4);
  owner.release();
  assert.equal(metrics.listenerAdds, metrics.listenerRemoves);

  owner.reconcile(next, fence);
  target.dispatchEvent(new Event("click"));
  const successor = admitEventCut([{ ...first, payload: '"recovered"' }, later, rate, last], grant, undefined, generation,
    undefined, next.records);
  refusedAdd = 4;
  assert.throws(() => owner.reconcile(successor, fence), /native add interrupted/);
  const beforeRecovery = calls.length;
  owner.reconcile(successor, fence);
  advance(40);
  target.dispatchEvent(new Event("click"));
  assert.deepEqual(calls.slice(beforeRecovery), [["LATER", '"selected"'], ["FIRST", '"recovered"'], ["LAST", undefined]]);
});

test("closed recovery renews a listener after uncertain native detachment", t => {
  const target = new EventTarget();
  const restore = Object.getOwnPropertyDescriptor(globalThis, "document");
  Object.defineProperty(globalThis, "document", { configurable: true, value: target });
  t.after(() => {
    if (restore === undefined) Reflect.deleteProperty(globalThis, "document");
    else Object.defineProperty(globalThis, "document", restore);
  });
  const spec = (id: string) => ({
    id, key: id, subject: { library: "page", kind: "document" }, kind: "locus",
    listener: { ...DOCUMENT_CLICK_LISTENER, target: "document" },
  });
  const grant = { disclose: true, document: "page" }, generation = {};
  const [a, b] = [spec("A"), spec("B")];
  const initial = admitEventCut([a, b], grant, undefined, generation);
  const reversed = admitEventCut([b, a], grant, undefined, generation, undefined, initial.records);
  const calls: string[] = [];
  const owner = eventOwner({ verify() {} }, () => true, (name: string) => calls.push(name),
    { listenerAdds: 0, listenerRemoves: 0 }, (cause: unknown) => { throw cause; });
  t.after(() => owner.release());
  const fence = () => {};
  owner.reconcile(initial, fence);
  const refusal = t.mock.method(target, "removeEventListener", (event: string, callback: EventListener, capture: boolean) => {
    EventTarget.prototype.removeEventListener.call(target, event, callback, capture);
    throw new Error("native removal interrupted");
  });
  assert.throws(() => owner.reconcile(reversed, fence), /native removal interrupted/);
  refusal.mock.restore();
  owner.reconcile(initial, fence);
  target.dispatchEvent(new Event("click"));
  assert.deepEqual(calls, ["A", "B"]);
});
