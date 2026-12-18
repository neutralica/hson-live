import type { PartExecutionSite, PartExecutionDeclaration } from "./livemap.document.composition.js";
import { sha256_sync } from "../../core/sha256-sync.js";
import { emit_ordered_json } from "../../core/exact-data-codec.js";
import { maintained_choice_address, lower_maintained_choice } from "../../internal/maintained-choice.js";
import { is_Node } from "../../core/node-guards.js";
import { canonical_hson_graph_equal } from "../../core/canonical-hson-equal.js";
import { restored_part_event_qualifier } from "./livemap.document.maintained.js";
import { resolve_document_path } from "./livemap.document.path.js";
import type { HsonNode } from "../../core/types.js";
import type { LiveMapDocumentPath } from "../../types/livemap.types.js";
import type { DocumentScopedQuadRecord } from "./livemap.document.scoped-quad-codec.js";
import type { BrowserPartPosition } from "../../internal/browser-part-execution.js";
import type { ExecutableRead } from "../transform/parsers/tokenize-hson.js";

type Reconstructed = Readonly<{
  site: PartExecutionSite;
  position?: readonly [LiveMapDocumentPath, readonly LiveMapDocumentPath[]];
}>;
const installed = new WeakMap<object, ReadonlyMap<string, readonly Reconstructed[]>>();
type ScopedDocument = Readonly<{root: HsonNode; scopes?: DocumentScopedQuadRecord}>;

export function remember_part_execution_sites(owner: object, documents: readonly Readonly<{
  name: string;
  root: HsonNode;
  compositionScopes?: DocumentScopedQuadRecord;
  compositionExecutions?: readonly PartExecutionSite[];
}>[], restored?: ReadonlyMap<string, ScopedDocument>): void {
  const entries = new Map<string, readonly Reconstructed[]>();
  for (const {name, compositionScopes, compositionExecutions, root} of documents) {
    if (!compositionExecutions?.length) continue;
    const saved = restored?.get(name);
    if (saved === undefined) {
      entries.set(name, compositionExecutions.map(site => ({site, position: [site.owner, site.text.map(({path}) => path)]})));
      continue;
    }
    const qualify = compositionScopes === undefined || saved.scopes === undefined ? undefined
      : restored_part_event_qualifier(compositionScopes, saved.scopes);
    entries.set(name, compositionExecutions.map(site => {
      const opening = qualify?.(site.owner);
      if (opening === undefined) return {site};
      const expected = resolve_document_path(root, "document", site.owner);
      const actual = resolve_document_path(saved.root, "document", opening);
      if (!is_Node(expected) || !is_Node(actual) || !canonical_hson_graph_equal(expected, actual)) return {site};
      const leaves = site.text.map(({path}) => qualify?.(path));
      if (leaves.some(leaf => leaf === undefined)) return {site};
      return {site, position: [opening, leaves.filter(leaf => leaf !== undefined)]};
    }));
  }
  if (entries.size > 0) installed.set(owner, entries);
}

export function installed_part_execution_sites(owner: object, document: string) {
  const rows = installed.get(owner)?.get(document) ?? [];
  const evidence = part_execution_evidence(rows.map(row => row.site));
  return rows.map(({site, position}, index) => {
    const {proof, captured} = evidence[index]!;
    const opening: BrowserPartPosition | null = position === undefined ? null : [...position, captured];
    return {site, proof, captured, opening};
  });
}

export function part_execution_evidence(sites: readonly PartExecutionSite[], occurrenceOwned = false) {
  const order = new Map<PartExecutionDeclaration, number>(sites.map(({declaration}, index) => [declaration, index]));
  return sites.map(({owner, declaration, text}) => {
    const captured: (string | null)[] = [];
    const input = (read: ExecutableRead) => {
      const selected = declaration.reads.get(read);
      if (selected === undefined) throw new Error("Unavailable authored Part executable operand.");
      switch (selected.kind) {
        case "captured": {
          const index = captured.length;
          captured.push(selected.value === undefined ? null : emit_ordered_json(selected.value));
          return ["capture", index];
        }
        case "maintained": return ["maintained", maintained_choice_address(selected.choice), ...(selected.events === undefined ? []
          : [[...selected.events].map(([reference, site]) => [reference.start, site.authoredPart, site.attachment])])];
        case "result": return ["result", occurrenceOwned
          ? [selected.result.declaration.part, selected.result.declaration.local]
          : order.get(selected.result.declaration), selected.result.path];
        case "opaque": return ["opaque"];
      }
    };
    const {application} = declaration;
    const normalized = application.operands.map(operand => {
      if (operand.kind !== "value") return input(operand);
      return ["construction", emit_ordered_json(operand.value.shape),
        operand.value.slots.map(slot => [slot.path, input(slot.operand)])];
    });
    const fallback = application.fallbackReference === undefined
      ? application.fallback === undefined ? null : emit_ordered_json(application.fallback)
      : maintained_choice_address(lower_maintained_choice(application.fallbackReference));
    const proof = sha256_sync(JSON.stringify([declaration.part, declaration.local, declaration.qualifier,
      application.key, normalized, fallback, text.map(({path, result, literals}) => [path.slice(owner.length), result.path, ...(literals === undefined ? [] : [literals])])]));
    return {proof, captured};
  });
}
