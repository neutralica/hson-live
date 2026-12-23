import type { BrowserLocalPlan } from "../../../internal/browser-local-plan.js";
import type { BrowserPartOpening } from "../../../internal/browser-part-execution.js";
import type { InternalLiveMapAggregateAuthority } from "../../livemap/livemap.internal.js";
import { installed_part_execution_sites } from "../../livemap/livemap.part-execution.js";
import { document_path_effect_for_graph_operation, document_path_equal, map_document_operation_path, validate_document_path } from "../../livemap/livemap.document.path.js";

type Position = {revision: number; openings: (BrowserPartOpening | null)[]};
const positions = new WeakMap<BrowserLocalPlan, Position>();

/** Bind reviewed declarations to the accepted authored occurrences before delivery. */
export function trackHostedPartExecutions(plan: BrowserLocalPlan, owner: object, aggregate: InternalLiveMapAggregateAuthority) {
  if (!plan.graph?.parts?.length) return;
  const library = aggregate.libraryBindings().find(binding => binding.name === plan.document && binding.mode === "document");
  if (library === undefined) throw new Error("Reviewed Part execution needs an installed Document.");
  const sites = installed_part_execution_sites(owner, plan.document);
  if (sites.length !== plan.graph.parts.length) throw new Error("Unqualified reviewed Part execution inventory.");
  let bytes = 0;
  const openings = plan.graph.parts.map((reviewed, ordinal): BrowserPartOpening | null => {
    const {site: authored, proof, captured, opening} = sites[ordinal]!;
    if (proof !== reviewed.proof || captured.length !== reviewed.captures
      || !document_path_equal(authored.owner, validate_document_path(reviewed.owner))
      || reviewed.text.length !== authored.text.length
      || reviewed.text.some(([path, selection, literals], i) => {
        const authoredText = authored.text[i]!;
        return !document_path_equal(authoredText.path, validate_document_path(path))
          || (authoredText.operand !== undefined
            ? selection.length !== 0 || literals === undefined || !("operand" in literals)
              || literals.attribute !== authoredText.attribute || literals.scalar !== authoredText.attributeScalar
              || literals.optional !== authoredText.optionalAttribute || literals.authoredStyle !== authoredText.authoredStyle
            : JSON.stringify(selection) !== JSON.stringify(authoredText.result?.path)
              || JSON.stringify(literals) !== JSON.stringify(authoredText.literals));
      })) {
      throw new Error("Reviewed execution does not match its authored Part occurrence.");
    }
    bytes += captured.reduce((sum, value) => sum + (value?.length ?? 0), 0);
    if (bytes > 262144) throw new RangeError("Part execution capture exceeds its material limit.");
    return opening === null ? null : [...opening, globalThis.crypto.randomUUID().replaceAll("-", "")];
  });
  const position: Position = {revision: aggregate.revision(), openings};
  positions.set(plan, position);
  const retire = () => position.openings.fill(null);
  const stopCommit = aggregate.observe(commit => {
    if (position.revision !== commit.prevRev || commit.retirement?.libraries?.some(binding => binding.identity === library.identity)) retire();
    for (const {target, operation} of commit.operations) {
      if (target.domain !== "application" || target.library !== library.identity || !("domain" in operation)
        || operation.domain !== "graph" || operation.op === "ensure-quid") continue;
      const effect = document_path_effect_for_graph_operation(operation);
      position.openings = position.openings.map(opening => {
        if (opening === null) return null;
        const [owner, text, captured, permit] = opening;
        const next = map_document_operation_path(validate_document_path(owner), effect);
        if (next === undefined) return null;
        // A displaced consequence cannot be rebound through equal material.
        const moved = text.map(path => path === null ? null : map_document_operation_path(validate_document_path(path), effect) ?? null);
        return [next, moved, captured, permit];
      });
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

export function hostedPartExecutionOpenings(plan: BrowserLocalPlan, revision: number): readonly (BrowserPartOpening | null)[] | undefined {
  const position = positions.get(plan);
  if (position === undefined) return undefined;
  return position.revision === revision ? [...position.openings] : position.openings.map(() => null);
}
