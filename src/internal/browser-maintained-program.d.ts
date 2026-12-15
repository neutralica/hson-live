import type { OrderedProjectedValue } from "../core/ordered-projected-value.js";
import type { DeclarativeDataQualifier } from "./declarative-data-qualifier.js";

export type MaintainedRole = readonly [path: readonly number[], tag: string, id: string];
export type ResidualReference = readonly [slot: number, path: readonly (string | number)[]];
export type BrowserMaintainedEvaluation = readonly [
  inputs: readonly (readonly [MaintainedRole, boolean])[],
  queries: readonly (readonly [
    locals: readonly (readonly [DeclarativeDataQualifier, ResidualReference])[],
    result: readonly ["value", ResidualReference] | readonly ["pick", ResidualReference, number, number]
      | readonly ["index", ResidualReference, ResidualReference],
    fallback: ResidualReference | null,
  ])[],
  uses: readonly (readonly [MaintainedRole, string | null, ResidualReference, boolean, "str" | "num" | "bool" | null])[],
  writes: readonly number[],
  current: boolean,
];
export type BrowserMaintainedProgram = readonly [...BrowserMaintainedEvaluation, authorityTextProofs: readonly string[]];
export function browserMaintainedProgram(input: unknown): BrowserMaintainedProgram;
export function evaluateBrowserQueries(program: BrowserMaintainedEvaluation | BrowserMaintainedProgram, inputs: readonly (OrderedProjectedValue | undefined)[],
  local: OrderedProjectedValue | undefined): Readonly<{
    results: readonly (OrderedProjectedValue | undefined)[];
    failed: readonly boolean[];
    read(reference: ResidualReference): OrderedProjectedValue | undefined;
  }>;
