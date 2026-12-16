import { is_Node } from "../../core/node-guards.js";
import { canonical_hson_graph_equal } from "../../core/canonical-hson-equal.js";
import type { HsonNode } from "../../core/types.js";
import type { LiveMapDocumentPath } from "../../types/livemap.types.js";
import type { DocumentScopedQuadRecord } from "./livemap.document.scoped-quad-codec.js";
import { document_path_equal, document_path_is_prefix, resolve_document_path } from "./livemap.document.path.js";
import { restored_part_event_qualifier } from "./livemap.document.maintained.js";

type Authored = Readonly<{name: string; root: HsonNode; compositionScopes?: DocumentScopedQuadRecord}>;
type Restored = Readonly<{root: HsonNode; scopes?: DocumentScopedQuadRecord}>;
type RoleProof = (path: LiveMapDocumentPath) => LiveMapDocumentPath | null;
const proofs = new WeakMap<object, ReadonlyMap<string, RoleProof>>();

/** Reviewed browser roles reopen only from the trusted authored scoped inventory. */
export function remember_restored_document_roles(owner: object, authored: readonly Authored[], restored: ReadonlyMap<string, Restored>): void {
  const roles = new Map<string, RoleProof>();
  for (const expected of authored) {
    const installed = restored.get(expected.name);
    if (installed === undefined) continue;
    const source = expected.compositionScopes, target = installed.scopes;
    if (source === undefined || target === undefined) { roles.set(expected.name, () => null); continue; }
    const qualify = restored_part_event_qualifier(source, target);
    roles.set(expected.name, path => {
      let container: DocumentScopedQuadRecord["occurrences"][number] | undefined;
      for (const scope of source.occurrences) {
        if ((container === undefined || scope.root.length > container.root.length) && document_path_is_prefix(scope.root, path)) {
          container = scope;
        }
      }
      const binding = container?.bindings.find(item => item.kind === "element" && document_path_equal(path, item.path));
      if (container === undefined || binding === undefined) return null;
      const root = qualify(container.root);
      if (root === undefined) return null;
      const destination = target.occurrences.find(scope => document_path_equal(scope.root, root))
        ?.bindings.find(item => item.kind === "element" && item.name === binding.name)?.path;
      if (destination === undefined) return null;
      const former = resolve_document_path(expected.root, "document", path);
      const next = resolve_document_path(installed.root, "document", destination);
      return is_Node(former) && is_Node(next) && canonical_hson_graph_equal(former, next) ? destination : null;
    });
  }
  proofs.set(owner, roles);
}

export function restored_document_role(owner: object, document: string, path: LiveMapDocumentPath) {
  return proofs.get(owner)?.get(document)?.(path);
}
