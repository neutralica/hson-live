import type { PredicateOperand } from "../../../internal/authored-predicate.js";
import { emit_ordered_json } from "../../../core/exact-data-codec.js";
import { ordered_projected_value_at } from "../../../core/ordered-projected-value-mutation.js";
import { parse_authored_data_library } from "../../livemap/livemap.data.authoring.js";
import { is_Node } from "../../../core/node-guards.js";
import { maintainedTextProof } from "../../../internal/browser-maintained-proof.js";
import { capture_query_collection, QUERY_MAX_MEMBERS } from "../../livemap/livemap.queries.js";
import type { DocumentComposition } from "../../livemap/livemap.document.composition.js";
import { maintained_choice_address, whole_maintained_choice, type MaintainedChoice } from "../../../internal/maintained-choice.js";
import { query_iterator_slot, type AuthoredQueryOperand } from "../../../internal/authored-queries.js";
import { is_maintained_definition_name, type AuthoredReference } from "../../../internal/maintained-reference.js";
import { browserMaintainedProgram } from "../../../internal/browser-maintained-program.js";
import type { BrowserMaintainedProgram, MaintainedRole, ResidualReference, ResidualPredicate, ResidualInitializer } from "../../../internal/browser-maintained-program.types.js";

type Establishment = Readonly<{
  local: string;
  localLibraries?: readonly string[];
  projectedText?: Readonly<Record<string, string | Readonly<{ id: string; member: string }>>>;
  projectedData?: Readonly<Record<string, string>>;
  currentLocalData?: true;
  dataCopies?: Readonly<Record<string, string>>;
  queries: Readonly<Record<string, unknown>>;
  fallbacks?: Readonly<Record<string, string>>;
  uses: readonly Readonly<{ id: string; from: string; attribute?: string; optional?: true }>[];
  requiredOnWrite?: readonly string[];
}>;

function reference(source: string): MaintainedChoice {
  const parsed = whole_maintained_choice(source, true);
  if (!parsed) throw new Error("Expected an exact maintained reference.");
  return parsed;
}

