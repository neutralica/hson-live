import type { HsonSourceLexicalCollector } from "../../../internal/hson-source-provenance/hson-source-provenance.js";
import { qualify_element_custom_properties } from "../utils/hson-utils/split-attrs-meta.js";
import { HsonScanner, observe_authored_event, tokenize_hson as scan_hson, hson_grammar_checkpoint as scan_checkpoint,
  type HsonInterpolationRole, type HsonEditorMode, type HsonTemplateSlot } from "./hson-scanner.js";
import { PART_DECLARATION_PREFIX } from "../../../internal/part-placeholder.js";
import { is_hson_bare_name_start } from "../../../core/hson-name.js";
import type { Position, Tokens } from "../token.types.js";

// Document and editor entry points qualify CSS at the scanner's header boundary.
// Shared Data, Event and application readers use the scanner directly.
export * from "./hson-scanner.js";

export function tokenize_hson(
  source: string, depth = 0, collector?: HsonSourceLexicalCollector,
  slots: readonly HsonTemplateSlot[] = [], mode?: "canonical" | "document" | "data",
  substitutions: readonly unknown[] = [], editorMode?: HsonEditorMode,
) {
  return scan_hson(source, depth, collector, slots, mode, substitutions, editorMode, qualify_element_custom_properties, partElementName);
}

export function hson_grammar_checkpoint(source: string, cursor: number, mode: HsonEditorMode, slots: readonly HsonTemplateSlot[] = []) {
  return scan_checkpoint(source, cursor, mode, slots, qualify_element_custom_properties, partElementName);
}

const partElementName: NonNullable<HsonScanner["partElementName"]> = (scanner, tag, depth, at) => {
  if (!tag.startsWith(PART_DECLARATION_PREFIX)) return undefined;
  const suffix = tag.slice(PART_DECLARATION_PREFIX.length);
  const cursor = scanner.lexicalCursor();
  const quoted = suffix === "" && cursor.peek() === "'";
  const name = quoted ? cursor.quotedName() : suffix;
  if (depth !== scanner.initialDepth || name.toLowerCase() === "hson-part"
    || (quoted ? name.length === 0 : !is_hson_bare_name_start(name[0] ?? ""))) {
    scanner.fail("Expected one native element name on the Part definition root.", at, "HSON_PART_DECLARATION_INVALID");
  }
  return name;
};

/** Observe roles only on original source and complete slots; recover in place. */
export function hson_interpolation_roles(source: string, mode: HsonEditorMode, slots: readonly HsonTemplateSlot[],
): readonly (HsonInterpolationRole | undefined)[] {
  const roles: (HsonInterpolationRole | undefined)[] = Array(slots.length).fill(undefined);
  if (mode === "schema" || source.length > 128_000) return roles;
  const substitutions = slots.map(() => "");
  const scanner = new HsonScanner(source, 0, undefined, slots, mode, substitutions, mode, undefined, undefined,
    (index, role) => { roles[index] = role; }, index => { roles[index] = undefined; }, mode === "document");
  if (mode === "document") {
    scanner.partElementName = partElementName;
    scanner.readInlinePartEvent = () => {};
    scanner.readPartEventHole = part_event_hole_reader(scanner, slots, substitutions);
    scanner.readPartStyle = part_style_reader(scanner, source);
  }
  // Callbacks retain observed evidence even when scanning stops. Unreached slots
  // stay unknown: truncating source or slots could change their grammar.
  try { scanner.scan(undefined, qualify_element_custom_properties); } catch { /* A later syntax error does not erase earlier proven roles. */ }
  return roles;
}

/** Editor-only framing. A closed element may still fail its own parse. */
export function completed_hson_element_ranges(source: string, slots: readonly HsonTemplateSlot[], completePart = false) {
  const ranges: { start: number; end: number }[] = [];
  const scanner = new HsonScanner(source, 0, undefined, slots, "document", slots.map(() => ""));
  scanner.partElementName = partElementName;
  if (completePart) {
    scanner.readInlinePartEvent = () => {};
    scanner.readPartStyle = part_style_reader(scanner, source);
  }
  try {
    scanner.scan((start, end) => ranges.push({ start, end }), qualify_element_custom_properties);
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
  inlineStyle?: InlinePartStyle, legacyPart = false,
): Tokens[] {
  const scanner = new HsonScanner(hson, 0, collector, template?.slots, template === undefined ? undefined : "document",
    template?.substitutions, template === undefined ? undefined : "document", undefined, undefined, undefined, undefined, true);
  scanner.partElementName = partElementName;
  scanner.readInlinePartEvent = inlineEvent;
  if (template !== undefined) scanner.readPartEventHole = part_event_hole_reader(scanner, template.slots, template.substitutions);
  scanner.readPartStyle = part_style_reader(scanner, hson, inlineStyle);
  scanner.legacyPart = legacyPart;
  return scanner.scan(undefined, qualify_element_custom_properties);
}

/** Only authored Document readers install this context. */
function part_style_reader(scanner: HsonScanner, hson: string, inlineStyle?: InlinePartStyle) {
  return (tag: string, depth: number, governed: boolean) => {
    if (tag !== "hson:style") return false;
    const cursor = scanner.lexicalCursor();
    if (hson[scanner.nextNonTrivia(cursor.offset())] !== "{") return false;
    if (!governed || depth !== 1) {
      return scanner.fail("hson:style requires a direct Part stylesheet position.", cursor.position(), "HSON_PART_STYLE_PLACEMENT");
    }
    cursor.skipTrivia();
    const start = cursor.position();
    const data = scanner.scanBracedDataConstruction(true);
    if (data.slots.length !== 0) scanner.fail("Part styles require literal HsonData.", start, "HSON_PART_STYLE_DATA_REQUIRED");
    const source = data.template ?? hson.slice(start.index, cursor.offset());
    cursor.skipTrivia();
    cursor.consume("/");
    cursor.consume(">");
    inlineStyle?.(source.slice(1, -1), start);
    return true;
  };
}

function part_event_hole_reader(scanner: HsonScanner, slots: readonly HsonTemplateSlot[], substitutions: readonly unknown[]) {
  return (open: Position) => {
    const hole = slots[scanner.nextSlot];
    if (hole === undefined || hole.offset !== scanner.nextNonTrivia(open.index + 1)) return undefined;
    const cursor = scanner.lexicalCursor();
    cursor.consume("{");
    cursor.skipTrivia();
    scanner.closeBracedTemplateValue();
    const candidate = substitutions[hole.substitution];
    if (typeof candidate !== "string") return scanner.fail("Expected one authored Event declaration.", open, "HSON_EVENT_DECLARATION_INVALID");
    scanner.editorSlot?.(hole.substitution, "event-declaration");
    return candidate;
  };
}

/** Enter the same element header as admission, stopping at its first content or close. @internal */
export function observe_element_header(source: string, slots: readonly HsonTemplateSlot[] = [], root = true, governed = false) {
  const scanner = new HsonScanner(source, 0, undefined, slots, "document", slots.map(() => ""),
    undefined, undefined, undefined, undefined, undefined, true);
  scanner.partElementName = partElementName;
  scanner.readInlinePartEvent = () => {};
  scanner.readPartEventHole = part_event_hole_reader(scanner, slots, slots.map(() => ""));
  scanner.readPartStyle = part_style_reader(scanner, source);
  return scanner.observeElementHeader(root, governed, source => observe_authored_event(source, undefined, undefined, true, true), qualify_element_custom_properties);
}
