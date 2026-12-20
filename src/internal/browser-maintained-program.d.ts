import type { OrderedProjectedValue } from "../core/ordered-projected-value.js";
import type { BrowserMaintainedEvaluation, BrowserMaintainedProgram, ResidualReference } from "./browser-maintained-program.types.js";

export type { BrowserMaintainedEvaluation, BrowserMaintainedProgram, MaintainedRole, ResidualPredicate, ResidualReference } from "./browser-maintained-program.types.js";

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
