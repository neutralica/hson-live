import { is_ordered_projected_object, type OrderedProjectedValue } from "../../core/ordered-projected-value.js";

import {
  CANONICAL_SCHEMA_FORMAT,
  CANONICAL_SCHEMA_EVALUATOR_LIMITS,
  CANONICAL_SCHEMA_FORMAT_LIMITS,
  type CanonicalSchemaGraph,
  type CanonicalSchemaNode,
  type CanonicalRefinementRule,
  type VerifiedCanonicalSchemaGraph,
} from "../canonical-schema/graph.js";
import { verify_canonical_schema_graph } from "../canonical-schema/verify.js";
import { evaluate_canonical_projected_schema } from "../canonical-schema/evaluate.js";
import { is_public_attr_name } from "../../core/public-attrs.js";
import { is_hson_identifier, is_valid_hson_data_name } from "../../core/hson-name.js";
import type { HsonSemanticPrimitive } from "../../core/types.js";
import {
  schema_source_span,
  type HsonSchemaDefinitionSource, type HsonSchemaSourceRole, type HsonSchemaSourceRange,
} from "./definition-source.js";
import { ordered_projected_value_equal } from "../../core/ordered-projected-value.js";

/** Lookup-only decoder view. ownKeys retains authored integer-like member order. */
function ordered_definition_view(value: OrderedProjectedValue): unknown {
  if (Array.isArray(value)) return value.map(ordered_definition_view);
  if (!is_ordered_projected_object(value)) return value;
  const target: Record<string, unknown> = Object.create(null);
  for (const [name, child] of value.entries) target[name] = ordered_definition_view(child);
  return new Proxy(target, { ownKeys: () => value.entries.map(([name]) => name) });
}

function valid_data_root_fields(fields: readonly string[]): boolean {
  const terminal = fields[1] === "defs" ? 2 : 1;
  return fields[0] === "type" && fields.length === terminal + 1 && fields[terminal] === "root";
}

export type HsonSchemaIssueCode =
  | "INVALID_ROOT"
  | "UNKNOWN_SCHEMA_MEMBER"
  | "INVALID_SCHEMA_EXPRESSION"
  | "ILLEGAL_OPTIONAL"
  | "INVALID_UNION"
  | "INVALID_REFERENCE"
  | "INVALID_SCHEMA_GRAPH";

export type HsonSchemaIssue = Readonly<{
  code: HsonSchemaIssueCode;
  path: readonly (string | number)[];
  message: string;
  range?: HsonSchemaSourceRange;
  sourceCode?: string;
  related?: readonly HsonSchemaSourceRange[];
}>;

export type HsonSchemaRefinement = Readonly<{
  member: "int" | "min" | "max" | "over" | "under" | "len" | "minlen" | "maxlen" | "prefix" | "suffix" | "contains" | "alphabet" | "unique";
  rule: CanonicalRefinementRule;
}>;

type Refined = Readonly<{ refinements: readonly HsonSchemaRefinement[] }>;

export type HsonSchemaDataSemanticNode =
  | (Readonly<{ kind: "string" | "number" }> & Refined)
  | Readonly<{ kind: "boolean" | "null" | "any" }>
  | Readonly<{ kind: "exact"; value: string | number | boolean | null }>
  | Readonly<{ kind: "object"; members: readonly Readonly<{ name: string; optional: boolean; schema: HsonSchemaDataSemanticNode }>[]; additional?: HsonSchemaDataSemanticNode }>
  | (Readonly<{ kind: "array"; item: HsonSchemaDataSemanticNode }> & Refined)
  | (Readonly<{ kind: "tuple"; items: readonly HsonSchemaDataSemanticNode[] }> & Refined)
  | Readonly<{ kind: "union"; choices: readonly HsonSchemaDataSemanticNode[] }>
  | Readonly<{ kind: "ref"; name: string }>;

export type HsonSchemaDocumentAttr = Readonly<{
  name: string;
  optional: boolean;
} & (Readonly<{ flag: true }> | Readonly<{ flag: false; schema: HsonSchemaDataSemanticNode }> )>;

export type HsonSchemaDocumentItem =
  | Readonly<{ kind: "document-string" }>
  | Readonly<{ kind: "document-ref"; name: string }>
  | HsonSchemaDocumentElement;

export type HsonSchemaDocumentContent =
  | Readonly<{ kind: "document-broad" }>
  | Readonly<{ kind: "document-empty" }>
  | Readonly<{ kind: "document-string-content" }>
  | Readonly<{ kind: "document-sequence"; items: readonly HsonSchemaDocumentItem[] }>
  | Readonly<{ kind: "document-repeat"; item: HsonSchemaDocumentItem; count?: number }>;

export type HsonSchemaDocumentElement = Readonly<{
  kind: "document-element";
  tag: string;
  attrs: readonly HsonSchemaDocumentAttr[];
  attrsExact: boolean;
  content: HsonSchemaDocumentContent;
}>;

export type HsonSchemaDocument = Readonly<{
  kind: "document";
  content: HsonSchemaDocumentContent;
}>;

export type HsonSchemaSemanticNode = HsonSchemaDataSemanticNode | HsonSchemaDocumentElement | HsonSchemaDocument;
export type HsonSchemaRangedNode = HsonSchemaSemanticNode
  | Extract<HsonSchemaDocumentItem, { kind: "document-ref" }>
  | Extract<HsonSchemaDocumentContent, { kind: "document-repeat" }>;

export type HsonSchemaDefinition = Readonly<{
  name: string;
  schema: HsonSchemaDataSemanticNode | HsonSchemaDocumentElement;
  range: HsonSchemaSourceRange;
}>;

export type HsonSchemaReferenceUse = Readonly<{
  name: string;
  schema: Extract<HsonSchemaDataSemanticNode, { kind: "ref" }> | Extract<HsonSchemaDocumentItem, { kind: "document-ref" }>;
  range: HsonSchemaSourceRange;
}>;

/**
 * Source-semantic facts for editor tooling. These deliberately identify a
 * definition by its authored declaration range rather than a lowered graph
 * node: graph indices are an implementation detail and can change on edits.
 */
export type HsonSchemaDefinitionSymbol = Readonly<{
  id: string;
  name: string;
  declarationRange: HsonSchemaSourceRange;
  capability: "data" | "document-item";
  referenceRanges: readonly HsonSchemaSourceRange[];
}>;

export type HsonSchemaReferenceSymbol = Readonly<{
  name: string;
  range: HsonSchemaSourceRange;
  requiredCapability: "data" | "document-item";
  targetId?: string;
}>;

export type HsonSchemaSymbolTable = Readonly<{
  definitions: readonly HsonSchemaDefinitionSymbol[];
  references: readonly HsonSchemaReferenceSymbol[];
}>;

export type CompiledHsonSchema = Readonly<{
  orderedDefinition: OrderedProjectedValue;
  semantic: HsonSchemaSemanticNode;
  definitions: readonly HsonSchemaDefinition[];
  referenceUses: readonly HsonSchemaReferenceUse[];
  symbols: HsonSchemaSymbolTable;
  graph: VerifiedCanonicalSchemaGraph;
  source: HsonSchemaDefinitionSource;
  semanticRanges: ReadonlyMap<HsonSchemaRangedNode, HsonSchemaSourceRange>;
  canonicalNodeCount: number;
  canonicalRefCount: number;
  documentRepeatCount: number;
  documentExactCountCount: number;
  recursiveSccCount: number;
}>;

export type HsonSchemaCompilation =
  | Readonly<{ ok: true; value: CompiledHsonSchema }>
  | Readonly<{ ok: false; issues: readonly HsonSchemaIssue[]; symbols?: HsonSchemaSymbolTable }>;

type JsonObject = Record<string, unknown>;

