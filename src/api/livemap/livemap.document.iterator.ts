import { ELEM_TAG, STR_TAG } from "../../core/constants.js";
import { is_Node, is_ordinary_element_node } from "../../core/node-guards.js";
import { decode_public_attrs } from "../../core/public-attrs.js";
import { ordered_projected_array, ordered_projected_value_equal, type OrderedProjectedObject, type OrderedProjectedValue } from "../../core/ordered-projected-value.js";
import { ordered_projected_value_at } from "../../core/ordered-projected-value-mutation.js";
import type { HsonNode } from "../../core/types.js";
import { composed_interaction_value, descriptor_array, descriptor_id } from "../interactions/interactions.descriptor.js";
import type { PartDefinitionAnalysis } from "../../internal/part-definition.js";
import { is_part_data_qualifier, is_part_iterator_attribute, is_part_receiving_attribute, part_scoped_text_references, part_structural_reference, whole_part_reference, PART_OPTIONAL } from "../../internal/part-placeholder.js";
import { part_literal_sigils } from "../../internal/part-scalar-source.js";
import type { LiveMapDocumentPath, LiveMapGraphOp, LivePath } from "../../types/livemap.types.js";
import type { DocumentComposition, DocumentCompositionSource } from "./livemap.document.composition.js";
import type { LiveMapDocumentIdentityOverlay } from "./livemap.document.identity.js";
import { canonical_graph_equal } from "./livemap.document.install.js";
import { document_path_equal, document_path_is_prefix, validate_document_path } from "./livemap.document.path.js";
import type { DocumentScopedQuads } from "./livemap.document.scoped-quad.js";
import { keys_live_path, length_live_path, resolve_value_node } from "./livemap.editor.js";
import { is_livemap_projected_identity_target, transform_livemap_projected_identity_path } from "./livemap.projected.identity.js";
import type { LiveMapProjectedDataOp } from "./livemap.data-operation.js";

type Member = string | number;
export type IteratorSite = Readonly<{
  library: string;
  path: LivePath;
  site: HsonNode;
  kind: "array" | "object";
  prefix: number;
  suffix: number;
  capturesSourceMember: boolean;
  fixedParts?: true;
}>;
export type IteratorExecution = Readonly<{ site: IteratorSite; keys: readonly Member[] }>;
export type ObserveRegionIterator = (execution: IteratorExecution) => void;

/** The expansion of this authored site has unit width for each actual member.
 * Keep the first supported shape to a single direct, ordinary row site. */
