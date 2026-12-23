import { is_executable_data } from "../../internal/executable-signature.js";
import { optional_ordered_projected_value_equal, type OrderedProjectedValue } from "../../core/ordered-projected-value.js";
import type { HsonNode } from "../../core/types.js";
import { executable_receiving } from "../../internal/executable-receiving.js";
import { bind_authored_executable } from "../../internal/executable-authored-binding.js";
import type { ExecutableRead } from "../transform/parsers/tokenize-hson.js";
import type { ExecutableApplication } from "../../internal/executable-application.js";
import type { ExecutableDefinition, ExecutableDestination } from "../../internal/executable-invocation.js";
import { lower_maintained_choice } from "../../internal/maintained-choice.js";
import type { AuthoredReference } from "../../internal/maintained-reference.js";
import type { LivePath } from "../../types/livemap.types.js";
import { keys_live_path, project_executable_input } from "./livemap.editor.js";
import type { LiveMapCoreWriteOp } from "./livemap.data-planner.js";
import { query_sources, type QueryResults } from "./livemap.queries.js";
import type { LiveMapLibraryIdentity } from "./livemap.library.js";
import type { MaintainedDataDestinations, MaintainedDataPlan } from "./livemap.data.maintained.js";
import type { OwnedLibraryDefinition } from "./livemap.libraries.js";

export type ExecutableReceivingSite = Readonly<ExecutableDestination & { application: ExecutableApplication }>;

export type ExecutableReceivingAuthorization = Readonly<{
  resolve(name: string, destination: ExecutableReceivingSite): ExecutableDefinition | undefined;
  report?(destination: ExecutableDestination, cause: unknown): void;
}>;
export type ExecutableReceivingControl = Readonly<{
  current(site: ExecutableDestination): boolean;
  dispose(): void;
}>;
type Writes = ReadonlyMap<LiveMapLibraryIdentity, readonly LiveMapCoreWriteOp[]>;
type Publish = (writes: Writes, assertCurrent: () => void, installed: () => void) => void;
type SourceDependencies = { data: Set<LiveMapLibraryIdentity>; queries: Set<string> };

const controls = new WeakMap<object, ExecutableReceivingControl>();
export function register_executable_receiving(map: object, control: ExecutableReceivingControl): void {
  controls.set(map, control);
}
export function executable_receiving_control(map: object): ExecutableReceivingControl | undefined {
  return controls.get(map);
}

