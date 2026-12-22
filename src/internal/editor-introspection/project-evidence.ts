import type ts from "typescript";
import { is_hson_identifier } from "../../core/hson-name.js";
import type { ActionDeclarationSource, EventLiteral, PartDocumentSource, PartSourceFacts } from "../hson-schema/part-source.js";

type ActionOwner = ActionDeclarationSource["owner"];
type Evidence = {
  documents: Map<string, PartDocumentSource[]>;
  actions: Map<ActionOwner, Map<string, ActionDeclarationSource[]>>;
  batches: Map<ActionOwner, PartSourceFacts["batches"][number]>;
};
const snapshots = new WeakMap<PartSourceFacts, Evidence>();

function evidence(facts: PartSourceFacts): Evidence {
  const previous = snapshots.get(facts);
  if (previous !== undefined) return previous;
  const documents: Evidence["documents"] = new Map();
  const actions: Evidence["actions"] = new Map();
  const batches = new Map(facts.batches.map(batch => [batch.call, batch]));
  for (const document of facts.documents) {
    const file = document.location.file;
    const group = documents.get(file);
    if (group === undefined) documents.set(file, [document]);
    else group.push(document);
  }
  for (const action of facts.actionDeclarations) {
    if (!is_hson_identifier(action.name)) continue;
    let names = actions.get(action.owner);
    if (names === undefined) actions.set(action.owner, names = new Map());
    const name = action.domain + ":" + action.name;
    const declarations = names.get(name);
    if (declarations === undefined) names.set(name, [action]);
    else declarations.push(action);
  }
  const snapshot = {documents, actions, batches};
  snapshots.set(facts, snapshot);
  return snapshot;
}

export function project_documents(facts: PartSourceFacts, file: string): readonly PartDocumentSource[] {
  return evidence(facts).documents.get(file) ?? [];
}

export function project_documents_at(facts: PartSourceFacts, file: string, offset: number, includeEnd = false) {
  const candidates = project_documents(facts, file).filter(document => document.authoredRanges.some(range =>
    range.start <= offset && (offset < range.end || includeEnd && offset === range.end)));
  const size = candidates.reduce((minimum, document) => Math.min(minimum, document.location.end - document.location.start), Infinity);
  return candidates.filter(document => document.location.end - document.location.start === size);
}

export function project_batch(facts: PartSourceFacts, call: ts.CallExpression) {
  return evidence(facts).batches.get(call);
}

export function has_additional_document_owner(facts: PartSourceFacts, document: PartDocumentSource): boolean {
  const possible = facts.possibleSourceOwners.get(document.producer);
  return possible !== undefined && [...possible].some(owner => !document.receivers.some(receiver =>
    receiver.library !== undefined && project_batch(facts, receiver.batch)?.actionOwner === owner));
}

/** A complete occurrence can contribute its receiver. Speculative template
 * associations and conditional producer selection cannot establish ownership. */
export function document_action_owners(facts: PartSourceFacts, file: string, offset: number): ReadonlySet<ActionOwner> {
  const owners = new Set<ActionOwner>();
  const candidates = project_documents_at(facts, file, offset);
  for (const document of candidates) {
    for (const receiver of document.receivers) {
      if (receiver.library === undefined) continue;
      const batch = project_batch(facts, receiver.batch);
      if (!batch?.eligible || batch.actionOwner === undefined) return new Set();
      if (receiver.certainty !== "certain" && !receiver.authoredOwnerCertain) return new Set();
      owners.add(batch.actionOwner);
    }
  }
  if (owners.size) for (const document of candidates) {
    for (const owner of facts.possibleSourceOwners.get(document.producer) ?? []) owners.add(owner);
  }
  return owners;
}

export function event_action_owners(facts: PartSourceFacts, literal: EventLiteral): ReadonlySet<ActionOwner> | undefined {
  const proven = facts.eventOwners.get(literal);
  if (!proven?.size) return undefined;
  return new Set([...proven, ...facts.possibleEventOwners.get(literal) ?? []]);
}

export function project_action_declarations(facts: PartSourceFacts, owner: ActionOwner, name: string): readonly ActionDeclarationSource[] {
  return evidence(facts).actions.get(owner)?.get(name) ?? [];
}

/** Completion intersects registrations across the reached owners. Duplicate
 * keys within a receiver do not establish a single registration there. */
export function common_action_names(facts: PartSourceFacts, owners: ReadonlySet<ActionOwner> | undefined): readonly string[] {
  if (!owners?.size) return [];
  const index = evidence(facts).actions;
  const tables = [...owners].map(owner => index.get(owner));
  return [...tables[0]?.keys() ?? []].filter(name => tables.every(table => table?.get(name)?.length === 1));
}

export function action_destination(facts: PartSourceFacts, owners: ReadonlySet<ActionOwner> | undefined, name: string) {
  if (!owners?.size) return undefined;
  const index = evidence(facts).actions;
  let target: ActionDeclarationSource | undefined;
  for (const owner of owners) {
    const declarations = index.get(owner)?.get(name);
    const next = declarations?.[0];
    if (declarations?.length !== 1 || next?.location.precision !== "exact" || next.directSite === false) return undefined;
    if (target !== undefined && (target.location.file !== next.location.file
      || target.location.start !== next.location.start || target.location.end !== next.location.end)) return undefined;
    target = next;
  }
  return target;
}

type ApplicationSite = Readonly<{
  action: PartSourceFacts["batches"][number]["dataActions"][number];
  owners: ReadonlySet<ActionOwner>;
}>;
const applicationSites = new WeakMap<PartSourceFacts, ReadonlyMap<string, readonly ApplicationSite[]>>();

export function project_application_uses(facts: PartSourceFacts, file: string): readonly ApplicationSite[] {
  let index = applicationSites.get(facts);
  if (index === undefined) {
    const occurrences = new Map<string, {action: ApplicationSite["action"]; owners: Set<ActionOwner>}>();
    const add = (action: ApplicationSite["action"], owners: Iterable<ActionOwner>) => {
      const key = JSON.stringify(action.location);
      let site = occurrences.get(key);
      if (site === undefined) occurrences.set(key, site = {action, owners: new Set()});
      for (const owner of owners) site.owners.add(owner);
    };
    for (const batch of facts.batches) if (batch.actionOwner !== undefined) for (const action of batch.dataActions) {
      const possible = action.producer === undefined ? undefined : facts.possibleSourceOwners.get(action.producer);
      add(action, [batch.actionOwner, ...possible ?? []]);
    }
    for (const document of facts.documents) for (const action of document.inlineActions) {
      add(action, document_action_owners(facts, action.location.file, action.location.start));
    }
    const byFile = new Map<string, ApplicationSite[]>();
    for (const site of occurrences.values()) {
      const file = site.action.location.file;
      let sites = byFile.get(file);
      if (sites === undefined) byFile.set(file, sites = []);
      sites.push(site);
    }
    index = byFile;
    applicationSites.set(facts, index);
  }
  return index.get(file) ?? [];
}
