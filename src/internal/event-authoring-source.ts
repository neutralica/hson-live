import type { PredicateSource } from "./authored-predicate.js";
import type { DataValueSite, ExecutableSource, ObservedDelimiter } from "../api/transform/parsers/tokenize-hson.js";
import { AUTHORED_EVENT_FLAGS, type AuthoredEventOutcomeName } from "../core/authored-event-names.js";
import { native_event_root, type EventArgumentQualifier, type NativeEventFamily } from "./event-argument-plan.js";
import { authored_event_selector } from "./authored-event-selectors.js";
import { scan_native_event_operation, starts_native_event_operation } from "./event-operation-source.js";
import { part_reference_checkpoint, scan_part_reference, type PartReference } from "./part-placeholder.js";
import { decode_hson_quoted_source, split_hson_quoted_token } from "./hson-quoted-source.js";

export type EventRange = Readonly<{ start: number; end: number }>;
export type EventSourceRole =
  | "head" | "structural" | "declarationClose" | "selectorDomain" | "selectorFamily" | "selectorName" | "destinationDomain" | "action" | "actionDelimiter" | "applicationParenthesis"
  | "option" | "terminator" | "outcomeName" | "argument" | "qualifier" | "assignment" | "separator" | "direction" | "destinationColon" | "selectorFamilyColon" | "selectorNameColon" | "operationColon"
  | "predicateBrace" | "predicateOperator" | "nativeRoot" | "nativeProperty" | "operation" | "field"
  | "localSigil" | "incomingSigil" | "referenceRoot" | "referencePath" | "referenceKey" | "referencePunctuation" | "referenceSeparator" | "referenceIndex" | "referenceOptional"
  | "dataPunctuation" | "dataMember" | "dataValue" | "string" | "quote" | "escape" | "number" | "boolean" | "comment";
export type EventSourceSpan = EventRange & Readonly<{ role: EventSourceRole }>;

type Header = EventRange & Readonly<{ raw: string; valued: boolean; assignment?: number; argument?: string; outcome?: boolean; local?: boolean }>;
type Operand = EventRange & Readonly<{
  qualifier: EventArgumentQualifier;
  form: "quoted" | "data" | "bare" | "missing";
  closed?: boolean;
  nested?: true;
  bounded: boolean;
  embedded?: readonly EventRange[];
  outcome: boolean;
  predicate?: true;
  outcomePhase?: AuthoredEventOutcomeName;
}>;
type OperationSource = Readonly<{ methodEnd: number; field?: EventRange; complete: boolean }>;
type ReferenceSlot = Readonly<{
  source: string;
  cursor: number;
  quoted: boolean;
  quoteMissing: boolean;
  escapedSigil: boolean;
  hasPartReference: boolean;
  part?: Readonly<{ parsed: PartReference; checkpoint?: NonNullable<ReturnType<typeof part_reference_checkpoint>> }>;
  operation?: OperationSource;
  map: (range: EventRange) => EventRange | undefined;
}>;
export type EventCompletionSlot =
  | Readonly<{ kind: "head"; range: EventRange; hasOpener: boolean }>
  | Readonly<{ kind: "header"; range: EventRange; item?: Header; missingClose?: true; outcome?: boolean; contentless?: true }>
  | Readonly<{ kind: "action"; range: EventRange; closed: boolean; localOnly: boolean }>
  | Readonly<{ kind: "outcome"; range: EventRange; names: readonly AuthoredEventOutcomeName[]; missingClose: boolean }>
  | Readonly<{ kind: "predicate"; range: EventRange; part: "operator" | "literal" }>
  | Readonly<{ kind: "operand"; range: EventRange; operand: Operand; reference?: ReferenceSlot }>;

export type EventDataSite = {
  gapStart: number;
  offset: number;
  qualifier: EventArgumentQualifier;
  occupancy: "empty" | "occupied";
  open?: number;
  close?: number;
  uncertainClose?: number;
  delimiters: ObservedDelimiter[];
  valueSites: DataValueSite[];
};

