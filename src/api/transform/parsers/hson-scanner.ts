import { parse_canonical_hson_data, serialize_canonical_hson_data } from "../../../core/hson-data-canonical-codec.js";
import { decode_hson_quoted_source } from "../../../internal/hson-quoted-source.js";
import { is_css_custom_property } from "../../../core/css-custom-property.js";
import { decode_header_value } from "../utils/hson-utils/decode-header-value.js";
import { scan_maintained_reference, scan_maintained_reference_head, type AuthoredReference } from "../../../internal/maintained-reference.js";
import { has_authored_part_opener, part_scoped_text_references, PART_DECLARATION, PART_DECLARATION_PREFIX, PART_LOCAL_REFERENCE_MIGRATION, is_part_parameter_name, is_part_data_qualifier, is_part_scalar_argument, part_argument_name, is_part_maintained_operand, is_part_maintained_attribute, is_part_receiving_attribute, is_part_iterator_attribute, type PartArgumentKind, part_declaration_issue, part_direction_issue, part_placeholder_placement_issue, part_reference_checkpoint, part_placeholder_matches, scan_part_reference, whole_part_reference, part_structural_reference, type PartReference } from "../../../internal/part-placeholder.js";
import { part_quoted_coordinate_issue } from "../../../internal/part-coordinates.js";
import { reserved_part_attribute_issue } from "../../../internal/part-placeholder.js";
import { scan_part_lexical_fallback } from "../../../internal/part-placeholder.js";
import { admit_hson_number, HSON_NUMBER_LITERAL, read_bare_hson_scalar } from "../../../core/hson-number.js";
import { decode_part_string_sigils, escape_cross_slot_part_references } from "../../../internal/part-scalar-source.js";
import { serialize_primitive_hson } from "../utils/primitive-utils/serialize-primitive.utils.js";
import { normalize_hson_content_string } from "../../../core/hson-content-string.js";
import { HSON_MAX_NESTING, HSON_SYS_PREFIX, OBJ_TAG } from "../../../core/constants.js";
import {
  CREATE_ARR_CLOSE_TOKEN,
  CREATE_ARR_OPEN_TOKEN,
  CREATE_EMPTY_OBJ_TOKEN,
  CREATE_END_TOKEN,
  CREATE_OPEN_TOKEN,
  CREATE_TEXT_TOKEN,
} from "../token-factories.js";
import { ARR_SYMBOL, CLOSE_KIND } from "../token.types.js";
import type { ArraySymbol, CloseKind, Position, RawAttr, Tokens, AuthoredQuadDeclaration } from "../token.types.js";
import { _throw_transform_err } from "../utils/sys-utils/throw-transform-err.utils.js";
import { read_transform_error_details } from "../../../core/errors.js";
import { is_persisted_quid } from "../../../core/hson-node-quid.js";
import {
  hson_identifier_end,
  is_hson_bare_name_char,
  is_hson_identifier,
  is_hson_bare_name_start,
  is_valid_hson_data_name,
} from "../../../core/hson-name.js";
import { assert_authored_hson_source_name } from "../utils/hson-utils/hson-source-name.js";
import { AUTHORED_EVENT_FLAGS, AUTHORED_EVENT_OUTCOMES, AUTHORED_EVENT_TAG, type AuthoredEventOutcomeName } from "../../../core/authored-event-names.js";
import type { PredicateOperand, PredicateRange, PredicateReferenceSegment, PredicateRole, PredicateSource } from "../../../internal/authored-predicate.js";
import type { Primitive } from "../../../core/types.js";
import { MAX_EVENT_TIMING_MS } from "../../../internal/event-timing.js";
import type { InteractionTiming } from "../../../types/interaction.descriptor.types.js";
import { scan_native_event_operation, starts_native_event_operation } from "../../../internal/event-operation-source.js";
import { EVENT_ARGUMENT_QUALIFIERS, type EventArgumentQualifier } from "../../../internal/event-argument-plan.js";
import { EventAuthoringObserver, event_destination_domain, type EventAuthoringObservation } from "../../../internal/event-authoring-source.js";
import type {
  HsonSourceLexicalCollector,
  HsonTokenSourceEvidence,
} from "../../../internal/hson-source-provenance/hson-source-provenance.js";

/** Optional document header admission. Data scans use only the shared grammar. */
type HsonElementPropertyQualifier = (
  attrs: RawAttr[], governed: boolean, authored: boolean, fail: (message: string, position: Position) => never,
) => void;

const HSON_TRIVIA = new Set([" ", "\t", "\n", "\r"]);
type EditorStringObservation = { value: string; boundaries: number[] };

/** A reader-reached value boundary. An occupied boundary carries no insertion authority. */
export type DataValueSite = Readonly<{ start: number; end: number; occupied: boolean; arrayOnly?: true }>;

export function observe_data_value_sites(source: string, slots: readonly HsonTemplateSlot[]): readonly DataValueSite[] {
  const sites: DataValueSite[] = [];
  if (source.length > 128_000) return sites;
  const scanner = new HsonScanner(source, 0, undefined, slots, "data", slots.map(() => ""), "data");
  scanner.dataValueSites = sites;
  try { scanner.scan(); } catch { /* Keep the boundaries reached before failure. */ }
  return sites;
}

export type HsonTemplateSlot = Readonly<{ offset: number; substitution: number }>;
export type HsonEditorMode = "canonical" | "data" | "document" | "schema";
export type HsonEditorDataFact = Readonly<{
  path: readonly (string | number)[];
  range: Readonly<{ start: number; end: number }>;
} & ({ kind: "scalar"; value: string | number | boolean | null } | { kind: "object" | "array" | "unknown" | "member" })>;
export type HsonGrammarCheckpoint = Readonly<{
  kind: "member" | "value" | "tag" | "header" | "child" | "attribute-value" | "parameter";
  path: readonly (string | number)[];
  existing: readonly string[];
  range: Readonly<{ start: number; end: number }>;
  openContainers: readonly ("object" | "array" | "element")[];
  /** Interior of a scanner-proven quoted value, including an unfinished EOF value. */
  quoted?: Readonly<{ complete: boolean; closingDelimiters: readonly string[] }>;
  /** Authored data observed by the scanner; interpolation values remain unknown. */
  dataFacts?: readonly HsonEditorDataFact[];
  /** Scanner-owned header observation, including attributes after the cursor. */
  element?: Readonly<{ tag: string; start: number; attributes: readonly RawAttr[]; contentTags: readonly string[] }>;
  attribute?: string;
  /** Lexical observation only; consumers establish semantic Part placement. */
  parameter?: Readonly<{ complete: boolean; prefix: string; namespace: "incoming" | "local"; optional?: true; structural?: boolean; rawAttribute?: RawAttr }>;
  /** Grammar slot only: an occupied value has not yet established an edit range. */
  pendingValue?: boolean;
}>;
export type HsonInterpolationRole = "canonical-value" | "data-value" | "document-content" | "quoted-string" | "part-coordinate";

/** Observe the production scanner at a cursor, before incomplete suffixes fail. */
export function hson_grammar_checkpoint(
  source: string, cursor: number, mode: HsonEditorMode,
  slots: readonly HsonTemplateSlot[] = [], qualifyElementProperties?: HsonElementPropertyQualifier,
): HsonGrammarCheckpoint | undefined {
  if (mode === "schema" || !Number.isInteger(cursor) || cursor < 0 || cursor > source.length || source.length > 128_000) return undefined;
  const stop = {};
  let result: HsonGrammarCheckpoint | undefined;
  const dataFacts: HsonEditorDataFact[] = [];
  const scanner = new HsonScanner(source, 0, undefined, mode === "data" || mode === "document" ? slots : slots.filter(slot => slot.offset < cursor),
    mode, slots.map(() => ""), mode, cursor, checkpoint => {
      if (result === undefined || mode === "document" && result.kind === checkpoint.kind
        && result.range.start === result.range.end && checkpoint.range.start < checkpoint.range.end) result = checkpoint;
      // Data discriminators and Document attributes may follow the cursor.
      if (mode !== "data" && mode !== "document") throw stop;
    }, undefined, undefined, mode === "document", fact => { dataFacts.push(fact); });
  try { scanner.scan(undefined, qualifyElementProperties); } catch (error) {
    if (error !== stop && result === undefined) return undefined;
    if (mode === "data" && read_transform_error_details(error)?.code === "HSON_OBJECT_DUPLICATE_MEMBER") return undefined;
  }
  if (result && mode === "data") return { ...result, dataFacts };
  return result;
}

/** Observe roles only on original source and complete slots; recover in place. */
export function hson_interpolation_roles(source: string, mode: HsonEditorMode, slots: readonly HsonTemplateSlot[],
  qualifyElementProperties?: HsonElementPropertyQualifier,
): readonly (HsonInterpolationRole | undefined)[] {
  const roles: (HsonInterpolationRole | undefined)[] = Array(slots.length).fill(undefined);
  if (mode === "schema" || source.length > 128_000) return roles;
  const substitutions = slots.map(() => "");
  const scanner = new HsonScanner(source, 0, undefined, slots, mode, substitutions, mode, undefined, undefined,
    (index, role) => { roles[index] = role; }, index => { roles[index] = undefined; }, mode === "document");
  // Callbacks retain observed evidence even when scanning stops. Unreached slots
  // stay unknown: truncating source or slots could change their grammar.
  try { scanner.scan(undefined, qualifyElementProperties); } catch { /* A later syntax error does not erase earlier proven roles. */ }
  return roles;
}

export function tokenize_braced_data_operand(source: string, start: number) {
  return new HsonScanner(source, 0).scanDataOperand(start);
}

/** Preserve raw authored source and private substitution boundaries. */
export function scan_hson_template_segments(
  raw: readonly string[],
  substitutions: readonly unknown[],
): Readonly<{ source: string; slots: readonly HsonTemplateSlot[] }> {
  let source = "";
  const slots: HsonTemplateSlot[] = [];
  for (let index = 0; index < substitutions.length; index += 1) {
    source += raw[index]!;
    slots.push({ offset: source.length, substitution: index });
  }
  source += raw[substitutions.length] ?? "";
  return { source, slots };
}

function isHsonTrivia(value: string): boolean {
  return HSON_TRIVIA.has(value);
}

function isUnsupportedWhitespace(value: string): boolean {
  return value !== "" && /\p{White_Space}/u.test(value) && !isHsonTrivia(value);
}

type AttributeOperand = Readonly<{ end: number } & (
  { kind: "quoted" | "reference" | "selector" }
  | { kind: "scalar"; value: number | boolean }
  | { kind: "invalid"; code: string; message: string; unterminatedQuotedKey?: boolean; errorAt?: number }
)>;

/** Source-only classification shared with closer lookahead. Receiving semantics
 * remain with Part admission; only invocation coordinates admit bare literals. */