/** Check one normalized, ordered definition and lower it to the verified execution graph. */
export function compile_hson_schema_definition(
  orderedDefinition: OrderedProjectedValue, source: HsonSchemaDefinitionSource,
  accountUnionWork?: () => void,
): HsonSchemaCompilation {
  const materialized = ordered_definition_view(orderedDefinition);
  const fail = (code: HsonSchemaIssueCode, path: readonly (string | number)[], message: string) =>
    failure(code, path, message, source.kind === "authored" ? diagnostic_range(path, source) : undefined);

  if (!is_object(materialized)) return fail("INVALID_ROOT", [], "Hson Schema root must be an object.");
  const rootKeys = Object.keys(materialized);
  if (materialized.type === "data" && !valid_data_root_fields(rootKeys)) {
    return fail("INVALID_ROOT", [], 'Data Hson Schema requires `type "data"`, optional `defs`, then required `root`.');
  }
  const bootstrapResult = evaluate_canonical_projected_schema(HSON_SCHEMA_MVP_BOOTSTRAP, orderedDefinition);
  const exhausted = bootstrapResult.issues.find(entry => entry.evidence.kind === "resource-limit");
  if (exhausted) {
    return fail("INVALID_SCHEMA_EXPRESSION", exhausted.path, "Hson Schema exceeds the MVP resource limits.");
  }

  const issues: HsonSchemaIssue[] = [];
  const ranges = new Map<HsonSchemaRangedNode, HsonSchemaSourceRange>();
  const referenceUses: HsonSchemaReferenceUse[] = [];
  const definitionsInput = materialized.defs;
  if (definitionsInput !== undefined && !is_object(definitionsInput)) {
    return fail("INVALID_ROOT", ["defs"], "`defs` must be one closed object of local Schema definitions.");
  }
  const definitionNames = new Set(Object.keys(definitionsInput ?? {}));
  const definitions: HsonSchemaDefinition[] = [];
  for (const [name, input] of Object.entries(definitionsInput ?? {})) {
    const path = ["defs", name] as const;
    if (!is_hson_identifier(name)) {
      issue(issues, "INVALID_REFERENCE", path, `Invalid governed Schema definition name ${JSON.stringify(name)}.`);
      continue;
    }
    let schema: HsonSchemaDataSemanticNode | HsonSchemaDocumentElement | undefined;
    if (is_object(input) && "tag" in input) schema = decode_document_element(input, path, false, issues, ranges, source, definitionNames, referenceUses);
    else schema = decode_expression(input, path, false, issues, ranges, source, definitionNames, referenceUses)?.schema;
    if (schema !== undefined) definitions.push(Object.freeze({ name, schema, range: source_range(path, "name", source) }));
  }
  let semantic: HsonSchemaSemanticNode | undefined;
  if (materialized.type === "data") {
    semantic = decode_expression(materialized.root, ["root"], false, issues, ranges, source, definitionNames, referenceUses)?.schema;
  } else if (materialized.type === "document") {
    if (rootKeys[0] !== "type") return fail("INVALID_ROOT", [], 'Document Hson Schema root must begin with `type "document"`.');
    semantic = decode_document_schema(materialized, [], issues, ranges, source, definitionNames, referenceUses);
  } else {
    return fail("INVALID_ROOT", [], 'Hson Schema root `type` must be exactly "data" or "document".');
  }
  validate_reference_capabilities(semantic, definitions, referenceUses, issues);
  validate_document_attr_capabilities(semantic, definitions, ranges, issues);
  const definitionSchemas = new Map(definitions.map((definition) => [definition.name, definition.schema]));
  const unionWork = { used: 0, comparisons: 0, exhausted: false, accountUnionWork };
  if (semantic !== undefined) validate_unions(semantic, definitionSchemas, ranges, unionWork, issues);
  for (const definition of definitions) validate_unions(definition.schema, definitionSchemas, ranges, unionWork, issues);
  if (semantic === undefined || issues.length > 0) return Object.freeze({ ok: false, issues: Object.freeze(issues.map((entry) => with_issue_range(entry, source))), symbols: hson_schema_symbols(definitions, referenceUses) });
  if (!bootstrapResult.ok) {
    const first = bootstrapResult.issues[0];
    const entry: HsonSchemaIssue = Object.freeze({ code: "INVALID_SCHEMA_EXPRESSION", path: Object.freeze(first?.path ?? []), message: first === undefined
      ? "Schema does not match the MVP bootstrap language."
      : `Schema does not match the MVP bootstrap language (${first.code}${first.expected === undefined ? "" : `: expected ${first.expected}`}).` });
    return Object.freeze({ ok: false, issues: Object.freeze([source.kind === "authored" ? with_issue_range(entry, source) : entry]), symbols: hson_schema_symbols(definitions, referenceUses) });
  }
  const lowered = lower_hson_schema_semantic_with_sources(semantic, definitions);
  const verified = verify_canonical_schema_graph(lowered.graph);
  const graphFailure = (result: Extract<typeof verified, { ok: false }>, sources: readonly HsonSchemaRangedNode[],
    detached?: HsonSchemaDefinition): HsonSchemaCompilation => {
    const first = result.issues[0];
    const nodeIndex = first?.path[0] === "nodes" && typeof first.path[1] === "number" ? first.path[1] : undefined;
    const nodeSource = nodeIndex === undefined ? undefined : sources[nodeIndex];
    // A table-wide format overflow has no verifier node index. Anchor the
    // reachable graph at its first excess node, without changing detached or
    // node-specific diagnostics.
    const excessSource = detached === undefined && first?.path.length === 1 && first.path[0] === "nodes"
      && sources.length > CANONICAL_SCHEMA_FORMAT_LIMITS.maxGraphNodes ? sources[CANONICAL_SCHEMA_FORMAT_LIMITS.maxGraphNodes] : undefined;
    const range = (nodeSource && ranges.get(nodeSource)) ?? (excessSource && ranges.get(excessSource))
      ?? (source.kind === "authored" ? authored_anchor(detached ? ["defs", detached.name] : [], source) : detached?.range);
    const label = nodeSource?.kind === "ref" || nodeSource?.kind === "document-ref" ? ` Reference ${JSON.stringify(nodeSource.name)} is involved.` : "";
    return Object.freeze({ ok: false, issues: Object.freeze([Object.freeze({
      code: "INVALID_SCHEMA_GRAPH", path: Object.freeze(detached ? ["defs", detached.name] : []),
      message: `${result.issues.map(entry => entry.message).join(" ")}${label}`, ...(range === undefined ? {} : { range }),
    })]), symbols: hson_schema_symbols(definitions, referenceUses) });
  };
  if (!verified.ok) return graphFailure(verified, lowered.sources);
  // Unused definitions are authored contracts too. Decode checks alone cannot
  // detect non-consuming reference cycles or verifier-level refinement defects.
  const validatedSources = new Set(lowered.sources);
  for (const definition of definitions) {
    if (validatedSources.has(definition.schema)) continue;
    const detached = lower_hson_schema_semantic_with_sources(definition.schema, definitions);
    const validated = verify_canonical_schema_graph(detached.graph);
    if (!validated.ok) return graphFailure(validated, detached.sources, definition);
    for (const source of detached.sources) validatedSources.add(source);
  }
  const recursiveSccCount = count_recursive_sccs(verified.graph);
  return Object.freeze({
    ok: true,
      value: Object.freeze({
        orderedDefinition,
        semantic,
        definitions: Object.freeze(definitions),
        referenceUses: Object.freeze(referenceUses),
        symbols: hson_schema_symbols(definitions, referenceUses),
        graph: verified.graph,
        source,
        semanticRanges: ranges,
        canonicalNodeCount: verified.graph.nodes.length,
        canonicalRefCount: verified.graph.nodes.filter((node) => node.kind === "projected-ref").length,
        documentRepeatCount: verified.graph.nodes.filter((node) => node.kind === "document-repeat").length,
        documentExactCountCount: verified.graph.nodes.filter((node) => node.kind === "document-repeat" && node.count !== undefined).length,
        recursiveSccCount,
      }),
  });
}

function decode_expression(
  input: unknown,
  path: readonly (string | number)[],
  memberPosition: boolean,
  issues: HsonSchemaIssue[],
  ranges: Map<HsonSchemaRangedNode, HsonSchemaSourceRange>,
  source: HsonSchemaDefinitionSource,
  definitionNames: ReadonlySet<string>,
  referenceUses: HsonSchemaReferenceUse[],
): Readonly<{ schema: HsonSchemaDataSemanticNode; optional: boolean }> | undefined {
  if (input === "string" || input === "number" || input === "boolean" || input === "null" || input === "any") {
    const schema = input === "string" || input === "number"
      ? Object.freeze({ kind: input, refinements: Object.freeze([]) } as const)
      : Object.freeze({ kind: input } as const);
    bind_range(schema, path, ranges, source);
    return Object.freeze({ schema, optional: false });
  }
  if (!is_object(input)) {
    issue(issues, "INVALID_SCHEMA_EXPRESSION", path, "Schema expression must be a primitive atom or one MVP descriptor.");
    return undefined;
  }
  const keys = Object.keys(input);
  const governedObject = keys.length === 2 && keys[0] === "object" && keys[1] === "any";
  if (keys.length !== 1 && !governedObject) {
    if (keys[0] === "object" || keys.includes("any")) {
      const field = keys[0] === "object" ? keys[keys[1] === "any" ? 2 : 1]! : "any";
      issue(issues, "UNKNOWN_SCHEMA_MEMBER", [...path, field], "Only a trailing `any` field may follow the `object` member map.");
    } else issue(issues, "UNKNOWN_SCHEMA_MEMBER", path, "Schema descriptor must contain exactly one known member.");
    return undefined;
  }
  const operator = keys[0]!;
  const operand = input[operator];
  let schema: HsonSchemaDataSemanticNode | undefined;
  switch (operator) {
    case "ref":
      if (!is_hson_identifier(operand)) issue(issues, "INVALID_REFERENCE", [...path, "ref"], "`ref` requires exactly one literal definition-name string.");
      else {
        if (!definitionNames.has(operand)) issue(issues, "INVALID_REFERENCE", [...path, "ref"], `Unknown local Schema definition ${JSON.stringify(operand)}.`);
        schema = Object.freeze({ kind: "ref", name: operand });
      }
      break;
    case "number":
      schema = decode_refined_primitive("number", operand, path, issues);
      break;
    case "string":
      schema = decode_refined_primitive("string", operand, path, issues);
      break;
    case "exact":
      if (!is_primitive(operand)) issue(issues, "INVALID_SCHEMA_EXPRESSION", path, "`exact` requires one finite primitive or null.");
      else schema = Object.freeze({ kind: "exact", value: operand });
      break;
    case "object":
      schema = decode_object_descriptor(input, path, issues, ranges, source, definitionNames, referenceUses);
      break;
    case "optional": {
      if (!memberPosition) {
        issue(issues, "ILLEGAL_OPTIONAL", path, "`optional` is legal only as the direct Schema of a structure member.");
        break;
      }
      const decoded = decode_expression(operand, [...path, "optional"], false, issues, ranges, source, definitionNames, referenceUses);
      if (decoded?.optional) issue(issues, "ILLEGAL_OPTIONAL", path, "Nested `optional` is not supported.");
      if (decoded !== undefined) return Object.freeze({ schema: decoded.schema, optional: true });
      break;
    }
    case "array": {
      const wrapper = decode_collection_wrapper("array", operand, path, issues);
      const itemInput = wrapper?.content ?? operand;
      const decoded = decode_expression(itemInput, [...path, "array", ...(wrapper === undefined ? [] : ["content"])], false, issues, ranges, source, definitionNames, referenceUses);
      if (decoded !== undefined) schema = Object.freeze({ kind: "array", item: decoded.schema, refinements: wrapper?.refinements ?? Object.freeze([]) });
      break;
    }
    case "tuple": {
      const wrapper = decode_collection_wrapper("tuple", operand, path, issues);
      const itemsInput = wrapper?.content ?? operand;
      if (!Array.isArray(itemsInput)) issue(issues, "INVALID_SCHEMA_EXPRESSION", path, "`tuple` requires one Hson array.");
      else {
        const items: HsonSchemaDataSemanticNode[] = [];
        itemsInput.forEach((item, index) => {
          const decoded = decode_expression(item, [...path, "tuple", ...(wrapper === undefined ? [] : ["content"]), index], false, issues, ranges, source, definitionNames, referenceUses);
          if (decoded !== undefined) items.push(decoded.schema);
        });
        schema = Object.freeze({ kind: "tuple", items: Object.freeze(items), refinements: wrapper?.refinements ?? Object.freeze([]) });
      }
      break;
    }
    case "union": {
      if (!Array.isArray(operand) || operand.length < 2) issue(issues, "INVALID_UNION", path, "`union` requires at least two branches.");
      else {
        const choices: HsonSchemaDataSemanticNode[] = [];
        operand.forEach((branch, index) => {
          const decoded = decode_expression(branch, [...path, "union", index], false, issues, ranges, source, definitionNames, referenceUses);
          if (decoded !== undefined) choices.push(decoded.schema);
        });
        if (choices.length === operand.length) schema = Object.freeze({ kind: "union", choices: Object.freeze(choices) });
      }
      break;
    }
    default:
      issue(issues, "UNKNOWN_SCHEMA_MEMBER", [...path, operator], `Unknown Hson Schema member ${JSON.stringify(operator)}.`);
  }
  if (schema === undefined) return undefined;
  bind_range(schema, path, ranges, source);
  if (schema.kind === "ref") referenceUses.push(Object.freeze({ name: schema.name, schema, range: source.range([...path, "ref"], "reference") ?? ranges.get(schema) ?? source.sourceRange }));
  return Object.freeze({ schema, optional: false });
}