export type EventAuthoringObservation = Readonly<{
  spans: readonly EventSourceSpan[];
  slot?: EventCompletionSlot;
  flags: readonly Header[];
  selectors: readonly Header[];
  arguments: readonly Header[];
  locals: readonly Header[];
  timing: readonly Header[];
  applicationEnd?: number;
  outcomes: readonly AuthoredEventOutcomeName[];
  outcomeNames: readonly (EventRange & { name?: AuthoredEventOutcomeName; quoted: boolean })[];
  conditions: readonly Header[];
  predicates: readonly PredicateSource[];
  family?: NativeEventFamily;
  primaryActionDomain?: "host" | "local";
  dataRanges: readonly EventRange[];
  dataOperandSites: readonly Readonly<EventDataSite>[];
  applications: readonly ExecutableSource[];
  referenceDelimiters: readonly Readonly<{role: "reference" | "arguments"; open: EventRange; close?: EventRange; reachedEnd: number}>[];
  quotedOperands: readonly (EventRange & { closed: boolean; embedded: readonly EventRange[] })[];
  close?: number;
  attachmentClose?: number;
  end: number;
}>;

export function event_destination_domain(raw: string): "host" | "local" | undefined {
  return raw.startsWith("host:") ? "host" : raw.startsWith("local:") ? "local" : undefined;
}

/** Receives scanner boundaries, including those reached before strict admission could succeed. */
export class EventAuthoringObserver {
  private readonly spans: EventSourceSpan[] = [];
  private readonly headers: Header[] = [];
  private readonly dataSites: EventDataSite[] = [];
  readonly applications: ExecutableSource[] = [];
  private readonly operands: Operand[] = [];
  private readonly referenceDelimiters: Array<EventAuthoringObservation["referenceDelimiters"][number]> = [];
  private readonly quotedOperands: Array<EventAuthoringObservation["quotedOperands"][number]> = [];
  private readonly predicates: PredicateSource[] = [];
  private readonly predicateSlots: Array<Extract<EventCompletionSlot, { kind: "predicate" }>> = [];
  private readonly comments: EventRange[] = [];
  private readonly headerGaps: Array<EventRange & { outcome: boolean }> = [];
  private headRange: EventRange | undefined;
  private headHasOpener = false;
  private readonly actions: Array<EventRange & { closed: boolean; localOnly: boolean }> = [];
  private applicationEnd: number | undefined;
  private primaryActionDomain: EventAuthoringObservation["primaryActionDomain"];
  private inOutcome = false;
  private outcomePhase: AuthoredEventOutcomeName | undefined;
  private readonly outcomeNames: Array<EventRange & { name?: AuthoredEventOutcomeName; quoted: boolean }> = [];
  private readonly outcomeGaps: EventRange[] = [];
  private contentlessRange?: EventRange;
  private missingCloseAt: number | undefined;

  constructor(private readonly source: string, private readonly cursor?: number) {}

  public readonly standardSelector = authored_event_selector;

  public role(role: EventSourceRole, start: number, end = start + 1): void {
    if (start < end) this.spans.push({ role, start, end });
  }

  public quotedString(start: number, end: number, closed: boolean, embedded: readonly EventRange[] = [], payload: EventSourceRole = "string"): void {
    this.quotedOperands.push({ start, end, closed, embedded });
    this.role("quote", start);
    const from = start + 1, to = end - Number(closed);
    const parts = decode_hson_quoted_source(this.source.slice(from, to)).escapes.map(
      escape => ({ start: from + escape.start, end: from + escape.end, role: "escape" as const }));
    this.fillOperand(from, to, payload, parts);
    if (closed) this.role("quote", end - 1);
  }

  public comment(start: number, end: number): void {
    this.comments.push({ start, end });
    this.role("comment", start, end);
  }

