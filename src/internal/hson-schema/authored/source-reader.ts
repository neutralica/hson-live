import { hson_lexical_cursor, type DataValueSite } from "../../../api/transform/parsers/hson-scanner.js";
import { HSON_MAX_NESTING } from "../../../core/constants.js";
import { read_transform_error_details } from "../../../core/errors.js";
import { canonical_hson_data_from_node, parse_canonical_hson_data_source } from "../../../core/hson-data-canonical-codec.js";
import { hson_identifier_end, is_hson_bare_name_char, is_hson_bare_name_start, is_hson_identifier } from "../../../core/hson-name.js";
import { scan_part_reference } from "../../part-placeholder.js";
import { host_source_position_at, source_point_range_at } from "../../embedded-hson/embedded-hson-source.js";
import { HsonSourceProvenanceBuilder, type HsonSourceRange } from "../../hson-source-provenance/hson-source-provenance.js";
import { detach_hson_root_value } from "../../../api/transform/utils/node-utils/detach-hson-root-value.js";
import { is_schema_numeric_constraint } from "./lower-definition.js";
import { schema_data_definition_source, type HsonSchemaDefinitionSource } from "../definition-source.js";
import {
  application_name, expression_group, header, member_map, operation, value,
  type DataOperand, type SchemaBody, type SchemaHeader, type SchemaOccurrence, type SchemaOrigin,
} from "./structure.js";

export class SchemaSourceError extends Error {
  constructor(
    source: string, readonly range: HsonSourceRange, readonly code: string, message: string,
    readonly origin?: SchemaOrigin, cause?: unknown, readonly accuracy: "exact" | "anchor" = "exact",
  ) {
    const at = host_source_position_at(source, range.start)!;
    super(`${at.line}:${at.column} ${message}`, { cause });
    this.name = "SchemaSourceError";
  }
}

export type ReadSchemaSource = Readonly<{
  root: SchemaOccurrence;
  references: readonly { name: string; range: HsonSourceRange }[];
  rangeOf(origin: SchemaOrigin): HsonSourceRange | undefined;
  quotedNameAt(offset: number): boolean;
  nameRangeOf(occurrence: SchemaOccurrence | SchemaHeader): HsonSourceRange | undefined;
  operandRangeOf(header: SchemaHeader): HsonSourceRange | undefined;
  referenceRangeOf(operand: DataOperand): HsonSourceRange | undefined;
  dataSourceOf(operand: DataOperand): HsonSchemaDefinitionSource | undefined;
}>;

export const SCHEMA_IMPORT_SLOT = "\0";

export type SchemaAuthoringRole = "head" | "operation" | "member" | "definition" | "definitionQualifier" | "reference" | "modifier" | "constraint" | "operand" | "bodyOperand" | "terminator" | "quote" | "colon" | "assignment";
export type SchemaSourceObserver = Readonly<{
  arraySite?(site: DataValueSite): void;
  definition?(name: string, range: HsonSourceRange): void;
  span(role: SchemaAuthoringRole, range: HsonSourceRange): void;
  frame?(role: "declaration" | "declarations" | "object" | "reference" | "group", open: number, close?: number): void;
  complete?(site: "operation" | "header" | "reference" | "terminator" | "clause", range: HsonSourceRange, owner?: string, used?: readonly string[]): void;
}>;

