import { foreign_attribute } from "./foreign-attribute.js";
import { DOCUMENT_CSS_ANCHOR, document_css_anchor_matches } from "./document-css-anchors.js";
import { NativeEffects } from "./native-effects.js";
import { parent_for_node } from "../../api/livetree/lifecycle/graph-ownership.js";
import { runtime_for_node } from "../../api/livetree/runtime/livetree-runtime.js";
import type { HsonNode } from "../../core/types.js";
import {
  BROWSER_HTML_NAMESPACE,
  BROWSER_SVG_NAMESPACE,
  plan_browser_realization,
  type BrowserNamespace,
  type BrowserRealizationElement,
  type BrowserRealizationNode,
  type BrowserRealizationPlan,
  type BrowserRealizationWrapper,
} from "./browser-realization-plan.js";
import {
  ensure_quid,
  register_supplied_livetree_quid,
} from "../../api/livetree/quid/data-quid.js";
import type { LiveTreeRuntime } from "../../api/livetree/runtime/livetree-runtime.js";
import {
  get_dom_for_node,
  get_el_for_node,
  get_node_for_dom,
  link_node_to_dom,
  link_node_to_el,
} from "../../api/livetree/utils/node-map-helpers.js";
import { record_livetree_materialization } from "../../api/livetree/debug/materialization-profile.js";

export type BrowserProjectionIdentityAuthority = "standalone" | "linked";

export type BrowserRealizationMatch = Readonly<{
  links: readonly Readonly<{ canonicalNode: HsonNode; domNode: Node }>[];
}>;

const RUNTIME_INFRASTRUCTURE = new WeakSet<Node>();

/** Classify an exact runtime-owned support subtree without tolerating arbitrary DOM. @internal */
export function mark_runtime_infrastructure(node: Node): void {
  RUNTIME_INFRASTRUCTURE.add(node);
}

/** Roll back an infrastructure claim when exact continuation construction aborts. @internal */
export function unmark_runtime_infrastructure(node: Node): void {
  RUNTIME_INFRASTRUCTURE.delete(node);
}

/** Whether a node was explicitly claimed by runtime infrastructure. @internal */
export function is_runtime_infrastructure(node: Node): boolean {
  return RUNTIME_INFRASTRUCTURE.has(node);
}

/** Materialize one immutable plan through native DOM factories. @internal */
export function materialize_browser_realization(
  plan: BrowserRealizationPlan,
  runtime: LiveTreeRuntime,
  ownerDocument: Document,
  identityAuthority: BrowserProjectionIdentityAuthority | "unowned",
  assertCurrent?: () => void,
): Node {
  if (plan.roots.length === 1) return materialize_node(plan.roots[0]!, runtime, ownerDocument, identityAuthority, undefined, assertCurrent);
  const fragment = ownerDocument.createDocumentFragment();
  record_livetree_materialization("domFragmentsCreated");
  for (const root of plan.roots) fragment.appendChild(materialize_node(root, runtime, ownerDocument, identityAuthority, undefined, assertCurrent));
  return fragment;
}

/** Check retained native kinds, tags and namespaces throughout a receiving plan
 * before transfer staging moves anything. Text and attrs may still reconcile. */
export function assert_retained_browser_realization_compatibility(plan: BrowserRealizationPlan, ownerDocument?: Document): void {
  const visit = (node: BrowserRealizationNode): void => {
    const retained = node.canonicalNode === undefined ? undefined : get_dom_for_node(node.canonicalNode);
    if (retained !== undefined) assert_retained_kind(node, retained, ownerDocument);
    if (node.kind === "element" || node.kind === "wrapper") for (const child of node.children) visit(child);
  };
  for (const root of plan.roots) visit(root);
}

function assert_retained_kind(plan: BrowserRealizationNode, retained: Node, ownerDocument?: Document): void {
  if (ownerDocument !== undefined && retained.ownerDocument !== ownerDocument) {
    throw new Error("A retained browser realization cannot move between documents implicitly.");
  }
  if (plan.kind === "text" || plan.kind === "marker") {
    if (retained.nodeType !== (plan.kind === "text" ? 3 : 8)) throw new Error("Retained realization has the wrong native kind.");
    return;
  }
  const element = plan.canonicalNode === undefined ? undefined : get_el_for_node(plan.canonicalNode);
  const expectedNamespace = plan.namespace === "svg" ? BROWSER_SVG_NAMESPACE : BROWSER_HTML_NAMESPACE;
  const tagMatches = element !== undefined && (plan.namespace === "html"
    ? element.localName.toLowerCase() === plan.localName : element.localName === plan.localName);
  if (element === undefined || element !== retained || element.namespaceURI !== expectedNamespace || !tagMatches) {
    throw new Error(`Retained Element namespace or tag does not match planned <${plan.localName}>.`);
  }
}

