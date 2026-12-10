import { structural_maintained_references } from "./structural-editing.js";
import { tokenize_hson } from "../../../src/api/transform/parsers/tokenize-hson.js";
import { observe_authored_query } from "../../../src/internal/authored-queries.js";
import { authored_event_completion_checkpoint } from "../../../src/internal/hson-declarative.js";
import { observe_hson_schema_source } from "../../../src/internal/hson-schema/authored/editor-source.js";
import * as messages from "./diagnostic-messages.js";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { Registry, INITIAL, parseRawGrammar, type IGrammar } from "vscode-textmate";
import { loadWASM, OnigScanner, OnigString } from "vscode-oniguruma";
import { discover_hson_tagged_templates } from "../../../src/internal/embedded-hson/discover-hson-tagged-templates.js";
import type { HostSourceRange } from "../../../src/internal/embedded-hson/embedded-hson-source.js";
import { discover_static_from_hson_sources } from "../../../src/internal/embedded-hson/discover-static-from-hson-sources.js";
import { map_static_hson_range, static_hson_literal_correspondence } from "../../../src/internal/embedded-hson/static-hson-source.js";
import { raw_hson_template_literal } from "../../../src/internal/trusted-schema-diagnostics/interpolation-source.js";
import { EventBodyCache, type ReuseEventBody } from "./event-body-cache.js";
import { event_token_type, schema_token_classification, hsonTypeForScope, hsonModifiersForScopes, type HsonTokenType } from "./appearance-internals.js";

import { binding_highlights, overlay_binding_highlights, type BindingSnapshot } from "./binding-intelligence.js";

export { hsonTokenScopes } from "./appearance-internals.js";
export type HsonHighlight = Readonly<{ range: HostSourceRange; type: HsonTokenType; scannerName?: true; scopes: readonly string[]; modifiers: readonly string[] }>;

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

function declarationPieces(body: string, boundaries: readonly number[], start: number, end: number, type: HsonTokenType, colonType: HsonTokenType): HsonHighlight[] {
  const pieces: HsonHighlight[] = [];
  let cursor = start;
  for (let i = start; i <= end; i++) {
    if (i !== end && body[i] !== ":") continue;
    if (cursor < i && boundaries[cursor] !== undefined && boundaries[i] !== undefined)
      pieces.push({ range: { start: boundaries[cursor]!, end: boundaries[i]! }, type, scopes: [], modifiers: [] });
    if (i < end && boundaries[i] !== undefined && boundaries[i + 1] !== undefined)
      pieces.push({ range: { start: boundaries[i]!, end: boundaries[i + 1]! }, type: colonType, scopes: [], modifiers: [] });
    cursor = i + 1;
  }
  return pieces;
}

function event_highlights(grammar: IGrammar, body: string, prefixLength: number): readonly HsonHighlight[] {
  const prefix = raw_hson_template_literal(body, { start: 0, end: prefixLength });
  const overlay: HsonHighlight[] = (authored_event_completion_checkpoint(prefix.raw)?.spans ?? []).flatMap(({ role, start, end }) => {
    const type = event_token_type(role);
    if (type === undefined) return [];
    if (role === "head") return declarationPieces(prefix.raw, prefix.boundaries, start, end, type, "hsonEventDeclarationColon");
    const a = prefix.boundaries[start], b = prefix.boundaries[end];
    if (a === undefined || b === undefined) return [];
    return [...physical_line_ranges(body, { start: a, end: b })].map(range => ({ range, type, scopes: [], modifiers: [] }));
  });
  return overlay_binding_highlights(hson_literal_highlights(grammar, body, false), overlay);
}

export function contextual_event_highlights(grammar: IGrammar, snapshot: BindingSnapshot, starts: readonly number[]): readonly HsonHighlight[] {
  const { text } = snapshot.document;
  const tokens: HsonHighlight[] = [];
  for (const start of starts) {
    const literal = snapshot.eventCandidates?.get(start);
    if (!literal) continue;
    const source = static_hson_literal_correspondence(text, literal.getSourceFile(), literal);
    if (!source) continue;
    for (const token of event_highlights(grammar, source.runtimeText, source.runtimeText.length)) {
      const range = map_static_hson_range(source, token.range);
      if (range) for (const piece of physical_line_ranges(text, range)) tokens.push({ ...token, range: piece });
    }
  }
  return tokens.sort((a, b) => a.range.start - b.range.start);
}