/** Read one occurrence tree. Production supplies the root operation selected by Declarative. */
export function read_schema_source(source: string, rootOperation?: "data" | "document", observe?: SchemaSourceObserver,
  importOffsets?: ReadonlySet<number>,
): ReadSchemaSource {
  if (typeof source !== "string") throw new TypeError("Expected authored Schema source text.");
  const cursor = hson_lexical_cursor(source);
  const ranges = new WeakMap<SchemaOrigin, HsonSourceRange>();
  const names = new WeakMap<SchemaOccurrence | SchemaHeader, HsonSourceRange>();
  const operands = new WeakMap<SchemaHeader, HsonSourceRange>();
  const references: { name: string; range: HsonSourceRange }[] = [];
  const remainingImports = new Set(importOffsets);
  const referenceRanges = new WeakMap<DataOperand, HsonSourceRange>();
  const dataSources = new WeakMap<DataOperand, HsonSchemaDefinitionSource>();

  function located<T extends SchemaOrigin>(record: T, start: number, end = cursor.offset()): T {
    ranges.set(record, Object.freeze({ start, end }));
    return record;
  }

  function invalid(message: string, at = cursor.offset(), accuracy: "exact" | "anchor" = "exact"): never {
    throw new SchemaSourceError(source, source_point_range_at(source, at)!, "SCHEMA_SOURCE_SYNTAX", message, undefined, undefined, accuracy);
  }

  function arraySite(start: number, occupied: boolean, arrayOnly?: true) {
    const end = cursor.offset();
    let boundary = end;
    while (boundary > start && /[ \t\r\n]/.test(source[boundary - 1]!)) boundary--;
    observe?.arraySite?.({start: boundary, end, occupied, arrayOnly});
  }

  function dataValue(observeNested?: (site: DataValueSite) => void) {
    const start = cursor.offset();
    const text = cursor.dataSource(observeNested);
    try {
      const builder = new HsonSourceProvenanceBuilder();
      const root = detach_hson_root_value(parse_canonical_hson_data_source(text, builder));
      const operand = located(value(canonical_hson_data_from_node(root)), start);
      dataSources.set(operand, schema_data_definition_source(root, builder.finalize(root, text.length)));
      return operand;
    } catch (cause) {
      const details = read_transform_error_details(cause);
      if (details?.source) {
        const range = source_point_range_at(source, start + details.source.index)!;
        // The original Transform message can contain positions relative to the operand slice.
        throw new SchemaSourceError(source, range, details.code, `Invalid HSON Data operand (${details.code}).`, undefined, cause);
      }
      throw new SchemaSourceError(source, { start, end: cursor.offset() }, details?.code ?? "SCHEMA_DATA_OPERAND",
        cause instanceof Error ? cause.message : String(cause), undefined, cause);
    }
  }

  function atWord(word: string): boolean {
    const at = cursor.offset();
    return source.startsWith(word, at) && !is_hson_bare_name_char(source.charAt(at + word.length));
  }

  function lexicalReference(composition?: "join" | "refinement"): SchemaOccurrence {
    const start = cursor.offset();
    cursor.consume("^");
    const brace = cursor.offset();
    const braced = cursor.peek() === "{";
    if (braced) {
      cursor.consume("{");
      observe?.frame?.("reference", brace);
    }
    const nameStart = cursor.offset();
    const nameEnd = hson_identifier_end(source, nameStart);
    const range = { start: nameStart, end: nameEnd };
    const name = source.slice(nameStart, nameEnd);
    const ch = source.charAt(nameEnd);
    // The reader can see a partial name before it has a physical close.
    if (ch === "}" || ch === "" || ch === ">" || /[ \t\r\n,\]»]/.test(ch)) observe?.complete?.("reference", range, composition);
    if (nameStart < nameEnd) observe?.span("reference", range);
    if (!is_hson_identifier(name)) invalid("Expected one governed Schema reference name.", nameStart);
    while (cursor.offset() < nameEnd) cursor.consume(source.charAt(cursor.offset()));
    if (braced) {
      if (cursor.peek() !== "}") invalid("Expected } after one Schema reference name.");
      observe?.frame?.("reference", brace, cursor.offset());
      cursor.consume("}");
    }
    const parsed = scan_part_reference(source, start);
    if (parsed === undefined || parsed.end !== cursor.offset() || parsed.namespace !== "local" || parsed.path.length || parsed.optional) {
      invalid("Expected one governed Schema reference name.", nameStart);
    }
    const operand = located(value(name), start);
    referenceRanges.set(operand, range);
    references.push({ name, range });
    return located(operation("$reference", operand), start);
  }

  // These ranges come from the corresponding reader after it consumes the
  // closing quote. Keep its payload distinct from either boundary.
  function quotedSpan(role: "member" | "operand" | "bodyOperand", start: number, end: number): void {
    observe?.span("quote", {start, end: start + 1});
    if (start + 1 < end - 1) observe?.span(role, {start: start + 1, end: end - 1});
    observe?.span("quote", {start: end - 1, end});
  }

  function scalar(): SchemaOccurrence {
    const start = cursor.offset();
    const operand = dataValue();
    if (operand.value !== null && typeof operand.value === "object") invalid("Expected a scalar Schema literal.", start);
    if (source[start] === '"') quotedSpan("bodyOperand", start, cursor.offset());
    else observe?.span("bodyOperand", { start, end: cursor.offset() });
    return located(operation("$literal", operand), start);
  }

  function schemaExpression(depth: number, composition?: "join"): SchemaOccurrence {
    const ch = cursor.peek();
    if (ch === "<") return declaration(depth);
    if (ch === "^") return lexicalReference(composition);
    if (ch === '"' || ch === "-" || /^[0-9]$/.test(ch) || atWord("null") || atWord("false") || atWord("true")) return scalar();
    return invalid("Expected a Schema operation, implied object, scalar or lexical reference.");
  }

  function objectContents(start: number, depth: number, entries: SchemaOccurrence[] = [], inline = false): SchemaOccurrence {
    cursor.skipTrivia();
    while (cursor.peek() !== ">") {
      const memberStart = cursor.offset();
      if (!cursor.peek()) invalid("Missing > for the implied object.", start, "anchor");
      if (atWord("any")) {
        cursor.bareName();
        const headEnd = cursor.offset();
        observe?.span("modifier", { start: memberStart, end: headEnd });
        if (!cursor.skipTrivia()) invalid("Expected an expression after the wildcard.");
        const child = schemaExpression(depth + 1);
        const member = located(operation("any", child), memberStart);
        names.set(member, { start: memberStart, end: headEnd });
        entries.push(member);
      } else {
        if (cursor.peek() !== "'") invalid("Expected a single-quoted member name, bare any, or >.");
        const name = cursor.quotedName();
        const headEnd = cursor.offset();
        quotedSpan("member", memberStart, headEnd);
        const { headers, body, end } = contents(name, depth + 1, "member");
        const member = located(application_name(name, body, headers), memberStart, end);
        names.set(member, { start: memberStart, end: headEnd });
        entries.push(member);
      }
      cursor.skipTrivia();
    }
    if (!inline) {
      observe?.frame?.("object", start, cursor.offset());
      cursor.consume(">");
    }
    return located(operation("object", located(member_map(entries), start)), start);
  }

  function declarationEntry(depth: number): SchemaOccurrence {
    const start = cursor.offset();
    if (!is_hson_bare_name_start(cursor.peek())) invalid("Expected def:Name or root.");
    const spelling = cursor.bareName();
    observe?.complete?.("clause", { start, end: cursor.offset() });
    const headEnd = cursor.offset(), whole = { start, end: headEnd };
    if (spelling === "root") {
      observe?.span("operation", whole);
      if (!cursor.skipTrivia()) invalid("Expected a validating expression after root.");
      const child = schemaExpression(depth);
      const root = located(operation("root", child), start);
      names.set(root, whole);
      return root;
    }
    if (!spelling.startsWith("def:")) invalid("Expected def:Name or root.", start);
    const name = spelling.slice(4);
    const nameRange = { start: start + 4, end: headEnd };
    observe?.span("definitionQualifier", { start, end: start + 3 });
    observe?.span("colon", { start: start + 3, end: start + 4 });
    if (name.length) observe?.span("definition", nameRange);
    if (!is_hson_identifier(name)) invalid("Expected one governed name after def:.", nameRange.start);
    if (!cursor.skipTrivia()) invalid("Expected a Schema expression after the definition.");
    const offset = cursor.offset();
    let child: SchemaOccurrence;
    if (remainingImports.delete(offset)) {
      cursor.consume(SCHEMA_IMPORT_SLOT);
      child = located(operation("$import", located(value(offset), offset)), offset);
      if (!cursor.skipTrivia() && cursor.peek() !== ">") invalid("A Schema substitution must occupy the complete definition expression.");
    } else {
      child = schemaExpression(depth);
    }
    const definition = located(application_name(name, child), start);
    names.set(definition, nameRange);
    observe?.definition?.(name, nameRange);
    return definition;
  }

  function declarations(depth: number): SchemaBody {
    const start = cursor.offset();
    cursor.assertNesting(depth);
    if (cursor.peek() !== "<") invalid("Expected a single object containing def:Name and the validating root.");
    cursor.consume("<");
    observe?.frame?.("declarations", start);
    cursor.skipTrivia();
    const entries: SchemaOccurrence[] = [];
    while (cursor.peek() !== ">") {
      const at = cursor.offset();
      observe?.complete?.("clause", { start: at, end: at });
      if (!cursor.peek()) invalid("Missing > for the declaration object.", start, "anchor");
      entries.push(declarationEntry(depth + 1));
      cursor.skipTrivia();
    }
    observe?.frame?.("declarations", start, cursor.offset());
    cursor.consume(">");
    return located(member_map(entries), start);
  }

  function readBody(role: string | undefined, depth: number): SchemaBody {
    const start = cursor.offset(), ch = cursor.peek();
    if (role === "data") return declarations(depth);
    if ((ch === "[" || ch === "«") && (role === "tuple" || role === "oneof" || role === "join")) {
      const items: SchemaOccurrence[] = [];
      observe?.frame?.("group", start);
      cursor.arrayItems(depth, () => items.push(schemaExpression(depth + 1, role === "join" ? role : undefined)));
      observe?.frame?.("group", start, cursor.offset() - 1);
      return located(expression_group(items), start);
    }
    return schemaExpression(depth);
  }

  // bodyDepth counts authored containers. The unwrapped name itself adds no level.
  function contents(name: string, bodyDepth: number, role: "operation" | "member" | "wildcard") {
    const headEnd = cursor.offset();
    const group = role === "operation" && (name === "tuple" || name === "oneof" || name === "join");
    const headers: SchemaHeader[] = [];
    let body: SchemaBody | undefined;
    let separated = cursor.skipTrivia();
    let gap = headEnd;
    const hintHeader = (start: number, end: number) => {
      const owner = role === "operation" ? name : role === "member" ? "member" : undefined;
      if (owner !== undefined) observe?.complete?.("header", { start, end }, owner, headers.map(item => item.name));
    };
    while (cursor.peek() && cursor.peek() !== ">" && !(role !== "operation" && cursor.peek() === "'")) {
      if ((role === "member" || role === "wildcard") && atWord("any")) break;
      if (role === "wildcard" && cursor.peek() === "=") invalid("An object wildcard accepts a nested Schema expression after any.");
      if (!separated) invalid("Expected trivia before a header or body.");
      const itemStart = cursor.offset();
      const marker = cursor.contentlessEnd(separated);
      if (marker !== undefined) {
        observe?.span("terminator", marker);
        return { headers, body, end: marker.end };
      }
      if (cursor.peek() === "." && [">", undefined].includes(source[itemStart + 1])) {
        observe?.complete?.("terminator", { start: itemStart, end: itemStart + 1 }, role === "wildcard" ? "any" : name);
      }
      if (!is_hson_bare_name_start(cursor.peek())) {
        if (group) arraySite(gap, !"]»".includes(cursor.peek()), true);
        body = readBody(role === "operation" ? name : undefined, bodyDepth);
        break;
      }

      if (atWord("null") || atWord("true") || atWord("false")) {
        body = scalar();
        break;
      }
      const word = cursor.bareName();
      const wordEnd = cursor.offset();
      gap = wordEnd;
      separated = cursor.skipTrivia();
      const highlight = role === "member" || name === "document" ? "modifier" : "constraint";
      hintHeader(itemStart, wordEnd);
      observe?.span(highlight, { start: itemStart, end: wordEnd });
      if (cursor.peek() !== "=") {
        const flag = located(header(word), itemStart, wordEnd);
        names.set(flag, Object.freeze({ start: itemStart, end: wordEnd }));
        headers.push(flag);
        continue;
      }
      const assignment = cursor.offset();
      cursor.consume("=");
      observe?.span("assignment", {start: assignment, end: assignment + 1});
      cursor.skipTrivia();
      let operand: SchemaHeader["operand"];
      let operandRange: HsonSourceRange;
      if (is_schema_numeric_constraint(word)) {
        const start = cursor.offset();
        let number;
        try { number = cursor.bareScalar(); }
        catch { return invalid(`${word} requires a bare finite number.`, start); }
        if (typeof number !== "number") return invalid(`${word} requires a bare finite number.`, start);
        operand = number;
        operandRange = Object.freeze({ start, end: cursor.offset() });
        observe?.span("operand", operandRange);
      } else if (cursor.peek() === '"') {
        const start = cursor.offset();
        operand = cursor.headerText(word);
        operandRange = Object.freeze({ start, end: cursor.offset() });
        quotedSpan("operand", start, operandRange.end);
      } else if (cursor.peek() === "{") {
        cursor.consume("{");
        const start = cursor.offset();
        cursor.skipTrivia();
        arraySite(start, !!cursor.peek() && cursor.peek() !== "}");
        operand = dataValue(observe?.arraySite);
        operandRange = ranges.get(operand)!;
        cursor.skipTrivia();
        if (cursor.peek() !== "}") invalid("Expected } after one HSON Data operand.");
        cursor.consume("}");
      } else {
        invalid("Expected a double-quoted header value or {HSON Data}.");
      }
      const record = located(header(word, operand), itemStart);
      names.set(record, Object.freeze({ start: itemStart, end: wordEnd }));
      operands.set(record, operandRange);
      headers.push(record);
      gap = cursor.offset();
      separated = cursor.skipTrivia();
    }
    if (body === undefined && separated) {
      const at = cursor.offset(), range = { start: at, end: at };
      if (group) arraySite(gap, false, true);
      hintHeader(at, at);
      observe?.complete?.("terminator", range, role === "wildcard" || role === "operation" ? name : undefined);
    }
    const last = body ?? headers.at(-1);
    return { headers, body, end: last ? ranges.get(last)!.end : headEnd };
  }

  function declaration(depth: number, rootName?: "data" | "document"): SchemaOccurrence {
    const start = cursor.offset();
    if (depth >= HSON_MAX_NESTING) invalid("Schema declaration exceeds the HSON nesting limit.");
    if (cursor.peek() !== "<") invalid("Expected a Schema operation beginning with <.");
    cursor.consume("<");
    observe?.frame?.(depth === 0 ? "declaration" : "object", start);
    cursor.skipTrivia();
    const headStart = cursor.offset();
    if (depth > 0) {
      observe?.complete?.("operation", { start: headStart, end: headStart });
      if (cursor.peek() === "'" || cursor.peek() === ">") return objectContents(start, depth);
    }
    const spelling = cursor.bareName();
    const headEnd = cursor.offset();
    const name = rootName ?? spelling;
    if (depth > 0 && ["object", "exact", "union", "defs"].includes(name)) {
      return invalid("Retired authored Schema operation " + name + ".", headStart);
    }
    const range = { start: headStart, end: headEnd };
    observe?.span(depth === 0 ? "head" : "operation", range);
    if (depth > 0) observe?.complete?.("operation", range);
    let headers: readonly SchemaHeader[];
    let body: SchemaBody | undefined;
    if (rootName === "data") {
      cursor.skipTrivia();
      headers = [];
      body = cursor.peek() === ">" ? undefined : declarations(depth + 1);
    } else if (name === "ref") {
      if (!cursor.skipTrivia() || cursor.peek() !== "^") invalid("Expected a named Schema reference after ref.");
      const subjectStart = cursor.offset();
      const subject = lexicalReference("refinement").body;
      if (subject?.kind !== "value") return invalid("Expected one named Schema reference.");
      const operand = located(header("ref", subject), subjectStart);
      operands.set(operand, ranges.get(subject)!);
      headers = [operand];
      if (!cursor.skipTrivia() || cursor.peek() === ">") invalid("Expected a Schema constraint after the refinement subject.");
      body = cursor.peek() === "'" || atWord("any")
        ? objectContents(cursor.offset(), depth + 1, [], true)
        : schemaExpression(depth + 1);
    } else if (name === "any") {
      const possible = contents(name, depth + 1, "wildcard");
      headers = possible.headers;
      body = possible.body;
      if (body !== undefined && headers.length === 0) {
        const first = located(operation("any", body), headStart, possible.end);
        names.set(first, range);
        return objectContents(start, depth, [first]);
      }
    } else {
      ({ headers, body } = contents(name, depth + 1, "operation"));
    }
    cursor.skipTrivia();
    if (!cursor.peek()) invalid("Missing > for the Schema declaration.", start, "anchor");
    if (cursor.peek() !== ">") invalid("Expected > after the body of " + JSON.stringify(name) + ".");
    observe?.frame?.(depth === 0 ? "declaration" : "object", start, cursor.offset());
    cursor.consume(">");
    const record = located(operation(name, body, headers), start);
    names.set(record, range);
    return record;
  }

  try {
    cursor.skipTrivia();
    const root = declaration(0, rootOperation);
    cursor.skipTrivia();
    if (cursor.peek()) invalid("Trailing source after the Schema declaration.");
    const misplaced = remainingImports.values().next().value;
    if (misplaced !== undefined) invalid("A Schema substitution must occupy the complete expression of def:Name.", misplaced);
    return {
      root, references, quotedNameAt: offset => source.charAt(offset) === "'", rangeOf: origin => ranges.get(origin), nameRangeOf: occurrence => names.get(occurrence),
      operandRangeOf: header => operands.get(header), dataSourceOf: operand => dataSources.get(operand),
      referenceRangeOf: operand => referenceRanges.get(operand),
    };
  } catch (cause) {
    const details = read_transform_error_details(cause);
    if (!details || !(cause instanceof Error)) throw cause;
    const range = source_point_range_at(source, details.source?.index ?? cursor.offset())!;
    throw new SchemaSourceError(source, range, details.code, cause.message, undefined, cause);
  }
}
