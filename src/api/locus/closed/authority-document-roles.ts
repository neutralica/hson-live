import type { BrowserLocalPlan } from "../../../internal/browser-local-plan.js";
import type { InternalLiveMapAggregateAuthority } from "../../livemap/livemap.internal.js";
import { document_path_effect_for_graph_operation, map_document_operation_path, validate_document_path } from "../../livemap/livemap.document.path.js";
import type { LiveMapDocumentPath } from "../../../types/livemap.types.js";

type Position = { revision: number; paths: (LiveMapDocumentPath | null)[] };
const positions = new WeakMap<BrowserLocalPlan, Position>();

/** A reviewed route follows only installed graph operations in its original Document. */
export function trackHostedDocumentRoles(plan: BrowserLocalPlan, aggregate: InternalLiveMapAggregateAuthority) {
  if (plan.abi !== 2) return;
  const roles = new Set((plan.graph?.returns ?? []).flatMap(({document}) =>
    document === undefined ? [] : [document.target, ...(document.input === undefined ? [] : [document.input.role])]));
  if (!roles.size) return;
  const library = aggregate.libraryBindings().find(binding => binding.name === plan.document);
  if (library === undefined || library.mode !== "document") throw new Error("Reviewed Document role owner is unavailable.");
  const position: Position = {revision: aggregate.revision(), paths: [...roles].map(([path]) => validate_document_path(path))};
  positions.set(plan, position);
  const retire = () => position.paths.fill(null);
  const stopCommit = aggregate.observe(commit => {
    if (position.revision !== commit.prevRev || commit.retirement?.libraries?.some(binding => binding.identity === library.identity)) retire();
    for (const {target, operation} of commit.operations) {
      if (target.domain !== "application" || target.library !== library.identity || !("domain" in operation)
        || operation.domain !== "graph" || operation.op === "ensure-quid") continue;
      const effect = document_path_effect_for_graph_operation(operation);
      position.paths = position.paths.map(path => path === null ? null : map_document_operation_path(path, effect) ?? null);
    }
    position.revision = commit.rev;
  });
  const stopRestore = aggregate.observeRestore(() => {
    retire();
    position.revision = aggregate.revision();
  });
  return () => {
    stopCommit();
    stopRestore();
    positions.delete(plan);
  };
}

export function hostedDocumentRolePaths(plan: BrowserLocalPlan, revision: number) {
  const position = positions.get(plan);
  if (position === undefined) return undefined;
  return Object.freeze(position.revision === revision ? [...position.paths] : position.paths.map(() => null));
}
