import { validate_interaction_subjects } from "../../internal/interaction-path-maintenance.js";
import { nominal_hson_schema, type HsonSchema } from "../schema/hson-schema.js";
import { qualify_builtin_schema } from "../../internal/hson-schema/qualified-definition.js";
import type { HsonSchemaFacts } from "../../internal/hson-schema/compiled-handle.js";
import type { HsonNode } from "../../core/types.js";
import { projected_value_from_hson_node, projected_value_to_hson_root } from "../../core/projected-value-graph.js";
import { is_ordered_projected_object, ordered_projected_array, ordered_projected_object, type OrderedProjectedValue, type OrderedProjectedObject } from "../../core/ordered-projected-value.js";
import { validate_hson_schema_graph } from "../../internal/schema-hson-validation/validate-canonical-hson.js";
import { interaction_descriptors_from_root } from "../../internal/interaction-partitions.js";
import { validate_descriptor_event_plan } from "../../internal/event-argument-plan.js";
import type { OrdinaryEventProjection } from "../../internal/ordinary-hosted-locus.js";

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
      target: { union: [{ exact: "element" }, { exact: "document" }, { exact: "window" }] },
      capture: "boolean",
      once: "boolean",
      passive: "boolean",
      missingTarget: { union: [{ exact: "ignore" }, { exact: "warn" }, { exact: "throw" }] },
      preventDefault: "boolean",
      stopPropagation: "boolean",
      stopImmediatePropagation: "boolean",
    } },
  };
  const eventArgs = { optional: { array: { array: "any" } } };
  return qualify_builtin_schema({
    type: "data",
    root: { object: { descriptors: { array: { union: [
      { object: { ...common, kind: { exact: "browser" }, key: "string", args: { optional: "any" }, eventArgs } },
      { object: { ...common, kind: { exact: "locus" }, key: "string", payload: { optional: "any" }, eventArgs } },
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
  for (const descriptor of descriptors) validate_descriptor_event_plan(descriptor);
  return descriptors;
}

/** Select descriptor state by an already-authorized document set. @internal */
export function project_interaction_state_internal(root: HsonNode, includedDocuments: ReadonlySet<string>,
  select?: (descriptor: OrderedProjectedObject, library: string) => boolean): HsonNode {
  const descriptors = validate_interaction_state_internal(root);
  const included = descriptors.filter((descriptor) => {
    if (!is_ordered_projected_object(descriptor)) throw new Error("Canonical interaction descriptor is malformed.");
    const subject = descriptor.entries.find(([key]) => key === "subject")?.[1];
    if (!is_ordered_projected_object(subject)) throw new Error("Canonical interaction subject is malformed.");
    const library = subject.entries.find(([key]) => key === "library")?.[1];
    if (typeof library !== "string") throw new Error("Canonical interaction subject is malformed.");
    return includedDocuments.has(library) && (select === undefined || select(descriptor, library));
  });
  return projected_value_to_hson_root(ordered_projected_object([["descriptors", ordered_projected_array(included)]]));
}

/** Select the issuer's ordinary Events after applying its authorized action policy. @internal */
export function project_authority_interaction_state_internal(root: HsonNode, includedDocuments: ReadonlySet<string>,
  ordinary?: OrdinaryEventProjection): HsonNode {
  if (ordinary === undefined) return project_interaction_state_internal(root, includedDocuments);
  return project_interaction_state_internal(root, includedDocuments, (descriptor, library) => {
    if (library !== ordinary.document) return false;
    // One admitted Event is one registration with one destination. Omitting
    // the registration also omits its native effects and argument plan.
    const action = descriptor.entries.find(([key]) => key === "key")?.[1];
    if (descriptor.entries.find(([key]) => key === "kind")?.[1] === "locus") {
      if (ordinary.eventActions === undefined) return true;
      if (typeof action !== "string" || !ordinary.eventActions.includes(action)) return false;
      if (!descriptor.entries.some(([key]) => key === "payload" || key === "eventArgs")) return true;
      ordinary.onEventOmitted?.();
      return false;
    }
    if (typeof action === "string") ordinary.onLocalActionOmitted?.(library, action);
    return false;
  });
}
