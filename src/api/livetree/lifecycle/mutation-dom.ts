import { write_native_attribute, type NativeEffects } from "../../../internal/browser-realization/native-effects.js";
import { browser_realization_content_target } from "../../../internal/browser-realization/browser-realization-dom.js";
import { prepare_native_listener_release } from "../managers/listener-builder.js";
import { runtime_for_node, default_livetree_runtime, type LiveTreeRuntime } from "../runtime/livetree-runtime.js";
import type { HsonNode } from "../../../core/types.js";
import { get_dom_for_node, get_el_for_node, get_node_for_dom } from "../utils/node-map-helpers.js";
import { collect_subtree_nodes } from "../utils/subtree-traversal.js";
import { HSON_QUID_MARKUP_NAME } from "../quid/data-quid.js";
import { assert_native_subtree_custody, remove_native_projection } from "./runtime-detach.js";

/** Use the existing browser realization receiver, including template.content. */
export function content_target_for_owner(owner: HsonNode): Element | DocumentFragment | undefined {
  const element = get_el_for_node(owner);
  return element && browser_realization_content_target(element);
}

/** Restore native placement after an operation-local staging failure. Instance
 * methods may be the source of the failure; restoration uses the owning realm. */
export function restore_dom_children(parent: Node, children: readonly Node[]): void {
  const native = parent.ownerDocument?.defaultView?.Node.prototype;
  const remove = native?.removeChild ?? parent.removeChild;
  const insert = native?.insertBefore ?? parent.insertBefore;
  while (parent.childNodes.length) remove.call(parent, parent.childNodes[0]!);
  for (const child of children) {
    if (typeof insert === "function") insert.call(parent, child, null);
    else parent.appendChild(child);
  }
}

/** Restore the subjects this removal could have moved. A native callback may
 * have placed unrelated material in the same container during the attempt. */
export function restore_retirement_children(
  parent: Node, before: readonly Node[], owned: ReadonlySet<Node>,
): void {
  const insert = parent.ownerDocument?.defaultView?.Node.prototype.insertBefore ?? parent.insertBefore;
  for (let i = before.length - 1; i >= 0; i--) {
    const node = before[i]!;
    if (!owned.has(node)) continue;
    const following = before.slice(i + 1).find(child => child.parentNode === parent);
    const preceding = before.slice(0, i).reverse().find(child => child.parentNode === parent);
    if (node.parentNode === parent) {
      const children = Array.from(parent.childNodes);
      const index = children.indexOf(node as ChildNode);
      if ((following === undefined || index < children.indexOf(following as ChildNode))
        && (preceding === undefined || children.indexOf(preceding as ChildNode) < index)) continue;
    }
    insert.call(parent, node, following ?? null);
  }
}

/** Restore attributes without re-entering an instance method that failed staging. */
export function restore_dom_attrs(element: Element, attrs: readonly (readonly [string, string])[]): void {
  const native = element.ownerDocument?.defaultView?.Element.prototype;
  const remove = native?.removeAttribute ?? element.removeAttribute;
  const set = native?.setAttribute ?? element.setAttribute;
  for (const name of element.getAttributeNames()) if (!attrs.some(([key]) => key === name)) remove.call(element, name);
  for (const [name, value] of attrs) set.call(element, name, value);
}

/** The same snapshot supplies both restoration and its exact native footprint.
 * No ownership or identity is issued. @internal */
export function capture_dom_placement(nodes: readonly HsonNode[], subjectsOnly = false):
  (() => void) & { readonly containers: readonly Node[] } {
  const parents = new Map<Node, readonly Node[]>();
  const detached: Node[] = [];
  const projected = new Set<Node>();
  for (const node of nodes) {
    const dom = get_dom_for_node(node);
    if (dom === undefined) continue;
    projected.add(dom);
    if (dom.parentNode && !parents.has(dom.parentNode)) parents.set(dom.parentNode, Array.from(dom.parentNode.childNodes));
    else if (!dom.parentNode) detached.push(dom);
  }
  const restore = () => {
    for (const [parent, children] of parents) {
      if (subjectsOnly) restore_retirement_children(parent, children, projected);
      else restore_dom_children(parent, children);
    }
    for (const dom of detached) if (dom.parentNode) {
      const remove = dom.ownerDocument?.defaultView?.Node.prototype.removeChild ?? dom.parentNode.removeChild;
      remove.call(dom.parentNode, dom);
    }
  };
  return Object.assign(restore, { containers: [...parents.keys()] });
}

/** Finish fallible native removal and identity-attribute cleanup before graph,
 * listener, resource or identity retirement. Roll back all native work on error. */
export function prepare_terminal_dom(roots: readonly HsonNode[], runtime: LiveTreeRuntime =
  (roots[0] && runtime_for_node(roots[0])) || default_livetree_runtime()): () => void {
  const nodes = roots.flatMap(root => collect_subtree_nodes(root, "post"));
  const restorePlacement = capture_dom_placement(nodes, true);
  const attrs = nodes.flatMap(node => {
    const element = get_el_for_node(node), value = element?.getAttribute(HSON_QUID_MARKUP_NAME);
    return element && value != null ? [{ element, value }] : [];
  });
  let restoreListeners: (() => void) | undefined;
  const restore = (): void => {
    restoreListeners?.();
    restorePlacement();
    for (const { element, value } of attrs) {
      const set = element.ownerDocument?.defaultView?.Element.prototype.setAttribute ?? element.setAttribute;
      set.call(element, HSON_QUID_MARKUP_NAME, value);
    }
  };
  const owned = new Set(nodes);
  for (const root of roots) {
    const dom = get_dom_for_node(root);
    if (dom !== undefined) assert_native_subtree_custody(dom, owned);
  }
  try {
    for (const node of nodes) {
      const dom = get_dom_for_node(node);
      if (dom !== undefined) remove_native_projection(dom);
    }
    for (const root of roots) {
      const dom = get_dom_for_node(root);
      if (dom !== undefined) assert_native_subtree_custody(dom, owned);
    }
    for (const { element } of attrs) element.removeAttribute(HSON_QUID_MARKUP_NAME);
    restoreListeners = prepare_native_listener_release(nodes, runtime);
  } catch (cause) { restore(); throw cause; }
  return restore;
}


/** Stage terminal resources after a qualified placement has retired the roots.
 * Descendants remain in the detached subtree until their runtime ownership ends. */
export function prepare_precise_retirement(
  roots: readonly HsonNode[], runtime: LiveTreeRuntime, effects: NativeEffects, assertCurrent: () => void,
  canCompensate: () => boolean, onListenerWrite: () => void,
): () => void {
  const nodes = roots.flatMap(root => collect_subtree_nodes(root, "post"));
  for (const node of nodes) {
    const element = get_el_for_node(node);
    if (element === undefined) continue;
    const parent = element.parentNode, document = element.ownerDocument;
    write_native_attribute(effects, element, HSON_QUID_MARKUP_NAME, null,
      () => canCompensate() && get_node_for_dom(element) === node && element.parentNode === parent
        && element.ownerDocument === document && !element.isConnected);
    assertCurrent();
  }
  return prepare_native_listener_release(nodes, runtime, () => {
    onListenerWrite();
    assertCurrent();
  }, canCompensate);
}