const NUMERIC_REFINEMENTS = new Set(["int", "min", "max", "over", "under"]);
const STRING_REFINEMENTS = new Set(["len", "minlen", "maxlen", "prefix", "suffix", "contains", "alphabet"]);
const COLLECTION_REFINEMENTS = new Set(["len", "minlen", "maxlen", "unique"]);

function decode_refined_primitive(kind: "number" | "string", operand: unknown, path: readonly (string | number)[], issues: HsonSchemaIssue[]): HsonSchemaDataSemanticNode | undefined {
  if (!is_object(operand)) { issue(issues, "INVALID_SCHEMA_EXPRESSION", [...path, kind], `\`${kind}\` refinement descriptor requires one object.`); return undefined; }
  if (Object.keys(operand).length === 0) { issue(issues, "INVALID_SCHEMA_EXPRESSION", [...path, kind], `\`${kind}\` refinement descriptor requires at least one approved member.`); return undefined; }
  const refinements = decode_refinements(kind, operand, [...path, kind], issues);
  return refinements === undefined ? undefined : Object.freeze({ kind, refinements });
}

function decode_collection_wrapper(kind: "array" | "tuple", operand: unknown, path: readonly (string | number)[], issues: HsonSchemaIssue[]): Readonly<{ content: unknown; refinements: readonly HsonSchemaRefinement[] }> | undefined {
  if (!is_object(operand)) return undefined;
  const refinementKeys = Object.keys(operand).filter((key) => COLLECTION_REFINEMENTS.has(key));
  if (refinementKeys.length === 0) return undefined;
  if (!("content" in operand)) { issue(issues, "INVALID_SCHEMA_EXPRESSION", [...path, kind], `Refined \`${kind}\` requires \`content\` for its existing ${kind === "array" ? "item Schema" : "item list"}.`); return Object.freeze({ content: undefined, refinements: Object.freeze([]) }); }
  const allowed = new Set(["content", "len", "minlen", "maxlen", ...(kind === "array" ? ["unique"] : [])]);
  for (const key of Object.keys(operand)) if (!allowed.has(key)) issue(issues, "UNKNOWN_SCHEMA_MEMBER", [...path, kind, key], `Unknown or illegal ${kind} refinement member ${JSON.stringify(key)}.`);
  const refinementInput: JsonObject = {};
  for (const key of refinementKeys) if (allowed.has(key)) refinementInput[key] = operand[key];
  const refinements = decode_refinements(kind, refinementInput, [...path, kind], issues) ?? Object.freeze([]);
  return Object.freeze({ content: operand.content, refinements });
}

function decode_refinements(domain: "number" | "string" | "array" | "tuple", input: JsonObject, path: readonly (string | number)[], issues: HsonSchemaIssue[]): readonly HsonSchemaRefinement[] | undefined {
  const issueCount = issues.length;
  const legal = domain === "number" ? NUMERIC_REFINEMENTS : domain === "string" ? STRING_REFINEMENTS : domain === "array" ? COLLECTION_REFINEMENTS : new Set(["len", "minlen", "maxlen"]);
  const refinements: HsonSchemaRefinement[] = [];
  let exactLength: number | undefined, minimumLength: number | undefined, maximumLength: number | undefined;
  for (const [member, value] of Object.entries(input)) {
    if (!legal.has(member)) { issue(issues, "UNKNOWN_SCHEMA_MEMBER", [...path, member], `Unknown or illegal ${domain} refinement member ${JSON.stringify(member)}.`); continue; }
    if (member === "int") {
      if (value !== true) issue(issues, "INVALID_SCHEMA_EXPRESSION", [...path, member], "`int` must be exactly true.");
      else refinements.push(Object.freeze({ member, rule: Object.freeze({ kind: "integer" }) }));
    } else if (["min", "max", "over", "under"].includes(member)) {
      if (typeof value !== "number" || !Number.isFinite(value)) issue(issues, "INVALID_SCHEMA_EXPRESSION", [...path, member], `\`${member}\` requires one finite Hson number.`);
      else refinements.push(Object.freeze({ member: member as "min" | "max" | "over" | "under", rule: Object.freeze({ kind: member === "min" || member === "over" ? "number-lower-bound" : "number-upper-bound", value, inclusive: member === "min" || member === "max" }) }));
    } else if (member === "prefix" || member === "suffix" || member === "contains") {
      if (typeof value !== "string") issue(issues, "INVALID_SCHEMA_EXPRESSION", [...path, member], `\`${member}\` requires one literal string.`);
      else refinements.push(Object.freeze({ member, rule: Object.freeze({ kind: "string-pattern", dialect: "literal-string", mode: member, pattern: value }) }));
    } else if (member === "alphabet") {
      if (typeof value !== "string") issue(issues, "INVALID_SCHEMA_EXPRESSION", [...path, member], "`alphabet` requires one literal string.");
      else if (has_duplicate_string_units(value)) issue(issues, "INVALID_SCHEMA_EXPRESSION", [...path, member], "`alphabet` must not contain duplicate string-iteration units.");
      else refinements.push(Object.freeze({ member, rule: Object.freeze({ kind: "string-repertoire", repertoire: value }) }));
    } else if (member === "unique") {
      if (value === true) refinements.push(Object.freeze({ member, rule: Object.freeze({ kind: "array-unique" }) }));
      else {
        const configured = decode_configured_unique(value, [...path, member], issues);
        if (configured !== undefined) refinements.push(Object.freeze({ member, rule: configured }));
      }
    } else {
      if (!Number.isSafeInteger(value) || (value as number) < 0) issue(issues, "INVALID_SCHEMA_EXPRESSION", [...path, member], `\`${member}\` requires one nonnegative safe integer.`);
      else if (member === "len") exactLength = value as number;
      else if (member === "minlen") minimumLength = value as number;
      else maximumLength = value as number;
    }
  }
  if (exactLength !== undefined && (minimumLength !== undefined || maximumLength !== undefined)) issue(issues, "INVALID_SCHEMA_EXPRESSION", path, "`len` cannot be combined with `minlen` or `maxlen`.");
  if (minimumLength !== undefined && maximumLength !== undefined && minimumLength > maximumLength) issue(issues, "INVALID_SCHEMA_EXPRESSION", path, "`minlen` must not exceed `maxlen`.");
  if (exactLength !== undefined || minimumLength !== undefined || maximumLength !== undefined) {
    const minimum = exactLength ?? minimumLength;
    const maximum = exactLength ?? maximumLength;
    const rule = Object.freeze({ kind: domain === "string" ? "string-length" : "collection-length", ...(minimum === undefined ? {} : { minimum }), ...(maximum === undefined ? {} : { maximum }) }) as CanonicalRefinementRule;
    refinements.push(Object.freeze({ member: exactLength !== undefined ? "len" : minimumLength !== undefined ? "minlen" : "maxlen", rule }));
  }
  if (domain === "number") {
    const lowers = refinements.filter((entry) => entry.rule.kind === "number-lower-bound").map((entry) => entry.rule).filter((rule): rule is Extract<CanonicalRefinementRule, { kind: "number-lower-bound" }> => rule.kind === "number-lower-bound");
    const uppers = refinements.filter((entry) => entry.rule.kind === "number-upper-bound").map((entry) => entry.rule).filter((rule): rule is Extract<CanonicalRefinementRule, { kind: "number-upper-bound" }> => rule.kind === "number-upper-bound");
    const lower = lowers.sort((left, right) => right.value - left.value || Number(left.inclusive) - Number(right.inclusive))[0];
    const upper = uppers.sort((left, right) => left.value - right.value || Number(left.inclusive) - Number(right.inclusive))[0];
    if (lower !== undefined && upper !== undefined && (lower.value > upper.value || lower.value === upper.value && (!lower.inclusive || !upper.inclusive))) issue(issues, "INVALID_SCHEMA_EXPRESSION", path, "Numeric refinement bounds admit no value.");
    if (input.int === true) {
      const first = lower === undefined ? Number.NEGATIVE_INFINITY : lower.inclusive ? Math.ceil(lower.value) : Math.floor(lower.value) + 1;
      const last = upper === undefined ? Number.POSITIVE_INFINITY : upper.inclusive ? Math.floor(upper.value) : Math.ceil(upper.value) - 1;
      if (first > last) issue(issues, "INVALID_SCHEMA_EXPRESSION", path, "Numeric refinement bounds admit no integer.");
    }
  }
  return issues.length > issueCount ? undefined : Object.freeze(refinements);
}

