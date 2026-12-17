import { authored_event_attachment } from "./authored-event-occurrence.js";
import type { DocumentGraphOp } from "../api/livemap/livemap.document.lineage.js";
import { is_hson_identifier } from "../core/hson-name.js";
import { is_Node } from "../core/node-guards.js";
import {
  is_ordered_projected_object,
  ordered_projected_array,
  ordered_projected_object,
  type OrderedProjectedObject,
  type OrderedProjectedValue,
} from "../core/ordered-projected-value.js";
import type { HsonNode } from "../core/types.js";
import type { LiveMapDocumentPath } from "../types/livemap.types.js";
import type { LiveMapDocumentIdentityOverlay } from "../api/livemap/livemap.document.identity.js";
import {
  append_document_path,
  document_path_effect_for_graph_operation,
  document_path_is_prefix,
  resolve_document_path,
  map_document_operation_path,
  document_path_equal,
  validate_document_path,
} from "../api/livemap/livemap.document.path.js";

function field(value: OrderedProjectedObject, name: string): OrderedProjectedValue | undefined {
  return value.entries.find(([key]) => key === name)?.[1];
}

/** The Schema validates shape, while descriptor IDs occupy one global namespace. */
export function validate_interaction_descriptor_ids(descriptors: OrderedProjectedValue | undefined): void {
  if (!Array.isArray(descriptors)) throw new TypeError("Canonical interaction descriptors must be an array.");
  const ids = new Set<string>();
  for (const entry of descriptors) {
    if (!is_ordered_projected_object(entry)) throw new TypeError("Canonical interaction descriptor is malformed.");
    const id = field(entry, "id");
    if (typeof id !== "string") throw new TypeError("Canonical interaction descriptor ID is malformed.");
    if (ids.has(id)) throw new TypeError(`Canonical interaction descriptor ID ${JSON.stringify(id)} is duplicated.`);
    ids.add(id);
  }
}

/** Check the portable coordinate against the fixed application registry. */
export function validate_interaction_subjects(
  descriptors: OrderedProjectedValue | undefined,
  isDocumentLibrary: (name: string) => boolean,
  validatePath?: (library: string, path: LiveMapDocumentPath) => void,
): void {
  validate_interaction_descriptor_ids(descriptors);
  if (!Array.isArray(descriptors)) throw new TypeError("Canonical interaction descriptors must be an array.");
  for (const entry of descriptors) {
    if (!is_ordered_projected_object(entry)) throw new TypeError("Canonical interaction descriptor is malformed.");
    const subject = field(entry, "subject");
    if (!is_ordered_projected_object(subject)) throw new TypeError("Canonical interaction subject is malformed.");
    const library = field(subject, "library");
    if (!is_hson_identifier(library) || !isDocumentLibrary(library)) {
      throw new TypeError("Canonical interaction subject must name a document Library.");
    }
    const kind = field(subject, "kind");
    const action = field(entry, "key");
    const id = field(entry, "id");
    const authoredInformation = action === "" && field(entry, "kind") === "browser" && typeof id === "string"
      && (kind === "document" || authored_event_attachment(id) !== undefined);
    if (!authoredInformation && !is_hson_identifier(action)) {
      throw new TypeError("Canonical interaction requires a governed Action identifier.");
    }
    const expected = kind === "document" ? ["library", "kind"] : ["library", "path"];
    if (subject.entries.length !== expected.length || subject.entries.some(([key]) => !expected.includes(key))) {
      throw new TypeError("Canonical interaction subject must be exactly { library, path } or { library, kind: \"document\" }.");
    }
    if (kind === "document") {
      const listener = field(entry, "listener");
      if (!is_ordered_projected_object(listener) || field(listener, "target") === "element") {
        throw new TypeError("A Document interaction subject cannot use element listener placement.");
      }
      continue;
    }
    const path = validate_document_path(field(subject, "path"));
    validatePath?.(library, path);
  }
}

/** Rewrite established subjects through the same path effect as the document overlay. */
export function rewrite_interaction_subjects(
  descriptors: OrderedProjectedValue,
  library: string,
  beforeRoot: HsonNode,
  beforeOverlay: LiveMapDocumentIdentityOverlay,
  afterOverlay: LiveMapDocumentIdentityOverlay,
  operation: DocumentGraphOp,
): OrderedProjectedValue | undefined {
  const effect = document_path_effect_for_graph_operation(operation);
  if (effect === undefined || !Array.isArray(descriptors)) return undefined;
  const replacementSlot = operation.op === "replace-content" && operation.lineage !== undefined
      ? append_document_path(operation.target.path, operation.index) : undefined;
  let changed = false;
  const next: OrderedProjectedValue[] = [];
  for (const entry of descriptors) {
    if (!is_ordered_projected_object(entry)) throw new TypeError("Canonical interaction descriptor is malformed.");
    const subject = field(entry, "subject");
    if (!is_ordered_projected_object(subject) || field(subject, "library") !== library || field(subject, "kind") === "document") {
      next.push(entry);
      continue;
    }
    const path = validate_document_path(field(subject, "path"));
    // An authored, as-yet-unrealized coordinate has no subject lifetime to move
    // or terminate. It can activate when a subject first appears at that path.
    let present = false;
    try { present = is_Node(resolve_document_path(beforeRoot, "document", path)); }
    catch { /* currently unresolved */ }
    if (!present) {
      next.push(entry);
      continue;
    }
    const priorQuid = beforeOverlay.quidAtPath(path);
    const exact = priorQuid === undefined ? undefined : afterOverlay.pathForQuid(priorQuid);
    const mapped = map_document_operation_path(path, effect, operation.op === "replace-content" ? operation.lineage : undefined);
    const targetPath = replacementSlot !== undefined && document_path_is_prefix(replacementSlot, path) ? mapped : exact ?? mapped;
    if (targetPath === undefined) {
      changed = true;
      continue;
    }
    if (document_path_equal(targetPath, path)) {
      next.push(entry);
      continue;
    }
    changed = true;
    const rewrittenSubject = ordered_projected_object(subject.entries.map(([key, value]) =>
      [key, key === "path" ? ordered_projected_array([...targetPath]) : value] as const));
    next.push(ordered_projected_object(entry.entries.map(([key, value]) =>
      [key, key === "subject" ? rewrittenSubject : value] as const)));
  }
  return changed ? ordered_projected_array(next) : undefined;
}
