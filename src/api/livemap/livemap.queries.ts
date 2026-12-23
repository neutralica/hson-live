import { is_projected_scalar } from "../../core/exact-scalar.js";
import { interpolate_part_string } from "../../internal/part-scalar.js";
import { event_packet_path_issue } from "../../internal/event-packet-path.js";
import type { DocumentOccurrenceField } from "../../internal/document-occurrences.js";
import { query_index, query_path_value, query_pick } from "../../internal/query-evaluation.js";
import type { PredicateOperand } from "../../internal/authored-predicate.js";
import { is_declarative_data_value } from "../../internal/declarative-data-qualifier.js";
import { HSON_MAX_NESTING } from "../../core/constants.js";
import { is_ordered_projected_object, ordered_projected_value_equal, type OrderedProjectedValue } from "../../core/ordered-projected-value.js";
import { ordered_projected_value_at } from "../../core/ordered-projected-value-mutation.js";
import { projected_value_to_hson_root } from "../../core/projected-value-graph.js";
import type { HsonNode } from "../../core/types.js";
import { parse_authored_query, query_iterator_slot, query_pick_index_operand, type AuthoredQuery, type AuthoredQueryLocal, type AuthoredQueryOperand, type AuthoredQueryRead, type QueryInterpolation, type QueryLexicalReference, type QueryResult as AuthoredQueryResult } from "../../internal/authored-queries.js";
import { is_maintained_definition_name, type AuthoredPathPart, type AuthoredReference } from "../../internal/maintained-reference.js";
import type { LivePath, LivePathPart } from "../../types/livemap.types.js";
import { hson_data_from_value, hson_data_value, type HsonDataValue } from "../data/hson-data.js";
import { qualify_livemap_data } from "./livemap.node-admission.js";
import { project_bounded_data_path } from "./livemap.editor.js";
import type { LiveMapLibraryIdentity } from "./livemap.library.js";
import { executable_application_reads, type ExecutableApplication } from "../../internal/executable-application.js";
import type { ExecutableRead } from "../transform/parsers/tokenize-hson.js";

type QueryPath = readonly (LivePathPart | AuthoredPathPart)[];

export type QueryReference = Readonly<{ path: QueryPath } & (
  | { kind: "data"; library: LiveMapLibraryIdentity }
  | { kind: "query"; name: string }
)>;

type QueryAlternative = QueryReference | Readonly<{value: OrderedProjectedValue}>;
type QueryRead = QueryLexicalReference | Readonly<{kind: "source"; reference: QueryReference;
  alternatives?: readonly QueryAlternative[]}>;
type QueryOperand = QueryRead | QueryInterpolation<QueryRead> | Readonly<{kind: "literal"; value: OrderedProjectedValue}>;
type DeclaredQueryPlan = Readonly<{
  kind: "declaration";
  locals: readonly AuthoredQueryLocal<QueryOperand>[];
  result: AuthoredQueryResult<QueryOperand>;
}>;

export type QueryPlan = Readonly<
  | { kind: "information"; id: string; proof: string; fields?: readonly DocumentOccurrenceField[] }
  | { kind: "reference"; source: QueryReference }
  | { kind: "index"; array: QueryReference; index: QueryReference }
  | { kind: "executable"; application: ExecutableApplication; inputs: ReadonlyMap<ExecutableRead, QueryReference>;
      fallback?: QueryAlternative }
  | DeclaredQueryPlan
>;

export type QueryRetirement = Readonly<{ name: string; lifetime: object }>;
export type QueryChange = Readonly<{ kind: "establish"; name: string; plan: QueryPlan }>
  | (QueryRetirement & Readonly<{ kind: "retire" }>)
  | (QueryRetirement & Readonly<{ kind: "sample"; id: string; value: HsonDataValue }>);

export type QueryResult = Readonly<{
  lifetime: object;
  plan: QueryPlan;
  retiredSources?: ReadonlySet<string>;
  pendingValue?: true;
  root?: HsonNode;
  value?: HsonDataValue;
}>;

