import { observed_event_local_reads } from "../../../src/internal/authored-events.js";
import { query_binding_definition } from "../../../src/internal/editor-introspection/predicate.js";
import { recognize_hson_declaration } from "../../../src/internal/hson-declarative.js";
import ts from "typescript";
import { discover_hson_tagged_templates } from "../../../src/internal/embedded-hson/discover-hson-tagged-templates.js";
import { discover_static_from_hson_sources } from "../../../src/internal/embedded-hson/discover-static-from-hson-sources.js";
import { map_static_hson_range } from "../../../src/internal/embedded-hson/static-hson-source.js";
import { hson_interpolation_roles, type HsonTemplateSlot } from "../../../src/api/transform/parsers/tokenize-hson.js";
import { analyze_part_definition } from "../../../src/internal/part-definition.js";
import { is_ordinary_element_node } from "../../../src/core/node-guards.js";
import { is_part_receiving_attribute, part_iterator_declaration, PART_DECLARATION } from "../../../src/internal/part-placeholder.js";
import { project_part_bindings, parse_part_binding_source, type PartBindingSources, type PartBindingDeclaration } from "../../../src/internal/editor-introspection/part-bindings.js";
import type { PartSourceLocation } from "../../../src/internal/hson-schema/part-source.js";
import { schema_definition_in_revision } from "./hson-schema-symbols.js";
import { authoring_tag_at, source_region, source_revision, type SourceInput, type SourceRevision } from "./source-revision.js";
import type { EditingLayout } from "./source-structure.js";
import type { StructuralRange } from "./structural-editing.js";
import type { IGrammar } from "vscode-textmate";
import type { EventBodyCache } from "./event-body-cache.js";
import type { HsonHighlight } from "./highlighting.js";

export type BindingDocument = Readonly<{ uri: string; fileName: string; languageId: string; version: number; text: string }> & Pick<SourceInput, "authoringMode"> & Readonly<{mixedScratchpad?: true}>;
export type EventConflicts = ReadonlyMap<number, ReadonlySet<string>>;

function record_event_conflict(conflicts: Map<number, Set<string>>, start: number, name: string): void {
  let names = conflicts.get(start);
  if (names === undefined) conflicts.set(start, names = new Set());
  names.add(name);
}

/** Header observations can rule out a unique target before a Part has enough
 * source for binding analysis. They never establish a target themselves. */
function withhold_incomplete_event_conflicts(layout: EditingLayout, conflicts: Map<number, Set<string>>): void {
  const attached = layout.events.filter(event => event.attachment !== undefined);
  if (attached.length === 0) return;
  const frames = new Map(layout.frames.map(frame => [frame.start, frame]));
  const namesAt = new Map<number, ReadonlySet<string>>();
  const names = (start: number) => {
    const cached = namesAt.get(start);
    if (cached !== undefined) return cached;
    const result = new Set<string>();
    const header = layout.elementHeaders.get(start);
    for (const item of header?.items ?? []) {
      if (item.value?.form === undefined || item.value.form === "invalid") continue;
      if (header?.partDefinition && is_part_receiving_attribute(header.name ?? "", item.name)) {
        result.add(item.name.slice(item.name.indexOf(":") + 1));
      }
      if (item.name.startsWith("for:") || item.name.startsWith("per:")) {
        try {
          const {value, index, key} = part_iterator_declaration(item.name, item.value.text);
          for (const alias of [value, index, key]) if (alias !== undefined) result.add(alias);
        } catch { /* A rejected iterator is insufficient scope evidence. */ }
      }
    }
    namesAt.set(start, result);
    return result;
  };
  for (const event of attached) {
    const root = frames.get(event.scope);
    if (event.attachment === undefined || root === undefined || root.authoredCloser) continue;
    const visible = new Set(names(root.start));
    let at = frames.get(event.attachment)?.parent;
    while (at !== undefined && at !== root.start) {
      for (const name of names(at)) visible.add(name);
      at = frames.get(at)?.parent;
    }
    for (const local of event.observation.locals) {
      if (local.argument !== undefined && visible.has(local.argument)) record_event_conflict(conflicts, event.range.start, local.argument);
    }
  }
}

