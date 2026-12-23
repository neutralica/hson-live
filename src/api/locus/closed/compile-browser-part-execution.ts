import { part_operand_results, type PartOperand } from "../../livemap/livemap.part-operand.js";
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
    const partSource = (choice: MaintainedChoice, events?: Parameters<typeof source>[1]): BrowserPartOperand<Source> => {
      if (visitor && events === undefined && choice.library === "item") {
        if (choice.member !== undefined || choice.alternatives?.length) {
          throw new TypeError("A visitor Part executable item operand requires a direct item path.");
        }
        return ["item", choice.path];
      }
      return ["source", source(choice, events)];
    };
    function derived(operand: PartOperand, presentation = false): BrowserPartOperand<Source> {
      const lower = (child: PartOperand) => derived(child, presentation);
      switch (operand.kind) {
        case "absent": return ["absent"];
        case "literal": return operand.captured ? ["capture", captures++] : ["literal", emit_ordered_json(operand.value)];
        case "choice": return partSource(operand.choice, operand.events);
        case "result": {
          const producer = order.get(operand.result.declaration);
          if (producer === undefined || producer >= index + Number(presentation)) {
            throw new TypeError("Part executable result is outside its reviewed lexical scope.");
          }
          return presentation && operand.baseline !== undefined
            ? ["result", producer, operand.result.path, lower(operand.baseline)] : ["result", producer, operand.result.path];
        }
        case "project": return ["project", lower(operand.operand), operand.reference.path,
          operand.optional ? "optional" : operand.optionalBase ? "optional-base" : "required"];
        case "qualify": return ["qualify", lower(operand.operand), operand.qualifier, operand.optional === true];
        case "fallback": return ["fallback", lower(operand.operand), emit_ordered_json(operand.value)];
        case "interpolate": {
          let start = 0;
          const fragments: (string | BrowserPartOperand<Source>)[] = [];
          for (const slot of operand.slots) {
            fragments.push(operand.text.slice(start, slot.start), lower(slot.operand));
            start = slot.end;
          }
          fragments.push(operand.text.slice(start));
          return ["interpolate", fragments];
        }
        case "construct": return ["construct", emit_ordered_json(operand.construction.shape),
          operand.construction.slots.map(({path, operand}) => [path, lower(operand)] as const)];
      }
    }
    function read(operand: ExecutableRead): BrowserPartOperand<Source> {
      const binding = declaration.reads.get(operand);
      if (binding === undefined || binding.kind === "opaque") throw new TypeError("Part executable input lacks an authorized source.");
      if (binding.kind === "captured") return ["capture", captures++];
      if (binding.kind === "maintained") {
        if (binding.bound !== undefined && boundSource !== undefined) return ["source", boundSource(binding.bound)];
        return partSource(binding.choice, binding.events);
      }
      if (binding.kind === "bound") {
        return boundSource !== undefined && part_operand_results(binding.operand).length === 0
          ? ["source", boundSource(binding.operand)] : derived(binding.operand);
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
    const presentation: BrowserPartExecution<Source>["text"] = text.map(({path, result, literals, operand, attribute, attributeScalar, optionalAttribute, authoredStyle}) => operand !== undefined
      ? [path, [], {operand: derived(operand, true), ...(attribute === undefined ? {} : {attribute,
        ...(attributeScalar && {scalar: true}), ...(optionalAttribute && {optional: true}), ...(authoredStyle && {authoredStyle: true})})}]
      : literals === undefined ? [path, result!.path] : [path, result!.path, literals]);
    return {owner, local, name: application.key, signature, qualifier, operands, captures, optional, proof: evidence[index]!.proof, text: presentation};
  });
}
