import { ELEM_TAG, ROOT_TAG, STR_TAG } from "../../core/constants.js";
import { emit_ordered_json } from "../../api/transform/utils/json-utils/ordered-json.js";
import { decode_public_attr_value, decode_public_attrs } from "../../core/public-attrs.js";
import { admit_projected_value } from "../../core/projected-value-admission.js";
import { is_Node, is_ordinary_element_node } from "../../core/node-guards.js";
import { is_ordered_projected_object, ordered_projected_value_equal, type OrderedProjectedObject, type OrderedProjectedValue } from "../../core/ordered-projected-value.js";
import type { HsonNode } from "../../core/types.js";
import type { HsonSemanticPrimitive } from "../../core/types.js";
import type { HsonSchemaIssueCode, LivePath } from "../../types/livemap.types.js";
import type {
  CanonicalDocumentAttrProperty,
  CanonicalRefinementRule,
  CanonicalSchemaNode,
  CanonicalSchemaNodeRef,
  VerifiedCanonicalSchemaGraph,
} from "./graph.js";
import { CANONICAL_SCHEMA_EVALUATOR_LIMITS } from "./graph.js";
import type { CanonicalGraphEvaluation, CanonicalGraphIssue, CanonicalGraphIssueEvidence } from "./issues.js";

const MISSING: unique symbol = Symbol("CanonicalSchemaMissing");
type ProjectedCandidate = OrderedProjectedValue | typeof MISSING;

export type CanonicalEvaluationLimits = Readonly<{
  maxSteps?: number;
  maxIssues?: number;
  maxDepth?: number;
  maxUnionWork?: number;
  maxContentItems?: number;
}>;

type EvaluationState = {
  steps: number;
  limits: Required<CanonicalEvaluationLimits>;
  unionWork: number;
  diagnosticWork: number;
  exhausted: boolean;
  independentIssues?: true;
  partialObject?: OrderedProjectedObject;
  unknownRootFields?: ReadonlyMap<string, boolean>;
};

export function evaluate_canonical_projected_schema(
  graph: VerifiedCanonicalSchemaGraph,
  candidate: OrderedProjectedValue,
  limits?: CanonicalEvaluationLimits,
  independentIssues?: true,
): CanonicalGraphEvaluation {
  const root = graph.capabilities.projectedRoot;
  if (root === undefined) return invalid([make_issue("INVALID_SCHEMA", [], 0, "invalid graph", "missing projected root", { kind: "invalid-graph" })]);
  const state: EvaluationState = { steps: 0, limits: resolved_limits(limits), unionWork: 0, diagnosticWork: 0, exhausted: false,
    ...(independentIssues ? {independentIssues: true} : {}) };
  return projected(graph, root, candidate, [], state);
}

/** Check known root values. With an inventory, its keys have unknown values and
 * true means definitely supplied. All other unlisted root keys are absent. */
export function evaluate_canonical_projected_fields(
  graph: VerifiedCanonicalSchemaGraph,
  fields: OrderedProjectedObject,
  unknownRootFields?: ReadonlyMap<string, boolean>,
  independentIssues?: true,
): CanonicalGraphEvaluation {
  const root = graph.capabilities.projectedRoot;
  if (root === undefined) return invalid([make_issue("INVALID_SCHEMA", [], 0, "invalid graph", "missing projected root", { kind: "invalid-graph" })]);
  const state: EvaluationState = { steps: 0, limits: resolved_limits(), unionWork: 0, diagnosticWork: 0, exhausted: false, partialObject: fields, unknownRootFields,
    ...(independentIssues ? {independentIssues: true} : {}) };
  return projected(graph, root, fields, [], state);
}

export function evaluate_canonical_document_schema(
  graph: VerifiedCanonicalSchemaGraph,
  root: HsonNode,
  limits?: CanonicalEvaluationLimits,
  independentIssues?: true,
): CanonicalGraphEvaluation {
  const ref = graph.capabilities.documentRoot;
  if (ref === undefined) return invalid([make_issue("INVALID_SCHEMA", [], 0, "document root", "missing document root", { kind: "invalid-graph" })]);
  const state: EvaluationState = { steps: 0, limits: resolved_limits(limits), unionWork: 0, diagnosticWork: 0, exhausted: false, ...(independentIssues ? {independentIssues: true} : {}) };
  const children = logical_root_children(root);
  if (children === undefined) return invalid([make_issue("TYPE_MISMATCH", [], ref, "document root", describe_root(root), { kind: "type-mismatch" })]);
  const node = graph.nodes[ref];
  if (node?.kind !== /* @schema-node */ "document-root") return invalid([make_issue("INVALID_SCHEMA", [], ref, "document root", node?.kind ?? "missing", { kind: "invalid-graph" })]);
  return document_content(graph, node.content, children, [], state);
}

