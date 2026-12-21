import type { IGrammar } from "vscode-textmate";
import { embedded_binding_highlights, hson_literal_highlights, raw_regional_highlights, type HsonHighlight } from "./highlighting.js";
import { HsonBindingCache, binding_highlights, overlay_binding_highlights, type BindingDocument, type BindingSnapshot, type EventConflicts } from "./binding-intelligence.js";
import { mixed_source_revision, type SourceRevision } from "./source-revision.js";
import { isConstruct, type ColonRole, type Construct, type Context } from "./appearance-constructs.js";
import { legacyOrigins } from "./appearance-legacy-origins.js";
import { delimiterConstruct, type DelimiterDepth } from "./delimiter-depth.js";
import { markdown_hson_fence_regions } from "./markdown-fence-marker.js";

import { roleCatalog, type Family } from "./appearance-model.js";
import { syntaxExamplePath, tokenAppearancePaths, segmentBindings } from "./appearance-bindings.js";
export { appearanceColor } from "./appearance-model.js";
export const appearanceRoles = Object.keys(roleCatalog);
export type AppearanceRole = string;
export type AppearanceColors = Record<string,string>;
export type AppearanceSpan = Readonly<{inspection?: Omit<ConstructSpan, "range">; role: string; family: Family; range: {start:number;end:number}; construct?: Construct; foregroundFrom?: Construct; context?: Context}>;
export function isAppearanceRole(value: unknown): value is string {return typeof value === 'string' && Object.hasOwn(roleCatalog,value);}
function roleFor(token: HsonHighlight): string | undefined {
  if (token.type === 'hsonDeclaration') return 'part.declaration';
  if (token.type === 'hsonPartDeclarationColon') return 'part.declarationColon';
  if (token.type === 'hsonString' && token.scopes.includes('string.unquoted.attribute-value.hson')) return 'value.attributeString';
  const selector = [token.type,...token.modifiers].join('.');
  return segmentBindings.find(s=>s.selector===selector)?.id ?? syntaxExamplePath(token.scopes) ?? tokenAppearancePaths[token.type];
}

/** The shared binding snapshot is scoped to the current document text. */
export class AppearanceSpanCache {
  private readonly constructs = new Map<string, { snapshot: BindingSnapshot; family: Family; spans: readonly ConstructSpan[] }>();
  private readonly entries = new Map<string, { snapshot: BindingSnapshot; family: Family; spans: readonly AppearanceSpan[] }>();
  constructor(private readonly bindings = new HsonBindingCache()) {}
  clear(): void { this.entries.clear(); this.constructs.clear(); }
  forget(uri: string): void { this.entries.delete(uri); this.constructs.delete(uri); }
  get(grammar: IGrammar, document: BindingDocument, family: Family = 'all'): readonly AppearanceSpan[] {
    const snapshot = this.bindings.get(document);
    const previous = this.entries.get(document.uri);
    if (previous?.snapshot === snapshot && previous.family === family) return previous.spans;
    const { text, languageId } = document;
    const legacyTokens = (source: string, revision?: SourceRevision, hostOffset = 0) => {
      const lexical = hson_literal_highlights(grammar, source);
      if (!source.includes("hson:")) return lexical;
      return overlay_binding_highlights(lexical, regionalTokens(grammar, source, family, revision, snapshot.eventConflicts, hostOffset)
        .filter(token => token.queryBinding || token.bindingDeclaration || token.foregroundFrom !== undefined));
    };
    let lexical: readonly HsonHighlight[] = [];
    if (languageId === "hson") lexical = legacyTokens(text, snapshot.revision);
    else if (languageId === "markdown") lexical = markdown_hson_fence_regions(text).flatMap(({ bodyRange }) =>
      legacyTokens(text.slice(bodyRange.start, bodyRange.end), undefined, bodyRange.start).map(token => ({ ...token,
        range: { start: token.range.start + bodyRange.start, end: token.range.end + bodyRange.start } })));
    const typescript = languageId === "typescript" || languageId === "typescriptreact";
    const tokens = typescript ? embedded_binding_highlights(grammar, snapshot)
      : overlay_binding_highlights(lexical, binding_highlights(snapshot));
    const regions = [...snapshot.tags?.sources ?? [], ...snapshot.tags?.interpolated ?? [], ...snapshot.tags?.incompleteSchemas ?? []];
    const inspected = this.getConstructs(grammar, document, family);
    let inspectedAt = 0;
    const spans: AppearanceSpan[] = tokens.flatMap(token => {
      while (inspected[inspectedAt] && inspected[inspectedAt]!.range.end <= token.range.start) inspectedAt++;
      const candidate = inspected[inspectedAt];
      let inspection: AppearanceSpan["inspection"];
      if (candidate?.range.start === token.range.start && candidate.range.end === token.range.end) {
        const {range, ...description} = candidate;
        inspection = description;
      }
      const construct = token.queryBinding || token.bindingDeclaration || token.foregroundFrom ? token.construct : undefined;
      const foregroundFrom = token.foregroundFrom;
      const role = construct ? legacyOrigins[foregroundFrom ?? construct].preferred : roleFor(token);
      const region = regions.filter(source => source.bodyRange.start <= token.range.start && source.bodyRange.end >= token.range.end)
        .sort((a,b)=>(a.bodyRange.end-a.bodyRange.start)-(b.bodyRange.end-b.bodyRange.start))[0];
      const selected: Family = region?.authoringKind === 'document' ? 'document' : region?.authoringKind === 'data' || region?.authoringKind === 'schema' ? 'data' : family;
      const context = foregroundFrom === "schema.definition" ? undefined : token.foregroundContext ?? token.context;
      const foregroundFamily = context === "base" ? "all" : context;
      return role ? [{ role, range: token.range, family: (construct && foregroundFamily) || selected, construct, foregroundFrom, inspection,
        ...(foregroundFrom === undefined ? {} : {context: token.context ?? "base"}) }] : [];
    });
    this.entries.set(document.uri, { snapshot, family, spans });
    if (this.entries.size > 8) this.entries.delete(this.entries.keys().next().value!);
    return spans;
  }

