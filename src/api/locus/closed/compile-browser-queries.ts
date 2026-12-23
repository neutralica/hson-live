import { validate_document_path } from "../../livemap/livemap.document.path.js";
import { part_operand_results, visit_part_operand_sources, type PartEventSite, type PartOperand } from "../../livemap/livemap.part-operand.js";
import { compileBrowserPartExecution } from "./compile-browser-part-execution.js";
import { part_execution_evidence } from "../../livemap/livemap.part-execution-evidence.js";
import type { PartExecutionDeclaration, PartExecutionSite } from "../../livemap/livemap.document.composition.js";
import type { BrowserPartOpening } from "../../../internal/browser-part-execution.js";
import { sha256_sync } from "../../../core/sha256-sync.js";
import { hson_data_value } from "../../data/hson-data.js";
import type { InternalLiveMapAggregateAuthority } from "../../livemap/livemap.internal.js";
import { bind_query_reference, query_sources, type QueryPlan, type QueryReference } from "../../livemap/livemap.queries.js";
import { maintainedTextFragmentsProof } from "../../../internal/browser-maintained-proof.js";
import { browserInformationInputs, visitBrowserQuerySources, isBrowserQueryInputs, legacyBrowserQuerySignature, qualifyBrowserQueryPlan, type BrowserQueryPlan, type BrowserQueryInput,
  type BrowserQueryOperand, type BrowserQueryPredicate } from "../../../internal/browser-query-plan.js";
import { emit_ordered_json, parse_ordered_json_text } from "../../../core/exact-data-codec.js";
import { is_executable_data, qualify_executable_application, type ExecutableSignature } from "../../../internal/executable-signature.js";
import type { ExecutableRead } from "../../transform/parsers/tokenize-hson.js";
import type { AuthoredReference } from "../../../internal/maintained-reference.js";
import { query_iterator_slot } from "../../../internal/authored-queries.js";
import type { PredicateOperand } from "../../../internal/authored-predicate.js";
import type { MaintainedChoice } from "../../../internal/maintained-choice.js";

const queryOwners = new WeakMap<object, string>();
let nextQueryOwner = 0;

/** A closed layout can compare admitted owners within the lifetime of this authority. */
function queryOwner(owner: object): string {
  let proof = queryOwners.get(owner);
  if (proof === undefined) {
    proof = sha256_sync(`P14/Query-owner/1/${++nextQueryOwner}`);
    queryOwners.set(owner, proof);
  }
  return proof;
}

