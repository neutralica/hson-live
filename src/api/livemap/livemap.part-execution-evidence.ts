import { part_operand_evidence } from "./livemap.part-operand.js";
import type { PartExecutionSite, PartExecutionDeclaration } from "./livemap.document.composition.js";
import { sha256_sync } from "../../core/sha256-sync.js";
import { emit_ordered_json } from "../../core/exact-data-codec.js";
import { maintained_choice_address, lower_maintained_choice } from "../../internal/maintained-choice.js";
import type { ExecutableRead } from "../transform/parsers/tokenize-hson.js";

export function part_execution_evidence(sites: readonly PartExecutionSite[], occurrenceOwned = false) {
  const order = new Map<PartExecutionDeclaration, number>(sites.map(({declaration}, index) => [declaration, index]));
  return sites.map(({owner, declaration, text}) => {
    const captured: (string | null)[] = [];
    const input = (read: ExecutableRead) => {
      const selected = declaration.reads.get(read);
      if (selected === undefined) throw new Error("Unavailable authored Part executable operand.");
      switch (selected.kind) {
        case "captured": {
          const index = captured.length;
          captured.push(selected.value === undefined ? null : emit_ordered_json(selected.value));
          return ["capture", index];
        }
        case "maintained": return occurrenceOwned && selected.bound !== undefined ? ["bound", part_operand_evidence(selected.bound)] : ["maintained", maintained_choice_address(selected.choice), ...(selected.events === undefined ? []
          : [[...selected.events].map(([reference, site]) => [reference.start, site.authoredPart, site.attachment])])];
        case "bound": return ["bound", part_operand_evidence(selected.operand)];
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
    const proof = sha256_sync(JSON.stringify([declaration.part, declaration.local, declaration.qualifier,
      application.key, normalized, fallback, text.map(({path, result, literals}) => [path.slice(owner.length), result.path, ...(literals === undefined ? [] : [literals])])]));
    return {proof, captured};
  });
}
