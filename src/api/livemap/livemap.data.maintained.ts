import { ordered_projected_value_equal, type OrderedProjectedValue } from "../../core/ordered-projected-value.js";
import type { HsonNode } from "../../core/types.js";
import type { LivePath } from "../../types/livemap.types.js";
import type { AuthoredReference } from "../../internal/maintained-reference.js";
import { informational_document_event } from "../../internal/document-occurrences.js";
import { clone_live_root, keys_live_path, project_bounded_data_path } from "./livemap.editor.js";
import { plan_write_ops, type LiveMapCoreWriteOp } from "./livemap.data-planner.js";
import { establish_authored_queries, evaluate_queries, maintained_value_reader, prepare_query_evaluation, query_sources,
  type AuthoredQueryMember, type QueryChange, type QueryEvaluationEvidence, type QueryRestoreEvidence, type QueryResults, type WithdrawalDependencies } from "./livemap.queries.js";
import type { LiveMapLibraryIdentity } from "./livemap.library.js";
import type { OccurrenceDefinition } from "./livemap.data.occurrence.js";

export type MaintainedDataFallback = Readonly<{value: OrderedProjectedValue}>
  | Readonly<{reference: AuthoredReference; alternative?: MaintainedDataFallback}>;
export type AuthoredDataField = Readonly<{ key: string; reference: AuthoredReference; fallback?: MaintainedDataFallback }>;
export type MaintainedDataDefinition = Readonly<{
  name: string;
  dataFields?: readonly AuthoredDataField[];
  dataMembers?: readonly string[];
}>;
type BoundRead = Readonly<{
  source: Readonly<{ kind: "data"; identity: LiveMapLibraryIdentity }> | Readonly<{ kind: "query"; name: string }>;
  reference: AuthoredReference;
  retired?: true;
}>;
type BoundOperand = BoundRead | Readonly<{value: OrderedProjectedValue}>;
type BoundField = Readonly<{
  receiver: LiveMapLibraryIdentity;
  operands: readonly BoundOperand[];
  name: string;
  key: string;
  members?: readonly string[];
}>;
export type MaintainedDataPlan = Readonly<{
  fields: readonly BoundField[];
  destinations: ReadonlyMap<LiveMapLibraryIdentity, ReadonlyMap<string, BoundField>>;
}>;

const MAX_FIELDS = 256;
const MAX_PROJECTION_WORK = 4_000_000;

type Destination = Readonly<{ name: string; key: string }>;
export type MaintainedDataDestinations = Readonly<{
  destinations: ReadonlyMap<LiveMapLibraryIdentity, ReadonlyMap<string, Destination>>;
}>;

function describe(field: Destination): string {
  return `${field.name}[${JSON.stringify(field.key)}]`;
}

function index_fields(fields: readonly BoundField[]): MaintainedDataPlan {
  const destinations = new Map<LiveMapLibraryIdentity, Map<string, BoundField>>();
  for (const field of fields) {
    let keys = destinations.get(field.receiver);
    if (keys === undefined) destinations.set(field.receiver, keys = new Map());
    if (keys.has(field.key)) throw new Error(`Duplicate maintained Data destination ${describe(field)}.`);
    keys.set(field.key, field);
  }
  return { fields, destinations };
}

