import { parse_authored_data_library } from "./livemap.data.authoring.js";
import { normalize_css_map } from "../../core/css-map.js";
import { structured_part_stylesheet } from "../../internal/css/structured-css.js";
import { admit_part_library } from "./livemap.parts.js";
import { parse_authored_document_library } from "./livemap.document.quad-authoring.js";
import { document_event_contributions } from "../../internal/document-events.js";
import { ROOT_TAG } from "../../core/constants.js";
import { is_Node } from "../../core/node-guards.js";
import type { HsonNode } from "../../core/types.js";
import { complete_document_source } from "../../internal/complete-document.js";
import type { LiveMapGraphOp } from "../../types/livemap.types.js";
import { expand_document_composition, document_composition_options, lower_part_content_operation,
  type DocumentCompositionSource, type ReadMaintainedValue } from "./livemap.document.composition.js";
import { has_part_connector } from "./livemap.document.construction-markers.js";
import { normalize_document_root } from "./livemap.document.js";

/** @internal */
export type ReadDocumentPart = (collection: string, member: string) => DocumentCompositionSource;
/** @internal */
export type AuthoredDocumentComposition = ReturnType<typeof expand_document_composition>;

function compose(name: string, source: DocumentCompositionSource, readPart: ReadDocumentPart,
  readMaintained?: ReadMaintainedValue): AuthoredDocumentComposition {
  return expand_document_composition(name, () => source, document_composition_options(undefined), readPart, "document", readMaintained);
}

/** Realize a complete authored definition while its source associations still exist. */
function realize(name: string, source: DocumentCompositionSource, readPart: ReadDocumentPart, readMaintained?: ReadMaintainedValue) {
  const normalized = { ...source, root: normalize_document_root(source.root) };
  if (normalized.events === undefined && !has_part_connector(normalized.root)) return complete_document_source(normalized);
  const { root, quads, scoped, styles, interactions, textRecipes, regions, executions } = compose(name, normalized, readPart, readMaintained);
  return { root, ...(quads === undefined ? {} : { quads }),
    compositionScopes: scoped, compositionStyles: styles, compositionInteractions: interactions, compositionText: textRecipes, compositionRegions: regions,
    ...(executions === undefined ? {} : {compositionExecutions: executions}) };
}

/** Lower only authored operands. The graph planner still interprets and applies the ordered edit. */
function lower(operation: LiveMapGraphOp, receivingRoot: HsonNode, readPart: ReadDocumentPart, readMaintained?: ReadMaintainedValue):
  Readonly<{ operation: LiveMapGraphOp | undefined; composition: AuthoredDocumentComposition }> {
  if (operation.op === "replace-root") {
    const composition = compose("ingress", { root: normalize_document_root(operation.root) }, readPart, readMaintained);
    return { operation: { ...operation, root: composition.root }, composition };
  }
  const content = operation.op === "insert-content" ? operation.content
    : operation.op === "replace-content" ? operation.replacement : undefined;
  if (!is_Node(content)) throw new Error("Authored Document content requires a graph operand.");
  const composition = expand_document_composition("ingress", () => ({ root: { $_tag: ROOT_TAG, $_content: [content] } }),
    document_composition_options(undefined), readPart, "content", readMaintained);
  return { operation: lower_part_content_operation(operation, composition.root, receivingRoot), composition };
}

/** @internal */
export const document_authoring = /* @__PURE__ */ Object.freeze({ compose, realize, lower, parse: parse_authored_document_library, data: parse_authored_data_library,
  options: document_composition_options, expand: expand_document_composition, events: document_event_contributions,
  captureStylesheet: normalize_css_map, stylesheet: structured_part_stylesheet, parts: admit_part_library });
/** @internal */
export type DocumentAuthoring = typeof document_authoring & Readonly<{
  executableReceiving?: import("./livemap.executable-receiving.js").ExecutableReceivingAuthorization;
}>;