/** Private release compiler. Only the completed, disclosable Document supplies role coordinates. */
export function compileBrowserMaintained(composition: Pick<DocumentComposition, "root" | "textRecipes"> & Partial<Pick<DocumentComposition, "regions" | "styles">>, options: Establishment) {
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

  const localLibraries = options.localLibraries === undefined ? undefined : new Set(options.localLibraries);
  const inputs: BrowserMaintainedProgram[0][number][] = [];
  const bindings = new Map<string, number>();
  const textMembers = new Map<string, string>();
  function addInput(library: string, id: string, exact: boolean) {
    if (!is_maintained_definition_name(library) || library === options.local || localLibraries?.has(library) || bindings.has(library)) {
      throw new Error("Conflicting browser-local Data binding.");
    }
    bindings.set(library, inputs.length);
    inputs.push([role(id), exact]);
  }
  for (const [name, text] of Object.entries(options.projectedText ?? {})) {
    if (typeof text === "string") addInput(name, text, false);
    else {
      if (!is_maintained_definition_name(text.member)) throw new Error("Invalid projected text member.");
      addInput(name, text.id, false);
      textMembers.set(name, text.member);
    }
  }
  for (const [name, id] of Object.entries(options.projectedData ?? {})) addInput(name, id, true);
  if (!is_maintained_definition_name(options.local)) throw new Error("Invalid browser-local Data name.");
  if (localLibraries === undefined) bindings.set(options.local, inputs.length);
  else for (const name of localLibraries) bindings.set(name, inputs.length);
  const sources = inputs.length + 1;
  const copies = new Map(Object.entries(options.dataCopies ?? {}).map(([name, text]) => {
    if (!is_maintained_definition_name(name) || bindings.has(name) || typeof text !== "string" || text.length > 262144) {
      throw new Error("Invalid browser-local maintained Data source.");
    }
    const copy = parse_authored_data_library(text);
    if (copy.fields.some(field => field.fallback !== undefined)) throw new Error("Browser-local copy alternatives require a reviewed executable graph.");
    if (copy.fields.length === 0 || copy.members.length > 256 || new Set(copy.members).size !== copy.members.length) {
      throw new Error("Browser-local copy requires qualified Data members.");
    }
    return [name, copy] as const;
  }));
  const members = new Map<string, ReturnType<typeof capture_query_collection>[number]["declaration"]>();
  for (const [name, collection] of Object.entries(options.queries)) {
    if (copies.has(name)) throw new Error("Conflicting browser-local maintained name.");
    for (const member of capture_query_collection(name, collection, QUERY_MAX_MEMBERS - members.size)) {
      members.set(member.name, member.declaration);
    }
  }

  const queries: BrowserMaintainedProgram[1][number][] = [];
  const slots = new Map<string, number>();
  const active = new Set<string>();
  const copySlots = new Map<string, number>();
  function copySlot(name: string, field?: string): number {
    const key = JSON.stringify([name, field]);
    const prior = copySlots.get(key);
    if (prior !== undefined) return prior;
    if (active.has(key)) throw new Error("Browser-local maintained Data dependency cycle.");
    active.add(key);
    const copy = copies.get(name)!;
    let result: BrowserMaintainedProgram[1][number][1];
    if (field === undefined) {
      result = ["copy", copy.members.map(member => [member, [copySlot(name, member), []]] as const)];
    } else {
      const reference = copy.fields.find(item => item.key === field)?.reference;
      const literal = ordered_projected_value_at(copy.value, [field]);
      if (reference !== undefined) result = ["value", source(reference)];
      else {
        if (literal === undefined) throw new Error("Unqualified browser-local maintained Data member.");
        result = ["literal", emit_ordered_json(literal)];
      }
    }
    const slot = sources + queries.length;
    copySlots.set(key, slot);
    active.delete(key);
    queries.push([[], result, null]);
    return slot;
  }
  const fallbacks = new Map(Object.entries(options.fallbacks ?? {}).map(([key, source]) => [key, reference(source)]));
  for (const key of fallbacks.keys()) if (!members.has(key)) throw new Error("Fallback requires an established Query.");
  function source(ref: AuthoredReference): ResidualReference {
    if (ref.member !== undefined) return [sources + querySlot(`${ref.library}/${ref.member}`), ref.path];
    if (copies.has(ref.library)) {
      if (ref.path.length === 0) return [copySlot(ref.library), []];
      if (typeof ref.path[0] !== "string") throw new Error("Browser-local Data copy requires an object member.");
      return [copySlot(ref.library, ref.path[0]), ref.path.slice(1)];
    }
    const slot = bindings.get(ref.library);
    if (slot === undefined) throw new Error("Unqualified browser-local Query input.");
    const member = textMembers.get(ref.library);
    if (member !== undefined) {
      if (ref.path.length !== 1 || ref.path[0] !== member) throw new Error("Expected the disclosed text member.");
      return [slot, []];
    }
    if (slot < inputs.length && !inputs[slot]?.[1] && ref.path.length) {
      throw new Error("A projected text input cannot be qualified as a Data container.");
    }
    return [slot, localLibraries?.has(ref.library) ? [ref.library, ...ref.path] : ref.path];
  }

  function select(read: MaintainedChoice): ResidualReference {
    const primary = source(read);
    if (read.alternatives === undefined) return primary;
    const operands = [primary, ...read.alternatives.map(alternative => {
      if (!("value" in alternative)) return source(alternative);
      const literal = sources + queries.length;
      queries.push([[], ["literal", emit_ordered_json(alternative.value)], null]);
      return [literal, []] as const;
    })];
    const slot = sources + queries.length;
    queries.push([[], ["choose", operands], null]);
    return [slot, []];
  }

  function querySlot(name: string): number {
    const prior = slots.get(name);
    if (prior !== undefined) return prior;
    const definition = members.get(name);
    if (definition === undefined) throw new Error("Unqualified browser-local Query dependency.");
    if (definition.result.kind === "executable") throw new Error("Executable Query results require an editable LiveMap.");
    if (active.has(name)) throw new Error("Browser-local Query dependency cycle.");
    active.add(name);
    const dependencies = definition.locals.map(local => local.operand);
    if (definition.result.kind === "value") dependencies.push(definition.result.operand);
    const resolved = new Map<AuthoredQueryOperand, ResidualReference>();
    for (const operand of dependencies.flatMap(operand =>
      operand.kind === "interpolation" ? operand.slots.map(slot => slot.operand) : [operand])) {
      if (operand.kind === "source") resolved.set(operand, select(operand.reference));
      else if (operand.kind === "literal") {
        const index = sources + queries.length;
        queries.push([[], ["literal", emit_ordered_json(operand.value)], null]);
        resolved.set(operand, [index, []]);
      }
    }
    const fallback = fallbacks.get(name);
    const alternative = fallback === undefined ? null : source(fallback);
    const locals = new Map<string, number>();
    const base = sources + queries.length;
    const operand = (read: Exclude<AuthoredQueryOperand, {kind: "interpolation"}>): ResidualReference => {
      if (read.kind === "source" || read.kind === "literal") return resolved.get(read)!;
      const index = locals.get(read.name);
      if (index === undefined) throw new Error("Unresolved browser-local Query lexical slot.");
      return [base + index, read.path];
    };
    const initializers = definition.locals.map(local => {
      const {operand: input} = local;
      let value: ResidualInitializer;
      if (input.kind === "interpolation") {
        let from = 0;
        const fragments: (string | ResidualReference)[] = [];
        for (const slot of input.slots) {
          fragments.push(input.text.slice(from, slot.start), operand(slot.operand));
          from = slot.end;
        }
        fragments.push(input.text.slice(from));
        value = {interpolate: fragments};
      } else value = operand(input);
      locals.set(local.name, locals.size);
      return [local.type, value] as const;
    });
    const result = definition.result;
    const predicate = (operand: PredicateOperand): ResidualPredicate => {
      if (result.kind !== "pick") throw new Error("Expected a Query predicate.");
      if (operand.kind === "scalar") return emit_ordered_json(operand.value);
      const { name, path } = operand.reference;
      const slot = query_iterator_slot(name, result.member, result.index);
      const index = slot === "index" ? -2 : slot === "member" ? -1 : locals.get(name);
      if (index === undefined) throw new Error("Unresolved browser-local Query predicate.");
      return path.length === 0 ? index : [index, path];
    };
    const selected = result.kind === "value" ? result.operand : result.source;
    if (selected.kind === "interpolation") throw new TypeError("Browser-local Query interpolation requires a typed initializer.");
    queries.push([initializers, result.kind === "value" ? ["value", operand(selected)]
      : ["pick", operand(selected), predicate(result.left), predicate(result.right)], alternative]);
    slots.set(name, base - sources);
    active.delete(name);
    return base - sources;
  }
  for (const name of members.keys()) querySlot(name);

  const proofs: string[] = [];
  const uses = options.uses.map(({id, from, attribute, optional}) => {
    const site = role(id);
    const read = reference(from);
    if (read.member === undefined && read.library !== options.local && !localLibraries?.has(read.library) && !copies.has(read.library)) throw new Error("Browser-local composition requires maintained information.");
    const omit = attribute === undefined && optional === true;
    if (omit && composition.styles?.some(style => style.subjects.some(subject =>
      site[0].every((part, index) => part === subject.path[index])))) {
      throw new Error("Browser-local omission cannot retire a subject from a surviving Part stylesheet.");
    }
    const coordinate = JSON.stringify([...site[0], 0, 0]);
    const direct = omit
      ? composition.regions?.flatMap(region => (region.optionalLeaves ?? []).map(leaf => ({
        direct: leaf.direct, path: [...region.path, ...leaf.path],
      }))).find(leaf => JSON.stringify(leaf.path) === coordinate)?.direct
      : attribute === undefined
        ? composition.textRecipes.find(recipe => JSON.stringify(recipe.path) === coordinate)?.render.direct
        : undefined;
    if (attribute === undefined && (direct === undefined
      || JSON.stringify(maintained_choice_address(direct.reference)) !== JSON.stringify(maintained_choice_address(read)))) {
      throw new Error("Browser-local text requires one direct maintained Part consequence.");
    }
    if (direct !== undefined) proofs.push(maintainedTextProof(direct, omit));
    let operand = select(read);
    if (direct?.requires !== undefined || operand[0] < sources) {
      const locals = (direct?.requires ?? []).map(({reference, qualifier}) => [qualifier, select(reference)] as const);
      const slot = sources + queries.length;
      queries.push([locals, ["value", operand], null]);
      operand = [slot, []];
    }
    return [site, attribute ?? null, operand, optional === true, direct?.qualifier ?? null, ...(omit ? ["omit" as const] : [])] as const;
  });
  const writes = (options.requiredOnWrite ?? []).map(querySlot);
  return {get program() {
    return browserMaintainedProgram([inputs, queries, uses, writes, options.currentLocalData === true, proofs]);
  }, role, projectedInput: (index: number) => inputs[index], presentation: select, querySlot(name: string) {
    const slot = slots.get(name);
    if (slot === undefined) throw new Error("Unestablished Query capability.");
    return slot;
  }, operand: source };
}