function projected(graph: VerifiedCanonicalSchemaGraph, ref: number, value: ProjectedCandidate, path: LivePath, state: EvaluationState, depth = 0): CanonicalGraphEvaluation {
  if (depth > state.limits.maxDepth || !step(state)) return resource(ref, path);
  const node = graph.nodes[ref];
  if (node === undefined) return invalid([make_issue("INVALID_SCHEMA", path, ref, "valid graph node", "missing", { kind: "invalid-graph" })]);
  if (value === MISSING) {
    if (node.kind === /* @schema-node */ "projected-optional") return valid();
    return invalid([make_issue("MISSING_REQUIRED", path, ref, projected_label(graph, ref), "missing", { kind: "missing-required" })]);
  }
  if (node.kind === /* @schema-node */ "projected-optional") return projected(graph, node.base, value, path, state, depth + 1);
  if (node.kind === /* @schema-node */ "projected-nullable") return value === null ? valid() : projected(graph, node.base, value, path, state, depth + 1);
  if (node.kind === /* @schema-node */ "projected-ref") return projected(graph, node.target, value, path, state, depth + 1);
  if (node.kind === /* @schema-node */ "projected-union") {
    if (!add_union_work(state, node.choices.length)) return resource(ref, path);
    const branches = node.choices.map((choice) => projected(graph, choice, value, path, state, depth + 1));
    if (branches.some((branch) => branch.ok)) return valid();
    for (const branch of branches) {
      const incomplete = branch.issues.find(issue => issue.evidence.kind === "resource-limit" || issue.evidence.kind === "invalid-graph");
      if (incomplete) return invalid([incomplete]);
    }
    if (is_ordered_projected_object(value)) {
      const intended = discriminated_branch(graph, node.choices, value, state);
      if (intended !== undefined) return branches[intended]!;
    }
    // A closest branch can explain a rejected value. Without a discriminator,
    // its missing fields are not independently established requirements.
    if (!state.independentIssues && is_ordered_projected_object(value)
      && node.choices.some((choice) => graph.nodes[unwrap(graph, choice)]?.kind === "projected-object")) {
      let closest = branches[0];
      for (const branch of branches.slice(1)) if ((branch.issues.length < (closest?.issues.length ?? Infinity))) closest = branch;
      if (closest !== undefined && closest.issues.length > 0) return closest;
    }
    return invalid([make_issue("TYPE_MISMATCH", path, ref, projected_label(graph, ref), projected_type(value), { kind: "union-failure", branches: node.choices })]);
  }
  if (node.kind === /* @schema-node */ "projected-any") return valid();
  if (node.kind === /* @schema-node */ "projected-null") return value === null ? valid() : mismatch(graph, ref, path, projected_type(value));
  if (node.kind === /* @schema-node */ "projected-literal" && node.values.some((literal) => ordered_projected_value_equal(literal, value))) return valid();
  if (value === null) return mismatch(graph, ref, path, "null");
  if (node.kind === /* @schema-node */ "projected-literal") {
    if (value === state.partialObject && node.values.some(is_ordered_projected_object)) return valid();
    return invalid([make_issue("INVALID_LITERAL", path, ref, projected_label(graph, ref), emit_ordered_json(value), { kind: "literal-mismatch" })]);
  }
  if (node.kind === /* @schema-node */ "projected-refinement") {
    const base = projected(graph, node.base, value, path, state, depth + 1);
    if (!base.ok) return base;
    if (node.rule.kind === /* @schema-refinement */ "array-unique-by-cases") {
      return configured_unique(graph, ref, node.rule, value, path, state);
    }
    const repertoireFailure = node.rule.kind === /* @schema-refinement */ "string-repertoire" && typeof value === "string"
      ? first_repertoire_failure(node.rule.repertoire, value)
      : undefined;
    const matches = node.rule.kind === /* @schema-refinement */ "string-repertoire"
      ? typeof value === "string" && repertoireFailure === undefined
      : refinement_matches(node.rule, value);
    if (matches) return valid();
    return invalid([make_issue("INVALID_CONSTRAINT", path, ref, node.label ?? refinement_label(node.rule), emit_ordered_json(value), {
      kind: "refinement-failure",
      detail: node.rule.kind,
      refinement: node.rule,
      ...((node.rule.kind === /* @schema-refinement */ "string-length" && typeof value === "string")
        ? { actualLength: Array.from(value).length }
        : (node.rule.kind === /* @schema-refinement */ "collection-length" && Array.isArray(value))
          ? { actualLength: value.length }
          : {}),
      ...(repertoireFailure === undefined ? {} : {
        offendingUnit: repertoireFailure.unit,
        offendingUnitIndex: repertoireFailure.index,
      }),
    })]);
  }
  if (node.kind === /* @schema-node */ "projected-array") {
    if (!Array.isArray(value)) return mismatch(graph, ref, path, projected_type(value));
    if (node.item === undefined) return valid();
    return merge(value.map((item, index) => projected(graph, node.item as number, item, [...path, index], state, depth + 1)), state);
  }
  if (node.kind === /* @schema-node */ "projected-tuple") {
    if (!Array.isArray(value)) return mismatch(graph, ref, path, projected_type(value));
    const results = node.items.map((item, index) => projected(graph, item, index < value.length ? value[index] as OrderedProjectedValue : MISSING, [...path, index], state, depth + 1));
    for (let index = node.items.length; index < value.length; index += 1) results.push(invalid([make_issue("TUPLE_INDEX_OUT_OF_RANGE", [...path, index], ref, undefined, undefined, { kind: "tuple-index-out-of-range" })]));
    return merge(results, state);
  }
  if (node.kind === /* @schema-node */ "projected-object") {
    if (!is_ordered_projected_object(value)) return mismatch(graph, ref, path, projected_type(value));
    const values = new Map(value.entries);
    const partial = value === state.partialObject;
    const unknown = partial ? state.unknownRootFields : undefined;
    const properties = partial && unknown === undefined ? node.properties.filter(([key]) => values.has(key))
      : unknown === undefined ? node.properties : node.properties.filter(([key]) => !unknown.has(key));
    const results = properties.map(([key, child]) => projected(graph, child, values.has(key) ? values.get(key) as OrderedProjectedValue : MISSING, [...path, key], state, depth + 1));
    if (node.exact || node.additional !== undefined) {
      const declared = new Set(node.properties.map(([key]) => key));
      if (unknown !== undefined && node.additional === undefined) {
        for (const [key, present] of unknown) if (present && !declared.has(key)) {
          results.push(invalid([make_issue("UNKNOWN_KEY", [...path, key], ref, undefined, undefined, { kind: "unknown-key", detail: key })]));
        }
      }
      for (const [key, child] of value.entries) {
        if (declared.has(key)) continue;
        if (node.additional !== undefined) results.push(projected(graph, node.additional, child, [...path, key], state, depth + 1));
        else results.push(invalid([make_issue("UNKNOWN_KEY", [...path, key], ref, undefined, undefined, { kind: "unknown-key", detail: key })]));
      }
    }
    return merge(results, state);
  }
  if (node.kind === /* @schema-node */ "projected-record") {
    if (!is_ordered_projected_object(value)) return mismatch(graph, ref, path, projected_type(value));
    return merge(value.entries.map(([key, child]) => projected(graph, node.value, child, [...path, key], state, depth + 1)), state);
  }
  if (node.kind === /* @schema-node */ "projected-string" || node.kind === /* @schema-node */ "projected-number" || node.kind === /* @schema-node */ "projected-boolean") {
    const expectedType = node.kind.slice("projected-".length);
    return typeof value === expectedType ? valid() : mismatch(graph, ref, path, projected_type(value));
  }
  return invalid([make_issue("INVALID_SCHEMA", path, ref, "projected node", node.kind, { kind: "invalid-graph" })]);
}