/** Verify exact parser output against a plan without writing. @internal */
export function match_browser_realization_root(
  plan: BrowserRealizationPlan,
  target: Element,
  options: Readonly<{ allowRuntimeInfrastructure?: boolean; retainRuntimeInfrastructure?: readonly Node[];
    allowPriorMarkers?: boolean; retainLocalEditable?: boolean; observe?: (plan: BrowserRealizationNode, native: Node) => void }> = {},
): BrowserRealizationMatch {
  const root = get_browser_plan_root(plan);
  const links: Array<Readonly<{ canonicalNode: HsonNode; domNode: Node }>> = [];
  match_node(root, target, target.ownerDocument, links,
    options.allowRuntimeInfrastructure === true, options.retainRuntimeInfrastructure, options.allowPriorMarkers, options.observe, target.ownerDocument.defaultView?.Node, options.retainLocalEditable);
  return Object.freeze({ links: Object.freeze(links) });
}

/** Verify that every canonical-backed plan node retains the exact admitted mapping. @internal */
export function assert_browser_realization_mappings(match: BrowserRealizationMatch): void {
  for (const link of match.links) {
    if (get_dom_for_node(link.canonicalNode) !== link.domNode
      || get_node_for_dom(link.domNode) !== link.canonicalNode) {
      throw new Error("Browser realization mapping no longer matches its canonical plan.");
    }
  }
}

export function plan_mounted_browser_owner(owner: HsonNode, candidate = owner): BrowserRealizationElement | undefined {
  const element = get_el_for_node(owner);
  if (element === undefined) return;
  const plan = plan_browser_realization(candidate, {
    parentNamespace: browser_parent_namespace_for_target(element, owner.$_tag), capability: "dom",
  });
  const root = plan.roots[0];
  if (root?.kind !== "element") throw new Error("Mounted owner did not produce one Element plan.");
  return candidate === owner ? root : { ...root, canonicalNode: owner };
}

/** Pin the actual parent and the canonical placement at this operation's predecessor.
 * A root owned by the caller can be detached. A mapped descendant cannot be. */
export function capture_owned_native_position(owner: HsonNode): () => boolean {
  const element = get_el_for_node(owner);
  if (element === undefined) return () => get_el_for_node(owner) === undefined;
  const document = element.ownerDocument;
  const position = element.parentNode;
  const runtime = runtime_for_node(owner);
  const parent = nearest_mapped_parent(owner);
  const parentPosition = parent === undefined ? undefined : capture_owned_native_position(parent);
  const plan = plan_mounted_browser_owner(parent ?? owner)!;
  const target = parent === undefined ? undefined : child_target(get_el_for_node(parent)!, plan);
  // Complex derived owners retain their existing lowering path. Their direct
  // native parent still has to stay in the mapped parent's realization.
  const route = parent === undefined ? undefined : plan_native_position(plan.children, owner);
  const match = parent === undefined ? plan : route?.at(-1)?.plan ?? plan_mounted_browser_owner(owner)!;
  return () => {
    if (get_el_for_node(owner) !== element || get_node_for_dom(element) !== owner
      || runtime_for_node(owner) !== runtime || element.ownerDocument !== document || element.parentNode !== position
      || !matches_native_kind(match, element, document)) return false;
    if (parent === undefined) return true;
    if (nearest_mapped_parent(owner) !== parent || !parentPosition!()) return false;
    if (route === undefined) return false;
    let container = target!;
    for (const { index, plan: step } of route) {
      const native = direct_children(container)[index];
      if (native === undefined || !matches_native_kind(step, native, container.ownerDocument)) return false;
      if (step.kind !== "wrapper") return native === element;
      if (get_node_for_dom(native) !== undefined) return false;
      container = native as Element;
    }
    return false;
  };
}

function plan_native_position(children: readonly BrowserRealizationNode[], owner: HsonNode):
  readonly Readonly<{ index: number; plan: BrowserRealizationNode }>[] | undefined {
  for (const [index, child] of children.entries()) {
    if (child.canonicalNode === owner) return [{ index, plan: child }];
    if (child.kind !== "wrapper") continue;
    const nested = plan_native_position(child.children, owner);
    if (nested !== undefined) return [{ index, plan: child }, ...nested];
  }
}

