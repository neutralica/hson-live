import type ts from "typescript";
import { maintained_path_start, scan_maintained_reference_head, type AuthoredReference } from "../maintained-reference.js";
import type { EventSource, PartSourceBatch, PartSourceFacts, PartSourceLocation } from "../hson-schema/part-source.js";
import { authored_outgoing_fields, type EventFieldSource } from "./event-fields.js";
import { has_additional_document_owner, project_batch } from "./project-evidence.js";

export type MaintainedSourceUse = Readonly<{
  reference: AuthoredReference;
  producer?: ts.Expression;
  library: PartSourceLocation;
  member?: PartSourceLocation;
  segments: readonly PartSourceLocation[];
}>;

/** Match the reader's reached address against the corresponding operand text. */
export function maintained_source_use(text: string, reference: AuthoredReference,
  map: (range: Readonly<{start: number; end: number}>) => PartSourceLocation | undefined): MaintainedSourceUse | undefined {
  const segments: PartSourceLocation[] = [];
  const parsed = scan_maintained_reference_head(text, reference.start, undefined, undefined, (start, end) => {
    const range = map({start, end});
    if (range?.precision === "exact") segments.push(range);
  });
  if (parsed === undefined || parsed.library !== reference.library || parsed.member !== reference.member
    || parsed.path.length !== reference.path.length || parsed.path.some((step, index) => step !== reference.path[index])) return undefined;
  const start = maintained_path_start(text, parsed.start + 2, parsed.end);
  const library = map({start, end: start + parsed.library.length});
  if (library?.precision !== "exact") return undefined;
  const memberStart = start + parsed.library.length + 1;
  const member = parsed.member === undefined ? undefined : map({start: memberStart, end: memberStart + parsed.member.length});
  if (parsed.member !== undefined && member?.precision !== "exact") return undefined;
  return {reference, library, member, segments: segments.length === parsed.path.length ? segments : []};
}


export type MaintainedDestination = Readonly<{
  address: MaintainedSourceUse;
  library?: PartSourceLocation;
  member?: PartSourceLocation;
  fields: readonly EventFieldSource[];
}>;
const projectUses = new WeakMap<PartSourceFacts, ReadonlyMap<string, readonly MaintainedDestination[]>>();

export function maintained_destinations(facts: PartSourceFacts, file: string): readonly MaintainedDestination[] {
  let index = projectUses.get(facts);
  if (index === undefined) {
    const byFile = new Map<string, MaintainedDestination[]>();
    const cachedFields = new WeakMap<EventSource, readonly EventFieldSource[]>();
    const add = (address: MaintainedSourceUse, batch: PartSourceBatch | undefined, local: boolean) => {
      const candidates = batch?.eligible ? batch.libraries.filter(library => library.name === address.reference.library) : [];
      const library = !local && candidates.length === 1 ? candidates[0] : undefined;
      const name = address.reference.member;
      const event = name === undefined ? undefined : library?.documentEvents?.get(name);
      const query = name === undefined ? undefined : library?.querySources?.get(name);
      const target = library !== undefined && (library.certainty === "certain" || event !== undefined || query !== undefined)
        ? library.nameLocation : undefined;
      let fields = event === undefined ? [] : cachedFields.get(event);
      if (event !== undefined && fields === undefined) {
        fields = authored_outgoing_fields(event.event, event.text, event.map);
        cachedFields.set(event, fields);
      }
      const destination = {address, library: target, member: event?.head ?? query, fields: fields ?? []};
      let list = byFile.get(address.library.file);
      if (list === undefined) byFile.set(address.library.file, list = []);
      list.push(destination);
    };
    const receivingOwners = new Map<ts.Expression, Set<ts.CallExpression>>();
    for (const batch of facts.batches) for (const address of batch.maintainedUses) {
      add(address, batch, false);
      if (address.producer === undefined || batch.actionOwner === undefined) continue;
      let owners = receivingOwners.get(address.producer);
      if (owners === undefined) receivingOwners.set(address.producer, owners = new Set());
      owners.add(batch.actionOwner);
    }
    for (const batch of facts.batches) for (const address of batch.maintainedUses) {
      if (address.producer === undefined) continue;
      const known = receivingOwners.get(address.producer);
      if ([...facts.possibleSourceOwners.get(address.producer) ?? []].some(owner => !known?.has(owner))) add(address, undefined, false);
    }
    for (const document of facts.documents) for (const address of document.maintainedUses) {
      // An unqualified local Event name takes precedence inside the Part. Its
      // attachment is resolved from lexical evidence even when its value is opaque.
      const local = address.reference.member === undefined && document.localEventNames.has(address.reference.library);
      if (has_additional_document_owner(facts, document)) add(address, undefined, local);
      for (const receiver of document.receivers) add(address, receiver.authoredOwnerCertain || receiver.certainty === "certain"
        ? project_batch(facts, receiver.batch) : undefined, local);
    }
    index = byFile;
    projectUses.set(facts, index);
  }
  return index.get(file) ?? [];
}
