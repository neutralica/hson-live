import { NativeEffects, IncrementalNativeFailure } from "../../internal/browser-realization/native-effects.js";
import { begin_mutation_publication } from "../livetree/lifecycle/mutation-publication.js";
import { content_target_for_owner, capture_dom_placement, restore_dom_children, restore_dom_attrs, prepare_terminal_dom, prepare_precise_retirement } from "../livetree/lifecycle/mutation-dom.js";
import { get_dom_for_node, get_node_for_el, link_node_to_el, unlinkNode } from "../livetree/utils/node-map-helpers.js";
import { parent_for_node, claim_node_parent, release_node_parent } from "../livetree/lifecycle/graph-ownership.js";
import { release_nodes_runtime } from "../livetree/runtime/livetree-runtime.js";
import { materialize_owned_occurrences } from "../livetree/runtime/materialize-occurrences.js";
import {
  ARR_TAG,
  ELEM_TAG,
  HSON_SYS_PREFIX,
  OBJ_TAG,
  ROOT_TAG,
  STR_TAG,
  VAL_TAG,
  HSON_META_QUID,
} from "../../core/constants.js";
import { clone_node } from "../../core/clone-node.js";
import { assign_hson_node_quid } from "../../core/hson-node-quid.js";
import { is_Node, is_ordinary_element_node } from "../../core/node-guards.js";
import { canonical_public_attrs_equal, decode_public_attrs } from "../../core/public-attrs.js";
import type { CanonicalPublicAttrs, HsonNode, Primitive } from "../../core/types.js";
import type { LiveMapDocumentCommitTarget } from "../../types/livemap.types.js";
import type { DocumentGraphOp, DocumentReplacementLineage } from "../livemap/livemap.document.lineage.js";
import { prepare_compound_browser_children } from "../../internal/browser-realization/compound-browser-placement.js";
import { capture_owned_native_position, nearest_mapped_parent, plan_mounted_browser_owner, prepare_precise_browser_children, reconcile_browser_realization_children } from "../../internal/browser-realization/browser-realization-dom.js";
import { index_subtree_ownership, release_subtree_ownership } from "../livetree/lifecycle/graph-ownership.js";
import { apply_projected_attrs_replacement, assert_lowered_native_attrs, realize_attrs_replacement } from "../livetree/managers/attr-handle.js";
import {
  admit_livetree_quid_graph_preserving_absence,
  get_node_by_quid,
  preflight_livetree_quid_lineage_transfer,
  type LiveTreeQuidLineageTransfer,
} from "../livetree/quid/data-quid.js";
import { dispose_node_deep } from "../livetree/utils/dispose-node.js";
import { get_el_for_node } from "../livetree/utils/node-map-helpers.js";
import { collect_subtree_nodes } from "../livetree/utils/subtree-traversal.js";
import {
  mark_linked_projection_subjects,
  bind_graph_runtime,
  default_livetree_runtime,
  runtime_for_node,
  type LiveTreeRuntime,
} from "../livetree/runtime/livetree-runtime.js";
import {
  DOCUMENT_MIRROR_CONTENT_INDEX_INVALID_ERROR_CODE,
  DOCUMENT_MIRROR_CONTENT_MISMATCH_ERROR_CODE,
  DOCUMENT_MIRROR_CONTENT_PATH_INVALID_ERROR_CODE,
  DOCUMENT_MIRROR_QUID_COLLISION_ERROR_CODE,
  DOCUMENT_MIRROR_QUID_MISMATCH_ERROR_CODE,
  DOCUMENT_MIRROR_REUSE_INCOMPATIBLE_ERROR_CODE,
  DOCUMENT_MIRROR_STRUCTURAL_UPDATE_FAILED_ERROR_CODE,
  DocumentMirrorError,
} from "./mirror.document.error.js";

type ShadowContent = ShadowNode | Primitive;

type ShadowNode = {
  readonly node: HsonNode;
  readonly fresh: boolean;
  readonly parent?: ShadowNode;
  persistedQuid?: string;
  readonly replacementSource?: HsonNode;
  attrs: CanonicalPublicAttrs;
  content: ShadowContent[];
};

type PlannedQuidLineageTransfer = Readonly<{
  quid: string;
  from: HsonNode;
  to: HsonNode;
}>;

type ContinuityPlanningContext = {
  readonly byQuid: ReadonlyMap<string, ShadowNode>;
  readonly transfers: PlannedQuidLineageTransfer[];
  readonly reservedRetainedOwners?: ReadonlySet<HsonNode>;
};

export type DocumentStructuralPlan = Readonly<{
  root: ShadowNode;
  finalNodes: ReadonlySet<HsonNode>;
  removedRoots: readonly HsonNode[];
  affectedOwners: readonly HsonNode[];
  runtime: LiveTreeRuntime;
  lineageTransfers: readonly PlannedQuidLineageTransfer[];
  incrementalMoves?: ReadonlySet<HsonNode>;
  borrowedRootRebase?: Readonly<{ from: HsonNode; to: HsonNode; element: Element }>;
}>;

type PersistedQuidLookup = (node: HsonNode) => string | undefined;

