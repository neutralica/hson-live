import { observed_event_local_reads } from "../../../src/internal/authored-events.js";
import { mixed_source_revision, source_region, source_revision, type SourceRevision } from "./source-revision.js";
import type { DocumentHeaderName, EditingLayout, SourceEvent } from "./source-structure.js";
import { scan_part_reference, part_argument_name, part_iterator_declaration, is_part_receiving_attribute, is_part_parameter_name } from "../../../src/internal/part-placeholder.js";
import type { Construct, Context } from "./appearance-constructs.js";
import { tokenize_hson } from "../../../src/api/transform/parsers/tokenize-hson.js";
import type { AuthoredQuerySpan } from "../../../src/internal/authored-queries.js";
import { authored_event_completion_checkpoint } from "../../../src/internal/hson-declarative.js";
import { observe_hson_schema_source } from "../../../src/internal/hson-schema/authored/editor-source.js";
import * as messages from "./diagnostic-messages.js";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { Registry, INITIAL, parseRawGrammar, type IGrammar } from "vscode-textmate";
import { loadWASM, OnigScanner, OnigString } from "vscode-oniguruma";
import type { HostSourceRange } from "../../../src/internal/embedded-hson/embedded-hson-source.js";
import { map_static_hson_range, static_hson_literal_correspondence } from "../../../src/internal/embedded-hson/static-hson-source.js";
import { raw_hson_template_literal } from "../../../src/internal/trusted-schema-diagnostics/interpolation-source.js";
import { EventBodyCache, type ReuseEventBody } from "./event-body-cache.js";
import { event_token_type, schema_token_classification, hsonTypeForScope, hsonModifiersForScopes, type HsonTokenType } from "./appearance-internals.js";

import { binding_highlights, overlay_binding_highlights, type BindingSnapshot, type EventConflicts } from "./binding-intelligence.js";

export { hsonTokenScopes } from "./appearance-internals.js";
export type HsonHighlight = Readonly<{ range: HostSourceRange; type: HsonTokenType; scannerName?: true; uncertainText?: true; construct?: Construct; foregroundFrom?: Construct; foregroundContext?: Context; bindingDeclaration?: true; queryBinding?: true; context?: Context; scopes: readonly string[]; modifiers: readonly string[] }>;

let wasm: Promise<void> | undefined;
export async function load_hson_grammar(extensionRoot: string): Promise<IGrammar> {
  wasm ??= readFile(join(extensionRoot, "dist/onig.wasm")).then(bytes => loadWASM(bytes));
  await wasm;
  const registry = new Registry({
    onigLib: Promise.resolve({ createOnigScanner: patterns => new OnigScanner(patterns), createOnigString: text => new OnigString(text) }),
    loadGrammar: async scope => scope === "source.hson"
      ? parseRawGrammar(await readFile(join(extensionRoot, "syntaxes/hson.tmLanguage.json"), "utf8"), "hson.json") : null,
  });
  const grammar = await registry.loadGrammar("source.hson");
  if (!grammar) throw new Error(messages.missingPackagedGrammar);
  return grammar;
}

function tokenType(scopes: readonly string[]): HsonHighlight["type"] | undefined {
  for (const scope of [...scopes].reverse()) {
    const exact = hsonTypeForScope(scope);
    if (exact !== undefined) return exact;
    if (scope.startsWith("invalid.")) return "hsonInvalid";
    if (scope.startsWith("constant.character.escape.")) return "hsonEscape";
    if (scope.startsWith("entity.name.type.")) return "hsonType";
    if (scope.startsWith("entity.other.attribute-name.")) return "hsonProperty";
    if (scope.startsWith("string.")) return "hsonString";
    if (scope.startsWith("constant.numeric.")) return "hsonNumber";
    if (scope.startsWith("constant.other.quid.")) return "hsonQuid";
    if (scope.startsWith("constant.other.quad.")) return "hsonQuad";
    if (scope.startsWith("constant.language.")) return "hsonKeyword";
    if (scope.startsWith("comment.")) return "hsonComment";
    if (scope.startsWith("punctuation.")) return "hsonDelimiter";
    if (scope.startsWith("keyword.")) return "hsonOperator";
  }
  return undefined;
}

