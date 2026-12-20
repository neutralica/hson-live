import { OBJ_TAG } from "../../../src/core/constants.js";
import { AUTHORED_EVENT_TAG } from "../../../src/core/authored-event-names.js";
import { decode_hson_content_string } from "../../../src/core/hson-content-string.js";
import { is_hson_bare_name_char } from "../../../src/core/hson-name.js";
import { maintained_path_start, maintained_reference_address, scan_maintained_reference, scan_maintained_reference_head } from "../../../src/internal/maintained-reference.js";
import { inline_part_event_regions, tokenize_maintained_choice, type AuthoredFallbackReference } from "../../../src/api/transform/parsers/tokenize-hson.js";
import { observe_authored_query, parse_authored_query } from "../../../src/internal/authored-queries.js";
import { parse_named_document_event } from "../../../src/internal/authored-events.js";
import { QUERY_DECLARATION, recognize_hson_declaration } from "../../../src/internal/hson-declarative.js";
import { is_part_maintained_operand, is_part_maintained_attribute, is_part_receiving_attribute, part_argument_name, part_placeholder_matches, part_reference_checkpoint, part_placeholder_placement_issue, scan_part_reference } from "../../../src/internal/part-placeholder.js";
import { parse_hson } from "../../../src/api/transform/parsers/parse-hson.js";
import { serialize_hson } from "../../../src/api/transform/serializers/serialize-hson.js";
import { detach_hson_root_value } from "../../../src/api/transform/utils/node-utils/detach-hson-root-value.js";
import { split_attrs_meta } from "../../../src/api/transform/utils/hson-utils/split-attrs-meta.js";
import { tokenize_hson, tokenize_authored_document_library, hson_grammar_checkpoint, hson_interpolation_roles, hson_lexical_cursor, type ExecutableApplicationTokens, type HsonEditorMode, type HsonTemplateSlot } from "../../../src/api/transform/parsers/tokenize-hson.js";
import { parse_authored_document_library } from "../../../src/api/livemap/livemap.document.quad-authoring.js";
import type { Tokens } from "../../../src/api/transform/token.types.js";
import { create_hson_source_program, discover_hson_tagged_templates, type HsonAuthoringKind } from "../../../src/internal/embedded-hson/discover-hson-tagged-templates.js";
import { compile_hson_schema_tagged_source } from "../../../src/internal/embedded-hson/hson-tagged-source-admission.js";
import { executableDataApplications, executableDataSources, executablePartApplications } from "./executable-data-source.js";
import { markdown_hson_fence_regions } from "./markdown-fence-marker.js";
import type { StandaloneAuthoringMode } from './authoring-mode.js';
import { cachedRawRegions } from './raw-regions.js';
type StructuralAuthoringMode = StandaloneAuthoringMode | 'mixed';

export type StructuralHostLanguage = "typescript" | "typescriptreact" | "markdown";
export type StructuralLanguage = StructuralHostLanguage | "hson" | "javascript" | "javascriptreact";
export type StructuralRange = Readonly<{ start: number; end: number }>;
export type StructuralRegion = Readonly<{
  kind: "template" | "markdown-fence" | "standalone";
  bodyRange: StructuralRange;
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
  executablePart?: readonly ExecutableApplicationTokens[];
}>;
export type StructuralDocumentEvidence = Readonly<{
  fileName: string;
  languageId: StructuralLanguage;
  text: string;
  regions: readonly StructuralRegion[];
}>;
export type StructuralEdit = Readonly<{ start: number; end: number; text: string }>;
export type StructuralIndentation = Readonly<{ insertSpaces: boolean; tabSize: number }>;
export type StructuralNewlinePlan = Readonly<{ beforeCursor: string; afterCursor: string }>;

type StructuralPair = Readonly<{
  open: number;
  close: number;
  openLine: number;
  closeLine: number;
  kind: "object" | "other";
  firstMember?: number;
}>;

type StructuralStackEntry = {
  token: Tokens;
  index: number;
  firstMember?: number;
};

function lineStart(text: string, offset: number): number {
  return offset === 0 ? 0 : text.lastIndexOf("\n", offset - 1) + 1;
}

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

