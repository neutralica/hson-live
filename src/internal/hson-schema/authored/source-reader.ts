import { hson_lexical_cursor } from "../../../api/transform/parsers/tokenize-hson.js";
import { HSON_MAX_NESTING } from "../../../core/constants.js";
import { read_transform_error_details } from "../../../core/errors.js";
import { canonical_hson_data_from_node, parse_canonical_hson_data, parse_canonical_hson_data_source } from "../../../core/hson-data-canonical-codec.js";
import { is_hson_bare_name_char, is_hson_bare_name_start } from "../../../core/hson-name.js";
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
  rangeOf(origin: SchemaOrigin): HsonSourceRange | undefined;
  nameRangeOf(occurrence: SchemaOccurrence | SchemaHeader): HsonSourceRange | undefined;
  operandRangeOf(header: SchemaHeader): HsonSourceRange | undefined;
  dataSourceOf(operand: DataOperand): HsonSchemaDefinitionSource | undefined;
}>;

export type SchemaAuthoringRole = "head" | "operation" | "member" | "definition" | "reference" | "modifier" | "constraint" | "operand" | "bodyOperand" | "terminator";
export type SchemaSourceObserver = Readonly<{
  span(role: SchemaAuthoringRole, range: HsonSourceRange): void;
  complete?(site: "operation" | "header" | "reference" | "terminator", range: HsonSourceRange, owner?: string, used?: readonly string[]): void;
}>;

