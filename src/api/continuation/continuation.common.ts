import { is_public_multi_library_livemap } from "../livemap/livemap.libraries.js";
import { internal_livemap_aggregate_authority } from "../livemap/livemap.internal.js";
import { inspect_echo_map_capability_internal } from "../../internal/echo-map-capability.js";
import type { HsonNode } from "../../core/types.js";
import { clone_livemap_document_exact_view, livemap_document_identity_overlay_for } from "../livemap/livemap.document.identity.js";
import type {
  LiveMapDocumentBindingSource,
  LiveMap,
} from "../../types/livemap.types.js";

// Versioned, realm-local storage for the existing exact-root reservation contract.
// No canonical identities live here. Independently bundled entrypoints share it.
const ROOT_RESERVATIONS = Symbol.for("hson-live.continuation-root-reservations.v1");
function continuation_roots(): WeakMap<Element, "preparing" | "active"> {
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, ROOT_RESERVATIONS);
  if (descriptor !== undefined) {
    if (descriptor.configurable || descriptor.writable || descriptor.enumerable
      || !(descriptor.value instanceof WeakMap)) throw new Error("Incompatible Hson continuation reservation storage.");
    return descriptor.value;
  }
  const roots = new WeakMap<Element, "preparing" | "active">();
  Object.defineProperty(globalThis, ROOT_RESERVATIONS, { value: roots });
  return roots;
}

/** @internal Exact-root reservation collision. */
export class ContinuationRootReservedError extends Error {
  constructor() {
    super("This DOM root already has an active document continuation.");
    this.name = "ContinuationRootReservedError";
  }
}

export type ResolvedContinuationDocument = Readonly<{
  selected: LiveMapDocumentBindingSource;
  aggregate: LiveMap;
}>;

/** Capture the receiving Library's sparse local identities for exact grafting.
 * The SSR realization plan still omits QUID markup when matching the DOM. */
export function capture_continuation_document_root(document: LiveMapDocumentBindingSource): HsonNode {
  return clone_livemap_document_exact_view(document.root(), "document",
    livemap_document_identity_overlay_for(document.document));
}

/** Select the public registry name of the exact continuation document. */
export function continuation_document_library_name(
  map: LiveMap,
  selected: LiveMapDocumentBindingSource,
): string {
  for (const entry of internal_livemap_aggregate_authority(map).hostedRegistry().libraries) {
    if (entry.scope === undefined && entry.mode === "document" && map.doc.must(entry.name) === selected) return entry.name;
  }
  throw new Error("Continuation document is not in the fixed Library registry.");
}

export function validate_continuation_root(root: unknown): asserts root is Element {
  if (typeof root !== "object" || root === null
    || (root as { nodeType?: unknown }).nodeType !== 1
    || typeof (root as { getAttribute?: unknown }).getAttribute !== "function"
    || typeof (root as { ownerDocument?: unknown }).ownerDocument !== "object") {
    throw new TypeError("Document continuation root must be an explicit browser Element.");
  }
}

export function reserve_continuation_root(root: Element): () => void {
  const roots = continuation_roots();
  if (roots.has(root)) {
    throw new ContinuationRootReservedError();
  }
  roots.set(root, "preparing");
  let released = false;
  return (): void => {
    if (released) return;
    released = true;
    roots.delete(root);
  };
}

/** @internal Distinguish an established manual continuation from an in-flight root claim. */
export function continuation_root_is_active(root: Element): boolean {
  return continuation_roots().get(root) === "active";
}

/** @internal Mark the exact root only after adoption and continuation establishment. */
export function activate_continuation_root(root: Element): void {
  if (continuation_roots().get(root) !== "preparing") {
    throw new Error("Continuation root was not reserved for preparation.");
  }
  continuation_roots().set(root, "active");
}

function is_document_library(value: unknown): value is LiveMapDocumentBindingSource {
  if (typeof value !== "object" || value === null) return false;
  const candidate = value as Partial<LiveMapDocumentBindingSource>;
  return candidate.mode === "document"
    && typeof candidate.root === "function"
    && typeof candidate.rev === "number"
    && typeof candidate.document === "object"
    && candidate.document !== null;
}

function is_libraries_map(value: unknown): value is LiveMap {
  return is_public_multi_library_livemap(value);
}

/** Resolve only public document facades registered by the supplied canonical map. */
export function resolve_continuation_document(
  map: LiveMap,
  explicit: LiveMapDocumentBindingSource | undefined,
): ResolvedContinuationDocument {
  if (!is_libraries_map(map)) {
    throw new Error("Document continuation requires a LiveMap registry.");
  }

  const capability = inspect_echo_map_capability_internal(map);
  const documents = capability.documentMaps.filter(is_document_library);
  if (explicit !== undefined) {
    if (!documents.includes(explicit)) {
      throw new Error("Explicit document selection does not belong to the supplied aggregate map.");
    }
    return Object.freeze({ selected: explicit, aggregate: map });
  }
  if (documents.length !== 1) {
    throw new Error(documents.length === 0
      ? "The supplied aggregate has no public document library."
      : "The supplied aggregate has multiple public document libraries; pass one stable document handle.");
  }
  return Object.freeze({ selected: documents[0]!, aggregate: map });
}

export function validate_interaction_shape(value: unknown): void {
  if (value === undefined) return;
  if (typeof value !== "object" || value === null) {
    throw new TypeError("Document continuation interactions must be an object.");
  }
}

/** Place runtime-manager effects strictly after public continuation publication. @internal */
export function schedule_continuation_runtime_activation(
  activate: () => void,
  publication: "synchronous-return" | "promise-resolution",
): () => void {
  if (publication === "synchronous-return") {
    let pending = true;
    queueMicrotask(() => { if (pending) activate(); });
    return () => { pending = false; };
  }
  // A task boundary follows settlement and all reactions to the published
  // continuation Promise. MessageChannel avoids assigning timing semantics to
  // an arbitrary timeout duration.
  const channel = new MessageChannel();
  const stop = (): void => {
    channel.port1.onmessage = null;
    channel.port1.close();
    channel.port2.close();
  };
  channel.port1.onmessage = (): void => {
    stop();
    activate();
  };
  try { channel.port2.postMessage(undefined); } catch (cause) { stop(); throw cause; }
  return stop;
}