/** Diagnostic selection only, using the required exact strings accepted as
 * object discriminators by the compiler. Never evaluate or accept a branch here.
 */
function discriminated_branch(graph: VerifiedCanonicalSchemaGraph, choices: readonly number[], value: OrderedProjectedObject, state: EvaluationState): number | undefined {
  // Bound diagnostic inspection separately; it must not spend validation work
  // or change acceptance/resource-limit semantics in later siblings.
  const charge = (): boolean => ++state.diagnosticWork <= state.limits.maxUnionWork;
  const domain = (ref: number, key: string): ReadonlySet<string> | undefined => {
    const pending = [ref];
    const values = new Set<string>();
    while (pending.length > 0) {
      if (!charge()) return undefined;
      const node = graph.nodes[pending.pop()!];
      if (node?.kind === /* @schema-node */ "projected-ref") pending.push(node.target);
      else if (node?.kind === /* @schema-node */ "projected-optional" || node?.kind === /* @schema-node */ "projected-nullable" || node?.kind === /* @schema-node */ "projected-refinement") pending.push(node.base);
      else if (node?.kind === /* @schema-node */ "projected-union") {
        for (const choice of node.choices) {
          if (!charge()) return undefined;
          pending.push(choice);
        }
      }
      else if (node?.kind === /* @schema-node */ "projected-object") {
        let literal: CanonicalSchemaNode | undefined;
        for (const [name, child] of node.properties) {
          if (!charge()) return undefined;
          if (name === key) { literal = graph.nodes[child]; break; }
        }
        // Optional members and broader domains cannot establish this evidence.
        if (literal?.kind !== /* @schema-node */ "projected-literal" || literal.values.length !== 1 || typeof literal.values[0] !== "string") return undefined;
        values.add(literal.values[0]);
      } else return undefined;
    }
    return values;
  };
  const excluded = new Set<number>();
  const established = new Set<number>();
  for (const [key, candidate] of value.entries) {
    if (typeof candidate !== "string") continue;
    const domains = choices.map(choice => domain(choice, key));
    if (state.diagnosticWork > state.limits.maxUnionWork) return undefined;
    const matching = domains.flatMap((item, index) => item?.has(candidate) ? [index] : []);
    if (matching.length === 0) continue;
    matching.forEach(index => established.add(index));
    domains.forEach((item, index) => { if (item !== undefined && !item.has(candidate)) excluded.add(index); });
  }
  const remaining = choices.map((_, index) => index).filter(index => !excluded.has(index));
  return remaining.length === 1 && established.has(remaining[0]!) ? remaining[0] : undefined;
}

