
import type {HsonNode} from "../../core/types.js";
import type {DocumentGraphOp} from "./livemap.document.lineage.js";
import type {PreparedLiveMapAuthorityTransition} from "./livemap.authority.js";
import type {LiveMapLibraryIdentity} from "./livemap.library.js";

/** @internal */
export type ClosedGraphStep = Readonly<{ operation: DocumentGraphOp; before: HsonNode; after: HsonNode }>;
/** @internal */
export const closedPublicationGraphs = new WeakMap<PreparedLiveMapAuthorityTransition, ReadonlyMap<LiveMapLibraryIdentity, readonly ClosedGraphStep[]>>();


const capturePolicies = new WeakMap<object, () => boolean>();

export function register_closed_publication_graphs(owner: object, needed: () => boolean): void {
  capturePolicies.set(owner, needed);
}

export function needs_closed_publication_graphs(owner: object | undefined): boolean {
  return owner !== undefined && capturePolicies.get(owner)?.() === true;
}