export function complete_iterator_site(source: DocumentCompositionSource, analysis: PartDefinitionAnalysis): IteratorSite | undefined {
  if (source.quads?.length || analysis.parameters.size || analysis.iterators.size !== 1) return;
  const owner = source.root.$_content[0];
  if (!is_ordinary_element_node(owner) || owner.$_content.length !== 1) return;
  const cluster = owner.$_content[0];
  if (!is_Node(cluster) || cluster.$_tag !== ELEM_TAG) return;
  const connector = (node: HsonNode) => node.$_tag.toLowerCase() === "hson-part";
  const fixedParts = new Set<HsonNode>();
  const ordinaryBody = (node: HsonNode): boolean => {
    if (connector(node)) {
      if (part_structural_reference(node) !== undefined || node.$_content.length
        || ["at", "lib"].some(name => part_scoped_text_references(String(node.$_attrs?.[name] ?? "")).length
          || whole_part_reference(String(node.$_attrs?.[name] ?? "")) !== undefined)) return false;
      fixedParts.add(node);
    }
    return (node.$_tag === ELEM_TAG || node.$_tag === STR_TAG || is_ordinary_element_node(node))
    && !Object.hasOwn(node.$_attrs ?? {}, PART_OPTIONAL)
    && node.$_content.every(child => !is_Node(child) || ordinaryBody(child));
  };
  if (!ordinaryBody(owner) || !cluster.$_content.every(is_ordinary_element_node)) return;
  const [site, iterator] = [...analysis.iterators][0]!;
  function countConnectors(node: HsonNode): number {
    return Number(connector(node)) + node.$_content.reduce<number>((count, child) => count + (is_Node(child) ? countConnectors(child) : 0), 0);
  }
  if (fixedParts.size && countConnectors(site) !== fixedParts.size) return;
  if (analysis.uses.some(use => use.context === "event"
    && (use.binding?.node !== site || use.reference.optional))) return;
  const prefix = cluster.$_content.indexOf(site);
  const rowNames = new Set([iterator.value, iterator.index, iterator.key]);
  const allowedReferences = (value: unknown, sigils: ReadonlySet<number> | undefined, literal: boolean, text = false): boolean => {
    if (typeof value !== "string") return true;
    return part_scoped_text_references(value, sigils).every(reference => "namespace" in reference
      ? !literal && reference.namespace === "local" && !reference.optional && rowNames.has(reference.name)
      : text && reference.member === undefined && source.events?.has(reference.library) === true);
  };
  const attrs = (node: HsonNode, literal: boolean, definitionRoot = false): boolean =>
    Object.entries(node.$_attrs ?? {}).every(([key, value]) =>
      (definitionRoot && is_part_receiving_attribute(node.$_tag, key))
      || (node === site && is_part_iterator_attribute(key))
      || allowedReferences(value, part_literal_sigils(node.$_attrs, key), literal));
  const fixedTree = (node: HsonNode, literal: boolean): boolean => attrs(node, literal) && node.$_content.every(value =>
    is_Node(value) ? fixedTree(value, literal) : allowedReferences(value, part_literal_sigils(node, ""), literal, node.$_tag === STR_TAG));
  if (!attrs(owner, true, true) || cluster.$_content.some(node => !fixedTree(node, node !== site))) return;
  if (prefix === -1 || iterator.source.namespace !== "local" || iterator.source.optional) return;
  const local = analysis.rootLocals.find(binding => binding.name === iterator.source.name);
  if (local === undefined || !("initialization" in local) || !is_part_data_qualifier(local.initialization.kind)) return;
  const sourceOperand = local.initialization.initializer;
  if (!("library" in sourceOperand) || sourceOperand.member !== undefined) return;
  const path = [...sourceOperand.path, ...iterator.source.path];
  const capturesSourceMember = analysis.uses.some(use => use.context === "event"
    && (use.binding?.name === iterator.value || iterator.key !== undefined && use.binding?.name === iterator.key));
  return { library: sourceOperand.library, path, kind: iterator.kind, site, prefix,
    suffix: cluster.$_content.length - prefix - 1, capturesSourceMember, ...(fixedParts.size ? {fixedParts: true as const} : {}) };
}

export type CompositionStep = Readonly<{ operation: LiveMapGraphOp; incoming?: DocumentComposition }>;
export type IteratorPlan = Readonly<{
  continuing: readonly LiveMapDocumentPath[];
  steps: readonly CompositionStep[];
  changesOccupants: boolean;
  verify: (overlay: LiveMapDocumentIdentityOverlay, scopes: DocumentScopedQuads) => void;
}>;

export function iterator_event_path(descriptor: OrderedProjectedValue, library: string, owner: LiveMapDocumentPath) {
  if (ordered_projected_value_at(descriptor, ["subject", "library"]) !== library) return;
  const value = ordered_projected_value_at(descriptor, ["subject", "path"]);
  if (value === undefined) return;
  const path = validate_document_path(value);
  if (document_path_is_prefix(owner, path)) return path;
}

/** An authored region contributes one contiguous block in the installed order. */
export function iterator_event_position(descriptors: readonly OrderedProjectedValue[], library: string, owner: LiveMapDocumentPath) {
  const first = descriptors.findIndex(descriptor => iterator_event_path(descriptor, library, owner) !== undefined);
  if (first === -1) return descriptors.length;
  let ended = false;
  for (const descriptor of descriptors.slice(first + 1)) {
    if (iterator_event_path(descriptor, library, owner) === undefined) ended = true;
    else if (ended) return;
  }
  return first;
}

/** Use the completed authored order after any structural transport or
 * retirement. For hosted capture refresh, keep the binding IDs. The exact
 * projected invocation fingerprint governs realization at that site. */
