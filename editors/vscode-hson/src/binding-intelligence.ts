import ts from "typescript";
import { create_hson_source_program, discover_hson_tagged_templates } from "../../../src/internal/embedded-hson/discover-hson-tagged-templates.js";
import { discover_static_from_hson_sources } from "../../../src/internal/embedded-hson/discover-static-from-hson-sources.js";
import { map_static_hson_range } from "../../../src/internal/embedded-hson/static-hson-source.js";
import { completed_hson_element_ranges, hson_interpolation_roles, type HsonTemplateSlot } from "../../../src/api/transform/parsers/tokenize-hson.js";
import { analyze_part_definition } from "../../../src/internal/part-definition.js";
import { is_ordinary_element_node } from "../../../src/core/node-guards.js";
import { PART_DECLARATION } from "../../../src/internal/part-placeholder.js";
import { project_part_bindings, parse_part_binding_source, type PartBindingSources, type PartBindingDeclaration } from "../../../src/internal/editor-introspection/part-bindings.js";
import type { PartSourceLocation } from "../../../src/internal/hson-schema/part-source.js";
import { interpolation_site, map_interpolation_range, type GeneratedSegment } from "../../../src/internal/trusted-schema-diagnostics/interpolation-source.js";
import { markdown_hson_fence_regions } from "./markdown-fence-marker.js";
import type { IGrammar } from "vscode-textmate";
import type { EventBodyCache } from "./event-body-cache.js";
import type { HsonHighlight } from "./highlighting.js";

export type BindingDocument = Readonly<{ uri: string; fileName: string; languageId: string; version: number; text: string }>;
export type BindingSnapshot = Readonly<{
  document: BindingDocument;
  sources: readonly PartBindingSources[];
  tags?: ReturnType<typeof discover_hson_tagged_templates>;
  calls?: ReturnType<typeof discover_static_from_hson_sources>;
  partEventStarts?: readonly number[];
  eventCandidates?: ReadonlyMap<number, ts.StringLiteralLike>;
  eventHighlights?: WeakMap<IGrammar, EventBodyCache<readonly HsonHighlight[]>>;
}>;
function standalone(source: string, map: (range: { start: number; end: number }) => PartSourceLocation | undefined,
  slots: readonly HsonTemplateSlot[] = [], completePart = false): PartBindingSources {
  const parts: PartBindingSources[] = [];
  let nextSlot = 0;
  for (const { start, end } of completed_hson_element_ranges(source, slots, completePart)) {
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
      const { root, provenance, events, eventReferences } = parse_part_binding_source(element, localSlots, completePart);
      const node = root.$_content[0];
      if (root.$_content.length !== 1 || !is_ordinary_element_node(node) || !Object.hasOwn(node.$_attrs ?? {}, PART_DECLARATION)) continue;
      const analysis = analyze_part_definition(root, () => {}, events);
      const location = (range: {start: number; end: number}) =>
        map({ start: start + range.start, end: start + range.end });
      parts.push(project_part_bindings(root, analysis, provenance, element, location, (reference, role) => {
        const event = eventReferences.get(reference);
        if (event === undefined) return undefined;
        const range = role === "root" ? event.site.root : {start: event.site.start.index, end: event.site.end.index};
        return location({start: event.start + range.start, end: event.start + range.end});
      }).sources);
    } catch {
      // A framed but invalid element retains lexical highlighting.
    }
  }
  return { declarations: parts.flatMap(part => part.declarations), references: parts.flatMap(part => part.references) };
}

/** One bounded document-version snapshot shared by highlighting and navigation.
 * Compiler facts are also memoized by immutable Program for diagnostics/completion. */
