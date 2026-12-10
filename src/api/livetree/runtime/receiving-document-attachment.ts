import { is_Node, is_ordinary_element_node } from "../../../core/node-guards.js";
import type { HsonNode } from "../../../core/types.js";
import type { LiveMapDocumentPath } from "../../../types/livemap.types.js";
import {
  browser_parent_namespace_for_target, get_browser_plan_root, mark_runtime_infrastructure,
  match_browser_realization_root, prepare_precise_browser_children, unmark_runtime_infrastructure,
} from "../../../internal/browser-realization/browser-realization-dom.js";
import { plan_browser_realization, type BrowserRealizationElement, type BrowserRealizationNode } from "../../../internal/browser-realization/browser-realization-plan.js";
import { plan_managed_document_css, write_managed_document_css } from "../../../internal/browser-realization/managed-document-css.js";
import { NativeEffects, IncrementalNativeFailure, write_native_attribute } from "../../../internal/browser-realization/native-effects.js";
import { plan_portable_document_subjects } from "../../../internal/browser-realization/portable-document-subjects.js";
import { exact_managed_styles, retain_adoption_root, type ExactDocumentAdoption } from "../../continuation/continuation.adopt.js";
import type { InternalLiveMapAggregateAuthority, ReceivingDocumentHandoff } from "../../livemap/livemap.internal.js";
import { append_document_path, find_document_node_path, resolve_document_path, validate_document_path } from "../../livemap/livemap.document.path.js";
import {
  map_receiving_subject, type ReceivingConsequenceBorrow, type ReceivingDocumentConsequence,
} from "../../livemap/livemap.receiving-consequence.js";
import type { DocumentMirror } from "../../mirror/mirror.document.js";
import { DocumentMirrorError } from "../../mirror/mirror.document.error.js";
import { construct_exact_runtime_livetree, type LiveTree } from "../livetree.js";
import {
  LiveTreeLinkedIdentityRequiredError, register_document_binding_node, unregister_document_binding_node,
} from "../lifecycle/document-binding-state.js";
import { collect_subtree_nodes } from "../utils/subtree-traversal.js";
import { get_dom_for_node, get_node_for_dom, link_node_to_dom, link_node_to_el, unlinkNode } from "../utils/node-map-helpers.js";
import {
  bind_graph_runtime, claim_runtime_document_silently, continuation_runtime_for_document, release_nodes_runtime,
  route_attached_nodes, runtime_for_node, type AttachedTreeSubject,
} from "./livetree-runtime.js";

const htmlPath = validate_document_path([0]);

type Subject = AttachedTreeSubject & { path: LiveMapDocumentPath | undefined };
type Options = Readonly<{
  canRealize: () => boolean;
  canInvoke: () => boolean;
  qualifyResources: (assertCurrent: () => void) => void;
  failed: (cause: IncrementalNativeFailure) => void;
}>;

function link(subject: HsonNode, native: Node): void {
  if (native.nodeType === 1) link_node_to_el(subject, native as Element);
  else link_node_to_dom(subject, native);
}

function rootElement(root: HsonNode): HsonNode {
  const node = resolve_document_path(root, "document", htmlPath);
  if (root.$_content.length !== 1 || !is_ordinary_element_node(node)) throw new Error("Receiving Document has no ordinary root Element.");
  return node;
}

function layout(root: HsonNode, target: Element) {
  return plan_browser_realization(root, { parentNamespace: browser_parent_namespace_for_target(target, rootElement(root).$_tag) });
}

function nodeAt(root: HsonNode, path: LiveMapDocumentPath): HsonNode {
  const node = resolve_document_path(root, "document", path);
  if (!is_Node(node)) throw new Error("Receiving Document correspondence did not resolve a canonical node.");
  return node;
}

function walk(plan: BrowserRealizationNode, fn: (node: BrowserRealizationNode) => void): void {
  fn(plan);
  if (plan.kind === "element" || plan.kind === "wrapper") {
    for (const child of plan.children) walk(child, fn);
  }
}

