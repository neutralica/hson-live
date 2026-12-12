import type { HsonNode } from "../../core/types.js";
import type { LiveTreeRuntime } from "../../api/livetree/runtime/livetree-runtime.js";
import { get_dom_for_node, get_el_for_node, get_node_for_dom, link_node_to_dom, unlinkNode } from "../../api/livetree/utils/node-map-helpers.js";
import {
  browser_realization_content_target, child_target, direct_children, is_runtime_infrastructure, locally_editable_leaf,
  matches_character_value, matches_owned_child, nearest_mapped_parent,
  matches_native_kind, materialize_browser_subject, same_nodes, validate_attrs, write_character_data,
} from "./browser-realization-dom.js";
import type { BrowserRealizationElement, BrowserRealizationNode } from "./browser-realization-plan.js";
import type { NativeEffects } from "./native-effects.js";

type Container = Element | DocumentFragment;
type OwnerPlan = Readonly<{
  before: BrowserRealizationElement;
  after: BrowserRealizationElement;
  owns: () => boolean;
}>;
type Entry = {
  readonly plan: BrowserRealizationNode;
  readonly node: Node;
  readonly receiver?: Receiver;
  readonly children: readonly Entry[];
};
type Receiver = {
  readonly target: Container;
  readonly host?: Element;
  readonly ownsRoot?: () => boolean;
  readonly realm: Document;
  readonly priorRaw: readonly Node[];
  readonly tail: Node | null;
  raw: readonly Node[];
};
type Placement = Readonly<{ receiver: Receiver | undefined; document: Document }>;

/** Qualify exact native receivers for one accepted structural transaction.
 * Owned occurrences supply identity. Only browser-derived subjects are paired
 * by lowering context. This never accepts an arbitrary native document diff. */
