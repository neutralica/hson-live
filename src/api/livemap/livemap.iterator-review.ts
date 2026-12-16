import type { DocumentComposition } from "./livemap.document.composition.js";
import type { IteratorExecution } from "./livemap.document.iterator.js";
import { encode_event_argument_plan, event_plan_discloses_operands } from "../../internal/event-argument-plan.js";
import { validate_document_path } from "./livemap.document.path.js";

type RegistrationRole = "slot" | "item";
type Binding = Readonly<{ path: readonly number[]; attachment: string; role: RegistrationRole }>;

export type IteratorRegistrationReview = Readonly<{
  document: string;
  source: string;
  bindings: readonly Binding[];
  role: RegistrationRole | "mixed";
}>;

function fields(input: unknown, names: readonly string[]): Record<string, unknown> {
  if (typeof input !== "object" || input === null || Array.isArray(input)
    || Reflect.ownKeys(input).length !== names.length || names.some(name => !Object.hasOwn(input, name))) {
    throw new TypeError("Invalid reviewed iterator registration fields.");
  }
  return input as Record<string, unknown>;
}

const siteKey = (path: readonly number[], attachment: string) => JSON.stringify([path, attachment]);

/** Server-only review evidence, decoded from the hash-qualified application release. */
export function read_iterator_registration_review(document: string, input: unknown): IteratorRegistrationReview {
  const { source, bindings } = fields(input, ["source", "bindings"]);
  if (typeof source !== "string" || !source || source.length > 2048
    || !Array.isArray(bindings) || bindings.length === 0 || bindings.length > 64) {
    throw new TypeError("Reviewed iterator registration requires a source and bindings.");
  }
  const owned: readonly Binding[] = Object.freeze(bindings.map((entry: unknown): Binding => {
    const { path, attachment, role } = fields(entry, ["path", "attachment", "role"]);
    if (typeof attachment !== "string" || !/^[a-zA-Z_$][a-zA-Z0-9_$-]{0,127}$/u.test(attachment)
      || role !== "slot" && role !== "item") throw new TypeError("Invalid reviewed iterator binding.");
    return Object.freeze({ path: validate_document_path(path), attachment, role });
  }));
  const initialRole = owned[0]!.role;
  const role = owned.every(binding => binding.role === initialRole) ? initialRole : "mixed";
  if (new Set(owned.map(binding => siteKey(binding.path, binding.attachment))).size !== owned.length) {
    throw new TypeError("A reviewed iterator requires distinct attachment sites.");
  }
  return Object.freeze({ document, source, bindings: owned, role });
}

export function qualify_iterator_registration_review(
  review: IteratorRegistrationReview, execution: IteratorExecution, composition: DocumentComposition, width: number,
): ReadonlySet<number> {
  if (execution.site.library !== review.source || execution.keys.length !== width || width === 0
    || composition.regions.length !== 1 || composition.omittedSelection || composition.textRecipes.length
    || composition.styles.length || composition.selections.length !== 1
    || composition.interactions.length !== width * review.bindings.length) {
    throw new Error("Reviewed iterator is outside its fixed presentation and registration shape.");
  }
  const approved = new Map(review.bindings.map(binding => [siteKey(binding.path, binding.attachment), binding.role]));
  const seen = new Set<string>();
  const slots = new Set<number>();
  for (const [index, event] of composition.interactions.entries()) {
    const [root, body, row, ...subject] = event.path;
    const key = siteKey(subject, event.attachment);
    const rowSite = JSON.stringify([row, key]);
    const role = approved.get(key);
    if (event.kind !== "locus" || event.listener.target !== "element" || event.outcomes.length
      || root !== 0 || body !== 0 || row === undefined || row < execution.site.prefix || row >= execution.site.prefix + width
      || role === undefined || seen.has(rowSite)) throw new Error("Unqualified reviewed iterator Event attachment.");
    if (role === "item" && event.data === undefined
      && (event.eventArgs === undefined || !event_plan_discloses_operands(encode_event_argument_plan(event.eventArgs)))) {
      throw new Error("A reviewed source-item Event requires explicit invocation arguments.");
    }
    seen.add(rowSite);
    if (review.role === "mixed" && role === "slot") slots.add(index);
  }
  return slots;
}

export function iterator_event_documents(documents: ReadonlySet<string>, sources: ReadonlyMap<string, string> | undefined,
  includes: (name: string) => boolean): ReadonlySet<string> {
  if (!sources?.size) return documents;
  return new Set([...documents].filter(document => {
    const source = sources.get(document);
    return source === undefined || includes(source);
  }));
}