export type BindingSnapshot = Readonly<{
  document: BindingDocument;
  sources: readonly PartBindingSources[];
  revision: SourceRevision;
  eventConflicts: EventConflicts;
  tags?: ReturnType<typeof discover_hson_tagged_templates>;
  calls?: ReturnType<typeof discover_static_from_hson_sources>;
  partEventStarts?: readonly number[];
  eventCandidates?: ReadonlyMap<number, ts.StringLiteralLike>;
  eventHighlights?: WeakMap<IGrammar, EventBodyCache<readonly HsonHighlight[]>>;
}>;
function standalone(source: string, map: (range: { start: number; end: number }) => PartSourceLocation | undefined,
  ranges: readonly StructuralRange[], eventConflicts: Map<number, Set<string>>, slots: readonly HsonTemplateSlot[] = []): PartBindingSources {
  const parts: PartBindingSources[] = [];
  let nextSlot = 0;
  for (const { start, end } of ranges) {
    // Slots at the edges are siblings. The scanner takes substitution indices
    // relative to the supplied list, while the host map takes region offsets.
    while (nextSlot < slots.length && slots[nextSlot]!.offset <= start) nextSlot++;
    const localSlots: HsonTemplateSlot[] = [];
    while (nextSlot < slots.length && slots[nextSlot]!.offset < end) {
      localSlots.push({ offset: slots[nextSlot++]!.offset - start, substitution: localSlots.length });
    }
    const element = source.slice(start, end);
    try {
      if (localSlots.length && !hson_interpolation_roles(element, "document", localSlots).every(role => role === "quoted-string")) continue;
      const { root, provenance, events, eventReferences, eventRanges } = parse_part_binding_source(element, localSlots, true);
      const node = root.$_content[0];
      if (root.$_content.length !== 1 || !is_ordinary_element_node(node) || !Object.hasOwn(node.$_attrs ?? {}, PART_DECLARATION)) continue;
      const location = (range: StructuralRange) => map({ start: start + range.start, end: start + range.end });
      const analysis = analyze_part_definition(root, () => {}, events, undefined, (attribute, name) => {
        const event = eventRanges?.get(attribute.slice("event:".length));
        if (event === undefined) return;
        const head = recognize_hson_declaration(element.slice(event.start, event.end));
        if (head.kind !== "recognized") return;
        const open = event.start + head.openingOffset;
        const mapped = location({start: open, end: open + 1});
        if (mapped !== undefined) record_event_conflict(eventConflicts, mapped.start, name);
      });
      parts.push(project_part_bindings(root, analysis, provenance, element, location, (reference, role) => {
        const event = eventReferences.get(reference);
        if (event === undefined) return undefined;
        const range = role === "root" ? event.site.root : {start: event.site.start.index, end: event.site.end.index};
        return location({start: event.start + range.start, end: event.start + range.end});
      }, eventRanges ?? new Map()).sources);
    } catch {
      // A framed but invalid element retains lexical highlighting.
    }
  }
  return { declarations: parts.flatMap(part => part.declarations), references: parts.flatMap(part => part.references),
    scopes: parts.flatMap(part => part.scopes ?? []), localEventFields: parts.flatMap(part => part.localEventFields ?? []) };
}

function partRanges(structure: EditingLayout): StructuralRange[] {
  return structure.frames.flatMap(frame => frame.partDefinition && frame.closer === "/>"
    ? [{start: frame.start, end: frame.end! + 2}] : []);
}

/** One bounded document-version snapshot shared by highlighting and navigation.
 * Compiler facts are also memoized by immutable Program for diagnostics/completion. */
