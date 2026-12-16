import type { OrderedProjectedValue } from "../../core/ordered-projected-value.js";
import type { HsonNode } from "../../core/types.js";
import { executable_receiving, type ExecutableDestination, type ExecutableReceivingDefinition, type ExecutableReceivingSite } from "../../internal/executable-receiving.js";
import { lower_maintained_choice } from "../../internal/maintained-choice.js";
import type { AuthoredReference } from "../../internal/maintained-reference.js";
import type { LivePath } from "../../types/livemap.types.js";
import { keys_live_path, project_bounded_data_path } from "./livemap.editor.js";
import type { LiveMapCoreWriteOp } from "./livemap.data-planner.js";
import { query_sources, type QueryResults } from "./livemap.queries.js";
import type { LiveMapLibraryIdentity } from "./livemap.library.js";
import type { MaintainedDataDestinations, MaintainedDataPlan } from "./livemap.data.maintained.js";
import type { OwnedLibraryDefinition } from "./livemap.libraries.js";

export type ExecutableReceivingAuthorization = Readonly<{
  resolve(name: string, destination: ExecutableReceivingSite): ExecutableReceivingDefinition | undefined;
  report?(destination: ExecutableDestination, cause: unknown): void;
}>;
export type ExecutableReceivingControl = Readonly<{
  current(site: ExecutableDestination): boolean;
  dispose(): void;
}>;
type Writes = ReadonlyMap<LiveMapLibraryIdentity, readonly LiveMapCoreWriteOp[]>;
type Publish = (writes: Writes, assertCurrent: () => void, installed: () => void) => void;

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
  const dependencies = new Map<ExecutableReceivingSite, { data: Set<LiveMapLibraryIdentity>; queries: Set<string> }>();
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
    let work = 0;
    return project_bounded_data_path(root, path, cost => {
      work += cost;
      if (work > 1_000_000) throw new RangeError("Executable input exceeds its projection limit.");
    });
  }

  function resolve(reference: AuthoredReference, site: ExecutableReceivingSite) {
    const sources = dependencies.get(site)!;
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
  function fallbackWrites(selected = [...dependencies.keys()], receiving = (_identity: LiveMapLibraryIdentity) => true) {
    const writes = new Map<LiveMapLibraryIdentity, LiveMapCoreWriteOp[]>();
    // Insert absent fields in authored order using the following installed member as an anchor.
    for (const site of selected) {
      if (!receiving(receivers.get(site.library)!)) continue;
      const value = site.application.fallback;
      const {identity, operation, present} = write(site, value);
      if (value === undefined && !present) continue;
      let list = writes.get(identity);
      if (list === undefined) writes.set(identity, list = []);
      list.push(operation);
    }
    return writes;
  }
  const graph = executable_receiving(sites, authorization.resolve, {
    resolve(operand, site) {
      if (operand.kind !== "maintained") throw new TypeError("A receiving Data field has no lexical Part bindings.");
      const choice = lower_maintained_choice(operand.reference);
      const primary = resolve(choice, site);
      if (choice.alternatives === undefined) return primary;
      const branches = [primary, ...choice.alternatives.map(alternative => "value" in alternative
        ? {producers: [], read: () => alternative.value} : resolve(alternative, site))];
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
    },
    publish(site, value, assertCurrent, installed) {
      const {identity, operation} = write(site, value);
      publish(new Map([[identity, [operation]]]), assertCurrent, installed);
    },
    report(site, error) {authorization.report?.(site, error); },
  });
  return {
    graph, destinations, fallbackWrites,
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
        const identity = receivers.get(site.library)!;
        const fields = destinationFields.get(identity)!;
        fields.delete(site.key);
        if (!fields.size) destinationFields.delete(identity);
      }
    },
  };
}
