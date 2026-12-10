import { canonical_hson_graph_equal as canonical_graph_equal } from "../../core/canonical-hson-equal.js";
import { emit_ordered_json } from "../../core/exact-data-codec.js";
import { encode_event_argument_plan } from "../../internal/event-argument-plan.js";
import { STR_TAG } from "../../core/constants.js";
import { is_Node } from "../../core/node-guards.js";
import type { HsonNode } from "../../core/types.js";
import type { LiveMapDocumentPath, LiveMapGraphOp } from "../../types/livemap.types.js";
import type { DocumentComposition, DocumentCompositionSource, DocumentRegionRecipe, DocumentTextRecipe, ReadMaintainedValue } from "./livemap.document.composition.js";
import type { LiveMapDocumentIdentityOverlay } from "./livemap.document.identity.js";
import { document_path_effect_for_graph_operation, document_path_is_prefix, resolve_document_path, transform_document_path, validate_document_path } from "./livemap.document.path.js";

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

type ReadPartSource = (collection: string, member: string) => DocumentCompositionSource;

export type MaintainedDocumentRegion = Readonly<{
  owner: string;
  recipe: DocumentRegionRecipe;
  companions: string;
}>;

export const MAX_MAINTAINED_REGIONS = 256;

function region_output(composition: DocumentComposition): HsonNode {
  const output = composition.root.$_content[0];
  if (composition.root.$_content.length !== 1 || !is_Node(output)) {
    throw new Error("A maintained Part region must produce one rooted occurrence.");
  }
  return output;
}

function region_companions(composition: DocumentComposition): string {
  return JSON.stringify([composition.scoped, composition.styles, composition.selections, composition.interactions.map(({ data, eventArgs, ...descriptor }) =>
    [descriptor, data === undefined ? undefined : emit_ordered_json(data),
      eventArgs === undefined ? undefined : emit_ordered_json(encode_event_argument_plan(eventArgs))])]);
}

export function attach_maintained_document_regions(recipes: readonly DocumentRegionRecipe[], root: HsonNode,
  overlay: LiveMapDocumentIdentityOverlay, readPart: ReadPartSource, read: ReadMaintainedValue): readonly MaintainedDocumentRegion[] {
  if (recipes.length > MAX_MAINTAINED_REGIONS) throw new Error("Maintained Document region count exceeds the limit.");
  return recipes.map(recipe => {
    const owner = overlay.quidAtPath(recipe.path);
    const actual = resolve_document_path(root, "document", recipe.path);
    if (owner === undefined || !is_Node(actual)) throw new Error("Maintained region requires an admitted Part occurrence.");
    const completed = recipe.render(readPart, read);
    if (!canonical_graph_equal(actual, region_output(completed))) {
      throw new Error("Maintained region disagrees with its completed Document.");
    }
    return Object.freeze({ owner, recipe, companions: region_companions(completed) });
  });
}

export function track_maintained_document_regions(regions: readonly MaintainedDocumentRegion[],
  operation: LiveMapGraphOp, before: LiveMapDocumentIdentityOverlay, after: LiveMapDocumentIdentityOverlay) {
  const kept = regions.filter(region => {
    if (after.pathForQuid(region.owner) === undefined) return false;
    const path = before.pathForQuid(region.owner);
    if (operation.op !== "replace-root" && operation.op !== "ensure-quid" && path !== undefined
      && document_path_is_prefix(path, operation.target.path)) {
      throw new Error("An independent write cannot edit a surviving maintained Part region.");
    }
    return true;
  });
  return kept.length === regions.length ? regions : kept;
}

export function prepare_maintained_region_operation(region: MaintainedDocumentRegion, root: HsonNode,
  overlay: LiveMapDocumentIdentityOverlay, readPart: ReadPartSource, read: ReadMaintainedValue):
  Readonly<{ operation: LiveMapGraphOp; composition: DocumentComposition }> | undefined {
  const path = overlay.pathForQuid(region.owner);
  const actual = path === undefined ? undefined : resolve_document_path(root, "document", path);
  if (path === undefined || !is_Node(actual)) throw new Error("Maintained region lost its admitted occurrence.");
  const composition = region.recipe.render(readPart, read);
  const replacement = region_output(composition);
  if (canonical_graph_equal(actual, replacement) && region_companions(composition) === region.companions) return undefined;
  return { operation: { domain: "graph", op: "replace-content",
    target: { kind: "path", path: validate_document_path(path.slice(0, -1)) },
    index: path.at(-1)!, replacement }, composition };
}