function decode_configured_unique(value: unknown, path: readonly (string | number)[], issues: HsonSchemaIssue[]): Extract<CanonicalRefinementRule, { kind: "array-unique-by-cases" }> | undefined {
  const issueCount = issues.length;
  if (!is_object(value)) {
    issue(issues, "INVALID_SCHEMA_EXPRESSION", path, "`unique` must be exactly true or one configured object with `by` and `cases`.");
    return undefined;
  }
  for (const key of Object.keys(value)) if (key !== "by" && key !== "cases") issue(issues, "UNKNOWN_SCHEMA_MEMBER", [...path, key], `Unknown configured unique member ${JSON.stringify(key)}.`);
  if (!is_valid_hson_data_name(value.by)) issue(issues, "INVALID_SCHEMA_EXPRESSION", [...path, "by"], "Configured `unique.by` requires one ordinary direct Hson data member name.");
  if (!Array.isArray(value.cases)) {
    issue(issues, "INVALID_SCHEMA_EXPRESSION", [...path, "cases"], "Configured `unique.cases` requires an array of [selector, keys] rows.");
    return undefined;
  }
  if (value.cases.length > CANONICAL_SCHEMA_FORMAT_LIMITS.maxUniqueCases) issue(issues, "INVALID_SCHEMA_EXPRESSION", [...path, "cases"], `Configured unique cases exceed the limit of ${CANONICAL_SCHEMA_FORMAT_LIMITS.maxUniqueCases}.`);
  const cases: Array<readonly [HsonSemanticPrimitive, readonly HsonSemanticPrimitive[]]> = [];
  const selectors: HsonSemanticPrimitive[] = [];
  let totalKeys = 0;
  value.cases.forEach((row, rowIndex) => {
    const rowPath = [...path, "cases", rowIndex];
    if (!Array.isArray(row) || row.length !== 2) { issue(issues, "INVALID_SCHEMA_EXPRESSION", rowPath, "Configured unique case must be exactly [selector, keys]."); return; }
    const selector = row[0];
    if (!is_exact_primitive(selector)) issue(issues, "INVALID_SCHEMA_EXPRESSION", [...rowPath, 0], "Configured unique selector must be an exact Hson primitive.");
    else if (selectors.some((prior) => ordered_projected_value_equal(prior, selector))) issue(issues, "INVALID_SCHEMA_EXPRESSION", [...rowPath, 0], "Configured unique selectors must not repeat under exact Hson equality.");
    else selectors.push(selector);
    if (!Array.isArray(row[1])) { issue(issues, "INVALID_SCHEMA_EXPRESSION", [...rowPath, 1], "Configured unique derived keys must be an array."); return; }
    const rawKeys = row[1];
    if (rawKeys.length > CANONICAL_SCHEMA_FORMAT_LIMITS.maxUniqueKeysPerCase) issue(issues, "INVALID_SCHEMA_EXPRESSION", [...rowPath, 1], `Configured unique case exceeds the per-case key limit of ${CANONICAL_SCHEMA_FORMAT_LIMITS.maxUniqueKeysPerCase}.`);
    totalKeys += rawKeys.length;
    const keys: HsonSemanticPrimitive[] = [];
    rawKeys.forEach((key, keyIndex) => {
      if (!is_exact_primitive(key)) issue(issues, "INVALID_SCHEMA_EXPRESSION", [...rowPath, 1, keyIndex], "Configured unique derived key must be an exact Hson primitive.");
      else if (keys.some((prior) => ordered_projected_value_equal(prior, key))) issue(issues, "INVALID_SCHEMA_EXPRESSION", [...rowPath, 1, keyIndex], "Configured unique derived keys must not repeat within one case.");
      else keys.push(key);
    });
    if (is_exact_primitive(selector) && Array.isArray(row[1])) cases.push(Object.freeze([selector, Object.freeze(keys)] as const));
  });
  if (totalKeys > CANONICAL_SCHEMA_FORMAT_LIMITS.maxUniqueRelationKeys) issue(issues, "INVALID_SCHEMA_EXPRESSION", [...path, "cases"], `Configured unique relation exceeds the total key limit of ${CANONICAL_SCHEMA_FORMAT_LIMITS.maxUniqueRelationKeys}.`);
  if (issues.length > issueCount || !is_valid_hson_data_name(value.by)) return undefined;
  return Object.freeze({ kind: "array-unique-by-cases", by: value.by, cases: Object.freeze(cases) });
}

function is_exact_primitive(value: unknown): value is HsonSemanticPrimitive {
  return value === null || typeof value === "string" || typeof value === "boolean" || (typeof value === "number" && Number.isFinite(value));
}

function has_duplicate_string_units(value: string): boolean {
  const seen = new Set<string>();
  for (const unit of value) {
    if (seen.has(unit)) return true;
    seen.add(unit);
  }
  return false;
}

const optionalMemberRanges = new WeakMap<HsonSchemaDataSemanticNode, HsonSchemaSourceRange>();
export function optional_schema_member_range(schema: HsonSchemaDataSemanticNode): HsonSchemaSourceRange | undefined {
  return optionalMemberRanges.get(schema);
}

function decode_object_descriptor(input: JsonObject, path: readonly (string | number)[], issues: HsonSchemaIssue[], ranges: Map<HsonSchemaRangedNode, HsonSchemaSourceRange>, source: HsonSchemaDefinitionSource, definitionNames: ReadonlySet<string>, referenceUses: HsonSchemaReferenceUse[]): HsonSchemaDataSemanticNode | undefined {
  const memberPath = [...path, "object"];
  if (!is_object(input.object)) {
    issue(issues, "INVALID_SCHEMA_EXPRESSION", memberPath, "`object` requires an ordered member map.");
    return undefined;
  }
  const members: { name: string; optional: boolean; schema: HsonSchemaDataSemanticNode }[] = [];
  for (const [name, value] of Object.entries(input.object)) {
    const decoded = decode_expression(value, [...memberPath, name], true, issues, ranges, source, definitionNames, referenceUses);
    if (decoded !== undefined) {
      if (decoded.optional && source.kind === "authored") {
        const range = source.range([...memberPath, name], "declaration");
        if (range?.accuracy === "exact") optionalMemberRanges.set(decoded.schema, range);
      }
      members.push(Object.freeze({ name, optional: decoded.optional, schema: decoded.schema }));
    }
  }
  const additional = "any" in input
    ? decode_expression(input.any, [...path, "any"], false, issues, ranges, source, definitionNames, referenceUses)?.schema
    : undefined;
  return Object.freeze({ kind: "object", members: Object.freeze(members), ...(additional === undefined ? {} : { additional }) });
}

function decode_document_element(input: JsonObject, path: readonly (string | number)[], rootDescriptor: boolean, issues: HsonSchemaIssue[], ranges: Map<HsonSchemaRangedNode, HsonSchemaSourceRange>, source: HsonSchemaDefinitionSource, definitionNames: ReadonlySet<string>, referenceUses: HsonSchemaReferenceUse[]): HsonSchemaDocumentElement | undefined {
  const allowed = new Set(rootDescriptor ? ["type", "defs", "tag", "attrs", "content"] : ["tag", "attrs", "content"]);
  for (const key of Object.keys(input)) if (!allowed.has(key)) issue(issues, "UNKNOWN_SCHEMA_MEMBER", [...path, key], `Unknown document Schema member ${JSON.stringify(key)}.`);
  if (rootDescriptor && input.type !== "document") issue(issues, "INVALID_ROOT", [...path, "type"], 'Document descriptor requires `type "document"`.');
  if (typeof input.tag !== "string" || input.tag.length === 0 || input.tag.startsWith("_hson_")) issue(issues, "INVALID_SCHEMA_EXPRESSION", [...path, "tag"], "Document `tag` requires one ordinary exact tag string.");
  let attrs: readonly HsonSchemaDocumentAttr[] = Object.freeze([]);
  let attrsExact = false;
  if ("attrs" in input) {
    const decoded = decode_document_attrs(input.attrs, [...path, "attrs"], issues, ranges, source, definitionNames, referenceUses);
    if (decoded !== undefined) { attrs = decoded.attrs; attrsExact = decoded.closed; }
  }
  const content = "content" in input
    ? decode_document_content(input.content, [...path, "content"], issues, ranges, source, definitionNames, referenceUses)
    : Object.freeze({ kind: "document-broad" as const });
  if (typeof input.tag !== "string" || input.tag.length === 0 || input.tag.startsWith("_hson_") || content === undefined) return undefined;
  const schema = Object.freeze({ kind: "document-element", tag: input.tag, attrs, attrsExact, content } as const);
  bind_range(schema, path, ranges, source);
  return schema;
}

function decode_document_schema(input: JsonObject, path: readonly (string | number)[], issues: HsonSchemaIssue[], ranges: Map<HsonSchemaRangedNode, HsonSchemaSourceRange>, source: HsonSchemaDefinitionSource, definitionNames: ReadonlySet<string>, referenceUses: HsonSchemaReferenceUse[]): HsonSchemaDocument | undefined {
  let content: HsonSchemaDocumentContent | undefined;
  if ("tag" in input) {
    const element = decode_document_element(input, path, true, issues, ranges, source, definitionNames, referenceUses);
    if (element !== undefined) content = Object.freeze({ kind: "document-sequence", items: Object.freeze([element]) });
  } else {
    const allowed = new Set(["type", "defs", "content"]);
    for (const key of Object.keys(input)) if (!allowed.has(key)) issue(issues, "UNKNOWN_SCHEMA_MEMBER", [...path, key], `Unknown document Schema member ${JSON.stringify(key)}.`);
    if (input.type !== "document") issue(issues, "INVALID_ROOT", [...path, "type"], 'Document descriptor requires `type "document"`.');
    content = "content" in input
      ? decode_document_content(input.content, [...path, "content"], issues, ranges, source, definitionNames, referenceUses)
      : Object.freeze({ kind: "document-broad" as const });
  }
  if (content === undefined) return undefined;
  const schema = Object.freeze({ kind: "document", content } as const);
  bind_range(schema, path, ranges, source);
  return schema;
}

function decode_document_attrs(input: unknown, path: readonly (string | number)[], issues: HsonSchemaIssue[], ranges: Map<HsonSchemaRangedNode, HsonSchemaSourceRange>, source: HsonSchemaDefinitionSource, definitionNames: ReadonlySet<string>, referenceUses: HsonSchemaReferenceUse[]): Readonly<{ attrs: readonly HsonSchemaDocumentAttr[]; closed: boolean }> | undefined {
  if (!is_object(input)) { issue(issues, "INVALID_SCHEMA_EXPRESSION", path, "`attrs` requires one descriptor object."); return undefined; }
  for (const key of Object.keys(input)) if (key !== "props" && key !== "closed") issue(issues, "UNKNOWN_SCHEMA_MEMBER", [...path, key], `Unknown attrs descriptor member ${JSON.stringify(key)}.`);
  if (!("props" in input) || !is_object(input.props)) { issue(issues, "INVALID_SCHEMA_EXPRESSION", [...path, "props"], "`attrs.props` requires one object of candidate attribute Schemas."); return undefined; }
  if (input.closed !== undefined && typeof input.closed !== "boolean") issue(issues, "INVALID_SCHEMA_EXPRESSION", [...path, "closed"], "`attrs.closed` must be boolean when present.");
  const attrs: HsonSchemaDocumentAttr[] = [];
  for (const [name, value] of Object.entries(input.props)) {
    if (!is_public_attr_name(name)) { issue(issues, "INVALID_SCHEMA_EXPRESSION", [...path, "props", name], `Invalid public attribute name ${JSON.stringify(name)}.`); continue; }
    const decoded = decode_attr_expression(value, [...path, "props", name], issues, ranges, source, definitionNames, referenceUses);
    if (decoded !== undefined) attrs.push(Object.freeze({ name, ...decoded }));
  }
  return Object.freeze({ attrs: Object.freeze(attrs), closed: input.closed === true });
}

