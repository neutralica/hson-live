import { retained_historic_root } from "./helpers/retained-livetree-subject.mts";
// @hson-live-external-test
import assert from "node:assert/strict";
import type { HsonNode } from "../src/core/types.ts";
import { create_staged_livetree_in_runtime, create_livetree } from "../src/api/livetree/creation/create-livetree.ts";
import { link_node_to_el } from "../src/api/livetree/utils/node-map-helpers.ts";
import {
  disposables_drain_for_subjects,
  lifecycle_resource_counts_for_subject,
  own_disposable_for_subject,
} from "../src/api/livetree/managers/lifecycle-registry.ts";
import { create_livetree_runtime, runtime_for_tree } from "../src/api/livetree/runtime/livetree-runtime.ts";
import { create_test_event_emitter } from "./test-events.mjs";


const testEvents = create_test_event_emitter("livetree.realization-resource-ownership", undefined, import.meta.url);
let checks = 0;
async function check(name: string, run: () => void | Promise<void>): Promise<void> {
  testEvents.case_begin(name, name);
  try {
    await run();
    testEvents.case_end(name, "pass");
  } catch (error) {
    const message = error instanceof Error ? error.message : "Check failed.";
    testEvents.diagnostic(name, "assertion", message.slice(0, 1_000));
    testEvents.case_end(name, "fail");
    testEvents.terminal("fail");
    throw error;
  }
  checks += 1;
  process.stdout.write(`ok ${checks} - ${name}\n`);
}

type ListenerRecord = Readonly<{
  listener: EventListenerOrEventListenerObject;
  capture: boolean;
}>;

class RuntimeDocument {
  readonly defaultView = null;
}

class RuntimeElement {
  readonly childNodes: RuntimeElement[] = [];
  readonly parentNode = null;
  readonly nodeType = 1;
  isConnected = false;
  readonly namespaceURI = "http://www.w3.org/1999/xhtml";
  readonly ownerDocument = new RuntimeDocument();
  readonly listeners = new Map<string, Set<ListenerRecord>>();
  readonly attrs = new Map<string, string>();

  constructor(readonly localName: string) {}

  addEventListener(
    type: string,
    listener: EventListenerOrEventListenerObject | null,
    options?: boolean | AddEventListenerOptions,
  ): void {
    if (listener === null) return;
    const records = this.listeners.get(type) ?? new Set<ListenerRecord>();
    records.add({ listener, capture: typeof options === "boolean" ? options : !!options?.capture });
    this.listeners.set(type, records);
  }

  removeEventListener(
    type: string,
    listener: EventListenerOrEventListenerObject | null,
    options?: boolean | EventListenerOptions,
  ): void {
    const records = this.listeners.get(type);
    const capture = typeof options === "boolean" ? options : !!options?.capture;
    if (listener === null || records === undefined) return;
    for (const record of records) {
      if (record.listener === listener && record.capture === capture) records.delete(record);
    }
    if (records.size === 0) this.listeners.delete(type);
  }

  dispatch(type: string): void {
    for (const record of [...(this.listeners.get(type) ?? [])]) {
      if (typeof record.listener === "function") record.listener(new Event(type));
      else record.listener.handleEvent(new Event(type));
    }
  }

  querySelectorAll(): RuntimeElement[] { return []; }
  replaceChildren(): void {}
  setAttribute(name: string, value: string): void { this.attrs.set(name, value); }
  getAttribute(name: string): string | null { return this.attrs.get(name) ?? null; }
  getAttributeNames(): string[] { return [...this.attrs.keys()]; }
  removeAttribute(name: string): void { this.attrs.delete(name); }
  remove(): void { this.isConnected = false; }
}

function attach(node: HsonNode): RuntimeElement {
  const target = new RuntimeElement(node.$_tag);
  link_node_to_el(node, target as unknown as Element);
  return target;
}

await check("QUID-free standalone listeners work, dispose manually, and clean terminally", () => {
  const node: HsonNode = { $_tag: "button", $_content: [] };
  const tree = create_staged_livetree_in_runtime(node, create_livetree_runtime());
  const target = attach(node);
  let calls = 0;
  const first = tree.listen.onClick(() => { calls += 1; });
  assert.equal(node.$_meta?.quid, undefined);
  target.dispatch("click");
  assert.equal(calls, 1);
  first.off();
  target.dispatch("click");
  assert.equal(calls, 1);

  tree.listen.onClick(() => { calls += 1; });
  assert.equal(lifecycle_resource_counts_for_subject(node, runtime_for_tree(tree)).listener, 1);
  tree.remove();
  target.dispatch("click");
  assert.equal(calls, 1);
  assert.equal(target.listeners.has("click"), false);
});

