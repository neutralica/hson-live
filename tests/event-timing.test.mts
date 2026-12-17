import assert from "node:assert/strict";
import { test, type TestContext } from "node:test";
import { create_livetree } from "../src/api/livetree/creation/create-livetree.ts";
import { install_livetree_listener } from "../src/api/livetree/managers/listener-builder.ts";
import { link_node_to_el } from "../src/api/livetree/utils/node-map-helpers.ts";
import { eventOwner } from "../src/api/livetree/closed/browser-events.js";
import { hsonLiveMap } from "../src/index.ts";
import { internal_livemap_aggregate_authority } from "../src/api/livemap/livemap.internal.ts";
import { projected_value_from_hson_node } from "../src/core/projected-value-graph.ts";
import { interaction_descriptors_from_root } from "../src/internal/interaction-partitions.ts";
import { decode_hson_data_internal } from "../src/api/data/hson-data.ts";
import { admitEventCut, fromEventCarrier, type ClosedEventSpec } from "../src/api/livemap/closed/events-core.js";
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
  const grant = { disclose: true, document: "page" };
  assert.throws(() => admitEventCut([restored], grant, undefined, {}), /Obsolete canonical Event controls/);
  const ordered = { ...spec, listener: { ...baseListener, target: "document" },
    eventArgs: '[["@effect","preventDefault"],["@time","debounce",10],["@apply",[]]]' };
  const cut = admitEventCut([decodeEvent(encodeEvent(ordered))], grant, undefined, {});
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

test("economical Event reorder failures can restore continuing registrations and pending captures", t => {
  const advance = withClock(t);
  const original = Object.getOwnPropertyDescriptor(globalThis, "document");
  const target = new EventTarget();
  Object.defineProperty(globalThis, "document", { configurable: true, value: target });
  t.after(() => {
    if (original === undefined) Reflect.deleteProperty(globalThis, "document");
    else Object.defineProperty(globalThis, "document", original);
  });
  const listener = { ...DOCUMENT_CLICK_LISTENER, target: "document" } as const;
  const make = (name: string): ClosedEventSpec => ({ id: name, key: name, kind: "locus", listener,
    subject: { kind: "document", library: "page" }, eventArgs: '[["@time","debounce",10],["@apply",[]]]' });
  const grant = { disclose: true, document: "page" }, generation = {};
  const initial = admitEventCut([make("A"), make("B")], grant, undefined, generation);
  const next = admitEventCut([make("B"), make("A")], grant, undefined, generation, [], initial.records);
  const calls: string[] = [];
  const owner = eventOwner({ verify() {} }, () => true, (name: string) => calls.push(name),
    { listenerAdds: 0, listenerRemoves: 0 }, (cause: unknown) => { throw cause; });
  t.after(() => owner.release());
  owner.reconcile(initial, () => {});
  target.dispatchEvent(new Event("click"));
  assert.throws(() => owner.reconcile(next, () => { throw new Error("fence"); }), /fence/);
  owner.reconcile(initial, () => {});
  advance(10);
  assert.deepEqual(calls.splice(0), ["A", "B"]);

  const originalAdd = target.addEventListener;
  target.addEventListener = () => { throw new Error("native add"); };
  assert.throws(() => owner.reconcile(next, () => {}), /native add/);
  target.addEventListener = originalAdd;
  owner.reconcile(next, () => {});
  target.dispatchEvent(new Event("click"));
  advance(10);
  assert.deepEqual(calls, ["B", "A"]);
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
  const common = { subject: { library: "page", kind: "document" }, kind: "locus" } as const;
  const listener = { ...DOCUMENT_CLICK_LISTENER, target: "document" } as const;
  const first = { ...common, id: "first", key: "FIRST", listener, payload: '"before"' };
  const later = { ...common, id: "later", key: "LATER", listener, eventArgs: '[["@time","debounce",40],["@effect","once"],["@apply",[]]]' };
  const rate = { ...common, id: "rate", key: "RATE",
    listener, eventArgs: '[["@time","throttle",100],["@apply",[]]]' };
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
  t.mock.method(target, "addEventListener", (type: string, callback: EventListener, options: AddEventListenerOptions) => {
    EventTarget.prototype.addEventListener.call(target, type, callback, options);
    target.dispatchEvent(new Event(type));
  });
  const next = admitEventCut([{ ...first, payload: '"after"' }, later, rate, last], grant, undefined, generation,
    undefined, initial.records);
  owner.reconcile(next, fence);
  assert.deepEqual(metrics, { listenerAdds: 8, listenerRemoves: 4 });
  advance(25);
  assert.deepEqual(calls.at(-1), ["LATER", undefined]);
  target.dispatchEvent(new Event("click"));
  advance(40);
  assert.deepEqual(calls.slice(3), [["LATER", undefined], ["FIRST", '"after"'], ["LAST", undefined]]);
  assert.equal(owner.size, 4);
  owner.release();
  assert.equal(metrics.listenerAdds, metrics.listenerRemoves);
});