/** Plan all graph operations sequentially without mutating the projected graph or DOM. */
export function plan_document_structural_transaction(
  projectedRoot: HsonNode,
  canonicalFinalRoot: HsonNode,
  operations: readonly DocumentGraphOp[],
  persistedQuidForExisting: PersistedQuidLookup,
  introducedIdentities?: ReadonlySet<string>,
): DocumentStructuralPlan {
  const root = shadow_existing(projectedRoot, persistedQuidForExisting);
  const runtime = runtime_for_node(projectedRoot) ?? default_livetree_runtime();
  const continuity: ContinuityPlanningContext = {
    byQuid: index_shadow_quids(root),
    transfers: [],
  };
  const affectedOwners = new Set<ShadowNode>();
  const incomingRoots: ShadowContent[] = [];
  const moved = new Set<HsonNode>();
  const recordMove = (entry: ShadowContent): void => {
    if (!is_shadow_node(entry)) return;
    moved.add(entry.node);
    if (!is_ordinary_element_node(entry.node)) for (const child of entry.content) recordMove(child);
  };

  for (const operation of operations) {
    if (operation.op === "replace-root") {
      throw new DocumentMirrorError(
        DOCUMENT_MIRROR_CONTENT_PATH_INVALID_ERROR_CODE,
        "Root replacement is outside the structural-content binding proof.",
      );
    }
    const target = resolve_shadow_target(root, operation.target, operation.op);
    switch (operation.op) {
      case "set-attr": {
        const next = { ...target.attrs, [operation.name]: clone_node(operation.value) };
        target.attrs = must_attrs(next);
        break;
      }
      case "remove-attr": {
        const next: Record<string, unknown> = { ...target.attrs };
        delete next[operation.name];
        target.attrs = must_attrs(next);
        break;
      }
      case "replace-attrs":
        target.attrs = must_attrs(operation.attrs);
        break;
      case "ensure-quid":
        if (target.persistedQuid !== undefined && target.persistedQuid !== operation.quid) {
          throw new DocumentMirrorError(
            DOCUMENT_MIRROR_QUID_MISMATCH_ERROR_CODE,
            "Projected structural target already carries a different canonical QUID.",
          );
        }
        target.persistedQuid = operation.quid;
        if (target.fresh) assign_hson_node_quid(target.node, operation.quid);
        break;
      case "insert-content":
        add_ordinary_owner(affectedOwners, target);
        assert_insert_index(target, operation.index, operation.op);
        {
          const inserted = shadow_insert_content(target, operation.content, continuity);
          target.content.splice(operation.index, 0, inserted);
          incomingRoots.push(inserted);
        }
        break;
      case "remove-content":
        add_ordinary_owner(affectedOwners, target);
        assert_existing_index(target, operation.index, operation.op);
        target.content.splice(operation.index, 1);
        break;
      case "move-content": {
        add_ordinary_owner(affectedOwners, target);
        assert_existing_index(target, operation.from, operation.op);
        assert_existing_index(target, operation.to, operation.op);
        const moved = target.content.splice(operation.from, 1)[0];
        if (moved === undefined) throw content_index_error(operation.op, operation.from);
        target.content.splice(operation.to, 0, moved);
        if (operation.from !== operation.to) recordMove(moved);
        break;
      }
      case "replace-content": {
        add_ordinary_owner(affectedOwners, target);
        assert_existing_index(target, operation.index, operation.op);
        const current = target.content[operation.index];
        const replacement = plan_replacement(target, current, operation.replacement, operation.lineage, continuity);
        target.content[operation.index] = replacement;
        incomingRoots.push(replacement);
        break;
      }
    }
  }

  validate_shadow_against_canonical(root, canonicalFinalRoot, introducedIdentities);
  const oldNodes = new Set(collect_subtree_nodes(projectedRoot, "pre"));
  const finalNodes = new Set<HsonNode>();
  collect_shadow_nodes(root, finalNodes);
  validate_incoming_quids(incomingRoots, oldNodes, finalNodes, runtime);
  const removedRoots = find_removed_roots(projectedRoot, finalNodes);
  const mountedAffectedOwners = new Set(
    [...affectedOwners]
      .map((shadow) => shadow.node)
      .filter((node) => finalNodes.has(node) && get_el_for_node(node) !== undefined),
  );
  // A compatible subject can keep its Element while receiving entirely new
  // descendants. Reconcile that retained Element's children as well as the
  // operation's parent; reconciling the parent alone reuses the Element and
  // never descends into it.
  walk_shadow(root, (shadow) => {
    if (shadow.replacementSource !== undefined
      && finalNodes.has(shadow.node)
      && get_el_for_node(shadow.node) !== undefined) {
      mountedAffectedOwners.add(shadow.node);
    }
  });
  return Object.freeze({
    root,
    finalNodes,
    removedRoots,
    affectedOwners: Object.freeze([...mountedAffectedOwners]),
    runtime,
    lineageTransfers: Object.freeze([...continuity.transfers]),
    incrementalMoves: moved,
  });
}

