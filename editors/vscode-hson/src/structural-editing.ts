import { tokenize_authored_part } from "../../../src/internal/authored-part-source.js";
import { afterEditingTrivia, scan_source_structure, type DelimiterEvidence, type EditingCloser, type EditingFrame, type EditingLayout, type StructuralRange } from "./source-structure.js";
import { AUTHORED_EVENT_TAG } from "../../../src/core/authored-event-names.js";
import { decode_hson_content_string } from "../../../src/core/hson-content-string.js";
import { is_hson_bare_name_char } from "../../../src/core/hson-name.js";
import { scan_maintained_reference_head } from "../../../src/internal/maintained-reference.js";
import { QUERY_DECLARATION, recognize_hson_declaration } from "../../../src/internal/hson-declarative.js";
import { is_part_maintained_operand, is_part_maintained_attribute, is_part_receiving_attribute, part_argument_name, part_placeholder_matches, part_reference_checkpoint, part_placeholder_placement_issue, scan_part_reference } from "../../../src/internal/part-placeholder.js";
import { parse_hson } from "../../../src/api/transform/parsers/parse-hson.js";
import { split_attrs_meta } from "../../../src/api/transform/utils/hson-utils/split-attrs-meta.js";
import { tokenize_hson, tokenize_authored_document_library, hson_grammar_checkpoint, hson_interpolation_roles, hson_lexical_cursor, type ExecutableApplicationTokens, type HsonEditorMode, type HsonTemplateSlot } from "../../../src/api/transform/parsers/tokenize-hson.js";
import { parse_authored_document_library } from "../../../src/api/livemap/livemap.document.quad-authoring.js";
import type { Tokens } from "../../../src/api/transform/token.types.js";
import { discover_hson_tagged_templates, type HsonAuthoringKind } from "../../../src/internal/embedded-hson/discover-hson-tagged-templates.js";
import { lineStart, structuralLayout, type StructuralIndentation } from "./structural-layout.js";
import { formatStructuralRegion } from "./structural-formatting.js";
import { source_revision, type SourceRevision } from "./source-revision.js";
import type { StandaloneAuthoringMode } from './authoring-mode.js';
type StructuralAuthoringMode = StandaloneAuthoringMode | 'mixed';

export type StructuralHostLanguage = "typescript" | "typescriptreact" | "markdown";
export type StructuralLanguage = StructuralHostLanguage | "hson" | "javascript" | "javascriptreact";
export type { StructuralRange } from "./source-structure.js";
export type StructuralRegion = Readonly<{
  kind: "template" | "markdown-fence" | "standalone";
  bodyRange: StructuralRange;
  revision?: SourceRevision;
  parentRegion?: StructuralRegion;
  protectedRanges: readonly StructuralRange[];
  baseIndentation: string;
  bodyStartsAtLineStart: boolean;
  authoredDocument?: boolean;
  mixedScratchpad?: true;
  mixedOrdinary?: true;
  authoringKind?: HsonEditorMode | "query";
  event?: Readonly<{ rootStart: number | undefined; hostIndentation: string }>;
  closedTemplate?: boolean;
  openSubstitution?: boolean;
  executableData?: readonly ExecutableApplicationTokens[];
}>;
export type StructuralDocumentEvidence = Readonly<{
  fileName: string;
  languageId: StructuralLanguage;
  text: string;
  revision: SourceRevision;
  regions: readonly StructuralRegion[];
}>;
export type StructuralEdit = Readonly<{ start: number; end: number; text: string }>;
export type { StructuralIndentation } from "./structural-layout.js";
export type StructuralNewlinePlan = Readonly<{ beforeCursor: string; afterCursor: string }>;

function leadingWhitespaceAt(text: string, offset: number): string {
  const start = lineStart(text, offset);
  const prefix = text.slice(start, offset);
  return /^[ \t]*$/.test(prefix) ? prefix : "";
}

function eventRootStart(text: string, { start, end }: StructuralRange): number | undefined {
  const body = text.slice(start, end);
  const cursor = hson_lexical_cursor(body);
  cursor.skipTrivia();
  const root = cursor.offset();
  if (cursor.peek() !== "<") return undefined;
  cursor.consume("<");
  cursor.skipTrivia();
  const tag = cursor.offset();
  return body.startsWith(AUTHORED_EVENT_TAG, tag)
    && !is_hson_bare_name_char(body[tag + AUTHORED_EVENT_TAG.length] ?? "") ? start + root : undefined;
}

function structuralSourceRevision(fileName: string, languageId: StructuralLanguage, text: string,
  authoringMode?: StructuralAuthoringMode): SourceRevision {
  return source_revision({ fileName, languageId, text, mixedScratchpad: authoringMode === "mixed",
    authoringMode: authoringMode === "mixed" ? undefined : authoringMode });
}

