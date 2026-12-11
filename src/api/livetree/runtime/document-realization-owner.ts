import type { LiveTree } from "../livetree.js";

export type LiveTreeRealization = Readonly<{
  status: "active" | "replacing" | "failed" | "disposed";
  realizedRevision: number;
  failure?: Error;
}>;

type RealizationOwner = Readonly<{
  observe: () => LiveTreeRealization;
  current: () => LiveTree | undefined;
  dispose: () => void;
}>;

const owners = new WeakMap<LiveTree, RealizationOwner>();

/** Only the handle issued by attachment receives lifecycle authority. */
export function register_realization_owner(tree: LiveTree, owner: RealizationOwner): void {
  if (owners.has(tree)) throw new Error("LiveTree already owns a realization.");
  owners.set(tree, owner);
}

export function realization_owner_for_tree(tree: LiveTree): RealizationOwner | undefined {
  return owners.get(tree);
}

/** A held retired handle can report its final state without retaining the owner. */
export function finish_realization_owner(tree: LiveTree): void {
  const snapshot = owners.get(tree)?.observe();
  if (snapshot === undefined) return;
  owners.set(tree, { observe: () => snapshot, current: () => undefined, dispose: () => {} });
}
