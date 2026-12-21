import { assemble_authored_document } from "../../../src/api/document/hson-authored.js";
import { parse_hson_attached, parse_hson_interpolated_template } from "../../../src/api/transform/parsers/parse-hson.js";
import { starts_executable_application, tokenize_authored_data_library, tokenize_hson, type HsonTemplateSlot } from "../../../src/api/transform/parsers/tokenize-hson.js";
import type { Position, RawAttr, Tokens } from "../../../src/api/transform/token.types.js";
import { parse_authored_document_library } from "../../../src/api/livemap/livemap.document.quad-authoring.js";
import { OBJ_TAG } from "../../../src/core/constants.js";
import { canonical_hson_data_from_node } from "../../../src/core/hson-data-canonical-codec.js";
import { make_leaf } from "../../../src/api/transform/parsers/parse-tokens.js";
import { tokenize_authored_part } from "../../../src/internal/authored-part-source.js";
import { parse_named_document_event } from "../../../src/internal/authored-events.js";
import { parse_authored_query } from "../../../src/internal/authored-queries.js";
import { lower_executable_application, read_executable_application } from "../../../src/internal/executable-application.js";
import type { PartEvents } from "../../../src/internal/part-events.js";
import { compile_hson_schema_declaration } from "../../../src/internal/hson-schema/authored/compile-source.js";
import { HsonSourceProvenanceBuilder, type HsonAttributeSourceRole, type HsonTokenSourceEvidence } from "../../../src/internal/hson-source-provenance/hson-source-provenance.js";
import { raw_hson_template_literal } from "../../../src/internal/trusted-schema-diagnostics/interpolation-source.js";
import { afterEditingTrivia, type EditingLayout, type StructuralRange } from "./source-structure.js";
import type { StructuralEdit, StructuralRegion } from "./structural-editing.js";
import { lineStart, type StructuralIndentation, type StructuralLayout } from "./structural-layout.js";

function contains(outer: StructuralRange, inner: StructuralRange): boolean {
  return outer.start <= inner.start && inner.end <= outer.end;
}

function intersects(left: StructuralRange, right: StructuralRange): boolean {
  return left.start < right.end && right.start < left.end;
}

/** Source edits only touch literal segments. Runtime slots stay zero-width in
 * the reader's source, with their original order and separate host boundaries. */
function formattingInput(text: string, range: StructuralRange, holes: readonly StructuralRange[],
  edits: readonly StructuralEdit[] = []) {
  const segments: { start: number; end: number; boundaries: readonly number[] }[] = [];
  const slots: HsonTemplateSlot[] = [];
  let source = "";
  let start = range.start;
  let nextEdit = 0;
  for (const hole of [...holes, {start: range.end, end: range.end}]) {
    const literal = { start, end: hole.start };
    let host = text.slice(literal.start, literal.end);
    const first = nextEdit;
    while (nextEdit < edits.length && contains(literal, edits[nextEdit]!)) nextEdit++;
    for (let index = nextEdit - 1; index >= first; index--) {
      const edit = edits[index]!;
      host = host.slice(0, edit.start - start) + edit.text + host.slice(edit.end - start);
    }
    // Using the same raw projection also preserves CRLF correspondence before
    // a candidate is rendered. Only the original maps are used to plan edits.
    const projected = edits.length === 0 ? raw_hson_template_literal(text, literal)
      : raw_hson_template_literal(host, {start: 0, end: host.length});
    segments.push({start: source.length, end: source.length + projected.raw.length, boundaries: projected.boundaries});
    source += projected.raw;
    if (hole.start !== range.end) slots.push({offset: source.length, substitution: slots.length});
    start = hole.end;
  }
  if (nextEdit !== edits.length) return undefined;
  return {source, slots, hostRange(start: number, end: number): StructuralRange | undefined {
    const first = segments.find(segment => segment.start <= start && start < segment.end);
    const last = segments.find(segment => segment.start < end && end <= segment.end);
    if (first === undefined || last === undefined) return undefined;
    return {start: first.boundaries[start - first.start]!, end: last.boundaries[end - last.start]!};
  }};
}

type FormattingInput = NonNullable<ReturnType<typeof formattingInput>>;
type ReaderResult = Readonly<{meaning: string; facts?: FormattingFacts}>;