function remap(plan: BrowserRealizationNode, keys: ReadonlyMap<HsonNode, HsonNode>): BrowserRealizationNode {
  if (plan.kind === "wrapper") return { ...plan, children: plan.children.map(child => remap(child, keys)) };
  if (plan.kind === "element") return { ...plan, canonicalNode: keys.get(plan.canonicalNode) ?? plan.canonicalNode,
    children: plan.children.map(child => remap(child, keys)) };
  if (plan.canonicalNode === undefined) return plan;
  return { ...plan, canonicalNode: keys.get(plan.canonicalNode) ?? plan.canonicalNode };
}

export class ReceivingDocumentAttachment implements DocumentMirror {
  private readonly owner = {};
  private readonly runtime;
  private readonly native = new Set<Node>();
  private readonly tokens = new Set<WeakRef<Subject>>();
  private subjects = new WeakMap<HsonNode, Subject>();
  private readonly document: Document;
  private readonly parent: Node | null;
  private lastRoot: WeakRef<HsonNode> | undefined;
  private lastMapRevision = -1;
  private revision = -1;
  private state: DocumentMirror["status"] = "initializing";
  private error: DocumentMirrorError | undefined;
  private rootTree: LiveTree | undefined;
  private releaseDocument: (() => void) | undefined;
  private disconnect: (() => void) | undefined;
  private readonly pendingReleases = new Set<() => void>();
  private updates = 0;

  constructor(private readonly aggregate: InternalLiveMapAggregateAuthority, private readonly name: string,
    private readonly target: Element, private readonly options: Options) {
    this.document = target.ownerDocument;
    this.parent = target.parentNode;
    this.runtime = continuation_runtime_for_document(this.document);
  }

  get tree(): LiveTree {
    if (this.rootTree === undefined) throw new Error("Receiving attachment has no current LiveTree.");
    return this.rootTree;
  }

  get status() { return this.state; }
  get sourceRevision() { return this.revision; }
  get failure() { return this.error; }

  diagnostics(): ReturnType<DocumentMirror["diagnostics"]> {
    return { updatesApplied: this.updates, registeredElements: this.native.size, wholeCorrespondenceBuilds: 1,
      incrementalCorrespondenceUpdates: this.updates, correspondenceEntriesChanged: 0, identityEffectsConsumed: 0 };
  }

  ownedNative(): readonly Node[] { return [...this.native]; }

