import { NATIVE_LISTENER_TARGETS } from "../../internal/native-listener-placement.js";
import { validate_interaction_subjects } from "../../internal/interaction-path-maintenance.js";
import { nominal_hson_schema, type HsonSchema } from "../schema/hson-schema.js";
import { qualify_builtin_schema } from "../../internal/hson-schema/qualified-definition.js";
import type { HsonSchemaFacts } from "../../internal/hson-schema/compiled-handle.js";
import type { HsonNode } from "../../core/types.js";
import { projected_value_from_hson_node, projected_value_to_hson_root } from "../../core/projected-value-graph.js";
import { is_ordered_projected_object, ordered_projected_array, ordered_projected_object, type OrderedProjectedValue, type OrderedProjectedObject } from "../../core/ordered-projected-value.js";
import { validate_hson_schema_graph } from "../../internal/schema-hson-validation/validate-canonical-hson.js";
import { interaction_descriptors_from_root } from "../../internal/interaction-partitions.js";
import { encode_event_outcomes, outcome_captures_lexical, read_event_outcomes, validate_descriptor_event_outcomes } from "../../internal/event-outcome-plan.js";
import { event_plan_discloses_operands, validate_descriptor_event_plan } from "../../internal/event-argument-plan.js";
import type { OrdinaryEventProjection } from "../../internal/ordinary-hosted-locus.js";

export type AuthorityEventProjection = OrdinaryEventProjection | "automatic";

function qualify_interaction_schema(): HsonSchemaFacts {
  // Exact subject alternatives and cross-field placement are checked below.
  const common = {
    id: "string",
    subject: { object: {
      library: "string",
      path: { optional: { array: { number: { int: true, min: 0 } } } },
      kind: { optional: { exact: "document" } },
    } },
    listener: { object: {
      event: "string",
      target: { union: NATIVE_LISTENER_TARGETS.map(exact => ({ exact })) },
      capture: "boolean",
      once: { exact: false },
      passive: { union: ["boolean", { exact: null }] },
      missingTarget: { union: [{ exact: "ignore" }, { exact: "warn" }, { exact: "throw" }] },
      preventDefault: { exact: false },
      stopPropagation: { exact: false },
      stopImmediatePropagation: { exact: false },
    } },
  };
  const eventArgs = { optional: { array: { array: "any" } } };
  const eventOutcomes = { optional: { array: { array: "any" } } };
  return qualify_builtin_schema({
    type: "data",
    root: { object: { descriptors: { array: { union: [
      { object: { ...common, kind: { exact: "browser" }, key: "string", args: { optional: "any" }, eventArgs, eventOutcomes } },
      { object: { ...common, kind: { exact: "locus" }, key: "string", payload: { optional: "any" }, eventArgs, eventOutcomes } },
    ] } } } },
  });
}

// The registry digest fences the complete current canonical representation.
let interactionFacts: HsonSchemaFacts | undefined;
let interactionSchema: HsonSchema | undefined;

/** Stable reserved system binding used in registry admission. @internal */
export function interaction_schema_internal(): HsonSchema { return interactionSchema ??= nominal_hson_schema(interaction_schema_facts_internal()); }

/** Closed structural rules for the reserved slot, including authored argument plans. @internal */
export function interaction_schema_facts_internal(): HsonSchemaFacts {
  return interactionFacts ??= qualify_interaction_schema();
}

/** Admit exact state and validate plan semantics that depend on other Descriptor fields. @internal */
export function validate_interaction_state_internal(
  root: HsonNode, isDocumentLibrary: (name: string) => boolean = () => true,
): readonly OrderedProjectedValue[] {
  validate_hson_schema_graph(interaction_schema_facts_internal(), root);
  const descriptors = interaction_descriptors_from_root(projected_value_from_hson_node(root));
  validate_interaction_subjects(ordered_projected_array(descriptors), isDocumentLibrary);
  for (const descriptor of descriptors) {
    validate_descriptor_event_plan(descriptor);
    validate_descriptor_event_outcomes(descriptor);
  }
  return descriptors;
}