export function prepare_compound_browser_children(owners: readonly OwnerPlan[], runtime: LiveTreeRuntime,
  canWrite: () => boolean, explicitlyMoved: ReadonlySet<HsonNode> = new Set(),
  detachedRoots: ReadonlySet<HsonNode> = new Set(),
  detachSubjects: ReadonlySet<HsonNode> = new Set(),
  retainLocalEditable = false,
) {
  const priorBySubject = new Map<HsonNode, Entry>();
  const entries = new Map<Node, Entry>();
  const locations = new Map<Node, Placement>();
  const receivers = new Map<Container, Receiver>();
  const prior: Entry[] = [];
  const detached: Entry[] = [];
  const successor: Entry[] = [];
  const kept = new Set<Node>();
  const created = new Set<Node>();
  const retired: Node[] = [];
  const characters = new Map<Node, string | null>();
  const rewired = new Map<Node, { subject: HsonNode; from: Node; to: Node }>();
  const rootRealms = new Map<Node, Document>();
  const noChanges = new Map<Receiver, readonly Node[]>();

  function matches(plan: BrowserRealizationNode, node: Node, document: Document): boolean {
    const change = rewired.get(node);
    if (change === undefined) return matches_owned_child(plan, node, document, runtime);
    const mapped = get_dom_for_node(change.subject);
    const expected = mapped === node ? change.subject : undefined;
    return (mapped === change.from || mapped === change.to)
      && matches_native_kind(plan, node, document) && get_node_for_dom(node) === expected;
  }

  function receiver(target: Container, realm: Document, host?: Element, ownsRoot?: () => boolean): Receiver {
    if (receivers.has(target)) throw new Error("Native receiver has more than one owner.");
    const raw = Array.from(target.childNodes);
    const last = raw.filter(node => !is_runtime_infrastructure(node)).at(-1);
    const tail = (last === undefined ? raw[0] : last.nextSibling) ?? null;
    const result = { target, host, ownsRoot, realm, raw, priorRaw: raw, tail };
    receivers.set(target, result);
    return result;
  }

  function isLocalEditor(plan: BrowserRealizationNode): boolean {
    return retainLocalEditable && (plan.kind === "element" || plan.kind === "wrapper") && locally_editable_leaf(plan);
  }

  function noMappedDescendants(node: Node): boolean {
    if (get_node_for_dom(node) !== undefined) return false;
    const target = node.nodeType === 1 ? browser_realization_content_target(node as Element) : node;
    return Array.from(target.childNodes).every(noMappedDescendants);
  }

  function authoredChildren(plan: BrowserRealizationNode, content: Receiver): readonly Node[] {
    if (!isLocalEditor(plan)) return direct_children(content.target);
    if (!Array.from(content.target.childNodes).every(noMappedDescendants)) {
      throw new Error("Native editable content overlaps an independently mapped branch.");
    }
    return [];
  }

  function read(plan: BrowserRealizationNode, node: Node, document: Document, realm: Document, parent?: Receiver,
    ownsRoot?: () => boolean): Entry {
    const realmNode = realm.defaultView?.Node;
    if (entries.has(node) || !matches_owned_child(plan, node, document, runtime) || !matches_character_value(plan, node)
      || (realmNode !== undefined && !(node instanceof realmNode))) {
      throw new Error("Native subject does not match its qualified predecessor.");
    }
    let content: Receiver | undefined;
    let children: Entry[] = [];
    if (plan.kind === "element" || plan.kind === "wrapper") {
      const host = node as Element;
      if (plan.kind === "wrapper") validate_attrs(plan, host, true);
      content = receiver(child_target(host, plan), realm, host, ownsRoot);
      const actual = authoredChildren(plan, content);
      if (actual.length !== plan.children.length) throw new Error("Native receiver has a different predecessor child list.");
      children = plan.children.map((child, index) => read(child, actual[index]!, content!.target.ownerDocument, realm, content));
    }
    const entry = { plan, node, receiver: content, children };
    if (content === undefined) characters.set(node, node.nodeValue);
    entries.set(node, entry);
    locations.set(node, { receiver: parent, document });
    rootRealms.set(node, realm);
    if (plan.canonicalNode !== undefined) priorBySubject.set(plan.canonicalNode, entry);
    return entry;
  }

  function qualifyPrior(): void {
    for (const { before, owns } of owners) {
      if (!canWrite() || !owns()) throw new Error("Native predecessor owner lost its placement.");
      const host = get_el_for_node(before.canonicalNode)!;
      let realm = host.ownerDocument;
      for (let parent = nearest_mapped_parent(before.canonicalNode); realm.defaultView == null && parent !== undefined;
        parent = nearest_mapped_parent(parent)) {
        realm = get_el_for_node(parent)!.ownerDocument;
      }
      prior.push(read(before, host, host.ownerDocument, realm, undefined, owns));
    }
  }

  function verifyTree(entry: Entry, document: Document, phase: "prior" | "placement" | "published"): boolean {
    const { plan, node, receiver: content, children } = entry;
    if (!matches_owned_child(plan, node, document, runtime) || !matches_character_value(plan, node)) return false;
    if (phase === "prior" && characters.has(node) && node.nodeValue !== characters.get(node)) return false;
    if (phase !== "prior" && plan.kind === "marker" && node.nodeValue !== plan.value) return false;
    if (content === undefined) return true;
    if (content.ownsRoot !== undefined && !content.ownsRoot()) return false;
    if (phase !== "published" && !same_nodes(Array.from(content.target.childNodes),
      phase === "prior" ? content.priorRaw : content.raw)) return false;
    if (!same_nodes(authoredChildren(plan, content), children.map(child => child.node))) return false;
    if ((plan.kind === "element" && phase !== "prior" && created.has(node)) || plan.kind === "wrapper") {
      validate_attrs(plan, node as Element, true);
    }
    return children.every(child => verifyTree(child, content.target.ownerDocument, phase));
  }

  function verifyPredecessor(): void {
    if (!canWrite() || !prior.every(entry => verifyTree(entry, locations.get(entry.node)!.document, "prior"))
      || !detached.every(entry => (entry.node.parentNode ?? null) === (locations.get(entry.node)!.receiver?.target ?? null)
        && (locations.get(entry.node)!.receiver === undefined
          || owned(locations.get(entry.node)!.receiver!, noChanges))
        && verifyTree(entry, locations.get(entry.node)!.document, "prior"))) {
      throw new Error("Native predecessor placement changed.");
    }
  }

  function lookup(plan: BrowserRealizationNode, old: Entry | undefined, document: Document, realm: Document): Entry | undefined {
    if (plan.canonicalNode === undefined) return old;
    const native = get_dom_for_node(plan.canonicalNode);
    if (native === undefined) return;
    const entry = priorBySubject.get(plan.canonicalNode);
    if (entry !== undefined) {
      if (rootRealms.get(entry.node) !== realm) throw new Error("Retained native subject belongs to another realm.");
      return entry;
    }
    if (!detachedRoots.has(plan.canonicalNode) || native.isConnected || native.ownerDocument !== document) {
      throw new Error("Retained native source lies outside the qualified placement.");
    }
    const parent = native.parentNode ?? null;
    if (parent !== null && (parent.nodeType !== 11 || parent.ownerDocument !== native.ownerDocument || parent.isConnected)) {
      throw new Error("Detached branch has an unqualified native source.");
    }
    const content = parent === null ? undefined : receivers.get(parent as DocumentFragment)
      ?? receiver(parent as DocumentFragment, realm, undefined, () => !parent.isConnected && parent.parentNode == null);
    // A detached empty text marker keeps its source ordinal until placed.
    // The mapping and marker kind still qualify custody before relabelling.
    const sourceValue = native.nodeValue;
    const priorPlan = plan.kind === "marker" && plan.markerKind === "empty"
      && sourceValue !== null && /^hson-boundary:[0-9a-f]{16}:empty:(0|[1-9][0-9]*)$/.test(sourceValue)
      ? { ...plan, value: sourceValue } : plan;
    const root = read(priorPlan, native, document, realm, content);
    detached.push(root);
    return root;
  }

  function stage(plan: BrowserRealizationNode, document: Document, realm: Document, assertCurrent: () => void, matched?: Entry): Entry {
    let old = lookup(plan, matched, document, realm);
    let node: Node;
    if (old !== undefined && old.plan.kind !== plan.kind && plan.canonicalNode !== undefined
      && (plan.kind === "text" || plan.kind === "marker") && (old.plan.kind === "text" || old.plan.kind === "marker")) {
      // A carrier can retain its semantic occurrence across a change to or
      // from the empty marker. The browser objects have different native kinds.
      node = materialize_browser_subject({ ...plan, canonicalNode: undefined }, runtime, document, "linked", assertCurrent);
      const change = { subject: plan.canonicalNode, from: old.node, to: node };
      rewired.set(old.node, change);
      rewired.set(node, change);
      old = undefined;
    } else {
      if (old !== undefined && (old.plan.kind !== plan.kind || !matches_owned_child(plan, old.node,
        locations.get(old.node)!.document, runtime))) {
        throw new Error("Retained native subject has an incompatible destination kind or namespace.");
      }
      node = old?.node ?? materialize_browser_subject(plan, runtime, document, "linked", assertCurrent);
    }
    if (kept.has(node)) throw new Error("Native successor claims a subject twice.");
    kept.add(node);
    if (old === undefined) {
      created.add(node);
      locations.set(node, { receiver: undefined, document });
    }
    if (plan.kind !== "element" && plan.kind !== "wrapper") {
      const entry = { plan, node, children: [] };
      if (old === undefined) {
        entries.set(node, entry);
        characters.set(node, plan.value);
      }
      return entry;
    }
    const host = node as Element;
    const content = old?.receiver ?? receiver(child_target(host, plan), realm, host);
    if (old === undefined && content.raw.length !== 0) throw new Error("Fresh native owner has unexpected children.");
    const oldChildren = old?.children ?? [];
    const derived = match_derived_children(oldChildren, plan.children, explicitlyMoved);
    const childDocument = plan.childTarget === "template-content" ? content.target.ownerDocument : document;
    const children = plan.children.map(child => stage(child, childDocument, realm, assertCurrent, derived.get(child)));
    const entry = { plan, node, receiver: content, children };
    if (old === undefined) {
      entries.set(node, entry);
      // Complete the fresh parts of this subtree off-document. A retained
      // child stays where it is until this receiver has reached its placement.
      for (const child of children) if (created.has(child.node)) {
        if (child.node.parentNode != null) throw new Error("Fresh native child has an unexpected parent.");
        content.target.appendChild(child.node);
        assertCurrent();
        content.raw = [...content.raw, child.node];
        locations.set(child.node, { receiver: content, document: childDocument });
        if (!same_nodes(Array.from(content.target.childNodes), content.raw)) {
          throw new Error("Fresh native receiver changed during construction.");
        }
      }
    }
    return entry;
  }

  function owned(content: Receiver, changes: ReadonlyMap<Receiver, readonly Node[]>): boolean {
    if (!same_nodes(Array.from(content.target.childNodes), changes.get(content) ?? content.raw)) return false;
    if (content.ownsRoot !== undefined) return content.ownsRoot();
    const host = content.host!;
    const where = locations.get(host)!;
    return where.receiver !== undefined && host.parentNode === where.receiver.target
      && host.ownerDocument === where.receiver.target.ownerDocument && owned(where.receiver, changes);
  }

  function placedBranch(node: Node, document: Document, checkAttrs = false): boolean {
    const entry = entries.get(node)!;
    if (!matches(entry.plan, node, document)) return false;
    const content = entry.receiver;
    if (content === undefined) return !checkAttrs || node.nodeValue === characters.get(node);
    if (checkAttrs && (created.has(node) || entry.plan.kind === "wrapper")
      && (entry.plan.kind === "element" || entry.plan.kind === "wrapper")) validate_attrs(entry.plan, node as Element, true);
    return same_nodes(Array.from(content.target.childNodes), content.raw) && content.raw.every(child =>
      is_runtime_infrastructure(child) || (isLocalEditor(entry.plan)
        ? noMappedDescendants(child) : placedBranch(child, content.target.ownerDocument, checkAttrs)));
  }

  function relocate(effects: NativeEffects, assertCurrent: () => void, node: Node,
    destination: Receiver | undefined, anchor: Node | null): void {
    const from = locations.get(node)!;
    const source = from.receiver;
    const previousAnchor = node.nextSibling ?? null;
    if (source === destination && source !== undefined && previousAnchor === anchor && owned(source, noChanges)
      && node.parentNode === source.target) return;
    const toDocument = destination?.target.ownerDocument ?? node.ownerDocument!;
    const fromDocument = source?.target.ownerDocument ?? from.document;
    const before = new Map<Receiver, readonly Node[]>();
    const after = new Map<Receiver, readonly Node[]>();
    if (source !== undefined) {
      before.set(source, source.raw);
      if (!source.raw.includes(node)) throw new Error("Native move source lost its subject.");
      after.set(source, source.raw.filter(child => child !== node));
    }
    if (destination !== undefined) {
      before.set(destination, destination.raw);
      const desired = [...(after.get(destination) ?? destination.raw)];
      const index = anchor === null ? desired.length : desired.indexOf(anchor);
      if (index < 0) throw new Error("Native move anchor is outside its destination.");
      desired.splice(index, 0, node);
      after.set(destination, desired);
      for (let owner: Receiver | undefined = destination; owner?.host !== undefined;
        owner = locations.get(owner.host)?.receiver) {
        if (owner.host === node) throw new Error("Native move would make an owner its own descendant.");
      }
    }
    const hasState = (lists: ReadonlyMap<Receiver, readonly Node[]>, parent: Receiver | undefined,
      document: Document): boolean => canWrite() && [...lists.keys()].every(owner => owned(owner, lists))
      && (node.parentNode ?? null) === (parent?.target ?? null) && placedBranch(node, document);
    const setState = (lists: ReadonlyMap<Receiver, readonly Node[]>, location: Placement): void => {
      for (const [owner, raw] of lists) owner.raw = raw;
      locations.set(node, location);
    };
    if (!placedBranch(node, fromDocument, true)) throw new Error("Native subject changed before placement.");
    effects.write(
      () => hasState(before, source, fromDocument), () => hasState(after, destination, toDocument),
      () => place(node, source, destination, anchor, false),
      () => place(node, destination, source, previousAnchor, true),
      () => setState(before, from),
    );
    setState(after, { receiver: destination, document: toDocument });
    assertCurrent();
    if (!placedBranch(node, toDocument, true)) throw new Error("Native subject changed during placement.");
  }

  function placeChildren(entry: Entry, effects: NativeEffects, assertCurrent: () => void): void {
    const content = entry.receiver;
    if (content === undefined) return;
    const still = stationary_children(entry.children, content, explicitlyMoved);
    let anchor = content.tail;
    for (let index = entry.children.length - 1; index >= 0; index--) {
      const { node } = entry.children[index]!;
      if (!still.has(node)) relocate(effects, assertCurrent, node, content, anchor);
      anchor = node;
    }
    for (const child of entry.children) placeChildren(child, effects, assertCurrent);
  }

  function updateCharacters(entry: Entry, effects: NativeEffects, assertCurrent: () => void): void {
    const { plan, node } = entry;
    if (plan.kind === "text" || plan.kind === "marker") {
      const content = locations.get(node)!.receiver!;
      if (node.nodeValue !== characters.get(node)) throw new Error("Native CharacterData changed before its qualified write.");
      write_character_data(effects, node, plan.value, () =>
        canWrite() && owned(content, noChanges) && node.parentNode === content.target
        && matches(plan, node, content.target.ownerDocument));
      assertCurrent();
    }
    for (const child of entry.children) updateCharacters(child, effects, assertCurrent);
  }

  function verifySuccessor(phase: "placement" | "published"): void {
    if (!canWrite() || !successor.every(entry => verifyTree(entry, locations.get(entry.node)!.document, phase))) {
      throw new Error("Mounted native children do not match the qualified successor.");
    }
    if (retired.some(node => node.parentNode != null || (phase === "placement" && !placedBranch(node, locations.get(node)!.document)))) throw new Error("Retired native root was displaced during placement.");
  }

  return {
    introducedNative: () => [...created],
    qualify: qualifyPrior,
    verifyPredecessor,
    unresolvedNative: () => [...entries.values()].filter(({ plan, node }) =>
      node.isConnected && (plan.canonicalNode === undefined || rewired.has(node)) && get_node_for_dom(node) === undefined)
      .map(({ node }) => node),
    apply(effects: NativeEffects, assertCurrent: () => void): void {
      for (const [index, { after }] of owners.entries()) {
        successor.push(stage(after, prior[index]!.node.ownerDocument!, rootRealms.get(prior[index]!.node)!, assertCurrent, prior[index]));
      }
      assertCurrent();
      verifyPredecessor();
      for (const entry of successor) placeChildren(entry, effects, assertCurrent);
      for (const subject of detachSubjects) {
        const entry = priorBySubject.get(subject);
        if (entry === undefined || kept.has(entry.node)) throw new Error("Detached native subject has no retiring placement.");
        relocate(effects, assertCurrent, entry.node, undefined, null);
        retired.push(entry.node);
      }
      // Retire obsolete placements only after every survivor has left them.
      // A retained receiver can have come from inside an obsolete owner.
      for (const entry of entries.values()) if (kept.has(entry.node) && entry.receiver !== undefined) {
        for (const child of entry.children) if (!kept.has(child.node) && locations.get(child.node)?.receiver !== undefined) {
          relocate(effects, assertCurrent, child.node, undefined, null);
          retired.push(child.node);
        }
      }
      for (const [node, { subject, from, to }] of rewired) if (node === to) {
        effects.write(() => get_dom_for_node(subject) === from && get_node_for_dom(to) === undefined,
          () => get_dom_for_node(subject) === to && get_node_for_dom(from) === undefined,
          () => { unlinkNode(subject); link_node_to_dom(subject, to); },
          () => { unlinkNode(subject); link_node_to_dom(subject, from); });
      }
      for (const [node, before] of characters) {
        if (node.nodeValue !== before) throw new Error("Native CharacterData changed during placement.");
      }
      for (const entry of successor) updateCharacters(entry, effects, assertCurrent);
    },
    verify: () => verifySuccessor("placement"),
    verifyPublished: () => verifySuccessor("published"),
  };
}

