import { ELEM_TAG, STR_TAG } from "../../core/constants.js";
import { canonical_hson_graph_equal as equal_graph } from "../../core/canonical-hson-equal.js";
import { is_Node, is_ordinary_element_node } from "../../core/node-guards.js";
import { decode_public_attrs } from "../../core/public-attrs.js";
import type { HsonNode, Primitive } from "../../core/types.js";
import { remap_portable_document_css_identities, translate_document_css_identities } from "../../internal/css/css-identity-translation.js";
import { document_stylesheet, type PortableDocumentStylesheet } from "../../internal/css/portable-document-stylesheet.js";
import { is_part_data_qualifier, part_argument_name } from "../../internal/part-placeholder.js";
import type { AuthoredReference } from "../../internal/maintained-reference.js";
import type { LiveMapDocumentPath, LiveMapGraphOp } from "../../types/livemap.types.js";
import type { CompositionSite, DocumentComposition, DocumentCompositionStyle } from "./livemap.document.composition.js";
import { livemap_document_identity_quids, type LiveMapDocumentIdentityOverlay } from "./livemap.document.identity.js";
import { stationary_subsequence, type CompositionStep } from "./livemap.document.iterator.js";
import { part_occurrence_source } from "./livemap.part-operand.js";
import { document_path_is_prefix, validate_document_path } from "./livemap.document.path.js";
import type { DocumentScopedQuads } from "./livemap.document.scoped-quad.js";
import type { PreparedDocumentScopedLibrary } from "./livemap.document.scoped-library.js";

type Layout = Readonly<{ composition: DocumentComposition; sites: readonly CompositionSite[] }>;
type Endpoint = { node?: CompositionSite; invocation?: CompositionSite };
// A retired or displaced source has no successor. An opaque origin supplies
// no basis to infer either a move or a retirement.
type IdentifySource = (reference: AuthoredReference, former: boolean) => string | null | undefined;

const path_key = (path: readonly number[]) => JSON.stringify(path);
const target = (path: readonly number[]) => ({ kind: "path" as const, path: validate_document_path(path) });

function endpoints(layout: Layout): ReadonlyMap<string, Endpoint> {
  const result = new Map<string, Endpoint>();
  for (const site of layout.sites) {
    if (site.structural) continue;
    const key = path_key(site.path);
    let endpoint = result.get(key);
    if (endpoint === undefined) result.set(key, endpoint = {});
    if (site.arguments === undefined) endpoint.node = site;
    else endpoint.invocation = site;
  }
  return result;
}

/** Document operands may have come from a separate parse in each render. */
export function has_document_operands(sites: readonly CompositionSite[]): boolean {
  return sites.some(({ authored, arguments: args }) => args !== undefined
    && (Object.keys(authored.$_attrs ?? {}).some(name => part_argument_name(name)?.kind === "doc")
      || [...args.values()].some(binding => binding.kind === "doc")));
}

/** An inserted branch carries its completed companions. Aliases of its nearest
 * continuing scope are incoming bindings in that same scope. */
function incoming_branch(composition: DocumentComposition, path: LiveMapDocumentPath,
  addedStyles: DocumentCompositionStyle[]): DocumentComposition {
  const inside = (coordinate: readonly number[]) => path.length <= coordinate.length && path.every((segment, i) => coordinate[i] === segment);
  const relocate = (coordinate: readonly number[]) => validate_document_path([0, ...coordinate.slice(path.length)]);
  const bindings = (entries: DocumentComposition["scoped"]["document"]) => entries.filter(entry => inside(entry.path))
    .map(entry => ({ ...entry, path: relocate(entry.path) }));
  const exterior = composition.scoped.occurrences.filter(scope => !inside(scope.root) && document_path_is_prefix(scope.root, path));
  const parent = exterior.at(-1);
  const styles = composition.styles.filter(style => style.css.entries.length !== 0 && style.subjects.every(subject => inside(subject.path)));
  addedStyles.push(...styles);
  return { ...composition, styles: styles.map(style => ({ ...style,
    subjects: style.subjects.map(subject => ({ ...subject, path: relocate(subject.path) })),
  })), regions: [], textRecipes: [],
    scoped: {
      document: bindings(parent?.bindings ?? composition.scoped.document),
      subjects: [],
      occurrences: composition.scoped.occurrences.filter(scope => inside(scope.root)).map(scope => ({
        root: relocate(scope.root),
        parent: scope.parent !== null && inside(scope.parent) ? relocate(scope.parent) : null,
        bindings: bindings(scope.bindings),
      })),
    },
    interactions: composition.interactions.filter(event => inside(event.path)).map(event => ({ ...event, path: relocate(event.path) })),
    identityDemands: composition.identityDemands.filter(inside).map(relocate),
  };
}

