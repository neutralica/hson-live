import type { OrdinaryEventProjection } from "../../../internal/ordinary-hosted-locus.js";
import type { InternalLiveMapAggregateAuthority } from "../../livemap/livemap.internal.js";
import type { LocusEffectiveProjection } from "../locus.projection.js";
import type { ClosedCut, ClosedPosition, ClosedTransition, ClosedRulePin, ClosedProfile, BrowserLocalPlan } from "./closed-publication.types.js";

export function exceedsCompactDocumentProfile(error: unknown): boolean;
export function publishClosedCut(
  aggregate: InternalLiveMapAggregateAuthority,
  effective: LocusEffectiveProjection,
  ordinary: OrdinaryEventProjection | undefined,
  registryDigest: string,
  id: string,
  sequence: number,
  pin?: ClosedRulePin,
  profile?: ClosedProfile,
  browserLocal?: BrowserLocalPlan,
  strictBrowserLocal?: boolean,
): ClosedCut;
export function publishClosedTransition(transition: ClosedTransition): Readonly<{ frame: string; next: ClosedPosition }>;