export function complete_iterator_events(value: OrderedProjectedValue, library: string, owner: LiveMapDocumentPath,
  position: number, interactions: DocumentComposition["interactions"], keepBindingIds = false, keepBindingOrder = keepBindingIds,
  reassociation?: Readonly<{ descriptors: readonly OrderedProjectedObject[]; slots: ReadonlySet<number> }>): OrderedProjectedValue {
  const installed = descriptor_array(value);
  const exterior: typeof installed[number][] = [];
  const atPaths = (entries: readonly OrderedProjectedObject[], outside?: typeof exterior) => {
    const locations = new Map<string, typeof installed[number][]>();
    for (const descriptor of entries) {
      const path = iterator_event_path(descriptor, library, owner);
      if (path === undefined) { outside?.push(descriptor); continue; }
      const key = JSON.stringify(path);
      let at = locations.get(key);
      if (at === undefined) locations.set(key, at = []);
      at.push(descriptor);
    }
    return locations;
  };
  const locations = atPaths(installed, exterior);
  const priorSlots = reassociation === undefined ? undefined : atPaths(reassociation.descriptors);
  if (installed.length - exterior.length !== interactions.length || position > exterior.length)
    throw new Error("Complete iterator lost an Event registration.");
  const ordered = interactions.map((event, index) => {
    const path = validate_document_path([...owner, ...event.path.slice(1)]);
    const key = JSON.stringify(path);
    const transported = locations.get(key)?.shift();
    const priorSlot = priorSlots?.get(key)?.shift();
    // Attachment order at this exact path is fixed by the reviewed template.
    // The slot uses its pre-transport binding. The item uses its transported
    // binding, which may be fresh after item retirement.
    const former = reassociation?.slots.has(index) ? priorSlot : transported;
    if (former === undefined || transported === undefined) throw new Error("Complete iterator changed its Event attachment sites.");
    const attachment = { ...event, path };
    const next = composed_interaction_value(library, attachment, descriptor_id(former));
    for (const field of ["listener", "kind", "key"]) {
      if (!ordered_projected_value_equal(ordered_projected_value_at(former, [field])!,
        ordered_projected_value_at(next, [field])!)) {
        throw new Error("Complete iterator changed its Event registration intent.");
      }
    }
    if (ordered_projected_value_equal(former, next)) return former;
    return keepBindingIds ? next : composed_interaction_value(library, attachment);
  });
  const result = [...exterior.slice(0, position), ...ordered, ...exterior.slice(position)];
  if (reassociation !== undefined && new Set(result.map(descriptor_id)).size !== result.length) {
    throw new Error("Reviewed iterator reassociation must identify distinct Event bindings.");
  }
  if (keepBindingOrder && !result.every((descriptor, index) => descriptor_id(descriptor) === descriptor_id(installed[index]!))) {
    throw new Error("Maintained Event capture changed its binding order.");
  }
  return result.every((descriptor, index) => descriptor === installed[index]) ? value : ordered_projected_array(result);
}

function members(root: HsonNode, site: IteratorSite): readonly Member[] | undefined {
  const keys = site.kind === "object" ? keys_live_path(root, site.path) : undefined;
  const length = site.kind === "array" ? length_live_path(root, site.path) : undefined;
  const result = length === undefined ? keys : Array.from({ length }, (_, i) => i);
  return result?.every(key => {
    const member = resolve_value_node(root, [...site.path, key]);
    return member !== undefined && is_livemap_projected_identity_target(member);
  }) ? result : undefined;
}

function body(node: HsonNode, width: number): readonly HsonNode[] | undefined {
  if (width === 0 && node.$_content.length === 0) return [];
  const cluster = node.$_content[0];
  if (node.$_content.length !== 1 || !is_Node(cluster) || cluster.$_tag !== ELEM_TAG
    || cluster.$_content.length !== width || !cluster.$_content.every(is_ordinary_element_node)) return;
  return cluster.$_content;
}

function correspondence(site: IteratorSite, former: readonly Member[], next: readonly Member[], effects: readonly LiveMapProjectedDataOp[]) {
  const direct = new Map(next.map((key, ordinal) => [key, ordinal]));
  const joined = new Map<number, number>();
  for (const [ordinal, key] of former.entries()) {
    let path: LivePath | undefined = [...site.path, key];
    for (const effect of effects) {
      path = transform_livemap_projected_identity_path(path, effect);
      if (path === undefined) break;
    }
    if (path === undefined || path.length !== site.path.length + 1 || !site.path.every((key, i) => key === path[i])) continue;
    const destination = direct.get(path[site.path.length]!);
    if (destination === undefined || joined.has(destination)) throw new Error("Complete iterator has inconsistent Data correspondence.");
    joined.set(destination, ordinal);
  }
  return joined;
}