class FormattingFacts extends HsonSourceProvenanceBuilder {
  readonly tokens: Tokens[] = [];
  readonly objects: number[] = [];
  readonly contentQuotes = new Set<number>();
  readonly attributeValues: StructuralRange[] = [];

  constructor(private readonly input: FormattingInput) { super(); }

  override recordToken(token: Tokens, evidence: HsonTokenSourceEvidence) {
    super.recordToken(token, evidence);
    this.tokens.push(token);
    if (token.kind === "OPEN" && token.tag === OBJ_TAG) {
      const range = this.input.hostRange(token.pos.index, token.pos.index + 1);
      if (range !== undefined) this.objects.push(range.start);
    }
    if (token.kind === "TEXT" && token.quoted && evidence.roles.coverage !== undefined) {
      const {start, end} = evidence.roles.coverage;
      const range = this.input.hostRange(start, end);
      if (range !== undefined) this.contentQuotes.add(range.start);
    }
  }

  override recordAttribute(attr: RawAttr, roles: Partial<Record<HsonAttributeSourceRole, StructuralRange>>) {
    super.recordAttribute(attr, roles);
    const value = roles.value;
    const range = value && this.input.hostRange(value.start, value.end);
    if (range) this.attributeValues.push(range);
  }
}

// Positional facts are separate from a reader's semantic result. Match
// Position records by their shape so authored keys such as "start" survive.
function position(value: unknown): value is Position {
  return typeof value === "object" && value !== null && Object.keys(value).length === 3
    && "line" in value && "col" in value && "index" in value
    && typeof value.line === "number" && typeof value.col === "number" && typeof value.index === "number";
}

function meaningKey(value: unknown): string {
  return JSON.stringify(value, function (key, item) {
    if (position(item)) return undefined;
    if (item instanceof Set) return [...item];
    if (item instanceof Map) return [...item];
    if (Object.is(item, -0)) return {negativeZero: true};
    if (typeof item === "number" && (["keyStart", "keyEnd", "closeArguments"].includes(key)
      || (key === "start" || key === "end") && typeof this.start === "number" && typeof this.end === "number")) return undefined;
    return item;
  });
}

function eventMeaning(source: string): string {
  return meaningKey(parse_named_document_event(source));
}

function tokenMeaning(tokens: readonly Tokens[], events?: PartEvents, authoredPart = false): string {
  return meaningKey(tokens.map(token => {
    if (token.kind === "ARR_OPEN" || token.kind === "ARR_CLOSE") {
      const {symbol: _, ...rest} = token;
      return rest;
    }
    if (token.kind !== "OPEN") return token;
    return {...token, rawAttrs: token.rawAttrs.map(attr => {
      if (attr.inlineEvent !== undefined) return {...attr, inlineEvent: events?.get(attr.name.slice("event:".length))};
      const value = attr.value;
      if (!authoredPart || value === undefined || value.quoted || !starts_executable_application(value.text)) return attr;
      // The admitted graph stores this initializer's spelling. Compare its
      // lowered program so layout can change without altering execution.
      return {...attr, value: {...value, text: meaningKey(read_executable_application(value.text, true))}};
    })};
  }));
}

function read(input: FormattingInput, region: StructuralRegion, factsNeeded: boolean): ReaderResult | undefined {
  const {source, slots} = input;
  try {
    if (region.executableData !== undefined) {
      const programs: unknown[] = [];
      const tokens = tokenize_authored_data_library(source, (name, reference, fallback) => programs.push([name, reference, fallback]),
        undefined, (name, application) => programs.push([name, lower_executable_application(application)]));
      return {meaning: meaningKey([tokenMeaning(tokens), programs])};
    }
    if (region.event) return slots.length === 0 ? {meaning: eventMeaning(source)} : undefined;
    if (region.authoringKind === "query") {
      return slots.length === 0 ? {meaning: meaningKey(parse_authored_query(source))} : undefined;
    }
    if (region.authoringKind === "schema") {
      if (slots.length) return undefined;
      const result = compile_hson_schema_declaration(source);
      return result.ok ? {meaning: meaningKey(result.value.orderedDefinition)} : undefined;
    }

    const facts = new FormattingFacts(input);
    // Actual template slots participate in lowering. The distinct sample
    // values let the comparison distinguish their ownership as well as order.
    const substitutions = slots.map(({substitution}) => `hsonEditorSlot${substitution}End`);
    const mode = region.authoringKind === "data" ? "data" : "canonical";
    let events: PartEvents | undefined;
    if (slots.length) {
      const values = substitutions.map(marker => [make_leaf(marker)]);
      if (region.authoredDocument) {
        const parsed = tokenize_authored_part(source, facts, {slots, substitutions});
        assemble_authored_document(parsed.tokens, values, new Map(), facts);
        events = parsed.parsed;
      } else {
        const tokens = tokenize_hson(source, 0, facts, slots, mode, substitutions);
        const root = parse_hson_interpolated_template(source, mode, values, tokens);
        if (mode === "data") canonical_hson_data_from_node(root);
      }
    } else if (region.authoredDocument) {
      events = parse_authored_document_library(source, facts).events;
    } else {
      parse_hson_attached(source, {}, facts);
    }
    return {meaning: tokenMeaning(facts.tokens, events, region.authoredDocument), ...(factsNeeded ? {facts} : {})};
  } catch { return undefined; }
}

