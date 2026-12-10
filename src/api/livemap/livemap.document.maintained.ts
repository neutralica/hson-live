import { canonical_hson_graph_equal as canonical_graph_equal } from "../../core/canonical-hson-equal.js";
import { emit_ordered_json } from "../../core/exact-data-codec.js";
import { is_ordered_projected_object, ordered_projected_object, type OrderedProjectedValue } from "../../core/ordered-projected-value.js";
import { ordered_projected_value_at } from "../../core/ordered-projected-value-mutation.js";
import { remap_portable_document_css_identities } from "../../internal/css/css-identity-translation.js";
import { document_stylesheet, portable_document_stylesheet_equal } from "../../internal/css/portable-document-stylesheet.js";
import { composed_interaction_value } from "../interactions/interactions.descriptor.js";
import type { DocumentScopedQuadRecord } from "./livemap.document.scoped-quad-codec.js";
import type { PortableDocumentScopedLibrary } from "./livemap.document.scoped-portable.js";
import { encode_event_argument_plan } from "../../internal/event-argument-plan.js";
import { STR_TAG } from "../../core/constants.js";
import { is_Node } from "../../core/node-guards.js";
import type { HsonNode } from "../../core/types.js";
import type { LiveMapDocumentPath, LiveMapGraphOp } from "../../types/livemap.types.js";
import type { DocumentComposition, DocumentCompositionSource, DocumentRegionRecipe, DocumentTextRecipe, ReadMaintainedValue } from "./livemap.document.composition.js";
import type { LiveMapDocumentIdentityOverlay } from "./livemap.document.identity.js";
import { document_path_effect_for_graph_operation, document_path_equal, document_path_is_prefix, resolve_document_path, transform_document_path, validate_document_path } from "./livemap.document.path.js";

export type DocumentRestorationEvidence = Readonly<{
  name: string;
  document: PortableDocumentScopedLibrary;
  descriptors: readonly OrderedProjectedValue[];
}>;

export type MaintainedDocumentText = Readonly<{
  path: LiveMapDocumentPath;
  owner: string;
  render: DocumentTextRecipe["render"];
}>;

export function verify_restored_part_scopes(owners: readonly LiveMapDocumentPath[],
  expected: DocumentScopedQuadRecord, saved: DocumentScopedQuadRecord, includeLocalBindings: boolean): void {
  const bindingsAt = (record: DocumentScopedQuadRecord, path: LiveMapDocumentPath) => {
    const index = record.occurrences.findIndex(scope => document_path_equal(scope.root, path));
    if (index === -1) return undefined;
    const scope = record.occurrences[index]!;
    const parent = scope.parent === null ? record.document
      : record.occurrences.find(owner => document_path_equal(owner.root, scope.parent!))!.bindings;
    return JSON.stringify([scope.parent, includeLocalBindings ? scope.bindings : [],
      parent.filter(binding => document_path_equal(binding.path, path))]);
  };
  for (const owner of owners) {
    const configured = bindingsAt(expected, owner);
    if (configured === undefined || bindingsAt(saved, owner) !== configured) {
      throw new Error("Saved maintained Part scope disagrees with its configured occurrence.");
    }
  }
}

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
  overlay: LiveMapDocumentIdentityOverlay, readPart: ReadPartSource, read: ReadMaintainedValue,
  saved?: DocumentRestorationEvidence): readonly MaintainedDocumentRegion[] {
  if (recipes.length > MAX_MAINTAINED_REGIONS) throw new Error("Maintained Document region count exceeds the limit.");
  return recipes.map(recipe => {
    const owner = overlay.quidAtPath(recipe.path);
    const actual = resolve_document_path(root, "document", recipe.path);
    if (owner === undefined || !is_Node(actual)) throw new Error("Maintained region requires an admitted Part occurrence.");
    const completed = recipe.render(readPart, read);
    if (!canonical_graph_equal(actual, region_output(completed))) {
      throw new Error("Maintained region disagrees with its completed Document.");
    }
    if (saved !== undefined) verify_restored_region(recipe.path, completed, saved);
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

/** Saved region coordinates already belong to the qualified snapshot. Match
 * its authored contributions without using disposable stylesheet or Event IDs. */
function verify_restored_region(path: LiveMapDocumentPath, expected: DocumentComposition, saved: DocumentRestorationEvidence): void {
  const relocate = (relative: readonly number[]) => validate_document_path([...path, ...relative.slice(1)]);
  const { scopes, css } = saved.document;
  const inside = (coordinate: LiveMapDocumentPath) => document_path_is_prefix(path, coordinate);
  const actual = scopes.occurrences.filter(scope => inside(scope.root)).map(scope => ({
    root: scope.root, parent: scope.parent !== null && inside(scope.parent) ? scope.parent : null,
    bindings: scope.bindings,
  }));
  const expectedScopes = expected.scoped.occurrences.map(scope => ({
    root: relocate(scope.root), parent: scope.parent === null ? null : relocate(scope.parent),
    bindings: scope.bindings.map(binding => ({ ...binding, path: relocate(binding.path) })),
  }));
  if (JSON.stringify(actual) !== JSON.stringify(expectedScopes)) {
    throw new Error("Saved maintained Part scopes disagree with their configured composition.");
  }
  const targets = new Map(scopes.subjects.filter(subject => inside(subject.path))
    .map(subject => [JSON.stringify(subject.path), subject.name]));
  const names = new Set(targets.values());
  const actualStyles = document_stylesheet(css.entries.filter(entry => entry.owner !== undefined && names.has(entry.owner.name)));
  const expectedStyles = document_stylesheet(expected.styles.flatMap(style => {
    const correspondence = new Map(style.subjects.map(subject => {
      const name = targets.get(JSON.stringify(relocate(subject.path)));
      if (name === undefined) throw new Error("Saved maintained Part is missing a stylesheet subject.");
      return [subject.name, name];
    }));
    return remap_portable_document_css_identities(style.css, correspondence).entries;
  }));
  if (!portable_document_stylesheet_equal(actualStyles, expectedStyles)) {
    throw new Error("Saved maintained Part styles disagree with their configured composition.");
  }
  const comparable = (descriptor: OrderedProjectedValue) => {
    if (!is_ordered_projected_object(descriptor)) throw new Error("Invalid saved maintained Part Event.");
    return emit_ordered_json(ordered_projected_object(descriptor.entries.filter(([key]) => key !== "id")));
  };
  const actualEvents = saved.descriptors.filter(descriptor => {
    if (ordered_projected_value_at(descriptor, ["subject", "library"]) !== saved.name) return false;
    const subject = ordered_projected_value_at(descriptor, ["subject", "path"]);
    return subject !== undefined && inside(validate_document_path(subject));
  }).map(comparable);
  const expectedEvents = expected.interactions.map(attachment => comparable(composed_interaction_value(saved.name,
    { ...attachment, path: relocate(attachment.path) }, "restore-verification")));
  if (JSON.stringify(actualEvents) !== JSON.stringify(expectedEvents)) {
    throw new Error("Saved maintained Part Events disagree with their configured composition.");
  }
}
