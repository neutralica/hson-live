import { maintained_choice_probe } from "../api/transform/parsers/hson-scanner.js";
import { scan_part_reference } from "./part-placeholder.js";

/** Escaped sigils in :str operands are literal text. Keep source evidence
 * outside the graph so the decoded attribute remains an ordinary string. */
const literals = new WeakMap<object, ReadonlyMap<string, Readonly<{value: unknown; offsets: ReadonlySet<number>}>>>();
const bareOperands = new WeakMap<object, ReadonlyMap<string, unknown>>();

export function record_part_bare_operands(attrs: object, operands: ReadonlySet<string>): void {
  if (operands.size !== 0) bareOperands.set(attrs, new Map([...operands].map(name => [name, Object.getOwnPropertyDescriptor(attrs, name)?.value])));
}

export function part_bare_operand(attrs: object | undefined, name: string): boolean {
  if (attrs === undefined) return false;
  const evidence = bareOperands.get(attrs);
  return evidence?.has(name) === true && Object.is(evidence.get(name), Object.getOwnPropertyDescriptor(attrs, name)?.value);
}

function authored_operand_value(owner: object, name: string): unknown {
  if (name !== "") return Object.getOwnPropertyDescriptor(owner, name)?.value;
  const content: unknown = Object.getOwnPropertyDescriptor(owner, "$_content")?.value;
  return Array.isArray(content) ? Object.getOwnPropertyDescriptor(content, "0")?.value : undefined;
}

export function part_literal_sigils(owner: object | undefined, name: string): ReadonlySet<number> | undefined {
  if (owner === undefined) return;
  const evidence = literals.get(owner)?.get(name);
  return evidence !== undefined && Object.is(evidence.value, authored_operand_value(owner, name)) ? evidence.offsets : undefined;
}

export function record_part_literal_sigils(owner: object, name: string, offsets: ReadonlySet<number>): void {
  const fields = new Map(literals.get(owner));
  fields.set(name, {value: authored_operand_value(owner, name), offsets});
  literals.set(owner, fields);
}

type AuthoredCustomProperty = Readonly<{ value: string; bare: boolean; literalSigils: ReadonlySet<number> }>;
const cssAssociations = new WeakMap<object, ReadonlyMap<string, AuthoredCustomProperty>>();

export function part_css_associations(node: object): ReadonlyMap<string, AuthoredCustomProperty> | undefined {
  return cssAssociations.get(node);
}

export function record_part_css_associations(node: object, properties: ReadonlyMap<string, AuthoredCustomProperty>): void {
  if (properties.size) cssAssociations.set(node, properties);
}

export function copy_part_literal_sigils(source: object, target: object): void {
  const properties = cssAssociations.get(source);
  if (properties !== undefined) cssAssociations.set(target, properties);
  copy_part_operand_source(source, target);
}

export function copy_part_operand_source(source: object, target: object): void {
  const fields = literals.get(source);
  if (fields !== undefined) literals.set(target, fields);
  const bare = bareOperands.get(source);
  if (bare !== undefined) bareOperands.set(target, bare);
}

export function decode_part_string_sigils(raw: string): ReadonlySet<number> {
  const offsets = new Set<number>();
  for (let at = 0, decoded = 0; at < raw.length; decoded++) {
    if (raw[at++] !== "\\") continue;
    if (raw[at] === "u") {
      if (/^(?:002[35]|003f|005e)$/i.test(raw.slice(at + 1, at + 5))) offsets.add(decoded);
      at += 5;
    } else at++;
  }
  return offsets;
}

