import type { OrderedProjectedPath } from "../../core/ordered-projected-value-mutation.js";
import type { DeclarativeDataQualifier } from "../declarative-data-qualifier.js";
import { strict_maintained_path } from "../event-packet-path.js";
import type { OrderedProjectedValue } from "../../core/ordered-projected-value.js";
import type { PartSourceLocation } from "../hson-schema/part-source.js";
import type { DataConstruction } from "../data-construction.js";

export type PresenceSite = Readonly<{location: PartSourceLocation; message: string}>;
type AbsenceCause = PresenceSite & Readonly<{kind: "input" | "member" | "sample"; step?: number}>;
export type PresenceKind = Exclude<DeclarativeDataQualifier, "data"> | "null";
export type Presence = Readonly<{
  state: "present" | "absent" | "possible" | "unknown" | "invalid";
  kinds?: readonly PresenceKind[];
  origins?: readonly AbsenceCause[];
  through?: readonly PresenceSite[];
  fallback?: true;
  bounded?: true;
}>;
export type PresenceReader = (path: OrderedProjectedPath) => Presence;

export const PRESENT: Presence = {state: "present"};
export const UNKNOWN: Presence = {state: "unknown"};
export const INVALID: Presence = {state: "invalid"};
export const BOUNDED: Presence = {state: "unknown", bounded: true};
const RELATED_LIMIT = 12;

export function present_kind(kind: PresenceKind): Presence {
  return {state: "present", kinds: [kind]};
}

export function qualify_presence(proof: Presence, qualifier: DeclarativeDataQualifier | undefined): Presence {
  if (qualifier === undefined || qualifier === "data" || proof.state !== "present" && proof.state !== "possible") return proof;
  if (proof.kinds === undefined) return UNKNOWN;
  if (proof.kinds.length !== 0 && proof.kinds.every(kind => kind === qualifier)) return proof;
  return proof.kinds.includes(qualifier) ? UNKNOWN : INVALID;
}

function value_kind(value: OrderedProjectedValue): PresenceKind {
  if (value === null) return "null";
  if (typeof value === "number") return "num";
  if (typeof value === "string") return "str";
  if (typeof value === "boolean") return "bool";
  return Array.isArray(value) ? "arr" : "obj";
}

export function can_be_absent(proof: Presence): boolean {
  return proof.state === "absent" || proof.state === "possible";
}

export function presence_origin(state: "absent" | "possible", location: PartSourceLocation, message: string,
  kind: AbsenceCause["kind"], step?: number): Presence {
  return {state, origins: [{location, message, kind, step}]};
}

function distinct<T extends PresenceSite>(sites: readonly T[]): readonly T[] {
  const unique = new Map<string, T>();
  for (const site of sites) {
    const {location, message} = site;
    if (location.precision !== "exact") continue;
    unique.set(JSON.stringify([location.file, location.start, location.end, message]), site);
    if (unique.size === RELATED_LIMIT) break;
  }
  return [...unique.values()];
}

export function presence_related(proof: Presence): readonly PresenceSite[] {
  return distinct([...proof.origins ?? [], ...proof.through ?? []]);
}

/** Alternative project or value occurrences are usable only with complete coverage. */
export function merge_presence(proofs: readonly Presence[]): Presence {
  if (proofs.length === 0 || proofs.some(proof => proof.state === "unknown")) {
    return proofs.some(proof => proof.bounded) ? BOUNDED : UNKNOWN;
  }
  if (proofs.some(proof => proof.state === "invalid")) return proofs.every(proof => proof.state === "invalid") ? INVALID : UNKNOWN;
  const states = new Set(proofs.map(proof => proof.state));
  const state = states.size === 1 ? proofs[0]!.state : "possible";
  const supplied = proofs.filter(proof => proof.state !== "absent");
  const kinds = supplied.length !== 0 && supplied.every(proof => proof.kinds !== undefined)
    ? [...new Set(supplied.flatMap(proof => proof.kinds ?? []))] : undefined;
  return {state, kinds, origins: distinct(proofs.flatMap(proof => proof.origins ?? [])),
    through: distinct(proofs.flatMap(proof => proof.through ?? [])),
    ...(proofs.every(proof => proof.fallback) ? {fallback: true} : {})};
}

export function presence_via(proof: Presence, location: PartSourceLocation | undefined, message: string): Presence {
  if (location?.precision !== "exact" || proof.state === "unknown" || proof.state === "invalid") return proof;
  const through = proof.through ?? [];
  // Keep both ends of long traces and the last transitions nearest the read.
  return {...proof, through: distinct([...through.slice(0, 1), ...through.slice(Math.max(1, through.length - 7)), {location, message}])};
}

export function presence_after_prefix(proof: Presence, length: number): Presence {
  if (length === 0 || proof.origins === undefined) return proof;
  return {...proof, origins: proof.origins.map(origin => ({...origin,
    step: origin.step !== undefined && origin.step >= length ? origin.step - length : undefined}))};
}

export function presence_in_member(proof: Presence, depth: number): Presence {
  return proof.origins === undefined ? proof : {...proof, origins: proof.origins.map(cause => ({
    ...cause, kind: "member", step: cause.step === undefined ? depth - 1 : depth + cause.step,
  }))};
}

export function literal_presence(value: OrderedProjectedValue, path: OrderedProjectedPath,
  origin: PartSourceLocation): Presence {
  if (path.length > 64) return BOUNDED;
  let current: OrderedProjectedValue | undefined = value;
  for (const [step, part] of path.entries()) {
    try { current = strict_maintained_path(current, [part]); }
    catch { return INVALID; }
    if (current === undefined) return presence_origin("absent", origin, "This authored value omits the selected member.", "member", step);
  }
  return present_kind(value_kind(current));
}

/** Read a successfully constructed container independently of its slots.
 * An omitted object slot removes that member. An absent array slot rejects construction. */
export function constructed_presence<T>(construction: DataConstruction<T>, path: OrderedProjectedPath, origin: PartSourceLocation,
  read: (operand: T, path: OrderedProjectedPath) => Presence): Presence {
  for (const item of construction.slots) {
    const supplied = read(item.operand, []);
    if (supplied.state === "invalid" || supplied.state === "unknown") return supplied;
    if (typeof item.path.at(-1) === "number" && supplied.state !== "present") {
      return supplied.state === "absent" ? INVALID : UNKNOWN;
    }
  }
  const slot = construction.slots.find(({path: slot}) => slot.length <= path.length && slot.every((key, index) => path[index] === key));
  if (slot === undefined) return literal_presence(construction.shape, path, origin);
  return presence_in_member(read(slot.operand, path.slice(slot.path.length)), slot.path.length);
}

export function presence_text(proof: Presence): string {
  switch (proof.state) {
    case "present": return proof.fallback ? "Present with the authored OR fallback." : "Present in the established occurrence.";
    case "possible": return "May be absent.";
    case "absent": return "Absent in the established occurrence.";
    case "invalid": return "This value fails traversal or qualification.";
    case "unknown": return proof.bounded ? "Presence is unknown at an analysis limit or dependency cycle." : "Presence is unknown.";
  }
}
