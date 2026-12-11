import { is_Node, is_ordinary_element_node } from "../../core/node-guards.js";
import type { OrderedProjectedValue } from "../../core/ordered-projected-value.js";
import type { HsonNode, Primitive, ReadonlyHsonNode } from "../../core/types.js";
import type { PortableDocumentStylesheet } from "../../internal/css/portable-document-stylesheet.js";
import type { LiveMapDocumentPath } from "../../types/livemap.types.js";
import type { LiveMapProjectedDataOp } from "./livemap.data-operation.js";
import type { LiveMapDocumentIdentityOverlay } from "./livemap.document.identity.js";
import type { DocumentGraphOp, DocumentReplacementLineage } from "./livemap.document.lineage.js";
import {
  append_document_path, document_path_effect_for_graph_operation, document_path_equal,
  parent_document_path, resolve_document_path, transform_document_path,
  validate_document_path, type LiveMapDocumentPathEffect,
} from "./livemap.document.path.js";
import type { HostedAuthorityFence, HostedRegistryBinding } from "./livemap.hosted.js";
import type { DocumentScopedQuads } from "./livemap.document.scoped-quad.js";
import type { InternalLiveMapAggregateAuthority } from "./livemap.internal.js";

type ProjectionPosition = Readonly<{ digest: string | undefined; sequence: number }>;
/** Echo retains the exact invocation and attachment behind this post-install fence. */
export type ReceivingDelivery = Readonly<{
  before: ProjectionPosition;
  after: ProjectionPosition;
  assertCurrent: () => void;
  terminalWithdrawal?: true;
}>;

export type ReceivingPosition = Readonly<{
  /** Exact root-free composition generation, independent of client-local commits. */
  generation: object;
  authority?: HostedAuthorityFence;
  revision: number;
  mapRevision: number;
  registryDigest?: string;
}>;

export type ReceivingDocumentVersion = Readonly<{
  binding: HostedRegistryBinding;
  root: ReadonlyHsonNode;
  overlay: LiveMapDocumentIdentityOverlay;
  css: PortableDocumentStylesheet;
  scopes: DocumentScopedQuads | undefined;
}>;

type Owner = Readonly<{ path: LiveMapDocumentPath; edges: readonly (ReadonlyHsonNode | Primitive)[] }>;
type OwnerChange = Readonly<{ before: Owner; after: Owner }>;
type CompanionChange<T> = Readonly<{ before: T; after: T }>;
export type ReceivingGraphStep = Readonly<{
  index: number;
  effect?: LiveMapDocumentPathEffect;
  lineage?: DocumentReplacementLineage;
  owners?: readonly OwnerChange[];
  attrs?: CompanionChange<ReadonlyHsonNode["$_attrs"]> & Readonly<{ path: LiveMapDocumentPath }>;
}>;
/** A delivery coordinate for explicit and scoped effects. Flat retirement
 * can add a final implicit effect, after all delivery coordinates. These
 * ordered states are evidence. Realization uses the final accepted stylesheet. */
export type ReceivingCssStep = CompanionChange<PortableDocumentStylesheet> & Readonly<{ index?: number }>;

export type ReceivingDocumentConsequence = Readonly<{
  before?: ReceivingDocumentVersion;
  after?: ReceivingDocumentVersion;
  /** Whole-cut replacement can end continuity even when a physical root could be borrowed. */
  reset?: true;
  graph: readonly ReceivingGraphStep[];
  css: readonly ReceivingCssStep[];
}>;

export type ReceivingConsequence = Readonly<{
  owner: InternalLiveMapAggregateAuthority;
  kind: "update" | "progress" | "topology" | "cut" | "withdrawal";
  before: ReceivingPosition;
  after: ReceivingPosition;
  delivery?: Pick<ReceivingDelivery, "before" | "after">;
  documents: readonly ReceivingDocumentConsequence[];
  events?: CompanionChange<readonly OrderedProjectedValue[]> & Readonly<{
    /** Authenticated shared effects in delivery order. A cut supplies its ordered partitions. */
    operations?: readonly Readonly<{ index: number; effect: LiveMapProjectedDataOp }>[];
  }>;
}>;

/** One synchronous projected-add invocation, completed at its existing install callback. */
declare const RECEIVING_TOPOLOGY: unique symbol;
export type ReceivingTopologyToken = Readonly<{ [RECEIVING_TOPOLOGY]?: never }>;

/** Synchronous internal borrow. Callback code may use roots, edges and companion values only
 * within the callback and must recheck before publishing realization. */
export type ReceivingConsequenceBorrow = Readonly<{ read: () => ReceivingConsequence }>;
export type ReceivingConsequenceObserver = (borrow: ReceivingConsequenceBorrow) => void;

/** A native local attachment handles every accepted obligation. The accepted
 * intent is available even if the Document endpoints can no longer be borrowed. */
export type LocalDocumentConsequence = ReceivingConsequence & Readonly<{
  descriptors: readonly OrderedProjectedValue[];
}>;
export type LocalDocumentRealizationObserver = Readonly<{
  receive: (borrow: ReceivingConsequenceBorrow, accepted: LocalDocumentConsequence) => void;
}>;

