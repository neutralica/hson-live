import { part_operand_evidence } from "./livemap.part-operand.js";
import { query_pick_index_operand } from "../../internal/authored-queries.js";
import { is_css_custom_property } from "../../core/css-custom-property.js";
import { assert_unclaimed_custom_property, custom_property_at, custom_property_operation, inline_custom_property, with_inline_custom_property } from "../../internal/css/inline-custom-property.js";
import { canonical_hson_graph_equal as canonical_graph_equal } from "../../core/canonical-hson-equal.js";
import { emit_ordered_json } from "../../core/exact-data-codec.js";
import { is_ordered_projected_object, ordered_projected_object, type OrderedProjectedValue } from "../../core/ordered-projected-value.js";
import { ordered_projected_value_at } from "../../core/ordered-projected-value-mutation.js";
import { remap_portable_document_css_identities } from "../../internal/css/css-identity-translation.js";
import { document_stylesheet, portable_document_stylesheet_equal } from "../../internal/css/portable-document-stylesheet.js";
import { browser_attribute_name, browser_element_namespace, type BrowserNamespace } from "../../internal/browser-realization/browser-realization-plan.js";
import { composed_interaction_value } from "../interactions/interactions.descriptor.js";
import type { DocumentScopedQuadRecord, ScopedQuadBindingRecord, ScopedQuadOccurrenceRecord } from "./livemap.document.scoped-quad-codec.js";
import type { PortableDocumentScopedLibrary } from "./livemap.document.scoped-portable.js";
import { maintainedTextProof } from "../../internal/browser-maintained-proof.js";
import { part_execution_evidence } from "./livemap.part-execution-evidence.js";
import { encode_event_argument_plan } from "../../internal/event-argument-plan.js";
import { encode_event_outcomes } from "../../internal/event-outcome-plan.js";
import { ELEM_TAG, STR_TAG } from "../../core/constants.js";
import { is_Node, is_ordinary_element_node } from "../../core/node-guards.js";
import type { HsonNode } from "../../core/types.js";
import type { LiveMapDocumentPath, LiveMapGraphOp, LivePath } from "../../types/livemap.types.js";
import type { CompositionObservation, DocumentComposition, DocumentCompositionSource, DocumentRegionRecipe, DocumentTextRecipe, PartExecutionDeclaration, ReadMaintainedValue } from "./livemap.document.composition.js";
import type { IteratorExecution } from "./livemap.document.iterator.js";
import type { QueryResults } from "./livemap.queries.js";
import type { LiveMapAggregateOperation } from "./livemap.library.js";
import type { LiveMapDocumentIdentityOverlay } from "./livemap.document.identity.js";
import { compare_document_paths, document_path_effect_for_graph_operation, document_path_equal, document_path_is_prefix, parent_document_path, resolve_document_path, transform_document_path, validate_document_path } from "./livemap.document.path.js";

export type DocumentRestorationEvidence = Readonly<{
  name: string;
  document: PortableDocumentScopedLibrary;
  descriptors: readonly OrderedProjectedValue[];
}>;

export type MaintainedDocumentText = Readonly<{
  path: LiveMapDocumentPath;
  owner: string;
  attribute?: string;
  render: DocumentTextRecipe["render"];
  region?: Readonly<{ owner: string; baseline: string | undefined }>;
  executionOwners?: readonly Readonly<{ declaration: PartExecutionDeclaration; owner: string }>[];
  eventSources?: readonly Readonly<{ site: NonNullable<DocumentTextRecipe["eventSources"]>[number]["site"]; receiver: string }>[];
}>;

function index_scopes(scopes: DocumentScopedQuadRecord) {
  return { document: scopes.document, occurrences: new Map(scopes.occurrences.map(scope => [JSON.stringify(scope.root), scope])) };
}
type IndexedScopes = ReturnType<typeof index_scopes>;

function receiving_bindings(record: IndexedScopes, scope: ScopedQuadOccurrenceRecord) {
  const namespace = scope.parent === null ? record.document : record.occurrences.get(JSON.stringify(scope.parent))?.bindings;
  return namespace?.filter(binding => document_path_equal(binding.path, scope.root));
}

function same_binding_names(expected: readonly ScopedQuadBindingRecord[], saved: readonly ScopedQuadBindingRecord[]) {
  return expected.length === saved.length && expected.every((binding, index) =>
    binding.name === saved[index]!.name && binding.kind === saved[index]!.kind);
}

function same_binding_position(expected: LiveMapDocumentPath, saved: LiveMapDocumentPath, canMove: boolean) {
  if (document_path_equal(expected, saved)) return true;
  if (!canMove) return false;
  const parent = parent_document_path(expected), savedParent = parent_document_path(saved);
  return parent !== undefined && savedParent !== undefined && document_path_equal(parent, savedParent);
}

function rebase_scope_path(path: LiveMapDocumentPath, owner: LiveMapDocumentPath, restoredOwner: LiveMapDocumentPath) {
  return document_path_equal(owner, restoredOwner) ? path
    : validate_document_path([...restoredOwner, ...path.slice(owner.length)]);
}

