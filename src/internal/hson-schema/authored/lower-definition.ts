import { HSON_MAX_NESTING } from "../../../core/constants.js";
import { assert_canonical_hson_data_value } from "../../../core/projected-value-graph.js";
import { is_hson_identifier, is_valid_hson_data_name } from "../../../core/hson-name.js";
import {
  is_ordered_projected_object, ordered_projected_array, ordered_projected_object,
  type OrderedProjectedObject, type OrderedProjectedValue,
} from "../../../core/ordered-projected-value.js";
import { expand_schema_authoring } from "./expand-definition.js";
import type { SchemaImports } from "./compile-source.js";
import { schema_import_lowering } from "./import-definition.js";
import { is_schema_occurrence, type SchemaHeader, type SchemaOccurrence, type SchemaOrigin } from "./structure.js";

type Path = readonly (string | number)[];
type Entry = readonly [string, OrderedProjectedValue];

export class SchemaLoweringError extends Error {
  constructor(readonly origin: SchemaOrigin, message: string, readonly accuracy: "exact" | "anchor" = "exact", readonly related?: SchemaOrigin) {
    super(message);
    this.name = "SchemaLoweringError";
  }
}

function fail(origin: SchemaOrigin, message: string): never {
  throw new SchemaLoweringError(origin, message);
}

function no_headers(owner: SchemaOccurrence): void {
  const [first] = owner.headers;
  if (first) fail(first, `${owner.name} does not take a ${first.name} header.`);
}

function no_body(owner: SchemaOccurrence): void {
  const body = owner.body;
  if (body !== undefined) fail(body, `${owner.name} requires absent content.`);
}

function nested_expression(owner: SchemaOccurrence): SchemaOccurrence {
  const body = owner.body;
  if (body?.kind !== "operation") {
    throw new SchemaLoweringError(body ?? owner, `${owner.name} requires a nested Schema operation.`,
      body === undefined ? "anchor" : "exact");
  }
  return body;
}

// Header spelling selects the normalized field and the conversion of its decoded operand.
// Range consistency, integer bounds, union disjointness and reference resolution belong to the compiler.
const lengths = ["len", "minlen", "maxlen"];
const numeric = ["min", "max", "over", "under"];
export function is_schema_numeric_constraint(name: string): boolean {
  return numeric.includes(name) || lengths.includes(name);
}
export const schema_constraint_names = {
  number: ["int", ...numeric],
  string: [...lengths, "prefix", "suffix", "contains", "alphabet"],
  array: [...lengths, "unique"],
  tuple: lengths,
};
export const schema_expression_names = ["any", "null", "boolean", "number", "string", "array", "tuple", "oneof", "join", "ref"] as const;

function header_value(header: SchemaHeader): OrderedProjectedValue {
  const { name, operand } = header;
  if (name === "unique" && typeof operand === "object") {
    if (!is_ordered_projected_object(operand.value)) fail(operand, "Configured unique requires a Data object.");
    return operand.value;
  }
  if (name === "int" || name === "unique") {
    if (operand !== undefined) fail(header, `${name} requires a flag${name === "unique" ? " or a braced Data operand" : ""}.`);
    return true;
  }
  if (is_schema_numeric_constraint(name)) {
    if (typeof operand !== "number") fail(header, `${name} requires a bare finite number.`);
    return operand;
  }
  if (typeof operand !== "string") fail(header, `${name} requires a quoted header operand.`);
  return operand;
}

export type LoweredDefinition = Readonly<{
  orderedDefinition: OrderedProjectedObject;
  /** Nearest structural owner of a compiler path, including paths inside a braced operand. */
  originAt(path: Path): SchemaOrigin;
  exactOriginAt(path: Path): SchemaOrigin | undefined;
  /** Named member or wildcard owning this generated field, before optional or value lowering. */
  declarationAt(path: Path): SchemaOccurrence | undefined;
}>;

