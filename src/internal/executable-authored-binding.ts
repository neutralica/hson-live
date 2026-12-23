import { executable_application_reads, type ExecutableApplication } from "./executable-application.js";
import { check_executable_invocation, type ExecutableBinding, type ExecutableDefinition, type ExecutableInvocation } from "./executable-invocation.js";
import { qualify_executable_application } from "./executable-signature.js";
import type { ExecutableRead } from "../api/transform/parsers/tokenize-hson.js";

export function bind_authored_executable(application: ExecutableApplication, definition: ExecutableDefinition | undefined,
  resolve: (read: ExecutableRead) => ExecutableBinding): ExecutableInvocation {
  if (definition === undefined) throw new TypeError(`Unlinked executable ${application.key}.`);
  qualify_executable_application(application, definition.signature);

  const positions = new Map<ExecutableRead, number>();
  const reads: ExecutableBinding[] = [];
  for (const read of executable_application_reads(application)) {
    const binding = resolve(read);
    const existing = positions.get(read);
    if (existing === undefined) positions.set(read, reads.push(binding) - 1);
    else reads[existing] = binding;
  }
  const operands = application.operands.map(operand => {
    const offset = operand.start;
    if (operand.kind !== "value") {
      return {offset, read: positions.get(operand)!, optional: operand.kind === "lexical" && operand.reference.optional};
    }
    const {shape, slots} = operand.value;
    if (slots.length === 0) return {offset, value: shape};
    return {offset, construction: {shape, slots: slots.map(({path, operand: read}) => ({path, operand: positions.get(read)!}))}};
  });
  return check_executable_invocation(application.key, definition, operands, reads);
}