/** The same lexical classification for standalone documents and mapped islands. */
export function hson_literal_highlights(grammar: IGrammar, text: string, refineCanonicalNames = true): readonly HsonHighlight[] {
  const result: HsonHighlight[] = [];
  let offset = 0, stack = INITIAL;
  for (const { line, width } of physical_lines(text)) {
    const tokens = grammar.tokenizeLine(line, stack);
    for (const token of tokens.tokens) {
      const type = tokenType(token.scopes);
      const start = offset + token.startIndex, end = offset + Math.min(token.endIndex, line.length);
      if (type && start < end) {
        const partColon = token.scopes.includes("keyword.declaration.part.hson") && line.slice(token.startIndex, token.endIndex) === ":";
        result.push({ range: { start, end }, type: partColon ? "hsonPartDeclarationColon" : type, scopes: token.scopes, modifiers: partColon ? [] : hsonModifiersForScopes(token.scopes) });
      }
    }
    stack = tokens.ruleStack;
    offset += width;
  }
  if (!refineCanonicalNames) return result;
  const names = new Map<number,number>();
  try { tokenize_hson(text, 0, {recordAttribute() {}, recordToken(_token, evidence) {
    if (evidence.roles.name) names.set(evidence.roles.name.start,evidence.roles.name.end);
  }}); } catch { /* Proven prefixes remain usable while the user types. */ }
  return result.map(token => token.type === 'hsonKeyword' && names.get(token.range.start) === token.range.end
    ? {...token, type:'hsonType', scannerName:true, scopes:['source.hson','entity.name.type.hson'], modifiers:[]} : token);
}

/** Extend, without replacing, the existing native token classification.
 * An ordinary attribute can have exactly the same spelling as Part syntax. */
function documentOwnership(tokens: readonly HsonHighlight[], names: readonly DocumentHeaderName[]): readonly HsonHighlight[] {
  const owners = new Map<number, {end: number; construct: Construct}>();
  const assign = (start: number, end: number, construct: Construct) => { if (start < end) owners.set(start, {end, construct}); };
  for (const {name, start, value, definition, connector, governed} of names) {
    const colon = name.indexOf(":");
    if (governed && name === "part:optional" && value === undefined) {
      assign(start, start + name.length, "part.directive");
      continue;
    }
    if (colon < 0) continue;
    const split = start + colon;
    if (governed && value !== undefined && (name.startsWith("for:") || name.startsWith("per:"))) {
      try { part_iterator_declaration(name, value); } catch { continue; }
      assign(start, split, "iteration.keyword");
      let at = split;
      for (const segment of name.slice(colon + 1).split(":")) {
        assign(at, at + 1, "punctuation.qualifier");
        at++;
        assign(at, at + segment.length, "iteration.name");
        at += segment.length;
      }
    } else if (connector && part_argument_name(name)) {
      const qualifier = start + name.indexOf(":", 1);
      assign(start, start + 1, "punctuation.qualifier");
      assign(start + 1, qualifier, "argument.name");
      assign(qualifier, qualifier + 1, "punctuation.qualifier");
      assign(qualifier + 1, start + name.length, "binding.kind");
    } else if (definition && is_part_receiving_attribute("", name) && is_part_parameter_name(name.slice(colon + 1))) {
      assign(start, split, "binding.kind");
      assign(split, split + 1, "punctuation.qualifier");
      assign(split + 1, start + name.length, "part.receivingArgument");
    }
  };
  const ranges = [...owners].sort(([left], [right]) => left - right);
  let index = 0;
  return tokens.map(token => {
    while (index < ranges.length && ranges[index]![1].end <= token.range.start) index++;
    const owner = ranges[index];
    return owner && owner[0] <= token.range.start && token.range.end <= owner[1].end
      ? { ...token, construct: owner[1].construct } : token;
  });
}

const embeddedHighlights = new WeakMap<BindingSnapshot, { grammar: IGrammar; tokens: readonly HsonHighlight[] }>();