export function nearest_mapped_parent(owner: HsonNode): HsonNode | undefined {
  for (let parent = parent_for_node(owner); parent !== undefined; parent = parent_for_node(parent)) {
    if (get_el_for_node(parent) !== undefined) return parent;
  }
}

type PreciseChildren = Readonly<{
  qualify: () => void;
  apply: (effects: NativeEffects, assertCurrent: () => void) => void;
  verify: () => void;
  verifyPublished: () => void;
}>;

/** Lower one contiguous fresh insertion, one removal/replacement, or scalar
 * changes over the same children. Any retained movement falls outside this proof. */
export function prepare_precise_browser_children(
  before: BrowserRealizationElement,
  after: BrowserRealizationElement,
  owns: () => boolean,
  runtime: LiveTreeRuntime,
): PreciseChildren | undefined {
  if (before.canonicalNode !== after.canonicalNode || before.childTarget !== "element" || after.childTarget !== "element"
    || before.children.some(child => child.kind === "wrapper") || after.children.some(child => child.kind === "wrapper")) return;
  const prior = before.children, next = after.children;
  let start = 0;
  while (start < Math.min(prior.length, next.length) && same_slot(prior[start]!, next[start]!)) start++;
  let oldEnd = prior.length, newEnd = next.length;
  while (oldEnd > start && newEnd > start && same_slot(prior[oldEnd - 1]!, next[newEnd - 1]!)) { oldEnd--; newEnd--; }
  const retiring = prior.slice(start, oldEnd);
  const incoming = next.slice(start, newEnd);
  if (retiring.length > 1 || (retiring.length === 1 && incoming.length > 1)
    || retiring.some(child => child.canonicalNode === undefined)
    || incoming.some(child => child.canonicalNode === undefined)
    || retiring.some(child => next.some(candidate => same_slot(child, candidate)))) return;

  // The projected planner can retain CharacterData under a retired sibling
  // (for example a maintained Deck slide). Carry that exact correspondence
  // only inside this replacement. Retained elements and cross-owner movement
  // still require the separate placement machinery.
  const oldCharacters = new Map<HsonNode, BrowserRealizationNode>();
  const carried = new Set<HsonNode>();
  if (retiring.length === 1 && incoming.length === 1) visit_plan(retiring[0]!, (plan, direct) => {
    if (direct && plan.canonicalNode !== undefined && (plan.kind === "text" || plan.kind === "marker")) {
      oldCharacters.set(plan.canonicalNode, plan);
    }
  });
  let unsupported = false;
  for (const child of incoming) visit_plan(child, (plan, direct) => {
    const subject = plan.canonicalNode;
    if (subject === undefined || get_dom_for_node(subject) === undefined) return;
    const prior = oldCharacters.get(subject);
    if (!direct || prior === undefined || !same_slot(prior, plan) || child === plan) unsupported = true;
    else carried.add(subject);
  });
  if (unsupported) return;

  const element = get_el_for_node(before.canonicalNode)!;
  const document = element.ownerDocument;
  let priorNodes: Node[] = [], priorRaw: Node[] = [];
  let expected: Node[] = [];
  let resultNodes: Node[] = [];
  const subjects = new Map<Node, BrowserRealizationNode>();
  const placeholders = new Map<Node, HsonNode>();
  const transfers: Array<{ source: Node; placeholder: Node; from: BrowserRealizationNode; value: string }> = [];
  const at = (nodes: readonly Node[]): boolean => owns() && same_nodes(direct_children(element), nodes)
    && nodes.every(node => matches_owned_child(subjects.get(node)!, node, document, runtime));
  const verifyNodes = (plans: readonly BrowserRealizationNode[], nodes: readonly Node[]): boolean => (
    plans.length === nodes.length && plans.every((plan, index) =>
      matches_owned_child(plan, nodes[index]!, document, runtime) && matches_character_value(plan, nodes[index]!))
  );
  const verifyPublished = (): void => {
    if (!at(resultNodes) || !verifyNodes(next, resultNodes)
      || next.some((plan, index) => plan.kind === "marker" && resultNodes[index]!.nodeValue !== plan.value)
      || incoming.some((plan, index) => !matches_owned_subtree(plan, resultNodes[start + index]!, document, runtime, true))) {
      throw new Error("Mounted native children do not match the qualified successor.");
    }
  };
  return {
    qualify() {
      priorRaw = Array.from(element.childNodes);
      priorNodes = priorRaw.filter(node => !is_runtime_infrastructure(node));
      if (priorNodes.length !== prior.length) throw new Error("Mounted native predecessor child count changed.");
      priorNodes.forEach((node, index) => subjects.set(node, prior[index]!));
      if (!at(priorNodes) || !verifyNodes(prior, priorNodes)
        || retiring.some((plan, index) => !matches_owned_subtree(plan, priorNodes[start + index]!, document, runtime))) {
        throw new Error("Mounted native children do not match the qualified predecessor.");
      }
      expected = priorNodes;
    },
    apply(effects, assertCurrent) {
      const fresh = incoming.map(child => materialize_node(child, runtime, document, "linked", (plan, source, realm) => {
        const subject = plan.canonicalNode!;
        if (!carried.has(subject) || (plan.kind !== "text" && plan.kind !== "marker")) return;
        if (!matches_owned_child(plan, source, realm, runtime)) throw new Error("Retained CharacterData realm or kind changed.");
        const placeholder = plan.kind === "text" ? realm.createTextNode(plan.value) : realm.createComment(plan.value);
        placeholders.set(placeholder, subject);
        transfers.push({ source, placeholder, from: oldCharacters.get(subject)!, value: plan.value });
        return placeholder;
      }, assertCurrent));
      fresh.forEach((node, index) => subjects.set(node, incoming[index]!));
      assertCurrent();
      if (!at(priorNodes) || !same_nodes(Array.from(element.childNodes), priorRaw) || !verifyNodes(prior, priorNodes)
        || fresh.some((node, index) => node.parentNode != null || !matches_owned_subtree(incoming[index]!, node, document, runtime, true, placeholders))) {
        throw new Error("Native placement changed during detached materialization.");
      }
      const retired = retiring.length === 0 ? undefined : priorNodes[start]!;
      const anchor = priorNodes[oldEnd] ?? null;
      const native = document.defaultView?.Node?.prototype;
      const run = (introduced: Node | undefined, removed: Node | undefined, insertion: number): void => {
        const previous = expected;
        const desired = previous.slice();
        desired.splice(insertion, removed === undefined ? 0 : 1, ...(introduced === undefined ? [] : [introduced]));
        // Canonical append ends before the runtime-owned tail (such as ordered
        // stylesheet carriers). An inverse uses the exact raw sibling anchor.
        const raw: Node[] = Array.from(element.childNodes);
        const nextAnchor = removed !== undefined ? removed.nextSibling ?? null
          : previous[insertion] ?? (previous.length === 0 ? element.firstChild : previous.at(-1)!.nextSibling) ?? null;
        const afterRaw = raw.slice();
        const rawIndex = removed !== undefined ? raw.indexOf(removed) : nextAnchor === null ? raw.length : raw.indexOf(nextAnchor);
        if (rawIndex < 0) throw new Error("Native sibling anchor left the qualified owner.");
        afterRaw.splice(rawIndex, removed === undefined ? 0 : 1, ...(introduced === undefined ? [] : [introduced]));
        effects.write(
          () => at(previous) && same_nodes(Array.from(element.childNodes), raw) && (introduced === undefined || introduced.parentNode == null
            && matches_owned_subtree(subjects.get(introduced)!, introduced, document, runtime, false, placeholders)),
          () => at(desired) && same_nodes(Array.from(element.childNodes), afterRaw) && (removed === undefined || removed.parentNode == null
            && matches_owned_subtree(subjects.get(removed)!, removed, document, runtime)),
          () => {
            if (removed === undefined) element.insertBefore(introduced!, nextAnchor);
            else if (introduced === undefined) element.removeChild(removed);
            else element.replaceChild(introduced, removed);
          },
          () => {
            if (removed === undefined) (native?.removeChild ?? element.removeChild).call(element, introduced!);
            else if (introduced === undefined) (native?.insertBefore ?? element.insertBefore).call(element, removed, nextAnchor);
            else (native?.replaceChild ?? element.replaceChild).call(element, removed, introduced);
          },
        );
        expected = desired;
        assertCurrent();
      };
      if (retired !== undefined) run(fresh[0], retired, start);
      else for (let index = 0; index < fresh.length; index++) run(fresh[index], undefined, start + index);
      resultNodes = [...priorNodes.slice(0, start), ...fresh, ...priorNodes.slice(oldEnd)];
      if (!at(resultNodes) || (anchor !== null && anchor.parentNode !== element)) {
        throw new Error("Mounted owner lost its qualified native successor.");
      }
      const transferred = new Set<HsonNode>();
      for (const { source, placeholder, from, value } of transfers) {
        if (!matches_owned_subtree(retiring[0]!, retired!, document, runtime, false, undefined, transferred)
          || !matches_owned_subtree(incoming[0]!, fresh[0]!, document, runtime, true, placeholders)) {
          throw new Error("Carried CharacterData source or destination changed during placement.");
        }
        const sourceParent = source.parentNode, destination = placeholder.parentNode;
        if (!sourceParent || !destination || !retired?.contains(sourceParent) || !fresh[0]?.contains(destination)) {
          throw new Error("Carried CharacterData lost its retiring or fresh owner.");
        }
        const previousSource = Array.from(sourceParent.childNodes);
        const previousDestination = Array.from(destination.childNodes);
        const remaining = previousSource.filter(child => child !== source);
        const landed = previousDestination.map(child => child === placeholder ? source : child);
        const anchor = source.nextSibling;
        const hasOwners = () => at(resultNodes) && retired.parentNode == null && retired.contains(sourceParent)
          && fresh[0]!.contains(destination) && get_node_for_dom(source) === from.canonicalNode
          && source.ownerDocument === document && placeholder.ownerDocument === document;
        const beforeTransfer = () => hasOwners() && same_nodes(Array.from(sourceParent.childNodes), previousSource)
          && same_nodes(Array.from(destination.childNodes), previousDestination);
        const afterTransfer = () => hasOwners() && placeholder.parentNode == null
          && same_nodes(Array.from(sourceParent.childNodes), remaining) && same_nodes(Array.from(destination.childNodes), landed);
        effects.write(beforeTransfer, afterTransfer, () => destination.replaceChild(source, placeholder), () => {
          (native?.replaceChild ?? destination.replaceChild).call(destination, placeholder, source);
          if (!hasOwners() || !same_nodes(Array.from(sourceParent.childNodes), remaining)
            || !same_nodes(Array.from(destination.childNodes), previousDestination) || source.parentNode != null) {
            throw new Error("Carried CharacterData inverse lost its source or destination.");
          }
          (native?.insertBefore ?? sourceParent.insertBefore).call(sourceParent, source, anchor);
        });
        assertCurrent();
        write_character_data(effects, source, value, afterTransfer);
        assertCurrent();
        transferred.add(from.canonicalNode!);
      }
      for (const [index, plan] of next.entries()) {
        if (plan.kind !== "text" && plan.kind !== "marker") continue;
        const node = resultNodes[index]!;
        write_character_data(effects, node, plan.value, () =>
          at(resultNodes) && matches_owned_child(plan, node, document, runtime));
        assertCurrent();
      }
    },
    verify() {
      verifyPublished();
      if (retiring.some((plan, index) => {
        const node = priorNodes[start + index]!;
        return node.parentNode != null || !matches_owned_subtree(plan, node, document, runtime, false, undefined, carried);
      })) throw new Error("Retired native subject lost its qualified detached placement.");
    },
    verifyPublished,
  };
}