function configured_unique(
  graph: VerifiedCanonicalSchemaGraph,
  ref: number,
  rule: Extract<CanonicalRefinementRule, { kind: "array-unique-by-cases" }>,
  value: OrderedProjectedValue,
  path: LivePath,
  state: EvaluationState,
): CanonicalGraphEvaluation {
  if (!Array.isArray(value)) return mismatch(graph, ref, path, projected_type(value));
  const cases = new Map<string, readonly HsonSemanticPrimitive[]>();
  for (const [selector, keys] of rule.cases) {
    if (!step(state)) return resource(ref, path);
    cases.set(primitive_token(selector), keys);
    for (const _key of keys) if (!step(state)) return resource(ref, path);
  }
  const owners = new Map<string, LivePath>();
  for (let index = 0; index < value.length; index += 1) {
    if (!step(state)) return resource(ref, path);
    const item = value[index];
    const itemPath = Object.freeze([...path, index]);
    if (item === undefined) {
      return invalid([make_issue("INVALID_SCHEMA", itemPath, ref, "dense canonical array", "missing item", { kind: "invalid-graph" })]);
    }
    if (!is_ordered_projected_object(item)) {
      return invalid([make_issue("TYPE_MISMATCH", itemPath, ref, "data object required by configured unique", projected_type(item), { kind: "unique-selector-nonprimitive", detail: rule.by })]);
    }
    const selectedPath = Object.freeze([...itemPath, rule.by]);
    let selectedEntry: (typeof item.entries)[number] | undefined;
    for (const entry of item.entries) {
      if (!step(state)) return resource(ref, selectedPath);
      if (entry[0] === rule.by) { selectedEntry = entry; break; }
    }
    if (selectedEntry === undefined) {
      return invalid([make_issue("MISSING_REQUIRED", selectedPath, ref, `direct member ${JSON.stringify(rule.by)}`, "missing", { kind: "unique-selector-missing", detail: rule.by })]);
    }
    const selected = selectedEntry[1];
    if (!is_exact_primitive(selected)) {
      return invalid([make_issue("TYPE_MISMATCH", selectedPath, ref, "exact Hson primitive", projected_type(selected), { kind: "unique-selector-nonprimitive", detail: rule.by })]);
    }
    const keys = cases.get(primitive_token(selected));
    if (keys === undefined) {
      return invalid([make_issue("INVALID_CONSTRAINT", selectedPath, ref, "mapped configured unique selector", emit_ordered_json(selected), { kind: "unique-selector-unmapped", detail: rule.by })]);
    }
    for (const key of keys) {
      if (!step(state)) return resource(ref, selectedPath);
      const token = primitive_token(key);
      const owner = owners.get(token);
      if (owner !== undefined) {
        return invalid([make_issue("INVALID_CONSTRAINT", selectedPath, ref, "unique derived key", emit_ordered_json(key), {
          kind: "unique-key-conflict",
          detail: rule.by,
          relatedPath: owner,
          conflictingKey: key,
        })]);
      }
      owners.set(token, selectedPath);
    }
  }
  return valid();
}

function is_exact_primitive(value: OrderedProjectedValue): value is HsonSemanticPrimitive {
  return value === null || typeof value === "string" || typeof value === "boolean" || typeof value === "number";
}

