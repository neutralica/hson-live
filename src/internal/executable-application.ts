import { tokenize_executable_application, type ExecutableApplicationTokens, type ExecutableRead } from "../api/transform/parsers/tokenize-hson.js";
import { assemble_hson_tokens } from "../api/transform/parsers/assemble-hson-tokens.js";
import { reject_portable_quid_tokens } from "../api/transform/parsers/parse-hson-source.js";
import { canonical_hson_data_from_node } from "../core/hson-data-canonical-codec.js";
import type { AuthoredReference } from "./maintained-reference.js";
import type { OrderedProjectedValue } from "../core/ordered-projected-value.js";
import { check_data_construction, construct_data, type DataConstruction } from "./data-construction.js";

type Range = Readonly<{ start: number; end: number }>;
type ApplicationOperand = Range & (ExecutableRead | Readonly<{ kind: "value"; value: DataConstruction<ExecutableRead> }>);

export type ExecutableApplication = Readonly<Range & {
  key: string;
  keyStart: number;
  keyEnd: number;
  closeArguments: number;
  operands: readonly ApplicationOperand[];
  fallback?: OrderedProjectedValue;
  fallbackReference?: AuthoredReference;
}>;

export function read_executable_application(source: string): ExecutableApplication {
  return lower_executable_application(tokenize_executable_application(source));
}

export function lower_executable_value(operand: Extract<ExecutableApplicationTokens["operands"][number], { kind: "value" }>): DataConstruction<ExecutableRead> {
  reject_portable_quid_tokens(operand.tokens);
  const shape = canonical_hson_data_from_node(assemble_hson_tokens(operand.tokens, attrs => {
    if (attrs.length) throw new TypeError("Executable Data arguments cannot carry attributes or metadata.");
    return { attrs: {}, meta: {} };
  }));
  const result = { shape, slots: operand.slots };
  if (result.slots.length) check_data_construction(result);
  return result;
}

export function lower_executable_application({ operands, fallback, ...site }: ExecutableApplicationTokens): ExecutableApplication {
  return {
    ...site,
    operands: operands.map(operand => operand.kind === "value"
      ? { kind: "value", value: lower_executable_value(operand), start: operand.start, end: operand.end }
      : operand),
    ...(fallback !== undefined ? { fallback: lower_executable_value(fallback).shape } : {}),
  };
}

export function executable_application_reads(application: ExecutableApplication): readonly ExecutableRead[] {
  return application.operands.flatMap(operand => operand.kind === "value"
    ? operand.value.slots.map(slot => slot.operand) : [operand]);
}

export function resolve_executable_operand(operand: ApplicationOperand,
  read: (operand: ExecutableRead) => OrderedProjectedValue | undefined): OrderedProjectedValue | undefined {
  if (operand.kind !== "value") return read(operand);
  return operand.value.slots.length ? construct_data(operand.value, read) : operand.value.shape;
}