test("closed recovery renews a listener after uncertain native detachment", t => {
  const target = new EventTarget();
  const restore = Object.getOwnPropertyDescriptor(globalThis, "document");
  Object.defineProperty(globalThis, "document", { configurable: true, value: target });
  t.after(() => {
    if (restore === undefined) Reflect.deleteProperty(globalThis, "document");
    else Object.defineProperty(globalThis, "document", restore);
  });
  const spec = (id: string): ClosedEventSpec => ({
    id, key: id, subject: { library: "page", kind: "document" }, kind: "locus",
    listener: { ...DOCUMENT_CLICK_LISTENER, target: "document" },
  });
  const grant = { disclose: true, document: "page" }, generation = {};
  const [a, b] = [spec("A"), spec("B")];
  const once = { ...spec("ONCE"), eventArgs: '[["@effect","once"],["@apply",[]]]' };
  const initial = admitEventCut([a, b, once], grant, undefined, generation);
  const reversed = admitEventCut([b, a, once], grant, undefined, generation, undefined, initial.records);
  const calls: string[] = [];
  const errors: unknown[] = [];
  const owner = eventOwner({ verify() {} }, () => true, (name: string) => calls.push(name),
    { listenerAdds: 0, listenerRemoves: 0 }, (cause: unknown) => errors.push(cause));
  t.after(() => owner.release());
  const fence = () => {};
  owner.reconcile(initial, fence);
  const view = Object.defineProperty({}, "EventTarget", { get() { throw new Error("native fallback unavailable"); } });
  Object.defineProperty(target, "defaultView", { configurable: true, value: view });
  const refusal = t.mock.method(target, "removeEventListener", (event: string, callback: EventListener, capture: boolean) => {
    EventTarget.prototype.removeEventListener.call(target, event, callback, capture);
    throw new Error("native removal interrupted");
  });
  target.dispatchEvent(new Event("click"));
  assert.deepEqual(calls.splice(0), ["A", "B", "ONCE"]);
  assert.match(String(errors[0]), /native fallback unavailable/);
  assert.throws(() => owner.reconcile(reversed, fence), /native fallback unavailable/);
  refusal.mock.restore();
  Reflect.deleteProperty(target, "defaultView");
  owner.reconcile(initial, fence);
  target.dispatchEvent(new Event("click"));
  assert.deepEqual(calls, ["A", "B"]);
});

test("closed Events keep shared local information when executable application is withheld", t => {
  const original = Object.getOwnPropertyDescriptor(globalThis, "document");
  const target = new EventTarget();
  Object.defineProperty(globalThis, "document", { configurable: true, value: target });
  t.after(() => {
    if (original === undefined) Reflect.deleteProperty(globalThis, "document");
    else Object.defineProperty(globalThis, "document", original);
  });
  const map = hsonLiveMap.create({
    page: { document: "<main/>", events: {
      sample: '<hson:event on="sample" num:n=^{event.detail.n} {local:TRACK(^{n})} when={^{n} IS 7} :n:num=^{n}>',
    } },
  });
  const aggregate = internal_livemap_aggregate_authority(map);
  const [authored] = interaction_descriptors_from_root(projected_value_from_hson_node(
    aggregate.systemRoot(aggregate.interactionSystem()))).map(fromEventCarrier);
  const canonical = { ...authored, eventArgs: JSON.stringify([
    ["@bind", ["n", "num", "@literal", 7]], ["@apply", ["n"]],
    ["@when", 7, "@local", "n", [], false], ["n", "num", "@local", "n", [], false],
  ]) };
  const reported: unknown[] = [], delivered: unknown[] = [];
  let execute = true;
  const owner = eventOwner({ verify() {} }, () => true, () => {},
    { listenerAdds: 0, listenerRemoves: 0 }, (cause: unknown) => reported.push(cause), {
      ready: () => true, mayApply: () => execute, mayPublish: () => true,
      invoke: (_record: unknown, payload: string) => delivered.push(["apply", decode_hson_data_internal(payload).materialize()]),
      publish: (_record: unknown, payload: string) => delivered.push(["publish", decode_hson_data_internal(payload).materialize()]),
    });
  t.after(() => owner.release());
  for (const spec of [canonical, authored]) {
    const cut = admitEventCut([spec], { document: "page", disclose: true, browserLocal: () => true }, undefined, {});
    owner.reconcile(cut, () => {});
    for (const allowed of [true, false]) {
      execute = allowed;
      delivered.length = 0;
      target.dispatchEvent(new CustomEvent("sample", { detail: { n: 7 } }));
      assert.deepEqual(reported, []);
      assert.deepEqual(delivered, allowed ? [["apply", [[7]]], ["publish", { n: 7 }]] : [["publish", { n: 7 }]]);
    }
    owner.release();
  }
});