  public head(open: number, nameStart: number, nameEnd: number, complete: boolean): void {
    this.role("structural", open);
    this.role("head", nameStart, nameEnd);
    this.headRange = { start: nameStart, end: nameEnd };
    this.headHasOpener = true;
    if (complete && nameEnd !== this.source.length) this.headRange = undefined;
  }

  public emptyHead(at: number): void {
    if (at === this.source.length) this.headRange = { start: at, end: at };
  }

  public header(start: number, raw: string, valued: boolean, argument: string | undefined, assignment?: number, outcome?: boolean, local?: boolean): void {
    const end = start + raw.length;
    this.headers.push({ start, end, raw, valued, argument, assignment, outcome, local });
    const domain = !valued ? event_destination_domain(raw) : undefined;
    if (!outcome && (raw === "when" || raw === "debounce" || raw === "throttle" || !valued && AUTHORED_EVENT_FLAGS.has(raw))) {
      this.role("option", start, end);
    }
    else if (!outcome && (valued ? raw === "on" : raw.startsWith("on:"))) {
      this.role("selectorDomain", start, start + 2);
      let part = start + 2;
      const segments = raw.slice(3).split(":");
      for (const [index, segment] of segments.entries()) {
        if (part >= end) break;
        const last = index === segments.length - 1;
        this.role(last ? "selectorNameColon" : "selectorFamilyColon", part++);
        this.role(last ? "selectorName" : "selectorFamily", part, part + segment.length);
        part += segment.length;
      }
    } else if (local && argument !== undefined) {
      const colon = start + raw.indexOf(":");
      this.role("qualifier", start, colon);
      this.role("separator", colon);
      this.role("argument", colon + 1, end);
    } else if (domain === undefined && argument !== undefined) {
      const argumentAt = start + Number(raw.startsWith(":"));
      if (argumentAt > start) this.role("direction", start);
      const colon = argumentAt + argument.length;
      this.role("argument", argumentAt, colon);
      if (colon < end) {
        this.role("separator", colon);
        this.role("qualifier", colon + 1, end);
      }
    }
  }

  public actionValue(start: number, raw: string, closed: boolean, localOnly: boolean): void {
    const end = start + raw.length;
    this.actions.push({ start, end, closed, localOnly });
    const domain = event_destination_domain(raw);
    if (!localOnly) {
      this.inOutcome = false;
      this.outcomePhase = undefined;
      this.primaryActionDomain = domain;
    }
    if (domain !== undefined && (!localOnly || domain === "local")) {
      const colon = start + domain.length;
      this.role("destinationDomain", start, colon);
      this.role("destinationColon", colon);
      this.role("action", colon + 1, end);
    }
  }

  public contentlessSite(start: number): void {
    const next = this.source[start];
    if (next !== undefined && next !== ">" && (next !== "." || start + 1 < this.source.length && this.source[start + 1] !== ">")) return;
    const end = start + Number(this.source[start] === "." && (start + 1 === this.source.length || this.source[start + 1] === ">"));
    if (this.cursor !== undefined && start <= this.cursor && this.cursor <= end) this.contentlessRange = { start, end };
  }

  public outcomeName(start: number, end: number, name: AuthoredEventOutcomeName | undefined, quoted: boolean): void {
    this.outcomeNames.push({ start, end, name, quoted });
    this.inOutcome = true;
    this.outcomePhase = name;
    if (quoted) {
      split_hson_quoted_token(this.source, start, end, true, (role, start, end) =>
        this.role(role === "text" ? "outcomeName" : role, start, end));
    } else this.role("outcomeName", start, end);
  }

  public completedApplication(end: number, outcome: boolean): void {
    if (!outcome) this.applicationEnd = end;
  }

  public endOutcome(): void {
    this.inOutcome = false;
    this.outcomePhase = undefined;
  }

  public outcomeGap(start: number, end: number): void {
    this.outcomeGaps.push({ start, end });
  }