export type QueryResults = ReadonlyMap<string, QueryResult>;
type QueryWork = Readonly<{ charge: number; reads: readonly string[] }>;
export type QueryEvaluationEvidence = Readonly<{
  before?: ReadonlyMap<string, QueryWork>;
  after: Map<string, QueryWork>;
  affected: (identity: LiveMapLibraryIdentity, path: QueryPath) => boolean;
}>;
export type WithdrawalDependencies = Readonly<{
  data(identity: LiveMapLibraryIdentity, path: LivePath): boolean;
  queries: Set<string>;
  retiringQueries?: ReadonlySet<string>;
}>;

export type QueryRestoreEvidence = ReadonlyMap<string, HsonDataValue>;
export type AuthoredQueryMember = Readonly<{ name: string; declaration: AuthoredQuery }>
  | Readonly<{ name: string; information: Readonly<{id: string; proof: string; fields?: readonly DocumentOccurrenceField[]; owned?: true}> }>;

export function capture_query_collection(collection: string, input: unknown, remaining: number): readonly Extract<AuthoredQueryMember, {declaration: AuthoredQuery}>[] {
  if (!is_maintained_definition_name(collection) || input === null || typeof input !== "object" || Array.isArray(input)) {
    throw new TypeError("Query collections require one valid name and a keyed definition object.");
  }
  const members = Reflect.ownKeys(input);
  if (members.length === 0 || members.length > remaining) throw new Error("Query collection member count is outside the allowed range.");
  return members.map(member => {
    if (typeof member !== "string" || !is_maintained_definition_name(member)) throw new TypeError("Invalid Query member name.");
    const source: unknown = Reflect.get(input, member);
    if (typeof source !== "string") throw new TypeError("Query members require authored Hson.query source.");
    return { name: `${collection}/${member}`, declaration: parse_authored_query(source) };
  });
}

export function bind_query_reference(reference: AuthoredReference,
  resolveData: (name: string) => LiveMapLibraryIdentity | undefined): QueryReference {
  if (reference.member !== undefined) return { kind: "query", name: `${reference.library}/${reference.member}`, path: reference.path };
  const library = resolveData(reference.library);
  if (library === undefined) {
    throw new TypeError(`Unknown Data Library ${JSON.stringify(reference.library)} in maintained reference at offset ${reference.start}.`);
  }
  return { kind: "data", library, path: reference.path };
}

export function establish_authored_queries(members: readonly AuthoredQueryMember[],
  resolveData: (name: string) => LiveMapLibraryIdentity | undefined): readonly QueryChange[] {
  if (members.length > QUERY_MAX_MEMBERS) throw new Error("Query admission count exceeds the limit.");
  return members.map(member => {
    if ("information" in member) return { kind: "establish", name: member.name, plan: { kind: "information", id: member.information.id, proof: member.information.proof, fields: member.information.fields } };
    const {name, declaration} = member;
    if (declaration.result.kind === "executable") {
      const { application } = declaration.result;
      const inputs = new Map<ExecutableRead, QueryReference>();
      for (const operand of executable_application_reads(application)) {
        if (operand.kind !== "maintained") throw new TypeError("Executable Query requires maintained operands.");
        inputs.set(operand, bind_query_reference(operand.reference, resolveData));
      }
      const {fallback, fallbackReference} = application;
      return { kind: "establish", name, plan: { kind: "executable", application, inputs,
        ...(fallbackReference !== undefined ? {fallback: bind_query_reference(fallbackReference, resolveData)}
          : fallback === undefined ? {} : {fallback: {value: fallback}}),
      } };
    }
    const bindRead = (operand: AuthoredQueryRead): QueryRead => operand.kind === "local" ? operand
      : { kind: "source", reference: bind_query_reference(operand.reference, resolveData),
        ...(operand.reference.alternatives === undefined ? {} : {alternatives: operand.reference.alternatives
          .map(alternative => "value" in alternative ? alternative : bind_query_reference(alternative, resolveData))}) };
    const bind = (operand: AuthoredQueryOperand): QueryOperand => operand.kind === "literal" ? operand
      : operand.kind === "interpolation" ? {...operand, slots: operand.slots.map(slot => ({...slot, operand: bindRead(slot.operand)}))}
      : bindRead(operand);
    const locals = declaration.locals.map(local => ({ ...local, operand: bind(local.operand) }));
    const result = declaration.result.kind === "pick" ? declaration.result
      : { kind: "value" as const, operand: bind(declaration.result.operand) };
    return { kind: "establish", name, plan: { kind: "declaration", locals, result } };
  });
}

