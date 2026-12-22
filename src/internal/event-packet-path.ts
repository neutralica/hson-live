import { is_ordered_projected_object, type OrderedProjectedValue } from "../core/ordered-projected-value.js";
import { ordered_projected_value_at, type OrderedProjectedPath } from "../core/ordered-projected-value-mutation.js";
import type { AuthoredEventArgument } from "./authored-events.js";
import { native_event_lookup_optional } from "./event-argument-plan.js";

type Field = Pick<AuthoredEventArgument, "name" | "qualifier" | "operand"> & Readonly<{absent?: true}>;
type Issue = Readonly<{kind: "missing" | "invalid"; step: number}>;
type PacketPath = Issue | Readonly<{kind: "declared" | "open"; optional: boolean}>;

function acceptsStep(value: OrderedProjectedValue, step: string | number): boolean {
  return typeof step === "number" ? Array.isArray(value) : is_ordered_projected_object(value);
}

/** Classify only from the admitted outgoing contract, irrespective of the current sample. */
export function classify_event_packet_path(fields: readonly Field[], path: OrderedProjectedPath): PacketPath {
  if (path.length === 0) return {kind: "declared", optional: false};
  const first = path[0];
  if (typeof first !== "string") return {kind: "invalid", step: 0};
  const field = fields.find(({name}) => name === first);
  if (field === undefined) return {kind: "missing", step: 0};
  const {operand, qualifier} = field;
  const optional = field.absent === true || (operand.kind === "native" ? native_event_lookup_optional(operand.lookup)
    : (operand.kind === "binding" || operand.kind === "alias-member" || operand.kind === "reference") && operand.site.reference.optional);
  if (path.length === 1) return {kind: "declared", optional};
  if (qualifier !== "data" && (qualifier === "obj" ? typeof path[1] !== "string"
    : qualifier === "arr" ? typeof path[1] !== "number" : true)) return {kind: "invalid", step: 1};

  function walk(source: Field["operand"], at: number, canOmit: boolean): PacketPath {
    if (at === path.length) return {kind: "declared", optional: canOmit};
    if (source.kind === "projection" || source.kind === "literal") {
      let value = source.kind === "projection" ? source.construction.shape : source.value;
      for (let index = at; index < path.length; index++) {
        const key = path[index]!;
        if (!acceptsStep(value, key)) return {kind: "invalid", step: index};
        const member = ordered_projected_value_at(value, [key]);
        if (member === undefined) return {kind: "missing", step: index};
        value = member;
        if (source.kind !== "projection" || value !== null) continue;
        const slot = source.construction.slots.find(({path: slot}) => slot.length === index - at + 1
          && slot.every((part, offset) => part === path[at + offset]));
        if (slot !== undefined) return walk(slot.operand, index + 1, canOmit || slot.operand.site.reference.optional);
      }
      return {kind: "declared", optional: canOmit};
    }
    if (source.kind === "native" || source.kind === "alias-member") {
      if (source.valueKind === "array") return typeof path[at] !== "number" ? {kind: "invalid", step: at}
        : path.length === at + 1 ? {kind: "open", optional: true} : {kind: "invalid", step: at + 1};
      if (source.valueKind === "object" && typeof path[at] !== "string") return {kind: "invalid", step: at};
      if (source.valueKind !== "data" && source.valueKind !== "object") return {kind: "invalid", step: at};
    }
    if (source.kind === "interpolation") return {kind: "invalid", step: at};
    return {kind: "open", optional: true};
  }
  return walk(operand, 1, optional);
}

export function event_packet_path_issue(name: string, fields: readonly Field[], path: OrderedProjectedPath, part = false): string | undefined {
  return described_event_packet_issue(name, path, classify_event_packet_path(fields, path), part);
}

export function described_event_packet_issue(name: string, path: OrderedProjectedPath, proof: PacketPath, part = false): string | undefined {
  const source = `${part ? "Part " : ""}Event ${name}`;
  if (proof.kind === "missing") {
    return proof.step === 0 ? `${source} has no outgoing field ${String(path[0])}.`
      : `${source} has no outgoing member at ${JSON.stringify(path.slice(0, proof.step + 1))}.`;
  }
  if (proof.kind === "invalid") return `Invalid traversal of ${source} at ${JSON.stringify(path.slice(0, proof.step + 1))}.`;
}

/** An absent root or member is distinct from traversal through a present incompatible value. */
export function strict_maintained_path(root: OrderedProjectedValue | undefined, path: OrderedProjectedPath,
  charge?: (work: number) => void): OrderedProjectedValue | undefined {
  let value = root;
  for (const part of path) {
    if (value === undefined) return;
    if (!acceptsStep(value, part)) throw new TypeError(`Invalid maintained traversal at ${JSON.stringify(part)}.`);
    charge?.(1 + (is_ordered_projected_object(value) && typeof part === "string"
      ? value.entries.length * (part.length + 1) : 0));
    value = ordered_projected_value_at(value, [part]);
  }
  return value;
}