function decode_attr_expression(input: unknown, path: readonly (string | number)[], issues: HsonSchemaIssue[], ranges: Map<HsonSchemaRangedNode, HsonSchemaSourceRange>, source: HsonSchemaDefinitionSource, definitionNames: ReadonlySet<string>, referenceUses: HsonSchemaReferenceUse[]): Readonly<{ optional: boolean } & (Readonly<{ flag: true }> | Readonly<{ flag: false; schema: HsonSchemaDataSemanticNode }>)> | undefined {
  if (input === "flag") return Object.freeze({ optional: false, flag: true });
  if (is_object(input) && Object.keys(input).length === 1 && "optional" in input) {
    const inner = decode_attr_expression(input.optional, [...path, "optional"], issues, ranges, source, definitionNames, referenceUses);
    if (inner === undefined) return undefined;
    if (inner.optional) { issue(issues, "ILLEGAL_OPTIONAL", path, "Nested `optional` is not supported."); return undefined; }
    return inner.flag ? Object.freeze({ optional: true, flag: true }) : Object.freeze({ optional: true, flag: false, schema: inner.schema });
  }
  const decoded = decode_expression(input, path, false, issues, ranges, source, definitionNames, referenceUses);
  if (decoded === undefined) return undefined;
  if (decoded.schema.kind !== "string" && decoded.schema.kind !== "ref" && !(decoded.schema.kind === "exact" && typeof decoded.schema.value === "string")) {
    issue(issues, "INVALID_SCHEMA_EXPRESSION", path, "Authored valued attrs support `string` and exact strings in this document slice; canonical Hson stores authored attr values as strings.");
    return undefined;
  }
  return Object.freeze({ optional: false, flag: false, schema: decoded.schema });
}

function decode_document_content(input: unknown, path: readonly (string | number)[], issues: HsonSchemaIssue[], ranges: Map<HsonSchemaRangedNode, HsonSchemaSourceRange>, source: HsonSchemaDefinitionSource, definitionNames: ReadonlySet<string>, referenceUses: HsonSchemaReferenceUse[]): HsonSchemaDocumentContent | undefined {
  if (input === "empty") return Object.freeze({ kind: "document-empty" });
  if (input === "string") return Object.freeze({ kind: "document-string-content" });
  if (!is_object(input)) {
    issue(issues, "INVALID_SCHEMA_EXPRESSION", path, '`content` must be exactly "empty", "string", `<sequence [...]>`, or `<repeat <...>>`.');
    return undefined;
  }
  if ("repeat" in input) {
    for (const key of Object.keys(input)) if (key !== "repeat" && key !== "count") issue(issues, "UNKNOWN_SCHEMA_MEMBER", [...path, key], `Unknown repeat descriptor member ${JSON.stringify(key)}.`);
    let count: number | undefined;
    if ("count" in input) {
      if (!Number.isSafeInteger(input.count) || (input.count as number) < 0) issue(issues, "INVALID_SCHEMA_EXPRESSION", [...path, "count"], "`count` requires one nonnegative safe integer.");
      else count = input.count as number;
    }
    const item = decode_document_item(input.repeat, [...path, "repeat"], issues, ranges, source, definitionNames, referenceUses);
    if (item === undefined) return undefined;
    const schema = Object.freeze({ kind: "document-repeat", item, ...(count === undefined ? {} : { count }) } as const);
    bind_range(schema, path, ranges, source);
    return schema;
  }
  if (Object.keys(input).length !== 1 || !("sequence" in input) || !Array.isArray(input.sequence)) {
    issue(issues, "INVALID_SCHEMA_EXPRESSION", path, '`content` must be exactly "empty", "string", `<sequence [...]>`, or `<repeat <...>>`.');
    return undefined;
  }
  const items: HsonSchemaDocumentItem[] = [];
  input.sequence.forEach((item, index) => {
    const decoded = decode_document_item(item, [...path, "sequence", index], issues, ranges, source, definitionNames, referenceUses);
    if (decoded !== undefined) items.push(decoded);
  });
  return Object.freeze({ kind: "document-sequence", items: Object.freeze(items) });
}

function decode_document_item(input: unknown, path: readonly (string | number)[], issues: HsonSchemaIssue[], ranges: Map<HsonSchemaRangedNode, HsonSchemaSourceRange>, source: HsonSchemaDefinitionSource, definitionNames: ReadonlySet<string>, referenceUses: HsonSchemaReferenceUse[]): HsonSchemaDocumentItem | undefined {
  if (input === "string") {
    issue(issues, "INVALID_SCHEMA_EXPRESSION", path, "Mixed/string document items are not representable by the current Hson document grammar; use exact `content \"string\"` for textual content.");
    return undefined;
  }
  if (is_ref_descriptor(input)) {
    const name = input.ref;
    if (typeof name !== "string" || name.length === 0) issue(issues, "INVALID_REFERENCE", [...path, "ref"], "`ref` requires exactly one literal definition-name string.");
    else {
      if (!definitionNames.has(name)) issue(issues, "INVALID_REFERENCE", [...path, "ref"], `Unknown local Schema definition ${JSON.stringify(name)}.`);
      const schema = Object.freeze({ kind: "document-ref", name } as const);
      bind_range(schema, path, ranges, source);
      referenceUses.push(Object.freeze({ name, schema, range: source.range([...path, "ref"], "reference") ?? ranges.get(schema) ?? source.sourceRange }));
      return schema;
    }
    return undefined;
  }
  if (!is_object(input)) {
    issue(issues, "INVALID_SCHEMA_EXPRESSION", path, "Document item must be an exact element descriptor or `ref`.");
    return undefined;
  }
  return decode_document_element(input, path, false, issues, ranges, source, definitionNames, referenceUses);
}

export function lower_hson_schema_semantic(root: HsonSchemaSemanticNode, definitions: readonly HsonSchemaDefinition[] = Object.freeze([])): CanonicalSchemaGraph {
  return lower_hson_schema_semantic_with_sources(root, definitions).graph;
}