export function bind_executable_receiving(definitions: readonly OwnedLibraryDefinition[], authorization: ExecutableReceivingAuthorization,
  dataIdentity: (name: string) => LiveMapLibraryIdentity | undefined,
  dataRoot: (identity: LiveMapLibraryIdentity) => HsonNode | undefined, getQueries: () => QueryResults,
  copies: MaintainedDataPlan | undefined, publish: Publish) {
  const dependencies = new Map<ExecutableReceivingSite, SourceDependencies>();
  const fallbacks = new Map<ExecutableReceivingSite, Readonly<{
    result: ExecutableDefinition["signature"]["result"];
    branches: readonly Readonly<{sources?: SourceDependencies; read: () => OrderedProjectedValue | undefined}>[];
  }>>();
  const published = new Set<ExecutableReceivingSite>();
  let active = true, scheduled = false;
  const authoredSites = new Map<LiveMapLibraryIdentity, Map<string, ExecutableReceivingSite>>();
  const sites: ExecutableReceivingSite[] = [];
  const members = new Map<ExecutableReceivingSite, readonly string[]>();
  const receivers = new Map<string, LiveMapLibraryIdentity>();
  for (const definition of definitions) {
    if (!definition.executableFields?.length) continue;
    const identity = dataIdentity(definition.name);
    if (identity === undefined || definition.dataMembers === undefined) throw new Error("Executable receiver requires its original Data Library.");
    const fields = new Map<string, ExecutableReceivingSite>();
    authoredSites.set(identity, fields);
    receivers.set(definition.name, identity);
    for (const field of definition.executableFields) {
      const site = {...field, library: definition.name};
      fields.set(site.key, site);
      sites.push(site);
      members.set(site, definition.dataMembers);
      dependencies.set(site, { data: new Set([identity]), queries: new Set() });
    }
  }
  if (!sites.length) return undefined;
  const destinationFields = new Map([...authoredSites].map(([identity, fields]) =>
    [identity, new Map([...fields].map(([key, site]) => [key, { key, name: site.library }]))]));
  const destinations: MaintainedDataDestinations = { destinations: destinationFields };

  function read_path(root: HsonNode, path: LivePath): OrderedProjectedValue | undefined {
    return project_executable_input(root, path, () => new RangeError("Executable input exceeds its projection limit."));
  }

  function resolve(reference: AuthoredReference, sources: SourceDependencies) {
    const producers = new Set<ExecutableDestination>();
    const queries = getQueries();
    const seenQueries = new Set<string>();
    const seenCopies = new Set<object>();
    function query(name: string) {
      if (seenQueries.has(name)) return;
      const selected = queries.get(name);
      if (selected === undefined) throw new Error(`Executable input requires Query ${name}.`);
      sources.queries.add(name);
      seenQueries.add(name);
      for (const source of query_sources(selected.plan)) {
        if (source.kind === "query") query(source.name);
        else data(source.library, source.path);
      }
    }
    function data(identity: LiveMapLibraryIdentity, path: LivePath) {
      sources.data.add(identity);
      const name = path[0];
      const own = authoredSites.get(identity);
      if (path.length === 0) for (const site of own?.values() ?? []) producers.add(site);
      else if (typeof name === "string") {
        const site = own?.get(name);
        if (site !== undefined) producers.add(site);
      }
      for (const [key, copy] of copies?.destinations.get(identity) ?? []) {
        if ((path.length && name !== key) || seenCopies.has(copy)) continue;
        seenCopies.add(copy);
        for (const operand of copy.operands) {
          if (!("source" in operand) || operand.retired) continue;
          if (operand.source.kind === "query") query(operand.source.name);
          else data(operand.source.identity, operand.reference.path);
        }
      }
    }
    if (reference.member !== undefined) {
      const name = `${reference.library}/${reference.member}`;
      query(name);
      const lifetime = queries.get(name)!.lifetime;
      return { producers: [...producers], read: () => {
        const current = getQueries().get(name);
        return current?.lifetime === lifetime && current.root !== undefined ? read_path(current.root, reference.path) : undefined;
      }};
    }
    const identity = dataIdentity(reference.library);
    if (identity === undefined) throw new Error(`Executable input requires Data Library ${reference.library}.`);
    data(identity, reference.path);
    return { producers: [...producers], read: () => {
      const root = dataRoot(identity);
      return root === undefined ? undefined : read_path(root, reference.path);
    }};
  }

  function write(site: ExecutableReceivingSite, value: OrderedProjectedValue | undefined) {
    const identity = receivers.get(site.library)!;
    const root = dataRoot(identity);
    if (root === undefined) throw new Error("Executable receiver is unavailable.");
    const keys = new Set(keys_live_path(root, []));
    const order = members.get(site)!;
    const before = keys.has(site.key) ? undefined : order.slice(order.indexOf(site.key) + 1).find(key => keys.has(key));
    const operation: LiveMapCoreWriteOp = value === undefined ? { kind: "delete", path: [site.key] }
      : { kind: "set", path: [site.key], value, before };
    return {identity, operation, present: keys.has(site.key)};
  }
  function sampleFallback(site: ExecutableReceivingSite, receiving?: (identity: LiveMapLibraryIdentity) => boolean,
    retiringQueries?: ReadonlySet<string>) {
    const fallback = fallbacks.get(site);
    if (fallback === undefined) return site.application.fallback;
    for (const {sources, read} of fallback.branches) {
      if (sources !== undefined && ([...sources.data].some(identity => receiving?.(identity) === false)
        || [...sources.queries].some(name => retiringQueries?.has(name)))) continue;
      const value = read();
      if (value === undefined) continue;
      if (!is_executable_data(fallback.result, value)) {
        throw new TypeError("Executable result fallback does not satisfy its linked signature.");
      }
      return value;
    }
    return site.application.fallback;
  }
  function fallbackWrites(selected = [...dependencies.keys()], receiving = (_identity: LiveMapLibraryIdentity) => true,
    retiringQueries?: ReadonlySet<string>) {
    const writes = new Map<LiveMapLibraryIdentity, LiveMapCoreWriteOp[]>();
    // Insert absent fields in authored order using the following installed member as an anchor.
    for (const site of selected) {
      if (!receiving(receivers.get(site.library)!)) continue;
      let value: OrderedProjectedValue | undefined;
      try { value = sampleFallback(site, receiving, retiringQueries); }
      catch { /* Invalid fallback material is unavailable during withdrawal. */ }
      const {identity, operation, present} = write(site, value);
      if (value === undefined && !present) continue;
      let list = writes.get(identity);
      if (list === undefined) writes.set(identity, list = []);
      list.push(operation);
    }
    return writes;
  }
  function definition(name: string, site: ExecutableReceivingSite) {
    const definition = authorization.resolve(name, site);
    if (definition === undefined || site.application.fallbackReference === undefined) return definition;
    const choice = lower_maintained_choice(site.application.fallbackReference);
    const branches = [choice, ...choice.alternatives ?? []].map(reference => {
      if ("value" in reference) return {read: () => reference.value};
      const sources = {data: new Set<LiveMapLibraryIdentity>(), queries: new Set<string>()};
      const bound = resolve(reference, sources);
      if (bound.producers.length) throw new TypeError("An executable fallback requires independent maintained sources.");
      return {sources, read: bound.read};
    });
    // The initial fallback has been established by the same admitted Data graph.
    const current = dataRoot(receivers.get(site.library)!);
    const value = current === undefined ? undefined : read_path(current, [site.key]);
    if (value !== undefined && !is_executable_data(definition.signature.result, value)) {
      throw new TypeError(`Executable ${name} has an incompatible maintained fallback.`);
    }
    fallbacks.set(site, {branches, result: definition.signature.result});
    return definition;
  }
  function bindOperand(operand: ExecutableRead, site: ExecutableReceivingSite) {
    if (operand.kind !== "maintained") throw new TypeError("A receiving Data field has no lexical Part bindings.");
    const choice = lower_maintained_choice(operand.reference);
    const sources = dependencies.get(site)!;
    const primary = resolve(choice, sources);
    if (choice.alternatives === undefined) return primary;
    const branches = [primary, ...choice.alternatives.map(alternative => "value" in alternative
      ? {producers: [], read: () => alternative.value} : resolve(alternative, sources))];
    return {
      producers: [...new Set(branches.flatMap(branch => branch.producers))],
      sample() {
        for (const branch of branches) {
          const value = branch.read();
          if (value !== undefined) return {value, producers: branch.producers, provenance: [branch]};
        }
        return undefined;
      },
    };
  }
  const graph = executable_receiving(sites, {
    admit(site) {
      return bind_authored_executable(site.application, definition(site.application.key, site), operand => bindOperand(operand, site));
    },
    publish(site, value, assertCurrent, installed) {
      const {identity, operation} = write(site, value);
      publish(new Map([[identity, [operation]]]), assertCurrent, () => {
        if (fallbacks.has(site)) published.add(site);
        installed();
      });
    },
    report(site, error) {authorization.report?.(site, error); },
  });
  function refresh() {
    graph.refresh();
    if (!active || scheduled || ![...fallbacks.keys()].some(site => !published.has(site))) return;
    scheduled = true;
    queueMicrotask(() => {
      scheduled = false;
      if (!active) return;
      for (const site of fallbacks.keys()) {
        if (published.has(site)) continue;
        try {
          const identity = receivers.get(site.library)!;
          const root = dataRoot(identity);
          if (root === undefined) continue;
          const value = sampleFallback(site);
          if (optional_ordered_projected_value_equal(value, read_path(root, [site.key]))) continue;
          const {operation} = write(site, value);
          publish(new Map([[identity, [operation]]]), () => {
            if (!active || !fallbacks.has(site) || published.has(site)) throw new Error("Obsolete executable fallback.");
          }, () => {});
        } catch (cause) {
          try { authorization.report?.(site, cause); } catch { /* Diagnostics do not own the receiving turn. */ }
        }
      }
    });
  }
  return {
    graph, destinations, fallbackWrites, refresh,
    dispose() {
      active = false;
      graph.dispose(false);
    },
    sites: () => dependencies.keys(),
    retiring(data: ReadonlySet<LiveMapLibraryIdentity> | undefined, queries: ReadonlySet<string>) {
      return graph.dependentSites(site => {
        const sources = dependencies.get(site)!;
        return data !== undefined && [...sources.data].some(source => data.has(source))
          || [...sources.queries].some(source => queries.has(source));
      });
    },
    retire(sites: readonly ExecutableReceivingSite[]) {
      graph.retire(sites);
      for (const site of sites) {
        dependencies.delete(site);
        fallbacks.delete(site);
        published.delete(site);
        const identity = receivers.get(site.library)!;
        const fields = destinationFields.get(identity)!;
        fields.delete(site.key);
        if (!fields.size) destinationFields.delete(identity);
      }
    },
  };
}
