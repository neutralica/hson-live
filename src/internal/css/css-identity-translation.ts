import { is_persisted_quid } from "../../core/hson-node-quid.js";
import { is_document_quad_name } from "../document-quad-name.js";
import type { DocumentCssSubject } from "../../types/document-css.types.js";
import { css_subject } from "./relative-selector.js";
import { css_array_items, read_css_record } from "./structured-css-data.js";
import { document_stylesheet, type PortableDocumentCssEntry, type PortableDocumentStylesheetRecord } from "./portable-document-stylesheet.js";

/** The caller proves issuance, graph membership and ownership before translation. */
export type CssIdentityCorrespondence = Readonly<{
  associations: readonly Readonly<{ name: string; quid: string; disposition: "authored" | "disposable" }>[];
  assertCurrent: () => void;
}>;

function referenced_subjects(entry: PortableDocumentCssEntry): readonly (DocumentCssSubject | "part-root")[] {
  const subjects: (DocumentCssSubject | "part-root")[] = entry.owner === undefined ? [] : [entry.owner];
  if (entry.kind === "rule" && typeof entry.selector !== "string") subjects.push(entry.selector.subject);
  return subjects;
}

export function document_css_mentions_subject_identity(input: PortableDocumentStylesheetRecord): boolean {
  return input.entries.some(entry => referenced_subjects(entry).length !== 0);
}

export function document_css_subject_identities(input: PortableDocumentStylesheetRecord,
  direction: "outbound" | "inbound", partTemplate = false): readonly string[] {
  const space = direction === "outbound" ? "runtime" : "portable";
  const names = new Set<string>();
  for (const entry of input.entries) for (const subject of referenced_subjects(entry)) {
    if (subject === "part-root" && partTemplate) continue;
    if (subject === "part-root" || subject.space !== space) throw new TypeError("Wrong CSS subject correspondence space.");
    names.add(subject.name);
  }
  return Object.freeze([...names]);
}

function map_refs(input: PortableDocumentStylesheetRecord, map: (ref: DocumentCssSubject | "part-root") => DocumentCssSubject) {
  return document_stylesheet(input.entries.map(entry => {
    const owner = entry.owner === undefined ? {} : { owner: map(entry.owner) };
    if (entry.kind === "rule" && typeof entry.selector !== "string") {
      return { ...entry, ...owner, selector: { ...entry.selector, subject: map(entry.selector.subject) } };
    }
    return { ...entry, ...owner };
  }));
}

export function normalize_runtime_document_css_subjects(input: PortableDocumentStylesheetRecord): PortableDocumentStylesheetRecord {
  document_css_subject_identities(input, "outbound");
  return input;
}

/** Contributions to omitted optional subjects are absent from the composed graph. */
export function omit_part_css_subjects(input: PortableDocumentStylesheetRecord, absent: ReadonlySet<string>): PortableDocumentStylesheetRecord {
  return absent.size ? document_stylesheet(input.entries.filter(entry =>
    referenced_subjects(entry).every(subject => subject !== "part-root" && !absent.has(subject.name)))) : input;
}

export function remap_portable_document_css_identities(input: PortableDocumentStylesheetRecord,
  names: ReadonlyMap<string, string>): PortableDocumentStylesheetRecord {
  document_css_subject_identities(input, "inbound");
  return map_refs(input, subject => css_subject("portable", subject === "part-root" ? undefined : names.get(subject.name)));
}

/** Translate explicit subject records under the Library correspondence fence. @internal */
export function translate_document_css_identities(input: PortableDocumentStylesheetRecord,
  direction: "outbound" | "inbound", correspondence: CssIdentityCorrespondence,
  _subjectsOnly = true, sameRuntime = false): PortableDocumentStylesheetRecord {
  if (direction !== "outbound" && direction !== "inbound") throw new TypeError("Invalid CSS identity direction.");
  const { associations, assertCurrent } = read_css_record(correspondence, ["associations", "assertCurrent"]);
  if (typeof assertCurrent !== "function") throw new TypeError("CSS correspondence requires an authority fence.");
  assertCurrent();
  document_css_subject_identities(input, direction);
  const byName = new Map<string, string>(), byQuid = new Map<string, string>();
  for (const association of css_array_items(associations)) {
    const { name, quid, disposition } = read_css_record(association, ["name", "quid", "disposition"], ["path", "library", "libraryName"]);
    if (!is_document_quad_name(name) || !is_persisted_quid(quid) || byName.has(name) || byQuid.has(quid)
      || disposition !== "authored" && disposition !== "disposable") throw new TypeError("Invalid or ambiguous CSS correspondence.");
    if (disposition === "disposable" && (name[0] !== "_" || !is_persisted_quid(name.slice(1))
      || (direction === "outbound" ? name !== "_" + quid : !sameRuntime && name.slice(1) === quid))) {
      throw new TypeError("Incoherent disposable CSS correspondence.");
    }
    byName.set(name, quid);
    byQuid.set(quid, name);
  }
  const names = direction === "outbound" ? byQuid : byName;
  const space = direction === "outbound" ? "portable" : "runtime";
  const result = map_refs(input, subject => css_subject(space, subject === "part-root" ? undefined : names.get(subject.name)));
  assertCurrent();
  return result;
}