/** Plan complete compatible-root convergence while retaining the projected root object. */
export function plan_document_root_structural_transaction(
  projectedRoot: HsonNode,
  canonicalFinalRoot: HsonNode,
  persistedQuidForExisting: PersistedQuidLookup,
  preserveUnquiddedRootChild = false,
  rootRebase?: Readonly<{ from: string | undefined; to: string | undefined }>,
): DocumentStructuralPlan {
  const root = shadow_existing(projectedRoot, persistedQuidForExisting);
  const runtime = runtime_for_node(projectedRoot) ?? default_livetree_runtime();
  const continuity: ContinuityPlanningContext = {
    byQuid: index_shadow_quids(root),
    transfers: [],
  };
  root.attrs = must_attrs(canonicalFinalRoot.$_attrs ?? {});
  root.content = materialize_owned_occurrences(canonicalFinalRoot.$_content).map((item, index) =>
    plan_continuous_content(root, root.content[index], item, continuity,
      preserveUnquiddedRootChild && index === 0));

  let borrowedRootRebase: DocumentStructuralPlan["borrowedRootRebase"];
  if (rootRebase !== undefined) {
    const prior = projectedRoot.$_content[0], next = canonicalFinalRoot.$_content[0], shadow = root.content[0];
    const element = is_Node(prior) ? get_el_for_node(prior) : undefined;
    if (projectedRoot.$_tag !== ROOT_TAG || canonicalFinalRoot.$_tag !== ROOT_TAG
      || projectedRoot.$_content.length !== 1 || canonicalFinalRoot.$_content.length !== 1
      || !is_ordinary_element_node(prior) || !is_ordinary_element_node(next) || prior.$_tag !== next.$_tag
      || persistedQuidForExisting(prior) !== rootRebase.from || next.$_meta?.[HSON_META_QUID] !== rootRebase.to
      || rootRebase.from === rootRebase.to || element === undefined || get_node_for_el(element) !== prior
      || !is_shadow_node(shadow) || !shadow.fresh) {
      throw new DocumentMirrorError(DOCUMENT_MIRROR_REUSE_INCOMPATIBLE_ERROR_CODE,
        "Borrowed root identity rebase requires exact owner-proven subjects and a compatible existing Element.");
    }
    const priorShadow = shadow_existing(prior, persistedQuidForExisting);
    // Retain only the already-supported unquidded positional correspondence.
    // Addressed descendants still reconstruct as new lifetimes.
    shadow.content = shadow.node.$_content.map((item, index) =>
      plan_continuous_content(shadow, priorShadow.content[index], item, continuity, true));
    borrowedRootRebase = Object.freeze({ from: prior, to: shadow.node, element });
  }

  validate_shadow_against_canonical(root, canonicalFinalRoot);
  const oldNodes = new Set(collect_subtree_nodes(projectedRoot, "pre"));
  const finalNodes = new Set<HsonNode>();
  collect_shadow_nodes(root, finalNodes);
  validate_final_quids(root, oldNodes, finalNodes, runtime);
  const removedRoots = find_removed_roots(projectedRoot, finalNodes);
  const mountedOwners: HsonNode[] = [];
  walk_shadow(root, (shadow) => {
    if (is_ordinary_element_node(shadow.node) && get_el_for_node(shadow.node) !== undefined) {
      mountedOwners.push(shadow.node);
    }
  });
  if (borrowedRootRebase !== undefined) mountedOwners.push(borrowedRootRebase.to);
  const affectedOwners = Object.freeze(mountedOwners);
  return Object.freeze({
    root,
    finalNodes,
    removedRoots,
    affectedOwners,
    runtime,
    lineageTransfers: Object.freeze([...continuity.transfers]),
    borrowedRootRebase,
  });
}