export function embedded_binding_highlights(grammar: IGrammar, snapshot: BindingSnapshot): readonly HsonHighlight[] {
  const cached = embeddedHighlights.get(snapshot);
  if (cached?.grammar === grammar) return cached.tokens;
  const { fileName, text } = snapshot.document;
  const lexical = hson_highlights(grammar, fileName, text, snapshot);
  const contextual = contextual_event_highlights(grammar, snapshot, snapshot.partEventStarts ?? []);
  const tokens = overlay_binding_highlights(contextual.length ? overlay_binding_highlights(lexical, contextual) : lexical,
    binding_highlights(snapshot));
  embeddedHighlights.set(snapshot, { grammar, tokens });
  return tokens;
}

function declarationPieces(body: string, boundaries: readonly number[], start: number, end: number, type: HsonTokenType, colonType: HsonTokenType, name: Construct): HsonHighlight[] {
  const pieces: HsonHighlight[] = [];
  const colon = body.indexOf(":", start);
  let cursor = start;
  for (let i = start; i <= end; i++) {
    if (i !== end && body[i] !== ":") continue;
    if (cursor < i && boundaries[cursor] !== undefined && boundaries[i] !== undefined)
      pieces.push({ range: { start: boundaries[cursor]!, end: boundaries[i]! }, type, construct: cursor === start ? "declaration.prefix" : cursor === colon + 1 ? name : "schema.subject", scopes: [], modifiers: [] });
    if (i < end && boundaries[i] !== undefined && boundaries[i + 1] !== undefined)
      pieces.push({ range: { start: boundaries[i]!, end: boundaries[i + 1]! }, type: colonType, construct: i === colon ? "declaration.prefix" : "schema.subject", scopes: [], modifiers: [] });
    cursor = i + 1;
  }
  return pieces;
}

type EventHighlightSource = Readonly<{
  event?: SourceEvent;
  origin?: number;
  conflicts?: ReadonlySet<string>;
  attachmentScopeUnavailable?: true;
}>;