export class HsonBindingCache {
  private readonly documents = new Map<string, BindingSnapshot>();
  clear(): void { this.documents.clear(); }
  withPartEvents(snapshot: BindingSnapshot, starts: readonly number[]): BindingSnapshot {
    if (this.documents.get(snapshot.document.uri) !== snapshot) return snapshot;
    const previous = snapshot.partEventStarts ?? [];
    if (previous.length === starts.length && previous.every((at, index) => at === starts[index])) return snapshot;
    const updated = { ...snapshot, partEventStarts: starts };
    this.documents.set(snapshot.document.uri, updated);
    return updated;
  }
  forget(uri: string): void { this.documents.delete(uri); }
  get(document: BindingDocument): BindingSnapshot {
    const previous = this.documents.get(document.uri);
    const revision = source_revision(document);
    if (previous?.revision === revision) return previous;
    const { text, fileName, languageId } = document;
    const sources: PartBindingSources[] = [];
    const eventConflicts = new Map<number, Set<string>>();
    let snapshot: BindingSnapshot = { document: Object.freeze({...document}), sources, revision, eventConflicts };
    if (languageId === "hson" || languageId === "markdown") {
      const regions = languageId === "markdown" ? revision.markdownFences.map(({bodyRange}) => ({bodyRange, kind: "common"}))
        : revision.mode === "mixed" ? revision.regions.map(region => ({bodyRange: region, kind: region.kind}))
        : [{bodyRange: {start: 0, end: text.length}, kind: "common"}];
      for (const {bodyRange, kind} of regions) {
        const layout = revision.structure(source_region(bodyRange, kind));
        withhold_incomplete_event_conflicts(layout, eventConflicts);
        const ranges = partRanges(layout).map(range => ({
          start: range.start - bodyRange.start, end: range.end - bodyRange.start,
        }));
        if (ranges.length > 0) sources.push(standalone(text.slice(bodyRange.start, bodyRange.end),
          range => ({ file: fileName, start: range.start + bodyRange.start, end: range.end + bodyRange.start, precision: "exact" }),
          ranges, eventConflicts));
      }
    } else if (revision.host !== undefined && revision.program !== undefined) {
      const {program, host: {tags, calls}} = revision;
      for (const tag of [...tags.sources, ...tags.interpolated]) {
        if (tag.authoringKind !== "document" && tag.authoringKind !== "canonical" && tag.authoringKind !== "part") continue;
        const template = revision.template(tag);
        const holes = tags.interpolated.find(source => source === tag)?.substitutionRanges;
        const layout = revision.structure(source_region(tag.bodyRange, tag.authoringKind === "canonical" ? "common" : tag.authoringKind, holes));
        withhold_incomplete_event_conflicts(layout, eventConflicts);
        const ranges = partRanges(layout).flatMap(range => {
          const start = template.generatedOffset(range.start), end = template.generatedOffset(range.end);
          return start === undefined || end === undefined ? [] : [{start, end}];
        });
        if (ranges.length === 0) continue;
        sources.push(standalone(template.text, range => {
          const mapped = template.toHost(range);
          return mapped.kind !== "literal-exact" ? undefined : { file: fileName, ...mapped.range, precision: "exact" };
        }, ranges, eventConflicts, template.slots));
      }
      for (const tag of tags.incompleteContainers) {
        if (tag.authoringKind === "part" || tag.authoringKind === "document") {
          withhold_incomplete_event_conflicts(revision.structure(source_region(tag.bodyRange, tag.authoringKind)), eventConflicts);
        }
      }
      for (const call of calls.sources) {
        if (call.literalRange.start < call.callRange.start || call.literalRange.end > call.callRange.end) continue;
        const ranges = partRanges(revision.staticStructure(call));
        if (ranges.length === 0) continue;
        sources.push(standalone(call.runtimeText, range => {
          const mapped = map_static_hson_range(call, range);
          return mapped === undefined ? undefined : { file: fileName, ...mapped, precision: "exact" };
        }, ranges, eventConflicts));
      }
      // The local AST supplies cooked text and host coordinates. Only the
      // authored project's same-revision Part facts can select a literal.
      const eventCandidates = new Map<number, ts.StringLiteralLike>();
      const file = program.getSourceFile(fileName);
      const visit = (node: ts.Node): void => {
        if (ts.isStringLiteralLike(node) && !ts.isTaggedTemplateExpression(node.parent) && node.text.includes("<")) {
          eventCandidates.set(node.getStart(file), node);
        }
        ts.forEachChild(node, visit);
      };
      if (file) visit(file);
      const sameDocument = previous?.document.languageId === languageId && previous.document.fileName === fileName;
      snapshot = { ...snapshot, tags, calls, eventCandidates, eventHighlights: (sameDocument ? previous.eventHighlights : undefined) ?? new WeakMap() };
    }
    if (previous !== undefined && previous.document.version > document.version) return snapshot;
    this.documents.set(document.uri, snapshot);
    if (this.documents.size > 8) this.documents.delete(this.documents.keys().next().value!);
    return snapshot;
  }
}

function regional_definition_at(snapshot: BindingSnapshot, offset: number) {
  const { revision, document } = snapshot;
  const tagged = authoring_tag_at(revision, offset);
  const rawRegion = document.languageId === "hson" ? revision.regions.find(region => region.start <= offset && offset < region.end) : undefined;
  const region = tagged?.bodyRange ?? (document.languageId === "markdown"
    ? revision.markdownFences.find(fence => fence.bodyRange.start <= offset && offset < fence.bodyRange.end)?.bodyRange
    : rawRegion);
  if (region === undefined) return undefined;
  const holes = tagged !== undefined && "substitutionRanges" in tagged ? tagged.substitutionRanges : [];
  if (holes.some(hole => hole.start <= offset && offset < hole.end)) return undefined;
  const literal = revision.literal(region);
  const kind = tagged?.authoringKind ?? rawRegion?.kind ?? (() => {
    const head = recognize_hson_declaration(literal.raw);
    return head.kind !== "recognized" ? "document"
      : head.domain === "hson:query" ? "query" : head.domain === "hson:event" ? "event" : "document";
  })();
  if (kind === "query" && holes.length === 0) {
    const read = query_definition_in_region(revision, region, offset);
    if (read !== undefined) return {...read, uri: document.uri};
  }
  if (kind === "document" || kind === "part" || kind === "canonical" || kind === "event") {
    const event = revision.structure(source_region(region, kind === "canonical" ? "common" : kind, holes)).events
      .find(({range}) => range.start <= offset && offset < range.end);
    if (event !== undefined) {
      // Event observation coordinates are physical offsets from its opener.
      const start = event.range.start;
      const body = document.text.slice(start, event.range.end);
      const conflicts = event.attachment === undefined ? undefined : snapshot.eventConflicts.get(start);
      const read = observed_event_local_reads(body, event.observation)
        .find(({origin, target}) => start + origin.start <= offset && offset < start + origin.end
          && !conflicts?.has(body.slice(target.start, target.end)));
      if (read !== undefined) {
        const map = (range: StructuralRange) => ({start: start + range.start, end: start + range.end});
        return {uri: document.uri, origin: map(read.origin), target: map(read.target)};
      }
    }
  }
  return undefined;
}