function discoverStructuralRegions(
  fileName: string,
  languageId: StructuralLanguage,
  text: string,
  authoringMode?: StructuralAuthoringMode,
  purpose: "complete" | "editing" | "formatting" = "complete",
  revision = structuralSourceRevision(fileName, languageId, text, authoringMode),
): readonly StructuralRegion[] {
  if (languageId === "hson" && authoringMode === "mixed") {
    const regions: StructuralRegion[] = [];
    let previous = 0;
    const push = (start: number, end: number, kind?: StructuralRegion["authoringKind"] | "event", mixedOrdinary?: true) => {
      const bodyRange = { start, end };
      const indentation = leadingWhitespaceAt(text, start);
      regions.push({ kind: "standalone", revision, bodyRange, protectedRanges: [], baseIndentation: indentation, mixedScratchpad: true, mixedOrdinary,
        bodyStartsAtLineStart: start === lineStart(text, start),
        ...(kind === "event" ? { event: { rootStart: eventRootStart(text, bodyRange), hostIndentation: indentation } }
          : kind ? { authoringKind: kind, authoredDocument: kind === "document" } : {}) });
    };
    const editing = purpose === "editing";
    const formatting = purpose === "formatting";
    for (const region of revision.regions) {
      if (formatting && region.kind === "common" && !"<[«".includes(text[region.start] ?? "")) continue;
      if (!formatting && previous < region.start) push(previous, region.start);
      push(region.start, region.end, region.kind === "part" ? "document" : region.kind === "common" ? undefined : region.kind,
        region.kind === "common" && text[region.start] === "<" ? true : undefined);
      previous = region.end;
    }
    if (!formatting && (!regions.length || previous < text.length)) push(previous, text.length);
    return editing ? withInlineEvents(text, regions) : regions;
  }
  if (languageId === "hson") {
    const head = authoringMode === "document" || authoringMode === "data" ? undefined : recognize_hson_declaration(text);
    const query = head?.kind === "recognized" && head.domain === QUERY_DECLARATION;
    const event = head?.kind === "recognized" && head.domain === AUTHORED_EVENT_TAG;
    const schema = head?.kind === "recognized" && !query && !event;
    const applications = query || authoringMode === "document" ? undefined : revision.standaloneApplications;
    return Object.freeze([Object.freeze({
      kind: "standalone", revision,
      ...(authoringMode === "document" || authoringMode === "data"
        ? {authoredDocument: authoringMode === "document", authoringKind: authoringMode}
        : query ? {authoringKind: "query" as const} : schema ? {authoringKind: "schema" as const}
          : event ? {event: {rootStart: head?.openingOffset, hostIndentation: ""}} : {}),
      ...(applications?.length ? {executableData: applications} : {}),
      bodyRange: Object.freeze({ start: 0, end: text.length }),
      protectedRanges: Object.freeze([]),
      baseIndentation: "",
      bodyStartsAtLineStart: true,
    })]);
  }
  if (languageId === "markdown") return revision.markdownFences.map(region => Object.freeze({
    kind: "markdown-fence" as const, revision,
    bodyRange: region.bodyRange,
    protectedRanges: Object.freeze([]),
    baseIndentation: region.indentation,
    ...(isQuery(text.slice(region.bodyRange.start, region.bodyRange.end))
      ? { authoringKind: "query" as const } : {}),
    bodyStartsAtLineStart: true,
  }));

  const regions: StructuralRegion[] = [];
  const editing = purpose === "editing";
  const addTemplate = (source: Readonly<{
    authoringKind: HsonAuthoringKind;
    tagRange: StructuralRange;
    templateRange: StructuralRange;
    bodyRange: StructuralRange;
    substitutionRanges?: readonly StructuralRange[];
  }>, closed?: boolean, openSubstitution?: boolean): void => {
    const { bodyRange } = source;

    const authoringKind = source.authoringKind === "part" ? "document" : source.authoringKind;
    const hostStart = authoringKind === "event" ? source.tagRange.start : source.templateRange.start;
    const hostIndentation = /^[ \t]*/.exec(text.slice(lineStart(text, hostStart)))?.[0] ?? "";
    const closingLine = lineStart(text, bodyRange.end);
    const closingIndentation = text.slice(closingLine, bodyRange.end);
    const baseIndentation = closed !== false && closingLine >= bodyRange.start && /^[ \t]*$/.test(closingIndentation)
      ? closingIndentation : hostIndentation;
    const rootStart = authoringKind === "event" ? eventRootStart(text, bodyRange) : undefined;
    const rootIndentation = rootStart !== undefined && lineStart(text, rootStart) >= bodyRange.start
      ? leadingWhitespaceAt(text, rootStart) : hostIndentation;
    const region: StructuralRegion = {
      kind: "template", revision,
      authoredDocument: authoringKind === "document",
      ...(authoringKind === "event" ? { event: Object.freeze({ rootStart, hostIndentation }) } : { authoringKind }),
      ...(closed === undefined ? {} : { closedTemplate: closed, openSubstitution }),
      bodyRange,
      protectedRanges: Object.freeze(source.substitutionRanges ?? []),
      baseIndentation: authoringKind === "event" ? rootIndentation : baseIndentation,
      bodyStartsAtLineStart: bodyRange.start === lineStart(text, bodyRange.start),
    };
    regions.push(Object.freeze(region));
  };
  for (const { start, end, applications } of revision.host?.receiving ?? []) {
    if (applications.length === 0) continue;
    const baseIndentation = /^[ \t]*/.exec(text.slice(lineStart(text, start)))![0];
    regions.push({ kind: "template", revision, bodyRange: { start, end }, protectedRanges: [],
      baseIndentation, bodyStartsAtLineStart: false, authoringKind: "data", closedTemplate: true, executableData: applications });
  }
  const discovery = revision.host;
  if (editing) {
    for (const {source, closed, openSubstitution} of discovery?.editing ?? []) addTemplate(source, closed, openSubstitution);
  } else {
    for (const source of [...discovery?.tags.sources ?? [], ...discovery?.tags.interpolated ?? []]) {
      if (source.authoringKind !== "event") addTemplate(source);
    }
    if (purpose === "formatting") for (const {source, closed} of discovery?.editing ?? []) {
      if (source.authoringKind === "event" && closed) addTemplate(source, closed);
    }
  }
  if (editing) return withInlineEvents(text, regions);
  return Object.freeze(regions.sort((left, right) => left.bodyRange.start - right.bodyRange.start));
}

const editingLayouts = new WeakMap<StructuralRegion, EditingLayout>();
export function editingLayout(text: string, region: StructuralRegion): EditingLayout {
  if (region.parentRegion === undefined && region.revision !== undefined) return region.revision.structure(region);
  const cached = editingLayouts.get(region);
  if (cached !== undefined) return cached;
  const parent = region.parentRegion === undefined ? undefined : editingLayout(text, region.parentRegion);
  const within = (range: StructuralRange) => region.bodyRange.start <= range.start && range.end <= region.bodyRange.end;
  const layout: EditingLayout = parent === undefined ? scan_source_structure(text, region) : Object.freeze({
    frames: Object.freeze(parent.frames.filter(frame => within({start: frame.start, end: frame.end ?? frame.start}))),
    protectedRanges: Object.freeze(parent.protectedRanges.filter(within)),
    quotes: Object.freeze(parent.quotes.filter(within)),
    references: Object.freeze(parent.references.filter(within)),
    maintainedSigils: parent.maintainedSigils,
    localReferences: Object.freeze(parent.localReferences.filter(within)),
    events: Object.freeze(parent.events.filter(event => within(event.range))),
    eventDataSites: Object.freeze(parent.eventDataSites.filter(within)),
    headers: Object.freeze([]),
    elementHeaders: new Map(),
    applications: Object.freeze(parent.applications.filter(({origin, source}) => within({
      start: origin + source.open, end: origin + (source.close ?? source.open),
    }))),
    pairs: Object.freeze([]), // The parent is the sole physical owner.
    tokens: Object.freeze(parent.tokens.filter(within)),
    trivia: Object.freeze(parent.trivia.filter(within)),
    valueSites: Object.freeze(parent.valueSites.filter(within)),
    attachmentSites: Object.freeze(parent.attachmentSites.filter(within)),
    checkpoints: Object.freeze(parent.checkpoints.filter(checkpoint => within({start: checkpoint.offset, end: checkpoint.offset}))),
  });
  editingLayouts.set(region, layout);
  return layout;
}