function event_highlights(grammar: IGrammar, body: string, prefixLength: number,
  {event, origin = 0, conflicts, attachmentScopeUnavailable}: EventHighlightSource = {}): readonly HsonHighlight[] {
  const start = event === undefined ? 0 : event.range.start - origin;
  const end = event === undefined ? prefixLength : event.range.end - origin;
  const prefix = event === undefined ? raw_hson_template_literal(body, { start, end })
    : {raw: body.slice(start, end), boundaries: Array.from({length: end - start + 1}, (_, offset) => start + offset)};
  const observed = event?.observation ?? authored_event_completion_checkpoint(prefix.raw);
  let root: Construct = "reference.local.content";
  let dataAt = 0;
  const locals = new Set(observed?.locals.map(({end, argument}) => end - (argument?.length ?? 0)));
  const overlay = (observed?.spans ?? []).flatMap<HsonHighlight>(({ role, start, end }) => {
    const type = event_token_type(role);
    if (type === undefined) return [];
    if (role === "head") return declarationPieces(prefix.raw, prefix.boundaries, start, end, type, "hsonEventDeclarationColon", "event.head")
      .map(token => ({...token, context: "base" as const}));
    const a = prefix.boundaries[start], b = prefix.boundaries[end];
    if (a === undefined || b === undefined) return [];
    if (role === "localSigil" || role === "incomingSigil") root = role === "localSigil" ? "reference.local.content" : "reference.incoming.content";
    while ((observed?.dataRanges[dataAt]?.end ?? Infinity) <= start) dataAt++;
    const data = observed?.dataRanges[dataAt];
    const context: Context = data && data.start < start && (end < data.end || prefix.raw[data.end - 1] !== "}" && end === data.end) ? "data" : "base";
    const tokenText = prefix.raw.slice(start, end);
    const construct: Construct | undefined = role === "terminator" ? "structure.angle" : role === "referenceRoot" ? root
      : role === "predicateOperator" ? "query.operator"
      : role === "referencePunctuation" && (tokenText === "(" || tokenText === ")") ? "event.operation"
      : role === "dataPunctuation" ? tokenText === "{" || tokenText === "}" ? "event.dataPunctuation"
        : tokenText === "<" || tokenText === ">" ? "structure.angle" : "structure.array"
      : role === "quote" && context === "data" ? "string.quotes" : undefined;
    return [...physical_line_ranges(body, { start: a, end: b })].map(range => ({
      range, type, construct, context, scopes: [], modifiers: [],
      ...(role === "argument" && locals.has(start) ? {construct: "argument.name", bindingDeclaration: true as const} : {}),
    }));
  });
  const islands = observed?.quotedOperands.flatMap(quote => quote.embedded.map(range => ({
    start: prefix.boundaries[range.start]!, end: prefix.boundaries[range.end]!,
  }))) ?? [];
  const lexical = hson_literal_highlights(grammar, mask_lexical_spans(body, islands), false)
    .map(token => ({ ...token, context: "base" as const }));
  // The outer Event attribute grammar does not own the contents of a proven
  // Data operand. Apply the ordinary lexical adapter on the actual inner value.
  const inner = (observed?.dataRanges ?? []).flatMap(({start, end}) => {
    const from = prefix.boundaries[start + 1];
    const to = prefix.boundaries[prefix.raw[end - 1] === "}" ? end - 1 : end];
    if (from === undefined || to === undefined || from >= to) return [];
    return hson_literal_highlights(grammar, body.slice(from, to)).map(token => ({
      ...token, context: "data" as const, range: {start: from + token.range.start, end: from + token.range.end},
    }));
  });
  const classified = overlay_binding_highlights(overlay_binding_highlights(lexical, inner), overlay);
  const reads: HsonHighlight[] = (observed === undefined || attachmentScopeUnavailable ? [] : observed_event_local_reads(prefix.raw, observed))
    .flatMap(({origin, target}) => conflicts?.has(prefix.raw.slice(target.start, target.end)) ? [] :
      [...physical_line_ranges(body, {start: prefix.boundaries[origin.start]!, end: prefix.boundaries[origin.end]!})]
      .map(range => ({range, type: "hsonEventReferenceRoot", construct: "reference.local.content",
        context: "base", foregroundFrom: "argument.name", foregroundContext: "base", scopes: [], modifiers: ["hsonRead"]})));
  const tokens = overlay_binding_highlights(classified, reads.sort((a, b) => a.range.start - b.range.start));
  return overlay_binding_highlights(tokens, [...lexical, ...inner].filter(token => token.type === "hsonInvalid")
    .sort((a, b) => a.range.start - b.range.start).filter((token, index, tokens) => index === 0
      || token.range.start >= tokens[index - 1]!.range.end));
}

export function contextual_event_highlights(grammar: IGrammar, snapshot: BindingSnapshot, starts: readonly number[]): readonly HsonHighlight[] {
  const { text } = snapshot.document;
  const tokens: HsonHighlight[] = [];
  for (const start of starts) {
    const literal = snapshot.eventCandidates?.get(start);
    if (!literal) continue;
    const source = static_hson_literal_correspondence(text, literal.getSourceFile(), literal);
    if (!source) continue;
    // The project overlay confirms the literal's Event role. Its attachment
    // scopes are not part of this revision's response.
    for (const token of event_highlights(grammar, source.runtimeText, source.runtimeText.length, {attachmentScopeUnavailable: true})) {
      const range = map_static_hson_range(source, token.range);
      if (range) for (const piece of physical_line_ranges(text, range)) tokens.push({ ...token, range: piece });
    }
  }
  return tokens.sort((a, b) => a.range.start - b.range.start);
}

