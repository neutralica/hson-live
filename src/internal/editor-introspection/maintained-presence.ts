import type { OrderedProjectedPath } from "../../core/ordered-projected-value-mutation.js";
import type { AuthoredQueryOperand } from "../authored-queries.js";
import type { ExecutableDataType } from "../executable-signature.js";
import { is_executable_data } from "../executable-signature.js";
import type { MaintainedChoice } from "../maintained-choice.js";
import type { AuthoredReference } from "../maintained-reference.js";
import type { PartSourceBatch, PartSourceFacts, PartSourceLocation } from "../hson-schema/part-source.js";
import { event_field_presence } from "./event-presence.js";
import { maintained_library, type MaintainedSourceUse } from "./maintained-source.js";
import { action_destination } from "./project-evidence.js";
import {
  BOUNDED, PRESENT, UNKNOWN, can_be_absent, literal_presence, merge_presence, presence_origin, presence_via, type Presence,
} from "./presence.js";

export type MaintainedPresenceWork = {reads: number; evaluations: number; reuses: number; limits: number};
export type ReadMaintainedPresence = (reference: AuthoredReference, suffix: OrderedProjectedPath) => Presence;

/** Absence selects the next arm. Analyze the selected value's suffix only
 * after making that choice. Invalid or opaque earlier arms cannot prove OR. */
export function choice_presence(choice: MaintainedChoice, suffix: OrderedProjectedPath, read: ReadMaintainedPresence,
  where: PartSourceLocation): Presence {
  const branches: Presence[] = [];
  let skipped: Presence | undefined;
  for (const arm of [choice, ...choice.alternatives ?? []]) {
    const literal = "value" in arm;
    const root = literal ? PRESENT : read(arm, []);
    if (root.state === "unknown" || root.state === "invalid") return root;
    if (root.state !== "absent") {
      if (literal) branches.push(literal_presence(arm.value, suffix, where));
      else if (suffix.length === 0) branches.push({...root, state: "present", origins: undefined});
      else {
        const selected = read(arm, suffix);
        if (selected.state !== "possible" || root.state !== "possible") branches.push(selected);
        else {
          const origins = selected.origins?.filter(origin => !root.origins?.some(seed =>
            seed.kind === origin.kind && seed.step === origin.step && seed.message === origin.message
            && seed.location === origin.location));
          branches.push({...selected, origins, state: origins?.length === 0 ? "present" : "possible"});
        }
      }
    }
    if (root.state === "present") {
      const result = merge_presence(branches);
      if (skipped === undefined || result.state !== "present") return result;
      return {...presence_via(result, where, "This OR arm supplies a replacement on absence."),
        fallback: true, origins: skipped.origins};
    }
    skipped = skipped === undefined ? root : merge_presence([skipped, root]);
  }
  return merge_presence([...branches, {...skipped!, state: "absent"}]);
}

function declared_result_presence(type: ExecutableDataType, path: OrderedProjectedPath, where: PartSourceLocation): Presence {
  if (path.length === 0) return PRESENT;
  if (path.length > 64) return BOUNDED;
  if (typeof type === "string" || "exact" in type) return UNKNOWN;
  if ("union" in type) return merge_presence(type.union.map(item => declared_result_presence(item, path, where)));
  const [key, ...tail] = path;
  const member = "object" in type ? type.object.find(member => member.name === key)
    : "tuple" in type && typeof key === "number" ? type.tuple[key] : undefined;
  const child = "array" in type && typeof key === "number" ? type.array : member?.type;
  if (child === undefined) return UNKNOWN;
  const proof = declared_result_presence(child, tail, where);
  const shifted = proof.origins === undefined ? proof : {...proof, origins: proof.origins.map(origin => ({
    ...origin, step: origin.step === undefined ? undefined : origin.step + 1,
  }))};
  return "array" in type || member?.optional ? merge_presence([shifted,
    presence_origin("absent", where, "The declared executable result can omit this member.", "member", 0)]) : shifted;
}