  getConstructs(grammar: IGrammar, document: BindingDocument, family: Family = "all"): readonly ConstructSpan[] {
    const snapshot = this.bindings.get(document);
    const cached = this.constructs.get(document.uri);
    if (cached?.snapshot === snapshot && cached.family === family) return cached.spans;
    const { text, languageId } = document;
    const tokens = languageId === "typescript" || languageId === "typescriptreact" ? embedded_binding_highlights(grammar, snapshot)
      : overlay_binding_highlights(languageId === "hson" ? regionalTokens(grammar, text, family, snapshot.revision, snapshot.eventConflicts)
        : languageId === "markdown" ? markdown_hson_fence_regions(text).flatMap(({bodyRange}) =>
          regionalTokens(grammar, text.slice(bodyRange.start, bodyRange.end), family, undefined, snapshot.eventConflicts, bodyRange.start).map(token => ({...token,
            range: {start: token.range.start + bodyRange.start, end: token.range.end + bodyRange.start}}))) : [],
      binding_highlights(snapshot));
    const spans: ConstructSpan[] = [];
    for (const token of tokens) {
      const construct = constructFor(token, text);
      if (!construct) continue;
      const context = token.context ?? "base";
      const { foregroundFrom, foregroundContext } = token;
      const delimiter = token.delimiter && delimiterConstruct(token.delimiter.role, text.slice(token.range.start, token.range.end)) === construct
        ? token.delimiter : undefined;
      const semanticRole = token.semanticRole ?? (token.modifiers.includes("hsonRead") || foregroundFrom !== undefined
        || construct === "reference.local.content" || construct === "reference.incoming.content" || construct === "schema.reference" ? "use"
        : token.bindingDeclaration || token.queryBinding || construct === "schema.definition" || construct === "iteration.name"
          || construct === "part.receivingArgument" || construct === "query.binding" ? "declaration"
        : construct === "argument.name" ? "argument" : undefined);
      const colonRole = token.colonRole ?? (construct === "punctuation.qualifier"
        ? token.type === "hsonPartDeclarationColon" ? "namespace"
          : token.scopes.includes("punctuation.separator.identity.hson") ? "identity" : "attributeQualifier"
        : undefined);
      const last = spans.at(-1);
      // TextMate may divide one inert payload or comment into several scopes.
      // Punctuation and grammar-bearing ranges stay individually addressable.
      const payload = construct === "value.string" || construct === "value.attributeString" || construct === "comment.line";
      if (payload && last?.construct === construct && last.context === context && last.range.end === token.range.start) {
        spans[spans.length - 1] = {...last, range: {start: last.range.start, end: token.range.end}};
      } else {
        spans.push({ construct, context, delimiter, semanticRole, range: token.range, ...(colonRole === undefined ? {} : {colonRole}),
          ...(foregroundFrom === undefined ? {} : { foregroundFrom, foregroundContext }) });
      }
    }
    this.constructs.set(document.uri, { snapshot, family, spans });
    if (this.constructs.size > 8) this.constructs.delete(this.constructs.keys().next().value!);
    return spans;
  }

}