export function schema_highlights(grammar: IGrammar, body: string, prefixLength = body.length, evidence?: EditingLayout["schema"]): readonly HsonHighlight[] {
  const prefix = raw_hson_template_literal(body, { start: 0, end: prefixLength });
  const schema = evidence ?? observe_hson_schema_source(prefix.raw);
  const observed = schema.spans;
  const literalOperands = observed.filter(span => span.role === "bodyOperand");
  const overlay: HsonHighlight[] = observed.flatMap(({ role, start, end }) => {
    if (role === "bodyOperand") return [];
    const token = schema_token_classification(role);
    if (token === undefined) return [];
    if (role === "head") return declarationPieces(prefix.raw, prefix.boundaries, start, end, token.type, "hsonSchemaDeclarationColon", "schema.declaration");
    const a = prefix.boundaries[start], b = prefix.boundaries[end];
    if (a === undefined || b === undefined || a === b) return [];
    if (role === "terminator") return [{ range: { start: a, end: b }, ...token, construct: "structure.angle", scopes: [] }];
    const construct: Construct = `schema.${role}`;
    return [...physical_line_ranges(body, { start: a, end: b })].map(range => ({ range, ...token, construct, scopes: [] }));
  });
  // Retain recognized escapes inside operands, member names and references.
  const lexical = hson_literal_highlights(grammar, body, false).map((token): HsonHighlight => {
    if (token.type === "hsonEscape" || token.type === "hsonInvalid") return token;
    const operand = literalOperands.some(range => prefix.boundaries[range.start]! <= token.range.start
      && token.range.end <= prefix.boundaries[range.end]!);
    return operand ? { ...token, construct: "schema.operand" } : token;
  });
  const reads: HsonHighlight[] = (schema.symbols?.()?.references ?? []).flatMap(reference => {
    if (reference.targetId === undefined) return [];
    const {start, end} = reference.range;
    return [...physical_line_ranges(body, {start: prefix.boundaries[start]!, end: prefix.boundaries[end]!})]
      .map(range => ({range, ...schema_token_classification("reference")!, construct: "schema.reference",
        foregroundFrom: "schema.definition", scopes: [], modifiers: ["hsonRead"]}));
  });
  const refined = overlay_binding_highlights(overlay_binding_highlights(overlay, reads), lexical.filter(token =>
    token.type === "hsonEscape" || token.type === "hsonInvalid"));
  return overlay_binding_highlights(lexical, refined);
}

const queryRoles = {
  binding: "query.binding", kind: "binding.kind", qualifier: "punctuation.qualifier",
  iterator: "iteration.keyword", iterationName: "iteration.name", operation: "query.operation", condition: "query.condition",
  operator: "query.operator", predicate: "query.predicate", local: "reference.local.content",
} as const satisfies Record<string, Construct>;

function query_highlights(body: string, spans: readonly AuthoredQuerySpan[]): readonly HsonHighlight[] {
  const raw = body;
  const boundaries = Array.from({length: raw.length + 1}, (_, offset) => offset);
  return spans.flatMap(({ role, start, end, binding, predicate }) => {
    if (role === "reference" || role === "predicateSlot") return [];
    const foregroundFrom = binding === undefined ? undefined : queryRoles[binding];
    if (role === "head") return declarationPieces(raw, boundaries, start, end, "hsonKeyword", "hsonKeyword", "query.head");
    const a = boundaries[start], b = boundaries[end];
    if (a === undefined || b === undefined) return [];
    if (role === "predicateScalar") {
      const value = predicate !== undefined && "operand" in predicate && predicate.operand?.kind === "scalar"
        ? predicate.operand.value : undefined;
      if (value === undefined) return [];
      const type = typeof value === "string" ? "hsonString" : typeof value === "number" ? "hsonNumber" : "hsonKeyword";
      const construct = value === null ? "value.null" : typeof value === "boolean" ? "value.boolean"
        : typeof value === "number" ? "value.number" : "value.attributeString";
      return [...physical_line_ranges(body, { start: a, end: b })].map(range => ({ range, type, construct, scopes: [], modifiers: [] }));
    }
    if (role === "terminator") return [{ range: { start: a, end: b }, type: "hsonOperator",
      construct: "structure.angle", scopes: [], modifiers: [] }];
    if (role === "read") {
      const tokens: HsonHighlight[] = [];
      const emit = (segment: import("../../../src/internal/part-placeholder.js").ReferenceSegment, from: number, to: number) => {
        const construct: Construct = segment === "sigil" ? "reference.local.marker"
          : segment === "root" ? "reference.local.content"
          : segment === "punctuation" || segment === "close" ? reference_punctuation(raw[from]!)
          : "reference.member";
        const range = { start: boundaries[from]!, end: boundaries[to]! };
        for (const piece of physical_line_ranges(body, range)) {
          tokens.push({ range: piece, type: "hsonProperty", construct, scopes: [], modifiers: segment === "root" ? ["hsonRead"] : [],
            ...(segment === "root" ? { queryBinding: true, foregroundFrom } : {}) });
        }
      };
      if (predicate !== undefined && "segments" in predicate) {
        for (const {kind, start, end} of predicate.segments ?? []) emit(kind, start, end);
      } else scan_part_reference(raw, start, true, emit);
      return tokens;
    }
    const type: HsonTokenType = role === "operator" || role === "operation" ? "hsonOperator"
      : role === "predicate" ? "hsonString" : role === "kind" ? "hsonReceiving" : "hsonProperty";
    return [...physical_line_ranges(body, { start: a, end: b })].map(range => ({ range, type, construct: queryRoles[role], scopes: [], modifiers: role === "local" ? ["hsonRead"] : [],
      ...(role === "local" || role === "binding" || role === "iterationName" ? { queryBinding: true, foregroundFrom } : {}) }));
  });
}

