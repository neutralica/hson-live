import { establish_authored_queries, query_sources, type AuthoredQueryMember } from "../../api/livemap/livemap.queries.js";
import { classify_event_packet_path } from "../event-packet-path.js";
import type { OrderedProjectedValue } from "../../core/ordered-projected-value.js";
import type { OrderedProjectedPath } from "../../core/ordered-projected-value-mutation.js";
import { is_declarative_data_value, type DeclarativeDataQualifier } from "../declarative-data-qualifier.js";
import type { AuthoredQueryOperand } from "../authored-queries.js";
import type { ExecutableDataType } from "../executable-signature.js";
import { is_executable_data } from "../executable-signature.js";
import type { MaintainedChoice } from "../maintained-choice.js";
import type { AuthoredReference } from "../maintained-reference.js";
import type { PartSourceBatch, PartSourceFacts, PartSourceLocation } from "../hson-schema/part-source.js";
import { event_presence } from "./event-presence.js";
import { maintained_library, type MaintainedSourceUse } from "./maintained-source.js";
import { action_destination } from "./project-evidence.js";
import {
  BOUNDED, INVALID, PRESENT, UNKNOWN, can_be_absent, literal_presence, merge_presence, presence_after_prefix, presence_in_member, presence_origin, presence_via, present_kind, qualify_presence, type Presence,
} from "./presence.js";

export type MaintainedPresenceWork = {reads: number; evaluations: number; reuses: number; limits: number; queryNodes: number};
export type ReadMaintainedPresence = (reference: AuthoredReference, suffix: OrderedProjectedPath) => Presence;

/** Absence selects the next arm. Analyze the selected value's suffix only
 * after making that choice. Invalid or opaque earlier arms cannot prove OR. */
export function choice_presence(choice: MaintainedChoice, suffix: OrderedProjectedPath, read: ReadMaintainedPresence,
  where: PartSourceLocation, policy: Readonly<{relative?: boolean; qualifies?: (value: OrderedProjectedValue) => boolean;
    qualifyAddress?: (reference: AuthoredReference) => Presence | undefined}> = {}): Presence {
  const {relative, qualifies, qualifyAddress} = policy;
  const arms = [choice, ...choice.alternatives ?? []];
  for (const arm of arms) {
    if ("value" in arm) continue;
    const rejection = qualifyAddress?.(arm);
    if (rejection !== undefined) return rejection;
  }
  const branches: Presence[] = [];
  let skipped: Presence | undefined;
  for (const arm of arms) {
    const literal = "value" in arm;
    const root = literal ? qualifies?.(arm.value) === false ? INVALID : literal_presence(arm.value, [], where) : read(arm, []);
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
            && seed.location.file === origin.location.file && seed.location.start === origin.location.start
            && seed.location.end === origin.location.end));
          branches.push({...selected, origins, state: origins?.length === 0 ? "present" : "possible"});
        }
      }
    }
    if (!literal && (relative || arm !== choice) && branches.length !== 0 && root.state !== "absent") {
      // The alternative's selector coordinates do not belong to the primary arm.
      const last = branches.length - 1;
      branches[last] = presence_after_prefix(branches[last]!, arm.path.length);
    }
    if (root.state === "present") {
      const result = merge_presence(branches);
      if (skipped === undefined || result.state !== "present") return result;
      return {...presence_via(result, where, "This OR arm supplies a replacement on absence."),
        fallback: true, origins: skipped.origins};
    }
    const omitted = {...(literal || arm === choice && !relative ? root : presence_after_prefix(root, arm.path.length)), state: "absent" as const};
    skipped = skipped === undefined ? omitted : merge_presence([skipped, omitted]);
  }
  return merge_presence([...branches, {...skipped!, state: "absent"}]);
}

export function declared_result_presence(type: ExecutableDataType, path: OrderedProjectedPath, where: PartSourceLocation,
  budget = {remaining: 256}): Presence {
  if (--budget.remaining < 0 || path.length > 64) return BOUNDED;
  if (typeof type !== "string" && "union" in type) {
    return merge_presence(type.union.map(item => declared_result_presence(item, path, where, budget)));
  }
  if (path.length === 0) return typeof type === "string" ? type === "data" ? PRESENT : present_kind(type)
    : "exact" in type ? literal_presence(type.exact, [], where) : present_kind("object" in type ? "obj" : "arr");
  if (typeof type === "string" || "exact" in type || "union" in type) return UNKNOWN;
  const [key, ...tail] = path;
  const member = "object" in type ? type.object.find(member => member.name === key)
    : "tuple" in type && typeof key === "number" ? type.tuple[key] : undefined;
  const child = "array" in type && typeof key === "number" ? type.array : member?.type;
  if (child === undefined) return UNKNOWN;
  const proof = declared_result_presence(child, tail, where, budget);
  const shifted = proof.origins === undefined ? proof : {...proof, origins: proof.origins.map(origin => ({
    ...origin, step: origin.step === undefined ? undefined : origin.step + 1,
  }))};
  return "array" in type || member?.optional ? merge_presence([shifted,
    presence_origin("absent", where, "The declared executable result can omit this member.", "member", 0)]) : shifted;
}