function discoverStructuralRegions(
  fileName: string,
  languageId: StructuralLanguage,
  text: string,
  authoringMode?: StructuralAuthoringMode,
  purpose: "complete" | "editing" | "formatting" = "complete",
): readonly StructuralRegion[] {
  if (languageId === "hson" && authoringMode === "mixed") {
    const regions: StructuralRegion[] = [];
    let previous = 0;
    const push = (start: number, end: number, kind?: StructuralRegion["authoringKind"] | "event", mixedOrdinary?: true) => {
      const bodyRange = { start, end };
      const indentation = leadingWhitespaceAt(text, start);
      regions.push({ kind: "standalone", bodyRange, protectedRanges: [], baseIndentation: indentation, mixedScratchpad: true, mixedOrdinary,
        bodyStartsAtLineStart: start === lineStart(text, start),
        ...(kind === "event" ? { event: { rootStart: eventRootStart(text, bodyRange), hostIndentation: indentation } }
          : kind ? { authoringKind: kind, authoredDocument: kind === "document" } : {}) });
    };
    const editing = purpose === "editing";
    const formatting = purpose === "formatting";
    for (const region of cachedRawRegions(text, editing || formatting)) {
      if (formatting) {
        if (!region.closed || region.kind === "common") continue;
        if (region.kind === "event") {
          try { parse_named_document_event(text.slice(region.start, region.end)); }
          catch { continue; }
        }
      } else if (previous < region.start) push(previous, region.start);
      push(region.start, region.end, region.kind === "part" ? "document" : region.kind === "common" ? undefined : region.kind,
        editing && region.kind === "common" && text[region.start] === "<" ? true : undefined);
      previous = region.end;
    }
    if (!formatting && (!regions.length || previous < text.length)) push(previous, text.length);
    return regions;
  }
  if (languageId === "hson") return Object.freeze([Object.freeze({
    kind: "standalone",
    ...(authoringMode === 'document' || authoringMode === 'data'
      ? {authoredDocument: authoringMode === 'document', authoringKind: authoringMode}
      : purpose === "formatting" && isQuery(text) ? { authoringKind: "query" as const } : {}),
    bodyRange: Object.freeze({ start: 0, end: text.length }),
    protectedRanges: Object.freeze([]),
    baseIndentation: "",
    bodyStartsAtLineStart: true,
  })]);
  if (languageId === "markdown") return markdown_hson_fence_regions(text).map(region => Object.freeze({
    kind: "markdown-fence" as const,
    bodyRange: region.bodyRange,
    protectedRanges: Object.freeze([]),
    baseIndentation: region.indentation,
    ...(purpose === "formatting" && isQuery(text.slice(region.bodyRange.start, region.bodyRange.end))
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
    const partApplications = source.authoringKind === "part" && (source.substitutionRanges?.length ?? 0) !== 0
      ? [] : source.authoringKind === "part" ? executablePartApplications(text.slice(bodyRange.start, bodyRange.end)) : [];
    const authoringKind = source.authoringKind === "part" ? "document" : source.authoringKind;
    const hostStart = authoringKind === "event" ? source.tagRange.start : source.templateRange.start;
    const hostIndentation = /^[ \t]*/.exec(text.slice(lineStart(text, hostStart)))?.[0] ?? "";
    const closingLine = lineStart(text, bodyRange.end);
    const closingIndentation = text.slice(closingLine, bodyRange.end);
    const baseIndentation = closed && closingLine >= bodyRange.start && /^[ \t]*$/.test(closingIndentation)
      ? closingIndentation : hostIndentation;
    const rootStart = authoringKind === "event" ? eventRootStart(text, bodyRange) : undefined;
    const rootIndentation = rootStart !== undefined && lineStart(text, rootStart) >= bodyRange.start
      ? leadingWhitespaceAt(text, rootStart) : hostIndentation;
    regions.push(Object.freeze({
      kind: "template",
      authoredDocument: authoringKind === "document",
      ...(authoringKind === "event" ? { event: Object.freeze({ rootStart, hostIndentation }) } : { authoringKind }),
      ...(closed === undefined ? {} : { closedTemplate: closed, openSubstitution }),
      bodyRange,
      ...(partApplications.length === 0 ? {} : {executablePart: partApplications}),
      protectedRanges: Object.freeze(source.substitutionRanges ?? []),
      baseIndentation: authoringKind === "event" ? rootIndentation
        : editing ? baseIndentation : leadingWhitespaceAt(text, bodyRange.end),
      bodyStartsAtLineStart: bodyRange.start === lineStart(text, bodyRange.start),
    }));
    if (editing && (source.authoringKind === "part" || source.authoringKind === "document") && !source.substitutionRanges?.length) {
      for (const event of inline_part_event_regions(text.slice(bodyRange.start, bodyRange.end))) {
        const range = {start: bodyRange.start + event.start, end: bodyRange.start + event.end};
        const rootStart = eventRootStart(text, range);
        const indentation = rootStart === undefined ? hostIndentation : leadingWhitespaceAt(text, rootStart);
        regions.push(Object.freeze({kind: "template", bodyRange: range, protectedRanges: Object.freeze([]),
          event: Object.freeze({rootStart, hostIndentation: indentation}),
          baseIndentation: indentation, bodyStartsAtLineStart: range.start === lineStart(text, range.start)}));
      }
    }
  };
  const program = /\.(?:[cm]?ts|tsx)$/i.test(fileName) && text.includes("hsonLiveMap") && text.includes("?{") && text.includes("local:")
    ? create_hson_source_program(fileName, text) : undefined;
  if (program !== undefined) {
    for (const { start, end, applications } of executableDataSources(program, fileName)) {
      if (applications.length === 0) continue;
      const baseIndentation = /^[ \t]*/.exec(text.slice(lineStart(text, start)))![0];
      regions.push({ kind: "template", bodyRange: { start, end }, protectedRanges: [],
        baseIndentation, bodyStartsAtLineStart: false, authoringKind: "data", closedTemplate: true, executableData: applications });
    }
  }
  const discovery = discover_hson_tagged_templates(fileName, text, program, undefined, undefined,
    editing ? addTemplate : purpose === "formatting" && (languageId === "typescript" || languageId === "typescriptreact")
      ? (source, closed) => { if (source.authoringKind === "event" && closed) addTemplate(source, closed); }
      : undefined);
  if (!editing) {
    for (const source of [...discovery.sources, ...discovery.interpolated]) {
      if (source.authoringKind !== "event") addTemplate(source);
    }
  }
  return Object.freeze(regions.sort((left, right) => left.bodyRange.start - right.bodyRange.start));
}

export function structural_document_evidence(
  fileName: string,
  languageId: StructuralLanguage,
  text: string,
  authoringMode?: StructuralAuthoringMode,
): StructuralDocumentEvidence {
  return Object.freeze({
    fileName,
    languageId,
    text,
    regions: discoverStructuralRegions(fileName, languageId, text, authoringMode),
  });
}

/** Editing regions carry lexical recovery only. */
export function structural_editing_evidence(
  fileName: string,
  languageId: StructuralLanguage,
  text: string,
  authoringMode?: StructuralAuthoringMode,
): StructuralDocumentEvidence {
  return { fileName, languageId, text, regions: discoverStructuralRegions(fileName, languageId, text, authoringMode, "editing") };
}

type StructuralEvidenceAnalyzer = (
  fileName: string,
  languageId: StructuralLanguage,
  text: string,
  authoringMode?: StructuralAuthoringMode,
) => StructuralDocumentEvidence;

/** Small LRU for open-document binding evidence; versions are the invalidation authority. */
export class StructuralDocumentEvidenceCache {
  private readonly entries = new Map<string, Readonly<{ version: number; evidence: StructuralDocumentEvidence }>>();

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
    if (cached !== undefined && cached.version === version) {
      this.entries.delete(key);
      this.entries.set(key, cached);
      return cached.evidence;
    }
    const evidence = this.analyze(fileName, languageId, text, authoringMode);
    this.entries.delete(key);
    this.entries.set(key, Object.freeze({ version, evidence }));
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
  return structural_document_evidence(fileName, languageId, text, authoringMode).regions;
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
  let cursor = 0;
  let quoted = false;
  let comment = false;
  for (const range of region.protectedRanges) {
    const start = range.start - region.bodyRange.start;
    const end = range.end - region.bodyRange.start;
    for (; cursor < start; cursor += 1) {
      const character = body[cursor];
      if (comment) {
        if (character === "\n" || character === "\r") comment = false;
      } else if (quoted) {
        if (character === "\\") cursor += 1;
        else if (character === '"') quoted = false;
      } else if (character === '"') quoted = true;
      else if (character === "/" && body[cursor + 1] === "/") { comment = true; cursor += 1; }
    }
    const original = body.slice(start, end);
    if (original.length < 3) return undefined;
    // Expression bytes are opaque, including physical newlines and surrogate
    // pairs. Fixed UTF-16 width keeps every later source offset unchanged. Only
    // this parser probe is masked; edits retain the original protected bytes.
    const replacement = (quoted ? "x" : '"x"').padEnd(original.length, " ");
    body = body.slice(0, start) + replacement + body.slice(end);
    cursor = end;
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
    if (checkpoint?.kind !== "attribute-value" || checkpoint.range.start !== local + 1
      || !parses(body.slice(0, local) + '=""' + body.slice(local), true)) return undefined;
    if (checkpoint.element?.tag.toLowerCase() === "hson-part" && (checkpoint.attribute === "at" || checkpoint.attribute === "lib")) return undefined;
    return '="$0"';
  }
  const sigil = text[cursor - 1];
  if (sigil !== "$" && sigil !== "%" && sigil !== "^") return undefined;
  let escapeStart = cursor - 2;
  while (escapeStart >= region.bodyRange.start && text[escapeStart] === "\\") escapeStart--;
  if ((cursor - 2 - escapeStart) % 2 !== 0) return undefined;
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

type EditingCloser = ">" | "/>" | "]" | "»" | "}";
type EditingFrame = { start: number; opener: "<" | "[" | "«" | "{"; end?: number; closer?: EditingCloser;
  attributeSyntax?: true; tag?: string; partDefinition?: true };
type EditingReference = Readonly<{
  start: number; end: number; addressStart: number; addressEnd: number; pathStart: number;
  pathOpenEnd?: number; pathClose?: number; pathCloseEnd?: number; closingStart?: number; alternativeStart?: number;
}>;
type EditingLayout = Readonly<{ frames: readonly EditingFrame[]; protectedRanges: readonly StructuralRange[];
  references: readonly EditingReference[]; maintainedSigils: ReadonlySet<number> }>;

const editingLayouts = new WeakMap<StructuralRegion, EditingLayout>();

function eventDataOperandQualifier(text: string, region: StructuralRegion, offset: number): string | undefined {
  if (region.event) return /:(data|arr|bool)[ \t\r\n]*=[ \t\r\n]*$/.exec(text.slice(region.bodyRange.start, offset))?.[1];
}

/** The editor can recognize a path opener or closer before its keys are valid. */
function editingReference(text: string, start: number, limit: number): EditingReference {
  limit = Math.min(limit, start + 8192);
  const address = maintained_reference_address(text, start, limit);
  const addressEnd = address?.end ?? start + 2;
  const pathStart = maintained_path_start(text, addressEnd, limit);
  const reference = scan_maintained_reference(text, start, limit);
  if (reference !== undefined) {
    const addressStart = maintained_path_start(text, start + 2, addressEnd);
    let pathCloseEnd = reference.end - 1;
    while (pathCloseEnd > pathStart && /[ \t\r\n]/.test(text[pathCloseEnd - 1]!)) pathCloseEnd--;
    return { start, end: reference.end, addressStart, addressEnd, pathStart,
      ...(text[pathStart] === "«" ? { pathOpenEnd: pathStart + 1, pathClose: pathCloseEnd - 1, pathCloseEnd } : {}),
      closingStart: reference.end - 1 };
  }
  const opener = text[pathStart];
  let end = addressEnd, pathClose: number | undefined;
  if (opener === "«" || opener === "[") {
    const closer = opener === "«" ? "»" : "]";
    let quoted = false;
    end = pathStart + 1;
    while (end < limit) {
      const char = text[end]!;
      if (quoted && char === "\\") { end = Math.min(end + 2, limit); continue; }
      if (char === '"') quoted = !quoted;
      if (!quoted && char === closer) { pathClose = end++; break; }
      if (!quoted && /[<>{}\r\n]/.test(char)) break;
      end++;
    }
  }
  const closingStart = text[end] === "}" && end < limit ? end++ : undefined;
  return { start, end, addressStart: start + 2, addressEnd, pathStart,
    ...(closingStart === undefined ? {} : { closingStart }),
    ...(opener !== "«" ? {} : { pathOpenEnd: pathStart + 1 }),
    ...(pathClose === undefined ? {} : { pathClose }),
    ...(opener !== "«" || pathClose === undefined ? {} : { pathCloseEnd: pathClose + 1 }) };
}

/** Use the source reader for complete alternatives, including quoted literal Data. */
function editingReferences(text: string, start: number, limit: number): readonly EditingReference[] {
  const direct = editingReference(text, start, limit);
  if (direct.closingStart !== undefined) return [direct];
  const head = scan_maintained_reference_head(text, start, limit);
  if (head === undefined || !text.startsWith("OR", head.end)) return [direct];
  const choice = (() => {
    try { return tokenize_maintained_choice(text, start); } catch { return undefined; }
  })();
  if (choice === undefined || choice.end > limit) return [direct];
  const references: EditingReference[] = [];
  for (let branch: AuthoredFallbackReference | undefined = choice; branch !== undefined;) {
    const token = editingReference(text, branch.start, limit);
    const header = scan_maintained_reference_head(text, branch.start, limit);
    references.push({...token, end: branch.end, closingStart: branch.end - 1,
      ...(branch.alternative === undefined || header === undefined ? {} : {alternativeStart: header.end})});
    branch = branch.alternative === undefined || "tokens" in branch.alternative ? undefined : branch.alternative;
  }
  return references;
}

const editingTag = /[A-Za-z_:][A-Za-z0-9:._-]*/y;
const editingTrivia = /(?:[ \t\r\n]|\/\/[^\r\n]*)*/y;

function afterEditingTrivia(text: string, start: number): number {
  editingTrivia.lastIndex = start;
  editingTrivia.exec(text);
  return editingTrivia.lastIndex;
}

function precedingAttribute(text: string, lower: number, offset: number, comments: ReadonlyMap<number, number>): string | undefined {
  const beforeTrivia = (end: number) => {
    while (end > lower) {
      const comment = comments.get(end);
      if (comment !== undefined) end = comment;
      else if (/[ \t\r\n]/.test(text[end - 1]!)) end--;
      else break;
    }
    return end;
  };
  let cursor = beforeTrivia(offset);
  if (text[--cursor] !== "=") return undefined;
  cursor = beforeTrivia(cursor);
  const end = cursor;
  while (cursor > lower && is_hson_bare_name_char(text[cursor - 1]!)) cursor--;
  return cursor < end ? text.slice(cursor, end) : undefined;
}

function documentReferencePosition(text: string, offset: number, frames: readonly EditingFrame[],
  comments: ReadonlyMap<number, number>, quoted: boolean): boolean {
  const parent = frames.at(-1);
  if (parent?.opener !== "<") return false;
  const tag = parent.tag;
  if (tag === undefined) return false;
  const name = precedingAttribute(text, parent.start + 1, offset, comments);
  if (!quoted) return name !== undefined && (is_part_maintained_operand(tag, name)
    || frames[0]?.partDefinition === true && is_part_maintained_attribute(tag, name));
  const contentTags = frames.slice(0, name === undefined ? frames.length : -1).flatMap(frame => frame.tag === undefined ? [] : [frame.tag]);
  const part = frames[0]?.partDefinition === true;
  if (name === undefined) return part && part_placeholder_placement_issue(contentTags) === undefined;
  const argument = tag.toLowerCase() === "hson-part" ? part_argument_name(name) : undefined;
  return (part || argument?.kind === "str") && argument?.kind !== "data" && argument?.kind !== "doc" && argument?.kind !== "num"
    && !is_part_receiving_attribute(tag, name) && part_placeholder_placement_issue(contentTags, { name, value: "" }, tag) === undefined;
}

/** Decode a single literal fragment and keep its authored UTF-16 positions.
 * In particular, an escaped sigil never opens an authored interpolation. */
function quotedEditingReferences(text: string, from: number, to: number, references: EditingReference[], sigils: Set<number>): void {
  const raw = text.slice(from, to);
  if (!raw.includes("?")) return;
  const boundaries = [from];
  let decoded = "";
  for (let at = 0; at < raw.length;) {
    const start = at;
    if (raw[at] === "\\") {
      at += raw[at + 1] === "u" ? 6 : 2;
      try { decoded += JSON.parse('"' + raw.slice(start, at) + '"'); }
      catch { decoded += "\u0000"; }
    } else decoded += raw[at++];
    boundaries.push(from + Math.min(at, raw.length));
  }
  for (let at = decoded.indexOf("?"); at !== -1; at = decoded.indexOf("?", at + 1)) {
    const start = boundaries[at]!;
    if (text[start] !== "?") continue;
    sigils.add(start);
    if (decoded[at + 1] !== "{") continue;
    const decodedReferences = editingReferences(decoded, at, decoded.length);
    for (const reference of decodedReferences) {
      const start = boundaries[reference.start]!;
      if (text[start] !== "?") continue;
      sigils.add(start);
      references.push({ start, end: boundaries[reference.end]!, addressStart: boundaries[reference.addressStart]!,
        addressEnd: boundaries[reference.addressEnd]!, pathStart: boundaries[reference.pathStart]!,
        ...(reference.pathClose === undefined ? {} : { pathClose: boundaries[reference.pathClose]! }),
        ...(reference.pathOpenEnd === undefined ? {} : { pathOpenEnd: boundaries[reference.pathOpenEnd]! }),
        ...(reference.pathCloseEnd === undefined ? {} : { pathCloseEnd: boundaries[reference.pathCloseEnd]! }),
        ...(reference.closingStart === undefined ? {} : { closingStart: boundaries[reference.closingStart]! }),
        ...(reference.alternativeStart === undefined ? {} : { alternativeStart: boundaries[reference.alternativeStart]! }) });
    }
    at = decodedReferences[0]!.end - 1;
  }
}

/** Only delimiters and opaque lexical spans matter to a typing gesture. */
function editingLayout(text: string, region: StructuralRegion): EditingLayout {
  const cached = editingLayouts.get(region);
  if (cached !== undefined) return cached;
  const frames: EditingFrame[] = [];
  const stack: EditingFrame[] = [];
  const protectedRanges: StructuralRange[] = [];
  const references: EditingReference[] = [];
  const maintainedSigils = new Set<number>();
  const comments = new Map<number, number>();
  const quotedFragments: { quote: number; start: number; end: number; frames: readonly EditingFrame[] }[] = [];
  const end = region.bodyRange.end;
  let holeIndex = 0;
  for (let offset = region.bodyRange.start; offset < end;) {
    const hole = region.protectedRanges[holeIndex];
    if (hole?.start === offset) {
      protectedRanges.push(hole);
      holeIndex++;
      offset = hole.end;
      continue;
    }
    const char = text[offset];
    const next = text[offset + 1];
    const limit = Math.min(end, hole?.start ?? end);
    if (char === "\\") {
      offset = Math.min(offset + 2, limit);
      continue;
    }
    if (char === '"' || char === "'" || char === "/" && next === "/") {
      const start = offset;
      const comment = char === "/";
      let closed = false;
      offset += comment ? 2 : 1;
      const quoteFrames = char === '"' && (region.authoredDocument || region.mixedOrdinary) ? [...stack] : undefined;
      let fragment = offset;
      const recordFragment = (finish: number) => {
        if (quoteFrames !== undefined && text.slice(fragment, finish).includes("?")) {
          quotedFragments.push({ quote: start, start: fragment, end: finish, frames: quoteFrames });
        }
      };
      // A host interpolation is opaque even when it occurs inside a Hson string.
      while (offset < end) {
        const substitution = region.protectedRanges[holeIndex];
        if (substitution?.start === offset) {
          recordFragment(offset);
          holeIndex++;
          offset = fragment = substitution.end;
          continue;
        }
        const current = text[offset];
        if (comment && (current === "\r" || current === "\n")) break;
        if (!comment && current === char) { offset++; closed = true; break; }
        if (!comment && current === "\\" && offset + 1 < Math.min(end, substitution?.start ?? end)) offset++;
        offset++;
      }
      recordFragment(offset - (closed ? 1 : 0));
      if (comment) comments.set(offset, start);
      protectedRanges.push({ start, end: closed ? offset : offset + 1 });
      continue;
    }
    if (char === "?" && (region.authoringKind === "query"
      || (region.authoredDocument || region.mixedOrdinary) && documentReferencePosition(text, offset, stack, comments, false))) {
      maintainedSigils.add(offset);
      if (next === "{" && offset + 1 < limit) {
        const qualified = editingReferences(text, offset, limit);
        for (const reference of qualified) {
          references.push(reference);
          maintainedSigils.add(reference.start);
        }
        // Do not let the choice's delimiters change angle layout.
        offset = qualified[0]!.end;
        protectedRanges.push({ start: qualified[0]!.start, end: offset });
        continue;
      }
    }
    if ((char === "%" || char === "^") && next === "{") {
      const reference = scan_part_reference(text.slice(0, limit), offset, true);
      if (reference !== undefined) {
        offset = reference.end;
        protectedRanges.push({ start: reference.start, end: offset + (text[offset - 1] === "}" ? 0 : 1) });
        continue;
      }
    }
    const parent = stack.at(-1);
    if (char === "=" && parent?.opener === "<") parent.attributeSyntax = true;
    if ((region.authoredDocument || region.mixedOrdinary) && stack.length === 1 && parent?.tag !== undefined
      && char === "h" && text.startsWith("hson:part", offset) && /[ \t\r\n]/.test(text[offset - 1] ?? "")
      && !is_hson_bare_name_char(text[offset + 9] ?? "") && precedingAttribute(text, parent.start + 1, offset, comments) === undefined
      && text[afterEditingTrivia(text, offset + 9)] !== "=") parent.partDefinition = true;
    if (char === "<" || char === "[" || char === "«" || char === "{" && (region.authoringKind === "query" || eventDataOperandQualifier(text, region, offset) !== undefined)) {
      const frame: EditingFrame = { start: offset, opener: char };
      if (char === "<") {
        editingTag.lastIndex = afterEditingTrivia(text, offset + 1);
        const tag = editingTag.exec(text);
        if (tag !== null && editingTag.lastIndex <= limit) frame.tag = tag[0];
      }
      stack.push(frame);
      frames.push(frame);
    }
    const closer: EditingCloser | undefined = char === "/" && next === ">" ? "/>"
      : char === ">" || char === "]" || char === "»" || char === "}" ? char : undefined;
    if (closer !== undefined) {
      const matches = (frame: EditingFrame) => closer === ">" || closer === "/>" ? frame.opener === "<"
        : closer === "}" ? frame.opener === "{" : frame.opener === "[" || frame.opener === "«";
      let owner = stack.length - 1;
      while (owner >= 0 && !matches(stack[owner])) owner--;
      if (owner >= 0) {
        // Recover at a closer even if a malformed inner delimiter was left open.
        const ended = stack.splice(owner);
        ended[0].closer = closer;
        for (const frame of ended) frame.end = offset;
      }
      offset += closer.length;
    } else offset++;
  }
  // A Part flag can appear after the attribute that contains the reference.
  for (const fragment of quotedFragments) {
    if (documentReferencePosition(text, fragment.quote, fragment.frames, comments, true)) {
      quotedEditingReferences(text, fragment.start, fragment.end, references, maintainedSigils);
    }
  }
  references.sort((a, b) => a.start - b.start);
  const layout = { frames, protectedRanges, references, maintainedSigils };
  editingLayouts.set(region, layout);
  return layout;
}

export function structural_maintained_references(text: string, mode: "document" | "query", protectedRanges: readonly StructuralRange[] = []) {
  return editingLayout(text, {
    kind: "template", authoringKind: mode, authoredDocument: mode === "document",
    bodyRange: { start: 0, end: text.length }, protectedRanges, baseIndentation: "", bodyStartsAtLineStart: true,
  }).references;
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

function lexicalPosition(text: string, region: StructuralRegion, layout: EditingLayout, offset: number): boolean {
  if (layout.protectedRanges.some(range => offset > range.start && offset < range.end)) return false;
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
export type GeneratedDelimiters = Readonly<{ opener: string; closer: string; host?: true }>;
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
  const suffix = text.slice(offset, region.bodyRange.end);
  const right = suffix.slice(0, 2);
  const path = typed === "[" || typed === "«" ? layout.references.find(reference =>
    reference.addressEnd > reference.addressStart && reference.pathStart === offset) : undefined;
  if (path !== undefined && !/^[«\[]/.test(right) && /^(?:[ \t\r\n>}"»\]]|\/?>|$)/.test(right)) {
    return openingInput(offset, "«", right.startsWith("»") ? "" : "»");
  }
  // Leave typing inside an existing word and before the start of an opaque span alone.
  if (!lexicalPosition(text, region, layout, offset)) return openingInput(offset, typed);
  const mode = angleMode(region, frames);
  const beforeDocumentSibling = typed === "<" && mode === "/>" && right.startsWith("<");
  if (right !== "" && !beforeDocumentSibling && !/^[ \t\r\n>»\],}]/.test(right) && !right.startsWith("/>")) return undefined;
  if (typed !== "<" && (mode === "/>" || region.authoringKind === "query" || region.event && !frames.some(frame =>
    frame.opener === "{" && eventDataOperandQualifier(text, region, frame.start) === "data"))) return undefined;
  if (typed === "<" && region.event && frames.length === 0) return undefined;
  const following = suffix.replace(/^[ \t\r\n]*/, "");
  const existing = following.startsWith("/>") ? "/>" : following[0];
  const existingOffset = region.bodyRange.end - following.length;
  const familyMatches = typed === "<" ? existing === ">" || existing === "/>"
    : typed === "[" ? existing === "]" || existing === "»" : existing === "»";
  // An unmatched closer after optional trivia can close this opener. A closer that already
  // owns an enclosing frame remains that frame's closer.
  if (familyMatches && !frames.some(frame => frame.end === existingOffset && frame.closer === existing)
    && (typed !== "<" || mode === undefined || mode === existing)) {
    return openingInput(offset, existing === "»" ? "«" : typed);
  }
  if (typed === "<") {
    const close = mode ?? (region.kind === "standalone" ? ">" : undefined);
    return close === undefined ? undefined : openingInput(offset, "<", close);
  }
  if (typed === "[" && region.kind === "standalone") {
    if (region.mixedScratchpad && (region.authoringKind === "data" || region.event !== undefined)) {
      return openingInput(offset, "«", "»");
    }
    if (region.mixedOrdinary) {
      // An empty element can belong to either family until it has an operand.
      // Admit only this candidate with its proposed array, independently of its siblings.
      const candidate = text.slice(region.bodyRange.start, offset) + "«»" + suffix;
      const [first] = cachedRawRegions(candidate);
      if (first?.kind === "data" && first.closed && first.end === candidate.length) return openingInput(offset, "«", "»");
    }
    return openingInput(offset, "[", "]");
  }
  return openingInput(offset, "«", "»");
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

function lineOf(source: string, offset: number): number {
  let line = 0;
  for (let index = 0; index < offset; index += 1) if (source.charCodeAt(index) === 10) line += 1;
  return line;
}

function newlineNear(source: string, offset: number): "\n" | "\r\n" {
  const next = source.indexOf("\n", offset);
  const newline = next === -1 ? source.lastIndexOf("\n", offset) : next;
  return newline > 0 && source[newline - 1] === "\r" ? "\r\n" : "\n";
}

function structuralPairs(tokens: readonly Tokens[]): readonly StructuralPair[] {
  const stack: StructuralStackEntry[] = [];
  const pairs: StructuralPair[] = [];
  for (const token of tokens) {
    if (token.kind === "EMPTY_OBJ" && token.pos !== undefined) {
      pairs.push(Object.freeze({
        open: token.pos.index,
        close: token.pos.index + 1,
        openLine: token.pos.line - 1,
        closeLine: token.pos.line - 1,
        kind: "object",
      }));
      continue;
    }
    if ((token.kind === "OPEN" || token.kind === "ARR_OPEN") && token.pos !== undefined) {
      const parent = stack.at(-1);
      if (token.kind === "OPEN" && parent?.token.kind === "OPEN"
        && parent.token.tag === OBJ_TAG && parent.firstMember === undefined) {
        parent.firstMember = token.pos.index;
      }
      stack.push({ token, index: token.pos.index });
      continue;
    }
    if (token.kind !== "CLOSE" && token.kind !== "ARR_CLOSE") continue;
    const open = stack.pop();
    if (open === undefined || token.pos === undefined) continue;
    const structural = token.kind === "ARR_CLOSE"
      ? open.token.kind === "ARR_OPEN"
      : open.token.kind === "OPEN" && (token.close === "elem" || open.token.tag === OBJ_TAG);
    if (structural) pairs.push(Object.freeze({
      open: open.index,
      close: token.pos.index,
      openLine: open.token.pos!.line - 1,
      closeLine: token.pos.line - 1,
      kind: open.token.kind === "OPEN" && open.token.tag === OBJ_TAG ? "object" : "other",
      ...(open.firstMember === undefined ? {} : { firstMember: open.firstMember }),
    }));
  }
  return Object.freeze(pairs);
}

function analyzedStructure(source: string, authoredDocument = false): Readonly<{
  pairs: readonly StructuralPair[];
  tokens: readonly Tokens[];
}> | undefined {
  try {
    if (authoredDocument) parse_authored_document_library(source);
    else parse_hson(source);
    const tokens = authoredDocument ? tokenize_authored_document_library(source) : tokenize_hson(source);
    return { pairs: structuralPairs(tokens), tokens };
  } catch {
    return undefined;
  }
}

function lexicalRanges(source: string, authoredDocument = false): Readonly<{
  literals: readonly StructuralRange[];
  comments: readonly StructuralRange[];
}> {
  const literals: StructuralRange[] = [];
  const attributeValues: StructuralRange[] = [];
  try {
    const collector: import("../../../src/internal/hson-source-provenance/hson-source-provenance.js").HsonSourceLexicalCollector = {
      recordToken(token, evidence) {
        if (token.kind === "TEXT" && token.quoted === true && evidence.roles.coverage !== undefined) {
          literals.push(evidence.roles.coverage);
        }
        if (token.kind === "OPEN" && evidence.roles.name !== undefined && source[evidence.roles.name.start] === "'") {
          literals.push(evidence.roles.name);
        }
      },
      recordAttribute(attribute, roles) {
        if (roles.value === undefined) return;
        attributeValues.push(roles.value);
        if (attribute.name.startsWith("^{") || source[roles.value.start] === '"') literals.push(roles.value);
      },
    };
    if (authoredDocument) tokenize_authored_document_library(source, collector);
    else tokenize_hson(source, 0, collector);
  } catch { return Object.freeze({ literals: Object.freeze([]), comments: Object.freeze([]) }); }
  const comments: StructuralRange[] = [];
  for (let index = 0; index < source.length;) {
    const lexical = [...literals, ...attributeValues].find(range => index >= range.start && index < range.end);
    if (lexical !== undefined) {
      index = lexical.end;
      continue;
    }
    if (!source.startsWith("//", index)) {
      index += 1;
      continue;
    }
    let end = index + 2;
    while (end < source.length && source[end] !== "\n" && source[end] !== "\r") end += 1;
    comments.push({ start: index, end });
    index = end;
  }
  return Object.freeze({
    literals: Object.freeze(literals),
    comments: Object.freeze(comments),
  });
}

const STRUCTURAL_INDENTATION = "  ";

function overlaps(left: StructuralRange, right: StructuralRange): boolean {
  return left.start < right.end && right.start < left.end;
}

function preferredHorizontalTrivia(source: string, start: number, end: number): string {
  const left = source[start - 1] ?? "";
  const right = source[end] ?? "";
  const adjacent = left === "<" || left === "[" || left === "«" || left === "," || left === "="
    || right === ">" || right === "]" || right === "»" || right === "," || right === "="
    || (right === "/" && source[end + 1] === ">");
  return adjacent ? "" : " ";
}

function canonicalMeaning(source: string, authoredDocument = false): string | undefined {
  try {
    if (authoredDocument) {
      const { root, declarations } = parse_authored_document_library(source);
      // Compare both parts of authored meaning. The serializer sees only the
      // graph; source edits, never canonical serialization, produce the result.
      return JSON.stringify([serialize_hson(detach_hson_root_value(root)), declarations]);
    }
    return serialize_hson(detach_hson_root_value(parse_hson(source)));
  }
  catch { return undefined; }
}

/** Tokenizer-admitted same-line trivia only; lexical content and comment lines are excluded. */
function horizontalTriviaEdits(
  source: string,
  protectedRanges: readonly StructuralRange[],
  comments: readonly StructuralRange[],
  occupied: readonly StructuralRange[],
): readonly StructuralEdit[] {
  const edits: StructuralEdit[] = [];
  for (let index = 0; index < source.length;) {
    if (source[index] !== " " && source[index] !== "\t") { index += 1; continue; }
    const start = index;
    while (source[index] === " " || source[index] === "\t") index += 1;
    const end = index;
    if (start === lineStart(source, start) || end >= source.length || source[end] === "\n" || source[end] === "\r") continue;
    const range = { start, end };
    if (protectedRanges.some(protectedRange => overlaps(range, protectedRange))
      || occupied.some(occupiedRange => overlaps(range, occupiedRange))) continue;
    const sourceLineStart = lineStart(source, start);
    const sourceLineEnd = source.indexOf("\n", end);
    const lineEnd = sourceLineEnd === -1 ? source.length : sourceLineEnd;
    if (comments.some(comment => comment.start >= sourceLineStart && comment.start < lineEnd)) continue;
    const replacement = preferredHorizontalTrivia(source, start, end);
    if (source.slice(start, end) !== replacement) edits.push(Object.freeze({ start, end, text: replacement }));
  }
  return Object.freeze(edits);
}

function eventIndentationEdits(
  text: string,
  region: StructuralRegion,
  options: StructuralIndentation,
  requested?: StructuralRange,
): StructuralEdit[] {
  const { start: bodyStart, end: bodyEnd } = region.bodyRange;
  const event = region.event;
  if (event?.rootStart === undefined) return [];
  const { rootStart } = event;

  const { frames, protectedRanges } = editingLayout(text, region);
  const root = frames[0];
  if (root?.start !== rootStart) return [];
  const edits: StructuralEdit[] = [];
  const indent = (start: number, content: number, replacement: string): void => {
    if (requested !== undefined && (start < requested.start || content >= requested.end)) return;
    if (text.slice(start, content) !== replacement) edits.push({ start, end: content, text: replacement });
  };

  const lastLine = lineStart(text, root.end ?? bodyEnd);
  const active: EditingFrame[] = [];
  let frameIndex = 0;
  let protectedIndex = 0;
  for (let start = lineStart(text, rootStart); start <= lastLine;) {
    const newline = text.indexOf("\n", start);
    const end = newline === -1 ? bodyEnd : Math.min(newline, bodyEnd);
    const leading = /^[ \t]*/.exec(text.slice(start, end))?.[0].length ?? 0;
    const content = start + leading;
    while (active.length > 0 && (active.at(-1)?.end ?? Infinity) <= content) active.pop();
    while (frameIndex < frames.length && frames[frameIndex].start < content) {
      const frame = frames[frameIndex++];
      if (frame.end === undefined || frame.end > content) active.push(frame);
    }
    while (protectedIndex < protectedRanges.length && protectedRanges[protectedIndex].end <= start) protectedIndex++;
    const opaque = protectedRanges[protectedIndex];
    if (start >= bodyStart && content >= rootStart && content < end && text[content] !== "\r"
      && !text.startsWith("//", content) && !text.startsWith("${", content)
      && (opaque === undefined || opaque.start >= content || opaque.end <= start)) {
      indent(start, content, editingIndentation(region, options, active.length));
    }
    if (newline === -1) break;
    start = newline + 1;
  }

  const closingLine = lineStart(text, bodyEnd);
  if (closingLine > rootStart && /^[ \t]*$/.test(text.slice(closingLine, bodyEnd))
    && !protectedRanges.some(span => span.start < bodyEnd && span.end > closingLine)
    && (root.end === undefined || /^[ \t\r\n]*$/.test(text.slice(root.end + (root.closer?.length ?? 0), bodyEnd)))) {
    indent(closingLine, bodyEnd, event.hostIndentation);
  }
  return edits;
}

function isQuery(source: string): boolean {
  const head = recognize_hson_declaration(source);
  return head.kind === "recognized" && head.domain === QUERY_DECLARATION;
}

function declarationIndentationEdits(text: string, region: StructuralRegion, frames: readonly EditingFrame[],
  protectedRanges: readonly StructuralRange[], requested?: StructuralRange): StructuralEdit[] {
  const edits: StructuralEdit[] = [];
  const closes = new Map(frames.flatMap(frame => frame.end !== undefined && frame.closer
    ? [[frame.end, frame.closer.length] as const] : []));
  for (let start = lineStart(text, region.bodyRange.start); start < region.bodyRange.end;) {
    const newline = text.indexOf("\n", start);
    const end = newline === -1 ? region.bodyRange.end : Math.min(newline, region.bodyRange.end);
    const content = start + (/^[ \t]*/.exec(text.slice(start, end))?.[0].length ?? 0);
    if (start >= region.bodyRange.start && content < end && text[content] !== "\r"
      && !text.startsWith("//", content)
      && !protectedRanges.some(span => span.start < content && span.end > start)
      && (!requested || start >= requested.start && content < requested.end)) {
      let anchor = content, next = content;
      while (closes.has(next) && next < end) {
        anchor = next;
        next += closes.get(next)!;
        while (text[next] === " " || text[next] === "\t") next++;
      }
      const depth = frames.filter(frame => frame.start < content && (frame.end === undefined || frame.end > anchor)).length;
      const indentation = region.baseIndentation + STRUCTURAL_INDENTATION.repeat(depth);
      if (text.slice(start, content) !== indentation) edits.push({ start, end: content, text: indentation });
    }
    if (newline === -1 || newline >= region.bodyRange.end) break;
    start = newline + 1;
  }
  return edits;
}

function declarationMeaningPreserved(body: string, startOffset: number, edits: readonly StructuralEdit[],
  meaning: (source: string) => string | undefined, original: string): boolean {
  let candidate = body;
  for (const edit of [...edits].sort((a, b) => b.start - a.start || b.end - a.end)) {
    candidate = candidate.slice(0, edit.start - startOffset) + edit.text + candidate.slice(edit.end - startOffset);
  }
  return meaning(candidate) === original;
}

function queryFormattingEdits(text: string, region: StructuralRegion, requested?: StructuralRange): StructuralEdit[] {
  if (region.protectedRanges.length !== 0) return [];
  const { start, end } = region.bodyRange;
  const body = text.slice(start, end);
  const meaning = (source: string): string | undefined => {
    try { return JSON.stringify(parse_authored_query(source), (key, value) => key === "start" || key === "end" ? undefined : value); }
    catch { return undefined; }
  };
  const before = meaning(body);
  if (before === undefined) return [];
  const { frames, protectedRanges } = editingLayout(text, region);
  const predicate = observe_authored_query(body, "construct").filter(span => span.role === "predicate");
  const ranges = predicate.length === 2
    ? [...protectedRanges, { start: start + predicate[0]!.start, end: start + predicate[1]!.end }]
    : protectedRanges;
  const edits = declarationIndentationEdits(text, region, frames, ranges, requested);
  return declarationMeaningPreserved(body, start, edits, meaning, before) ? edits : [];
}

/** Schema uses its production compiler to guard edits to its distinct grammar. */
function schemaFormattingEdits(text: string, region: StructuralRegion, fileName: string, requested?: StructuralRange): StructuralEdit[] {
  if (region.protectedRanges.length !== 0) return [];
  const meaning = (body: string): string | undefined => {
    try {
      const hostText = "`" + body + "`";
      const source = { fileName, hostText, authoringKind: "schema" as const, tagRange: { start: 0, end: 0 },
        templateRange: { start: 0, end: hostText.length }, bodyRange: { start: 1, end: hostText.length - 1 } };
      const result = compile_hson_schema_tagged_source(source).compilation;
      return result.ok ? JSON.stringify(result.value.orderedDefinition) : undefined;
    } catch { return undefined; }
  };
  const body = text.slice(region.bodyRange.start, region.bodyRange.end);
  const before = meaning(body);
  if (before === undefined) return [];
  const { frames, protectedRanges } = editingLayout(text, region);
  const edits: StructuralEdit[] = [];
  for (const frame of frames) {
    if (frame.opener !== "[" || frame.closer !== "]" || frame.end === undefined) continue;
    if (requested && (frame.start < requested.start || frame.end >= requested.end)) continue;
    edits.push({ start: frame.start, end: frame.start + 1, text: "«" },
      { start: frame.end, end: frame.end + 1, text: "»" });
  }
  edits.push(...declarationIndentationEdits(text, region, frames, protectedRanges, requested));
  return declarationMeaningPreserved(body, region.bodyRange.start, edits, meaning, before) ? edits : [];
}

/** Indent complete receiving Data without interpreting the enclosed program. */
function executableIndentationEdits(text: string, baseOffset: number, applications: readonly ExecutableApplicationTokens[],
  requested?: StructuralRange): readonly StructuralEdit[] {
  const edits = new Map<number, StructuralEdit>();
  for (const application of applications) {
    const openerLine = lineStart(text, baseOffset + application.start);
    const base = /^[ \t]*/.exec(text.slice(openerLine))![0];
    const indent = (offset: number, depth: number) => {
      const content = baseOffset + offset;
      const start = lineStart(text, content);
      if (start <= openerLine || requested !== undefined && (start < requested.start || content >= requested.end)) return;
      const original = text.slice(start, content);
      if (!/^[ \t]*$/.test(original)) return;
      const replacement = base + STRUCTURAL_INDENTATION.repeat(depth);
      if (original !== replacement) edits.set(start, { start, end: content, text: replacement });
    };
    indent(application.keyStart - "local:".length, 1);
    for (const operand of application.operands) indent(operand.start, 2);
    indent(application.closeArguments, 1);
    if (application.fallback !== undefined) {
      const afterArguments = application.closeArguments + 1;
      const cursor = hson_lexical_cursor(text.slice(baseOffset + afterArguments, baseOffset + application.fallback.start));
      cursor.skipTrivia();
      indent(afterArguments + cursor.offset(), 1);
      indent(application.fallback.start, 2);
    }
    indent(application.end - 1, 0);
  }
  return [...edits.values()].sort((left, right) => left.start - right.start);
}

export function structural_formatting_edits(
  fileName: string,
  languageId: StructuralLanguage,
  text: string,
  options: StructuralIndentation,
  requestedRange?: StructuralRange,
  authoringMode?: StructuralAuthoringMode,
): readonly StructuralEdit[] {
  const edits: StructuralEdit[] = [];
  if (requestedRange !== undefined && requestedRange.start >= requestedRange.end) return [];
  if (languageId === "hson" && authoringMode !== "document") {
    const applications = executableDataApplications(text);
    if (applications.length !== 0) return executableIndentationEdits(text, 0, applications, requestedRange);
  }
  const unit = STRUCTURAL_INDENTATION;
  const regions = discoverStructuralRegions(fileName, languageId, text, authoringMode, "formatting");
  const eventSubstitutions = regions.filter(region => region.event).flatMap(region => region.protectedRanges);
  for (const region of regions) {
    // The Event formatter can also indent the line containing its closing backtick.
    const regionEnd = region.bodyRange.end + (region.event === undefined ? 0 : 1);
    if (requestedRange !== undefined && (regionEnd <= requestedRange.start || region.bodyRange.start >= requestedRange.end)) continue;
    if (eventSubstitutions.some(hole => region.bodyRange.start > hole.start && region.bodyRange.start < hole.end)) continue;
    if (region.executableData !== undefined) {
      edits.push(...executableIndentationEdits(text, region.bodyRange.start, region.executableData, requestedRange));
      continue;
    }
    if (region.executablePart?.length) {
      edits.push(...executableIndentationEdits(text, region.bodyRange.start, region.executablePart, requestedRange));
    }
    if (region.event) {
      edits.push(...eventIndentationEdits(text, region, options, requestedRange));
      continue;
    }
    if (region.authoringKind === "schema") {
      edits.push(...schemaFormattingEdits(text, region, fileName, requestedRange));
      continue;
    }
    if (region.authoringKind === "query") {
      edits.push(...queryFormattingEdits(text, region, requestedRange));
      continue;
    }
    const body = maskProtectedSource(text, region);
    if (body === undefined) continue;
    const regionEditStart = edits.length;
    const structure = analyzedStructure(body, region.authoredDocument);
    if (structure === undefined) continue;
    const { pairs, tokens } = structure;
    const lexical = lexicalRanges(body, region.authoredDocument);
    const comments = lexical.comments;
    for (let tokenIndex = 0; tokenIndex < tokens.length; tokenIndex++) {
      const token = tokens[tokenIndex];
      const previous = tokens[tokenIndex - 1];
      const offset = token.pos?.index;
      // Only a tokenizer-owned bare member immediately followed by its value
      // opener. Element names, quoted names and lexical interiors do not match.
      const missingMemberSpace = offset !== undefined && previous?.kind === "OPEN"
        && previous.pos !== undefined && previous.tag !== undefined
        && body.slice(previous.pos.index, offset) === previous.tag
        && (body[offset] === "<" || body[offset] === "«" || body[offset] === "[");
      const insertion = offset === undefined ? undefined : region.bodyRange.start + offset;
      if (missingMemberSpace && insertion !== undefined && offset !== undefined
        && (requestedRange === undefined || insertion >= requestedRange.start && insertion < requestedRange.end)
        && body[offset] !== "[") {
        edits.push(Object.freeze({ start: insertion, end: insertion, text: " " }));
      }
      if (token.kind !== "ARR_OPEN" && token.kind !== "ARR_CLOSE") continue;
      const arrayOffset = token.pos.index;
      const replacement = token.kind === "ARR_OPEN" ? "«" : "»";
      if (body[arrayOffset] !== (token.kind === "ARR_OPEN" ? "[" : "]")) continue;
      const start = region.bodyRange.start + arrayOffset;
      if (requestedRange !== undefined && (start < requestedRange.start || start >= requestedRange.end)) continue;
      edits.push(Object.freeze({ start, end: start + 1, text: (missingMemberSpace ? " " : "") + replacement }));
    }
    for (const pair of pairs) {
      if (pair.kind !== "object" || pair.openLine === pair.closeLine) continue;
      if (requestedRange !== undefined) {
        const hostOpen = region.bodyRange.start + pair.open;
        const hostClose = region.bodyRange.start + pair.close + 1;
        if (hostOpen < requestedRange.start || hostClose > requestedRange.end) continue;
      }
      const depth = pairs.filter(container => container.open <= pair.open && container.close > pair.open).length;
      if (pair.firstMember !== undefined && lineOf(body, pair.firstMember) === pair.openLine) {
        const openingLineEnd = body.indexOf("\n", pair.open);
        const commentOnOpeningLine = comments.some(comment =>
          comment.start > pair.open && (openingLineEnd === -1 || comment.start < openingLineEnd));
        if (!commentOnOpeningLine) {
          const newline = newlineNear(body, pair.open);
          edits.push(Object.freeze({
            start: region.bodyRange.start + pair.open + 1,
            end: region.bodyRange.start + pair.firstMember,
            text: newline + region.baseIndentation + unit.repeat(depth),
          }));
        }
      }
      const closerLineStart = lineStart(body, pair.close);
      const beforeCloser = body.slice(closerLineStart, pair.close);
      if (!/^[ \t]*$/.test(beforeCloser)) {
        const newline = newlineNear(body, pair.close);
        let closerStart = pair.close;
        // Mask padding proves grammar, not authored whitespace. Trim only the
        // original Hson trivia; a substitution's closing brace stops this scan.
        while (closerStart > closerLineStart && (text[region.bodyRange.start + closerStart - 1] === " " || text[region.bodyRange.start + closerStart - 1] === "\t")) closerStart -= 1;
        edits.push(Object.freeze({
          start: region.bodyRange.start + closerStart,
          end: region.bodyRange.start + pair.close,
          text: newline + region.baseIndentation + unit.repeat(Math.max(0, depth - 1)),
        }));
      }
    }
    let localStart = 0;
    let line = 0;
    while (localStart <= body.length) {
      const newline = body.indexOf("\n", localStart);
      const rawEnd = newline === -1 ? body.length : newline;
      const contentEnd = rawEnd > localStart && body.charCodeAt(rawEnd - 1) === 13 ? rawEnd - 1 : rawEnd;
      const rawLine = body.slice(localStart, contentEnd);
      const leading = /^[ \t]*/.exec(rawLine)?.[0] ?? "";
      const content = rawLine.slice(leading.length);
      const editableFirstLine = line > 0 || region.bodyStartsAtLineStart;
      if (editableFirstLine && content !== "") {
        // Indentation belongs to the structural state at the first content on
        // the line. A closer later on this line cannot retroactively dedent
        // that content, while a closer at this exact offset still dedents.
        const contentOffset = localStart + leading.length;
        const depth = pairs.filter(pair => pair.open < contentOffset && pair.close > contentOffset).length;
        const replacement = region.baseIndentation + unit.repeat(depth);
        const start = region.bodyRange.start + localStart;
        const end = start + leading.length;
        if (leading !== replacement
          && !lexical.literals.some(literal => overlaps({ start: localStart, end: contentOffset }, literal)
            || localStart > literal.start && localStart < literal.end)
          && (requestedRange === undefined || (end >= requestedRange.start && start <= requestedRange.end))) {
          edits.push(Object.freeze({ start, end, text: replacement }));
        }
      }
      if (newline === -1) break;
      localStart = newline + 1;
      line += 1;
    }
    const occupied = edits
      .filter(edit => edit.start >= region.bodyRange.start && edit.end <= region.bodyRange.end)
      .map(edit => ({ start: edit.start - region.bodyRange.start, end: edit.end - region.bodyRange.start }));
    const interpolationRanges = region.protectedRanges.map(range => ({
      start: range.start - region.bodyRange.start,
      end: range.end - region.bodyRange.start,
    }));
    for (const edit of horizontalTriviaEdits(
      body,
      [...lexical.literals, ...interpolationRanges],
      comments,
      occupied,
    )) {
      const start = region.bodyRange.start + edit.start;
      const end = region.bodyRange.start + edit.end;
      if (requestedRange !== undefined && (end < requestedRange.start || start > requestedRange.end)) continue;
      edits.push(Object.freeze({ start, end, text: edit.text }));
    }
    // Every producer above must respect this region's opaque host expressions,
    // including zero-width insertions. A nested admitted Hson region is checked
    // separately against its own substitutions when its turn is reached.
    for (let index = edits.length - 1; index >= regionEditStart; index--) {
      const edit = edits[index];
      if (region.protectedRanges.some(range => edit.start === edit.end
        ? edit.start > range.start && edit.start < range.end
        : overlaps(edit, range))) edits.splice(index, 1);
    }
    const regionEdits = edits.slice(regionEditStart).map(edit => ({
      start: edit.start - region.bodyRange.start,
      end: edit.end - region.bodyRange.start,
      text: edit.text,
    }));
    let candidate = body;
    for (const edit of [...regionEdits].sort((left, right) => right.start - left.start || right.end - left.end)) {
      candidate = candidate.slice(0, edit.start) + edit.text + candidate.slice(edit.end);
    }
    const beforeMeaning = canonicalMeaning(body, region.authoredDocument);
    if (beforeMeaning === undefined || canonicalMeaning(candidate, region.authoredDocument) !== beforeMeaning) edits.splice(regionEditStart);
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
  if (text.startsWith("?{", offset - 2) || text[offset - 1] === "(") {
    const embedded = region.executableData ?? region.executablePart;
    const baseOffset = embedded === undefined ? 0 : region.bodyRange.start;
    const applications = embedded
      ?? (evidence.languageId === "hson" && !region.authoredDocument ? executableDataApplications(text) : []);
    for (const application of applications) {
      const afterApplicationOpen = baseOffset + application.start + 2 === offset;
      const afterArgumentOpen = baseOffset + application.keyEnd + 1 === offset;
      if (!afterApplicationOpen && !afterArgumentOpen) continue;
      const base = /^[ \t]*/.exec(text.slice(lineStart(text, baseOffset + application.start)))![0];
      const unit = options.insertSpaces ? " ".repeat(Math.max(1, options.tabSize)) : "\t";
      return {
        beforeCursor: newline + base + unit.repeat(afterApplicationOpen ? 1 : 2),
        afterCursor: afterArgumentOpen && baseOffset + application.closeArguments === offset ? newline + base + unit : "",
      };
    }
  }
  const layout = editingLayout(text, region);
  if (!lexicalPosition(text, region, layout, offset)) return undefined;
  const frames = openFrames(layout, offset);
  const inner = frames.length === 0 && region.event !== undefined
    ? region.event.hostIndentation : editingIndentation(region, options, frames.length);
  const paired = frames.at(-1);
  const split = paired?.end === offset && paired.closer !== undefined
    && lineStart(text, paired.start) === lineStart(text, offset);
  return {
    beforeCursor: newline + inner,
    afterCursor: split ? newline + editingIndentation(region, options, frames.length - 1) : "",
  };
}

export function structural_generated_pair_at(evidence: StructuralDocumentEvidence, offset: number,
  { opener, closer }: GeneratedDelimiters): boolean {
  const region = structural_region_at_evidence(evidence, offset);
  if (region === undefined) return false;
  const layout = editingLayout(evidence.text, region);
  return layout.frames.some(frame => frame.start === offset - opener.length && frame.end === offset && frame.closer === closer)
    || opener === "«" && closer === "»" && layout.references.some(reference => reference.pathStart === offset - 1 && reference.pathClose === offset)
    || opener === "{" && closer === "}" && layout.references.some(reference => reference.start === offset - 2 && reference.end === offset + 1);
}

function editingIndentation(region: StructuralRegion, options: StructuralIndentation, depth: number): string {
  const unit = options.insertSpaces ? " ".repeat(Math.max(1, options.tabSize)) : "\t";
  return region.baseIndentation + unit.repeat(depth);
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
  if (region === undefined) return undefined;
  if (typed === "<" || typed === "[" || typed === "«") return openingPlan(evidence, region, offset, typed);
  if (typed !== "{" && typed !== "/" && typed !== ">" && typed !== "]" && typed !== "»" && typed !== "}") return undefined;
  const layout = editingLayout(text, region);
  if ((typed === "]" || typed === "»") && text[offset] === "»"
    && layout.references.some(reference => reference.pathClose === offset)) return inputPlan(offset, "»", "", offset + 1);
  if (typed === "{" && layout.maintainedSigils.has(offset - 1) && text[offset] !== "{") {
    return openingInput(offset, "{", text[offset] === "}" ? "" : "}");
  }
  if (typed === "}" && text[offset] === "}"
    && layout.references.some(reference => reference.end === offset + 1)) return inputPlan(offset, "}", "", offset + 1);
  if ((offset >= region.bodyRange.end && typed === "/") || !lexicalPosition(text, region, layout, offset)) return undefined;
  if (typed === "{") {
    const queryPredicate = region.authoringKind === "query" && /\bwhere[ \t\r\n]*=[ \t\r\n]*$/
      .test(text.slice(region.bodyRange.start, offset));
    if ((!queryPredicate && eventDataOperandQualifier(text, region, offset) !== "data") || offset < region.bodyRange.end
      && !/[ \t\r\n}>]/.test(text[offset])) return undefined;
    return openingInput(offset, "{", text[offset] === "}" ? "" : "}");
  }
  const closerStart = typed === ">" && text[offset - 1] === "/" ? offset - 1 : offset;
  const existing = text[offset] === typed && offset < region.bodyRange.end
    ? layout.frames.find(frame => frame.end === closerStart
      && (frame.closer === typed || frame.closer === "/>" && (typed === "/" || closerStart < offset)))
    : undefined;
  const end = existing ? offset + 1 : offset;
  const overtype = existing ? inputPlan(offset, typed, "", end) : undefined;
  if (typed === "/" && !existing) return undefined;
  const start = lineStart(text, closerStart);
  if (start < region.bodyRange.start || !/^[ \t]*$/.test(text.slice(start, closerStart))) return overtype;
  const frames = openFrames(layout, closerStart);
  const opener = typed === "]" ? "[" : typed === "»" ? "«" : typed === "}" ? "{" : "<";
  let depth = existing ? frames.indexOf(existing) : frames.length - 1;
  while (depth >= 0 && frames[depth].opener !== opener) depth--;
  return depth < 0 ? overtype : inputPlan(start, editingIndentation(region, options, depth) + text.slice(closerStart, offset) + typed, "", end);
}