function verified_restored_part_owner(owner: LiveMapDocumentPath, expected: IndexedScopes,
  saved: IndexedScopes, includeLocalBindings: boolean, canMove: boolean): LiveMapDocumentPath {
  const mismatch = () => new Error("Saved maintained Part scope disagrees with its configured occurrence.");
  const chain: ScopedQuadOccurrenceRecord[] = [];
  let path: LiveMapDocumentPath | null = owner;
  while (path !== null) {
    const occurrence = expected.occurrences.get(JSON.stringify(path));
    if (occurrence === undefined) throw mismatch();
    chain.push(occurrence);
    path = occurrence.parent;
  }

  let restored: ScopedQuadOccurrenceRecord | undefined;
  let namedChain = true;
  // Qualify each owning namespace before using an alias in it. Coordinates
  // alone cannot distinguish two moved enclosing Parts with identical output.
  for (const configured of chain.reverse()) {
    const receiving = receiving_bindings(expected, configured);
    if (receiving === undefined) throw mismatch();
    const anchor = receiving.find(binding => binding.kind === "part");
    const namespace = restored === undefined ? saved.document : restored.bindings;
    const canFollowAlias = canMove && namedChain && anchor !== undefined;
    // A qualified enclosing move rebases even a positional child.
    const rebased = configured.parent === null || restored === undefined ? configured.root
      : rebase_scope_path(configured.root, configured.parent, restored.root);
    let restoredRoot = rebased;
    if (canFollowAlias) {
      const endpoint = namespace.find(binding => binding.kind === "part" && binding.name === anchor.name);
      if (endpoint === undefined || !same_binding_position(rebased, endpoint.path, true)) throw mismatch();
      restoredRoot = endpoint.path;
    }

    const selected = saved.occurrences.get(JSON.stringify(restoredRoot));
    if (selected === undefined || JSON.stringify(selected.parent) !== JSON.stringify(restored?.root ?? null)) throw mismatch();
    const actual = receiving_bindings(saved, selected);
    if (actual === undefined || !same_binding_names(receiving, actual)) throw mismatch();
    if (includeLocalBindings && document_path_equal(configured.root, owner)
      && (!same_binding_names(configured.bindings, selected.bindings)
        || configured.bindings.some((binding, index) => !same_binding_position(
          rebase_scope_path(binding.path, owner, restoredRoot), selected.bindings[index]!.path, canFollowAlias)))) {
      throw mismatch();
    }
    restored = selected;
    namedChain &&= anchor !== undefined;
  }
  if (restored === undefined) throw mismatch();
  return restored.root;
}

/** Qualify an Event through its innermost containing authored Part. */
export function restored_part_event_qualifier(expected: DocumentScopedQuadRecord, saved: DocumentScopedQuadRecord) {
  const configured = index_scopes(expected), restored = index_scopes(saved);
  const qualified = new Map<string, LiveMapDocumentPath | undefined>();
  return (path: LiveMapDocumentPath): LiveMapDocumentPath | undefined => {
    let owner: LiveMapDocumentPath | undefined;
    for (const scope of expected.occurrences) {
      if ((owner === undefined || scope.root.length > owner.length) && document_path_is_prefix(scope.root, path)) owner = scope.root;
    }
    if (owner === undefined) return;
    const key = JSON.stringify(owner);
    if (!qualified.has(key)) {
      let savedOwner;
      try {
        savedOwner = verified_restored_part_owner(owner, configured, restored, true, true);
      } catch {
        // A portable occurrence without complete scope evidence stays unauthorized.
      }
      qualified.set(key, savedOwner);
    }
    const savedOwner = qualified.get(key);
    return savedOwner === undefined ? undefined : rebase_scope_path(path, owner, savedOwner);
  };
}

function indexed_restored_source(configured: IndexedScopes, restored: IndexedScopes, canMove: boolean) {
  return (path: LiveMapDocumentPath): LiveMapDocumentPath => {
    let owner: LiveMapDocumentPath | undefined;
    for (const scope of configured.occurrences.values()) {
      if ((owner === undefined || scope.root.length > owner.length) && document_path_is_prefix(scope.root, path)) owner = scope.root;
    }
    if (owner === undefined) throw new Error("Maintained Event source lost its configured scope.");
    return rebase_scope_path(path, owner, verified_restored_part_owner(owner, configured, restored, true, canMove));
  };
}

/** Rebase text and all its owners together when a qualified composition is inserted or refreshed. */
export function relocate_maintained_text(recipe: DocumentTextRecipe,
  relocate: (path: LiveMapDocumentPath) => LiveMapDocumentPath): DocumentTextRecipe {
  return { ...recipe, owner: relocate(recipe.owner), path: relocate(recipe.path),
    ...(recipe.region === undefined ? {} : { region: relocate(recipe.region) }),
    ...(recipe.executionOwners === undefined ? {} : { executionOwners: recipe.executionOwners.map(({declaration, path}) => ({declaration, path: relocate(path)})) }),
    ...(recipe.eventSources === undefined ? {} : { eventSources: recipe.eventSources.map(({ site, path }) => ({ site, path: relocate(path) })) }),
  };
}

/** Rebind maintained recipes only through qualified scope evidence. */
export function restore_maintained_recipes(text: readonly DocumentTextRecipe[], regions: readonly DocumentRegionRecipe[],
  expected: DocumentScopedQuadRecord, saved: DocumentScopedQuadRecord, canMove: boolean) {
  const configured = index_scopes(expected), restored = index_scopes(saved);
  return {
    text: text.map(recipe => {
      const owner = verified_restored_part_owner(recipe.owner, configured, restored, true, canMove);
      const source = indexed_restored_source(configured, restored, canMove);
      return { ...recipe, owner, path: rebase_scope_path(recipe.path, recipe.owner, owner),
        ...(recipe.region === undefined ? {} : { region: verified_restored_part_owner(recipe.region, configured, restored, false, canMove) }),
        ...(recipe.executionOwners === undefined ? {} : { executionOwners: recipe.executionOwners.map(({declaration, path}) => ({declaration, path: source(path)})) }),
        ...(recipe.eventSources === undefined ? {} : { eventSources: recipe.eventSources.map(({ site, path }) => ({ site, path: source(path) })) }),
      };
    }),
    regions: regions.map(recipe => {
      const path = verified_restored_part_owner(recipe.path, configured, restored, false, canMove);
      return document_path_equal(path, recipe.path) ? recipe : { ...recipe, path };
    }),
  };
}