export const QUERY_MAX_MEMBERS = 256;
const MAX_QUERY_MATERIAL = 4_000_000;

function own_reference(reference: QueryReference): QueryReference {
  const source = reference.path;
  const length = source.length;
  if (!Number.isSafeInteger(length) || length < 0 || length >= HSON_MAX_NESTING) {
    throw new TypeError("Query path exceeds the canonical nesting limit.");
  }
  const path: (LivePathPart | AuthoredPathPart)[] = [];
  for (let index = 0; index < length; index += 1) {
    const part = source[index];
    if (typeof part !== "string" && (typeof part !== "number" || !Number.isSafeInteger(part) || part < 0 || Object.is(part, -0))) {
      throw new TypeError("Query path requires exact keys and nonnegative safe integer indices.");
    }
    path.push(part);
  }
  Object.freeze(path);
  return reference.kind === "data" ? Object.freeze({ kind: "data", library: reference.library, path })
    : Object.freeze({ kind: "query", name: reference.name, path });
}

function own_plan(plan: QueryPlan): QueryPlan {
  switch (plan.kind) {
    case "information": return Object.freeze({ ...plan });
    case "reference": return Object.freeze({ kind: "reference", source: own_reference(plan.source) });
    case "index": return Object.freeze({ kind: "index", array: own_reference(plan.array), index: own_reference(plan.index) });
    case "executable": return Object.freeze({ ...plan, inputs: new Map([...plan.inputs].map(([read, reference]) => [read, own_reference(reference)])),
      ...(plan.fallback === undefined ? {} : {
        fallback: "value" in plan.fallback ? Object.freeze({...plan.fallback}) : own_reference(plan.fallback),
      }),
    });
    case "declaration": {
      const own_local = (operand: QueryLexicalReference): QueryLexicalReference =>
        Object.freeze({ kind: "local", name: operand.name, path: Object.freeze([...operand.path]) });
      const own_read = (operand: QueryRead): QueryRead => operand.kind === "local" ? own_local(operand)
        : Object.freeze({ kind: "source", reference: own_reference(operand.reference),
          ...(operand.alternatives === undefined ? {} : {alternatives: Object.freeze(operand.alternatives
            .map(alternative => "value" in alternative ? Object.freeze({value: alternative.value}) : own_reference(alternative)))}) });
      const own_operand = (operand: QueryOperand): QueryOperand => operand.kind === "literal" ? Object.freeze({...operand})
        : operand.kind === "interpolation" ? Object.freeze({...operand,
          slots: Object.freeze(operand.slots.map(slot => Object.freeze({...slot, operand: own_read(slot.operand)})))})
        : own_read(operand);
      const locals = Object.freeze(plan.locals.map(local => Object.freeze({ ...local, operand: own_operand(local.operand) })));
      const own_predicate = (operand: PredicateOperand): PredicateOperand => operand.kind === "scalar"
        ? Object.freeze({ ...operand })
        : Object.freeze({ kind: "reference", reference: Object.freeze({ ...operand.reference, path: Object.freeze([...operand.reference.path]) }) });
      const result = plan.result.kind === "pick" ? Object.freeze({ ...plan.result, source: own_local(plan.result.source),
        left: own_predicate(plan.result.left), right: own_predicate(plan.result.right) })
        : Object.freeze({ kind: "value" as const, operand: own_operand(plan.result.operand) });
      return Object.freeze({ kind: "declaration", locals, result });
    }
  }
}