/** Resolve trusted receiving declarations against the proposed source inventory. */
export function bind_maintained_data(definitions: readonly MaintainedDataDefinition[],
  resolve: (name: string) => LiveMapLibraryIdentity | undefined, queryNames: ReadonlySet<string>,
  installed?: MaintainedDataPlan): MaintainedDataPlan | undefined {
  let fields: BoundField[] | undefined;
  for (const { name, dataFields, dataMembers } of definitions) {
    for (const { key, reference, fallback } of dataFields ?? []) {
      const label = describe({name, key});
      function bind(read: AuthoredReference): BoundRead | undefined {
        const {library, member} = read;
        if (member === undefined) {
          const identity = resolve(library);
          if (identity === undefined) throw new Error(`Maintained Data ${label} requires ordinary Data Library "${library}" at offset ${read.start}.`);
          return {reference: read, source: {kind: "data", identity}};
        }
        const address = `${library}/${member}`;
        return queryNames.has(address) ? {reference: read, source: {kind: "query", name: address}} : undefined;
      }
      const primary = bind(reference);
      if (primary === undefined) {
        if (fallback !== undefined) throw new Error(`Maintained Data ${label} cannot use an informational Event in an OR selection.`);
        continue;
      }
      const operands: BoundOperand[] = [primary];
      let next = fallback;
      while (next !== undefined) {
        if ("value" in next) {
          operands.push(next);
          break;
        }
        const read = bind(next.reference);
        if (read === undefined) throw new Error(`Maintained Data ${label} OR alternatives require an ordinary Data Library or Query.`);
        operands.push(read);
        next = next.alternative;
      }
      const receiver = resolve(name);
      if (receiver === undefined) throw new Error(`Invalid maintained Data receiver ${name}.`);
      fields ??= [...(installed?.fields ?? [])];
      if (fields.length >= MAX_FIELDS) throw new Error("Maintained Data field count exceeds the LiveMap limit.");
      fields.push({ receiver, operands, name, key, members: dataMembers });
    }
  }
  return fields === undefined ? installed : index_fields(fields);
}

export function surviving_maintained_data(plan: MaintainedDataPlan | undefined,
  includes: (identity: LiveMapLibraryIdentity) => boolean,
  retiringQueries?: ReadonlySet<string>): MaintainedDataPlan | undefined {
  if (plan === undefined) return undefined;
  const retained = plan.fields.filter(field => includes(field.receiver)).map(field => {
    if (retiringQueries === undefined) return field;
    const operands = field.operands.map(operand => "source" in operand && !operand.retired && operand.source.kind === "query"
      && retiringQueries.has(operand.source.name) ? {...operand, retired: true as const} : operand);
    return operands.every((operand, index) => operand === field.operands[index]) ? field : {...field, operands};
  });
  return retained.length === 0 ? undefined
    : retained.length === plan.fields.length && retained.every((field, index) => field === plan.fields[index]) ? plan : index_fields(retained);
}

type ApplyField = (identity: LiveMapLibraryIdentity, key: string, value: OrderedProjectedValue | undefined,
  field: string, before?: string) => void;

/** The caller has already excluded changes to definitions and source availability.
 * Include all arms and destinations, even when the last evaluation did not read them. */
export function maintained_values_use_data(plan: MaintainedDataPlan | undefined, queries: QueryResults,
  affected: (identity: LiveMapLibraryIdentity, path: LivePath) => boolean): boolean {
  for (const field of plan?.fields ?? []) {
    if (affected(field.receiver, [field.key]) || field.operands.some(operand => "source" in operand
      && operand.source.kind === "data" && affected(operand.source.identity, operand.reference.path))) return true;
  }
  for (const {plan: query} of queries.values()) {
    if (query_sources(query).some(source => source.kind === "data" && affected(source.library, source.path))) return true;
  }
  return false;
}

/** Walk the candidate's required paths. Data fields and pure Query results each
 * complete once. Whole object reads depend on every maintained member. */
