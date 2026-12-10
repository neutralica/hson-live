import { copy_part_literal_sigils } from "../internal/part-scalar-source.js";
import { CREATE_NODE } from "./factories.js";
import { is_Node } from "./node-guards.js";
import type { HsonNode, Primitive } from "./types.js";

// clone-node.ts

export function clone_node<T>(node: T): T {
  if (typeof globalThis.structuredClone === "function") return globalThis.structuredClone(node);
  // This fallback copies the plain, data-property storage used by these
  // callers. It confers no graph admission, identity, or provenance authority.
  const result: { value?: T } = {};
  type Job = { kind: "copy"; source: unknown; target: object; key: string }
    | { kind: "leave"; source: object };
  const jobs: Job[] = [{ kind: "copy", source: node, target: result, key: "value" }];
  const active = new WeakSet<object>();
  const copies = new WeakMap<object, object>();
  const put = (target: object, key: string, value: unknown): void => {
    Object.defineProperty(target, key, { value, enumerable: true, writable: true, configurable: true });
  };
  const add = (job: Job): void => { put(jobs, String(jobs.length), job); };
  while (jobs.length > 0) {
    const job = jobs.pop()!;
    if (job.kind === "leave") { active.delete(job.source); continue; }
    const source = job.source;
    if (source === null || source === undefined || typeof source === "string" || typeof source === "boolean"
      || (typeof source === "number" && Number.isFinite(source))) {
      put(job.target, job.key, source);
      continue;
    }
    if (typeof source !== "object") throw new Error("Clone source contains unsupported storage.");
    if (active.has(source)) throw new Error("Clone source contains a cycle.");
    const previous = copies.get(source);
    if (previous !== undefined) { put(job.target, job.key, previous); continue; }
    const array = Array.isArray(source);
    const prototype = Object.getPrototypeOf(source);
    if (!array && prototype !== Object.prototype && prototype !== null) throw new Error("Clone source must use plain storage.");
    // Like structuredClone, plain records become ordinary mutable records;
    // prototype/descriptor flags are not canonical graph value semantics.
    const copy: object = array ? [] : {};
    copies.set(source, copy);
    active.add(source);
    put(job.target, job.key, copy);
    add({ kind: "leave", source });
    const keys = Reflect.ownKeys(source);
    for (let index = keys.length - 1; index >= 0; index -= 1) {
      const key = keys[index]!;
      if (typeof key !== "string") throw new Error("Clone source contains a symbol field.");
      const descriptor = Object.getOwnPropertyDescriptor(source, key);
      if (descriptor === undefined || !("value" in descriptor)
        || (!descriptor.enumerable && !(array && key === "length"))) throw new Error("Clone source must use enumerable data fields.");
      if (array && key === "length") Object.defineProperty(copy, key, { value: descriptor.value });
      else add({ kind: "copy", source: descriptor.value, target: copy, key });
    }
  }
  return result.value!;
}

export function clone_hson_node(node: HsonNode): HsonNode {
  const partial: Partial<HsonNode> = {
    $_tag: node.$_tag,
    $_content: node.$_content.map(clone_hson_content),
  };

  if (node.$_attrs !== undefined) {
    partial.$_attrs = clone_node(node.$_attrs);
    copy_part_literal_sigils(node.$_attrs, partial.$_attrs);
  }
  // Admitted metadata contains only scalar index/QUID strings. Its record needs
  // independent ownership, but no structured clone of each array item's index.
  if (node.$_meta !== undefined) partial.$_meta = { ...node.$_meta };

  const clone = CREATE_NODE(partial);
  copy_part_literal_sigils(node, clone);
  return clone;
}

export function clone_hson_content(value: HsonNode | Primitive): HsonNode | Primitive {
  return is_Node(value) ? clone_hson_node(value) : value;
}
