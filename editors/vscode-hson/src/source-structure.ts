import { read_bare_hson_scalar } from "../../../src/core/hson-number.js";
import type { PredicateSource } from "../../../src/internal/authored-predicate.js";
import { observe_hson_schema_source } from "../../../src/internal/hson-schema/authored/editor-source.js";
import { observe_authored_query, type AuthoredQuerySpan } from "../../../src/internal/authored-queries.js";
import { escape_cross_slot_part_references } from "../../../src/internal/part-scalar-source.js";
import { decode_hson_quoted_source, split_hson_quoted_token } from "../../../src/internal/hson-quoted-source.js";
import { recognize_hson_declaration } from "../../../src/internal/hson-declarative.js";
import { AUTHORED_EVENT_TAG } from "../../../src/core/authored-event-names.js";
import { hson_next_non_trivia, hson_quoted_source, observe_authored_event, observe_element_header, observe_data_value_sites, part_attribute_presentation,
  type DataValueSite, type HsonQuotedSource, type ExecutableSource, type ExecutableApplicationTokens, type ObservedDelimiter } from "../../../src/api/transform/parsers/tokenize-hson.js";
import { raw_hson_template_literal } from "../../../src/internal/trusted-schema-diagnostics/interpolation-source.js";
import { maintained_path_start, maintained_reference_address, scan_maintained_reference_head } from "../../../src/internal/maintained-reference.js";
import { tokenize_maintained_choice } from "../../../src/api/transform/parsers/tokenize-hson.js";
import { part_placeholder_placement_issue, scan_part_reference, type ReferenceSegment } from "../../../src/internal/part-placeholder.js";
import type { HsonEditorMode } from "../../../src/api/transform/parsers/tokenize-hson.js";

export type StructuralRange = Readonly<{start: number; end: number}>;
export type SourceRegionInput = Readonly<{
  bodyRange: StructuralRange;
  protectedRanges: readonly StructuralRange[];
  authoringKind?: HsonEditorMode | "query";
  authoredDocument?: boolean;
  mixedOrdinary?: boolean;
  event?: object;
  executableData?: readonly ExecutableApplicationTokens[];
}>;

/** Evidence for the association between a physical opener and its endpoint. */
export type DelimiterEvidence = "reader" | "physical" | "provisional" | "expected" | "unknown";
export type EditingCloser = ">" | "/>" | "]" | "»" | "}" | ")";
export type EditingFrame = { start: number; opener: "<" | "[" | "«" | "{" | "("; end?: number; closer?: EditingCloser;
  contentStart?: number; attributeSyntax?: true; tag?: string; partDefinition?: true;
  role?: "attachment" | "application" | "arguments" | "action" | "eventData" | "predicate" | "reference";
  owner?: number; parent?: number; depth?: number;
  nameRange?: StructuralRange; alternativeStart?: number; observedEnd?: number;
  interrupted?: true; interruptionAt?: number; recoveredOpen?: true; closeEvidence?: DelimiterEvidence;
  authoredCloser?: true;
};
type PathSegment = StructuralRange & {role: "path" | "index" | "dot" | "quote" | "escape" | "key"};

export type EditingReference = Readonly<{
  start: number; end: number; addressStart: number; addressEnd: number; pathStart: number;
  openEnd?: number; pathOpenEnd?: number; pathClose?: number; pathCloseEnd?: number; closingStart?: number; alternativeStart?: number;
  pathEvidence?: DelimiterEvidence; closeEvidence?: DelimiterEvidence;
  pathSegments?: readonly PathSegment[];
  fallbackSegments?: readonly (StructuralRange & {role: "quote" | "text" | "escape" | "number" | "boolean" | "null"})[];
}>;
export type SourcePair = Readonly<{
  open?: StructuralRange; close?: StructuralRange;
  role: "angle" | "array" | "brace" | "attachment" | "application" | "arguments" | "action" | "eventData" | "predicate" | "path" | "reference";
  owner: number; depth: number;
  /** Reached interior before a recovery boundary. This supplies no closer. */
  reachedEnd?: number;
  evidence: DelimiterEvidence;
}>;
export type SourceEvent = Readonly<{
  range: StructuralRange; attachment?: number; scope: number;
  complete: boolean;
  confidence: "framed" | "prefix";
  literal: ReturnType<typeof raw_hson_template_literal>;
  observation: ReturnType<typeof observe_authored_event>;
}>;
type LocalReference = Readonly<StructuralRange & {
  quoted?: true;
  segments: readonly Readonly<StructuralRange & {role: ReferenceSegment | "quote" | "escape"}>[];
}>;
type LexicalToken = Readonly<StructuralRange & {kind: "word" | "quoted" | "reference" | "punctuation"}>;
export type EditingLayout = Readonly<{ frames: readonly Readonly<EditingFrame>[];
  protectedRanges: readonly Readonly<StructuralRange & {openEnd?: true}>[];
  references: readonly EditingReference[]; maintainedSigils: ReadonlySet<number>;
  quotes: readonly Readonly<StructuralRange & {closed: boolean; embedded: readonly StructuralRange[]}>[];
  querySpans?: readonly AuthoredQuerySpan[];
  schema?: ReturnType<typeof observe_hson_schema_source>;
  localReferences: readonly LocalReference[]; events: readonly SourceEvent[]; pairs: readonly SourcePair[];
  eventDataSites: readonly Readonly<{start: number; end: number; qualifier: string;
    occupancy: "empty" | "occupied" | "unknown"; open?: number; uncertainClose?: number}>[];
  headers: readonly DocumentHeaderName[];
  elementHeaders: ReadonlyMap<number, Header>;
  applications: readonly Readonly<{origin: number; source: ExecutableSource}>[];
  tokens: readonly LexicalToken[];
  trivia: readonly Readonly<StructuralRange & {kind: "whitespace" | "comment"}>[];
  valueSites: readonly DataValueSite[];
  attachmentSites: readonly Readonly<StructuralRange & {kind: "event" | "event-brace" | "style" | "data" | "predicate"}>[];
  checkpoints: readonly Readonly<{offset: number; expected: "operand" | "argument" | "closer"; owner: number}>[];
}>;