function reference_punctuation(character: string): Construct {
  if (character === "." || character === ":") return "reference.separator";
  if (character === "[" || character === "]") return "reference.selector";
  if (character === "?") return "reference.optional";
  return "reference.braces";
}

function grammatical_highlights(body: string, layout: EditingLayout, origin: number, event = false): HsonHighlight[] {
  const tokens: HsonHighlight[] = [];
  const add = (start: number, end: number, type: HsonTokenType, construct: Construct) => {
    for (const range of physical_line_ranges(body, { start: start - origin, end: end - origin })) {
      tokens.push({ range, type, construct, scopes: [], modifiers: [] });
    }
  };
  if (!event) for (const [offset, header] of layout.elementHeaders) for (const {value} of header.items) {
    if (value?.scalar === undefined || value.end === undefined) continue;
    add(offset + value.start, offset + value.end, value.scalar === "number" ? "hsonNumber" : "hsonKeyword", `value.${value.scalar}`);
  }
  for (const reference of layout.references) {
    const { start, end, addressStart, addressEnd, pathStart, pathOpenEnd, pathClose, pathCloseEnd, closingStart, alternativeStart } = reference;
    add(start, start + 1, "hsonOperator", "reference.maintained.marker");
    add(start + 1, reference.openEnd ?? start + 2, "hsonDelimiter", "reference.braces");
    add(addressStart, addressEnd, "hsonType", "reference.address");
    if (pathOpenEnd !== undefined) {
      add(pathStart, pathOpenEnd, "hsonDelimiter", "reference.pathDelimiters");
      add(pathOpenEnd, pathClose ?? closingStart ?? end, "hsonProperty", "reference.path");
    }
    if (pathClose !== undefined && pathCloseEnd !== undefined) add(pathClose, pathCloseEnd, "hsonDelimiter", "reference.pathDelimiters");
    if (alternativeStart !== undefined) add(alternativeStart, alternativeStart + 2, "hsonOperator", "query.operator");
    if (closingStart !== undefined) add(closingStart, end, "hsonDelimiter", "reference.braces");
  }
  const applications = layout.frames.filter(frame => frame.role === "application");
  let application = 0;
  if (!event) for (const reference of layout.localReferences) {
    while (applications[application]?.end !== undefined && applications[application]!.end! < reference.start) application++;
    const frame = applications[application];
    const insideApplication = frame !== undefined && frame.start < reference.start
      && reference.end <= (frame.end ?? frame.observedEnd ?? frame.start);
    if (reference.quoted || !insideApplication && !reference.segments.some(segment => segment.role === "key")) continue;
    const local = body[reference.start - origin] === "^";
    for (const {role, start, end} of reference.segments) {
      const value = body[start - origin]!;
      const construct: Construct = role === "sigil" ? local ? "reference.local.marker" : "reference.incoming.marker"
        : role === "root" ? local ? "reference.local.content" : "reference.incoming.content"
        : role === "punctuation" || role === "close" ? reference_punctuation(value) : "reference.member";
      add(start, end, role === "root" || role === "key" || role === "member" ? "hsonReference" : "hsonDelimiter", construct);
    }
  }
  for (const frame of layout.frames) if (frame.role === "application") {
    if (frame.nameRange) add(frame.nameRange.start, frame.nameRange.end, "hsonType", "query.operation");
    if (frame.alternativeStart !== undefined) add(frame.alternativeStart, frame.alternativeStart + 2, "hsonOperator", "query.operator");
  }
  for (const pair of layout.pairs) if ((pair.role === "arguments" || pair.role === "application" || pair.role === "attachment") && pair.open) {
    const {open, close} = pair;
    if (pair.role === "application") add(open.start - 1, open.start, "hsonOperator", "reference.maintained.marker");
    add(open.start, open.end, "hsonDelimiter", pair.role === "arguments" ? "event.operation" : "reference.braces");
    if (close) add(close.start, close.end, "hsonDelimiter", pair.role === "arguments" ? "event.operation" : "reference.braces");
  }
  return tokens.sort((left, right) => left.range.start - right.range.start || left.range.end - right.range.end);
}

