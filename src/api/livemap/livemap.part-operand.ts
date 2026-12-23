import { emit_ordered_json } from "../../core/exact-data-codec.js";
import type { OrderedProjectedValue } from "../../core/ordered-projected-value.js";
import type { LiveMapDocumentPath } from "../../types/livemap.types.js";
import type { AuthoredEventArgument } from "../../internal/authored-events.js";
import type { DataConstruction } from "../../internal/data-construction.js";
import type { DeclarativeDataQualifier } from "../../internal/declarative-data-qualifier.js";
import { maintained_choice_address, type MaintainedChoice } from "../../internal/maintained-choice.js";
import type { AuthoredReference } from "../../internal/maintained-reference.js";
import type { PartReference } from "../../internal/part-placeholder.js";

export type PartEventSite = {
  attachment: string;
  owner: object;
  authoredPart: string;
  fields: readonly AuthoredEventArgument[];
  path?: LiveMapDocumentPath;
};

import type { PartExecutionDeclaration, PartResult } from "./livemap.document.composition.js";

export type PartOperand = Readonly<
  | {kind: "result"; result: PartResult; baseline?: PartOperand}
  | {kind: "absent"}
  | {kind: "literal"; value: OrderedProjectedValue; captured?: true}
  | {kind: "choice"; choice: MaintainedChoice; events?: ReadonlyMap<AuthoredReference, PartEventSite>}
  | {kind: "project"; operand: PartOperand; reference: PartReference; optional: boolean; optionalBase?: true}
  | {kind: "qualify"; operand: PartOperand; qualifier: DeclarativeDataQualifier; optional?: true}
  | {kind: "fallback"; operand: PartOperand; value: string | number | boolean}
  | {kind: "interpolate"; text: string; slots: readonly Readonly<{start: number; end: number; operand: PartOperand}>[]}
  | {kind: "construct"; construction: DataConstruction<PartOperand>}
>;

// Recovered coordinates serve only occurrence matching. They do not turn
// a lexical iterator value into an independently maintained executable read.
export type PartOccurrenceSource = AuthoredReference & Readonly<{ occurrenceOnly?: true }>;

export function part_occurrence_source(binding: Readonly<{
  value: unknown;
  origin?: PartOccurrenceSource;
  maintained?: Readonly<{ direct?: Readonly<{ reference: AuthoredReference }>; bound?: PartOperand }>;
}> | undefined): PartOccurrenceSource | undefined {
  if (binding?.value === undefined) return;
  return binding.origin ?? binding.maintained?.direct?.reference ?? projected_occurrence_source(binding.maintained?.bound);
}

/** A present projection can still prove its coordinate through an optional
 * qualifier. A choice between sources needs other evidence. */
function projected_occurrence_source(operand: PartOperand | undefined): PartOccurrenceSource | undefined {
  if (operand?.kind === "qualify") return projected_occurrence_source(operand.operand);
  if (operand?.kind === "project") {
    const source = projected_occurrence_source(operand.operand);
    if (source !== undefined) return { ...source, path: [...source.path, ...operand.reference.path] };
  }
  if (operand?.kind === "choice" && operand.choice.alternatives === undefined && operand.events === undefined) {
    return { ...operand.choice, occurrenceOnly: true };
  }
}

export function visit_part_operand_sources(operand: PartOperand,
  visit: (source: AuthoredReference, site: PartEventSite | undefined) => void,
  result?: (declaration: PartExecutionDeclaration) => void): void {
  switch (operand.kind) {
    case "literal":
    case "absent": break;
    case "result":
      result?.(operand.result.declaration);
      if (operand.baseline !== undefined) visit_part_operand_sources(operand.baseline, visit, result);
      break;
    case "choice":
      for (const choice of [operand.choice, ...operand.choice.alternatives ?? []]) {
        if (!("value" in choice)) visit(choice, operand.events?.get(choice));
      }
      break;
    case "qualify":
    case "fallback":
    case "project":
      visit_part_operand_sources(operand.operand, visit, result);
      break;
    case "interpolate":
    case "construct":
      for (const slot of operand.kind === "interpolate" ? operand.slots : operand.construction.slots) {
        visit_part_operand_sources(slot.operand, visit, result);
      }
  }
}

/** Shape evidence. Concrete occurrence identity is separately qualified by the ordered source coordinates. */
export function part_operand_results(operand: PartOperand): readonly PartExecutionDeclaration[] {
  const results = new Set<PartExecutionDeclaration>();
  visit_part_operand_sources(operand, () => {}, result => results.add(result));
  return [...results];
}

export function part_operand_evidence(operand: PartOperand, coordinate?: (declaration: PartExecutionDeclaration) => unknown,
  capture?: (value: OrderedProjectedValue) => unknown, includeBaseline = true): unknown {
  const evidence = (child: PartOperand) => part_operand_evidence(child, coordinate, capture, includeBaseline);
  switch (operand.kind) {
    case "absent": return ["absent"];
    case "result": {
      const {declaration, path, qualifier} = operand.result;
      return ["result", coordinate?.(declaration) ?? [declaration.part, declaration.local], path, qualifier,
        !includeBaseline || operand.baseline === undefined ? null : evidence(operand.baseline)];
    }
    case "literal": return operand.captured && capture !== undefined ? capture(operand.value) : ["literal", emit_ordered_json(operand.value)];
    case "choice": return ["choice", maintained_choice_address(operand.choice),
      ...[...operand.events?.values() ?? []].map(site => [site.authoredPart, site.attachment])];
    case "project": return ["project", operand.reference.path, operand.optional, evidence(operand.operand), ...(operand.optionalBase ? ["optional-base"] : [])];
    case "qualify": return ["qualify", operand.qualifier, evidence(operand.operand), ...(operand.optional ? ["optional"] : [])];
    case "fallback": return ["fallback", evidence(operand.operand), emit_ordered_json(operand.value)];
    case "interpolate": {
      let start = 0;
      const parts = operand.slots.map(slot => {
        const part = [operand.text.slice(start, slot.start), evidence(slot.operand)];
        start = slot.end;
        return part;
      });
      return ["interpolate", parts, operand.text.slice(start)];
    }
    case "construct": return ["construct", emit_ordered_json(operand.construction.shape),
      operand.construction.slots.map(slot => [slot.path, evidence(slot.operand)])];
  }
}