export function query_definition_in_region(revision: SourceRevision, region: StructuralRange, offset: number) {
  const spans = revision.structure(source_region(region, "query")).querySpans ?? [];
  const source = revision.input.text.slice(region.start, region.end);
  const definition = query_binding_definition(source, spans, offset - region.start);
  if (definition === undefined) return undefined;
  const map = (range: StructuralRange) => ({start: range.start + region.start, end: range.end + region.start});
  return {name: source.slice(definition.target.start, definition.target.end), origin: map(definition.origin), target: map(definition.target)};
}

export function binding_definition_at(snapshot: BindingSnapshot, offset: number) {
  for (const source of snapshot.sources) for (const reference of source.references) {
    if (reference.resolution === "resolved" && reference.root.start <= offset && offset < reference.root.end && reference.declaration !== undefined) {
      return { uri: snapshot.document.uri, origin: reference.root, target: reference.declaration.location };
    }
  }
  for (const source of snapshot.sources) for (const read of source.localEventFields ?? []) {
    const origin = read.segments[0];
    if (origin === undefined || offset < origin.start || offset >= origin.end) continue;
    const field = read.fields.find(candidate => candidate.name === read.path[0]);
    if (field !== undefined) return {uri: snapshot.document.uri, origin, target: field.location};
  }
  const schema = schema_definition_in_revision(snapshot.revision, offset);
  return schema === undefined ? regional_definition_at(snapshot, offset) : {...schema, uri: snapshot.document.uri};
}

function binding_token(binding: PartBindingDeclaration, range: PartSourceLocation, read = false, event = false): HsonHighlight {
  const construct = binding.origin === "receiving" ? "part.receivingArgument"
    : binding.origin === "initialized" ? "argument.name" : "iteration.name";
  return { range, type: construct === "iteration.name" ? "hsonIteration"
    : construct === "argument.name" ? "hsonProperty" : "hsonReceiving", scopes: [],
    construct: read ? "reference.local.content" : construct, context: event ? "base" : "document",
    modifiers: read ? ["hsonLocalName", "hsonRead"] : ["hsonLocalName"],
    ...(read ? {} : {bindingDeclaration: true as const}),
    ...(read ? {foregroundFrom: construct, foregroundContext: "document"} : {}) };
}
const partHighlights = new WeakMap<SourceRevision, readonly HsonHighlight[]>();

export function binding_highlights(snapshot: BindingSnapshot): readonly HsonHighlight[] {
  const cached = partHighlights.get(snapshot.revision);
  if (cached !== undefined) return cached;
  const result: HsonHighlight[] = [];
  for (const source of snapshot.sources) {
    for (const declaration of source.declarations) result.push(binding_token(declaration, declaration.location));
    for (const reference of source.references) if (reference.resolution === "resolved" && reference.declaration !== undefined) {
      result.push(binding_token(reference.declaration, reference.root, true, reference.context === "event"));
    }
  }
  result.sort((a, b) => a.range.start - b.range.start);
  partHighlights.set(snapshot.revision, result);
  return result;
}

/** Replace only declaration/root intervals, retaining sigils, members and punctuation. */
export function overlay_binding_highlights(lexical: readonly HsonHighlight[], bindings: readonly HsonHighlight[]): readonly HsonHighlight[] {
  const result: HsonHighlight[] = [];
  let index = 0;
  for (const token of lexical) {
    while (index < bindings.length && bindings[index]!.range.end <= token.range.start) index++;
    let start = token.range.start;
    for (let at = index; at < bindings.length && bindings[at]!.range.start < token.range.end; at++) {
      const binding = bindings[at]!;
      if (binding.range.start > start) result.push({ ...token, range: { start, end: binding.range.start } });
      start = Math.max(start, binding.range.end);
    }
    if (start < token.range.end) result.push({ ...token, range: { start, end: token.range.end } });
  }
  return [...result, ...bindings].sort((a, b) => a.range.start - b.range.start);
}