/** Apply one fully validated structural plan through explicit internal graph/DOM machinery. */
export function apply_document_structural_transaction(
  plan: DocumentStructuralPlan,
  publishCorrespondence?: () => void,
  assertCurrent: () => void = () => {},
  canCompensate: () => boolean = () => true,
): (() => void) | undefined {
  const transfers: LiveTreeQuidLineageTransfer[] = plan.lineageTransfers.map((transfer) => (
    preflight_livetree_quid_lineage_transfer(
      transfer.quid,
      transfer.from,
      transfer.to,
      plan.runtime,
    )
  ));
  const oldNodes = collect_subtree_nodes(plan.root.node, "pre");
  const priorNodes = new Set(oldNodes);
  const fresh = [...plan.finalNodes].filter(node => !priorNodes.has(node));
  const all = [...oldNodes, ...fresh];
  const shells = oldNodes.map(node => ({ node, content: node.$_content, attrs: node.$_attrs, meta: node.$_meta,
    parent: parent_for_node(node) }));
  const mappings = new Map(all.map(node => [node, get_dom_for_node(node)]));
  const affected = new Set(plan.affectedOwners);
  const overlappingOwners = plan.affectedOwners.some(owner => {
    for (let parent = parent_for_node(owner); parent !== undefined; parent = parent_for_node(parent)) {
      if (affected.has(parent)) return true;
    }
    return false;
  });
  const incremental = plan.incrementalMoves !== undefined;
  const priorOwners = incremental && !overlappingOwners && plan.incrementalMoves!.size === 0 && plan.lineageTransfers.length === 0
    ? plan.affectedOwners.map(owner => ({
      owner, before: plan_mounted_browser_owner(owner)!, owns: capture_owned_native_position(owner),
    })) : undefined;
  // Compound placement can depend on siblings, retiring owners and newly
  // introduced receivers. Capture one enclosing native plan per mounted root.
  const nativeGroups = new Map<HsonNode, HsonNode[]>();
  if (incremental) for (const owner of plan.affectedOwners) {
    const ancestors = [owner];
    for (let parent = nearest_mapped_parent(owner); parent !== undefined; parent = nearest_mapped_parent(parent)) {
      ancestors.push(parent);
    }
    const root = ancestors.at(-1)!;
    const others = nativeGroups.get(root);
    nativeGroups.set(root, others === undefined ? ancestors : others.filter(node => ancestors.includes(node)));
  }
  const compoundBefore = [...nativeGroups.values()].map(([owner]) => ({
    owner: owner!, before: plan_mounted_browser_owner(owner!)!, owns: capture_owned_native_position(owner!),
  }));
  const attrPositions = new Map<HsonNode, () => boolean>();
  if (incremental) walk_shadow(plan.root, shadow => {
    const element = get_el_for_node(shadow.node);
    const previous = must_attrs(shadow.node.$_attrs ?? {});
    if (element !== undefined && !canonical_public_attrs_equal(previous, shadow.attrs)) {
      const owns = capture_owned_native_position(shadow.node);
      if (!owns()) throw new Error("Projected attribute subject lost its predecessor placement.");
      assert_lowered_native_attrs(element, previous);
      attrPositions.set(shadow.node, owns);
    }
  });
  // Complete cut convergence retains its existing restoration boundary.
  // Capture its restoration data lazily, before its first native write.
  let restoreLegacy: (() => void) | undefined;
  const captureLegacy = (): void => {
    const restorePlacement = capture_dom_placement(oldNodes);
    const textValues = oldNodes.flatMap(node => {
      const dom = get_dom_for_node(node);
      return dom && dom.nodeType !== 1 ? [{ dom, value: dom.nodeValue }] : [];
    });
    const dom = oldNodes.flatMap(node => {
      const element = get_el_for_node(node), target = content_target_for_owner(node);
      return element && target ? [{ element, target, children: Array.from(target.childNodes),
        attrs: element.getAttributeNames().map(name => [name, element.getAttribute(name)!] as const) }] : [];
    });
    restoreLegacy = () => {
      for (const { element, target, children, attrs } of dom) {
        restore_dom_children(target, children);
        restore_dom_attrs(element, attrs);
      }
      restorePlacement();
      for (const { dom, value } of textValues) dom.nodeValue = value;
    };
  };
  const effects = new NativeEffects();
  let verifiedPrior = false;
  const precise = incremental;
  let verifyPredecessor: (() => void) | undefined;
  let compound: ReturnType<typeof prepare_compound_browser_children> | undefined;
  const pendingAttrs: Array<{ node: HsonNode; element: Element; before: CanonicalPublicAttrs; after: CanonicalPublicAttrs }> = [];
  const identities = all.map(node => ({ node, quid: plan.runtime.nodeToQuid.get(node) }));
  const issued = new Set(plan.runtime.issuedQuids);
  let verifyPublished: (() => void) | undefined;
  let restoreRemoved: (() => void) | undefined;
  const containers = new Set<Node>();
  for (const node of oldNodes) {
    const target = content_target_for_owner(node), parent = get_dom_for_node(node)?.parentNode;
    if (target !== undefined) containers.add(target);
    if (parent != null) containers.add(parent);
  }
  const endPublication = begin_mutation_publication(all, [...containers]);
  try {
    try {
      if (!precise) captureLegacy();
      if (plan.borrowedRootRebase !== undefined) {
        const { from, to, element } = plan.borrowedRootRebase;
        unlinkNode(from);
        link_node_to_el(to, element);
        if (from.$_attrs === undefined) delete to.$_attrs;
        else to.$_attrs = clone_node(from.$_attrs);
      }
      apply_shadow_node(plan.root, (node, element, before, after) => pendingAttrs.push({ node, element, before, after }));
      // This validated plan is the complete final placement. Ordinary indexing
      // intentionally does not steal an already-owned child from another parent.
      // Continuity, however, can move that exact child (including relationships).
      for (const owner of plan.finalNodes) {
        for (const child of owner.$_content) if (is_Node(child)) claim_node_parent(child, owner);
      }
      bind_graph_runtime(plan.root.node, plan.runtime);
      for (const transfer of transfers) transfer.apply();
      admit_livetree_quid_graph_preserving_absence(plan.root.node, plan.runtime);
      if (plan.borrowedRootRebase !== undefined) {
        const { to, element } = plan.borrowedRootRebase, quid = to.$_meta?.[HSON_META_QUID];
        if (quid === undefined) element.removeAttribute("hson:quid");
        else element.setAttribute("hson:quid", quid);
      }
      if (precise) {
        const elementary = priorOwners?.map(({ owner, before, owns }) =>
          prepare_precise_browser_children(before, plan_mounted_browser_owner(owner)!, () => canCompensate() && owns(), plan.runtime));
        compound = elementary === undefined || elementary.some(change => change === undefined)
          ? prepare_compound_browser_children(compoundBefore.map(({ owner, before, owns }) => ({
            before, after: plan_mounted_browser_owner(owner)!, owns,
          })), plan.runtime, canCompensate, plan.incrementalMoves) : undefined;
        const prepared = compound === undefined ? elementary!.filter(change => change !== undefined) : [compound];
        verifyPredecessor = compound?.verifyPredecessor ?? (() => {
          for (const { before, owns } of priorOwners!) {
            prepare_precise_browser_children(before, before, owns, plan.runtime)!.qualify();
          }
        });
        for (const change of prepared) change.qualify();
        verifiedPrior = true;
        assertCurrent();
        for (const change of prepared) change.apply(effects, assertCurrent);
        for (const { node, element, before, after } of pendingAttrs) {
          assert_lowered_native_attrs(element, before);
          const owns = capture_owned_native_position(node);
          realize_attrs_replacement(element, before, after, effects, () => canCompensate() && owns(), assertCurrent);
        }
        // Only the retired placement roots leave the live tree. Descendant
        // ownership and identity cleanup does not dismantle the detached DOM.
        for (const removed of plan.removedRoots) prune_retained_graph_descendants(removed, plan.finalNodes);
        try {
          restoreRemoved = prepare_precise_retirement(plan.removedRoots, plan.runtime, effects, assertCurrent,
            canCompensate, () => { verifiedPrior = false; });
        } catch (cause) {
          // EventTarget exposes no listener inventory or original registration order.
          verifiedPrior = false;
          throw cause;
        }
        assertCurrent();
        for (const change of prepared) change.verify();
        verifyPublished = () => {
          for (const change of prepared) change.verifyPublished();
          for (const { node, element, after } of pendingAttrs) {
            if (!capture_owned_native_position(node)()) throw new Error("Projected attribute placement changed during publication.");
            assert_lowered_native_attrs(element, after);
          }
        };
      } else {
        if (restoreLegacy === undefined) captureLegacy();
        for (const { element, before, after } of pendingAttrs) realize_attrs_replacement(element, before, after, effects, () => true);
        for (const owner of plan.affectedOwners) reconcile_owner_dom(owner, plan.runtime);
        for (const removed of plan.removedRoots) prune_retained_graph_descendants(removed, plan.finalNodes);
        restoreRemoved = prepare_terminal_dom(plan.removedRoots);
      }
      publishCorrespondence?.();
      assertCurrent();
      verifyPublished?.();
    } catch (cause) {
      const failures: unknown[] = [];
      const recover = (run: () => void): void => {
        try { run(); } catch (failure) { failures.push(failure); }
      };
      if (restoreRemoved !== undefined && canCompensate()) recover(restoreRemoved);
      const compensation = precise ? effects.compensate(cause) : cause;
      if (compensation !== cause) failures.push(compensation);
      if (precise && verifiedPrior && canCompensate()) {
        // Verify the mounted predecessor again after every inverse completes.
        recover(verifyPredecessor!);
      }
      if (plan.borrowedRootRebase !== undefined) {
        unlinkNode(plan.borrowedRootRebase.to);
        link_node_to_el(plan.borrowedRootRebase.from, plan.borrowedRootRebase.element);
      }
      for (const shell of shells) {
        shell.node.$_content = shell.content;
        if (shell.attrs === undefined) delete shell.node.$_attrs; else shell.node.$_attrs = shell.attrs;
        if (shell.meta === undefined) delete shell.node.$_meta; else shell.node.$_meta = shell.meta;
        release_node_parent(shell.node);
        if (shell.parent) claim_node_parent(shell.node, shell.parent);
      }
      if (precise && verifiedPrior && canCompensate()) recover(() => {
        for (const { node, element, before } of pendingAttrs) {
          if (!attrPositions.get(node)?.()) throw new Error("Native attribute predecessor placement changed during restoration.");
          assert_lowered_native_attrs(element, before);
        }
      });
      if (restoreLegacy !== undefined && canCompensate()) recover(restoreLegacy);
      const unresolvedNative = new Map<Node, HsonNode>();
      for (const node of fresh) {
        release_node_parent(node);
        if (mappings.get(node) === undefined) {
          const dom = get_dom_for_node(node);
          if (!precise && dom?.parentNode && canCompensate()) recover(() => dom.parentNode!.removeChild(dom));
          if (dom?.isConnected) unresolvedNative.set(dom, node);
          unlinkNode(node);
        }
      }
      // Restore only this plan's subject claims; unrelated runtime work is not ours.
      for (const node of all) {
        const quid = plan.runtime.nodeToQuid.get(node);
        if (quid && plan.runtime.quidToNode.get(quid) === node) plan.runtime.quidToNode.delete(quid);
        if (quid && !issued.has(quid)) plan.runtime.issuedQuids.delete(quid);
        plan.runtime.nodeToQuid.delete(node);
      }
      for (const { node, quid } of identities) if (quid) {
        plan.runtime.nodeToQuid.set(node, quid); plan.runtime.quidToNode.set(quid, node);
      }
      release_nodes_runtime(fresh, plan.runtime);
      bind_graph_runtime(plan.root.node, plan.runtime);
      const primary = failures.length === 0 ? cause : new AggregateError([cause, ...failures],
        "Document structural projection and compensation failed.", { cause });
      const nativeOnly = compound?.unresolvedNative();
      const verified = precise && verifiedPrior && canCompensate() && failures.length === 0 && unresolvedNative.size === 0;
      throw new IncrementalNativeFailure(verified, primary, true,
        verified ? undefined : { nodes: unresolvedNative, nativeOnly, attrs: effects.attributeWrites });
    }
    // Everything fallible in native projection/cleanup has completed. Retirement
    // and correspondence publication now refer to the coherent final graph.
    const failures: unknown[] = [];
    for (const removed of plan.removedRoots) {
      try {
        release_subtree_ownership(removed);
        dispose_node_deep(removed, plan.runtime, false, precise ? "preserve" : true);
      } catch (cause) { failures.push(cause); }
    }
    try { assertCurrent(); } catch (cause) { failures.push(cause); }
    if (failures.length) throw new IncrementalNativeFailure(false,
      new AggregateError(failures, "Projected retirement did not finish."), false);
    mark_linked_projection_subjects(plan.root.node);
    index_subtree_ownership(plan.root.node);
    return verifyPublished;
  } finally { endPublication(); }
}

