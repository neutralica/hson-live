import { construct_data } from "../../internal/data-construction.js";
import { is_native_event_scalar } from "../../internal/native-event-profiles.js";
import { is_ordered_projected_object, optional_ordered_projected_value_equal, ordered_projected_value_equal,
  type OrderedProjectedValue } from "../../core/ordered-projected-value.js";
import { ordered_projected_value_at } from "../../core/ordered-projected-value-mutation.js";
import type { HsonNode } from "../../core/types.js";
import { descriptor_id } from "../interactions/interactions.descriptor.js";
import { informational_document_event, type DocumentOccurrenceSource } from "../../internal/document-occurrences.js";
import { is_event_argument_value, native_event_lookup_optional } from "../../internal/event-argument-plan.js";
import type { AuthoredPathPart } from "../../internal/maintained-reference.js";
import type { DocumentOccurrenceField } from "../../internal/document-occurrences.js";
import type { LiveMapLibraryIdentity } from "./livemap.library.js";
import type { MaintainedDataDefinition, MaintainedDataDestinations } from "./livemap.data.maintained.js";
import type { LiveMapCoreWriteOp } from "./livemap.data-planner.js";
import { keys_live_path, project_live_path } from "./livemap.editor.js";

export type OccurrenceDefinition = MaintainedDataDefinition & Readonly<{
  documentInteractions?: readonly import("../../core/ordered-projected-value.js").OrderedProjectedObject[];
}>;

type Field = Readonly<{
  name: string;
  key: string;
  path: readonly AuthoredPathPart[];
  members: readonly string[];
  receiver: LiveMapLibraryIdentity;
  cohort: object;
}>;

export type BoundDataOccurrence = Readonly<{
  source: DocumentOccurrenceSource;
  owner: LiveMapLibraryIdentity;
  fields: readonly Field[];
}>;

export type DataOccurrencePlan = Readonly<{
  sources: ReadonlyMap<string, BoundDataOccurrence>;
  destinations: ReadonlyMap<LiveMapLibraryIdentity, ReadonlyMap<string, Field>>;
}>;

function index(sources: ReadonlyMap<string, BoundDataOccurrence>): DataOccurrencePlan | undefined {
  if (!sources.size) return undefined;
  const destinations = new Map<LiveMapLibraryIdentity, Map<string, Field>>();
  for (const { fields } of sources.values()) for (const field of fields) {
    let keys = destinations.get(field.receiver);
    if (keys === undefined) destinations.set(field.receiver, keys = new Map());
    keys.set(field.key, field);
  }
  return { sources, destinations };
}

export function bind_data_occurrences(definitions: readonly OccurrenceDefinition[],
  resolve: (name: string) => LiveMapLibraryIdentity | undefined,
  queryNames: ReadonlySet<string>,
  installed?: DataOccurrencePlan, hosted?: ReadonlySet<string>): DataOccurrencePlan | undefined {
  const sources = new Map(installed?.sources);
  const authored = new Map<string, BoundDataOccurrence>();
  let count = 0;
  for (const bound of sources.values()) count += bound.fields.length;
  for (const definition of definitions) for (const descriptor of definition.documentInteractions ?? []) {
    const source = informational_document_event(descriptor);
    if (source === undefined || hosted?.has(source.id)) continue;
    const owner = resolve(definition.name);
    if (owner === undefined) throw new Error("Informational Event requires its original Document Library.");
    const bound = { source, owner, fields: [] };
    authored.set(source.id, bound);
    sources.set(source.id, bound);
  }
  const cohort = Object.freeze({});
  const additions = new Map<string, Field[]>();
  for (const definition of definitions) for (const { key, reference } of definition.dataFields ?? []) {
    if (reference.member === undefined) continue;
    const address = `${reference.library}/${reference.member}`;
    const id = `document-event/${address}`;
    const bound = sources.get(id);
    if (queryNames.has(address)) {
      if (bound !== undefined) throw new Error(`Ambiguous maintained source ${address} is both an informational Event and a Query.`);
      continue;
    }
    if (bound === undefined) {
      throw new Error(`Maintained Data ${definition.name}[${JSON.stringify(key)}] requires an ordinary Data Library or a qualified informational Document Event. Unknown or ineligible Event ${address} at offset ${reference.start}.`);
    }
    const receiver = resolve(definition.name);
    if (receiver === undefined || definition.dataMembers === undefined) throw new Error("Invalid occurrence Data receiver.");
    const first = reference.path[0];
    if (first !== undefined) {
      const field = bound.source.fields.find(arg => arg.name === first);
      if (field === undefined) throw new Error(`Informational Event ${address} has no captured field ${JSON.stringify(first)}.`);
      if (reference.path.length > 1 && !occurrence_path_contract(field, reference.path.slice(1))) {
        throw new Error(`Informational Event ${address} cannot supply that captured path.`);
      }
    }
    if (++count > 256) throw new Error("Maintained occurrence Data field count exceeds the LiveMap limit.");
    let fields = additions.get(id);
    if (fields === undefined) additions.set(id, fields = []);
    for (const earlier of [...bound.fields, ...fields]) {
      if (incompatible_occurrence_paths(earlier.path, reference.path)) {
        throw new Error(`Informational Event ${address} cannot supply paths that require different containers at the same location.`);
      }
    }
    fields.push({ name: definition.name, key, path: reference.path, members: definition.dataMembers, receiver, cohort });
  }
  for (const [id, bound] of authored) if (!additions.has(id)) {
    throw new Error(`Informational Event ${bound.source.address} requires a receiving Data declaration.`);
  }
  if (additions.size === 0) return installed;
  for (const [id, added] of additions) {
    const bound = sources.get(id)!;
    sources.set(id, { ...bound, fields: [...bound.fields, ...added] });
  }
  return index(sources);
}

