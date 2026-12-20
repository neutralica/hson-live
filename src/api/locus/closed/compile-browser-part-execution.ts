import type { PartOperand } from "../../livemap/livemap.part-operand.js";
import type { PartExecutionSite, PartExecutionDeclaration } from "../../livemap/livemap.document.composition.js";
import { part_execution_evidence } from "../../livemap/livemap.part-execution-evidence.js";
import type { ExecutableSignature } from "../../../internal/executable-signature.js";
import { qualify_executable_application } from "../../../internal/executable-signature.js";
import type { BrowserPartExecution, BrowserPartOperand } from "../../../internal/browser-part-execution.js";
import type { MaintainedChoice } from "../../../internal/maintained-choice.js";
import { emit_ordered_json } from "../../../core/exact-data-codec.js";
import type { ExecutableRead } from "../../transform/parsers/tokenize-hson.js";

export function compileBrowserPartExecution<Source>(sites: readonly PartExecutionSite[],
  infer: (name: string) => ExecutableSignature, source: (value: MaintainedChoice, events: Extract<import("../../livemap/livemap.document.composition.js").PartExecutionInput, {kind: "maintained"}>["events"]) => Source, visitor = false, boundSource?: (value: PartOperand) => Source): readonly BrowserPartExecution<Source>[] {
  const order = new Map<PartExecutionDeclaration, number>(sites.map(({declaration}, index) => [declaration, index]));
  const evidence = part_execution_evidence(sites);
  return sites.map(({owner, declaration, text}, index) => {
    const {application, qualifier, local} = declaration;
    const signature = infer(application.key);
    qualify_executable_application(application, signature);
    let captures = 0;
    function read(operand: ExecutableRead): BrowserPartOperand<Source> {
      const binding = declaration.reads.get(operand);
      if (binding === undefined || binding.kind === "opaque") throw new TypeError("Part executable input lacks an authorized source.");
      if (binding.kind === "captured") return ["capture", captures++];
      if (binding.kind === "maintained") {
        if (binding.bound !== undefined && boundSource !== undefined) return ["source", boundSource(binding.bound)];
        const choice = binding.choice;
        if (visitor && binding.events === undefined && choice.library === "item") {
          if (choice.member !== undefined || choice.alternatives?.length) {
            throw new TypeError("A visitor Part executable item operand requires a direct item path.");
          }
          return ["item", choice.path];
        }
        return ["source", source(choice, binding.events)];
      }
      if (binding.kind === "bound") {
        if (boundSource === undefined) throw new TypeError("Part executable input requires a fixed hosted operand receiver.");
        return ["source", boundSource(binding.operand)];
      }
      const producer = order.get(binding.result.declaration);
      if (producer === undefined || producer >= index) throw new Error("Part executable input is outside its reviewed lexical scope.");
      return ["result", producer, binding.result.path];
    }
    const operands = application.operands.map((operand): BrowserPartOperand<Source> => {
      if (operand.kind !== "value") return read(operand);
      const shape = emit_ordered_json(operand.value.shape);
      return operand.value.slots.length ? ["construct", shape, operand.value.slots.map(({path, operand}) => [path, read(operand)] as const)]
        : ["literal", shape];
    });
    const optional = application.operands.flatMap((operand, ordinal) =>
      operand.kind === "lexical" && operand.reference.optional ? [ordinal] : []);
    return {owner, local, name: application.key, signature, qualifier, operands, captures, optional, proof: evidence[index]!.proof,
      text: text.map(({path, result, literals}) => literals === undefined ? [path, result.path] : [path, result.path, literals])};
  });
}