function place(node: Node, source: Receiver | undefined, destination: Receiver | undefined,
  anchor: Node | null, inverse: boolean): void {
  if (destination === undefined) {
    const parent = source!.target;
    const remove = (inverse ? source!.realm.defaultView?.Node.prototype.removeChild : undefined) ?? parent.removeChild;
    remove.call(parent, node);
    return;
  }
  const target = destination.target;
  const move = move_method(target);
  if (move !== undefined && source !== undefined && node.ownerDocument === target.ownerDocument
    && node.getRootNode({ composed: true }) === target.getRootNode({ composed: true })) {
    // A native rejection is an uncertain write. NativeEffects inspects it
    // before any other placement is attempted.
    const view = destination.realm.defaultView;
    const prototype = target.nodeType === 1 ? view?.Element.prototype : view?.DocumentFragment.prototype;
    ((inverse && prototype ? move_method(prototype) : undefined) ?? move).call(target, node, anchor);
    return;
  }
  const insert = (inverse ? destination.realm.defaultView?.Node.prototype.insertBefore : undefined) ?? target.insertBefore;
  insert.call(target, node, anchor);
}

function move_method(receiver: Container): ((node: Node, anchor: Node | null) => void) | undefined {
  const candidate = (receiver as Container & { moveBefore?: unknown }).moveBefore;
  return typeof candidate === "function" ? candidate as (node: Node, anchor: Node | null) => void : undefined;
}