export function evaluate_maintained_values(plan: MaintainedDataPlan | undefined, installed: QueryResults,
  rootFor: (identity: LiveMapLibraryIdentity) => HsonNode | undefined, changed: ApplyField,
  changes: readonly QueryChange[] = [], expected?: QueryRestoreEvidence,
  withdrawal?: WithdrawalDependencies & { affect(identity: LiveMapLibraryIdentity, key: string, absent: boolean): void },
  evidence?: QueryEvaluationEvidence): QueryResults {
  if (plan === undefined) return evaluate_queries(installed, rootFor, changes, expected, withdrawal, undefined, evidence);
  function budget() {
    let remaining = MAX_PROJECTION_WORK;
    return (work: number) => {
      remaining -= work;
      if (remaining < 0) throw new Error("Maintained Data candidate material limit exceeded.");
    };
  }
  const chargeSource = budget(), chargeDestinationPath = budget(), chargeDestinationValue = budget();
  const visiting = new Set<BoundField>(), complete = new Set<BoundField>();
  const read_data: Parameters<typeof prepare_query_evaluation>[1] = (identity, path) => {
    const keys = plan.destinations.get(identity);
    if (keys !== undefined) {
      const first = path[0];
      if (first === undefined) {
        for (const field of keys.values()) visit(field);
      } else {
        // A receiving object starts with an exact string key.
        const key = typeof first === "string" ? first : undefined;
        const field = key === undefined ? undefined : keys.get(key);
        if (field !== undefined) visit(field);
      }
    }
    return rootFor(identity);
  };
  const queries = prepare_query_evaluation(installed, read_data, changes, withdrawal);

  function visit(field: BoundField): void {
    if (complete.has(field)) return;
    const label = describe(field);
    if (visiting.has(field)) throw new Error(`Maintained Data dependency cycle at ${label}.`);
    visiting.add(field);
    const destination = rootFor(field.receiver);
    if (destination === undefined) throw new Error(`Maintained Data ${label} requires its original receiver Library.`);
    let affected = withdrawal?.data(field.receiver, [field.key]) === true;
    let value: OrderedProjectedValue | undefined;
    let required: string | undefined;
    for (const operand of field.operands) {
      if ("value" in operand) {
        value = operand.value;
        break;
      }
      const {source, reference: {path}, retired} = operand;
      const root = retired ? undefined : source.kind === "query" ? queries.root(source.name) : read_data(source.identity, path);
      affected ||= retired === true || (source.kind === "query"
        ? withdrawal?.queries.has(source.name) === true : withdrawal?.data(source.identity, path) === true);
      if (root === undefined) {
        required = source.kind === "query" ? `requires its original Query ${source.name}` : "requires its original source and receiver Libraries";
        continue;
      }
      try { value = project_bounded_data_path(root, path, chargeSource); }
      catch (cause) {
        if (!affected || field.operands.length > 1) throw new Error(`Maintained Data ${label} could not read its required source path.`, {cause});
      }
      if (value !== undefined) break;
      required = "could not resolve its required source path";
    }
    if (value === undefined && !affected) throw new Error(`Maintained Data ${label} ${required ?? "could not resolve an OR alternative"}.`);
    if (affected) withdrawal?.affect(field.receiver, field.key, value === undefined);
    const before = project_bounded_data_path(destination, [field.key], chargeDestinationPath, chargeDestinationValue);
    if (value === undefined ? before !== undefined : before === undefined || !ordered_projected_value_equal(before, value)) {
      const members = field.members;
      let anchor: string | undefined;
      if (before === undefined && members !== undefined) {
        const keys = new Set(keys_live_path(destination, []));
        anchor = members.slice(members.indexOf(field.key) + 1).find(key => keys.has(key));
      }
      changed(field.receiver, field.key, value, label, anchor);
    }
    visiting.delete(field);
    complete.add(field);
  }
  for (const field of plan.fields) visit(field);
  return queries.complete(expected);
}

export function verify_maintained_values(plan: MaintainedDataPlan | undefined, installed: QueryResults,
  rootFor: (identity: LiveMapLibraryIdentity) => HsonNode | undefined,
  changes?: readonly QueryChange[], expected?: QueryRestoreEvidence): QueryResults {
  const results = evaluate_maintained_values(plan, installed, rootFor, (_identity, _key, _value, field) => {
    throw new Error(`Saved material disagrees with maintained Data ${field}.`);
  }, changes, expected);
  for (const [identity, fields] of plan?.destinations ?? []) {
    const first = fields.values().next().value;
    if (first?.members === undefined) continue;
    const root = rootFor(identity)!;
    let previous = -1;
    for (const key of keys_live_path(root, []) ?? []) {
      if (!fields.has(key)) continue;
      const index = first.members.indexOf(key);
      if (index <= previous) throw new Error(`Saved maintained Data ${first.name} is out of authored order.`);
      previous = index;
    }
  }
  return results;
}