export function maintained_address_known(batch: PartSourceBatch | undefined, reference: AuthoredReference): boolean {
  if (batch?.inventoryCompleteness !== "complete" || batch.receivingInventory !== "candidate-only") return false;
  const library = maintained_library(batch, reference.library);
  if (reference.member === undefined) return library?.family === "data";
  if (library?.querySources?.has(reference.member) === true) return true;
  const event = library?.documentEvents?.get(reference.member)?.source.event;
  if (event?.kind !== "informational") return false;
  const proof = classify_event_packet_path(event.args, reference.path);
  return proof.kind === "declared" || proof.kind === "open";
}

/** Direct informational Event destinations are occurrence fields. Their
 * establishment permits omission. The receiving Data OR form accepts only
 * ordinary Data and Query addresses, even if an Event has a readable packet. */
export function receiving_data_choice(batch: PartSourceBatch | undefined, choice: MaintainedChoice): "occurrence" | "invalid" | "ordinary" {
  const isEvent = (read: AuthoredReference) => read.member !== undefined
    && maintained_library(batch, read.library)?.documentEvents?.get(read.member)?.source.event.kind === "informational";
  if (choice.alternatives !== undefined && (isEvent(choice) || choice.alternatives.some(arm => !("value" in arm) && isEvent(arm)))) return "invalid";
  return isEvent(choice) ? "occurrence" : "ordinary";
}