/** Require the trusted restore proof to select the tracked assignments. */
export function verify_maintained_relocations(
  text: readonly (readonly [DocumentTextRecipe, DocumentTextRecipe])[],
  regions: readonly (readonly [DocumentRegionRecipe, DocumentRegionRecipe])[],
  before: DocumentScopedQuadRecord, after: DocumentScopedQuadRecord,
): void {
  const message = "Maintained Document relocation requires an authored Part alias and a reconstructible text position.";
  let restored: ReturnType<typeof restore_maintained_recipes>;
  try {
    restored = restore_maintained_recipes(text.map(([recipe]) => recipe), regions.map(([recipe]) => recipe), before, after, true);
  } catch (cause) {
    throw new Error(message, { cause });
  }
  if (!text.every(([, current], index) => document_path_equal(current.owner, restored.text[index]!.owner)
    && document_path_equal(current.path, restored.text[index]!.path))
    || !regions.every(([, current], index) => document_path_equal(current.path, restored.regions[index]!.path))) {
    throw new Error(message);
  }
}

export function attach_maintained_document_text(recipes: readonly DocumentTextRecipe[], root: HsonNode,
  overlay: LiveMapDocumentIdentityOverlay, read: ReadMaintainedValue, continuingRegion?: string): readonly MaintainedDocumentText[] {
  const attributeSlots = new Map<HsonNode, Set<string>>();
  return recipes.map(recipe => {
    const owner = overlay.quidAtPath(recipe.owner);
    if (owner === undefined) throw new Error("Maintained text requires an admitted Part occurrence.");
    if (recipe.attribute !== undefined) {
      const {node, namespace} = maintained_attribute_subject(root, recipe.path);
      const name = is_css_custom_property(recipe.attribute) ? recipe.attribute : browser_attribute_name(recipe.attribute, namespace);
      const slots = attributeSlots.get(node) ?? new Set<string>();
      if (slots.has(name) || has_attribute_alias(node.$_attrs, recipe.attribute, name, namespace)) {
        throw new Error("Maintained Part attributes require distinct native destinations.");
      }
      slots.add(name);
      attributeSlots.set(node, slots);
    }
    const current = document_scalar_value(root, recipe.path, recipe.attribute);
    const baseline = recipe.render(read);
    const regionOwner = recipe.region === undefined ? undefined : overlay.quidAtPath(recipe.region);
    if (recipe.region !== undefined && (regionOwner === undefined || !document_path_is_prefix(recipe.region, recipe.path))) {
      throw new Error("Maintained Event text requires its admitted structural owner.");
    }
    if (baseline !== current && (continuingRegion === undefined || continuingRegion !== regionOwner)) {
      throw new Error("Maintained text disagrees with its completed Document.");
    }
    const region = regionOwner === undefined ? undefined : { owner: regionOwner, baseline };
    const eventSources = recipe.eventSources?.map(({ site, path }) => {
      const receiver = overlay.quidAtPath(path);
      if (receiver === undefined) throw new Error("Maintained Event source requires an admitted attachment.");
      return { site, receiver };
    });
    const executionOwners = recipe.executionOwners?.map(({declaration, path}) => {
      const owner = overlay.quidAtPath(path);
      if (owner === undefined) throw new Error("Part executable requires an admitted occurrence.");
      return {declaration, owner};
    });
    return Object.freeze({ path: recipe.path, owner, attribute: recipe.attribute, render: recipe.render, region, eventSources, executionOwners });
  });
}

