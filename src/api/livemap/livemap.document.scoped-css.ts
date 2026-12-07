import type { LiveMapCssOp, LiveMapCssUnitOp } from "../../types/livemap.types.js";
import { canonical_portable_document_css_op } from "../../internal/css/portable-document-operations.js";
import { document_stylesheet, type PortableDocumentStylesheetRecord } from "../../internal/css/portable-document-stylesheet.js";

/** Translate explicit subject fields while preserving operation and batch order. */
export function map_scoped_css_operation(input: LiveMapCssOp,
  map: (css: PortableDocumentStylesheetRecord) => PortableDocumentStylesheetRecord): LiveMapCssOp {
  const operation = canonical_portable_document_css_op(input);
  const unit = (value: LiveMapCssUnitOp): LiveMapCssUnitOp => {
    if (value.kind !== "rule" || value.rule === undefined) return value;
    const translated = map(document_stylesheet([value.rule])).entries[0];
    if (translated?.kind !== "rule") throw new TypeError("CSS correspondence lost its rule.");
    return { ...value, rule: translated };
  };
  return canonical_portable_document_css_op(operation.kind === "append" || operation.kind === "replace"
    ? { ...operation, stylesheet: map(operation.stylesheet) }
    : operation.kind === "batch" ? { ...operation, operations: operation.operations.map(unit) } : unit(operation));
}