export type ConstructSpan = Readonly<{
  construct: Construct;
  colonRole?: ColonRole;
  delimiter?: DelimiterDepth;
  semanticRole?: "use" | "declaration" | "argument" | HsonHighlight["semanticRole"];
  foregroundFrom?: Construct;
  foregroundContext?: Context;
  context: Context;
  range: { start: number; end: number };
}>;

const formerOwners: Readonly<Record<string, Construct>> = {
  "part.receivingKind": "binding.kind",
  "reference.selectorOpen": "string.quotes",
  "reference.selectorClose": "string.quotes",
  "part.declarationColon": "punctuation.qualifier",
  "identity.punctuation.marker": "identity.prefix",
  "identity.punctuation.colon": "punctuation.qualifier",
  "punctuation.colon": "punctuation.qualifier",
  "punctuation.tagOpen": "structure.angle",
  "punctuation.tagClose": "structure.angle",
  "punctuation.selfClosingSlash": "structure.elementEnd",
  "punctuation.arrayOpen": "structure.array",
  "punctuation.arrayClose": "structure.array",
  "punctuation.sequenceSeparator": "structure.separator",
  "punctuation.referenceOpen": "reference.braces",
  "punctuation.referenceClose": "reference.braces",
  "punctuation.quoteOpen": "string.quotes",
  "punctuation.quoteClose": "string.quotes",
  "punctuation.attributeQuotes": "attribute.quotes",
  "event.structural": "structure.angle",
  "event.declarationClose": "structure.angle",
  "part.sendingArgument": "argument.name",
  "event.argument": "argument.name",
  "event.qualifier": "binding.kind",
  "event.assignment": "punctuation.assignment",
  "event.separator": "punctuation.qualifier",
  "event.localSigil": "reference.local.marker",
  "event.incomingSigil": "reference.incoming.marker",
  "event.referencePath": "reference.member",
  "event.referencePunctuation": "reference.braces",
  "event.referenceSeparator": "reference.separator",
  "event.referenceBracket": "reference.index",
  "event.referenceOptional": "reference.optional",
  "event.string": "value.string",
  "event.quote": "string.quotes",
  "event.escape": "escape.character",
  "event.number": "value.number",
  "event.boolean": "value.boolean",
  "event.comment": "comment.line",
  "event.dataMember": "data.member",
  "event.outcomeName": "data.member",
  "event.dataValue": "value.null",
};