  adopt(handoff: ReceivingDocumentHandoff, assertCurrent: () => void): ExactDocumentAdoption {
    const current = this.aggregate.currentReceivingDocument(this.name);
    if (current === undefined || current.position.revision !== handoff.revision) throw new Error("Receiving adoption has no current version.");
    const root = this.ownedRoot(current.document.root);
    const managedStyles = exact_managed_styles(this.target, handoff.portableCss);
    const browser = plan_portable_document_subjects(layout(root, this.target), root, handoff.quads);
    const match = match_browser_realization_root(plan_managed_document_css(browser, handoff.portableCss), this.target);
    const effects = new NativeEffects();
    const claim = claim_runtime_document_silently(this.runtime, this.document);
    this.releaseDocument = retain_adoption_root(this.runtime, this.target, claim.ownedByAttempt);
    try {
      assertCurrent();
      for (const { canonicalNode, domNode } of match.links) {
        if (get_node_for_dom(domNode) !== undefined || get_dom_for_node(canonicalNode) !== undefined) {
          throw new Error("Receiving adoption conflicts with an active native owner.");
        }
      }
      this.checkIdentities(root, current.document.overlay, []);
      for (const { canonicalNode, domNode } of match.links) {
        link(canonicalNode, domNode);
        this.native.add(domNode);
      }
      this.publish(root, current.position.mapRevision, current.position.revision);
      const owns = () => this.ownsRoot();
      for (const { path, quid } of handoff.identities) {
        const native = get_dom_for_node(nodeAt(root, path));
        if (native?.nodeType !== 1) throw new Error("Receiving identity has no exact Element.");
        write_native_attribute(effects, native as Element, "hson:quid", quid, owns);
        assertCurrent();
      }
      managedStyles.forEach((style, index) => {
        const prior = handoff.portableCss[index]!, next = handoff.receivingCss[index]!;
        if (prior === next) return;
        const parent = style.parentNode;
        effects.write(() => owns() && style.parentNode === parent && style.textContent === prior,
          () => owns() && style.parentNode === parent && style.textContent === next,
          () => write_managed_document_css(style, next), () => write_managed_document_css(style, prior));
        assertCurrent();
      });
      for (const { path } of handoff.subjects) {
        const native = get_dom_for_node(nodeAt(root, path));
        if (native?.nodeType !== 1) throw new Error("SSR identity carrier has no exact Element.");
        write_native_attribute(effects, native as Element, "hson:quad", null, owns);
        assertCurrent();
      }
      managedStyles.forEach(mark_runtime_infrastructure);
      this.checkNative(layout(root, this.target).roots[0]!);
      this.state = "active";
      this.disconnect = this.aggregate.observeReceivingConsequences(borrow => this.receive(borrow));
    } catch (cause) {
      const failure = effects.compensate(cause);
      managedStyles.forEach(unmark_runtime_infrastructure);
      this.dispose();
      throw failure;
    }
    const attachment = this;
    return {
      get tree() { return attachment.tree; },
      managedStyles, portableSubjects: [], commit: () => {},
      abort: () => { managedStyles.forEach(unmark_runtime_infrastructure); this.dispose(); },
      releaseNative: () => this.dispose(),
      activateRuntimeManagers: () => claim.activate(),
    };
  }

  private ownedRoot(expected: Readonly<HsonNode> | import("../../../core/types.js").ReadonlyHsonNode): HsonNode {
    const root = this.aggregate.currentReceivingDocument(this.name)?.document.root;
    if (root !== expected || !is_Node(root)) throw new Error("Receiving Document root has been superseded.");
    return root;
  }

  private ownsRoot(): boolean {
    return this.target.ownerDocument === this.document && this.target.parentNode === this.parent;
  }

  private currentRoot(): HsonNode | undefined {
    const current = this.aggregate.currentReceivingDocument(this.name);
    const root = this.lastRoot?.deref();
    return current?.document.root === root && current?.position.mapRevision === this.lastMapRevision
      && this.state !== "disposed" && this.state !== "failed" ? root : undefined;
  }

  private subjectFor = (node: HsonNode): AttachedTreeSubject => {
    const root = this.currentRoot();
    if (root === undefined) throw new Error("Receiving Document has no current attached correspondence.");
    const existing = this.subjects.get(node);
    if (existing !== undefined) return existing;
    const path = find_document_node_path(root, "document", node);
    if (path === undefined) throw new Error("LiveTree subject is outside the receiving Document.");
    const subject: Subject = {
      kind: "attached", path, listeners: new Set(),
      resolve: () => {
        const current = this.currentRoot();
        return subject.path === undefined || current === undefined ? undefined : nodeAt(current, subject.path);
      },
      root: () => {
        const current = this.currentRoot();
        return current === undefined ? undefined : rootElement(current);
      },
      quid: () => {
        subject.assertActive();
        const quid = this.aggregate.currentReceivingDocument(this.name)?.document.overlay.quidAtPath(subject.path!);
        if (quid === undefined) throw new LiveTreeLinkedIdentityRequiredError("access QUID");
        return quid;
      },
      assertActive: () => { if (subject.resolve() === undefined) throw new Error("Attached LiveTree subject is unavailable."); },
    };
    this.subjects.set(node, subject);
    this.tokens.add(new WeakRef(subject));
    return subject;
  };

