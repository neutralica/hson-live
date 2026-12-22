import type { OrderedProjectedPath } from "../../core/ordered-projected-value-mutation.js";
import type { AuthoredEventArgument } from "../authored-events.js";
import { classify_event_packet_path } from "../event-packet-path.js";
import { native_event_lookup_optional } from "../event-argument-plan.js";
import { native_scalar_receiver_may_be_absent, type NativeEventValueKind } from "../native-event-profiles.js";
import type { EventSource, PartSourceLocation } from "../hson-schema/part-source.js";
import type { PartReference } from "../part-placeholder.js";
import {
  BOUNDED, INVALID, PRESENT, UNKNOWN, can_be_absent, constructed_presence, literal_presence,
  presence_after_prefix, presence_in_member, presence_origin, presence_via, present_kind, qualify_presence, type Presence, type PresenceKind,
} from "./presence.js";

type Origin = Pick<EventSource, "event" | "map">;
type Capture = (reference: PartReference, path: OrderedProjectedPath) => Presence;
type Operand = AuthoredEventArgument["operand"];
type LocalRead = Extract<Operand, {kind: "binding"}>;

function native_presence_kinds(kind: NativeEventValueKind): readonly PresenceKind[] | undefined {
  switch (kind) {
    case "number": return ["num"];
    case "number or null": return ["num", "null"];
    case "string": return ["str"];
    case "string or null": return ["str", "null"];
    case "boolean": return ["bool"];
    case "boolean or null": return ["bool", "null"];
    case "array": return ["arr"];
    case "object": return ["obj"];
  }
}

/** Only local captures are stable across a filter. A native value sampled on
 * either side of a timing boundary need not be the same value. */
function filter_proves(source: Origin, name: string, path: OrderedProjectedPath, start: number, end: number) {
  for (const {header, step} of source.event.steps) {
    if (header.index <= start || header.index >= end || step[0] !== "@when" || step.length === 2) continue;
    if (step.length === 3 && step[2].length === 0) continue;
    const lookups = step.length === 3 ? [step[1], step[2]] : [step.slice(2)];
    for (const lookup of lookups) {
      if (lookup[0] !== "@local" || lookup[1] !== name || !Array.isArray(lookup[2])) continue;
      const selected = lookup[2];
      if (path.length === selected.length && path.every((part, index) => part === selected[index])) {
        return source.map({start: header.index, end: header.index + "when".length});
      }
    }
  }
}

