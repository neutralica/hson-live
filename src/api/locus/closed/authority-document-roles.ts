import { restored_document_role } from "../../livemap/livemap.document.role-custody.js";
import { is_Node } from "../../../core/node-guards.js";
import type { BrowserLocalPlan } from "../../../internal/browser-local-plan.js";
import type { InternalLiveMapAggregateAuthority } from "../../livemap/livemap.internal.js";
import { document_path_effect_for_graph_operation, map_document_operation_path, validate_document_path } from "../../livemap/livemap.document.path.js";
import type { LiveMapDocumentPath } from "../../../types/livemap.types.js";

type Position = { revision: number; paths: (LiveMapDocumentPath | null)[] };
const positions = new WeakMap<BrowserLocalPlan, Position>();

/** A reviewed route follows only installed graph operations in its original Document. */
export function trackHostedDocumentRoles(plan: BrowserLocalPlan, owner: object, aggregate: InternalLiveMapAggregateAuthority) {
  if (plan.abi !== 2) return;
  const holders = plan.graph?.regions?.map(region => region.holder) ?? [];
  const roles = new Set((plan.graph?.returns ?? []).flatMap(({document}) =>
    document === undefined ? [] : [document.target, ...(document.input === undefined ? [] : [document.input.role])]));
  if (!roles.size && !holders.length) return;
  const library = aggregate.libraryBindings().find(binding => binding.name === plan.document);
  if (library === undefined || library.mode !== "document") throw new Error("Reviewed Document role owner is unavailable.");
  const [installed] = holders.length ? aggregate.captureSelectedLibraries([plan.document], false, true).libraries : [];
  const holderPaths = holders.map(([path, tag, id]) => {
    const configured = validate_document_path(path);
    const restored = restored_document_role(owner, plan.document, configured);
    if (restored === null) return null;
    const selected = restored ?? configured;
    let holder: unknown = installed?.root;
    for (const index of selected) holder = is_Node(holder) ? holder.$_content[index] : undefined;
    if (!is_Node(holder) || holder.$_tag !== tag || holder.$_attrs?.id !== id || holder.$_content.length !== 0) {
      throw new Error("Reviewed visitor composition holder is unavailable.");
    }
    return selected;
  });
  const position: Position = {revision: aggregate.revision(),
    paths: [...Array.from(roles, ([path]) => validate_document_path(path)), ...holderPaths]};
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
