import type {
  LocusActionDelivery,
  LocusActionTerminalOutcome,
  LocusServerAckMessage,
  LocusServerErrorMessage,
} from "../../types/locus.protocol.types.js";

/** A correlated finite reply includes the authoritative completion position. */
export type LocusActionResponse =
  | (LocusServerAckMessage & Required<Pick<LocusServerAckMessage, "completionRev">>)
  | (LocusServerErrorMessage & Required<Pick<LocusServerErrorMessage, "id" | "ok" | "completionRev">>);

/** Shared terminal response construction for Locus Action submission. */
export function make_locus_action_response(
  id: string, outcome: LocusActionTerminalOutcome, requestId?: string,
  delivery?: LocusActionDelivery, attemptId?: string,
): LocusActionResponse {
  if (outcome.state === "succeeded") {
    return {
      type: "ack", id, ok: true, seq: outcome.seq, completionRev: outcome.completionRev,
      ...(requestId ? { requestId } : {}), ...(attemptId ? { attemptId } : {}),
      ...(delivery ? { delivery } : {}), ...(outcome.result !== undefined ? { result: outcome.result } : {}),
    };
  }
  return {
    type: "error", id, ok: false, seq: outcome.seq, completionRev: outcome.completionRev,
    ...(requestId ? { requestId } : {}), ...(attemptId ? { attemptId } : {}),
    ...(delivery ? { delivery } : {}), error: outcome.error,
  };
}