function primitive_token(value: HsonSemanticPrimitive): string {
  if (value === null) return "null";
  if (typeof value === "string") return `string:${value}`;
  if (typeof value === "boolean") return value ? "boolean:true" : "boolean:false";
  return Object.is(value, -0) ? "number:-0" : `number:${String(value)}`;
}

function document_item(graph: VerifiedCanonicalSchemaGraph, ref: number, value: HsonNode, path: readonly number[], state: EvaluationState, depth = 0): CanonicalGraphEvaluation {
  if (depth > state.limits.maxDepth || !step(state)) return resource(ref, path);
  const node = graph.nodes[ref];
  if (node?.kind === /* @schema-node */ "document-item-union") {
    if (!add_union_work(state, node.choices.length)) return resource(ref, path);
    const branches = node.choices.map((choice) => document_item(graph, choice, value, path, state, depth + 1));
    if (branches.some((branch) => branch.ok)) return valid();
    return document_union_failure(ref, node.choices, branches, path, "an allowed document item", describe_item(value), state.independentIssues);
  }
  if (node?.kind === /* @schema-node */ "document-text") return value.$_tag === STR_TAG && value.$_content.length === 1 && typeof value.$_content[0] === "string"
    ? valid() : invalid([make_issue("TYPE_MISMATCH", path, ref, "text", describe_item(value), { kind: "type-mismatch" })]);
  if (node?.kind === /* @schema-node */ "document-any-item") return valid();
  if (node?.kind !== /* @schema-node */ "document-element") return invalid([make_issue("INVALID_SCHEMA", path, ref, "document item", node?.kind ?? "missing", { kind: "invalid-graph" })]);
  if (!is_ordinary_element_node(value)) return invalid([make_issue("TYPE_MISMATCH", path, ref, "element", describe_item(value), { kind: "type-mismatch" })]);
  if (node.tag !== undefined && node.tag !== value.$_tag) return invalid([make_issue("INVALID_LITERAL", path, ref, JSON.stringify(node.tag), JSON.stringify(value.$_tag), { kind: "document-tag-mismatch" })]);
  const attrsResult = node.attrs === undefined ? valid() : document_attrs(graph, node.attrs, value.$_attrs ?? {}, path, state, depth + 1);
  if (graph.nodes[node.content]?.kind === /* @schema-node */ "document-broad-content") return attrsResult;
  const children = logical_element_children(value);
  if (children === undefined) return invalid([make_issue("INVALID_SCHEMA", path, ref, "canonical logical content", "invalid content", { kind: "invalid-graph" })]);
  const contentResult = document_content(graph, node.content, children, path, state, depth + 1);
  return merge([attrsResult, contentResult], state);
}

function document_attrs(graph: VerifiedCanonicalSchemaGraph, ref: number, input: unknown, path: readonly number[], state: EvaluationState, depth = 0): CanonicalGraphEvaluation {
  if (depth > state.limits.maxDepth || !step(state)) return resource(ref, path);
  const node = graph.nodes[ref];
  if (node?.kind === /* @schema-node */ "document-broad-content") return valid();
  if (node?.kind !== /* @schema-node */ "document-attrs") return invalid([make_issue("INVALID_SCHEMA", path, ref, "attrs", node?.kind ?? "missing", { kind: "invalid-graph" })]);
  const attrs = decode_public_attrs(input);
  if (attrs === undefined) return invalid([make_issue("TYPE_MISMATCH", path, ref, "canonical attrs", "invalid attrs", { kind: "type-mismatch" })]);
  const rules = new Map(node.properties.map((prop) => [prop.name, prop] as const));
  const issues: CanonicalGraphIssue[] = [];
  for (const property of node.properties) {
    if (!Object.prototype.hasOwnProperty.call(attrs, property.name)) {
      if (!property.optional) issues.push(make_issue("MISSING_REQUIRED", path, ref, property.flag ? `flag ${JSON.stringify(property.name)}` : "required attribute", "missing", { kind: "attr-missing" }, property.name));
      continue;
    }
    if (property.flag) {
      if (attrs[property.name] !== property.name) issues.push(make_issue("INVALID_LITERAL", path, ref, JSON.stringify(property.name), JSON.stringify(attrs[property.name]), { kind: "flag-mismatch" }, property.name));
      continue;
    }
    const admitted = decode_public_attr_value(property.name, attrs[property.name]);
    const result = admitted === undefined
      ? invalid([make_issue("TYPE_MISMATCH", path, property.value, undefined, undefined, { kind: "attr-invalid" }, property.name)])
      : projected(graph, property.value, admit_attr(admitted), [], state, depth + 1);
    for (const problem of result.issues) {
      const evidence: CanonicalGraphIssueEvidence = problem.evidence.kind === "resource-limit"
        ? problem.evidence : { kind: "attr-invalid", detail: problem.evidence.kind };
      issues.push(make_issue(problem.code, path, problem.schemaNode, problem.expected, problem.received, evidence, property.name));
    }
  }
  if (node.exact) for (const name of Object.keys(attrs)) if (!rules.has(name)) issues.push(make_issue("UNKNOWN_KEY", path, ref, "declared attribute", JSON.stringify(name), { kind: "unknown-key" }, name));
  if (issues.length > state.limits.maxIssues) return resource(ref, path);
  return issues.length === 0 ? valid() : invalid(issues);
}