function classifyAttributeOperand(source: string, start: number,
  { tag, name, framing = false, eventHeader = false, partExecutable = false, scalar, observation }:
  { tag?: string; name?: string; framing?: boolean; eventHeader?: boolean; partExecutable?: boolean; scalar?: "num" | "bool"; observation?: ElementValueSource } = {}): AttributeOperand {
  if (source[start] === '"') return { kind: "quoted", end: start };
  if (source.startsWith("^{", start) && scan_part_reference(source, start) === undefined) {
    const choice = scan_part_lexical_fallback(source, start);
    if (choice !== undefined) {
      const end = choice.end;
      const boundary = end === source.length || isHsonTrivia(source[end]!) || source.startsWith("/>", end)
        || source.startsWith("//", end) || source[end] === '"' || source[end] === "<" || eventHeader && source[end] === ">";
      if (boundary) return {kind: "reference", end};
    }
  }
  let maintained: ElementValueSource["maintained"];
  if (source[start] === "?") {
    if (tag === undefined || name !== undefined && is_part_maintained_operand(tag, name)) maintained = "receiving";
    else if (name !== undefined && !eventHeader && is_part_maintained_attribute(tag, name)) maintained = "part";
  }
  if (observation !== undefined) observation.maintained = maintained;
  if (source.startsWith("?{", start)) {
    const governed = maintained !== undefined;
    if (partExecutable && (tag === undefined || name !== undefined && is_part_receiving_attribute(tag, name))
      && starts_executable_application(source, start)) {
      let application;
      if (observation !== undefined) {
        observation.form = "application";
        observation.application = executableSource(start + 1);
      }
      try {
        application = observation?.application === undefined ? tokenize_part_executable_initializer(source, start)
          : new HsonScanner(source, 0).readPartExecutable(start, false, observation.application);
      }
      catch (cause) {
        if (!framing) throw cause;
      }
      const end = application?.end ?? start + 2;
      if (application === undefined) return {kind: "invalid", end, code: "HSON_EXECUTABLE_APPLICATION_INVALID",
        message: "Expected a complete executable Part initializer."};
      const boundary = end === source.length || isHsonTrivia(source[end]!) || source.startsWith("/>", end)
        || source.startsWith("//", end) || source[end] === '"' || source[end] === "<";
      return boundary ? {kind: "reference", end} : {kind: "invalid", end,
        code: "HSON_EXECUTABLE_APPLICATION_INVALID", message: "Expected a complete executable Part initializer."};
    }
    let reference = scan_maintained_reference(source, start);
    if (reference === undefined && governed && !eventHeader && scan_maintained_reference_head(source, start) !== undefined) {
      try { reference = tokenize_maintained_choice(source, start); } catch { /* Admission reports the invalid operand. */ }
    }
    const end = reference?.end ?? start;
    const boundary = end === source.length || isHsonTrivia(source[end]!) || source.startsWith("/>", end)
      || source.startsWith("//", end) || source[end] === '"' || source[end] === "<" || eventHeader && source[end] === ">";
    if (reference !== undefined && boundary && governed) return { kind: "reference", end };
    return { kind: "invalid", end: reference?.end ?? start + 2, code: "HSON_PART_REFERENCE_INVALID",
      message: "Expected one maintained reference in a governed Part operand." };
  }
  const receivingScalar = partExecutable && tag !== undefined && name !== undefined && is_part_receiving_attribute(tag, name)
    ? name.split(":")[0] : undefined;
  const qualifier = scalar ?? (tag?.toLowerCase() === "hson-part" && name !== undefined ? part_argument_name(name)?.kind : receivingScalar);
  const typedScalar = qualifier === "num" || qualifier === "bool";
  let end = start;
  let references = 0;
  while (end < source.length) {
    const ch = source[end]!;
    if (source[end] === "%" || source[end] === "^" || source.startsWith("#{", end)) {
      const legacy = source.startsWith("#{", end);
      const referenceStart = end;
      const reference = scan_part_reference(source, end);
      if (reference === undefined) {
        // Admission measures the rejected operand for diagnostics. Framing
        // stops at the failed sigil so the enclosing walk sees its delimiters.
        let quotedKey = false;
        while (!framing && end < source.length) {
          const recoveryChar = source[end]!;
          if (quotedKey) {
            if (recoveryChar === "\\") { end = Math.min(end + 2, source.length); continue; }
            if (recoveryChar === '"') quotedKey = false;
          } else {
            if ((recoveryChar === "[" || recoveryChar === ".") && source[end + 1] === '"') {
              quotedKey = true;
              end += 2;
              continue;
            }
            if (isHsonTrivia(recoveryChar) || isUnsupportedWhitespace(recoveryChar)
              || /[<>"]/.test(recoveryChar) || source.startsWith("/>", end) || source.startsWith("//", end)) break;
          }
          end++;
        }
        return { kind: "invalid", end, code: "HSON_PART_REFERENCE_INVALID", unterminatedQuotedKey: quotedKey, errorAt: referenceStart,
          message: legacy ? PART_LOCAL_REFERENCE_MIGRATION : "Invalid or incomplete Part reference in attribute value." };
      }
      references++;
      end = reference.end;
      continue;
    }
    if (isHsonTrivia(ch) || isUnsupportedWhitespace(ch) || /[<>"'`«»\[\]]/.test(ch)
      || source.startsWith("/>", end) || (framing || tag === undefined && !eventHeader || references > 0 || typedScalar) && source.startsWith("//", end)) break;
    end++;
  }
  const text = source.slice(start, end);
  const boundary = end === source.length || isHsonTrivia(source[end]!) || source.startsWith("/>", end)
    || (references > 0 || typedScalar) && source.startsWith("//", end) || source[end] === '"' || source[end] === "<" || eventHeader && source[end] === ">";
  // Recognize the retired spelling only to deliver its migration diagnostic;
  // the completed connector is rejected before a node is admitted.
  const selector = tag?.toLowerCase() === "hson-part" && (name === "lib" || name === "lib:at" || name === "at");
  if (selector && references !== 0 && boundary) {
    const whole = whole_part_reference(text);
    const parts = whole === undefined ? part_placeholder_matches(text, undefined, undefined, true) : [whole];
    if (parts !== undefined && parts.length > 0) {
      let result = "", from = 0;
      for (const part of parts) { result += text.slice(from, part.start) + "_"; from = part.end; }
      result += text.slice(from);
      const segments = result.split("/");
      if (segments.length <= (name === "lib" ? 1 : 2)
        && segments.every(segment => segment.length > 0 && segment !== ".." && !/[\\{}=]/.test(segment))) return {kind: "selector", end};
    }
  }
  if (references !== 0) {
    if (boundary && whole_part_reference(text) !== undefined) return { kind: "reference", end };
    return { kind: "invalid", end, code: "HSON_ATTRIBUTE_QUOTES_REQUIRED",
      message: "Partial attribute interpolation requires double quotes; only one complete Part reference may stand bare." };
  }
  if (typedScalar) {
    const value = (eventHeader ? authored_event_operand_ends_at(source, end, false) : boundary) ? read_bare_hson_scalar(text) : undefined;
    if (qualifier === "num" && typeof value === "number" || qualifier === "bool" && typeof value === "boolean") {
      return { kind: "scalar", end, value };
    }
    return { kind: "invalid", end, code: eventHeader ? "HSON_EVENT_DECLARATION_INVALID" : "HSON_PART_ARGUMENT_INVALID",
      message: scalarOperandMessage(qualifier) };
  }
  if (selector) {
    const segments = text.split("/");
    if (boundary && segments.length <= (name === "lib" ? 1 : 2)
      && segments.every(segment => segment.length > 0 && segment !== ".." && !/[\\{}=]/.test(segment))) {
      return { kind: "selector", end };
    }
    return { kind: "invalid", end, code: "HSON_PART_SELECTOR_INVALID",
      message: `Invalid bare ${name} selector; use a ${name === "lib" ? "Library name" : "member or Library/member"}.` };
  }
  return { kind: "invalid", end, code: text.includes("=") ? "HSON_ELEMENT_ATTRIBUTE_VALUE_INVALID" : "HSON_ATTRIBUTE_QUOTES_REQUIRED",
    message: text.includes("=") ? "Malformed unquoted attribute value." : "Literal attribute values require double quotes." };
}

function isEventTimingOperand(source: string, start: number, operand: AttributeOperand): operand is AttributeOperand & { kind: "scalar"; value: number } {
  return operand.kind === "scalar" && typeof operand.value === "number" && operand.value <= MAX_EVENT_TIMING_MS
    && /^[1-9][0-9]*$/.test(source.slice(start, operand.end));
}

function scalarOperandMessage(qualifier: "num" | "bool"): string {
  return `Expected a bare ${qualifier === "num" ? "finite number" : "Boolean"} or a whole typed reference.`;
}

/** Check the same bare selector spelling the authored tokenizer accepts. */
export function is_bare_part_selector(name: "lib:at" | "lib", value: string): boolean {
  const operand = classifyAttributeOperand(value, 0, { tag: "hson-part", name });
  return operand.kind === "selector" && operand.end === value.length;
}

/**
 * Tokenize Hson with one absolute, newline-agnostic source cursor.
 *
 * Physical line boundaries are ordinary whitespace except inside a quoted
 * string and after `//`. Nested elements, object values, and arrays recurse
 * through this scanner without slicing or rebasing the source. Each complete
 * angle construct is closer-classified before its body is lowered.
 */
export function tokenize_hson(
  hson: string,
  depth = 0,
  collector?: HsonSourceLexicalCollector,
  templateSlots: readonly HsonTemplateSlot[] = [],
  interpolationMode?: "canonical" | "document" | "data",
  substitutions: readonly unknown[] = [],
  editorMode?: HsonEditorMode,
  qualifyElementProperties?: HsonElementPropertyQualifier,
): Tokens[] {
  if (depth < 0 || depth >= HSON_MAX_NESTING) {
    _throw_transform_err(
      `Hson nesting depth must be between 0 and ${HSON_MAX_NESTING - 1}`,
      "tokenize_hson",
    );
  }

  return new HsonScanner(hson, depth, collector, templateSlots, interpolationMode, substitutions, editorMode)
    .scan(undefined, qualifyElementProperties);
}

/** Trusted receiving Data source only. @internal */
export function tokenize_authored_data_library(source: string, record: AuthoredDataSlot,
  member?: (name: string) => void, application?: (key: string, tokens: ExecutableApplicationTokens) => void): Tokens[] {
  return new HsonScanner(source, 0).scanAuthoredData(record, member, application);
}

/** Editor-only framing. A closed element may still fail its own parse. */
export function completed_hson_element_ranges(source: string, slots: readonly HsonTemplateSlot[], completePart = false,
  qualifyElementProperties?: HsonElementPropertyQualifier,
) {
  const ranges: { start: number; end: number }[] = [];
  const scanner = new HsonScanner(source, 0, undefined, slots, "document", slots.map(() => ""));
  if (completePart) scanner.readInlinePartEvent = () => {};
  try {
    scanner.scan((start, end) => ranges.push({ start, end }), qualifyElementProperties);
  } catch {
    // Without a scanner-proven closer the remaining source has unknown nesting.
  }
  return ranges;
}

export type InlinePartEvent = (name: string, source: string, at: Position, open: Position, imported?: true) => void;
export type InlinePartStyle = (source: string, at: Position) => void;

/** Explicit authored document-Library context; ordinary scanners retain their grammar. @internal */
export function tokenize_authored_document_library(hson: string, collector?: HsonSourceLexicalCollector,
  template?: Readonly<{ slots: readonly HsonTemplateSlot[]; substitutions: readonly unknown[] }>,
  inlineEvent?: InlinePartEvent,
  qualifyElementProperties?: HsonElementPropertyQualifier,
  inlineStyle?: InlinePartStyle, legacyPart = false,
): Tokens[] {
  const scanner = new HsonScanner(hson, 0, collector, template?.slots, template === undefined ? undefined : "document",
    template?.substitutions, template === undefined ? undefined : "document", undefined, undefined, undefined, undefined, true);
  scanner.readInlinePartEvent = inlineEvent;
  scanner.readPartStyle = (tag, depth, governed) => {
    if (tag !== "hson:style") return false;
    const cursor = scanner.lexicalCursor();
    if (!governed || depth !== 1 || inlineStyle === undefined) {
      scanner.fail("hson:style requires a direct Part stylesheet position.", cursor.position(), "HSON_PART_STYLE_PLACEMENT");
    }
    cursor.skipTrivia();
    const start = cursor.position();
    const data = scanner.scanBracedDataConstruction(true);
    if (data.slots.length !== 0) scanner.fail("Part styles require literal HsonData.", start, "HSON_PART_STYLE_DATA_REQUIRED");
    const source = data.template ?? hson.slice(start.index, cursor.offset());
    cursor.skipTrivia();
    cursor.consume("/");
    cursor.consume(">");
    inlineStyle(source.slice(1, -1), start);
    return true;
  };
  scanner.legacyPart = legacyPart;
  return scanner.scan(undefined, qualifyElementProperties);
}

type EventActionToken = Readonly<{ raw: string; start: Position; application?: ExecutableApplicationTokens }>;

type EventOutcomeToken = Readonly<{
  name: AuthoredEventOutcomeName;
  start: Position;
  action?: EventActionToken;
  args: readonly EventArgumentToken[];
}>;

export type DataConstructionSlot = Readonly<{
  path: readonly (string | number)[];
  reference: PartReference;
  operation?: NonNullable<ReturnType<typeof scan_native_event_operation>>;
  start: Position;
  end: Position;
}>;

export function tokenize_data_construction(source: string) {
  return new HsonScanner(source, 0).scanStandaloneDataConstruction();
}

export type ExecutableRead =
  | Readonly<{ kind: "maintained"; reference: AuthoredFallbackReference }>
  | Readonly<{ kind: "lexical"; reference: PartReference }>;

type ExecutableValueTokens = Readonly<{
  start: number;
  end: number;
}> & (ExecutableRead | Readonly<{
  kind: "value";
  tokens: Tokens[];
  slots: readonly Readonly<{ path: readonly (string | number)[]; operand: ExecutableRead }>[];
}>);

type LiteralFallback = Extract<ExecutableValueTokens, { kind: "value" }>;
export type AuthoredFallbackReference = AuthoredReference & { readonly alternative?: AuthoredDataFallback };
export type AuthoredDataFallback = LiteralFallback | AuthoredFallbackReference;
type AuthoredDataSlot = (key: string, reference: AuthoredReference, fallback?: AuthoredDataFallback) => void;

export type ExecutableApplicationTokens = Readonly<{
  key: string;
  keyStart: number;
  keyEnd: number;
  start: number;
  end: number;
  closeArguments: number;
  operands: readonly ExecutableValueTokens[];
  fallback?: LiteralFallback;
  fallbackReference?: AuthoredFallbackReference;
}>;

/** Locate the next significant unit without interpreting the surrounding declaration. @internal */
export function hson_next_non_trivia(source: string, start: number, limit = source.length): number {
  let ix = start;
  while (ix < limit) {
    const ch = source[ix];
    if (isHsonTrivia(ch)) {
      ix++;
      continue;
    }
    if (ix + 1 < limit && source.startsWith("//", ix)) {
      ix += 2;
      while (ix < limit && source[ix] !== "\n" && source[ix] !== "\r") ix++;
      continue;
    }
    break;
  }
  return ix;
}

export function starts_executable_application(source: string, start = 0): boolean {
  return source.startsWith("?{", start) && source.startsWith("local:", hson_next_non_trivia(source, start + 2));
}

/** A separate reader for established application sites. It never invokes a function. */
/** Read a parser-proven Part attribute operand with original source coordinates. */
export function tokenize_part_executable_initializer(source: string, start: number,
  observe?: (application: ExecutableSource) => void): ExecutableApplicationTokens | undefined {
  if (!starts_executable_application(source, start)) return;
  const observation = observe === undefined ? undefined : executableSource(start + 1);
  if (observation !== undefined) observe?.(observation);
  return new HsonScanner(source, 0).readPartExecutable(start, false, observation);
}

export function tokenize_executable_application(source: string, part = false) {
  const scanner = new HsonScanner(source, 0);
  return part ? scanner.readPartExecutable(0, true) : scanner.scanExecutableApplication();
}

type SourceRange = Readonly<{ start: number; end: number }>;
type Presentation = "part" | "event" | "event-whole";
type EmbeddedQuote = Readonly<{ start: number; end: number; failure?: unknown; failureOrigin?: number }>;
export type HsonQuotedSource = {
  start: number;
  end: number;
  closed: boolean;
  embedded: SourceRange[];
};

/** Framing and projection use the same embedded operand reader as admission. */
export function hson_quoted_source(source: string, start: number, presentation?: Presentation,
  slots: readonly HsonTemplateSlot[] = [], limit = source.length): HsonQuotedSource {
  const scanner = new HsonScanner(source, 0, undefined, slots);
  return scanner.quotedSource(start, presentation, limit);
}

export function part_attribute_presentation(tag: string, name: string, governed: boolean): boolean {
  if (tag.toLowerCase() === "hson-part") return part_argument_name(name)?.kind === "str";
  return governed && !is_part_receiving_attribute(tag, name)
    && part_placeholder_placement_issue([], { name, value: "" }, tag) === undefined;
}
export type ObservedDelimiter = {open: number; close?: number};

export type ExecutableSource = {
  open: number;
  destination?: SourceRange;
  name?: SourceRange;
  argumentsAt?: number;
  argumentsOpen?: number;
  argumentsClose?: number;
  fallbackAt?: number;
  operator?: number;
  close?: number;
  end?: number;
  operands: Array<{ start: number; end?: number }>;
  valueSites: DataValueSite[];
  trivia: SourceRange[];
  delimiters: ObservedDelimiter[];
  choices: Array<{ role: "open" | "operator" | "close"; branch: number; offset: number }>;
};

type ElementValueSource = {
  start: number;
  form?: "scalar" | "quoted" | "reference" | "selector" | "structured" | "attachment" | "application" | "invalid";
  end?: number;
  text?: string;
  scalar?: "number" | "boolean";
  selectorErrorEnd?: number;
  maintained?: "receiving" | "part";
  delimiters?: ObservedDelimiter[];
  application?: ExecutableSource;
  quote?: HsonQuotedSource;
  valueSites?: DataValueSite[];
  expected?: "event" | "style" | "data";
  gapStart?: number;
  empty?: boolean;
  attachment?: { eventStart: number; close?: number; observation: EventAuthoringObservation;
    recovery?: { eventClose: number; close: number; quote: SourceRange } };
};

type ElementHeaderItem = {
  name: string;
  range: SourceRange;
  kind: "attribute" | "flag" | "shorthand" | "reference";
  value?: ElementValueSource;
};

type ElementHeaderSource = {
  name?: string;
  quotedName?: boolean;
  nameRange?: SourceRange;
  connector?: true;
  partDefinition?: true;
  items: ElementHeaderItem[];
  contentStart?: number;
  close?: number;
  recoveredClose?: number;
  interrupted?: true;
};

/** Enter the same element header as admission, stopping at its first content or close. @internal */
export function observe_element_header(source: string, slots: readonly HsonTemplateSlot[] = [], root = true, governed = false,
  qualifyElementProperties?: HsonElementPropertyQualifier,
): ElementHeaderSource {
  const scanner = new HsonScanner(source, 0, undefined, slots, "document", slots.map(() => ""),
    undefined, undefined, undefined, undefined, undefined, true);
  scanner.readInlinePartEvent = () => {};
  return scanner.observeElementHeader(root, governed, source => observe_authored_event(source, undefined, undefined, true, true), qualifyElementProperties);
}

function executableSource(open: number): ExecutableSource {
  return { open, operands: [], valueSites: [], trivia: [], delimiters: [], choices: [] };
}

type MaintainedChoiceObserver = (role: "open" | "operator" | "close", branch: number, offset: number) => void;

/** Read one maintained selection. The optional observer retains source facts on failure. */
export function tokenize_maintained_choice(source: string, start: number, observe?: MaintainedChoiceObserver,
  data?: {valueSites: DataValueSite[]; delimiters: ObservedDelimiter[]}) {
  const scanner = new HsonScanner(source, 0);
  if (data !== undefined) scanner.observeDataSites(data);
  return scanner.readMaintainedChoice(start, observe);
}

/** Reuse the source cursor for ordered choices in one decoded presentation. */
export function tokenize_maintained_choices(source: string) {
  const scanner = new HsonScanner(source, 0);
  return (start: number) => scanner.readMaintainedChoice(start);
}

/** Independent bounded probes share physical comment boundaries. Offsets are relative to the probe start. */
export function maintained_choice_probe(source: string) {
  const scanner = new HsonScanner(source, 0);
  return (start: number, limit: number, observe?: MaintainedChoiceObserver) =>
    scanner.probeMaintainedChoice(start, limit, observe);
}

type EventArgumentToken = Readonly<{
  name: string;
  qualifier: EventArgumentQualifier;
  alias?: true;
  local?: true;
  header: Position;
  start: Position;
  end: Position;
  operand: { kind: "quoted"; raw: string; embedded?: readonly SourceRange[] } | { kind: "reference"; reference: PartReference }
    | { kind: "scalar"; value: number | boolean }
    | { kind: "data"; tokens: Tokens[]; slots: readonly DataConstructionSlot[] }
    | { kind: "operation"; operation: NonNullable<ReturnType<typeof scan_native_event_operation>> };
}>;

type EventConditionToken = Readonly<{
  header: Position;
  left: PredicateOperand;
  right: PredicateOperand;
}>;

/** Dedicated authored event envelope. Only the inline Data operand emits Hson tokens. @internal */
export function tokenize_authored_event(source: string, standardSelector: (word: string) => unknown) {
  return new HsonScanner(source, 0).scanEventDeclaration(standardSelector);
}

/** @internal Lexical access for declaration readers. */
export function hson_lexical_cursor(source: string) {
  return new HsonScanner(source, 0).lexicalCursor();
}

/** Check the boundary that will follow a completed whole Event operand. @internal */
export function authored_event_operand_ends_at(source: string, end: number, quoted: boolean): boolean {
  if (end === source.length) return true;
  if (quoted && source[end++] !== '"') return false;
  return end === source.length || isHsonTrivia(source[end]!) || source.startsWith("//", end) || source[end] === ">";
}

function obsolete_event_destination(raw: string): string {
  return `Use an explicit {${raw}()} Event application.`;
}

function event_argument_header(raw: string) {
  const outward = raw.startsWith(":");
  const [first, second, extra] = (outward ? raw.slice(1) : raw).split(":");
  const validName = (name: string | undefined): name is string =>
    extra === undefined && name !== undefined && is_part_parameter_name(name) && is_valid_hson_data_name(name);
  const kind = (name: string | undefined) => EVENT_ARGUMENT_QUALIFIERS.find(qualifier => qualifier === name);
  const name = outward ? first : second;
  const type = outward ? second : first;
  const alias = !outward && type === "native";
  const qualifier = alias ? "data" : kind(type);
  return { argument: validName(name) ? name : undefined, qualifier, type, alias, local: !outward && qualifier !== undefined };
}

const observedEventTokens = new WeakMap<EventAuthoringObservation, ReturnType<typeof tokenize_authored_event>>();

/** Tokens from an observed envelope that did not require header recovery. */
export function observed_event_tokens(observation: EventAuthoringObservation) {
  return observedEventTokens.get(observation);
}

/** Observe source roles and a single editable slot without admitting an Event. @internal */
export function observe_authored_event(source: string, cursor?: number, incompleteHead?: Readonly<{
  openingOffset: number; nameRange: Readonly<{ start: number; end: number }>;
}>, embedded = false, attached = false): EventAuthoringObservation {
  const observer = new EventAuthoringObserver(source, cursor);
  if (incompleteHead !== undefined) {
    observer.head(incompleteHead.openingOffset, incompleteHead.nameRange.start, incompleteHead.nameRange.end, false);
  }
  const scanner = new HsonScanner(source, 0, {
    recordAttribute() {},
    recordToken(token, { roles }) {
      for (const range of [roles.open, roles.close]) {
        if (range !== undefined) observer.role("dataPunctuation", range.start, range.end);
      }
      if (roles.name !== undefined) {
        const {start, end} = roles.name;
        if (source[start] === "'") {
          observer.role("quote", start);
          observer.role("dataMember", start + 1, end - 1);
          observer.role("quote", end - 1);
        } else observer.role("dataMember", start, end);
      }
      if (token.kind === "TEXT" && roles.value !== undefined) {
        const { start, end } = roles.value;
        if (source[start] === '"') observer.quotedString(start, end, true);
        else observer.role(source[start] === "n" ? "dataValue" : /[tf]/.test(source[start] ?? "") ? "boolean" : "number", start, end);
      }
    },
  });
  return scanner.observeEvent(observer, embedded, attached);
}

class HsonScanner {
  private readonly tokens: Tokens[] = [];
  private index = 0;
  private line = 1;
  private col = 1;
  private nextSlot = 0;
  private embeddedQuotes?: Map<number, EmbeddedQuote | null>;
  private quoteIndexes?: {
    physicalBreaks?: number[];
    escapeOffsets?: number[];
    rawDoubleQuotes?: number[];
    decodedChoiceSegments?: Map<number, { start: number; boundaries: readonly number[]; read: ReturnType<typeof maintained_choice_probe>; length: number }>;
    choiceTails?: Map<number, Map<number, {
      end?: number; reached: number; failure?: unknown; choices: Parameters<MaintainedChoiceObserver>[];
    }>>;
  };
  private probeCommentEnd?: (at: number) => number;
  private embeddedQuoteKey?: (start: number, end: number) => void;
  private elementHeaders?: Map<number, ElementHeaderSource>;
  private headerProbe = false;
  private blockedPartContent = false;
  private eventObserver: EventAuthoringObserver | undefined;
  private eventAttachmentEdge?: number;
  private standardEventSelector?: (word: string) => unknown;
  private maintainedDataSlot?: AuthoredDataSlot;
  private authoredDataMember?: (name: string) => void;
  readInlinePartEvent?: InlinePartEvent;
  readPartStyle?: (tag: string, depth: number, governed: boolean) => boolean;
  legacyPart = false;
  private qualifyElementProperties?: HsonElementPropertyQualifier;
  private authoredApplication?: (key: string, tokens: ExecutableApplicationTokens) => void;

  scanAuthoredData(record: NonNullable<HsonScanner["maintainedDataSlot"]>, member?: (name: string) => void,
    application?: (key: string, tokens: ExecutableApplicationTokens) => void): Tokens[] {
    this.maintainedDataSlot = record;
    this.authoredDataMember = member;
    this.authoredApplication = application;
    return this.scan();
  }

  public constructor(
    private readonly source: string,
    private readonly initialDepth: number,
    private readonly collector?: HsonSourceLexicalCollector,
    private readonly templateSlots: readonly HsonTemplateSlot[] = [],
    private readonly interpolationMode?: "canonical" | "document" | "data",
    private readonly substitutions: readonly unknown[] = [],
    private readonly editorMode?: HsonEditorMode,
    private readonly editorCursor?: number,
    private readonly editorCheckpoint?: (checkpoint: HsonGrammarCheckpoint) => void,
    private readonly editorSlot?: (index: number, role: HsonInterpolationRole) => void,
    private readonly editorRejectedSlot?: (index: number) => void,
    private readonly authoredQuads = false,
    private readonly editorDataFact?: (fact: HsonEditorDataFact) => void,
  ) {}
  private executableSlots: Array<{ path: readonly (string | number)[]; operand: ExecutableRead }> | undefined;
  private constructionSlots: DataConstructionSlot[] | undefined;
  private constructionBasePath = 0;
  private constructionObserver: EventAuthoringObserver | undefined;
  private constructionNative = false;
  private readonly editorPath: (string | number)[] = [];
  private readonly editorContainers: ("object" | "array" | "element")[] = [];
  private readonly editorClosingDelimiters: string[] = [];
  private editorExisting: readonly string[] = [];
  private editorCommentEof = false;
  private editorElement: HsonGrammarCheckpoint["element"];
  private editorAttribute: string | undefined;

  public lexicalCursor() {
    return {
      offset: () => this.index,
      position: () => this.position(),
      positionAt: (offset: number) => this.positionAt(offset),
      peek: () => this.peek(),
      consume: (delimiter: string) => this.consumeExpected(delimiter),
      triviaAhead: () => isHsonTrivia(this.peek()) || this.startsWith("//"),
      skipTrivia: () => this.skipTrivia(),
      bareName: () => this.scanBareName("name"),
      quotedName: () => this.scanQuotedName(),
      quotedSource: (presentation?: Presentation) => this.quotedSource(this.index, presentation, this.source.length),
      predicate: (owner: PredicateRange, invalid: (message: string, at: Position) => never,
        observe?: (fact: PredicateSource) => void) => this.scanPredicate(owner, invalid, observe),
      bareScalar: () => read_bare_hson_scalar(this.scanBareToken("}")),
      headerText: (name: string): string => JSON.parse('"' + this.scanAttributeString(name).text + '"'),
      contentlessEnd: (separated: boolean) => this.scanContentlessEnd(separated),
      emptyObjectAhead: () => this.peek() === "<" && this.nextNonTriviaIs(">", this.index + 1),
      assertNesting: (depth: number) => this.assertNesting(depth),
      // Bound one value exactly as for an inline Data operand. Admission of that
      // slice still belongs to the canonical Data reader, including QUID checks.
      dataSource: (observe?: (site: DataValueSite) => void) => {
        const start = this.index, first = this.tokens.length;
        const previous = this.dataValueSites;
        const sites: DataValueSite[] | undefined = observe === undefined ? undefined : [];
        if (sites !== undefined) this.dataValueSites = sites;
        try {
          this.scanObjectMemberValue(0, "operand", "}");
          return this.source.slice(start, this.index);
        } finally {
          if (observe !== undefined) for (const site of sites ?? []) observe(site);
          this.dataValueSites = previous;
          this.tokens.length = first;
        }
      },
      arrayItems: (depth: number, readItem: () => void) => {
        const first = this.tokens.length;
        this.scanArray(depth, readItem);
        this.tokens.length = first;
      },
    };
  }

  /** Only declaration readers call this at a completed header, before reading a body. */
  private scanContentlessEnd(separated: boolean): SourceRange | undefined {
    const start = this.index;
    if (!separated || !this.startsWith("..")) return undefined;
    const next = this.source[start + 2] ?? "";
    if (next !== ">" && next !== "" && !isHsonTrivia(next) && !this.source.startsWith("//", start + 2)) return undefined;
    this.consumeExpected(".");
    this.consumeExpected(".");
    return { start, end: this.index };
  }

  public observeEvent(observer: EventAuthoringObserver, embedded: boolean, attached: boolean): EventAuthoringObservation {
    let closed = false;
    let tokens: ReturnType<typeof tokenize_authored_event> | undefined;
    try {
      tokens = this.scanEventDeclaration(observer.standardSelector, observer, embedded, attached);
      closed = true;
    } catch { /* Keep the scanner's proven prefix while a declaration is under edit. */ }
    const end = this.index;
    if (this.executableSource !== undefined) this.executableSource.end = end;
    let attachmentClose: number | undefined;
    if (attached) {
      const next = this.nextNonTrivia(end);
      if (closed && this.source[next] === "}") attachmentClose = next;
      else if (!closed && this.eventAttachmentEdge !== undefined) attachmentClose = this.eventAttachmentEdge;
      else if (!closed && this.source.startsWith("/>", next)) {
        // The Event did not confirm its angle close. Keep the last brace at
        // the bounded enclosing edge and record ambiguity in the operand.
        const brace = observer.lastDataClose();
        if (brace !== undefined && this.nextNonTrivia(brace + 1) === next) attachmentClose = brace;
      }
    }
    const observation = observer.finish(end, attachmentClose);
    if (tokens !== undefined && !tokens.recovered) observedEventTokens.set(observation, tokens);
    return observation;
  }

  public scanEventDeclaration(standardSelector: (word: string) => unknown, observer?: EventAuthoringObserver, embedded = false, attachmentProbe = false): Readonly<{
    start: Position;
    recovered?: true;
    flags: ReadonlyMap<string, Position>;
    custom?: Readonly<{ name: string; start: Position; value: Position }>;
    args: readonly EventArgumentToken[];
    action?: EventActionToken;
    timing?: Readonly<{ header: Position; policy: InteractionTiming }>;
    conditions: readonly EventConditionToken[];
    outcomes: readonly EventOutcomeToken[];
  }> {
    this.eventObserver = observer;
    this.standardEventSelector = standardSelector;
    const code = "HSON_EVENT_DECLARATION_INVALID";
    const invalid = (message: string, at = this.position()): never => this.fail(message, at, code);
    this.skipTrivia();
    const start = this.position();
    if (this.peek() !== "<") {
      observer?.emptyHead(this.index);
      invalid("Expected one literal <hson:event declaration.");
    }
    this.consumeExpected("<");
    this.skipTrivia();
    const headStart = this.index;
    if (!this.startsWith(AUTHORED_EVENT_TAG)) invalid("Expected one literal <hson:event declaration.");
    if (this.scanBareName("event tag") !== AUTHORED_EVENT_TAG) invalid("Expected one literal <hson:event declaration.");
    observer?.head(start.index, headStart, this.index, true);
    const flags = new Map<string, Position>();
    let custom: { name: string; start: Position; value: Position } | undefined;
    const args: EventArgumentToken[] = [];
    let action: EventActionToken | undefined;
    let timing: InteractionTiming | undefined;
    let timingPosition: Position | undefined;
    const conditions: EventConditionToken[] = [];
    const outcomes: EventOutcomeToken[] = [];
    let outcome: Omit<EventOutcomeToken, "action" | "args"> & { args: EventArgumentToken[] } | undefined;
    let primaryEnded = false;
    let incompleteHeader = false;
    let recoveredHeader = false;
    const names = new Map<string, Position>(), localNames = new Map<string, Position>();
    const outcomeNames = new Map<string, Position>();
    const completing = observer !== undefined;
    const headerTrivia = (): boolean => {
      const start = this.index;
      const separated = this.skipTrivia();
      observer?.gap(start, this.index, outcome !== undefined);
      return separated;
    };
    let separated = headerTrivia();
    while (this.peek() !== ">") {
      if (this.atEnd()) {
        if (separated && !primaryEnded && !incompleteHeader && outcome === undefined && outcomes.length === 0) {
          observer?.contentlessSite(this.index);
        }
        observer?.missingClose(this.index);
        invalid("Expected > to close the authored Event declaration.");
      }
      if (attachmentProbe && this.peek() === "}") {
        this.eventAttachmentEdge = this.index;
        invalid("Expected > before the attachment close.");
      }
      if (this.peek() === "<") invalid("Authored Event outcome bodies are unsupported. Close the declaration with >.");
      if (this.startsWith("/>")) invalid("An authored Event declaration closes with >.");
      if (!separated) invalid("Expected trivia between authored event header items.");
      if (!incompleteHeader && (outcome !== undefined || !primaryEnded && outcomes.length === 0)) {
        const marker = this.scanContentlessEnd(separated);
        if (marker !== undefined) {
          observer?.role("terminator", marker.start, marker.end);
          if (outcome === undefined) primaryEnded = true;
          else {
            outcomes.push(outcome);
            outcome = undefined;
            observer?.endOutcome();
          }
          const end = this.index;
          separated = this.skipTrivia();
          if (action !== undefined) observer?.outcomeGap(end, this.index);
          continue;
        }
        if (outcome === undefined) observer?.contentlessSite(this.index);
      }
      if ((action !== undefined || primaryEnded) && outcome === undefined) {
        const member = this.position();
        const quoted = this.peek() === "'" ? this.scanQuotedName() : undefined;
        const name = AUTHORED_EVENT_OUTCOMES.find(candidate => quoted !== undefined ? quoted === candidate
          : this.startsWith(candidate) && !is_hson_bare_name_char(this.source[this.index + candidate.length] ?? ""));
        if (name !== undefined) {
          if (quoted === undefined) for (const char of name) this.consumeExpected(char);
          observer?.outcomeName(member.index, this.index, name, quoted !== undefined);
          const first = outcomes.find(existing => existing.name === name);
          if (first !== undefined) this.fail(`Duplicate Event outcome ${name}.`, member, code,
            [{ role: "first-declaration", pos: first.start }]);
          outcome = { name, start: member, args: [] };
          outcomeNames.clear();
          separated = headerTrivia();
          continue;
        }
        if (quoted !== undefined) {
          observer?.outcomeName(member.index, this.index, undefined, true);
          return invalid("Expected an Event outcome name.", member);
        }
      }
      if (primaryEnded && outcome === undefined) return invalid("Expected an Event outcome name or > after the primary terminator.");
      if (this.peek() === "{") {
        if (outcome !== undefined) {
          const reference = this.scanEventAction(observer, true);
          outcomes.push({ ...outcome, action: reference });
          outcome = undefined;
          observer?.endOutcome();
        } else {
          if (action !== undefined) return invalid("An Event accepts one primary executable application.");
          action = this.scanEventAction(observer);
        }
        const afterAction = this.index;
        separated = this.skipTrivia();
        observer?.gap(afterAction, this.index);
        observer?.outcomeGap(afterAction, this.index);
        continue;
      }
      const at = this.position();
      const raw = this.scanBareName("event header item");
      const gapStart = this.index;
      separated = this.skipTrivia();
      const hasValue = this.peek() === "=";
      const { argument, qualifier, type: qualifierText, local, alias } = event_argument_header(raw);
      const namedArgument = argument !== undefined && qualifier !== undefined;
      // Continue across recoverable items so edits can account for tokens on both sides.
      observer?.header(at.index, raw, hasValue, argument, hasValue ? this.index : undefined, outcome !== undefined, local);
      if (!hasValue) observer?.gap(gapStart, this.index, outcome !== undefined);
      if (!hasValue && event_destination_domain(raw) !== undefined) {
        incompleteHeader = true;
        if (!completing) invalid(obsolete_event_destination(raw), at);
        // An editor can recover past an obsolete token. It never supplies the Action value.
        continue;
      }
      if (outcome === undefined && raw === "on" && hasValue) {
        if (custom !== undefined) recoveredHeader = true;
        if (custom !== undefined && !completing) this.fail("An authored event requires exactly one Event selector.",
          at, code, [{ role: "first-declaration", pos: custom.start }]);
        observer?.role("assignment", this.index);
        this.consumeExpected("=");
        this.skipTrivia();
        const value = this.position();
        if (this.peek() !== '"') {
          incompleteHeader = true;
          if (!completing) invalid("Expected a double-quoted custom Event name.", value);
          separated = headerTrivia();
          continue;
        }
        const text = this.scanAttributeString(raw).text;
        observer?.quotedString(value.index, this.index, true, [], "selectorName");
        custom = { name: JSON.parse('"' + text + '"'), start: at, value };
        separated = headerTrivia();
        continue;
      }
      if (outcome === undefined && raw === "when") {
        if (!hasValue) {
          incompleteHeader = true;
          if (!completing) invalid("Expected when={operand IS operand}.", at);
          continue;
        }
        observer?.role("assignment", this.index);
        this.consumeExpected("=");
        this.skipTrivia();
        const predicate = this.scanPredicate({ start: at.index, end: at.index + raw.length },
          (message, position) => this.fail(message, position, "HSON_EVENT_DECLARATION_INVALID"),
          observer === undefined ? undefined : fact => observer.observePredicate(fact));
        conditions.push({ header: at, ...predicate });
        separated = headerTrivia();
        continue;
      }
      if (outcome === undefined && (raw === "debounce" || raw === "throttle")) {
        if (!hasValue) {
          incompleteHeader = true;
          if (!completing) invalid(`Expected ${raw}=milliseconds.`, at);
          continue;
        }
        if (timingPosition !== undefined) recoveredHeader = true;
        if (timingPosition !== undefined && !completing) this.fail("An Event accepts one timing attribute.",
          at, code, [{ role: "first-declaration", pos: timingPosition }]);
        observer?.role("assignment", this.index);
        this.consumeExpected("=");
        separated = headerTrivia();
        const valueStart = this.position();
        if (this.peek() === '"') {
          this.scanAttributeString(raw);
          observer?.quotedString(valueStart.index, this.index, true);
          incompleteHeader = true;
          if (!completing) invalid(`Expected a bare duration in whole milliseconds for ${raw}.`, valueStart);
        } else if (this.eventHeaderEnd(this.index) || separated && this.eventHeaderAhead(this.index) !== undefined) {
          incompleteHeader = true;
          if (!completing) invalid(`Expected a bare duration in whole milliseconds for ${raw}.`, valueStart);
          continue;
        } else {
          const duration = classifyAttributeOperand(this.source, this.index, { eventHeader: true, scalar: "num" });
          while (this.index < duration.end) this.consume();
          if (!isEventTimingOperand(this.source, valueStart.index, duration)) {
            incompleteHeader = true;
            if (!completing || this.index === valueStart.index) {
              invalid(`Expected whole milliseconds from 1 to ${MAX_EVENT_TIMING_MS} for ${raw}.`, valueStart);
            }
          } else {
            observer?.role("number", valueStart.index, this.index);
            timing = { kind: raw, milliseconds: duration.value };
            timingPosition = at;
          }
        }
        separated = headerTrivia();
        continue;
      }
      if (outcome === undefined && !hasValue && (AUTHORED_EVENT_FLAGS.has(raw) || raw.startsWith("on:"))) {
        const first = flags.get(raw);
        if (first !== undefined) recoveredHeader = true;
        if (first !== undefined && !completing) this.fail(`Duplicate authored event header item ${JSON.stringify(raw)}.`, at, code,
          [{ role: "first-declaration", pos: first }]);
        flags.set(raw, at);
        continue;
      }

      if (!namedArgument && !completing) {
        if (!hasValue && qualifierText !== "doc") invalid(`Unsupported authored event header item ${JSON.stringify(raw)}. Named arguments use :name:type=value.`, at);
        return invalid(`Invalid Event argument ${JSON.stringify(raw)}. Use :name:type followed by a value. Event qualifiers are str, num, bool, arr, obj and data.`, at);
      }
      if (!namedArgument || local && outcome !== undefined) recoveredHeader = true;
      if (namedArgument) {
        if (local && outcome !== undefined && !completing) invalid("Event-local bindings belong to the primary occurrence.", at);
        const scope = outcome !== undefined ? outcomeNames : local ? localNames : names;
        const first = scope.get(argument);
        if (first !== undefined) recoveredHeader = true;
        if (first !== undefined && !completing) this.fail(`Duplicate Event ${local ? "local binding" : "argument"} ${JSON.stringify(argument)}.`, at, code,
          [{ role: "first-declaration", pos: first }]);
        scope.set(argument, at);
      }
      if (!hasValue) {
        incompleteHeader = true;
        if (completing) continue;
        invalid(`Expected a value after ${raw}=.`, at);
      }
      observer?.role("assignment", this.index);
      this.consumeExpected("=");
      const operandGap = this.index;
      separated = this.skipTrivia();
      const valueStart = this.position();
      const bracedData = qualifier === "data" || qualifier === "obj" || qualifier === "arr";
      const missing = observer !== undefined && (this.eventHeaderEnd(this.index) || attachmentProbe && this.peek() === "}"
        || separated && this.eventHeaderAhead(this.index) !== undefined);
      const dataSite = namedArgument && bracedData && !alias ? observer?.dataOperandSite({
        qualifier, gapStart: operandGap, offset: valueStart.index, occupancy: missing ? "empty" : "occupied", delimiters: [], valueSites: [],
      }) : undefined;
      if (attachmentProbe && this.peek() === "}") {
        this.eventAttachmentEdge = this.index;
        invalid("Expected an operand and > before the attachment close.");
      }
      if (missing) {
        incompleteHeader = true;
        // Keep the entire editable trivia interval after a missing operand.
        if (namedArgument) observer.operand(qualifier, "missing", operandGap, valueStart.index, true);
        continue;
      }
      let operand: EventArgumentToken["operand"];
      if (this.peek() === "{" && (bracedData || completing)) {
        if (!bracedData) incompleteHeader = true;
        const dataObserver = bracedData ? observer : undefined;
        const firstToken = this.tokens.length;
        const slots: DataConstructionSlot[] = [];
        let closed = false, empty = false;
        try {
          if (dataSite !== undefined) dataSite.open = this.index;
          dataObserver?.role("dataPunctuation", this.index);
          this.consumeExpected("{");
          this.skipTrivia();
          this.dataValueSites = dataSite?.valueSites;
          this.observeValueSite("}");
          if (this.peek() === "}") {
            if (!completing) invalid(`${raw} requires one Hson Data value.`);
            dataObserver?.role("dataPunctuation", this.index);
            this.consumeExpected("}");
            if (dataSite !== undefined) dataSite.close = this.index - 1;
            closed = true;
            empty = true;
            incompleteHeader = true;
            continue;
          }
          this.constructionSlots = slots;
          this.constructionNative = true;
          this.constructionObserver = dataObserver;
          this.dataDelimiters = dataSite?.delimiters;
          const contentStart = this.position();
          try { this.scanObjectMemberValue(1, raw, "}"); }
          catch (error) {
            const opener = this.source[contentStart.index];
            if (dataSite === undefined || opener !== "<" && opener !== "[" && opener !== "«") throw error;
            incompleteHeader = true;
            const delimiters: ObservedDelimiter[] = [];
            const boundary = this.structuralBoundary(contentStart, opener, delimiters);
            const after = this.nextNonTrivia(boundary.end);
            if (this.source[after] !== "}" || this.index > boundary.end) throw error;
            dataSite.delimiters.splice(0, dataSite.delimiters.length, ...delimiters);
            while (this.index < boundary.end) this.consume();
          }
          this.skipTrivia();
          if (this.peek() !== "}") invalid(`${raw} requires one Hson Data value followed by }.`);
          dataObserver?.role("dataPunctuation", this.index);
          this.consumeExpected("}");
          if (dataSite !== undefined) dataSite.close = this.index - 1;
          closed = true;
          operand = { kind: "data", tokens: this.tokens.slice(firstToken), slots };
        } finally {
          this.constructionSlots = undefined;
          this.constructionNative = false;
          this.constructionObserver = undefined;
          this.dataDelimiters = undefined;
          this.dataValueSites = undefined;
          if (namedArgument && dataObserver !== undefined) {
            dataObserver.operand(qualifier, "data", valueStart.index, !closed && this.peek() === "}" ? this.index + 1 : this.index,
              this.atEnd() || closed || this.peek() === "}", closed || this.peek() === "}");
          }
          if (empty) separated = headerTrivia();
        }
      } else if (this.peek() === '"') {
        const presentation: Presentation | undefined = !namedArgument || alias ? undefined
          : qualifier === "str" ? "event" : "event-whole";
        let value: string | undefined;
        let embedded: readonly SourceRange[] | undefined;
        const quote: HsonQuotedSource | undefined = observer === undefined ? undefined
          : { start: valueStart.index, end: valueStart.index + 1, closed: false, embedded: [] };
        let failure: unknown;
        try {
          const scanned = this.scanAttributeString(raw, qualifier === "str" || qualifier === "num" ? qualifier : undefined,
            presentation, undefined, quote);
          value = scanned.text;
          embedded = scanned.embedded;
        } catch (cause) {
          if (observer === undefined) throw cause;
          incompleteHeader = true;
          failure = cause;
        }
        const framed = observer === undefined || value !== undefined ? undefined : this.quotedSource(valueStart.index, presentation, this.source.length);
        if (observer !== undefined) {
          const code = read_transform_error_details(failure)?.code;
          const close = value !== undefined ? this.index : framed?.closed ? framed.end : undefined;
          const boundedQuote = close !== undefined && this.eventOperandBoundary(close);
          // Framing owns a closing quote at an operand boundary, even
          // when the strict reader stops inside the string. Probe only
          // when framing could not establish a bounded close.
          const wordEnd = !boundedQuote && namedArgument && qualifier === "bool" && (value !== undefined
            || code === "HSON_STRING_UNTERMINATED") ? this.eventBooleanWordEnd(valueStart.index) : undefined;
          const physicalBreak = wordEnd === undefined ? -1 : this.source.slice(wordEnd, close ?? this.index).search(/[\r\n]/);
          const newline = wordEnd === undefined || physicalBreak < 0 ? undefined : wordEnd + physicalBreak;
          if (wordEnd !== undefined && this.confirmEventBooleanBoundary(wordEnd, close === undefined ? undefined : close - 1, newline)) {
            incompleteHeader = true;
            observer.operand("bool", "quoted", valueStart.index, wordEnd, true, false);
            this.index = wordEnd;
            this.line = valueStart.line;
            this.col = valueStart.col + wordEnd - valueStart.index;
            separated = headerTrivia();
            continue;
          }
          if (value === undefined && (close !== undefined || code === "invalid-json-escape" || code === "HSON_STRING_CONTROL_UNESCAPED")) {
            observer.quotedString(valueStart.index, close ?? this.source.length, close !== undefined, framed?.embedded);
            if (!boundedQuote || close === undefined) throw failure;
            while (this.index < close) this.consume();
            separated = headerTrivia();
            continue;
          }
          if (namedArgument) observer.operand(qualifier, "quoted", valueStart.index, framed?.end ?? this.index,
            boundedQuote || framed?.end === this.source.length, value !== undefined, undefined, undefined,
            embedded ?? framed?.embedded ?? quote?.embedded);
        }
        if (value === undefined) {
          while (framed !== undefined && this.index < framed.end) this.consume();
          throw failure;
        }
        if (namedArgument && qualifier !== "str") incompleteHeader = true;
        operand = { kind: "quoted", raw: value, embedded };
      } else if (starts_native_event_operation(this.source, this.index)) {
        let operation;
        let end = valueStart.index;
        try {
          operation = scan_native_event_operation(this.source, this.index, observer === undefined ? undefined : (_segment, _start, to) => { end = to; });
        } catch (cause) {
          if (!completing) return invalid(cause instanceof Error ? cause.message : String(cause), valueStart);
          incompleteHeader = true;
          if (this.source[end] === "}") end++;
          const bounded = authored_event_operand_ends_at(this.source, end, false);
          if (namedArgument) observer.operand(qualifier, "bare", valueStart.index, end, bounded);
          if (!bounded) return invalid("Expected a FormData Event operation.", valueStart);
          while (this.index < end) this.consume();
          separated = headerTrivia();
          continue;
        }
        if (operation === undefined) return invalid("Expected a FormData Event operation.", valueStart);
        while (this.index < operation.reference.end) this.consume();
        const bounded = authored_event_operand_ends_at(this.source, this.index, false);
        if (namedArgument) observer?.operand(qualifier, "bare", valueStart.index, this.index, bounded);
        if (!bounded) invalid("A FormData operation must occupy the whole Event argument.", valueStart);
        operand = { kind: "operation", operation };
      } else {
        const classified = classifyAttributeOperand(this.source, valueStart.index, { eventHeader: true,
          scalar: qualifier === "num" || qualifier === "bool" ? qualifier : undefined });
        if (classified.kind === "scalar") {
          while (this.index < classified.end) this.consume();
          observer?.role(typeof classified.value === "number" ? "number" : "boolean", valueStart.index, this.index);
          if (namedArgument) observer?.operand(qualifier, "bare", valueStart.index, this.index, true, qualifier === "num");
          operand = { kind: "scalar", value: classified.value };
        } else {
          const reference = classified.kind === "reference" ? scan_part_reference(this.source, valueStart.index) : undefined;
          if (namedArgument) observer?.operand(qualifier, "bare", valueStart.index, classified.end,
            authored_event_operand_ends_at(this.source, classified.end, false) && (classified.kind !== "invalid"
              || !classified.unterminatedQuotedKey || classified.end === this.source.length));
          if (reference === undefined) {
            if (completing && !(classified.kind === "invalid" && classified.unterminatedQuotedKey)
              && (classified.end > this.index || this.atEnd() || this.peek() === "<")) {
              incompleteHeader = true;
              // The operand classifier bounds malformed bare values and references.
              // Resume at the next header item without interpreting operand text as flags.
              while (this.index < classified.end) this.consume();
              separated = headerTrivia();
              continue;
            }
            const expected = qualifier === "data" ? "{Hson Data}" : "a double-quoted string";
            const message = this.startsWith("#{") ? PART_LOCAL_REFERENCE_MIGRATION
              : qualifier === "num" || qualifier === "bool" ? scalarOperandMessage(qualifier)
              : `Expected ${expected} or one whole Part reference for ${raw}.`;
            const { end } = classified;
            return this.fail(message, valueStart, code, end > valueStart.index
              ? [{ role: "value-end", pos: this.positionAt(end) }] : undefined);
          }
          while (this.index < reference.end) this.consume();
          operand = { kind: "reference", reference };
        }
      }
      if (alias && !completing && operand.kind !== "reference") return invalid("A native alias requires one bare native relationship reference.", valueStart);
      if (namedArgument) (outcome?.args ?? args).push({ name: argument, qualifier, ...(alias ? { alias: true as const } : {}), ...(local ? { local: true as const } : {}), header: at, start: valueStart, end: this.position(), operand });
      separated = headerTrivia();
    }
    if (separated && !primaryEnded && !incompleteHeader && outcome === undefined && outcomes.length === 0) {
      observer?.contentlessSite(this.index);
    }
    if (outcome !== undefined) invalid(`Expected a braced local Action reference for ${outcome.name}.`);
    observer?.role("declarationClose", this.index);
    this.consumeExpected(">");
    if (!embedded) {
      this.skipTrivia();
      if (!this.atEnd()) invalid("Expected exactly one authored event declaration.");
    }
    return { start, flags, custom, args, action, conditions, outcomes,
      ...(incompleteHeader || recoveredHeader ? {recovered: true as const} : {}),
      ...(timing === undefined || timingPosition === undefined ? {} : { timing: { header: timingPosition, policy: timing } }) };
  }

  private scanPredicate(owner: PredicateRange, invalid: (message: string, at: Position) => never,
    observe?: (fact: PredicateSource) => void): { left: PredicateOperand; right: PredicateOperand } {
    const take = (char: string, role: "open" | "close") => {
      const start = this.index;
      if (this.peek() !== char || this.slotHere() !== undefined) {
        return invalid(`Expected ${char} to ${role} the predicate.`, this.position());
      }
      this.consume();
      observe?.({ owner, role, start, end: this.index });
    };
    const operand = (role: PredicateRole): PredicateOperand => {
      const position = this.position(), start = position.index;
      const report = (end: number, result?: PredicateOperand, segments?: PredicateReferenceSegment[],
        occupancy: "empty" | "occupied" = start === end ? "empty" : "occupied") =>
        observe?.({ owner, role, start, end, confirmed: result !== undefined, occupancy, operand: result, segments });
      if (this.slotHere() !== undefined) return this.rejectSlot("a predicate operand");
      const ch = this.peek();
      if (ch === "^") {
        const segments: PredicateReferenceSegment[] | undefined = observe === undefined ? undefined : [];
        const segment = segments === undefined ? undefined
          : (kind: PredicateReferenceSegment["kind"], start: number, end: number, closed?: boolean) =>
            segments.push({ kind, start, end, closed });
        const reference = scan_part_reference(this.source, start, false, segment);
        const slot = this.templateSlots[this.nextSlot];
        if (slot !== undefined && reference !== undefined && slot.offset < reference.end) {
          return this.fail("Interpolation cannot appear in a predicate reference.", this.positionAt(slot.offset), "HSON_INTERPOLATION_POSITION_INVALID");
        }
        if (reference === undefined) {
          if (segments !== undefined) {
            segments.length = 0;
            scan_part_reference(this.source, start, true, segment);
            report(Math.min(slot?.offset ?? this.source.length, segments.at(-1)?.end ?? start + 1), undefined,
              segments.filter(segment => slot === undefined || segment.end <= slot.offset));
          }
          return invalid("Expected a whole explicit lexical reference in the predicate.", position);
        }
        while (this.index < reference.end) this.consume();
        const result: PredicateOperand = { kind: "reference", reference };
        report(this.index, result, segments);
        return result;
      }
      if (ch === '"') {
        const slot = this.templateSlots[this.nextSlot];
        try {
          const quoted = this.scanAttributeString("predicate", undefined, undefined, undefined, undefined, true);
          const result: PredicateOperand = { kind: "scalar", value: JSON.parse('"' + quoted.text + '"') };
          report(this.index, result);
          return result;
        } catch (error) {
          report(Math.min(this.index, slot?.offset ?? this.index));
          throw error;
        }
      }
      if (ch === "" || ch === "}" || ch === ">") {
        report(start);
        return invalid(`Expected the ${role} predicate operand.`, position);
      }
      let token: string;
      try {
        token = this.scanBareToken("}");
      } catch (error) {
        // A barrier is occupied evidence at the cursor, without ownership of
        // the delimiter or any following declaration.
        report(this.index, undefined, undefined, "occupied");
        throw error;
      }
      const value = read_bare_hson_scalar(token);
      if (value === undefined) {
        report(this.index);
        return invalid("Expected an explicit reference, finite number, string, Boolean or null in the predicate.", position);
      }
      const result: PredicateOperand = { kind: "scalar", value };
      report(this.index, result);
      return result;
    };
    take("{", "open");
    this.skipTrivia();
    const left = operand("left");
    const separated = this.skipTrivia();
    const start = this.index;
    if (this.slotHere() !== undefined) return this.rejectSlot("a predicate operator");
    const operator = this.startsWith("IS");
    if (operator && separated) {
      this.consume();
      if (this.slotHere() !== undefined) return this.rejectSlot("a predicate operator");
      this.consume();
      if (this.skipTrivia()) {
        observe?.({ owner, role: "operator", start, end: start + 2, confirmed: true });
        const right = operand("right");
        this.skipTrivia();
        take("}", "close");
        return { left, right };
      }
    }
    observe?.({ owner, role: "operator", start,
      end: start + (operator ? 2 : Number(this.peek() === "I")), confirmed: false });
    return invalid("Expected IS separated from both predicate operands.", this.positionAt(start));
  }

  private scanEventAction(observer?: EventAuthoringObserver, localOnly = false): EventActionToken {
    const opening = this.index;
    const actionSource = observer === undefined ? undefined : executableSource(opening);
    if (actionSource !== undefined) observer!.applications.push(actionSource);
    this.executableSource = actionSource;
    observer?.role("actionDelimiter", opening);
    this.consumeExpected("{");
    this.executableTrivia();
    const start = this.position();
    const raw = is_hson_bare_name_start(this.peek()) ? this.scanBareName("Action reference") : "";
    const key = raw.slice(raw.indexOf(":") + 1);
    const domain = event_destination_domain(raw);
    const opensArguments = this.peek() === "(";
    if (actionSource !== undefined && domain !== undefined) {
      actionSource.destination = {start: start.index, end: start.index + domain.length + 1};
      if (is_hson_identifier(key)) actionSource.name = {start: actionSource.destination.end, end: this.index};
      actionSource.argumentsAt = this.index;
    }
    if (!opensArguments) this.executableTrivia();
    const closed = this.peek() === "}";
    observer?.actionValue(start.index, raw, opensArguments || closed, localOnly);
    if (domain === undefined || !is_hson_identifier(key)) {
      this.fail("Expected host: or local: followed by a governed Action identifier inside { }.", start, "HSON_EVENT_DECLARATION_INVALID");
    }
    if (localOnly && domain !== "local") {
      this.fail("An Event outcome requires a local: Action.", start, "HSON_EVENT_DECLARATION_INVALID");
    }
    if (!opensArguments && observer === undefined) {
      this.fail("Apply the Event Action with an explicit parenthesized argument list.", start, "HSON_EVENT_DECLARATION_INVALID");
    }
    const args = opensArguments ? this.scanExecutableOperands(observer) : undefined;
    this.executableTrivia();
    this.consumeExpected("}");
    if (actionSource !== undefined) {
      actionSource.close = this.index - 1;
      actionSource.end = this.index;
    }
    this.executableSource = undefined;
    observer?.role("actionDelimiter", this.index - 1);
    observer?.completedApplication(this.index, localOnly);
    return { raw, start, ...(args === undefined ? {} : {
      application: { key, keyStart: start.index + domain.length + 1, keyEnd: start.index + raw.length,
        start: opening, end: this.index, ...args },
    }) };

  }


  private slotHere(): HsonTemplateSlot | undefined {
    const slot = this.templateSlots[this.nextSlot];
    return slot?.offset === this.index ? slot : undefined;
  }

  private emitSlot(context: "canonical-value" | "document-content" | "data-value"): void {
    const slot = this.slotHere();
    if (slot === undefined) return;
    if (this.interpolationMode !== "canonical" && context !== (this.interpolationMode === "document" ? "document-content" : "data-value")) {
      this.rejectSlot(context === "document-content" ? "document content under a data tag" : "a data value under a document tag");
    }
    this.editorSlot?.(slot.substitution, context);
    this.observeData({ kind: "unknown" }, this.index);
    this.emit({ kind: "INTERPOLATION_SLOT", slot: slot.substitution, context, pos: this.position() });
    this.nextSlot += 1;
  }

  private rejectSlot(where: string): never {
    this.fail(`interpolation cannot appear in ${where}`, this.position(), "HSON_INTERPOLATION_POSITION_INVALID");
  }

  /** Only role discovery may discard a boundary inside an already-known lexeme. */
  private recoverRejectedSlots(): boolean {
    if (this.editorRejectedSlot === undefined) return false;
    let recovered = false;
    for (let slot = this.slotHere(); slot !== undefined; slot = this.slotHere()) {
      this.editorRejectedSlot(slot.substitution);
      this.nextSlot += 1;
      recovered = true;
    }
    return recovered;
  }

  private quotedSlot(): { slot: number; value: string } {
    const slot = this.slotHere();
    if (slot === undefined) this.rejectSlot("a quoted string");
    const candidate = this.substitutions[slot.substitution];
    let value: string;
    if (typeof candidate === "string") value = candidate;
    else if (candidate === null || typeof candidate === "boolean" || typeof candidate === "number") {
      if (typeof candidate === "number" && !Number.isFinite(candidate)) {
        this.fail("quoted interpolation requires a finite number", this.position(), "HSON_NUMBER_NONFINITE");
      }
      value = serialize_primitive_hson(typeof candidate === "number" ? admit_hson_number(candidate) : candidate);
    } else this.fail("quoted interpolation requires a primitive string, finite number, boolean, or null", this.position(), "HSON_QUOTED_INTERPOLATION_STRING_REQUIRED");
    this.nextSlot += 1;
    return { slot: slot.substitution, value };
  }

  private emit<TToken extends Tokens>(token: TToken): TToken {
    this.tokens.push(token);
    return token;
  }

  private recordToken(token: Tokens, evidence: HsonTokenSourceEvidence): void {
    this.collector?.recordToken(token, evidence);
  }

  private observeData(value: { kind: "scalar"; value: string | number | boolean | null } | { kind: "object" | "array" | "unknown" | "member" }, start: number): void {
    if (this.editorMode === "data") this.editorDataFact?.({ ...value, path: [...this.editorPath], range: { start, end: this.index } });
  }

  public dataValueSites?: DataValueSite[];

  public observeDataSites(data: {valueSites: DataValueSite[]; delimiters: ObservedDelimiter[]}): void {
    this.dataValueSites = data.valueSites;
    this.dataDelimiters = data.delimiters;
  }

  private observeValueSite(closers = ""): void {
    const sites = this.dataValueSites ?? this.executableSource?.valueSites;
    if (sites === undefined || this.editorCommentEof) return;
    let start = this.index;
    while (start > 0 && isHsonTrivia(this.source[start - 1]!)) start--;
    sites.push({start, end: this.index, occupied: this.slotHere() !== undefined
      || !this.atEnd() && !closers.includes(this.peek())});
  }

  private bareValueCheckpoint(start: number, raw: string): void {
    if (this.editorMode !== "data") return;
    // Only a complete primitive or its unambiguous keyword prefix is editable.
    if (isPrimitiveLiteral(raw) || ["true", "false", "null"].some(value => value.startsWith(raw))) this.completionSlot("value", start);
  }

  private completionSlot(kind: Parameters<NonNullable<HsonSourceLexicalCollector["completionSlot"]>>[0], start?: number, pendingValue = false): void {
    const occupiedDataValue = this.editorMode === "data" && kind === "value" && start === undefined
      && (this.slotHere() !== undefined || !this.atEnd() && ![">", "]", "»", ","].includes(this.peek()));
    if (this.editorCheckpoint !== undefined && !this.editorCommentEof && !occupiedDataValue) {
      let boundary = start ?? this.index;
      if (start === undefined) while (boundary > 0 && isHsonTrivia(this.source[boundary - 1])) boundary--;
      const cursor = this.editorCursor;
      if (cursor !== undefined && cursor >= boundary && cursor <= this.index) {
        this.editorCheckpoint({ kind, path: [...this.editorPath], existing: [...this.editorExisting],
          range: start === undefined ? { start: cursor, end: cursor } : { start: boundary, end: this.index },
          ...(this.editorElement === undefined ? {} : { element: this.editorElement }),
          ...(this.editorAttribute === undefined ? {} : { attribute: this.editorAttribute }),
          ...(pendingValue ? { pendingValue: true } : {}),
          openContainers: [...this.editorContainers] });
      }
    }
    if (this.collector?.completionSlot === undefined) return;
    if (start !== undefined) {
      this.collector.completionSlot(kind, { start, end: this.index });
      return;
    }
    // Only trivia at a grammar boundary, never comments or guessed token text.
    let boundary = this.index;
    while (boundary > 0 && isHsonTrivia(this.source[boundary - 1])) boundary--;
    this.collector.completionSlot(kind, { start: boundary, end: this.index });
  }

  public scan(onElementRange?: (start: number, end: number) => void,
    qualifyElementProperties?: HsonElementPropertyQualifier,
  ): Tokens[] {
    this.qualifyElementProperties = qualifyElementProperties;
    const framing = onElementRange !== undefined;
    while (true) {
      this.skipTrivia(framing);
      // A data checkpoint belongs to one root value. Trailing roots cannot
      // contribute discriminator facts at the same logical paths.
      if ((this.editorCheckpoint !== undefined || this.dataValueSites !== undefined) && this.editorMode === "data" && this.tokens.length > 0) return this.tokens;
      this.completionSlot("value");
      this.observeValueSite(">]»");
      if (this.slotHere() !== undefined) {
        this.emitSlot(this.interpolationMode === "canonical" ? "canonical-value" : this.interpolationMode === "document" ? "document-content" : "data-value");
        continue;
      }
      if (this.atEnd()) {
        if (this.nextSlot !== this.templateSlots.length) this.rejectSlot("a completed Hson value");
        return this.tokens;
      }

      const ch = this.peek();
      if (onElementRange && (ch === "<" || ch === "[" || ch === "«" || ch === '"' || ch === "'")) {
        const start = this.index;
        const boundary = this.structuralBoundary(this.position(), ch);
        if (boundary.kind === CLOSE_KIND.elem) onElementRange(start, boundary.end);
        while (this.nextSlot < this.templateSlots.length && this.templateSlots[this.nextSlot]!.offset < boundary.end) this.nextSlot++;
        while (this.index < boundary.end) this.consume();
      } else if (ch === "<") {
        this.scanAngle(this.initialDepth);
      } else if (ch === "«" || ch === "[") {
        this.scanArray(this.initialDepth);
      } else if (ch === `"`) {
        const pos = this.position();
        const value = this.scanContentString();
        const token = this.emit({ ...CREATE_TEXT_TOKEN(value.raw, true, pos), ...(value.directValue === undefined ? {} : { directValue: value.directValue }) });
        if (this.collector !== undefined) this.recordToken(token, {
          roles: { coverage: { start: pos.index, end: this.index }, value: { start: pos.index, end: this.index } },
        });
      } else if (ch === "'") {
        this.fail(
          `unsupported quote delimiter (use double quotes only)`,
          undefined,
          "HSON_QUOTE_KIND_UNSUPPORTED",
        );
      } else if (ch === "`") {
        this.rejectLegacyBacktick();
      } else if (framing && (ch === "/" || ch === "," || ch === "=")) {
        // Stray separators carry no nesting at the top level. skipTrivia
        // already checked the slash for a literal comment opener.
        this.consume();
      } else if (ch === ">" || ch === "/" || ch === "]" || ch === "»") {
        this.fail(
          this.tokens.length === 0
            ? `unexpected structural closer "${ch}"`
            : `trailing source begins with unexpected structural closer "${ch}"`,
          undefined,
          this.tokens.length === 0 ? "HSON_TOKENIZATION_ERROR" : "HSON_TRAILING_SOURCE",
        );
      } else {
        const pos = this.position();
        const raw = this.scanBareToken();
        // A top-level bare token ends at trivia, a delimiter, a slot or EOF.
        // Its spelling matters to admission, but cannot change nesting.
        if (framing) continue;
        this.bareValueCheckpoint(pos.index, raw);
        if (!isPrimitiveLiteral(raw)) {
          const numericDefect = classifyNumberDefect(raw);
          this.fail(
            numericDefect === undefined
              ? `unexpected bare token outside tag header: "${raw}"`
              : `invalid Hson number "${raw}"`,
            numericDefect === undefined
              ? pos
              : this.positionAt(pos.index + numericDefect.offset),
            this.tokens.length > 0 && numericDefect === undefined
              ? "HSON_TRAILING_SOURCE"
              : numericDefect?.code ?? "HSON_PRIMITIVE_TOKEN_INVALID",
          );
        }
        this.assertFiniteNumberLiteral(raw, pos);
        if (this.editorDataFact !== undefined) this.observeData({ kind: "scalar", value: JSON.parse(raw) }, pos.index);
        const token = this.emit(CREATE_TEXT_TOKEN(raw, undefined, pos));
        if (this.collector !== undefined) this.recordToken(token, {
          roles: { coverage: { start: pos.index, end: this.index }, value: { start: pos.index, end: this.index } },
        });
      }
    }
  }

  /**
   * Scan one complete angle construct. The matching closer is discovered from
   * raw source before the body is interpreted so object member names can never
   * be mistaken for element flags or attributes.
   */
  private openDataDelimiter(): ObservedDelimiter | undefined {
    const pairs = this.dataDelimiters ?? this.executableSource?.delimiters;
    if (pairs === undefined) return undefined;
    const pair: ObservedDelimiter = {open: this.index};
    pairs.push(pair);
    return pair;
  }

  private scanAngle(depth: number): void {
    const observed = this.openDataDelimiter();
    this.assertNesting(depth);
    const openPos = this.position();
    const closeKind = this.dataValueSites !== undefined || this.executableSource !== undefined
      ? this.observedDataAngleCloser(openPos)
      : this.editorMode === undefined ? this.classifyAngleCloser(openPos) : this.editorAngleCloser(openPos);
    if (this.editorMode === "data") {
      if (closeKind !== CLOSE_KIND.obj) this.fail("element syntax is not a data value", openPos, "HSON_STRUCTURAL_MODE_CROSSING");
    } else if (this.editorMode === "document" && this.constructionSlots === undefined && closeKind !== CLOSE_KIND.elem) {
      this.fail("object syntax is not document content", openPos, "HSON_STRUCTURAL_MODE_CROSSING");
    }
    this.consumeExpected("<");

    if (closeKind === CLOSE_KIND.obj) {
      this.observeData({ kind: "object" }, openPos.index);
      this.scanObjectAfterOpen(openPos, depth);
      if (observed !== undefined) observed.close = this.index - 1;
      return;
    }

    this.scanElementAfterOpen(openPos, depth);
    if (observed !== undefined) observed.close = this.index - 2;
  }

  private observedDataAngleCloser(open: Position): CloseKind {
    try { return this.classifyAngleCloser(open); }
    catch (error) {
      const code = read_transform_error_details(error)?.code;
      if (code === "HSON_CONTAINER_UNTERMINATED" || code === "HSON_ARRAY_CLOSER_MISMATCH"
        || code === "HSON_STRING_UNTERMINATED") return CLOSE_KIND.obj;
      throw error;
    }
  }

  private editorAngleCloser(openPos: Position): CloseKind {
    try { return this.classifyAngleCloser(openPos); }
    catch (error) {
      // Source-fact observation in an explicit Document region may advance to
      // the actual fault. Lookahead failure alone must not erase earlier headers.
      // This does not admit source; cursor edits still require lexical ranges.
      if (this.editorMode === "document" && this.collector?.elementHeader !== undefined) return CLOSE_KIND.elem;
      // The requested cursor ends inside this angle. Only the explicit semantic
      // tag mode may decide its unfinished grammar; canonical remains ambiguous.
      const code = read_transform_error_details(error)?.code;
      if (code !== "HSON_CONTAINER_UNTERMINATED"
        && !(code === "HSON_STRING_UNTERMINATED" && this.editorMode !== "canonical" && this.editorCursor === this.source.length)) throw error;
      if (this.editorMode === "data") return CLOSE_KIND.obj;
      if (this.editorMode === "document") return CLOSE_KIND.elem;
      throw error;
    }
  }

  /** Lower `name value` object members to the existing canonical token shape. */
  private scanObjectAfterOpen(openPos: Position, depth: number): void {
    this.editorContainers.push("object");
    this.editorClosingDelimiters.push(">");
    const previousExisting = this.editorExisting;
    this.editorExisting = [];
    this.completionSlot("member");
    if (this.slotHere() !== undefined) this.rejectSlot("an object member name");
    // Preserve the compact empty-object token used by existing parser APIs.
    if (this.peek() === ">") {
      this.consumeExpected(">");
      const token = this.emit(CREATE_EMPTY_OBJ_TOKEN("<>", undefined, openPos));
      if (this.collector !== undefined) this.recordToken(token, {
        roles: {
          coverage: { start: openPos.index, end: this.index },
          open: { start: openPos.index, end: openPos.index + 1 },
          close: { start: this.index - 1, end: this.index },
        },
      });
      this.editorContainers.pop();
      this.editorClosingDelimiters.pop();
      this.editorExisting = previousExisting;
      return;
    }

    this.skipTrivia();
    this.completionSlot("member");
    if (this.atEnd()) this.fail(`unterminated object`, openPos, "HSON_CONTAINER_UNTERMINATED");

    let quid: { value: string; start: Position; end: Position } | undefined;
    if (this.peek() === "@") {
      const quidPos = this.position();
      this.consumeExpected("@");
      if (this.atEnd() || isHsonTrivia(this.peek()) || this.peek() === ">") {
        this.fail(`missing persisted QUID value after "@"`, quidPos, "HSON_OBJECT_QUID_INVALID");
      }
      const value = this.scanBareToken();
      if (!is_persisted_quid(value)) {
        this.fail(`invalid persisted QUID "${value}"`, quidPos, "HSON_OBJECT_QUID_INVALID");
      }
      quid = { value, start: quidPos, end: this.previousPosition() };
      const separated = this.skipTrivia();
      if (this.peek() !== ">" && !separated) {
        this.fail(
          `required trivia is missing after persisted object QUID declaration`,
          this.position(),
          "HSON_REQUIRED_TRIVIA_MISSING",
        );
      }
    }

    const objectOpen = this.emit(CREATE_OPEN_TOKEN(OBJ_TAG, [], openPos, quid));
    if (this.collector !== undefined) this.recordToken(objectOpen, {
      roles: { open: { start: openPos.index, end: openPos.index + 1 } },
      coverageStart: openPos.index,
    });
    if (this.peek() === ">") {
      const closePos = this.position();
      this.consumeExpected(">");
      const token = this.emit(CREATE_END_TOKEN(CLOSE_KIND.obj, closePos));
      if (this.collector !== undefined) this.recordToken(token, {
        roles: { close: { start: closePos.index, end: closePos.index + 1 } },
        coverageEnd: closePos.index + 1,
      });
      return;
    }

    const declarations = new Map<string, Position>();
    while (true) {
      const namePos = this.position();
      this.completionSlot("member");
      if (this.slotHere() !== undefined) this.rejectSlot("an object member name");
      if (this.peek() === ",") {
        this.fail(`object members do not use commas`, namePos, "HSON_OBJECT_COMMA_FORBIDDEN");
      }
      if (
        this.peek() === `"` || this.peek() === "[" || this.peek() === "«"
        || this.peek() === "+" || this.peek() === "-" || /\d/.test(this.peek())
      ) {
        this.fail(
          `unexpected object value where a member name is required`,
          namePos,
          "HSON_OBJECT_EXTRA_VALUE",
        );
      }
      if (this.peek() === "@") {
        this.fail(
          `object members cannot author persisted QUID declarations`,
          namePos,
          "HSON_OBJECT_QUID_FORBIDDEN",
        );
      }
      if (this.peek() === "<" && namePos.index === openPos.index + 1) {
        this.fail(
          `legacy doubled object syntax is not supported; expected an object member name`,
          namePos,
          "legacy-doubled-object-syntax",
        );
      }
      if (this.startsWith("/>")) {
        this.fail(`objects must close with ">", not "/>"`, namePos, "HSON_STRUCTURAL_MODE_CROSSING");
      }
      if (this.peek() === ">") {
        this.fail(`unexpected object closer; expected an object member name`, namePos);
      }

      const quotedName = this.peek() === "'";
      const name = quotedName
        ? this.scanQuotedName()
        : this.scanBareName("object member name");
      const nameEnd = this.index;
      this.completionSlot("member", namePos.index);
      assert_authored_hson_source_name(name, namePos);
      const first = declarations.get(name);
      if (first !== undefined) {
        this.fail(
          `[duplicate-object-member] duplicate Hson object member "${name}"; first declared at ${first.line}:${first.col} (index ${first.index})`,
          namePos,
          "HSON_OBJECT_DUPLICATE_MEMBER",
          [{ role: "first-declaration", pos: first }],
        );
      }
      declarations.set(name, namePos);
      this.editorExisting = [...declarations.keys()];
      this.editorPath.push(name);
      this.observeData({ kind: "member" }, namePos.index);

      const separatedFromValue = this.skipTrivia();
      if (separatedFromValue) {
        this.completionSlot("value");
        this.observeValueSite(">]}»)");
      }
      if (this.slotHere() === undefined && (this.atEnd() || this.peek() === ">")) {
        this.fail(`object member "${name}" is missing its value`, namePos, "missing-object-member-value");
      }
      const adjacentStructuralValue = !quotedName
        && (this.peek() === "<" || this.peek() === "«" || this.peek() === "[");
      if (!separatedFromValue && !adjacentStructuralValue) {
        this.fail(
          `required trivia is missing between object member name and value`,
          this.position(),
          "HSON_REQUIRED_TRIVIA_MISSING",
        );
      }
      if (this.peek() === "@") {
        this.fail(
          `object members cannot author persisted QUID declarations`,
          this.position(),
          "HSON_OBJECT_QUID_FORBIDDEN",
        );
      }

      if (depth === 0) this.authoredDataMember?.(name);
      const reference = depth === 0 && this.maintainedDataSlot !== undefined && this.startsWith("?{")
        ? scan_maintained_reference(this.source, this.index) : undefined;
      if (depth === 0 && this.maintainedDataSlot !== undefined && this.startsWith("?{")
        && this.source.startsWith("local:", this.nextNonTrivia(this.index + 2))) {
        if (this.authoredApplication === undefined) this.fail("Invalid maintained Data reference", this.position());
        const application = this.scanExecutableApplication(false);
        this.authoredApplication(name, application);
        if (application.fallback !== undefined) {
          this.emit(CREATE_OPEN_TOKEN(name, [], namePos));
          this.tokens.push(...application.fallback.tokens);
          this.emit(CREATE_END_TOKEN(CLOSE_KIND.obj, this.previousPosition()));
        }
      } else if (depth === 0 && this.maintainedDataSlot !== undefined && this.startsWith("?{")
        && (this.authoredApplication !== undefined || reference === undefined)) {
        const head = scan_maintained_reference_head(this.source, this.index);
        if (head === undefined) this.fail("Invalid maintained Data reference.", this.position());
        while (this.index < head.end) this.consume();
        const separated = this.skipTrivia() || isHsonTrivia(this.source[head.end - 1] ?? "");
        const fallback = this.peek() === "}" ? undefined : this.scanExecutableFallback(separated);
        this.consumeExpected("}");
        this.maintainedDataSlot!(name, reference ?? { ...head, end: this.index }, fallback);
      } else if (reference?.member !== undefined) {
        // A named source is recorded in the receiving declaration. Its member
        // emits no canonical tokens before an occurrence is accepted.
        this.maintainedDataSlot!(name, reference);
        while (this.index < reference.end) this.consume();
      } else {
        const memberOpen = this.emit(CREATE_OPEN_TOKEN(name, [], namePos));
        if (this.collector !== undefined) this.recordToken(memberOpen, {
          roles: { name: { start: namePos.index, end: nameEnd } },
          coverageStart: namePos.index,
        });
        this.scanObjectMemberValue(depth + 1, name);
        const memberClose = this.emit(CREATE_END_TOKEN(CLOSE_KIND.obj, this.previousPosition()));
        if (this.collector !== undefined) this.recordToken(memberClose, {
          roles: {},
          coverageEnd: this.index,
        });
      }
      this.editorPath.pop();

      const separated = this.skipTrivia();
      if (separated) this.completionSlot("member");
      if (this.atEnd()) this.fail(`unterminated object`, openPos, "HSON_CONTAINER_UNTERMINATED");
      if (this.peek() === ">") {
        const closePos = this.position();
        this.consumeExpected(">");
        const token = this.emit(CREATE_END_TOKEN(CLOSE_KIND.obj, closePos));
        if (this.collector !== undefined) this.recordToken(token, {
          roles: { close: { start: closePos.index, end: closePos.index + 1 } },
          coverageEnd: closePos.index + 1,
        });
        this.editorExisting = previousExisting;
        this.editorContainers.pop();
        this.editorClosingDelimiters.pop();
        return;
      }
      if (this.peek() === ",") {
        this.fail(`object members do not use commas`, this.position(), "HSON_OBJECT_COMMA_FORBIDDEN");
      }
      if (!separated) {
        this.fail(
          `required trivia is missing between sibling object members`,
          this.position(),
          "HSON_REQUIRED_TRIVIA_MISSING",
        );
      }
    }
  }

  private partExecutable = false;
  private executableSource?: ExecutableSource;

  private observeChoice: MaintainedChoiceObserver = (role, branch, offset) => {
    this.executableSource?.choices.push({role, branch, offset});
  };

  private executableTrivia(): boolean {
    const start = this.index;
    const separated = this.skipTrivia();
    if (separated) this.executableSource?.trivia.push({start, end: this.index});
    return separated;
  }

  readPartExecutable(start: number, standalone = false, observation?: ExecutableSource) {
    const position = this.positionAt(start);
    this.index = start;
    this.line = position.line;
    this.col = position.col;
    this.partExecutable = true;
    this.executableSource = observation;
    try { return this.scanExecutableApplication(standalone); }
    finally { if (observation !== undefined) observation.end = this.index; }
  }

  public scanExecutableApplication(standalone = true): ExecutableApplicationTokens {
    const start = this.position();
    const invalid = (message: string, at = this.position()): never =>
      this.fail(message, at, "HSON_EXECUTABLE_APPLICATION_INVALID");
    if (standalone && this.source.length > 262144) invalid("Executable application exceeds its source limit.");
    if (!this.startsWith("?{")) invalid("Expected a tight ?{ application opener.");
    this.consumeExpected("?");
    this.consumeExpected("{");
    this.executableTrivia();
    const destination = this.index;
    if (!this.startsWith("local:")) invalid("Expected local: followed by an executable identifier.");
    for (const char of "local:") this.consumeExpected(char);
    if (this.executableSource !== undefined) this.executableSource.destination = {start: destination, end: this.index};
    const keyStart = this.position();
    const keyEnd = hson_identifier_end(this.source, this.index);
    const key = this.source.slice(this.index, keyEnd);
    if (!is_hson_identifier(key)) invalid("Expected a governed executable identifier.", keyStart);
    while (this.index < keyEnd) this.consume();
    if (this.executableSource !== undefined) this.executableSource.name = {start: keyStart.index, end: keyEnd};
    const args = this.scanExecutableOperands();
    const separated = this.executableTrivia();
    if (this.executableSource !== undefined) this.executableSource.fallbackAt = this.index;
    const fallback = this.peek() === "}" ? undefined : this.scanExecutableFallback(separated, !standalone || this.partExecutable,
      0, this.executableSource === undefined ? undefined : this.observeChoice, this.executableSource);
    this.consumeExpected("}");
    if (this.executableSource !== undefined) this.executableSource.close = this.index - 1;
    if (this.index - start.index > 262144) invalid("Executable application exceeds its source limit.", start);
    if (standalone && !this.atEnd()) invalid("Unexpected input after executable application.");
    return { key, keyStart: keyStart.index, keyEnd, start: start.index, end: this.index, ...args,
      ...(fallback === undefined ? {} : "tokens" in fallback ? { fallback } : { fallbackReference: fallback }) };
  }

  private scanExecutableOperands(observer?: EventAuthoringObserver) {
    const invalid = (message: string): never => this.fail(message, this.position(), "HSON_EXECUTABLE_APPLICATION_INVALID");
    if (this.executableSource !== undefined) this.executableSource.argumentsAt = this.index;
    if (this.peek() !== "(") invalid("The argument list must start immediately after the executable identifier.");
    if (this.executableSource !== undefined) this.executableSource.argumentsOpen = this.index;
    observer?.role("applicationParenthesis", this.index);
    this.consumeExpected("(");
    this.executableTrivia();
    const operands: ExecutableValueTokens[] = [];
    this.observeValueSite(")");
    while (this.peek() !== ")") {
      if (operands.length >= 64) invalid("Executable application permits at most 64 arguments.");
      const start = this.index;
      if (observer !== undefined && (this.peek() === "^" || this.peek() === "%")) {
        const reference = scan_part_reference(this.source, start, true);
        if (reference !== undefined) observer.operand("data", "bare", start, reference.end, true);
      } else if (observer !== undefined && this.atEnd()) observer.operand("data", "missing", start, start, true);
      const operand = this.scanObservedExecutableValue(true, ")");
      operands.push(operand);

      const separated = this.executableTrivia();
      if (this.peek() !== ")" && (!separated || this.peek() === ",")) {
        invalid("Separate executable arguments with whitespace.");
      }
      if (separated) this.observeValueSite(")");
    }
    const closeArguments = this.index;
    observer?.role("applicationParenthesis", this.index);
    this.consumeExpected(")");
    if (this.executableSource !== undefined) this.executableSource.argumentsClose = closeArguments;
    return { operands, closeArguments };
  }

  private scanExecutableFallback(separated: boolean, references = true, depth = 0,
    observe?: MaintainedChoiceObserver, application?: ExecutableSource): AuthoredDataFallback {
    const invalid = (message: string): never =>
      this.fail(message, this.position(), "HSON_EXECUTABLE_APPLICATION_INVALID");
    if (depth >= 16) invalid("Too many nested OR alternatives.");
    if (!separated || !this.startsWith("OR")) invalid("Expected } or an OR fallback.");
    if (application !== undefined && this.alternativeBoundary()) application.operator = this.index;
    this.consumeExpected("O");
    this.consumeExpected("R");
    if (!this.executableTrivia()) invalid("Expected whitespace and a Data fallback after OR.");
    this.observeValueSite("}");
    let fallback: AuthoredDataFallback;
    if (references && this.startsWith("?{")) {
      fallback = this.scanMaintainedChoice(depth + 1, observe);
    } else {
      const value = this.scanObservedExecutableValue(false, "}");
      if (value.kind !== "value") return invalid("Expected a literal Data fallback.");
      fallback = value;
    }
    this.executableTrivia();
    return fallback;
  }

  private alternativeBoundary(): boolean {
    const after = this.index + 2;
    return after === this.source.length || this.source[after] === "}"
      || isHsonTrivia(this.source[after] ?? "") || this.source.startsWith("//", after);
  }

  readMaintainedChoice(start: number, observe?: MaintainedChoiceObserver): AuthoredFallbackReference {
    if (start < this.index) {
      const position = this.positionAt(start);
      this.index = start;
      this.line = position.line;
      this.col = position.col;
    } else {
      while (this.index < start) this.consume();
    }
    return this.scanMaintainedChoice(0, observe);
  }

  public probeMaintainedChoice(start: number, limit: number, observe?: MaintainedChoiceObserver): { end: number } {
    const literal = this.source.slice(start, limit);
    const head = scan_maintained_reference_head(literal, 0);
    if (head !== undefined && literal.startsWith("//", head.end)) {
      const lineEnd = this.physicalLineEnd(start + head.end, limit);
      const tail = this.choiceTail(lineEnd, limit);
      observe?.("open", 0, 0);
      for (const [role, branch, at] of tail.choices) {
        if (role !== "open" || branch !== 0) observe?.(role, branch === 0 ? 0 : lineEnd + branch - start, lineEnd + at - start);
      }
      if (tail.end === undefined) throw tail.failure;
      return { end: lineEnd + tail.end - start };
    }
    const probe = new HsonScanner(literal, 0);
    probe.probeCommentEnd = at => this.physicalLineEnd(start + at, limit) - start;
    return probe.scanMaintainedChoice(0, observe, head);
  }

  /** All heads ending in the same comment share the same physical fallback tail. */
  private choiceTail(start: number, limit: number) {
    const indexes = this.quoteIndexes ??= {};
    const tails = indexes.choiceTails ??= new Map();
    let byLimit = tails.get(start);
    if (byLimit === undefined) tails.set(start, byLimit = new Map());
    const cached = byLimit.get(limit);
    if (cached !== undefined) return cached;
    const probe = new HsonScanner(this.source.slice(start, limit), 0);
    const choices: Parameters<MaintainedChoiceObserver>[] = [];
    let end: number | undefined, reached = 0, failure: unknown;
    probe.probeCommentEnd = at => this.physicalLineEnd(start + at, limit) - start;
    probe.embeddedQuoteKey = (_from, to) => { reached = Math.max(reached, to); };
    // The real address and path were already recognized before the comment.
    // Start the same choice reader at the physical line break.
    try {
      end = probe.scanMaintainedChoice(0, (...fact) => choices.push(fact),
        { start: 0, end: 0, library: "", path: [] }).end;
    } catch (error) {
      failure = error;
      if (reached !== 0) reached = Math.max(reached, probe.index);
    }
    const result = { end, reached, failure, choices };
    byLimit.set(limit, result);
    return result;
  }

  private scanMaintainedChoice(depth = 0, observe?: MaintainedChoiceObserver,
    head = scan_maintained_reference_head(this.source, this.index, undefined, this.embeddedQuoteKey)): AuthoredFallbackReference {
    observe?.("open", this.index, this.index);
    if (head === undefined) return this.fail("Expected a maintained source.", this.position(), "HSON_EXECUTABLE_APPLICATION_INVALID");
    while (this.index < head.end) this.consume();
    const separated = this.executableTrivia() || isHsonTrivia(this.source[head.end - 1] ?? "");
    if (this.peek() !== "}" && (!separated || !this.startsWith("OR"))) {
      this.fail("Expected } or an OR fallback in a maintained reference.", this.position(), "HSON_EXECUTABLE_APPLICATION_INVALID");
    }
    if (observe !== undefined && this.peek() !== "}" && this.alternativeBoundary()) {
      observe("operator", head.start, this.index);
    }
    const alternative = this.peek() === "}" ? undefined : this.scanExecutableFallback(separated, true, depth, observe);
    this.consumeExpected("}");
    observe?.("close", head.start, this.index - 1);
    return {...head, end: this.index, ...(alternative === undefined ? {} : {alternative})};
  }

  private executableRead(): ExecutableRead | undefined {
    if (this.startsWith("?{")) {
      if (this.partExecutable || this.authoredApplication !== undefined) return {
        kind: "maintained", reference: this.scanMaintainedChoice(0, this.executableSource === undefined ? undefined : this.observeChoice),
      };
      const start = this.index;
      if (this.executableSource !== undefined) this.observeChoice("open", start, start);
      const reference = scan_maintained_reference(this.source, start);
      if (reference === undefined) this.fail("Expected a maintained read in executable arguments.", this.position(), "HSON_EXECUTABLE_APPLICATION_INVALID");
      if (this.executableSource !== undefined) this.observeChoice("close", start, reference.end - 1);
      return { kind: "maintained", reference };
    }
    if (this.peek() === "^" || this.peek() === "%") {
      const reference = scan_part_reference(this.source, this.index);
      if (reference === undefined) this.fail("Expected a lexical read in executable arguments.", this.position(), "HSON_EXECUTABLE_APPLICATION_INVALID");
      return { kind: "lexical", reference };
    }
    return undefined;
  }

  private scanObservedExecutableValue(reads: boolean, terminator: ")" | "}"): ExecutableValueTokens {
    const source = this.executableSource;
    if (source === undefined) return this.scanExecutableValue(reads, terminator);
    const operand: ExecutableSource["operands"][number] = {start: this.index};
    source.operands.push(operand);
    const value = this.scanExecutableValue(reads, terminator);
    operand.end = this.index;
    return value;
  }

  private scanExecutableValue(reads: boolean, terminator: ")" | "}"): ExecutableValueTokens {
    const start = this.index;
    const operand = reads ? this.executableRead() : undefined;
    if (operand !== undefined) {
      const end = operand.reference.end;
      while (this.index < end) this.consume();
      return { ...operand, start, end };
    }
    const first = this.tokens.length;
    const captures: NonNullable<HsonScanner["executableSlots"]> = [];
    const previous = this.executableSlots, previousPath = this.constructionBasePath;
    this.executableSlots = reads ? captures : undefined;
    this.constructionBasePath = this.editorPath.length;
    try {
      this.scanObjectMemberValue(1, "executable operand", terminator);
      return { kind: "value", tokens: this.tokens.slice(first), slots: captures, start, end: this.index };
    } finally {
      this.tokens.length = first;
      this.executableSlots = previous;
      this.constructionBasePath = previousPath;
    }
  }

  public scanDataOperand(start: number) {
    while (this.index < start) this.consume();
    return {...this.scanBracedDataConstruction(), end: this.index};
  }

  public scanStandaloneDataConstruction() {
    const result = this.scanBracedDataConstruction();
    if (!this.atEnd()) this.fail("Unexpected input after braced Data.");
    return result;
  }

  private closeBracedTemplateValue(): Position {
    const position = this.position();
    this.nextSlot++;
    this.skipTrivia();
    if (this.slotHere() !== undefined || this.peek() !== "}") {
      this.fail("A template substitution must supply the whole braced operand.", position, "HSON_INTERPOLATION_POSITION_INVALID");
    }
    this.consumeExpected("}");
    return position;
  }

  public scanBracedDataConstruction(allowTemplateValue = false) {
    const first = this.tokens.length;
    const start = this.index;
    const slots: DataConstructionSlot[] = [];
    this.consumeExpected("{");
    this.skipTrivia();
    this.observeValueSite("}");
    const templateSlot = allowTemplateValue ? this.slotHere() : undefined;
    if (templateSlot !== undefined) {
      const position = this.closeBracedTemplateValue();
      this.editorSlot?.(templateSlot.substitution, "data-value");
      const candidate = this.substitutions[templateSlot.substitution];
      // Source observers supply empty placeholders and know the real substitution boundary.
      if (candidate === "" && (this.editorSlot !== undefined || this.editorCheckpoint !== undefined || this.collector !== undefined)) {
        return {tokens: [], slots, template: "{null}"};
      }
      try {
        if (typeof candidate !== "string" || candidate.length === 0) throw new TypeError("Provide canonical Hson Data source.");
        const data = parse_canonical_hson_data(candidate);
        return {tokens: [], slots, template: "{" + serialize_canonical_hson_data(data, {noBreak: true}) + "}"};
      } catch {
        this.fail("A braced template operand requires one canonical Hson Data value.", position, "HSON_INTERPOLATION_CANDIDATE_INVALID");
      }
    }
    const previousSlots = this.constructionSlots, previousPath = this.constructionBasePath;
    this.constructionSlots = slots;
    this.constructionBasePath = this.editorPath.length;
    try {
      if (this.peek() === "}") this.fail("Expected one Hson Data value.");
      this.scanObjectMemberValue(1, "operand", "}");
      this.skipTrivia();
      this.consumeExpected("}");
      const template = this.templateSlots.find(slot => slot.offset >= start && slot.offset < this.index);
      if (template !== undefined) this.fail("A Part Data construction requires authored values or references.", this.positionAt(template.offset));
      return { tokens: this.tokens.slice(first), slots };
    } finally {
      this.tokens.length = first;
      this.constructionSlots = previousSlots;
      this.constructionBasePath = previousPath;
    }
  }

  /** A declarative reference occupies exactly one Data value position. */
  private scanConstructionSlot(): boolean {
    const executable = this.executableSlots;
    if (executable !== undefined) {
      const start = this.position();
      const operand = this.executableRead();
      if (operand !== undefined) {
        const path = this.editorPath.slice(this.constructionBasePath);
        if (executable.length >= 256) this.fail("Executable argument exceeds its structured read limit.", start);
        if (operand.kind === "lexical" && operand.reference.optional && typeof path.at(-1) === "number") {
          this.fail("An optional reference requires a named object member to preserve array indices.", start);
        }
        if (operand.kind === "lexical") {
          this.eventObserver?.operand("data", "bare", start.index, operand.reference.end, true, true, true);
        }
        while (this.index < operand.reference.end) this.consume();
        executable.push({ path, operand });
        this.emit(CREATE_TEXT_TOKEN("null", undefined, start));
        return true;
      }
    }
    const slots = this.constructionSlots;
    if (slots === undefined || this.peek() !== "^" && this.peek() !== "%") return false;
    const start = this.position();
    const operation = this.constructionNative && starts_native_event_operation(this.source, start.index)
      ? scan_native_event_operation(this.source, start.index) : undefined;
    const reference = operation?.reference ?? scan_part_reference(this.source, start.index);
    if (this.constructionObserver !== undefined && reference !== undefined) {
      this.constructionObserver.operand("data", "bare", start.index, reference.end, true, false, true);
    }
    if (reference === undefined) this.fail("Invalid reference in structured Data.", start, "HSON_PART_REFERENCE_INVALID");
    const path = this.editorPath.slice(this.constructionBasePath);
    if (path.length === 0) this.fail("Use a whole reference directly or construct an object or array.", start);
    if (reference.optional && typeof path.at(-1) === "number") {
      this.fail("An optional reference requires a named object member to preserve array indices.", start);
    }
    while (this.index < reference.end) this.consume();
    slots.push({ path, reference, ...(operation === undefined ? {} : { operation }), start, end: this.position() });
    this.emit(CREATE_TEXT_TOKEN("null", undefined, start));
    return true;
  }

  private scanObjectMemberValue(depth: number, memberName: string, terminator?: "}" | ")"): void {
    this.assertNesting(depth);
    if (this.scanConstructionSlot()) return;
    if (this.maintainedDataSlot !== undefined && depth === 1 && terminator === undefined && this.startsWith("?{")) {
      const pos = this.position();
      const reference = scan_maintained_reference(this.source, pos.index);
      if (reference === undefined) this.fail("Invalid maintained Data reference", pos);
      this.maintainedDataSlot(memberName, reference);
      while (this.index < reference.end) this.consume();
      this.emit(CREATE_TEXT_TOKEN("null", undefined, pos));
      return;
    }
    if (this.slotHere() !== undefined) { this.emitSlot("data-value"); return; }
    const ch = this.peek();
    if (ch === `"`) {
      const pos = this.position();
      const value = this.scanContentString();
      const token = this.emit({ ...CREATE_TEXT_TOKEN(value.raw, true, pos), ...(value.directValue === undefined ? {} : { directValue: value.directValue }) });
      if (this.collector !== undefined) this.recordToken(token, {
        roles: { coverage: { start: pos.index, end: this.index }, value: { start: pos.index, end: this.index } },
      });
      return;
    }
    if (ch === "<") {
      const pos = this.position();
      if ((this.dataValueSites !== undefined || this.executableSource !== undefined ? this.observedDataAngleCloser(pos)
        : this.editorMode === undefined ? this.classifyAngleCloser(pos) : this.editorAngleCloser(pos)) !== CLOSE_KIND.obj) {
        this.fail(
          `object member "${memberName}" cannot contain an element-mode value`,
          pos,
          "HSON_STRUCTURAL_MODE_CROSSING",
        );
      }
      this.scanAngle(depth);
      return;
    }
    if (ch === "«" || ch === "[") {
      this.scanArray(depth);
      return;
    }
    if (ch === "'") {
      this.fail(`unsupported quote delimiter (use double quotes only)`, undefined, "HSON_QUOTE_KIND_UNSUPPORTED");
    }
    if (ch === "`") {
      this.rejectLegacyBacktick();
    }

    const pos = this.position();
    const raw = this.scanBareToken(terminator);
    this.bareValueCheckpoint(pos.index, raw);
    if (!isPrimitiveLiteral(raw)) {
      if (this.peek() === "=") {
        this.fail(
          `object member "${memberName}" cannot use authored metadata or attribute syntax`,
          pos,
          raw.startsWith("hson:")
            ? "HSON_AUTHORED_METADATA_FORBIDDEN"
            : "HSON_OBJECT_ATTRIBUTE_FORBIDDEN",
        );
      }
      const numericDefect = classifyNumberDefect(raw);
      this.fail(
        `invalid bare object value "${raw}" for member "${memberName}"; quote string values`,
        numericDefect === undefined
          ? pos
          : this.positionAt(pos.index + numericDefect.offset),
        numericDefect?.code ?? "HSON_OBJECT_FLAG_FORBIDDEN",
      );
    }
    this.assertFiniteNumberLiteral(raw, pos);
    if (this.editorDataFact !== undefined) this.observeData({ kind: "scalar", value: JSON.parse(raw) }, pos.index);
    const token = this.emit(CREATE_TEXT_TOKEN(raw, undefined, pos));
    if (this.collector !== undefined) this.recordToken(token, {
      roles: { coverage: { start: pos.index, end: this.index }, value: { start: pos.index, end: this.index } },
    });
  }

  private governedPart = false;
  private elementSource?: ElementHeaderSource;
  private observeInlineEvent?: (source: string) => EventAuthoringObservation;
  private dataDelimiters?: ObservedDelimiter[];

  private partMarkerIssue(tag: string, depth: number, name: string, hasValue: boolean): string | undefined {
    return part_declaration_issue(name, hasValue)
      ?? (depth !== this.initialDepth || tag.toLowerCase() === "hson-part"
        ? "hson:part is only allowed on the single Part definition root." : undefined);
  }

  public observeElementHeader(root: boolean, governed: boolean, observeInlineEvent?: (source: string) => EventAuthoringObservation,
    qualifyElementProperties?: HsonElementPropertyQualifier,
  ): ElementHeaderSource {
    this.qualifyElementProperties = qualifyElementProperties;
    this.governedPart = governed;
    const result: ElementHeaderSource = {items: []};
    this.elementSource = result;
    this.observeInlineEvent = observeInlineEvent;
    try {
      const open = this.position();
      this.consumeExpected("<");
      this.scanElementAfterOpen(open, root ? this.initialDepth : this.initialDepth + 1);
    } catch (error) {
      if (read_transform_error_details(error) === undefined && !(error instanceof TypeError || error instanceof SyntaxError)) throw error;
      if (result.name !== undefined && this.index < this.source.length) result.interrupted = true;
    }
    return result;
  }

  /** Existing named element syntax, selected only after a matching `/>`. */
  private scanElementAfterOpen(openPos: Position, depth: number): void {
    this.editorContainers.push("element");
    this.editorClosingDelimiters.push("/>");
    this.skipTrivia();
    this.completionSlot("tag");
    if (this.slotHere() !== undefined) this.rejectSlot("an element name");
    if (this.atEnd()) this.fail(`unterminated angle construct`, openPos, "HSON_CONTAINER_UNTERMINATED");

    if (this.startsWith("/>")) {
      this.fail(`missing tag name before "/>"`, openPos, "HSON_ELEMENT_NAME_REQUIRED");
    }

    const tagPos = this.position();
    const quotedTag = this.peek() === "'";
    let tag = quotedTag ? this.scanQuotedName() : this.scanBareName("tag name");
    const partHead = !quotedTag && tag.startsWith(PART_DECLARATION_PREFIX);
    if (partHead) {
      tag = tag.slice(PART_DECLARATION_PREFIX.length);
      if (depth !== this.initialDepth || tag.toLowerCase() === "hson-part" || !is_hson_bare_name_start(tag[0] ?? "")) {
        this.fail("Expected one native element name on the Part definition root.", tagPos, "HSON_PART_DECLARATION_INVALID");
      }
    }
    if (!quotedTag && this.readPartStyle?.(tag, depth, this.governedPart)) {
      this.editorContainers.pop();
      this.editorClosingDelimiters.pop();
      return;
    }
    const tagEnd = this.index;
    if (this.elementSource !== undefined) {
      this.elementSource.name = tag;
      if (partHead) this.elementSource.partDefinition = true;
      this.elementSource.quotedName = this.source[tagPos.index] === "'";
      this.elementSource.nameRange = {start: tagPos.index, end: tagEnd};
      if (tag.toLowerCase() === "hson-part") this.elementSource.connector = true;
    }
    this.completionSlot("tag", tagPos.index);
    if (tag.length === 0) {
      this.fail(`element name must not decode to the empty string`, tagPos, "HSON_ELEMENT_NAME_REQUIRED");
    }
    assert_authored_hson_source_name(tag, tagPos);
    if (tag.toLowerCase() === AUTHORED_EVENT_TAG) {
      this.fail("hson:event is reserved for declarations in a Part's events collection.", tagPos, "HSON_EVENT_DECLARATION_INVALID");
    }

    const attrs: RawAttr[] = [];
    const previousElement = this.editorElement;
    const enclosingPart = this.governedPart;
    const enclosingBlocked = this.blockedPartContent;
    let declaresPart = partHead;
    if (this.editorCheckpoint !== undefined) this.editorElement = { tag, start: openPos.index, attributes: attrs, contentTags: [...previousElement?.contentTags ?? [], tag] };
    const attrDeclarations = new Map<string, Position>();
    const shorthandDeclarations = new Map<string, RawAttr>();
    let quid: { value: string; start: Position; end: Position } | undefined;
    let openEmitted = false;
    let quad: AuthoredQuadDeclaration | undefined;
    let contentStarted = false;
    let separatedBeforeSlot = false;
    const observeHeader = (complete = false): void => {
      this.collector?.elementHeader?.(tag, { start: openPos.index, end: this.index }, attrs, complete);
    };
    if (partHead) {
      // The existing binder consumes this private marker before realization.
      const attr = { name: PART_DECLARATION, start: tagPos, end: this.previousPosition() };
      attrs.push(attr);
      attrDeclarations.set(attr.name, attr.start);
      const name = { start: tagPos.index, end: tagPos.index + PART_DECLARATION_PREFIX.length };
      this.collector?.recordAttribute(attr, { coverage: name, name });
    }
    observeHeader();

    const emitOpen = (): void => {
      if (openEmitted) return;
      observeHeader(true);
      for (const attr of attrs) {
        if (attr.value?.quoted === false && scan_part_lexical_fallback(attr.value.text) !== undefined
          && (!declaresPart || !/^(?:str|num|bool):/.test(attr.name))) {
          this.fail("A lexical fallback requires a typed Part local initializer.", attr.start, "HSON_PART_FALLBACK_INVALID");
        }
      }
      if (this.authoredQuads && this.elementSource === undefined && !this.headerProbe) {
        for (const attr of attrs) {
          const issue = reserved_part_attribute_issue(attr.name);
          if (issue !== undefined) this.fail(issue, attr.start, "HSON_SYSTEM_ATTRIBUTE_INVALID");
        }
      }
      this.governedPart = enclosingPart || declaresPart;
      if (!declaresPart) for (const attr of attrs) {
        if ((attr.value?.scalar !== undefined || attr.value?.quoted === false && attr.value.text.startsWith("{"))
          && is_part_receiving_attribute(tag, attr.name)) {
          this.fail("Literal attribute values require double quotes.", attr.start, "HSON_ATTRIBUTE_QUOTES_REQUIRED");
        }
      }
      this.blockedPartContent = enclosingBlocked || part_placeholder_placement_issue([tag]) !== undefined;
      this.qualifyElementProperties?.(attrs, this.governedPart, this.authoredQuads || this.editorMode !== undefined,
        (message, position) => this.fail(message, position, "HSON_ELEMENT_CUSTOM_PROPERTY_INVALID"));
      if (tag.toLowerCase() !== "hson-part" && !this.governedPart) {
        const reference = attrs.find(attr => attr.value?.quoted === false && attr.value.text.startsWith("?{"));
        if (reference !== undefined) this.fail("Maintained attribute operands require a governed Part position.",
          reference.start, "HSON_PART_REFERENCE_INVALID");
      }
      if (tag.toLowerCase() === "hson-part" || declaresPart) {
        for (const attr of attrs) {
          if (tag.toLowerCase() === "hson-part" && attr.name === "at") {
            this.fail("The governed Part selector is lib:at; replace the retired at spelling.", attr.start, "HSON_PART_COORDINATES_INVALID");
          }
          if (tag.toLowerCase() === "hson-part" && (attr.name === "lib:at" || attr.name === "lib")
            && attr.value === undefined && !this.headerProbe && this.elementSource === undefined && this.collector?.elementHeader === undefined) {
            this.fail("A Part coordinate requires an unquoted value.", attr.start, "HSON_PART_COORDINATES_INVALID");
          }
          const argument = tag.toLowerCase() === "hson-part" ? part_argument_name(attr.name) : undefined;
          if (is_part_scalar_argument(argument) && attr.value === undefined) {
            this.fail(argument.kind === "str" ? "Part :str requires a quoted string or a whole reference."
              : scalarOperandMessage(argument.kind), attr.start, "HSON_PART_ARGUMENT_INVALID");
          }
          const issue = part_direction_issue(tag, attr.name, attr.value === undefined);
          if (issue !== undefined) this.fail(issue, attr.start, "HSON_PART_DIRECTION_INVALID");
        }
      }
      if (attrs.some(attr => attr.name.startsWith("^"))) part_structural_reference({ $_tag: tag,
        $_attrs: Object.fromEntries(attrs.map(attr => [attr.name, attr.value?.text ?? attr.name])), $_content: [] });
      const token = this.emit(CREATE_OPEN_TOKEN(tag, attrs, openPos, quid));
      if (quad !== undefined) token.quad = quad;
      if (this.collector !== undefined) this.recordToken(token, {
        roles: {
          name: { start: tagPos.index, end: tagEnd },
          open: { start: openPos.index, end: openPos.index + 1 },
        },
        coverageStart: openPos.index,
      });
      openEmitted = true;
    };

    while (true) {
      const separated = this.skipTrivia();
      if (separated) separatedBeforeSlot = true;
      this.completionSlot(contentStarted ? "child" : "header");
      if (this.slotHere() !== undefined) {
        if (!contentStarted && !separatedBeforeSlot) this.rejectSlot("an element header without a separating space");
        if (this.elementSource !== undefined) {
          this.elementSource.contentStart = this.index;
          return;
        }
        contentStarted = true;
        emitOpen();
        this.emitSlot("document-content");
        continue;
      }
      if (this.atEnd()) this.fail(`unterminated tag <${tag}>`, openPos, "HSON_CONTAINER_UNTERMINATED");

      if (this.startsWith("/>")) {
        if (this.elementSource !== undefined) {
          if (this.elementSource.items.some(item => item.value?.attachment?.recovery !== undefined)) {
            this.elementSource.recoveredClose = this.index;
          } else this.elementSource.close = this.index;
          return;
        }
        emitOpen();
        const closePos = this.position();
        this.consumeExpected("/");
        this.consumeExpected(">");
        const token = this.emit(CREATE_END_TOKEN(CLOSE_KIND.elem, closePos));
        if (this.collector !== undefined) this.recordToken(token, {
          roles: { close: { start: closePos.index, end: closePos.index + 2 } },
          coverageEnd: closePos.index + 2,
        });
        this.editorContainers.pop();
        this.editorClosingDelimiters.pop();
        this.editorElement = previousElement;
        this.governedPart = enclosingPart;
        this.blockedPartContent = enclosingBlocked;
        return;
      }

      const ch = this.peek();

      if (ch === "#" && this.source[this.index + 1] === "{") {
        this.fail(PART_LOCAL_REFERENCE_MIGRATION, this.position(), "HSON_PART_REFERENCE_INVALID");
      }
      if (ch === "^") {
        const start = this.position();
        const reference = scan_part_reference(this.source, this.index);
        const cursor = this.editorCursor;
        if (this.editorMode === "document" && cursor !== undefined && cursor >= start.index + 1) {
          const editable = reference ?? scan_part_reference(this.source, start.index, true);
          const end = editable?.end ?? cursor;
          const safeSuffix = editable !== undefined || /^[ \t\r\n]*(?:\/>|$)/.test(this.source.slice(cursor));
          const checkpoint = safeSuffix ? part_reference_checkpoint(this.source.slice(start.index, end), cursor - start.index, true) : undefined;
          if (checkpoint !== undefined && tag.toLowerCase() === "hson-part" && !contentStarted && separatedBeforeSlot) {
            this.editorCheckpoint?.({ kind: "parameter", path: [], existing: [],
              range: { start: start.index + checkpoint.start, end: start.index + checkpoint.end },
              openContainers: [...this.editorContainers], element: this.editorElement,
              parameter: { namespace: "local", structural: true, prefix: checkpoint.prefix, complete: checkpoint.complete,
                ...(checkpoint.optional ? { optional: true } : {}) } });
          }
        }
        if (tag.toLowerCase() !== "hson-part" || contentStarted || !separatedBeforeSlot || reference === undefined || reference.path.length) {
          this.fail("standalone local Document references require an empty hson-part connector", start, "HSON_PART_STRUCTURE_INVALID");
        }
        while (this.index < reference.end) this.consume();
        const name = this.source.slice(start.index, this.index);
        const attr: RawAttr = { name, start, end: this.previousPosition() };
        this.assertUniqueAttribute(attrDeclarations, attr, shorthandDeclarations);
        this.collector?.recordAttribute(attr, { coverage: { start: start.index, end: this.index },
          name: { start: start.index, end: this.index }, value: { start: start.index, end: this.index } });
        this.elementSource?.items.push({name, range: {start: start.index, end: this.index}, kind: "reference"});
        attrs.push(attr); observeHeader(); separatedBeforeSlot = false;
        continue;
      }

      if (ch === "@") {
        const quidPos = this.position();
        if (contentStarted) {
          this.fail(
            this.authoredQuads && this.startsWith("@:")
              ? "authored QUAD declaration is forbidden after content begins"
              : "persisted QUID declaration is forbidden after content begins",
            quidPos,
            "HSON_ELEMENT_HEADER_AFTER_CONTENT",
          );
        }
        this.consumeExpected("@");
        if (this.authoredQuads && this.peek() === ":") {
          this.consumeExpected(":");
          if (this.slotHere() !== undefined) this.rejectSlot("an authored QUAD name");
          if (!/^[A-Za-z_$]$/.test(this.peek())) {
            this.fail("invalid authored QUAD name", quidPos, "HSON_LIBRARY_QUAD_INVALID");
          }
          const value = this.scanBareToken();
          if (!/^[A-Za-z_$][A-Za-z0-9_$]*$/.test(value) || value.length > 128) {
            this.fail("invalid authored QUAD name", quidPos, "HSON_LIBRARY_QUAD_INVALID");
          }
          if (tag.startsWith(HSON_SYS_PREFIX)) this.fail("QUAD subject must be an ordinary document element", quidPos, "HSON_LIBRARY_QUAD_INELIGIBLE");
          if (quad !== undefined) this.fail("duplicate authored QUAD declaration on one subject", quidPos,
            "HSON_LIBRARY_QUAD_DUPLICATE", [{ role: "first-declaration", pos: quad.start }]);
          quad = { value, start: quidPos, end: this.previousPosition() };
          separatedBeforeSlot = false;
          continue;
        }
        if (this.atEnd() || isHsonTrivia(this.peek()) || this.startsWith("/>") || this.peek() === ">") {
          this.fail(`missing persisted QUID value after "@"`, quidPos, "HSON_ELEMENT_QUID_INVALID");
        }
        const value = this.scanBareToken();
        if (!is_persisted_quid(value)) {
          this.fail(`invalid persisted QUID "${value}"`, quidPos, "HSON_ELEMENT_QUID_INVALID");
        }
        if (quid !== undefined) {
          this.fail(
            `duplicate persisted QUID declaration`,
            quidPos,
            "HSON_ELEMENT_QUID_INVALID",
            [{ role: "first-declaration", pos: quid.start }],
          );
        }
        quid = { value, start: quidPos, end: this.previousPosition() };
        separatedBeforeSlot = false;
        continue;
      }

      if (ch === "#" || ch === ".") {
        const start = this.position();
        const name = ch === "#" ? "id" : "class";
        if (contentStarted) this.fail("Attribute shorthand must precede element content.", start, "HSON_ELEMENT_HEADER_AFTER_CONTENT");
        const end = hson_identifier_end(this.source, start.index + 1);
        const next = this.source[end] ?? "";
        if (!separatedBeforeSlot || end === start.index + 1
          || next !== "" && !isHsonTrivia(next) && !this.source.startsWith("/>", end) && !this.source.startsWith("//", end)) {
          this.fail("Attribute shorthand requires a separate literal Hson identifier.", start, "HSON_ELEMENT_SHORTHAND_INVALID");
        }
        if (this.templateSlots[this.nextSlot]?.offset !== undefined && this.templateSlots[this.nextSlot]!.offset <= end) {
          this.fail("Attribute shorthand requires literal source.", start, "HSON_ELEMENT_SHORTHAND_INVALID");
        }
        while (this.index < end) this.consume();
        const attr: RawAttr = {name, start, end: this.previousPosition(), shorthand: true,
          value: {text: this.source.slice(start.index + 1, end), quoted: false}};
        this.assertUniqueAttribute(attrDeclarations, attr, shorthandDeclarations);
        this.collector?.recordAttribute(attr, {coverage: {start: start.index, end},
          name: {start: start.index, end: start.index + 1}, value: {start: start.index + 1, end}});
        this.elementSource?.items.push({name, range: {start: start.index, end}, kind: "shorthand", value: {
          start: start.index + 1, end, text: attr.value?.text,
        }});
        attrs.push(attr);
        observeHeader();
        separatedBeforeSlot = false;
        continue;
      }

      const customProperty = this.startsWith("--");
      if (customProperty || is_hson_bare_name_start(ch)) {
        const namePos = this.position();
        let name: string;
        if (customProperty) {
          while (/^[\w\u0080-\uffff-]$/.test(this.peek())) {
            if (this.slotHere() !== undefined) this.rejectSlot("a CSS custom property name");
            this.consume();
          }
          name = this.source.slice(namePos.index, this.index);
          if (!separatedBeforeSlot || !is_css_custom_property(name) || tag.toLowerCase() === "hson-part") {
            this.fail("Expected a separate CSS custom property name on an element.", namePos, "HSON_ELEMENT_CUSTOM_PROPERTY_INVALID");
          }
        } else name = this.scanBareName("attribute or flag");
        if (!contentStarted) this.completionSlot("header", namePos.index);
        const nameEnd = this.previousPosition();
        const nameEndOffset = this.index;
        assert_authored_hson_source_name(name, namePos);

        if (contentStarted) {
          this.fail(
            `element header item "${name}" is forbidden after content begins`,
            namePos,
            "HSON_ELEMENT_HEADER_AFTER_CONTENT",
          );
        }

        const separatedAfterName = this.skipTrivia();
        if (this.slotHere() !== undefined && !separatedAfterName) this.rejectSlot("an attribute or flag name");
        separatedBeforeSlot = separatedAfterName;
        if (name.toLowerCase() === PART_DECLARATION) {
          const issue = this.authoredQuads && !this.legacyPart ? "Declare a Part with <hson:part:element …/>."
            : this.partMarkerIssue(tag, depth, name, this.peek() === "=");
          if (issue !== undefined) this.fail(issue, namePos, "HSON_PART_DECLARATION_INVALID");
        }
        if (name.startsWith("hson:") && name.toLowerCase() !== PART_DECLARATION) {
          this.fail(
            `authored Hson metadata must not use element attribute syntax`,
            namePos,
            "HSON_AUTHORED_METADATA_FORBIDDEN",
          );
        }
        if (this.peek() === "=") {
          this.collector?.pendingAttributeValue?.(name, namePos.index);
          this.editorAttribute = name;
          const item: ElementHeaderItem | undefined = this.elementSource === undefined
            ? undefined : {name, range: {start: namePos.index, end: nameEndOffset}, kind: "attribute"};
          if (item !== undefined) this.elementSource!.items.push(item);
          const potentialPart = depth === this.initialDepth && (this.authoredQuads || this.editorMode === "document");
          const presentation = !enclosingBlocked && part_attribute_presentation(tag, name, enclosingPart || declaresPart || potentialPart)
            ? enclosingPart || declaresPart || this.headerProbe || tag.toLowerCase() === "hson-part"
              ? true : openPos.index
            : false;
          const attr = this.scanAttributeValue(tag, name, namePos, item, presentation, declaresPart || potentialPart);
          if (item?.value !== undefined) {
            item.value.end = this.index;
            item.value.text = attr.value?.text;
          }
          this.editorAttribute = undefined;
          this.assertUniqueAttribute(attrDeclarations, attr, shorthandDeclarations);
          attrs.push(attr);
          observeHeader();
          separatedBeforeSlot = false;
          continue;
        }

        if (customProperty) this.fail("A CSS custom property association requires a value.", namePos, "HSON_ELEMENT_CUSTOM_PROPERTY_INVALID");
        const attr = { name, start: namePos, end: nameEnd };
        if (name === PART_DECLARATION) {
          if (this.elementSource !== undefined) this.elementSource.partDefinition = true;
          if (!declaresPart && !enclosingPart && !this.headerProbe) {
            for (const previous of attrs) {
              if (previous.value?.quoted !== true || is_css_custom_property(previous.name)
                || !part_attribute_presentation(tag, previous.name, true)) continue;
              try { this.validatePresentation(previous.value, previous.start); }
              catch (error) {
                // Late custody can invalidate an earlier operand. Keep the
                // reached attribute and discard intervening header guesses.
                const items = this.elementSource?.items;
                const at = items?.findIndex(item => item.range.start === previous.start.index) ?? -1;
                if (at >= 0) items!.length = at + 1;
                throw error;
              }
            }
          }
          declaresPart = true;
        }
        if (this.elementSource !== undefined) {
          this.elementSource.items.push({name, range: {start: namePos.index, end: nameEndOffset}, kind: "flag"});
        }
        this.collector?.recordAttribute(attr, {
          coverage: { start: namePos.index, end: nameEnd.index + 1 },
          name: { start: namePos.index, end: nameEnd.index + 1 },
        });
        this.assertUniqueAttribute(attrDeclarations, attr, shorthandDeclarations);
        attrs.push(attr);
        observeHeader();
        continue;
      }

      if (ch === "+" || ch === "-" || /\d/.test(ch)) {
        const valuePos = this.position();
        const raw = this.scanBareToken();
        if (!isPrimitiveLiteral(raw)) {
          const numericDefect = classifyNumberDefect(raw);
          this.fail(
            `invalid primitive content "${raw}"`,
            numericDefect === undefined
              ? valuePos
              : this.positionAt(valuePos.index + numericDefect.offset),
            numericDefect?.code ?? "HSON_ELEMENT_TYPED_CONTENT_FORBIDDEN",
          );
        }
        this.assertFiniteNumberLiteral(raw, valuePos);
        this.fail(
          `typed primitive content "${raw}" is forbidden in element mode`,
          valuePos,
          "HSON_ELEMENT_TYPED_CONTENT_FORBIDDEN",
        );
      }

      if (ch === `"`) {
        if (this.elementSource !== undefined) {
          this.elementSource.contentStart = this.index;
          return;
        }
        const valuePos = this.position();
        contentStarted = true;
        emitOpen();
        const value = this.scanContentString(this.governedPart && !this.blockedPartContent ? "part" : undefined);
        const token = this.emit({ ...CREATE_TEXT_TOKEN(value.raw, true, valuePos), ...(value.directValue === undefined ? {} : { directValue: value.directValue }) });
        if (this.collector !== undefined) this.recordToken(token, {
          roles: { coverage: { start: valuePos.index, end: this.index }, value: { start: valuePos.index, end: this.index } },
        });
        continue;
      }

      if (ch === "<") {
        if (this.elementSource !== undefined) {
          this.elementSource.contentStart = this.index;
          return;
        }
        const childPos = this.position();
        contentStarted = true;
        emitOpen();
        if ((this.editorMode === undefined ? this.classifyAngleCloser(childPos) : this.editorAngleCloser(childPos)) !== CLOSE_KIND.elem) {
          this.fail(
            `structural mode crossing: element <${tag}> cannot contain an object-mode value`,
            childPos,
            "HSON_STRUCTURAL_MODE_CROSSING",
          );
        }
        this.scanAngle(depth + 1);
        continue;
      }

      if (ch === "«" || ch === "[") {
        this.fail(
          `structural mode crossing: element branch <${tag}> cannot contain object/array structure (array value)`,
          this.position(),
          "HSON_STRUCTURAL_MODE_CROSSING",
        );
      }

      if (ch === "'") {
        this.fail(
          `single-quoted names are valid only in the element-name position, not as attributes or flags`,
          undefined,
          "HSON_NAME_INVALID_START",
        );
      }

      if (ch === "`") {
        this.rejectLegacyBacktick();
      }


      if (contentStarted) {
        const invalidPos = this.position();
        const raw = this.scanBareToken();
        this.fail(
          `unexpected bare token in <${tag}> content: "${raw}"`,
          invalidPos,
          "HSON_ELEMENT_HEADER_AFTER_CONTENT",
        );
      }

      this.fail(`unexpected token "${ch}" in <${tag}> element header`, undefined, "HSON_ELEMENT_ATTRIBUTE_VALUE_INVALID");
    }
  }

  private scanArray(depth: number, readItem?: () => void): void {
    const observed = this.openDataDelimiter();
    this.observeData({ kind: "array" }, this.index);
    this.editorContainers.push("array");
    this.assertNesting(depth);
    const opener = this.peek();
    const closer = opener === "«" ? "»" : "]";
    this.editorClosingDelimiters.push(closer);
    const symbol: ArraySymbol = opener === "«" ? ARR_SYMBOL.guillemet : ARR_SYMBOL.bracket;
    const openPos = this.position();
    this.consumeExpected(opener);
    this.skipTrivia();
    let quid: { value: string; start: Position; end: Position } | undefined;
    if (this.peek() === "@") {
      // An items-only consumer has no receiving array node for identity metadata.
      if (readItem !== undefined) this.fail("An item group cannot carry array identity metadata.", this.position(), "HSON_ARRAY_QUID_FORBIDDEN");
      const quidPos = this.position();
      this.consumeExpected("@");
      if (this.atEnd() || isHsonTrivia(this.peek()) || this.peek() === closer) {
        this.fail(`missing persisted QUID value after "@"`, quidPos, "HSON_ARRAY_QUID_INVALID");
      }
      const value = this.scanBareToken();
      if (!is_persisted_quid(value)) {
        this.fail(`invalid persisted QUID "${value}"`, quidPos, "HSON_ARRAY_QUID_INVALID");
      }
      quid = { value, start: quidPos, end: this.previousPosition() };
      const separated = this.skipTrivia();
      if (this.peek() !== closer && !separated) {
        this.fail(
          `required trivia is missing after persisted array QUID declaration`,
          this.position(),
          "HSON_REQUIRED_TRIVIA_MISSING",
        );
      }
    }
    const arrayOpen = this.emit(CREATE_ARR_OPEN_TOKEN(symbol, openPos, quid));
    if (this.collector !== undefined) this.recordToken(arrayOpen, {
      roles: { open: { start: openPos.index, end: openPos.index + 1 } },
      coverageStart: openPos.index,
    });

    let expectItem = true;
    let sawItem = false;
    let itemIndex = 0;
    while (true) {
      this.skipTrivia();
      if (expectItem) {
        if (readItem === undefined) this.observeValueSite("]»");
        this.editorPath.push(itemIndex);
        this.completionSlot("value");
        this.editorPath.pop();
      }
      if (expectItem && this.slotHere() !== undefined) {
        this.editorPath.push(itemIndex++);
        this.scanArrayItem(depth + 1);
        this.editorPath.pop();
        sawItem = true;
        expectItem = false;
        continue;
      }
      if (this.atEnd()) {
        this.fail(`unterminated ${opener}${closer} array`, openPos, "HSON_CONTAINER_UNTERMINATED");
      }

      if (this.peek() === closer) {
        const closePos = this.position();
        this.consumeExpected(closer);
        if (observed !== undefined) observed.close = closePos.index;
        const token = this.emit(CREATE_ARR_CLOSE_TOKEN(symbol, closePos));
        if (this.collector !== undefined) this.recordToken(token, {
          roles: { close: { start: closePos.index, end: closePos.index + 1 } },
          coverageEnd: closePos.index + 1,
        });
        this.editorContainers.pop();
        this.editorClosingDelimiters.pop();
        return;
      }

      if (this.peek() === (closer === "]" ? "»" : "]")) {
        this.fail(
          `mismatched array closer "${this.peek()}"; expected "${closer}"`,
          undefined,
          "HSON_ARRAY_CLOSER_MISMATCH",
        );
      }

      if (!expectItem) {
        if (this.peek() !== ",") {
          this.fail(
            `expected "," or "${closer}" after array item`,
            undefined,
            "HSON_ARRAY_COMMA_MISSING",
          );
        }
        this.consumeExpected(",");
        expectItem = true;
        continue;
      }

      if (this.peek() === ",") {
        this.fail(
          sawItem ? `missing array item between commas` : `unexpected comma before first array item`,
          undefined,
          sawItem ? "HSON_ARRAY_ITEM_MISSING" : "HSON_ARRAY_COMMA_EXTRA",
        );
      }

      this.editorPath.push(itemIndex++);
      if (readItem === undefined) this.scanArrayItem(depth + 1);
      else readItem();
      this.editorPath.pop();
      sawItem = true;
      expectItem = false;
    }
  }

  private scanArrayItem(depth: number): void {
    this.assertNesting(depth);
    if (this.scanConstructionSlot()) return;
    if (this.slotHere() !== undefined) { this.emitSlot("data-value"); return; }
    const ch = this.peek();

    if (ch === "<") {
      this.scanAngle(depth);
      return;
    }

    if (ch === "«" || ch === "[") {
      this.scanArray(depth);
      return;
    }

    if (ch === `"`) {
      const pos = this.position();
      const value = this.scanContentString();
      const token = this.emit({ ...CREATE_TEXT_TOKEN(value.raw, true, pos), ...(value.directValue === undefined ? {} : { directValue: value.directValue }) });
      if (this.collector !== undefined) this.recordToken(token, {
        roles: { coverage: { start: pos.index, end: this.index }, value: { start: pos.index, end: this.index } },
      });
      return;
    }

    if (ch === "'") {
      this.fail(`unsupported quote delimiter (use double quotes only)`, undefined, "HSON_QUOTE_KIND_UNSUPPORTED");
    }

    if (ch === "`") {
      this.rejectLegacyBacktick();
    }

    const pos = this.position();
    const raw = this.scanBareToken();
    this.bareValueCheckpoint(pos.index, raw);
    if (!isPrimitiveLiteral(raw)) {
      const numericDefect = classifyNumberDefect(raw);
      this.fail(
        `unexpected bare array item: "${raw}"`,
        numericDefect === undefined
          ? pos
          : this.positionAt(pos.index + numericDefect.offset),
        numericDefect?.code ?? "HSON_PRIMITIVE_TOKEN_INVALID",
      );
    }
    this.assertFiniteNumberLiteral(raw, pos);
    if (this.editorDataFact !== undefined) this.observeData({ kind: "scalar", value: JSON.parse(raw) }, pos.index);
    const token = this.emit(CREATE_TEXT_TOKEN(raw, undefined, pos));
    if (this.collector !== undefined) this.recordToken(token, {
      roles: { coverage: { start: pos.index, end: this.index }, value: { start: pos.index, end: this.index } },
    });
  }

  private inlineEventEnd(open: Position): number {
    const event = new HsonScanner(this.source, 0);
    event.index = open.index;
    event.line = open.line;
    event.col = open.col;
    event.consumeExpected("{");
    event.scanEventDeclaration(() => undefined, undefined, true);
    event.skipTrivia();
    event.consumeExpected("}");
    return event.index;
  }

  private scanAttributeValue(tag: string, name: string, start: Position, item: ElementHeaderItem | undefined,
    presentation: boolean | number, possiblePartRoot: boolean): RawAttr {
    this.consumeExpected("=");
    const gapStart = this.index;
    this.skipTrivia();
    const expected = this.readInlinePartEvent !== undefined && name.startsWith("event:") ? "event"
      : name === "style" ? "style"
      : tag.toLowerCase() === "hson-part" && is_part_data_qualifier(part_argument_name(name)?.kind) ? "data" : undefined;
    const value: ElementValueSource | undefined = item === undefined ? undefined : {start: this.index, gapStart, expected,
      empty: this.slotHere() === undefined && (this.atEnd() || this.startsWith("/>") || this.peek() === ">")};
    if (item !== undefined) item.value = value;
    const literalLimit = item === undefined ? this.source.length : this.templateSlots[this.nextSlot]?.offset ?? this.source.length;
    // Structural probes retain the grammar slot; completion needs occupied bounds.
    this.completionSlot("attribute-value", undefined, this.editorMode === "document"
      && (this.slotHere() !== undefined || !this.atEnd() && !this.startsWith("/>") && this.peek() !== ">"));
    const startsWithSlot = this.slotHere() !== undefined;
    if (tag.toLowerCase() === "hson-part" && (name === "lib:at" || name === "lib")) {
      let end = this.index;
      while (end < this.source.length && !isHsonTrivia(this.source[end]!) && !isUnsupportedWhitespace(this.source[end]!)
        && !/[<>"'`«»\[\]]/.test(this.source[end]!) && !this.source.startsWith("/>", end)) end++;
      const hole = this.templateSlots[this.nextSlot];
      if (hole !== undefined && hole.offset <= end) {
        const valueStart = this.position();
        let coordinate = "";
        const observed: number[] = [];
        while (true) {
          if (this.slotHere() !== undefined) {
            const slot = this.quotedSlot();
            observed.push(slot.slot);
            coordinate += this.editorSlot !== undefined || this.collector?.elementHeader !== undefined ? "_" : slot.value;
            continue;
          }
          if (this.atEnd() || isHsonTrivia(this.peek()) || isUnsupportedWhitespace(this.peek())
            || /[<>"'`«»\[\]]/.test(this.peek()) || this.startsWith("/>")) break;
          coordinate += this.consume();
        }
        const segments = coordinate.split("/");
        if (segments.length > (name === "lib" ? 1 : 2) || segments.some(segment => !is_hson_identifier(segment))) {
          this.fail("A substituted Part coordinate requires governed Library and Part identifiers.", valueStart, "HSON_PART_COORDINATES_INVALID");
        }
        for (const slot of observed) this.editorSlot?.(slot, "part-coordinate");
        if (value !== undefined) value.form = "selector";
        const attr: RawAttr = {name, value: {text: coordinate, quoted: false, direct: true}, start, end: this.previousPosition()};
        this.collector?.recordAttribute(attr, {coverage: {start: start.index, end: this.index},
          name: {start: start.index, end: start.index + name.length}, value: {start: valueStart.index, end: this.index}});
        return attr;
      }
    }
    if (startsWithSlot && this.editorRejectedSlot === undefined) this.rejectSlot("an unquoted attribute value; use name=\"${value}\"");
    if (!startsWithSlot && (this.atEnd() || this.startsWith("/>") || this.peek() === ">")) {
      this.fail(`missing attribute value for "${name}"`, start, "HSON_ELEMENT_ATTRIBUTE_VALUE_INVALID");
    }

    if (this.peek() === "'") {
      this.fail(
        `unsupported single-quoted attribute value (use double quotes only)`,
        undefined,
        "HSON_QUOTE_KIND_UNSUPPORTED",
      );
    }

    if (this.peek() === "`") {
      this.rejectLegacyBacktick();
    }

    if (!startsWithSlot && this.readInlinePartEvent !== undefined && name.startsWith("event:") && this.peek() === "{") {
      const open = this.position();
      let end: number, imported: true | undefined, inlineEvent: string;
      const hole = this.templateSlots[this.nextSlot];
      if (hole !== undefined && hole.offset === this.nextNonTrivia(open.index + 1)) {
        this.consumeExpected("{");
        this.skipTrivia();
        this.closeBracedTemplateValue();
        const candidate = this.substitutions[hole.substitution];
        if (typeof candidate !== "string") this.fail("Expected one authored Event declaration.", open, "HSON_EVENT_DECLARATION_INVALID");
        this.editorSlot?.(hole.substitution, "document-content");
        end = this.index;
        inlineEvent = candidate;
        imported = true;
      } else {
        if (value !== undefined && this.observeInlineEvent !== undefined) {
          value.form = "attachment";
          const eventStart = this.nextNonTrivia(open.index + 1);
          if (eventStart >= literalLimit) {
            value.attachment = {eventStart, observation: this.observeInlineEvent("")};
            this.fail("Expected an inline Event.", open);
          }
          const observation = this.observeInlineEvent(this.source.slice(eventStart, literalLimit));
          const close = observation.attachmentClose === undefined ? undefined : eventStart + observation.attachmentClose;
          value.attachment = {eventStart, close, observation};
          if (close === undefined) {
            const cutoff = literalLimit - eventStart;
            const interrupted = observation.quotedOperands.find(quote => !quote.closed && quote.end === cutoff
              && quote.embedded.some(range => range.end === cutoff));
            if (interrupted !== undefined && literalLimit < this.source.length) {
              // The editor supplies an offset-preserving masked literal. A second
              // pass can recover physical framing only, with no operand claims.
              const framed = this.observeInlineEvent(this.source.slice(eventStart));
              const quote = framed.quotedOperands.find(quote => quote.start === interrupted.start && quote.closed && quote.end > cutoff);
              if (quote !== undefined && framed.close !== undefined && framed.attachmentClose !== undefined
                && this.templateSlots.every(slot => slot.offset < literalLimit || slot.offset >= eventStart + framed.attachmentClose! + 1
                  || slot.offset < eventStart + quote.end - 1)) {
                value.attachment.recovery = { eventClose: eventStart + framed.close, close: eventStart + framed.attachmentClose,
                  quote: { start: eventStart + quote.start, end: eventStart + quote.end } };
              }
            }
          }
          const boundary = close ?? value.attachment.recovery?.close;
          if (boundary === undefined) this.fail("Expected the inline Event attachment close.", open);
          end = boundary + 1;
          if (value.attachment.recovery !== undefined) {
            while ((this.templateSlots[this.nextSlot]?.offset ?? end) < end) this.nextSlot++;
          }
        } else end = this.inlineEventEnd(open);
        const slot = this.templateSlots[this.nextSlot]?.offset;
        if (slot !== undefined && slot < end) this.fail("Inline Part Events require literal source.", open, "HSON_EVENT_DECLARATION_INVALID");
        while (this.index < end) this.consume();
        inlineEvent = this.source.slice(open.index + 1, end - 1);
      }
      this.readInlinePartEvent(name.slice("event:".length), inlineEvent, start, open, imported);
      const attr = { name, start, end: this.previousPosition(), inlineEvent };
      this.collector?.recordAttribute(attr, { coverage: { start: start.index, end },
        name: { start: start.index, end: start.index + name.length }, value: { start: open.index, end } });
      return attr;
    }

    if (!startsWithSlot && name === "style" && this.peek() === "<") {
      if (value !== undefined) value.form = "structured";
      const valueStart = this.position();
      if (value !== undefined) {
        value.delimiters = [];
        // Style is a Data object inside an authored Document header.
        value.valueSites = observe_data_value_sites(this.source.slice(valueStart.index, literalLimit), [])
          .map(site => ({...site, start: valueStart.index + site.start, end: valueStart.index + site.end}));
      }
      const boundary = this.structuralBoundary(valueStart, undefined, value?.delimiters);
      if (boundary.kind !== CLOSE_KIND.obj) {
        this.fail("Expected a HSON object for structured style.", valueStart, "HSON_ELEMENT_ATTRIBUTE_VALUE_INVALID");
      }
      const nextSlot = this.templateSlots[this.nextSlot]?.offset;
      if (nextSlot !== undefined && nextSlot < boundary.end) this.rejectSlot("a structured style attribute");
      while (this.index < boundary.end) this.consume();
      const end = this.previousPosition();
      const attr: RawAttr = { name, value: { text: this.source.slice(valueStart.index, boundary.end), quoted: false, styleObject: true }, start, end };
      this.collector?.recordAttribute(attr, {
        coverage: { start: start.index, end: boundary.end },
        name: { start: start.index, end: start.index + name.length },
        value: { start: valueStart.index, end: boundary.end },
      });
      return attr;
    }

    if (!startsWithSlot && this.peek() === "{" && (tag.toLowerCase() === "hson-part"
      ? is_part_data_qualifier(part_argument_name(name)?.kind)
      : possiblePartRoot && /^(?:data|obj|arr):/.test(name))) {
      if (value !== undefined) value.form = "structured";
      const valueStart = this.position();
      if (value !== undefined) value.delimiters = [];
      this.dataDelimiters = value?.delimiters;
      if (value !== undefined) this.dataValueSites = value.valueSites = [];
      const pair = this.openDataDelimiter();
      let template: string | undefined;
      try {
        // A reader-reached empty scaffold still has an exact brace owner.
        const inner = this.nextNonTrivia(valueStart.index + 1);
        if (pair !== undefined && inner < literalLimit && this.source[inner] === "}") pair.close = inner;
        template = this.scanBracedDataConstruction(tag.toLowerCase() === "hson-part").template;
        if (pair !== undefined) pair.close = this.index - 1;
      } finally {
        this.dataDelimiters = undefined;
        this.dataValueSites = undefined;
      }
      const attr: RawAttr = { name, value: { text: template ?? this.source.slice(valueStart.index, this.index), quoted: false }, start, end: this.previousPosition() };
      this.collector?.recordAttribute(attr, {
        coverage: { start: start.index, end: this.index },
        name: { start: start.index, end: start.index + name.length },
        value: { start: valueStart.index, end: this.index },
      });
      return attr;
    }

    const operand = classifyAttributeOperand(literalLimit === this.source.length ? this.source : this.source.slice(0, literalLimit),
      this.index, {tag, name, partExecutable: this.authoredQuads || this.readInlinePartEvent !== undefined, observation: value});
    if (value !== undefined && value.form === undefined) {
      value.form = operand.kind;
      if (operand.kind === "invalid" && operand.code === "HSON_PART_SELECTOR_INVALID") value.selectorErrorEnd = operand.end;
    }
    if (!startsWithSlot && operand.kind === "quoted") {
      const valueStart = this.position();
      const kind = tag.toLowerCase() === "hson-part" ? part_argument_name(name)?.kind : undefined;
      const quote: HsonQuotedSource | undefined = value === undefined || this.headerProbe ? undefined
        : { start: this.index, end: this.index + 1, closed: false, embedded: [] };
      if (value !== undefined) value.quote = quote;
      const { text, end, direct, literalSigils } = this.scanAttributeString(name, kind, presentation === false ? undefined : "part",
        typeof presentation === "number" ? presentation : undefined, quote);
      if (this.authoredQuads && !this.headerProbe && this.elementSource === undefined && this.editorCheckpoint === undefined
        && direct === undefined && text.includes("#{")) {
        const contentStart = valueStart.index + 1;
        const migration = (offset: number) => this.fail(PART_LOCAL_REFERENCE_MIGRATION, this.positionAt(offset),
          "HSON_PART_REFERENCE_INVALID", [{role: "value-end", pos: this.positionAt(end.index)}]);
        if (tag.toLowerCase() === "hson-part" && (name === "lib:at" || name === "lib")) {
          const decoded = decode_hson_quoted_source(this.source.slice(contentStart, end.index));
          part_placeholder_matches(decoded.value, (message, at) => {
            if (message === PART_LOCAL_REFERENCE_MIGRATION) migration(contentStart + decoded.boundaries[at]!);
          }, decoded.literalSigils, true);
        } else if (text.startsWith("#{") && !(literalSigils ?? decode_part_string_sigils(text)).has(0)
          && (is_part_iterator_attribute(name) || is_part_data_qualifier(kind) || kind === "doc")) {
          migration(contentStart);
        }
      }
      const attr = { name, value: { text, quoted: true,
        ...(direct === undefined ? {} : { direct, ...(kind === "str" ? { rawInterpolated: true as const } : {}) }),
        ...(literalSigils === undefined ? {} : { literalSigils }) }, start, end };
      if (!this.headerProbe && this.elementSource === undefined && this.collector?.elementHeader === undefined) {
        if (tag.toLowerCase() === "hson-part" && (name === "lib:at" || name === "lib")) {
          const issue = part_quoted_coordinate_issue(decode_header_value(attr.value), literalSigils ?? decode_part_string_sigils(text));
          if (issue !== undefined) this.fail(issue, valueStart, "HSON_PART_COORDINATES_INVALID",
            [{ role: "value-end", pos: this.position() }]);
        }
        if (this.authoredQuads && (kind === "num" || kind === "bool")) {
          this.fail(scalarOperandMessage(kind), valueStart, "HSON_PART_ARGUMENT_INVALID",
            [{ role: "value-end", pos: this.position() }]);
        } else if (this.authoredQuads && (is_part_data_qualifier(kind) || kind === "doc") && !(literalSigils ?? decode_part_string_sigils(text)).has(0)
          && /^[%^]\{/.test(decode_header_value(attr.value)) && whole_part_reference(decode_header_value(attr.value)) !== undefined) {
          this.fail("Write a whole typed Part reference as a bare operand.", valueStart, "HSON_PART_ARGUMENT_INVALID",
            [{ role: "value-end", pos: this.position() }]);
        }
      }
      if (presentation === true && !this.headerProbe && !is_css_custom_property(name)) this.validatePresentation(attr.value, valueStart);
      this.collector?.recordAttribute(attr, {
        coverage: { start: start.index, end: end.index + 1 },
        name: { start: start.index, end: start.index + name.length },
        value: { start: valueStart.index, end: end.index + 1 },
      });
      return attr;
    }

    const valueStart = this.position();
    const observation = this.editorStringObservation();
    let text = "";
    let end = valueStart;
    let recovered = false;

    while (this.index < operand.end || this.slotHere() !== undefined) {
      if (this.slotHere() !== undefined) {
        if (this.recoverRejectedSlots()) { recovered = true; continue; }
        this.rejectSlot("an unquoted attribute value; use name=\"${value}\"");
      }
      if (this.index >= operand.end) break;
      end = this.position();
      const character = this.consume();
      text += character;
      this.observeStringCharacter(observation, character);
    }

    if (!text && !recovered) this.fail(`missing attribute value for "${name}"`, start, "HSON_ELEMENT_ATTRIBUTE_VALUE_INVALID");

    if (this.editorMode === "document" && !recovered) {
      this.documentStringCheckpoint(valueStart.index, true, "attribute-value", observation, false);
      this.completionSlot("attribute-value", valueStart.index);
    }

    if (!recovered && operand.kind === "invalid" && !((operand.code === "HSON_PART_ARGUMENT_INVALID" || operand.code === "HSON_PART_SELECTOR_INVALID")
      && (this.elementSource !== undefined || this.collector?.elementHeader !== undefined))) {
      this.fail(`${operand.message} Attribute: "${name}".`, this.positionAt(operand.errorAt ?? valueStart.index), operand.code,
        [{ role: "value-end", pos: this.position() }]);
    }

    const scalar = !recovered && operand.kind === "scalar" ? typeof operand.value === "number" ? "number" : "boolean" : undefined;
    if (value !== undefined) {
      if (scalar !== undefined) value.scalar = scalar;
      else if (value.form === "scalar") value.form = "invalid";
    }
    const attr: RawAttr = { name, value: { text, quoted: false, ...(scalar === undefined ? {} : { scalar: true }) }, start, end };
    this.collector?.recordAttribute(attr, {
      coverage: { start: start.index, end: end.index + 1 },
      name: { start: start.index, end: start.index + name.length },
      value: { start: valueStart.index, end: end.index + 1 },
    });
    return attr;
  }

  /** Scan ordinary physical multiline content, lowering to JSON-compatible token raw. */
  private scanContentString(presentation?: Presentation): { raw: string; directValue?: string } {
    const observed = this.openDataDelimiter();
    const start = this.position();
    this.embeddedQuoteKey?.(start.index, start.index + 1);
    this.consumeExpected(`"`);
    const interpolations: number[] = [];
    const boundaries: number[] = [];
    const slotEnds: number[] = [];
    let raw = `"`;
    const observation = this.editorStringObservation();

    while (!this.atEnd() || this.slotHere() !== undefined) {
      if (this.slotHere() !== undefined) {
        const { slot, value } = this.quotedSlot();
        interpolations.push(slot);
        boundaries.push(raw.length - 1);
        // Runtime text is never source layout. Escape controls, margin spaces and sigils.
        raw += JSON.stringify(value).slice(1, -1).replace(/ /g, "\\u0020").replace(/[%^#?]/g, char => `\\u${char.charCodeAt(0).toString(16).padStart(4, "0")}`);
        slotEnds.push(raw.length - 1);
        continue;
      }
      const ch = this.peek();

      if (ch === `"`) {
        if (interpolations.length === 0) {
          this.documentStringCheckpoint(start.index + 1, true, "value", observation);
          this.quotedValueCheckpoint(start.index + 1, true);
        }
        this.consumeExpected(`"`);
        if (observed !== undefined) observed.close = this.index - 1;
        const interior = interpolations.length === 0 ? raw.slice(1) : escape_cross_slot_part_references(raw.slice(1), boundaries, slotEnds, true);
        const lowered = `"${normalize_hson_content_string(interior, boundaries)}"`;
        if (interpolations.length !== 0) {
          for (const slot of interpolations) this.editorSlot?.(slot, "quoted-string");
          this.observeData({ kind: "unknown" }, start.index);
          return { raw: lowered, directValue: JSON.parse(lowered) };
        }
        if (this.editorDataFact !== undefined) this.observeData({ kind: "scalar", value: JSON.parse(lowered) }, start.index);
        return { raw: lowered };
      }

      raw += this.scanQuotedUnit("content string", presentation, observation);

    }

    if (interpolations.length === 0) {
      this.documentStringCheckpoint(start.index + 1, false, "value", observation);
      this.quotedValueCheckpoint(start.index + 1, false);
    }
    const final = this.source[this.source.length - 1];
    const mixed = final === "'" && !raw.includes("\n");
    this.fail(mixed ? `mixed quote boundary in quoted string` : `unterminated quoted string`,
      mixed ? this.positionAt(this.source.length - 1) : start,
      mixed ? "HSON_QUOTE_BOUNDARY_MISMATCH" : "HSON_STRING_UNTERMINATED");
  }

  private quotedValueCheckpoint(start: number, complete: boolean): void {
    const cursor = this.editorCursor;
    if (this.editorMode !== "data" || cursor === undefined || cursor < start || cursor > this.index) return;
    // Without a closing quote, only an EOF cursor with an unambiguous value
    // prefix is editable. Never consume a malformed suffix or another member.
    if (!complete && (cursor !== this.index || /[\r\n<>«»]/.test(this.source.slice(start, this.index)))) return;
    this.editorCheckpoint?.({ kind: "value", path: [...this.editorPath], existing: [...this.editorExisting],
      range: { start, end: this.index }, openContainers: [...this.editorContainers],
      quoted: { complete, closingDelimiters: [...this.editorClosingDelimiters].reverse() } });
  }

  private editorStringObservation(): EditorStringObservation | undefined {
    return this.editorMode === "document" && this.editorCheckpoint !== undefined ? { value: "", boundaries: [this.index] } : undefined;
  }

  private observeStringCharacter(observation: EditorStringObservation | undefined, character: string): void {
    if (observation !== undefined) { observation.value += character; observation.boundaries.push(this.index); }
  }

  /** Observe string interiors only after the production scanner has checked escapes
   * and interpolation boundaries. A malformed suffix never becomes an edit range. */
  private documentStringCheckpoint(start: number, complete: boolean, kind: "value" | "attribute-value", observation: EditorStringObservation | undefined, quoted = true): void {
    const cursor = this.editorCursor;
    if (observation === undefined || cursor === undefined || cursor > this.index) return;
    if (quoted && kind === "attribute-value" && cursor === start - 1) {
      if (complete) this.editorCheckpoint?.({ kind, path: [...this.editorPath], existing: [], range: { start: start - 1, end: this.index + 1 },
        openContainers: [...this.editorContainers], ...(this.editorElement === undefined ? {} : { element: this.editorElement }),
        ...(this.editorAttribute === undefined ? {} : { attribute: this.editorAttribute }) });
      return;
    }
    const decodedCursor = observation.boundaries.indexOf(cursor);
    if (decodedCursor < 0) return; // An editor cursor inside an escape is not an exact decoded boundary.
    if (!complete && (cursor !== this.index || /[\r\n<>«»]/.test(this.source.slice(start, this.index)))) return;
    const parameter = part_reference_checkpoint(observation.value, decodedCursor, !quoted);
    let range = { start, end: this.index };
    let parameterComplete = false;
    let rawAttribute: RawAttr | undefined;
    if (parameter !== undefined) {
      parameterComplete = parameter.complete;
      const mappedStart = observation.boundaries[parameter.start], mappedEnd = observation.boundaries[parameter.end];
      if (mappedStart === undefined || mappedEnd === undefined) return;
      range = { start: mappedStart, end: mappedEnd };
      const name = this.editorAttribute;
      if (name !== undefined) rawAttribute = { name, value: { text: this.source.slice(start, this.index), quoted },
        start: this.positionAt(start), end: this.position() };
    } else if (kind !== "attribute-value") return;
    this.editorCheckpoint?.({ kind: parameter === undefined ? kind : "parameter", path: [...this.editorPath], existing: [], range,
      openContainers: [...this.editorContainers], ...(this.editorElement === undefined ? {} : { element: this.editorElement }),
      ...(this.editorAttribute === undefined ? {} : { attribute: this.editorAttribute }),
      ...(parameter === undefined ? {} : { parameter: { complete: parameterComplete, prefix: parameter.prefix, namespace: parameter.namespace,
        ...(parameter.optional ? { optional: true } : {}),
        ...(rawAttribute === undefined ? {} : { rawAttribute }) } }),
      ...(quoted ? { quoted: { complete, closingDelimiters: [...this.editorClosingDelimiters].reverse() } } : {}) });
  }

  /** Attribute tokens retain their inner source text rather than outer quotes. */
  private scanAttributeString(name: string, kind?: PartArgumentKind, presentation?: Presentation,
    pendingPart?: number, quote?: HsonQuotedSource, literalOnly = false): {
    text: string; end: Position; direct?: boolean; literalSigils?: ReadonlySet<number>; embedded?: readonly SourceRange[];
  } {
    const start = this.position();
    this.consumeExpected(`"`);
    const interpolations: number[] = [];
    const stringSlots: number[] = [];
    const stringSlotEnds: number[] = [];
    let text = "";
    let embedded: SourceRange[] | undefined;
    const observation = this.editorStringObservation();

    while (!this.atEnd() || this.slotHere() !== undefined) {
      if (this.slotHere() !== undefined) {
        if (literalOnly) this.rejectSlot("a predicate string literal");
        if (kind === "num" || kind === "bool") {
          this.fail(`Part :${kind} does not accept quoted template interpolation.`, this.position(), "HSON_PART_ARGUMENT_INVALID");
        }
        const { slot, value } = this.quotedSlot();
        interpolations.push(slot);
        stringSlots.push(text.length);
        const encoded = JSON.stringify(value).slice(1, -1);
        text += encoded.replace(/[%^#?]/g, ch => `\\u${ch.charCodeAt(0).toString(16).padStart(4, "0")}`);
        stringSlotEnds.push(text.length);
        continue;
      }
      const ch = this.peek();
      if (ch === `"`) {
        if (interpolations.length === 0) this.documentStringCheckpoint(start.index + 1, true, "attribute-value", observation);
        const end = this.position();
        this.consumeExpected(`"`);
        if (quote !== undefined) { quote.end = this.index; quote.closed = true; }
        if (interpolations.length !== 0) {
          for (const slot of interpolations) this.editorSlot?.(slot, "quoted-string");
          // Keep unknown interpolated values out of literal-only source facts.
          const raw = escape_cross_slot_part_references(text, stringSlots, stringSlotEnds);
          if (kind === "str") return { text: raw, end, direct: true };
          const literalSigils = decode_part_string_sigils(raw);
          return { text: JSON.parse('"' + raw + '"'), end, direct: true,
            ...(literalSigils.size === 0 ? {} : { literalSigils }) };
        }
        return { text, end, embedded };
      }

      const operand = presentation === undefined || ch !== "?" && ch !== "^" && ch !== "%"
        || presentation === "event-whole" && this.index !== start.index + 1 ? undefined
        : this.embeddedQuoteAt(this.index, presentation, this.templateSlots[this.nextSlot]?.offset ?? this.source.length);
      if (operand !== undefined && (pendingPart === undefined || this.documentHeaderAt(pendingPart, true).partDefinition)) {
        quote?.embedded.push({ start: operand.start, end: operand.end });
        if (presentation !== "part") (embedded ??= []).push({ start: operand.start, end: operand.end });
        text += this.scanEmbeddedQuote(operand, observation, quote);
      } else {
        const unit = this.scanQuotedUnit(`quoted attribute "${name}"`, undefined, observation);
        text += unit === "\n" ? "\\n" : unit === "\t" ? "\\t" : unit;
      }
      if (quote !== undefined) quote.end = this.index;

    }

    if (interpolations.length === 0) this.documentStringCheckpoint(start.index + 1, false, "attribute-value", observation);
    const final = this.source[this.source.length - 1];
    this.fail(
      final === "'"
        ? `mixed quote boundary in quoted attribute "${name}"`
        : `unterminated quoted attribute value for "${name}"`,
      final === "'" ? this.positionAt(this.source.length - 1) : start,
      final === "'" ? "HSON_QUOTE_BOUNDARY_MISMATCH" : "HSON_STRING_UNTERMINATED",
    );
  }

  private scanQuotedName(): string {
    const start = this.position();
    this.consumeExpected("'");
    let tag = "";

    while (!this.atEnd()) {
      if (this.slotHere() !== undefined) this.rejectSlot("a quoted name");
      const ch = this.peek();
      if (ch === "'") {
        this.consumeExpected("'");
        return tag;
      }

      if (ch === "\\") {
        const escapePos = this.position();
        this.consumeExpected("\\");
        if (this.atEnd() || this.peek().charCodeAt(0) < 0x20) {
          this.fail(
            `[invalid-name-escape] invalid quoted-name escape termination`,
            escapePos,
            "invalid-name-escape",
          );
        }
        const escaped = this.consume();
        if (escaped === "'") tag += "'";
        else if (escaped === "\\") tag += "\\";
        else if (escaped === "b") tag += "\b";
        else if (escaped === "f") tag += "\f";
        else if (escaped === "n") tag += "\n";
        else if (escaped === "r") tag += "\r";
        else if (escaped === "t") tag += "\t";
        else if (escaped === "u") {
          let hex = "";
          for (let offset = 0; offset < 4; offset += 1) {
            const digit = this.peek();
            if (!/^[0-9A-Fa-f]$/.test(digit)) {
              this.fail(
                `[invalid-name-escape] malformed unicode escape ${JSON.stringify(`\\u${hex}`)} in quoted Hson name`,
                escapePos,
                "invalid-name-escape",
              );
            }
            hex += this.consume();
          }
          tag += String.fromCharCode(Number.parseInt(hex, 16));
        }
        else {
          this.fail(
            `[invalid-name-escape] unsupported quoted-name escape ${JSON.stringify(`\\${escaped}`)}`,
            escapePos,
            "invalid-name-escape",
          );
        }
        continue;
      }

      if (ch.charCodeAt(0) < 0x20) {
        this.fail(
          `raw control character is forbidden in single-quoted Hson name`,
          this.position(),
          "HSON_NAME_CONTROL_UNESCAPED",
        );
      }

      tag += this.consume();
    }

    this.fail(`unterminated single-quoted Hson name`, start, "HSON_NAME_UNTERMINATED");
  }

  private scanJsonEscape(context: string): string {
    const escapePos = this.position();
    this.consumeExpected("\\");
    if (this.atEnd() || this.isNewline()) {
      this.fail(`[invalid-json-escape] invalid escape termination in ${context}`, escapePos, "invalid-json-escape");
    }

    const escaped = this.consume();
    if (`"\\/bfnrt`.includes(escaped)) return `\\${escaped}`;

    if (escaped === "u") {
      let hex = "";
      for (let offset = 0; offset < 4; offset += 1) {
        const digit = this.peek();
        if (!/^[0-9A-Fa-f]$/.test(digit)) {
          this.fail(
            `[invalid-json-escape] malformed unicode escape ${JSON.stringify(`\\u${hex}`)} in ${context}`,
            escapePos,
            "invalid-json-escape",
          );
        }
        hex += this.consume();
      }
      return `\\u${hex}`;
    }

    this.fail(
      `[invalid-json-escape] unsupported escape ${JSON.stringify(`\\${escaped}`)} in ${context}`,
      escapePos,
      "invalid-json-escape",
    );
  }

  private validatePresentation(value: NonNullable<RawAttr["value"]>, start: Position): void {
    const literal = value.literalSigils ?? decode_part_string_sigils(value.text);
    if (!/[%^?]/.test(value.text)) return;
    const decoded = value.rawInterpolated ? JSON.parse('"' + value.text + '"') as string : decode_header_value(value);
    try { part_scoped_text_references(decoded, literal); }
    catch (error) { this.fail(error instanceof Error ? error.message : "Invalid Part presentation.", start, "HSON_PART_REFERENCE_INVALID"); }
  }

  private assertUniqueAttribute(
    declarations: Map<string, Position>,
    attr: RawAttr,
    shorthand: Map<string, RawAttr>,
  ): void {
    const key = attr.name.toLowerCase();
    if (key === "id" || key === "class") {
      const previous = shorthand.get(key);
      if (previous === undefined) shorthand.set(key, attr);
      else if ((previous.shorthand || attr.shorthand) && !(key === "class" && previous.shorthand && attr.shorthand)) {
        this.fail("Conflicting " + key + " attribute shorthand.", attr.start,
          "HSON_ELEMENT_SHORTHAND_CONFLICT", [{role: "first-declaration", pos: previous.start}]);
      }
      if (attr.shorthand) return;
    }
    const first = declarations.get(attr.name);
    if (first !== undefined) {
      this.fail(
        `[duplicate-attribute] duplicate Hson attribute "${attr.name}"; first declared at ${first.line}:${first.col} (index ${first.index})`,
        attr.start,
        "HSON_ELEMENT_DUPLICATE_ATTRIBUTE",
        [{ role: "first-declaration", pos: first }],
      );
    }
    declarations.set(attr.name, attr.start);
  }

  private scanBareName(where: string): string {
    const start = this.position();
    const first = this.peek();
    if (!is_hson_bare_name_start(first)) {
      this.fail(
        `malformed ${where}: expected a bare name or single-quoted name`,
        start,
        where === "tag name" ? "HSON_ELEMENT_NAME_REQUIRED" : "HSON_NAME_INVALID_START",
      );
    }

    let out = this.consume();
    while (!this.atEnd() && is_hson_bare_name_char(this.peek())) out += this.consume();
    return out;
  }

  private scanBareToken(terminator?: "}" | ")"): string {
    const start = this.position();
    let out = "";

    while (!this.atEnd()) {
      const ch = this.peek();
      if (this.slotHere() !== undefined) break;
      if (ch === "`") this.rejectLegacyBacktick();
      if (
        isHsonTrivia(ch) || isUnsupportedWhitespace(ch) || ch === "<" || ch === ">" || ch === "/" ||
        ch === "[" || ch === "]" || ch === "«" || ch === "»" ||
        ch === "," || ch === `"` || ch === "'" || ch === "`" || ch === "=" || ch === terminator
      ) {
        break;
      }
      out += this.consume();
    }

    if (!out) this.fail(`unexpected token "${this.peek()}"`, start);
    return out;
  }

  /** Discover this angle's matching closer without changing the source cursor. */
  private classifyAngleCloser(openPos: Position): CloseKind {
    return this.structuralBoundary(openPos).kind;
  }

  private structuralBoundary(openPos: Position, opener?: undefined, observed?: ObservedDelimiter[]): { kind: CloseKind; end: number };
  private structuralBoundary(openPos: Position, opener: "<" | "[" | "«" | '"' | "'", observed?: ObservedDelimiter[]): { kind: CloseKind | "string" | "array"; end: number };
  private structuralBoundary(openPos: Position, opener?: "<" | "[" | "«" | '"' | "'", observed?: ObservedDelimiter[]) {
    // Admission classifies an angle. Framing can also enter this same walk
    // at a top-level quote or array, without decoding its contents.
    const framing = opener !== undefined;
    const stack: Array<"<" | "[" | "«"> = [];
    let quoted: '"' | "'" | undefined;
    if (opener === '"' || opener === "'") quoted = opener;
    else stack.push(opener ?? "<");
    const angles = opener === undefined || opener === "<" ? [openPos.index] : [];
    const pairs = observed === undefined ? undefined : [observed.length];
    observed?.push({open: openPos.index});
    let cursor = openPos.index + 1;
    let slotIndex = this.nextSlot;
    let quoteStart = openPos.index;
    let quoteMultiline = false;
    let expectAttributeValue = false;
    const documentAngles: Array<number | undefined> | undefined = !this.headerProbe && this.constructionSlots === undefined
      && (this.authoredQuads || this.readInlinePartEvent !== undefined || this.editorMode === "document")
      && (opener === undefined || opener === "<") ? [openPos.index] : undefined;
    let invalidReference: Readonly<{ start: number; operand: AttributeOperand & { kind: "invalid" } }> | undefined;

    while (cursor < this.source.length) {
      const ch = this.source[cursor];
      if (this.templateSlots.length !== 0) {
        while (slotIndex < this.templateSlots.length && this.templateSlots[slotIndex]!.offset <= cursor) slotIndex++;
      }
      const next = framing ? this.literalNext(cursor, slotIndex) : this.source[cursor + 1];

      if (quoted !== undefined) {
        if (quoted === '"' && (ch === "?" || ch === "^" || ch === "%")
          && documentAngles !== undefined && documentAngles.at(-1) !== undefined) {
          const limit = this.templateSlots[slotIndex]?.offset ?? this.source.length;
          const operand = this.embeddedQuoteAt(cursor, "part", limit);
          if (operand !== undefined && this.documentQuoteOwned(quoteStart, documentAngles)) {
            cursor = operand.end;
            continue;
          }
        }
        if (ch === "\\") {
          if (!framing && (next === undefined || next.charCodeAt(0) < 0x20)) {
            this.fail(
              quoted === `"`
                ? `[invalid-json-escape] invalid escape termination in quoted Hson string`
                : `[invalid-name-escape] invalid quoted-name escape termination`,
              this.positionAt(cursor),
              quoted === `"` ? "invalid-json-escape" : "invalid-name-escape",
            );
          }
          // Even an invalid escape stays inside the quote. A slot or EOF
          // ends the literal escape before it can consume a following quote.
          cursor += next === undefined ? 1 : 2;
          continue;
        }
        if (ch === "\n" || ch === "\r") quoteMultiline = true;
        // A forbidden control character does not end a quote. Framing still
        // requires its literal closing quote and the enclosing angle closer.
        if (!framing && ch.charCodeAt(0) < 0x20 && (quoted !== `"` || !isHsonTrivia(ch))) {
          this.fail(
            quoted === `"`
              ? `unescaped control character in quoted Hson string`
              : `raw control character in single-quoted Hson name`,
            this.positionAt(cursor),
            quoted === `"` ? "HSON_STRING_CONTROL_UNESCAPED" : "HSON_NAME_CONTROL_UNESCAPED",
          );
        }
        if (ch === quoted) {
          if (stack.length === 0) return { kind: "string", end: cursor + 1 };
          quoted = undefined;
          quoteStart = -1;
        }
        cursor += 1;
        continue;
      }

      if (ch === "`") {
        this.rejectLegacyBacktick(this.positionAt(cursor));
      }

      const startsAttributeQuote = expectAttributeValue;
      if (expectAttributeValue) {
        if (isHsonTrivia(ch) || framing && isUnsupportedWhitespace(ch)) {
          cursor += 1;
          continue;
        }
        if (isUnsupportedWhitespace(ch)) {
          this.fail(
            `unsupported whitespace character U+${ch.charCodeAt(0).toString(16).padStart(4, "0").toUpperCase()}`,
            this.positionAt(cursor),
            "HSON_UNSUPPORTED_WHITESPACE",
          );
        }
        if (ch === "/" && next === "/") {
          cursor += 2;
          while (cursor < this.source.length && this.source[cursor] !== "\n" && this.source[cursor] !== "\r") {
            cursor += 1;
          }
          continue;
        }
        const eventHead = this.readInlinePartEvent !== undefined && ch === "{" ? this.nextNonTrivia(cursor + 1) : -1;
        if (eventHead >= 0 && this.source.startsWith("<" + AUTHORED_EVENT_TAG, eventHead)) {
          cursor = this.inlineEventEnd(this.positionAt(cursor));
          expectAttributeValue = false;
          continue;
        }
        if (ch === "/" && (next === ">" || framing && next === "*")) {
          expectAttributeValue = false;
        } else if (ch !== `"` && ch !== "'" && ch !== "<" && ch !== ">") {
          expectAttributeValue = false;
          // The operand lookahead recognizes reference sigils, quoted keys
          // and escapes. Keep those searches within one literal segment.
          const slotOffset = framing ? this.templateSlots[slotIndex]?.offset : undefined;
          const segment = slotOffset === undefined ? this.source : this.source.slice(0, slotOffset);
          let operand = classifyAttributeOperand(segment, cursor, { framing,
            partExecutable: this.authoredQuads || this.readInlinePartEvent !== undefined });
          // A rejected bare selector can own adjacent slashes. Consult the
          // element header before giving those slashes comment custody.
          const angle = angles.at(-1);
          if (!this.headerProbe && angle !== undefined && segment.startsWith("//", operand.end) && operand.end > cursor) {
            const header = this.documentHeaderAt(angle, angle === openPos.index);
            const item = header.items.find(item => item.value?.start === cursor
              && item.value.selectorErrorEnd !== undefined && item.value.selectorErrorEnd > operand.end);
            if (item !== undefined) {
              operand = classifyAttributeOperand(segment, cursor, {tag: header.name, name: item.name});
            }
          }
          if (!framing && operand.kind === "invalid" && operand.code === "HSON_PART_REFERENCE_INVALID"
            && !this.templateSlots.some(slot => slot.offset >= cursor && slot.offset <= operand.end)) {
            invalidReference ??= { start: cursor, operand };
          }
          if (operand.end > cursor) {
            cursor = operand.end;
            continue;
          }
        } else expectAttributeValue = false;
      }

      if (ch === `"` || ch === "'") {
        quoted = ch;
        quoteMultiline = false;
        quoteStart = cursor;
        cursor += 1;
        continue;
      }

      if (ch === "/" && next === "/") {
        cursor += 2;
        while (cursor < this.source.length && this.source[cursor] !== "\n" && this.source[cursor] !== "\r") {
          cursor += 1;
        }
        continue;
      }

      if (ch === "/" && next === "*") {
        this.fail(
          `block comments are not supported in authored Hson`,
          this.positionAt(cursor),
          "HSON_BLOCK_COMMENT_UNSUPPORTED",
        );
      }

      if (!framing && isUnsupportedWhitespace(ch)) {
        this.fail(
          `unsupported whitespace character U+${ch.charCodeAt(0).toString(16).padStart(4, "0").toUpperCase()}`,
          this.positionAt(cursor),
          "HSON_UNSUPPORTED_WHITESPACE",
        );
      }

      if (!framing && ch === "/" && next !== ">" && stack.at(-1) === "<") {
        let afterSlash = cursor + 1;
        while (afterSlash < this.source.length && isHsonTrivia(this.source[afterSlash])) afterSlash += 1;
        if (this.source[afterSlash] === ">") {
          this.fail(
            `element closer must be the adjacent token "/>"`,
            this.positionAt(cursor),
            "HSON_ELEMENT_CLOSER_MALFORMED",
          );
        }
      }

      if ((this.maintainedDataSlot !== undefined || this.executableSlots !== undefined) && ch === "?" && next === "{") {
        const reference = scan_maintained_reference(this.source, cursor);
        if (reference !== undefined) {
          cursor = reference.end;
          continue;
        }
      }
      if ((this.constructionSlots !== undefined || this.executableSlots !== undefined) && (ch === "^" || ch === "%")) {
        const reference = scan_part_reference(this.source, cursor);
        if (reference !== undefined) {
          cursor = reference.end;
          continue;
        }
      }
      if (ch === "=") {
        expectAttributeValue = true;
        cursor += 1;
        continue;
      }

      if (ch === "<") {
        expectAttributeValue = false;
        if (documentAngles !== undefined) documentAngles.push(!startsAttributeQuote && stack.at(-1) === "<"
          && documentAngles.at(-1) !== undefined ? cursor : undefined);
        stack.push("<");
        angles.push(cursor);
        if (observed !== undefined) {
          pairs!.push(observed.length);
          observed.push({open: cursor});
        }
        cursor += 1;
        continue;
      }
      if (ch === "[") {
        stack.push("[");
        if (observed !== undefined) {
          pairs!.push(observed.length);
          observed.push({open: cursor});
        }
        cursor += 1;
        continue;
      }
      if (ch === "«") {
        stack.push("«");
        if (observed !== undefined) {
          pairs!.push(observed.length);
          observed.push({open: cursor});
        }
        cursor += 1;
        continue;
      }
      if (ch === "/" && next === ">" && stack.at(-1) === "<") {
        expectAttributeValue = false;
        stack.pop();
        if (pairs !== undefined) observed![pairs.pop()!]!.close = cursor;
        documentAngles?.pop();
        angles.pop();
        if (stack.length === 0) return { kind: CLOSE_KIND.elem, end: cursor + 2 };
        cursor += 2;
        continue;
      }
      if (ch === ">" && stack.at(-1) === "<") {
        expectAttributeValue = false;
        stack.pop();
        if (pairs !== undefined) observed![pairs.pop()!]!.close = cursor;
        documentAngles?.pop();
        angles.pop();
        if (stack.length === 0) return { kind: CLOSE_KIND.obj, end: cursor + 1 };
        cursor += 1;
        continue;
      }
      if (ch === "]" && stack.at(-1) === "[") {
        stack.pop();
        if (pairs !== undefined) observed![pairs.pop()!]!.close = cursor;
        if (stack.length === 0) return { kind: "array", end: cursor + 1 };
        cursor += 1;
        continue;
      }
      if (ch === "»" && stack.at(-1) === "«") {
        stack.pop();
        if (pairs !== undefined) observed![pairs.pop()!]!.close = cursor;
        if (stack.length === 0) return { kind: "array", end: cursor + 1 };
        cursor += 1;
        continue;
      }
      cursor += 1;
    }

    if (invalidReference !== undefined && this.editorMode === undefined) {
      this.fail(invalidReference.operand.message, this.positionAt(invalidReference.start), invalidReference.operand.code,
        [{ role: "value-end", pos: this.positionAt(invalidReference.operand.end) }]);
    }
    if (quoted === `"`) {
      const final = this.source[this.source.length - 1];
      this.fail(
        final === "'" && !quoteMultiline ? `mixed quote boundary in quoted string` : `unterminated quoted string`,
        final === "'" && !quoteMultiline ? this.positionAt(this.source.length - 1) : this.positionAt(quoteStart),
        final === "'" && !quoteMultiline ? "HSON_QUOTE_BOUNDARY_MISMATCH" : "HSON_STRING_UNTERMINATED",
      );
    }
    if (quoted === "'") {
      this.fail(`unterminated single-quoted Hson name`, this.positionAt(quoteStart), "HSON_NAME_UNTERMINATED");
    }
    this.fail(`unterminated angle construct`, openPos, "HSON_CONTAINER_UNTERMINATED");
  }

  /** A Part flag can follow a quoted value. Ask the header reader about
   * custody only when a raw embedded operand would change the quote walk. */
  private documentHeaderAt(start: number, root: boolean): ElementHeaderSource {
    const previous = this.elementHeaders?.get(start);
    if (previous !== undefined) return previous;
    const probe = new HsonScanner(this.source, 0, undefined, this.templateSlots, "document", this.templateSlots.map(() => ""), "document",
      undefined, undefined, undefined, undefined, this.authoredQuads);
    probe.index = start;
    probe.nextSlot = this.templateSlots.findIndex(slot => slot.offset >= start);
    if (probe.nextSlot === -1) probe.nextSlot = this.templateSlots.length;
    probe.headerProbe = true;
    probe.quoteIndexes = this.quoteIndexes ??= {};
    if (this.readInlinePartEvent !== undefined) probe.readInlinePartEvent = () => {};
    const header = probe.observeElementHeader(root, !root, undefined, this.qualifyElementProperties);
    (this.elementHeaders ??= new Map()).set(start, header);
    return header;
  }

  private documentQuoteOwned(quote: number, angles: readonly (number | undefined)[]): boolean {
    const root = angles[0], start = angles.at(-1);
    if (root === undefined || start === undefined) return false;
    const header = this.documentHeaderAt(start, start === root);
    if (header.name === undefined) return false;
    const name = header.items.find(item => item.value?.start === quote)?.name;
    const governed = this.governedPart || (start === root ? header : this.documentHeaderAt(root, true)).partDefinition === true;
    if (this.blockedPartContent || angles.slice(0, -1).some((parent, depth) =>
      parent !== undefined && part_placeholder_placement_issue([this.documentHeaderAt(parent, depth === 0).name ?? ""]) !== undefined)) return false;
    if (name !== undefined) return part_attribute_presentation(header.name, name, governed);
    return governed && header.contentStart !== undefined && quote >= header.contentStart
      && part_placeholder_placement_issue([header.name]) === undefined;
  }

  /** Only raw operands that own quote-sensitive units need outer encoding.
   * Outer-escaped writer output continues through the ordinary string escapes. */
  private embeddedQuoteAt(start: number, mode: Presentation, limit: number): EmbeddedQuote | undefined {
    const sigil = this.source[start];
    if (start + 1 >= limit || this.source[start + 1] !== "{" || sigil !== "%" && sigil !== "^" && (sigil !== "?" || mode !== "part")) return;
    const prior = this.embeddedQuotes?.get(start);
    if (prior !== undefined) return prior ?? undefined;
    const text = this.source.slice(start, limit);
    let end: number | undefined, reached = 0, failedAt: number | undefined, failure: unknown, failureOrigin = start;
    const key = (_start: number, end: number) => { reached = Math.max(reached, end); };
    if (sigil === "?") {
      const head = scan_maintained_reference_head(text, 0, undefined, key);
      if (head !== undefined && text[head.end] === "}") end = head.end + 1;
      else if (head !== undefined && text.startsWith("//", head.end)) {
        const lineEnd = this.physicalLineEnd(start + head.end, limit);
        if (lineEnd < limit) {
          const tail = this.choiceTail(lineEnd, limit);
          if (tail.end !== undefined) end = lineEnd - start + tail.end;
          if (tail.reached !== 0) reached = Math.max(reached, lineEnd - start + tail.reached);
          failure = tail.failure;
          failureOrigin = lineEnd;
        }
      } else if (head !== undefined) {
        const probe = new HsonScanner(text, 0);
        probe.probeCommentEnd = at => this.physicalLineEnd(start + at, limit) - start;
        probe.embeddedQuoteKey = key;
        try { end = probe.scanMaintainedChoice(0, undefined, head).end; }
        catch (error) {
          failure = error;
          failedAt = probe.index;
          if (reached > 0) reached = Math.max(reached, probe.index);
        }
      }
    } else if (mode !== "part" && starts_native_event_operation(text, 0)) {
      try {
        end = scan_native_event_operation(text, 0, (role, from, to) => {
          if (role === "field" || reached > 0) key(from, to);
        })?.reference.end;
      } catch (error) { failure = error; }
    } else {
      end = scan_part_reference(text, 0, false, (role, from, to) => {
        if (role === "key" || reached > 0) key(from, to);
      })?.end;
    }
    if (end === undefined && reached === 0 && failedAt !== undefined) {
      const recoveredEnd = this.malformedChoiceQuoteEnd(start + failedAt, limit);
      if (recoveredEnd !== undefined) reached = recoveredEnd - start;
    }
    let operand: EmbeddedQuote | undefined;
    if (end !== undefined && reached > 0) operand = { start, end: start + end };
    else if (end === undefined && reached > 0) {
      operand = { start, end: start + reached, failure: failure ?? new TypeError("Incomplete quoted path key."), failureOrigin };
    }
    if (operand !== undefined && mode === "part" && sigil === "?" && this.decodedChoiceBeforeQuote(start, operand.end)) {
      operand = undefined;
    }
    (this.embeddedQuotes ??= new Map()).set(start, operand ?? null);
    return operand;
  }

  /** Recover a quoted fallback after a malformed operator or scalar. The
   * explicit brace bounds the provisional island. The enclosing string
   * reader still owns the suffix and its closing quote. */
  private malformedChoiceQuoteEnd(start: number, limit: number): number | undefined {
    let at = start;
    while (at < limit && (is_hson_bare_name_char(this.source[at]!) || isHsonTrivia(this.source[at]!))) at++;
    if (this.source[at] !== '"' || at >= limit) return undefined;
    const inner = this.quotedSource(at, undefined, limit);
    if (!inner.closed) return undefined;
    let close = inner.end;
    while (close < limit && isHsonTrivia(this.source[close]!)) close++;
    if (close < limit && this.source[close] === "}") return close + 1;
    return undefined;
  }

  /** Framing leaves malformed outer escapes to strict admission. The islands
   * reached by an embedded reader still own their physical extent. */
  public quotedSource(start: number, presentation: Presentation | undefined, limit: number, delimiter = this.source[start]): HsonQuotedSource {
    const quote: HsonQuotedSource = { start, end: start + 1, closed: false, embedded: [] };
    let slot = this.templateSlots.findIndex(hole => hole.offset > start);
    if (slot === -1) slot = this.templateSlots.length;
    for (let at = start + 1; at < limit;) {
      while ((this.templateSlots[slot]?.offset ?? limit) <= at && slot < this.templateSlots.length) slot++;
      const literalEnd = Math.min(limit, this.templateSlots[slot]?.offset ?? limit);
      const ch = this.source[at];
      if (ch === delimiter) return { ...quote, end: at + 1, closed: true };
      if (ch === "\\") {
        at = Math.min(at + 2, literalEnd);
        continue;
      }
      const operand = presentation === undefined || ch !== "?" && ch !== "^" && ch !== "%"
        || presentation === "event-whole" && at !== start + 1 ? undefined : this.embeddedQuoteAt(at, presentation, literalEnd);
      if (operand !== undefined) quote.embedded.push({ start: operand.start, end: operand.end });
      at = operand?.end ?? at + 1;
    }
    quote.end = limit;
    return quote;
  }

  private scanEmbeddedQuote(operand: EmbeddedQuote, observation?: EditorStringObservation, quote?: HsonQuotedSource): string {
    if (operand.failure !== undefined && !this.headerProbe && this.elementSource === undefined) {
      const details = read_transform_error_details(operand.failure);
      const at = (operand.failureOrigin ?? operand.start) + (details?.source?.index ?? 0);
      this.fail(operand.failure instanceof Error ? operand.failure.message : "Invalid embedded operand.",
        this.positionAt(at), details?.code ?? "HSON_PART_REFERENCE_INVALID");
    }
    let text = "";
    while (this.index < operand.end) {
      const character = this.consume();
      text += character;
      this.observeStringCharacter(observation, character);
    }
    if (quote !== undefined) quote.end = this.index;
    return JSON.stringify(text).slice(1, -1);
  }

  private scanQuotedUnit(context: string, presentation: Presentation | undefined, observation?: EditorStringObservation): string {
    const ch = this.peek();
    if (ch === "\\") {
      const escape = this.scanJsonEscape(context);
      if (observation !== undefined) this.observeStringCharacter(observation, JSON.parse('"' + escape + '"'));
      return escape;
    }
    if (ch.charCodeAt(0) < 0x20 && !isHsonTrivia(ch)) {
      this.fail(`[invalid-json-string] unescaped control character in ${context}`, this.position(), "HSON_STRING_CONTROL_UNESCAPED");
    }
    if (presentation !== undefined && (ch === "?" || ch === "^" || ch === "%")) {
      const operand = this.embeddedQuoteAt(this.index, presentation, this.templateSlots[this.nextSlot]?.offset ?? this.source.length);
      if (operand !== undefined) return this.scanEmbeddedQuote(operand, observation);
    }
    const character = this.consume();
    this.observeStringCharacter(observation, character);
    return character;
  }

  private decodedChoiceBeforeQuote(start: number, limit: number): boolean {
    const indexes = this.quoteIndexes ??= {};
    indexes.escapeOffsets ??= Array.from(this.source.matchAll(/\\/g), match => match.index);
    if (this.firstOffsetAtOrAfter(indexes.escapeOffsets, start, limit) === limit) return false;
    indexes.rawDoubleQuotes ??= Array.from(this.source.matchAll(/\\[\s\S]|"/g))
      .filter(match => match[0] === '"').map(match => match.index);
    const end = this.firstOffsetAtOrAfter(indexes.rawDoubleQuotes, start, limit);
    if (this.firstOffsetAtOrAfter(indexes.escapeOffsets, start, end) === end) return false;
    const segments = indexes.decodedChoiceSegments ??= new Map();
    let segment = segments.get(end);
    if (segment === undefined || start < segment.start || start > segment.start + segment.boundaries.at(-1)!) {
      const decoded = decode_hson_quoted_source(this.source.slice(start, end));
      segment = { start, boundaries: decoded.boundaries, length: decoded.value.length, read: maintained_choice_probe(decoded.value) };
      segments.set(end, segment);
    }
    const relative = start - segment.start;
    const offset = this.offsetIndex(segment.boundaries, relative);
    if (segment.boundaries[offset] !== relative) return false;
    try { segment.read(offset, segment.length); return true; }
    catch { return false; }
  }

  private physicalLineEnd(start: number, limit: number): number {
    const indexes = this.quoteIndexes ??= {};
    const breaks = indexes.physicalBreaks ??= Array.from(this.source.matchAll(/[\r\n]/g), match => match.index);
    return this.firstOffsetAtOrAfter(breaks, start, limit);
  }

  private firstOffsetAtOrAfter(offsets: readonly number[], start: number, limit: number): number {
    return Math.min(limit, offsets[this.offsetIndex(offsets, start)] ?? limit);
  }

  private offsetIndex(offsets: readonly number[], start: number): number {
    let low = 0, high = offsets.length;
    while (low < high) {
      const mid = (low + high) >>> 1;
      if (offsets[mid]! < start) low = mid + 1;
      else high = mid;
    }
    return low;
  }

  private skipTrivia(framing = false): boolean {
    const start = this.index;
    while (true) {
      while (this.slotHere() === undefined && !this.atEnd()
        && (isHsonTrivia(this.peek()) || framing && isUnsupportedWhitespace(this.peek()))) this.consume();
      if (this.slotHere() !== undefined) return this.index !== start;
      if (isUnsupportedWhitespace(this.peek())) {
        const ch = this.peek();
        this.fail(
          `unsupported whitespace character U+${ch.charCodeAt(0).toString(16).padStart(4, "0").toUpperCase()}`,
          this.position(),
          "HSON_UNSUPPORTED_WHITESPACE",
        );
      }
      const afterSlash = framing ? this.literalNext(this.index, this.nextSlot) : this.peek(1);
      if (this.peek() !== "/") return this.index !== start;
      if (afterSlash === "*") {
        this.fail(
          `block comments are not supported in authored Hson`,
          this.position(),
          "HSON_BLOCK_COMMENT_UNSUPPORTED",
        );
      }
      if (afterSlash !== "/") return this.index !== start;

      const commentStart = this.index;
      this.consumeExpected("/");
      this.consumeExpected("/");
      if (this.probeCommentEnd !== undefined) {
        const end = this.probeCommentEnd(this.index);
        this.col += end - this.index;
        this.index = end;
      }
      while (true) {
        if (this.slotHere() !== undefined) {
          if (framing) { this.nextSlot++; continue; }
          if (this.recoverRejectedSlots()) continue;
          this.rejectSlot("a comment");
        }
        if (this.atEnd() || this.isNewline()) break;
        this.consume();
      }
      this.eventObserver?.comment(commentStart, this.index);
      if (this.atEnd() || this.editorCursor !== undefined && this.editorCursor >= commentStart && this.editorCursor <= this.index) this.editorCommentEof = true;
      if (!this.atEnd()) this.consume();
    }
  }

  private eventHeaderEnd(at: number): boolean {
    return at === this.source.length || this.source[at] === "<" || this.source[at] === ">" || this.source.startsWith("/>", at);
  }

  private eventOperandBoundary(at: number): boolean {
    return this.eventHeaderEnd(at) || authored_event_operand_ends_at(this.source, at, false);
  }

  private eventBooleanWordEnd(start: number): number | undefined {
    // The longest Boolean word has five letters. One more character rules
    // out a longer word without scanning the rest of an invalid literal.
    const word = /^[A-Za-z]+/.exec(this.source.slice(start + 1, start + 7))?.[0];
    if (word === undefined || !("true".startsWith(word) || "false".startsWith(word))) return undefined;
    const end = start + 1 + word.length;
    return this.eventOperandBoundary(end) ? end : undefined;
  }

  /** Confirm a header name and its boundary before giving it authority over an operand. */
  private eventHeaderAhead(start: number, includeUnknown = false): { end: number; next: number; qualifier?: EventArgumentQualifier; custom?: true; timing?: true; unknown?: true } | undefined {
    if (this.source[start] === "{") {
      const probe = new HsonScanner(this.source, this.initialDepth);
      probe.index = start;
      try {
        probe.scanEventAction();
        const end = probe.index;
        if (this.eventOperandBoundary(end)) return {end, next: this.nextNonTrivia(end)};
      } catch (error) {
        if (read_transform_error_details(error) === undefined) throw error;
      }
    }
    if (!is_hson_bare_name_start(this.source[start] ?? "")) return undefined;
    let end = start + 1;
    while (is_hson_bare_name_char(this.source[end] ?? "")) end++;
    const raw = this.source.slice(start, end);
    const next = this.nextNonTrivia(end);
    if (this.source[next] === "=") {
      if (raw === "on") return { end, next, custom: true };
      if (raw === "when") return { end, next };
      if (raw === "throttle" || raw === "debounce") return { end, next, timing: true };
      const { argument, qualifier } = event_argument_header(raw);
      return argument !== undefined && qualifier !== undefined ? { end, next, qualifier }
        : includeUnknown ? { end, next, unknown: true } : undefined;
    }
    if (!this.eventOperandBoundary(end)) return undefined;
    if (AUTHORED_EVENT_FLAGS.has(raw) || this.standardEventSelector?.(raw) !== undefined) return { end, next };
    return includeUnknown ? { end, next, unknown: true } : undefined;
  }

  private confirmEventBooleanBoundary(wordEnd: number, possibleQuote: number | undefined, newline: number | undefined): boolean {
    // A silent cursor uses the same operand readers. Stop at the first damaged
    // operand: a subsequent Boolean gets its own decision there, so successive
    // probes traverse disjoint header items apart from that boundary operand.
    let operandOwnsQuote = false;
    const observeQuote = possibleQuote === undefined ? undefined : (at: number) => {
      if (at === possibleQuote) operandOwnsQuote = true;
    };
    const probe = new HsonScanner(this.source, this.initialDepth, observeQuote === undefined ? undefined : {
      recordAttribute() {},
      recordToken(token, { roles }) {
        if (token.kind === "TEXT" && roles.value !== undefined) observeQuote(roles.value.start);
      },
    });
    let ownsQuote = possibleQuote === undefined;
    const suffixTrivia = (from: number, end = this.nextNonTrivia(from)): number => {
      // Only actual comment trivia can skip a quote. On a later physical
      // line it can own an interior quote that cannot close an operand.
      if (!ownsQuote && newline !== undefined && possibleQuote !== undefined && possibleQuote > newline
        && from <= possibleQuote && possibleQuote < end && !this.eventOperandBoundary(possibleQuote + 1)) ownsQuote = true;
      return end;
    };
    let next = suffixTrivia(wordEnd);
    let establishedItem = false;
    while (!this.eventHeaderEnd(next)) {
      // Trivia and skipped malformed items cannot claim the original close.
      if (!ownsQuote && possibleQuote !== undefined && next > possibleQuote) return false;
      const header = this.eventHeaderAhead(next, true);
      if (header === undefined) {
        if (!ownsQuote || this.source[next] !== "{") return false;
        // A bounded application is an independent suffix item. Use the same
        // positional application reader rather than inferring its argument end.
        probe.index = next;
        try { probe.scanEventAction(); }
        catch { return establishedItem; }
        establishedItem = true;
        next = suffixTrivia(probe.index);
        continue;
      }
      if (header.unknown) {
        if (!establishedItem || ownsQuote) return establishedItem && ownsQuote;
        // An outward header with an unknown qualifier can independently own a complete quoted operand.
        // Its malformed qualifier still belongs to the later item.
        const name = this.source.slice(next, header.end);
        if (!name.startsWith(":") || event_argument_header(name).argument === undefined
          || this.source[header.next] !== "=" || possibleQuote !== this.nextNonTrivia(header.next + 1)) return false;
        const end = probe.eventRecoveryOperandEnd(possibleQuote);
        return end !== undefined && this.eventOperandBoundary(end);
      }
      if (header.qualifier === undefined && !header.custom && !header.timing) {
        if (newline !== undefined && next > newline) establishedItem = true;
        next = suffixTrivia(header.end, header.next);
      } else {
        const afterAssignment = header.next + 1;
        const start = suffixTrivia(afterAssignment);
        if (this.eventHeaderEnd(start) || start > afterAssignment && this.eventHeaderAhead(start) !== undefined) {
          next = start;
          continue;
        }
        operandOwnsQuote = false;
        const end = header.custom && this.source[start] !== '"' ? undefined : probe.eventRecoveryOperandEnd(start,
          ownsQuote ? undefined : observeQuote, header.qualifier, header.timing);
        if (end === undefined || !this.eventOperandBoundary(end)) {
          // An independently bounded header item preserves the prefix when a
          // later argument has its own error. A line break can also separate
          // two incomplete Boolean words followed only by trivia.
          if (establishedItem && (ownsQuote || operandOwnsQuote && possibleQuote !== undefined
            && !this.eventOperandBoundary(possibleQuote + 1))) return true;
          if (newline === undefined || next <= newline || this.source[start] !== '"'
            || !ownsQuote && start !== possibleQuote) return false;
          if (header.qualifier !== "bool") return false;
          const nextWordEnd = probe.eventBooleanWordEnd(start);
          if (nextWordEnd === undefined) return false;
          const nextHeader = this.nextNonTrivia(nextWordEnd);
          return /[\r\n]/.test(this.source.slice(nextWordEnd, nextHeader))
            && (this.eventHeaderEnd(nextHeader) || this.eventHeaderAhead(nextHeader) !== undefined);
        }
        ownsQuote ||= operandOwnsQuote;
        establishedItem = true;
        next = suffixTrivia(end);
      }
    }
    if (!ownsQuote) return false;
    if (next === this.source.length) return true;
    // A declaration closer alone could be text inside the original quote.
    if (this.source[next] === ">") next = this.nextNonTrivia(next + 1);
    return next === this.source.length;
  }

  private eventRecoveryOperandEnd(start: number, observeQuote?: (at: number) => void, qualifier?: EventArgumentQualifier, timing = false): number | undefined {
    this.index = start;
    try {
      if (timing && !this.startsWith('"')) {
        const operand = classifyAttributeOperand(this.source, start, { eventHeader: true, scalar: "num" });
        return isEventTimingOperand(this.source, start, operand) ? operand.end : undefined;
      }
      if (this.peek() === '"') {
        this.scanAttributeString("Event argument", undefined,
          qualifier === "str" ? "event" : qualifier === undefined ? undefined : "event-whole");
        observeQuote?.(start);
        return this.index;
      }
      if (this.peek() === "{") {
        this.consumeExpected("{");
        this.skipTrivia();
        if (this.peek() !== "}") this.scanObjectMemberValue(1, "operand", "}");
        this.skipTrivia();
        this.consumeExpected("}");
        this.tokens.length = 0;
        return this.index;
      }
      if (starts_native_event_operation(this.source, this.index)) return scan_native_event_operation(this.source, start,
        observeQuote === undefined ? undefined : (segment, at) => { if (segment === "field") observeQuote(at); })?.reference.end;
      const operand = classifyAttributeOperand(this.source, start, { eventHeader: true,
        scalar: qualifier === "num" || qualifier === "bool" ? qualifier : undefined });
      if (observeQuote !== undefined && operand.kind !== "scalar") scan_part_reference(this.source, start, false,
        (segment, at) => { if (segment === "key" && this.source[at] === '"') observeQuote(at); });
      return operand.kind === "reference" || operand.kind === "scalar" ? operand.end : undefined;
    } catch (error) {
      if (observeQuote !== undefined) {
        const details = read_transform_error_details(error);
        if (details?.code === "HSON_STRING_UNTERMINATED" && details.source !== undefined) observeQuote(details.source.index);
      }
      return undefined;
    }
  }

  private nextNonTriviaIs(expected: string, start = this.index): boolean {
    const next = this.nextNonTrivia(start);
    return next < this.source.length && this.source.startsWith(expected, next);
  }

  private nextNonTrivia(start: number): number {
    return hson_next_non_trivia(this.source, start);
  }

  private assertNesting(depth: number): void {
    if (depth >= HSON_MAX_NESTING) {
      this.fail(`Hson nesting depth must be less than ${HSON_MAX_NESTING}`, undefined, "HSON_NESTING_LIMIT");
    }
  }

  private assertFiniteNumberLiteral(raw: string, pos: Position): void {
    if (HSON_NUMBER_LITERAL.test(raw) && !Number.isFinite(Number(raw))) {
      this.fail(`Hson number must be finite: "${raw}"`, pos, "HSON_NUMBER_NONFINITE");
    }
  }

  private position(): Position {
    return { line: this.line, col: this.col, index: this.index };
  }

  private positionAt(index: number): Position {
    let line = 1;
    let col = 1;
    let cursor = 0;
    while (cursor < index) {
      const ch = this.source[cursor];
      if (ch === "\r") {
        if (this.source[cursor + 1] === "\n") cursor += 1;
        line += 1;
        col = 1;
      } else if (ch === "\n") {
        line += 1;
        col = 1;
      } else {
        col += 1;
      }
      cursor += 1;
    }
    return { line, col, index };
  }

  private previousPosition(): Position {
    const index = Math.max(0, this.index - 1);
    return { line: this.line, col: Math.max(1, this.col - 1), index };
  }

  private peek(offset = 0): string {
    return this.source[this.index + offset] ?? "";
  }

  /** Lookahead within the current literal segment. */
  private literalNext(index: number, nextSlot: number): string | undefined {
    const next = index + 1;
    return this.templateSlots[nextSlot]?.offset === next ? undefined : this.source[next];
  }

  private startsWith(text: string): boolean {
    return this.source.startsWith(text, this.index);
  }

  private atEnd(): boolean {
    return this.index >= this.source.length;
  }

  private isNewline(): boolean {
    const ch = this.peek();
    return ch === "\n" || ch === "\r";
  }

  /** Consume one logical source character; CRLF advances one line but two indices. */
  private consume(): string {
    // Literal lexemes (including names, escapes and comments) cannot cross a
    // substitution. Only emitSlot/quotedSlot may consume a semantic boundary.
    if (this.slotHere() !== undefined) this.rejectSlot("a lexical token");
    if (this.atEnd()) this.fail(`unexpected end of input`);
    const ch = this.source[this.index];

    if (ch === "\r") {
      if (this.source[this.index + 1] === "\n"
        && this.templateSlots[this.nextSlot]?.offset !== this.index + 1) this.index += 2;
      else this.index += 1;
      this.line += 1;
      this.col = 1;
      return "\n";
    }

    this.index += 1;
    if (ch === "\n") {
      this.line += 1;
      this.col = 1;
      return "\n";
    }

    this.col += 1;
    return ch;
  }

  private consumeExpected(expected: string): void {
    if (this.peek() !== expected) {
      this.fail(`expected "${expected}", got "${this.peek() || "eof"}"`);
    }
    this.consume();
  }

  private rejectLegacyBacktick(pos = this.position()): never {
    this.fail(
      `legacy backtick-delimited Hson names are invalid; use a single-quoted name`,
      pos,
      "HSON_NAME_LEGACY_BACKTICK",
    );
  }

  public fail(
    message: string,
    pos = this.position(),
    code = "HSON_TOKENIZATION_ERROR",
    related?: readonly { role: string; pos: Position }[],
  ): never {
    _throw_transform_err(
      `${message} at ${pos.line}:${pos.col} (index ${pos.index})`,
      "tokenize-hson",
      undefined,
      undefined,
      {
        code,
        stage: "tokenization",
        source: { index: pos.index, line: pos.line, column: pos.col },
        ...(related === undefined ? {} : {
          related: related.map((item) => ({
            role: item.role,
            source: { index: item.pos.index, line: item.pos.line, column: item.pos.col },
          })),
        }),
      },
    );
  }
}

function isPrimitiveLiteral(raw: string): boolean {
  return raw === "true" || raw === "false" || raw === "null" || HSON_NUMBER_LITERAL.test(raw);
}

type NumberDefect = Readonly<{
  code: string;
  offset: number;
}>;

function numberDefect(code: string, offset = 0): NumberDefect {
  return { code, offset };
}

function classifyNumberDefect(raw: string): NumberDefect | undefined {
  if (/^\+\d+(?:\.\d+)?(?:[eE][+-]?\d+)?$/.test(raw)) {
    return numberDefect("HSON_NUMBER_LEADING_PLUS");
  }
  if (/^-?0\d+(?:\.\d+)?(?:[eE][+-]?\d+)?$/.test(raw)) {
    return numberDefect("HSON_NUMBER_LEADING_ZERO", raw.startsWith("-") ? 2 : 1);
  }
  if (raw === "NaN" || raw === "Infinity" || raw === "+Infinity" || raw === "-Infinity") {
    return numberDefect("HSON_NUMBER_UNSUPPORTED_SPELLING");
  }
  if (/^[+-]?(?:0[xX][0-9A-Fa-f]+|\d[\d_]*_\d[\d_]*)$/.test(raw)) {
    return numberDefect("HSON_NUMBER_UNSUPPORTED_SPELLING");
  }
  if (/^[+-]?(?:\.\d+|\d+\.)$/.test(raw)) {
    return numberDefect("HSON_NUMBER_INCOMPLETE_FRACTION");
  }
  if (/^[+-]?\d+(?:\.\d+)?[eE][+-]?$/.test(raw)) {
    return numberDefect("HSON_NUMBER_INCOMPLETE_EXPONENT");
  }
  if (/^(?:[+-]{2,}|[+-]?\d+(?:\.\d+)?[+-]\d+)/.test(raw)) {
    return numberDefect("HSON_NUMBER_INVALID_SIGN");
  }
  if (/^[+-]?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?[^\d]/.test(raw)) {
    return numberDefect("HSON_NUMBER_TRAILING_JUNK");
  }
  if (/^[+-.\d]/.test(raw)) return numberDefect("HSON_NUMBER_UNSUPPORTED_SPELLING");
  return undefined;
}
