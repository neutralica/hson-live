import type { LocusActionPayloads } from "../../types/locus.types.js";
import type { AuthorityProjectionSnapshot } from "../../types/locus.projection.types.js";
import type { LiveMapLibraryAddOperation } from "../../types/livemap.types.js";
import type { LocusProjectedLibraryContract } from "./locus.projection.js";
import type { LocusProjectionSystemFeature } from "../../types/locus.projection.types.js";
import type { LocusLiveProjectedWireEnvelope } from "./locus.live-projection.js";
import type {
  LocusFiniteOperationRequest,
  LocusSemanticAttachment,
} from "./locus.transport.internal.js";

export type LocusHostedAggregateRecoveryCursor = Readonly<{
  incarnationId: string;
  registryDigest: string;
  projectionDigest: string;
  projectionSequence: number;
  lastAppliedRev: number;
  /** Non-bearer runtime/session binding of a previously installed cut. */
  cutSessionBinding?: string;
  closedProfile?: import("./closed/closed-publication.types.js").ClosedProfile;
  /** Present only until a transferred initial cut has been verified by recovery. */
  initialStateFingerprint?: string;
  /** Establishment-only identity of the transferred authorized local initializer set. */
  initialInitializerDigest?: string;
  /** Non-bearer binding of the transferred current state to one retained session. */
  initialSessionBinding?: string;
}>;

/** Aggregate topology evidence layered over the common synchronization lifecycle. */
export type LocusHostedAggregateSynchronizationRequest = Readonly<{
  type: "recover";
  id: string;
  logicalMapId: string;
  cursor?: LocusHostedAggregateRecoveryCursor;
}>;

type SnapshotReason = "no_usable_revision" | "incarnation_mismatch" | "registry_mismatch" | "projection_changed";

/** One ordered authority revision with no graph effect for this replica. */
export type LocusHostedAggregateProgress = Readonly<{
  logicalMapId: string;
  incarnationId: string;
  registryDigest: string;
  prevRev: number;
  rev: number;
}>;

/** Session contract event, ordered separately from authority revisions. */
export type LocusHostedProjectionChange = Readonly<{
  type: "projection-change";
  id: string;
  logicalMapId: string;
  incarnationId: string;
  authorityRev: number;
  sequence: number;
  previousDigest: string;
  projectionDigest: string;
  registryDigest: string;
  libraries: readonly LocusProjectedLibraryContract[];
  systemFeatures: readonly LocusProjectionSystemFeature[];
  writableDocuments: readonly string[];
  local: readonly import("../../types/locus.projection.types.js").LocusLocalInitializer[];
  initializerDigest: string;
  topology?: LiveMapLibraryAddOperation;
  system?: Readonly<{ format: "hson-exact-value"; payload: string }>;
  reconciliation?: AuthorityProjectionSnapshot;
}>;

export type LocusHostedAggregateSynchronizationOutput =
  | Readonly<{ type: "recovery-plan"; id: string; logicalMapId: string; incarnationId: string; registryDigest: string; projectionDigest: string; projectionSequence?: number; headRev: number; outcome: "current" | "reconcile"; reason?: SnapshotReason; cutSessionBinding: string; initializerDigest: string }>
  | Readonly<{ type: "recovery-snapshot"; id: string; snapshot: AuthorityProjectionSnapshot;
    local: readonly import("../../types/locus.projection.types.js").LocusLocalInitializer[]; continuingLibraries?: readonly string[]; continuingEvents?: readonly string[] }>
  | Readonly<{ type: "recovery-caught-up"; id: string; logicalMapId: string; incarnationId: string; registryDigest: string; projectionDigest: string; projectionSequence?: number; throughRev: number }>
  | Readonly<{ type: "synchronization-failure"; id: string; error: Readonly<{ code?: string; message: string; cause?: unknown }> }>;

export type LocusHostedAggregateCanonicalPublication =
  | Readonly<{ type: "commit"; id: string; projectionSequence: number; projectionDigest: string; commit: LocusLiveProjectedWireEnvelope }>
  | Readonly<{ type: "progress"; id: string; projectionSequence: number; projectionDigest: string; progress: LocusHostedAggregateProgress }>
  | LocusHostedProjectionChange;

/** @internal Common semantic attachment specialized only by aggregate recovery evidence. */
export type LocusHostedAggregateSemanticAttachment<
  TActions extends LocusActionPayloads = LocusActionPayloads,
> = LocusSemanticAttachment<TActions>;

export type LocusHostedAggregateFiniteOperationRequest<
  TActions extends LocusActionPayloads = LocusActionPayloads,
> = LocusFiniteOperationRequest<TActions>;


/** Private HTTP records for a Session that was delivered the closed receiving asset. */
export type LocusClosedSynchronizationOutput =
  | Readonly<{ type: "closed-cut"; id: string; grant: import("./closed/closed-publication.types.js").ClosedGrant; cut: string; continuous?: true }>
  | Readonly<{ type: "closed-update"; id: string; projectionSequence: number; projectionDigest: string; frame: string }>
  | Readonly<{ type: "closed-incompatible"; id: string }>;