export function query_sources(plan: QueryPlan): readonly QueryReference[] {
  if (plan.kind === "information") return [];
  if (plan.kind === "reference") return [plan.source];
  if (plan.kind === "index") return [plan.array, plan.index];
  if (plan.kind === "executable") return [...plan.inputs.values(), ...(plan.fallback === undefined || "value" in plan.fallback ? [] : [plan.fallback])];
  const operands = plan.locals.map(local => local.operand);
  if (plan.result.kind === "value") operands.push(plan.result.operand);
  return operands.flatMap(operand => operand.kind === "interpolation" ? operand.slots.map(slot => slot.operand) : [operand])
    .flatMap(operand => operand.kind === "source" ? [
    operand.reference, ...(operand.alternatives ?? []).filter((alternative): alternative is QueryReference => !("value" in alternative)),
  ] : []);
}

class PendingQueryValue extends Error {}

function evaluate_declaration(plan: DeclaredQueryPlan, name: string,
  read: (reference: QueryReference, suffix?: LivePath, allowMissing?: boolean) => OrderedProjectedValue | undefined, charge: (amount: number) => void, missing: () => Error): OrderedProjectedValue {
  const locals = new Map<string, OrderedProjectedValue>();
  const lexical = ({ name: local, path }: QueryLexicalReference): OrderedProjectedValue => {
    let value = locals.get(local);
    for (const part of path) {
      charge(1 + (typeof part === "string" && is_ordered_projected_object(value)
        ? value.entries.length * (part.length + 1) : 0));
      if (value === undefined) break;
      value = ordered_projected_value_at(value, [part]);
    }
    if (value === undefined) throw new Error(`Query ${name} could not resolve required local ${local}.`);
    return value;
  };
  const operand = (input: QueryOperand): OrderedProjectedValue => {
    if (input.kind === "literal") return input.value;
    if (input.kind === "interpolation") {
      let charged = 0;
      return interpolate_part_string(input.text, input.slots, slot => {
        const value = operand(slot.operand);
        if (!is_projected_scalar(value)) throw new TypeError("Query interpolation requires scalar Data.");
        return value;
      }, length => { charge(length - charged); charged = length; })!;
    }
    if (input.kind === "local") return lexical(input);
    let value = read(input.reference, undefined, input.alternatives !== undefined);
    for (const alternative of input.alternatives ?? []) {
      if (value !== undefined) break;
      value = "value" in alternative ? alternative.value : read(alternative, undefined, true);
    }
    if (value === undefined) throw missing();
    return value;
  };
  for (const local of plan.locals) {
    const value = operand(local.operand);
    if (!is_declarative_data_value(local.type, value)) {
      throw new TypeError(`Query ${name} local ${local.name} requires ${local.type} Data.`);
    }
    locals.set(local.name, value);
  }
  const result = plan.result;
  if (result.kind === "value") return operand(result.operand);
  const array = lexical(result.source);
  if (!Array.isArray(array)) throw new TypeError(`Query ${name} pick requires an array.`);
  const compare = (operand: PredicateOperand) => (item: OrderedProjectedValue, index: number) => {
    if (operand.kind === "scalar") return operand.value;
    const { name, path } = operand.reference;
    const slot = query_iterator_slot(name, result.member, result.index);
    return query_path_value(slot === "index" ? index : slot === "member" ? item : locals.get(name), path, charge);
  };
  const selected = query_pick(array, compare(result.left), compare(result.right), charge, side => {
    const operand = side === "left" ? result.left : result.right;
    const label = operand.kind === "reference" ? `binding ${operand.reference.reference}` : side;
    throw new TypeError(`Query ${name} predicate ${label} requires scalar Data.`);
  });
  if (selected !== undefined) return selected;
  throw new Error(`Query ${name} pick found no matching array member.`);
}

/** Plans own no Data destinations. The returned inventory is private until candidate installation. */
export function evaluate_queries(
  installed: QueryResults,
  dataRoot: (identity: LiveMapLibraryIdentity) => HsonNode | undefined,
  changes: readonly QueryChange[] = [],
  expected?: QueryRestoreEvidence,
  withdrawal?: WithdrawalDependencies,
  answers?: ReadonlyMap<object, OrderedProjectedValue>,
  evidence?: QueryEvaluationEvidence,
): QueryResults {
  if (installed.size === 0 && changes.length === 0 && expected === undefined) return installed;
  return prepare_query_evaluation(installed, dataRoot, changes, withdrawal, answers, evidence).complete(expected);
}