  public gap(start: number, end: number, outcome = false): void {
    if (start < end) this.headerGaps.push({ start, end, outcome });
  }

  public dataOperandSite(site: EventDataSite): EventDataSite {
    this.dataSites.push(site);
    return site;
  }

  public missingClose(at: number): void {
    this.missingCloseAt = at;
  }

  public operand(qualifier: EventArgumentQualifier, form: Operand["form"], start: number, end: number,
    bounded: boolean, closed?: boolean, nested?: true, predicate?: true, embedded?: readonly EventRange[]): void {
    this.operands.push({ qualifier, form, start, end, bounded, closed, nested, predicate, embedded, outcome: this.inOutcome, outcomePhase: this.outcomePhase });
    if (form === "quoted") this.quotedOperands.push({ start, end, closed: closed === true, embedded: embedded ?? [] });
  }

  public observePredicate(fact: PredicateSource): void {
    this.predicates.push(fact);
    const { role, start, end } = fact;
    if (role === "open" || role === "close") {
      this.role("predicateBrace", start, end);
    } else if (role === "operator") {
      if (fact.confirmed) this.role("predicateOperator", start, end);
      else this.predicateSlots.push({ kind: "predicate", part: "operator", range: { start, end } });
    } else if ("operand" in fact) {
      if (fact.occupancy === "empty") {
        this.operand("data", "missing", start, end, true, undefined, undefined, true);
      } else if (fact.segments?.length || fact.operand?.kind === "reference" || this.source[start] === "^") {
        this.operand("data", "bare", start, end, true, undefined, undefined, true);
      } else if (this.source[start] === '"') {
        this.quotedString(start, end, fact.confirmed);
      } else {
        const value = fact.operand?.kind === "scalar" ? fact.operand.value : undefined;
        if (value === undefined) {
          if (start < end) this.predicateSlots.push({ kind: "predicate", part: "literal", range: { start, end } });
        } else this.role(value === null ? "dataValue" : typeof value === "boolean" ? "boolean" : "number", start, end);
      }
    }
  }

  public lastDataClose(): number | undefined {
    return this.dataSites.at(-1)?.close;
  }

