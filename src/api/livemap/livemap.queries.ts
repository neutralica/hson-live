import { HSON_MAX_NESTING } from "../../core/constants.js";
import { ordered_projected_value_equal, type OrderedProjectedValue } from "../../core/ordered-projected-value.js";
import { projected_value_to_hson_root } from "../../core/projected-value-graph.js";
import type { HsonNode } from "../../core/types.js";
import type { LivePath, LivePathPart } from "../../types/livemap.types.js";
import { hson_data_from_value, hson_data_value, type HsonDataValue } from "../data/hson-data.js";
import { qualify_livemap_data } from "./livemap.node-admission.js";
import { project_bounded_data_path } from "./livemap.editor.js";
import type { LiveMapLibraryIdentity } from "./livemap.library.js";

export type QueryReference = Readonly<{ path: LivePath } & (
  | { kind: "data"; library: LiveMapLibraryIdentity }
  | { kind: "query"; name: string }
)>;

export type QueryPlan = Readonly<
  | { kind: "reference"; source: QueryReference }
  | { kind: "index"; array: QueryReference; index: QueryReference }
>;

export type QueryChange = Readonly<
  | { kind: "establish"; name: string; plan: QueryPlan }
  | { kind: "retire"; name: string; lifetime: object }
>;

type QueryResult = Readonly<{
  lifetime: object;
  plan: QueryPlan;
  root: HsonNode;
  value: HsonDataValue;
}>;

export type QueryResults = ReadonlyMap<string, QueryResult>;
export type QueryRestoreEvidence = ReadonlyMap<string, HsonDataValue>;

const MAX_QUERIES = 256;
const MAX_QUERY_MATERIAL = 4_000_000;

function own_reference(reference: QueryReference): QueryReference {
  const source = reference.path;
  const length = source.length;
  if (!Number.isSafeInteger(length) || length < 0 || length >= HSON_MAX_NESTING) {
    throw new TypeError("Query path exceeds the canonical nesting limit.");
  }
  const path: LivePathPart[] = [];
  for (let index = 0; index < length; index += 1) {
    const part = source[index];
    if (typeof part !== "string" && (typeof part !== "number" || !Number.isSafeInteger(part) || part < 0)) {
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
    case "reference": return Object.freeze({ kind: "reference", source: own_reference(plan.source) });
    case "index": return Object.freeze({ kind: "index", array: own_reference(plan.array), index: own_reference(plan.index) });
  }
}

function sources(plan: QueryPlan): readonly QueryReference[] {
  return plan.kind === "reference" ? [plan.source] : [plan.array, plan.index];
}

/** Plans own no Data destinations. The returned inventory is private until candidate installation. */
export function evaluate_queries(
  installed: QueryResults,
  dataRoot: (identity: LiveMapLibraryIdentity) => HsonNode | undefined,
  changes: readonly QueryChange[] = [],
  expected?: QueryRestoreEvidence,
): QueryResults {
  const count = changes.length;
  if (installed.size === 0 && count === 0 && expected === undefined) return installed;
  if (!Number.isSafeInteger(count) || count < 0 || count > MAX_QUERIES) {
    throw new Error("Query change count exceeds the limit.");
  }
  const pending = new Map<string, Readonly<{ lifetime: object; plan: QueryPlan }>>(installed);
  const touched = new Set<string>();
  for (let index = 0; index < count; index += 1) {
    const change = changes[index]!;
    const { name } = change;
    if (name.length > 1024 || !/^[^./]+\/[^./]+$/.test(name)) throw new TypeError("Query requires a qualified collection/member name.");
    if (touched.has(name)) throw new Error(`Conflicting Query changes for ${name}.`);
    touched.add(name);
    const prior = pending.get(name);
    if (change.kind === "establish") {
      if (prior !== undefined) throw new Error(`Query ${name} is already established.`);
      pending.set(name, Object.freeze({ lifetime: Object.freeze({}), plan: own_plan(change.plan) }));
    } else {
      if (prior === undefined || prior.lifetime !== change.lifetime) throw new Error(`Query ${name} retirement has a stale lifetime.`);
      pending.delete(name);
    }
  }
  if (pending.size > MAX_QUERIES) throw new Error("Established Query count exceeds the limit.");
  const waiting = [...pending].sort(([left], [right]) => left < right ? -1 : left === right ? 0 : 1).map(([name, definition]) => {
    const dependencies = sources(definition.plan).flatMap(reference => reference.kind === "query" ? [reference.name] : []);
    for (const dependency of dependencies) {
      if (!pending.has(dependency)) throw new Error(`Query ${name} requires missing Query ${dependency}.`);
    }
    return { name, definition, dependencies };
  });
  const evaluated = new Map<string, QueryResult>();
  let work = 0;
  const charge = (amount: number) => {
    work += amount;
    if (work > MAX_QUERY_MATERIAL) throw new Error("Query candidate material limit exceeded.");
  };

  while (waiting.length > 0) {
    const ready = waiting.findIndex(({ dependencies }) => dependencies.every(name => evaluated.has(name)));
    if (ready === -1) throw new Error(`Query dependency cycle involving ${waiting[0]!.name}.`);
    const { name, definition } = waiting.splice(ready, 1)[0]!;
    const read = (reference: QueryReference, suffix: LivePath = []): OrderedProjectedValue => {
      const root = reference.kind === "data" ? dataRoot(reference.library) : evaluated.get(reference.name)?.root;
      const value = root === undefined ? undefined : project_bounded_data_path(root, [...reference.path, ...suffix], charge);
      if (value === undefined) throw new Error(`Query ${name} could not resolve its required source or path.`);
      return value;
    };
    const plan = definition.plan;
    let value: OrderedProjectedValue;
    if (plan.kind === "index") {
      const index = read(plan.index);
      if (typeof index !== "number" || !Number.isSafeInteger(index) || index < 0 || Object.is(index, -0)) {
        throw new Error(`Query ${name} requires a valid array index.`);
      }
      value = read(plan.array, [index]);
    } else value = read(plan.source);
    const prior = installed.get(name);
    if (prior !== undefined && ordered_projected_value_equal(hson_data_value(prior.value), value)) {
      evaluated.set(name, prior);
    } else {
      const root = projected_value_to_hson_root(value);
      qualify_livemap_data(root, "Query result");
      evaluated.set(name, Object.freeze({ ...definition, root, value: hson_data_from_value(value) }));
    }
  }
  for (const [name, value] of expected ?? []) {
    const result = evaluated.get(name);
    if (result === undefined || !ordered_projected_value_equal(hson_data_value(result.value), hson_data_value(value))) {
      throw new Error(`Saved Query result ${name} disagrees with its configured dependencies.`);
    }
  }
  return count === 0 && [...evaluated].every(([name, result]) => installed.get(name) === result)
    ? installed : evaluated;
}