function lower_hson_schema_semantic_with_sources(root: HsonSchemaSemanticNode, definitions: readonly HsonSchemaDefinition[]): Readonly<{ graph: CanonicalSchemaGraph; sources: readonly HsonSchemaRangedNode[] }> {
  const nodes: CanonicalSchemaNode[] = [];
  const sources: HsonSchemaRangedNode[] = [];
  const byName = new Map(definitions.map((definition) => [definition.name, definition]));
  const loweredDefinitions = new Map<string, number>();
  const reserve = (source: HsonSchemaRangedNode): number => { const ref = nodes.length; nodes.push({ kind: "projected-null" }); sources.push(source); return ref; };
  // Allocate children at visitation time so a shared target keeps its original
  // first-discovery index even when a prior sibling reaches it transitively.
  const lower = (rootSchema: HsonSchemaDataSemanticNode): number => {
    const pending: (() => void)[] = [];
    function allocate(schema: HsonSchemaDataSemanticNode, optional = false): number {
      const ref = reserve(schema);
      pending.push(() => {
        if (optional) nodes[ref] = { kind: "projected-optional", base: allocate(schema) };
        else expand(schema, ref);
      });
      return ref;
    }
    function expand(schema: HsonSchemaDataSemanticNode, ref: number): void {
      if ("refinements" in schema) for (const refinement of schema.refinements) {
        const base = reserve(schema);
        nodes[ref] = { kind: "projected-refinement", base, rule: refinement.rule, label: refinement.member };
        ref = base;
      }
      switch (schema.kind) {
        case "string": case "number": case "boolean": case "null": case "any":
          nodes[ref] = { kind: `projected-${schema.kind}` }; break;
        case "exact":
          nodes[ref] = schema.value === null ? { kind: "projected-null" } : { kind: "projected-literal", values: [schema.value] }; break;
        case "array":
          nodes[ref] = { kind: "projected-array", item: allocate(schema.item) }; break;
        case "object": {
          const properties: [string, number][] = [];
          const { additional } = schema;
          nodes[ref] = { kind: "projected-object", exact: additional === undefined, properties };
          // The stack visits each named subtree before discovering the wildcard.
          if (additional !== undefined && additional.kind !== "any") pending.push(() => {
            nodes[ref] = { kind: "projected-object", exact: false, properties, additional: allocate(additional) };
          });
          for (const member of schema.members.slice().reverse()) {
            pending.push(() => properties.push([member.name, allocate(member.schema, member.optional)]));
          }
          break;
        }
        case "tuple": case "union": {
          const children: number[] = [];
          nodes[ref] = schema.kind === "tuple" ? { kind: "projected-tuple", items: children } : { kind: "projected-union", choices: children };
          const schemas = schema.kind === "tuple" ? schema.items : schema.choices;
          for (const child of schemas.slice().reverse()) pending.push(() => children.push(allocate(child)));
          break;
        }
        case "ref": {
          let target = loweredDefinitions.get(schema.name);
          if (target === undefined) {
            const definition = byName.get(schema.name);
            if (!definition || definition.schema.kind === "document-element") throw new Error(`Invalid projected definition reference ${JSON.stringify(schema.name)}.`);
            target = allocate(definition.schema);
            loweredDefinitions.set(schema.name, target);
          }
          nodes[ref] = { kind: "projected-ref", target };
          break;
        }
      }
    }
    const result = allocate(rootSchema);
    while (pending.length) pending.pop()!();
    return result;
  };
  // Reserve at first discovery and defer expansion in depth-first order. This
  // preserves graph indices and shared targets without using the JS call stack.
  const documentWork: (() => void)[] = [];
  function lowerDocumentItem(item: HsonSchemaDocumentItem, source: HsonSchemaRangedNode): number {
    if (item.kind === "document-string") { const ref = reserve(source); nodes[ref] = { kind: "document-text" }; return ref; }
    if (item.kind === "document-ref") return lowerDocumentDefinition(item.name);
    return lowerDocumentElement(item);
  }
  function lowerDocumentContent(content: HsonSchemaDocumentContent, source: HsonSchemaRangedNode): number {
    const ref = reserve(content.kind === "document-repeat" ? content : source);
    documentWork.push(() => {
      if (content.kind === "document-broad") nodes[ref] = { kind: "document-broad-content" };
      else if (content.kind === "document-empty") nodes[ref] = { kind: "document-sequence", items: Object.freeze([]) };
      else if (content.kind === "document-string-content") {
        const text = reserve(source); nodes[text] = { kind: "document-text" };
        nodes[ref] = { kind: "document-sequence", items: Object.freeze([text]) };
      } else if (content.kind === "document-sequence") {
        const items: number[] = [];
        nodes[ref] = { kind: "document-sequence", items };
        documentWork.push(() => { nodes[ref] = { kind: "document-sequence", items: Object.freeze(items) }; });
        for (const item of content.items.slice().reverse()) documentWork.push(() => { items.push(lowerDocumentItem(item, source)); });
      } else {
        const item = lowerDocumentItem(content.item, source);
        nodes[ref] = { kind: "document-repeat", item, ...(content.count === undefined ? {} : { count: content.count }) };
      }
    });
    return ref;
  }
  function lowerDocumentElement(element: HsonSchemaDocumentElement): number {
    const ref = reserve(element);
    documentWork.push(() => lowerDocumentElementInto(element, ref));
    return ref;
  }
  function lowerDocumentDefinition(name: string): number {
    const existing = loweredDefinitions.get(name);
    if (existing !== undefined) return existing;
    const definition = byName.get(name);
    if (definition === undefined || definition.schema.kind !== "document-element") throw new Error(`Invalid document definition reference ${JSON.stringify(name)}.`);
    const ref = reserve(definition.schema);
    loweredDefinitions.set(name, ref);
    const element = definition.schema;
    documentWork.push(() => lowerDocumentElementInto(element, ref));
    return ref;
  }
  function lowerDocumentElementInto(element: HsonSchemaDocumentElement, ref: number): void {
    let attrsRef: number | undefined;
    if (element.attrs.length > 0 || element.attrsExact) {
      attrsRef = reserve(element);
      nodes[attrsRef] = { kind: "document-attrs", exact: element.attrsExact, properties: Object.freeze(element.attrs.map((attr) => attr.flag
        ? Object.freeze({ name: attr.name, optional: attr.optional, flag: true } as const)
        : Object.freeze({ name: attr.name, optional: attr.optional, flag: false, value: lower(attr.schema) } as const))) };
    }
    const content = lowerDocumentContent(element.content, element);
    nodes[ref] = { kind: "document-element", tag: element.tag, ...(attrsRef === undefined ? {} : { attrs: attrsRef }), content };
  }
  if (root.kind === "document") {
    const documentRoot = reserve(root);
    const content = lowerDocumentContent(root.content, root);
    nodes[documentRoot] = { kind: "document-root", content };
    while (documentWork.length) documentWork.pop()!();
    return { graph: { format: CANONICAL_SCHEMA_FORMAT, capabilities: { documentRoot }, nodes: Object.freeze(nodes) }, sources: Object.freeze(sources) };
  }
  if (root.kind === "document-element") {
    const documentRoot = reserve(root);
    const content = reserve(root);
    const item = lowerDocumentElement(root);
    nodes[content] = { kind: "document-sequence", items: Object.freeze([item]) };
    nodes[documentRoot] = { kind: "document-root", content };
    while (documentWork.length) documentWork.pop()!();
    return { graph: { format: CANONICAL_SCHEMA_FORMAT, capabilities: { documentRoot }, nodes: Object.freeze(nodes) }, sources: Object.freeze(sources) };
  }
  const projectedRoot = lower(root);
  return { graph: { format: CANONICAL_SCHEMA_FORMAT, capabilities: { projectedRoot }, nodes: Object.freeze(nodes) }, sources: Object.freeze(sources) };
}

function validate_reference_capabilities(root: HsonSchemaSemanticNode | undefined, definitions: readonly HsonSchemaDefinition[], uses: readonly HsonSchemaReferenceUse[], issues: HsonSchemaIssue[]): void {
  if (root === undefined) return;
  const byName = new Map(definitions.map((definition) => [definition.name, definition.schema]));
  for (const use of uses) {
    const target = byName.get(use.name);
    if (target === undefined) continue; // The decoder already owns unresolved-ref diagnostics.
    const compatible = use.schema.kind === "ref" ? target !== undefined && target.kind !== "document-element" : target?.kind === "document-element";
    if (!compatible) issues.push(Object.freeze({ code: "INVALID_REFERENCE", path: Object.freeze([]), message: `Definition ${JSON.stringify(use.name)} does not provide the ${use.schema.kind === "ref" ? "data" : "document-item"} capability required at this ref.`, range: use.range }));
  }
}

function validate_document_attr_capabilities(root: HsonSchemaSemanticNode | undefined, definitions: readonly HsonSchemaDefinition[], ranges: ReadonlyMap<HsonSchemaRangedNode, HsonSchemaSourceRange>, issues: HsonSchemaIssue[]): void {
  if (root === undefined) return;
  const byName = new Map(definitions.map((definition) => [definition.name, definition.schema]));
  const attrCompatible = (input: HsonSchemaDataSemanticNode): boolean | undefined => {
    const seen = new Set<string>();
    let schema = input;
    while (schema.kind === "ref") {
      if (seen.has(schema.name)) return undefined;
      seen.add(schema.name);
      const target = byName.get(schema.name);
      if (target === undefined || target.kind === "document-element") return undefined;
      schema = target;
    }
    return schema.kind === "string" || schema.kind === "exact" && typeof schema.value === "string";
  };
  const seenElements = new Set<HsonSchemaDocumentElement>();
  const pending: HsonSchemaDocumentItem[] = [];
  const enqueueContent = (content: HsonSchemaDocumentContent): void => {
    const items = content.kind === "document-sequence" ? content.items : content.kind === "document-repeat" ? [content.item] : [];
    for (let index = items.length - 1; index >= 0; index--) pending.push(items[index]!);
  };
  const visitPending = (reportUnknown: boolean): void => {
    while (pending.length) {
      const item = pending.pop()!;
      const target = item.kind === "document-ref" ? byName.get(item.name) : item;
      if (target?.kind !== "document-element" || seenElements.has(target)) continue;
      seenElements.add(target);
      for (const attr of target.attrs) if (!attr.flag) {
        const compatible = attrCompatible(attr.schema);
        if (compatible === false || compatible === undefined && reportUnknown) {
          const range = ranges.get(attr.schema);
          issues.push(Object.freeze({ code: "INVALID_REFERENCE", path: Object.freeze([]), message: "Authored valued attrs require a string-capable Schema, including through `ref`.", ...(range === undefined ? {} : { range }) }));
        }
      }
      enqueueContent(target.content);
    }
  };
  if (root.kind === "document") enqueueContent(root.content);
  visitPending(true);
  // Definitions are authored contracts even when excluded from the issued root.
  // Reuse the same visited set so a reachable definition is checked only once.
  for (const definition of definitions) if (definition.schema.kind === "document-element") {
    pending.push(definition.schema);
    visitPending(false);
  }
}

type UnionValidationWork = { used: number; comparisons: number; exhausted: boolean; accountUnionWork?: () => void };

function charge_union_work(work: UnionValidationWork): boolean {
  if (work.used >= CANONICAL_SCHEMA_EVALUATOR_LIMITS.maxUnionWork) {
    work.exhausted = true;
    return false;
  }
  work.accountUnionWork?.();
  work.used += 1;
  return true;
}

function validate_unions(root: HsonSchemaSemanticNode, definitions: ReadonlyMap<string, HsonSchemaDefinition["schema"]>, ranges: ReadonlyMap<HsonSchemaRangedNode, HsonSchemaSourceRange>, work: UnionValidationWork, issues: HsonSchemaIssue[]): void {
  const seen = new Set<HsonSchemaSemanticNode>();
  const visitData = (schema: HsonSchemaDataSemanticNode): void => {
    if (work.exhausted) return;
    if (seen.has(schema)) return; seen.add(schema);
    if (schema.kind === "union") {
      const range = ranges.get(schema);
      const workLimit = (directPairsOnly: boolean): void => {
        work.exhausted = true;
        issues.push(Object.freeze({ code: "INVALID_UNION", path: Object.freeze([]),
          message: directPairsOnly
            ? `Union distinguishability work exceeds ${CANONICAL_SCHEMA_EVALUATOR_LIMITS.maxUnionWork} branch comparisons.`
            : `Union distinguishability analysis exceeds the Schema compilation work limit of ${CANONICAL_SCHEMA_EVALUATOR_LIMITS.maxUnionWork}.`,
          ...(range === undefined ? {} : { range }) }));
      };
      for (let leftIndex = 0; leftIndex < schema.choices.length; leftIndex += 1) {
        const left = schema.choices[leftIndex];
        if (left === undefined) continue;
        for (let rightIndex = leftIndex + 1; rightIndex < schema.choices.length; rightIndex += 1) {
          const right = schema.choices[rightIndex];
          if (right === undefined) continue;
          if (!charge_union_work(work)) { workLimit(work.comparisons === work.used); return; }
          work.comparisons += 1;
          const result = distinguishable(left, right, definitions, work);
          if (result === "work-limit") { workLimit(false); return; }
          if (!result) {
            const label = (branch: HsonSchemaDataSemanticNode, index: number): string => `${index + 1}${branch.kind === "ref" ? ` (${JSON.stringify(branch.name)})` : ""}`;
            issues.push(Object.freeze({ code: "INVALID_UNION", path: Object.freeze([]), message: `Union branches ${label(left, leftIndex)} and ${label(right, rightIndex)} cannot be proven distinguishable.`, ...(range === undefined ? {} : { range }) }));
            return;
          }
        }
      }
      schema.choices.forEach(visitData);
    } else if (schema.kind === "object") {
      schema.members.forEach(member => visitData(member.schema));
      if (schema.additional !== undefined) visitData(schema.additional);
    } else if (schema.kind === "array") visitData(schema.item);
    else if (schema.kind === "tuple") schema.items.forEach(visitData);
  };
  const visitDocument = (element: HsonSchemaDocumentElement): void => {
    if (seen.has(element)) return; seen.add(element);
    element.attrs.forEach((attr) => { if (!attr.flag) visitData(attr.schema); });
    const items = element.content.kind === "document-sequence" ? element.content.items : element.content.kind === "document-repeat" ? [element.content.item] : [];
    items.forEach((item) => { if (item.kind === "document-element") visitDocument(item); });
  };
  if (root.kind === "document") {
    const items = root.content.kind === "document-sequence" ? root.content.items : root.content.kind === "document-repeat" ? [root.content.item] : [];
    items.forEach((item) => { if (item.kind === "document-element") visitDocument(item); });
  } else if (root.kind === "document-element") visitDocument(root);
  else visitData(root);
}