/** Read one occurrence tree. Production supplies the root operation selected by Declarative. */
export function read_schema_source(source: string, rootOperation?: "data" | "document", observe?: SchemaSourceObserver): ReadSchemaSource {
  if (typeof source !== "string") throw new TypeError("Expected authored Schema source text.");
  const cursor = hson_lexical_cursor(source);
  const ranges = new WeakMap<SchemaOrigin, HsonSourceRange>();
  const names = new WeakMap<SchemaOccurrence | SchemaHeader, HsonSourceRange>();
  const operands = new WeakMap<SchemaHeader, HsonSourceRange>();
  const dataSources = new WeakMap<DataOperand, HsonSchemaDefinitionSource>();

  function located<T extends SchemaOrigin>(record: T, start: number, end = cursor.offset()): T {
    ranges.set(record, Object.freeze({ start, end }));
    return record;
  }

  function invalid(message: string, at = cursor.offset(), accuracy: "exact" | "anchor" = "exact"): never {
    throw new SchemaSourceError(source, source_point_range_at(source, at)!, "SCHEMA_SOURCE_SYNTAX", message, undefined, undefined, accuracy);
  }

  function dataValue() {
    const start = cursor.offset();
    const text = cursor.dataSource();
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

  function wildcardAhead(): boolean {
    const at = cursor.offset();
    return source.startsWith("any", at) && !is_hson_bare_name_char(source.charAt(at + 3));
  }

  function wildcard(depth: number): SchemaOccurrence {
    const start = cursor.offset();
    cursor.bareName();
    const headEnd = cursor.offset();
    observe?.span("modifier", { start, end: headEnd });
    const { headers, body, end } = contents("any", depth, "wildcard");
    const clause = located(operation("any", body, headers), start, end);
    names.set(clause, Object.freeze({ start, end: headEnd }));
    cursor.skipTrivia();
    if (body !== undefined && cursor.peek() === "<") {
      const extra = declaration(depth);
      throw new SchemaSourceError(source, ranges.get(extra)!, "SCHEMA_SOURCE_SYNTAX", "A wildcard accepts at most one Schema expression.");
    }
    if (body !== undefined && is_hson_bare_name_start(cursor.peek()) && !wildcardAhead()) {
      const start = cursor.offset();
      const word = cursor.bareName();
      throw new SchemaSourceError(source, { start, end: cursor.offset() }, "SCHEMA_SOURCE_SYNTAX",
        `Unexpected ${word} after the object wildcard expression. Expected a sibling clause or >.`);
    }
    return clause;
  }

  function openObject(depth: number, object: boolean) {
    const start = cursor.offset();
    cursor.assertNesting(depth);
    cursor.consume("<");
    cursor.skipTrivia();
    const entries: SchemaOccurrence[] = [];
    while (cursor.peek() !== ">") {
      if (!cursor.peek()) invalid("Missing > for open object.", start, "anchor");
      if (wildcardAhead()) {
        if (!object) {
          const start = cursor.offset();
          cursor.bareName();
          throw new SchemaSourceError(source, { start, end: cursor.offset() }, "SCHEMA_SOURCE_SYNTAX",
            "A wildcard is only legal among object members.");
        }
        entries.push(wildcard(depth + 1));
        continue;
      }
      if (cursor.peek() !== "'") invalid(object ? "Expected a single-quoted member name, bare any, or >." : "Expected a single-quoted member name or >.");
      const memberStart = cursor.offset();
      const name = cursor.quotedName();
      const headEnd = cursor.offset();
      observe?.span(object ? "member" : "definition", { start: memberStart, end: headEnd });
      const { headers, body, end } = contents(name, depth + 1, object ? "member" : "definition");
      const entry = located(application_name(name, body, headers), memberStart, end);
      names.set(entry, Object.freeze({ start: memberStart, end: headEnd }));
      entries.push(entry);
      cursor.skipTrivia();
    }
    cursor.consume(">");
    return located(member_map(entries), start);
  }

  function rootClauses(depth: number): SchemaBody {
    const start = cursor.offset();
    const first = declaration(depth, undefined, true);
    cursor.skipTrivia();
    if (cursor.peek() !== "<") return first;
    const clauses = [first];
    let end: number;
    do {
      clauses.push(declaration(depth));
      end = cursor.offset();
      cursor.skipTrivia();
    } while (cursor.peek() === "<");
    // The group covers the actual clause sequence. Only tuple and union consume array delimiters.
    return located(expression_group(clauses), start, end);
  }

  function readBody(role: string | undefined, depth: number): SchemaBody {
    const start = cursor.offset(), ch = cursor.peek();
    if (role === "data") return rootClauses(depth);
    if ((ch === "[" || ch === "«") && (role === "tuple" || role === "union")) {
      const items: SchemaOccurrence[] = [];
      cursor.arrayItems(depth, () => items.push(declaration(depth + 1)));
      return located(expression_group(items), start);
    }
    if (ch === "<" && (role === "object" || role === "defs")) return openObject(depth, role === "object");
    if (ch === "<" && role !== "exact" && role !== "ref" && !cursor.emptyObjectAhead()) {
      return declaration(depth);
    }
    const operand = dataValue();
    if (role === "ref" && ch === '"' && typeof operand.value === "string") {
      const end = cursor.offset();
      observe?.span("reference", { start, end });
      observe?.complete?.("reference", { start: start + 1, end: end - 1 });
    } else if (role === "exact" && typeof operand.value !== "object") {
      observe?.span("bodyOperand", { start, end: cursor.offset() });
    }
    return operand;
  }

  // bodyDepth counts authored containers. The unwrapped name itself adds no level.
  function contents(name: string, bodyDepth: number, role: "operation" | "member" | "wildcard" | "definition") {
    const headEnd = cursor.offset();
    const headers: SchemaHeader[] = [];
    let body: SchemaBody | undefined;
    let separated = cursor.skipTrivia();
    const hintHeader = (start: number, end: number) => {
      const owner = role === "operation" ? name : role === "member" ? "member" : undefined;
      if (owner !== undefined) observe?.complete?.("header", { start, end }, owner, headers.map(item => item.name));
    };
    while (cursor.peek() && cursor.peek() !== ">" && !(role !== "operation" && cursor.peek() === "'")) {
      if ((role === "member" || role === "wildcard") && wildcardAhead()) break;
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
      if (role === "operation" && name === "object" && wildcardAhead()) {
        const clauses = [wildcard(bodyDepth)];
        while (wildcardAhead()) clauses.push(wildcard(bodyDepth));
        body = located(member_map(clauses), itemStart, ranges.get(clauses[clauses.length - 1]!)!.end);
        break;
      }
      if (!is_hson_bare_name_start(cursor.peek())) {
        body = readBody(role === "operation" ? name : undefined, bodyDepth);
        break;
      }

      const word = cursor.bareName();
      const wordEnd = cursor.offset();
      // In a content position these are Data primitives, including after flags.
      if (word === "null" || word === "true" || word === "false") {
        body = located(value(parse_canonical_hson_data(word)), itemStart);
        if (role === "operation" && name === "exact") observe?.span("bodyOperand", { start: itemStart, end: wordEnd });
        break;
      }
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
      cursor.consume("=");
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
        observe?.span("operand", operandRange);
      } else if (cursor.peek() === "{") {
        cursor.consume("{");
        cursor.skipTrivia();
        operand = dataValue();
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
      separated = cursor.skipTrivia();
    }
    if (body === undefined && separated) {
      const at = cursor.offset(), range = { start: at, end: at };
      hintHeader(at, at);
      observe?.complete?.("terminator", range, role === "wildcard" || role === "operation" ? name : undefined);
    }
    const last = body ?? headers.at(-1);
    return { headers, body, end: last ? ranges.get(last)!.end : headEnd };
  }

  function declaration(depth: number, rootName?: "data" | "document", allowDefs = false): SchemaOccurrence {
    const start = cursor.offset();
    if (depth >= HSON_MAX_NESTING) invalid("Schema declaration exceeds the HSON nesting limit.");
    if (cursor.peek() !== "<") invalid("Expected a Schema operation beginning with <.");
    cursor.consume("<");
    cursor.skipTrivia();
    const headStart = cursor.offset();
    if (depth > 0) observe?.complete?.("operation", { start: headStart, end: headStart }, allowDefs ? "data" : undefined);
    const spelling = cursor.bareName();
    const headEnd = cursor.offset();
    const name = rootName ?? spelling;
    observe?.span(depth === 0 ? "head" : "operation", { start: headStart, end: headEnd });
    if (depth > 0) observe?.complete?.("operation", { start: headStart, end: headEnd }, allowDefs ? "data" : undefined);
    const { headers, body } = contents(name, depth + 1, "operation");
    cursor.skipTrivia();
    if (!cursor.peek()) invalid(`Missing > for ${JSON.stringify(name)}.`, start, "anchor");
    if (cursor.peek() !== ">") invalid(`Expected > after the body of ${JSON.stringify(name)}.`);
    cursor.consume(">");
    const record = located(operation(name, body, headers), start);
    names.set(record, Object.freeze({ start: headStart, end: headEnd }));
    return record;
  }

  try {
    cursor.skipTrivia();
    const root = declaration(0, rootOperation);
    cursor.skipTrivia();
    if (cursor.peek()) invalid("Trailing source after the Schema declaration.");
    return {
      root, rangeOf: origin => ranges.get(origin), nameRangeOf: occurrence => names.get(occurrence),
      operandRangeOf: header => operands.get(header), dataSourceOf: operand => dataSources.get(operand),
    };
  } catch (cause) {
    const details = read_transform_error_details(cause);
    if (!details || !(cause instanceof Error)) throw cause;
    const range = source_point_range_at(source, details.source?.index ?? cursor.offset())!;
    throw new SchemaSourceError(source, range, details.code, cause.message, undefined, cause);
  }
}