/** Keep inner delimiters out of the fallback lexical presentation. The
 * grammatical overlays supply the roles at their original positions. */
function mask_lexical_spans(body: string, ranges: readonly HostSourceRange[], origin = 0): string {
  if (ranges.length === 0) return body;
  const pieces: string[] = [];
  let end = 0;
  for (const range of [...ranges].sort((a, b) => a.start - b.start)) {
    const start = Math.max(end, range.start - origin), stop = range.end - origin;
    if (start >= stop || stop > body.length) continue;
    pieces.push(body.slice(end, start), body.slice(start, stop).replace(/[^\r\n]/g, "x"));
    end = stop;
  }
  return pieces.join("") + body.slice(end);
}

function lexical_body(body: string, layout: EditingLayout, origin: number): string {
  const keys = layout.localReferences.flatMap(reference => reference.quoted ? [] : reference.segments.filter(segment => segment.role === "key"));
  return mask_lexical_spans(body, [...keys, ...layout.quotes.flatMap(quote => quote.embedded)], origin);
}

function region_highlights(grammar: IGrammar, revision: SourceRevision, range: HostSourceRange,
  kind: string | undefined, holes: readonly HostSourceRange[] = [], reuseEvent?: ReuseEventBody<readonly HsonHighlight[]>,
  eventConflicts?: EventConflicts, hostOffset = 0): readonly HsonHighlight[] {
  const origin = range.start;
  const region = source_region(range, kind, holes);
  const layout = revision.structure(region);
  const body = revision.lexicalBody(range, holes);
  const prefixLength = (holes[0]?.start ?? range.end) - origin;
  if (kind === "event") {
    const event = layout.events[0];
    const compute = () => overlay_binding_highlights(
      event_highlights(grammar, body, prefixLength, {event, origin}),
      grammatical_highlights(body, layout, origin, true));
    return reuseEvent === undefined ? compute() : reuseEvent(JSON.stringify([prefixLength, body]), compute);
  }
  if (kind === "schema") return schema_highlights(grammar, body, prefixLength, layout.schema);
  const governed = kind === "part" || kind === "document" || layout.frames.some(frame => frame.partDefinition);
  let tokens = hson_literal_highlights(grammar, governed ? lexical_body(body, layout, origin) : body,
    kind !== "query" && !governed);
  if (kind === "query") tokens = overlay_binding_highlights(tokens, query_highlights(body, layout.querySpans ?? []));
  if (governed && body.includes(":")) tokens = documentOwnership(tokens, layout.headers);
  if (governed || kind === "query") tokens = overlay_binding_highlights(tokens, grammatical_highlights(body, layout, origin));
  if (governed) {
    const nested = layout.events.flatMap(event => {
      const start = event.range.start - origin, end = event.range.end - origin;
      const conflicts = event.attachment === undefined ? undefined : eventConflicts?.get(event.range.start + hostOffset);
      return event_highlights(grammar, body.slice(start, end), end - start, {event, origin: event.range.start, conflicts}).map(token => ({
        ...token, range: {start: start + token.range.start, end: start + token.range.end},
      }));
    });
    tokens = overlay_binding_highlights(tokens, nested);
    if (nested.length) tokens = overlay_binding_highlights(tokens, grammatical_highlights(body, layout, origin, true));
  }
  return tokens;
}

