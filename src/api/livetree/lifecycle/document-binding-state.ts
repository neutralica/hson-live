import { assert_mutation_publication_available } from "./mutation-publication.js";
import type {
  LiveMapDocumentAttributeValue,
  LiveMapDocumentAttrs,
  LiveMapDocumentRequestTarget,
} from "../../../types/livemap.types.js";
import type { CanonicalPublicAttrs, HsonNode } from "../../../core/types.js";

export type DocumentBoundAttrsMutation =
  | Readonly<{ kind: "set"; name: string; value: LiveMapDocumentAttributeValue }>
  | Readonly<{ kind: "setMany"; values: LiveMapDocumentAttrs }>
  | Readonly<{ kind: "drop"; name: string }>
  | Readonly<{ kind: "dropMany"; names: readonly string[] }>
  | Readonly<{ kind: "clear" }>
  | Readonly<{ kind: "replace"; values: LiveMapDocumentAttrs }>
  | Readonly<{
    kind: "transform";
    apply: (current: CanonicalPublicAttrs) => Exclude<DocumentBoundAttrsMutation, { kind: "transform" }>;
  }>;

export type DocumentBoundTextMutation =
  | Readonly<{ kind: "set"; value: string | boolean | number | null }>
  | Readonly<{ kind: "add"; value: string | boolean | number | null }>
  | Readonly<{ kind: "insert"; index: number; value: string | boolean | number | null }>
  | Readonly<{ kind: "overwrite"; value: string | boolean | number | null }>;

export const LIVETREE_LINKED_IDENTITY_REQUIRED_ERROR_CODE =
  "LIVETREE_LINKED_IDENTITY_REQUIRED" as const;

/** Stable failure for a linked handle whose canonical identity authority is unavailable. */
export class LiveTreeLinkedIdentityRequiredError extends Error {
  public readonly code = LIVETREE_LINKED_IDENTITY_REQUIRED_ERROR_CODE;

  public constructor(public readonly operation: string) {
    super(
      `LiveTree ${operation} requires canonical identity for this document-bound node; `
      + "its active authority binding is unavailable or does not support this context.",
    );
    this.name = "LiveTreeLinkedIdentityRequiredError";
  }
}

export type DocumentBindingNodeRegistration = Readonly<{
  owner: object;
  canonicalTarget: LiveMapDocumentRequestTarget;
  canonicalPath: readonly number[];
  persistedQuid?: string;
  nativeCallbacks?: Readonly<{ canInvoke: () => boolean; releases: Set<() => void> }>;
  requireCanonicalIdentity: () => string;
  /** Project accepted document-CSS demand without changing canonical identity or attrs. */
  projectCssIdentity?: (required: boolean) => void;
  delegateAttrs: (mutation: DocumentBoundAttrsMutation) => void;
  delegateAttrsAsync: (mutation: DocumentBoundAttrsMutation) => Promise<void>;
  delegateText: (mutation: DocumentBoundTextMutation) => void;
  delegateTextAsync: (mutation: DocumentBoundTextMutation) => Promise<void>;
  delegateEmpty: () => void;
  delegateEmptyAsync: () => Promise<void>;
  /** True when authority handled removal; false when caller must perform local root teardown. */
  delegateRemove: () => boolean;
  delegateRemoveAsync: () => Promise<void>;
  rejectStructuralMutation: (operation: string) => never;
}>;

const RECEIVING_BINDING_FOR_NODE = new WeakMap<HsonNode, (node: HsonNode) => DocumentBindingNodeRegistration>();

export function route_receiving_document_binding(nodes: readonly HsonNode[],
  resolve: ((node: HsonNode) => DocumentBindingNodeRegistration) | undefined): void {
  for (const node of nodes) {
    if (resolve === undefined) RECEIVING_BINDING_FOR_NODE.delete(node);
    else RECEIVING_BINDING_FOR_NODE.set(node, resolve);
  }
}

export function receiving_document_subject_belongs(node: HsonNode,
  owner: (node: HsonNode) => DocumentBindingNodeRegistration): boolean {
  return RECEIVING_BINDING_FOR_NODE.get(node) === owner;
}

export function is_receiving_document_subject(node: HsonNode): boolean {
  return RECEIVING_BINDING_FOR_NODE.has(node);
}

const DOCUMENT_BINDING_FOR_NODE = new WeakMap<HsonNode, DocumentBindingNodeRegistration>();

export function register_document_binding_node(
  node: HsonNode,
  registration: DocumentBindingNodeRegistration,
): void {
  const existing = DOCUMENT_BINDING_FOR_NODE.get(node);
  if (existing !== undefined && existing.owner !== registration.owner) {
    throw new Error("Projected LiveTree node already belongs to an active document binding.");
  }
  DOCUMENT_BINDING_FOR_NODE.set(node, registration);
}

export function document_binding_for_node(
  node: HsonNode,
): DocumentBindingNodeRegistration | undefined {
  return DOCUMENT_BINDING_FOR_NODE.get(node) ?? RECEIVING_BINDING_FOR_NODE.get(node)?.(node);
}

export function unregister_document_binding_node(node: HsonNode, owner: object): void {
  if (DOCUMENT_BINDING_FOR_NODE.get(node)?.owner === owner) {
    DOCUMENT_BINDING_FOR_NODE.delete(node);
  }
}

/** Reject a public canonical structural write while a projected node is bound. */
export function assert_document_structural_mutation_allowed(node: HsonNode, operation: string): void {
  assert_mutation_publication_available(node);
  document_binding_for_node(node)?.rejectStructuralMutation(operation);
}

export function delegate_document_text_mutation_if_bound(
  node: HsonNode,
  mutation: DocumentBoundTextMutation,
): boolean {
  assert_mutation_publication_available(node);
  const registration = document_binding_for_node(node);
  if (registration === undefined) return false;
  registration.delegateText(mutation);
  return true;
}

export function delegate_document_empty_if_bound(node: HsonNode): boolean {
  assert_mutation_publication_available(node);
  const registration = document_binding_for_node(node);
  if (registration === undefined) return false;
  registration.delegateEmpty();
  return true;
}

export function delegate_document_remove_if_bound(node: HsonNode): boolean {
  assert_mutation_publication_available(node);
  const registration = document_binding_for_node(node);
  if (registration === undefined) return false;
  return registration.delegateRemove();
}