/** Resolve pure Query results once against the candidate presented by the caller. */
export function prepare_query_evaluation(
  installed: QueryResults,
  dataRoot: (identity: LiveMapLibraryIdentity, path: QueryPath) => HsonNode | undefined,
  changes: readonly QueryChange[],
  withdrawal?: WithdrawalDependencies,
  answers?: ReadonlyMap<object, OrderedProjectedValue>,
  evidence?: QueryEvaluationEvidence,
) {
  const count = changes.length;
  if (!Number.isSafeInteger(count) || count < 0 || count > QUERY_MAX_MEMBERS) {
    throw new Error("Query change count exceeds the limit.");
  }
  const pending = new Map<string, QueryResult>(installed);
  const touched = new Set<string>();
  for (let index = 0; index < count; index += 1) {
    const change = changes[index]!;
    const { name } = change;
    const [collection, member, extra] = name.split("/");
    if (extra !== undefined || !is_maintained_definition_name(collection) || !is_maintained_definition_name(member)) {
      throw new TypeError("Query requires a qualified collection/member name.");
    }
    if (touched.has(name)) throw new Error(`Conflicting Query changes for ${name}.`);
    touched.add(name);
    const prior = pending.get(name);
    if (change.kind === "establish") {
      if (prior !== undefined) {
        if ((prior.plan.kind === "information") !== (change.plan.kind === "information")) {
          throw new Error(`Ambiguous maintained source ${name} is both an informational Event and a Query.`);
        }
        throw new Error(`Query ${name} is already established.`);
      }
      pending.set(name, Object.freeze({ lifetime: Object.freeze({}), plan: own_plan(change.plan) }));
    } else {
      if (prior === undefined || prior.lifetime !== change.lifetime) throw new Error(`Query ${name} has a stale lifetime.`);
      if (change.kind === "retire") pending.delete(name);
      else {
        if (prior.plan.kind !== "information" || prior.plan.id !== change.id) throw new Error("Obsolete Event information source.");
        pending.set(name, { lifetime: prior.lifetime, plan: prior.plan, value: change.value });
      }
    }
  }
  if (pending.size > QUERY_MAX_MEMBERS) throw new Error("Established Query count exceeds the limit.");
  const names = [...pending.keys()];
  for (const name of names) {
    for (const reference of query_sources(pending.get(name)!.plan)) {
      qualify_event_query_path(pending, reference);
      if (reference.kind === "query" && !pending.has(reference.name)
        && !pending.get(name)!.retiredSources?.has(reference.name)
        && (touched.has(name) || withdrawal?.retiringQueries?.has(reference.name) !== true)) {
        throw new Error(`Query ${name} requires missing Query ${reference.name}.`);
      }
    }
  }
  if (changes.length > 0) {
    const active = new Set<string>(), checked = new Set<string>();
    function verify(name: string) {
      if (checked.has(name)) return;
      if (active.has(name)) throw new Error(`Query dependency cycle involving ${name}.`);
      const definition = pending.get(name);
      if (definition === undefined) return;
      active.add(name);
      for (const source of query_sources(definition.plan)) {
        if (source.kind === "query" && !definition.retiredSources?.has(source.name)) verify(source.name);
      }
      active.delete(name);
      checked.add(name);
    }
    for (const name of names) verify(name);
  }
  const visiting = new Set<string>();
  const evaluated = new Map<string, QueryResult>();
  let work = 0;
  const charge = (amount: number) => {
    work += amount;
    if (work > MAX_QUERY_MATERIAL) throw new Error("Query candidate material limit exceeded.");
  };
  const priorWork = count === 0 && withdrawal === undefined && answers === undefined ? evidence?.before : undefined;
  const reusable = priorWork === undefined ? undefined : new Map<string, boolean>();
  function canReuse(name: string): boolean {
    if (reusable === undefined || !priorWork!.has(name)) return false;
    const known = reusable.get(name);
    if (known !== undefined) return known;
    const definition = installed.get(name);
    if (definition?.root === undefined || definition.retiredSources !== undefined) return false;
    reusable.set(name, false);
    const current = query_sources(definition.plan).every(source => source.kind === "data"
      ? !evidence!.affected(source.library, source.path) : canReuse(source.name));
    reusable.set(name, current);
    return current;
  }

  function result(name: string): QueryResult | undefined {
    const existing = evaluated.get(name);
    if (existing !== undefined) return existing;
    const definition = pending.get(name);
    if (definition === undefined) return undefined;
    if (visiting.has(name)) throw new Error(`Query dependency cycle involving ${name}.`);
    if (canReuse(name)) {
      const prior = installed.get(name)!;
      const proof = priorWork!.get(name)!;
      for (const dependency of proof.reads) result(dependency);
      charge(proof.charge);
      evidence!.after.set(name, proof);
      evaluated.set(name, prior);
      return prior;
    }
    visiting.add(name);
    const reads = evidence === undefined ? undefined : new Set<string>();
    let used = 0;
    const chargeRead = reads === undefined ? charge : (amount: number) => {
      charge(amount);
      used += amount;
    };
    const prior = installed.get(name);
    const wasUnavailable = prior !== undefined && prior.root === undefined;
    let affected = false, waitingForValue = false;
    const missing = () => waitingForValue ? new PendingQueryValue()
      : new Error(`Query ${name} could not resolve its required source or path.`);
    let lost = definition.retiredSources;
    if (!touched.has(name) && withdrawal?.retiringQueries !== undefined) {
      for (const reference of query_sources(definition.plan)) {
        if (reference.kind === "query" && withdrawal.retiringQueries.has(reference.name) && !lost?.has(reference.name)) {
          lost = new Set([...lost ?? [], reference.name]);
        }
      }
    }
    const read = (reference: QueryReference, suffix: LivePath = [], allowMissing = false): OrderedProjectedValue | undefined => {
      const path = [...reference.path, ...suffix];
      if (reference.kind === "query" && lost?.has(reference.name)) {
        affected = true;
        if (allowMissing) return undefined;
        throw new Error(`Query ${name} source ${reference.name} retired.`);
      }
      if (reference.kind === "query") reads?.add(reference.name);
      const input = reference.kind === "query" ? result(reference.name) : undefined;
      const root = reference.kind === "data" ? dataRoot(reference.library, path) : input?.root;
      waitingForValue ||= input?.pendingValue === true;
      affected ||= reference.kind === "data" ? withdrawal?.data(reference.library, path) === true
        : withdrawal?.queries.has(reference.name) === true || pending.has(reference.name) && root === undefined;
      let value: OrderedProjectedValue | undefined;
      try {
        value = root === undefined ? undefined : project_bounded_data_path(root, path, chargeRead);
      } catch (cause) {
        if (!(cause instanceof TypeError)) throw cause;
        throw new TypeError(`Query ${name} could not resolve its required source or path: ${cause.message}`, { cause });
      }
      if (value === undefined && !allowMissing) throw missing();
      return value;
    };
    try {
      const plan = definition.plan;
      let value: OrderedProjectedValue | undefined;
      if (plan.kind === "information") {
        if (definition.value === undefined) throw new PendingQueryValue();
        value = hson_data_value(definition.value);
      } else if (plan.kind === "index") {
        const index = read(plan.index);
        if (typeof index !== "number" || !Number.isSafeInteger(index) || index < 0 || Object.is(index, -0)) {
          throw new Error(`Query ${name} requires a valid array index.`);
        }
        value = read(plan.array, [index]);
      } else if (plan.kind === "executable") {
        value = answers?.get(definition.lifetime);
        if (value === undefined) {
          if (plan.fallback === undefined) throw new PendingQueryValue();
          value = "value" in plan.fallback ? plan.fallback.value : read(plan.fallback);
        }
      } else value = plan.kind === "declaration" ? evaluate_declaration(plan, name, read, chargeRead, missing) : read(plan.source);
      if (value === undefined) throw new Error(`Query ${name} could not resolve its required source or path.`);
      if (prior?.value !== undefined && ordered_projected_value_equal(hson_data_value(prior.value), value)) {
        evaluated.set(name, prior);
      } else {
        const root = projected_value_to_hson_root(value);
        qualify_livemap_data(root, "Query result");
        evaluated.set(name, Object.freeze({ lifetime: definition.lifetime, plan, root, value: hson_data_from_value(value) }));
      }
      if (reads !== undefined) evidence!.after.set(name, {charge: used, reads: [...reads]});
    } catch (cause) {
      const pendingValue = cause instanceof PendingQueryValue;
      if (!pendingValue && (touched.has(name) || !wasUnavailable && !affected)) throw cause;
      affected = true;
      evaluated.set(name, wasUnavailable && lost === prior.retiredSources && pendingValue === (prior.pendingValue === true) ? prior : Object.freeze({
        lifetime: definition.lifetime, plan: definition.plan, ...(pendingValue ? {pendingValue: true as const} : {}), ...(lost === undefined ? {} : { retiredSources: lost }),
      }));
    } finally {
      visiting.delete(name);
    }
    if (affected) withdrawal?.queries.add(name);
    return evaluated.get(name);
  }
  return {
    root: (name: string) => result(name)?.root,
    complete(expected?: QueryRestoreEvidence): QueryResults {
      for (const name of names) result(name);
      for (const [name, value] of expected ?? []) {
        const selected = evaluated.get(name);
        if (selected?.value === undefined || !ordered_projected_value_equal(hson_data_value(selected.value), hson_data_value(value))) {
          throw new Error(`Saved Query result ${name} disagrees with its configured dependencies.`);
        }
      }
      return count === 0 && [...evaluated].every(([name, value]) => installed.get(name) === value) ? installed : evaluated;
    },
  };
}