function withInlineEvents(text: string, regions: readonly StructuralRegion[]): readonly StructuralRegion[] {
  const ordered = regions.flatMap(region => [region, ...editingLayout(text, region).events.flatMap(event => {
    if (event.attachment === undefined) return [];
    const indentation = leadingWhitespaceAt(text, event.range.start);
    return [Object.freeze({kind: region.kind, parentRegion: region, bodyRange: event.range,
      protectedRanges: Object.freeze([]), baseIndentation: indentation,
      bodyStartsAtLineStart: event.range.start === lineStart(text, event.range.start),
      event: Object.freeze({rootStart: event.range.start, hostIndentation: indentation})})];
  })]);
  return Object.freeze(ordered.sort((left, right) => left.bodyRange.start - right.bodyRange.start));
}

export function structural_document_evidence(
  fileName: string,
  languageId: StructuralLanguage,
  text: string,
  authoringMode?: StructuralAuthoringMode,
  revision = structuralSourceRevision(fileName, languageId, text, authoringMode),
): StructuralDocumentEvidence {
  return Object.freeze({
    fileName,
    languageId,
    text,
    revision,
    regions: discoverStructuralRegions(fileName, languageId, text, authoringMode, "complete", revision),
  });
}

/** Editing regions carry lexical recovery only. */
export function structural_editing_evidence(
  fileName: string,
  languageId: StructuralLanguage,
  text: string,
  authoringMode?: StructuralAuthoringMode,
  revision = structuralSourceRevision(fileName, languageId, text, authoringMode),
): StructuralDocumentEvidence {
  return { fileName, languageId, text, revision, regions: discoverStructuralRegions(fileName, languageId, text, authoringMode, "editing", revision) };
}

type StructuralEvidenceAnalyzer = (
  fileName: string,
  languageId: StructuralLanguage,
  text: string,
  authoringMode?: StructuralAuthoringMode,
  revision?: SourceRevision,
) => StructuralDocumentEvidence;

/** Small LRU for open-document binding evidence; versions are the invalidation authority. */
export class StructuralDocumentEvidenceCache {
  private readonly entries = new Map<string, Readonly<{ version: number; authoringMode?: StructuralAuthoringMode; evidence: StructuralDocumentEvidence }>>();

  public constructor(
    private readonly capacity = 8,
    private readonly analyze: StructuralEvidenceAnalyzer = structural_document_evidence,
  ) {}

  public get(
    key: string,
    version: number,
    fileName: string,
    languageId: StructuralLanguage,
    text: string,
    authoringMode?: StructuralAuthoringMode,
  ): StructuralDocumentEvidence {
    const cached = this.entries.get(key);
    if (cached !== undefined && cached.version === version && cached.authoringMode === authoringMode
      && cached.evidence.fileName === fileName && cached.evidence.text === text && cached.evidence.languageId === languageId) {
      this.entries.delete(key);
      this.entries.set(key, cached);
      return cached.evidence;
    }
    const revision = source_revision({uri: key, version, fileName, languageId, text, mixedScratchpad: authoringMode === "mixed",
      authoringMode: authoringMode === "mixed" ? undefined : authoringMode});
    const evidence = this.analyze(fileName, languageId, text, authoringMode, revision);
    if (cached !== undefined && cached.version > version) return evidence;
    this.entries.delete(key);
    this.entries.set(key, Object.freeze({ version, authoringMode, evidence }));
    while (this.entries.size > Math.max(1, this.capacity)) {
      const oldest = this.entries.keys().next().value as string | undefined;
      if (oldest === undefined) break;
      this.entries.delete(oldest);
    }
    return evidence;
  }

  public invalidate(key: string): void { this.entries.delete(key); }
  public clear(): void { this.entries.clear(); }
}

export function structural_regions(
  fileName: string,
  languageId: StructuralLanguage,
  text: string,
  authoringMode?: StructuralAuthoringMode,
): readonly StructuralRegion[] {
  return structural_document_evidence(fileName, languageId, text, authoringMode).regions
    .map(({revision: _revision, ...region}) => region);
}

export function structural_region_at_evidence(
  evidence: StructuralDocumentEvidence,
  offset: number,
): StructuralRegion | undefined {
  if (!Number.isInteger(offset) || offset < 0 || offset > evidence.text.length) return undefined;
  let low = 0;
  let high = evidence.regions.length;
  // Discovery orders by body start. Find the last possible containing region,
  // then walk outwards: recognized nested templates own their literal segments.
  while (low < high) {
    const middle = (low + high) >>> 1;
    const region = evidence.regions[middle];
    if (region === undefined) return undefined;
    if (region.bodyRange.start <= offset) low = middle + 1;
    else high = middle;
  }
  for (let index = low - 1; index >= 0; index--) {
    const region = evidence.regions[index];
    if (offset > region.bodyRange.end) continue;
    // Never fall back to an outer region through an inner protected expression.
    return region.protectedRanges.some(range => offset > range.start && (offset < range.end
      || region.openSubstitution && offset === range.end && offset === region.bodyRange.end))
      ? undefined
      : region;
  }
  return undefined;
}

export function structural_region_at(
  fileName: string,
  languageId: StructuralLanguage,
  text: string,
  offset: number,
): StructuralRegion | undefined {
  return structural_region_at_evidence(structural_document_evidence(fileName, languageId, text), offset);
}

function maskProtectedSource(text: string, region: StructuralRegion): string | undefined {
  let body = text.slice(region.bodyRange.start, region.bodyRange.end);
  if (region.protectedRanges.length === 0) return body;
  const quotes = editingLayout(text, region).quotes;
  for (const range of region.protectedRanges) {
    const start = range.start - region.bodyRange.start;
    const end = range.end - region.bodyRange.start;
    const quoted = quotes.some(quote => quote.start < range.start && range.end <= quote.end);
    const original = body.slice(start, end);
    if (original.length < 3) return undefined;
    // Expression bytes are opaque, including physical newlines and surrogate
    // pairs. Fixed UTF-16 width keeps every later source offset unchanged. Only
    // this parser probe is masked; edits retain the original protected bytes.
    const replacement = (quoted ? "x" : '"x"').padEnd(original.length, " ");
    body = body.slice(0, start) + replacement + body.slice(end);
  }
  return body;
}

