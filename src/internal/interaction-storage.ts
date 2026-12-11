import type { InternalLiveMapAggregateAuthority } from "../api/livemap/livemap.internal.js";
import type { LiveMapSystemIdentity } from "../api/livemap/livemap.system.js";
import type { OrderedProjectedValue } from "../core/ordered-projected-value.js";

export const INTERACTION_RESERVED_LIBRARY_KEY = "@hson/canonical-interactions";
export const INTERACTION_RESERVED_LIBRARY_TRANSPORT_NAME = INTERACTION_RESERVED_LIBRARY_KEY;

type InteractionDraftCapability = Readonly<{
  system: LiveMapSystemIdentity;
  update: (edit: (current: OrderedProjectedValue) => OrderedProjectedValue) => void;
}>;

const DRAFTS = new WeakMap<object, InteractionDraftCapability>();
/** Provision the canonical domain when an interaction consumer needs it. */
export function require_interaction_system_internal(aggregate: Pick<InternalLiveMapAggregateAuthority, "interactionSystem">): LiveMapSystemIdentity {
  return aggregate.interactionSystem();
}

export function commit_interaction_edit_internal(aggregate: InternalLiveMapAggregateAuthority,
  edit: (current: OrderedProjectedValue) => OrderedProjectedValue): void {
  const system = require_interaction_system_internal(aggregate);
  aggregate.commit([{ target: aggregate.systemTarget(system, ["descriptors"]), kind: "interaction", edit }]);
}

export function register_interaction_draft_internal(
  draft: object,
  system: () => LiveMapSystemIdentity,
  update: (edit: (current: OrderedProjectedValue) => OrderedProjectedValue) => void,
): void {
  DRAFTS.set(draft, Object.freeze({ get system() { return system(); }, update }));
}

export function interaction_draft_capability_internal(
  draft: object,
): InteractionDraftCapability | undefined {
  return DRAFTS.get(draft);
}