function same_slot(left: BrowserRealizationNode, right: BrowserRealizationNode): boolean {
  if (left.kind !== right.kind || left.canonicalNode !== right.canonicalNode) return false;
  if (left.kind === "marker" && right.kind === "marker") return left.markerKind === right.markerKind;
  return left.canonicalNode !== undefined;
}

function visit_plan(plan: BrowserRealizationNode, visit: (node: BrowserRealizationNode, direct: boolean) => void, direct = true): void {
  visit(plan, direct);
  if (plan.kind === "element" || plan.kind === "wrapper") for (const child of plan.children) {
    visit_plan(child, visit, direct && plan.kind === "element" && plan.childTarget === "element");
  }
}

export function write_character_data(effects: NativeEffects, node: Node, value: string, owns: () => boolean): void {
  const previous = node.nodeValue;
  if (previous === value) return;
  effects.write(() => owns() && node.nodeValue === previous, () => owns() && node.nodeValue === value,
    () => { node.nodeValue = value; }, () => {
      const prototype = node.ownerDocument?.defaultView?.Node?.prototype;
      const setter = prototype && Object.getOwnPropertyDescriptor(prototype, "nodeValue")?.set;
      if (setter) setter.call(node, previous); else node.nodeValue = previous;
    });
}

export function direct_children(target: Element | DocumentFragment): Node[] {
  return Array.from(target.childNodes).filter(node => !is_runtime_infrastructure(node));
}