  public finish(end: number, attachmentClose?: number): EventAuthoringObservation {
    const close = this.spans.find(span => span.role === "declarationClose")?.start;
    const lastData = this.dataSites.at(-1);
    if (attachmentClose !== undefined && lastData?.close === attachmentClose) {
      lastData.uncertainClose = attachmentClose;
      delete lastData.close;
      const span = this.spans.findIndex(span => span.role === "dataPunctuation" && span.start === attachmentClose);
      if (span !== -1) this.spans.splice(span, 1);
      const operand = this.operands.find(operand => operand.form === "data" && operand.start === lastData.open);
      if (operand !== undefined) {
        const at = this.operands.indexOf(operand);
        this.operands[at] = {...operand, end: attachmentClose, closed: false};
      }
    }
    const flags = this.headers.filter(header => !header.outcome && !header.valued && (AUTHORED_EVENT_FLAGS.has(header.raw)
      || header.raw.startsWith("on:")));
    const selectors = this.headers.filter(header => !header.outcome
      && (header.valued ? header.raw === "on" : header.raw.startsWith("on:")));
    const selectedFamily = selectors.length === 1
      ? selectors[0]!.valued ? "custom" : authored_event_selector(selectors[0]!.raw)?.family : undefined;
    const family = selectedFamily === "viewport" && flags.some(flag => flag.raw === "viewport") ? "visual-viewport" : selectedFamily;
    const flagHeaders = new Set([...flags, ...selectors]);
    const arguments_ = this.headers.filter(header => !header.outcome && !header.local && header.argument !== undefined && !flagHeaders.has(header)
      && (header.valued || event_destination_domain(header.raw) === undefined));
    const cursor = this.cursor;
    let slot: EventCompletionSlot | undefined;
    const editable = cursor !== undefined && !this.comments.some(range => range.start < cursor && cursor <= range.end);
    if (editable) {
      if (this.headRange !== undefined && this.headRange.start <= cursor && cursor <= this.headRange.end) {
        slot = { kind: "head", range: this.headRange, hasOpener: this.headHasOpener };
      } else {
        const item = this.headers.find(header => header.start <= cursor && cursor <= header.end);
        const gap = this.headerGaps.find(gap => gap.start <= cursor && cursor <= gap.end);
        const completedItem = item === undefined || AUTHORED_EVENT_FLAGS.has(item.raw) || authored_event_selector(item.raw) !== undefined;
        const bare = item ?? this.headers.find(header => header.end === gap?.start);
        if (bare !== undefined && !bare.valued && event_destination_domain(bare.raw) !== undefined) {
          slot = { kind: "header", range: bare, item: bare, outcome: bare.outcome };
        } else if (gap !== undefined && (gap.start < cursor || completedItem)) {
          slot = { kind: "header", range: { start: cursor, end: cursor }, outcome: gap.outcome };
        } else if (item !== undefined) {
          slot = { kind: "header", range: item, item, outcome: item.outcome };
        }
      }
      if (this.contentlessRange !== undefined && (slot === undefined || this.contentlessRange.start < this.contentlessRange.end)) {
        slot = { kind: "header", range: this.contentlessRange, contentless: true };
      } else if (slot?.kind === "header" && slot.item === undefined && this.contentlessRange !== undefined) {
        slot = { ...slot, contentless: true };
      }
      const action = this.actions.find(range => range.start <= cursor && cursor <= range.end);
      const member = this.outcomeNames.find(name => name.start <= cursor && cursor <= name.end);
      const memberGap = this.outcomeGaps.find(gap => gap.start <= cursor && cursor <= gap.end);
      if (member !== undefined || memberGap !== undefined && slot === undefined) {
        slot = { kind: "outcome", range: member ?? { start: cursor, end: cursor },
          names: this.outcomeNames.flatMap(other => other !== member && other.name !== undefined ? [other.name] : []),
          missingClose: memberGap !== undefined && cursor === this.missingCloseAt };
      }
      if (action !== undefined) slot = { kind: "action", range: action, closed: action.closed, localOnly: action.localOnly };
      if (cursor === this.missingCloseAt) {
        if (slot?.kind === "header") slot = { ...slot, missingClose: true };
        else if (slot === undefined) slot = { kind: "header", range: { start: cursor, end: cursor }, missingClose: true };
      }
    }
    for (const operand of this.operands) {
      const reference = operand.form === "quoted" || operand.form === "bare" ? this.observeReferenceOperand(operand, operand.outcome || family === undefined ? undefined : native_event_root(family)) : undefined;
      if (editable && operand.bounded && operand.start <= cursor && cursor <= operand.end
        && !(operand.form === "data" && slot?.kind === "operand" && slot.operand.nested)
        && !(cursor === operand.end && (operand.closed
          || slot?.kind === "header" && slot.item === undefined && (reference?.part?.checkpoint?.complete
            && (reference.quoted || reference.source[1] === "{") || reference?.operation?.complete)))) {
        slot = { kind: "operand", range: operand, operand, reference };
      }
    }
    if (editable) slot = this.predicateSlots.find(({ range }) => range.start <= cursor && cursor <= range.end) ?? slot;
    const conditions = this.headers.filter(header => !header.outcome && header.raw === "when");
    const timing = this.headers.filter(header => !header.outcome && header.valued && (header.raw === "debounce" || header.raw === "throttle"));
    return { spans: this.spans.sort((a, b) => a.start - b.start), flags, selectors, arguments: arguments_, locals: this.headers.filter(header => header.local), timing, conditions, predicates: this.predicates, family, slot,
      applicationEnd: this.applicationEnd, outcomeNames: this.outcomeNames, outcomes: this.outcomeNames.flatMap(({ name }) => name === undefined ? [] : [name]),
      ...(this.primaryActionDomain !== undefined ? { primaryActionDomain: this.primaryActionDomain } : {}),
      dataOperandSites: this.dataSites, applications: this.applications, referenceDelimiters: this.referenceDelimiters, quotedOperands: this.quotedOperands, close, attachmentClose, end,
      dataRanges: this.operands.filter(operand => operand.form === 'data').map(({start, end}) => ({start, end})) };
  }

