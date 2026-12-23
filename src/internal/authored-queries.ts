import { declarative_data_qualifier, is_declarative_data_value, type DeclarativeDataQualifier } from "./declarative-data-qualifier.js";
import { read_data_construction } from "./data-construction-source.js";
import type { OrderedProjectedValue } from "../core/ordered-projected-value.js";
import { decode_hson_quoted_source } from "./hson-quoted-source.js";
import { part_scoped_text_references } from "./part-placeholder.js";
import { hson_lexical_cursor, tokenize_braced_data_operand, tokenize_part_executable_initializer, type ExecutableSource } from "../api/transform/parsers/hson-scanner.js";
import { executable_application_reads, lower_executable_application, type ExecutableApplication } from "./executable-application.js";
import { _throw_transform_err } from "../core/errors.js";
import { dispatch_hson_declaration, QUERY_DECLARATION, recognize_hson_declaration } from "./hson-declarative.js";
import { read_maintained_choice, type MaintainedChoice } from "./maintained-choice.js";
import { is_part_parameter_name, part_iterator_declaration, scan_part_reference } from "./part-placeholder.js";
import type { PredicateOperand, PredicateSource } from "./authored-predicate.js";
import type { LivePath } from "../types/livemap.types.js";

export type QueryLexicalReference = Readonly<{ kind: "local"; name: string; path: LivePath }>;
export type QueryInterpolation<T> = Readonly<{kind: "interpolation"; text: string;
  slots: readonly Readonly<{start: number; end: number; operand: T}>[]}>;
export type AuthoredQueryRead = QueryLexicalReference | Readonly<{kind: "source"; reference: MaintainedChoice}>;
export type AuthoredQueryOperand = AuthoredQueryRead | QueryInterpolation<AuthoredQueryRead>
  | Readonly<{kind: "literal"; value: OrderedProjectedValue}>;
export type AuthoredQueryLocal<T> = Readonly<{
  name: string;
  type: DeclarativeDataQualifier;
  operand: T;
}>;
export type QueryResult<T> = Readonly<
  | { kind: "value"; operand: T }
  | { kind: "pick"; source: QueryLexicalReference; member?: string; index?: string; left: PredicateOperand; right: PredicateOperand }
>;
export type AuthoredQuery = Readonly<{ locals: readonly AuthoredQueryLocal<AuthoredQueryOperand>[];
  result: QueryResult<AuthoredQueryOperand> | Readonly<{ kind: "executable"; application: ExecutableApplication }> }>;

type QueryBindingOrigin = "binding" | "iterationName";
export type AuthoredQuerySpan = Readonly<{ role: "head" | "reference" | "local" | "operator" | "operation" | "condition" | "iterator" | "iterationName" | "kind" | "binding" | "qualifier" | "iteratorFirst" | "iteratorSecond" | "omittedIteratorSlot" | "assignment" | "predicate" | "predicateScalar" | "predicateSlot" | "read" | "terminator"; start: number; end: number; binding?: QueryBindingOrigin; declaration?: Readonly<{start: number; end: number}>; predicate?: PredicateSource }>;

type QueryPredicateSite = Readonly<{start: number; end: number}>;
export function observe_authored_query(source: string, detail: "authoring" | "construct" = "authoring",
  observeApplication?: (application: ExecutableSource) => void,
  observeEmptyPredicate?: (site: QueryPredicateSite) => void): readonly AuthoredQuerySpan[] {
  if (source.length > 128_000) return [];
  const head = recognize_hson_declaration(source);
  if ((head.kind !== "recognized" || head.domain !== QUERY_DECLARATION)
    && (head.kind !== "incomplete" || !QUERY_DECLARATION.startsWith(head.name))) return [];
  const spans: AuthoredQuerySpan[] = [{ role: "head", ...head.nameRange }];
  if (head.kind === "recognized") {
    try { parse_body(source, span => spans.push(span), detail === "construct", observeApplication, observeEmptyPredicate); }
    catch { /* Literal prefixes remain available in an incomplete Query. */ }
  }
  if (detail === "construct") return spans.sort((left, right) => left.start - right.start);
  return spans.flatMap(({ binding: _binding, declaration: _declaration, ...span }): AuthoredQuerySpan[] => {
    if (span.role === "read") return [{ ...span, role: "local" }];
    if (span.role === "operation") return [{ ...span, role: "operator" }];
    return span.role === "head" || span.role === "operator" || span.role === "local" || span.role === "reference" ? [span] : [];
  });
}

export function parse_authored_query(source: string): AuthoredQuery {
  return dispatch_hson_declaration(recognize_hson_declaration(source), { [QUERY_DECLARATION]: text => parse_body(text) }, QUERY_DECLARATION);
}