export function same_nodes(left: readonly Node[], right: readonly Node[]): boolean {
  return left.length === right.length && left.every((node, index) => node === right[index]);
}

export function matches_native_kind(plan: BrowserRealizationNode, node: Node, document: Document): boolean {
  const nativeNode = document.defaultView?.Node;
  if (node.ownerDocument !== document || (nativeNode !== undefined && !(node instanceof nativeNode))) return false;
  if (plan.kind === "text" || plan.kind === "marker") return node.nodeType === (plan.kind === "text" ? 3 : 8);
  if (node.nodeType !== 1) return false;
  const element = node as Element;
  return element.namespaceURI === (plan.namespace === "html" ? BROWSER_HTML_NAMESPACE : BROWSER_SVG_NAMESPACE)
    && element.localName === plan.localName;
}

export function matches_owned_child(plan: BrowserRealizationNode, node: Node, document: Document, runtime: LiveTreeRuntime): boolean {
  if (!matches_native_kind(plan, node, document)) return false;
  const subject = plan.canonicalNode;
  return subject === undefined ? get_node_for_dom(node) === undefined
    : get_dom_for_node(subject) === node && get_node_for_dom(node) === subject && runtime_for_node(subject) === runtime;
}

export function matches_character_value(plan: BrowserRealizationNode, node: Node): boolean {
  if (plan.kind === "text") return node.nodeValue === plan.value;
  if (plan.kind !== "marker") return true;
  // Attribute-only updates leave an existing marker's fingerprint in place.
  // Its kind, ordinal and exact surrounding correspondence qualify the slot.
  return /^hson-boundary:[0-9a-f]{16}:/.test(node.nodeValue ?? "")
    && node.nodeValue!.slice(30) === plan.value.slice(30);
}

