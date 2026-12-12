import { is_Node } from "../../../core/node-guards.js";
import type { HsonNode } from "../../../core/types.js";
import { browser_realization_content_target } from "../../../internal/browser-realization/browser-realization-dom.js";
import { get_dom_for_node, get_node_for_dom } from "../utils/node-map-helpers.js";

export function remove_native_projection(node: Node): boolean {
  const parent = node.parentNode;
  if (parent === null) return false;
  if (node.nodeType === 1) (node as Element).remove();
  else parent.removeChild(node);
  if (node.parentNode !== null) throw new Error("Native removal did not detach the qualified node.");
  return true;
}

/** Browser-local descendants may remain in a retiring branch. An independent
 * LiveTree owns its mapped descendants even when raw DOM has moved them here. */
export function assert_native_subtree_custody(native: Node, owned: ReadonlySet<HsonNode>): void {
  const pending = [native];
  while (pending.length !== 0) {
    const current = pending.pop()!;
    const subject = get_node_for_dom(current);
    if (subject !== undefined && !owned.has(subject)) {
      throw new Error("Native retirement overlaps an independently mapped branch.");
    }
    const container = current.nodeType === 1 ? browser_realization_content_target(current as Element) : current;
    for (const child of Array.from(container.childNodes)) pending.push(child);
  }
}

/**
 * Unmount a subtree without releasing its runtime projection.
 *
 * Mappings, listeners, CSS, disposables, and QUIDs remain intact. Concrete
 * mapped roots are retained off-document and may be inserted again later.
 */
export function unmount_node_preserving_runtime(root: HsonNode): boolean {
  let changed = false;

  const visit = (node: HsonNode, mappedAncestor: boolean): void => {
    const element = get_dom_for_node(node);
    const nextMappedAncestor = mappedAncestor || Boolean(element);

    if (element && !mappedAncestor) {
      if (remove_native_projection(element)) changed = true;
      return;
    }

    for (const child of node.$_content ?? []) {
      if (is_Node(child)) visit(child, nextMappedAncestor);
    }
  };

  visit(root, false);
  return changed;
}

export function subtree_has_connected_projection(root: HsonNode): boolean {
  const visit = (node: HsonNode): boolean => {
    const element = get_dom_for_node(node);
    if (element?.isConnected) return true;
    return (node.$_content ?? []).some((child) => is_Node(child) && visit(child));
  };
  return visit(root);
}
