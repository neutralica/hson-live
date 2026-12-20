import { tokenize_maintained_choice } from "../api/transform/parsers/tokenize-hson.js";
import { scan_maintained_reference } from "./maintained-reference.js";
import { scan_part_reference } from "./part-placeholder.js";

/** Escaped sigils in :str operands are literal text. Keep source evidence
 * outside the graph so the decoded attribute remains an ordinary string. */
const literals = new WeakMap<object, ReadonlyMap<string, ReadonlySet<number>>>();
const bareOperands = new WeakMap<object, ReadonlySet<string>>();

export function record_part_bare_operands(attrs: object, operands: ReadonlySet<string>): void {
  if (operands.size !== 0) bareOperands.set(attrs, operands);
}

export function part_bare_operand(attrs: object | undefined, name: string): boolean {
  return attrs !== undefined && bareOperands.get(attrs)?.has(name) === true;
}

export function part_literal_sigils(attrs: object | undefined, name: string): ReadonlySet<number> | undefined {
  return attrs === undefined ? undefined : literals.get(attrs)?.get(name);
}

export function record_part_literal_sigils(attrs: object, name: string, offsets: ReadonlySet<number>): void {
  const fields = new Map(literals.get(attrs));
  fields.set(name, offsets);
  literals.set(attrs, fields);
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
export function escape_cross_slot_part_references(raw: string, slotStarts: readonly number[]): string {
  const value: string = JSON.parse('"' + raw + '"');
  const boundaries: number[] = [];
  const bareSigils = new Map<number, number>();
  let slot = 0;
  for (let at = 0, decoded = 0; at < raw.length; decoded++) {
    while (slotStarts[slot] === at) {
      boundaries.push(decoded);
      slot++;
    }
    const char = raw[at];
    if (char === "%" || char === "^" || char === "#" || char === "?") bareSigils.set(decoded, at);
    at += char === "\\" ? raw[at + 1] === "u" ? 6 : 2 : 1;
  }

  let boundaryIndex = 0, copied = 0, output = "", referenceEnd = 0;
  for (const [start, rawStart] of bareSigils) {
    if (start < referenceEnd || value[start + 1] !== "{") continue;
    while (boundaries[boundaryIndex] !== undefined && boundaries[boundaryIndex]! <= start) boundaryIndex++;
    const boundary = boundaries[boundaryIndex];
    if (boundary === undefined) break;
    // The legacy opener must not be manufactured either. Scan its shape only
    // to locate the end, leaving wholly authored legacy syntax to validation.
    const reference = value[start] === "#" ? "^" + value.slice(start + 1, boundary) : value.slice(start, boundary);
    const live = value[start] === "?";
    const complete = live ? complete_maintained_operand(reference, 0) : scan_part_reference(reference, 0);
    if (complete !== undefined) {
      referenceEnd = start + complete.end;
      continue;
    }
    if (!live && boundary !== start + 1 && scan_part_reference(reference, 0, true) === undefined) continue;
    output += raw.slice(copied, rawStart) + "\\u00" + value.charCodeAt(start).toString(16);
    copied = rawStart + 1;
  }
  return output + raw.slice(copied);
}

/** A host slot cannot complete a maintained reference opened in its preceding literal. */
export function escape_open_part_reference(raw: string): string {
  if (!/[%^#?]/.test(raw)) return raw;
  const decoded: string = JSON.parse('"' + raw.replace(/\n/g, "\\n").replace(/\t/g, "\\t") + '"');
  let copied = 0, output = "", referenceEnd = 0;
  for (let at = 0, offset = 0; at < raw.length; offset += 1) {
    const sigil = raw[at]!;
    if (/[%^#?]/.test(sigil) && offset >= referenceEnd
      && (decoded[offset + 1] === "{" || offset + 1 === decoded.length)) {
      const reference = sigil === "?" ? complete_maintained_operand(decoded, offset)
        : sigil === "#" ? scan_part_reference(decoded.slice(0, offset) + "^" + decoded.slice(offset + 1), offset)
        : scan_part_reference(decoded, offset);
      if (reference !== undefined) referenceEnd = reference.end;
      else {
        output += raw.slice(copied, at) + "\\u" + sigil.charCodeAt(0).toString(16).padStart(4, "0");
        copied = at + 1;
      }
    }
    at += raw[at] === "\\" ? raw[at + 1] === "u" ? 6 : 2 : 1;
  }
  return output + raw.slice(copied);
}

/** The caller supplies just one literal fragment. A fallback cannot read into
 * a host interval or borrow a delimiter from the next fragment. */
function complete_maintained_operand(fragment: string, at: number) {
  const simple = scan_maintained_reference(fragment, at);
  if (simple !== undefined) return simple;
  if (!fragment.startsWith("?{", at)) return undefined;
  try { return tokenize_maintained_choice(fragment, at); }
  catch { return undefined; }
}
