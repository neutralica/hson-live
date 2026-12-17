import { hson_data_value } from "../../data/hson-data.js";
import type { InternalLiveMapAggregateAuthority } from "../../livemap/livemap.internal.js";
import { bind_query_reference, query_sources, type QueryPlan, type QueryReference } from "../../livemap/livemap.queries.js";
import { maintainedTextFragmentsProof } from "../../../internal/browser-maintained-proof.js";
import { browserInformationInputs, isBrowserQueryInputs, legacyBrowserQuerySignature, qualifyBrowserQueryPlan, type BrowserQueryPlan, type BrowserQueryInput,
  type BrowserQueryOperand, type BrowserQueryPredicate } from "../../../internal/browser-query-plan.js";
import { emit_ordered_json, parse_ordered_json_text } from "../../../core/exact-data-codec.js";
import { is_executable_data, qualify_executable_application, type ExecutableSignature } from "../../../internal/executable-signature.js";
import type { ExecutableRead } from "../../transform/parsers/tokenize-hson.js";
import type { AuthoredReference } from "../../../internal/maintained-reference.js";
import type { MaintainedChoice } from "../../../internal/maintained-choice.js";

/** Link checked definitions and existing, fixed scalar text recipes for one direct route. */
export function compileBrowserQueries(aggregate: InternalLiveMapAggregateAuthority, document: string,
  signatureFor: (name: string) => ExecutableSignature | undefined = () => undefined): BrowserQueryPlan | undefined {
  const queries = aggregate.queryDefinitions();
  if (![...queries.values()].some(({plan}) => plan.kind === "executable" || plan.kind === "information")) return;
  const sites: BrowserQueryPlan["sites"][number][] = [], events: BrowserQueryPlan["events"][number][] = [];
  const inputs: BrowserQueryInput[] = [];
  const active = new Set<string>(), indexes = new Map<string, number>(), linked = new Map<string, BrowserQueryOperand>();
  const bindings = aggregate.libraryBindings();
  const names = new Map(bindings.map(binding => [binding.identity, binding.name]));
  const identities = new Map(bindings.map(binding => [binding.name, binding.identity]));
  const bind = (source: AuthoredReference) => bind_query_reference(source, name => identities.get(name));
  const nameOf = (identity: Extract<QueryReference, {kind: "data"}>["library"]) => {
    const name = names.get(identity);
    if (name === undefined) throw new Error("Hosted Query input Library is unavailable.");
    return name;
  };
  const dynamic = new Map<string, boolean>();
  function local(reference: QueryReference): boolean {
    if (reference.kind === "data") return false;
    const prior = dynamic.get(reference.name);
    if (prior !== undefined) return prior;
    const plan = queries.get(reference.name)?.plan;
    const result = plan !== undefined && (plan.kind === "information" || plan.kind === "executable" || query_sources(plan).some(local));
    dynamic.set(reference.name, result);
    return result;
  }
  function dataDependencies(reference: QueryReference, libraries: Set<string>, fallback = false, seen = new Set<string>()): void {
    if (reference.kind === "data") { libraries.add(nameOf(reference.library)); return; }
    if (seen.has(reference.name)) return;
    seen.add(reference.name);
    const plan = queries.get(reference.name)?.plan;
    if (plan === undefined) throw new Error("Invalid authority Query input.");
    if (plan.kind === "executable" || plan.kind === "information") {
      if (!fallback) throw new Error("Invalid authority Query input.");
      if (plan.kind === "executable" && plan.fallback !== undefined && !("value" in plan.fallback)) dataDependencies(plan.fallback, libraries, true, seen);
      return;
    }
    for (const source of query_sources(plan)) dataDependencies(source, libraries, fallback, seen);
  }
  function input(reference: QueryReference, fallback = false): number {
    const libraries = new Set<string>();
    dataDependencies(reference, libraries, fallback);
    const source: BrowserQueryInput = {kind: reference.kind, name: reference.kind === "query" ? reference.name : nameOf(reference.library),
      path: reference.path, libraries: [...libraries].sort()};
    const existing = inputs.findIndex(candidate => JSON.stringify(candidate) === JSON.stringify(source));
    return existing >= 0 ? existing : inputs.push(source) - 1;
  }
  function at(value: BrowserQueryOperand, path: QueryReference["path"]): BrowserQueryOperand {
    return path.length ? {at: value, path} : value;
  }
  function choice<T>(reference: BrowserQueryOperand, alternatives: readonly T[] | undefined,
    lower: (value: T) => BrowserQueryOperand): BrowserQueryOperand {
    return alternatives?.length ? {or: [reference, ...alternatives.map(lower)]} : reference;
  }
  function read(reference: QueryReference): BrowserQueryOperand {
    if (!local(reference) || reference.kind === "data") return ["input", input(reference)];
    const {name, path} = reference;
    const prior = linked.get(name);
    if (prior !== undefined) return at(prior, path);
    if (active.has(name)) throw new Error(`Hosted Query dependency cycle involving ${name}.`);
    active.add(name);
    const plan = queries.get(name)!.plan;
    let value: BrowserQueryOperand;
    if (plan.kind === "information") {
      if (!plan.id.startsWith(`document-event/${document}/`)) throw new Error("Hosted informational Events must belong to the offered Document.");
      value = ["event", events.push({id: plan.id, proof: plan.proof}) - 1];
    } else if (plan.kind === "executable") value = ["answer", link(name, plan)];
    else if (plan.kind === "reference") value = read(plan.source);
    else if (plan.kind === "index") value = {array: read(plan.array), index: read(plan.index)};
    else {
      function lower(operand: Extract<QueryPlan, {kind: "declaration"}>["locals"][number]["operand"]): BrowserQueryOperand {
        if (operand.kind === "local") return at(locals.get(operand.name)!, operand.path);
        return choice(read(operand.reference), operand.alternatives, alternate => "value" in alternate
          ? emit_ordered_json(alternate.value) : read(alternate));
      }
      const locals = new Map<string, BrowserQueryOperand>();
      const requires = plan.locals.map(({name, type, operand}) => {
        const value = lower(operand);
        locals.set(name, value);
        return {operand: value, qualifier: type};
      });
      const result = plan.result;
      if (result.kind === "value") value = lower(result.operand);
      else {
        const predicate = (name: string): BrowserQueryPredicate => name === result.index ? "index"
          : name === result.member ? "member" : {operand: locals.get(name)!};
        value = {pick: lower(result.source), left: predicate(result.left), right: predicate(result.right)};
      }
      if (requires.length) value = {value, requires};
    }
    active.delete(name);
    linked.set(name, value);
    return at(value, path);
  }
  function link(name: string, plan: Extract<QueryPlan, {kind: "executable"}>): number {
    const prior = indexes.get(name);
    if (prior !== undefined) return prior;
    const signature = signatureFor(plan.application.key);
    qualify_executable_application(plan.application, signature ?? legacyBrowserQuerySignature(plan.application.operands.length));
    const resolve = (operand: ExecutableRead) => read(plan.inputs.get(operand)!);
    const operands = plan.application.operands.map(operand => operand.kind !== "value" ? resolve(operand)
      : operand.value.slots.length === 0 ? emit_ordered_json(operand.value.shape)
        : {shape: emit_ordered_json(operand.value.shape), slots: operand.value.slots.map(({path, operand}) => ({path, operand: resolve(operand)}))});
    const [library, key] = name.split("/") as [string, string];
    const fallback = plan.fallback === undefined ? {} : "value" in plan.fallback ? {fallback: emit_ordered_json(plan.fallback.value)}
      : {fallbackInput: input({kind: "query", name, path: []}, true)};
    const slot = sites.push({library, key, name: plan.application.key, operands, ...fallback,
      ...(signature === undefined ? {} : {signature})}) - 1;
    indexes.set(name, slot);
    return slot;
  }
  function usesLocal(reference: MaintainedChoice): boolean {
    return local(bind(reference)) || reference.alternatives?.some(alternate => !("value" in alternate) && local(bind(alternate))) === true;
  }
  function resolveChoice(reference: MaintainedChoice): BrowserQueryOperand {
    return choice(read(bind(reference)), reference.alternatives, alternate => "value" in alternate
      ? emit_ordered_json(alternate.value) : read(bind(alternate)));
  }
  const outputs = (aggregate.maintainedCoordinates(document)?.textProofs ?? []).flatMap(recipe => {
    const {path, direct, optionalLeaf} = recipe;
    const fragments = recipe.fragments ?? (direct === undefined ? undefined : [direct]);
    if (fragments === undefined) {
      recipe.inspectReferences?.(reference => {
        if (usesLocal(reference)) throw new TypeError("Hosted Query text requires individually qualified scalar references.");
      });
      return [];
    }
    if (!fragments.some(fragment => typeof fragment !== "string" && (usesLocal(fragment.reference)
      || fragment.requires?.some(({reference}) => usesLocal(reference))))) return [];
    if (optionalLeaf) throw new TypeError("Hosted Query text requires an existing fixed text slot.");
    const lowered = fragments.map(fragment => {
      if (typeof fragment === "string") return fragment;
      const {reference, qualifier} = fragment;
      const value = resolveChoice(reference);
      const requires = fragment.requires?.map(({reference, qualifier}) => ({operand: resolveChoice(reference), qualifier}));
      return {source: requires?.length ? {value, requires} : value, ...(qualifier === undefined ? {} : {qualifier})};
    });
    return [{path, fragments: lowered, proof: maintainedTextFragmentsProof(fragments)}];
  });
  if (!outputs.length) return;
  const plan = {sites, events, inputs, outputs};
  qualifyBrowserQueryPlan(plan);
  return plan;
}

