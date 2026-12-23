import type { HsonNode } from "../../core/types.js";
import { is_Node, is_ordinary_element_node } from "../../core/node-guards.js";
import { _throw_transform_err } from "../../core/errors.js";
import type { AuthoredQuadDeclaration } from "../transform/token.types.js";
import { assemble_hson_source } from "../transform/parsers/parse-hson-source.js";
import { split_attrs_meta } from "../transform/utils/hson-utils/split-attrs-meta.js";
import { HsonSourceProvenanceBuilder } from "../../internal/hson-source-provenance/hson-source-provenance.js";
import { read_authored_part_css, tokenize_authored_part } from "../../internal/authored-part-source.js";
import type { PartEvents } from "../../internal/part-events.js";
import { normalize_document_root } from "./livemap.document.js";
import { validate_document_path } from "./livemap.document.path.js";
import type { DocumentQuadAdmission } from "./livemap.document.quad.js";

const fail_quad_declaration = (message: string, declaration: AuthoredQuadDeclaration, code: string, first?: AuthoredQuadDeclaration): never =>
    _throw_transform_err(message, "LiveMap.authored-document", undefined, undefined, {
      code, stage: "library-admission",
      source: { index: declaration.start.index, line: declaration.start.line, column: declaration.start.col },
      ...(first === undefined ? {} : { related: [{ role: "first-declaration", source: {
        index: first.start.index, line: first.start.line, column: first.start.col,
      } }] }),
    });

/** Share declaration uniqueness and source evidence with diagnostic-only scanner observers. @internal */
export function register_document_quad_declaration(names: Map<string, AuthoredQuadDeclaration>, declaration: AuthoredQuadDeclaration): void {
  const first = names.get(declaration.value);
  if (first !== undefined) fail_quad_declaration(`duplicate authored QUAD ${JSON.stringify(declaration.value)}`, declaration, "HSON_LIBRARY_QUAD_DUPLICATE", first);
  names.set(declaration.value, declaration);
}

/** Private authored source admission, preserving scanner diagnostics and occurrence evidence. @internal */
export function parse_authored_document_library(
  source: string,
  provenance = new HsonSourceProvenanceBuilder(), legacyPart = false,
): Readonly<{ root: HsonNode; declarations: readonly DocumentQuadAdmission[]; events?: PartEvents; css?: ReturnType<typeof read_authored_part_css> }> {
  const names = new Map<string, AuthoredQuadDeclaration>();
  const subjects = new WeakMap<HsonNode, string>();
  const { tokens, parsed, style } = tokenize_authored_part(source, provenance, undefined, "LiveMap.authored-document", legacyPart);
  const root = normalize_document_root(assemble_hson_source(tokens, split_attrs_meta,
    { allowTopLevelDocumentText: true }, provenance, false, (node, declaration) => {
      if (!is_ordinary_element_node(node)) fail_quad_declaration("QUAD subject must be an ordinary document element", declaration, "HSON_LIBRARY_QUAD_INELIGIBLE");
      register_document_quad_declaration(names, declaration);
      subjects.set(node, declaration.value);
    }));
  const declarations: DocumentQuadAdmission[] = [];
  const stack: { node: HsonNode; path: readonly number[] }[] = [{ node: root, path: [] }];
  while (stack.length) {
    const entry = stack.pop()!;
    const name = subjects.get(entry.node);
    if (name !== undefined) declarations.push(Object.freeze({ name, path: validate_document_path(entry.path) }));
    for (let index = entry.node.$_content.length - 1; index >= 0; index--) {
      const child = entry.node.$_content[index];
      if (is_Node(child)) stack.push({ node: child, path: [...entry.path, index] });
    }
  }
  if (declarations.length !== names.size) throw new Error("Authored QUAD occurrence was lost during document admission.");
  return Object.freeze({ root, declarations: Object.freeze(declarations), ...(parsed.size === 0 ? {} : { events: parsed }),
    ...(style === undefined ? {} : {css: read_authored_part_css(style)}) });
}