export function maintained_presence_reader(facts: PartSourceFacts, work: MaintainedPresenceWork) {
  type QueryProof = Readonly<{rejection?: Presence; depth: number}>;
  const byBatch = new WeakMap<PartSourceBatch, {
    cache: Map<string, Readonly<{proof: Presence; depth: number}>>;
    active: Set<string>;
    stack: {depth: number}[];
    fields: Map<string, MaintainedSourceUse | undefined>;
    queries: Map<string, AuthoredQueryMember>;
    queryProof: Map<string, QueryProof>;
    boundedQueryRoots: Set<string>;
  }>();
  const packets = new WeakMap<object, ReturnType<typeof event_presence>>();
  const MAX_EDGES = 32;
  const MAX_QUERY_DEPTH = 256;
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
    const queries = new Map<string, AuthoredQueryMember>();
    for (const library of batch.libraries) for (const query of library.initialQueries ?? []) queries.set(query.name, query);
    const snapshot = {cache: new Map<string, Readonly<{proof: Presence; depth: number}>>(), active: new Set<string>(),
      stack: [] as {depth: number}[], fields, queries, queryProof: new Map<string, QueryProof>(), boundedQueryRoots: new Set<string>()};
    byBatch.set(batch, snapshot);
    return snapshot;
  }

  /** Query admission qualifies every configured source edge, including an
   * OR arm which cannot be selected at the current occurrence. The production
   * planner supplies those edges. This walk reads no Query or Action values. */
  function qualify(batch: PartSourceBatch | undefined, reference: AuthoredReference): Presence | undefined {
    if (batch === undefined || !maintained_address_known(batch, reference)) return UNKNOWN;
    if (reference.member === undefined) return;
    const state = index(batch);
    const name = reference.library + "/" + reference.member;
    if (!state.queries.has(name)) return;
    if (state.boundedQueryRoots.has(name)) return BOUNDED;
    const active = new Set<string>();
    function walk(name: string): QueryProof {
      const query = state.queries.get(name);
      // Event sources are qualified by their address and do not occupy a Query slot.
      if (query === undefined) return {depth: 0};
      if (state.boundedQueryRoots.has(name)) return {rejection: BOUNDED, depth: 0};
      const cached = state.queryProof.get(name);
      if (active.has(name) || active.size + (cached?.depth ?? 1) > MAX_QUERY_DEPTH) {
        work.limits++;
        return {rejection: BOUNDED, depth: 0};
      }
      if (cached !== undefined) return cached;
      active.add(name);
      work.queryNodes++;
      let rejection: Presence | undefined;
      let depth = 1;
      try {
        for (const change of establish_authored_queries([query], library => {
          const source = maintained_library(batch, library);
          return source?.family === "data" ? source : undefined;
        })) if (change.kind === "establish") {
          for (const source of query_sources(change.plan)) {
            if (source.kind !== "query") continue;
            const [library, member] = source.name.split("/");
            if (library === undefined || !maintained_address_known(batch, {...source, library, member, start: 0, end: 0})) {
              rejection = UNKNOWN;
              break;
            }
            const child = walk(source.name);
            depth = Math.max(depth, child.depth + 1);
            rejection = child.rejection;
            if (rejection !== undefined) break;
          }
        }
      } catch { rejection = UNKNOWN; }
      active.delete(name);
      const proof = {rejection, depth};
      // Exhaustion can depend on the caller's remaining depth. A later read
      // can reach this same Query with a fresh budget.
      if (!rejection?.bounded) state.queryProof.set(name, proof);
      return proof;
    }
    const {rejection} = walk(name);
    // A root exhausted with the full budget cannot be established with
    // a smaller budget. Descendants reached during that walk may still qualify.
    if (rejection?.bounded) state.boundedQueryRoots.add(name);
    return rejection;
  }

  function reader(batch: PartSourceBatch | undefined, reference: AuthoredReference, suffix: OrderedProjectedPath = []): Presence {
    work.reads++;
    if (batch === undefined || !batch.eligible || batch.inventoryCompleteness !== "complete"
      || batch.receivingInventory !== "candidate-only") return UNKNOWN;
    const rejection = qualify(batch, reference);
    if (rejection !== undefined) return rejection;
    const state = index(batch);
    const path = suffix.length === 0 ? reference.path : [...reference.path, ...suffix];
    const key = JSON.stringify([reference.library, reference.member, path]);
    if (state.active.size >= MAX_EDGES || state.active.has(key) || path.length > 64) {
      work.limits++;
      return BOUNDED;
    }
    const parent = state.stack.at(-1);
    const cached = state.cache.get(key);
    if (cached !== undefined) {
      if (state.stack.length + cached.depth > MAX_EDGES) {
        work.limits++;
        return BOUNDED;
      }
      if (parent !== undefined) parent.depth = Math.max(parent.depth, cached.depth + 1);
      work.reuses++;
      return cached.proof;
    }
    const measured = {depth: 1};
    state.stack.push(measured);
    state.active.add(key);
    work.evaluations++;
    let proof: Presence;
    try { proof = evaluate(batch, reference, path); }
    finally {
      state.stack.pop();
      state.active.delete(key);
    }
    if (parent !== undefined) parent.depth = Math.max(parent.depth, measured.depth + 1);
    if (!proof.bounded && state.cache.size < MAX_CACHE) state.cache.set(key, {...measured, proof});
    return proof;
  }

  function evaluate(batch: PartSourceBatch, reference: AuthoredReference, path: OrderedProjectedPath): Presence {
    const read = (next: AuthoredReference, suffix: OrderedProjectedPath) => reader(batch, next, suffix);
    const library = maintained_library(batch, reference.library);
    if (library === undefined) return UNKNOWN;
    const qualifyAddress = (reference: AuthoredReference) => qualify(batch, reference);
    if (reference.member === undefined) {
      if (library.family !== "data") return UNKNOWN;
      const [first, ...tail] = path;
      const target = typeof first === "string" ? index(batch).fields.get(addressKey(reference.library, first)) : undefined;
      if (target?.choice !== undefined) {
        if (receiving_data_choice(batch, target.choice) === "invalid") return INVALID;
        return presence_via(presence_in_member(choice_presence(target.choice, tail, read, target.library, {relative: true, qualifyAddress}), 1),
          target.segments[0] ?? target.library, "Forwarded by a receiving Data field.");
      }
      return UNKNOWN;
    }

    const entry = library.documentEvents?.get(reference.member);
    if (entry !== undefined && library.certainty === "certain" && entry.source.event.kind === "informational") {
      let packet = packets.get(entry.source);
      if (packet === undefined) {
        packet = event_presence(entry.source, entry.source.head ?? entry.source.location);
        packets.set(entry.source, packet);
      }
      const proof = packet.field(path);
      if (proof.state === "invalid" || proof.state === "unknown") return proof;
      return presence_via(merge_presence([proof,
        presence_origin("absent", entry.attachment, "This Event attachment may have published no packet yet.", "sample")]),
      entry.attachment, "Document Event attachment.");
    }

    const query = index(batch).queries.get(reference.library + "/" + reference.member);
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
    const operand = (input: AuthoredQueryOperand, suffix: OrderedProjectedPath, qualifier?: DeclarativeDataQualifier): Presence => input.kind === "interpolation" ? UNKNOWN : input.kind === "literal"
      ? literal_presence(input.value, suffix, where) : input.kind === "source"
      ? choice_presence(input.reference, suffix, read, where, {relative: true, qualifyAddress,
        qualifies: value => qualifier === undefined || is_declarative_data_value(qualifier, value)})
      : presence_after_prefix(values.get(input.name)?.([...input.path, ...suffix]) ?? UNKNOWN, input.path.length);
    const gates: Presence[] = [];
    if (locals.length > 32) {
      work.limits++;
      return BOUNDED;
    }
    for (const local of locals) {
      // The admitted lexical graph refers only to earlier declarations.
      const memo = new Map<string, Presence>();
      const project = (path: OrderedProjectedPath): Presence => {
        const key = JSON.stringify(path);
        const old = memo.get(key);
        if (old !== undefined) return old;
        const selected = path.length === 0 ? undefined : project([]);
        const value = selected !== undefined && selected.state !== "present" && selected.state !== "possible" ? selected
          : path.length === 0 ? qualify_presence(operand(local.operand, [], local.type), local.type) : operand(local.operand, path, local.type);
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

  return Object.assign(reader, {qualify});
}