function schema_highlights(grammar: IGrammar, body: string, prefixLength = body.length): readonly HsonHighlight[] {
  const prefix = raw_hson_template_literal(body, { start: 0, end: prefixLength });
  const overlay: HsonHighlight[] = observe_hson_schema_source(prefix.raw).spans.flatMap(({ role, start, end }) => {
    const token = schema_token_classification(role);
    if (token === undefined) return [];
    if (role === "head") return declarationPieces(prefix.raw, prefix.boundaries, start, end, token.type, "hsonSchemaDeclarationColon");
    const a = prefix.boundaries[start], b = prefix.boundaries[end];
    if (a === undefined || b === undefined) return [];
    return [...physical_line_ranges(body, { start: a, end: b })].map(range => ({ range, ...token, scopes: [] }));
  });
  return overlay_binding_highlights(hson_literal_highlights(grammar, body, false), overlay);
}

function query_highlights(body: string, prefixLength: number): readonly HsonHighlight[] {
  const literal = raw_hson_template_literal(body, { start: 0, end: prefixLength });
  return observe_authored_query(literal.raw).flatMap(({ role, start, end }) => {
    if (role === "reference") return [];
    const a = literal.boundaries[start], b = literal.boundaries[end];
    if (a === undefined || b === undefined) return [];
    const type: HsonTokenType = role === "operator" ? "hsonOperator" : role === "local" ? "hsonProperty" : "hsonKeyword";
    return [...physical_line_ranges(body, { start: a, end: b })].map(range => ({ range, type, scopes: [], modifiers: [] }));
  });
}

function maintained_highlights(body: string, mode: "query" | "document", holes: readonly HostSourceRange[]): HsonHighlight[] {
  const tokens: HsonHighlight[] = [];
  const add = (start: number, end: number, type: HsonTokenType) => {
    for (const range of physical_line_ranges(body, { start, end })) tokens.push({ range, type, scopes: [], modifiers: [] });
  };
  for (const reference of structural_maintained_references(body, mode, holes)) {
    const { start, end, addressStart, addressEnd, pathStart, pathOpenEnd, pathClose, pathCloseEnd, closingStart } = reference;
    if (closingStart === undefined) continue;
    add(start, start + 1, "hsonOperator");
    add(start + 1, addressStart, "hsonDelimiter");
    add(addressStart, addressEnd, "hsonType");
    if (pathOpenEnd !== undefined && pathClose !== undefined && pathCloseEnd !== undefined) {
      add(pathStart, pathOpenEnd, "hsonDelimiter");
      add(pathOpenEnd, pathClose, "hsonProperty");
      add(pathClose, pathCloseEnd, "hsonDelimiter");
    }
    add(closingStart, end, "hsonDelimiter");
  }
  return tokens;
}

type HighlightDiscovery = Pick<BindingSnapshot, "tags" | "calls" | "eventHighlights">;

export function hson_highlights(grammar: IGrammar, fileName: string, text: string,
  discovery?: HighlightDiscovery): readonly HsonHighlight[] {
  const caches = discovery?.eventHighlights;
  if (caches === undefined) return scan_highlights(grammar, fileName, text, discovery);
  let cache = caches.get(grammar);
  if (cache === undefined) caches.set(grammar, cache = new EventBodyCache());
  return cache.scan(reuse => scan_highlights(grammar, fileName, text, discovery, reuse));
}

