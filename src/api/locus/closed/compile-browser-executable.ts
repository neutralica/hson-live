import type { OrderedProjectedValue } from "../../../core/ordered-projected-value.js";
import { projected_value_from_hson_node } from "../../../core/projected-value-graph.js";
import { interaction_descriptors_from_root } from "../../../internal/interaction-partitions.js";
import { authored_document_events } from "../../../internal/authored-event-occurrence.js";
import { internal_livemap_aggregate_authority } from "../../livemap/livemap.internal.js";
import { locus_map_internal } from "../../../internal/governor-maps.js";
import { composed_interaction_value } from "../../interactions/interactions.descriptor.js";
import { fromEventCarrier, eventFingerprint } from "../../livemap/closed/events-core.js";
import type { ClosedEventSpec } from "../../livemap/closed/events-core.types.js";
import type { DocumentCompositionInteraction } from "../../livemap/livemap.document.composition.js";
import { compileBrowserVisitorRegions, type AuthoredVisitorRegion } from "./compile-browser-visitor-regions.js";
import { read_event_outcomes, type EventOutcomePlan } from "../../../internal/event-outcome-plan.js";
import { compileBrowserPartExecution } from "./compile-browser-part-execution.js";
import type { PartExecutionSite } from "../../livemap/livemap.document.composition.js";
import type { MaintainedChoice } from "../../../internal/maintained-choice.js";
import type ts from "typescript";
import { browserDocumentSnapshot } from "../../livemap/closed/browser-document-operand.js";
import { sha256_sync } from "../../../core/sha256-sync.js";
import { browserOccurrenceBinding, hostedOutcomeContract } from "../../livemap/closed/browser-local-binding.js";
import { emit_ordered_json, parse_ordered_json_text } from "../../../core/exact-data-codec.js";
import { is_ordered_projected_object, ordered_projected_object } from "../../../core/ordered-projected-value.js";
import { is_executable_data, qualify_executable_application, type ExecutableDataType } from "../../../internal/executable-signature.js";
import { infer_executable_signature } from "../../../internal/hson-schema/executable-signature.js";
import { qualifyBrowserExecutableGraph, type BrowserExecutableGraph, type BrowserGraphOperand } from "../../../internal/browser-executable-graph.js";
import type { EventExtractionCapability } from "../../../internal/event-extraction-capability.js";
import { read_event_argument_plan, is_event_binding_row, type EventArgumentField, type EventOccurrenceStep } from "../../../internal/event-argument-plan.js";
import { lower_executable_value } from "../../../internal/executable-application.js";
import type { AuthoredFallbackReference } from "../../transform/parsers/tokenize-hson.js";
import { is_maintained_definition_name, type AuthoredReference } from "../../../internal/maintained-reference.js";
import type { MaintainedDataFallback } from "../../livemap/livemap.data.maintained.js";
import { parse_authored_data_library } from "../../livemap/livemap.data.authoring.js";
import { compileBrowserMaintained } from "./compile-browser-maintained.js";

type Sources = Readonly<{ source: string; libraries?: never }> |
  Readonly<{ source?: never; libraries: Readonly<Record<string, string>> }>;

function coversEventQualifier(type: ExecutableDataType, qualifier: string): boolean {
  if (type === "data" || type === qualifier) return true;
  if (typeof type === "string") return false;
  if ("union" in type) {
    if (qualifier === "bool" && [true, false].every(value => is_executable_data(type, value))) return true;
    return type.union.some(member => coversEventQualifier(member, qualifier));
  }
  return qualifier === "obj" && "object" in type || qualifier === "arr" && ("array" in type || "tuple" in type);
}