function lexical_query_reference(plan: DeclaredQueryPlan, initial: QueryOperand): QueryReference | undefined {
  let operand = initial;
  let suffix: QueryPath = [];
  while (operand.kind === "local") {
    const { name, path } = operand;
    suffix = [...path, ...suffix];
    const local = plan.locals.find(local => local.name === name);
    if (local === undefined) return;
    operand = local.operand;
  }
  if (operand.kind !== "source") return;
  if (operand.alternatives !== undefined) return;
  return { ...operand.reference, path: [...operand.reference.path, ...suffix] };
}

function available_query_plan(results: QueryResults, name: string): QueryPlan | undefined {
  const selected = results.get(name);
  // A withdrawn definition can remain installed after its result is gone.
  return selected?.root === undefined ? undefined : selected.plan;
}

export function transparent_query_reference(plan: QueryPlan | undefined) {
  if (plan?.kind === "reference") return plan.source;
  if (plan?.kind === "declaration" && plan.result.kind === "value") return lexical_query_reference(plan, plan.result.operand);
}

/** A transparent projection can borrow its source coordinate for the current
 * turn. A reused result value is insufficient evidence for a selected member. */
export function transparent_query_source(results: QueryResults, name: string): Extract<QueryReference, { kind: "data" }> | undefined {
  const reference = transparent_query_reference(available_query_plan(results, name));
  if (reference === undefined || reference.kind === "data") return reference;
  const upstream = transparent_query_source(results, reference.name);
  return upstream === undefined ? undefined : { ...upstream, path: [...upstream.path, ...reference.path] };
}