function shadow_existing(
  node: HsonNode,
  persistedQuidForExisting: PersistedQuidLookup,
  parent?: ShadowNode,
): ShadowNode {
  const persistedQuid = persistedQuidForExisting(node);
  const shadow: ShadowNode = {
    node,
    fresh: false,
    ...(parent === undefined ? {} : { parent }),
    ...(persistedQuid === undefined ? {} : { persistedQuid }),
    attrs: must_attrs(node.$_attrs ?? {}),
    content: [],
  };
  shadow.content = node.$_content.map((item) => is_Node(item)
    ? shadow_existing(item, persistedQuidForExisting, shadow)
    : item);
  return shadow;
}

function shadow_insert_content(
  target: ShadowNode,
  content: HsonNode | Primitive,
  continuity: ContinuityPlanningContext,
): ShadowContent {
  if ((target.node.$_tag === ELEM_TAG || target.node.$_tag === ROOT_TAG) && typeof content === "string") {
    return plan_continuous_content(
      target,
      undefined,
      { $_tag: STR_TAG, $_content: [content] },
      continuity,
    );
  }
  return plan_continuous_content(target, undefined, materialize_owned_occurrences(content), continuity);
}

function plan_replacement(
  parent: ShadowNode,
  current: ShadowContent | undefined,
  replacementInput: HsonNode | Primitive,
  lineage: DocumentReplacementLineage | undefined,
  continuity: ContinuityPlanningContext,
): ShadowContent {
  const replacement = materialize_owned_occurrences(replacementInput);
  if (is_Node(replacement) && is_shadow_node(current) && lineage !== undefined) {
    // Explicit lineage is the portable continuity source. The receiving Mirror
    // realizes its own local QUIDs in this detached planning copy only.
    for (const entry of lineage) {
      const source = shadow_at_relative_path(current, entry.source);
      const destination = node_at_relative_path(replacement, entry.destination);
      const quid = source?.persistedQuid;
      if (quid === undefined || destination === undefined) continue;
      const existing = is_ordinary_element_node(destination) ? destination.$_meta?.[HSON_META_QUID] : undefined;
      if (existing !== undefined && existing !== quid) {
        throw new DocumentMirrorError(
          DOCUMENT_MIRROR_QUID_MISMATCH_ERROR_CODE,
          "Replacement lineage conflicts with local projected identity.",
        );
      }
      if (existing === undefined) assign_hson_node_quid(destination, quid);
    }
  }
  const reservedRetainedOwners = new Set<HsonNode>();
  if (is_Node(replacement)) for (const candidate of collect_subtree_nodes(replacement, "pre")) {
    if (!is_ordinary_element_node(candidate)) continue;
    const quid = candidate.$_meta?.[HSON_META_QUID];
    const prior = quid === undefined ? undefined : continuity.byQuid.get(quid);
    if (prior?.node.$_tag === candidate.$_tag) reservedRetainedOwners.add(prior.node);
  }
  return plan_continuous_content(parent, current, replacement, { ...continuity, reservedRetainedOwners });
}