await check("detach, reinsertion, and aliases preserve exact ownership", () => {
  const firstNode: HsonNode = { $_tag: "button", $_content: [] };
  const secondNode: HsonNode = { $_tag: "button", $_content: [] };
  const parent = create_livetree({ $_tag: "main", $_content: [{ $_tag: "_hson_elem", $_content: [firstNode, secondNode] }] });
  const first = create_livetree(firstNode).adoptRoots(retained_historic_root(parent));
  const alias = create_livetree(firstNode).adoptRoots(retained_historic_root(parent));
  const second = create_livetree(secondNode).adoptRoots(retained_historic_root(parent));
  const firstTarget = attach(firstNode);
  const secondTarget = attach(secondNode);
  let firstCalls = 0;
  let secondCalls = 0;
  first.listen.onClick(() => { firstCalls += 1; });
  second.listen.onClick(() => { secondCalls += 1; });

  first.detach();
  firstTarget.dispatch("click");
  parent.append(first);
  firstTarget.dispatch("click");
  assert.equal(firstCalls, 2);
  assert.equal(firstTarget.listeners.get("click")?.size, 1);

  firstTarget.dispatch("click");
  assert.equal(firstCalls, 3);
  assert.equal(lifecycle_resource_counts_for_subject(firstNode).listener, 1);

  alias.remove();
  firstTarget.dispatch("click");
  secondTarget.dispatch("click");
  assert.equal(firstCalls, 3);
  assert.equal(secondCalls, 1);
  assert.equal(secondTarget.listeners.get("click")?.size, 1);
  parent.remove();
  secondTarget.dispatch("click");
  assert.equal(secondCalls, 1);
  assert.equal(secondTarget.listeners.has("click"), false);
});

await check("standalone empty retires all descendants without retiring an independent owner", () => {
  const first: HsonNode = { $_tag: "button", $_content: [] };
  const second: HsonNode = { $_tag: "button", $_content: [] };
  const retained: HsonNode = { $_tag: "button", $_content: [] };
  const parent = create_livetree({ $_tag: "main", $_content: [{ $_tag: "_hson_elem", $_content: [first, second] }] });
  const handles = [first, second].map(node => create_livetree(node).adoptRoots(retained_historic_root(parent)));
  const independent = create_livetree(retained);
  const targets = [first, second, retained].map(attach);
  let calls = 0;
  for (const handle of [...handles, independent]) handle.listen.onClick(() => { calls += 1; });
  parent.empty();
  parent.empty();
  for (const target of targets) target.dispatch("click");
  assert.equal(calls, 1);
  assert.ok(handles.every(handle => handle.isDisposed));
  assert.ok(targets.slice(0, 2).every(target => !target.listeners.has("click")));
  assert.equal(targets[2]!.listeners.get("click")?.size, 1);
  parent.remove(); independent.remove();
});

await check("exact-subject terminal draining reaches a fixed point after isolated failure", () => {
  const node: HsonNode = { $_tag: "main", $_content: [] };
  const runtime = create_livetree_runtime();
  const tree = create_staged_livetree_in_runtime(node, runtime);
  const calls = { initial: 0, reentrant: 0, throwing: 0, following: 0 };
  const warnings: unknown[][] = [];
  const priorWarn = console.warn;

  own_disposable_for_subject(node, () => {
    calls.initial += 1;
    own_disposable_for_subject(node, () => { calls.reentrant += 1; }, "resize-observer", runtime);
  }, "listener", runtime);
  own_disposable_for_subject(node, () => {
    calls.throwing += 1;
    throw new Error("expected cleanup failure");
  }, "other", runtime);
  own_disposable_for_subject(node, () => { calls.following += 1; }, "tree-event", runtime);

  let drain: ReturnType<typeof disposables_drain_for_subjects>;
  console.warn = (...values: unknown[]) => { warnings.push(values); };
  try {
    drain = disposables_drain_for_subjects([node], undefined, runtime);
  } finally {
    console.warn = priorWarn;
  }

  assert.deepEqual(calls, { initial: 1, reentrant: 1, throwing: 1, following: 1 });
  assert.deepEqual(drain, { passes: 2, callbacks: 4, bounded: false });
  assert.equal(warnings.length, 1);
  assert.deepEqual(lifecycle_resource_counts_for_subject(node, runtime), {
    total: 0,
    listener: 0,
    treeEvent: 0,
    resizeObserver: 0,
    other: 0,
  });
  tree.remove();
});

process.stdout.write(`# ${checks} realization-local resource ownership checks passed\n`);
testEvents.terminal("pass");