export function surviving_data_occurrences(plan: DataOccurrencePlan | undefined,
  includes: (identity: LiveMapLibraryIdentity) => boolean): DataOccurrencePlan | undefined {
  if (plan === undefined) return undefined;
  const sources = new Map<string, BoundDataOccurrence>();
  for (const [id, bound] of plan.sources) {
    const fields = bound.fields.filter(field => includes(field.receiver));
    if (fields.length) {
      if (!includes(bound.owner)) throw new Error(`Informational Event ${bound.source.address} is required by a surviving receiver.`);
      sources.set(id, fields.length === bound.fields.length ? bound : { ...bound, fields });
    }
  }
  return index(sources);
}

export function assert_occurrence_query_names(plan: DataOccurrencePlan | undefined, names: Iterable<string>): void {
  if (plan === undefined) return;
  for (const name of names) if (plan.sources.has(`document-event/${name}`)) {
    throw new Error(`Ambiguous maintained source ${name} is both an informational Event and a Query.`);
  }
}

export function verify_occurrence_sources(plan: DataOccurrencePlan | undefined, systemRoot: HsonNode | undefined): void {
  if (plan === undefined) return;
  const descriptors = systemRoot === undefined ? undefined : project_live_path(systemRoot, ["descriptors"]);
  const byId = new Map(Array.isArray(descriptors) ? descriptors.filter(is_ordered_projected_object)
    .map(descriptor => [descriptor_id(descriptor), descriptor] as const) : []);
  for (const [id, { source }] of plan.sources) {
    const material = byId.get(id);
    if (material === undefined || !ordered_projected_value_equal(material, source.descriptor)) {
      throw new Error(`Informational Event ${source.address} is required by a surviving receiver.`);
    }
  }
}

/** Two paths beneath the same parent must agree on its array or object shape. */
function incompatible_occurrence_paths(left: readonly AuthoredPathPart[], right: readonly AuthoredPathPart[]): boolean {
  const shared = Math.min(left.length, right.length);
  for (let index = 0; index < shared; index++) {
    if (left[index] !== right[index]) return typeof left[index] !== typeof right[index];
  }
  return false;
}

function occurrence_path(value: OrderedProjectedValue, path: readonly AuthoredPathPart[]): OrderedProjectedValue | undefined {
  let next: OrderedProjectedValue | undefined = value;
  for (const part of path) {
    if (next === undefined) return undefined;
    next = ordered_projected_value_at(next, [part]);
  }
  return next;
}