export function part_string_literal_sigils(value: string): ReadonlySet<number> {
  return new Set([...value.matchAll(/[%^#?](?=\{)/g)].map(match => match.index));
}

/** Preserve the template's authored fragment boundaries through serialization.
 * Substitutions already carry escaped sigils. A bare sigil may still start a
 * reference across a slot, even when the slot supplied an empty string. */
export function escape_cross_slot_part_references(raw: string, slotStarts: number[], slotEnds: readonly number[], content = false,
  onProtected?: (offset: number) => void): string {
  const value: string = JSON.parse('"' + (content ? raw.replace(/\n/g, "\\n").replace(/\t/g, "\\t") : raw) + '"');
  const boundaries: number[] = [];
  const bareSigils = new Map<number, number>();
  const authoredStarts = new Map<number, number>();
  const composedStarts = new Map<number, number>();
  const pieces: string[] = [];
  let slot = 0, ended = 0, removed = 0, from = 0, decoded = 0;
  for (let at = 0; at < raw.length; decoded++) {
    while (slotStarts[slot] === at) {
      boundaries.push(decoded);
      slot++;
    }
    while (slotEnds[ended] === at) {
      pieces.push(raw.slice(from, slotStarts[ended]));
      from = at;
      removed += decoded - boundaries[ended++]!;
    }
    const char = raw[at];
    if (char === "%" || char === "^" || char === "#" || char === "?") {
      bareSigils.set(decoded, at);
      if (ended === slot) {
        authoredStarts.set(decoded, decoded - removed);
        composedStarts.set(decoded - removed, decoded);
      }
    }
    at += char === "\\" ? raw[at + 1] === "u" ? 6 : 2 : 1;
  }

  while (slotStarts[slot] === raw.length) {
    boundaries.push(decoded);
    slot++;
  }
  while (ended < slotEnds.length) {
    pieces.push(raw.slice(from, slotStarts[ended]));
    from = slotEnds[ended++]!;
  }
  pieces.push(raw.slice(from));
  const authoredRaw = pieces.join("");
  const authored = JSON.parse('"' + (content ? authoredRaw.replace(/\n/g, "\\n").replace(/\t/g, "\\t") : authoredRaw) + '"') as string;
  const probe = maintained_choice_probe(value);
  const probeAuthored = authored === value ? probe : maintained_choice_probe(authored);
  const protectedBranches = new Set<number>();
  const escaped: number[] = [];
  let boundaryIndex = 0, copied = 0, output = "", referenceEnd = 0;
  for (const [start, rawStart] of bareSigils) {
    if (start < referenceEnd || value[start + 1] !== "{") continue;
    while (boundaries[boundaryIndex] !== undefined && boundaries[boundaryIndex]! <= start) boundaryIndex++;
    const boundary = boundaries[boundaryIndex];
    if (boundary === undefined && !protectedBranches.has(start)) continue;
    // The legacy opener must not be manufactured either. Scan its shape only
    // to locate the end, leaving wholly authored legacy syntax to validation.
    const reference = value[start] === "#" ? "^" + value.slice(start + 1, boundary) : value.slice(start, boundary);
    const live = value[start] === "?";
    let complete: { end: number } | undefined;
    if (!protectedBranches.has(start)) {
      if (live) {
        try { complete = probe(start, boundary ?? value.length); }
        catch { /* The opener does not own a complete operand before the hole. */ }
      } else complete = scan_part_reference(reference, 0);
    }
    if (complete !== undefined && !protectedBranches.has(start)) {
      referenceEnd = start + complete.end;
      continue;
    }
    const authoredStart = authoredStarts.get(start);
    if (live && !protectedBranches.has(start) && authoredStart !== undefined) {
      try {
        probeAuthored(authoredStart, authored.length, (role, branch) => {
          if (role !== "open" || branch === 0) return;
          const composed = composedStarts.get(authoredStart + branch);
          if (composed !== undefined) protectedBranches.add(composed);
        });
      } catch { /* Reached alternatives still belong to the interrupted choice. */ }
    }
    if (!live && boundary !== start + 1 && scan_part_reference(reference, 0, true) === undefined) continue;
    output += raw.slice(copied, rawStart) + "\\u00" + value.charCodeAt(start).toString(16);
    copied = rawStart + 1;
    escaped.push(rawStart);
    onProtected?.(rawStart);
  }
  if (content) {
    let count = 0;
    for (const [index, at] of slotStarts.entries()) {
      while (count < escaped.length && escaped[count]! < at) count++;
      slotStarts[index] = at + count * 5;
    }
  }
  return output + raw.slice(copied);
}
