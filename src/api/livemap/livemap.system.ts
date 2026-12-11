import type { QualifiedHsonSchema } from "../../internal/hson-schema/compiled-handle.js";
import type { HsonNode } from "../../core/types.js";

/** Opaque identity for one Hson-owned transactional state domain. */
export type LiveMapSystemIdentity = object;

/** Canonical state outside the fixed application Library registry. @internal */
export type LiveMapSystemState = {
  readonly identity: LiveMapSystemIdentity;
  readonly key: string;
  readonly transportName: string;
  root: HsonNode;
  readonly hsonSchema: QualifiedHsonSchema;
};

/** Allocate the stable identity used by the authority's interaction-state slot. @internal */
export function make_livemap_system_identity(): LiveMapSystemIdentity {
  return Object.freeze(Object.create(null));
}