function parses(source: string, authoredDocument = false): boolean {
  try {
    if (authoredDocument) parse_authored_document_library(source);
    else parse_hson(source);
    return true;
  } catch { return false; }
}

function templateInterpolationRoles(text: string, region: StructuralRegion, insertion?: Readonly<{ offset: number; text: string }>) {
  if (region.authoringKind === undefined || region.authoringKind === "query" || region.protectedRanges.length === 0) return [];
  const literal = (start: number, end: number): string => insertion !== undefined && insertion.offset >= start && insertion.offset <= end
    ? text.slice(start, insertion.offset) + insertion.text + text.slice(insertion.offset, end)
    : text.slice(start, end);
  let source = "";
  let start = region.bodyRange.start;
  const slots: HsonTemplateSlot[] = [];
  for (const range of region.protectedRanges) {
    source += literal(start, range.start);
    slots.push({ offset: source.length, substitution: slots.length });
    start = range.end;
  }
  source += literal(start, region.bodyRange.end);
  return hson_interpolation_roles(source, region.authoringKind, slots);
}

function templateInterpolationRole(text: string, region: StructuralRegion, targetStart: number): boolean {
  const target = region.protectedRanges.findIndex(range => range.start === targetStart);
  const roles = templateInterpolationRoles(text, region);
  return target >= 0 && roles[target] !== undefined && roles.every(role => role !== undefined);
}

function typingSigil(text: string, region: StructuralRegion, cursor: number): "$" | "%" | "^" | undefined {
  const sigil = text[cursor - 1];
  if (sigil !== "$" && sigil !== "%" && sigil !== "^") return undefined;
  let escapeStart = cursor - 2;
  while (escapeStart >= region.bodyRange.start && text[escapeStart] === "\\") escapeStart--;
  return (cursor - 2 - escapeStart) % 2 === 0 ? sigil : undefined;
}

export function structural_generated_reference_at(evidence: StructuralDocumentEvidence, open: number, sigil: "%" | "^"): boolean {
  const region = structural_region_at_evidence(evidence, open);
  if (region === undefined || region.closedTemplate === false || typingSigil(evidence.text, region, open) !== sigil) return false;
  return region.authoredDocument === true || region.mixedOrdinary === true
    && angleMode(region, openFrames(editingLayout(evidence.text, region), open)) === "/>";
}