/** When no whole packet is stored, qualify the possible result of the selected path. */
function occurrence_path_contract(field: DocumentOccurrenceField, path: readonly AuthoredPathPart[]):
  ((value: OrderedProjectedValue) => boolean) | undefined {
  if (field.absent) return undefined;
  const { operand, qualifier } = field;
  if (operand.kind === "literal") {
    const selected = occurrence_path(operand.value, path);
    return selected === undefined ? undefined : value => ordered_projected_value_equal(selected, value);
  }
  if (operand.kind === "projection") {
    const { shape, slots } = operand.construction;
    for (const { path: slot, operand: leaf } of slots) {
      if (slot.length > path.length || !slot.every((key, index) => key === path[index])) continue;
      const remainder = path.slice(slot.length);
      const member = { ...field, qualifier: "data" as const, operand: leaf };
      return remainder.length === 0 ? value => qualifies(member, value) : occurrence_path_contract(member, remainder);
    }
    const selected = occurrence_path(shape, path);
    if (selected === undefined) return undefined;
    const nested = slots.filter(slot => path.every((key, index) => key === slot.path[index]))
      .map(slot => ({ ...slot, path: slot.path.slice(path.length) }));
    return value => qualifies({ ...field, qualifier: "data", operand: { kind: "projection",
      construction: { shape: selected, slots: nested } } }, value);
  }
  if (operand.kind === "native" && operand.valueKind === "array") {
    return path.length === 1 && typeof path[0] === "number" ? value => typeof value === "string" : undefined;
  }
  if (operand.kind !== "binding" && (operand.kind !== "native" || operand.valueKind !== "data")) return undefined;
  if (qualifier === "data" || qualifier === "obj" && typeof path[0] === "string" || qualifier === "arr" && typeof path[0] === "number") {
    return () => true; // Every selected member is canonical Data, with no narrower native contract.
  }
}

export function occurrence_writes(bound: BoundDataOccurrence, packet: OrderedProjectedValue,
  destinations: DataOccurrencePlan["destinations"],
  dataDestinations: MaintainedDataDestinations["destinations"] | undefined,
  rootFor: (receiver: LiveMapLibraryIdentity) => HsonNode | undefined):
  ReadonlyMap<LiveMapLibraryIdentity, readonly LiveMapCoreWriteOp[]> {
  if (bound.source.fields.some(field => field.operand.kind === "projection") && !matches_occurrence_packet(bound.source.fields, packet)) {
    throw new Error(`Informational Event ${bound.source.address} received an incompatible projected occurrence.`);
  }
  const ordered = new Map<LiveMapLibraryIdentity, string[]>();
  const writes = new Map<LiveMapLibraryIdentity, LiveMapCoreWriteOp[]>();
  for (const field of bound.fields) {
    const value = occurrence_path(packet, field.path);
    if (value === undefined) throw new Error(`Informational Event ${bound.source.address} did not supply ${field.name}[${JSON.stringify(field.key)}].`);
    let keys = ordered.get(field.receiver);
    if (keys === undefined) {
      const root = rootFor(field.receiver);
      const current = root === undefined ? undefined : keys_live_path(root, []);
      if (current === undefined) throw new Error("Occurrence Data receiver is unavailable.");
      ordered.set(field.receiver, keys = [...current]);
    }
    let before: string | undefined;
    if (!keys.includes(field.key)) {
      const rank = field.members.indexOf(field.key);
      const successor = keys.findIndex(key => field.members.indexOf(key) > rank);
      let lastPredecessor = -1;
      let maintainedPredecessor = -1;
      let maintainedSuccessor = keys.length;
      // Ordinary keys may have been deleted, renamed or appended. Keep their
      // current order and preserve the declared order between maintained keys.
      const maintained = destinations.get(field.receiver)!;
      const ordinaryReferences = dataDestinations?.get(field.receiver);
      for (const [index, key] of keys.entries()) {
        const member = field.members.indexOf(key);
        if (member === -1) continue;
        const protectedKey = maintained.has(key) || ordinaryReferences?.has(key);
        if (member < rank) {
          lastPredecessor = index;
          if (protectedKey) maintainedPredecessor = index;
        } else if (protectedKey && index < maintainedSuccessor) maintainedSuccessor = index;
      }
      const position = Math.min(maintainedSuccessor,
        Math.max(maintainedPredecessor + 1, successor === -1 ? lastPredecessor + 1 : successor));
      before = keys[position];
      keys.splice(position, 0, field.key);
    }
    let list = writes.get(field.receiver);
    if (list === undefined) writes.set(field.receiver, list = []);
    list.push({ kind: "set", path: [field.key], value, ...(before === undefined ? {} : { before }) });
  }
  return writes;
}