function document_content(graph: VerifiedCanonicalSchemaGraph, ref: number, children: readonly HsonNode[], path: readonly number[], state: EvaluationState, depth = 0): CanonicalGraphEvaluation {
  if (depth > state.limits.maxDepth || children.length > state.limits.maxContentItems || !step(state)) return resource(ref, path);
  const node = graph.nodes[ref];
  if (node?.kind === /* @schema-node */ "document-broad-content") return valid();
  if (node?.kind === /* @schema-node */ "document-content-union") {
    if (!add_union_work(state, node.choices.length)) return resource(ref, path);
    const branches = node.choices.map((choice) => document_content(graph, choice, children, path, state, depth + 1));
    if (branches.some((branch) => branch.ok)) return valid();
    return document_union_failure(ref, node.choices, branches, path, "an allowed complete content layout", `content length ${children.length}`, state.independentIssues);
  }
  if (node?.kind === /* @schema-node */ "document-repeat") {
    if (node.count !== undefined && children.length !== node.count) {
      const short = children.length < node.count;
      return invalid([make_issue(short ? "MISSING_REQUIRED" : "TUPLE_INDEX_OUT_OF_RANGE", short ? [...path, children.length] : path, ref, `length ${node.count}`, `length ${children.length}`, { kind: short ? "missing-required" : "tuple-index-out-of-range" })]);
    }
    return merge(children.map((child, index) => document_item(graph, node.item, child, [...path, index], state, depth + 1)), state);
  }
  if (node?.kind !== /* @schema-node */ "document-sequence") return invalid([make_issue("INVALID_SCHEMA", path, ref, "document content", node?.kind ?? "missing", { kind: "invalid-graph" })]);
  if (children.length !== node.items.length) {
    const short = children.length < node.items.length;
    return invalid([make_issue(short ? "MISSING_REQUIRED" : "TUPLE_INDEX_OUT_OF_RANGE", short ? [...path, children.length] : path, ref, `length ${node.items.length}`, `length ${children.length}`, { kind: short ? "missing-required" : "tuple-index-out-of-range" })]);
  }
  return merge(node.items.map((item, index) => document_item(graph, item, children[index] as HsonNode, [...path, index], state, depth + 1)), state);
}

function document_union_failure(ref: number, choices: readonly number[], branches: readonly CanonicalGraphEvaluation[], path: readonly number[], expected: string, received: string, independentIssues?: true): CanonicalGraphEvaluation {
  for (const branch of branches) {
    const exhausted = branch.issues.find(issue => issue.evidence.kind === "resource-limit");
    if (exhausted) return invalid([exhausted]);
  }
  const overall = make_issue("TYPE_MISMATCH", path, ref, expected, received, { kind: "union-failure", branches: choices });
  if (independentIssues) return invalid([overall]);
  const closest = [...branches].sort((left, right) => {
    const leftDepth = left.issues[0]?.path.length ?? 0; const rightDepth = right.issues[0]?.path.length ?? 0;
    return leftDepth !== rightDepth ? rightDepth - leftDepth : left.issues.length - right.issues.length;
  })[0];
  return invalid([overall, ...(closest?.issues ?? [])]);
}

const projectedNames: Record<string, string> = { "projected-any": "unknown", "projected-string": "string", "projected-number": "number", "projected-boolean": "boolean", "projected-null": "null", "projected-object": "object", "projected-array": "array", "projected-tuple": "tuple", "projected-record": "record" };