/** Recover an exact indexed source from the same accepted inputs as the Query.
 * The caller owns the transient predecessor and successor reads. @internal */
export function indexed_query_source(results: QueryResults, name: string,
  readIndex: (reference: QueryReference) => OrderedProjectedValue | undefined): Extract<QueryReference, { kind: "data" }> | undefined {
  const plan = available_query_plan(results, name);
  let reference = transparent_query_reference(plan);
  let array: QueryReference | undefined, indexSource: QueryReference | undefined;
  if (plan?.kind === "index") {
    array = plan.array;
    indexSource = plan.index;
  } else if (plan?.kind === "declaration" && plan.result.kind === "pick") {
    const { source } = plan.result;
    const operand = query_pick_index_operand(plan.result);
    // The other operand can be read independently of the array member.
    if (operand?.kind === "reference") {
      array = lexical_query_reference(plan, source);
      indexSource = lexical_query_reference(plan, { kind: "local", name: operand.reference.name, path: operand.reference.path });
    } else if (operand?.kind === "scalar" && query_index(operand.value)) {
      array = lexical_query_reference(plan, source);
      if (array !== undefined) reference = { ...array, path: [...array.path, operand.value] };
    }
  }
  if (array !== undefined && indexSource !== undefined) {
    const index = readIndex(indexSource);
    if (query_index(index)) {
      reference = { ...array, path: [...array.path, index] };
    }
  }
  if (reference === undefined || reference.kind === "data") return reference;
  const upstream = indexed_query_source(results, reference.name, readIndex);
  return upstream === undefined ? undefined : { ...upstream, path: [...upstream.path, ...reference.path] };
}