export function compileBrowserExecutable(
  composition: Parameters<typeof compileBrowserMaintained>[0] & Readonly<{executions?: readonly PartExecutionSite[]; interactions?: readonly DocumentCompositionInteraction[]}>,
  options: Omit<Parameters<typeof compileBrowserMaintained>[1], "localLibraries">,
  authoring: Sources & Readonly<{
    typescript: typeof ts; project: ts.Program; entry: ts.SourceFile;
    edit?: BrowserExecutableGraph["edit"];
    regions?: readonly AuthoredVisitorRegion[];
    hostedOutcomes?: readonly string[];
    returns?: readonly (Pick<NonNullable<BrowserExecutableGraph["returns"]>[number], "name" | "binding" | "library" | "key" | "absent"> & {ordinal?: number; document?: {result: string; input?: {name: string; id: string}}})[];
  }>,
  extraction: readonly EventExtractionCapability[] = [],
  delivery?: Readonly<{authority: Parameters<typeof locus_map_internal>[0]; document: string}>,
) {
  const { typescript, project, entry } = authoring;
  if (project.getSourceFile(entry.fileName) !== entry || project.getSyntacticDiagnostics(entry).length
    || project.getSemanticDiagnostics(entry).length) {
    throw new Error("Hosted executable linking requires a checked entry in its TypeScript project.");
  }
  const sources = authoring.libraries ?? { [options.local]: authoring.source };
  const localLibraries = Object.keys(sources);
  if (localLibraries.length > 32 || !localLibraries.includes(options.local)
    || localLibraries.some(name => !is_maintained_definition_name(name))) {
    throw new Error("Invalid authored receiving Libraries.");
  }
  const maintained = compileBrowserMaintained(composition, { ...options, localLibraries, currentLocalData: true });
  const disclosed = new Set([...Object.keys(options.projectedText ?? {}), ...Object.keys(options.projectedData ?? {})]);
  const received = new Set(localLibraries);
  function read(reference: AuthoredReference) {
    if (reference.member !== undefined || !received.has(reference.library) && !disclosed.has(reference.library)) {
      throw new Error("Hosted maintained operand requires a disclosed or visitor-local Data Library.");
    }
    return maintained.operand(reference);
  }
  function selection(reference: AuthoredFallbackReference): BrowserGraphOperand {
    const primary = read(reference);
    const fallback = reference.alternative;
    if (fallback === undefined) return primary;
    return {or: [primary, "tokens" in fallback ? emit_ordered_json(lower_executable_value(fallback).shape) : selection(fallback)]};
  }
  function copyFallback(fallback: MaintainedDataFallback): BrowserGraphOperand {
    if ("value" in fallback) return emit_ordered_json(fallback.value);
    const primary = read(fallback.reference);
    return fallback.alternative === undefined ? primary : {or: [primary, copyFallback(fallback.alternative)]};
  }
  const sites: BrowserExecutableGraph["sites"][number][] = [];
  const copies: BrowserExecutableGraph["copies"][number][] = [];
  const signatures = new Map<string, ReturnType<typeof infer_executable_signature>>();
  function infer(name: string) {
    let signature = signatures.get(name);
    if (signature === undefined) {
      signature = infer_executable_signature(typescript, project, entry, name);
      signatures.set(name, signature);
    }
    return signature;
  }
  function linkEffect<T extends EventOutcomePlan["name"]>(outcome: EventOutcomePlan & { name: T }) {
    const effect = infer_executable_signature(typescript, project, entry, outcome.key, true);
    if (outcome.fields.length > effect.parameters.length) {
      throw new TypeError(`Extra Event outcome argument for ${outcome.key}.`);
    }
    for (const [index, parameter] of effect.parameters.entries()) {
      const field = outcome.fields[index];
      const operand = field?.operand;
      const fixed = operand?.source === "literal" || operand?.source === "lexical";
      if (field === undefined ? !parameter.optional : fixed
        ? operand.value === undefined ? !parameter.optional : !is_executable_data(parameter.type, operand.value)
        : operand?.source === "contextual" && operand.optional && !parameter.optional) {
        throw new TypeError(`Event outcome argument does not satisfy ${outcome.key}.${parameter.name}.`);
      }
    }
    signatures.set(outcome.key, effect);
    return {phase: outcome.name, name: outcome.key, parameters: effect.parameters};
  }

  const named: ClosedEventSpec[] = [];
  if (authoring.hostedOutcomes?.length && delivery !== undefined) {
    const map = locus_map_internal(delivery.authority);
    const authored = authored_document_events(map);
    if (authored?.size) {
      const aggregate = internal_livemap_aggregate_authority(map);
      const descriptors = interaction_descriptors_from_root(projected_value_from_hson_node(aggregate.systemRoot(aggregate.interactionSystem())));
      for (const descriptor of descriptors) {
        const spec = fromEventCarrier(descriptor);
        if (spec.subject.kind === "document" && spec.subject.library === delivery.document
          && authored.has(eventFingerprint(spec))) named.push(spec);
      }
    }
  }
  const hosted = new Map<string, NonNullable<BrowserExecutableGraph["hostedOutcomes"]>[number]>();
  for (const action of authoring.hostedOutcomes ?? []) {
    const composed = (composition.interactions ?? []).filter(site => site.kind === "locus" && site.key === action && site.outcomes.length)
      .map(site => fromEventCarrier(composed_interaction_value("reviewed", site, "")));
    const authored = [...composed, ...named.filter(spec => spec.kind === "locus" && spec.key === action && spec.eventOutcomes !== undefined)];
    if (!authored.length) throw new TypeError(`Missing authored hosted Event outcomes for ${action}.`);
    for (const spec of authored) {
      const contract = hostedOutcomeContract(spec);
      if (contract === undefined) throw new TypeError("Hosted Event outcomes require independently disclosable arguments.");
      if (!hosted.has(contract) && spec.eventOutcomes !== undefined) {
        hosted.set(contract, {contract, effects: read_event_outcomes(parse_ordered_json_text(spec.eventOutcomes), "locus").map(linkEffect)});
      }
    }
  }
  function partSource(choice: MaintainedChoice, events?: ReadonlyMap<unknown, unknown>): BrowserGraphOperand {
    if (events?.size) throw new TypeError("Reviewed Part execution requires a qualified Data source.");
    let fallback: BrowserGraphOperand | undefined;
    for (const alternative of [...choice.alternatives ?? []].reverse()) {
      const branch = "value" in alternative ? emit_ordered_json(alternative.value) : read(alternative);
      fallback = fallback === undefined ? branch : {or: [branch, fallback]};
    }
    const primary = read(choice);
    return fallback === undefined ? primary : {or: [primary, fallback]};
  }
  const parts = composition.executions?.length ? compileBrowserPartExecution(composition.executions, infer, partSource) : undefined;
  const libraries = Object.entries(sources).map(([name, source]) => {
    if (typeof source !== "string" || source.length > 262144) throw new Error("Invalid authored receiving Library source.");
    const data = parse_authored_data_library(source, "executable");
    if (!is_ordered_projected_object(data.value)) throw new Error("Hosted receiving Library requires authored object Data.");
    for (const {key, application} of data.applications) {
      const signature = infer(application.key);
      qualify_executable_application(application, signature);
      const operands = application.operands.map(operand => {
        if (operand.kind === "value") {
          const shape = emit_ordered_json(operand.value.shape);
          if (!operand.value.slots.length) return shape;
          return {shape, slots: operand.value.slots.map(({path, operand: slot}) => {
            if (slot.kind !== "maintained") throw new Error("An executable Data construction requires maintained source slots.");
            return {path, operand: selection(slot.reference)};
          })};
        }
        if (operand.kind !== "maintained") throw new Error("Invalid hosted executable operand placement.");
        return selection(operand.reference);
      });
      const fallback = application.fallbackReference !== undefined ? selection(application.fallbackReference)
        : application.fallback === undefined ? undefined : emit_ordered_json(application.fallback);
      sites.push({ library: name, key, name: application.key, signature, operands, ...(fallback === undefined ? {} : {fallback}) });
    }
    for (const {key, reference, fallback} of data.fields) copies.push({
      library: name, key, from: read(reference),
      ...(fallback === undefined ? {} : {fallback: copyFallback(fallback)}),
    });
    const produced = new Set(data.applications.map(field => field.key));
    return { name, members: data.members, initial: emit_ordered_json(
      ordered_projected_object(data.value.entries.filter(([key]) => !produced.has(key))),
    ) };
  });
  if (authoring.edit !== undefined && maintained.projectedInput(authoring.edit.source)?.[1] === false) {
    const draft = Object.values(options.projectedText ?? {})[authoring.edit.source];
    if (draft === undefined || typeof draft === "string" || draft.member !== authoring.edit.field) {
      throw new Error("A draft edit requires its authored projected text member.");
    }
  }
  const returns = authoring.returns?.map(({binding, ordinal = 0, document, ...site}) => {
    const anchor = browserOccurrenceBinding(binding, false, extraction);
    const contract = browserOccurrenceBinding(binding, true, extraction);
    const [, fingerprint] = JSON.parse(binding);
    const fields = JSON.parse(fingerprint);
    if (anchor === undefined || contract === undefined || fields[4] !== site.name) {
      throw new Error("One-shot result requires a reviewed authored Event binding and authorized native placement.");
    }
    const signature = infer_executable_signature(typescript, project, entry, site.name);
    const authored = fields[7] === null ? [] : read_event_argument_plan(fields[1][0], parse_ordered_json_text(fields[7]), extraction);
    const target = document === undefined ? undefined : maintained.role(document.result);
    const source = document?.input === undefined ? undefined : maintained.role(document.input.id);
    if (document !== undefined) {
      const targetSnapshot = target === undefined ? undefined : browserDocumentSnapshot(composition.root, target);
      if (targetSnapshot === undefined || source !== undefined && browserDocumentSnapshot(composition.root, source) === undefined) {
        throw new Error("Executable Document role requires one admitted portable child.");
      }
      const initial = libraries.find(library => library.name === site.library)?.initial;
      const literal = initial === undefined ? undefined : parse_ordered_json_text(initial);
      const fallback = is_ordered_projected_object(literal) ? literal.entries.find(entry => entry[0] === site.key)?.[1] : undefined;
      if (fallback !== targetSnapshot) throw new Error("Executable Document fallback disagrees with the reviewed composition.");
    }
    const applies = authored.find((row): row is Extract<EventOccurrenceStep, readonly ["@apply", unknown]> =>
      row[0] === "@apply" && Array.isArray(row[1]));
    if (applies === undefined) throw new TypeError("One-shot Event requires an explicit executable application.");
    const eventBindings = new Map(authored.filter(is_event_binding_row).map(([, field]) => [field[0], field] as const));
    function evidence(field: EventArgumentField | undefined): readonly [string, OrderedProjectedValue | undefined] {
      if (field === undefined || field.length === 2) return ["data", undefined];
      if (field.length === 3) return [field[1], field[2]];
      if (field.length === 4 && field[2] === "@literal") return [field[1], field[3]];
      if (field[2] === "@local" && field[4].length === 0) return evidence(eventBindings.get(field[3]));
      return [field[1], undefined];
    }
    let selectedIndex = 0;
    for (const parameter of signature.parameters) {
      if (document?.input?.name === parameter.name) {
        if (parameter.type !== "str") throw new TypeError("Document input requires one exclusive portable source parameter.");
        continue;
      }
      const argument = eventBindings.get(applies[1][selectedIndex++]!);
      const [qualifier, value] = evidence(argument);
      if (argument === undefined || argument.length === 2 ? !parameter.optional : value !== undefined
        ? !is_executable_data(parameter.type, value) : qualifier !== "data" && !coversEventQualifier(parameter.type, qualifier)) {
        throw new TypeError(`One-shot Event argument does not satisfy ${site.name}.${parameter.name}.`);
      }
    }
    if (applies[1].length > selectedIndex) throw new TypeError(`Extra one-shot Event argument for ${site.name}.`);
    const outcomes = fields[8] === undefined ? undefined
      : read_event_outcomes(parse_ordered_json_text(fields[8]), "browser").map(outcome => {
        if (outcome.name === "unk") throw new TypeError("A browser outcome requires a known settlement.");
        return linkEffect({...outcome, name: outcome.name});
      });
    signatures.set(site.name, signature);
    return {...site, signature, anchor, contract, ordinal, ...(outcomes === undefined ? {} : {outcomes}), binding: sha256_sync(JSON.stringify([anchor, ordinal])),
      ...(target === undefined ? {} : {document: {target, ...(source === undefined || document?.input === undefined ? {}
        : {input: {name: document.input.name, role: source}})}})};
  });
  const regions = authoring.regions === undefined ? undefined
    : compileBrowserVisitorRegions(authoring.regions, composition.root, maintained.role, partSource, name => {
      const effect = infer_executable_signature(typescript, project, entry, name, true);
      if (!signatures.has(name)) signatures.set(name, effect);
      return effect;
    }, infer, linkEffect, maintained.presentation);
  const graph: BrowserExecutableGraph = {
    library: options.local, libraries: libraries.map(library => ({
      ...library, members: [...library.members, ...(returns ?? []).filter(site => site.absent && site.library === library.name).map(site => site.key)],
    })), sites, copies, ...(hosted.size === 0 ? {} : {hostedOutcomes: [...hosted.values()]}), ...(regions === undefined ? {} : {regions}), ...(parts === undefined ? {} : {parts}), ...(returns === undefined ? {} : {returns}), ...(authoring.edit === undefined ? {} : { edit: authoring.edit }),
  };
  const program = maintained.program;
  qualifyBrowserExecutableGraph(graph, program);
  return { maintained: program, graph, definitions: [...signatures.keys()]
    .map(name => ({ name, version: "authored", capabilities: [], bindings: [], reads: [] })) };
}
