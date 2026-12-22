import { observe_authored_event } from "../../api/transform/parsers/tokenize-hson.js";
import { observed_event_local_reads } from "../authored-events.js";
import { maintained_destinations } from "./maintained-source.js";
import { event_action_uses, part_source_bindings_at, type PartConnectorSource, type PartDocumentSource, type PartSourceFacts, type PartSourceLocation } from "../hson-schema/part-source.js";
import { part_argument_name, inferred_part_argument_name } from "../part-placeholder.js";
import { action_destination, event_action_owners, has_additional_document_owner, project_application_uses, project_documents_at } from "./project-evidence.js";
import { part_selector_resolution, static_part_selections } from "./part-selector-resolution.js";

export type PartDefinitionTarget = Readonly<{ name: string; origin: PartSourceLocation; target: PartSourceLocation }>;
type Index = Map<string, PartDefinitionTarget[]>;
const snapshots = new WeakMap<PartSourceFacts, readonly Index[]>();

function indexed_targets(facts: PartSourceFacts): readonly Index[] {
  const previous = snapshots.get(facts);
  if (previous !== undefined) return previous;
  const eventBindings: Index = new Map(), lexical: Index = new Map(), relationships: Index = new Map();
  const append = (index: Index, name: string, origin: PartSourceLocation | undefined, target: PartSourceLocation | undefined) => {
    if (origin?.precision !== "exact" || target?.precision !== "exact") return;
    let entries = index.get(origin.file);
    if (entries === undefined) index.set(origin.file, entries = []);
    entries.push({name, origin, target});
  };
  for (const document of facts.documents) {
    const hasMoreOwners = has_additional_document_owner(facts, document);
    for (const use of document.bindingSources?.references ?? []) {
      if (use.resolution !== "resolved") continue;
      if (use.context === "event" && (use.conditional || use.attachment?.precision !== "exact")) continue;
      append(use.context === "event" ? eventBindings : lexical, use.reference.name, use.root, use.declaration?.location);
    }
    for (const event of document.eventLinks) {
      if (hasMoreOwners && !event.inline) continue;
      const contexts = project_documents_at(facts, event.attachment.file, event.attachment.start);
      if (contexts.every(context => context.eventLinks.some(link => link.attachment.start === event.attachment.start))) {
        append(relationships, event.name, event.attachment, event.target);
      }
    }
    for (const read of document.maintainedEventSources ?? []) {
      if (hasMoreOwners && !read.inline) continue;
      const segment = read.segments[0], name = read.path[0];
      const contexts = project_documents_at(facts, document.location.file, read.sourceLocation?.start ?? read.location.start);
      if (typeof name === "string" && segment !== undefined && contexts.every(context =>
        context.maintainedEventSources?.some(other => other.segments[0]?.start === segment.start && other.fields.some(field => field.name === name)))) {
        append(relationships, name, segment, read.fields.find(field => field.name === name)?.location);
      }
      if (contexts.every(context => context.eventLinks.some(link => link.name === read.source))) {
        for (const link of document.eventLinks) if (link.name === read.source) append(relationships, read.source, read.sourceLocation, link.target);
      }
    }
  }
  const applicationFiles = new Set([
    ...facts.batches.flatMap(batch => batch.dataActions.map(action => action.location.file)),
    ...facts.documents.flatMap(document => document.inlineActions.map(action => action.location.file)),
  ]);
  for (const file of applicationFiles) for (const {action, owners} of project_application_uses(facts, file)) {
    const target = action_destination(facts, owners, action.domain + ":" + action.name);
    append(relationships, action.name, action.location, target?.location);
  }
  for (const [literal, source] of facts.parsedEvents) {
    const owners = facts.eventOwners.get(literal);
    if (owners?.size && !("template" in literal.parent && literal.parent.template === literal)) {
      const scopes = facts.eventAttachments.get(literal)?.flatMap(({part, location}) =>
        part === undefined ? [] : [part_source_bindings_at(part.lexicalScopes, location.start)]);
      for (const read of observed_event_local_reads(source.text, observe_authored_event(source.text))) {
        const name = source.text.slice(read.target.start, read.target.end);
        if (!scopes?.some(scope => scope === undefined || scope.some(binding => binding.name === name))) {
          append(eventBindings, name, source.map(read.origin), source.map(read.target));
        }
      }
    }
    for (const action of event_action_uses(source)) {
      const target = action_destination(facts, event_action_owners(facts, literal), action.domain + ":" + action.name);
      append(relationships, action.name, action.location, target?.location);
    }
  }
  const indexes = [eventBindings, lexical, relationships];
  snapshots.set(facts, indexes);
  return indexes;
}