function qualify_event_query_path(results: QueryResults, reference: QueryReference): void {
  if (reference.kind !== "query") return;
  const plan = results.get(reference.name)?.plan;
  if (plan?.kind !== "information" || plan.fields === undefined) return;
  const issue = event_packet_path_issue(reference.name, plan.fields, reference.path);
  if (issue !== undefined) throw new TypeError(issue);
}

/** Private read scope over one complete canonical candidate. */
export function maintained_value_reader(results: QueryResults, data: (name: string) => HsonNode | undefined,
  withheld?: (reference: AuthoredReference) => boolean) {
  let remaining = MAX_QUERY_MATERIAL;
  const charge = (work: number) => {
    remaining -= work;
    if (remaining < 0) throw new Error("Maintained Part input material limit exceeded.");
    return remaining;
  };
  const qualify = (reference: AuthoredReference) => {
    const name = reference.member === undefined ? reference.library : `${reference.library}/${reference.member}`;
    if (reference.member === undefined ? data(name) === undefined : !results.has(name)) {
      if (withheld?.(reference)) return;
      throw new Error(`Unknown maintained reference root ${JSON.stringify(name)}.`);
    }
    if (reference.member !== undefined) qualify_event_query_path(results, {kind: "query", name, path: reference.path});
  };
  const read = (reference: AuthoredReference): OrderedProjectedValue | undefined => {
    qualify(reference);
    const query = reference.member === undefined ? undefined : results.get(`${reference.library}/${reference.member}`);
    if (query !== undefined && query.root === undefined) return undefined;
    const root = reference.member === undefined ? data(reference.library) : query?.root;
    if (root === undefined) return undefined;
    return project_bounded_data_path(root, reference.path, charge);
  };
  const eventBacked = (reference: AuthoredReference): boolean => {
    if (reference.member === undefined) return false;
    const seen = new Set<string>();
    function derivesFromEvent(name: string): boolean {
      if (seen.has(name)) return false;
      seen.add(name);
      const definition = results.get(name);
      return definition !== undefined && (definition.plan.kind === "information" || query_sources(definition.plan)
        .some(source => source.kind === "query" && derivesFromEvent(source.name)));
    }
    return derivesFromEvent(`${reference.library}/${reference.member}`);
  };
  return Object.assign(read, { qualify, eventBacked, charge, hasLibrary: (name: string) => data(name) !== undefined });
}

/** Detached construction uses the same Query evaluator before any Library can be observed. */
export function preview_maintained_values(members: readonly AuthoredQueryMember[], installed: QueryResults,
  pending: readonly Readonly<{ name: string; root: HsonNode }>[],
  installedSource: (name: string) => LiveMapLibraryIdentity | undefined = () => undefined,
  installedRoot: (identity: LiveMapLibraryIdentity) => HsonNode | undefined = () => undefined) {
  const additions = new Map(pending.map(entry => [entry.name, entry]));
  const roots = new Map<LiveMapLibraryIdentity, HsonNode>(pending.map(entry => [entry, entry.root]));
  const source = (name: string) => additions.get(name) ?? installedSource(name);
  const root = (identity: LiveMapLibraryIdentity) => roots.get(identity) ?? installedRoot(identity);
  const results = members.length === 0 ? installed : evaluate_queries(installed, root, establish_authored_queries(members, source));
  return maintained_value_reader(results, name => {
    const identity = source(name);
    return identity === undefined ? undefined : root(identity);
  });
}
