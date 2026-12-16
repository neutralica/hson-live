import { hson_data_value } from "../../data/hson-data.js";
import type { InternalLiveMapAggregateAuthority } from "../../livemap/livemap.internal.js";
import { query_sources, transparent_query_reference, type QueryReference } from "../../livemap/livemap.queries.js";
import { maintainedTextProof } from "../../../internal/browser-maintained-proof.js";
import { isBrowserQueryInputs, qualifyBrowserQueryPlan, type BrowserQueryPlan, type BrowserQueryInput } from "../../../internal/browser-query-plan.js";

/** Link the established Query definitions and ordinary text recipes for one direct route. */
export function compileBrowserQueries(aggregate: InternalLiveMapAggregateAuthority, document: string): BrowserQueryPlan | undefined {
  const queries = aggregate.queryDefinitions();
  if (![...queries.values()].some(({plan}) => plan.kind === "executable")) return;
  const sites: BrowserQueryPlan["sites"][number][] = [];
  const inputs: BrowserQueryInput[] = [];
  const active = new Set<string>(), indexes = new Map<string, number>();
  const bindings = new Map(aggregate.libraryBindings().map(binding => [binding.identity, binding.name]));
  const findLibrary = (identity: Extract<QueryReference, {kind: "data"}>["library"]) => {
    const name = bindings.get(identity);
    if (name === undefined) throw new Error("Hosted Query input Library is unavailable.");
    return name;
  };
  function executable(reference: QueryReference): string | undefined {
    if (reference.kind === "data" || reference.path.length) return;
    const plan = queries.get(reference.name)?.plan;
    if (plan?.kind === "executable") return reference.name;
    const transparent = transparent_query_reference(plan);
    return transparent === undefined ? undefined : executable(transparent);
  }
  function dataDependencies(reference: QueryReference, libraries: Set<string>, seen = new Set<string>()): void {
    if (reference.kind === "data") { libraries.add(findLibrary(reference.library)); return; }
    if (seen.has(reference.name)) return;
    seen.add(reference.name);
    const plan = queries.get(reference.name)?.plan;
    if (plan === undefined || plan.kind === "executable") throw new Error("Hosted scalar Query input needs a qualified authority source or a direct local Query answer.");
    for (const source of query_sources(plan)) dataDependencies(source, libraries, seen);
  }
  function input(reference: QueryReference): number {
    const libraries = new Set<string>();
    dataDependencies(reference, libraries);
    const source = {kind: reference.kind, name: reference.kind === "query" ? reference.name : findLibrary(reference.library),
      path: reference.path, libraries: [...libraries].sort()} satisfies BrowserQueryInput;
    const existing = inputs.findIndex(candidate => JSON.stringify(candidate) === JSON.stringify(source));
    if (existing >= 0) return existing;
    return inputs.push(source) - 1;
  }
  function link(name: string): number {
    const existing = indexes.get(name);
    if (existing !== undefined) return existing;
    const plan = queries.get(name)?.plan;
    if (plan?.kind !== "executable" || active.has(name)) throw new Error(`Unresolved hosted executable Query ${name}.`);
    active.add(name);
    const operands = plan.application.operands.map(operand => {
      if (operand.kind === "value" && operand.value.slots.length === 0 && typeof operand.value.shape === "string") return operand.value.shape;
      if (operand.kind === "maintained") {
        const reference = plan.inputs.get(operand)!;
        const producer = executable(reference);
        return producer === undefined ? [input(reference)] as const : [link(producer), "answer"] as const;
      }
      throw new Error(`Hosted executable Query ${name} requires string literals or maintained string operands.`);
    });
    const [library, key] = name.split("/") as [string, string];
    const slot = sites.push({library, key, name: plan.application.key, operands}) - 1;
    indexes.set(name, slot);
    active.delete(name);
    return slot;
  }
  const outputs = (aggregate.maintainedCoordinates(document)?.textProofs ?? []).flatMap(({path, direct, optionalLeaf}) => {
    if (direct?.reference.member === undefined || optionalLeaf) return [];
    const {reference} = direct;
    const name = executable({kind: "query", name: `${reference.library}/${reference.member}`, path: reference.path});
    if (name === undefined) return [];
    if (direct.requires?.length || reference.alternatives?.length || direct.qualifier && direct.qualifier !== "str") {
      throw new Error("Hosted executable Query output requires a direct maintained scalar text binding.");
    }
    return [{path, source: link(name), proof: maintainedTextProof(direct)}];
  });
  if (!outputs.length) return;
  const plan = {scope: sites[outputs[0]!.source]!.library, sites, inputs, outputs};
  qualifyBrowserQueryPlan(plan);
  return plan;
}

export function captureBrowserQueryInputs(aggregate: InternalLiveMapAggregateAuthority, plan: BrowserQueryPlan) {
  const bindings = new Map(aggregate.libraryBindings().map(binding => [binding.name, binding]));
  const values = plan.inputs.map(({kind, name, path}) => {
    const binding = bindings.get(name);
    const answer = kind === "query" ? aggregate.readQuery(name, path) : undefined;
    const value = kind === "query" ? answer === undefined ? undefined : hson_data_value(answer)
      : binding === undefined ? undefined : aggregate.projectData(binding.identity, path);
    return typeof value === "string" ? value : null;
  });
  if (!isBrowserQueryInputs(values)) throw new Error("Hosted Query inputs exceed the scalar disclosure budget.");
  return Object.freeze(values);
}
