import { part_operand_evidence, part_operand_results } from "./livemap.part-operand.js";
import type { PartExecutionSite, PartExecutionDeclaration } from "./livemap.document.composition.js";
import { sha256_sync } from "../../core/sha256-sync.js";
import { emit_ordered_json } from "../../core/exact-data-codec.js";
import { maintained_choice_address, lower_maintained_choice } from "../../internal/maintained-choice.js";
import type { ExecutableRead } from "../transform/parsers/tokenize-hson.js";

export function part_execution_evidence(sites: readonly PartExecutionSite[], occurrenceOwned = false) {
  const order = new Map<PartExecutionDeclaration, number>(sites.map(({declaration}, index) => [declaration, index]));
  return sites.map(({owner, declaration, text}) => {
    const captured: (string | null)[] = [];
    const capture = (value: Parameters<typeof emit_ordered_json>[0] | undefined) => {
      const index = captured.length;
      captured.push(value === undefined ? null : emit_ordered_json(value));
      return ["capture", index];
    };
    const operandEvidence = (operand: Parameters<typeof part_operand_evidence>[0], presentation = false) =>
      part_operand_evidence(operand, producer => occurrenceOwned ? [producer.part, producer.local] : order.get(producer),
        presentation || !occurrenceOwned || part_operand_results(operand).length !== 0 ? capture : undefined, presentation);
    const input = (read: ExecutableRead) => {
      const selected = declaration.reads.get(read);
      if (selected === undefined) throw new Error("Unavailable authored Part executable operand.");
      switch (selected.kind) {
        case "captured": return capture(selected.value);
        case "maintained": return occurrenceOwned && selected.bound !== undefined ? ["bound", operandEvidence(selected.bound)] : ["maintained", maintained_choice_address(selected.choice), ...(selected.events === undefined ? []
          : [[...selected.events].map(([reference, site]) => [reference.start, site.authoredPart, site.attachment])])];
        case "bound": return ["bound", operandEvidence(selected.operand)];
        case "result": return ["result", occurrenceOwned
          ? [selected.result.declaration.part, selected.result.declaration.local]
          : order.get(selected.result.declaration), selected.result.path];
        case "opaque": return ["opaque"];
      }
    };
    const {application} = declaration;
    const normalized = application.operands.map(operand => {
      if (operand.kind !== "value") return input(operand);
      return ["construction", emit_ordered_json(operand.value.shape),
        operand.value.slots.map(slot => [slot.path, input(slot.operand)])];
    });
    const fallback = application.fallbackReference === undefined
      ? application.fallback === undefined ? null : emit_ordered_json(application.fallback)
      : maintained_choice_address(lower_maintained_choice(application.fallbackReference));
    const presentation = text.map(({path, result, literals, operand, attribute, attributeScalar, optionalAttribute, authoredStyle}) => [
      path.slice(owner.length), operand === undefined ? result!.path : operandEvidence(operand, true),
      ...(literals === undefined ? [] : [literals]),
      ...(attribute === undefined ? [] : [[attribute, attributeScalar, optionalAttribute, authoredStyle]])]);
    const proof = sha256_sync(JSON.stringify([declaration.part, declaration.local, declaration.qualifier,
      application.key, normalized, fallback, occurrenceOwned ? [] : presentation]));
    return {proof, captured};
  });
}