function shadow_at_relative_path(root: ShadowNode, path: readonly number[]): ShadowNode | undefined {
  let current: ShadowContent = root;
  for (const segment of path) {
    if (!is_shadow_node(current)) return undefined;
    current = current.content[segment];
  }
  return is_shadow_node(current) ? current : undefined;
}

function node_at_relative_path(root: HsonNode, path: readonly number[]): HsonNode | undefined {
  let current: HsonNode | Primitive = root;
  for (const segment of path) {
    if (!is_Node(current)) return undefined;
    current = current.$_content[segment];
  }
  return is_Node(current) ? current : undefined;
}

function plan_continuous_content(
  parent: ShadowNode,
  current: ShadowContent | undefined,
  replacement: HsonNode | Primitive,
  continuity: ContinuityPlanningContext,
  preserveUnquiddedPosition = false,
): ShadowContent {
  if (!is_Node(replacement)) return replacement;

  const replacementQuid = is_ordinary_element_node(replacement)
    ? replacement.$_meta?.[HSON_META_QUID]
    : undefined;
  const continuous = replacementQuid === undefined
    ? undefined
    : continuity.byQuid.get(replacementQuid);

  if (continuous !== undefined && is_ordinary_element_node(continuous.node)) {
    if (replacementQuid === undefined) throw new Error("Continuous subject planning requires persisted identity.");
    if (continuous.node.$_tag === replacement.$_tag) {
      return plan_compatible_subject(parent, continuous, replacement, continuity, preserveUnquiddedPosition);
    }
    const transferred = shadow_fresh_continuous(replacement, parent, continuous, continuity);
    if (!is_shadow_node(transferred)) throw new Error("QUID lineage transfer target is not a node.");
    continuity.transfers.push(Object.freeze({
      quid: replacementQuid,
      from: continuous.node,
      to: transferred.node,
    }));
    return transferred;
  }

  if (preserveUnquiddedPosition && replacementQuid === undefined && is_shadow_node(current)
    && is_ordinary_element_node(current.node) && is_ordinary_element_node(replacement)
    && current.node.$_tag === replacement.$_tag
    && current.node.$_meta?.[HSON_META_QUID] === undefined
    && current.persistedQuid === undefined) {
    // A borrowed SSR tree has no portable QUIDs. Snapshot convergence keeps
    // compatible DOM subjects at their current ordered positions.
    const shadow: ShadowNode = { node: current.node, fresh: false, parent,
      attrs: must_attrs(replacement.$_attrs ?? {}), content: [] };
    shadow.content = replacement.$_content.map((item, index) =>
      plan_continuous_content(shadow, current.content[index], item, continuity, true));
    return shadow;
  }

  if (is_shadow_node(current)
    && current.node.$_tag.startsWith(HSON_SYS_PREFIX)
    && current.node.$_tag === replacement.$_tag) {
    const shadow: ShadowNode = {
      node: current.node,
      fresh: false,
      parent,
      attrs: must_attrs(replacement.$_attrs ?? {}),
      content: [],
    };
    shadow.content = replacement.$_content.map((item, index) =>
      plan_continuous_content(shadow, current.content[index], item, continuity, preserveUnquiddedPosition));
    return shadow;
  }

  return shadow_fresh_continuous(
    replacement,
    parent,
    is_shadow_node(current) ? current : undefined,
    continuity,
  );
}

function plan_compatible_subject(
  parent: ShadowNode,
  current: ShadowNode,
  replacement: HsonNode,
  continuity: ContinuityPlanningContext,
  preserveUnquiddedPosition = false,
): ShadowNode {
  const quid = current.persistedQuid;
  if (quid === undefined) throw new Error("Compatible subject planning requires persisted identity.");
  const shadow: ShadowNode = {
    node: current.node,
    fresh: false,
    parent,
    persistedQuid: quid,
    replacementSource: replacement,
    attrs: must_attrs(replacement.$_attrs ?? {}),
    content: [],
  };
  shadow.content = replacement.$_content.map((item, index) =>
    plan_continuous_content(shadow, current.content[index], item, continuity, preserveUnquiddedPosition));
  return shadow;
}

