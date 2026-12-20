import type { ClosedEventSpec } from "../../livemap/closed/events-core.types.js";
import type { browserLocalPlan } from "../../../internal/browser-local-plan.js";
import type { HsonNode } from "../../../core/types.js";
import type { OrdinaryEventProjection } from "../../../internal/ordinary-hosted-locus.js";
import type { InternalLiveMapAggregateAuthority } from "../../livemap/livemap.internal.js";
import type { ClosedGraphStep } from "../../livemap/livemap.closed-publication.js";
import type { LiveMapLibraryIdentity } from "../../livemap/livemap.library.js";
import type { HostedAggregateCommit } from "../../livemap/livemap.hosted.js";
import type { LocusEffectiveProjection } from "../locus.projection.js";

export type ClosedRulePin = Readonly<{ document: string; definition: string; rules: string }>;
export type ClosedProfile = "compact" | "exact";
export type BrowserLocalPlan = ReturnType<typeof browserLocalPlan>;

export type EventPlacement = readonly [recipe: number, registration: string, subject: readonly number[], text: readonly number[],
  lexicalSpans?: readonly (readonly [start: number, end: number])[]];
export type EventPlacements = readonly EventPlacement[];
export type ClosedGrant = Readonly<{
  logicalMapId: string;
  incarnationId: string;
  document: string;
  revision: number;
  schemaDigest: string;
  registryDigest: string;
  projectionDigest: string;
  disclose: boolean;
  standingExecution?: string;
  eventInformation?: false;
  eventContinuity?: true;
  eventPlacements?: EventPlacements;
  documentRoles?: readonly (readonly number[] | null)[];
  partExecution?: readonly (import("../../../internal/browser-part-execution.js").BrowserPartOpening | null)[];
  queryInputs?: readonly (string | null)[];
  queryLayout?: string;
  allowed?: readonly string[];
}>;
export type ClosedOpening = Readonly<{ id: string; sequence: number }>;
export type ClosedPosition = Readonly<{
  grant: ClosedGrant;
  opening: ClosedOpening;
  seal: string;
  scoped: boolean;
  heldBrowserLocal?: true;
  eventPlacements?: EventPlacements;
  occurrenceEvents?: readonly ClosedEventSpec[];
  /** Authority-only correspondence for this selected registration table. */
  eventOrigins?: ReadonlyMap<string, string>;
  queryInputs?: readonly (string | null)[];
  queryLayout?: string;
  profile: ClosedProfile;
}>;
export type ClosedCut = ClosedPosition & Readonly<{ cut: string }>;
/** @internal */
export type ClosedTransition = Readonly<{
  aggregate: InternalLiveMapAggregateAuthority;
  effective: LocusEffectiveProjection;
  ordinary: OrdinaryEventProjection | undefined;
  browserLocal?: BrowserLocalPlan;
  registryDigest: string;
  id: string;
  sequence: number;
  prior: ClosedPosition;
  commit: HostedAggregateCommit;
  beforeSystem: HsonNode;
  afterSystem: HsonNode;
  graphSteps?: ReadonlyMap<LiveMapLibraryIdentity, readonly ClosedGraphStep[]>;
}>;
