import type { OrderedProjectedValue } from "../core/ordered-projected-value.js";
import type { DeclarativeDataQualifier } from "./declarative-data-qualifier.js";

export type MaintainedRole = readonly [path: readonly number[], tag: string, id: string];
export type ResidualReference = readonly [slot: number, path: readonly (string | number)[]];
export type ResidualPredicate = number | string | ResidualReference;
export type BrowserMaintainedEvaluation = readonly [
  inputs: readonly (readonly [MaintainedRole, boolean])[],
  queries: readonly (readonly [
    locals: readonly (readonly [DeclarativeDataQualifier, ResidualReference])[],
    result: readonly ["value", ResidualReference] | readonly ["pick", ResidualReference, ResidualPredicate, ResidualPredicate]
      | readonly ["index", ResidualReference, ResidualReference]
      | readonly ["choose", readonly ResidualReference[]]
      | readonly ["copy", readonly (readonly [string, ResidualReference])[]] | readonly ["literal", string],
    fallback: ResidualReference | null,
  ])[],
  uses: readonly (readonly [MaintainedRole, string | null, ResidualReference, boolean, "str" | "num" | "bool" | null, "omit"?])[],
  writes: readonly number[],
  current: boolean,
];
export type BrowserMaintainedProgram = readonly [...BrowserMaintainedEvaluation, authorityTextProofs: readonly string[]];
export const invalidBrowserQueryValue: unique symbol;
export function browserMaintainedProgram(input: unknown): BrowserMaintainedProgram;
export function evaluateBrowserQueries(program: BrowserMaintainedEvaluation | BrowserMaintainedProgram, inputs: readonly (OrderedProjectedValue | undefined | typeof invalidBrowserQueryValue)[],
  local: OrderedProjectedValue | undefined): Readonly<{
    results: readonly (OrderedProjectedValue | undefined)[];
    failed: readonly boolean[];
    invalid: readonly boolean[];
  presentation(reference: ResidualReference): {value: OrderedProjectedValue | undefined; invalid: boolean};
  read(reference: ResidualReference): OrderedProjectedValue | undefined;
  }>;