function shadow_fresh_continuous(
  replacement: HsonNode,
  parent: ShadowNode,
  prior: ShadowNode | undefined,
  continuity: ContinuityPlanningContext,
): ShadowNode {
  const persistedQuid = is_ordinary_element_node(replacement)
    ? replacement.$_meta?.[HSON_META_QUID]
    : undefined;
  const shadow: ShadowNode = {
    node: replacement,
    fresh: true,
    parent,
    ...(persistedQuid === undefined ? {} : { persistedQuid }),
    attrs: must_attrs(replacement.$_attrs ?? {}),
    content: [],
  };
  // A fresh positional neighbour cannot borrow a subtree that is separately
  // claimed by an explicit compatible replacement occurrence.
  const priorContent = prior === undefined || continuity.reservedRetainedOwners?.has(prior.node)
    ? undefined : prior.content;
  shadow.content = replacement.$_content.map((item, index) =>
    plan_continuous_content(shadow, priorContent?.[index], item, continuity));
  return shadow;
}

function resolve_shadow_target(root: ShadowNode, target: LiveMapDocumentCommitTarget, operation: string): ShadowNode {
  let current = root;
  for (const segment of target.path) {
    const child = current.content[segment];
    if (!is_shadow_node(child)) throw content_path_error(operation);
    current = child;
  }
  if (target.witness !== undefined
    && current.persistedQuid !== undefined
    && current.persistedQuid !== target.witness.quid) {
    throw new DocumentMirrorError(
      DOCUMENT_MIRROR_QUID_MISMATCH_ERROR_CODE,
      `Canonical path target for ${operation} does not match its persisted-QUID witness.`,
    );
  }
  return current;
}

function apply_shadow_node(
  shadow: ShadowNode,
  stageAttrs: (node: HsonNode, element: Element, before: CanonicalPublicAttrs, after: CanonicalPublicAttrs) => void,
): HsonNode {
  if (shadow.replacementSource !== undefined) copy_replacement_shell(shadow.node, shadow.replacementSource);
  shadow.node.$_content = shadow.content.map((item) => is_shadow_node(item) ? apply_shadow_node(item, stageAttrs) : item);
  if (is_ordinary_element_node(shadow.node)) {
    apply_projected_attrs_replacement(shadow.node, shadow.attrs, undefined,
      (element, before, after) => stageAttrs(shadow.node, element, before, after));
  }
  return shadow.node;
}

function copy_replacement_shell(target: HsonNode, source: HsonNode): void {
  if (target.$_tag !== source.$_tag) {
    throw new DocumentMirrorError(
      DOCUMENT_MIRROR_REUSE_INCOMPATIBLE_ERROR_CODE,
      "A same-QUID replacement changed element kind during structural application.",
    );
  }
  target.$_tag = source.$_tag;
  if (source.$_meta === undefined) delete target.$_meta;
  else target.$_meta = clone_node(source.$_meta);
}

function reconcile_owner_dom(owner: HsonNode, runtime: LiveTreeRuntime): void {
  try {
    reconcile_browser_realization_children(owner, runtime);
  } catch (cause) {
    throw new DocumentMirrorError(
      DOCUMENT_MIRROR_STRUCTURAL_UPDATE_FAILED_ERROR_CODE,
      "Mounted DOM structural projection failed.",
      cause,
    );
  }
}

function validate_shadow_against_canonical(shadow: ShadowNode, canonical: HsonNode, introducedIdentities?: ReadonlySet<string>): void {
  if (shadow.node.$_tag !== canonical.$_tag) throw content_mismatch();
  if (!canonical_public_attrs_equal(shadow.attrs, must_attrs(canonical.$_attrs ?? {}))) throw content_mismatch();
  const canonicalQuid = is_ordinary_element_node(canonical) ? canonical.$_meta?.[HSON_META_QUID] : undefined;
  // Portable scoped inserts omit local identities. Only fresh planned nodes
  // may receive identities proven introduced by this accepted commit and
  // present at the exact final canonical coordinate. Existing or supplied
  // identities still require exact equality; normal runtime collision checks follow.
  if (shadow.fresh && shadow.persistedQuid === undefined && canonicalQuid !== undefined
    && introducedIdentities?.has(canonicalQuid)) {
    shadow.persistedQuid = canonicalQuid;
    assign_hson_node_quid(shadow.node, canonicalQuid);
  }
  if (shadow.persistedQuid !== canonicalQuid) throw content_mismatch();
  if (shadow.content.length !== canonical.$_content.length) throw content_mismatch();
  for (let index = 0; index < shadow.content.length; index += 1) {
    const planned = shadow.content[index];
    const expected = canonical.$_content[index];
    if (is_shadow_node(planned) && is_Node(expected)) validate_shadow_against_canonical(planned, expected, introducedIdentities);
    else if (is_shadow_node(planned) || is_Node(expected) || !Object.is(planned, expected)) throw content_mismatch();
  }
}

function validate_final_quids(
  root: ShadowNode,
  oldNodes: ReadonlySet<HsonNode>,
  finalNodes: ReadonlySet<HsonNode>,
  runtime: LiveTreeRuntime,
): void {
  const byQuid = new Map<string, HsonNode>();
  walk_shadow(root, (shadow) => {
    const quid = shadow.persistedQuid;
    if (quid === undefined) return;
    const duplicate = byQuid.get(quid);
    if (duplicate !== undefined && duplicate !== shadow.node) {
      throw new DocumentMirrorError(
        DOCUMENT_MIRROR_QUID_COLLISION_ERROR_CODE,
        "Projected structural result contains duplicate persisted QUIDs.",
      );
    }
    byQuid.set(quid, shadow.node);
    const registered = get_node_by_quid(quid, runtime);
    if (registered !== undefined && registered !== shadow.node
      && (!oldNodes.has(registered) || finalNodes.has(registered))) {
      throw new DocumentMirrorError(
        DOCUMENT_MIRROR_QUID_COLLISION_ERROR_CODE,
        "Inserted persisted QUID is owned by another active LiveTree node.",
      );
    }
  });
}

