import { executable_receiving, type ExecutableReceivingSite } from "../../internal/executable-receiving.js";
import type { HsonNode } from "../../core/types.js";
import { prepare_document_graph_operation } from "./livemap.document.mutation.js";
import { prepare_maintained_text_operation, type MaintainedDocumentText } from "./livemap.document.maintained.js";
import { project_bounded_data_path } from "./livemap.editor.js";
import { receiving_graph_step, type ReceivingGraphStep } from "./livemap.receiving-consequence.js";
import { query_sources, type QueryPlan, type QueryReference, type QueryResults } from "./livemap.queries.js";
import type { LiveMapLibraryIdentity } from "./livemap.library.js";
import type { LiveMapDocumentIdentityOverlay } from "./livemap.document.identity.js";
import type { ReadMaintainedValue } from "./livemap.document.composition.js";
import type { ExecutableReceivingAuthorization } from "./livemap.executable-receiving.js";

export type ExecutableQueryControl = Readonly<{ dispose(): void }>;

const controls = new WeakMap<object, ExecutableQueryControl>();

export function register_executable_query_control(map: object, control: ExecutableQueryControl): void {
  controls.set(map, control);
}

export function executable_query_control(map: object): ExecutableQueryControl | undefined {
  return controls.get(map);
}

/** The scheduler owns attempts. The Query inventory owns accepted strings. */
export function bind_executable_queries(initial: QueryResults, authorization: ExecutableReceivingAuthorization,
  installed: () => QueryResults, root: (identity: LiveMapLibraryIdentity) => HsonNode | undefined,
  publish: (lifetime: object, value: string, assertCurrent: () => void, installed: () => void) => void) {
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

  const graph = executable_receiving(sites, (name, site) => {
    const definition = authorization.resolve(name, site);
    if (definition !== undefined && definition.signature.result !== "str") {
      throw new TypeError(`Executable Query ${site.library}/${site.key} requires a string result contract.`);
    }
    return definition;
  }, {
    replacePending: true,
    resolve(operand, site) {
      const input = plans.get(site)!.plan.inputs.get(operand);
      if (input === undefined) throw new Error("Unbound executable Query operand.");
      const producers = dependencies(input);
      const lifetime = input.kind === "query" ? initial.get(input.name)?.lifetime : undefined;
      if (input.kind === "query" && lifetime === undefined) throw new Error(`Unresolved executable Query input ${input.name}.`);
      return { producers, sample() {
        const selected = input.kind === "query" ? installed().get(input.name) : undefined;
        const source = input.kind === "data" ? root(input.library)
          : selected?.lifetime === lifetime ? selected?.root : undefined;
        let remaining = 1_000_000;
        const value = source === undefined ? undefined : project_bounded_data_path(source, input.path, cost => {
          remaining -= cost;
          if (remaining < 0) throw new Error("Executable Query operand exceeds its projection limit.");
        });
        return { value, producers };
      } };
    },
    publish(site, value, assertCurrent, accepted) {
      const {name, lifetime} = plans.get(site)!;
      if (installed().get(name)?.lifetime !== lifetime || typeof value !== "string") {
        throw new Error("Executable Query result has no current string destination.");
      }
      publish(lifetime, value, assertCurrent, accepted);
    },
    report(site, cause) { authorization.report?.(site, cause); },
  });
  return {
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
  text: readonly MaintainedDocumentText[], read: ReadMaintainedValue): Readonly<{root: HsonNode; graph: readonly ReceivingGraphStep[]}> {
  let current = root;
  let differs = false;
  const graph: ReceivingGraphStep[] = [];
  for (const recipe of text) {
    const value = recipe.render(read);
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