export function track_maintained_document_text(recipes: readonly MaintainedDocumentText[],
  operation: LiveMapGraphOp, overlay: LiveMapDocumentIdentityOverlay, root: HsonNode, derived?: MaintainedDocumentText, derivedRegion?: string): readonly MaintainedDocumentText[] {
  const effect = document_path_effect_for_graph_operation(operation);
  if (recipes.length === 0) return recipes;
  if (effect === undefined) {
    if (operation.op === "set-attr" || operation.op === "remove-attr" || operation.op === "replace-attrs") {
      for (const recipe of recipes) {
        if (recipe.attribute === undefined || recipe === derived || recipe.region?.owner === derivedRegion && derivedRegion !== undefined
          || operation.target.kind !== "path" || !document_path_equal(recipe.path, operation.target.path)) continue;
        const {node, namespace} = maintained_attribute_subject(root, recipe.path);
        const attribute = recipe.attribute;
        if (is_css_custom_property(attribute)) {
          const replace = operation.op === "replace-attrs";
          if (!replace && browser_attribute_name(operation.name, namespace) !== "style") continue;
          const attrs = replace ? operation.attrs : operation.op === "set-attr" ? {[operation.name]: operation.value} : {};
          const {style} = attrs;
          const previous = custom_property_at(node, attribute);
          if (has_attribute_alias(attrs, "style", "style", namespace)
            || style === null || typeof style === "boolean" || typeof style === "number"
            || inline_custom_property(style, attribute) !== previous) {
            throw new Error("An independent write cannot replace a maintained CSS custom property.");
          }
          if (previous === undefined) assert_unclaimed_custom_property(style, attribute);
          continue;
        }
        const name = browser_attribute_name(attribute, namespace);
        if (operation.op === "replace-attrs"
          ? own_attribute_value(operation.attrs, attribute) !== own_attribute_value(node.$_attrs, attribute)
            || has_attribute_alias(operation.attrs, attribute, name, namespace)
          : browser_attribute_name(operation.name, namespace) === name) {
          throw new Error("An independent write cannot replace a maintained Part attribute.");
        }
      }
    }
    return recipes;
  }
  const next: MaintainedDocumentText[] = [];
  let changed = false;
  for (const recipe of recipes) {
    if (overlay.pathForQuid(recipe.owner) === undefined) { changed = true; continue; }
    const path = transform_document_path(recipe.path, effect);
    if (path.kind === "invalid") throw new Error(`Invalid maintained text coordinate: ${path.reason}.`);
    if (path.kind === "retired" && derived !== recipe) {
      if (derivedRegion === undefined || recipe.region?.owner !== derivedRegion) {
        throw new Error("An independent write cannot replace required maintained text inside a surviving Part.");
      }
      changed = true;
      continue;
    }
    if (path.kind === "moved") {
      changed = true;
      next.push(Object.freeze({ ...recipe, path: path.path }));
    } else next.push(recipe);
  }
  return changed ? next : recipes;
}

export function prepare_maintained_text_operation(recipe: MaintainedDocumentText, root: HsonNode,
  read: ReadMaintainedValue, replacement?: {value: string | undefined}, occurrence?: import("./livemap.document.composition.js").ReadPartEvent): LiveMapGraphOp | undefined {
  const value = replacement === undefined ? recipe.render(read, occurrence) : replacement.value;
  const {attribute, path} = recipe;
  if (value === document_scalar_value(root, path, attribute)) return undefined;
  if (attribute !== undefined) {
    if (is_css_custom_property(attribute)) {
      const node = resolve_document_path(root, "document", path);
      if (!is_ordinary_element_node(node)) throw new Error("Maintained custom property lost its admitted element.");
      return custom_property_operation(path, node.$_attrs?.style, attribute, value, recipe.render.authoredStyle);
    }
    const target = {kind: "path" as const, path};
    return value === undefined ? {domain: "graph", op: "remove-attr", target, name: attribute}
      : {domain: "graph", op: "set-attr", target, name: attribute, value};
  }
  if (value === undefined) throw new Error("Maintained text lost its required value.");
  return { domain: "graph", op: "replace-content",
    target: { kind: "path", path: validate_document_path(recipe.path.slice(0, -1)) },
    index: recipe.path.at(-1)!, replacement: { $_tag: STR_TAG, $_content: [value] } };
}

function own_attribute_value(attrs: HsonNode["$_attrs"], name: string) {
  return attrs !== undefined && Object.hasOwn(attrs, name) ? attrs[name] : undefined;
}

function has_attribute_alias(attrs: Readonly<HsonNode["$_attrs"]>, attribute: string, name: string, namespace: BrowserNamespace): boolean {
  return Object.keys(attrs ?? {}).some(key => key !== attribute && browser_attribute_name(key, namespace) === name);
}

function maintained_attribute_subject(root: HsonNode, path: LiveMapDocumentPath) {
  let node = root;
  let namespace: BrowserNamespace = "html";
  for (const index of path) {
    if (is_ordinary_element_node(node)) namespace = browser_element_namespace(namespace, node.$_tag).childNamespace;
    const child = node.$_content[index];
    if (!is_Node(child)) throw new Error("Maintained attribute lost its admitted element.");
    node = child;
  }
  if (!is_ordinary_element_node(node)) throw new Error("Maintained attribute lost its admitted element.");
  return {node, namespace: browser_element_namespace(namespace, node.$_tag).namespace};
}

function document_scalar_value(root: HsonNode, path: LiveMapDocumentPath, attribute?: string): string | undefined {
  const node = resolve_document_path(root, "document", path);
  if (attribute !== undefined) {
    if (!is_ordinary_element_node(node)) throw new Error("Maintained attribute lost its admitted element.");
    const value = is_css_custom_property(attribute) ? custom_property_at(node, attribute) : own_attribute_value(node.$_attrs, attribute);
    if (value !== undefined && typeof value !== "string") throw new Error("Maintained attribute requires canonical text.");
    return value;
  }
  if (!is_Node(node) || node.$_tag !== STR_TAG || typeof node.$_content[0] !== "string") {
    throw new Error("Maintained text lost its admitted Document slot.");
  }
  return node.$_content[0];
}

