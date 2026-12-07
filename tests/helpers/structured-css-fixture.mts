import type { DocumentCssOrderEntry, DocumentCssRecord, DocumentCssSelector } from "../../src/types/document-css.types.ts";
import { commit_document_css_internal } from "../../src/api/livemap/livemap.libraries.ts";

export function cssSubject(name: string, space: "runtime" | "portable" = "runtime"): Exclude<DocumentCssSelector, string> {
  return { subject: { space, name }, steps: [] };
}

export function ruleFixture(selector: DocumentCssSelector, declarations: Readonly<Record<string, string>>,
  scopes: readonly string[] = [], ruleKey = ""): Extract<DocumentCssOrderEntry, { kind: "rule" }> {
  return { kind: "rule", ruleKey, scopes, selector, declarations: Object.entries(declarations) };
}

/** Independent expected transport records expressed directly as data. */
export function structured_css_fixture(...entries: DocumentCssOrderEntry[]): DocumentCssRecord {
  return { format: "hson-document-css-2", entries: entries.map((entry, index) =>
    entry.kind === "rule" && !entry.ruleKey ? { ...entry, ruleKey: "stylesheet:" + (index + 1) } : entry) };
}

export function replace_structured_fixture(document: object, ...entries: DocumentCssOrderEntry[]): void {
  commit_document_css_internal(document, { domain: "css", kind: "replace", stylesheet: structured_css_fixture(...entries) });
}