/** Bounded snippets use the production checkpoints for the local authored region. */
export function structural_typing_snippet(
  evidence: StructuralDocumentEvidence,
  cursor: number,
  typed: "=" | "{",
): string | undefined {
  const region = structural_region_at_evidence(evidence, cursor);
  if (region === undefined) return undefined;
  const text = evidence.text;
  const template = region.kind === "template";
  if (template ? region.closedTemplate === false || region.authoringKind !== "document" && region.authoringKind !== "data"
    && region.authoringKind !== "canonical" : !region.mixedScratchpad) return undefined;
  const document = region.authoredDocument || region.mixedOrdinary
    && angleMode(region, openFrames(editingLayout(text, region), cursor)) === "/>";
  const interpolationValid = (insertion?: Readonly<{ offset: number; text: string }>) => !template
    || templateInterpolationRoles(text, region, insertion).every(role => role !== undefined);
  if (typed === "=") {
    if (!document || !interpolationValid()) return undefined;
    const body = maskProtectedSource(text, region);
    if (body === undefined) return undefined;
    const local = cursor - region.bodyRange.start;
    if (local < body.length && !/[ \t\r\n]/.test(body[local]) && !body.startsWith("/>", local) && body[local] !== ">") return undefined;
    // A checkpoint can also precede an existing value. Never capture it or an
    // assignment to the right, including across authored whitespace.
    if (/^[ \t\r\n]*[="']/.test(body.slice(local))) return undefined;
    const assigned = body.slice(0, local) + "=" + body.slice(local);
    const checkpoint = hson_grammar_checkpoint(assigned, local + 1, "document");
    if (checkpoint?.kind !== "attribute-value" || checkpoint.range.start !== local + 1) return undefined;
    if (checkpoint.element?.tag.toLowerCase() === "hson-part" && checkpoint.attribute !== undefined) {
      if (checkpoint.attribute === "at" || checkpoint.attribute === "lib:at" || checkpoint.attribute === "lib") return undefined;
      const qualifier = part_argument_name(checkpoint.attribute)?.kind;
      if (qualifier === "num" || qualifier === "bool") {
        const value = qualifier === "num" ? "0" : "false";
        return parses(body.slice(0, local) + "=" + value + body.slice(local), true) ? "=${1:" + value + "}" : undefined;
      }
    }
    if (!parses(body.slice(0, local) + '=""' + body.slice(local), true)) return undefined;
    return '="$0"';
  }
  const sigil = typingSigil(text, region, cursor);
  if (sigil === undefined) return undefined;
  if (sigil === "%" || sigil === "^") {
    if (!document) return undefined;
    const body = maskProtectedSource(text, region);
    if (body === undefined) return undefined;
    const local = cursor - region.bodyRange.start;
    const checkpoint = hson_grammar_checkpoint(body.slice(0, local) + "{" + body.slice(local), local + 1, "document");
    const attr = checkpoint?.parameter?.rawAttribute;
    if (checkpoint?.kind === "parameter" && attr?.value?.quoted === false
      && attr.start.index === local - 1 && checkpoint.range.start === local + 1
      && checkpoint.element !== undefined) {
      let lowered: unknown;
      try {
        lowered = split_attrs_meta([attr]).attrs[attr.name];
      } catch {
        return undefined;
      }
      if (part_placeholder_placement_issue(checkpoint.element.contentTags.slice(0, -1), { name: attr.name, value: lowered }) !== undefined
        || typeof lowered !== "string") return undefined;
      const suffix = body.slice(local);
      const complete = part_reference_checkpoint(sigil + "{" + suffix, 2)?.complete === true;
      const insertion = complete ? suffix[0] === "}" ? "{hson_editor_probe" : "{" : "{hson_editor_probe}";
      const candidate = body.slice(0, local) + insertion + suffix;
      if (!parses(candidate, true) || !interpolationValid({ offset: cursor, text: insertion })) return undefined;
      return complete ? "{$0" : "{$0}";
    }
    if (!interpolationValid()) return undefined;
    if (sigil === "^") {
      const probe = body.slice(0, local) + "{" + body.slice(local);
      const checkpoint = hson_grammar_checkpoint(probe, local + 1, "document");
      if (checkpoint?.parameter?.structural && checkpoint.element !== undefined
        && part_placeholder_placement_issue(checkpoint.element.contentTags) === undefined
        && checkpoint.element.attributes.every(attr => attr.name === "part:optional" || attr.name.startsWith("^{"))) {
        return checkpoint.parameter.complete ? "{$0" : "{$0}";
      }
    }
    if (!parses(body, true)) return undefined;
    // Production ranges and attribute lowering own the payload. Part semantics
    // exclude structured attributes, event handlers and script/style content.
    type Payload = StructuralRange & Readonly<{ quoted: boolean }>;
    let payload: Payload | undefined;
    const values = new WeakMap<Tokens, StructuralRange>();
    const attributes = new Map<number, Payload>();
    try {
      const tokens = tokenize_authored_document_library(body, {
        recordToken(token, found) { if (found.roles.value !== undefined) values.set(token, found.roles.value); },
        recordAttribute(attr, found) {
          if (attr.value !== undefined && found.value !== undefined && !/^on/i.test(attr.name)) {
            const value = split_attrs_meta([attr]).attrs[attr.name];
            if (typeof value !== "string" || part_placeholder_placement_issue([], { name: attr.name, value }) !== undefined) return;
            const quoted = attr.value.quoted === true;
            attributes.set(attr.start.index, { start: found.value.start + (quoted ? 1 : 0), end: found.value.end - (quoted ? 1 : 0), quoted });
          }
        },
      });
      const parents: string[] = [];
      for (const token of tokens) {
        if (token.kind === "OPEN") {
          if (!parents.some(tag => tag === "script" || tag === "style")) {
            for (const attr of token.rawAttrs) {
              const range = attributes.get(attr.start.index);
              if (range !== undefined && local > range.start && local <= range.end) payload = range;
            }
          }
          parents.push(token.tag.toLowerCase());
        } else if (token.kind === "CLOSE") parents.pop();
        else if (token.kind === "TEXT" && token.quoted && parents.length > 0
          && !parents.some(tag => tag === "script" || tag === "style")) {
          const range = values.get(token);
          if (range !== undefined && local > range.start + 1 && local < range.end) payload = { start: range.start + 1, end: range.end - 1, quoted: true };
        }
      }
    } catch { return undefined; }
    if (payload === undefined) return undefined;
    try {
      const suffix = body.slice(local, payload.end);
      const reference = payload.quoted ? decode_hson_content_string(sigil + "{" + suffix) : sigil + "{" + suffix;
      const existingClose = part_reference_checkpoint(reference, 2)?.complete === true;
      const probe = existingClose ? suffix[0] === "}" ? "{hson_editor_probe" : "{" : "{hson_editor_probe}";
      const raw = body.slice(payload.start, local) + probe + suffix;
      const value = payload.quoted ? decode_hson_content_string(raw) : raw;
      if (part_placeholder_matches(value) === undefined) return undefined;
      return existingClose ? "{$0" : "{$0}";
    } catch { return undefined; }
  }
  if (!template) return undefined;
  // Let the host compiler identify an already-authored expression and closer.
  // This covers arbitrary JavaScript (including nested braces), not just names.
  if (text.slice(cursor, region.bodyRange.end).includes("}")) {
    const prospective = text.slice(0, cursor) + "{" + text.slice(cursor);
    const found = discover_hson_tagged_templates(evidence.fileName, prospective).interpolated.find(source =>
      source.substitutionRanges.some(range => range.start === cursor - 1));
    if (found !== undefined && templateInterpolationRole(prospective, {
      ...region, bodyRange: found.bodyRange, protectedRanges: found.substitutionRanges,
    }, cursor - 1)) return "{$0";
  }
  // A proposed compiler slot replaces the dollar and an immediate existing
  // closer. Empty expressions need this probe because they are incomplete JS.
  const existingClose = text[cursor] === "}";
  const proposed = { start: cursor - 1, end: cursor + (existingClose ? 1 : 0) };
  const protectedRanges = [...region.protectedRanges, proposed].sort((a, b) => a.start - b.start);
  return templateInterpolationRole(text, { ...region, protectedRanges }, proposed.start)
    ? existingClose ? "{$0" : "{$0}" : undefined;
}

export function query_header_checkpoint(text: string, cursor: number) {
  if (cursor < 0 || cursor > text.length) return undefined;
  const region: StructuralRegion = {
    kind: "template", authoringKind: "query", bodyRange: { start: 0, end: text.length },
    protectedRanges: [], baseIndentation: "", bodyStartsAtLineStart: true,
  };
  const layout = editingLayout(text, region);
  if (!lexicalPosition(text, region, layout, cursor)) return undefined;
  const frames = openFrames(layout, cursor);
  const frame = frames.at(-1);
  if (frame?.opener !== "<") return undefined;
  const name = frames.length === 1 ? QUERY_DECLARATION
    : frames.length === 2 && frames[0]?.tag === QUERY_DECLARATION ? "pick" : undefined;
  if (name === undefined) return undefined;
  const start = Math.min(cursor, afterEditingTrivia(text, frame.start + 1));
  const prefix = text.slice(start, cursor);
  if (!name.startsWith(prefix)) return undefined;
  const suffix = /^[A-Za-z0-9:._-]*/.exec(text.slice(cursor))![0];
  return { name, range: { start, end: cursor + suffix.length } };
}

function openFrames(layout: EditingLayout, offset: number): EditingFrame[] {
  return layout.frames.filter(frame => frame.start < offset && (frame.end === undefined || frame.end >= offset));
}

function usableCloser(evidence: DelimiterEvidence | undefined): boolean {
  return evidence === "reader" || evidence === "physical";
}

function lexicalPosition(text: string, region: StructuralRegion, layout: EditingLayout, offset: number): boolean {
  if (layout.protectedRanges.some(range => offset > range.start && (offset < range.end || range.openEnd && offset === range.end))) return false;
  let left = offset;
  while (left > region.bodyRange.start && text[left - 1] === "\\") left--;
  return (offset - left) % 2 === 0;
}

function angleMode(region: StructuralRegion, frames: readonly EditingFrame[]): ">" | "/>" | undefined {
  if (region.authoredDocument) return "/>";
  if (region.event || region.authoringKind === "data" || region.authoringKind === "schema" || region.authoringKind === "query") return ">";
  for (let index = frames.length - 1; index >= 0; index--) {
    const frame = frames[index];
    if (frame.opener !== "<") continue;
    if (region.mixedOrdinary && (frame.partDefinition || frame.tag?.toLowerCase() === "hson-part")) return "/>";
    if (frame.closer === "/>" || frame.closer === ">") return frame.closer;
    if (frame.attributeSyntax) return "/>";
  }
  return undefined;
}

type StructuralOpening = "<" | "[" | "«";
export type GeneratedDelimiters = Readonly<{ opener: string; closer: string; host?: true; snippetSigil?: "$" | "%" | "^" }>;
export type StructuralInputPlan = Readonly<{
  start: number;
  end: number;
  beforeCursor: string;
  afterCursor: string;
  generated?: GeneratedDelimiters;
}>;

function inputPlan(start: number, beforeCursor: string, afterCursor = "", end = start): StructuralInputPlan {
  return { start, end, beforeCursor, afterCursor };
}

function openingInput(start: number, opener: string, closer = ""): StructuralInputPlan {
  return { ...inputPlan(start, opener, closer), generated: { opener, closer } };
}

function openingPlan(evidence: StructuralDocumentEvidence, region: StructuralRegion, offset: number,
  typed: StructuralOpening): StructuralInputPlan | undefined {
  const { text } = evidence;
  const layout = editingLayout(text, region);
  const frames = openFrames(layout, offset);
  const root = region.parentRegion ?? region;
  const source = editingLayout(text, root);
  const right = text.slice(offset, offset + Math.min(2, region.bodyRange.end - offset));
  const following = afterEditingTrivia(text, offset, region.bodyRange.end);
  const existing = text.startsWith("/>", following) ? "/>" : text[following];
  const owned = source.frames.some(frame => frame.end === following && frame.closer !== undefined)
    || source.pairs.some(pair => pair.close?.start === following && pair.open !== undefined);
  const path = typed !== "<" ? layout.references.find(reference =>
    reference.addressEnd > reference.addressStart && reference.pathStart === offset) : undefined;
  if (path !== undefined && path.pathEvidence !== "provisional"
    && /^(?:[ \t\r\n>}"»\]]|\/?>|$)/.test(right)
    && (existing === "»" || following === region.bodyRange.end || /^[>}"]/.test(existing ?? "") || existing === "/>")) {
    return openingInput(offset, "«", existing === "»" ? "" : "»");
  }
  const atSite = (site: StructuralRange) => site.start <= offset && offset <= site.end;
  const attachment = source.attachmentSites.find(atSite);
  const value = source.valueSites.find(site => !site.occupied && atSite(site));
  const atDataValue = value !== undefined;
  if (value?.arrayOnly && typed === "<") return undefined;
  const inChoiceValue = atDataValue && layout.references.some(reference =>
    reference.alternativeStart !== undefined && offset > reference.alternativeStart + 1 && offset < reference.end);
  if (!inChoiceValue && !lexicalPosition(text, region, layout, offset)) return openingInput(offset, typed);
  const certain = atDataValue || attachment?.kind === "event" || attachment?.kind === "style";
  if (!certain && frames.some(frame => frame.interrupted || frame.recoveredOpen)) return undefined;
  if (typed !== "<") {
    if (attachment !== undefined || !atDataValue) return undefined;
    if (!owned && (existing === "»" || existing === "]" && typed === "[")) {
      return openingInput(offset, existing === "»" ? "«" : "[");
    }
    // An untyped standalone root is also a canonical authoring surface.
    // Fresh empty roots there keep the traditional bracket spelling.
    const neutralRoot = typed === "[" && region.kind === "standalone" && region.authoringKind === undefined
      && !region.event && frames.length === 0 && existing !== "»";
    return neutralRoot ? openingInput(offset, "[", "]") : openingInput(offset, "«", "»");
  }
  if (frames.at(-1)?.role === "attachment" && attachment === undefined && !atDataValue) return undefined;
  const mode = attachment?.kind === "event" || attachment?.kind === "style" || atDataValue && (frames.length > 0 || region.authoringKind === "data") ? ">" : angleMode(region, frames);
  const documentSibling = mode === "/>" && right.startsWith("<");
  if (attachment?.kind === "data" || attachment?.kind === "event-brace" || attachment?.kind === "predicate") return undefined;
  if (right !== "" && !documentSibling && !/^[ \t\r\n>»\],}]/.test(right) && !right.startsWith("/>")) {
    return right === "/" ? openingInput(offset, typed) : undefined;
  }
  if (!certain && !documentSibling && following < region.bodyRange.end && !"»],}>".includes(existing ?? "") && existing !== "/>") return undefined;
  if (region.event && frames.length === 0 && attachment?.kind !== "event") return undefined;
  if (!owned && (existing === ">" || existing === "/>") && (mode === undefined || existing === mode)) {
    return openingInput(offset, "<");
  }
  const close = mode ?? (region.kind === "standalone" ? ">" : undefined);
  return close === undefined ? undefined : openingInput(offset, "<", close);
}

/** Compatibility helpers retain their pair-only result for existing callers. */
export function structural_closer_for_less_than(fileName: string, languageId: StructuralLanguage,
  textAfterLessThan: string, cursorAfterLessThan: number): ">" | "/>" | undefined {
  const offset = cursorAfterLessThan - 1;
  if (textAfterLessThan[offset] !== "<") return undefined;
  const text = textAfterLessThan.slice(0, offset) + textAfterLessThan.slice(cursorAfterLessThan);
  const evidence = structural_editing_evidence(fileName, languageId, text);
  const region = structural_region_at_evidence(evidence, offset);
  const closer = region === undefined ? undefined : openingPlan(evidence, region, offset, "<")?.afterCursor;
  return closer === ">" || closer === "/>" ? closer : undefined;
}

export function structural_array_pair_for_bracket(fileName: string, languageId: StructuralLanguage,
  text: string, cursor: number): boolean {
  const evidence = structural_editing_evidence(fileName, languageId, text);
  const region = structural_region_at_evidence(evidence, cursor);
  return region !== undefined && openingPlan(evidence, region, cursor, "[")?.afterCursor === "»";
}

function isQuery(source: string): boolean {
  const head = recognize_hson_declaration(source);
  return head.kind === "recognized" && head.domain === QUERY_DECLARATION;
}

/** Nested editor regions borrow the root's layout, including header and host anchors. */
export function editingStructuralLayout(text: string, region: StructuralRegion) {
  const root = region.parentRegion ?? region;
  return structuralLayout(text, root.baseIndentation, editingLayout(text, root));
}

export function structural_formatting_edits(
  fileName: string,
  languageId: StructuralLanguage,
  text: string,
  options: StructuralIndentation,
  requestedRange?: StructuralRange,
  authoringMode?: StructuralAuthoringMode,
  revision?: SourceRevision,
): readonly StructuralEdit[] {
  const edits: StructuralEdit[] = [];
  if (requestedRange !== undefined && requestedRange.start >= requestedRange.end) return [];
  const regions = discoverStructuralRegions(fileName, languageId, text, authoringMode, "formatting", revision);
  const eventSubstitutions = regions.filter(region => region.event).flatMap(region => region.protectedRanges);
  for (const region of regions) {
    // The Event formatter can also indent the line containing its closing backtick.
    const regionEnd = region.bodyRange.end + (region.event === undefined ? 0 : 1);
    if (requestedRange !== undefined && (regionEnd <= requestedRange.start || region.bodyRange.start >= requestedRange.end)) continue;
    if (eventSubstitutions.some(hole => region.bodyRange.start > hole.start && region.bodyRange.start < hole.end)) continue;
    const source = editingLayout(text, region);
    const layout = editingStructuralLayout(text, region);
    edits.push(...formatStructuralRegion(text, region, source, layout, options, requestedRange));
  }
  return Object.freeze(edits.sort((left, right) => left.start - right.start || left.end - right.end));
}

export function structural_newline_plan(
  fileName: string,
  languageId: StructuralHostLanguage,
  text: string,
  offset: number,
  options: StructuralIndentation,
  newline: string,
): StructuralNewlinePlan | undefined {
  return structural_newline_plan_from_evidence(
    structural_editing_evidence(fileName, languageId, text),
    offset,
    options,
    newline,
  );
}

export function structural_newline_plan_from_evidence(
  evidence: StructuralDocumentEvidence,
  offset: number,
  options: StructuralIndentation,
  newline: string,
): StructuralNewlinePlan | undefined {
  const region = structural_region_at_evidence(evidence, offset);
  if (region === undefined) return undefined;
  const { text } = evidence;
  if (!lexicalPosition(text, region, editingLayout(text, region), offset)) return undefined;
  const layout = editingStructuralLayout(text, region);
  const group = layout.closerGroup(offset);
  const opener = group?.members.find(member => member.source.end === offset)?.source.start;
  const split = group?.authoredCloser && opener !== undefined
    && lineStart(text, opener) === lineStart(text, offset);
  const inner = layout.enclosing(offset) === undefined && region.event !== undefined
    ? region.event.hostIndentation : layout.indentation(layout.position(offset).level, options);
  return {
    beforeCursor: newline + inner,
    afterCursor: split ? newline + layout.indentation(group.returnTo, options) : "",
  };
}

export function structural_generated_pair_at(evidence: StructuralDocumentEvidence, offset: number,
  { opener, closer, snippetSigil }: GeneratedDelimiters): boolean {
  const region = structural_region_at_evidence(evidence, offset);
  if (region === undefined) return false;
  const start = offset - opener.length;
  const {text} = evidence;
  if (!text.startsWith(opener, start) || !text.startsWith(closer, offset)) return false;
  if ((snippetSigil === "%" || snippetSigil === "^") && structural_generated_reference_at(evidence, start, snippetSigil)) return true;
  const layout = editingLayout(text, region.parentRegion ?? region);
  return layout.frames.some(frame => frame.start === start && frame.end === offset && frame.closer === closer
      && frame.authoredCloser)
    || layout.pairs.some(pair => (pair.role === "array" || pair.role === "angle") && pair.evidence === "reader"
      && pair.open?.start === start && pair.close?.start === offset)
    || opener === '"' && closer === '"' && layout.quotes.some(quote => quote.start === start && quote.closed && quote.end === offset + 1)
    || opener === "«" && closer === "»" && layout.references.some(reference => reference.pathStart === offset - 1 && reference.pathClose === offset)
    || opener === "{" && closer === "}" && layout.references.some(reference => reference.start === offset - 2 && reference.closingStart === offset);
}

export function structural_input_plan(evidence: StructuralDocumentEvidence, offset: number, typed: string,
  options: StructuralIndentation): StructuralInputPlan | undefined {
  const { text } = evidence;
  const region = structural_region_at_evidence(evidence, offset);
  if (typed === "`" && evidence.languageId !== "hson" && evidence.languageId !== "markdown") {
    if (region !== undefined) {
      if (region.closedTemplate && offset === region.bodyRange.end) return inputPlan(offset, "`", "", offset + 1);
      return undefined;
    }
    const existing = evidence.regions.find(candidate => candidate.bodyRange.start === offset + 1);
    const scaffold = (candidate: StructuralRegion | undefined) => candidate?.authoringKind === "data" ? ">"
      : candidate?.authoringKind === "document" ? "/>" : undefined;
    if (existing !== undefined) {
      const close = scaffold(existing);
      if (close === undefined) return undefined;
      const body = text.slice(existing.bodyRange.start, existing.bodyRange.end);
      // An isolated backtick before the host statement terminator can be reused.
      // Recovered text containing an authored body stays inside its template.
      const trailingSemicolon = !existing.closedTemplate && /^;[ \t\r\n]*$/.test(body);
      if (body !== "" && !trailingSemicolon) return inputPlan(offset, "`", "", offset + 1);
      if (existing.closedTemplate) {
        return { ...inputPlan(offset, "`<", close, offset + 1), generated: { opener: "<", closer: close } };
      }
    }
    const reusedBacktick = text[offset] === "`";
    const probe = text.slice(0, offset) + (reusedBacktick ? "`" : "``") + text.slice(offset);
    const prospective = structural_editing_evidence(evidence.fileName, evidence.languageId, probe);
    const close = scaffold(prospective.regions.find(candidate =>
      candidate.closedTemplate && candidate.bodyRange.start === offset + 1 && candidate.bodyRange.end === offset + 1));
    return close === undefined ? undefined : {
      ...inputPlan(offset, "`<", close + (reusedBacktick ? "" : "`")),
      generated: { opener: "<", closer: close },
    };
  }
  if (region === undefined || (region.parentRegion ?? region).protectedRanges.some(range => range.start === offset)) return undefined;
  if (typed === "<" || typed === "[" || typed === "«") return openingPlan(evidence, region, offset, typed);
  if (typed !== '"' && typed !== "(" && typed !== "{" && typed !== "/" && typed !== ">" && typed !== "]" && typed !== "»" && typed !== "}" && typed !== ")") return undefined;
  const layout = editingLayout(text, region);
  const root = region.parentRegion ?? region;
  const source = editingLayout(text, root);
  if (typed === '"') {
    if (source.quotes.some(quote => quote.closed && quote.end === offset + 1 && text[offset] === '"')
      && !region.protectedRanges.some(range => range.start <= offset && offset < range.end)) {
      return inputPlan(offset, '"', "", offset + 1);
    }
    if (source.valueSites.some(site => !site.occupied && !site.arrayOnly && site.start <= offset && offset <= site.end)) {
      return openingInput(offset, '"', '"');
    }
    return undefined;
  }
  if (typed === "(") {
    if (!lexicalPosition(text, region, layout, offset)) return undefined;
    if (!source.applications.some(({origin, source: application}) => application.name !== undefined
      && origin + application.name.end === offset && application.argumentsOpen === undefined)) return undefined;
    const right = afterEditingTrivia(text, offset, root.bodyRange.end);
    if (right !== root.bodyRange.end && !")}>".includes(text[right])) return undefined;
    return openingInput(offset, "(", text[right] === ")" && !source.frames.some(frame => frame.end === right && frame.closer === ")") ? "" : ")");
  }
  if ((typed === "]" || typed === "»") && text[offset] === "»") {
    const reference = layout.references.find(candidate => candidate.pathClose === offset);
    if (reference !== undefined) return usableCloser(reference.pathEvidence) ? inputPlan(offset, "»", "", offset + 1) : undefined;
    if (source.pairs.some(pair => pair.role === "array" && pair.evidence === "reader" && pair.close?.start === offset
      && !source.frames.some(frame => frame.start === pair.open?.start))) {
      return inputPlan(offset, "»", "", offset + 1);
    }
  }
  if (typed === "{" && layout.maintainedSigils.has(offset - 1) && text[offset] !== "{") {
    return openingInput(offset, "{", text[offset] === "}" ? "" : "}");
  }
  if ((typed === "]" || typed === ">") && text[offset] === typed
    && source.pairs.some(pair => pair.evidence === "reader" && pair.close?.start === offset
      && !source.frames.some(frame => frame.start === pair.open?.start))) {
    return inputPlan(offset, typed, "", offset + 1);
  }
  if (typed === "}" && text[offset] === "}") {
    const reference = layout.references.find(candidate => candidate.closingStart === offset);
    if (reference !== undefined) return usableCloser(reference.closeEvidence) ? inputPlan(offset, "}", "", offset + 1) : undefined;
  }
  if ((offset >= region.bodyRange.end && typed === "/") || !lexicalPosition(text, region, layout, offset)) return undefined;
  if (typed === "{") {
    const attachment = source.attachmentSites.some(site => (site.kind === "event-brace" || site.kind === "data")
      && site.start <= offset && offset <= site.end);
    const queryPredicate = source.attachmentSites.some(site => site.kind === "predicate"
      && site.start <= offset && offset <= site.end);
    const dataOperand = layout.eventDataSites.some(site => site.qualifier === "data" && site.occupancy === "empty"
      && site.start <= offset && offset <= site.end);
    if ((!queryPredicate && !dataOperand && !attachment) || offset < region.bodyRange.end
      && !/[ \t\r\n}>]/.test(text[offset]) && !(attachment && text.startsWith("/>", offset))) return undefined;
    if (text[offset] === "}" && source.pairs.some(pair => pair.close?.start === offset)) {
      return dataOperand ? undefined : openingInput(offset, "{", "}");
    }
    return openingInput(offset, "{", text[offset] === "}" ? "" : "}");
  }
  const closerStart = typed === ">" && text[offset - 1] === "/" ? offset - 1 : offset;
  const policy = editingStructuralLayout(text, region);
  const group = policy.closerGroup(closerStart);
  const member = group?.members.find(frame => frame.source.end === closerStart);
  const effective = typed === "]" && text[offset] === "»" ? "»" : typed;
  const sameToken = text[offset] === effective && offset < (region.parentRegion ?? region).bodyRange.end;
  const existing = sameToken && member?.authoredCloser
    && (member.source.closer === effective || member.source.closer === "/>" && (typed === "/" || closerStart < offset));
  const overtype = existing ? inputPlan(offset, effective, "", offset + 1) : undefined;
  if (sameToken && !existing || typed === "/" && !existing) return undefined;
  if (existing) {
    const groupStart = group?.authoredCloser ? group.range.start : closerStart;
    const start = lineStart(text, groupStart);
    if (!group?.authoredCloser || start < root.bodyRange.start || !/^[ \t]*$/.test(text.slice(start, groupStart))) return overtype;
    return inputPlan(start, policy.indentation(group.returnTo, options) + text.slice(groupStart, offset) + effective, "", offset + 1);
  }

  const next = policy.enclosing(closerStart);
  if (next === undefined || next.source.closer !== undefined || next.confidence === "unknown" || next.confidence === "provisional") return undefined;
  const actual = typed === "]" && next.source.opener === "«" ? "»" : typed;
  const opener = actual === "]" ? "[" : actual === "»" ? "«" : actual === "}" ? "{" : actual === ")" ? "(" : "<";
  if (next.source.opener !== opener) return undefined;
  if (actual === ">" && closerStart === offset && source.elementHeaders.has(next.source.start)
    && angleMode(root, [next.source]) === "/>") return undefined;
  const extension = policy.extendingCloserGroup(closerStart, next);
  const start = lineStart(text, extension?.range.start ?? closerStart);
  const first = extension?.range.start ?? closerStart;
  if (start < root.bodyRange.start || !/^[ \t]*$/.test(text.slice(start, first))) {
    return actual !== typed ? inputPlan(offset, actual) : undefined;
  }
  const prefix = extension === undefined ? "" : text.slice(first, extension.range.end);
  const joinsFollowing = group?.authoredCloser && group.range.start === closerStart
    && group.members[0]?.source.start === next.source.parent;
  const returnTo = joinsFollowing ? group.returnTo : next.returnTo;
  return inputPlan(start, policy.indentation(returnTo, options) + prefix + text.slice(closerStart, offset) + actual, "", offset);
}