/** Longest increasing survivor subsequence. Every other survivor moves once. */
export function stationary_subsequence(order: readonly number[]): ReadonlySet<number> {
  const ends: number[] = [], previous: number[] = [];
  for (const [index, row] of order.entries()) {
    let lo = 0, hi = ends.length;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      if (order[ends[mid]!]! < row) lo = mid + 1;
      else hi = mid;
    }
    previous[index] = ends[lo - 1] ?? -1;
    ends[lo] = index;
  }
  const keep = new Set<number>();
  for (let index = ends.at(-1) ?? -1; index !== -1; index = previous[index]!) keep.add(order[index]!);
  return keep;
}

const target = (path: readonly number[]) => ({ kind: "path" as const, path: validate_document_path(path) });

function update_fixed_body(before: HsonNode, after: HsonNode, path: readonly number[], steps: CompositionStep[]): void {
  if (canonical_graph_equal(before, after)) return;
  if (before.$_tag !== after.$_tag || before.$_content.length !== after.$_content.length
    || JSON.stringify(before.$_meta) !== JSON.stringify(after.$_meta)) {
    throw new Error("Complete iterator changed its fixed row structure.");
  }
  if (JSON.stringify(before.$_attrs) !== JSON.stringify(after.$_attrs)) {
    const attrs = decode_public_attrs(after.$_attrs ?? {});
    if (attrs === undefined || !is_ordinary_element_node(after)) throw new Error("Complete iterator changed a non-element attribute.");
    steps.push({ operation: { domain: "graph", op: "replace-attrs", target: target(path), attrs } });
  }
  for (const [index, value] of after.$_content.entries()) {
    const prior = before.$_content[index];
    if (is_Node(prior) && is_Node(value)) update_fixed_body(prior, value, [...path, index], steps);
    else if (!is_Node(prior) && !is_Node(value)) {
      if (!Object.is(prior, value)) steps.push({ operation: { domain: "graph", op: "replace-content",
        target: target(path), index, replacement: value } });
    } else throw new Error("Complete iterator changed its fixed row content type.");
  }
}

/** A whole cluster can be inserted when it was empty. Row insertion otherwise
 * rebases the exact finished scope and demands into a single existing operand. */
function slice_incoming(composition: DocumentComposition, from: LiveMapDocumentPath): DocumentComposition {
  const relocate = (path: readonly number[]) => validate_document_path([0, ...path.slice(from.length)]);
  const within = (path: readonly number[]) => from.length <= path.length && from.every((index, i) => path[i] === index);
  const occurrences = composition.scoped.occurrences.filter(scope => within(scope.root)).map(scope => ({
    root: relocate(scope.root), parent: scope.parent !== null && within(scope.parent) ? relocate(scope.parent) : null,
    bindings: scope.bindings.map(binding => {
      if (!within(binding.path)) throw new Error("Complete iterator has an exterior row binding.");
      return { ...binding, path: relocate(binding.path) };
    }),
  }));
  const interactions = composition.interactions.filter(event => within(event.path))
    .map(event => ({ ...event, path: relocate(event.path) }));
  return { ...composition, styles: [], interactions, selections: [], textRecipes: [], regions: [],
    scoped: { document: [], subjects: [], occurrences }, identityDemands: composition.identityDemands.filter(within).map(relocate) };
}

