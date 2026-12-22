import { hson_data_from_value, type HsonDataValue } from "../api/data/hson-data.js";
import { is_ordered_projected_object, type OrderedProjectedValue } from "../core/ordered-projected-value.js";
import type { Primitive } from "../core/types.js";
import { resolve_executable_operand, type ExecutableApplication } from "./executable-application.js";

export type ExecutableDataType = "data" | "str" | "num" | "bool" | "null"
  | { readonly exact: Primitive }
  | { readonly array: ExecutableDataType }
  | { readonly tuple: readonly ExecutableSlot[] }
  | { readonly object: readonly ExecutableSlot[] }
  | { readonly union: readonly ExecutableDataType[] };

export type ExecutableSlot = Readonly<{ name: string; type: ExecutableDataType; optional?: true }>;
export type ExecutableParameter = ExecutableSlot & Readonly<{ exactData?: true }>;
export type ExecutableSignature = Readonly<{
  parameters: readonly ExecutableParameter[];
  result: ExecutableDataType;
  successive: boolean;
}>;

export function qualifyExecutableSignature(signature: ExecutableSignature): void {
  const check = (valid: unknown) => { if (!valid) throw new TypeError("Invalid executable signature."); };
  const object = (value: unknown, keys: readonly string[]) => typeof value === "object" && value !== null && !Array.isArray(value)
    && Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value, key));
  const boundedArray = (value: unknown, limit: number) => Array.isArray(value) && value.length <= limit;
  let remaining = 1024;
  const visit = (type: ExecutableDataType, depth: number) => {
    check(--remaining >= 0 && depth <= 32);
    if (typeof type === "string") {
      check(["data", "str", "num", "bool", "null"].includes(type));
      return;
    }
    check(type !== null && typeof type === "object");
    if ("exact" in type) {
      check(object(type, ["exact"]) && (type.exact === null || typeof type.exact === "string"
        || typeof type.exact === "boolean" || typeof type.exact === "number" && Number.isFinite(type.exact)));
    } else if ("array" in type) {
      check(object(type, ["array"]));
      visit(type.array, depth + 1);
    } else if ("union" in type) {
      check(object(type, ["union"]) && boundedArray(type.union, 64) && type.union.length > 0);
      for (const member of type.union) visit(member, depth + 1);
    } else {
      const key = "object" in type ? "object" : "tuple";
      const slots = "object" in type ? type.object : type.tuple;
      check(object(type, [key]) && boundedArray(slots, 256));
      const names = new Set<string>();
      for (const slot of slots) {
        check(object(slot, ["name", "type", ...(slot?.optional === true ? ["optional"] : [])])
          && typeof slot.name === "string" && !names.has(slot.name));
        names.add(slot.name);
        visit(slot.type, depth + 1);
      }
    }
  };
  check(object(signature, ["parameters", "result", "successive"]));
  check(boundedArray(signature.parameters, 64) && typeof signature.successive === "boolean");
  for (const parameter of signature.parameters) {
    check(object(parameter, ["name", "type", ...(parameter?.optional === true ? ["optional"] : []),
      ...(parameter?.exactData === true ? ["exactData"] : [])]) && typeof parameter.name === "string");
    visit(parameter.type, 0);
  }
  visit(signature.result, 0);
}

export function is_executable_data(type: ExecutableDataType, value: OrderedProjectedValue): boolean {
  if (typeof type === "string") {
    switch (type) {
      case "data": return true;
      case "str": return typeof value === "string";
      case "num": return typeof value === "number" && Number.isFinite(value);
      case "bool": return typeof value === "boolean";
      case "null": return value === null;
    }
  }
  if ("exact" in type) return Object.is(type.exact, value);
  if ("union" in type) return type.union.some(member => is_executable_data(member, value));
  if ("array" in type) return Array.isArray(value) && value.every(item => is_executable_data(type.array, item));
  if ("tuple" in type) return Array.isArray(value) && value.length <= type.tuple.length && type.tuple.every((slot, index) =>
    index >= value.length ? slot.optional === true : is_executable_data(slot.type, value[index]));
  if (!is_ordered_projected_object(value)) return false;
  const fields = new Map(value.entries);
  return type.object.every(slot => {
    const member = fields.get(slot.name);
    return member === undefined ? slot.optional === true : is_executable_data(slot.type, member);
  });
}

export function qualify_executable_application(application: ExecutableApplication, signature: ExecutableSignature): void {
  report_executable_application_issues(application, signature, message => { throw new TypeError(message); });
}

/** Shared application checks. Admission stops at its first reported failure. */
export function report_executable_application_issues(application: ExecutableApplication, signature: ExecutableSignature,
  report: (message: string, range: Readonly<{start: number; end: number}>) => void): void {
  for (let index = signature.parameters.length; index < application.operands.length; index++) {
    const operand = application.operands[index]!;
    report(`Extra argument for ${application.key} at offset ${operand.start}.`, operand);
  }
  for (const [index, parameter] of signature.parameters.entries()) {
    const operand = application.operands[index];
    if (operand === undefined && !parameter.optional) {
      report(`Missing argument ${parameter.name} for ${application.key} at offset ${application.closeArguments}.`,
        {start: application.closeArguments, end: application.closeArguments + 1});
    }
    if (operand?.kind === "lexical" && operand.reference.optional && !parameter.optional) {
      report(`Optional read requires an optional parameter at offset ${operand.start}.`, operand);
    }
    if (operand?.kind === "value" && operand.value.slots.length === 0 && !is_executable_data(parameter.type, operand.value.shape)) {
      report(`Invalid argument ${parameter.name} for ${application.key} at offset ${operand.start}.`, operand);
    }
  }
  if (application.fallback !== undefined && !is_executable_data(signature.result, application.fallback)) {
    report(`The OR fallback does not satisfy the return type of ${application.key}.`, application);
  }
}

export function executable_arguments(application: ExecutableApplication, signature: ExecutableSignature,
  read: Parameters<typeof resolve_executable_operand>[1]): readonly unknown[] | undefined {
  const result: Array<HsonDataValue | ReturnType<HsonDataValue["materialize"]> | undefined> = [];
  for (const [index, operand] of application.operands.entries()) {
    const parameter = signature.parameters[index];
    if (parameter === undefined) throw new TypeError(`Unqualified argument for ${application.key}.`);
    const value = resolve_executable_operand(operand, read);
    if (value === undefined) {
      // Missing maintained inputs block the attempt. Only a written optional
      // lexical read can use an optional slot without a present value.
      if (!parameter.optional || operand.kind !== "lexical" || !operand.reference.optional) return undefined;
      result.push(undefined);
      continue;
    }
    if (!is_executable_data(parameter.type, value)) {
      throw new TypeError(`Invalid argument ${parameter.name} for ${application.key} at offset ${operand.start}.`);
    }
    const exact = hson_data_from_value(value);
    result.push(parameter.exactData ? exact : exact.materialize());
  }
  return result;
}
