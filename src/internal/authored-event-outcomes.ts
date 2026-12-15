import { authored_event_args, type AuthoredEvent, type AuthoredEventReference } from "./authored-events.js";
import type { OrderedProjectedValue } from "../core/ordered-projected-value.js";
import { event_outcome_root } from "./event-outcomes.js";
import type { EventOutcomeField, EventOutcomePlan } from "./event-outcome-plan.js";

/** Detach lexical reads at composition time. Runtime selection can only read the invocation scope. */
export function prepare_event_outcomes(
  outcomes: AuthoredEvent["outcomes"],
  read: (site: AuthoredEventReference) => OrderedProjectedValue | undefined,
  invalid: (message: string, site: AuthoredEventReference) => never,
  bound: (length: number) => void,
): readonly EventOutcomePlan[] {
  return outcomes.map(({ name, key, args }) => ({
    name, key,
    fields: args.map(({ name: field, qualifier, operand, ...source }): EventOutcomeField => {
      if (operand.kind === "literal") return { name: field, qualifier, operand: { source: "literal", value: operand.value } };
      if (operand.kind === "native") return invalid("Native Event references are unavailable in outcome arguments.", operand.site);
      if (operand.kind === "projection") {
        const { shape, slots } = operand.construction;
        return { name: field, qualifier, operand: { source: "projection", construction: { shape, slots: slots.map(({ path, operand: slot }) => {
          if (slot.kind !== "reference") return invalid("An outcome projection requires a lexical or invocation reference.", slot.site);
          const { reference } = slot.site;
          const root = event_outcome_root(reference);
          return { path, operand: root === undefined
            ? { source: "lexical", value: read(slot.site) }
            : { source: "contextual", root, path: reference.path, optional: reference.optional } };
        }) } } };
      }
      if (operand.kind === "reference") {
        const root = event_outcome_root(operand.site.reference);
        if (root !== undefined) {
          return { name: field, qualifier, operand: { source: "contextual", root,
            path: operand.site.reference.path, optional: operand.site.reference.optional } };
        }
      }
      const { data } = authored_event_args([{ name: field, qualifier, operand, ...source }], read, invalid, bound);
      return { name: field, qualifier, operand: { source: "lexical", value: data?.entries[0]?.[1] } };
    }),
  }));
}
