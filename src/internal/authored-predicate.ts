import type { Primitive } from "../core/types.js";
import type { PartReference, ReferenceSegment } from "./part-placeholder.js";

export type PredicateOperand = Readonly<{ kind: "reference"; reference: PartReference }>
  | Readonly<{ kind: "scalar"; value: Primitive }>;

export type PredicateRole = "left" | "right";
export type PredicateRange = Readonly<{ start: number; end: number }>;
export type PredicateSource = Readonly<{ owner: PredicateRange } & (
  | ({ role: "open" | "close" } & PredicateRange)
  | ({ role: "operator"; confirmed: boolean } & PredicateRange)
  | ({ role: PredicateRole; occupancy: "empty" | "occupied"; confirmed: boolean;
      operand?: PredicateOperand; segments?: readonly PredicateReferenceSegment[] } & PredicateRange)
)>;
export type PredicateReferenceSegment = PredicateRange & Readonly<{ kind: ReferenceSegment; closed?: boolean }>;
