import type { HsonDataValue } from "../data/hson-data.js";
import type {
  LocusActionTerminalOutcome,
  LocusClientActionMessage,
  LocusClientActionResult,
  LocusConnectionContext,
  LocusDisposer,
} from "../../types/locus.types.js";
import { current_locus_action_authorization, type LocusActionAuthorizationResult } from "./locus.action-authorization.js";
import type { LocusActionDedupeStore } from "./locus.actions.js";
import { make_locus_action_response } from "./locus.action-response.js";

/** The queued operation closes over the validated definition, origin and exact input. */
export type LocusAggregateAdmittedAction = Readonly<{
  ok: true;
  payload: HsonDataValue | undefined;
  redactExecutionFailure?: true;
  acquireBindingWork?: () => LocusDisposer;
  authorize?: () => LocusActionAuthorizationResult | Promise<LocusActionAuthorizationResult>;
  run: () => Promise<Readonly<{ result: HsonDataValue | undefined; completionRev: number }>>;
}>;

export type LocusAggregateValidatedAction =
  | LocusAggregateAdmittedAction
  | Readonly<{ ok: false; code: string; message: string }>;

/** Internal authority capture installed only by the owning aggregate Locus runtime. */
export type LocusAggregateActionAuthorityInternals = Readonly<{
  actionRequests: () => LocusActionDedupeStore;
  currentSeq: () => number;
  headRev: () => number;
  executeAction: (
    admitted: LocusAggregateAdmittedAction,
  ) => Promise<LocusActionTerminalOutcome>;
  acquireActionActivity: () => LocusDisposer;
}>;

export type LocusAggregateExternalActionAttempt = Readonly<{
  message: LocusClientActionMessage;
  receiptScope?: string | undefined;
  connection?: LocusConnectionContext;
  attachmentCurrent: () => boolean;
  validateAction: () => LocusAggregateValidatedAction;
  application?: Readonly<{
    isAccepting: () => boolean;
    track: () => LocusDisposer;
    holdSession: () => LocusDisposer | undefined;
  }>;
}>;

function rejectionResponse(
  authority: LocusAggregateActionAuthorityInternals,
  message: LocusClientActionMessage,
  code: string,
  errorMessage: string,
  stable: boolean,
): LocusClientActionResult {
  return Object.freeze({
    type: "error",
    id: message.id,
    ...(message.requestId === undefined ? {} : { requestId: message.requestId }),
    ...(message.attemptId === undefined ? {} : { attemptId: message.attemptId }),
    ok: false,
    seq: authority.currentSeq(),
    completionRev: authority.headRev(),
    ...(stable ? { delivery: "rejected" as const } : {}),
    error: Object.freeze({ code, message: errorMessage }),
  });
}

/** Capture identity before reading the caller's payload or doing attachment work. */
export function capture_locus_action_message(message: LocusClientActionMessage): LocusClientActionMessage {
  const { id, name, ...fields } = message;
  return Object.freeze({ ...fields, id, name });
}

type ActionAttemptResult = Readonly<{ response: LocusClientActionResult; settled: boolean }>;

/** Authority-owned admission for one decoded remote action attempt. */
export async function admit_locus_aggregate_external_action(
  authority: LocusAggregateActionAuthorityInternals,
  attempt: LocusAggregateExternalActionAttempt,
): Promise<ActionAttemptResult> {
  const { message } = attempt;
  const stable = message.requestId !== undefined && message.clientId !== undefined;
  const reject = (code: string, detail: string): ActionAttemptResult =>
    ({ response: rejectionResponse(authority, message, code, detail, stable), settled: false });
  const settle = (response: LocusClientActionResult): ActionAttemptResult => ({ response, settled: true });
  const rejectStaleAttachment = () => reject("LOCUS_SESSION_ATTACHMENT_FENCED",
    "Locus session attachment is no longer authoritative.");
  const rejectClosedApplication = () => reject("LOCUS_ACTION_FORBIDDEN",
    "The owning application is unavailable.");
  if (!attempt.attachmentCurrent()) return rejectStaleAttachment();
  const application = attempt.application;
  if (application !== undefined && !application.isAccepting()) return rejectClosedApplication();
  const releaseAdmission = application?.track();
  try {
    const validated = attempt.validateAction();
    if (!validated.ok) return reject(validated.code, validated.message);

    // Data reflection may have closed the application or fenced the attachment.
    if (!attempt.attachmentCurrent()) return rejectStaleAttachment();
    if (application !== undefined && !application.isAccepting()) return rejectClosedApplication();

    const authorization = validated.authorize?.();
    const authorized = authorization instanceof Promise ? await authorization : authorization;
    if (!attempt.attachmentCurrent()) return rejectStaleAttachment();
    if (application !== undefined && !application.isAccepting()) return rejectClosedApplication();
    if (authorized !== undefined) {
      const current = current_locus_action_authorization(authorized);
      if (!current.ok) return reject(current.code, current.message);
    }

    // The first new receipt reserves execution synchronously. Keep its
    // application work alive even if the initiating attempt cannot settle.
    const acquireExecutionActivity = () => {
      const releaseBinding = validated.acquireBindingWork?.();
      const releaseSession = application?.holdSession();
      const releaseExecution = application?.track();
      const releaseActivity = authority.acquireActionActivity();
      return () => {
        releaseBinding?.();
        releaseSession?.();
        releaseActivity();
        releaseExecution?.();
      };
    };
    const run = () => authority.executeAction(validated);
    if (!stable) {
      const releaseActivity = acquireExecutionActivity();
      return run().then(outcome => settle(make_locus_action_response(message.id, outcome))).finally(releaseActivity);
    }

    return authority.actionRequests().execute({
      clientId: message.clientId,
      requestId: message.requestId,
      ownerPrincipalId: attempt.connection?.principalId,
      receiptScope: attempt.receiptScope,
      actionName: message.name,
      payload: validated.payload,
      retry: message.retry === true,
      acquireExecutionActivity,
      run,
    }).then(result => result.ok
      ? settle(make_locus_action_response(message.id, result.outcome, message.requestId, result.delivery, message.attemptId))
      : reject(result.code, result.message));
  } finally {
    // Return the settlement Promise so admission relinquishes its separate hold
    // after submitting the operation, even if the request is still pending.
    releaseAdmission?.();
  }
}
