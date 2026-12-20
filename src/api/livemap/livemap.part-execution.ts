import { part_execution_evidence } from "./livemap.part-execution-evidence.js";
import type { PartExecutionSite } from "./livemap.document.composition.js";
import { is_Node } from "../../core/node-guards.js";
import { canonical_hson_graph_equal } from "../../core/canonical-hson-equal.js";
import { restored_part_event_qualifier } from "./livemap.document.maintained.js";
import { resolve_document_path } from "./livemap.document.path.js";
import type { HsonNode } from "../../core/types.js";
import type { LiveMapDocumentPath } from "../../types/livemap.types.js";
import type { DocumentScopedQuadRecord } from "./livemap.document.scoped-quad-codec.js";
import type { BrowserPartPosition } from "../../internal/browser-part-execution.js";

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