function projected_label(graph: VerifiedCanonicalSchemaGraph, ref: number): string {
  type Work = { kind: "visit" | "leave"; ref: number } | { kind: "join"; start: number } | { kind: "nullable" };
  const work: Work[] = [{ kind: "visit", ref }];
  const active = new Set<number>();
  const labels: string[] = [];
  while (work.length) {
    const task = work.pop()!;
    if (task.kind === "join") {
      labels.push(labels.splice(task.start).join(" | ") || "pick");
    } else if (task.kind === "nullable") {
      const base = labels.pop()!;
      labels.push(base === "null" ? base : `${base} | null`);
    } else if (task.kind === "leave") {
      active.delete(task.ref);
    } else {
      const label = graph.semanticDiagnosticMetadata?.labels.find(([index]) => index === task.ref)?.[1];
      const node = graph.nodes[task.ref];
      if (label !== undefined) labels.push(label);
      else if (active.has(task.ref)) labels.push("recurse");
      else if (!node) labels.push("invalid schema");
      else if (node.kind === /* @schema-node */ "projected-literal") labels.push(node.values.map(emit_ordered_json).join(" | "));
      else if (node.kind === /* @schema-node */ "projected-refinement") labels.push(node.label ?? "constraint");
      else if (node.kind === /* @schema-node */ "projected-union" || node.kind === /* @schema-node */ "projected-ref" || node.kind === /* @schema-node */ "projected-optional" || node.kind === /* @schema-node */ "projected-nullable") {
        active.add(task.ref);
        work.push({ kind: "leave", ref: task.ref });
        if (node.kind === /* @schema-node */ "projected-union") {
          work.push({ kind: "join", start: labels.length });
          for (const choice of node.choices.slice().reverse()) work.push({ kind: "visit", ref: choice });
        } else {
          if (node.kind === /* @schema-node */ "projected-nullable") work.push({ kind: "nullable" });
          work.push({ kind: "visit", ref: node.kind === /* @schema-node */ "projected-ref" ? node.target : node.base });
        }
      } else labels.push(projectedNames[node.kind] ?? node.kind);
    }
  }
  return labels[0]!;
}

function mismatch(graph: VerifiedCanonicalSchemaGraph, ref: number, path: LivePath, received: string): CanonicalGraphEvaluation {
  return invalid([make_issue("TYPE_MISMATCH", path, ref, projected_label(graph, ref), received, { kind: "type-mismatch" })]);
}

function refinement_matches(rule: CanonicalRefinementRule, value: OrderedProjectedValue): boolean {
  if (rule.kind === /* @schema-refinement */ "number-lower-bound") return typeof value === "number" && (rule.inclusive ? value >= rule.value : value > rule.value);
  if (rule.kind === /* @schema-refinement */ "number-upper-bound") return typeof value === "number" && (rule.inclusive ? value <= rule.value : value < rule.value);
  if (rule.kind === /* @schema-refinement */ "integer") return typeof value === "number" && Number.isInteger(value);
  if (rule.kind === /* @schema-refinement */ "string-length") return typeof value === "string" && within(Array.from(value).length, rule.minimum, rule.maximum);
  if (rule.kind === /* @schema-refinement */ "string-pattern") return typeof value === "string" && (rule.mode === "full" ? value === rule.pattern : rule.mode === "prefix" ? value.startsWith(rule.pattern) : rule.mode === "suffix" ? value.endsWith(rule.pattern) : value.includes(rule.pattern));
  if (rule.kind === /* @schema-refinement */ "string-repertoire") return typeof value === "string" && first_repertoire_failure(rule.repertoire, value) === undefined;
  if (rule.kind === /* @schema-refinement */ "collection-length") {
    const length = Array.isArray(value) ? value.length : is_ordered_projected_object(value) ? value.entries.length : -1;
    return length >= 0 && within(length, rule.minimum, rule.maximum);
  }
  if (rule.kind === /* @schema-refinement */ "array-unique") return Array.isArray(value) && value.every((item, index) => value.slice(0, index).every((prior) => !ordered_projected_value_equal(prior, item)));
  return false;
}

function first_repertoire_failure(repertoire: string, value: string): Readonly<{ unit: string; index: number }> | undefined {
  const allowed = new Set<string>(repertoire);
  let index = 0;
  for (const unit of value) {
    if (!allowed.has(unit)) return Object.freeze({ unit, index });
    index += 1;
  }
  return undefined;
}

function within(value: number, minimum?: number, maximum?: number): boolean { return (minimum === undefined || value >= minimum) && (maximum === undefined || value <= maximum); }
function refinement_label(rule: CanonicalRefinementRule): string { return rule.kind; }
function projected_type(value: OrderedProjectedValue): string { return value === null ? "null" : Array.isArray(value) ? "array" : typeof value; }
function unwrap(graph: VerifiedCanonicalSchemaGraph, ref: number): number {
  const seen = new Set<number>();
  while (!seen.has(ref)) {
    seen.add(ref);
    const node = graph.nodes[ref];
    if (node?.kind === /* @schema-node */ "projected-ref") ref = node.target;
    else if (node?.kind === /* @schema-node */ "projected-optional" || node?.kind === /* @schema-node */ "projected-nullable" || node?.kind === /* @schema-node */ "projected-refinement") ref = node.base;
    else break;
  }
  return ref;
}