/** Scratchpad and mapped islands share the same grammatical overlays. */
export function raw_regional_highlights(grammar: IGrammar, body: string, kind: import("./raw-regions.js").RegionalKind,
  revision = mixed_source_revision(body), range: HostSourceRange = {start: 0, end: body.length},
  eventConflicts?: EventConflicts, hostOffset = 0): readonly HsonHighlight[] {
  return region_highlights(grammar, revision, range, kind, [], undefined, eventConflicts, hostOffset);
}

type HighlightDiscovery = Pick<BindingSnapshot, "revision" | "eventHighlights"> & Partial<Pick<BindingSnapshot, "eventConflicts">>;

export function hson_highlights(grammar: IGrammar, fileName: string, text: string,
  discovery?: HighlightDiscovery): readonly HsonHighlight[] {
  const revision = discovery?.revision ?? source_revision({fileName, text});
  const caches = discovery?.eventHighlights;
  if (caches === undefined) return scan_highlights(grammar, revision, undefined, discovery?.eventConflicts);
  let cache = caches.get(grammar);
  if (cache === undefined) caches.set(grammar, cache = new EventBodyCache());
  return cache.scan(reuse => scan_highlights(grammar, revision, reuse, discovery?.eventConflicts));
}

function scan_highlights(grammar: IGrammar, revision: SourceRevision,
  reuseEvent?: ReuseEventBody<readonly HsonHighlight[]>, eventConflicts?: EventConflicts,
): readonly HsonHighlight[] {
  const {text} = revision.input;
  const host = revision.host;
  if (host === undefined) return [];
  const {tags, calls} = host;
  const result: HsonHighlight[] = [];
  const sources = [...tags.sources, ...tags.interpolated, ...tags.incompleteSchemas, ...tags.incompleteQueries,
    ...tags.incompleteContainers, ...tags.incompleteEvents, ...calls.interpolated];
  for (const source of sources) {
    const holes = "substitutionRanges" in source ? source.substitutionRanges : [];
    const kind = "authoringKind" in source ? source.authoringKind : undefined;
    const context: Context = kind === "document" || kind === "part" ? "document" : kind === "data" ? "data" : "base";
    for (const sourceToken of region_highlights(grammar, revision, source.bodyRange, kind, holes, reuseEvent, eventConflicts)) {
      const token = { ...sourceToken, context: sourceToken.context ?? context };
      let start = source.bodyRange.start + token.range.start;
      const end = source.bodyRange.start + token.range.end;
      for (const hole of holes) {
        if (hole.end <= start || hole.start >= end) continue;
        if (start < hole.start) result.push({ ...token, range: { start, end: hole.start } });
        start = Math.max(start, hole.end);
      }
      if (start < end) result.push({ ...token, range: { start, end } });
    }
  }
  for (const source of calls.sources) {
    // Followed constants may support diagnostics without owning an editor island.
    if (source.literalRange.start < source.callRange.start || source.literalRange.end > source.callRange.end) continue;
    for (const token of hson_literal_highlights(grammar, source.runtimeText)) {
      const range = map_static_hson_range(source, token.range);
      if (range !== undefined) for (const piece of physical_line_ranges(text, range)) result.push({ ...token, range: piece });
    }
  }
  return result.sort((a, b) => a.range.start - b.range.start);
}

/** A cooked token can cover authored line continuations. Keep its mapped span,
 * but emit only nonempty physical-line pieces accepted by semantic builders. */
function* physical_line_ranges(text: string, range: HostSourceRange): Generator<HostSourceRange> {
  let start = range.start;
  for (const newline of text.slice(range.start, range.end).matchAll(/\r\n|\r|\n/g)) {
    const end = range.start + newline.index;
    if (start < end) yield { start, end };
    start = end + newline[0].length;
  }
  if (start < range.end) yield { start, end: range.end };
}

/** Retain exact host offsets while TextMate receives one physical line at a time. */
function* physical_lines(text: string): Generator<Readonly<{ line: string; width: number }>> {
  let start = 0;
  for (const match of text.matchAll(/\r\n|\r|\n/g)) {
    const end = match.index;
    yield { line: text.slice(start, end), width: end - start + match[0].length };
    start = end + match[0].length;
  }
  yield { line: text.slice(start), width: text.length - start };
}