type FinitePrimitive = string | number | boolean | null;
type FiniteDomainFrame =
  | Readonly<{ kind: "value"; schema: HsonSchemaDataSemanticNode }>
  | Readonly<{ kind: "choices"; choices: readonly HsonSchemaDataSemanticNode[]; index: number }>
  | Readonly<{ kind: "leave-ref"; name: string }>;

function finite_primitive_domain(root: HsonSchemaDataSemanticNode, byName: ReadonlyMap<string, HsonSchemaDefinition["schema"]>, work: UnionValidationWork): readonly FinitePrimitive[] | undefined | "work-limit" {
  const domain: FinitePrimitive[] = [];
  const activeRefs = new Set<string>();
  const frames: FiniteDomainFrame[] = [{ kind: "value", schema: root }];
  while (frames.length > 0) {
    if (!charge_union_work(work)) return "work-limit";
    const frame = frames.pop();
    if (frame === undefined) return undefined;
    if (frame.kind === "leave-ref") { activeRefs.delete(frame.name); continue; }
    if (frame.kind === "choices") {
      const choice = frame.choices[frame.index];
      if (choice === undefined) return undefined;
      if (frame.index + 1 < frame.choices.length) frames.push({ kind: "choices", choices: frame.choices, index: frame.index + 1 });
      frames.push({ kind: "value", schema: choice });
      continue;
    }
    const value = frame.schema;
    if (value.kind === "exact") { domain.push(value.value); continue; }
    if (value.kind === "null") { domain.push(null); continue; }
    if (value.kind === "union") {
      frames.push({ kind: "choices", choices: value.choices, index: 0 });
      continue;
    }
    if (value.kind !== "ref" || activeRefs.has(value.name)) return undefined;
    const target = byName.get(value.name);
    if (target === undefined || target.kind === "document-element") return undefined;
    activeRefs.add(value.name);
    frames.push({ kind: "leave-ref", name: value.name }, { kind: "value", schema: target });
  }
  return domain;
}

function distinguishable(left: HsonSchemaDataSemanticNode, right: HsonSchemaDataSemanticNode, byName: ReadonlyMap<string, HsonSchemaDefinition["schema"]>, work: UnionValidationWork): boolean | "work-limit" {
  const dereference = (value: HsonSchemaDataSemanticNode): HsonSchemaDataSemanticNode | "work-limit" => {
    const seen = new Set<string>();
    while (value.kind === "ref" && !seen.has(value.name)) {
      if (!charge_union_work(work)) return "work-limit";
      seen.add(value.name);
      const target = byName.get(value.name);
      if (target === undefined || target.kind === "document-element") break;
      value = target;
    }
    return value;
  };
  const dereferencedLeft = dereference(left), dereferencedRight = dereference(right);
  if (dereferencedLeft === "work-limit" || dereferencedRight === "work-limit") return "work-limit";
  left = dereferencedLeft; right = dereferencedRight;
  const finite = (value: HsonSchemaDataSemanticNode): boolean => value.kind === "exact" || value.kind === "null" || value.kind === "union";
  if (finite(left) && finite(right)) {
    if (left.kind !== "union" && right.kind !== "union") {
      const leftValue = left.kind === "exact" ? left.value : null;
      const rightValue = right.kind === "exact" ? right.value : null;
      return !ordered_projected_value_equal(leftValue, rightValue);
    }
    const leftDomain = finite_primitive_domain(left, byName, work);
    if (leftDomain === "work-limit") return "work-limit";
    const rightDomain = finite_primitive_domain(right, byName, work);
    if (rightDomain === "work-limit") return "work-limit";
    if (leftDomain !== undefined && rightDomain !== undefined) {
      // Set uses SameValueZero, so keep -0 distinct from +0 as the canonical equality rule does.
      const negativeZero = Symbol("negative zero");
      const key = (value: FinitePrimitive): FinitePrimitive | typeof negativeZero => typeof value === "number" && Object.is(value, -0) ? negativeZero : value;
      const leftValues = new Set<FinitePrimitive | typeof negativeZero>();
      for (const value of leftDomain) {
        if (!charge_union_work(work)) return "work-limit";
        leftValues.add(key(value));
      }
      for (const value of rightDomain) {
        if (!charge_union_work(work)) return "work-limit";
        if (leftValues.has(key(value))) return false;
      }
      return true;
    }
  }
  const primitive = (value: HsonSchemaDataSemanticNode): string | undefined => value.kind === "exact"
    ? value.value === null ? "null" : typeof value.value
    : ["string", "number", "boolean", "null"].includes(value.kind) ? value.kind : undefined;
  const a = primitive(left), b = primitive(right);
  if (a !== undefined || b !== undefined) return a !== undefined && b !== undefined && a !== b;
  if (left.kind !== "object" || right.kind !== "object") return false;
  for (const member of left.members) {
    if (member.optional || member.schema.kind !== "exact" || typeof member.schema.value !== "string") continue;
    const other = right.members.find((candidate) => candidate.name === member.name);
    if (other !== undefined && !other.optional && other.schema.kind === "exact" && typeof other.schema.value === "string" && other.schema.value !== member.schema.value) return true;
  }
  return false;
}

function is_object(value: unknown): value is JsonObject { return typeof value === "object" && value !== null && !Array.isArray(value); }
function is_ref_descriptor(value: unknown): value is Readonly<{ ref: unknown }> { return is_object(value) && Object.keys(value).length === 1 && "ref" in value; }
function is_primitive(value: unknown): value is string | number | boolean | null { return value === null || typeof value === "string" || typeof value === "boolean" || (typeof value === "number" && Number.isFinite(value)); }
function issue(issues: HsonSchemaIssue[], code: HsonSchemaIssueCode, path: readonly (string | number)[], message: string): void { issues.push(Object.freeze({ code, path: Object.freeze([...path]), message })); }
function failure(code: HsonSchemaIssueCode, path: readonly (string | number)[], message: string, range?: HsonSchemaSourceRange): HsonSchemaCompilation {
  return Object.freeze({ ok: false, issues: Object.freeze([Object.freeze({ code, path: Object.freeze([...path]), message, ...(range === undefined ? {} : { range }) })]) });
}
function bind_range(schema: HsonSchemaRangedNode, path: readonly (string | number)[], ranges: Map<HsonSchemaRangedNode, HsonSchemaSourceRange>, source: HsonSchemaDefinitionSource): void {
  ranges.set(schema, source_range(path, "coverage", source));
}
function source_range(path: readonly (string | number)[], role: HsonSchemaSourceRole, source: HsonSchemaDefinitionSource): HsonSchemaSourceRange {
  return source.range(path, role) ?? (source.kind === "authored" ? authored_anchor(path, source) : source.sourceRange);
}
function authored_anchor(path: readonly (string | number)[], source: HsonSchemaDefinitionSource): HsonSchemaSourceRange {
  for (let length = path.length; length >= 0; length -= 1) {
    const coverage = source.range(path.slice(0, length), "coverage");
    if (coverage !== undefined) return schema_source_span(coverage, "anchor");
  }
  return schema_source_span(source.sourceRange, "anchor");
}
function diagnostic_range(path: readonly (string | number)[], source: HsonSchemaDefinitionSource): HsonSchemaSourceRange | undefined {
  return source.range(path, "diagnostic") ?? (source.kind === "authored" ? authored_anchor(path, source) : undefined);
}

function hson_schema_symbols(definitions: readonly HsonSchemaDefinition[], uses: readonly HsonSchemaReferenceUse[]): HsonSchemaSymbolTable {
  const byName = new Map<string, HsonSchemaDefinitionSymbol>();
  for (const definition of definitions) {
    const id = `definition:${definition.range.start}:${definition.range.end}`;
    byName.set(definition.name, Object.freeze({
      id,
      name: definition.name,
      declarationRange: definition.range,
      capability: definition.schema.kind === "document-element" ? "document-item" : "data",
      referenceRanges: Object.freeze([]),
    }));
  }
  const references = uses.map((use): HsonSchemaReferenceSymbol => {
    const target = byName.get(use.name);
    return Object.freeze({
      name: use.name,
      range: use.range,
      requiredCapability: use.schema.kind === "document-ref" ? "document-item" : "data",
      ...(target === undefined ? {} : { targetId: target.id }),
    });
  });
  const definitionsWithReferences = [...byName.values()].map((definition): HsonSchemaDefinitionSymbol => Object.freeze({
    ...definition,
    referenceRanges: Object.freeze(references.filter(reference => reference.targetId === definition.id).map(reference => reference.range)),
  }));
  return Object.freeze({ definitions: Object.freeze(definitionsWithReferences), references: Object.freeze(references) });
}
function with_issue_range(value: HsonSchemaIssue, source: HsonSchemaDefinitionSource): HsonSchemaIssue {
  if (value.range !== undefined) return value;
  const range = diagnostic_range(value.path, source);
  return range === undefined ? value : Object.freeze({ ...value, range });
}