/** Compare the structural render with the authored baselines at its qualified Event text slots. */
export function region_text_baseline(root: HsonNode, path: LiveMapDocumentPath,
  recipes: readonly MaintainedDocumentText[]): HsonNode {
  let baseline = root;
  for (const recipe of recipes) {
    if (recipe.region === undefined) continue;
    if (!document_path_is_prefix(path, recipe.path)) throw new Error("Maintained Event text left its structural owner.");
    const relative = recipe.path.slice(path.length);
    const value = recipe.region.baseline;
    function replace(node: HsonNode, depth: number): HsonNode {
      if (depth === relative.length) {
        const name = recipe.attribute;
        if (name !== undefined) {
          if (!is_ordinary_element_node(node)) throw new Error("Maintained attribute lost its admitted element.");
          const customProperty = is_css_custom_property(name);
          if ((customProperty ? custom_property_at(node, name) : own_attribute_value(node.$_attrs, name)) === value) return node;
          const attrs = {...node.$_attrs};
          if (customProperty) {
            const style = with_inline_custom_property(attrs.style, name, value, recipe.render.authoredStyle);
            if (style === undefined) delete attrs.style;
            else attrs.style = style;
          } else if (value === undefined) delete attrs[name];
          else Object.defineProperty(attrs, name, {value, configurable: true, enumerable: true, writable: true});
          const next = {...node};
          if (Object.keys(attrs).length) next.$_attrs = attrs;
          else delete next.$_attrs;
          return next;
        }
        if (node.$_tag !== STR_TAG || typeof node.$_content[0] !== "string" || value === undefined) {
          throw new Error("Maintained Event text lost its authored slot.");
        }
        return node.$_content[0] === value ? node : { ...node, $_content: [value] };
      }
      const index = relative[depth]!;
      const child = node.$_content[index];
      if (!is_Node(child)) throw new Error("Maintained Event text lost its authored path.");
      const next = replace(child, depth + 1);
      if (next === child) return node;
      const content = node.$_content.slice();
      content[index] = next;
      return { ...node, $_content: content };
    }
    baseline = replace(baseline, 0);
  }
  return baseline;
}

type ReadPartSource = (collection: string, member: string) => DocumentCompositionSource;

export type MaintainedDocumentRegion = Readonly<{
  owner: string;
  recipe: DocumentRegionRecipe;
  companions: RegionCompanions;
  optionalLeaves?: DocumentRegionRecipe["optionalLeaves"];
  omittedSelection?: true;
}>;

export const MAX_MAINTAINED_REGIONS = 256;

function region_output(composition: DocumentComposition): HsonNode {
  const output = composition.root.$_content[0];
  if (composition.root.$_content.length !== 1 || !is_Node(output)) {
    throw new Error("A maintained Part region must produce one rooted occurrence.");
  }
  return output;
}

export type RegionCompanions = Readonly<{ sites: string; captures: string }>;

export type RegionInputs = Readonly<{ libraries: ReadonlyMap<string, readonly LivePath[]>; work: number }>;

/** Only direct reads participate. Query and Event provenance have separate owners. */
export function observe_region_inputs<T>(parts: ReadPartSource, read: ReadMaintainedValue,
  render: (parts: ReadPartSource, read: ReadMaintainedValue) => T): { value: T; inputs?: RegionInputs } {
  const charge = read.charge;
  if (charge === undefined) return { value: render(parts, read) };
  const before = charge(0);
  const libraries = new Map<string, LivePath[]>();
  let direct = true;
  const source = (name: string) => {
    let paths = libraries.get(name);
    if (paths === undefined) libraries.set(name, paths = []);
    return paths;
  };
  const materialPath = (name: string, path: LivePath) => {
    const paths = source(name);
    if (paths[0]?.length === 0) return;
    // A whole Library dependency bounds the footprint of a wide reader.
    if (path.length === 0 || paths.length === 64) paths.splice(0, paths.length, []);
    else if (!paths.some(previous => previous.length === path.length
      && previous.every((segment, index) => segment === path[index]))) paths.push(path);
  };
  const observe = (reference: Parameters<ReadMaintainedValue>[0], material: boolean) => {
    direct &&= reference.member === undefined;
    if (material) materialPath(reference.library, reference.path);
    else source(reference.library);
  };
  const values: ReadMaintainedValue = Object.assign((reference: Parameters<ReadMaintainedValue>[0]) => {
    observe(reference, true);
    return read(reference);
  }, {
    qualify: (reference: Parameters<ReadMaintainedValue>[0]) => {
      observe(reference, false);
      read.qualify?.(reference);
    },
    eventBacked: (reference: Parameters<ReadMaintainedValue>[0]) => {
      observe(reference, false);
      return read.eventBacked?.(reference) ?? false;
    },
    hasLibrary: (name: string) => {
      source(name);
      return read.hasLibrary?.(name) ?? false;
    },
  });
  const value = render((collection, member) => {
    materialPath(collection, []);
    return parts(collection, member);
  }, values);
  return { value, inputs: direct ? { libraries, work: before - charge(0) } : undefined };
}

export function region_companions(composition: DocumentComposition): RegionCompanions {
  const sites = [], captures = [];
  for (const { data, eventArgs, outcomes, attachment: _attachment, ...descriptor } of composition.interactions) {
    sites.push(descriptor);
    captures.push([data === undefined ? undefined : emit_ordered_json(data),
      eventArgs === undefined ? undefined : emit_ordered_json(encode_event_argument_plan(eventArgs)),
      outcomes.length === 0 ? undefined : emit_ordered_json(encode_event_outcomes(outcomes))]);
  }
  return { sites: JSON.stringify([composition.scoped, composition.styles, composition.selections, sites]),
    captures: JSON.stringify(captures) };
}

/* browser-maintained:start */
function optional_region_leaves(completed: DocumentComposition) {
  if (completed.regions.length !== 1 || completed.regions[0]?.path.length !== 1) return undefined;
  return completed.regions[0].optionalLeaves;
}

/* browser-maintained:end */