export function maintained_presence_reader(facts: PartSourceFacts, work: MaintainedPresenceWork) {
  const byBatch = new WeakMap<PartSourceBatch, {
    cache: Map<string, Presence>;
    active: Set<string>;
    fields: Map<string, MaintainedSourceUse | undefined>;
    queries: Map<string, NonNullable<PartSourceBatch["libraries"][number]["initialQueries"]>[number]>;
  }>();
  const MAX_EDGES = 32;
  const MAX_CACHE = 4096;
  const addressKey = (library: string, member: string | undefined) => JSON.stringify([library, member]);
  function index(batch: PartSourceBatch) {
    const previous = byBatch.get(batch);
    if (previous !== undefined) return previous;
    const fields = new Map<string, MaintainedSourceUse | undefined>();
    for (const use of batch.maintainedUses) {
      if (use.destination === undefined || use.reference !== use.choice) continue;
      const key = addressKey(use.destination.library, use.destination.member);
      fields.set(key, fields.has(key) ? undefined : use);
    }
    const queries = new Map<string, NonNullable<PartSourceBatch["libraries"][number]["initialQueries"]>[number]>();
    for (const library of batch.libraries) if (library.name !== undefined) for (const query of library.initialQueries ?? []) {
      queries.set(addressKey(library.name, query.name.slice(library.name.length + 1)), query);
    }
    const snapshot = {cache: new Map<string, Presence>(), active: new Set<string>(), fields, queries};
    byBatch.set(batch, snapshot);
    return snapshot;
  }

  function reader(batch: PartSourceBatch | undefined, reference: AuthoredReference, suffix: OrderedProjectedPath = []): Presence {
    work.reads++;
    if (batch === undefined || !batch.eligible || batch.inventoryCompleteness !== "complete"
      || batch.receivingInventory !== "candidate-only") return UNKNOWN;
    const state = index(batch);
    const path = suffix.length === 0 ? reference.path : [...reference.path, ...suffix];
    const key = JSON.stringify([reference.library, reference.member, path]);
    if (state.active.size >= MAX_EDGES || state.active.has(key) || path.length > 64) {
      work.limits++;
      return BOUNDED;
    }
    // Cache by remaining depth as well as address. A shallow cache entry must
    // never bypass a deep request's limit, or vice versa.
    const cacheKey = state.active.size + ":" + key;
    const cached = state.cache.get(cacheKey);
    if (cached !== undefined) {
      work.reuses++;
      return cached;
    }
    state.active.add(key);
    work.evaluations++;
    let proof: Presence;
    try { proof = evaluate(batch, reference, path); }
    finally { state.active.delete(key); }
    if (!proof.bounded && state.cache.size < MAX_CACHE) state.cache.set(cacheKey, proof);
    return proof;
  };

  function evaluate(batch: PartSourceBatch, reference: AuthoredReference, path: OrderedProjectedPath): Presence {
    const read = (next: AuthoredReference, suffix: OrderedProjectedPath) => reader(batch, next, suffix);
    const library = maintained_library(batch, reference.library);
    if (library === undefined) return UNKNOWN;
    if (reference.member === undefined) {
      if (library.family !== "data") return UNKNOWN;
      const [first, ...tail] = path;
      const target = typeof first === "string" ? index(batch).fields.get(addressKey(reference.library, first)) : undefined;
      if (target?.choice !== undefined) return presence_via(choice_presence(target.choice, tail, read, target.library),
        target.segments[0] ?? target.library, "Forwarded by a receiving Data field.");
      return UNKNOWN;
    }

    const entry = library.documentEvents?.get(reference.member);
    if (entry !== undefined && library.certainty === "certain" && entry.source.event.kind === "informational") {
      const proof = event_field_presence(entry.source, path, entry.attachment);
      if (proof.state === "invalid" || proof.state === "unknown") return proof;
      return presence_via(merge_presence([proof,
        presence_origin("absent", entry.attachment, "This Event attachment may have published no packet yet.", "sample")]),
      entry.attachment, "Document Event attachment.");
    }

    const query = index(batch).queries.get(addressKey(reference.library, reference.member));
    const where = library.querySources?.get(reference.member);
    if (query === undefined || where === undefined || !("declaration" in query)) return UNKNOWN;
    const {result, locals} = query.declaration;
    if (result.kind === "pick") return UNKNOWN;
    if (result.kind === "executable") {
      const app = result.application;
      const owner = batch.actionOwner;
      const action = owner === undefined ? undefined : action_destination(facts, new Set([owner]), "local:" + app.key);
      if (action?.signature === undefined) return UNKNOWN;
      const output = declared_result_presence(action.signature.result, path, action.location);
      if (app.fallbackReference !== undefined) return UNKNOWN;
      const initial = app.fallback === undefined
        ? presence_origin("absent", where, "The executable Query may be pending before it supplies a result.", "sample")
        : is_executable_data(action.signature.result, app.fallback) ? literal_presence(app.fallback, path, where) : UNKNOWN;
      return presence_via(merge_presence([initial, output]), action.location, "Explicit executable result contract.");
    }

    const values = new Map<string, (path: OrderedProjectedPath) => Presence>();
    const operand = (input: AuthoredQueryOperand, suffix: OrderedProjectedPath): Presence => input.kind === "source"
      ? choice_presence(input.reference, suffix, read, where)
      : values.get(input.name)?.([...input.path, ...suffix]) ?? UNKNOWN;
    const gates: Presence[] = [];
    if (locals.length > 32) {
      work.limits++;
      return BOUNDED;
    }
    for (const local of locals) {
      // The admitted lexical graph refers only to earlier declarations.
      const memo = new Map<string, Presence>();
      const project = (path: OrderedProjectedPath) => {
        const key = JSON.stringify(path);
        const old = memo.get(key);
        if (old !== undefined) return old;
        const value = operand(local.operand, path);
        memo.set(key, value);
        return value;
      };
      const supplying = project([]);
      if (supplying.state === "unknown" || supplying.state === "invalid") return supplying;
      if (supplying.state === "absent") return presence_via(supplying, where, "This Query requires an unavailable input.");
      if (can_be_absent(supplying)) gates.push({...supplying, state: "absent"});
      values.set(local.name, project);
    }
    const resultProof = operand(result.operand, path);
    return presence_via(merge_presence([resultProof, ...gates]), where, "Forwarded through this Query result.");
  }

  return reader;
}