function newlineNear(text: string, offset: number): string {
  const next = text.indexOf("\n", offset);
  const newline = next === -1 ? text.lastIndexOf("\n", offset) : next;
  return text[newline - 1] === "\r" ? "\r\n" : "\n";
}

function indentationEdits(text: string, range: StructuralRange, layout: StructuralLayout,
  options: StructuralIndentation, opaque: readonly StructuralRange[]): StructuralEdit[] {
  const edits: StructuralEdit[] = [];
  let opaqueIndex = 0;
  for (let start = lineStart(text, range.start); start < range.end;) {
    const newline = text.indexOf("\n", start);
    const end = newline === -1 ? range.end : Math.min(newline, range.end);
    const indent = /^[ \t]*/.exec(text.slice(start, end))![0];
    const content = start + indent.length;
    while (opaque[opaqueIndex] !== undefined && opaque[opaqueIndex]!.end <= start) opaqueIndex++;
    const span = opaque[opaqueIndex];
    if (start >= range.start && content < end && text[content] !== "\r" && (!span || span.start >= content)) {
      const level = layout.lineLevel(content);
      if (level !== undefined) {
        const indentation = layout.indentation(level, options);
        if (indent !== indentation) edits.push({start, end: content, text: indentation});
      }
    }
    if (newline === -1) break;
    start = newline + 1;
  }
  return edits;
}

function preferredHorizontalTrivia(text: string, {start, end}: StructuralRange): string {
  const left = text[start - 1] ?? "";
  const right = text[end] ?? "";
  const adjacent = ["<", "[", "«", ",", "="].includes(left)
    || [">", "]", "»", ",", "="].includes(right) || text.startsWith("/>", end);
  return adjacent ? "" : " ";
}

function horizontalEdits(text: string, source: EditingLayout, range: StructuralRange,
  opaque: readonly StructuralRange[], occupied: readonly StructuralEdit[]): StructuralEdit[] {
  const edits: StructuralEdit[] = [];
  const comments = source.trivia.filter(span => span.kind === "comment");
  for (const span of source.trivia) {
    if (span.kind !== "whitespace" || span.start <= range.start || span.end >= range.end) continue;
    const start = lineStart(text, span.start);
    if (span.start === start || !/^[ \t]+$/.test(text.slice(span.start, span.end))
      || opaque.some(other => intersects(span, other))
      || occupied.some(other => contains(span, other) || intersects(span, other))) continue;
    const end = text.indexOf("\n", span.end);
    if (comments.some(comment => comment.start >= start && (end === -1 || comment.start < end))) continue;
    const replacement = preferredHorizontalTrivia(text, span);
    if (text.slice(span.start, span.end) !== replacement) edits.push({start: span.start, end: span.end, text: replacement});
  }
  return edits;
}