function matches_owned_subtree(plan: BrowserRealizationNode, node: Node, document: Document, runtime: LiveTreeRuntime,
  checkAttrs = false, placeholders?: ReadonlyMap<Node, HsonNode>, omitted?: ReadonlySet<HsonNode>): boolean {
  if (plan.canonicalNode !== undefined && placeholders?.get(node) === plan.canonicalNode) {
    return matches_native_kind(plan, node, document) && matches_character_value(plan, node);
  }
  if (!matches_owned_child(plan, node, document, runtime) || !matches_character_value(plan, node)) return false;
  if (plan.kind !== "element" && plan.kind !== "wrapper") return true;
  const element = node as Element;
  if (checkAttrs) validate_attrs(plan, element, true);
  const target = child_target(element, plan);
  const children = direct_children(target);
  const expected = omitted === undefined ? plan.children : plan.children.filter(child =>
    child.canonicalNode === undefined || !omitted.has(child.canonicalNode));
  return expected.length === children.length && expected.every((child, index) =>
    matches_owned_subtree(child, children[index]!, target.ownerDocument, runtime, checkAttrs, placeholders, omitted));
}

/** Rebuild one ordinary owner's realized children from the same plan, retaining mapped nodes. @internal */
export function reconcile_browser_realization_children(
  owner: HsonNode,
  runtime: LiveTreeRuntime,
): void {
  const element = get_el_for_node(owner);
  if (element === undefined) return;
  const parentNamespace = namespace_for_element(element);
  const plan = plan_browser_realization(owner, { parentNamespace, capability: "dom" });
  const root = plan.roots[0];
  if (root?.kind !== "element") throw new Error("Mounted owner did not produce one Element plan.");
  const target = child_target(element, root);
  const desired = root.children.map((child) => materialize_node(child, runtime, target.ownerDocument, "linked"));
  replace_realization_children(target, desired);
}

/** Determine the namespace context required to plan an already-existing root. @internal */
export function browser_parent_namespace_for_target(target: Element, canonicalTag: string): BrowserNamespace {
  if (canonicalTag.toLowerCase() === "svg") return "html";
  return namespace_for_element(target);
}

function materialize_node(
  plan: BrowserRealizationNode,
  runtime: LiveTreeRuntime,
  ownerDocument: Document,
  identityAuthority: BrowserProjectionIdentityAuthority | "unowned",
  stageRetained?: (plan: BrowserRealizationNode, retained: Node, ownerDocument: Document) => Node | undefined,
  assertCurrent?: () => void,
): Node {
  if (identityAuthority !== "unowned" && plan.canonicalNode !== undefined) {
    const retained = get_dom_for_node(plan.canonicalNode);
    if (retained !== undefined) {
      const staged = stageRetained?.(plan, retained, ownerDocument);
      if (staged !== undefined) return staged;
      if (retained.ownerDocument !== ownerDocument) {
        throw new Error("A retained browser realization cannot move between documents implicitly.");
      }
      if (plan.kind === "text") {
        if (retained.nodeType !== 3) throw new Error("Retained text realization has the wrong native kind.");
        if (retained.nodeValue !== plan.value) retained.nodeValue = plan.value;
      } else if (plan.kind === "marker") {
        if (retained.nodeType !== 8) throw new Error("Retained empty-text evidence has the wrong native kind.");
        if (retained.nodeValue !== plan.value) retained.nodeValue = plan.value;
      }
      return retained;
    }
  }
  const node = materialize_browser_subject(plan, runtime, ownerDocument, identityAuthority, assertCurrent);
  if (plan.kind === "text" || plan.kind === "marker") return node;
  const target = child_target(node as Element, plan);
  for (const child of plan.children) {
    target.appendChild(materialize_node(child, runtime, target.ownerDocument, identityAuthority, stageRetained, assertCurrent));
    assertCurrent?.();
  }
  return node;
}

