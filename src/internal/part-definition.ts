import { is_Node } from "../core/node-guards.js";
import type { HsonNode } from "../core/types.js";
import { PART_OPTIONAL, type PartArgumentKind } from "./part-placeholder.js";
import { read_part_definition_bindings, type PartDefinitionBindings, type PartDefinitionIssue, type PartEventAlternative,
  type PartEventEvidence, type PartReferenceUse } from "./part-definition-validation.js";

export type PartRequiredness = "required" | "optional" | "conditional";
export type PartDefinitionAnalysis = Omit<PartDefinitionBindings, "sharedEventDemands"> &
  Readonly<{ requiredness: ReadonlyMap<string, PartRequiredness> }>;

/** Compose the validated bindings with the required input interface used by runtime and tooling. */
export function analyze_part_definition(root: HsonNode, report?: (issue: PartDefinitionIssue) => void, events?: PartEventEvidence | null,
  observeEvent?: (node: HsonNode, attribute: string, alternatives: readonly PartEventAlternative[]) => void,
  observeEventLocalConflict?: (attribute: string, name: string) => void): PartDefinitionAnalysis {
  const { sharedEventDemands, ...bindings } = read_part_definition_bindings(root, report, events, observeEvent, observeEventLocalConflict);
  const { receiving, uses } = bindings;
  const requiredness = new Map<string, PartRequiredness>();
  const rootElement = root.$_content[0];
  const optionalRoot = is_Node(rootElement) && Object.hasOwn(rootElement.$_attrs ?? {}, PART_OPTIONAL);
  const definite = (use: PartReferenceUse) => !use.conditional || sharedEventDemands.has(use);
  for (const [name, kind] of bindings.parameters) {
    if (kind === "scalar") {
      const strict = uses.filter(use => use.reference.namespace === "incoming" && use.reference.name === name && !use.reference.optional);
      requiredness.set(name, strict.some(definite) ? "required" : strict.length > 0 ? "conditional" : "optional");
      continue;
    }
    const declarations = receiving.filter(local => local.receiving.reference.name === name && !local.receiving.reference.optional);
    // Data declarations on optional roots can remain entirely unexecuted. A
    // direct strict read proves demand; lexical identities exclude shadowed aliases.
    requiredness.set(name, declarations.length === 0 ? "optional" : kind === "doc" || !optionalRoot
      || uses.some(use => declarations.some(local => local === use.binding)
        && use.iterators.length === 0 && !use.reference.optional && definite(use)) ? "required" : "conditional");
  }
  return { ...bindings, requiredness };
}

/** One receiving interface normalizer, used by governed write and composition. */
export function part_receiving_interface(root: HsonNode): ReadonlyMap<string, PartArgumentKind> {
  return read_part_definition_bindings(root).parameters;
}
