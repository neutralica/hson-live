import { assert_complete_document } from "../../internal/complete-document-validation.js";
import { ELEM_TAG, ROOT_TAG, STR_TAG } from "../../core/constants.js";
import { assert_invariants } from "../../core/assert-invariants.js";
import { is_Node, is_ordinary_element_node } from "../../core/node-guards.js";
import type { HsonNode } from "../../core/types.js";
import type { DataLiveMapMode, LiveMapRootMode } from "../../types/livemap.types.js";
import { has_part_connector } from "./livemap.document.construction-markers.js";
import { build_livemap_document_identity_overlay, type LiveMapDocumentIdentityOverlay } from "./livemap.document.identity.js";
import { admit_owned_livemap_root } from "./livemap.node-admission.js";
import { build_livemap_projected_identity_overlay, type LiveMapProjectedIdentityOverlay } from "./livemap.projected.identity.js";
import { assert_document_special_tags } from "../../core/document-special-tags.js";
import { data_root_shape } from "./livemap.data-installation.js";

export type PreparedLiveMapRoot = Readonly<{
  root: HsonNode;
  mode: LiveMapRootMode;
  documentOverlay?: LiveMapDocumentIdentityOverlay;
  projectedOverlay?: LiveMapProjectedIdentityOverlay;
}>;

// Only owner-qualified roots can vouch for the immutability of their descendants.
const sealedDocuments = new WeakSet<HsonNode>();
export function is_sealed_document_graph(root: HsonNode): boolean {
  return sealedDocuments.has(root);
}

/** Seal private canonical storage before it can be borrowed by multiple
 * Document versions. Admission creates mutable plain records. Shared children
 * of later path copies have already been sealed through this same boundary. */
export function seal_document_graph(root: HsonNode): HsonNode {
  const pending: object[] = [root];
  while (pending.length) {
    const value = pending.pop()!;
    if (Object.isFrozen(value)) continue;
    for (const child of Object.values(value)) {
      if (child !== null && typeof child === "object") pending.push(child);
    }
    Object.freeze(value);
  }
  sealedDocuments.add(root);
  return root;
}

/** Exactly capture/qualify raw storage before owner projection or identity. */
export function prepare_livemap_root(input: HsonNode, family?: "data" | "document"): PreparedLiveMapRoot {
  return prepare_captured_livemap_root(admit_owned_livemap_root(input, family, "prepare_livemap_root"), family);
}

/** Derive installed graph shape and overlays after exact storage admission. @internal */
export function prepare_captured_livemap_root(captured: HsonNode, family?: "data" | "document"): PreparedLiveMapRoot {
  // This established owner projection is applied only to a qualified carrier.
  const root = normalize_document_root(captured);
  let mode: LiveMapRootMode;
  try {
    mode = classify_live_root_shape(root, family);
  } catch {
    // Preserve the established malformed-root cause chain while still letting
    // the document overlay own QUID validation for classifiable documents.
    mode = classify_live_root_mode(root, family);
  }

  if (mode === "document") {
    assert_complete_document(root);
    if (has_part_connector(root)) throw new Error("Canonical document state cannot contain construction connectors.");
    const documentOverlay = build_livemap_document_identity_overlay(root, mode);
    classify_live_root_mode(root, family);
    return {
      root: seal_document_graph(root),
      mode,
      documentOverlay,
    };
  }

  const projectedOverlay = build_livemap_projected_identity_overlay(root);
  classify_live_root_mode(root, family);
  return { root, mode, projectedOverlay };
}

/** Validate and classify one canonical LiveMap root without using JSON projection. */
export function classify_live_root_mode(root: HsonNode, family?: "data" | "document"): LiveMapRootMode {
  try {
    assert_invariants(root, "classify_live_root_mode");
  } catch (cause) {
    throw new Error("LiveMap cannot own a malformed canonical Hson root.", { cause });
  }

  const mode = classify_live_root_shape(root, family);
  if (family === "data" && mode === "document" || family === "document" && mode !== "document") {
    throw new Error(`LiveMap ${family} root has an incompatible semantic family.`);
  }
  if (mode === "document") assert_document_special_tags(root);
  return mode;
}

function classify_live_root_shape(root: HsonNode, family?: "data" | "document"): LiveMapRootMode {

  const data = data_root_shape(root, family === "data");
  if (data !== undefined) return data;
  if (root.$_tag !== ROOT_TAG) {
    throw new Error(
      `LiveMap canonical root must be <${ROOT_TAG}>; observed <${root.$_tag}> with ${root.$_content.length} top-level content item(s).`,
    );
  }

  if (root.$_content.length === 0) return "document";

  const cluster = root.$_content[0];
  if (!is_Node(cluster)) {
    throw new Error(
      `LiveMap canonical root contains a primitive top-level item; observed ${root.$_content.length} top-level content item(s).`,
    );
  }

  if (cluster.$_tag === ELEM_TAG) return "document";
  if (cluster.$_tag === STR_TAG || is_ordinary_element_node(cluster)) return "document";
  throw new Error(
    "LiveMap canonical root has unsupported top-level content; expected data cluster or document content.",
  );
}

/** Convert parser/detached element carriers into the one retained document root shape. @internal */
export function normalize_document_root(root: HsonNode): HsonNode {
  const first = root.$_content[0];
  const carrier = root.$_tag === ELEM_TAG ? root
    : root.$_tag === ROOT_TAG && root.$_content.length === 1 && is_Node(first) && first.$_tag === ELEM_TAG ? first
    : undefined;
  if (carrier === undefined) return root;
  // Projection must not reintroduce inherited semantic storage after capture.
  const retained: HsonNode = Object.create(null);
  retained.$_tag = ROOT_TAG;
  retained.$_content = carrier.$_content.slice();
  return retained;
}

/** Assert a classified root mode for internal construction paths that require it. */
export function assert_live_root_mode(
  root: HsonNode,
  expected: LiveMapRootMode | readonly LiveMapRootMode[],
): LiveMapRootMode {
  const observed = classify_live_root_mode(root);
  const accepted = typeof expected === "string" ? [expected] : expected;
  if (!accepted.includes(observed)) {
    throw new Error(
      `LiveMap root mode mismatch: expected ${accepted.join(" or ")}; observed ${observed} with ${describe_top_level(root)}.`,
    );
  }
  return observed;
}

function describe_top_level(root: HsonNode): string {
  if (root.$_content.length === 0) return "an empty canonical root";
  const cluster = root.$_content[0];
  if (!is_Node(cluster)) return `${root.$_content.length} primitive top-level item(s)`;
  if (cluster.$_tag === ELEM_TAG) {
    const types = cluster.$_content.map((item) => is_Node(item) ? item.$_tag : typeof item);
    return `${cluster.$_content.length} document content item(s): ${types.join(", ") || "empty"}`;
  }
  return `top-level cluster <${cluster.$_tag}>`;
}

export function is_data_livemap_mode(mode: LiveMapRootMode): mode is DataLiveMapMode {
  return mode !== "document";
}