/** Lower a completed occurrence tree to the semantic compiler's ordered definition. */
export function lower_schema_definition(root: SchemaOccurrence, imports?: SchemaImports, authoredReferences: readonly string[] = []): LoweredDefinition {
  if (!is_schema_occurrence(root)) throw new TypeError("Expected an owned Schema occurrence at the root.");
  const origins = new Map<string, SchemaOrigin>();
  const declarations = new Map<string, SchemaOccurrence>();
  function locate(path: Path, origin: SchemaOrigin): void {
    if (path.length >= HSON_MAX_NESTING) fail(origin, "Lowered definition exceeds the HSON nesting limit.");
    origins.set(JSON.stringify(path), origin);
  }

  function originAt(path: Path): SchemaOrigin {
    for (let length = path.length; length >= 0; length--) {
      const origin = origins.get(JSON.stringify(path.slice(0, length)));
      if (origin) return origin;
    }
    return root;
  }

  function refinements(owner: SchemaOccurrence, domain: keyof typeof schema_constraint_names, path: Path): Entry[] {
    const entries: Entry[] = [];
    const seen = new Set<string>();
    for (const header of owner.headers) {
      if (!schema_constraint_names[domain].includes(header.name)) fail(header, `Unsupported ${domain} header ${header.name}.`);
      if (seen.has(header.name)) fail(header, `Duplicate ${domain} header ${header.name}.`);
      seen.add(header.name);
      locate([...path, header.name], header);
      entries.push([header.name, header_value(header)]);
    }
    return entries;
  }

  function memberFields(owner: SchemaOccurrence, parent: Path): Entry[] {
    no_headers(owner);
    const body = owner.body;
    const context = owner.name;
    const path = [...parent, context];
    if (context === "object" && body === undefined) {
      locate(path, owner);
      return [[context, ordered_projected_object([])]];
    }
    if (body?.kind !== "members") {
      throw new SchemaLoweringError(body ?? owner, `${context} requires an ordered member map.`,
        body === undefined ? "anchor" : "exact");
    }
    locate(path, body);
    const entries: Entry[] = [];
    const seen = new Set<string>();
    let additional: Entry | undefined;
    for (const member of body.entries) {
      if (context === "object" && member.kind === "operation" && member.name === "any") {
        if (additional) fail(member, "Duplicate object wildcard.");
        const [header] = member.headers;
        if (header) fail(header, `Object wildcard any does not accept the ${header.name} header. Only named members can be optional.`);
        const wildcardPath = [...parent, "any"];
        declarations.set(JSON.stringify(wildcardPath), member);
        if (member.body === undefined) {
          locate(wildcardPath, member);
          additional = ["any", "any"];
        } else {
          additional = ["any", expression(nested_expression(member), wildcardPath)];
        }
        continue;
      }
      if (member.kind !== "name") fail(member, `${context} requires user-defined names, received operation ${member.name}.`);
      const name = member.name;
      if (!is_valid_hson_data_name(name)) fail(member, `Invalid Data name ${JSON.stringify(name)}.`);
      if (seen.has(name)) fail(member, `Duplicate name ${JSON.stringify(name)} in ${context}.`);
      seen.add(name);
      const memberPath = [...path, name];
      declarations.set(JSON.stringify(memberPath), member);
      const child = nested_expression(member);
      let value: OrderedProjectedValue;
      const [flag, extra] = member.headers;
      if (flag) {
        if (context === "defs" || flag.name !== "optional" || flag.operand !== undefined) {
          fail(flag, `Unsupported header on ${JSON.stringify(name)} in ${context}. Only object members accept the optional flag.`);
        }
        if (extra) fail(extra, "A member accepts only one optional flag.");
        locate(memberPath, flag);
        value = ordered_projected_object([["optional", expression(child, [...memberPath, "optional"])]]);
      } else {
        value = expression(child, memberPath);
      }
      entries.push([name, value]);
    }
    const fields: Entry[] = [[context, ordered_projected_object(entries)]];
    if (additional) fields.push(additional);
    return fields;
  }

  // Unmodified primitives use the normalized atom spelling.
  function primitiveShorthand(owner: SchemaOccurrence): boolean {
    return !owner.headers.length && ["any", "null", "boolean", "number", "string"].includes(owner.name);
  }

  const importedDefinitions: Entry[] = [];
  const reserved = new Set(authoredReferences);
  if (root.body?.kind === "members") {
    for (const clause of root.body.entries) if (clause.kind === "name") reserved.add(clause.name);
  }
  const importDefinition = schema_import_lowering(reserved);

  function expression(owner: SchemaOccurrence, path: Path): OrderedProjectedValue {
    if (owner.kind !== "operation") fail(owner, `Expected a Schema operation, received name ${owner.name}.`);
    locate(path, owner);
    const name = owner.name;
    const wire = name === "oneof" ? "union" : name === "$literal" ? "exact" : name === "$reference" ? "ref" : name;
    const operandPath = [...path, wire];
    if (primitiveShorthand(owner)) {
      no_body(owner);
      return name;
    }
    switch (name) {
      case "any": case "null": case "boolean":
        return fail(owner.headers[0], `${name} does not take a ${owner.headers[0].name} header.`);
      case "number": case "string": {
        no_body(owner);
        locate(operandPath, owner);
        const rules = refinements(owner, name, operandPath);
        return ordered_projected_object([[name, ordered_projected_object(rules)]]);
      }
      case "$literal": case "$reference": {
        no_headers(owner);
        const body = owner.body;
        if (body?.kind !== "value") {
          throw new SchemaLoweringError(body ?? owner, `${name} requires an explicit literal operand.`,
            body === undefined ? "anchor" : "exact");
        }
        locate(operandPath, body);
        return ordered_projected_object([[wire, body.value]]);
      }
      case "$import": {
        const operand = owner.body;
        const compilation = operand?.kind === "value" && typeof operand.value === "number"
          ? imports?.get(operand.value) : undefined;
        if (compilation === undefined) return fail(owner, "A Schema substitution requires a genuine Data Schema.");
        return importDefinition(compilation, entry => {
          locate(["defs", entry[0]], owner);
          importedDefinitions.push(entry);
        }, message => fail(owner, message));
      }
      case "ref": {
        const subject = owner.headers[0]?.operand;
        if (owner.headers.length !== 1 || typeof subject !== "object" || typeof subject.value !== "string") {
          return fail(owner, "ref requires one named Schema reference before its constraint.");
        }
        locate([...path, "base"], subject);
        return ordered_projected_object([["$specialize", ordered_projected_array([
          ordered_projected_object([["ref", subject.value]]),
          expression(nested_expression(owner), [...path, "specialize"]),
        ])]]);
      }
      case "object":
        return ordered_projected_object(memberFields(owner, path));
      case "array": case "tuple": case "oneof": case "join": {
        if (name === "oneof" || name === "join") no_headers(owner);
        const rules = name === "oneof" || name === "join" ? [] : refinements(owner, name, operandPath);
        if (rules.length) locate(operandPath, owner);
        const contentPath = rules.length ? [...operandPath, "content"] : operandPath;
        let content: OrderedProjectedValue;
        if (name === "array") {
          content = expression(nested_expression(owner), contentPath);
        } else {
          const body = owner.body;
          if (body?.kind !== "group") {
            throw new SchemaLoweringError(body ?? owner, `${name} requires an ordered group of expressions.`,
              body === undefined ? "anchor" : "exact");
          }
          locate(contentPath, body);
          content = ordered_projected_array(body.items.map((item, i) => expression(item, [...contentPath, i])));
        }
        const operand = rules.length ? ordered_projected_object([["content", content], ...rules]) : content;
        return ordered_projected_object([[wire, operand]]);
      }
      default:
        return fail(owner, `Unsupported Data Schema operation ${JSON.stringify(name)}.`);
    }
  }

  if (root.kind !== "operation" || root.name !== "data") fail(root, "Expected a data root. Only Data Schema declarations are supported.");
  no_headers(root);
  locate([], root);
  locate(["type"], root);
  const entries: Entry[] = [["type", "data"]];
  const defs: Entry[] = [];
  const labels = new Map<string, SchemaOccurrence>();
  let rootClause: SchemaOccurrence | undefined;
  if (root.body?.kind === "members") {
    for (const clause of root.body.entries) {
      if (clause.kind === "operation" && clause.name === "root") {
        if (rootClause !== undefined) throw new SchemaLoweringError(clause, "Duplicate validating root.", "exact", rootClause);
        rootClause = clause;
      } else if (clause.kind === "name" && is_hson_identifier(clause.name)) {
        const earlier = labels.get(clause.name);
        if (earlier) throw new SchemaLoweringError(clause, "Duplicate Schema definition " + clause.name + ".", "exact", earlier);
        labels.set(clause.name, clause);
        const defPath = ["defs", clause.name];
        declarations.set(JSON.stringify(defPath), clause);
        no_headers(clause);
        defs.push([clause.name, expression(nested_expression(clause), defPath)]);
      } else fail(clause, "Expected a governed Schema definition or validating root.");
    }
  }
  if (rootClause === undefined) throw new SchemaLoweringError(root.body ?? root, "Expected exactly one validating root expression.", "anchor");
  const rootExpr = expression(nested_expression(rootClause), ["root"]);
  const expanded = expand_schema_authoring([...defs, ...importedDefinitions], rootExpr, {
    fail(path, message, earlier) {
      const origin = origins.get(JSON.stringify(path)) ?? declarations.get(JSON.stringify(path)) ?? originAt(path);
      const related = earlier === undefined ? undefined : origins.get(JSON.stringify(earlier)) ?? declarations.get(JSON.stringify(earlier)) ?? originAt(earlier);
      throw new SchemaLoweringError(origin, message, "exact", related);
    },
    copy(source, destination) {
      for (const map of [origins, declarations] as const) {
        const previous = map.get(JSON.stringify(source));
        if (previous && !map.has(JSON.stringify(destination))) {
          if (map === origins) origins.set(JSON.stringify(destination), previous);
          else if (is_schema_occurrence(previous)) declarations.set(JSON.stringify(destination), previous);
        }
      }
    },
  });
  if (expanded.defs.length !== 0) entries.push(["defs", ordered_projected_object(expanded.defs)]);
  entries.push(["root", expanded.root]);
  const orderedDefinition = ordered_projected_object(entries);
  try {
    assert_canonical_hson_data_value(orderedDefinition);
  } catch (error) {
    // A bounded literal can fit by itself and overflow inside the lowered definition.
    function overflowingOrigin(node: OrderedProjectedValue, path: Path): SchemaOrigin | undefined {
      if (path.length >= HSON_MAX_NESTING) return originAt(path);
      if (node === null || typeof node !== "object") return undefined;
      const children = is_ordered_projected_object(node) ? node.entries : node.entries();
      for (const [key, child] of children) {
        const found = overflowingOrigin(child, [...path, key]);
        if (found) return found;
      }
    }
    throw new SchemaLoweringError(overflowingOrigin(orderedDefinition, []) ?? root,
      `Cannot emit the lowered Data definition. ${error instanceof Error ? error.message : String(error)}`, "anchor");
  }
  return Object.freeze({
    orderedDefinition, originAt,
    exactOriginAt: (path: Path) => origins.get(JSON.stringify(path)),
    declarationAt: (path: Path) => declarations.get(JSON.stringify(path)),
  });
}