function validate_incoming_quids(
  incomingRoots: readonly ShadowContent[],
  oldNodes: ReadonlySet<HsonNode>,
  finalNodes: ReadonlySet<HsonNode>,
  runtime: LiveTreeRuntime,
): void {
  const visited = new Set<ShadowNode>();
  const visit = (shadow: ShadowContent): void => {
    if (!is_shadow_node(shadow) || visited.has(shadow) || !finalNodes.has(shadow.node)) return;
    visited.add(shadow);
    const quid = shadow.persistedQuid;
    if (quid !== undefined) {
      const registered = get_node_by_quid(quid, runtime);
      if (registered !== undefined && registered !== shadow.node
        && (!oldNodes.has(registered) || finalNodes.has(registered))) {
        throw new DocumentMirrorError(
          DOCUMENT_MIRROR_QUID_COLLISION_ERROR_CODE,
          "Inserted persisted QUID is owned by another active LiveTree node.",
        );
      }
    }
    for (const child of shadow.content) visit(child);
  };
  for (const root of incomingRoots) visit(root);
}

function index_shadow_quids(root: ShadowNode): ReadonlyMap<string, ShadowNode> {
  const byQuid = new Map<string, ShadowNode>();
  walk_shadow(root, (shadow) => {
    const quid = shadow.persistedQuid;
    if (quid === undefined) return;
    const prior = byQuid.get(quid);
    if (prior !== undefined && prior.node !== shadow.node) {
      throw new DocumentMirrorError(
        DOCUMENT_MIRROR_QUID_COLLISION_ERROR_CODE,
        "Projected structural input contains duplicate active persisted QUIDs.",
      );
    }
    byQuid.set(quid, shadow);
  });
  return byQuid;
}

function prune_retained_graph_descendants(
  removedRoot: HsonNode,
  finalNodes: ReadonlySet<HsonNode>,
): void {
  const retained: Array<HsonNode | Primitive> = [];
  for (const item of removedRoot.$_content) {
    if (!is_Node(item)) {
      retained.push(item);
      continue;
    }
    if (finalNodes.has(item)) continue;
    prune_retained_graph_descendants(item, finalNodes);
    retained.push(item);
  }
  removedRoot.$_content = retained;
}

function find_removed_roots(root: HsonNode, finalNodes: ReadonlySet<HsonNode>): HsonNode[] {
  const removed: HsonNode[] = [];
  const walk = (node: HsonNode, parentRemoved: boolean): void => {
    const isRemoved = !finalNodes.has(node);
    if (isRemoved && !parentRemoved) removed.push(node);
    // A retained intermediary is pruned from a removed ancestor; its outgoing
    // descendants therefore need their own terminal cleanup roots.
    for (const child of node.$_content) if (is_Node(child)) walk(child, isRemoved);
  };
  for (const child of root.$_content) if (is_Node(child)) walk(child, false);
  return removed;
}

function collect_shadow_nodes(root: ShadowNode, result: Set<HsonNode>): void {
  walk_shadow(root, (shadow) => {
    if (result.has(shadow.node)) throw new DocumentMirrorError(DOCUMENT_MIRROR_REUSE_INCOMPATIBLE_ERROR_CODE, "One projected subject cannot occupy two structural positions.");
    result.add(shadow.node);
  });
}

function walk_shadow(root: ShadowNode, visit: (node: ShadowNode) => void): void {
  visit(root);
  for (const child of root.content) if (is_shadow_node(child)) walk_shadow(child, visit);
}

function add_ordinary_owner(owners: Set<ShadowNode>, target: ShadowNode): void {
  let current: ShadowNode | undefined = target;
  while (current !== undefined) {
    if (is_ordinary_element_node(current.node)) {
      owners.add(current);
      return;
    }
    current = current.parent;
  }
}

function is_shadow_node(input: ShadowContent | undefined): input is ShadowNode {
  return typeof input === "object" && input !== null && "node" in input && "content" in input;
}

function must_attrs(input: unknown): CanonicalPublicAttrs {
  const attrs = decode_public_attrs(input);
  if (attrs !== undefined) return attrs;
  throw new DocumentMirrorError(
    DOCUMENT_MIRROR_CONTENT_MISMATCH_ERROR_CODE,
    "Structural transaction contains invalid ordinary attributes.",
  );
}

function assert_insert_index(target: ShadowNode, index: number, operation: string): void {
  if (Number.isInteger(index) && index >= 0 && index <= target.content.length) return;
  throw content_index_error(operation, index);
}

function assert_existing_index(target: ShadowNode, index: number, operation: string): void {
  if (Number.isInteger(index) && index >= 0 && index < target.content.length) return;
  throw content_index_error(operation, index);
}

function content_path_error(operation: string): DocumentMirrorError {
  return new DocumentMirrorError(
    DOCUMENT_MIRROR_CONTENT_PATH_INVALID_ERROR_CODE,
    `Structural operation ${operation} does not resolve to a projected raw content target.`,
  );
}

function content_index_error(operation: string, index: number): DocumentMirrorError {
  return new DocumentMirrorError(
    DOCUMENT_MIRROR_CONTENT_INDEX_INVALID_ERROR_CODE,
    `Structural operation ${operation} has invalid raw content index ${index}.`,
  );
}

function content_mismatch(): DocumentMirrorError {
  return new DocumentMirrorError(
    DOCUMENT_MIRROR_CONTENT_MISMATCH_ERROR_CODE,
    "Planned projected structure does not match the canonical final graph.",
  );
}
