import type { Primitive } from "../core/types.js";
import type { AuthoredReference } from "./maintained-reference.js";
import { part_scoped_text_references, part_placeholder_matches, type PartReference, type PartScalarQualifier } from "./part-placeholder.js";

type PartScalarOperand<InterpolationReference = PartReference> =
  | Readonly<{ kind: "literal"; value: string | number }>
  | Readonly<{ kind: "reference"; reference: PartReference }>
  | Readonly<{ kind: "interpolation"; text: string; references: readonly InterpolationReference[] }>;

/** Classify authored text only. A resolved value never re-enters this grammar. */
export function part_scalar_operand(kind: PartScalarQualifier, text: unknown, literalSigils?: ReadonlySet<number>, quoted = false): PartScalarOperand {
  if (typeof text !== "string") throw new TypeError(`Part :${kind} requires a quoted literal or a Part reference.`);
  let issue: string | undefined;
  const references = part_placeholder_matches(text, message => { issue = message; }, literalSigils);
  if (references === undefined) throw new TypeError(issue);
  const first = references[0];
  if (references.length === 1 && first?.start === 0 && first.end === text.length && !(kind === "str" && quoted)) return { kind: "reference", reference: first };
  if (kind === "str") return references.length === 0 ? { kind: "literal", value: text } : { kind: "interpolation", text, references };
  if (references.length !== 0) throw new TypeError("Part :num requires a whole reference; numeric interpolation is unsupported.");
  // The end assertion rejects trailing newlines as well as every other non-number character.
  const number = /^-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?(?![\s\S])/.test(text) ? Number(text) : NaN;
  if (!Number.isFinite(number)) throw new TypeError("Part :num requires a quoted finite JSON number or a whole numeric reference.");
  return { kind: "literal", value: number };
}

/** A quoted string argument can render both maintained and ordinary Part references. */
export function part_scalar_argument_operand(kind: PartScalarQualifier, text: unknown,
  literalSigils?: ReadonlySet<number>, quoted = false): PartScalarOperand<PartReference | AuthoredReference> {
  if (kind === "str" && quoted && typeof text === "string" && text.includes("?{")) {
    const references = part_scoped_text_references(text, literalSigils);
    if (references.some(reference => "library" in reference)) return { kind: "interpolation", text, references };
  }
  return part_scalar_operand(kind, text, literalSigils, quoted);
}

export function is_part_scalar_value(kind: PartScalarQualifier, value: unknown): value is string | number {
  return kind === "str" ? typeof value === "string" : typeof value === "number" && Number.isFinite(value);
}

/** Data paths and iteration ordinals require a runtime check. */
export function part_scalar_source_possible(kind: PartScalarQualifier, source: "scalar" | "data" | "doc" | PartScalarQualifier): boolean {
  return source === "scalar" || source === "data" || source === kind;
}

export function part_scalar_text(value: Primitive): string {
  return Object.is(value, -0) ? "-0" : String(value);
}

export function interpolate_part_string<T extends { start: number; end: number }>(text: string, references: readonly T[],
  read: (reference: T) => Primitive | undefined, bound: (length: number) => void): string | undefined {
  let at = 0, result = "", missing = false;
  for (const reference of references) {
    const value = read(reference);
    if (value === undefined) missing = true;
    const replacement = value === undefined ? "" : part_scalar_text(value);
    bound(result.length + reference.start - at + replacement.length);
    result += text.slice(at, reference.start) + replacement;
    at = reference.end;
  }
  bound(result.length + text.length - at);
  return missing ? undefined : result + text.slice(at);
}