export function plan_complete_iterator(execution: IteratorExecution, sourceBefore: HsonNode, sourceAfter: HsonNode,
  effects: readonly LiveMapProjectedDataOp[], actual: HsonNode, expected: HsonNode, ownerPath: LiveMapDocumentPath,
  ownerQuid: string, overlay: LiveMapDocumentIdentityOverlay, scopes: DocumentScopedQuads,
  composition: DocumentComposition, role: "slot" | "item" | "mixed" = "item"): IteratorPlan | undefined {
  const { site, keys } = execution, { prefix, suffix } = site;
  const oldKeys = members(sourceBefore, site), newKeys = members(sourceAfter, site);
  const nested = site.fixedParts && composition.fixedIteratorChildren === true;
  // Scalar/mixed collections and unsupported companion shapes are outside the guarantee.
  if (site.fixedParts && (!nested || role !== "item")) return;
  if (oldKeys === undefined || newKeys === undefined || newKeys.length !== keys.length || newKeys.some((key, i) => key !== keys[i])
    || composition.omittedSelection || composition.regions.length !== 1 || composition.textRecipes.some(recipe => recipe.region === undefined)
    || !nested && composition.selections.length !== 1) return;
  const old = body(actual, prefix + oldKeys.length + suffix), next = body(expected, prefix + keys.length + suffix);
  if (old === undefined || next === undefined) return;

  const cx = validate_document_path([...ownerPath, 0]);
  const oldScopes = new Map(scopes.occurrences.filter(scope => {
    const path = overlay.pathForQuid(scope.rootQuid);
    return path !== undefined && document_path_is_prefix(ownerPath, path);
  }).map(scope => [JSON.stringify(overlay.pathForQuid(scope.rootQuid)), scope]));
  const owner = oldScopes.get(JSON.stringify(ownerPath));
  const former = oldKeys.map((_, i) => oldScopes.get(JSON.stringify([...cx, prefix + i])));
  const finished = composition.scoped.occurrences;
  if (owner?.rootQuid !== ownerQuid || owner.parent !== null || !nested && oldScopes.size !== former.length + 1
    || former.some((row, i) => row?.parent !== owner.lifetime || overlay.quidAtPath(validate_document_path([...cx, prefix + i])) !== row.rootQuid)
    || !nested && finished.length !== keys.length + 1 || !finished.some(scope => document_path_equal(scope.root, validate_document_path([0])) && scope.parent === null)) return;
  const rowScopes = new Map(finished.filter(scope => scope.parent !== null && document_path_equal(scope.parent, validate_document_path([0])))
    .map(scope => [JSON.stringify(scope.root), scope]));
  if (!keys.every((_, i) => rowScopes.has(JSON.stringify([0, 0, prefix + i])))) return;

  for (let i = 0; i < prefix; i++) if (!canonical_graph_equal(old[i]!, next[i]!)) return;
  for (let i = 0; i < suffix; i++) if (!canonical_graph_equal(old[old.length - suffix + i]!, next[next.length - suffix + i]!)) return;
  if (actual.$_tag !== expected.$_tag || JSON.stringify(actual.$_attrs) !== JSON.stringify(expected.$_attrs)
    || JSON.stringify(actual.$_meta) !== JSON.stringify(expected.$_meta)) return;

  if (role !== "item" && oldKeys.length !== keys.length) return;
  const links = role === "slot" ? new Map(keys.map((_, ordinal) => [ordinal, ordinal]))
    : correspondence(site, oldKeys, keys, effects);
  const changesOccupants = role === "mixed"
    && (links.size !== keys.length || [...links].some(([to, from]) => to !== from));
  const survivors = new Set(links.values());
  const descendants = new Map<string, NonNullable<(typeof former)[number]>>();
  if (nested) {
    const offset = cx.length;
    for (const scope of finished) {
      if (scope.root.length <= 3) continue;
      const ordinal = scope.root[2]! - prefix;
      const from = links.get(ordinal);
      if (from === undefined) continue;
      const predecessor = [...cx, prefix + from, ...scope.root.slice(3)];
      const prior = oldScopes.get(JSON.stringify(predecessor));
      const priorParent = scope.parent === null ? undefined
        : oldScopes.get(JSON.stringify([...cx, prefix + from, ...scope.parent.slice(3)]));
      if (prior === undefined || priorParent === undefined || prior.parent !== priorParent.lifetime
        || predecessor.length <= offset + 1) return;
      descendants.set(JSON.stringify([...cx, prefix + ordinal, ...scope.root.slice(3)]), prior);
    }
    const continuingDescendants = [...oldScopes.values()].filter(scope => {
      const path = overlay.pathForQuid(scope.rootQuid)!;
      return path.length > offset + 1 && survivors.has(path[offset]! - prefix);
    });
    if (continuingDescendants.length !== descendants.size) return;
  }
  const steps: CompositionStep[] = [];
  if (old.length === 0 && next.length !== 0) {
    steps.push({ operation: { domain: "graph", op: "insert-content", target: target(ownerPath), index: 0, content: expected.$_content[0]! },
      incoming: slice_incoming(composition, validate_document_path([0, 0])) });
  } else if (old.length !== 0 && next.length === 0) {
    steps.push({ operation: { domain: "graph", op: "remove-content", target: target(ownerPath), index: 0 } });
  } else if (old.length !== 0 && next.length !== 0 && prefix + suffix === 0 && links.size === 0) {
    steps.push({ operation: { domain: "graph", op: "replace-content", target: target(ownerPath), index: 0, replacement: expected.$_content[0]! },
      incoming: slice_incoming(composition, validate_document_path([0, 0])) });
  } else {
    const current = [...survivors].sort((a, b) => a - b);
    for (let i = oldKeys.length - 1; i >= 0; i--) if (!survivors.has(i)) {
      steps.push({ operation: { domain: "graph", op: "remove-content", target: target(cx), index: prefix + i } });
    }
    const order = [...links].sort(([left], [right]) => left - right).map(([, row]) => row);
    const keep = stationary_subsequence(order);
    for (let i = order.length - 1; i >= 0; i--) {
      const row = order[i]!;
      if (keep.has(row)) continue;
      const from = current.indexOf(row);
      current.splice(from, 1);
      const successor = order[i + 1];
      const to = successor === undefined ? current.length : current.indexOf(successor);
      current.splice(to, 0, row);
      if (from !== to) steps.push({ operation: { domain: "graph", op: "move-content", target: target(cx), from: prefix + from, to: prefix + to } });
    }
    if (current.some((row, i) => row !== order[i])) throw new Error("Complete iterator permutation failed.");
    for (const [i] of keys.entries()) {
      const from = links.get(i), index = prefix + i;
      if (from === undefined) steps.push({ operation: { domain: "graph", op: "insert-content", target: target(cx), index, content: next[index]! },
        incoming: slice_incoming(composition, validate_document_path([0, 0, index])) });
      else update_fixed_body(old[prefix + from]!, next[index]!, [...cx, index], steps);
    }
  }
  const continuing = [...links.values()].map(from => validate_document_path([...cx, prefix + from]));
  return { steps, changesOccupants, continuing, verify(overlay, scopes) {
    const byLifetime = new Map(scopes.occurrences.map(row => [row.lifetime, row]));
    const finalOwner = overlay.pathForQuid(ownerQuid);
    if (byLifetime.get(owner.lifetime)?.rootQuid !== ownerQuid
      || finalOwner === undefined || !document_path_equal(finalOwner, ownerPath)) throw new Error("Complete iterator lost its structural owner.");
    const oldLifetimes = new Set(former.map(row => row!.lifetime));
    const finalRows = new Map(scopes.occurrences.filter(row => row.parent === owner.lifetime)
      .map(scope => [JSON.stringify(overlay.pathForQuid(scope.rootQuid)), scope]));
    if (finalRows.size !== keys.length) throw new Error("Complete iterator scope count disagrees with its candidate.");
    for (const [i] of keys.entries()) {
      const row = finalRows.get(JSON.stringify([...cx, prefix + i]));
      const from = links.get(i);
      const prior = from === undefined ? undefined : former[from];
      if (row === undefined || (prior === undefined ? oldLifetimes.has(row.lifetime)
        : row.lifetime !== prior.lifetime || row.rootQuid !== prior.rootQuid)) {
        throw new Error("Complete iterator row scope disagrees with its Data lineage.");
      }
    }
    if (nested) {
      const existing = new Set([...oldScopes.values()].map(scope => scope.lifetime));
      const expected = new Set([owner.lifetime, ...[...descendants.values()].map(scope => scope.lifetime),
        ...[...survivors].map(index => former[index]!.lifetime)]);
      const byPath = new Map(scopes.occurrences.map(scope => [JSON.stringify(overlay.pathForQuid(scope.rootQuid)), scope]));
      for (const scope of finished) {
        if (scope.root.length <= 3) continue;
        const path = JSON.stringify([...ownerPath, ...scope.root.slice(1)]);
        const installed = byPath.get(path);
        const prior = descendants.get(path);
        if (installed === undefined || (prior === undefined ? existing.has(installed.lifetime)
          : installed.lifetime !== prior.lifetime || installed.rootQuid !== prior.rootQuid)) {
          throw new Error("Complete iterator changed a fixed child occurrence.");
        }
      }
      for (const lifetime of existing) if (!expected.has(lifetime) && byLifetime.has(lifetime)) {
        throw new Error("Complete iterator retained a retired child scope.");
      }
    }
    for (const [i, row] of former.entries()) if (!survivors.has(i) && byLifetime.has(row!.lifetime)) {
      throw new Error("Complete iterator retained a retired row.");
    }
  } };
}