function match_derived_children(before: readonly Entry[], after: readonly BrowserRealizationNode[],
  moved: ReadonlySet<HsonNode>): Map<BrowserRealizationNode, Entry> {
  const matches = new Map<BrowserRealizationNode, Entry>();
  const rows = new Map<HsonNode, Entry>();
  for (const old of before) if (old.plan.kind === "wrapper") {
    for (const child of old.children) rows.set(child.plan.canonicalNode!, old);
  }
  const candidates: Array<{ old: Entry; next: BrowserRealizationNode; stationary: number; shared: number }> = [];
  for (const next of after) if (next.kind === "wrapper") {
    const byWrapper = new Map<Entry, { old: Entry; next: BrowserRealizationNode; stationary: number; shared: number }>();
    for (const child of next.children) {
      const subject = child.canonicalNode!;
      const old = rows.get(subject);
      if (old === undefined) continue;
      const candidate = byWrapper.get(old) ?? { old, next, stationary: 0, shared: 0 };
      candidate.shared++;
      if (!moved.has(subject)) candidate.stationary++;
      byWrapper.set(old, candidate);
    }
    candidates.push(...byWrapper.values());
  }
  // In a split or merge keep the wrapper with the strongest stationary row
  // correspondence. Equal weights resolve in successor row order.
  candidates.sort((a, b) => b.stationary - a.stationary || b.shared - a.shared);
  const taken = new Set<Entry>();
  for (const { old, next } of candidates) if (!taken.has(old) && !matches.has(next)) {
    matches.set(next, old);
    taken.add(old);
  }

  const rightMarker = new Map<HsonNode, { marker: Entry; left: HsonNode }>();
  for (const [index, entry] of before.entries()) {
    const left = before[index - 1]?.plan.canonicalNode;
    const right = before[index + 1]?.plan.canonicalNode;
    if (entry.plan.kind === "marker" && entry.plan.markerKind === "boundary" && left && right) {
      rightMarker.set(right, { marker: entry, left });
    }
  }
  for (const [index, plan] of after.entries()) {
    if (plan.kind === "marker" && plan.canonicalNode === undefined) {
      if (plan.markerKind === "pre-leading-newline" && before[0]?.plan.kind === "marker"
        && before[0].plan.markerKind === plan.markerKind) matches.set(plan, before[0]);
      const right = after[index + 1]?.canonicalNode;
      const boundary = right === undefined ? undefined : rightMarker.get(right);
      if (plan.markerKind === "boundary" && boundary && boundary.left === after[index - 1]?.canonicalNode) {
        matches.set(plan, boundary.marker);
      }
    }
  }
  // A parser-atomic receiver has only one possible anonymous Text slot.
  const oldText = before[0], newText = after[0];
  if (before.length === 1 && after.length === 1 && oldText?.plan.kind === "text" && newText?.kind === "text"
    && newText.parserContext !== "ordinary" && oldText.plan.parserContext === newText.parserContext
    && oldText.plan.canonicalNode === undefined && newText.canonicalNode === undefined) matches.set(newText, oldText);
  return matches;
}