  private observeReferenceOperand(operand: Operand, family: string | undefined): ReferenceSlot | undefined {
    const { start, end, form, closed, qualifier } = operand;
    if (start === end) return undefined;
    const quoted = form === "quoted";
    const from = start + Number(quoted), to = end - Number(quoted && closed);
    const raw = this.source.slice(from, to);
    const decoded = quoted ? decode_hson_quoted_source(raw,
      operand.embedded?.map(range => ({ start: range.start - from, end: range.end - from }))) : undefined;
    const value = decoded?.value ?? raw;
    const map = (range: EventRange): EventRange | undefined => {
      const a = decoded === undefined ? range.start : decoded.boundaries[range.start];
      const b = decoded === undefined ? range.end : decoded.boundaries[range.end];
      return a === undefined || b === undefined ? undefined : { start: from + a, end: from + b };
    };
    if (quoted) this.role("quote", start);
    const literalSigils = decoded?.literalSigils;
    const parts: EventSourceSpan[] = [];
    const emit = (role: EventSourceRole, a: number, b: number): void => {
      const range = map({ start: a, end: b });
      if (range !== undefined && range.start < range.end) parts.push({ ...range, role });
    };
    const literal = (role: EventSourceRole, a: number, b: number, closed: boolean): void => {
      split_hson_quoted_token(value, a, b, closed, (kind, start, end) =>
        emit(kind === "text" ? role : kind, start, end));
    };
    let referenceOpen: EventRange | undefined, argumentsOpen: EventRange | undefined;
    const publish = (role: "reference" | "arguments", open: EventRange | undefined, reachedEnd: number, close?: EventRange) => {
      if (open) this.referenceDelimiters.push({role, open, close, reachedEnd});
    };
    const flush = (reachedEnd: number) => {
      publish("reference", referenceOpen, reachedEnd);
      publish("arguments", argumentsOpen, reachedEnd);
      referenceOpen = argumentsOpen = undefined;
    };
    const sigil = (a: number, b: number) => {
      flush(map({start: a, end: b})?.start ?? to);
      emit(value[a] === "%" ? "incomingSigil" : "localSigil", a, b);
    };
    const punctuate = (a: number, b: number) => {
      const punctuation = value[a];
      const range = map({start: a, end: b});
      switch (punctuation) {
        case "{": referenceOpen = range; break;
        case "(": argumentsOpen = range; break;
        case ")": publish("arguments", argumentsOpen, range?.end ?? to, range); argumentsOpen = undefined; break;
        case "}":
          publish("arguments", argumentsOpen, range?.start ?? to);
          publish("reference", referenceOpen, range?.end ?? to, range);
          referenceOpen = argumentsOpen = undefined;
          break;
      }
      emit(punctuation === "." ? "referenceSeparator" : punctuation === ":" ? "operationColon"
        : punctuation === "?" ? "referenceOptional" : "referencePunctuation", a, b);
    };
    let parsed: PartReference | undefined;
    let operation: OperationSource | undefined;
    let hasPartReference = false;
    for (let at = 0; at < value.length; at++) {
      if (literalSigils?.has(at) || (value[at] !== "%" && value[at] !== "^")) continue;
      if (quoted && value[at + 1] !== "{") continue;
      if (at !== 0 && (!quoted || qualifier !== "str")) break;
      let consumed = at;
      if (at === 0 && starts_native_event_operation(value, at)) {
        let methodEnd = 0, field: EventRange | undefined, complete = false;
        try {
          complete = scan_native_event_operation(value, at, (segment, a, b, closed) => {
            if (segment === "sigil") sigil(a, b);
            else if (segment === "field") {
              literal("field", a, b, closed === true);
              if (closed) field = { start: a, end: b };
            } else {
              if (segment === "punctuation") punctuate(a, b);
              else emit(segment === "root" ? "nativeRoot" : segment === "result" ? "nativeProperty" : "operation", a, b);
              if (segment === "method") methodEnd = b;
            }
          })?.reference.end === value.length;
        } catch { /* An unfinished operation retains the scanner's prefix. */ }
        operation = { methodEnd, field, complete };
        break;
      }
      const prefix = family === undefined ? undefined : value[at + 1] === "{" ? `^{${family}` : !quoted ? `^${family}` : undefined;
      const native = prefix !== undefined && value.startsWith(prefix, at)
        && /[.\[?}]|^$/u.test(value[at + prefix.length] ?? "");
      if (!native) hasPartReference = true;
      const reference = scan_part_reference(value, at, true, (segment, a, b, closed) => {
        consumed = Math.max(b, consumed);
        if (segment === "sigil") sigil(a, b);
        else if (segment === "punctuation" || segment === "close") punctuate(a, b);
        else if (segment === "root") emit(native ? "nativeRoot" : "referenceRoot", a, b);
        else if (segment === "key") literal(native ? "nativeProperty" : "referenceKey", a, b, closed === true);
        else if (segment === "index") emit("referenceIndex", a, b);
        else emit(native ? "nativeProperty" : "referencePath", a, b);
      });
      if (at === 0 && reference?.end === value.length) parsed = reference;
      if (reference !== undefined) at = reference.end - 1;
      else if (!quoted || qualifier !== "str") break;
      else if (consumed > at) at = consumed - 1;
    }
    flush(to);
    if (quoted) {
      // Escapes own their bytes even when the decoded character is part of a reference.
      for (const escape of decoded!.escapes) parts.push({ start: from + escape.start, end: from + escape.end, role: "escape" });
      this.fillOperand(from, to, "string", parts);
      if (closed) this.role("quote", end - 1);
    } else {
      for (const part of parts) this.spans.push(part);
    }
    if (this.cursor === undefined || this.cursor < from || this.cursor > to || decoded?.complete === false) return undefined;
    const cursor = decoded === undefined ? this.cursor - from : decoded.boundaries.indexOf(this.cursor - from);
    if (cursor < 0) return undefined;
    const part = parsed === undefined ? undefined : { parsed, checkpoint: part_reference_checkpoint(value, cursor, !quoted) };
    return { source: value, cursor, map, quoted, quoteMissing: quoted && !closed, escapedSigil: literalSigils?.has(0) ?? false,
      hasPartReference, part, operation };
  }

  private fillOperand(start: number, end: number, base: EventSourceRole, parts: readonly EventSourceSpan[]): void {
    const points = [...new Set([start, end, ...parts.flatMap(span => [span.start, span.end])])].sort((a, b) => a - b);
    let active = 0;
    const semantic = parts.filter(span => span.role !== "escape");
    const escapes = parts.filter(span => span.role === "escape").sort((a, b) => a.start - b.start);
    let escape = 0;
    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1]!, b = points[i]!;
      while (semantic[active] !== undefined && semantic[active]!.end <= a) active++;
      while (escapes[escape] !== undefined && escapes[escape]!.end <= a) escape++;
      const projected = semantic[active]?.start !== undefined && semantic[active]!.start <= a ? semantic[active]!.role : base;
      const role = projected !== "quote" && escapes[escape]?.start !== undefined && escapes[escape]!.start <= a ? "escape" : projected;
      this.role(role, a, b);
    }
  }
}