function at(origin: PartSourceLocation | undefined, file: string, offset: number): origin is PartSourceLocation {
  return origin?.precision === "exact" && origin.file === file && origin.start <= offset && offset < origin.end;
}

function distinct(targets: readonly PartDefinitionTarget[]): readonly PartDefinitionTarget[] {
  const unique = new Map<string, PartDefinitionTarget>();
  for (const entry of targets) {
    const {file, start, end} = entry.target;
    const key = JSON.stringify([file, start, end]);
    if (!unique.has(key)) unique.set(key, entry);
  }
  return [...unique.values()];
}

function static_connector_targets(facts: PartSourceFacts, document: PartDocumentSource, connector: PartConnectorSource,
  file: string, offset: number): readonly PartDefinitionTarget[] {
  const attribute = connector.attributes.find(attribute => at(attribute.valueLocation, file, offset) || at(attribute.nameLocation, file, offset));
  if (attribute === undefined) return [];
  const {selectorLocations} = attribute;
  const onLibrary = at(selectorLocations?.library, file, offset);
  const onMember = at(selectorLocations?.member, file, offset);
  const argument = part_argument_name(attribute.name)?.name ?? inferred_part_argument_name(attribute.name);
  if (!onLibrary && !onMember && (argument === undefined || !at(attribute.nameLocation, file, offset))) return [];
  const selections = static_part_selections(facts, document, connector);
  if (selections === undefined || !onLibrary && selections.some(({member}) => member === undefined)) return [];
  return selections.flatMap(({library, member}): PartDefinitionTarget[] => {
    if (onLibrary) return library.nameLocation === undefined || library.name === undefined ? []
      : [{name: library.name, origin: selectorLocations!.library!, target: library.nameLocation}];
    if (member === undefined) return [];
    if (onMember) {
      const origin = selectorLocations!.member!;
      const targets = [{name: member.name, origin, target: member.nameLocation ?? member.declaration}];
      for (const definition of member.documents) {
        const flag = definition.partDeclarations.find(declaration => declaration.root && declaration.issue === undefined);
        if (flag?.location.precision === "exact" && flag.location.file !== member.declaration.file) {
          targets.push({name: member.name, origin, target: flag.location});
        }
      }
      return targets;
    }
    return member.documents.flatMap(definition => (definition.bindingSources?.references ?? [])
      .filter(use => use.context === "receiving" && use.reference.name === argument)
      .map(use => ({name: argument!, origin: attribute.nameLocation, target: use.root})));
  });
}

/** Keep every exact authored destination established for independent contexts,
 * preserving lexical precedence over dynamic selector branches. */
export function part_definition_targets(facts: PartSourceFacts, file: string, offset: number): readonly PartDefinitionTarget[] {
  for (const index of indexed_targets(facts)) {
    const targets = index.get(file)?.filter(entry => at(entry.origin, file, offset));
    if (targets?.length) return distinct(targets);
  }
  const maintained = maintained_destinations(facts, file).flatMap(({address, library, member, fields, data}): (PartDefinitionTarget | undefined)[] => {
    if (at(address.library, file, offset)) return [library?.precision === "exact"
      ? {name: address.reference.library, origin: address.library, target: library} : undefined];
    if (at(address.member, file, offset)) return [member?.precision === "exact"
      ? {name: address.reference.member!, origin: address.member, target: member} : undefined];
    const step = address.segments.findIndex(origin => at(origin, file, offset));
    if (step < 0) return [];
    const origin = address.segments[step]!;
    const dataMember = data[step];
    if (dataMember?.authored?.precision === "exact") return [{name: String(dataMember.selector), origin, target: dataMember.authored}];
    const field = step === 0 ? fields.find(field => field.name === address.reference.path[0]) : undefined;
    return [field === undefined ? undefined : {name: field.name, origin, target: field.location}];
  });
  if (maintained.length && maintained.every(target => target !== undefined)) return distinct(maintained);
  const connectors = project_documents_at(facts, file, offset).flatMap(document => document.connectors
    .filter(connector => at(connector.location, file, offset)).map(connector => ({document, connector})));
  const staticTargets = connectors.map(({document, connector}) => static_connector_targets(facts, document, connector, file, offset));
  if (staticTargets.length && staticTargets.every(targets => targets.length)) return distinct(staticTargets.flat());
  const result = part_selector_resolution(facts, file, offset);
  return result === undefined ? [] : distinct(result.contexts.flatMap(context => context.candidates.flatMap(candidate =>
    candidate.definitions.map(member => ({name: member.name, origin: result.location, target: member.declaration})))));
}

export function part_definition_target(facts: PartSourceFacts, file: string, offset: number): PartDefinitionTarget | undefined {
  const targets = part_definition_targets(facts, file, offset);
  return targets.length === 1 ? targets[0] : undefined;
}