function count_recursive_sccs(graph: VerifiedCanonicalSchemaGraph): number {
  const edges = graph.nodes.map((node): readonly number[] => {
    switch (node.kind) {
      case "projected-object": {
        const children = node.properties.map((pair) => pair[1]);
        if (node.additional !== undefined) children.push(node.additional);
        return children;
      }
      case "projected-array": return node.item === undefined ? [] : [node.item];
      case "projected-tuple": case "document-sequence": return node.items;
      case "projected-record": return [node.value];
      case "projected-union": case "document-item-union": case "document-content-union": return node.choices;
      case "projected-optional": case "projected-nullable": case "projected-refinement": return [node.base];
      case "projected-ref": return [node.target];
      case "document-element": return [node.attrs, node.content].filter((value): value is number => value !== undefined);
      case "document-repeat": return [node.item];
      case "document-root": return [node.content];
      case "document-attrs": return node.properties.flatMap((property) => property.flag ? [] : [property.value]);
      default: return [];
    }
  });
  let next = 0, count = 0;
  const indices = new Int32Array(edges.length); indices.fill(-1);
  const low = new Int32Array(edges.length), stack: number[] = [];
  const active = new Set<number>();
  const frames: { node: number; edge: number }[] = [];
  function enter(node: number): void {
    indices[node] = low[node] = next++;
    stack.push(node);
    active.add(node);
    frames.push({ node, edge: 0 });
  }
  for (let root = 0; root < edges.length; root++) {
    if (indices[root] !== -1) continue;
    enter(root);
    while (frames.length) {
      const frame = frames[frames.length - 1]!;
      const node = frame.node;
      const child = edges[node]![frame.edge++];
      if (child !== undefined) {
        if (indices[child] === -1) enter(child);
        else if (active.has(child)) low[node] = Math.min(low[node]!, indices[child]!);
        continue;
      }
      frames.pop();
      const parent = frames.at(-1);
      if (parent) low[parent.node] = Math.min(low[parent.node]!, low[node]!);
      if (low[node] !== indices[node]) continue;
      let size = 0, member: number;
      do {
        member = stack.pop()!;
        active.delete(member);
        size++;
      } while (member !== node);
      if (size > 1 || edges[node]!.includes(node)) count++;
    }
  }
  return count;
}

function build_bootstrap(): VerifiedCanonicalSchemaGraph {
  // The recursive bootstrap intentionally validates the finite wire domain only;
  // type-dependent legality and restricted-union distinguishability belong to
  // the deterministic human decoder above.
  const nodes: CanonicalSchemaNode[] = [];
  const reserve = (): number => { const ref = nodes.length; nodes.push({ kind: "projected-null" }); return ref; };
  const add = (node: CanonicalSchemaNode): number => { const ref = reserve(); nodes[ref] = node; return ref; };
  const optional = (base: number): number => add({ kind: "projected-optional", base });
  const literal = (...values: readonly (string | boolean)[]): number => add({ kind: "projected-literal", values });
  const root = reserve();
  const data = reserve();
  const dataType = literal("data");
  const optionalDefinitions = reserve();
  const definitions = reserve();
  const definitionValue = add({ kind: "projected-any" });
  nodes[definitions] = { kind: "projected-record", value: definitionValue };
  nodes[optionalDefinitions] = { kind: "projected-optional", base: definitions };
  const expression = reserve();
  const refExpression = (): number => add({ kind: "projected-ref", target: expression });

  const primitiveAtoms = literal("string", "number", "boolean", "null", "any");
  const exact = reserve();
  const exactValue = reserve();
  const exactString = add({ kind: "projected-string" });
  const exactNumber = add({ kind: "projected-number" });
  const exactBoolean = add({ kind: "projected-boolean" });
  const exactNull = add({ kind: "projected-null" });
  nodes[exactValue] = { kind: "projected-union", choices: [exactString, exactNumber, exactBoolean, exactNull] };
  nodes[exact] = { kind: "projected-object", exact: true, properties: [["exact", exactValue]] };
  const object = reserve();
  const objectMembers = reserve();
  // The record consumes each member value before following the recursive edge.
  nodes[objectMembers] = { kind: "projected-record", value: expression };
  nodes[object] = { kind: "projected-object", exact: true, properties: [["object", objectMembers], ["any", optional(expression)]] };
  const optionalDescriptor = reserve();
  const optionalExpression = refExpression();
  nodes[optionalDescriptor] = { kind: "projected-object", exact: true, properties: [["optional", optionalExpression]] };
  const array = reserve();
  const arrayItem = refExpression();
  nodes[array] = { kind: "projected-object", exact: true, properties: [["array", arrayItem]] };
  const tuple = reserve();
  const tupleItems = reserve();
  const tupleItem = refExpression();
  nodes[tupleItems] = { kind: "projected-array", item: tupleItem };
  nodes[tuple] = { kind: "projected-object", exact: true, properties: [["tuple", tupleItems]] };
  const union = reserve();
  const unionItems = reserve();
  const unionArray = reserve();
  const unionItem = refExpression();
  nodes[unionItems] = { kind: "projected-refinement", base: unionArray, rule: { kind: "collection-length", minimum: 2 } };
  nodes[unionArray] = { kind: "projected-array", item: unionItem };
  nodes[union] = { kind: "projected-object", exact: true, properties: [["union", unionItems]] };
  const authoredRef = reserve();
  const authoredRefName = add({ kind: "projected-string" });
  nodes[authoredRef] = { kind: "projected-object", exact: true, properties: [["ref", authoredRefName]] };

  const refinedNumber = reserve();
  const numberRules = reserve();
  const optionalTrue = reserve();
  const booleanTrue = literal(true);
  nodes[optionalTrue] = { kind: "projected-optional", base: booleanTrue };
  const optionalNumber = reserve();
  const finiteNumber = add({ kind: "projected-number" });
  nodes[optionalNumber] = { kind: "projected-optional", base: finiteNumber };
  nodes[numberRules] = { kind: "projected-object", exact: true, properties: [["int", optionalTrue], ["min", optionalNumber], ["max", optionalNumber], ["over", optionalNumber], ["under", optionalNumber]] };
  nodes[refinedNumber] = { kind: "projected-object", exact: true, properties: [["number", numberRules]] };
  const refinedString = reserve();
  const stringRules = reserve();
  const optionalLength = reserve();
  const nonnegativeInteger = reserve();
  const nonnegativeBase = reserve();
  const lengthNumber = add({ kind: "projected-number" });
  nodes[nonnegativeBase] = { kind: "projected-refinement", base: lengthNumber, rule: { kind: "integer" } };
  nodes[nonnegativeInteger] = { kind: "projected-refinement", base: nonnegativeBase, rule: { kind: "number-lower-bound", value: 0, inclusive: true } };
  nodes[optionalLength] = { kind: "projected-optional", base: nonnegativeInteger };
  const optionalText = reserve();
  const text = add({ kind: "projected-string" });
  nodes[optionalText] = { kind: "projected-optional", base: text };
  nodes[stringRules] = { kind: "projected-object", exact: true, properties: [["len", optionalLength], ["minlen", optionalLength], ["maxlen", optionalLength], ["prefix", optionalText], ["suffix", optionalText], ["contains", optionalText], ["alphabet", optionalText]] };
  nodes[refinedString] = { kind: "projected-object", exact: true, properties: [["string", stringRules]] };
  const refinedArray = reserve();
  const arrayRules = reserve();
  const refinedArrayContent = refExpression();
  const optionalUnique = reserve();
  const uniqueChoice = reserve();
  const configuredUnique = reserve();
  const byMember = reserve();
  const uniqueCases = reserve();
  const uniqueCase = reserve();
  const exactPrimitive = reserve();
  const uniqueKeys = reserve();
  nodes[optionalUnique] = { kind: "projected-optional", base: uniqueChoice };
  nodes[uniqueChoice] = { kind: "projected-union", choices: [booleanTrue, configuredUnique] };
  nodes[configuredUnique] = { kind: "projected-object", exact: true, properties: [["by", byMember], ["cases", uniqueCases]] };
  nodes[byMember] = { kind: "projected-string" };
  nodes[uniqueCases] = { kind: "projected-array", item: uniqueCase };
  nodes[uniqueCase] = { kind: "projected-tuple", items: [exactPrimitive, uniqueKeys] };
  nodes[exactPrimitive] = { kind: "projected-union", choices: [exactString, exactNumber, exactBoolean, exactNull] };
  nodes[uniqueKeys] = { kind: "projected-array", item: exactPrimitive };
  nodes[arrayRules] = { kind: "projected-object", exact: true, properties: [["content", refinedArrayContent], ["len", optionalLength], ["minlen", optionalLength], ["maxlen", optionalLength], ["unique", optionalUnique]] };
  nodes[refinedArray] = { kind: "projected-object", exact: true, properties: [["array", arrayRules]] };
  const refinedTuple = reserve();
  const tupleRules = reserve();
  const refinedTupleItems = reserve();
  const refinedTupleItem = refExpression();
  nodes[refinedTupleItems] = { kind: "projected-array", item: refinedTupleItem };
  nodes[tupleRules] = { kind: "projected-object", exact: true, properties: [["content", refinedTupleItems], ["len", optionalLength], ["minlen", optionalLength], ["maxlen", optionalLength]] };
  nodes[refinedTuple] = { kind: "projected-object", exact: true, properties: [["tuple", tupleRules]] };

  nodes[expression] = { kind: "projected-union", choices: [primitiveAtoms, exact, object, optionalDescriptor, array, tuple, union, authoredRef, refinedNumber, refinedString, refinedArray, refinedTuple] };
  nodes[data] = { kind: "projected-object", exact: true, properties: [["type", dataType], ["defs", optionalDefinitions], ["root", expression]] };

  const document = reserve();
  const documentType = literal("document");
  const tag = reserve();
  const tagValue = add({ kind: "projected-string" });
  nodes[tag] = { kind: "projected-optional", base: tagValue };
  const optionalDocumentContent = reserve();
  const documentAny = add({ kind: "projected-any" });
  nodes[optionalDocumentContent] = { kind: "projected-optional", base: documentAny };
  const optionalAttrs = optional(documentAny);
  nodes[document] = { kind: "projected-object", exact: false, properties: [["type", documentType], ["tag", tag], ["content", optionalDocumentContent], ["attrs", optionalAttrs], ["defs", optionalDefinitions]] };
  nodes[root] = { kind: "projected-union", choices: [data, document] };
  const result = verify_canonical_schema_graph({ format: CANONICAL_SCHEMA_FORMAT, capabilities: { projectedRoot: 0 }, nodes });
  if (!result.ok) throw new Error(result.issues.map((entry) => entry.message).join(" "));
  return result.graph;
}

export const HSON_SCHEMA_MVP_BOOTSTRAP = build_bootstrap();
