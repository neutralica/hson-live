import type { MaintainedChoice } from "../maintained-choice.js";
import type ts from "typescript";
import { maintained_path_start, scan_maintained_reference_head, type AuthoredReference } from "../maintained-reference.js";
import type { EventSource, PartDocumentSource, PartSourceBatch, PartSourceFacts, PartSourceLocation } from "../hson-schema/part-source.js";
import { classify_event_packet_path, described_event_packet_issue } from "../event-packet-path.js";
import { authored_outgoing_fields, type EventFieldSource } from "./event-fields.js";
import { maintained_data_path, type MaintainedDataMember } from "./maintained-data-evidence.js";
import { has_additional_document_owner, project_batch } from "./project-evidence.js";

export type MaintainedSourceUse = Readonly<{
  reference: AuthoredReference;
  choice?: MaintainedChoice;
  subject?: PartSourceLocation;
  terminal?: "part-value" | "data-value" | "query-value";
  destination?: Readonly<{library: string; member: string}>;
  producer?: ts.Expression;
  receivingData?: true;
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


export function maintained_value_provenance(batch: PartSourceBatch, reference: AuthoredReference) {
  const library = maintained_library(batch, reference.library);
  if (library?.certainty !== "certain") return undefined;
  if (reference.member !== undefined) {
    const location = library.querySources?.get(reference.member);
    return location === undefined ? undefined : {location, message: "Maintained Query declaration."};
  }
  if (reference.path.length === 0) return {location: library.nameLocation, message: "Initial Data Library."};
  const member = maintained_data_path(library, reference.path)[reference.path.length - 1];
  return member?.authored === undefined ? undefined : {location: member.authored, message: "Authored initial Data member."};
}

const librariesByBatch = new WeakMap<PartSourceBatch, ReadonlyMap<string, PartSourceBatch["libraries"][number] | undefined>>();
export function maintained_library(batch: PartSourceBatch | undefined, name: string) {
  if (!batch?.eligible) return undefined;
  let libraries = librariesByBatch.get(batch);
  if (libraries === undefined) {
    const index = new Map<string, PartSourceBatch["libraries"][number] | undefined>();
    for (const library of batch.libraries) if (library.name !== undefined) {
      index.set(library.name, index.has(library.name) ? undefined : library);
    }
    librariesByBatch.set(batch, libraries = index);
  }
  return libraries.get(name);
}

export type MaintainedDestination = Readonly<{
  address: MaintainedSourceUse;
  batch?: PartSourceBatch;
  local: boolean;
  document?: PartDocumentSource;
  library?: PartSourceLocation;
  member?: PartSourceLocation;
  fields: readonly EventFieldSource[];
  data: readonly MaintainedDataMember[];
  packet?: Readonly<{proof: ReturnType<typeof classify_event_packet_path>; attachment: PartSourceLocation}>;
}>;
const projectUses = new WeakMap<PartSourceFacts, ReadonlyMap<string, readonly MaintainedDestination[]>>();

function destination_index(facts: PartSourceFacts): ReadonlyMap<string, readonly MaintainedDestination[]> {
  let index = projectUses.get(facts);
  if (index === undefined) {
    const byFile = new Map<string, MaintainedDestination[]>();
    const cachedFields = new WeakMap<EventSource, readonly EventFieldSource[]>();
    const add = (address: MaintainedSourceUse, batch: PartSourceBatch | undefined, local: boolean, document?: PartDocumentSource) => {
      const library = local ? undefined : maintained_library(batch, address.reference.library);
      const name = address.reference.member;
      const entry = name === undefined ? undefined : library?.documentEvents?.get(name);
      const event = entry?.source;
      const query = name === undefined ? undefined : library?.querySources?.get(name);
      const target = library !== undefined && (library.certainty === "certain" || event !== undefined || query !== undefined)
        ? library.nameLocation : undefined;
      let fields = event === undefined ? [] : cachedFields.get(event);
      if (event !== undefined && fields === undefined) {
        fields = authored_outgoing_fields(event.event, event.text, event.map);
        cachedFields.set(event, fields);
      }
      const data = name === undefined && library?.family === "data" && library.certainty === "certain"
        ? maintained_data_path(library, address.reference.path) : [];
      const packet = address.receivingData && entry !== undefined && event?.event.kind === "informational"
        ? {proof: classify_event_packet_path(event.event.args, address.reference.path), attachment: entry.attachment} : undefined;
      const destination = {address, batch, local, document, library: target, member: event?.head ?? query, fields: fields ?? [], data, packet};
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
    const uncovered = new Map<ts.Expression, Set<number>>();
    for (const [producer, known] of receivingOwners) {
      const possible = facts.possibleSourceOwners.get(producer);
      if (possible !== undefined && [...possible].some(owner => !known.has(owner))) uncovered.set(producer, new Set());
    }
    for (const batch of facts.batches) for (const address of batch.maintainedUses) {
      const added = address.producer === undefined ? undefined : uncovered.get(address.producer);
      if (added === undefined || added.has(address.library.start)) continue;
      added.add(address.library.start);
      add(address, undefined, false);
    }
    for (const document of facts.documents) {
      const uncovered = document.maintainedUses.length > 0 && has_additional_document_owner(facts, document);
      for (const address of document.maintainedUses) {
        // An unqualified local Event name takes precedence inside the Part. Its
        // attachment is resolved from lexical evidence even when its value is opaque.
        const local = address.reference.member === undefined && document.localEventNames.has(address.reference.library);
        if (uncovered || document.receivers.length === 0) add(address, undefined, local, document);
        for (const receiver of document.receivers) add(address, receiver.authoredOwnerCertain || receiver.certainty === "certain"
          ? project_batch(facts, receiver.batch) : undefined, local, document);
      }
    }
    index = byFile;
    projectUses.set(facts, index);
  }
  return index;
}

export function project_maintained_destinations(facts: PartSourceFacts) {
  return destination_index(facts);
}

export function maintained_destinations(facts: PartSourceFacts, file: string): readonly MaintainedDestination[] {
  return destination_index(facts).get(file) ?? [];
}

/** Only complete occurrence evidence common to the observed owners can disprove a path. */
export function maintained_packet_issues(facts: PartSourceFacts) {
  const issues: {location: PartSourceLocation; message: string;
    related: readonly Readonly<{location: PartSourceLocation; message: string}>[]}[] = [];
  for (const entries of destination_index(facts).values()) {
    const byUse = new Map<string, MaintainedDestination[]>();
    for (const entry of entries) {
      if (!entry.address.receivingData) continue;
      const {library, member} = entry.address;
      const key = JSON.stringify([library.start, member?.end]);
      let group = byUse.get(key);
      if (group === undefined) byUse.set(key, group = []);
      group.push(entry);
    }
    for (const group of byUse.values()) {
      const first = group[0]!;
      const proof = first.packet?.proof;
      if (proof === undefined || !("step" in proof) || !group.every(entry => {
        const other = entry.packet?.proof;
        return other !== undefined && "step" in other && other.kind === proof.kind && other.step === proof.step;
      })) continue;
      const {address} = first;
      const {reference} = address;
      const message = described_event_packet_issue(reference.library + "/" + reference.member, reference.path, proof);
      const location = address.segments[proof.step];
      if (message === undefined || location === undefined) continue;
      const related = new Map<string, {location: PartSourceLocation; message: string}>();
      for (const entry of group) {
        const field = entry.fields.find(field => field.name === reference.path[0]);
        const declaration = field?.location ?? entry.member;
        for (const [site, message] of [
          [declaration, field === undefined ? "Authored Event declaration." : "Authored outgoing field."],
          [entry.packet?.attachment, "Document Event attachment."],
        ] as const) if (site?.precision === "exact") related.set(JSON.stringify(site), {location: site, message});
      }
      issues.push({location, message, related: [...related.values()]});
    }
  }
  return issues;
}

export function maintained_data_hover(facts: PartSourceFacts, file: string, offset: number) {
  const reached = maintained_destinations(facts, file).flatMap(({address, data}) => {
    const step = address.segments.findIndex(segment => segment.start <= offset && offset < segment.end);
    return step < 0 ? [] : [{location: address.segments[step]!, member: data[step]}];
  });
  if (reached.length === 0 || reached.some(entry => entry.member === undefined)) return undefined;
  const descriptions = new Set(reached.map(({member}) =>
    `${member!.authored === undefined ? "Structural" : "Authored"} initial Data member: ${member!.initialKind}.`));
  return {location: reached[0]!.location, text: [...descriptions, "Presence at this read is unknown."].join(" ")};
}