function stationary_children(desired: readonly Entry[], content: Receiver, moved: ReadonlySet<HsonNode>): Set<Node> {
  const order = new Map(content.raw.map((node, index) => [node, index]));
  const shared = desired.filter(({ node }) => order.has(node));
  if (shared.every(({ node }, index) => index === 0 || order.get(shared[index - 1]!.node)! < order.get(node)!)) {
    return new Set(shared.map(({ node }) => node));
  }
  // Keep an increasing backbone. Prefer subjects outside explicit move
  // intent, including when moving either endpoint would produce the order.
  const candidates = shared.filter(({ plan, children }) => {
    if (plan.kind === "wrapper") return children.some(child => !moved.has(child.plan.canonicalNode!));
    if (plan.kind === "marker" && plan.canonicalNode === undefined) return false;
    return plan.canonicalNode === undefined || !moved.has(plan.canonicalNode);
  });
  const eligible = candidates.every(({ node }, index) => index === 0 || order.get(candidates[index - 1]!.node)! < order.get(node)!)
    ? candidates : shared;
  const tails: Entry[] = [];
  const previous = new Map<Entry, Entry>();
  for (const entry of eligible) {
    let lo = 0, hi = tails.length;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      if (order.get(tails[mid]!.node)! < order.get(entry.node)!) lo = mid + 1;
      else hi = mid;
    }
    if (lo > 0) previous.set(entry, tails[lo - 1]!);
    tails[lo] = entry;
  }
  const result = new Set<Node>();
  for (let entry = tails.at(-1); entry !== undefined; entry = previous.get(entry)) result.add(entry.node);
  return result;
}