function quoteEdits(text: string, source: EditingLayout, facts: FormattingFacts | undefined, range: StructuralRange,
  holes: readonly StructuralRange[], requested?: StructuralRange): StructuralEdit[] {
  const edits: StructuralEdit[] = [];
  const dataOperands = source.frames.filter(frame => frame.authoredCloser
    && (frame.role === "eventData" || frame.role === "arguments" || frame.role === "application"));
  for (const quote of source.quotes) {
    const content = facts?.contentQuotes.has(quote.start) || dataOperands.some(frame =>
      frame.start < quote.start && quote.end <= frame.end!);
    if (!quote.closed || !content || !contains(range, quote)
      || requested !== undefined && !contains(requested, quote)) continue;
    const close = quote.end - 1;
    const lastLine = lineStart(text, close);
    if (lastLine <= quote.start || !/^[ \t]*$/.test(text.slice(lastLine, close))) continue;
    const newline = lastLine - (text[lastLine - 2] === "\r" ? 2 : 1);
    const edit = {start: newline, end: close, text: ""};
    const opening = text[quote.start + 1] === "\r" && text[quote.start + 2] === "\n" ? quote.start + 2 : quote.start + 1;
    // Removing the closing framing leaves the same interior lines. A blank
    // final content line could become a second frame and lose a terminal LF.
    if (text[opening] !== "\n" || newline <= opening
      || /^[ \t]*$/.test(text.slice(lineStart(text, newline), newline))
      || holes.some(hole => intersects(hole, edit)) || quote.embedded.some(operand => intersects(operand, edit))) continue;
    edits.push(edit);
  }
  return edits;
}

function orderedEdits(edits: readonly StructuralEdit[], requested: StructuralRange | undefined,
  holes: readonly StructuralRange[]): StructuralEdit[] {
  const ordered = edits.filter(edit => (requested === undefined || contains(requested, edit) && edit.start < requested.end)
    && holes.every(hole => !intersects(edit, hole) && !(edit.start === edit.end && hole.start < edit.start && edit.start < hole.end)))
    .sort((left, right) => left.start - right.start || left.end - right.end);
  const result: StructuralEdit[] = [];
  for (const edit of ordered) {
    const previous = result.at(-1);
    if (previous !== undefined && previous.start === edit.start && previous.end === edit.start) {
      result[result.length - 1] = {...edit, text: previous.text + edit.text};
    } else if (previous === undefined || previous.end <= edit.start) result.push(edit);
  }
  return result;
}

function familyProtections(source: EditingLayout, region: StructuralRegion): StructuralRange[] {
  const predicates = region.authoringKind === "query"
    ? source.frames.flatMap(frame => frame.role === "predicate" && frame.end !== undefined
      ? [{start: frame.start, end: frame.end + 1}] : []) : [];
  return [...source.protectedRanges, ...predicates].sort((left, right) => left.start - right.start);
}

function layoutEdits(text: string, region: StructuralRegion, source: EditingLayout, layout: StructuralLayout,
  range: StructuralRange, options: StructuralIndentation, requested: StructuralRange | undefined,
  opaque: readonly StructuralRange[], readerOnly: boolean, objects?: ReadonlySet<number>) {
  const indent = indentationEdits(text, range, layout, options, opaque)
    .filter(edit => !(region.event && (text.startsWith("//", edit.end)
      || region.protectedRanges.some(hole => hole.start === edit.end))));
  const compact: StructuralEdit[] = [];
  const joined = new Set<number>();
  for (const group of layout.formattingCloserRuns()) {
    const first = group.range.start;
    const open = group.members[0]!.source.start;
    const inline = !/^[ \t]*$/.test(text.slice(lineStart(text, first), first));
    // An inline child may precede other line-leading closes. It keeps its
    // line, while the remaining run takes the shared final return anchor.
    const moveInline = inline && objects?.has(open) && layout.multilineObject(open, open + 1)
      && layout.closerGroup(first)?.members.length === 1 && (requested === undefined || open >= requested.start);
    const run = inline && !moveInline ? group.followingLines : group;
    if (run === undefined || !contains(range, run.range) || requested !== undefined && !contains(requested, run.range)
      || opaque.some(span => intersects(span, run.range))
      || readerOnly && run.members.some(member => member.confidence !== "reader")) continue;
    if (layout.closerGroup(run.members.at(-1)!.source.end!)?.authoredCloser === false) continue;
    const start = lineStart(text, run.range.start);
    const prefix = text.slice(start, run.range.start);
    const indentation = layout.indentation(run.returnTo, options);
    if (inline && moveInline) {
      // A lone inline close of a multiline object already has an own-line
      // policy. Project its new run in the same pass.
      const gap = /[ \t]*$/.exec(prefix)![0];
      const edit = {start: run.range.start - gap.length, end: run.range.start,
        text: newlineNear(text, run.range.start) + indentation};
      if (opaque.some(span => intersects(span, edit))) continue;
      compact.push(edit);
    } else {
      if (start < range.start || requested !== undefined && start < requested.start) continue;
      if (prefix !== indentation) compact.push({start, end: run.range.start, text: indentation});
    }
    let previous = run.range.start;
    for (const member of run.members) {
      const at = member.source.end!;
      if (previous < at) compact.push({start: previous, end: at, text: ""});
      joined.add(at);
      previous = at + member.source.closer!.length;
    }
  }
  const withoutJoined = indent.filter(edit => !joined.has(edit.end));
  return {indent, compact, withoutJoined, joined};
}