  private checkIdentities(root: HsonNode, overlay: NonNullable<ReturnType<InternalLiveMapAggregateAuthority["currentReceivingDocument"]>>["document"]["overlay"],
    previous: readonly HsonNode[]): void {
    const replaceable = new Set(previous);
    let seen = 0;
    const visit = (node: HsonNode, path: LiveMapDocumentPath): void => {
      const quid = overlay.quidAtPath(path);
      if (quid !== undefined) {
        const registered = this.runtime.quidToNode.get(quid);
        if (registered !== undefined && registered !== node && !replaceable.has(registered)) {
          throw new Error("Receiving subject collides with an independently owned native identity.");
        }
        seen++;
      }
      node.$_content.forEach((child, index) => { if (is_Node(child)) visit(child, append_document_path(path, index)); });
    };
    visit(rootElement(root), htmlPath);
    if (seen !== overlay.size) throw new Error("Receiving identity overlay has an unavailable subject.");
  }

  private publish(root: HsonNode, mapRevision: number, revision: number, change?: ReceivingDocumentConsequence): void {
    const current = this.aggregate.currentReceivingDocument(this.name);
    if (current?.document.root !== root) throw new Error("Receiving Document was superseded before correspondence publication.");
    const html = rootElement(root);
    bind_graph_runtime(html, this.runtime);
    route_attached_nodes(collect_subtree_nodes(html), this.subjectFor);
    const reject = (): never => { throw new Error("Hosted LiveTree has no semantic mutation authority."); };
    const owner = this.owner;
    for (const native of this.native) {
      const node = get_node_for_dom(native);
      if (node === undefined) continue;
      const path = find_document_node_path(root, "document", node)!;
      const quid = current.document.overlay.quidAtPath(path);
      if (quid !== undefined) {
        this.runtime.quidToNode.set(quid, node);
        this.runtime.nodeToQuid.set(node, quid);
      }
      register_document_binding_node(node, {
        owner, canonicalTarget: { kind: "path", path }, canonicalPath: path,
        ...(quid === undefined ? {} : { persistedQuid: quid }),
        requireCanonicalIdentity: () => this.subjectFor(node).quid(),
        projectCssIdentity: required => {
          const element = get_dom_for_node(node);
          if (element?.nodeType !== 1 || quid === undefined) throw new Error("Required CSS identity has no receiving subject.");
          if (required && (element as Element).getAttribute("hson:quid") !== quid) (element as Element).setAttribute("hson:quid", quid);
        },
        delegateAttrs: reject, delegateAttrsAsync: async () => reject(),
        delegateText: reject, delegateTextAsync: async () => reject(),
        delegateEmpty: reject, delegateEmptyAsync: async () => reject(),
        delegateRemove: reject, delegateRemoveAsync: async () => reject(), rejectStructuralMutation: reject,
      });
    }
    this.lastRoot = new WeakRef(root);
    this.lastMapRevision = mapRevision;
    if (change !== undefined) {
      this.subjects = new WeakMap();
      for (const ref of this.tokens) {
        const subject = ref.deref();
        if (subject === undefined) { this.tokens.delete(ref); continue; }
        if (subject.path !== undefined) subject.path = map_receiving_subject(change, subject.path);
        if (subject.path === undefined) {
          for (const release of subject.listeners) this.pendingReleases.add(release);
          this.tokens.delete(ref);
        } else this.subjects.set(nodeAt(root, subject.path), subject);
      }
    }
    if (this.rootTree === undefined || this.rootTree.isDisposed) this.rootTree = construct_exact_runtime_livetree(html);
    if (this.revision < 0) this.revision = revision;
  }

  private forget(root: HsonNode): void {
    const nodes = collect_subtree_nodes(rootElement(root));
    for (const node of nodes) {
      unlinkNode(node);
      unregister_document_binding_node(node, this.owner);
      const quid = this.runtime.nodeToQuid.get(node);
      if (quid !== undefined) {
        if (this.runtime.quidToNode.get(quid) === node) this.runtime.quidToNode.delete(quid);
        this.runtime.nodeToQuid.delete(node);
      }
    }
    route_attached_nodes(nodes, undefined);
    release_nodes_runtime(nodes, this.runtime);
  }

