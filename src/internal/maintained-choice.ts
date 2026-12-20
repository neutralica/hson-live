import { tokenize_maintained_choice, type AuthoredFallbackReference } from "../api/transform/parsers/tokenize-hson.js";
import { emit_ordered_json } from "../core/exact-data-codec.js";
import type { OrderedProjectedValue } from "../core/ordered-projected-value.js";
import { lower_executable_value } from "./executable-application.js";
import { scan_maintained_reference, scan_maintained_reference_head, type AuthoredReference } from "./maintained-reference.js";

type MaintainedAlternative = AuthoredReference | Readonly<{value: OrderedProjectedValue}>;

export type MaintainedChoice = AuthoredReference & Readonly<{ alternatives?: readonly MaintainedAlternative[] }>;

export function read_maintained_choice(source: string, start: number, readTokens?: (start: number) => AuthoredFallbackReference): MaintainedChoice | undefined {
  const direct = scan_maintained_reference(source, start);
  if (direct !== undefined || scan_maintained_reference_head(source, start) === undefined) return direct;
  return lower_maintained_choice(readTokens === undefined ? tokenize_maintained_choice(source, start) : readTokens(start));
}

export function lower_maintained_choice({alternative, ...reference}: AuthoredFallbackReference): MaintainedChoice {
  if (alternative === undefined) return reference;
  const alternatives: MaintainedAlternative[] = [];
  let next: AuthoredFallbackReference["alternative"] = alternative;
  while (next !== undefined) {
    if ("tokens" in next) {
      alternatives.push({value: lower_executable_value(next).shape});
      break;
    }
    const {alternative: continuation, ...source}: AuthoredFallbackReference = next;
    alternatives.push(source);
    next = continuation;
  }
  return {...reference, alternatives};
}

export function choose_maintained_value(reference: MaintainedChoice,
  read: (reference: AuthoredReference) => OrderedProjectedValue | undefined): OrderedProjectedValue | undefined {
  let value = read(reference);
  for (const alternative of reference.alternatives ?? []) {
    if (value !== undefined) break;
    value = "value" in alternative ? alternative.value : read(alternative);
  }
  return value;
}

/** Ignore source spelling while preserving choice order and exact literal Data. */
export function maintained_choice_address({library, member, path, alternatives}: MaintainedChoice): readonly unknown[] {
  return [library, member, path, ...(alternatives === undefined ? [] : [alternatives.map(alternative =>
    "value" in alternative ? {value: emit_ordered_json(alternative.value)} : maintained_choice_address(alternative))])];
}

export function whole_maintained_choice(value: unknown, authoredBare: boolean): MaintainedChoice | undefined {
  if (!authoredBare || typeof value !== "string" || !value.startsWith("?{")) return undefined;
  const reference = read_maintained_choice(value, 0);
  return reference?.end === value.length ? reference : undefined;
}