/** Resolve initial material before Schema admission and Document composition. */
export function realize_maintained_definitions<T extends OccurrenceDefinition & Readonly<{
  family: "data" | "document"; root: HsonNode; validation?: unknown;
}>>(definitions: readonly T[], members: readonly AuthoredQueryMember[], installed: QueryResults = new Map(),
  installedSource: (name: string) => LiveMapLibraryIdentity | undefined = () => undefined,
  installedRoot: (identity: LiveMapLibraryIdentity) => HsonNode | undefined = () => undefined) {
  const pending = new Map(definitions.filter(entry => entry.family === "data" && entry.validation === undefined)
    .map(entry => [entry.name, entry]));
  const roots = new Map<LiveMapLibraryIdentity, HsonNode>([...pending.values()].map(entry => [entry, entry.root]));
  const resolve = (name: string) => pending.get(name) ?? installedSource(name);
  const queryNames = new Set([...installed].filter(([, query]) => query.plan.kind !== "information").map(([name]) => name).concat(members.filter(member => !("information" in member)).map(member => member.name)));
  for (const definition of definitions) for (const descriptor of definition.documentInteractions ?? []) {
    const source = informational_document_event(descriptor);
    if (source !== undefined && queryNames.has(source.address)) {
      throw new Error(`Ambiguous maintained source ${source.address} is both an informational Event and a Query.`);
    }
  }
  const plan = bind_maintained_data(definitions, resolve, queryNames);
  const changed = new Map<LiveMapLibraryIdentity, HsonNode>();
  const readRoot = (identity: LiveMapLibraryIdentity) => changed.get(identity) ?? roots.get(identity) ?? installedRoot(identity);
  const results = evaluate_maintained_values(plan, installed, readRoot, (identity, key, value, _label, before) => {
    let root = changed.get(identity);
    if (root === undefined) changed.set(identity, root = clone_live_root(roots.get(identity)!));
    plan_write_ops(root, [value === undefined ? { kind: "delete", path: [key] } : { kind: "set", path: [key], value, before }]);
  }, establish_authored_queries(members, resolve));
  return {
    definitions: definitions.map(definition => {
      const root = changed.get(definition);
      return root === undefined ? definition : { ...definition, root };
    }),
    read: maintained_value_reader(results, name => {
      const identity = resolve(name);
      return identity === undefined ? undefined : readRoot(identity);
    }),
  };
}

/** Inspect submitted intent before the planner can elide equal effects. */
export function assert_maintained_data_path(plan: MaintainedDataDestinations | undefined,
  receiver: LiveMapLibraryIdentity, path: readonly (number | string)[]): void {
  const keys = plan?.destinations.get(receiver);
  const first = path[0];
  const field = first === undefined ? keys?.values().next().value : typeof first === "string" ? keys?.get(first) : undefined;
  if (field !== undefined) throw new Error(`Independent mutation conflicts with maintained Data ${describe(field)}.`);
}

export function assert_maintained_data_writes(plan: MaintainedDataDestinations | undefined,
  receiver: LiveMapLibraryIdentity, writes: readonly LiveMapCoreWriteOp[]): void {
  if (!plan?.destinations.has(receiver)) return;
  for (const write of writes) {
    if (write.path.length === 0 && write.kind === "constructive-set") {
      for (const [key] of write.value.entries) assert_maintained_data_path(plan, receiver, [key]);
    } else if (write.path.length === 0 && write.kind === "rename") {
      assert_maintained_data_path(plan, receiver, [write.from]);
      assert_maintained_data_path(plan, receiver, [write.to]);
    } else assert_maintained_data_path(plan, receiver, write.path);
  }
}