  private checkNative(plan: BrowserRealizationNode): void {
    if (!this.ownsRoot() || plan.kind !== "element") throw new Error("Receiving native root lost its exact placement.");
    const match = match_browser_realization_root({ ...layoutShape, roots: [plan] }, this.target, { allowRuntimeInfrastructure: true });
    for (const { canonicalNode, domNode } of match.links) {
      if (get_node_for_dom(domNode) !== canonicalNode || get_dom_for_node(canonicalNode) !== domNode) {
        throw new Error("Receiving native occurrence no longer matches its exact mounted subject.");
      }
    }
  }

  private receive(borrow: ReceivingConsequenceBorrow): void {
    if (this.state !== "active" || !this.options.canRealize()) return;
    const accepted = borrow.read();
    if (accepted.owner !== this.aggregate) return;
    const change = accepted.documents.find(entry =>
      (entry.before ?? entry.after)?.binding.name === this.name);
    if (change !== undefined && change.after === undefined) return; // Selected Library withdrawal owns terminal release.
    if (change === undefined && accepted.before.mapRevision === accepted.after.mapRevision && accepted.events === undefined) return;
    this.state = "replacing";
    const effects = new NativeEffects();
    let prior: HsonNode | undefined;
    let next: HsonNode | undefined;
    let verifiedPrior = false;
    let resourceWork = false;
    const assertCurrent = () => {
      borrow.read();
      if (this.state !== "replacing" || !this.options.canRealize() || !this.ownsRoot()) {
        throw new Error("Receiving realization lost current mount authority.");
      }
    };
    try {
      assertCurrent();
      prior = this.lastRoot?.deref();
      if (prior === undefined || accepted.before.mapRevision !== this.lastMapRevision
        || change !== undefined && (change.before?.root !== prior || change.reset)) {
        throw new Error("Receiving realization has no qualified predecessor.");
      }
      next = this.ownedRoot(change?.after?.root ?? prior);
      if (change !== undefined && next !== prior) {
        const before = get_browser_plan_root(layout(prior, this.target));
        const after = get_browser_plan_root(layout(next, this.target));
        this.checkNative(before);
        verifiedPrior = true;
        const index = new Map<HsonNode, HsonNode>();
        walk(after, plan => {
          if (plan.canonicalNode === undefined) return;
          const path = find_document_node_path(next!, "document", plan.canonicalNode);
          if (path === undefined) throw new Error("Successor native plan has an unknown occurrence.");
          const previous = map_receiving_subject(change, path, true);
          if (previous !== undefined) index.set(plan.canonicalNode, nodeAt(prior!, previous));
        });
        const aliased = remap(after, index);
        if (aliased.kind !== "element" || aliased.canonicalNode !== before.canonicalNode) {
          throw new Error("Receiving ordinary root has no accepted continuity.");
        }
        const oldOwners = new Map<HsonNode, BrowserRealizationElement>();
        walk(before, plan => { if (plan.kind === "element") oldOwners.set(plan.canonicalNode, plan); });
        // The elementary counter changes one native Text slot under its surviving output.
        // Reusing that Text object does not extend the retired carrier's semantic lifetime.
        walk(after, plan => {
          if (plan.kind !== "element") return;
          const old = oldOwners.get(index.get(plan.canonicalNode) ?? plan.canonicalNode);
          const from = old?.children[0], to = plan.children[0];
          const source = from?.canonicalNode, destination = to?.canonicalNode;
          if (old?.children.length === 1 && plan.children.length === 1 && from?.kind === "text" && to?.kind === "text"
            && source !== undefined && destination !== undefined && !index.has(destination)) {
            const path = find_document_node_path(prior!, "document", source)!;
            if (map_receiving_subject(change, path) === undefined) index.set(destination, source);
          }
        });
        const successor = remap(after, index);
        const placements: NonNullable<ReturnType<typeof prepare_precise_browser_children>>[] = [];
        this.checkIdentities(next, change.after!.overlay, collect_subtree_nodes(rootElement(prior)));
        walk(successor, plan => {
          if (plan.kind !== "element") return;
          const old = oldOwners.get(plan.canonicalNode);
          if (old === undefined) throw new Error("Counter checkpoint received new native Element structure.");
          const native = get_dom_for_node(plan.canonicalNode);
          if (native?.nodeType !== 1) throw new Error("Receiving owner has no exact native Element.");
          const parent = native.parentNode;
          const owns = () => this.ownsRoot() && native.parentNode === parent && get_node_for_dom(native) === plan.canonicalNode;
          if (old.children.length !== plan.children.length || old.children.some((child, at) =>
            child.canonicalNode !== plan.children[at]?.canonicalNode || child.kind !== plan.children[at]?.kind)) {
            throw new Error("Counter checkpoint received an unsupported native placement.");
          }
          if (old.children.some((child, at) => (child.kind === "text" || child.kind === "marker")
            && child.value !== (plan.children[at] as typeof child).value)) {
            const placement = prepare_precise_browser_children(old, plan, owns, this.runtime);
            if (placement === undefined) throw new Error("Counter Text placement did not qualify.");
            placement.qualify();
            placements.push(placement);
          }
        });
        for (const placement of placements) placement.apply(effects, assertCurrent);
        for (const placement of placements) placement.verify();
        const links = [...index].flatMap(([subject, previous]) => {
          const native = get_dom_for_node(previous);
          return native === undefined ? [] : [{ subject, native }];
        });
        this.forget(prior);
        for (const { subject, native } of links) link(subject, native);
        this.publish(next, accepted.after.mapRevision, accepted.after.revision, change);
        this.checkNative(after);
      } else {
        this.lastMapRevision = accepted.after.mapRevision;
      }
      assertCurrent();
      resourceWork = true;
      this.options.qualifyResources(assertCurrent);
      assertCurrent();
      this.checkNative(get_browser_plan_root(layout(next, this.target)));
      this.revision = accepted.after.revision;
      this.updates++;
      this.state = "active";
    } catch (cause) {
      const compensated = effects.compensate(cause);
      if (prior !== undefined) this.forget(prior);
      if (next !== undefined && next !== prior) this.forget(next);
      this.lastRoot = undefined;
      this.state = "failed";
      const nativeFailure = new IncrementalNativeFailure(verifiedPrior && !resourceWork && compensated === cause, compensated);
      this.error = new DocumentMirrorError("DOCUMENT_MIRROR_UPDATE_FAILED", "Receiving native realization failed.", nativeFailure);
      this.options.failed(nativeFailure);
    }
  }

  dispose(): void {
    this.disconnect?.();
    this.disconnect = undefined;
    this.state = "disposed";
    for (const ref of this.tokens) {
      const subject = ref.deref();
      if (subject === undefined) continue;
      subject.path = undefined;
      for (const release of subject.listeners) this.pendingReleases.add(release);
    }
    this.tokens.clear();
    const failures: unknown[] = [];
    for (const release of this.pendingReleases) {
      try { release(); this.pendingReleases.delete(release); } catch (cause) { failures.push(cause); }
    }
    const root = this.lastRoot?.deref();
    if (root !== undefined) this.forget(root);
    this.lastRoot = undefined;
    this.native.clear();
    if (failures.length !== 0) throw new AggregateError(failures, "Attached LiveTree release did not finish.");
    this.releaseDocument?.();
    this.releaseDocument = undefined;
  }
}

const layoutShape = { fingerprint: "", parentNamespace: "html", parserClosure: "not-required" } as const;