function scan_highlights(grammar: IGrammar, fileName: string, text: string,
  discovery?: HighlightDiscovery, reuseEvent?: ReuseEventBody<readonly HsonHighlight[]>,
): readonly HsonHighlight[] {
  const tags = discovery?.tags ?? discover_hson_tagged_templates(fileName, text);
  const calls = discovery?.calls ?? discover_static_from_hson_sources(fileName, text);
  const result: HsonHighlight[] = [];
  const noHoles: readonly HostSourceRange[] = [];
  const interpolated = tags.interpolated.map(source => ({ source, holes: source.substitutionRanges }));
  const islands = [...tags.sources.map(source => ({ source, holes: noHoles })),
    ...interpolated,
    ...tags.incompleteSchemas.map(source => ({ source, holes: noHoles })),
    ...tags.incompleteQueries.map(source => ({ source, holes: noHoles })),
    ...tags.incompleteEvents.map(source => ({ source, incomplete: true, holes: "substitutionRanges" in source ? source.substitutionRanges : noHoles })),
    ...calls.interpolated.map(source => ({ source, holes: source.substitutionRanges }))];
  for (const island of islands) {
    const { source, holes } = island;
    // Omit expressions from grammar input and output, retaining UTF-16 offsets.
    // Hole newlines are JavaScript trivia, not Hson string boundaries. Mask them
    // too so TextMate sees the literal segments in their original Hson context.
    // This is coloring only, never a parse/admission candidate.
    let body = "", offset = source.bodyRange.start;
    for (const hole of holes) {
      // Discovery owns JavaScript boundaries. Leave both punctuation and
      // expression contents to the TypeScript editor's native highlighting.
      const masked = text.slice(hole.start, hole.end).replace(/[\s\S]/g, " ");
      // Retain only an inert interpolation boundary so a selector containing a
      // native TS hole cannot look like a static Library/member coordinate.
      // The entire hole, including these sentinels, is omitted from output.
      const closed = text[hole.end - 1] === "}";
      body += text.slice(offset, hole.start) + "${" + (closed ? masked.slice(2, -1) + "}" : masked.slice(2));
      offset = hole.end;
    }
    body += text.slice(offset, source.bodyRange.end);
    const kind = "authoringKind" in source ? source.authoringKind : undefined;
    // The observer stops at the first real JS hole. The lexical fallback can
    // still color subsequent literal portions, with all holes omitted from output.
    const prefixLength = (holes[0]?.start ?? source.bodyRange.end) - source.bodyRange.start;
    let tokens = kind === "schema" ? schema_highlights(grammar, body, prefixLength)
      : kind !== "event" ? hson_literal_highlights(grammar, body, kind !== "query") : reuseEvent === undefined
      ? event_highlights(grammar, body, prefixLength)
      : reuseEvent(JSON.stringify(["incomplete" in island, holes.map(hole => [
        hole.start - source.bodyRange.start, hole.end - source.bodyRange.start,
      ]), body]), () => event_highlights(grammar, body, prefixLength));
    if (kind === "query") tokens = overlay_binding_highlights(tokens, query_highlights(body, prefixLength));
    if (kind === "query" || kind === "document") tokens = overlay_binding_highlights(tokens, maintained_highlights(body, kind,
      holes.map(hole => ({ start: hole.start - source.bodyRange.start, end: hole.end - source.bodyRange.start }))));
    for (const token of tokens) {
      let start = source.bodyRange.start + token.range.start;
      const end = source.bodyRange.start + token.range.end;
      // A grammar token may span a masked hole; publish only literal pieces.
      for (const hole of holes) {
        if (hole.end <= start || hole.start >= end) continue;
        if (start < hole.start) result.push({ ...token, range: { start, end: hole.start } });
        start = Math.max(start, hole.end);
      }
      if (start < end) result.push({ ...token, range: { start, end } });
    }
  }
  for (const source of calls.sources) {
    // Highlight only literals written directly inside the recognized call.
    // Static diagnostic discovery may trace a same-scope const to its earlier
    // declaration, but that declaration is not itself an explicit host region.
    if (source.literalRange.start < source.callRange.start || source.literalRange.end > source.callRange.end) continue;
    for (const token of hson_literal_highlights(grammar, source.runtimeText)) {
      const range = map_static_hson_range(source, token.range);
      if (range !== undefined) for (const piece of physical_line_ranges(text, range)) {
        result.push({ ...token, range: piece });
      }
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
