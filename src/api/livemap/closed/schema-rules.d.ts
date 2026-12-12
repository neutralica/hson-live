import type { HsonNode } from "../../../core/types.js";
import type { CanonicalSchemaGraph } from "../../../internal/canonical-schema/graph.js";
import type { CanonicalEvaluationLimits } from "../../../internal/canonical-schema/evaluate.js";
import type { ClosedRulePin } from "../../locus/closed/closed-publication.types.js";

export { DOCUMENT_DEFINITION, INTERACTION_DEFINITION } from "./schema-program.js";
export function programDigest(term: unknown): string;
export function admitRules(wire: unknown, expectedDefinition: string, pin?: ClosedRulePin): Readonly<{
  definition: string;
  rules: string;
  graph: CanonicalSchemaGraph;
  validate(root: HsonNode, limits?: CanonicalEvaluationLimits): void;
  validateData(value: unknown, limits?: CanonicalEvaluationLimits): void;
}>;
