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

export type PartOperand = Readonly<
  | {kind: "literal"; value: OrderedProjectedValue}
  | {kind: "choice"; choice: MaintainedChoice; events?: ReadonlyMap<AuthoredReference, PartEventSite>}
  | {kind: "project"; operand: PartOperand; reference: PartReference; optional: boolean; optionalBase?: true}
  | {kind: "qualify"; operand: PartOperand; qualifier: DeclarativeDataQualifier; optional?: true}
  | {kind: "fallback"; operand: PartOperand; value: string | number | boolean}
  | {kind: "interpolate"; text: string; slots: readonly Readonly<{start: number; end: number; operand: PartOperand}>[]}
  | {kind: "construct"; construction: DataConstruction<PartOperand>}
>;

export function visit_part_operand_sources(operand: PartOperand,
  visit: (source: AuthoredReference, site: PartEventSite | undefined) => void): void {
  switch (operand.kind) {
    case "literal": break;
    case "choice":
      for (const choice of [operand.choice, ...operand.choice.alternatives ?? []]) {
        if (!("value" in choice)) visit(choice, operand.events?.get(choice));
      }
      break;
    case "qualify":
    case "fallback":
    case "project":
      visit_part_operand_sources(operand.operand, visit);
      break;
    case "interpolate":
    case "construct":
      for (const slot of operand.kind === "interpolate" ? operand.slots : operand.construction.slots) {
        visit_part_operand_sources(slot.operand, visit);
      }
  }
}

/** Shape evidence. Concrete occurrence identity is separately qualified by the ordered source coordinates. */
export function part_operand_evidence(operand: PartOperand): unknown {
  const evidence = part_operand_evidence;
  switch (operand.kind) {
    case "literal": return ["literal", emit_ordered_json(operand.value)];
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
