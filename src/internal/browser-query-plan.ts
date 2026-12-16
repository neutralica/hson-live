import type { AuthoredPathPart } from "./maintained-reference.js";
import { is_maintained_definition_name } from "./maintained-reference.js";

export type BrowserQueryInput = Readonly<{ kind: "data" | "query"; name: string;
  path: readonly AuthoredPathPart[]; libraries: readonly string[] }>;
type Operand = string | readonly [number] | readonly [number, "answer"];
export type BrowserQueryPlan = Readonly<{
  scope: string;
  inputs: readonly BrowserQueryInput[];
  sites: readonly Readonly<{library: string; key: string; name: string; operands: readonly Operand[]}>[];
  outputs: readonly Readonly<{path: readonly number[]; source: number; proof: string}>[];
}>;

export function qualifyBrowserQueryPlan(plan: BrowserQueryPlan): void {
  const check = (ok: unknown) => { if (!ok) throw new TypeError("Invalid hosted scalar Query plan."); };
  const exact = (value: object, keys: readonly string[]) => value !== null && typeof value === "object"
    && Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value, key));
  const count = (n: number) => Number.isSafeInteger(n) && n >= 0 && !Object.is(n, -0);
  const name = (value: string) => typeof value === "string" && is_maintained_definition_name(value);
  const qualified = (value: string) => typeof value === "string" && value.split("/").length === 2 && value.split("/").every(name);
  check(exact(plan, ["scope", "inputs", "sites", "outputs"]) && name(plan.scope)
    && Array.isArray(plan.inputs) && plan.inputs.length <= 32
    && Array.isArray(plan.sites) && plan.sites.length > 0 && plan.sites.length <= 32
    && Array.isArray(plan.outputs) && plan.outputs.length > 0 && plan.outputs.length <= 256);
  for (const input of plan.inputs) {
    check(exact(input, ["kind", "name", "path", "libraries"])
      && (input.kind === "data" ? name(input.name) : input.kind === "query" && qualified(input.name))
      && Array.isArray(input.path) && input.path.length <= 64 && input.path.every(part =>
        typeof part === "string" ? part.length <= 2048 : count(part))
      && Array.isArray(input.libraries) && input.libraries.length <= 32 && input.libraries.every(name));
    Object.freeze(input.libraries);
    Object.freeze(input.path);
    Object.freeze(input);
  }
  const sites = new Set<string>(), paths = new Set<string>();
  for (const [index, site] of plan.sites.entries()) {
    const address = `${site.library}/${site.key}`;
    check(exact(site, ["library", "key", "name", "operands"]) && qualified(address) && name(site.name) && !sites.has(address)
      && Array.isArray(site.operands) && site.operands.length <= 16);
    for (const operand of site.operands) {
      check(typeof operand === "string" ? operand.length <= 65536 : Array.isArray(operand) && count(operand[0])
        && (operand.length === 1 ? operand[0] < plan.inputs.length : operand.length === 2 && operand[1] === "answer" && operand[0] < index));
      if (Array.isArray(operand)) Object.freeze(operand);
    }
    sites.add(address);
    Object.freeze(site.operands);
    Object.freeze(site);
  }
  for (const output of plan.outputs) {
    const path = JSON.stringify(output.path);
    check(exact(output, ["path", "source", "proof"]) && Array.isArray(output.path) && output.path.length > 0
      && output.path.length <= 64 && output.path.every(count) && !paths.has(path)
      && count(output.source) && output.source < plan.sites.length && /^[a-f\d]{64}$/u.test(output.proof));
    paths.add(path);
    Object.freeze(output.path);
    Object.freeze(output);
  }
  Object.freeze(plan.inputs);
  Object.freeze(plan.sites);
  Object.freeze(plan.outputs);
  Object.freeze(plan);
}

export function isBrowserQueryInputs(input: unknown): input is readonly (string | null)[] {
  if (!Array.isArray(input) || input.length > 32) return false;
  let total = 0;
  return input.every(value => value === null || typeof value === "string" && value.length <= 65536 && (total += value.length) <= 262144);
}
