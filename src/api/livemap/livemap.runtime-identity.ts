import type { HsonNode } from "../../core/types.js";

/** Internal participant in one synchronous map-local identity transaction. */
export type LiveMapRuntimeIdentityReservation = Readonly<{
  apply: () => unknown;
  rollback: () => void;
  release: () => void;
}>;

export type LiveMapRuntimeIdentityParticipant = Readonly<{
  documentPosition?: Readonly<{ revision: number; root: HsonNode }>;
  preflight: () => LiveMapRuntimeIdentityReservation;
  realize: () => void;
  rollbackRealization: () => void;
}>;
