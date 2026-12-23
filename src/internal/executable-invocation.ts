import { admit_data_input, hson_data_from_value, hson_data_value } from "../api/data/hson-data.js";
import type { OrderedProjectedValue } from "../core/ordered-projected-value.js";
import { construct_data, type DataConstruction } from "./data-construction.js";
import { is_executable_data, type ExecutableDataType, type ExecutableSignature } from "./executable-signature.js";

export type ExecutableDefinition = Readonly<{
  signature: ExecutableSignature;
  invoke: (...args: readonly unknown[]) => unknown;
}>;
export type ExecutableDestination = Readonly<{ library: string; key: string }>;
type Sample = Readonly<{
  value?: OrderedProjectedValue;
  producers: readonly ExecutableDestination[];
  provenance?: readonly object[];
}>;
export type ExecutableBinding = Readonly<{ producers: readonly ExecutableDestination[] }> & (
  Readonly<{ read(): OrderedProjectedValue | undefined }> | Readonly<{ sample(): Sample | undefined }>
);
type Argument = Readonly<{ offset?: number }> & (
  Readonly<{value: OrderedProjectedValue}> | Readonly<{read: number; optional?: boolean}>
  | Readonly<{construction: DataConstruction<number>}>
);

/** The admitted invocation refers to its ordered sample slots. */
export function check_executable_invocation(name: string, definition: ExecutableDefinition,
  operands: readonly Argument[], reads: readonly ExecutableBinding[]) {
  if (operands.length > definition.signature.parameters.length) {
    throw new TypeError(`Extra argument for ${name}.`);
  }
  for (const [index, parameter] of definition.signature.parameters.entries()) {
    const operand = operands[index];
    if (operand === undefined ? !parameter.optional : "read" in operand && operand.optional && !parameter.optional) {
      throw new TypeError(`Missing required argument ${parameter.name} for ${name}.`);
    }
    if (operand !== undefined && "value" in operand && !is_executable_data(parameter.type, operand.value)) {
      throw new TypeError(invalid_argument(name, parameter.name, operand.offset));
    }
  }
  return {
    name, definition, reads,
    arguments(inputs: readonly (OrderedProjectedValue | undefined)[]): readonly unknown[] | undefined {
      const result: unknown[] = [];
      for (const [index, operand] of operands.entries()) {
        const parameter = definition.signature.parameters[index]!;
        const value = "value" in operand ? operand.value : "read" in operand ? inputs[operand.read]
          : construct_data(operand.construction, read => inputs[read]);
        if (value === undefined) {
          if (!parameter.optional || !("read" in operand && operand.optional)) return;
          result.push(undefined);
          continue;
        }
        if (!is_executable_data(parameter.type, value)) {
          throw new TypeError(invalid_argument(name, parameter.name, operand.offset));
        }
        result.push(materialize_executable_argument(value, parameter.exactData));
      }
      return result;
    },
  };
}

function invalid_argument(name: string, parameter: string, offset?: number): string {
  return `Invalid argument ${parameter} for ${name}${offset === undefined ? "" : ` at offset ${offset}`}.`;
}

export type ExecutableInvocation = ReturnType<typeof check_executable_invocation>;

export function bind_positional_executable(name: string, definition: ExecutableDefinition,
  operands: readonly (Readonly<{value: OrderedProjectedValue}> | (ExecutableBinding & Readonly<{optional?: boolean}>))[]): ExecutableInvocation {
  const reads: ExecutableBinding[] = [];
  const args = operands.map(operand => {
    if ("value" in operand) return operand;
    const read = reads.push(operand) - 1;
    return {read, optional: operand.optional === true};
  });
  return check_executable_invocation(name, definition, args, reads);
}

export function materialize_executable_argument(value: OrderedProjectedValue, exactData?: true) {
  const exact = hson_data_from_value(value);
  return exactData ? exact : exact.materialize();
}

/** Normalize an untrusted return and retain its exact Data for any owner that publishes it. */
export function admit_executable_result(type: ExecutableDataType, value: unknown) {
  const exact = admit_data_input(value);
  return is_executable_data(type, hson_data_value(exact)) ? exact : undefined;
}
