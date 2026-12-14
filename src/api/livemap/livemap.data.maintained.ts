import { ordered_projected_value_equal, type OrderedProjectedValue } from "../../core/ordered-projected-value.js";
import type { HsonNode } from "../../core/types.js";
import type { AuthoredReference } from "../../internal/maintained-reference.js";
import { clone_live_root, project_bounded_data_path } from "./livemap.editor.js";
import { plan_write_ops, type LiveMapCoreWriteOp } from "./livemap.data-planner.js";
import type { LiveMapLibraryIdentity } from "./livemap.library.js";

export type AuthoredDataField = Readonly<{ key: string; reference: AuthoredReference }>;
export type MaintainedDataDefinition = Readonly<{
  name: string;
  dataFields?: readonly AuthoredDataField[];
  dataMembers?: readonly string[];
}>;
type BoundField = Readonly<{
  receiver: LiveMapLibraryIdentity;
  source: LiveMapLibraryIdentity;
  name: string;
  key: string;
  reference: AuthoredReference;
}>;
export type MaintainedDataPlan = Readonly<{
  ordered: readonly BoundField[];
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

function index_fields(ordered: readonly BoundField[]): MaintainedDataPlan {
  const destinations = new Map<LiveMapLibraryIdentity, Map<string, BoundField>>();
  for (const field of ordered) {
    let keys = destinations.get(field.receiver);
    if (keys === undefined) destinations.set(field.receiver, keys = new Map());
    if (keys.has(field.key)) throw new Error(`Duplicate maintained Data destination ${describe(field)}.`);
    keys.set(field.key, field);
  }
  return { ordered, destinations };
}

/** Bind to Library lifetimes and order direct fields by overlapping source reads. */
export function bind_maintained_data(definitions: readonly MaintainedDataDefinition[],
  resolve: (name: string) => LiveMapLibraryIdentity | undefined,
  installed?: MaintainedDataPlan): MaintainedDataPlan | undefined {
  const authored = definitions.filter(definition => definition.dataFields?.some(field => field.reference.member === undefined));
  if (authored.length === 0) return installed;
  const fields = [...(installed?.ordered ?? [])];
  for (const { name, dataFields } of authored) {
    const receiver = resolve(name);
    if (receiver === undefined) throw new Error(`Invalid maintained Data receiver ${name}.`);
    for (const { key, reference } of dataFields ?? []) {
      if (reference.member !== undefined) continue;
      const source = resolve(reference.library);
      if (source === undefined) throw new Error(`Maintained Data ${name}[${JSON.stringify(key)}] requires ordinary Data Library "${reference.library}" at offset ${reference.start}.`);
      if (fields.length >= MAX_FIELDS) throw new Error("Maintained Data field count exceeds the LiveMap limit.");
      fields.push({ receiver, source, name, key, reference });
    }
  }
  const { destinations } = index_fields(fields);
  const ordered = new Set<BoundField>();
  const visiting = new Set<BoundField>();
  function visit(field: BoundField): void {
    if (ordered.has(field)) return;
    if (visiting.has(field)) throw new Error(`Maintained Data dependency cycle at ${describe(field)}.`);
    visiting.add(field);
    const prerequisites = destinations.get(field.source);
    if (prerequisites !== undefined) {
      // A maintained receiver is always an object. A numeric authored segment
      // at its root therefore selects an object key. An empty path reads all keys.
      const first = field.reference.path[0];
      if (first === undefined) {
        for (const dependency of prerequisites.values()) visit(dependency);
      } else {
        const dependency = prerequisites.get(typeof first === "string" ? first : first.key);
        if (dependency !== undefined) visit(dependency);
      }
    }
    visiting.delete(field);
    ordered.add(field);
  }
  for (const field of fields) visit(field);
  return { ordered: [...ordered], destinations };
}

export function surviving_maintained_data(plan: MaintainedDataPlan | undefined,
  includes: (identity: LiveMapLibraryIdentity) => boolean): MaintainedDataPlan | undefined {
  if (plan === undefined) return undefined;
  const retained = plan.ordered.filter(field => includes(field.receiver));
  return retained.length === plan.ordered.length ? plan : retained.length === 0 ? undefined : index_fields(retained);
}

/** Read one private candidate. The caller either applies an exact child set or verifies saved material. */
export function evaluate_maintained_data(plan: MaintainedDataPlan | undefined,
  rootFor: (identity: LiveMapLibraryIdentity) => HsonNode | undefined,
  changed: (identity: LiveMapLibraryIdentity, key: string, value: OrderedProjectedValue, field: string) => void): void {
  if (plan === undefined) return;
  function budget() {
    let remaining = MAX_PROJECTION_WORK;
    return (work: number) => {
      remaining -= work;
      if (remaining < 0) throw new Error("Maintained Data candidate material limit exceeded.");
    };
  }
  // An accepted destination contains exactly the selected source material.
  // Keep its comparison budget separate from its key lookup and the new
  // input so checking the accepted state costs no more than the original read.
  const chargeSource = budget(), chargeDestinationPath = budget(), chargeDestinationValue = budget();
  for (const field of plan.ordered) {
    const source = rootFor(field.source);
    const destination = rootFor(field.receiver);
    const label = describe(field);
    if (source === undefined || destination === undefined) throw new Error(`Maintained Data ${label} requires its original source and receiver Libraries.`);
    let value: OrderedProjectedValue | undefined;
    try { value = project_bounded_data_path(source, field.reference.path, chargeSource); }
    catch (cause) { throw new Error(`Maintained Data ${label} could not read its required source path.`, { cause }); }
    if (value === undefined) throw new Error(`Maintained Data ${label} could not resolve its required source path.`);
    const before = project_bounded_data_path(destination, [field.key], chargeDestinationPath, chargeDestinationValue);
    if (before === undefined || !ordered_projected_value_equal(before, value)) changed(field.receiver, field.key, value, label);
  }
}

export function verify_maintained_data(plan: MaintainedDataPlan | undefined,
  rootFor: (identity: LiveMapLibraryIdentity) => HsonNode | undefined): void {
  evaluate_maintained_data(plan, rootFor, (_identity, _key, _value, field) => {
    throw new Error(`Saved material disagrees with maintained Data ${field}.`);
  });
}

/** Resolve initial material before Schema admission and before Queries or composition read it. */
export function realize_maintained_data<T extends MaintainedDataDefinition & Readonly<{
  family: "data" | "document"; root: HsonNode; validation?: unknown;
}>>(definitions: readonly T[], installedRoot: (name: string) => HsonNode | undefined = () => undefined): readonly T[] {
  if (!definitions.some(definition => definition.dataFields?.length)) return definitions;
  const pending = new Map(definitions.map(definition => [definition.name, definition]));
  const installed = new Map<string, { root: HsonNode }>();
  const roots = new Map<LiveMapLibraryIdentity, HsonNode>();
  const plan = bind_maintained_data(definitions, name => {
    const definition = pending.get(name);
    if (definition !== undefined) {
      if (definition.family !== "data" || definition.validation !== undefined) return undefined;
      roots.set(definition, definition.root);
      return definition;
    }
    let source = installed.get(name);
    if (source === undefined) {
      const root = installedRoot(name);
      if (root === undefined) return undefined;
      installed.set(name, source = { root });
      roots.set(source, root);
    }
    return source;
  });
  const changed = new Map<LiveMapLibraryIdentity, HsonNode>();
  evaluate_maintained_data(plan, identity => changed.get(identity) ?? roots.get(identity), (identity, key, value) => {
    let root = changed.get(identity);
    if (root === undefined) changed.set(identity, root = clone_live_root(roots.get(identity)!));
    plan_write_ops(root, [{ kind: "set", path: [key], value }]);
  });
  return definitions.map(definition => {
    const root = changed.get(definition);
    return root === undefined ? definition : { ...definition, root };
  });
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