export function event_presence(source: Origin, fallbackSite: PartSourceLocation, captured: Capture = () => UNKNOWN) {
  const {event, map} = source;
  const bindings = new Map(event.bindings.map(binding => [binding.name, binding]));
  const memo = new Map<AuthoredEventArgument, Map<string, Presence>>();
  const resolve = (argument: AuthoredEventArgument, suffix: OrderedProjectedPath, depth: number): Presence => {
    if (depth >= 32 || suffix.length > 64) return BOUNDED;
    let cached = memo.get(argument);
    if (cached === undefined) memo.set(argument, cached = new Map());
    const key = JSON.stringify([depth, suffix]);
    const old = cached.get(key);
    if (old !== undefined) return old;
    const raw = suffix.length === 0 ? evaluate(argument, [], depth) : resolve(argument, [], depth);
    const root = qualify_presence(raw, argument.qualifier);
    const proof = suffix.length === 0 || root.state !== "present" && root.state !== "possible" ? root : evaluate(argument, suffix, depth);
    if (cached.size < 128) cached.set(key, proof);
    return proof;
  };
  function selected(argument: AuthoredEventArgument, read: LocalRead, depth: number, tail: OrderedProjectedPath = []) {
    const [, name, path] = read.lookup;
    const local = bindings.get(name);
    if (local === undefined || local.header.index >= argument.header.index) return UNKNOWN;
    const guarded = filter_proves(source, name, path, local.header.index, argument.header.index);
    if (guarded !== undefined) {
      if (tail.length !== 0) return INVALID;
      const kinds = resolve(local, path, depth + 1).kinds?.filter(kind => kind !== "arr" && kind !== "obj");
      return presence_via({...PRESENT, kinds}, guarded, "This Event predicate requires the captured value.");
    }
    return presence_after_prefix(resolve(local, [...path, ...tail], depth + 1), path.length);
  }
  function evaluate(argument: AuthoredEventArgument, suffix: OrderedProjectedPath, depth: number): Presence {
    const where = map({start: argument.header.index, end: argument.end.index}) ?? fallbackSite;
    function operand(read: Operand, tail: OrderedProjectedPath): Presence {
      switch (read.kind) {
        case "literal": return literal_presence(read.value, tail, where);
        case "projection": return constructed_presence(read.construction, tail, where, operand);
        case "interpolation": return tail.length === 0 ? present_kind("str") : INVALID;
        case "native": {
          if (tail.length !== 0) return UNKNOWN;
          const kinds = native_presence_kinds(read.valueKind);
          if (!native_event_lookup_optional(read.lookup)) return {...PRESENT, kinds};
          const absence = read.lookup[1] === "read" && Array.isArray(read.lookup[2])
            ? native_scalar_receiver_may_be_absent(read.lookup[0], read.lookup[2].join(".")) : read.lookup.length === 6 ? true : undefined;
          if (absence === false) return {...PRESENT, kinds};
          if (absence === undefined) return UNKNOWN;
          const site = map({start: read.site.start.index, end: read.site.end.index}) ?? where;
          return {...presence_origin("possible", site, "Optional native Event capture can omit this value.", "member"), kinds};
        }
        case "alias-declaration": return UNKNOWN;
        case "alias-member": {
          const alias = bindings.get(read.lookup[1]);
          if (tail.length !== 0 || !read.site.reference.optional || alias?.operand.kind !== "alias-declaration"
            || alias.header.index >= argument.header.index || !alias.operand.plan[4]) return UNKNOWN;
          return {...presence_origin("possible", map(read.site.root) ?? where, "Optional native Event alias read.", "member"),
            kinds: native_presence_kinds(read.valueKind)};
        }
        case "binding": {
          const root = selected(argument, read, depth);
          // A strict whole capture requires its selected value. It places no
          // new requirement on members of the captured value.
          if (!read.lookup[3] && can_be_absent(root)) return UNKNOWN;
          const proof = tail.length === 0 || root.state !== "present" && root.state !== "possible" ? root
            : selected(argument, read, depth, tail);
          return presence_via(proof, where, "Forwarded from an earlier Event binding.");
        }
        case "reference": {
          const proof = captured(read.site.reference, tail);
          return presence_via(proof, where, "Captured from the Part lexical binding.");
        }
      }
    }
    return operand(argument.operand, suffix);
  }
  function field(path: OrderedProjectedPath): Presence {
    const classification = classify_event_packet_path(event.args, path);
    if (classification.kind === "missing" || classification.kind === "invalid") return INVALID;
    const publication = event.args.at(-1)?.header.index;
    const stop = event.steps.find(({header, step}) => publication !== undefined && header.index < publication
      && step[0] === "@when" && (step.length === 2 && !step[1] || step.length === 3 && step[2].length === 0));
    if (stop !== undefined) return presence_origin("absent",
      map({start: stop.header.index, end: stop.header.index + "when".length}) ?? fallbackSite,
      "This Event predicate stops publication.", "sample");
    if (path.length === 0) return present_kind("obj");
    const argument = event.args.find(field => field.name === path[0]);
    if (argument === undefined) return UNKNOWN;
    const where = map({start: argument.header.index + 1, end: argument.header.index + 1 + argument.name.length}) ?? fallbackSite;
    return presence_via(presence_in_member(resolve(argument, path.slice(1), 0), 1), where, "Authored outgoing Event field.");
  }
  function consumers() {
    const result: {location: PartSourceLocation; proof: Presence; requirement?: string}[] = [];
    for (const argument of [...event.bindings, ...event.args]) {
      if (event.steps.some(({header, step}) => header.index < argument.header.index
        && step[0] === "@when" && (step.length === 2 && !step[1] || step.length === 3 && step[2].length === 0))) continue;
      const {operand} = argument;
      const reads = operand.kind === "projection" ? operand.construction.slots.map(slot => ({
        read: slot.operand, array: typeof slot.path.at(-1) === "number",
      })) : [{read: operand, array: false}];
      for (const {read, array} of reads) {
        if (read.kind !== "binding") continue;
        const location = map({start: read.site.start.index, end: read.site.end.index});
        if (location?.precision !== "exact") continue;
        const proof = selected(argument, read, 0);
        const requirement = array ? "A structured Event array item requires a present value."
          : read.lookup[3] ? undefined : "This Event-local read requires a value. Add ? to allow omission.";
        result.push({location, proof, requirement});
      }
    }
    return result;
  }
  return {field, consumers};
}