function typography(text: string, source: EditingLayout, layout: StructuralLayout, range: StructuralRange,
  original: FormattingInput, facts: FormattingFacts | undefined, schema: boolean, options: StructuralIndentation,
  requested: StructuralRange | undefined, joined: ReadonlySet<number>): StructuralEdit[] {
  const edits: StructuralEdit[] = [];
  if (facts !== undefined) {
    for (const open of facts.objects) {
      const first = afterEditingTrivia(text, open + 1);
      const placement = layout.multilineObject(open, first);
      if (placement === undefined) continue;
      const {close} = placement;
      if (!contains(range, {start: open, end: close + 1})
        || requested !== undefined && !contains(requested, {start: open, end: close + 1})) continue;
      const lineEnd = text.indexOf("\n", first);
      if (placement.firstMemberInline && !source.trivia.some(trivia =>
        trivia.kind === "comment" && trivia.start > open && trivia.start < lineEnd)) {
        edits.push({start: open + 1, end: first, text: newlineNear(text, open) + layout.indentation(placement.continuation, options)});
      }
      const start = lineStart(text, close);
      if (!joined.has(close) && (layout.closerGroup(close)?.members.length ?? 0) < 2 && !/^[ \t]*$/.test(text.slice(start, close))) {
        const gap = /[ \t]*$/.exec(text.slice(start, close))![0];
        edits.push({start: close - gap.length, end: close, text: newlineNear(text, close) + layout.indentation(placement.returnTo, options)});
      }
    }

    let previous: Tokens | undefined;
    for (const token of facts.tokens) {
      const span = original.hostRange(token.pos.index, token.pos.index + 1);
      if (span !== undefined) {
        const at = span.start;
        const previousName = previous?.kind === "OPEN" ? previous.tag : undefined;
        const adjacentMember = previousName !== undefined && previous !== undefined
          && original.source.slice(previous.pos.index, token.pos.index) === previousName;
        if (adjacentMember && (text[at] === "<" || text[at] === "«" || text[at] === "[")) {
          edits.push({start: at, end: at, text: " "});
        }
        if (token.kind === "ARR_OPEN" && text[at] === "[") {
          const array = layout.frame(at);
          const close = array?.source.end;
          if (array?.authoredCloser && close !== undefined && array.source.closer === "]"
            && (requested === undefined || contains(requested, {start: at, end: close + 1}))) {
            edits.push({start: at, end: at + 1, text: "«"}, {start: close, end: close + 1, text: "»"});
          }
        }
      }
      previous = token;
    }
  }
  if (schema) for (const frame of source.frames) {
    if (frame.opener !== "[" || frame.closer !== "]" || frame.end === undefined || !frame.authoredCloser
      || requested !== undefined && !contains(requested, {start: frame.start, end: frame.end + 1})) continue;
    edits.push({start: frame.start, end: frame.start + 1, text: "«"},
      {start: frame.end, end: frame.end + 1, text: "»"});
  }
  return edits;
}

