import type { DocumentCssRecord } from "../../types/document-css.types.js";
import { document_stylesheet, type PortableDocumentStylesheet } from "./portable-document-stylesheet.js";
import { css_subject } from "./relative-selector.js";

/** Qualify an authored contribution with this occurrence's already known root. */
export function scope_part_stylesheet(css: DocumentCssRecord, rootName: string): DocumentCssRecord {
  const owner = css_subject("portable", rootName);
  return document_stylesheet(css.entries.map(entry => entry.kind === "rule"
    && typeof entry.selector !== "string" && entry.selector.subject === "part-root"
    ? { ...entry, owner, selector: { ...entry.selector, subject: owner } }
    : { ...entry, owner }));
}

export function retire_part_styles(stylesheet: PortableDocumentStylesheet, active: ReadonlySet<string>): PortableDocumentStylesheet {
  return retire_part_styles_by_owner(stylesheet, name => active.has(name));
}

export function retire_part_styles_by_owner(stylesheet: PortableDocumentStylesheet,
  active: (name: string) => boolean): PortableDocumentStylesheet {
  const kept = stylesheet.entries.filter(entry => {
    if (entry.owner === undefined) return true;
    if (!active(entry.owner.name)) return false;
    if (entry.kind !== "rule" || typeof entry.selector === "string") return true;
    const subject = entry.selector.subject;
    return subject !== "part-root" && active(subject.name);
  });
  return kept.length === stylesheet.entries.length ? stylesheet : document_stylesheet(kept);
}

export function merge_part_stylesheets(records: readonly DocumentCssRecord[]): PortableDocumentStylesheet {
  return document_stylesheet(records.flatMap(record => record.entries));
}