/** The editor can recognize a path opener or closer before its keys are valid. */
function editingReference(text: string, start: number, limit: number): EditingReference {
  limit = Math.min(limit, start + 8192);
  const address = maintained_reference_address(text, start, limit);
  const addressEnd = address?.end ?? start + 2;
  const pathStart = maintained_path_start(text, addressEnd, limit);
  const pathSegments: PathSegment[] = [];
  const collect = (role: PathSegment["role"], start: number, end: number) => pathSegments.push({role, start, end});
  const head = scan_maintained_reference_head(text, start, limit, (from, to, closed) =>
    split_hson_quoted_token(text, from, to, closed, (part, a, b) => collect(part === "text" ? "key" : part, a, b)),
  (from, to) => {
    if (text[from] !== '"') collect(/[0-9]/.test(text[from]!) ? "index" : "path", from, to);
    if (text[to] === ".") collect("dot", to, to + 1);
  });
  if (head !== undefined && text[head.end] === "}") {
    const addressStart = maintained_path_start(text, start + 2, addressEnd);
    let pathCloseEnd = head.end;
    while (pathCloseEnd > pathStart && /[ \t\r\n]/.test(text[pathCloseEnd - 1]!)) pathCloseEnd--;
    return { start, end: head.end + 1, addressStart, addressEnd, pathStart,
      ...(text[pathStart] === "«" ? { pathOpenEnd: pathStart + 1, pathClose: pathCloseEnd - 1, pathCloseEnd, pathEvidence: "reader" as const, pathSegments } : {}),
      closingStart: head.end, closeEvidence: "reader" };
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
    ...(closingStart === undefined ? {} : { closingStart, closeEvidence: "provisional" as const }),
    ...(opener !== "«" ? {} : { pathOpenEnd: pathStart + 1, pathSegments }),
    ...(pathClose === undefined ? {} : { pathClose }),
    ...(opener !== "«" || pathClose === undefined ? {} : { pathCloseEnd: pathClose + 1, pathEvidence: pathClose === pathStart + 1 ? "physical" as const : "provisional" as const }) };
}

/** Project each branch as it is recognized, even if a later operand fails. */
function editingReferences(text: string, start: number, limit: number,
  data?: {valueSites: DataValueSite[]; delimiters: ObservedDelimiter[]}): readonly EditingReference[] {
  const direct = editingReference(text, start, limit);
  if (direct.closingStart !== undefined) return [direct];
  const branches = new Map<number, EditingReference>();
  try {
    const reached = tokenize_maintained_choice(text.slice(start, limit), 0, (role, branch, offset) => {
      const at = start + offset;
      if (role === "open") {
        branches.set(branch, branch === 0 ? direct : editingReference(text, at, limit));
        return;
      }
      const reference = branches.get(branch)!;
      branches.set(branch, role === "operator"
        ? {...reference, end: Math.max(reference.end, at + 2), alternativeStart: at, pathEvidence: "reader"}
        : {...reference, end: at + 1, closingStart: at, pathEvidence: "reader", closeEvidence: "reader"});
    }, data);
    for (let owner = reached; owner.alternative !== undefined;) {
      const fallback = owner.alternative;
      if (!("tokens" in fallback)) { owner = fallback; continue; }
      const token = fallback.tokens.length === 1 ? fallback.tokens[0] : undefined;
      if (token?.kind !== "TEXT" || token.quoted) break;
      const scalar = read_bare_hson_scalar(token.raw);
      const role = scalar === null ? "null" : typeof scalar === "number" ? "number" : typeof scalar === "boolean" ? "boolean" : undefined;
      const branch = branches.get(owner.start);
      if (role && branch) branches.set(owner.start, {...branch,
        fallbackSegments: [{role, start: start + fallback.start, end: start + fallback.end}]});
      break;
    }
  } catch { /* Branches observed before failure still belong to this operand. */ }
  return [...branches.values()];
}

export { hson_next_non_trivia as afterEditingTrivia };

type Header = ReturnType<typeof observe_element_header>;

function quotedReferencePosition(quote: number, frames: readonly EditingFrame[], headers: ReadonlyMap<number, Header>,
  attribute: DocumentHeaderName | undefined): boolean {
  const parent = frames.at(-1);
  const tag = parent?.tag;
  if (parent === undefined || tag === undefined) return false;
  const part = frames[0]?.partDefinition === true;
  const contentTags = frames.slice(0, attribute === undefined ? frames.length : -1)
    .flatMap(frame => frame.tag === undefined ? [] : [frame.tag]);
  if (attribute === undefined) {
    const content = headers.get(parent.start)?.contentStart;
    return part && content !== undefined && quote >= parent.start + content
      && part_placeholder_placement_issue(contentTags) === undefined;
  }
  return part_attribute_presentation(tag, attribute.name, part)
    && part_placeholder_placement_issue(contentTags) === undefined;
}

function quotedEditingReferences(text: string, from: number, to: number, embedded: readonly StructuralRange[],
  references: EditingReference[], locals: LocalReference[], sigils: Set<number>, protectedStarts: ReadonlySet<number> | undefined): void {
  const raw = text.slice(from, to);
  if (!/[?^%]/.test(raw)) return;
  const decodedSource = decode_hson_quoted_source(raw, embedded
    .filter(range => range.start >= from && range.end <= to)
    .map(range => ({ start: range.start - from, end: range.end - from })));
  const decoded = decodedSource.value;
  const boundaries = decodedSource.boundaries.map(offset => from + offset);
  for (let at = 0; at < decoded.length; at++) {
    if (protectedStarts?.has(boundaries[at]!)) continue;
    if (decoded[at] === "%" || decoded[at] === "^") {
      if (text[boundaries[at]!] !== decoded[at] || decoded[at + 1] !== "{") continue;
      const segments: Array<LocalReference["segments"][number]> = [];
      const append = (role: LocalReference["segments"][number]["role"], start: number, end: number) =>
        segments.push({role, start: boundaries[start]!, end: boundaries[end]!});
      const match = scan_part_reference(decoded, at, true, (role, start, end, closed) =>
        role === "key" ? split_hson_quoted_token(decoded, start, end, closed === true, (part, from, to) =>
          append(part === "text" ? "key" : part, from, to)) : append(role, start, end));
      if (match !== undefined) {
        locals.push({start: boundaries[at]!, end: boundaries[match.end]!, segments, quoted: true});
        at = match.end - 1;
      }
      continue;
    }
    if (decoded[at] !== "?") continue;
    const start = boundaries[at]!;
    if (text[start] !== "?") continue;
    sigils.add(start);
    if (decoded[at + 1] !== "{") continue;
    const sites: {valueSites: DataValueSite[]; delimiters: ObservedDelimiter[]} = {valueSites: [], delimiters: []};
    const decodedReferences = editingReferences(decoded, at, decoded.length, sites);
    // The choice observer reports its Data delimiters relative to the read.
    // The enclosing presentation still owns the source correspondence.
    const fallbackSegments: NonNullable<EditingReference["fallbackSegments"]>[number][] = [];
    for (const {open, close} of sites.delimiters) {
      const from = at + open;
      if (decoded[from] !== '"' || close === undefined) continue;
      split_hson_quoted_token(decoded, from, at + close + 1, true, (role, start, end) =>
        fallbackSegments.push({role, start: boundaries[start]!, end: boundaries[end]!}));
    }
    for (const [index, reference] of decodedReferences.entries()) {
      const start = boundaries[reference.start]!;
      if (text[start] !== "?") continue;
      sigils.add(start);
      references.push({ start, end: boundaries[reference.end]!, openEnd: boundaries[reference.start + 2]!, addressStart: boundaries[reference.addressStart]!,
        addressEnd: boundaries[reference.addressEnd]!, pathStart: boundaries[reference.pathStart]!,
        pathSegments: reference.pathSegments?.map(({role, start, end}) => ({role, start: boundaries[start]!, end: boundaries[end]!})),
        fallbackSegments: [...(index === 0 ? fallbackSegments : []), ...(reference.fallbackSegments ?? []).map(({role, start, end}) =>
          ({role, start: boundaries[start]!, end: boundaries[end]!}))],
        ...(reference.pathClose === undefined ? {} : { pathClose: boundaries[reference.pathClose]!, pathEvidence: reference.pathEvidence }),
        ...(reference.pathOpenEnd === undefined ? {} : { pathOpenEnd: boundaries[reference.pathOpenEnd]! }),
        ...(reference.pathCloseEnd === undefined ? {} : { pathCloseEnd: boundaries[reference.pathCloseEnd]! }),
        ...(reference.closingStart === undefined ? {} : { closingStart: boundaries[reference.closingStart]!, closeEvidence: reference.closeEvidence }),
        ...(reference.alternativeStart === undefined ? {} : { alternativeStart: boundaries[reference.alternativeStart]! }) });
    }
    at = Math.max(...decodedReferences.map(reference => reference.end)) - 1;
  }
}