/** Link checked definitions and existing, fixed scalar text recipes for one direct route. */
export function compileBrowserQueries(aggregate: InternalLiveMapAggregateAuthority, document: string,
  signatureFor: (name: string) => ExecutableSignature | undefined = () => undefined,
  coordinates = aggregate.maintainedCoordinates(document)?.textProofs,
  partsOptions?: Readonly<{captureOwners?: true; execute?: boolean; discloseEvents?: boolean}>): BrowserQueryPlan | undefined {
  const queries = aggregate.queryDefinitions();
  if (partsOptions === undefined && !coordinates?.some(recipe => recipe.eventSources?.size)
    && ![...queries.values()].some(({plan}) => plan.kind === "executable" || plan.kind === "information")) return;
  const {captureOwners, execute = true, discloseEvents = true} = partsOptions ?? {};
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
      path: reference.path, libraries: [...libraries].sort(),
      ...(captureOwners && {owner: queryOwner(reference.kind === "query" ? queries.get(reference.name)!.lifetime : reference.library)})};
    const existing = inputs.findIndex(candidate => JSON.stringify(candidate) === JSON.stringify(source));
    return existing >= 0 ? existing : inputs.push(source) - 1;
  }
  function at(value: BrowserQueryOperand, path: QueryReference["path"], required = false): BrowserQueryOperand {
    return path.length ? {at: value, path, strict: required ? "required" : "optional"} : value;
  }
  function eventOperand({id, proof}: {id: string; proof: string}): BrowserQueryOperand {
    const prior = events.findIndex(event => event.id === id);
    return ["event", prior < 0 ? events.push({id, proof}) - 1 : prior];
  }
  function choice<T>(reference: BrowserQueryOperand, alternatives: readonly T[] | undefined,
    lower: (value: T) => BrowserQueryOperand): BrowserQueryOperand {
    return alternatives?.length ? {or: [reference, ...alternatives.map(lower)]} : reference;
  }
  function read(reference: QueryReference): BrowserQueryOperand {
    if (!local(reference) || reference.kind === "data") return ["input", input(reference)];
    const {name, path} = reference;
    const plan = queries.get(name)!.plan;
    const prior = linked.get(name);
    if (prior !== undefined) return at(prior, path);
    if (active.has(name)) throw new Error(`Hosted Query dependency cycle involving ${name}.`);
    active.add(name);
    let value: BrowserQueryOperand;
    if (plan.kind === "information") {
      if (!plan.id.startsWith(`document-event/${document}/`)) throw new Error("Hosted informational Events must belong to the offered Document.");
      value = discloseEvents ? eventOperand(plan) : {absent: true};
    } else if (plan.kind === "executable") value = ["answer", link(name, plan)];
    else if (plan.kind === "reference") value = read(plan.source);
    else if (plan.kind === "index") value = {array: read(plan.array), index: read(plan.index)};
    else {
      function lower(operand: Extract<QueryPlan, {kind: "declaration"}>["locals"][number]["operand"]): BrowserQueryOperand {
        if (operand.kind === "literal") return emit_ordered_json(operand.value);
        if (operand.kind === "interpolation") {
          let from = 0;
          return {interpolate: [...operand.slots.flatMap(slot => {
            const fragments = [operand.text.slice(from, slot.start), {operand: lower(slot.operand)}];
            from = slot.end;
            return fragments;
          }), operand.text.slice(from)]};
        }
        if (operand.kind === "local") return at(locals.get(operand.name)!, operand.path, true);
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
        const predicate = (operand: PredicateOperand): BrowserQueryPredicate => {
          if (operand.kind === "scalar") return {operand: emit_ordered_json(operand.value)};
          const {name, path} = operand.reference;
          const from = query_iterator_slot(name, result.member, result.index);
          return from === undefined ? {operand: at(locals.get(name)!, path)}
            : path.length === 0 ? from : {from, path};
        };
        value = {pick: lower(result.source), left: predicate(result.left), right: predicate(result.right)};
      }
      value = {value, requires, required: true};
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
      : local(plan.fallback) ? {fallbackSource: read(plan.fallback)} : {fallbackInput: input({kind: "query", name, path: []}, true)};
    const slot = sites.push({library, key, name: plan.application.key, operands, ...fallback,
      ...(captureOwners && {owner: queryOwner(queries.get(name)!.lifetime)}),
      ...(signature === undefined ? {} : {signature})}) - 1;
    indexes.set(name, slot);
    return slot;
  }
  function usesLocal(reference: MaintainedChoice, localEvent: (source: AuthoredReference) => BrowserQueryOperand | undefined): boolean {
    const localRead = (source: AuthoredReference) => localEvent(source) !== undefined || local(bind(source));
    return localRead(reference) || reference.alternatives?.some(alternate => !("value" in alternate) && localRead(alternate)) === true;
  }
  function resolveChoice(reference: MaintainedChoice, localEvent: (source: AuthoredReference) => BrowserQueryOperand | undefined): BrowserQueryOperand {
    const resolve = (source: AuthoredReference) => localEvent(source) ?? read(bind(source));
    return choice(resolve(reference), reference.alternatives, alternate => "value" in alternate
      ? emit_ordered_json(alternate.value) : resolve(alternate));
  }
  function boundOperand(operand: PartOperand, event: (site: PartEventSite) => {id: string; proof: string} | undefined): BrowserQueryOperand {
    const lower = (child: PartOperand) => boundOperand(child, event);
    switch (operand.kind) {
      case "absent": return {absent: true};
      case "result":
        // A disclosure-only layout can display the authored baseline. The
        // executable layout reads the occurrence-owned answer in its lane.
        return operand.baseline === undefined ? {absent: true} : lower(operand.baseline);
      case "literal": return emit_ordered_json(operand.value);
      case "choice": return resolveChoice(operand.choice, source => {
        const site = operand.events?.get(source);
        if (site === undefined) return;
        const registered = discloseEvents ? event(site) : undefined;
        if (registered === undefined) return {absent: true};
        const base = eventOperand(registered);
        return source.path.length ? {at: base, path: source.path, strict: "optional"} : base;
      });
      case "project": return {at: lower(operand.operand), path: operand.reference.path,
        strict: operand.optional ? "optional" : operand.optionalBase ? "optional-base" : "required"};
      case "qualify": {
        const value = lower(operand.operand);
        return typeof value === "object" && "assertion" in value && value.qualifier === operand.qualifier && value.optional === operand.optional ? value
          : {assertion: value, qualifier: operand.qualifier, ...(operand.optional ? {optional: true} : {})};
      }
      case "fallback": return {or: [lower(operand.operand), emit_ordered_json(operand.value)]};
      case "interpolate": {
        let start = 0;
        const interpolate = operand.slots.flatMap(slot => {
          const parts = [operand.text.slice(start, slot.start), {operand: lower(slot.operand)}];
          start = slot.end;
          return parts;
        });
        return {interpolate: [...interpolate, operand.text.slice(start)]};
      }
      case "construct": return {shape: emit_ordered_json(operand.construction.shape), omit: true,
        slots: operand.construction.slots.map(({path, operand}) => ({path, operand: lower(operand)}))};
    }
  }
  function boundUsesLocal(operand: PartOperand): boolean {
    let dynamic = false;
    visit_part_operand_sources(operand, (source, site) => { dynamic ||= site !== undefined || local(bind(source)); });
    return dynamic;
  }
  let parts: BrowserQueryPlan["parts"];
  const declarationSlots = new Map<PartExecutionDeclaration, number>();
  if (partsOptions !== undefined) {
    const declarations = new Map<PartExecutionDeclaration, {owner: string; site: PartExecutionSite}>();
    const eventEvidence = new Map(coordinates?.flatMap(recipe => [...recipe.executionEvents ?? []]));
    // The authorized informational registrations exist independently of a grant to execute.
    if (discloseEvents) for (const evidence of eventEvidence.values()) eventOperand(evidence);
    function add(declaration: PartExecutionDeclaration, owners: NonNullable<NonNullable<typeof coordinates>[number]["executionOwners"]>) {
      if (declarations.has(declaration)) return true;
      const owner = owners.find(row => row.declaration === declaration);
      if (owner === undefined) return false;
      for (const input of declaration.reads.values()) {
        const dependencies = input.kind === "result" ? [input.result.declaration]
          : input.kind === "bound" ? part_operand_results(input.operand) : [];
        for (const dependency of dependencies) if (!add(dependency, owners)) return false;
      }
      declarationSlots.set(declaration, declarations.size);
      declarations.set(declaration, {owner: owner.owner, site: {owner: owner.path, declaration, text: []}});
      return true;
    }
    if (execute) for (const recipe of coordinates ?? []) {
      if (recipe.resultExpression !== undefined) {
        const dependencies = part_operand_results(recipe.resultExpression);
        const owners = recipe.executionOwners ?? [];
        for (const dependency of dependencies) if (!add(dependency, owners)) {
          throw new TypeError("Hosted scalar presentation lacks its Part executable owner.");
        }
        const target = dependencies.reduce((latest, dependency) =>
          declarationSlots.get(latest)! > declarationSlots.get(dependency)! ? latest : dependency);
        const row = declarations.get(target)!;
        row.site = {...row.site, text: [...row.site.text, {path: validate_document_path(recipe.path), operand: recipe.resultExpression,
          attribute: recipe.attribute, attributeScalar: recipe.attributeScalar, optionalAttribute: recipe.optionalAttribute, authoredStyle: recipe.authoredStyle}]};
        continue;
      }
      for (const fragment of recipe.presentation ?? []) {
        if (typeof fragment !== "string" && "result" in fragment && !add(fragment.result.declaration, recipe.executionOwners ?? [])) {
          throw new TypeError("Hosted scalar presentation lacks its Part executable owner.");
        }
      }
    }
    const concrete = [...declarations.values()];
    const inventory = concrete.map(({site}) => site);
    const linked = compileBrowserPartExecution(inventory, name => {
      const signature = signatureFor(name);
      if (signature === undefined) throw new TypeError(`Part executable ${name} requires a linked typed local Action.`);
      return signature;
    }, (reference, local) => resolveChoice(reference, source => {
      const site = local?.get(source);
      if (site === undefined) return;
      const evidence = eventEvidence.get(site);
      if (evidence === undefined || !discloseEvents) return {absent: true};
      const base = eventOperand(evidence);
      return source.path.length ? {at: base, path: source.path, strict: "optional"} : base;
    }), false, operand => boundOperand(operand, site => eventEvidence.get(site)));
    const openings = part_execution_evidence(inventory, true).map(({proof, captured}, index): BrowserPartOpening => {
      const {owner, site} = concrete[index]!;
      return [site.owner, site.text.map(leaf => leaf.path), captured, sha256_sync(JSON.stringify([owner, proof, captured]))];
    });
    parts = [linked, openings];
  }
  const outputs = (coordinates ?? []).flatMap((recipe): BrowserQueryPlan["outputs"] => {
    if (execute && partsOptions !== undefined && recipe.resultExpression !== undefined) return [];
    const {path, attribute, optionalLeaf, attributeScalar, optionalAttribute, authoredStyle, direct} = recipe;
    if (partsOptions === undefined && attribute !== undefined) return [];
    const external = () => undefined;
    const legacy = recipe.fragments ?? (direct === undefined ? undefined : [direct]);
    const fragments = partsOptions === undefined ? legacy : recipe.presentation ?? legacy;
    if (fragments === undefined) {
      if (recipe.eventSources?.size || recipe.presentation?.some(fragment =>
        typeof fragment !== "string" && "bound" in fragment && boundUsesLocal(fragment.bound))) {
        throw new TypeError("Hosted scalar presentation requires a fixed operand receiver.");
      }
      recipe.inspectReferences?.(reference => {
        if (usesLocal(reference, external)) throw new TypeError("Hosted scalar presentation requires individually qualified references.");
      });
      return [];
    }
    if (!fragments.some(fragment => typeof fragment !== "string" && ("result" in fragment
      ? declarationSlots.has(fragment.result.declaration)
      : "bound" in fragment ? boundUsesLocal(fragment.bound) : fragment.binding !== undefined ? boundUsesLocal(fragment.binding)
        : usesLocal(fragment.reference, external) || fragment.requires?.some(({reference}) => usesLocal(reference, external))))) return [];
    if (optionalLeaf) throw new TypeError("Hosted Query text requires an existing fixed text slot.");
    const lowered = fragments.map((fragment): BrowserQueryPlan["outputs"][number]["fragments"][number] => {
      if (typeof fragment === "string") return fragment;
      if ("result" in fragment) {
        const {result, fallback, optional} = fragment;
        const slot = declarationSlots.get(result.declaration);
        return {
          ...(slot === undefined ? {} : {part: slot, selection: result.path, ...(optional ? {optional: true as const} : {}),
            ...(result.qualifier === undefined ? {} : {qualifier: result.qualifier})}),
          fallback: fallback === undefined ? null : typeof fallback === "object" && fallback !== null ? fallback : emit_ordered_json(fallback),
        };
      }
      const fixed = (operand: PartOperand) => {
        let requiresPresence = false;
        if (attribute === undefined) visit_part_operand_sources(operand, (_, site) => { requiresPresence ||= site !== undefined; });
        return {source: boundOperand(operand, site => recipe.eventSources?.get(site)),
          ...(requiresPresence ? {required: true as const} : {})};
      };
      if ("bound" in fragment) return fixed(fragment.bound);
      const {reference, qualifier, binding} = fragment;
      if (binding !== undefined) return fixed(binding);
      const value = resolveChoice(reference, external);
      const requires = fragment.requires?.map(({reference, qualifier}) => ({operand: resolveChoice(reference, external), qualifier}));
      return {source: requires?.length ? {value, requires} : value, ...(qualifier === undefined ? {} : {qualifier})};
    });
    const proof = partsOptions !== undefined && recipe.presentation !== undefined || attribute !== undefined
      ? sha256_sync(JSON.stringify([attribute, attributeScalar, optionalAttribute, lowered, ...(authoredStyle ? [true] : [])]))
      : maintainedTextFragmentsProof(recipe.fragments ?? [direct!]);
    return [{path, fragments: lowered, proof, ...(attribute === undefined ? {} : {attribute}),
      ...(attributeScalar ? {scalar: true as const} : {}), ...(optionalAttribute ? {optional: true as const} : {}), ...(authoredStyle ? {authoredStyle} : {})}];
  });
  if (!outputs.length && (parts === undefined || !captureOwners && !parts[0].length && !events.length)) return;
  const plan = {sites, events, inputs, outputs, ...(parts === undefined ? {} : {parts})};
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

type Path = readonly number[];
type Output = BrowserQueryPlan["outputs"][number];
type TextProof = NonNullable<NonNullable<ReturnType<InternalLiveMapAggregateAuthority["maintainedCoordinates"]>>["textProofs"]>[number];
type IteratorReview = NonNullable<ReturnType<InternalLiveMapAggregateAuthority["reviewIteratorInformation"]>>;
const reviewedIteratorText = new WeakMap<BrowserQueryPlan, IteratorReview>();

function outputEvent(output: Output) {
  const sources = new Set<number>();
  for (const fragment of output.fragments) {
    if (fragment !== null && typeof fragment !== "string" && "source" in fragment) visitBrowserQuerySources(fragment.source, ([kind, index]) => {
      sources.add(kind === "event" ? index : -1);
    });
  }
  return sources.size === 1 ? [...sources][0] : undefined;
}

function normalizeRow(path: Path, row: number): Path {
  return path.map((part, index) => index === row ? 0 : part);
}

function encodeIteratorFragments(fragments: Output["fragments"], index = 0): string {
  return JSON.stringify(fragments, (key, value) =>
    key !== "path" && Array.isArray(value) && value[0] === "event" ? ["event", index] : value);
}

function iteratorOutput(plan: BrowserQueryPlan, output: Output, coordinates: readonly TextProof[], review: IteratorReview) {
  const slot = outputEvent(output);
  const event = slot === undefined ? undefined : plan.events[slot];
  const text = coordinates.find(candidate => JSON.stringify(candidate.path) === JSON.stringify(output.path));
  const source = [...text?.eventSources?.values() ?? []].find(candidate => candidate.id === event?.id && candidate.proof === event?.proof);
  const {owner, row} = review;
  if (source === undefined || text?.region !== owner || text.owner === undefined
    || source.subject.length <= row || output.path.length <= row
    || source.subject.slice(0, row + 1).some((part, index) => part !== output.path[index])) return;
  const lexical = text.lexicalText;
  // The shared recipe identifies authored slots. Each placement locates its
  // lexical slices in the already-authorized Document text.
  const fragments = output.fragments.slice();
  for (const slot of lexical ?? []) fragments[slot.fragment] = null;
  const proof = lexical === undefined ? output.proof : sha256_sync(JSON.stringify([
    maintainedTextFragmentsProof(text.fragments!.map((fragment, index) =>
      fragments[index] === null ? "" : fragment)),
    lexical.map(({fragment, reference}) => [fragment, reference]),
  ]));
  const recipe = {proof: source.templateProof, subject: normalizeRow(source.subject, row), row};
  const path = normalizeRow(output.path, row);
  const key = JSON.stringify([recipe, path, proof, encodeIteratorFragments(fragments)]);
  return {source, recipe, path, key, proof, fragments, spans: lexical?.map(slot => slot.span)};
}

/** Link authored row recipes once. Concrete registrations and paths belong to the selected cut. */
export function reviewIteratorQuery(aggregate: InternalLiveMapAggregateAuthority, document: string, plan: BrowserQueryPlan,
  browserEvents: readonly Readonly<{id: string}>[]): BrowserQueryPlan {
  if (!plan.events.length) return plan;
  const legacy = plan.parts === undefined && !plan.sites.length && !plan.inputs.length && plan.events.length === plan.outputs.length
    && plan.outputs.every((output, index) => outputEvent(output) === index)
    && browserEvents.every(event => plan.events.some(source => source.id === event.id));
  // A concrete layout carries each terminal and source independently. Authority
  // review still qualifies the complete iterator before any row can continue.
  if (!legacy && (plan.parts === undefined || browserEvents.length)) return plan;
  const coordinates = aggregate.maintainedCoordinates(document)?.textProofs;
  if (coordinates === undefined) return plan;
  const review = aggregate.reviewIteratorInformation(document);
  if (review === undefined) return plan;
  if (review.nested || !legacy) {
    const linked: BrowserQueryPlan = {...plan, parts: plan.parts ?? [[], []], continuity: true};
    qualifyBrowserQueryPlan(linked);
    return linked;
  }
  const templates = new Map<string, number>();
  const events: BrowserQueryPlan["events"][number][] = [], outputs: Output[] = [];
  for (const output of plan.outputs) {
    const template = iteratorOutput(plan, output, coordinates, review);
    if (template === undefined) throw new Error("Unqualified authored Event row recipe.");
    if (templates.has(template.key)) continue;
    const index = events.length;
    templates.set(template.key, index);
    events.push(template.recipe);
    outputs.push({path: template.path, proof: template.proof, fragments: JSON.parse(encodeIteratorFragments(template.fragments, index))});
  }
  const linked = {...plan, events, outputs};
  qualifyBrowserQueryPlan(linked);
  reviewedIteratorText.set(linked, review);
  return linked;
}

export function iteratorQueryPlacements(aggregate: InternalLiveMapAggregateAuthority, document: string, plan: BrowserQueryPlan,
  cut = false): import("./closed-publication.types.js").EventPlacements {
  let review = reviewedIteratorText.get(plan);
  if (review === undefined) throw new Error("Missing authority review for hosted Event continuity.");
  if (!review.current() && cut) {
    const fresh = aggregate.reviewIteratorInformation(document);
    if (fresh !== undefined) {
      review = fresh;
      reviewedIteratorText.set(plan, fresh);
    }
  }
  const coordinates = review.current() ? aggregate.maintainedCoordinates(document)?.textProofs : undefined;
  if (coordinates === undefined) return [];
  const current = compileBrowserQueries(aggregate, document, undefined, coordinates);
  const templates = plan.events.map((event, index) => {
    const {path, proof, fragments} = plan.outputs[index]!;
    return JSON.stringify([event, path, proof, encodeIteratorFragments(fragments)]);
  });
  return current?.outputs.flatMap(output => {
    const concrete = iteratorOutput(current, output, coordinates, review);
    const index = concrete === undefined ? -1 : templates.indexOf(concrete.key);
    if (concrete === undefined || index < 0) return [];
    return [[index, concrete.source.id, concrete.source.subject, output.path,
      ...(concrete.spans === undefined ? [] as const : [concrete.spans] as const)] as const];
  }) ?? [];
}
