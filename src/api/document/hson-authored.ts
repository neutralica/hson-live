import type { HsonNode } from "../../core/types.js";
import { assert_invariants } from "../../core/assert-invariants.js";
import { qualify_hson_document_root } from "./hson-document.js";
import { assemble_hson_source, reject_portable_quid_tokens } from "../transform/parsers/parse-hson-source.js";
import { assemble_hson_tokens } from "../transform/parsers/assemble-hson-tokens.js";
import { split_attrs_meta } from "../transform/utils/hson-utils/split-attrs-meta.js";
import { scan_ingested_hson_node_quids } from "../transform/utils/hson-utils/quid-ingress.js";
import { serialize_hson_authored_document_content } from "../transform/serializers/serialize-hson.js";
import type { Tokens } from "../transform/token.types.js";
import type { HsonAuthored } from "../transform/transform.types.js";
import { tokenize_authored_part } from "../../internal/authored-part-source.js";
import type { HsonSourceProvenanceBuilder } from "../../internal/hson-source-provenance/hson-source-provenance.js";

/** @internal No owner or identity issuance: declarations belong to this one operation. */
export function qualify_authored_document_source(source: string, quads: Map<HsonNode, string>, provenance?: HsonSourceProvenanceBuilder): HsonNode {
  const { tokens, style } = tokenize_authored_part(source, provenance, undefined, "Hson.document");
  if (style !== undefined) throw new TypeError("A Part stylesheet requires complete Part admission.");
  const root = assemble_hson_source(tokens, split_attrs_meta, { allowTopLevelDocumentText: true }, provenance, false,
    (node, declaration) => { quads.set(node, declaration.value); });
  return qualify_hson_document_root(root);
}

/** @internal Slots contain independently qualified document nodes and retain their associations. */
export function assemble_authored_document(tokens: Tokens[], values: readonly (readonly HsonNode[])[],
  quads: Map<HsonNode, string>, provenance?: HsonSourceProvenanceBuilder,
): HsonNode {
  reject_portable_quid_tokens(tokens);
  const root = assemble_hson_tokens(tokens, split_attrs_meta,
    { allowTopLevelDocumentText: true, interpolation: { mode: "document", values } }, provenance,
    (node, declaration) => { quads.set(node, declaration.value); });
  scan_ingested_hson_node_quids(root, "Hson.document");
  assert_invariants(root, "authored document template");
  return qualify_hson_document_root(root);
}

/** @internal Brand only qualified authored output, never canonical output. */
export function serialize_authored_document(root: HsonNode, quads: ReadonlyMap<HsonNode, string>, inlineEvents = false, style?: string): HsonAuthored {
  const source = serialize_hson_authored_document_content(root, quads, inlineEvents);
  if (style === undefined) return source as HsonAuthored;
  if (root.$_content.length !== 1) throw new TypeError("A Part stylesheet requires one complete Part declaration.");
  return (source.slice(0, -2) + " <hson:style {" + style + "}/>/>") as HsonAuthored;
}