/** Lower two qualified layouts under the existing owner. Source correspondence
 * is supplied only for editable item occurrences. Hosted unreviewed repetitions
 * may continue their unchanged presentation at the same authored placements. */
export function plan_maintained_region(before: Layout, after: Layout, ownerPath: LiveMapDocumentPath,
  base: PreparedDocumentScopedLibrary, identify: IdentifySource | undefined) {
  const { overlay, scopes } = base;
  const oldRoot = before.composition.root.$_content[0], newRoot = after.composition.root.$_content[0];
  if (!is_ordinary_element_node(oldRoot) || !is_ordinary_element_node(newRoot)
    || has_document_operands(before.sites) || has_document_operands(after.sites)) return;
  const oldSites = endpoints(before), newSites = endpoints(after);
  const steps: CompositionStep[] = [];
  const addedStyles: DocumentCompositionStyle[] = [];
  const survivors = new Map<string, LiveMapDocumentPath>();
  const priorScopes = scopes.occurrences.flatMap(scope => {
    const path = overlay.pathForQuid(scope.rootQuid);
    return path !== undefined && document_path_is_prefix(ownerPath, path)
      ? [{ scope, relative: validate_document_path([0, ...path.slice(ownerPath.length)]) }] : [];
  });
  const subjects = [...livemap_document_identity_quids(overlay)].flatMap(quid => {
    const path = overlay.pathForQuid(quid);
    return path !== undefined && document_path_is_prefix(ownerPath, path)
      ? [{ quid, relative: [0, ...path.slice(ownerPath.length)] }] : [];
  });
  const sameNode = (old: HsonNode, next: HsonNode) => old.$_tag === next.$_tag
    && JSON.stringify(old.$_meta) === JSON.stringify(next.$_meta);
  const abs = (path: readonly number[]) => validate_document_path([...ownerPath, ...path.slice(1)]);
  let displaced = false;

  function compatible(old: HsonNode, next: HsonNode, a: Endpoint, b: Endpoint, owner = false): boolean {
    if (!sameNode(old, next) || a.node?.authored !== b.node?.authored || a.invocation?.authored !== b.invocation?.authored) return false;
    if (owner) return true;
    if (identify === undefined) {
      // Hosting can disclose the completed presentation. Classify the
      // argument from the authored site, independent of its presence or value.
      const authored = a.invocation?.authored;
      if (authored === undefined) return true;
      for (const name of Object.keys(authored.$_attrs ?? {})) {
        const kind = part_argument_name(name)?.kind;
        if (kind === "doc" || is_part_data_qualifier(kind)) return equal_graph(old, next);
      }
      return true;
    }
    const oldArguments = a.invocation?.arguments, newArguments = b.invocation?.arguments;
    if (oldArguments === undefined || newArguments === undefined) return oldArguments === newArguments;
    const inputs = itemInputs(a, b);
    if (inputs === "displaced") displaced = true;
    return inputs === "continuing" || inputs === "unqualified" && equal_graph(old, next);
  }

  function itemInputs(a: Endpoint, b: Endpoint): "continuing" | "displaced" | "unqualified" {
    const oldArguments = a.invocation?.arguments, newArguments = b.invocation?.arguments;
    if (oldArguments === undefined || newArguments === undefined) return "unqualified";
    let unqualified = false;
    for (const parameter of new Set([...oldArguments.keys(), ...newArguments.keys()])) {
      const former = oldArguments.get(parameter), current = newArguments.get(parameter);
      if (former?.kind === "doc" || current?.kind === "doc") return "unqualified";
      const oldValue = former?.value, newValue = current?.value;
      if ((oldValue === null || typeof oldValue !== "object") && (newValue === null || typeof newValue !== "object")) continue;
      const oldRef = part_occurrence_source(former);
      const newRef = part_occurrence_source(current);
      const oldSource = oldRef === undefined ? undefined : identify?.(oldRef, true);
      const newSource = newRef === undefined ? undefined : identify?.(newRef, false);
      if (oldSource === null) return "displaced";
      if (typeof oldSource === "string" && typeof newSource === "string") {
        if (oldSource !== newSource) return "displaced";
      } else unqualified = true;
    }
    return unqualified ? "unqualified" : "continuing";
  }

  const oldOwner = oldSites.get("[0]"), newOwner = newSites.get("[0]");
  if (oldOwner?.node === undefined || newOwner?.node === undefined || !compatible(oldRoot, newRoot, oldOwner, newOwner, true)) return;
  if (identify !== undefined && itemInputs(oldOwner, newOwner) === "displaced") return "replace-owner" as const;
  const nestedStyles = [before.composition, after.composition].some(composition =>
    composition.styles.some(style => style.subjects.some(subject => subject.path.length > 1)));
  if ((oldOwner.invocation?.unqualifiedStructuredInput || newOwner.invocation?.unqualifiedStructuredInput)
    && (nestedStyles || !equal_graph(oldRoot, newRoot))) return;

  function repeatKey(site: CompositionSite, former: boolean): string | undefined {
    if (site.repeated === undefined) return "fixed";
    const source = site.repeated.source === undefined ? undefined : identify?.(site.repeated.source, former);
    return source === undefined ? `ordinal:${site.repeated.ordinal}` : source ?? undefined;
  }

  const replace = (parent: readonly number[], index: number, replacement: HsonNode | string | number | boolean | null) => {
    steps.push({ operation: { domain: "graph", op: "replace-content", target: target(abs(parent)), index, replacement },
      ...(is_Node(replacement) && replacement.$_tag !== STR_TAG
        ? { incoming: incoming_branch(after.composition, validate_document_path([...parent, index]), addedStyles) } : {}) });
  };

  function continue_child(old: HsonNode | Primitive,
    next: HsonNode | Primitive, oldPath: readonly number[], path: readonly number[]): void {
    if (!is_Node(old) || !is_Node(next)) throw new Error("Maintained region continuation requires canonical nodes.");
    if (next.$_tag === STR_TAG) {
      if (!equal_graph(old, next)) replace(path.slice(0, -1), path.at(-1)!, next);
      return;
    }
    visit(old, next, oldPath, path);
  }

  function visit(old: HsonNode, next: HsonNode, oldPath: readonly number[], path: readonly number[]): void {
    if (is_ordinary_element_node(old)) survivors.set(path_key(oldPath), abs(path));
    if (JSON.stringify(old.$_attrs) !== JSON.stringify(next.$_attrs)) {
      const attrs = decode_public_attrs(next.$_attrs ?? {});
      if (attrs === undefined || !is_ordinary_element_node(next)) throw new Error("Maintained region changed a non-element attribute.");
      steps.push({ operation: { domain: "graph", op: "replace-attrs", target: target(abs(path)), attrs } });
    }
    const oldChildren = old.$_content, newChildren = next.$_content;
    if (old.$_tag !== ELEM_TAG && (oldChildren.length > 1 || newChildren.length > 1)) {
      throw new Error("Maintained composition has a noncanonical content carrier.");
    }
    if (old.$_tag !== ELEM_TAG) {
      if (!oldChildren.length && newChildren.length) {
        steps.push({ operation: { domain: "graph", op: "insert-content", target: target(abs(path)), index: 0, content: newChildren[0]! },
          incoming: incoming_branch(after.composition, validate_document_path([...path, 0]), addedStyles) });
      } else if (oldChildren.length && !newChildren.length) {
        steps.push({ operation: { domain: "graph", op: "remove-content", target: target(abs(path)), index: 0 } });
      } else if (oldChildren.length && newChildren.length) {
        const a = oldChildren[0]!, b = newChildren[0]!;
        if (is_Node(a) && is_Node(b) && sameNode(a, b)) visit(a, b, [...oldPath, 0], [...path, 0]);
        else if (!Object.is(a, b)) replace(path, 0, b);
      }
      return;
    }

    const positions = new Map<HsonNode, Map<string, number>>();
    for (const [i, node] of oldChildren.entries()) {
      if (!is_Node(node)) continue;
      const site = oldSites.get(path_key([...oldPath, i]));
      const location = site?.invocation ?? site?.node;
      if (location === undefined) continue;
      const key = repeatKey(location, true);
      if (key === undefined) continue;
      let group = positions.get(location.authored);
      if (group === undefined) positions.set(location.authored, group = new Map());
      if (group.has(key)) throw new Error("Maintained region predecessor contains duplicate source placements.");
      group.set(key, i);
    }
    const retained = new Map<number, number>();
    for (const [i, node] of newChildren.entries()) {
      if (!is_Node(node)) continue;
      const b = newSites.get(path_key([...path, i]));
      const location = b?.invocation ?? b?.node;
      if (location === undefined) continue;
      const key = repeatKey(location, false);
      const group = positions.get(location.authored);
      const j = key === undefined ? undefined : group?.get(key);
      if (j === undefined) continue;
      const prior = oldChildren[j];
      const a = oldSites.get(path_key([...oldPath, j]));
      if (a === undefined || b === undefined || !is_Node(prior) || !compatible(prior, node, a, b)) continue;
      if (key?.startsWith("ordinal:") && !equal_graph(prior, node)) continue;
      group!.delete(key!);
      retained.set(i, j);
    }
    if (retained.size === 0 && oldChildren.length !== newChildren.length) {
      // A nonempty canonical carrier cannot be emptied and repopulated by
      // separate scoped edits. No qualified child crosses this replacement.
      replace(path.slice(0, -1), path.at(-1)!, next);
      return;
    }
    const keep = new Set(retained.values());
    const current = [...keep].sort((a, b) => a - b);
    const order = [...retained.values()];
    // A one-for-one displacement needs just one scoped graph effect.
    if (oldChildren.length === newChildren.length && order.every((j, i) => current[i] === j)
      && [...retained].every(([i, j]) => i === j)) {
      for (const [i, node] of newChildren.entries()) {
        if (retained.has(i)) {
          continue_child(oldChildren[i]!, node, [...oldPath, i], [...path, i]);
        } else if (!is_Node(node) && Object.is(oldChildren[i], node)) continue;
        else replace(path, i, node);
      }
      return;
    }

    const parent = target(abs(path));
    const add = (operation: LiveMapGraphOp) => steps.push({ operation });
    for (let i = oldChildren.length - 1; i >= 0; i--) {
      if (!keep.has(i)) add({ domain: "graph", op: "remove-content", target: parent, index: i });
    }
    const stationary = stationary_subsequence(order);
    for (let i = order.length - 1; i >= 0; i--) {
      const j = order[i]!;
      if (stationary.has(j)) continue;
      const from = current.indexOf(j);
      current.splice(from, 1);
      const to = i === order.length - 1 ? current.length : current.indexOf(order[i + 1]!);
      current.splice(to, 0, j);
      if (from !== to) add({ domain: "graph", op: "move-content", target: parent, from, to });
    }
    if (current.some((j, i) => j !== order[i])) throw new Error("Maintained region permutation did not realize the qualified order.");
    for (const [i, node] of newChildren.entries()) {
      const j = retained.get(i);
      if (j === undefined) {
        steps.push({ operation: { domain: "graph", op: "insert-content", target: parent, index: i, content: node },
          incoming: incoming_branch(after.composition, validate_document_path([...path, i]), addedStyles) });
      } else continue_child(oldChildren[j]!, node, [...oldPath, j], [...path, i]);
    }
  }

  visit(oldRoot, newRoot, [0], [0]);
  let restoreStyles: ((result: PreparedDocumentScopedLibrary) => PortableDocumentStylesheet) | undefined;
  if (before.composition.styles.length || after.composition.styles.length) {
    const labels = new Map<string, string>();
    const label = (path: readonly number[]) => {
      const key = path_key(path);
      let name = labels.get(key);
      if (name === undefined) labels.set(key, name = "p" + labels.size);
      return name;
    };
    const entries = (style: DocumentCompositionStyle) => remap_portable_document_css_identities(style.css,
      new Map(style.subjects.map(subject => [subject.name, label(subject.path)]))).entries;
    const retained: DocumentCompositionStyle[] = [];
    const formerStyles: (DocumentCompositionStyle | number)[] = [];
    for (const style of before.composition.styles) {
      if (style.css.entries.length === 0) continue;
      const subjects = style.subjects.flatMap(subject => {
        const to = survivors.get(path_key(subject.path));
        return to === undefined ? [] : [{ ...subject, path: [0, ...to.slice(ownerPath.length)] }];
      });
      if (subjects.length === 0) {
        formerStyles.push(style.css.entries.length);
        continue;
      }
      if (subjects.length !== style.subjects.length) return displaced ? "replace-owner" as const : undefined;
      const continued = { ...style, subjects };
      retained.push(continued);
      formerStyles.push(continued);
    }
    // Graph operations retain contribution order and append incoming styles.
    // Qualify that exact order before staging the first graph operation.
    const expected = after.composition.styles.flatMap(entries);
    const actual = [...retained, ...addedStyles].flatMap(entries).map(entry => JSON.stringify(entry));
    const authored = expected.map(entry => JSON.stringify(entry));
    if (JSON.stringify(actual) !== JSON.stringify(authored)) {
      if (!displaced) return;
      // Editable graph steps can leave a pure permutation of the correct
      // contributions. Use the existing CSS replacement in the same turn,
      // using the old region's slots or replacing a contiguous block.
      if (JSON.stringify(actual.sort()) !== JSON.stringify([...authored].sort())) return "replace-owner" as const;
      const cssSlots = (state: PreparedDocumentScopedLibrary) => state.stylesheet.entries.map(entry => {
        const path = entry.owner === undefined ? undefined : state.overlay.pathForQuid(entry.owner.name);
        return path !== undefined && document_path_is_prefix(ownerPath, path);
      });
      const materialize = (layout: Layout, state: PreparedDocumentScopedLibrary) => layout.composition.styles.flatMap(style =>
        translate_document_css_identities(style.css, "inbound", {
          associations: style.subjects.map(subject => ({ name: subject.name, quid: state.overlay.quidAtPath(abs(subject.path))!,
            disposition: "authored" as const })),
          assertCurrent: state.assertCurrent,
        }).entries);
      const oldSlots = cssSlots(base);
      const positions = oldSlots.flatMap((owned, index) => owned ? [index] : []);
      const sameWidth = positions.length === expected.length;
      if (JSON.stringify(base.stylesheet.entries.filter((_, i) => oldSlots[i])) !== JSON.stringify(materialize(before, base))) {
        return "replace-owner" as const;
      }
      let prefix = 0, suffix = 0;
      let first = positions[0] ?? -1, last = positions.at(-1) ?? -1;
      if (!sameWidth && last - first + 1 !== positions.length) {
        // Independent CSS can separate continuing contributions from the
        // changed block. Trim only contributions proved to survive in order.
        const former = formerStyles.flatMap(style => typeof style === "number"
          ? Array.from({ length: style }, () => undefined) : entries(style).map(entry => JSON.stringify(entry)));
        const limit = Math.min(former.length, authored.length);
        while (prefix < limit && former[prefix] === authored[prefix]) prefix++;
        while (suffix < limit - prefix && former[former.length - 1 - suffix] === authored[authored.length - 1 - suffix]) suffix++;
        first = positions[prefix] ?? -1;
        last = positions[positions.length - 1 - suffix] ?? -1;
      }
      if (!sameWidth && (first < 0 || last < first || last - first + 1 !== positions.length - prefix - suffix)) {
        return "replace-owner" as const;
      }
      restoreStyles = result => {
        const incoming = materialize(after, result), afterSlots = cssSlots(result);
        const keys = (values: typeof incoming) => JSON.stringify(values.map(entry => JSON.stringify(entry)).sort());
        if (keys(incoming) !== keys(result.stylesheet.entries.filter((_, i) => afterSlots[i]))
          || JSON.stringify(base.stylesheet.entries.filter((_, i) => !oldSlots[i]))
            !== JSON.stringify(result.stylesheet.entries.filter((_, i) => !afterSlots[i]))) {
          throw new Error("Maintained region stylesheet continuation changed during preparation.");
        }
        if (!sameWidth) {
          return document_stylesheet([...base.stylesheet.entries.slice(0, first),
            ...incoming.slice(prefix, incoming.length - suffix), ...base.stylesheet.entries.slice(last + 1)]);
        }
        let index = 0;
        return document_stylesheet(base.stylesheet.entries.map((entry, i) => oldSlots[i] ? incoming[index++]! : entry));
      };
    }
  }
  return { steps, restoreStyles, verify(nextOverlay: LiveMapDocumentIdentityOverlay, nextScopes: DocumentScopedQuads) {
    for (const { quid, relative } of subjects) {
      const destination = survivors.get(path_key(relative));
      const actual = nextOverlay.pathForQuid(quid);
      if (destination === undefined ? actual !== undefined : nextOverlay.quidAtPath(destination) !== quid) {
        throw new Error("Maintained region lost its qualified subject correspondence.");
      }
    }
    const installed = new Map(nextScopes.occurrences.map(scope => [scope.lifetime, scope]));
    for (const { scope, relative } of priorScopes) {
      const destination = survivors.get(path_key(relative));
      const actual = installed.get(scope.lifetime);
      if (destination === undefined ? actual !== undefined
        : actual?.rootQuid !== scope.rootQuid || nextOverlay.quidAtPath(destination) !== scope.rootQuid) {
        throw new Error("Maintained region lost its qualified occurrence correspondence.");
      }
    }
  } };
}
