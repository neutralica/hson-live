// create-livetree.ts


// create-livetree.ts

import { HsonNode } from "../../../core/types.js";
import { construct_exact_runtime_livetree, construct_staged_runtime_livetree, LiveTree } from "../livetree.js";
import { assert_livetree_node_active } from "../livetree-state.js";
import {
  attached_subject_for_tree,
  runtime_for_tree,
  type LiveTreeRuntime,
  with_linked_livetree_construction_runtime,
  with_livetree_construction_runtime,
  inherit_tree_historic_root,
} from "../runtime/livetree-runtime.js";

// CHANGE: canonical creation for a standalone branch (no parent roots).
export function create_livetree(node: HsonNode): LiveTree {
  assert_livetree_node_active(node, "create a LiveTree handle");
  return construct_exact_runtime_livetree(node);
}

/** Construct a handle in one already-selected runtime. @internal */
export function create_livetree_in_runtime(
  node: HsonNode,
  runtime: LiveTreeRuntime,
): LiveTree {
  assert_livetree_node_active(node, "create a LiveTree handle");
  return with_livetree_construction_runtime(node, runtime, () => construct_exact_runtime_livetree(node));
}

/** Construct a LiveMap-linked handle while preserving canonical QUID absence. @internal */
export function create_linked_livetree_in_runtime(
  node: HsonNode,
  runtime: LiveTreeRuntime,
): LiveTree {
  assert_livetree_node_active(node, "create a linked LiveTree handle");
  return with_linked_livetree_construction_runtime(node, runtime, () => construct_exact_runtime_livetree(node));
}


/**
 * Wrap a raw `HsonNode` in a new `LiveTree` that inherits the caller’s host root.
 *
 * Semantics:
 * - Constructs a new `LiveTree` over `node`.
 * - Inherits the parent’s pinned `hostRoot` through private registered-handle authority
 *   so the new tree participates in the same “document root” context
 *   (for removal, grafting, etc.).
 *
 * Notes:
 * - Used by search helpers (`find` / `find_all_in_tree`) to ensure that
 *   returned child trees still know which root they belong to, even
 *   though they are focused on a single node.
 *
 * @param parent - The `LiveTree` providing the host root context.
 * @param node - The raw `HsonNode` to wrap.
 * @returns A `LiveTree` bound to `node` with inherited host roots.
 */
export function wrap_in_tree(parent: LiveTree, node: HsonNode): LiveTree {
  const branch = create_livetree_in_runtime(node, runtime_for_tree(parent));
  if (attached_subject_for_tree(branch) === undefined) inherit_tree_historic_root(branch, parent);
  return branch;
}

/** Build a private factory candidate without allocating final identity. @internal */
export function create_staged_livetree_in_runtime(node: HsonNode, runtime: LiveTreeRuntime): LiveTree {
  return with_livetree_construction_runtime(node, runtime, () => construct_staged_runtime_livetree(node));
}