function qualifies(field: DocumentOccurrenceField, value: OrderedProjectedValue): boolean {
  const { operand } = field;
  if (field.absent) return false;
  if (operand.kind === "literal") return ordered_projected_value_equal(value, operand.value);
  if (operand.kind === "projection") {
    if (!is_event_argument_value(field.qualifier, value)) return false;
    try {
      const { shape, slots } = operand.construction;
      const rebuilt = construct_data({ shape, slots: slots.map(slot => ({ ...slot, operand: slot })) }, ({ path, operand }) => {
        const selected = occurrence_path(value, path);
        if (selected === undefined ? !operand.site.reference.optional : !qualifies({ ...field, operand, qualifier: "data" }, selected)) {
          throw new TypeError("Invalid informational Event projection member.");
        }
        return selected;
      });
      return ordered_projected_value_equal(value, rebuilt);
    } catch { return false; }
  }
  if (operand.kind === "alias-member") return is_native_event_scalar(operand.valueKind, value);
  if (operand.kind !== "native") return is_event_argument_value(field.qualifier, value);
  if (operand.lookup[0] === "formdata" && operand.lookup[1] === "formData") {
    if (operand.lookup[2] === "get" && value === null) return true;
    if (operand.lookup[2] === "getAll") return Array.isArray(value) && value.every(item => typeof item === "string");
  }
  if (operand.valueKind === "data") return is_event_argument_value(field.qualifier, value);
  if (operand.valueKind === "array") return Array.isArray(value) && value.every(item => typeof item === "string");
  if (operand.valueKind === "object") return is_ordered_projected_object(value);
  return is_native_event_scalar(operand.valueKind, value);
}

function matches_occurrence_packet(fields: readonly DocumentOccurrenceField[], value: OrderedProjectedValue): boolean {
  if (!is_ordered_projected_object(value)) return false;
  let at = 0;
  for (const field of fields) {
    const entry = value.entries[at];
    if (entry?.[0] !== field.name) {
      const operand = field.operand;
      if (field.absent || (operand.kind === "binding" || operand.kind === "alias-member") && operand.lookup[3]
        || operand.kind === "native" && native_event_lookup_optional(operand.lookup)) continue;
      return false;
    }
    if (!qualifies(field, entry[1])) return false;
    at++;
  }
  return at === value.entries.length;
}

export function verify_occurrence_data(plan: DataOccurrencePlan | undefined,
  dataDestinations: MaintainedDataDestinations["destinations"] | undefined,
  rootFor: (receiver: LiveMapLibraryIdentity) => HsonNode | undefined): void {
  if (plan === undefined) return;
  for (const [receiver, fields] of plan.destinations) {
    const root = rootFor(receiver);
    const keys = root === undefined ? undefined : keys_live_path(root, []);
    if (keys === undefined) throw new Error("Occurrence Data receiver is unavailable.");
    const memberOrder = fields.values().next().value?.members ?? [];
    const ordinaryReferences = dataDestinations?.get(receiver);
    let last = -1;
    for (const key of keys) if (fields.has(key) || ordinaryReferences?.has(key)) {
      const rank = memberOrder.indexOf(key);
      if (rank <= last) throw new Error("Saved occurrence Data is out of authored order.");
      last = rank;
    }
  }
  for (const { source, fields } of plan.sources.values()) {
    const cohorts = new Map<object, boolean>();
    let hasUnavailableCohort = false;
    const accepted: Array<Readonly<{ path: readonly AuthoredPathPart[]; value: OrderedProjectedValue }>> = [];
    for (const field of fields) {
      const root = rootFor(field.receiver);
      const value = root === undefined ? undefined : project_live_path(root, [field.key]);
      const present = value !== undefined;
      const prior = cohorts.get(field.cohort);
      if (prior !== undefined && prior !== present) throw new Error(`Saved occurrence Data for ${source.address} is incomplete.`);
      if (prior === undefined) {
        if (present && hasUnavailableCohort) {
          throw new Error(`Saved occurrence Data for ${source.address} skipped an earlier receiver.`);
        }
        if (!present) hasUnavailableCohort = true;
      }
      cohorts.set(field.cohort, present);
      if (value === undefined) continue;
      const [first, ...path] = field.path;
      const selected = first === undefined ? undefined : source.fields.find(arg => arg.name === first);
      if (first === undefined
        ? !matches_occurrence_packet(source.fields, value)
        : selected === undefined || (path.length === 0 ? !qualifies(selected, value)
          : occurrence_path_contract(selected, path)?.(value) !== true)) {
        throw new Error(`Saved occurrence Data for ${source.address} disagrees with the capture declaration.`);
      }
      for (const other of accepted) {
        if (incompatible_occurrence_paths(other.path, field.path)) {
          throw new Error(`Saved occurrence Data for ${source.address} requires incompatible containers.`);
        }
        const shorter = field.path.length <= other.path.length ? { path: field.path, value } : other;
        const longer = shorter === other ? { path: field.path, value } : other;
        if (shorter.path.every((part, i) => part === longer.path[i])
          && !optional_ordered_projected_value_equal(occurrence_path(shorter.value, longer.path.slice(shorter.path.length)), longer.value)) {
          throw new Error(`Saved occurrence Data for ${source.address} disagrees across receivers.`);
        }
      }
      accepted.push({ path: field.path, value });
    }
  }
}
