import type { EventFieldSource } from "./event-fields.js";
import { is_maintained_definition_name } from "../maintained-reference.js";
import type { PartSourceFacts, PartSourceLocation } from "../hson-schema/part-source.js";
import type { HsonEditorCandidate } from "./query.js";
import { maintained_destinations } from "./maintained-source.js";
import { has_additional_document_owner, project_documents_at } from "./project-evidence.js";

export function complete_event_fields(facts: PartSourceFacts, file: string, offset: number, text: string,
  encode: (value: string) => string = value => value): readonly {range: PartSourceLocation; candidate: HsonEditorCandidate}[] {
  const at = (range: PartSourceLocation | undefined) => range?.precision === "exact"
    && range.start <= offset && offset <= range.end;
  const local = project_documents_at(facts, file, offset, true)
    .map(document => document.maintainedEventSources?.find(read => at(read.segments[0])
      && (read.inline || !has_additional_document_owner(facts, document))));
  const project = maintained_destinations(facts, file).filter(found => at(found.address.segments[0]))
    .map(found => ({source: found.address.reference.library, path: found.address.reference.path,
      segments: found.address.segments, fields: found.fields}));
  const sites = local.some(site => site !== undefined) ? local : project;
  return event_field_completions(sites, offset, text, encode);
}

type FieldSite = Readonly<{source: string; path: readonly (string | number)[]; segments: readonly PartSourceLocation[];
  fields: readonly EventFieldSource[]}>;

export function event_field_completions(sites: readonly (FieldSite | undefined)[], offset: number, text: string,
  encode: (value: string) => string = value => value): readonly {range: PartSourceLocation; candidate: HsonEditorCandidate}[] {
  const site = sites[0], range = site?.segments[0];
  if (range === undefined || site === undefined || sites.some(other => other === undefined || other.source !== site.source
    || other.segments[0]?.start !== range.start || other.segments[0]?.end !== range.end)) return [];
  // Filtering by a decoded spelling requires a known literal boundary. The
  // production reader supplied the complete decoded field, including escapes.
  const raw = text.slice(range.start, range.end);
  const quoted = raw.startsWith(encode('"'));
  const before = text.slice(range.start, offset);
  return site.fields.flatMap(({name}, index) => {
    if (!sites.every(other => other?.fields.some(field => field.name === name && field.accepts(other.path.slice(1))))) return [];
    const spelling = quoted || !is_maintained_definition_name(name) ? JSON.stringify(name) : name;
    const insertText = encode(spelling);
    if (before && !insertText.startsWith(before) && !(typeof site.path[0] === "string" && name.startsWith(site.path[0]))) return [];
    return [{range, candidate: {label: name, insertText, kind: "member", detail: "Authored outgoing Event field",
      certainty: "possible", sortText: String(index).padStart(4, "0")}}];
  });
}