export function captureBrowserQueryInputs(aggregate: InternalLiveMapAggregateAuthority, plan: BrowserQueryPlan,
  informationLibraries?: readonly string[]) {
  const passive = informationLibraries === undefined ? undefined : browserInformationInputs(plan);
  const bindings = new Map(aggregate.libraryBindings().map(binding => [binding.name, binding]));
  const values = plan.inputs.map(({kind, name, path, libraries}, index) => {
    if (passive !== undefined && (!passive.has(index) || libraries.some(library => !informationLibraries?.includes(library)))) return null;
    const binding = bindings.get(name);
    const answer = kind === "query" ? aggregate.readQuery(name, path) : undefined;
    const value = kind === "query" ? answer === undefined ? undefined : hson_data_value(answer)
      : binding === undefined ? undefined : aggregate.projectData(binding.identity, path);
    return value === undefined ? null : emit_ordered_json(value);
  });
  if (!isBrowserQueryInputs(values)) throw new Error("Hosted Query inputs exceed the Data disclosure budget.");
  for (const site of plan.sites) {
    if (site.fallbackInput === undefined) continue;
    const fallback = values[site.fallbackInput];
    if (fallback !== null && !is_executable_data(site.signature?.result ?? "str", parse_ordered_json_text(fallback))) {
      throw new TypeError(`Executable Query ${site.library}/${site.key} fallback does not satisfy its result contract.`);
    }
  }
  return Object.freeze(values);
}