function make_issue(code: HsonSchemaIssueCode, path: LivePath, schemaNode: number, expected: string | undefined, received: string | undefined, evidence: CanonicalGraphIssueEvidence, attributeName?: string): CanonicalGraphIssue {
  return Object.freeze({ code, path: Object.freeze([...path]), schemaNode, ...(expected === undefined ? {} : { expected }), ...(received === undefined ? {} : { received }), ...(attributeName === undefined ? {} : { attributeName }), evidence: Object.freeze(evidence) });
}
function valid(): CanonicalGraphEvaluation { return Object.freeze({ ok: true, issues: Object.freeze([]) }); }
function invalid(issues: readonly CanonicalGraphIssue[]): CanonicalGraphEvaluation { return Object.freeze({ ok: false, issues: Object.freeze([...issues]) }); }
function merge(results: readonly CanonicalGraphEvaluation[], state: EvaluationState): CanonicalGraphEvaluation { const issues = results.flatMap((result) => result.issues); if (issues.length > state.limits.maxIssues) return resource(issues[0]?.schemaNode ?? 0, issues[0]?.path ?? []); return issues.length === 0 ? valid() : invalid(issues); }
function step(state: EvaluationState): boolean { state.steps += 1; if (state.steps > state.limits.maxSteps) { state.exhausted = true; return false; } return true; }
function add_union_work(state: EvaluationState, amount: number): boolean { state.unionWork += amount; if (state.unionWork > state.limits.maxUnionWork) { state.exhausted = true; return false; } return true; }
function resource(ref: number, path: LivePath): CanonicalGraphEvaluation { return invalid([make_issue("INVALID_SCHEMA", path, ref, "resource budget", "exhausted", { kind: "resource-limit" })]); }

function resolved_limits(limits?: CanonicalEvaluationLimits): Required<CanonicalEvaluationLimits> {
  return Object.freeze({
    maxSteps: limits?.maxSteps ?? CANONICAL_SCHEMA_EVALUATOR_LIMITS.maxSteps,
    maxIssues: limits?.maxIssues ?? CANONICAL_SCHEMA_EVALUATOR_LIMITS.maxIssues,
    maxDepth: limits?.maxDepth ?? CANONICAL_SCHEMA_EVALUATOR_LIMITS.maxDepth,
    maxUnionWork: limits?.maxUnionWork ?? CANONICAL_SCHEMA_EVALUATOR_LIMITS.maxUnionWork,
    maxContentItems: limits?.maxContentItems ?? CANONICAL_SCHEMA_EVALUATOR_LIMITS.maxContentItems,
  });
}

function logical_root_children(root: HsonNode): readonly HsonNode[] | undefined {
  if (root.$_tag === ROOT_TAG) {
    if (root.$_content.length === 1 && is_Node(root.$_content[0]) && root.$_content[0].$_tag === ELEM_TAG) {
      return root.$_content[0].$_content.every(is_Node) ? Object.freeze([...root.$_content[0].$_content]) as readonly HsonNode[] : undefined;
    }
    return root.$_content.every(is_Node) ? Object.freeze([...root.$_content]) as readonly HsonNode[] : undefined;
  }
  if (root.$_tag === ELEM_TAG) return root.$_content.every(is_Node) ? Object.freeze([...root.$_content]) as readonly HsonNode[] : undefined;
  return is_ordinary_element_node(root) ? Object.freeze([root]) : undefined;
}
function logical_element_children(element: HsonNode): readonly HsonNode[] | undefined { if (!is_ordinary_element_node(element)) return undefined; if (element.$_content.length === 0) return Object.freeze([]); if (element.$_content.length !== 1) return undefined; const cluster = element.$_content[0]; return is_Node(cluster) && cluster.$_tag === ELEM_TAG && cluster.$_content.every(is_Node) ? Object.freeze([...cluster.$_content]) as readonly HsonNode[] : undefined; }
function describe_item(value: HsonNode): string { return value.$_tag === STR_TAG ? "text" : !value.$_tag.startsWith("_hson_") ? `element <${value.$_tag}>` : `structural node <${value.$_tag}>`; }
function describe_root(root: HsonNode): string { return `<${root.$_tag}>`; }
function admit_attr(value: unknown): OrderedProjectedValue { return admit_projected_value(value); }
