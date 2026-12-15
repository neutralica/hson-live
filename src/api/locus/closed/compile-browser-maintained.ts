import { is_Node } from "../../../core/node-guards.js";
import { maintainedTextProof } from "../../livemap/closed/browser-local-binding.js";
import { capture_query_collection, QUERY_MAX_MEMBERS } from "../../livemap/livemap.queries.js";
import type { DocumentComposition } from "../../livemap/livemap.document.composition.js";
import { query_iterator_slot, type AuthoredQueryOperand } from "../../../internal/authored-queries.js";
import { is_maintained_definition_name, whole_maintained_reference, type AuthoredReference } from "../../../internal/maintained-reference.js";
import { browserMaintainedProgram, type BrowserMaintainedProgram, type MaintainedRole,
  type ResidualReference } from "../../../internal/browser-maintained-program.js";

type Establishment = Readonly<{
  local: string;
  projectedText?: Readonly<Record<string, string>>;
  projectedData?: Readonly<Record<string, string>>;
  currentLocalData?: true;
  queries: Readonly<Record<string, unknown>>;
  fallbacks?: Readonly<Record<string, string>>;
  uses: readonly Readonly<{ id: string; from: string; attribute?: string; optional?: true }>[];
  requiredOnWrite?: readonly string[];
}>;

function reference(source: string): AuthoredReference {
  const parsed = whole_maintained_reference(source, true);
  if (!parsed) throw new Error("Expected an exact maintained reference.");
  return parsed;
}

/** Private release compiler. Only the completed, disclosable Document supplies role coordinates. */
export function compileBrowserMaintained(composition: Pick<DocumentComposition, "root" | "textRecipes">, options: Establishment) {
  const ids = new Map<string, MaintainedRole>();
  const duplicate = new Set<string>();
  function visit(node: DocumentComposition["root"], path: readonly number[]) {
    const id = node.$_attrs?.id;
    if (typeof id === "string") {
      if (ids.has(id)) duplicate.add(id);
      else ids.set(id, [path, node.$_tag, id]);
    }
    node.$_content.forEach((child, index) => {
      if (is_Node(child)) visit(child, [...path, index]);
    });
  }
  visit(composition.root, []);
  function role(id: string) {
    const selected = ids.get(id);
    if (!selected || duplicate.has(id)) throw new Error("Missing or ambiguous projected Document role.");
    return selected;
  }

  const inputs: BrowserMaintainedProgram[0][number][] = [];
  const bindings = new Map<string, number>();
  function addInput(library: string, id: string, exact: boolean) {
    if (!is_maintained_definition_name(library) || library === options.local || bindings.has(library)) {
      throw new Error("Conflicting browser-local Data binding.");
    }
    bindings.set(library, inputs.length);
    inputs.push([role(id), exact]);
  }
  for (const [name, id] of Object.entries(options.projectedText ?? {})) addInput(name, id, false);
  for (const [name, id] of Object.entries(options.projectedData ?? {})) addInput(name, id, true);
  if (!is_maintained_definition_name(options.local)) throw new Error("Invalid browser-local Data name.");
  bindings.set(options.local, inputs.length);
  const sources = bindings.size;
  const members = new Map<string, ReturnType<typeof capture_query_collection>[number]["declaration"]>();
  for (const [name, collection] of Object.entries(options.queries)) {
    for (const member of capture_query_collection(name, collection, QUERY_MAX_MEMBERS - members.size)) {
      members.set(member.name, member.declaration);
    }
  }

  const queries: BrowserMaintainedProgram[1][number][] = [];
  const slots = new Map<string, number>();
  const active = new Set<string>();
  const fallbacks = new Map(Object.entries(options.fallbacks ?? {}).map(([key, source]) => [key, reference(source)]));
  for (const key of fallbacks.keys()) if (!members.has(key)) throw new Error("Fallback requires an established Query.");
  function source(ref: AuthoredReference): ResidualReference {
    if (ref.member !== undefined) return [sources + querySlot(`${ref.library}/${ref.member}`), ref.path];
    const slot = bindings.get(ref.library);
    if (slot === undefined) throw new Error("Unqualified browser-local Query input.");
    if (slot < inputs.length && !inputs[slot]?.[1] && ref.path.length) {
      throw new Error("A projected text input cannot be qualified as a Data container.");
    }
    return [slot, ref.path];
  }

  function querySlot(name: string): number {
    const prior = slots.get(name);
    if (prior !== undefined) return prior;
    const definition = members.get(name);
    if (definition === undefined) throw new Error("Unqualified browser-local Query dependency.");
    if (active.has(name)) throw new Error("Browser-local Query dependency cycle.");
    active.add(name);
    const dependencies = definition.locals.map(local => local.operand);
    if (definition.result.kind === "value") dependencies.push(definition.result.operand);
    for (const operand of dependencies) if (operand.kind === "source") source(operand.reference);
    const fallback = fallbacks.get(name);
    const alternative = fallback === undefined ? null : source(fallback);
    const locals = new Map<string, number>();
    const base = sources + queries.length;
    const operand = (read: AuthoredQueryOperand): ResidualReference => {
      if (read.kind === "source") return source(read.reference);
      const index = locals.get(read.name);
      if (index === undefined) throw new Error("Unresolved browser-local Query lexical slot.");
      return [base + index, read.path];
    };
    const initializers = definition.locals.map(local => {
      const value = operand(local.operand);
      locals.set(local.name, locals.size);
      return [local.type, value] as const;
    });
    const result = definition.result;
    const predicate = (binding: string) => {
      if (result.kind !== "pick") throw new Error("Expected a Query predicate.");
      const slot = query_iterator_slot(binding, result.member, result.index);
      const index = slot === "index" ? -2 : slot === "member" ? -1 : locals.get(binding);
      if (index === undefined) throw new Error("Unresolved browser-local Query predicate.");
      return index;
    };
    queries.push([initializers, result.kind === "value" ? ["value", operand(result.operand)]
      : ["pick", operand(result.source), predicate(result.left), predicate(result.right)], alternative]);
    slots.set(name, base - sources);
    active.delete(name);
    return base - sources;
  }
  for (const name of members.keys()) querySlot(name);

  const proofs: string[] = [];
  const uses = options.uses.map(({id, from, attribute, optional}) => {
    const site = role(id);
    const read = reference(from);
    if (read.member === undefined) throw new Error("Browser-local composition requires a Query result.");
    const direct = attribute === undefined
      ? composition.textRecipes.find(recipe => JSON.stringify(recipe.path) === JSON.stringify([...site[0], 0, 0]))?.render.direct
      : undefined;
    if (attribute === undefined && (direct?.reference.library !== read.library || direct.reference.member !== read.member
      || JSON.stringify(direct.reference.path) !== JSON.stringify(read.path) || optional)) {
      throw new Error("Browser-local text requires one direct maintained Part consequence.");
    }
    if (direct !== undefined) proofs.push(maintainedTextProof(direct));
    return [site, attribute ?? null, source(read), optional === true, direct?.qualifier ?? null] as const;
  });
  const program = browserMaintainedProgram([inputs, queries, uses, (options.requiredOnWrite ?? []).map(querySlot), options.currentLocalData === true, proofs]);
  return {program, querySlot(name: string) {
    const slot = slots.get(name);
    if (slot === undefined) throw new Error("Unestablished Query capability.");
    return slot;
  }};
}