export function deliver_receiving_consequence(observer: ReceivingConsequenceObserver,
  value: ReceivingConsequence, assertCurrent: () => void): void {
  const state: { active?: Readonly<{ value: ReceivingConsequence; assertCurrent: () => void }> } = {
    active: { value, assertCurrent },
  };
  try { observer(Object.freeze({ read: () => read_receiving_consequence(state) })); }
  finally { delete state.active; }
}

function read_receiving_consequence(state: { active?: Readonly<{ value: ReceivingConsequence; assertCurrent: () => void }> }): ReceivingConsequence {
  if (state.active === undefined) throw new Error("Receiving consequence borrow has ended.");
  state.active.assertCurrent();
  return state.active.value;
}

const rootPath = validate_document_path([]);

function owned_node(root: HsonNode, path: LiveMapDocumentPath): HsonNode {
  const node = resolve_document_path(root, "document", path);
  if (!is_Node(node)) throw new Error("Verified Document owner is not a canonical node.");
  return node;
}

function owner_edges(root: HsonNode, path: LiveMapDocumentPath): Owner {
  return Object.freeze({ path, edges: owned_node(root, path).$_content });
}

/** Retain only the endpoints prepared by the receiver. No structural replay or new identity. */
export function receiving_graph_step(index: number, operation: DocumentGraphOp, before: HsonNode, after: HsonNode): ReceivingGraphStep {
  const path = operation.op === "replace-root" ? rootPath : operation.target.path;
  const effect = document_path_effect_for_graph_operation(operation);
  if (effect === undefined) {
    return Object.freeze({ index, ...(operation.op === "ensure-quid" ? {} : {
      attrs: Object.freeze({ path, before: owned_node(before, path).$_attrs, after: owned_node(after, path).$_attrs }),
    }) });
  }
  const pair = (from: LiveMapDocumentPath, to: LiveMapDocumentPath): OwnerChange => Object.freeze({
    before: owner_edges(before, from), after: owner_edges(after, to),
  });
  const owners = [pair(path, path)];
  for (let parent = path; !is_ordinary_element_node(owned_node(before, parent));) {
    const next = parent_document_path(parent);
    if (next === undefined) break;
    parent = next;
    if (is_ordinary_element_node(owned_node(before, parent))) owners.push(pair(parent, parent));
  }
  const lineage = operation.op === "replace-content" ? operation.lineage : undefined;
  if (effect.kind === "replace" && lineage !== undefined) {
    const slot = append_document_path(path, effect.index);
    for (const { source, destination } of lineage) {
      owners.push(pair(validate_document_path([...slot, ...source]), validate_document_path([...slot, ...destination])));
    }
  }
  return Object.freeze({ index, effect, lineage, owners: Object.freeze(owners) });
}

function inverse_effect(effect: LiveMapDocumentPathEffect): LiveMapDocumentPathEffect {
  switch (effect.kind) {
    case "insert": return { ...effect, kind: "delete" };
    case "delete": return { ...effect, kind: "insert" };
    case "move": return { ...effect, from: effect.to, to: effect.from };
    default: return effect;
  }
}

export function map_receiving_step_path(path: LiveMapDocumentPath, step: ReceivingGraphStep, reverse: boolean): LiveMapDocumentPath | undefined {
  if (step.effect === undefined) return path;
  const effect = reverse ? inverse_effect(step.effect) : step.effect;
  const result = transform_document_path(path, effect);
  if (result.kind === "unchanged" || result.kind === "moved") return result.path;
  if (result.kind === "retired" && effect.kind === "replace") {
    const slot = append_document_path(effect.parent, effect.index);
    const relative = validate_document_path(path.slice(slot.length));
    for (const { source, destination } of step.lineage ?? []) {
      if (document_path_equal(relative, reverse ? destination : source)) {
        return validate_document_path([...slot, ...(reverse ? source : destination)]);
      }
    }
  }
  return undefined;
}

/** Compact correspondence of canonical occurrences, including unaddressed carriers and primitive slots.
 * A valid source path without a counterpart is retired (forward) or introduced (reverse).
 * Replacement lineage is exact per subject. It does not confer survival on children of a retained owner. */
export function map_receiving_subject(
  document: ReceivingDocumentConsequence, path: LiveMapDocumentPath, reverse = false,
): LiveMapDocumentPath | undefined {
  const origin = reverse ? document.after : document.before;
  if (origin === undefined || document.before === undefined || document.after === undefined || document.reset) return undefined;
  resolve_document_path(origin.root, "document", path);
  let current: LiveMapDocumentPath | undefined = path;
  if (reverse) {
    for (let index = document.graph.length - 1; index >= 0 && current !== undefined; index--) {
      current = map_receiving_step_path(current, document.graph[index]!, true);
    }
  } else {
    for (const step of document.graph) {
      current = map_receiving_step_path(current, step, false);
      if (current === undefined) break;
    }
  }
  return current;
}