export class HsonBindingCache {
  private readonly documents = new Map<string, BindingSnapshot>();
  clear(): void { this.documents.clear(); }
  withPartEvents(snapshot: BindingSnapshot, starts: readonly number[]): BindingSnapshot {
    const previous = snapshot.partEventStarts ?? [];
    if (previous.length === starts.length && previous.every((at, index) => at === starts[index])) return snapshot;
    const updated = { ...snapshot, partEventStarts: starts };
    this.documents.set(snapshot.document.uri, updated);
    return updated;
  }
  forget(uri: string): void { this.documents.delete(uri); }
  get(document: BindingDocument): BindingSnapshot {
    const previous = this.documents.get(document.uri);
    if (previous?.document.version === document.version && previous.document.text === document.text
      && previous.document.languageId === document.languageId && previous.document.fileName === document.fileName) return previous;
    const { text, fileName, languageId } = document;
    const sources: PartBindingSources[] = [];
    let snapshot: BindingSnapshot = { document, sources };
    if (languageId === "hson" || languageId === "markdown") {
      const regions = languageId === "hson" ? [{ bodyRange: { start: 0, end: text.length } }] : markdown_hson_fence_regions(text);
      for (const { bodyRange } of regions) sources.push(standalone(text.slice(bodyRange.start, bodyRange.end), range =>
        ({ file: fileName, start: range.start + bodyRange.start, end: range.end + bodyRange.start, precision: "exact" })));
    } else if (languageId === "typescript" || languageId === "typescriptreact") {
      const program = create_hson_source_program(fileName, text);
      const tags = discover_hson_tagged_templates(fileName, text, program);
      const calls = discover_static_from_hson_sources(fileName, text, program);
      for (const tag of [...tags.sources.map(source => ({ ...source, substitutionRanges: [], expressionRanges: [] })), ...tags.interpolated]) {
        if (tag.authoringKind !== "document" && tag.authoringKind !== "canonical" && tag.authoringKind !== "part") continue;
        const site = interpolation_site(tag, fileName);
        let source = "";
        const segments: GeneratedSegment[] = [], slots: HsonTemplateSlot[] = [];
        site.literals.forEach((literal, index) => {
          const start = source.length;
          source += literal.raw;
          segments.push({ kind: "literal", index, start, end: source.length });
          if (index < site.expressions.length) slots.push({ offset: source.length, substitution: index });
        });
        sources.push(standalone(source, range => {
          const mapped = map_interpolation_range(site, segments, { ...range, precision: "exact" });
          return mapped.kind !== "literal-exact" ? undefined : { file: fileName, ...mapped.range, precision: "exact" };
        }, slots, tag.authoringKind === "part"));
      }
      for (const call of calls.sources) {
        if (call.literalRange.start < call.callRange.start || call.literalRange.end > call.callRange.end) continue;
        sources.push(standalone(call.runtimeText, range => {
          const mapped = map_static_hson_range(call, range);
          return mapped === undefined ? undefined : { file: fileName, ...mapped, precision: "exact" };
        }));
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
      snapshot = { document, sources, tags, calls, eventCandidates, eventHighlights: (sameDocument ? previous.eventHighlights : undefined) ?? new WeakMap() };
    }
    this.documents.set(document.uri, snapshot);
    if (this.documents.size > 8) this.documents.delete(this.documents.keys().next().value!);
    return snapshot;
  }
}

export function binding_definition_at(snapshot: BindingSnapshot, offset: number) {
  for (const source of snapshot.sources) for (const reference of source.references) {
    if (reference.resolution === "resolved" && reference.root.start <= offset && offset < reference.root.end && reference.declaration !== undefined) {
      return { uri: snapshot.document.uri, origin: reference.root, target: reference.declaration.location };
    }
  }
  return undefined;
}

function binding_token(binding: PartBindingDeclaration, range: PartSourceLocation, read = false): HsonHighlight {
  // Match each declaration's existing modifier too, so explicit user rules and
  // active-theme fallbacks apply identically to its local reference roots.
  const receiving = binding.origin === "receiving";
  return { range, type: receiving ? "hsonReceiving" : "hsonIteration", scopes: [],
    construct: read ? "reference.local.content" : receiving ? "part.receivingArgument" : "iteration.name", context: "document",
    modifiers: ["hsonLocalName"] };
}
export function binding_highlights(snapshot: BindingSnapshot): readonly HsonHighlight[] {
  const result: HsonHighlight[] = [];
  for (const source of snapshot.sources) {
    for (const declaration of source.declarations) result.push(binding_token(declaration, declaration.location));
    for (const reference of source.references) if (reference.resolution === "resolved" && reference.declaration !== undefined) {
      result.push(binding_token(reference.declaration, reference.root, true));
    }
  }
  return result.sort((a, b) => a.range.start - b.range.start);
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