/** Predicate aliases shadow the header scope, including the array's own local name. */
export function query_iterator_slot(name: string, member: string | undefined, index: string | undefined): "index" | "member" | undefined {
  return name === index ? "index" : name === member ? "member" : undefined;
}

/** A bare index alias fixes the selected row when the other term is independent. */
export function query_pick_index_operand({ index, member, left, right }: Extract<QueryResult<unknown>, {kind: "pick"}>): PredicateOperand | undefined {
  const isIndex = (operand: PredicateOperand) => operand.kind === "reference"
    && operand.reference.name === index && operand.reference.path.length === 0;
  const operand = isIndex(left) ? right : isIndex(right) ? left : undefined;
  return operand?.kind === "reference" && query_iterator_slot(operand.reference.name, member, index) !== undefined ? undefined : operand;
}

function parse_body(source: string, observe?: (span: AuthoredQuerySpan) => void, constructEvidence = false,
  observeApplication?: (application: ExecutableSource) => void,
  observeEmptyPredicate?: (site: QueryPredicateSite) => void): AuthoredQuery {
  const cursor = hson_lexical_cursor(source);
  const fail = (message: string, position = cursor.position()): never => _throw_transform_err(
    message, "Hson.query", undefined, undefined, {
      code: "HSON_QUERY_SOURCE_INVALID", stage: "source-admission",
      source: { index: position.index, line: position.line, column: position.col },
    },
  );
  if (source.length > 128_000) fail("Query exceeds the authored source limit.");
  const consume = (character: string) => {
    if (cursor.peek() !== character) fail(`Expected ${JSON.stringify(character)} in Query declaration.`);
    cursor.consume(character);
  };
  const advance = (end: number) => {
    while (cursor.offset() < end) cursor.consume(cursor.peek());
  };
  const name = (): string => {
    if (!/^[A-Za-z_:]$/.test(cursor.peek())) fail("Expected a name in Query declaration.");
    return cursor.bareName();
  };
  const assigned = () => {
    cursor.skipTrivia();
    const start = cursor.offset();
    consume("=");
    const gap = cursor.offset();
    observe?.({role: "assignment", start, end: gap});
    cursor.skipTrivia();
    return gap;
  };

  cursor.skipTrivia();
  consume("<");
  cursor.skipTrivia();
  if (name() !== QUERY_DECLARATION) fail("Expected the literal hson:query declaration head.");
  const declared = new Map<string, Readonly<{start: number; end: number}>>();
  const locals: AuthoredQueryLocal<AuthoredQueryOperand>[] = [];
  const requireBody = (separated: boolean, message: string) => {
    const position = cursor.position();
    const marker = cursor.contentlessEnd(separated);
    if (marker === undefined) return;
    observe?.({ role: "terminator", ...marker });
    cursor.skipTrivia();
    consume(">");
    fail(message, position);
  };
  const operand = (header = false, iterator?: string, qualifier?: DeclarativeDataQualifier): AuthoredQueryOperand => {
    const at = cursor.offset();
    if (header && (qualifier === "data" || qualifier === "obj" || qualifier === "arr") && source[at] === "{") {
      const {tokens, slots, end} = tokenize_braced_data_operand(source, at);
      const value = read_data_construction(tokens, slots).shape;
      if (slots.length !== 0 || !is_declarative_data_value(qualifier, value)) {
        return fail("Query initializer requires compatible literal Data or a whole reference.");
      }
      advance(end);
      return {kind: "literal", value};
    }
    if (header && qualifier !== undefined && source[at] === '"') {
      const quote = cursor.quotedSource("part");
      if (!quote.closed) return fail("Expected a complete quoted string.");
      const decoded = decode_hson_quoted_source(source.slice(at + 1, quote.end - 1),
        quote.embedded.map(({start, end}) => ({start: start - at - 1, end: end - at - 1})));
      if (!decoded.complete || !is_declarative_data_value(qualifier, decoded.value)) {
        return fail("Query literal does not satisfy its declared kind.");
      }
      const references = part_scoped_text_references(decoded.value, decoded.literalSigils);
      const slots = references.map(reference => {
        const {start, end} = reference;
        const from = at + 1 + decoded.boundaries[start]!, to = at + 1 + decoded.boundaries[end]!;
        let operand: AuthoredQueryRead;
        if ("namespace" in reference) {
          if (reference.namespace !== "local" || reference.optional || !declared.has(reference.name)) {
            return fail("Query interpolation requires a previously bound required local.", cursor.positionAt(from));
          }
          observe?.({role: "read", start: from, end: to, binding: "binding", declaration: declared.get(reference.name)});
          operand = {kind: "local", name: reference.name, path: reference.path};
        } else {
          observe?.({role: "reference", start: from, end: to});
          // Preserve physical source ranges for each branch of the choice.
          const physical = (offset: number) => at + 1 + decoded.boundaries[offset]!;
          const location = <T extends {start: number; end: number}>(ref: T): T =>
            ({...ref, start: physical(ref.start), end: physical(ref.end)});
          operand = {kind: "source", reference: {...location(reference), alternatives: reference.alternatives?.map(branch =>
            "value" in branch ? branch : location(branch))}};
        }
        return {start, end, operand};
      });
      advance(quote.end);
      return slots.length ? {kind: "interpolation", text: decoded.value, slots} : {kind: "literal", value: decoded.value};
    }
    if (header && qualifier !== undefined && (qualifier === "num" || qualifier === "bool")) {
      if (source[at] !== "?" && source[at] !== "^") {
        const value = cursor.bareScalar();
        if (typeof value !== "number" && typeof value !== "boolean" || !is_declarative_data_value(qualifier, value)) return fail("Query literal does not satisfy its declared kind.");
        return {kind: "literal", value};
      }
    }
    const live = read_maintained_choice(source, at);
    if (live !== undefined) {
      advance(live.end);
      observe?.({ role: "reference", start: at, end: live.end });
      return { kind: "source", reference: live };
    }
    const local = scan_part_reference(source, at);
    if (local?.namespace === "local" && !local.optional && declared.has(local.name)) {
      advance(local.end);
      observe?.({ role: "read", start: at, end: local.end, binding: "binding", declaration: declared.get(local.name) });
      return { kind: "local", name: local.name, path: local.path };
    }
    if (constructEvidence && observe && source.startsWith("^{", at)) {
      const unfinished = local ?? scan_part_reference(source, at, true);
      if (unfinished) {
        const binding = !unfinished.optional && declared.has(unfinished.name)
          && unfinished.reference.length > unfinished.name.length ? "binding" : undefined;
        observe({ role: "read", start: at, end: unfinished.end, binding, declaration: binding === undefined ? undefined : declared.get(unfinished.name) });
      }
      if (header && local !== undefined) {
        if (iterator !== undefined) {
          try { part_iterator_declaration(iterator, source.slice(at, local.end)); }
          catch { return fail("Invalid Query iterator."); }
        }
        advance(local.end);
        requireBody(cursor.skipTrivia(), "Expected a previously bound Query local.");
      }
    }
    return fail("Expected a maintained reference or a previously bound local.");
  };
  const pick = (): QueryResult<AuthoredQueryOperand> => {
    consume("<");
    cursor.skipTrivia();
    const pickStart = cursor.offset();
    if (name() !== "pick") fail("Expected pick followed by an array iterator.");
    observe?.({ role: "operation", start: pickStart, end: cursor.offset() });
    if (!cursor.skipTrivia()) fail("Expected a separator after pick.");
    requireBody(true, "Query pick requires an array iterator and a predicate.");
    const iteratorPosition = cursor.position();
    const attribute = name();
    assigned();
    const at = cursor.offset();
    const binding = operand(attribute.startsWith("for:"), attribute);
    if (binding.kind !== "local" || !attribute.startsWith("for:")) return fail("Query pick requires an array iterator over a local binding.");
    const iterator = (() => {
      try { return part_iterator_declaration(attribute, source.slice(at, cursor.offset())); }
      catch (error) { return fail(error instanceof Error ? error.message : "Invalid Query iterator.", iteratorPosition); }
    })();
    const aliases = new Map<string, Readonly<{start: number; end: number}>>();
    if (observe !== undefined) {
      const start = iteratorPosition.index;
      let offset = start + 3;
      observe({ role: "iterator", start, end: offset });
      for (const [slot, part] of attribute.slice(4).split(":").entries()) {
        observe({ role: part ? slot === 0 ? "iteratorFirst" : "iteratorSecond" : "omittedIteratorSlot", start: offset, end: ++offset });
        if (part) {
          const declaration = {start: offset, end: offset + part.length};
          observe({ role: "iterationName", ...declaration });
          aliases.set(part, declaration);
        }
        offset += part.length;
      }
    }
    const separated = cursor.skipTrivia();
    requireBody(separated, "Query pick requires a predicate.");
    const where = cursor.offset();
    if (!separated || name() !== "where") fail("Expected where after the pick array iterator.");
    observe?.({ role: "condition", start: where, end: cursor.offset() });
    const gap = assigned();
    if (observeEmptyPredicate !== undefined && (!cursor.peek() || cursor.peek() === ">")) {
      const end = cursor.offset();
      let start = end;
      while (start > gap && /[ \t\r\n]/.test(source[start - 1]!)) start--;
      observeEmptyPredicate({start, end});
    }
    const origin = (name: string): QueryBindingOrigin | undefined =>
      query_iterator_slot(name, iterator.value, iterator.index) !== undefined ? "iterationName"
        : declared.has(name) ? "binding" : undefined;
    const { left, right } = cursor.predicate({ start: where, end: where + "where".length }, fail,
      observe === undefined ? undefined : predicate => {
        const { role, start, end } = predicate;
        if (role === "operator") observe({ role: "operator", start, end, predicate });
        else if (role === "open" || role === "close") observe({ role: "predicate", start, end, predicate });
        else if ("operand" in predicate) {
          const reference = predicate.operand?.kind === "reference" ? predicate.operand.reference : undefined;
          const binding = reference === undefined || reference.optional ? undefined : origin(reference.name);
          observe({ role: reference !== undefined || predicate.segments?.length ? "read"
            : predicate.operand?.kind === "scalar" ? "predicateScalar" : "predicateSlot", start, end, predicate,
            binding, declaration: binding === undefined || reference === undefined ? undefined
              : (binding === "iterationName" ? aliases : declared).get(reference.name) });
        }
      });
    if (!constructEvidence) {
      // A whole old predicate can coincide with two new keyword literals.
      // Require an explicit operand in that collision instead of changing a
      // valid authored program's meaning during the cutover.
      const keywordBinding = (value: PredicateOperand) => value.kind === "scalar"
        && (value.value === null || typeof value.value === "boolean") && origin(String(value.value)) !== undefined;
      if (keywordBinding(left) && keywordBinding(right)) {
        fail("Ambiguous Query predicate after the explicit-reference cutover. Use ^{name} for lexical operands.", cursor.positionAt(where));
      }
      for (const value of [left, right]) {
        if (value.kind !== "reference") continue;
        const { reference } = value;
        if (reference.optional || origin(reference.name) === undefined) {
          const position = cursor.positionAt(reference.start + 2);
          fail(reference.optional ? "Query predicates require present lexical operands."
            : `Unknown Query predicate binding ${JSON.stringify(reference.name)}.`, position);
        }
      }
    }
    cursor.skipTrivia();
    consume(">");
    return { kind: "pick", source: binding, left, right,
      ...(iterator.value === undefined ? {} : { member: iterator.value }),
      ...(iterator.index === undefined ? {} : { index: iterator.index }) };
  };

  if (!cursor.skipTrivia()) fail("Expected a Query result.");
  requireBody(true, "A Query requires a result.");
  while (/^[A-Za-z_]$/.test(cursor.peek())) {
    const position = cursor.position();
    const [type, local, extra] = name().split(":");
    const qualifier = declarative_data_qualifier(type);
    if (qualifier === undefined || local === undefined || !is_part_parameter_name(local) || extra !== undefined) {
      return fail("Query locals require data:name, obj:name, arr:name, num:name, str:name or bool:name.", position);
    }
    const duplicate = declared.has(local);
    if (locals.length >= 64 || !constructEvidence && duplicate) fail("Query local is duplicated or exceeds the local limit.", position);
    const kindEnd = position.index + type.length;
    observe?.({ role: "kind", start: position.index, end: kindEnd });
    observe?.({ role: "qualifier", start: kindEnd, end: kindEnd + 1 });
    const declaration = {start: kindEnd + 1, end: cursor.offset()};
    observe?.({ role: "binding", ...declaration });
    assigned();
    locals.push({ type: qualifier, name: local, operand: operand(true, undefined, qualifier) });
    declared.set(local, declaration);
    if (!cursor.skipTrivia()) fail("Expected a separator before the next Query operand.");
    requireBody(true, "A Query requires a result.");
    if (duplicate) fail("Query local is duplicated.", position);
  }
  const tokens = tokenize_part_executable_initializer(source, cursor.offset(), observeApplication);
  let result: AuthoredQuery["result"];
  if (tokens !== undefined) {
    const application = lower_executable_application(tokens);
    if (locals.length || executable_application_reads(application).some(read => read.kind !== "maintained")) {
      fail("Executable Queries take independent maintained operands or Data literals.");
    }
    if (executable_application_reads(application).some(read => read.kind === "maintained" && read.reference.alternative !== undefined)) {
      fail("Executable Query operands require a single maintained reference.");
    }
    if (application.fallbackReference?.alternative !== undefined) {
      fail("Executable Query fallback requires a Data literal or one maintained reference.");
    }
    advance(application.end);
    observe?.({ role: "reference", start: application.start, end: application.end });
    result = { kind: "executable", application };
  } else result = cursor.peek() === "<" ? pick() : { kind: "value", operand: operand() };
  cursor.skipTrivia();
  consume(">");
  cursor.skipTrivia();
  if (cursor.peek() !== "") fail("Unexpected content after the Query declaration.");
  return { locals, result };
}