function admittedEdits(text: string, region: StructuralRegion, source: EditingLayout, layout: StructuralLayout,
  range: StructuralRange, options: StructuralIndentation, requested: StructuralRange | undefined,
  opaque: readonly StructuralRange[], original: FormattingInput, before: ReaderResult, recovery: boolean,
  readCandidate = (input: FormattingInput) => read(input, region, false)): StructuralEdit[] {
  const holes = region.protectedRanges.filter(hole => contains(range, hole));
  const plans = layoutEdits(text, region, source, layout, range, options, requested, opaque, false,
    recovery ? undefined : new Set(before.facts?.objects));
  const quotes = quoteEdits(text, source, before.facts, range, holes, requested);
  const rejected = new Set<string>();
  const trial = (candidates: readonly StructuralEdit[]) => {
    const edits = orderedEdits(candidates, requested, holes);
    if (!edits.length) return edits;
    const key = JSON.stringify(edits);
    if (rejected.has(key)) return undefined;
    const input = formattingInput(text, range, holes, edits);
    if (input !== undefined && readCandidate(input)?.meaning === before.meaning) return edits;
    rejected.add(key);
    return undefined;
  };
  const decorations = (joined: ReadonlySet<number>) => recovery ? [] : typography(text, source, layout, range, original,
    before.facts, region.authoringKind === "schema", options, requested, joined);
  const general = before.facts !== undefined && !recovery;
  const optional = [...decorations(plans.joined), ...quotes];
  const mandatory = [...plans.withoutJoined, ...plans.compact];
  let cosmetic: StructuralEdit[] = [];
  if (general) {
    const uncertain = source.pairs.flatMap(pair => {
      if (!pair.close || pair.open !== undefined && layout.frame(pair.open.start)?.authoredCloser
        || (pair.role === "path" || pair.role === "reference") && pair.evidence === "reader") return [];
      const span = source.trivia.find(trivia => trivia.kind === "whitespace" && trivia.end === pair.close!.start);
      return [{start: span?.start ?? pair.close.start, end: pair.close.end}];
    });
    cosmetic = horizontalEdits(text, source, range, [...opaque, ...before.facts!.attributeValues, ...uncertain], [...optional, ...mandatory])
      .filter(edit => holes.every(hole => edit.start !== hole.end));
  }
  return trial([...mandatory, ...optional, ...cosmetic])
    ?? trial([...mandatory, ...quotes])
    ?? trial([...plans.indent, ...quotes])
    ?? trial(plans.indent)
    ?? [];
}

const originalInputs = new WeakMap<EditingLayout, Readonly<{input?: FormattingInput; before?: ReaderResult}>>();

export function formatStructuralRegion(text: string, region: StructuralRegion, source: EditingLayout, layout: StructuralLayout,
  options: StructuralIndentation, requested?: StructuralRange): readonly StructuralEdit[] {
  const opaque = familyProtections(source, region);
  const range = region.bodyRange;
  let original = originalInputs.get(source);
  if (original === undefined) {
    const input = formattingInput(text, range, region.protectedRanges);
    original = {input, before: input === undefined ? undefined : read(input, region, true)};
    originalInputs.set(source, original);
  }
  const {input, before} = original;
  const event = region.event;
  const eventRoot = event?.rootStart === undefined ? undefined : layout.frame(event.rootStart);
  if (event && !eventRoot) return [];
  let edits: StructuralEdit[];
  if (input !== undefined && before !== undefined) {
    edits = admittedEdits(text, region, source, layout, range, options, requested, opaque, input, before, false);
  } else if (eventRoot && region.mixedScratchpad) {
    return [];
  } else if (eventRoot) {
    // Continue the established standalone Event indentation recovery. It
    // adjusts reached line prefixes, leaving all closer runs in place.
    const rootEnd = eventRoot.source.end === undefined ? range.end : eventRoot.source.end + 1;
    edits = orderedEdits(indentationEdits(text, {...range, end: rootEnd}, layout, options, opaque)
      .filter(edit => !text.startsWith("//", edit.end) && !region.protectedRanges.some(hole => hole.start === edit.end)),
    requested, region.protectedRanges);
  } else {
    edits = recoverFormatting(text, region, source, layout, options, requested, opaque);
  }
  // The closing backtick belongs to the host. Its line is an Event-specific
  // coordination decision, guarded by the original host and reader bounds.
  const endLine = lineStart(text, range.end);
  if (region.kind === "template" && event && eventRoot && endLine > eventRoot.source.start
    && /^[ \t]*$/.test(text.slice(endLine, range.end))
    && !opaque.some(span => span.start < range.end && span.end > endLine)
    && (eventRoot.source.end === undefined || /^[ \t\r\n]*$/.test(text.slice(eventRoot.source.end + 1, range.end)))
    && (!requested || endLine >= requested.start && range.end < requested.end)
    && text.slice(endLine, range.end) !== event.hostIndentation) {
    edits.push({start: endLine, end: range.end, text: event.hostIndentation});
  }
  return edits;
}