/** Create a single lowered subject. The caller owns placement of its children. @internal */
export function materialize_browser_subject(
  plan: BrowserRealizationNode,
  runtime: LiveTreeRuntime,
  ownerDocument: Document,
  identityAuthority: BrowserProjectionIdentityAuthority | "unowned",
  assertCurrent?: () => void,
): Node {
  if (plan.kind === "text") {
    const text = ownerDocument.createTextNode(plan.value);
    record_livetree_materialization("domTextNodesCreated");
    if (identityAuthority !== "unowned" && plan.canonicalNode !== undefined) link_node_to_dom(plan.canonicalNode, text);
    return text;
  }
  if (plan.kind === "marker") {
    const marker = ownerDocument.createComment(plan.value);
    if (identityAuthority !== "unowned" && plan.canonicalNode !== undefined) link_node_to_dom(plan.canonicalNode, marker);
    return marker;
  }
  const element = plan.namespace === "svg"
    ? ownerDocument.createElementNS(BROWSER_SVG_NAMESPACE, plan.localName)
    : ownerDocument.createElement(plan.localName);
  assertCurrent?.();
  record_livetree_materialization("domElementsCreated");
  if (identityAuthority !== "unowned" && plan.kind === "element") {
    link_node_to_el(plan.canonicalNode, element);
    if (identityAuthority === "standalone") ensure_quid(plan.canonicalNode, undefined, runtime);
    else register_supplied_livetree_quid(plan.canonicalNode, runtime);
  }
  for (const attr of plan.attrs) {
    const foreign = foreign_attribute(element, attr.name);
    if (foreign === undefined) element.setAttribute(attr.name, attr.value);
    else element.setAttributeNS(foreign.namespace, attr.name, attr.value);
    assertCurrent?.();
  }
  return element;
}

function match_node(
  plan: BrowserRealizationNode,
  actual: Node,
  ownerDocument: Document,
  links: Array<Readonly<{ canonicalNode: HsonNode; domNode: Node }>>,
  allowRuntimeInfrastructure: boolean,
  retainRuntimeInfrastructure?: readonly Node[],
  allowPriorMarkers?: boolean,
  observe?: (plan: BrowserRealizationNode, native: Node) => void,
  native = ownerDocument.defaultView?.Node,
  retainLocalEditable = false,
): void {
  if (actual.ownerDocument !== ownerDocument || (native !== undefined && !(actual instanceof native))) {
    throw new Error("Existing browser realization spans more than one owner Document.");
  }
  observe?.(plan, actual);
  if (plan.kind === "text") {
    if (actual.nodeType !== 3 || actual.nodeValue !== plan.value) {
      throw new Error("Existing browser text boundary or value does not match its realization plan.");
    }
    if (plan.canonicalNode !== undefined) links.push(Object.freeze({ canonicalNode: plan.canonicalNode, domNode: actual }));
    return;
  }
  if (plan.kind === "marker") {
    if (actual.nodeType !== 8 || (allowPriorMarkers ? !matches_character_value(plan, actual) : actual.nodeValue !== plan.value)) {
      throw new Error("Existing Hson boundary marker is missing, malformed, reordered, or belongs to another plan.");
    }
    if (plan.canonicalNode !== undefined) links.push(Object.freeze({ canonicalNode: plan.canonicalNode, domNode: actual }));
    return;
  }
  if (actual.nodeType !== 1) throw new Error("Existing browser child kind does not match its realization plan.");
  const element = actual as Element;
  const expectedNamespace = plan.namespace === "svg" ? BROWSER_SVG_NAMESPACE : BROWSER_HTML_NAMESPACE;
  const tagMatches = plan.namespace === "html"
    ? element.localName.toLowerCase() === plan.localName
    : element.localName === plan.localName;
  if (element.namespaceURI !== expectedNamespace || !tagMatches) {
    throw new Error(`Existing Element namespace or tag does not match planned <${plan.localName}>.`);
  }
  validate_attrs(plan, element, allowRuntimeInfrastructure);
  if (plan.kind === "element") links.push(Object.freeze({ canonicalNode: plan.canonicalNode, domNode: element }));
  if (retainLocalEditable && locally_editable_leaf(plan)) return;
  const target = child_target(element, plan);
  const actualChildren = Array.from(target.childNodes).filter((child) => (
    !allowRuntimeInfrastructure || !is_runtime_infrastructure(child) || retainRuntimeInfrastructure?.includes(child) === true
  ));
  if (actualChildren.length !== plan.children.length) {
    throw new Error(`Existing <${plan.localName}> child count does not match its realization plan.`);
  }
  const childOwnerDocument = plan.childTarget === "template-content"
    ? target.ownerDocument
    : ownerDocument;
  for (let index = 0; index < plan.children.length; index += 1) {
    match_node(plan.children[index]!, actualChildren[index]!, childOwnerDocument, links,
      allowRuntimeInfrastructure, retainRuntimeInfrastructure, allowPriorMarkers, observe, native, retainLocalEditable);
  }
}