export function refresh_maintained_document_region(region: MaintainedDocumentRegion, completed: DocumentComposition): MaintainedDocumentRegion {
  return Object.freeze({ ...region, companions: region_companions(completed), /* browser-maintained:start */ optionalLeaves: optional_region_leaves(completed), /* browser-maintained:end */ omittedSelection: completed.omittedSelection });
}

export function attach_maintained_document_regions(recipes: readonly DocumentRegionRecipe[], root: HsonNode,
  overlay: LiveMapDocumentIdentityOverlay, readPart: ReadPartSource, read: ReadMaintainedValue,
  saved?: DocumentRestorationEvidence,
  observe?: (region: MaintainedDocumentRegion, inputs: RegionInputs) => void): readonly MaintainedDocumentRegion[] {
  if (recipes.length > MAX_MAINTAINED_REGIONS) throw new Error("Maintained Document region count exceeds the limit.");
  return recipes.map(recipe => {
    const owner = overlay.quidAtPath(recipe.path);
    const actual = resolve_document_path(root, "document", recipe.path);
    if (owner === undefined || !is_Node(actual)) throw new Error("Maintained region requires an admitted Part occurrence.");
    const { value: completed, inputs } = observe === undefined ? { value: recipe.render(readPart, read), inputs: undefined }
      : observe_region_inputs(readPart, read, (parts, values) => recipe.render(parts, values));
    if (!canonical_graph_equal(actual, region_output(completed))) {
      throw new Error("Maintained region disagrees with its completed Document.");
    }
    if (saved !== undefined) verify_restored_region(recipe.path, completed, saved);
    const region = Object.freeze({ owner, recipe, companions: region_companions(completed),
      /* browser-maintained:start */ optionalLeaves: optional_region_leaves(completed), /* browser-maintained:end */ omittedSelection: completed.omittedSelection });
    if (inputs !== undefined && completed.interactions.length === 0 && !completed.executions?.length
      && completed.textRecipes.every(text => text.region === undefined)) observe?.(region, inputs);
    return region;
  });
}

export function track_maintained_document_regions(regions: readonly MaintainedDocumentRegion[],
  operation: LiveMapGraphOp, before: LiveMapDocumentIdentityOverlay, after: LiveMapDocumentIdentityOverlay,
  derived?: MaintainedDocumentRegion) {
  const kept = regions.filter(region => {
    if (after.pathForQuid(region.owner) === undefined) return false;
    const path = before.pathForQuid(region.owner);
    if (operation.op !== "replace-root" && operation.op !== "ensure-quid" && path !== undefined
      && document_path_is_prefix(path, operation.target.path) && derived !== region) {
      throw new Error("An independent write cannot edit a surviving maintained Part region.");
    }
    return true;
  });
  return kept.length === regions.length ? regions : kept;
}

/** Edits confined to existing scalar members cannot change container
 * membership or presence. Query projections preserve that property only if
 * every selection is fixed. A nonnumeric edit cannot change a numeric index.
 * Reject member comparisons even when two picks would render alike. */
export function stable_composition_inputs(operations: readonly LiveMapAggregateOperation[], queries: QueryResults): boolean {
  if (!operations.length) return false;
  let numeric = false;
  for (const entry of operations) {
    if (entry.target.domain !== "application") return false;
    const edit = entry.projected;
    if (edit?.kind !== "set" || typeof edit.path.at(-1) !== "string"
      || typeof edit.prev !== typeof edit.next || typeof edit.next === "object") return false;
    numeric ||= typeof edit.next === "number";
  }
  for (const { plan } of queries.values()) {
    if (plan.kind === "reference" || plan.kind === "declaration" && plan.result.kind === "value") continue;
    if (numeric) return false;
    if (plan.kind === "declaration" && plan.result.kind === "pick") {
      const operand = query_pick_index_operand(plan.result);
      if (operand === undefined || operand.kind === "reference" && operand.reference.path.length > 0) return false;
    }
  }
  return true;
}

/** The composer visits authored, non-iterated uses in output order. Qualify
 * one set against the admitted predecessor. Copy each shared ancestor at
 * most once and compare the complete proposal with the completed expansion.
 * Each resulting operation still requires scoped verification. */
function region_text_candidate(actual: HsonNode, owner: LiveMapDocumentPath) {
  const changes: { relative: LiveMapDocumentPath; replacement: HsonNode }[] = [];
  let previous: LiveMapDocumentPath | undefined;
  let invalid = false;
  const copy = (node: HsonNode): HsonNode => ({ ...node, $_content: node.$_content.slice() });

  return {
    observe(relative: LiveMapDocumentPath, replacement: HsonNode) {
      if (invalid) return;
      // Strict numeric path order makes duplicates and overlaps adjacent.
      if (relative[0] !== 0 || previous !== undefined
        && (compare_document_paths(previous, relative) >= 0 || document_path_is_prefix(previous, relative))) {
        invalid = true;
        return;
      }
      previous = relative;
      let parent = actual;
      for (let i = 1; i < relative.length - 1; i++) {
        const child = parent.$_content[relative[i]!];
        if (!is_Node(child)) return;
        parent = child;
      }
      const prior = parent.$_content[0];
      if (parent.$_tag !== ELEM_TAG || parent.$_content.length !== 1 || relative.at(-1) !== 0
        || !is_Node(prior) || prior.$_tag !== STR_TAG || prior.$_content.length !== 1
        || typeof prior.$_content[0] !== "string" || !prior.$_content[0] || prior.$_content[0] === replacement.$_content[0]) return;
      const value = replacement.$_content[0];
      if (replacement.$_tag !== STR_TAG
        || replacement.$_content.length !== 1 || typeof value !== "string" || !value) {
        invalid = true;
        return;
      }
      changes.push({ relative, replacement });
    },
    operations(expected: HsonNode): readonly LiveMapGraphOp[] | undefined {
      if (invalid || !changes.length) return;
      const proposed = copy(actual);
      const operations: LiveMapGraphOp[] = [];
      for (const { relative, replacement } of changes) {
        let before = actual, parent = proposed;
        for (let i = 1; i < relative.length - 1; i++) {
          const index = relative[i]!, child = before.$_content[index];
          if (!is_Node(child)) return;
          const current = parent.$_content[index];
          if (!is_Node(current)) return;
          const next = current === child ? copy(child) : current;
          parent.$_content[index] = next;
          before = child;
          parent = next;
        }
        parent.$_content[0] = replacement;
        operations.push({ domain: "graph", op: "replace-content", index: 0, replacement,
          target: { kind: "path", path: validate_document_path([...owner, ...relative.slice(1, -1)]) } });
      }
      if (canonical_graph_equal(proposed, expected)) return operations;
    },
  };
}