function recoveredPrefixEdit(text: string, body: StructuralRange, layout: StructuralLayout,
  content: number, options: StructuralIndentation): StructuralEdit | undefined {
  const start = lineStart(text, content);
  const prefix = text.slice(start, content);
  if (start < body.start || !/^[ \t]*$/.test(prefix)) return;
  const indentation = layout.indentation(layout.position(content).level, options);
  if (prefix !== indentation) return {start, end: content, text: indentation};
}

function recoverFormatting(text: string, region: StructuralRegion, source: EditingLayout, layout: StructuralLayout,
  options: StructuralIndentation, requested: StructuralRange | undefined, opaque: readonly StructuralRange[]): StructuralEdit[] {
  const edits: StructuralEdit[] = [];
  let covered = region.bodyRange.start;
  for (const frame of source.frames) {
    if (!frame.authoredCloser || frame.end === undefined || frame.closer === undefined || frame.start < covered
      || frame.interrupted || frame.recoveredOpen || source.elementHeaders.get(frame.start)?.interrupted) continue;
    const application = frame.role === "application" && frame.closeEvidence === "reader"
      && starts_executable_application(text, frame.start - 1);
    const range = {start: frame.start - Number(application), end: frame.end + frame.closer.length};
    const event = source.events.find(site => site.complete && site.range.start === frame.start);
    // Independent admission cannot resolve a competing enclosing owner. In an
    // interrupted header only an exact reached reader island is eligible.
    if (!application && event === undefined && (frame.opener !== "<" && frame.opener !== "[" && frame.opener !== "«"
      || frame.closeEvidence !== "reader" && layout.enclosing(frame.start)?.confidence === "unknown")) continue;
    if (region.protectedRanges.some(hole => intersects(hole, range) && !contains(range, hole))) continue;
    const island: StructuralRegion = {...region, bodyRange: range, executableData: undefined,
      authoringKind: region.authoringKind === "query" || region.authoringKind === "schema" ? "data" : region.authoringKind,
      event: event === undefined ? undefined : {rootStart: frame.start, hostIndentation: region.baseIndentation}};
    const readIsland = (input: FormattingInput) => {
      if (!application) return read(input, island, true);
      if (input.slots.length !== 0) return undefined;
      try { return {meaning: meaningKey(read_executable_application(input.source, true))}; }
      catch { return undefined; }
    };
    const input = formattingInput(text, range, region.protectedRanges.filter(hole => contains(range, hole)));
    const before = input === undefined ? undefined : readIsland(input);
    if (input === undefined || before === undefined) continue;
    edits.push(...admittedEdits(text, island, source, layout, range, options, requested, opaque, input, before, true, readIsland)
      .filter(edit => edit.end > frame.start));
    const header = source.elementHeaders.get(frame.start);
    if (event?.attachment === undefined && (frame.closeEvidence === "reader"
      || header?.contentStart !== undefined && !header.interrupted)) {
      const prefix = recoveredPrefixEdit(text, region.bodyRange, layout, range.start, options);
      if (prefix) edits.push(prefix);
    }
    if (event?.attachment !== undefined) {
      const attachment = layout.frame(event.attachment);
      if (attachment?.confidence === "reader" && attachment.authoredCloser) {
        const span = {start: range.start, end: attachment.source.end! + attachment.source.closer!.length};
        const {compact} = layoutEdits(text, region, source, layout, span, options, requested, opaque, true);
        for (const edit of compact) {
          const existing = edits.findIndex(prior => intersects(prior, edit) || prior.start === edit.start);
          if (existing !== -1) edits.splice(existing, 1);
          edits.push(edit);
        }
        const parent = source.elementHeaders.get(attachment.source.parent ?? -1);
        const item = parent?.items.find(item => item.value?.attachment !== undefined
          && attachment.source.parent! + item.value.start === event.attachment);
        for (const content of [frame.start, item === undefined ? undefined : attachment.source.parent! + item.range.start]) {
          if (content === undefined) continue;
          const prefix = recoveredPrefixEdit(text, region.bodyRange, layout, content, options);
          if (prefix) edits.push(prefix);
        }
      }
    }
    covered = range.end;
  }

  return orderedEdits(edits, requested, region.protectedRanges);
}