export function validate_attrs(plan: BrowserRealizationElement | BrowserRealizationWrapper, element: Element, allowRuntimeInfrastructure: boolean): void {
  // Initial SSR admission rejects foreign identity markup. An already bound
  // browser runtime may carry its own QUID metadata, checked by the attachment.
  const ignoreRuntimeQuid = allowRuntimeInfrastructure && plan.kind === "element";
  const expected = new Map(plan.attrs.filter((attr) => !ignoreRuntimeQuid || attr.name !== "hson:quid").map((attr) => [attr.name, attr.value]));
  for (const [name, value] of expected) {
    const foreign = foreign_attribute(element, name);
    if ((foreign === undefined ? element.getAttribute(name) : element.getAttributeNS(foreign.namespace, foreign.local)) !== value) {
      throw new Error(`Existing <${plan.localName}> attribute ${JSON.stringify(name)} does not match its realization plan.`);
    }
  }
  for (const name of element.getAttributeNames()) {
    if (ignoreRuntimeQuid && name === DOCUMENT_CSS_ANCHOR && document_css_anchor_matches(element)) continue;
    if ((!ignoreRuntimeQuid || name !== "hson:quid") && !expected.has(name)) {
      throw new Error(`Existing <${plan.localName}> contains unplanned attribute ${JSON.stringify(name)}.`);
    }
  }
}

/** The concrete child receiver of an already admitted realized Element. @internal */
export function browser_realization_content_target(element: Element): Element | DocumentFragment {
  if (element.namespaceURI !== BROWSER_HTML_NAMESPACE || element.localName !== "template") return element;
  const content = (element as HTMLTemplateElement).content;
  if (content === undefined) throw new Error("The DOM implementation does not expose template.content.");
  return content;
}

export function child_target(element: Element, plan: BrowserRealizationElement | BrowserRealizationWrapper): Element | DocumentFragment {
  if (plan.childTarget !== "template-content") return element;
  return browser_realization_content_target(element);
}

function replace_realization_children(target: Element | DocumentFragment, desired: readonly Node[]): void {
  const replaceChildren = (target as { replaceChildren?: (...nodes: Node[]) => void }).replaceChildren;
  if (typeof replaceChildren === "function") {
    replaceChildren.call(target, ...desired);
    return;
  }
  while (target.childNodes.length > 0) target.removeChild(target.childNodes[0]!);
  for (const child of desired) target.appendChild(child);
}

function namespace_for_element(element: Element): BrowserNamespace {
  if (element.namespaceURI === BROWSER_SVG_NAMESPACE) return "svg";
  if (element.namespaceURI === BROWSER_HTML_NAMESPACE) return "html";
  throw new Error("Existing root is outside the supported HTML/SVG namespaces.");
}

export function get_browser_plan_root(plan: BrowserRealizationPlan): BrowserRealizationElement {
  const root = plan.roots[0];
  if (plan.roots.length !== 1 || root?.kind !== "element") {
    throw new Error("Exact browser realization requires one planned Element root.");
  }
  return root;
}

/** Empty authored editors can contain local browser content without adding authored subjects. */
export function locally_editable_leaf(plan: BrowserRealizationElement | BrowserRealizationWrapper): boolean {
  return plan.kind === "element" && plan.namespace === "html" && plan.children.length === 0
    && plan.attrs.some(({ name, value }) => name === "contenteditable" && ["", "true", "plaintext-only"].includes(value.toLowerCase()));
}