function presentation_sources(render: DocumentTextRecipe["render"],
  declarations: readonly PartExecutionDeclaration[]) {
  const fragments = render.presentation ?? render.fragments;
  if (fragments === undefined) return;
  return JSON.stringify([render.attributeScalar, render.optionalAttribute, render.authoredStyle, render.lexicalText, fragments.map(fragment => {
    if (typeof fragment === "string") return fragment;
    if ("result" in fragment) {
      const { declaration, path, qualifier } = fragment.result;
      return ["result", declarations.indexOf(declaration), path, qualifier, fragment.optional];
    }
    return "bound" in fragment ? ["bound", part_operand_evidence(fragment.bound, producer => declarations.indexOf(producer))] : ["operand", maintainedTextProof(fragment)];
  })]);
}

/** Match fixed destinations, including absent attributes, and their occurrence-owned
 * sources. The full graph comparison still qualifies the proposed text operations. */
function continuing_region_presentation(completed: DocumentComposition, installed: readonly MaintainedDocumentText[],
  root: HsonNode, regionPath: LiveMapDocumentPath, overlay: LiveMapDocumentIdentityOverlay): boolean {
  const key = (path: readonly number[], attribute?: string) => JSON.stringify([path, attribute]);
  const slots = new Map(installed.map(recipe => [key(recipe.path.slice(regionPath.length), recipe.attribute), recipe]));
  if (slots.size !== installed.length || slots.size !== completed.textRecipes.length) return false;
  const relocate = (path: LiveMapDocumentPath) => validate_document_path([...regionPath, ...path.slice(1)]);
  for (const recipe of completed.textRecipes) {
    const {attribute} = recipe;
    const slot = key(recipe.path.slice(1), attribute);
    const previous = slots.get(slot);
    if (previous === undefined || previous.owner !== overlay.quidAtPath(relocate(recipe.owner))) return false;
    slots.delete(slot);
    const events = recipe.eventSources ?? [], priorEvents = previous.eventSources ?? [];
    const executions = recipe.executionOwners ?? [], priorExecutions = previous.executionOwners ?? [];
    if (events.length !== priorEvents.length || executions.length !== priorExecutions.length) return false;
    if (events.some(({site, path}, index) => {
      const prior = priorEvents[index]!;
      return prior.receiver !== overlay.quidAtPath(relocate(path)) || prior.site.authoredPart !== site.authoredPart
        || prior.site.attachment !== site.attachment || JSON.stringify(prior.site.fields) !== JSON.stringify(site.fields);
    })) return false;

    const value = document_scalar_value(completed.root, recipe.path, attribute);
    if (attribute !== undefined && previous.region?.baseline !== value) return false;
    if (!events.length && !executions.length) {
      if (attribute === undefined || document_scalar_value(root, previous.path, attribute) !== value) return false;
      continue;
    }
    if (executions.some(({path}, index) => priorExecutions[index]!.owner !== overlay.quidAtPath(relocate(path)))) return false;
    const before = priorExecutions.map(({declaration}) => declaration);
    const after = executions.map(({declaration}) => declaration);
    const source = presentation_sources(recipe.render, after);
    if (source === undefined || source !== presentation_sources(previous.render, before)) return false;
    const evidence = (declarations: typeof before) => JSON.stringify(part_execution_evidence(
      declarations.map(declaration => ({declaration, owner: regionPath, text: []}))));
    if (executions.length && evidence(before) !== evidence(after)) return false;
  }
  return true;
}

