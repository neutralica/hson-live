import { complete_authored_event, map_event_completions } from "../../../src/internal/editor-introspection/event-completion.js";
import { query_hson_editor_context, type HsonEditorCandidate } from "../../../src/internal/editor-introspection/query.js";
import { observe_hson_schema_source } from "../../../src/internal/hson-schema/authored/editor-source.js";
import { recognize_hson_declaration, DATA_SCHEMA_DECLARATION, DOCUMENT_SCHEMA_DECLARATION, QUERY_DECLARATION } from "../../../src/internal/hson-declarative.js";
import { AUTHORED_EVENT_TAG } from "../../../src/core/authored-event-names.js";
import { schema_reference_completion } from "./hson-schema-symbols.js";
import { query_header_checkpoint } from "./structural-editing.js";
import { cachedRawRegions } from "./raw-regions.js";
import type { HostCompletion } from "./editor-completion.js";

const heads = [AUTHORED_EVENT_TAG, QUERY_DECLARATION, DATA_SCHEMA_DECLARATION, DOCUMENT_SCHEMA_DECLARATION];

export function scratchpadCompletions(text: string, offset: number): readonly HostCompletion[] {
  const region = cachedRawRegions(text, true).find(item => item.start <= offset && offset <= item.end);
  if (!region) return [];
  const source = text.slice(region.start, region.end);
  const cursor = offset - region.start;
  const move = (range: {start: number; end: number}) => ({ start: region.start + range.start, end: region.start + range.end });
  const offer = (label: string, range: {start: number; end: number}, detail: string,
    index = 0, insertText = label, kind: HsonEditorCandidate["kind"] = "syntax"): HostCompletion => ({
    range: move(range), candidate: {label, kind, insertText, detail, sortText: String(index).padStart(4, "0")},
  });

  if (region.kind === "event") return map_event_completions(complete_authored_event(source, cursor), move);
  if (region.kind === "schema") {
    const item = observe_hson_schema_source(source, cursor).completion;
    if (!item) return [];
    if (item.kind === "syntax") return item.names.map((name, index) => offer(name, item.range, "Hson Schema", index));
    return schema_reference_completion(source, cursor)?.definitions.map(({name}, index) =>
      offer(name, item.range, "Hson Schema definition", index, JSON.stringify(name).slice(1, -1), "reference")) ?? [];
  }
  if (region.kind === "query") {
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
