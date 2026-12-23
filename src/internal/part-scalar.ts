import { read_bare_hson_scalar } from "../core/hson-number.js";
import { is_css_custom_property } from "../core/css-custom-property.js";
import { is_ordered_projected_object } from "../core/ordered-projected-value.js";
import type { Primitive } from "../core/types.js";
import type { MaintainedChoice } from "./maintained-choice.js";
import { part_scoped_text_references, part_placeholder_matches, whole_part_reference, type PartReference, type PartScalarQualifier, type PartArgumentKind, type PartDataQualifier } from "./part-placeholder.js";

type PartScalarOperand<InterpolationReference = PartReference> =
  | Readonly<{ kind: "literal"; value: string | number | boolean }>
  | Readonly<{ kind: "reference"; reference: PartReference }>
  | Readonly<{ kind: "interpolation"; text: string; references: readonly InterpolationReference[] }>;

/** Classify authored text only. A resolved value never re-enters this grammar. */
export function part_scalar_operand(kind: PartScalarQualifier, text: unknown, literalSigils?: ReadonlySet<number>, quoted = false): PartScalarOperand {
  if (typeof text !== "string") throw new TypeError(`Part :${kind} requires a literal or a Part reference.`);
  if (kind !== "str" && quoted) {
    throw new TypeError(`Part :${kind} requires a bare ${kind === "num" ? "finite number" : "Boolean"} or a whole typed reference.`);
  }
  const whole = !quoted && !literalSigils?.has(0) ? whole_part_reference(text) : undefined;
  if (whole !== undefined) return { kind: "reference", reference: whole };
  let issue: string | undefined;
  const references = part_placeholder_matches(text, message => { issue = message; }, literalSigils);
  if (references === undefined) throw new TypeError(issue);
  const first = references[0];
  if (!quoted && references.length === 1 && first?.start === 0 && first.end === text.length) {
    return { kind: "reference", reference: first };
  }
  if (kind === "str") {
    if (!quoted) throw new TypeError("Part :str requires a quoted string or a whole reference.");
    return references.length === 0 ? { kind: "literal", value: text } : { kind: "interpolation", text, references };
  }
  const value = references.length === 0 ? read_bare_hson_scalar(text) : undefined;
  if (kind === "num" && typeof value === "number" || kind === "bool" && typeof value === "boolean") {
    return { kind: "literal", value };
  }
  throw new TypeError(`Part :${kind} requires a bare ${kind === "num" ? "finite number" : "Boolean"} or a whole typed reference.`);
}

/** A quoted string argument can render both maintained and ordinary Part references. */
export function part_scalar_argument_operand(kind: PartScalarQualifier, text: unknown,
  literalSigils?: ReadonlySet<number>, quoted = false): PartScalarOperand<PartReference | MaintainedChoice> {
  if (kind === "str" && quoted && typeof text === "string" && text.includes("?{")) {
    const references = part_scoped_text_references(text, literalSigils);
    if (references.some(reference => "library" in reference)) return { kind: "interpolation", text, references };
  }
  return part_scalar_operand(kind, text, literalSigils, quoted);
}

export function is_part_scalar_value(kind: PartScalarQualifier, value: unknown): value is string | number | boolean {
  return kind === "str" ? typeof value === "string" : kind === "bool" ? typeof value === "boolean" : typeof value === "number" && Number.isFinite(value);
}

/** Data paths and iteration ordinals require a runtime check. */
export function part_scalar_source_possible(kind: PartScalarQualifier, source: PartArgumentKind): boolean {
  return source === "scalar" || source === "data" || source === kind;
}

export function part_scalar_text(value: Primitive): string {
  return Object.is(value, -0) ? "-0" : String(value);
}

/** A whole bare operand supplies attribute intent. Quoted operands supply text. */
export function maintained_attribute_text(name: string, value: Primitive | undefined): string | undefined {
  if (value === undefined || value === null) return undefined;
  if (is_css_custom_property(name)) return part_scalar_text(value);
  if (value === false) return undefined;
  return value === true ? name : part_scalar_text(value);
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

export function part_data_shape_matches(kind: PartDataQualifier, value: unknown): boolean {
  return kind === "data" || (kind === "arr" ? Array.isArray(value) : is_ordered_projected_object(value));
}
