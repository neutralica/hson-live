import type { OrderedProjectedPath } from "../../core/ordered-projected-value-mutation.js";
import type { AuthoredEventArgument } from "../authored-events.js";
import { classify_event_packet_path } from "../event-packet-path.js";
import { native_event_lookup_optional } from "../event-argument-plan.js";
import { native_scalar_receiver_may_be_absent } from "../native-event-profiles.js";
import type { EventSource, PartSourceLocation } from "../hson-schema/part-source.js";
import type { PartReference } from "../part-placeholder.js";
import { INVALID, PRESENT, UNKNOWN, can_be_absent, constructed_presence, literal_presence, presence_origin, presence_via, type Presence } from "./presence.js";

type Origin = Pick<EventSource, "event" | "map">;
type Capture = (reference: PartReference, path: OrderedProjectedPath) => Presence;

/** Only local captures are stable across a filter. A native value sampled on
 * either side of a timing boundary need not be the same value. */
function filter_proves(source: Origin, name: string, path: OrderedProjectedPath, start: number, end: number) {
  for (const {header, step} of source.event.steps) {
    if (header.index <= start || header.index >= end || step[0] !== "@when" || step.length === 2) continue;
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

export function event_field_presence(source: Origin, path: OrderedProjectedPath, fallbackSite: PartSourceLocation,
  captured: Capture = () => UNKNOWN): Presence {
  const {event, map} = source;
  const classification = classify_event_packet_path(event.args, path);
  if (classification.kind === "missing" || classification.kind === "invalid") return INVALID;
  if (path.length === 0) return PRESENT;
  const field = event.args.find(field => field.name === path[0]);
  if (field === undefined) return UNKNOWN;

  function evaluate(argument: AuthoredEventArgument, suffix: OrderedProjectedPath, depth: number): Presence {
    const where = map({start: argument.header.index, end: argument.end.index}) ?? fallbackSite;
    if (depth >= 32) return {state: "unknown", bounded: true};
    function operand(read: AuthoredEventArgument["operand"], tail: OrderedProjectedPath): Presence {
      switch (read.kind) {
        case "literal": return literal_presence(read.value, tail, where);
        case "projection": return constructed_presence(read.construction, tail, where, operand);
        case "interpolation":
          return tail.length === 0 ? PRESENT : INVALID;
        case "native": {
          if (tail.length !== 0) return UNKNOWN;
          if (!native_event_lookup_optional(read.lookup)) return PRESENT;
          const absence = read.lookup[1] === "read" && Array.isArray(read.lookup[2])
            ? native_scalar_receiver_may_be_absent(read.lookup[0], read.lookup[2].join(".")) : read.lookup.length === 6 ? true : undefined;
          if (absence === false) return PRESENT;
          if (absence === undefined) return UNKNOWN;
          const site = map({start: read.site.start.index, end: read.site.end.index}) ?? where;
          return presence_origin("possible", site, "Optional native Event capture can omit this value.", "member");
        }
        case "alias-declaration": return UNKNOWN;
        case "alias-member": {
          const alias = event.bindings.find(binding => binding.name === read.lookup[1] && binding.header.index < argument.header.index);
          if (tail.length !== 0 || !read.site.reference.optional || alias?.operand.kind !== "alias-declaration"
            || !alias.operand.plan[4]) return UNKNOWN;
          return presence_origin("possible", map(read.site.root) ?? where, "Optional native Event alias read.", "member");
        }
        case "binding": {
          const [, name, path, optional] = read.lookup;
          const local = event.bindings.find(binding => binding.name === name && binding.header.index < argument.header.index);
          if (local === undefined) return UNKNOWN;
          const guarded = filter_proves(source, name, path, local.header.index, argument.header.index);
          const proof = guarded !== undefined && tail.length === 0
            ? presence_via(PRESENT, guarded, "This Event predicate requires the captured value.")
            : evaluate(local, [...path, ...tail], depth + 1);
          // An unacknowledged missing capture rejects this operand. Keep it
          // distinct from a field that can be omitted from a published packet.
          return !optional && can_be_absent(proof) ? UNKNOWN : presence_via(proof, where, "Forwarded from an earlier Event binding.");
        }
        case "reference": {
          const proof = captured(read.site.reference, tail);
          return presence_via(proof, where, "Captured from the Part lexical binding.");
        }
      }
    }
    return operand(argument.operand, suffix);
  }
  const where = map({start: field.header.index + 1, end: field.header.index + 1 + field.name.length}) ?? fallbackSite;
  const proof = evaluate(field, path.slice(1), 0);
  return presence_via(proof, where, "Authored outgoing Event field.");
}
