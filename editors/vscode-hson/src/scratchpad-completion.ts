import { complete_query_predicate } from "../../../src/internal/editor-introspection/predicate.js";
import { complete_authored_event, map_event_completions, part_event_completion_context } from "../../../src/internal/editor-introspection/event-completion.js";
import { query_hson_editor_context, type HsonEditorCandidate } from "../../../src/internal/editor-introspection/query.js";
import { observe_hson_schema_source } from "../../../src/internal/hson-schema/authored/editor-source.js";
import { recognize_hson_declaration, DATA_SCHEMA_DECLARATION, DOCUMENT_SCHEMA_DECLARATION, QUERY_DECLARATION } from "../../../src/internal/hson-declarative.js";
import { AUTHORED_EVENT_TAG } from "../../../src/core/authored-event-names.js";
import { schema_reference_completion } from "./hson-schema-symbols.js";
import { query_header_checkpoint } from "./structural-editing.js";
import { mixed_source_revision, source_region } from "./source-revision.js";
import { part_source_bindings_at } from "../../../src/internal/hson-schema/part-source.js";
import { event_field_completions } from "../../../src/internal/editor-introspection/event-information.js";
import type { BindingSnapshot } from "./binding-intelligence.js";
import type { HostCompletion } from "./editor-completion.js";

const heads = [AUTHORED_EVENT_TAG, QUERY_DECLARATION, DATA_SCHEMA_DECLARATION, DOCUMENT_SCHEMA_DECLARATION];

const revisionCompletions = new WeakMap<ReturnType<typeof mixed_source_revision>,
  {bindings: BindingSnapshot | undefined; requests: Map<number, readonly HostCompletion[]>}>();

export function scratchpadCompletions(text: string, offset: number,
  revision = mixed_source_revision(text), bindings?: BindingSnapshot): readonly HostCompletion[] {
  let cached = revisionCompletions.get(revision);
  if (cached === undefined || cached.bindings !== bindings) {
    cached = {bindings, requests: new Map()};
    revisionCompletions.set(revision, cached);
  }
  const previous = cached.requests.get(offset);
  if (previous !== undefined) return previous;
  const result = complete_scratchpad(text, offset, revision, bindings);
  cached.requests.set(offset, result);
  if (cached.requests.size > 32) cached.requests.delete(cached.requests.keys().next().value!);
  return result;
}

function complete_scratchpad(text: string, offset: number, revision: ReturnType<typeof mixed_source_revision>,
  bindings: BindingSnapshot | undefined): readonly HostCompletion[] {
  const region = revision.regions.find(item => item.start <= offset && offset <= item.end);
  if (!region) return [];
  const fields = bindings?.sources.flatMap(source => (source.localEventFields ?? []).filter(read => {
    const segment = read.segments[0];
    return segment !== undefined && segment.start <= offset && offset <= segment.end;
  }));
  if (fields?.length) {
    const candidates = event_field_completions(fields, offset, text);
    if (candidates.length) return candidates;
  }
  const event = revision.structure(source_region(region, region.kind)).events
    .find(event => event.attachment !== undefined && event.range.start <= offset && offset <= event.range.end);
  if (event !== undefined) {
    const {literal} = event;
    const scope = part_source_bindings_at(bindings?.sources.flatMap(source => source.scopes ?? []) ?? [], offset);
    return map_event_completions(complete_authored_event(literal.raw, literal.boundaries.indexOf(offset), part_event_completion_context(scope)), ({start, end}) => {
      const from = literal.boundaries[start], to = literal.boundaries[end];
      return from === undefined || to === undefined ? undefined : {start: from, end: to};
    });
  }
  const source = text.slice(region.start, region.end);
  const cursor = offset - region.start;
  const move = (range: {start: number; end: number}) => ({ start: region.start + range.start, end: region.start + range.end });
  const offer = (label: string, range: {start: number; end: number}, detail: string,
    index = 0, insertText = label, kind: HsonEditorCandidate["kind"] = "syntax"): HostCompletion => ({
    range: move(range), candidate: {label, kind, insertText, detail, sortText: String(index).padStart(4, "0")},
  });

  if (region.kind === "event") return map_event_completions(complete_authored_event(source, cursor), move);
  if (region.kind === "schema") {
    const observed = observe_hson_schema_source(source, cursor);
    const item = observed.completion;
    if (!item) return [];
    if (item.kind === "syntax") return item.names.map((name, index) => offer(name, item.range, "Hson Schema", index));
    return schema_reference_completion(source, cursor, observed)?.definitions.map(({name}, index) =>
      offer(name, item.range, "Hson Schema definition", index, JSON.stringify(name).slice(1, -1) + (source[item.range.start - 1] === "{" && source[item.range.end] !== "}" ? "}" : ""), "reference")) ?? [];
  }
  if (region.kind === "query") {
    const predicate = complete_query_predicate(source, cursor);
    if (predicate.length) return predicate.map(item => ({ ...item, range: move(item.range) }));
    const item = query_header_checkpoint(source, cursor);
    return item ? [offer(item.name, item.range, "Hson Query")] : [];
  }
  const emptyHead = /^<\s*>?$/.test(source);
  if (region.kind === "data" && !emptyHead) {
    const result = query_hson_editor_context({ mode: "data", source, cursor });
    const range = result.checkpoint?.range;
    return range ? result.candidates.map(candidate => ({ candidate, range: move(range) })) : [];
  }
  if (region.kind !== "common" && !emptyHead || !source.startsWith("<")) return [];
  const head = recognize_hson_declaration(source);
  if (head.kind !== "incomplete" && head.kind !== "ordinary" && head.kind !== "malformed" && head.kind !== "unsupported") return [];
  const at = /^<\s*/.exec(source)?.[0].length ?? 1;
  const range = head.nameRange ?? {start: at, end: at};
  if (cursor < range.start || cursor > range.end) return [];
  const prefix = source.slice(range.start, cursor);
  return heads.filter(name => name.startsWith(prefix)).map((name, index) => offer(name, range, "Hson declaration", index));
}
