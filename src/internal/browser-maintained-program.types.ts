import type { DeclarativeDataQualifier } from "./declarative-data-qualifier.js";

export type MaintainedRole = readonly [path: readonly number[], tag: string, id: string];
export type ResidualReference = readonly [slot: number, path: readonly (string | number)[]];
export type ResidualInitializer = ResidualReference | Readonly<{interpolate: readonly (string | ResidualReference)[]}>;
export type ResidualPredicate = number | string | ResidualReference;
export type BrowserMaintainedEvaluation = readonly [
  inputs: readonly (readonly [MaintainedRole, boolean])[],
  queries: readonly (readonly [
    locals: readonly (readonly [DeclarativeDataQualifier, ResidualInitializer])[],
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
