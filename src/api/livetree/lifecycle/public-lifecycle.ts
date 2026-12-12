import { prepare_compound_browser_children } from "../../../internal/browser-realization/compound-browser-placement.js";
import { NativeEffects } from "../../../internal/browser-realization/native-effects.js";
import { capture_owned_native_position, nearest_mapped_parent, plan_mounted_browser_owner,
  locally_editable_leaf, prepare_precise_browser_children } from "../../../internal/browser-realization/browser-realization-dom.js";
import type { BrowserRealizationNode } from "../../../internal/browser-realization/browser-realization-plan.js";
import { ELEM_TAG } from "../../../core/constants.js";
import { begin_mutation_publication } from "./mutation-publication.js";
import { content_target_for_owner, prepare_terminal_dom, prepare_precise_retirement, capture_dom_placement, restore_retirement_children } from "./mutation-dom.js";
import { collect_subtree_nodes } from "../utils/subtree-traversal.js";
import { notify_livetree_realizations_internal } from "../runtime/livetree-runtime.js";
import { qualify_owned_content } from "./mutation-qualification.js";
import { is_Node } from "../../../core/node-guards.js";
import type { HsonNode, NodeContent } from "../../../core/types.js";
import type { DetachedLiveContent, LiveTreeLifecycleResult } from "../../../types/lifecycle.types.js";
import type { LiveTree } from "../livetree.js";
import { is_livetree_node_disposed } from "../livetree-state.js";
import { dispose_node_deep } from "../utils/dispose-node.js";
import { get_dom_for_node, get_el_for_node } from "../utils/node-map-helpers.js";
import { append_detached_content } from "../methods/appends.js";
import {
  parent_for_node,
  release_node_parent,
  release_subtree_ownership,
  unlink_node_from_parent,
} from "./graph-ownership.js";
import {
  assert_native_subtree_custody,
  subtree_has_connected_projection,
  unmount_node_preserving_runtime,
} from "./runtime-detach.js";
import { LiveTreeAlreadyAttachedError, LiveTreeProtectedRootError } from "../livetree.error.js";
import {
  assert_document_structural_mutation_allowed,
  delegate_document_empty_if_bound,
  delegate_document_remove_if_bound,
} from "./document-binding-state.js";
import {
  runtime_for_tree,
  type LiveTreeRuntime,
  active_subject_for_tree,
} from "../runtime/livetree-runtime.js";

type LifecycleTree = Pick<LiveTree, "node">;

export function empty_livetree_contents<TTree extends LifecycleTree>(tree: TTree): TTree {
  const owner = active_subject_for_tree(tree);
  if (delegate_document_empty_if_bound(owner)) return tree;
  qualify_owned_content(owner, [], "empty contents");
  const roots = owner.$_content.filter(is_Node);
  const element = content_target_for_owner(owner), before = element ? Array.from(element.childNodes) : [];
  const placement = capture_dom_placement(roots.flatMap(root => collect_subtree_nodes(root, "pre")), true);
  const endPublication = begin_mutation_publication([owner], [...placement.containers, ...(element ? [element] : [])]);
  try {
    if (element !== undefined) assert_native_subtree_custody(element, new Set(collect_subtree_nodes(owner, "pre")));
    const restore = prepare_terminal_dom(roots);
    try {
      element?.replaceChildren();
      if (element?.childNodes.length) throw new Error("Native removal did not empty the qualified receiver.");
    } catch (cause) { restore(); if (element) restore_retirement_children(element, before, new Set(before)); throw cause; }

    owner.$_content = [];
    for (const root of roots) release_node_parent(root, owner);

    for (const root of roots) {
      dispose_node_deep(root, runtime_for_tree(tree), false, true);
      release_subtree_ownership(root);
    }

  } finally { endPublication(); }
  notify_livetree_realizations_internal(runtime_for_tree(tree));
  return tree;
}

export function detach_livetree_contents<TTree extends LifecycleTree>(tree: TTree): DetachedLiveContent {
  const owner = active_subject_for_tree(tree);
  assert_document_structural_mutation_allowed(owner, "detach contents");
  qualify_owned_content(owner, [], "detach contents");
  const content = [...owner.$_content];
  const roots = content.filter(is_Node);

  const element = content_target_for_owner(owner), before = element ? Array.from(element.childNodes) : [];
  const placement = capture_dom_placement(roots.flatMap(root => collect_subtree_nodes(root, "pre")), true);
  const endPublication = begin_mutation_publication([owner], [...placement.containers, ...(element ? [element] : [])]);
  try {
    if (element !== undefined) assert_native_subtree_custody(element, new Set(collect_subtree_nodes(owner, "pre")));
    const restore = placement;
    try {
      element?.replaceChildren();
      for (const root of roots) unmount_node_preserving_runtime(root);
      if (element?.childNodes.length) throw new Error("Native removal did not empty the qualified receiver.");
    } catch (cause) { restore(); if (element) restore_retirement_children(element, before, new Set(before)); throw cause; }
    owner.$_content = [];
    for (const root of roots) release_node_parent(root, owner);
    return make_detached_live_content(content, runtime_for_tree(tree));
  } finally { endPublication(); }
}

