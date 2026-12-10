import { STR_TAG } from "../../core/constants.js";
import { is_Node } from "../../core/node-guards.js";
import type { HsonNode } from "../../core/types.js";
import type { LiveMapDocumentPath, LiveMapGraphOp } from "../../types/livemap.types.js";
import type { DocumentTextRecipe, ReadMaintainedValue } from "./livemap.document.composition.js";
import type { LiveMapDocumentIdentityOverlay } from "./livemap.document.identity.js";
import { document_path_effect_for_graph_operation, resolve_document_path, transform_document_path, validate_document_path } from "./livemap.document.path.js";

export type MaintainedDocumentText = Readonly<{
  path: LiveMapDocumentPath;
  owner: string;
  render: DocumentTextRecipe["render"];
}>;

export function attach_maintained_document_text(recipes: readonly DocumentTextRecipe[], root: HsonNode,
  overlay: LiveMapDocumentIdentityOverlay, read: ReadMaintainedValue): readonly MaintainedDocumentText[] {
  return recipes.map(recipe => {
    const owner = overlay.quidAtPath(recipe.owner);
    if (owner === undefined) throw new Error("Maintained text requires an admitted Part occurrence.");
    const current = document_text_value(root, recipe.path);
    if (recipe.render(read) !== current) throw new Error("Maintained text disagrees with its completed Document.");
    return Object.freeze({ path: recipe.path, owner, render: recipe.render });
  });
}

export function track_maintained_document_text(recipes: readonly MaintainedDocumentText[],
  operation: LiveMapGraphOp, overlay: LiveMapDocumentIdentityOverlay, derived?: MaintainedDocumentText): readonly MaintainedDocumentText[] {
  const effect = document_path_effect_for_graph_operation(operation);
  if (effect === undefined || recipes.length === 0) return recipes;
  const next: MaintainedDocumentText[] = [];
  let changed = false;
  for (const recipe of recipes) {
    if (overlay.pathForQuid(recipe.owner) === undefined) { changed = true; continue; }
    const path = transform_document_path(recipe.path, effect);
    if (path.kind === "invalid") throw new Error(`Invalid maintained text coordinate: ${path.reason}.`);
    if (path.kind === "retired" && derived !== recipe) {
      throw new Error("An independent write cannot replace required maintained text inside a surviving Part.");
    }
    if (path.kind === "moved") {
      changed = true;
      next.push(Object.freeze({ ...recipe, path: path.path }));
    } else next.push(recipe);
  }
  return changed ? next : recipes;
}

export function prepare_maintained_text_operation(recipe: MaintainedDocumentText, root: HsonNode,
  read: ReadMaintainedValue): LiveMapGraphOp | undefined {
  const value = recipe.render(read);
  if (value === document_text_value(root, recipe.path)) return undefined;
  return { domain: "graph", op: "replace-content",
    target: { kind: "path", path: validate_document_path(recipe.path.slice(0, -1)) },
    index: recipe.path.at(-1)!, replacement: { $_tag: STR_TAG, $_content: [value] } };
}

function document_text_value(root: HsonNode, path: LiveMapDocumentPath): string {
  const node = resolve_document_path(root, "document", path);
  if (!is_Node(node) || node.$_tag !== STR_TAG || typeof node.$_content[0] !== "string") {
    throw new Error("Maintained text lost its admitted Document slot.");
  }
  return node.$_content[0];
}