export function prepare_maintained_region(region: MaintainedDocumentRegion, root: HsonNode,
  overlay: LiveMapDocumentIdentityOverlay, readPart: ReadPartSource, read: ReadMaintainedValue, stableInputs = false,
  observeIterator?: (execution: IteratorExecution, actual: HsonNode, expected: HsonNode) => void,
  observation?: CompositionObservation, eventText: readonly MaintainedDocumentText[] = []):
  Readonly<{ path: LiveMapDocumentPath; composition: DocumentComposition; operations: readonly LiveMapGraphOp[];
    retained?: MaintainedDocumentRegion; equalPresentation?: true; capturesOnly?: true;
    hostedTextOperations?: readonly LiveMapGraphOp[] }> {
  const path = overlay.pathForQuid(region.owner);
  const installed = path === undefined ? undefined : resolve_document_path(root, "document", path);
  if (path === undefined || !is_Node(installed)) throw new Error("Maintained region lost its admitted occurrence.");
  const actual = region_text_baseline(installed, path, eventText);
  // An invocation whose selected root disappeared is absent from the
  // admitted selection sequence. Do not infer its lexical correspondence.
  /* browser-maintained:start */
  const hostedProof = observation?.documentInputs !== undefined;
  /* browser-maintained:end */
  const text = (stableInputs /* browser-maintained:start */ || hostedProof /* browser-maintained:end */)
    && !region.omittedSelection ? region_text_candidate(actual, path) : undefined;
  let execution: IteratorExecution | undefined;
  const composition = region.recipe.render(readPart, read, text?.observe,
    observeIterator === undefined ? undefined : value => { execution = value; } /* browser-maintained:start */, observation /* browser-maintained:end */);
  const replacement = region_output(composition);
  if (execution !== undefined) observeIterator?.(execution, actual, replacement);
  // Demands are derived from these same bindings, scopes and style subjects.
  const owner = composition.regions[0]?.path;
  const narrow = text !== undefined && !composition.omittedSelection && composition.regions.length === 1
    && owner?.length === 1 && owner[0] === 0
    && continuing_region_presentation(composition, eventText, root, path, overlay);
  const companions = region_companions(composition);
  const sameSites = companions.sites === region.companions.sites;
  const sameCaptures = companions.captures === region.companions.captures;
  if (narrow && sameSites) {
    const operations = text.operations(replacement);
    if (operations !== undefined) {
      /* browser-maintained:start */
      if (hostedProof) {
        // Compare the installed authored layout before applying these effects.
        return { path, composition, operations: [replace_maintained_region(path, replacement)], hostedTextOperations: operations };
      }
      /* browser-maintained:end */
      if (sameCaptures) return { path, composition, operations, retained: region };
    }
  }
  const equalPresentation = sameSites && canonical_graph_equal(actual, replacement) ? true : undefined;
  if (equalPresentation && sameCaptures) return { path, composition, operations: [], equalPresentation };
  return { path, composition, operations: [replace_maintained_region(path, replacement)], equalPresentation,
    capturesOnly: equalPresentation };
}

export function replace_maintained_region(path: LiveMapDocumentPath, replacement: HsonNode): LiveMapGraphOp {
  return { domain: "graph", op: "replace-content",
    target: { kind: "path", path: validate_document_path(path.slice(0, -1)) },
    index: path.at(-1)!, replacement };
}

/** Saved region coordinates already belong to the qualified snapshot. Match
 * its authored contributions without using disposable stylesheet or Event IDs. */
export function verify_restored_region(path: LiveMapDocumentPath, expected: DocumentComposition, saved: DocumentRestorationEvidence): void {
  const relocate = (relative: readonly number[]) => validate_document_path([...path, ...relative.slice(1)]);
  const { scopes } = saved.document;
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
  verify_maintained_region_resources(path, expected, saved);
}

/** Match the same owned stylesheet entries and ordered symbolic Events in a
 * completed candidate or a qualified save. Independent resources are outside
 * this comparison. @internal */
export function verify_maintained_region_resources(path: LiveMapDocumentPath, expected: DocumentComposition,
  material: DocumentRestorationEvidence, description = "Saved maintained Part"): void {
  const { scopes, css } = material.document;
  const relocate = (relative: readonly number[]) => validate_document_path([...path, ...relative.slice(1)]);
  const inside = (coordinate: LiveMapDocumentPath) => document_path_is_prefix(path, coordinate);
  const targets = new Map(scopes.subjects.filter(subject => inside(subject.path))
    .map(subject => [JSON.stringify(subject.path), subject.name]));
  const names = new Set(targets.values());
  const actualStyles = document_stylesheet(css.entries.filter(entry => entry.owner !== undefined && names.has(entry.owner.name)));
  const expectedStyles = document_stylesheet(expected.styles.flatMap(style => {
    const correspondence = new Map(style.subjects.map(subject => {
      const name = targets.get(JSON.stringify(relocate(subject.path)));
      if (name === undefined) throw new Error(`${description} is missing a stylesheet subject.`);
      return [subject.name, name];
    }));
    return remap_portable_document_css_identities(style.css, correspondence).entries;
  }));
  if (!portable_document_stylesheet_equal(actualStyles, expectedStyles)) {
    throw new Error(`${description} styles disagree with their configured composition.`);
  }
  const comparable = (descriptor: OrderedProjectedValue) => {
    if (!is_ordered_projected_object(descriptor)) throw new Error("Invalid saved maintained Part Event.");
    return emit_ordered_json(ordered_projected_object(descriptor.entries.filter(([key]) => key !== "id")));
  };
  const actualEvents = material.descriptors.filter(descriptor => {
    if (ordered_projected_value_at(descriptor, ["subject", "library"]) !== material.name) return false;
    const subject = ordered_projected_value_at(descriptor, ["subject", "path"]);
    return subject !== undefined && inside(validate_document_path(subject));
  }).map(comparable);
  const expectedEvents = expected.interactions.map(attachment => comparable(composed_interaction_value(material.name,
    { ...attachment, path: relocate(attachment.path) }, "restore-verification")));
  if (JSON.stringify(actualEvents) !== JSON.stringify(expectedEvents)) {
    throw new Error(`${description} Events disagree with their configured composition.`);
  }
}
