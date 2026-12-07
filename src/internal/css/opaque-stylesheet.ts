import type { DocumentCssRecord } from "../../types/document-css.types.js";
import { document_stylesheet } from "./portable-document-stylesheet.js";

export function opaque_document_stylesheet(text: string): DocumentCssRecord {
  return document_stylesheet([{ kind: "text", text }]);
}