/** Feed literal pieces back through the same slot-containment decision as
 * admission. Unknown host bytes contribute no authored grammar. */
function protectedQuotedStarts(text: string, fragments: readonly StructuralRange[], embedded: readonly StructuralRange[]) {
  const starts = new Map<number, number>();
  const slots: number[] = [];
  let raw = "";
  for (const [index, fragment] of fragments.entries()) {
    if (index !== 0) slots.push(raw.length);
    const decoded = decode_hson_quoted_source(text.slice(fragment.start, fragment.end), embedded
      .filter(range => range.start >= fragment.start && range.end <= fragment.end)
      .map(range => ({ start: range.start - fragment.start, end: range.end - fragment.start })));
    for (let at = 0; at < decoded.value.length; at++) {
      const unit = decoded.value[at]!;
      if (decoded.literalSigils.has(at)) {
        raw += "\\u" + unit.charCodeAt(0).toString(16).padStart(4, "0");
      } else {
        if (unit === "?" || unit === "%" || unit === "^") starts.set(raw.length, fragment.start + decoded.boundaries[at]!);
        raw += JSON.stringify(unit).slice(1, -1);
      }
    }
  }
  const result = new Set<number>();
  escape_cross_slot_part_references(raw, slots, slots, false, offset => {
    const start = starts.get(offset);
    if (start !== undefined) result.add(start);
  });
  return result;
}

function lastMatchingFrame(stack: readonly EditingFrame[], matches: (frame: EditingFrame) => boolean,
  before = stack.length): number {
  for (let index = before - 1; index >= 0; index--) {
    if (matches(stack[index]!)) return index;
  }
  return -1;
}