function constructFor(token: HsonHighlight, text: string): Construct | undefined {
  const context = token.context;
  const { start, end } = token.range;
  const value = text.slice(start, end);
  const role = roleFor(token);
  const scoped = (scope: string) => token.scopes.includes(scope);
  if ((context === "data" || token.uncertainText) && scoped("string.quoted.double.hson") && role !== "escape.character" && role !== "invalid.character") {
    return token.type === "hsonQuote" ? "string.quotes" : "value.string";
  }
  if (token.construct !== undefined) return token.construct;
  if (token.type === "hsonPartDeclarationColon") return "punctuation.qualifier";
  if (token.type === "hsonQuote") return role === "punctuation.attributeQuotes" ? "attribute.quotes" : "string.quotes";
  if (scoped("constant.numeric.index.hson") && !token.uncertainText) return "reference.index";
  if (scoped("punctuation.definition.attribute.shorthand.hson") || scoped("entity.other.attribute-name.shorthand.hson")
    || scoped("entity.other.attribute-name.custom-property.hson")) return "attribute.name";
  if (scoped("keyword.declaration.part.hson") && context !== "data") return value === "part" ? "part.declaration" : "declaration.prefix";
  if (role === "element.name") return context === "data" ? "data.member"
    : context === "document" && value.replace(/^'|'$/g, "").toLowerCase() === "hson-part" ? "part.invocation" : "element.name";
  if (role === "value.primitive") {
    if (value === "true" || value === "false") return "value.boolean";
    if (value === "null") return "value.null";
    return;
  }
  if (role === "identity.punctuation.marker" || role === "identity.punctuation.colon") {
    if (value === "@" && text[end] === ":") return "identity.prefix";
    if (value === ":" && text[start - 1] === "@") return "punctuation.qualifier";
    return;
  }
  if (context === "document" && (scoped("keyword.other.directive.hson") || scoped("keyword.control.iteration.hson")
    || scoped("entity.other.attribute-name.sending.hson") || scoped("entity.other.attribute-name.receiving.hson"))) {
    if (value === ":") return "punctuation.qualifier";
    return scoped("meta.attribute.qualifier.hson") ? "attribute.qualifier" : "attribute.name";
  }
  if (token.type === "hsonReference" && value === "?") return "reference.optional";
  return formerOwners[role ?? ""] ?? (isConstruct(role) ? role : undefined);
}

const regionalHighlights = new WeakMap<SourceRevision, WeakMap<IGrammar, Map<string, readonly HsonHighlight[]>>>();

export function regionalTokens(grammar: IGrammar, text: string, family: Family,
  revision = mixed_source_revision(text), eventConflicts?: EventConflicts, hostOffset = 0): readonly HsonHighlight[] {
  let byGrammar = regionalHighlights.get(revision);
  if (byGrammar === undefined) regionalHighlights.set(revision, byGrammar = new WeakMap());
  let byFamily = byGrammar.get(grammar);
  if (byFamily === undefined) byGrammar.set(grammar, byFamily = new Map());
  const key = eventConflicts?.size ? family + "/" + hostOffset : family;
  const cached = byFamily.get(key);
  if (cached !== undefined) return cached;
  const baseline: Context = family === "all" ? "base" : family;
  const regions = revision.regions;
  const tokens: HsonHighlight[] = [];
  let end = 0;
  const append = (start: number, stop: number, kind: Parameters<typeof raw_regional_highlights>[2], context: Context, trivia = false) => {
    const body = text.slice(start, stop);
    const local = trivia ? hson_literal_highlights(grammar, body, false)
      : raw_regional_highlights(grammar, body, kind, revision, {start, end: stop}, eventConflicts, hostOffset);
    for (const sourceToken of local) {
      const inertString = (context === "data" || kind === "common" && context === "base")
        && sourceToken.scopes.includes("string.quoted.double.hson")
        && sourceToken.type !== "hsonEscape" && sourceToken.type !== "hsonInvalid" && sourceToken.type !== "hsonQuote";
      const token: HsonHighlight = inertString ? { ...sourceToken, type: "hsonString", modifiers: ["hsonContent"] } : sourceToken;
      tokens.push({ ...token, ...(kind === "common" && context === "base" ? {uncertainText: true as const} : {}), context: token.context ?? context, range: {start: start + token.range.start, end: start + token.range.end} });
    }
  };
  for (const region of regions) {
    if (end < region.start) append(end, region.start, "common", baseline, true);
    const context = region.kind === "part" || region.kind === "document" ? "document"
      : region.kind === "data" ? "data" : region.kind === "common" ? baseline : "base";
    append(region.start, region.end, region.kind, context);
    end = region.end;
  }
  if (end < text.length) append(end, text.length, "common", baseline, true);
  const result = Object.freeze(tokens);
  byFamily.set(key, result);
  return result;
}
