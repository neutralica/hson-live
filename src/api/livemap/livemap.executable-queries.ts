import { executable_receiving } from "../../internal/executable-receiving.js";
import type { OrderedProjectedValue } from "../../core/ordered-projected-value.js";
import { is_executable_data, type ExecutableDataType } from "../../internal/executable-signature.js";
import { hson_data_value } from "../data/hson-data.js";
import type { HsonNode } from "../../core/types.js";
import { prepare_document_graph_operation } from "./livemap.document.mutation.js";
import { prepare_maintained_text_operation, type MaintainedDocumentText } from "./livemap.document.maintained.js";
import { project_executable_input } from "./livemap.editor.js";
import { receiving_graph_step, type ReceivingGraphStep } from "./livemap.receiving-consequence.js";
import { query_sources, type QueryPlan, type QueryReference, type QueryResults } from "./livemap.queries.js";
import type { LiveMapLibraryIdentity } from "./livemap.library.js";
import type { LiveMapDocumentIdentityOverlay } from "./livemap.document.identity.js";
import type { ReadMaintainedValue, ReadPartEvent } from "./livemap.document.composition.js";
import { bind_authored_executable } from "../../internal/executable-authored-binding.js";
import type { ExecutableRead } from "../transform/parsers/tokenize-hson.js";
import type { ExecutableReceivingAuthorization, ExecutableReceivingSite } from "./livemap.executable-receiving.js";

export type ExecutableQueryControl = Readonly<{ dispose(): void }>;

const controls = new WeakMap<object, ExecutableQueryControl>();

export function register_executable_query_control(map: object, control: ExecutableQueryControl): void {
  controls.set(map, control);
}

export function executable_query_control(map: object): ExecutableQueryControl | undefined {
  return controls.get(map);
}

/** The scheduler owns attempts. The Query inventory owns accepted Data. */
export function bind_executable_queries(initial: QueryResults, authorization: ExecutableReceivingAuthorization,
  installed: () => QueryResults, root: (identity: LiveMapLibraryIdentity) => HsonNode | undefined,
  publish: (lifetime: object, value: OrderedProjectedValue, assertCurrent: () => void, installed: () => void) => void) {
  const sites: ExecutableReceivingSite[] = [];
  const plans = new Map<ExecutableReceivingSite, Readonly<{
    name: string;
    lifetime: object;
    plan: Extract<QueryPlan, {kind: "executable"}>;
  }>>();
  const byName = new Map<string, ExecutableReceivingSite>();
  for (const [name, {lifetime, plan}] of initial) {
    if (plan.kind !== "executable") continue;
    const [library, key] = name.split("/");
    const site = {library: library!, key: key!, application: plan.application};
    sites.push(site);
    plans.set(site, { name, lifetime, plan });
    byName.set(name, site);
  }
  if (!sites.length) return;
  function dependencies(reference: QueryReference, seen = new Set<string>()): ExecutableReceivingSite[] {
    if (reference.kind === "data" || seen.has(reference.name)) return [];
    seen.add(reference.name);
    const site = byName.get(reference.name);
    if (site !== undefined) return [site];
    const plan = initial.get(reference.name)?.plan;
    return plan === undefined ? [] : query_sources(plan).flatMap(source => dependencies(source, seen));
  }

  const referenceFallbacks = new Map<string, Readonly<{lifetime: object; type: ExecutableDataType}>>();
  function validateFallbacks(results: QueryResults) {
    for (const [name, {lifetime, type}] of referenceFallbacks) {
      const entry = results.get(name);
      if (entry?.lifetime === lifetime && entry.value !== undefined && !is_executable_data(type, hson_data_value(entry.value))) {
        throw new TypeError(`Executable Query ${name} fallback does not satisfy its result contract.`);
      }
    }
  }
  function bindOperand(operand: ExecutableRead, site: ExecutableReceivingSite) {
    const input = plans.get(site)!.plan.inputs.get(operand);
    if (input === undefined) throw new Error("Unbound executable Query operand.");
    const producers = dependencies(input);
    const lifetime = input.kind === "query" ? initial.get(input.name)?.lifetime : undefined;
    if (input.kind === "query" && lifetime === undefined) throw new Error(`Unresolved executable Query input ${input.name}.`);
    return { producers, sample() {
      const selected = input.kind === "query" ? installed().get(input.name) : undefined;
      const source = input.kind === "data" ? root(input.library)
        : selected?.lifetime === lifetime ? selected?.root : undefined;
      const value = source === undefined ? undefined : project_executable_input(source, input.path,
        () => new Error("Executable Query operand exceeds its projection limit."));
      return { value, producers };
    } };
  }
  const graph = executable_receiving(sites, {
    replacePending: true,
    admit(site) {
      const definition = authorization.resolve(site.application.key, site);
      if (definition !== undefined && site.application.fallbackReference !== undefined) {
        const {name, lifetime} = plans.get(site)!;
        referenceFallbacks.set(name, {lifetime, type: definition.signature.result});
      }
      return bind_authored_executable(site.application, definition, operand => bindOperand(operand, site));
    },
    publish(site, value, assertCurrent, accepted) {
      const {name, lifetime} = plans.get(site)!;
      if (installed().get(name)?.lifetime !== lifetime) {
        throw new Error("Executable Query result has no current destination.");
      }
      publish(lifetime, value, assertCurrent, accepted);
    },
    report(site, cause) { authorization.report?.(site, cause); },
  });
  validateFallbacks(initial);
  return {
    validateFallbacks,
    refresh() {
      const current = installed();
      graph.retire(graph.dependentSites(site => {
        const {name, lifetime} = plans.get(site)!;
        return current.get(name)?.lifetime !== lifetime;
      }));
      graph.refresh();
    },
    dispose: () => graph.dispose(false),
  };
}

/** Reuse the maintained text recipes and Document operation planner for the
 * effective root. The authoritative identity overlay is read-only here. */
export function prepare_query_document_text(root: HsonNode, authority: HsonNode, overlay: LiveMapDocumentIdentityOverlay,
  text: readonly MaintainedDocumentText[], read: ReadMaintainedValue,
  occurrence?: (recipe: MaintainedDocumentText) => ReadPartEvent | undefined): Readonly<{root: HsonNode; graph: readonly ReceivingGraphStep[]}> {
  let current = root;
  let differs = false;
  const graph: ReceivingGraphStep[] = [];
  for (const recipe of text) {
    const value = {value: recipe.render(read, occurrence?.(recipe))};
    const operation = prepare_maintained_text_operation(recipe, current, read, value);
    differs ||= root === authority ? operation !== undefined : prepare_maintained_text_operation(recipe, authority, read, value) !== undefined;
    if (operation === undefined) continue;
    const next = prepare_document_graph_operation(current, "document", operation, overlay, current);
    if (next.identityEffects.length !== 0) throw new Error("Derived Query text cannot change authoritative Document identity.");
    graph.push(receiving_graph_step(graph.length, next.operation, current, next.root, next.display));
    current = next.root;
  }
  return {root: differs ? current : authority, graph};
}