/** Select descriptor state by an already-authorized document set. @internal */
export function project_interaction_state_internal(root: HsonNode, includedDocuments: ReadonlySet<string>): HsonNode {
  return project_descriptors(root, includedDocuments, descriptor => descriptor);
}

function project_descriptors(root: HsonNode, includedDocuments: ReadonlySet<string>,
  project: (descriptor: OrderedProjectedObject, library: string) => OrderedProjectedObject | undefined): HsonNode {
  const included = validate_interaction_state_internal(root).flatMap(descriptor => {
    if (!is_ordered_projected_object(descriptor)) throw new Error("Canonical interaction descriptor is malformed.");
    const subject = descriptor.entries.find(([key]) => key === "subject")?.[1];
    if (!is_ordered_projected_object(subject)) throw new Error("Canonical interaction subject is malformed.");
    const library = subject.entries.find(([key]) => key === "library")?.[1];
    if (typeof library !== "string") throw new Error("Canonical interaction subject is malformed.");
    const visible = includedDocuments.has(library) ? project(descriptor, library) : undefined;
    return visible === undefined ? [] : [visible];
  });
  return projected_value_to_hson_root(ordered_projected_object([["descriptors", ordered_projected_array(included)]]));
}

function project_outcomes(descriptor: OrderedProjectedObject, ordinary: boolean,
  onOmitted?: (action: string) => void): OrderedProjectedObject {
  const field = descriptor.entries.find(([key]) => key === "eventOutcomes");
  if (field === undefined) return descriptor;
  // Authored literals and per-invocation references carry no private Part binding. A
  // captured lexical field is local to its composing owner, including optional absence.
  const all = read_event_outcomes(field[1]);
  if (ordinary && onOmitted !== undefined) for (const outcome of all) onOmitted(outcome.key);
  const visible = ordinary ? [] : all.filter(outcome => outcome.fields.every(({ operand }) => !outcome_captures_lexical(operand)));
  if (visible.length === all.length) return descriptor;
  return ordered_projected_object(visible.length === 0
    ? descriptor.entries.filter(entry => entry !== field)
    : descriptor.entries.map(entry => entry === field ? ["eventOutcomes", encode_event_outcomes(visible)] : entry));
}

/** Select the issuer's ordinary Events after applying its authorized action policy. @internal */
export function project_authority_interaction_state_internal(root: HsonNode, includedDocuments: ReadonlySet<string>,
  route?: AuthorityEventProjection): HsonNode {
  return project_descriptors(root, includedDocuments, (descriptor, library) => {
    if (route === undefined || route === "automatic") return project_outcomes(descriptor, route === "automatic");
    const ordinary = route;
    if (library !== ordinary.document) return undefined;
    const action = descriptor.entries.find(([key]) => key === "key")?.[1];
    if (descriptor.entries.find(([key]) => key === "kind")?.[1] === "locus") {
      if (ordinary.eventActions !== undefined && (typeof action !== "string" || !ordinary.eventActions.includes(action))) return undefined;
      // State admission has validated the plan and the route decides which operands it may disclose.
      const hasOperands = descriptor.entries.some(([key, value]) => key === "payload" || key === "eventArgs"
        && event_plan_discloses_operands(value));
      if (ordinary.eventActions === undefined || !hasOperands) {
        if (ordinary.hostedOutcomes?.(descriptor) === true) return project_outcomes(descriptor, false);
        return project_outcomes(descriptor, true, key => ordinary.onLocalActionOmitted?.(library, key));
      }
      // Preserve the existing all-or-nothing treatment of primary native effects and operands.
      ordinary.onEventOmitted?.();
      return undefined;
    }
    if (ordinary.browserLocal?.(descriptor)) return descriptor;
    if (typeof action === "string" && action !== "") ordinary.onLocalActionOmitted?.(library, action);
    return undefined;
  });
}
