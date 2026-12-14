import { copy_event_attachments } from "../../core/authored-event-names.js";
import { materialize_owned_graph } from "../../internal/materialize-owned-occurrences.js";
import { copy_part_literal_sigils } from "../../internal/part-scalar-source.js";
import { ARR_TAG, ELEM_TAG, OBJ_TAG, ROOT_TAG, STR_TAG, VAL_TAG } from "../../core/constants.js";
import { is_Node } from "../../core/node-guards.js";
import type { HsonNode } from "../../core/types.js";
import {
  capture_exact_hson_graph,
  capture_parsed_hson_graph,
  qualify_exact_hson_graph,
  type ExactHsonRole,
} from "../../internal/exact-node-qualification.js";

type Family = "data" | "document";

function root_role(root: HsonNode, family?: Family): ExactHsonRole {
  if (family === "data") return "data-root";
  if (family === "document") return "document-source";
  const first = root.$_content[0];
  return root.$_tag === OBJ_TAG || root.$_tag === ARR_TAG
    || (root.$_tag === ROOT_TAG && is_Node(first) && (first.$_tag === OBJ_TAG || first.$_tag === ARR_TAG))
    ? "data-root" : "document-source";
}

/**
 * Fresh Document storage needs one canonical node per native occurrence.
 * Call only after exact capture and role qualification of supplied material.
 */
export function own_livemap_document_occurrences(root: HsonNode): HsonNode {
  const seen = new WeakSet<HsonNode>();
  const pending = [root];
  while (pending.length !== 0) {
    const node = pending.pop()!;
    if (seen.has(node)) return materialize_owned_graph(root, (source, target) => {
      copy_event_attachments(source, target);
      copy_part_literal_sigils(source, target);
    });
    seen.add(node);
    for (const child of node.$_content) {
      if (!is_Node(child)) continue;
      Object.defineProperty(pending, pending.length, { value: child, enumerable: true, configurable: true, writable: true });
    }
  }
  return root;
}

/** Public raw ownership: exact storage, contextual roles, and no QUID claims. */
export function admit_public_livemap_root(input: unknown, family: Family, operation: string): HsonNode {
  const root = capture_exact_hson_graph(input, operation, true);
  qualify_exact_hson_graph(root, operation, root_role(root, family), true);
  return root;
}

/** Capture a freshly parsed document for authored composition. */
export function admit_authored_livemap_document(input: HsonNode, operation: string): HsonNode {
  const root = capture_parsed_hson_graph(input, operation);
  qualify_exact_hson_graph(root, operation, "document-source", true);
  return root;
}

/** Structural proof only. The calling owner still supplies identity authority. */
export function admit_owned_livemap_root(input: unknown, family?: Family, operation = "LiveMap.root"): HsonNode {
  const root = capture_exact_hson_graph(input, operation, false);
  qualify_exact_hson_graph(root, operation, root_role(root, family), true);
  return root;
}

/** Qualify a private node in an existing document content receiver. */
export function qualify_livemap_content(node: HsonNode, endpoint: HsonNode, operation: string, rootCarrier: boolean): void {
  const role: ExactHsonRole = endpoint.$_tag === ELEM_TAG || endpoint.$_tag === ROOT_TAG
    ? rootCarrier && endpoint.$_tag === ROOT_TAG && node.$_tag === ELEM_TAG ? "element-content" : "document-item"
    : "element-content";
  qualify_exact_hson_graph(node, operation, role, true);
}

/** Before reconciliation/publication, qualify an already private document candidate. */
export function qualify_livemap_document(root: HsonNode, operation: string): void {
  const evidence = sealedRoots.get(root);
  if (evidence === "document" || evidence === "complete") return;
  qualify_exact_hson_graph(root, operation, "document-root", true);
  if (sealedRoots.has(root)) sealedRoots.set(root, "document");
}

/** Qualify the complete private Data candidate without recapturing its storage. */
export function qualify_livemap_data(root: HsonNode, operation: string): void {
  qualify_exact_hson_graph(root, operation, "data-root", false);
}

/** Primitive slot construction is explicit, never a node relationship repair. */
export function is_livemap_primitive_slot(endpoint: HsonNode, value: unknown): boolean {
  if (endpoint.$_tag === STR_TAG) return typeof value === "string";
  if (endpoint.$_tag === VAL_TAG) return value === null || typeof value === "boolean"
    || typeof value === "number" && Number.isFinite(value);
  return (endpoint.$_tag === ROOT_TAG || endpoint.$_tag === ELEM_TAG) && typeof value === "string";
}

// Only owner-qualified roots can vouch for the immutability of their descendants.
const sealedRoots = new WeakMap<HsonNode, "storage" | "document" | "complete">();

/** Only after exact Document qualification, invariants, connector exclusion
 * and parser closure. This says nothing about CSS, Schema, identities or DOM. */
export function record_complete_livemap_document(root: HsonNode): void {
  if (sealedRoots.has(root)) sealedRoots.set(root, "complete");
}

export function is_complete_livemap_document(root: HsonNode): boolean {
  return sealedRoots.get(root) === "complete";
}

export function is_sealed_livemap_graph(root: HsonNode): boolean {
  return sealedRoots.has(root);
}

/** Seal private canonical storage before it can be borrowed by multiple
 * transaction versions. Admission creates mutable plain records. Shared children
 * of later path copies have already been sealed through this same boundary. */
export function seal_livemap_graph(root: HsonNode): HsonNode {
  const pending: object[] = [root];
  while (pending.length) {
    const value = pending.pop()!;
    if (Object.isFrozen(value)) continue;
    for (const child of Object.values(value)) {
      if (child !== null && typeof child === "object") pending.push(child);
    }
    Object.freeze(value);
  }
  if (!sealedRoots.has(root)) sealedRoots.set(root, "storage");
  return root;
}
