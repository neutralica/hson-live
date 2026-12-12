import type {
  LocusClosedSynchronizationOutput,
  LocusHostedAggregateCanonicalPublication,
  LocusHostedAggregateSynchronizationOutput,
  LocusHostedAggregateSynchronizationRequest,
} from "./locus.aggregate.transport.internal.js";
import type {
  LocusActionPayloads,
  LocusClientActionMessage,
  LocusClientMessage,
  LocusConnectionContext,
  LocusDisposer,
  LocusIncarnationId,
  LocusLogicalMapId,
  LocusServerMessage,
  LocusSessionId,
} from "../../types/locus.types.js";

export type LocusFiniteOperationRequest<TActions extends LocusActionPayloads = LocusActionPayloads> =
  LocusClientActionMessage<TActions> | Extract<LocusClientMessage<TActions>, {
    type: "action-status" | "session-create" | "session-attach" | "session-detach" | "session-goodbye";
  }>;

export type LocusFiniteOperationOutcome = Extract<LocusServerMessage, {
  type: "ack" | "error" | "action-status" | "session-created" | "session-attached"
    | "session-detached" | "session-rejected" | "session-ended";
}>;
export type LocusActionSettlementGuard = Readonly<{
  current: () => boolean;
  authorizeRead: () => Promise<boolean>;
}>;
const actionSettlementGuards = new WeakMap<LocusFiniteOperationOutcome, LocusActionSettlementGuard>();

/** Preserve Locus qualification until the transport finishes authorizing egress. */
export function guard_locus_action_settlement(outcome: LocusFiniteOperationOutcome, guard: LocusActionSettlementGuard): void {
  actionSettlementGuards.set(outcome, guard);
}

export async function authorize_locus_action_settlement(outcome: LocusFiniteOperationOutcome): Promise<boolean> {
  const guard = actionSettlementGuards.get(outcome);
  if (guard === undefined) return true;
  return guard.current() && await guard.authorizeRead();
}

export function locus_action_settlement_current(outcome: LocusFiniteOperationOutcome): boolean {
  return actionSettlementGuards.get(outcome)?.current() !== false;
}

export function unavailable_locus_action_settlement(id: string) {
  return Object.freeze({ type: "session-rejected" as const, id, code: "LOCUS_SESSION_ATTACHMENT_FENCED" as const,
    message: "Locus Action settlement is unavailable for this participation." });
}

export type LocusSynchronizationOutput = LocusHostedAggregateSynchronizationOutput;
export type LocusCanonicalPublication = LocusHostedAggregateCanonicalPublication;
export type LocusTransientEventOutput = Extract<LocusServerMessage, { type: "event" }>;
export type LocusAttachmentNotice = Extract<LocusServerMessage, { type: "session-fenced" | "session-ended" }>;
export type LocusOrderedSynchronizationOutput = LocusSynchronizationOutput | LocusCanonicalPublication | LocusClosedSynchronizationOutput;
export type LocusOrderedSynchronizationSink = (output: LocusOrderedSynchronizationOutput) => void | Promise<void>;

/** An active synchronization feed ended while its finite attachment can still be used. */
export class LocusSynchronizationInvalidation extends Error {
  constructor(readonly code: "LOCUS_SYNC_FEED_OVERFLOW" | "LOCUS_SYNC_GRANT_CHANGED" | "LOCUS_SYNC_PROFILE_REQUIRED") {
    super(code === "LOCUS_SYNC_FEED_OVERFLOW"
      ? "The graph feed exceeded its delivery capacity."
      : code === "LOCUS_SYNC_PROFILE_REQUIRED" ? "The next authorized graph requires recovery in a broader profile."
      : "The authorized graph grant changed.");
  }
}

export type LocusAuthoritySessionBinding = Readonly<{
  principalId: string | undefined;
  logicalMapId: LocusLogicalMapId;
  incarnationId: LocusIncarnationId;
  readonly sessionId: LocusSessionId | undefined;
  readonly attachmentEpoch: number | undefined;
  readonly attached: boolean;
}>;

/** One logical authorized attachment; no physical connection or stream is required. */
export type LocusSemanticAttachment<TActions extends LocusActionPayloads = LocusActionPayloads> = Readonly<{
  binding: LocusAuthoritySessionBinding;
  operations: Readonly<{
    submit: (request: LocusFiniteOperationRequest<TActions>) => Promise<LocusFiniteOperationOutcome>;
  }>;
  synchronization: Readonly<{
    open: (request: LocusHostedAggregateSynchronizationRequest, sink: LocusOrderedSynchronizationSink,
      onEnd?: (cause?: unknown) => void, feedContext?: LocusConnectionContext) => LocusDisposer;
  }>;
  close: (hostShutdown?: boolean) => void;
}>;

export type LocusSemanticAttachmentOptions = Readonly<{
  notice: (event: LocusAttachmentNotice) => void;
  connection?: LocusConnectionContext;
  onClose?: LocusDisposer;
  deliveryScope?: object;
}>;

type BoundSemanticAttachmentFactory = (options: LocusSemanticAttachmentOptions) => LocusSemanticAttachment;
const semanticAttachmentFactories = new WeakMap<object, BoundSemanticAttachmentFactory>();
const publicationByteLimits = new WeakMap<object, number>();

export function register_locus_semantic_attachment_internal<TActions extends LocusActionPayloads = LocusActionPayloads>(
  locus: object,
  factory: (options: LocusSemanticAttachmentOptions) => LocusSemanticAttachment<TActions>,
  maxWireBytes: number,
): void {
  semanticAttachmentFactories.set(locus, factory as unknown as BoundSemanticAttachmentFactory);
  publicationByteLimits.set(locus, maxWireBytes);
}

export function locus_publication_byte_limit_internal(locus: object): number {
  const limit = publicationByteLimits.get(locus);
  if (limit === undefined) throw new Error("Locus publication limit is unavailable.");
  return limit;
}

export function attach_locus_semantic_transport_internal<TActions extends LocusActionPayloads = LocusActionPayloads>(
  locus: object,
  options: LocusSemanticAttachmentOptions,
): LocusSemanticAttachment<TActions> {
  const factory = semanticAttachmentFactories.get(locus);
  if (factory === undefined) throw new Error("Locus semantic attachment authority is unavailable.");
  return factory(options) as LocusSemanticAttachment<TActions>;
}