export function detach_livetree(tree: LiveTree): LiveTreeLifecycleResult {
  const node = active_subject_for_tree(tree);
  assert_document_structural_mutation_allowed(node, "detach branch");
  assert_not_browser_owned_root(node, "detach");

  const { parent, owner, owns, before, after } = plan_livetree_removal(node);
  const native = get_dom_for_node(node);
  const prepared = before !== undefined && after !== undefined && native !== undefined
    ? prepare_compound_browser_children([{ before, after, owns }], runtime_for_tree(tree), () => true,
      undefined, undefined, new Set([node]), true)
    : undefined;
  const placement = capture_dom_placement(collect_subtree_nodes(node, "pre"), true);
  const container = owner === undefined ? undefined : content_target_for_owner(owner);
  const endPublication = begin_mutation_publication([node], [...placement.containers, ...(container ? [container] : [])]);
  let changed: boolean;
  try {
    const wasProjected = subtree_has_connected_projection(node);
    let wasUnmounted: boolean;
    if (prepared === undefined) {
      const owned = new Set(collect_subtree_nodes(node, "pre"));
      if (native !== undefined) assert_native_subtree_custody(native, owned);
      try {
        wasUnmounted = unmount_node_preserving_runtime(node);
        if (native !== undefined) assert_native_subtree_custody(native, owned);
      } catch (cause) { placement(); throw cause; }
    } else {
      const effects = new NativeEffects();
      wasUnmounted = native?.parentNode != null;
      try {
        prepared.qualify();
        prepared.apply(effects, () => {
          if (!owns() || parent_for_node(node) !== parent) throw new Error("LiveTree detachment lost its qualified owner.");
        });
        prepared.verify();
      } catch (cause) { throw effects.compensate(cause); }
    }
    const wasLinked = unlink_node_from_parent(node);

    changed = wasLinked || wasProjected || wasUnmounted;
  } finally { endPublication(); }
  if (!changed) return 0;
  tree.adoptRoots(node);
  return 1;
}

export function remove_livetree_terminal(
  node: HsonNode,
  runtime: LiveTreeRuntime,
): void {
  const delegated = delegate_document_remove_if_bound(node);
  if (delegated) return;
  assert_document_structural_mutation_allowed(node, "remove branch");
  if (is_livetree_node_disposed(node)) return;
  assert_not_browser_owned_root(node, "remove");

  const { parent, owner, owns, before, after } = plan_livetree_removal(node);
  const precise = before === undefined || after === undefined ? undefined
    : (has_local_editable_leaf(before) ? undefined : prepare_precise_browser_children(before, after, owns, runtime))
      ?? prepare_compound_browser_children([{ before, after, owns }], runtime, () => true, undefined, undefined, undefined, true);
  const placement = precise === undefined ? capture_dom_placement(collect_subtree_nodes(node, "pre")) : undefined;
  const container = owner === undefined ? undefined : content_target_for_owner(owner);
  const endPublication = begin_mutation_publication([node], placement?.containers ?? (container ? [container] : []));
  try {
    if (precise === undefined) prepare_terminal_dom([node]);
    else {
      const effects = new NativeEffects();
      const assertCurrent = () => {
        if (!owns() || parent_for_node(node) !== parent) throw new Error("LiveTree removal lost its qualified owner.");
      };
      let restoreListeners: (() => void) | undefined;
      try {
        precise.qualify();
        precise.apply(effects, assertCurrent);
        restoreListeners = prepare_precise_retirement([node], runtime, effects, assertCurrent, owns, () => {});
        precise.verify();
      } catch (cause) {
        let failure = cause;
        try { restoreListeners?.(); } catch (error) {
          failure = new AggregateError([cause, error], "LiveTree removal and listener restoration failed.", { cause });
        }
        throw effects.compensate(failure);
      }
    }
    unlink_node_from_parent(node);
    dispose_node_deep(node, runtime, false, precise === undefined ? true : "preserve");
    release_subtree_ownership(node);
  } finally { endPublication(); }
  notify_livetree_realizations_internal(runtime);
}

function has_local_editable_leaf(plan: BrowserRealizationNode): boolean {
  return (plan.kind === "element" || plan.kind === "wrapper")
    && (locally_editable_leaf(plan) || plan.children.some(has_local_editable_leaf));
}

function plan_livetree_removal(node: HsonNode) {
  const parent = parent_for_node(node);
  const owner = nearest_mapped_parent(node);
  const before = owner === undefined ? undefined : plan_mounted_browser_owner(owner);
  const owns = owner === undefined ? () => false : capture_owned_native_position(owner);
  let after: typeof before;
  if (before !== undefined && parent !== undefined && owner !== undefined
    && (parent === owner || parent.$_tag === ELEM_TAG && parent_for_node(parent) === owner)) {
    const remaining = parent.$_content.filter(child => child !== node);
    const candidate = { ...owner, $_content: parent === owner ? remaining : owner.$_content.flatMap(child =>
      child !== parent ? [child] : remaining.length === 0 ? [] : [{ ...parent, $_content: remaining }]) };
    after = plan_mounted_browser_owner(owner, candidate);
  }
  return { parent, owner, owns, before, after };
}

function make_detached_live_content(
  content: NodeContent,
  runtime: LiveTreeRuntime,
): DetachedLiveContent {
  let attached = false;

  return Object.freeze({
    length: content.length,
    get isAttached(): boolean {
      return attached;
    },
    appendTo<TTree extends LiveTree>(target: TTree): TTree {
      if (attached) throw new LiveTreeAlreadyAttachedError("append detached contents");
      append_detached_content(target, content, runtime);
      attached = true;
      if (get_el_for_node(active_subject_for_tree(target))) notify_livetree_realizations_internal(runtime);
      return target;
    },
  });
}

function assert_not_browser_owned_root(node: HsonNode, operation: string): void {
  const element = get_el_for_node(node);
  if (!element) return;

  const document = element.ownerDocument;
  let name: string | undefined;
  if (element === document.documentElement) name = "documentElement";
  else if (element === document.head) name = "head";
  else if (element === document.body) name = "body";

  if (name) throw new LiveTreeProtectedRootError(operation, name);
}