/** Only delimiters and opaque lexical spans matter to a typing gesture. */
export function scan_source_structure(text: string, region: SourceRegionInput,
  literalFor = (range: StructuralRange) => raw_hson_template_literal(text, range)): EditingLayout {
  const frames: EditingFrame[] = [];
  const stack: EditingFrame[] = [];
  const protectedRanges: Array<EditingLayout["protectedRanges"][number]> = [];
  const references: EditingReference[] = [];
  const maintainedSigils = new Set<number>();
  const trivia: Array<EditingLayout["trivia"][number]> = [];
  const tokens: LexicalToken[] = [];
  const token = (start: number, end: number, kind: LexicalToken["kind"]) => {
    if (start === end) return;
    const previous = tokens.at(-1);
    if (kind === "word" && previous?.kind === kind && previous.end === start) {
      tokens[tokens.length - 1] = {start: previous.start, end, kind};
    } else tokens.push({start, end, kind});
  };
  const valueSites: DataValueSite[] = [];
  const attachmentSites: Array<EditingLayout["attachmentSites"][number]> = [];
  const projectValues = (sites: readonly DataValueSite[], origin: number, limit: number) => {
    for (const site of sites) {
      const end = origin + site.end;
      if (end <= limit && !(end === limit && region.protectedRanges.some(hole => hole.start === limit))) {
        valueSites.push({...site, start: origin + site.start, end});
      }
    }
  };
  const checkpoints: Array<EditingLayout["checkpoints"][number]> = [];
  const localReferences: LocalReference[] = [];
  const unmatched: SourcePair[] = [];
  const choiceDelimiters: SourcePair[] = [];
  const eventReferencePairs = new Map<number, SourcePair>();
  const projectChoiceDelimiters = (delimiters: readonly ObservedDelimiter[], origin: number, end: number, owner: number) => {
    for (const {open, close} of delimiters) {
      const start = origin + open;
      const closer = close === undefined ? undefined : origin + close;
      if (start >= end || closer !== undefined && closer >= end) continue;
      if (text[start] === '"') {
        if (closer !== undefined) quotes.push({start, end: closer + 1, embedded: [], closed: true});
        continue;
      }
      if (!"«[<".includes(text[start])) continue;
      choiceDelimiters.push({open: {start, end: start + 1}, close: closer === undefined ? undefined : {start: closer, end: closer + 1},
        role: text[start] === "<" ? "angle" : "array", owner, depth: 0, reachedEnd: closer === undefined ? end : undefined, evidence: closer === undefined ? "expected" : "reader"});
    }
  };
  const events: SourceEvent[] = [];
  const eventDataSites: Array<EditingLayout["eventDataSites"][number]> = [];
  const headerNames: DocumentHeaderName[] = [];
  const applications: Array<EditingLayout["applications"][number]> = [];
  const headers = new Map<number, Header>();
  const attributes = new Map<number, DocumentHeaderName>();
  const maintainedValues = new Set<number>();
  const executableReferences = new Map<number, EditingReference>();
  const executableChoiceDelimiters = new Map<number, {origin: number; delimiters: readonly ObservedDelimiter[]}>();
  const openSites = new Map<number, {role: NonNullable<EditingFrame["role"]>; close?: number;
    nameRange?: StructuralRange; alternativeStart?: number; observedEnd?: number}>();
  const quotes: Array<EditingLayout["quotes"][number]> = [];
  type Quote = Readonly<Omit<HsonQuotedSource, "embedded"> & { embedded: readonly StructuralRange[] }>;
  const quoteSites = new Map<number, Quote>();
  const projectQuote = (origin: number, quote: Quote) => {
    const start = origin + quote.start;
    quoteSites.set(start, { start, end: origin + quote.end, closed: quote.closed,
      embedded: quote.embedded.map(range => ({ start: origin + range.start, end: origin + range.end })) });
  };
  const eventHeads = new Map<number, {observation: SourceEvent["observation"]; attachment?: number; scope: number}>();
  const claimedCloses = new Map<number, number>();
  const provisionalCloses = new Map<number, number>();
  const registered = new Set<number>();
  const confirmed = new Set<number>();
  const projectDelimiters = (delimiters: readonly ObservedDelimiter[], origin: number, limit: number) => {
    for (const pair of delimiters) {
      const open = origin + pair.open;
      if (open >= limit) break;
      registered.add(open);
      const close = pair.close === undefined ? undefined : origin + pair.close;
      if (close !== undefined && close < limit) {
        claimedCloses.set(close, open);
        confirmed.add(open);
      }
      if (text[open] === "{") structuralBraces.add(open);
    }
  };
  const structuralBraces = new Set<number>();
  const registerPair = (open: number, role: NonNullable<EditingFrame["role"]>, close?: number) => {
    const site: NonNullable<ReturnType<typeof openSites.get>> = {role, close};
    openSites.set(open, site);
    registered.add(open);
    if (close !== undefined) {
      claimedCloses.set(close, open);
      confirmed.add(open);
    }
    return site;
  };
  const recordReference = (reference: EditingReference) => {
    references.push(reference);
    maintainedSigils.add(reference.start);
    if (reference.alternativeStart !== undefined) checkpoints.push({
      offset: reference.alternativeStart + 2, expected: "operand", owner: reference.start,
    });
  };
  const projectApplication = (site: ExecutableSource, origin: number, limit: number, action = false) => {
    applications.push({origin, source: site});
    projectValues(site.valueSites, origin, limit);
    projectDelimiters(site.delimiters, origin, limit);
    const at = (offset: number | undefined) => offset === undefined || origin + offset >= limit ? undefined : origin + offset;
    const open = origin + site.open;
    const frame = registerPair(open, action ? "action" : "application", at(site.close));
    frame.observedEnd = site.end === undefined ? undefined : Math.min(origin + site.end, limit);
    if (site.name) frame.nameRange = {start: origin + site.name.start, end: origin + site.name.end};
    if (!action) maintainedSigils.add(open - 1);
    if (site.argumentsAt !== undefined) checkpoints.push({offset: origin + site.argumentsAt, expected: "argument", owner: open});
    const argumentsOpen = at(site.argumentsOpen);
    if (argumentsOpen !== undefined) {
      registerPair(argumentsOpen, "arguments", at(site.argumentsClose)).observedEnd = frame.observedEnd;
      checkpoints.push({offset: argumentsOpen + 1, expected: "argument", owner: open});
    }
    for (const operand of site.operands) checkpoints.push({offset: origin + operand.start, expected: "operand", owner: open});
    if (site.operator !== undefined) {
      frame.alternativeStart = origin + site.operator;
      checkpoints.push({offset: frame.alternativeStart + 2, expected: "operand", owner: open});
    }
    for (const {role, branch, offset} of site.choices) {
      const start = origin + branch;
      if (role === "open") {
        executableChoiceDelimiters.set(start, {origin, delimiters: site.delimiters});
        executableReferences.set(start, {...editingReference(text, start, limit),
          pathEvidence: "provisional", closeEvidence: "provisional"});
      }
      else {
        const reference = executableReferences.get(start)!;
        const at = origin + offset;
        executableReferences.set(start, role === "operator"
          ? {...reference, alternativeStart: at, end: Math.max(reference.end, at + 2), pathEvidence: "reader"}
          : {...reference, closingStart: at, end: at + 1, pathEvidence: "reader", closeEvidence: "reader"});
      }
    }
  };
  const projectPredicates = (facts: readonly PredicateSource[], at: (offset: number) => number | undefined,
    emptyQueryPair = false) => {
    const openings = new Map<number, number>();
    for (const fact of facts) {
      const offset = at(fact.start);
      if (offset === undefined) continue;
      if (fact.role === "open") {
        openings.set(fact.owner.start, offset);
        registerPair(offset, "predicate");
      } else if (fact.role === "close") {
        const open = openings.get(fact.owner.start);
        if (open !== undefined) registerPair(open, "predicate", offset);
      } else if ("occupancy" in fact && fact.occupancy === "empty") {
        const owner = openings.get(fact.owner.start);
        if (owner !== undefined) {
          checkpoints.push({offset, expected: "operand", owner});
          if (emptyQueryPair && fact.role === "left" && text[offset] === "}") registerPair(owner, "predicate", offset);
        }
      }
    }
  };
  const projectEvent = (start: number, scope: number, observation: SourceEvent["observation"], attachment?: number) => {
    eventHeads.set(start, {observation, attachment, scope});
    const cutoff = region.protectedRanges.find(range => range.start >= start);
    if (observation.close !== undefined || attachment !== undefined || cutoff !== undefined) registered.add(start);
    if (observation.close !== undefined) {
      claimedCloses.set(start + observation.close, start);
      confirmed.add(start);
    }
    const limit = cutoff?.start ?? region.bodyRange.end;
    for (const site of observation.dataOperandSites) {
      const open = site.open === undefined ? undefined : start + site.open;
      const close = site.close === undefined ? undefined : start + site.close;
      const uncertainClose = site.uncertainClose === undefined ? undefined : start + site.uncertainClose;
      eventDataSites.push({start: start + site.gapStart, end: start + site.offset, qualifier: site.qualifier,
        occupancy: cutoff !== undefined && site.occupancy === "empty" && start + site.offset === cutoff.start
          ? "unknown" : site.occupancy, open, uncertainClose});
      if (open !== undefined) registerPair(open, "eventData", close);
      projectDelimiters(site.delimiters, start, limit);
      projectValues(site.valueSites, start, limit);
    }
    projectPredicates(observation.predicates, offset => cutoff === undefined || start + offset < limit ? start + offset : undefined);
    for (const application of observation.applications) projectApplication(application, start, limit, true);
    let reference: StructuralRange | undefined, application: StructuralRange | undefined;
    const publish = (role: "reference" | "arguments", open: StructuralRange | undefined, close?: StructuralRange,
      reachedEnd = Math.min(start + observation.end, limit)) => {
      if (open) eventReferencePairs.set(open.start, {open, close, role, owner: open.start, depth: 0,
        evidence: close ? "reader" : "expected", reachedEnd: close ? undefined : reachedEnd});
    };
    for (const span of observation.spans) {
      if (start + span.end > limit) break;
      if (span.role === "localSigil" || span.role === "incomingSigil") {
        publish("reference", reference, undefined, start + span.start);
        publish("arguments", application, undefined, start + span.start);
        reference = application = undefined;
      }
      if (span.role !== "referencePunctuation") continue;
      const range = {start: start + span.start, end: start + span.end};
      switch (text.slice(range.start, range.end)) {
        case "{": reference = range; break;
        case "(": application = range; break;
        case ")": publish("arguments", application, range); application = undefined; break;
        case "}": publish("reference", reference, range); reference = undefined; break;
      }
    }
    publish("reference", reference);
    publish("arguments", application);
    for (const quote of observation.quotedOperands) projectQuote(start, quote);
  };
  let structuralDepth = 0;
  const document = region.authoredDocument === true || region.mixedOrdinary === true;
  const scope = () => {
    for (let index = stack.length - 1; index >= 0; index--) {
      const frame = stack[index]!;
      if (frame.tag === AUTHORED_EVENT_TAG) return frame.start;
    }
    return stack[0]?.start ?? region.bodyRange.start;
  };
  const quotedFragments: { quote: number; start: number; end: number; frames: readonly EditingFrame[];
    embedded: readonly StructuralRange[] }[] = [];
  const protectedStarts = new Map<number, ReadonlySet<number>>();
  const end = region.bodyRange.end;
  // Keep offsets stable while letting the production header reader enter
  // quoted substitutions through its existing template slot path.
  const literalView = region.protectedRanges.length === 0 ? undefined : (() => {
    const pieces: string[] = [];
    let from = region.bodyRange.start;
    for (const hole of region.protectedRanges) {
      pieces.push(text.slice(from, hole.start), " ".repeat(hole.end - hole.start));
      from = hole.end;
    }
    pieces.push(text.slice(from, end));
    return pieces.join("");
  })();
  const literalOrigin = literalView === undefined ? 0 : region.bodyRange.start;
  const quoteSource = literalView ?? text;
  const quoteSlots = region.protectedRanges.map((range, substitution) => ({ offset: range.start - literalOrigin, substitution }));
  if (region.authoringKind === "data" || region.authoringKind !== "document" && region.authoringKind !== "schema"
    && region.authoringKind !== "query" && !region.event && !region.authoredDocument) {
    const start = region.bodyRange.start;
    projectValues(observe_data_value_sites(literalView ?? text.slice(start, end), quoteSlots), start, end);
  }
  // Preserve reader claims. Unconfirmed frames after a hole can only use
  // ordered literal matching, with a distinct Document closer as a boundary.
  let interruptedFrames = 0;
  let recoveryBlocked = false;
  // Element ownership can depend on a tentative close already removed from the stack.
  const uncertainElementCloses = new Set<number>();
  const interruptedHeaderSuffix = new Set<number>();
  const elementFrame = (frame: EditingFrame) => document && frame.opener === "<"
    && !eventHeads.has(frame.start) && !registered.has(frame.start);
  const interruptedElement = (frame: EditingFrame) => elementFrame(frame)
    && (frame.interrupted || frame.recoveredOpen || headers.get(frame.start)?.interrupted);

  const competingCloses: {frame: EditingFrame; alternative: EditingFrame}[] = [];
  const interruptOpenFrames = (offset: number) => {
    let withinInterruptedScope = false;
    for (const frame of stack) {
      const header = headers.get(frame.start);
      // A reader that reached Document content has established its scope,
      // including legal host content slots. Its physical walk can continue.
      const unfinishedHeader = header !== undefined && header.contentStart === undefined;
      if (!confirmed.has(frame.start) && !frame.interrupted
        && (withinInterruptedScope || registered.has(frame.start) || unfinishedHeader)) {
        frame.interrupted = true;
        frame.interruptionAt = offset;
        interruptedFrames++;
      }
      if (frame.interrupted) withinInterruptedScope = true;
    }
  };
  const pairRange = (start: number, length = 1) => ({start, end: start + length});
  // A balanced suffix can settle competing owners in stack order. If the
  // enclosing candidate never closed, the inner association is still unknown.
  const settleCompetingCloses = () => {
    for (const {frame, alternative} of competingCloses.reverse()) {
      if (alternative.closer !== undefined) continue;
      const closer = frame.closer!;
      if (closer !== "}" && closer !== ")") unmatched.push({
        close: pairRange(frame.end!, closer.length), role: closer === ">" ? "angle" : "array",
        depth: frame.depth!, owner: frame.owner!, evidence: "physical",
      });
      frame.closer = undefined;
      frame.end = alternative.end;
      frame.closeEvidence = "unknown";
      frame.authoredCloser = undefined;
    }
    competingCloses.length = 0;
  };
  for (const call of region.executableData ?? []) {
    const origin = region.bodyRange.start;
    // Receiving Data already has exact positions from its admitted reader.
    const application = registerPair(origin + call.start + 1, "application", origin + call.end - 1);
    registerPair(origin + call.keyEnd, "arguments", origin + call.closeArguments);
    if (call.fallback !== undefined || call.fallbackReference !== undefined) {
      application.alternativeStart = hson_next_non_trivia(text, origin + call.closeArguments + 1, origin + call.end);
    }
    for (const operand of call.operands) if (operand.kind === "maintained") {
      executableReferences.set(origin + operand.start, editingReference(text, origin + operand.start, origin + operand.end));
    }
  }
  let querySpans: readonly AuthoredQuerySpan[] = [];
  if (region.authoringKind === "query") {
    const start = region.bodyRange.start;
    const stop = region.protectedRanges[0]?.start ?? end;
    const calls: ExecutableSource[] = [];
    querySpans = observe_authored_query(text.slice(start, stop), "construct", call => calls.push(call), site => {
      if (start + site.end < stop || !region.protectedRanges.length) {
        attachmentSites.push({start: start + site.start, end: start + site.end, kind: "predicate"});
      }
    });
    const facts = querySpans.flatMap(span => span.predicate === undefined ? [] : [span.predicate]);
    projectPredicates(facts, offset => start + offset < stop ? start + offset : undefined, true);
    for (const call of calls) projectApplication(call, start, stop);
  }
  let schema: ReturnType<typeof observe_hson_schema_source> | undefined;
  if (region.authoringKind === "schema") {
    const stop = region.protectedRanges[0]?.start ?? end;
    const literal = literalFor({ start: region.bodyRange.start, end: stop });
    schema = observe_hson_schema_source(literal.raw);
    for (const site of schema.arraySites ?? []) {
      const start = literal.boundaries[site.start], end = literal.boundaries[site.end];
      if (start !== undefined && end !== undefined && (end < stop || !region.protectedRanges.length)) {
        valueSites.push({...site, start, end});
      }
    }
    for (const fact of schema.frames ?? []) {
      const open = literal.boundaries[fact.open];
      const close = fact.close === undefined ? undefined : literal.boundaries[fact.close];
      if (open === undefined || open >= stop) continue;
      if (fact.role === "reference") registerPair(open, "reference", close !== undefined && close < stop ? close : undefined);
      else projectDelimiters([{ open, close }], 0, stop);
    }
  }
  let holeIndex = 0;
  for (let offset = region.bodyRange.start; offset < end;) {
    const hole = region.protectedRanges[holeIndex];
    if (hole?.start === offset) {
      protectedRanges.push(hole);
      interruptOpenFrames(offset);
      holeIndex++;
      offset = hole.end;
      continue;
    }
    const char = text[offset];
    const next = text[offset + 1];
    const limit = Math.min(end, hole?.start ?? end);
    if (char !== undefined && /[ \t\r\n]/.test(char)) {
      const start = offset++;
      while (offset < limit && /[ \t\r\n]/.test(text[offset]!)) offset++;
      trivia.push({start, end: offset, kind: "whitespace"});
      continue;
    }
    if (char === "\\") {
      token(offset, Math.min(offset + 2, limit), "word");
      offset = Math.min(offset + 2, limit);
      continue;
    }
    if (char === '"' || char === "'" || char === "/" && next === "/") {
      const start = offset;
      const comment = char === "/";
      let closed = false;
      const projected = comment ? undefined : quoteSites.get(start);
      const presentation = char === '"' && document && interruptedFrames === 0
        && quotedReferencePosition(start, stack, headers, attributes.get(start)) ? "part" : undefined;
      const framed = comment || projected !== undefined && (projected.closed || projected.embedded.length !== 0)
        ? undefined : hson_quoted_source(quoteSource, start - literalOrigin, presentation, quoteSlots, end - literalOrigin);
      const quoteEnd = projected !== undefined && framed === undefined ? projected.end
        : framed === undefined ? end : literalOrigin + framed.end;
      const embedded = framed === undefined ? projected?.embedded ?? []
        : framed.embedded.map(range => ({ start: literalOrigin + range.start, end: literalOrigin + range.end }));
      if (!comment && char === '"') quotes.push({start, end: quoteEnd, embedded, closed: framed?.closed ?? projected?.closed ?? false});
      offset += comment ? 2 : 1;
      const quoteFrames = char === '"' && (region.authoredDocument || region.mixedOrdinary) ? [...stack] : undefined;
      let fragment = offset;
      let fragmentToken = start;
      const recordQuoteOrComment = (finish: number) => {
        if (comment) {
          if (fragmentToken < finish) trivia.push({start: fragmentToken, end: finish, kind: "comment"});
        } else token(fragmentToken, finish, "quoted");
      };
      const literalFragments: StructuralRange[] = [];
      const recordFragment = (finish: number) => {
        if (quoteFrames !== undefined) literalFragments.push({ start: fragment, end: finish });
        if (interruptedFrames === 0 && quoteFrames !== undefined && /[?^%]/.test(text.slice(fragment, finish))) {
          quotedFragments.push({ quote: start, start: fragment, end: finish, frames: quoteFrames, embedded });
        }
      };
      // A host interpolation is opaque even when it occurs inside a Hson string.
      while (offset < (comment ? end : quoteEnd)) {
        const substitution = region.protectedRanges[holeIndex];
        if (substitution?.start === offset) {
          recordFragment(offset);
          recordQuoteOrComment(offset);
          interruptOpenFrames(offset);
          holeIndex++;
          offset = fragment = fragmentToken = substitution.end;
          continue;
        }
        const current = text[offset];
        if (comment && (current === "\r" || current === "\n")) break;
        offset++;
      }
      closed = !comment && (framed?.closed ?? projected?.closed ?? false);
      recordFragment(offset - Number(closed));
      if (literalFragments.length > 1 && presentation === "part") {
        protectedStarts.set(start, protectedQuotedStarts(text, literalFragments, embedded));
      }
      recordQuoteOrComment(offset);
      protectedRanges.push({ start, end: offset, ...(!closed ? {openEnd: true} : {}) });
      continue;
    }
    const parent = stack.at(-1);
    const site = openSites.get(offset);
    const reference = executableReferences.get(offset);
    const maintained = interruptedFrames === 0 && char === "?" && !openSites.has(offset + 1)
      && (region.authoringKind === "query" || maintainedValues.has(offset));
    if (maintained || reference !== undefined) {
      maintainedSigils.add(offset);
      if (next === "{" && offset + 1 < limit) {
        const data = {valueSites: [], delimiters: []};
        const qualified = reference === undefined ? editingReferences(text, offset, limit, data) : [reference];
        projectValues(data.valueSites, offset, limit);
        projectChoiceDelimiters(data.delimiters, offset, limit, offset);
        const choice = executableChoiceDelimiters.get(offset);
        if (reference !== undefined && choice !== undefined) {
          projectChoiceDelimiters(choice.delimiters.filter(pair => choice.origin + pair.open > offset),
            choice.origin, Math.min(reference.end, limit), offset);
        }
        if (reference === undefined) for (const branch of qualified) recordReference(branch);
        const start = offset;
        offset = Math.max(...qualified.map(branch => branch.end));
        token(start, offset, "reference");
        protectedRanges.push({start, end: offset});
        continue;
      }
    }
    if (region.authoringKind !== "schema" && (char === "%" || char === "^") && next === "{") {
      const segments: Array<LocalReference["segments"][number]> = [];
      const source = limit === text.length ? text : text.slice(0, limit);
      const append = (role: LocalReference["segments"][number]["role"], start: number, end: number) => segments.push({role, start, end});
      const reference = scan_part_reference(source, offset, true, (role, start, end, closed) =>
        role === "key" ? split_hson_quoted_token(source, start, end, closed === true, (part, from, to) =>
          append(part === "text" ? "key" : part, from, to)) : append(role, start, end));
      if (reference !== undefined) {
        if (segments.length > 0) localReferences.push({ start: offset, end: reference.end, segments });
        const start = offset;
        offset = reference.end;
        token(start, offset, "reference");
        protectedRanges.push({ start, end: offset, ...(text[offset - 1] === "}" ? {} : {openEnd: true}) });
        continue;
      }
    }
    const recoveredBrace = interruptedFrames > 0 && (char === "{" || char === "(");
    if (char === "<" || char === "[" || char === "«" || site !== undefined || recoveredBrace
      || char === "{" && (structuralBraces.has(offset) || region.authoringKind === "query")) {
      const role = site?.role;
      const structural = char === "<" || char === "[" || char === "«";
      const frame: EditingFrame = {start: offset, opener: char as EditingFrame["opener"], role,
        owner: role === "eventData" ? offset : scope(), parent: parent?.start,
        depth: structural ? ++structuralDepth : structuralDepth,
        recoveredOpen: interruptedFrames > 0 && !registered.has(offset) ? true : undefined,
        nameRange: site?.nameRange,
        alternativeStart: site?.alternativeStart, observedEnd: site?.observedEnd};
      if (char === "<") {
        const outerHeader = parent === undefined ? undefined : headers.get(parent.start);
        if (interruptedFrames === 0 && document && !eventHeads.has(offset) && !region.event && (parent === undefined
          || outerHeader?.contentStart !== undefined && offset >= parent.start + outerHeader.contentStart)) {
          const root = parent === undefined;
          const inheritedPart = stack[0]?.partDefinition === true;
          const header = literalView === undefined ? observe_element_header(text.slice(offset, end), [], root, inheritedPart)
            : observe_element_header(literalView.slice(offset - region.bodyRange.start), region.protectedRanges.slice(holeIndex)
              .map((range, substitution) => ({offset: range.start - offset, substitution})), root, inheritedPart);
          headers.set(offset, header);
          frame.tag = header.name;
          if (header.contentStart !== undefined) frame.contentStart = offset + header.contentStart;
          if (header.nameRange !== undefined) {
            frame.nameRange = {start: offset + header.nameRange.start, end: offset + header.nameRange.end};
          }
          if (header.close !== undefined) {
            claimedCloses.set(offset + header.close, offset);
            confirmed.add(offset);
          }
          if (header.recoveredClose !== undefined) provisionalCloses.set(offset + header.recoveredClose, offset);
          frame.partDefinition = header.partDefinition;
          const connector = header.connector === true;
          const governed = frame.partDefinition === true || stack[0]?.partDefinition === true;
          for (const item of header.items) {
            const value = item.value;
            const field = {name: item.name, start: item.range.start + offset - region.bodyRange.start, value: value?.text,
              definition: frame.partDefinition === true, connector, governed};
            headerNames.push(field);
            if (value === undefined) continue;
            frame.attributeSyntax = true;
            const start = offset + value.start;
            const expected = value.expected;
            if (value.empty && expected !== undefined && (expected !== "event" || governed)) {
              attachmentSites.push({start: offset + value.gapStart!, end: start, kind: expected === "event" ? "event-brace" : expected});
            }
            attributes.set(start, field);
            if (value.quote !== undefined) projectQuote(offset, value.quote);
            checkpoints.push({offset: start, expected: "operand", owner: offset});
            if (value.application === undefined && (value.maintained === "receiving" || value.maintained === "part" && governed)) {
              maintainedValues.add(start);
            }
            const limit = region.protectedRanges.find(range => range.start >= start)?.start ?? end;
            if (value.application !== undefined) projectApplication(value.application, offset, limit);
            if (value.delimiters !== undefined) projectDelimiters(value.delimiters, offset, limit);
            if (value.valueSites !== undefined) projectValues(value.valueSites, offset, limit);
            if (value.attachment !== undefined) {
              const {eventStart, close, observation, recovery} = value.attachment;
              const operand = offset + eventStart;
              const afterEventClose = text[operand] === ">" ? hson_next_non_trivia(text, operand + 1, limit) : operand;
              const brace = afterEventClose < limit && text[afterEventClose] === "}" ? afterEventClose : undefined;
              const orphanEventClose = text[operand] === ">" && (afterEventClose === end
                || afterEventClose + 2 <= limit && text.startsWith("/>", afterEventClose));
              const empty = governed && observation.spans.length === 0 && operand <= limit
                && !region.protectedRanges.some(hole => hole.start === operand)
                && (operand === end || text.startsWith("/>", operand) || brace !== undefined || orphanEventClose);
              if (empty) attachmentSites.push({start: start + 1, end: operand, kind: "event"});
              registerPair(start, "attachment", empty ? brace : close === undefined ? undefined : offset + close);
              if (observation.spans.some(span => span.role === "head")) {
                projectEvent(offset + eventStart, scope(), observation, start);
                if (recovery !== undefined) {
                  provisionalCloses.set(offset + recovery.eventClose, offset + eventStart);
                  provisionalCloses.set(offset + recovery.close, start);
                  projectQuote(offset, { ...recovery.quote, closed: true, embedded: [] });
                }
              }
            }
          }
        } else {
          const head = recognize_hson_declaration(text.slice(offset, limit));
          if (head.name && head.nameRange) {
            frame.tag = head.name;
            frame.nameRange = {start: offset + head.nameRange.start, end: offset + head.nameRange.end};
          }
          if (head.kind === "recognized" && head.domain === AUTHORED_EVENT_TAG && region.event && parent === undefined) {
            projectEvent(offset, offset, observe_authored_event(text.slice(offset, limit), undefined, undefined, true));
          }
          if (eventHeads.has(offset)) frame.owner = offset;
        }
      }
      // A lexical opening inside a stopped header cannot establish a close.
      if (!registered.has(offset) && parent !== undefined
        && (headers.get(parent.start)?.interrupted || interruptedHeaderSuffix.has(parent.start))) {
        interruptedHeaderSuffix.add(offset);
      }
      stack.push(frame);
      frames.push(frame);
    }
    const closer: EditingCloser | undefined = char === "/" && next === ">" ? "/>"
      : char === ">" || char === "]" || char === "»" || char === "}" || char === ")" ? char : undefined;
    if (closer !== undefined) {
      const matches = (frame: EditingFrame) => closer === ">" || closer === "/>"
        ? frame.opener === "<" && (eventHeads.has(frame.start) ? closer === ">"
          : closer === "/>" || !frame.partDefinition && !(interruptedFrames > 0 && headers.has(frame.start)))
        : closer === "}" ? frame.opener === "{" : closer === ")" ? frame.opener === "("
        : closer === "]" ? frame.opener === "[" : frame.opener === "«";
      const claim = claimedCloses.get(offset);
      const recovering = interruptedFrames > 0;
      const top = stack.at(-1);
      let owner = -1;
      if (claim !== undefined) {
        owner = lastMatchingFrame(stack, frame => frame.start === claim);
      } else if (provisionalCloses.has(offset)) {
        owner = lastMatchingFrame(stack, frame => frame.start === provisionalCloses.get(offset));
      } else if (!recovering) {
        owner = lastMatchingFrame(stack, frame => !registered.has(frame.start) && matches(frame));
      } else if (closer === "/>") {
        // Pass only frames that cannot own this token. A competing angle
        // opener precludes independently recovering the Document boundary.
        const candidate = lastMatchingFrame(stack, matches);
        const frame = stack[candidate];
        if (frame !== undefined && !frame.recoveredOpen && !confirmed.has(frame.start)
          && (frame.partDefinition || region.authoredDocument && headers.has(frame.start))
          && !competingCloses.some(pair => pair.frame.opener === "<" && pair.frame.start > frame.start
            && pair.alternative.end === undefined)) owner = candidate;
      } else if (!recoveryBlocked && top !== undefined && !confirmed.has(top.start) && matches(top)) {
        owner = stack.length - 1;
        const alternative = stack[lastMatchingFrame(stack, frame => !confirmed.has(frame.start) && matches(frame), owner)];
        if (alternative !== undefined) competingCloses.push({frame: top, alternative});
      }
      const crossedArray = owner >= 0 && closer.endsWith(">") && !(recovering && closer === "/>")
        && stack.slice(owner + 1).some(frame => frame.opener === "[" || frame.opener === "«");
      if (recovering && (owner < 0 || crossedArray)) recoveryBlocked = true;
      if (owner >= 0 && !crossedArray) {
        const ended = stack.splice(owner);
        const matched = ended[0]!;
        const dependsOnInterruption = claim === undefined && ended.some(frame =>
          uncertainElementCloses.has(frame.start) || interruptedHeaderSuffix.has(frame.start) || interruptedElement(frame));
        // A reached header operand with a distinct closer can leave a usable
        // physical element boundary even when its own grammar was interrupted.
        const operand = ended[1];
        const distinctBoundary = dependsOnInterruption && elementFrame(matched) && !uncertainElementCloses.has(matched.start)
          && operand?.parent === matched.start && registered.has(operand.start) && !matches(operand)
          && !ended.slice(1).some(elementFrame);
        const uncertainAssociation = dependsOnInterruption && !distinctBoundary;
        if (uncertainAssociation) {
          // A damaged element can leave its enclosing element unresolved even
          // when this token's spelling differs from the enclosing closer.
          const alternative = stack[lastMatchingFrame(stack, elementFrame)];
          if (alternative !== undefined && !confirmed.has(alternative.start)) {
            uncertainElementCloses.add(alternative.start);
          }
        }
        matched.closer = closer;
        matched.closeEvidence = claim !== undefined ? "reader"
          : provisionalCloses.has(offset) || matched.recoveredOpen || uncertainAssociation ? "provisional" : "physical";
        if (matched.closeEvidence === "reader" || matched.closeEvidence === "physical" && !dependsOnInterruption
          && !ended.some(frame => frame.interrupted || frame.recoveredOpen)) matched.authoredCloser = true;
        for (const frame of ended) {
          frame.end = offset;
          if (frame.interrupted) interruptedFrames--;
          if (frame.opener === "<" || frame.opener === "[" || frame.opener === "«") structuralDepth--;
        }
        if (recovering && interruptedFrames === 0) {
          settleCompetingCloses();
          recoveryBlocked = false;
        }
      } else if (closer !== "}" && closer !== ")") unmatched.push({
        close: {start: offset, end: offset + closer.length}, role: closer.endsWith(">") ? "angle" : "array",
        depth: structuralDepth, owner: scope(), evidence: "physical",
      });
      token(offset, offset + closer.length, "punctuation");
      offset += closer.length;
    } else {
      token(offset, offset + 1, char !== undefined && "<[«{(=".includes(char) ? "punctuation" : "word");
      offset++;
    }
  }
  settleCompetingCloses();
  // A Part flag can appear after the attribute that contains the reference.
  for (const fragment of quotedFragments) {
    if (quotedReferencePosition(fragment.quote, fragment.frames, headers, attributes.get(fragment.quote))) {
      quotedEditingReferences(text, fragment.start, fragment.end, fragment.embedded, references, localReferences, maintainedSigils, protectedStarts.get(fragment.quote));
    }
  }
  for (const reference of executableReferences.values()) recordReference(reference);
  references.sort((a, b) => a.start - b.start);
  const partRoots = new Set(frames.filter(frame => frame.partDefinition).map(frame => frame.start));
  for (const [start, {scope, attachment, observation}] of eventHeads) {
    if (attachment !== undefined && !partRoots.has(scope)) continue;
    const complete = observation.close !== undefined;
    const eventEnd = complete ? observation.close! + 1 : Math.min(observation.end, observation.attachmentClose ?? observation.end);
    const range = {start, end: start + eventEnd};
    events.push(Object.freeze({range: Object.freeze(range), attachment, scope, complete,
      confidence: complete ? "framed" : "prefix", literal: literalFor(range), observation}));
  }
  const pairs: SourcePair[] = [...unmatched, ...choiceDelimiters, ...eventReferencePairs.values()];
  for (const frame of frames) {
    if (frame.closer === undefined && (uncertainElementCloses.has(frame.start) || interruptedHeaderSuffix.has(frame.start))) {
      frame.closeEvidence = "unknown";
    }
    pairs.push({ open: pairRange(frame.start), close: frame.closer === undefined ? undefined : pairRange(frame.end!, frame.closer.length),
      owner: frame.owner!, depth: frame.depth ?? 0,
      reachedEnd: frame.closer === undefined ? Math.min(frame.interruptionAt ?? frame.observedEnd ?? end, frame.end ?? end) : undefined,
      evidence: frame.closeEvidence ?? (frame.interrupted || frame.recoveredOpen ? "unknown" : "expected"),
      role: frame.role ?? (frame.opener === "<" ? "angle" : frame.opener === "{" ? "brace" : "array") });
    if (frame.closer === undefined) checkpoints.push({offset: frame.observedEnd ?? frame.end ?? end, expected: "closer", owner: frame.start});
  }
  for (const reference of references) {
    pairs.push({open: {start: reference.start + 1, end: reference.openEnd ?? reference.start + 2},
      close: reference.closingStart === undefined ? undefined : {start: reference.closingStart, end: reference.end},
      role: "reference", owner: reference.start, depth: 0,
      reachedEnd: reference.closingStart === undefined ? reference.end : undefined,
      evidence: reference.closingStart === undefined ? "expected" : reference.closeEvidence ?? "provisional"});
    if (reference.pathOpenEnd !== undefined) pairs.push({
      open: {start: reference.pathStart, end: reference.pathOpenEnd},
      close: reference.pathCloseEnd === undefined ? undefined : {start: reference.pathClose!, end: reference.pathCloseEnd},
      role: "path", owner: reference.start, depth: 0,
      reachedEnd: reference.pathCloseEnd === undefined ? reference.alternativeStart ?? reference.closingStart ?? reference.end : undefined,
      evidence: reference.pathCloseEnd === undefined ? "expected" : reference.pathEvidence ?? "provisional",
    });
  }
  // A local lexical scan establishes spelling, while its placement belongs to
  // the enclosing grammar. Publish the pair as guidance only.
  localReferences.sort((a, b) => a.start - b.start);
  for (const reference of localReferences) {
    const open = reference.segments[1], close = reference.segments.at(-1);
    if (open === undefined || open.role !== "punctuation" || eventReferencePairs.has(open.start)) continue;
    pairs.push({open: {start: open.start, end: open.end}, close: close?.role === "close" ? {start: close.start, end: close.end} : undefined,
      role: "reference", owner: reference.start, depth: 0, evidence: close?.role === "close" ? "provisional" : "expected"});
  }
  return Object.freeze({ frames: Object.freeze(frames.map(frame => Object.freeze({...frame, nameRange: frame.nameRange && Object.freeze(frame.nameRange)}))),
    protectedRanges: Object.freeze(protectedRanges.map(range => Object.freeze(range))),
    references: Object.freeze(references.map(reference => Object.freeze({...reference,
      pathSegments: reference.pathSegments && Object.freeze(reference.pathSegments.map(segment => Object.freeze(segment))),
      fallbackSegments: reference.fallbackSegments && Object.freeze(reference.fallbackSegments.map(segment => Object.freeze(segment))),
    }))), maintainedSigils,
    quotes: Object.freeze(quotes.map(range => Object.freeze(range))),
    localReferences: Object.freeze(localReferences.map(reference => Object.freeze({...reference,
      segments: Object.freeze(reference.segments.map(segment => Object.freeze(segment)))}))),
    querySpans: Object.freeze(querySpans), schema, events: Object.freeze(events), pairs: Object.freeze(pairs.map(pair => Object.freeze({...pair,
      open: pair.open && Object.freeze(pair.open), close: pair.close && Object.freeze(pair.close)}))),
    eventDataSites: Object.freeze(eventDataSites.map(site => Object.freeze(site))),
    headers: Object.freeze(headerNames.map(header => Object.freeze(header))),
    elementHeaders: headers, applications: Object.freeze(applications.map(application => Object.freeze(application))),
    tokens: Object.freeze(tokens.map(span => Object.freeze(span))),
    trivia: Object.freeze(trivia.map(span => Object.freeze(span))),
    valueSites: Object.freeze(valueSites.map(site => Object.freeze(site))),
    attachmentSites: Object.freeze(attachmentSites.map(site => Object.freeze(site))),
    checkpoints: Object.freeze(checkpoints.map(checkpoint => Object.freeze(checkpoint))) });
}

export type DocumentHeaderName = Readonly<{
  name: string;
  start: number;
  value?: string;
  definition: boolean;
  connector: boolean;
  governed: boolean;
}>;
