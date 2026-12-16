import { is_hson_identifier } from "../core/hson-name.js";
import { parse_ordered_json_text } from "../core/exact-data-codec.js";
import { ordered_projected_value_at } from "../core/ordered-projected-value-mutation.js";
import { is_ordered_projected_object } from "../core/ordered-projected-value.js";
import type { BrowserMaintainedProgram, ResidualReference } from "./browser-maintained-program.js";
import { is_executable_data, type ExecutableDataType, type ExecutableSignature } from "./executable-signature.js";

export type BrowserGraphEdit = Readonly<{ name: string; binding: string; source: number; field: string }>;
export type BrowserExecutableGraph = Readonly<{
  library: string;
  initial: string;
  sites: readonly Readonly<{
    key: string;
    name: string;
    signature: ExecutableSignature;
    operands: readonly (ResidualReference | string)[];
  }>[];
  edit?: BrowserGraphEdit;
}>;

function check(value: unknown): asserts value {
  if (!value) throw new TypeError("Invalid authored browser executable graph.");
}

function object(value: unknown, keys: readonly string[]): boolean {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    && Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value, key));
}

function boundedArray(value: unknown, limit: number): boolean {
  return Array.isArray(value) && value.length <= limit;
}

function qualifySignature(signature: ExecutableSignature): void {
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
  for (const parameter of signature.parameters) {
    check(object(parameter, ["name", "type", ...(parameter?.optional === true ? ["optional"] : []),
      ...(parameter?.exactData === true ? ["exactData"] : [])]) && typeof parameter.name === "string");
    visit(parameter.type, 0);
  }
  visit(signature.result, 0);
}

export function qualifyBrowserExecutableGraph(graph: BrowserExecutableGraph, program: BrowserMaintainedProgram): void {
  check(object(graph, ["library", "initial", "sites", ...(graph?.edit === undefined ? [] : ["edit"])])
    && is_hson_identifier(graph.library) && typeof graph.initial === "string" && graph.initial.length <= 262144
    && boundedArray(graph.sites, 64) && graph.sites.length > 0 && program[4]);
  const initial = parse_ordered_json_text(graph.initial);
  check(is_ordered_projected_object(initial));
  const members = new Set(initial.entries.map(([key]) => key));
  const keys = new Set<string>();
  for (const site of graph.sites) {
    check(object(site, ["key", "name", "signature", "operands"]) && is_hson_identifier(site.key)
      && is_hson_identifier(site.name) && !keys.has(site.key) && boundedArray(site.operands, 64)
      && boundedArray(site.signature?.parameters, 64) && typeof site.signature.successive === "boolean");
    qualifySignature(site.signature);
    check(site.operands.length <= site.signature.parameters.length
      && site.signature.parameters.slice(site.operands.length).every(parameter => parameter.optional === true));
    const fallback = ordered_projected_value_at(initial, [site.key]);
    check(fallback !== undefined && is_executable_data(site.signature.result, fallback));
    keys.add(site.key);
  }
  const visiting = new Set<string>(), complete = new Set<string>();
  const local = program[0].length;
  function visit(key: string) {
    if (complete.has(key)) return;
    check(!visiting.has(key));
    visiting.add(key);
    const site = graph.sites.find(site => site.key === key)!;
    for (const [ordinal, operand] of site.operands.entries()) {
      if (typeof operand === "string") {
        check(operand.length <= 262144
          && is_executable_data(site.signature.parameters[ordinal].type, parse_ordered_json_text(operand)));
        continue;
      }
      check(Array.isArray(operand) && operand.length === 2 && Number.isSafeInteger(operand[0])
        && operand[0] >= 0 && operand[0] <= local && Array.isArray(operand[1]) && operand[1].length <= 64
        && operand[1].every(part => typeof part === "string" || Number.isSafeInteger(part) && part >= 0));
      if (operand[0] !== local) continue;
      const [member] = operand[1];
      check(typeof member === "string" && members.has(member));
      if (keys.has(member)) visit(member);
    }
    visiting.delete(key);
    complete.add(key);
  }
  for (const key of keys) visit(key);
  if (graph.edit !== undefined) {
    const edit = graph.edit;
    check(object(edit, ["name", "binding", "source", "field"]) && is_hson_identifier(edit.name)
      && is_hson_identifier(edit.field) && typeof edit.binding === "string" && edit.binding.length <= 16384
      && Number.isSafeInteger(edit.source) && program[0][edit.source] !== undefined
      && !graph.sites.some(site => site.name === edit.name));
  }
}
