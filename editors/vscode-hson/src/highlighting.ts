import { inline_part_event_regions } from "../../../src/api/transform/parsers/tokenize-hson.js";
import { scan_part_reference, part_argument_name, part_iterator_declaration, is_part_receiving_attribute, is_part_parameter_name, PART_DECLARATION } from "../../../src/internal/part-placeholder.js";
import type { Construct, Context } from "./appearance-constructs.js";
import { structural_maintained_references } from "./structural-editing.js";
import { tokenize_hson, tokenize_authored_document_library } from "../../../src/api/transform/parsers/tokenize-hson.js";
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
export type HsonHighlight = Readonly<{ range: HostSourceRange; type: HsonTokenType; scannerName?: true; uncertainText?: true; construct?: Construct; foregroundFrom?: Construct; queryBinding?: true; context?: Context; scopes: readonly string[]; modifiers: readonly string[] }>;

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
function documentOwnership(tokens: readonly HsonHighlight[], source: string): readonly HsonHighlight[] {
  if (!source.includes(":")) return tokens;
  const owners = new Map<number, {end: number; construct: Construct}>();
  const assign = (start: number, end: number, construct: Construct) => { if (start < end) owners.set(start, {end, construct}); };
  let governed = false, definition = false, connector = false, depth = 0;
  let headerStart = -1, observedAttributes = 0;
  const assignName = (name: string, start: number): void => {
    const colon = name.indexOf(":");
    if (colon < 0) return;
    const split = start + colon;
    if (connector && part_argument_name(name)) {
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
  try {
    tokenize_authored_document_library(source, {
      recordToken(token) {
        if (token.kind === "OPEN") depth++;
        else if (token.kind === "CLOSE" && --depth <= 0) { depth = 0; governed = false; }
      },
      recordAttribute() {},
      pendingAttributeValue: assignName,
      elementHeader(tag, range, attributes) {
        if (headerStart !== range.start) {
          headerStart = range.start;
          observedAttributes = 0;
          definition = false;
          connector = tag.toLowerCase() === "hson-part";
        }
        if (!definition && !connector && depth === 0
          && attributes.slice(observedAttributes).some(attr => attr.name === PART_DECLARATION && attr.value === undefined)) {
          definition = governed = true;
          observedAttributes = 0;
        }
        for (const attr of attributes.slice(observedAttributes)) {
          const { name, value, start: { index: start } } = attr;
          if (governed && name === "part:optional" && !value) {
            assign(start, start + name.length, "part.directive");
            continue;
          }
          const colon = name.indexOf(":");
          if (colon < 0) continue;
          const split = start + colon;
          if (governed && value && (name.startsWith("for:") || name.startsWith("per:"))) {
            try { part_iterator_declaration(name, value.text); } catch { continue; }
            assign(start, split, "iteration.keyword");
            let at = split;
            for (const segment of name.slice(colon + 1).split(":")) {
              assign(at, ++at, "punctuation.qualifier");
              assign(at, at + segment.length, "iteration.name");
              at += segment.length;
            }
          } else assignName(name, start);
        }
        observedAttributes = attributes.length;
      },
    }, { slots: [], substitutions: [] });
  } catch { /* Preserve observations from the recognized header prefix. */ }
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

export function event_highlights(grammar: IGrammar, body: string, prefixLength = body.length): readonly HsonHighlight[] {
  const prefix = raw_hson_template_literal(body, { start: 0, end: prefixLength });
  const observed = authored_event_completion_checkpoint(prefix.raw);
  let root: Construct = "reference.local.content";
  let dataAt = 0;
  const overlay: HsonHighlight[] = (observed?.spans ?? []).flatMap(({ role, start, end }) => {
    const type = event_token_type(role);
    if (type === undefined) return [];
    if (role === "head") return declarationPieces(prefix.raw, prefix.boundaries, start, end, type, "hsonEventDeclarationColon", "event.head");
    const a = prefix.boundaries[start], b = prefix.boundaries[end];
    if (a === undefined || b === undefined) return [];
    if (role === "localSigil" || role === "incomingSigil") root = role === "localSigil" ? "reference.local.content" : "reference.incoming.content";
    while ((observed?.dataRanges[dataAt]?.end ?? Infinity) <= start) dataAt++;
    const data = observed?.dataRanges[dataAt];
    const context: Context = data && data.start < start && (end < data.end || prefix.raw[data.end - 1] !== "}" && end === data.end) ? "data" : "base";
    const tokenText = prefix.raw.slice(start, end);
    const construct: Construct | undefined = role === "referenceRoot" ? root
      : role === "referencePunctuation" && (tokenText === "(" || tokenText === ")") ? "event.operation"
      : role === "dataPunctuation" ? tokenText === "{" || tokenText === "}" ? "event.dataPunctuation"
        : tokenText === "<" || tokenText === ">" ? "structure.angle" : "structure.array"
      : role === "quote" && context === "data" ? "string.quotes" : undefined;
    return [...physical_line_ranges(body, { start: a, end: b })].map(range => ({ range, type, construct, context, scopes: [], modifiers: [] }));
  });
  const lexical = hson_literal_highlights(grammar, body, false).map(token => ({ ...token, context: "base" as const }));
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
  const tokens = overlay_binding_highlights(overlay_binding_highlights(lexical, inner), overlay);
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
    for (const token of event_highlights(grammar, source.runtimeText, source.runtimeText.length)) {
      const range = map_static_hson_range(source, token.range);
      if (range) for (const piece of physical_line_ranges(text, range)) tokens.push({ ...token, range: piece });
    }
  }
  return tokens.sort((a, b) => a.range.start - b.range.start);
}

export function schema_highlights(grammar: IGrammar, body: string, prefixLength = body.length): readonly HsonHighlight[] {
  const prefix = raw_hson_template_literal(body, { start: 0, end: prefixLength });
  const observed = observe_hson_schema_source(prefix.raw).spans;
  const literalOperands = observed.filter(span => span.role === "bodyOperand");
  const overlay: HsonHighlight[] = observed.flatMap(({ role, start, end }) => {
    if (role === "bodyOperand") return [];
    const token = schema_token_classification(role);
    if (token === undefined) return [];
    if (role === "head") return declarationPieces(prefix.raw, prefix.boundaries, start, end, token.type, "hsonSchemaDeclarationColon", "schema.declaration");
    const a = prefix.boundaries[start], b = prefix.boundaries[end];
    if (a === undefined || b === undefined) return [];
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
  const refined = overlay_binding_highlights(overlay, lexical.filter(token =>
    token.type === "hsonEscape" || token.type === "hsonInvalid"));
  return overlay_binding_highlights(lexical, refined);
}

const queryRoles = {
  binding: "query.binding", kind: "binding.kind", qualifier: "punctuation.qualifier",
  iterator: "iteration.keyword", iterationName: "iteration.name", operation: "query.operation", condition: "query.condition",
  operator: "query.operator", predicate: "query.predicate", local: "reference.local.content",
} as const satisfies Record<string, Construct>;

function query_highlights(body: string, prefixLength: number): readonly HsonHighlight[] {
  const { raw, boundaries } = raw_hson_template_literal(body, { start: 0, end: prefixLength });
  return observe_authored_query(raw, "construct").flatMap(({ role, start, end, binding }) => {
    if (role === "reference") return [];
    const foregroundFrom = binding === undefined ? undefined : queryRoles[binding];
    if (role === "head") return declarationPieces(raw, boundaries, start, end, "hsonKeyword", "hsonKeyword", "query.head");
    const a = boundaries[start], b = boundaries[end];
    if (a === undefined || b === undefined) return [];
    if (role === "read") {
      const tokens: HsonHighlight[] = [];
      scan_part_reference(raw, start, true, (segment, from, to) => {
        const construct: Construct = segment === "sigil" ? "reference.local.marker"
          : segment === "root" ? "reference.local.content"
          : segment === "punctuation" || segment === "close" ? reference_punctuation(raw[from]!)
          : "reference.member";
        const range = { start: boundaries[from]!, end: boundaries[to]! };
        for (const piece of physical_line_ranges(body, range)) {
          tokens.push({ range: piece, type: "hsonProperty", construct, scopes: [], modifiers: [],
            ...(segment === "root" ? { queryBinding: true, foregroundFrom } : {}) });
        }
      });
      return tokens;
    }
    const type: HsonTokenType = role === "operator" || role === "operation" ? "hsonOperator"
      : role === "predicate" ? "hsonString" : role === "kind" ? "hsonReceiving" : "hsonProperty";
    return [...physical_line_ranges(body, { start: a, end: b })].map(range => ({ range, type, construct: queryRoles[role], scopes: [], modifiers: [],
      ...(role === "local" || role === "binding" || role === "iterationName" ? { queryBinding: true, foregroundFrom } : {}) }));
  });
}

function reference_punctuation(character: string): Construct {
  if (character === "." || character === ":") return "reference.separator";
  if (character === "[" || character === "]") return "reference.selector";
  if (character === "?") return "reference.optional";
  return "reference.braces";
}

export function maintained_highlights(body: string, mode: "query" | "document", holes: readonly HostSourceRange[]): HsonHighlight[] {
  const tokens: HsonHighlight[] = [];
  const add = (start: number, end: number, type: HsonTokenType, construct: Construct) => {
    for (const range of physical_line_ranges(body, { start, end })) tokens.push({ range, type, construct, scopes: [], modifiers: [] });
  };
  for (const reference of structural_maintained_references(body, mode, holes)) {
    const { start, end, addressStart, addressEnd, pathStart, pathOpenEnd, pathClose, pathCloseEnd, closingStart, alternativeStart } = reference;
    add(start, start + 1, "hsonOperator", "reference.maintained.marker");
    add(start + 1, addressStart, "hsonDelimiter", "reference.braces");
    add(addressStart, addressEnd, "hsonType", "reference.address");
    if (pathOpenEnd !== undefined) {
      add(pathStart, pathOpenEnd, "hsonDelimiter", "reference.pathDelimiters");
      add(pathOpenEnd, pathClose ?? closingStart ?? end, "hsonProperty", "reference.path");
    }
    if (pathClose !== undefined && pathCloseEnd !== undefined) add(pathClose, pathCloseEnd, "hsonDelimiter", "reference.pathDelimiters");
    if (alternativeStart !== undefined) add(alternativeStart, alternativeStart + 2, "hsonOperator", "query.operator");
    if (closingStart !== undefined) add(closingStart, end, "hsonDelimiter", "reference.braces");
  }
  return tokens.sort((left, right) => left.range.start - right.range.start);
}

/** Raw examples share the same observer overlays as admitted template islands. */
export function raw_regional_highlights(grammar: IGrammar, body: string, kind: import("./raw-regions.js").RegionalKind): readonly HsonHighlight[] {
  if (kind === "event") return event_highlights(grammar, body);
  if (kind === "schema") return schema_highlights(grammar, body);
  const tokens = hson_literal_highlights(grammar, body, kind !== "query");
  if (kind === "query") return overlay_binding_highlights(overlay_binding_highlights(tokens, query_highlights(body, body.length)),
    maintained_highlights(body, "query", []));
  if (kind === "document" || kind === "part") return overlay_binding_highlights(documentOwnership(tokens, body), maintained_highlights(body, "document", []));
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
    ...tags.incompleteContainers.map(source => ({ source, holes: noHoles })),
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
    const kind = "authoringKind" in source ? source.authoringKind === "part" ? "document" : source.authoringKind : undefined;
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
    if (kind === "document") tokens = documentOwnership(tokens, body);
    if ("authoringKind" in source && (source.authoringKind === "part" || source.authoringKind === "document") && holes.length === 0) {
      for (const region of inline_part_event_regions(body)) {
        const event = event_highlights(grammar, body.slice(region.start, region.end), region.end - region.start)
          .map(token => ({...token, range: {start: region.start + token.range.start, end: region.start + token.range.end}}));
        tokens = overlay_binding_highlights(tokens, event);
      }
    }
    if (kind === "query" || kind === "document") tokens = overlay_binding_highlights(tokens, maintained_highlights(body, kind,
      holes.map(hole => ({ start: hole.start - source.bodyRange.start, end: hole.end - source.bodyRange.start }))));
    const context: Context = kind === "document" ? "document" : kind === "data" ? "data" : "base";
    for (const sourceToken of tokens) {
      const token = { ...sourceToken, context: sourceToken.context ?? context };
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
