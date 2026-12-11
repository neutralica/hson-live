import { is_Node, is_ordinary_element_node } from "../../../core/node-guards.js";
import type { HsonNode } from "../../../core/types.js";
import type { LiveMapDocumentBindingSource, LiveMapDocumentPath } from "../../../types/livemap.types.js";
import {
  browser_parent_namespace_for_target, get_browser_plan_root, mark_runtime_infrastructure,
  browser_realization_content_target, child_target, direct_children, match_browser_realization_root, matches_native_kind, materialize_browser_realization, prepare_precise_browser_children,
  locally_editable_leaf, same_nodes, unmark_runtime_infrastructure,
} from "../../../internal/browser-realization/browser-realization-dom.js";
import { plan_browser_realization, type BrowserRealizationElement, type BrowserRealizationNode, type BrowserRealizationPlan } from "../../../internal/browser-realization/browser-realization-plan.js";
import { plan_managed_document_css, write_managed_document_css } from "../../../internal/browser-realization/managed-document-css.js";
import { prepare_compound_browser_children } from "../../../internal/browser-realization/compound-browser-placement.js";
import { NativeEffects, IncrementalNativeFailure, write_native_attribute } from "../../../internal/browser-realization/native-effects.js";
import { plan_portable_document_subjects } from "../../../internal/browser-realization/portable-document-subjects.js";
import { exact_managed_styles, retain_adoption_root } from "../../continuation/continuation.adopt.js";
import type { InternalLiveMapAggregateAuthority, ReceivingDocumentHandoff } from "../../livemap/livemap.internal.js";
import { append_document_path, find_document_node_path, resolve_document_path, validate_document_path } from "../../livemap/livemap.document.path.js";
import {
  map_receiving_step_path, map_receiving_subject, type LocalDocumentConsequence, type ReceivingConsequenceBorrow, type ReceivingDocumentConsequence,
  type ReceivingConsequence, type ReceivingDocumentVersion, type ReceivingPosition,
} from "../../livemap/livemap.receiving-consequence.js";
import { ensure_livemap_document_canonical_identity, register_livemap_receiving_native, type AttachDocumentCallback } from "../../livemap/livemap.document.registration.js";
import { livemap_document_identity_quids, type LiveMapDocumentIdentityOverlay } from "../../livemap/livemap.document.identity.js";
import { construct_exact_runtime_livetree, type LiveTree } from "../livetree.js";
import { finish_realization_owner, register_realization_owner, type LiveTreeRealization } from "./document-realization-owner.js";
import { attached_document_edits } from "../lifecycle/document-bound-edits.js";
import {
  LiveTreeLinkedIdentityRequiredError, receiving_document_subject_belongs, route_receiving_document_binding, type DocumentBindingNodeRegistration,
} from "../lifecycle/document-binding-state.js";
import { build_listener } from "../managers/listener-builder.js";
import { CssRuntimeManager } from "../managers/css-manager.js";
import type { DocumentListenerBinding } from "../managers/lifecycle-registry.js";
import { begin_mutation_publication } from "../lifecycle/mutation-publication.js";
import { collect_subtree_nodes } from "../utils/subtree-traversal.js";
import { get_dom_for_node, get_node_for_dom, link_node_to_dom, link_node_to_el, unlinkNode } from "../utils/node-map-helpers.js";
import {
  bind_graph_runtime, claim_runtime_document_silently, continuation_runtime_for_document, release_nodes_runtime,
  route_attached_nodes, type AttachedTreeSubject, type LiveTreeRuntime,
} from "./livetree-runtime.js";

const htmlPath = validate_document_path([0]);
const staticCutElements = new Set(["article", "aside", "b", "base", "body", "div", "em", "footer", "h1", "h2", "h3",
  "h4", "h5", "h6", "head", "header", "i", "link", "main", "meta", "nav", "p", "script", "section", "span", "strong", "style", "title"]);

type NativeMatch = {
  links: readonly Readonly<{ canonicalNode: HsonNode; domNode: Node }>[];
  native: ReadonlySet<Node>;
};

function indexed_paths(root: HsonNode): Map<HsonNode, LiveMapDocumentPath> {
  const result = new Map<HsonNode, LiveMapDocumentPath>();
  const visit = (node: HsonNode, path: LiveMapDocumentPath): void => {
    result.set(node, path);
    node.$_content.forEach((child, index) => { if (is_Node(child)) visit(child, append_document_path(path, index)); });
  };
  visit(rootElement(root), htmlPath);
  return result;
}

// The runtime keeps issued QUIDs for its lifetime. A selected Library may
// reacquire its own still-accepted identity after releasing its presentation.
type DocumentIdentityOwner = { library: WeakRef<object>; attachment: WeakRef<object> | undefined };
const DOCUMENT_IDENTITY_OWNERS = new WeakMap<LiveTreeRuntime, Map<string, DocumentIdentityOwner>>();

function record_document_identity(runtime: LiveTreeRuntime, quid: string, library: object, attachment: object): void {
  const owners = DOCUMENT_IDENTITY_OWNERS.get(runtime) ?? new Map<string, DocumentIdentityOwner>();
  owners.set(quid, { library: new WeakRef(library), attachment: new WeakRef(attachment) });
  DOCUMENT_IDENTITY_OWNERS.set(runtime, owners);
  runtime.issuedQuids.add(quid);
}

function realized_identity_claims(paths: Iterable<LiveMapDocumentPath>, overlay: LiveMapDocumentIdentityOverlay) {
  const claims: { path: LiveMapDocumentPath; quid: string }[] = [];
  for (const path of paths) {
    const quid = overlay.quidAtPath(path);
    if (quid !== undefined) claims.push({ path, quid });
  }
  return claims;
}

type Subject = AttachedTreeSubject & { path: LiveMapDocumentPath | undefined };
type Options = Readonly<{
  canRealize: () => boolean;
  canInvoke: () => boolean;
  canRead: () => boolean;
  allowWrites: boolean;
  library: import("../../livemap/livemap.library.js").LiveMapLibraryIdentity;
  local?: true;
  initialAdoption: () => boolean;
  ownsCssCarrier: (node: Node) => boolean;
  observeEvents: (events: NonNullable<ReceivingConsequence["events"]>, release: (off: () => void) => void,
    change?: ReceivingDocumentConsequence) => void;
  qualifyResources: (assertCurrent: () => void, reconcileEvents: boolean,
    acceptedEvents?: LocalDocumentConsequence["descriptors"], acceptedCss?: ReceivingDocumentVersion["css"]) => (() => void) | undefined;
  failed: (cause: IncrementalNativeFailure) => void;
  reveal: () => void;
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

export class ReceivingDocumentAttachment {
  private readonly owner = {};
  private readonly runtime;
  private readonly native = new Set<Node>();
  private readonly rootAttrs = new Set<string>();
  private readonly tokens = new Set<WeakRef<Subject>>();
  private subjects = new WeakMap<HsonNode, WeakRef<Subject>>();
  private readonly document: Document;
  private readonly parent: Node | null;
  private lastRoot: WeakRef<HsonNode> | undefined;
  private lastPosition: ReceivingPosition | undefined;
  private revision = -1;
  private state: LiveTreeRealization["status"] | "initializing" = "initializing";
  private error: Error | undefined;
  private rootTree: LiveTree | undefined;
  private issuedTree: WeakRef<LiveTree> | undefined;
  private releaseDocument: (() => void) | undefined;
  private stopNativeRegistration: (() => void) | undefined;
  private readonly documentListeners = new Set<() => void>();
  private listenerBinding: DocumentListenerBinding | undefined;
  private disconnect: (() => void) | undefined;
  private readonly pendingReleases = new Set<() => void>();

  constructor(private readonly aggregate: InternalLiveMapAggregateAuthority, private readonly name: string,
    private readonly selected: LiveMapDocumentBindingSource, private readonly target: Element, private readonly options: Options) {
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

  ownTree(dispose: () => void): LiveTree {
    const issued = this.tree;
    this.issuedTree = new WeakRef(issued);
    register_realization_owner(issued, {
      observe: () => Object.freeze({
        status: this.state === "initializing" ? "replacing" : this.state,
        realizedRevision: this.revision,
        ...(this.error === undefined ? {} : { failure: this.error }),
      }),
      current: () => this.hasCurrentRealization() ? this.tree : undefined,
      dispose,
    });
    return issued;
  }

  finishOwnership(): void {
    const issued = this.issuedTree?.deref();
    if (issued !== undefined) finish_realization_owner(issued);
    this.issuedTree = undefined;
  }

  hasCurrentRealization(): boolean {
    return this.state === "active" && this.ownsRoot() && this.options.canRead() && this.positionRoot() !== undefined;
  }

  hasQualifiedDispatch(): boolean {
    if (!this.options.canRead() || !this.options.canRealize() || !this.hasQualifiedPresentation()) return false;
    if (this.options.local !== true) return true;
    const current = this.aggregate.currentLocalDocument(this.options.library);
    return current !== undefined && current.dispatchRevision <= this.revision;
  }

  hasQualifiedPresentation(): boolean {
    if (this.state !== "active" || !this.ownsRoot()) return false;
    const root = this.positionRoot();
    if (root === undefined) return false;
    try { this.checkNative(layout(root, this.target), this.native, true); return true; }
    catch { return false; }
  }

  ownedNative(): readonly Node[] { return [...this.native]; }
  ownsMappedSubject(node: HsonNode): boolean { return receiving_document_subject_belongs(node, this.registrationFor); }
  ownedRootAttributes(): readonly string[] { return [...this.rootAttrs]; }

  private setRootAttributeOwnership(plan: BrowserRealizationElement, overlay: LiveMapDocumentIdentityOverlay): void {
    this.rootAttrs.clear();
    for (const { name } of plan.attrs) this.rootAttrs.add(name);
    if (overlay.quidAtPath(htmlPath) !== undefined) this.rootAttrs.add("hson:quid");
  }

  failedRecovery(cause: unknown): void {
    this.error = new Error("Receiving native recovery did not complete.", {
      cause: new AggregateError([this.error, cause], "Native realization and recovery failed."),
    });
  }

  private currentDocument() {
    const current = this.options.local === true ? this.aggregate.currentLocalDocument(this.options.library)
      : this.aggregate.currentReceivingDocument(this.name);
    return current?.document.binding.identity === this.options.library ? current : undefined;
  }

  adopt(handoff: Pick<ReceivingDocumentHandoff, "revision" | "portableCss" | "receivingCss" | "quads">
    & Partial<Pick<ReceivingDocumentHandoff, "identities">>
    & { subjects: readonly Readonly<{ path: LiveMapDocumentPath }>[] },
    assertCurrent: () => void, acceptCss?: () => void,
    captureWithdrawal?: (assertRoot: () => void, withdraw: () => void) => void) {
    const current = this.currentDocument();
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
      const paths = indexed_paths(root);
      this.checkIdentities(paths, current.document.overlay, new Set());
      if (captureWithdrawal !== undefined) {
        this.setRootAttributeOwnership(get_browser_plan_root(layout(root, this.target)), current.document.overlay);
        captureWithdrawal(this.captureRootCustody(), this.prepareWithdrawal(managedStyles, match.links.map(link => link.domNode)));
      }
      acceptCss?.();
      assertCurrent();
      const adopted = this.currentDocument();
      if (adopted?.document.root !== root || adopted.document.overlay !== current.document.overlay) {
        throw new Error("Portable CSS acceptance superseded the adopted Document.");
      }
      for (const { canonicalNode, domNode } of match.links) {
        link(canonicalNode, domNode);
        this.native.add(domNode);
      }
      this.publish(root, adopted.position, paths);
      const owns = () => this.ownsRoot();
      for (const { path, quid } of handoff.identities ?? realized_identity_claims(paths.values(), current.document.overlay)) {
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
      const installedPlan = layout(root, this.target);
      const placed = this.checkNative(installedPlan);
      this.setRootAttributeOwnership(get_browser_plan_root(installedPlan), current.document.overlay);
      for (const native of placed.native) this.native.add(native);
      this.state = "active";
      const attachment = this;
      const listener: DocumentListenerBinding = Object.freeze({
        kind: "document", get realization() { return rootElement(attachment.requireCurrentRoot()); },
        registrationOwner: this,
        get document() { return attachment.document; }, library: this.selected.document, runtime: this.runtime,
        listeners: this.documentListeners,
        assertActive: () => { this.requireCurrentRoot(); },
      });
      this.listenerBinding = listener;
      this.stopNativeRegistration = register_livemap_receiving_native(this.selected.document, {
        get listenerBinding() { return attachment.listenerBinding!; }, attachCallback: this.attachCallback,
        acquireIdentity: this.acquireIdentity,
        quidUnavailable: quid => this.runtime.quidToNode.has(quid) || this.runtime.issuedQuids.has(quid)
          || this.runtime.pendingQuidClaims.has(quid),
      });
      this.disconnect = this.options.local === true
        ? this.aggregate.observeLocalDocument(this.options.library, { receive: (borrow, accepted) => this.receive(borrow, accepted) })
        : this.aggregate.observeReceivingConsequences(borrow => this.receive(borrow));
    } catch (cause) {
      const failure = effects.compensate(cause);
      managedStyles.forEach(unmark_runtime_infrastructure);
      this.dispose();
      throw failure;
    }
    return {
      managedStyles,
      abort: () => { managedStyles.forEach(unmark_runtime_infrastructure); this.dispose(); },
      activateRuntimeManagers: () => claim.activate(),
    };
  }

  private ownedRoot(expected: import("../../../core/types.js").ReadonlyHsonNode): HsonNode {
    const root = this.currentDocument()?.document.root;
    if (root !== expected || !is_Node(root)) throw new Error("Receiving Document root has been superseded.");
    return root;
  }

  private ownsRoot(): boolean {
    return this.target.ownerDocument === this.document && this.target.parentNode === this.parent;
  }

  private currentRoot(): HsonNode | undefined {
    if (this.state === "disposed" || this.state === "failed" || !this.options.canRealize()
      || (this.state === "active" && !this.options.canRead())) return undefined;
    return this.positionRoot();
  }

  private positionRoot(): HsonNode | undefined {
    const current = this.currentDocument();
    const root = this.lastRoot?.deref();
    return current?.document.root === root && current?.position.generation === this.lastPosition?.generation ? root : undefined;
  }

  private requireCurrentRoot(): HsonNode {
    const root = this.currentRoot();
    if (root === undefined) throw new Error("Receiving Document has no current attached correspondence.");
    return root;
  }

  private attachCallback: AttachDocumentCallback = (path, install) => {
    if (!this.options.canInvoke() || this.listenerBinding === undefined) {
      throw new Error("Document native listener requires a current browser realization.");
    }
    if ("kind" in path) return install(build_listener(this.listenerBinding, this.documentListeners, undefined, this.options.canInvoke));
    const node = nodeAt(this.requireCurrentRoot(), path);
    const native = get_dom_for_node(node);
    if (native?.nodeType !== 1) throw new Error("Document native listener subject has no exact Element.");
    const handle = construct_exact_runtime_livetree(node);
    const sub = install(build_listener(handle, this.documentListeners, undefined, this.options.canInvoke));
    if (!this.options.canInvoke() || handle.dom.el() !== native) {
      sub.off();
      throw new Error("Document native listener changed during registration.");
    }
    return sub;
  };

  private subjectFor = (node: HsonNode): AttachedTreeSubject => {
    const root = this.requireCurrentRoot();
    const existing = this.subjects.get(node)?.deref();
    if (existing !== undefined) return existing;
    const path = find_document_node_path(root, "document", node);
    if (path === undefined) throw new Error("LiveTree subject is outside the receiving Document.");
    const owner = new WeakRef(this);
    const subject: Subject = {
      kind: "attached", path, listeners: new Set(),
      resolve: () => {
        const current = owner.deref()?.currentRoot();
        return subject.path === undefined || current === undefined ? undefined : nodeAt(current, subject.path);
      },
      root: () => {
        const current = owner.deref()?.currentRoot();
        return current === undefined ? undefined : rootElement(current);
      },
      quid: () => {
        subject.assertActive();
        const attachment = owner.deref();
        const quid = attachment?.currentDocument()?.document.overlay.quidAtPath(subject.path!);
        if (quid !== undefined) return quid;
        if (attachment === undefined || !attachment.options.allowWrites) throw new LiveTreeLinkedIdentityRequiredError("access QUID");
        return ensure_livemap_document_canonical_identity(attachment.selected.document, { kind: "path", path: subject.path! });
      },
      retired: () => subject.path === undefined || owner.deref() === undefined,
      assertActive: () => { if (subject.resolve() === undefined) throw new Error("Attached LiveTree subject is unavailable."); },
    };
    if (this.tokens.size >= this.native.size) {
      for (const ref of this.tokens) if (ref.deref() === undefined) this.tokens.delete(ref);
    }
    const reference = new WeakRef(subject);
    this.subjects.set(node, reference);
    this.tokens.add(reference);
    return subject;
  };

  private acquireIdentity = (path: LiveMapDocumentPath, quid: string) => {
    const root = this.requireCurrentRoot();
    const subject = nodeAt(root, path);
    const native = get_dom_for_node(subject);
    if (native?.nodeType !== 1) throw new Error("Local identity requires exact Element custody.");
    const element = native as Element;
    const owns = this.ownerPlacement(subject);
    const effects = new NativeEffects();
    return {
      preflight: () => {
        if (!owns() || get_node_for_dom(element) !== subject || this.runtime.pendingQuidClaims.has(quid)
          || this.runtime.issuedQuids.has(quid) || this.runtime.quidToNode.has(quid)
          || this.runtime.nodeToQuid.has(subject) || element.hasAttribute("hson:quid")) {
          throw new Error("Document identity acquisition lost its exact native subject.");
        }
        this.runtime.pendingQuidClaims.set(quid, subject);
        return {
          apply: () => {
            this.runtime.nodeToQuid.set(subject, quid);
            this.runtime.quidToNode.set(quid, subject);
            record_document_identity(this.runtime, quid, this.options.library, this.owner);
          },
          rollback: () => {
            this.runtime.nodeToQuid.delete(subject);
            this.runtime.quidToNode.delete(quid);
            this.runtime.issuedQuids.delete(quid);
            DOCUMENT_IDENTITY_OWNERS.get(this.runtime)?.delete(quid);
          },
          release: () => { this.runtime.pendingQuidClaims.delete(quid); },
        };
      },
      realize: () => {
        write_native_attribute(effects, element, "hson:quid", quid, owns);
        if (!owns()) throw new Error("Document identity realization changed during publication.");
        if (element === this.target) this.rootAttrs.add("hson:quid");
      },
      rollbackRealization: () => {
        const rollback = new Error("Document identity realization was rolled back.");
        const failure = effects.compensate(rollback);
        if (failure !== rollback) throw failure;
      },
    };
  };

  private checkIdentities(paths: ReadonlyMap<HsonNode, LiveMapDocumentPath>, overlay: LiveMapDocumentIdentityOverlay,
    replaceable: ReadonlySet<HsonNode>, acceptedPredecessor?: LiveMapDocumentIdentityOverlay): void {
    let seen = 0;
    for (const [node, path] of paths) {
      const quid = overlay.quidAtPath(path);
      if (quid === undefined) continue;
      const registered = this.runtime.quidToNode.get(quid);
      const previousOwner = DOCUMENT_IDENTITY_OWNERS.get(this.runtime)?.get(quid)?.library.deref();
      const priorClaim = previousOwner === this.options.library || acceptedPredecessor?.pathForQuid(quid) !== undefined;
      if (registered !== node && !(registered !== undefined && replaceable.has(registered))
        && (registered !== undefined || this.runtime.pendingQuidClaims.has(quid) || (this.runtime.issuedQuids.has(quid) && !priorClaim))) {
        throw new Error("Receiving subject collides with an independently owned native identity.");
      }
      seen++;
    }
    if (seen !== overlay.size) throw new Error("Receiving identity overlay has an unavailable subject.");
  }

  private registrationFor = (node: HsonNode): DocumentBindingNodeRegistration => {
    const root = this.requireCurrentRoot();
    const path = find_document_node_path(root, "document", node);
    if (path === undefined) throw new Error("Native binding subject is outside the current Document.");
    const quid = this.runtime.nodeToQuid.get(node);
    const subject = this.subjectFor(node);
    return {
      owner: this.owner, canonicalTarget: { kind: "path", path }, canonicalPath: path,
      ...(quid === undefined ? {} : { persistedQuid: quid }),
      nativeCallbacks: { canInvoke: this.options.canInvoke, releases: subject.listeners },
      requireCanonicalIdentity: subject.quid,
      projectCssIdentity: required => {
        if (!required) return;
        const element = get_dom_for_node(node);
        if (element?.nodeType !== 1 || (element as Element).getAttribute("hson:quid") !== quid) {
          throw new Error("CSS identity has no exact receiving Element.");
        }
      },
      ...attached_document_edits(this.selected, () => {
        if (this.state !== "active" || subject.retired() || subject.resolve() === undefined) {
          throw new Error("Attached edit has no current qualified subject.");
        }
        const root = this.requireCurrentRoot();
        const node = subject.resolve()!;
        const path = find_document_node_path(root, "document", node);
        if (path === undefined || !is_ordinary_element_node(node)) throw new Error("Attached edit must select an ordinary element.");
        return { root, node, path };
      }, this.options.allowWrites),
    };
  };

  releaseAttachmentListeners(): void {
    for (const release of this.documentListeners) this.pendingReleases.add(release);
    for (const reference of this.tokens) {
      const subject = reference.deref();
      if (subject !== undefined) this.collectSubjectReleases(subject);
    }
    this.releasePending();
  }

  private collectSubjectReleases(subject: Subject): void {
    for (const release of this.runtime.ownerDisposables.get(subject) ?? []) this.pendingReleases.add(release);
    for (const release of subject.listeners) this.pendingReleases.add(release);
  }

  private retire(subject: Subject): void {
    subject.path = undefined;
    this.collectSubjectReleases(subject);
  }

  private queueCssRetirement(change?: ReceivingDocumentConsequence): void {
    const owners = DOCUMENT_IDENTITY_OWNERS.get(this.runtime);
    if (owners === undefined) return;
    const before = change?.reset ? undefined : change?.before?.overlay;
    if (before !== undefined && before === change?.after?.overlay
      && !change.graph.some(step => step.effect !== undefined)) return;
    const quids = before === undefined ? owners.keys() : livemap_document_identity_quids(before);
    const retired: string[] = [];
    for (const quid of quids) {
      const claim = owners.get(quid);
      if (claim?.attachment?.deref() !== this.owner) continue;
      const priorPath = before?.pathForQuid(quid);
      if (change !== undefined && priorPath !== undefined) {
        const successor = map_receiving_subject(change, priorPath);
        if (successor !== undefined && change.after?.overlay.quidAtPath(successor) === quid) continue;
      }
      // Native links and weak handle tokens may already be gone after a failed
      // realization. The admitted QUID still belongs to this attachment.
      claim.attachment = undefined;
      retired.push(quid);
    }
    const manager = this.runtime.cssManager;
    if (!(manager instanceof CssRuntimeManager) || retired.length === 0) return;
    this.pendingReleases.add(() => {
      while (retired.length !== 0) {
        const quid = retired[retired.length - 1]!;
        const current = owners.get(quid)?.attachment?.deref();
        if (current === undefined || current === this.owner) manager.releaseOwnedCssForQuid(quid);
        retired.pop();
      }
      // Keep native publication in the existing release retry path. If it
      // fails, a retry renders current rules without repeating model removal.
      manager.syncNow();
    });
  }

  private releasePending(): void {
    const failures: unknown[] = [];
    for (const release of this.pendingReleases) {
      try { release(); this.pendingReleases.delete(release); } catch (cause) { failures.push(cause); }
    }
    if (failures.length !== 0) throw new AggregateError(failures, "Attached LiveTree release did not finish.");
  }

  private publish(root: HsonNode, position: ReceivingPosition, paths: ReadonlyMap<HsonNode, LiveMapDocumentPath>,
    change?: ReceivingDocumentConsequence): void {
    const current = this.currentDocument();
    if (current?.document.root !== root || this.options.local !== true && current.position.generation !== position.generation) {
      throw new Error("Receiving Document was superseded before correspondence publication.");
    }
    const html = rootElement(root);
    const nodes = [...paths.keys()];
    bind_graph_runtime(html, this.runtime);
    route_attached_nodes(nodes, this.subjectFor);
    route_receiving_document_binding(nodes, this.registrationFor);
    for (const [node, path] of paths) {
      const quid = current.document.overlay.quidAtPath(path);
      if (quid !== undefined) {
        this.runtime.quidToNode.set(quid, node);
        this.runtime.nodeToQuid.set(node, quid);
        record_document_identity(this.runtime, quid, this.options.library, this.owner);
      }
    }
    this.lastRoot = new WeakRef(root);
    this.lastPosition = position;
    if (change !== undefined) {
      this.subjects = new WeakMap();
      for (const ref of this.tokens) {
        const subject = ref.deref();
        if (subject !== undefined && subject.path !== undefined) {
          subject.path = map_receiving_subject(change, subject.path);
          if (subject.path !== undefined) {
            this.subjects.set(nodeAt(root, subject.path), ref);
            continue;
          }
          this.retire(subject);
        }
        this.tokens.delete(ref);
      }
    }
    if (this.rootTree === undefined || this.rootTree.isDisposed) this.rootTree = construct_exact_runtime_livetree(html);
    if (this.revision < 0) this.revision = position.mapRevision;
  }

  private forget(root: HsonNode): void {
    const nodes = collect_subtree_nodes(rootElement(root));
    for (const node of nodes) {
      unlinkNode(node);
      const quid = this.runtime.nodeToQuid.get(node);
      if (quid !== undefined) {
        if (this.runtime.quidToNode.get(quid) === node) this.runtime.quidToNode.delete(quid);
        this.runtime.nodeToQuid.delete(node);
      }
    }
    route_attached_nodes(nodes, undefined);
    route_receiving_document_binding(nodes, undefined);
    release_nodes_runtime(nodes, this.runtime);
  }

  private checkNative(plan: BrowserRealizationPlan, owned?: ReadonlySet<Node>, checkQuids = false): NativeMatch {
    if (!this.ownsRoot()) throw new Error("Receiving native root lost its exact placement.");
    const native = new Set<Node>();
    const match = match_browser_realization_root(plan, this.target, {
      allowRuntimeInfrastructure: true, allowPriorMarkers: true, retainLocalEditable: true,
      observe: (_planned, actual) => {
        if (owned !== undefined && !owned.has(actual)) throw new Error("Receiving native realization contains an unowned occurrence.");
        native.add(actual);
      },
    });
    for (const { canonicalNode, domNode } of match.links) {
      if (get_node_for_dom(domNode) !== canonicalNode || get_dom_for_node(canonicalNode) !== domNode) {
        throw new Error("Receiving native occurrence no longer matches its exact mounted subject.");
      }
      if (checkQuids && domNode.nodeType === 1
        && (domNode as Element).getAttribute("hson:quid") !== (this.runtime.nodeToQuid.get(canonicalNode) ?? null)) {
        throw new Error("Receiving native identity carrier does not match its current owner.");
      }
    }
    return { links: match.links, native };
  }

  private receive(borrow: ReceivingConsequenceBorrow, local?: LocalDocumentConsequence): void {
    if (this.state !== "active" && this.state !== "failed") return;
    const accepted = local ?? borrow.read();
    if (accepted.owner !== this.aggregate) return;
    const change = accepted.documents.find(entry => (entry.before ?? entry.after)?.binding.identity === this.options.library);
    if (change?.after !== undefined && change.after.binding.identity !== this.options.library) return;
    if (change !== undefined && change.after === undefined) return; // Selected Library withdrawal owns terminal release.
    if (accepted.events !== undefined) {
      this.options.observeEvents(accepted.events, release => this.pendingReleases.add(release), change);
    }
    const freshCut = this.state === "failed" && accepted.kind === "cut" && change?.after !== undefined
      && (accepted.delivery !== undefined || this.options.local !== undefined);
    if (change !== undefined) this.queueCssRetirement(freshCut ? undefined : change);
    if (!this.options.canRealize()) return;
    if (this.state === "failed") {
      if (freshCut) this.establishFresh(borrow, accepted, change!, local?.descriptors);
      else if (this.pendingReleases.size !== 0) {
        try { this.releasePending(); }
        catch (cause) { this.failedRecovery(cause); }
      }
      return;
    }
    if (change === undefined && accepted.before.mapRevision === accepted.after.mapRevision && accepted.events === undefined) {
      if (this.matchesPredecessor(accepted.before)) this.lastPosition = accepted.after;
      return;
    }
    const predecessor = local === undefined || accepted.kind === "cut"
      ? this.matchesPredecessor(accepted.before)
      : this.lastPosition?.generation === accepted.before.generation
        && this.revision >= accepted.before.mapRevision && this.revision < accepted.after.mapRevision;
    if (local !== undefined && accepted.kind === "progress" && !predecessor) return;
    this.state = "replacing";
    const effects = new NativeEffects();
    const prior = this.lastRoot?.deref();
    let next: HsonNode | undefined;
    let before: BrowserRealizationPlan | undefined;
    let after: BrowserRealizationPlan | undefined;
    let correspondenceChanged = false;
    let attemptedRelease = false;
    let endPublication = () => {};
    let fresh: (() => readonly Node[]) | undefined;
    const assertCurrent = () => {
      borrow.read();
      if (this.state !== "replacing" || !this.options.canRealize() || !this.ownsRoot()) {
        throw new Error("Receiving realization lost current mount authority.");
      }
    };
    try {
      assertCurrent();
      if (prior === undefined || !predecessor || change?.before !== undefined && change.before.root !== prior) {
        throw new Error("Receiving realization has no qualified predecessor.");
      }
      next = this.ownedRoot(change?.after?.root ?? prior);
      if (change !== undefined && (local === undefined || prior !== next
        || change.reset || change.graph.length !== 0 || change.css.length !== 0)) {
        const overlay = () => local === undefined ? change.after!.overlay : this.currentDocument()!.document.overlay;
        before = layout(prior, this.target);
        after = layout(next, this.target);
        this.checkNative(before, this.native, true);
        const oldRoot = get_browser_plan_root(before), newRoot = get_browser_plan_root(after);
        const oldPaths = indexed_paths(prior), newPaths = indexed_paths(next);
        const replaceable = new Set(oldPaths.keys());
        this.checkIdentities(newPaths, overlay(), replaceable, change.before?.overlay);
        const alias = this.prepareNativeAliases(change, prior, oldRoot, newRoot, oldPaths, newPaths);
        const successor = remap(newRoot, alias);
        if (successor.kind !== "element" || successor.canonicalNode !== oldRoot.canonicalNode
          || successor.localName !== oldRoot.localName || successor.namespace !== oldRoot.namespace) {
          throw new Error("Receiving ordinary root is incompatible with the reserved native root.");
        }
        const aliased = { ...after, roots: [successor] };
        const oldOwners = new Map<HsonNode, BrowserRealizationElement>();
        let hasEditedLeaves = false;
        walk(oldRoot, plan => {
          if (plan.kind !== "element") return;
          oldOwners.set(plan.canonicalNode, plan);
          if (locally_editable_leaf(plan) && get_dom_for_node(plan.canonicalNode)?.hasChildNodes()) hasEditedLeaves = true;
        });
        const owns = () => this.ownsRoot() && get_node_for_dom(this.target) === oldRoot.canonicalNode;
        const pairs = this.affectedOwners(successor, oldOwners);
        let precise = !hasEditedLeaves && pairs.length === 1 ? pairs.map(({ before, after }) =>
          prepare_precise_browser_children(before, after, this.ownerPlacement(before.canonicalNode), this.runtime))[0] : undefined;
        const moved = this.explicitlyMoved(change, prior);
        if (moved.size !== 0) precise = undefined;
        const compound = pairs.length > 0 && precise === undefined
          ? prepare_compound_browser_children([{ before: oldRoot, after: successor, owns }], this.runtime,
            () => this.ownsRoot(), moved, undefined, undefined, true)
          : undefined;
        fresh = compound?.introducedNative;
        const placement = precise ?? compound;
        placement?.qualify();
        endPublication = begin_mutation_publication([oldRoot.canonicalNode]);
        bind_graph_runtime(newRoot.canonicalNode, this.runtime);
        placement?.apply(effects, assertCurrent);
        placement?.verify();
        this.writeAttrs(effects, newRoot, alias, oldOwners, newPaths, overlay, assertCurrent);
        const qualified = this.checkNative(aliased);
        assertCurrent();
        this.checkIdentities(newPaths, overlay(), replaceable, change.before?.overlay);
        correspondenceChanged = true;
        this.forget(prior);
        for (const { canonicalNode } of qualified.links) unlinkNode(canonicalNode);
        const currentSubjects = new Map([...alias].map(([subject, prior]) => [prior, subject] as const));
        for (const { domNode, canonicalNode } of qualified.links) link(currentSubjects.get(canonicalNode) ?? canonicalNode, domNode);
        this.native.clear();
        for (const native of qualified.native) this.native.add(native);
        this.setRootAttributeOwnership(newRoot, overlay());
        this.publish(next, accepted.after, newPaths, change);
      } else {
        this.lastPosition = accepted.after;
      }
      endPublication();
      endPublication = () => {};
      assertCurrent();
      correspondenceChanged = true;
      if (change?.reset || change?.graph.some(step => step.effect?.kind === "replace-root")) this.retireDocumentListeners();
      attemptedRelease = true;
      this.releasePending();
      const reconcileEvents = accepted.events !== undefined || accepted.kind === "cut"
        || change?.graph.some(step => step.effect !== undefined) === true;
      const checkCss = this.options.qualifyResources(assertCurrent, reconcileEvents, local?.descriptors,
        local === undefined ? undefined : change?.after?.css);
      assertCurrent();
      this.checkNative(after ?? layout(next, this.target), this.native, true);
      checkCss?.();
      assertCurrent();
      this.revision = accepted.after.mapRevision;
      this.state = "active";
      this.error = undefined;
    } catch (cause) {
      const canCompensate = !correspondenceChanged && this.options.canRealize();
      let compensated = canCompensate ? effects.compensate(cause) : cause;
      let verifiedPrior = false;
      if (before !== undefined && canCompensate && compensated === cause) {
        try { this.checkNative(before, this.native, true); verifiedPrior = true; } catch { /* Stale output is unverified. */ }
      }
      for (const native of fresh?.() ?? []) if (native.isConnected) this.native.add(native);
      if (after !== undefined) {
        walk(get_browser_plan_root(after), plan => {
          const native = plan.canonicalNode === undefined ? undefined : get_dom_for_node(plan.canonicalNode);
          if (native?.isConnected) this.native.add(native);
        });
      }
      if (prior !== undefined) this.forget(prior);
      if (next !== undefined && next !== prior) this.forget(next);
      this.lastRoot = undefined;
      this.state = "failed";
      if (!attemptedRelease && this.pendingReleases.size !== 0) {
        try { this.releasePending(); }
        catch (releaseFailure) {
          compensated = new AggregateError([compensated, releaseFailure], "Receiving realization and resource retirement failed.");
          verifiedPrior = false;
        }
      }
      const nativeFailure = new IncrementalNativeFailure(verifiedPrior, compensated, true, { attrs: effects.attributeWrites });
      this.error = new Error("Receiving native realization failed.", { cause: nativeFailure });
      this.options.failed(nativeFailure);
    } finally { endPublication(); }
  }

  private matchesPredecessor(before: ReceivingPosition): boolean {
    const position = this.lastPosition;
    return position !== undefined && position.generation === before.generation && position.mapRevision <= before.mapRevision;
  }

  private retireDocumentListeners(): void {
    for (const release of this.documentListeners) this.pendingReleases.add(release);
    if (this.listenerBinding !== undefined) {
      const attachment = this;
      const next: DocumentListenerBinding = {
        kind: "document", get realization() { return rootElement(attachment.requireCurrentRoot()); },
        registrationOwner: this,
        document: this.document, library: this.selected.document, runtime: this.runtime,
        listeners: this.documentListeners, assertActive: () => { this.requireCurrentRoot(); },
      };
      this.listenerBinding = next;
    }
  }

  private establishFresh(borrow: ReceivingConsequenceBorrow,
    accepted: ReceivingConsequence,
    change: ReceivingDocumentConsequence, descriptors?: LocalDocumentConsequence["descriptors"]): void {
    const version = change.after!;
    const overlay = () => this.options.local === true ? this.currentDocument()!.document.overlay : version.overlay;
    this.state = "replacing";
    let root: HsonNode | undefined;
    let cutPlan: BrowserRealizationPlan | undefined;
    let attemptedRelease = false;
    const effects = new NativeEffects();
    const assertCurrent = () => {
      borrow.read();
      if (this.state !== "replacing" || !this.options.canRealize() || !this.ownsRoot()) {
        throw new Error("Receiving fresh cut lost current native custody.");
      }
    };
    try {
      assertCurrent();
      root = this.ownedRoot(version.root);
      const plan = layout(root, this.target), html = get_browser_plan_root(plan);
      cutPlan = plan;
      const before = Array.from(this.target.childNodes);
      const owned = this.native;
      if (html.localName !== this.target.localName || html.namespace !== "html" || this.target.namespaceURI !== "http://www.w3.org/1999/xhtml"
        || get_node_for_dom(this.target) !== undefined || direct_children(this.target).some(node => !owned.has(node))
        || [...owned].some(node => node !== this.target && node.isConnected && !this.target.contains(node)
          || get_node_for_dom(node) !== undefined)) {
        throw new Error("Fresh cut cannot replace unqualified native material.");
      }
      this.assertFreshFootprint();
      const paths = indexed_paths(root);
      this.checkIdentities(paths, overlay(), new Set(), change.before?.overlay);
      bind_graph_runtime(html.canonicalNode, this.runtime);
      const children = materialize_browser_realization({ ...plan, roots: html.children }, this.runtime, this.document, "linked");
      const fresh = children.nodeType === 11 ? Array.from(children.childNodes) : [children];
      for (const node of fresh) owned.add(node);
      assertCurrent();
      const styleManager = this.runtime.cssManager;
      const styleHost = this.assertFreshFootprint();
      const hasLayout = (nodes: Node[]) => this.ownsRoot() && same_nodes(Array.from(this.target.childNodes), nodes);
      effects.write(() => hasLayout(before), () => hasLayout(fresh),
        () => this.target.replaceChildren(...fresh), () => this.target.replaceChildren(...before));
      assertCurrent();
      link(html.canonicalNode, this.target);
      const attrs = new Set(this.target.getAttributeNames());
      for (const { name } of html.attrs) attrs.delete(name);
      // Keep an existing concealment until native structure and companions qualify.
      attrs.delete("style");
      for (const name of attrs) write_native_attribute(effects, this.target, name, null, () => hasLayout(fresh));
      this.writeAttrs(effects, html, new Map(), new Map(), paths, overlay, assertCurrent, true);
      this.checkIdentities(paths, overlay(), new Set(), change.before?.overlay);
      this.publish(root, accepted.after, paths, { ...change, reset: true });
      this.retireDocumentListeners();
      attemptedRelease = true;
      this.releasePending();
      if (styleHost?.isConnected === false && styleManager instanceof CssRuntimeManager) styleManager.syncNow(true);
      const checkCss = this.options.qualifyResources(assertCurrent, true, descriptors,
        this.options.local === true ? version.css : undefined);
      assertCurrent();
      this.options.reveal();
      const expectedStyle = html.attrs.find(attr => attr.name === "style")?.value ?? null;
      write_native_attribute(effects, this.target, "style", expectedStyle, () => hasLayout(fresh));
      const qualification = this.checkNative(plan, undefined, true);
      checkCss?.();
      assertCurrent();
      owned.clear();
      for (const native of qualification.native) owned.add(native);
      this.setRootAttributeOwnership(html, overlay());
      this.revision = accepted.after.mapRevision;
      this.state = "active";
      this.error = undefined;
    } catch (cause) {
      if (root !== undefined) {
        if (cutPlan !== undefined) walk(get_browser_plan_root(cutPlan), plan => {
          const native = plan.canonicalNode === undefined ? undefined : get_dom_for_node(plan.canonicalNode);
          if (native?.isConnected) this.native.add(native);
        });
        this.forget(root);
      }
      this.lastRoot = undefined;
      this.state = "failed";
      if (!attemptedRelease && this.pendingReleases.size !== 0) {
        try { this.releasePending(); }
        catch (releaseFailure) {
          cause = new AggregateError([cause, releaseFailure], "Receiving fresh cut and resource retirement failed.");
        }
      }
      const failure = new IncrementalNativeFailure(false, cause, true, { attrs: effects.attributeWrites });
      this.error = new Error("Receiving fresh cut failed to realize.", { cause: failure });
      this.options.failed(failure);
    }
  }

  private assertFreshFootprint(): Node | undefined {
    const styleManager = this.runtime.cssManager;
    let styleHost: Node | undefined;
    const visit = (native: Node): void => {
      if (this.options.ownsCssCarrier(native)) return;
      if (styleManager instanceof CssRuntimeManager && styleManager.ownsStyleHost(native)) {
        styleHost = native;
        return;
      }
      if (!this.native.has(native) || get_node_for_dom(native) !== undefined) {
        throw new Error("Fresh cut overlaps independently owned native material.");
      }
      const target = native.nodeType === 1 ? browser_realization_content_target(native as Element) : native;
      for (const child of Array.from(target.childNodes)) visit(child);
    };
    for (const child of Array.from(this.target.childNodes)) visit(child);
    return styleHost;
  }

  private prepareNativeAliases(change: ReceivingDocumentConsequence, prior: HsonNode, before: BrowserRealizationElement,
    after: BrowserRealizationElement, oldPaths: ReadonlyMap<HsonNode, LiveMapDocumentPath>,
    newPaths: ReadonlyMap<HsonNode, LiveMapDocumentPath>): Map<HsonNode, HsonNode> {
    const result = new Map<HsonNode, HsonNode>();
    const priorPlans = new Map<HsonNode, BrowserRealizationElement>();
    walk(before, plan => { if (plan.kind === "element") priorPlans.set(plan.canonicalNode, plan); });
    walk(after, plan => {
      if (plan.canonicalNode === undefined) return;
      const path = newPaths.get(plan.canonicalNode);
      if (path === undefined) throw new Error("Successor native plan has an unknown occurrence.");
      const previous = map_receiving_subject(change, path, true);
      if (previous !== undefined) result.set(plan.canonicalNode, nodeAt(prior, previous));
    });
    // The reserved HTML Element can host a fresh cut without transferring its semantic lifetime.
    if (change.reset || change.graph.some(step => step.effect?.kind === "replace-root")) {
      result.set(after.canonicalNode, before.canonicalNode);
      // Re-admit exact SSR descendants while first synchronization is still
      // unpublished, including their browser-owned drafts. Later cuts borrow
      // matching static native material only. Both retire prior occurrences.
      const staticNative = new Map<HsonNode, HsonNode>();
      const previousAuthority = this.lastPosition?.authority;
      const currentAuthority = this.currentDocument()?.position.authority;
      const sameAdmission = this.options.initialAdoption() && change.before?.binding.identity === change.after?.binding.identity
        && previousAuthority?.logicalMapId === currentAuthority?.logicalMapId
        && previousAuthority?.incarnationId === currentAuthority?.incarnationId;
      if (this.matchCompatibleCut(before, after, staticNative, sameAdmission, true)) {
        for (const [next, old] of staticNative) result.set(next, old);
      }
      return result;
    }
    // A retired Text carrier can yield its native slot under a continuing
    // receiver. Qualify the unchanged neighboring slots and keep the semantic
    // retirement independent of this physical reuse.
    walk(after, plan => {
      if (plan.kind !== "element") return;
      const old = priorPlans.get(result.get(plan.canonicalNode) ?? plan.canonicalNode);
      if (old === undefined || old.children.length !== plan.children.length) return;
      const changed = plan.children.flatMap((child, index) => {
        const other = old.children[index]!;
        if (child.kind === other.kind && (child.canonicalNode === undefined
          ? other.canonicalNode === undefined
          : result.get(child.canonicalNode) === other.canonicalNode)) return [];
        return [{ from: other, to: child }];
      });
      const slot = changed.length === 1 ? changed[0] : undefined;
      if (slot?.from.kind !== "text" || slot.to.kind !== "text") return;
      const source = slot.from.canonicalNode, destination = slot.to.canonicalNode;
      if (source !== undefined && destination !== undefined && !result.has(destination)
        && map_receiving_subject(change, oldPaths.get(source)!) === undefined) {
        result.set(destination, source);
      }
    });
    return result;
  }

  private matchCompatibleCut(before: BrowserRealizationNode, after: BrowserRealizationNode,
    pairs: Map<HsonNode, HsonNode>, initialAdoption: boolean, root = false): boolean {
    if (before.kind !== after.kind) return false;
    const old = before.canonicalNode, next = after.canonicalNode;
    if ((old === undefined) !== (next === undefined)) return false;
    if (old !== undefined && next !== undefined) pairs.set(next, old);
    if (before.kind === "marker" && after.kind === "marker") return before.markerKind === after.markerKind && before.path === after.path;
    if (before.kind === "text" && after.kind === "text") return before.value === after.value;
    if ((before.kind !== "element" && before.kind !== "wrapper") || (after.kind !== "element" && after.kind !== "wrapper")) return false;
    if (before.localName !== after.localName || before.namespace !== after.namespace || before.childTarget !== after.childTarget
      || before.children.length !== after.children.length) return false;
    if (!root && ((!initialAdoption && (!staticCutElements.has(after.localName) || after.namespace !== "html"
      || after.attrs.some(({ name }) => name === "contenteditable" || name === "is")))
      || before.attrs.length !== after.attrs.length || before.attrs.some(({ name, value }) =>
        !after.attrs.some(attr => attr.name === name && attr.value === value)))) return false;
    return before.children.every((child, index) => this.matchCompatibleCut(child, after.children[index]!, pairs, initialAdoption));
  }

  private explicitlyMoved(change: ReceivingDocumentConsequence, prior: HsonNode): ReadonlySet<HsonNode> {
    const moved = new Set<HsonNode>();
    if (change.reset) return moved;
    for (const [index, step] of change.graph.entries()) {
      const effect = step.effect;
      if (effect?.kind !== "move") continue;
      let source: LiveMapDocumentPath | undefined = append_document_path(effect.parent, effect.from);
      for (let previous = index - 1; previous >= 0 && source !== undefined; previous--) {
        source = map_receiving_step_path(source, change.graph[previous]!, true);
      }
      if (source !== undefined) {
        const node = resolve_document_path(prior, "document", source);
        if (is_Node(node)) moved.add(node);
      }
    }
    return moved;
  }

  private affectedOwners(after: BrowserRealizationElement, old: ReadonlyMap<HsonNode, BrowserRealizationElement>) {
    const pairs: { before: BrowserRealizationElement; after: BrowserRealizationElement }[] = [];
    walk(after, next => {
      if (next.kind !== "element") return;
      const before = old.get(next.canonicalNode);
      if (before === undefined) return;
      if (before.children.length !== next.children.length || before.children.some((child, index) => {
        const other = next.children[index]!;
        return child.kind !== other.kind || child.canonicalNode !== other.canonicalNode
          || child.kind === "wrapper" || (child.kind === "text" && other.kind === "text" && child.value !== other.value);
      })) pairs.push({ before, after: next });
    });
    return pairs;
  }

  private ownerPlacement(subject: HsonNode): () => boolean {
    const native = get_dom_for_node(subject);
    const parent = native?.parentNode, previous = native?.previousSibling, anchor = native?.nextSibling, document = native?.ownerDocument;
    return () => native !== undefined && this.ownsRoot() && native.parentNode === parent
      && native.previousSibling === previous && native.nextSibling === anchor
      && native.ownerDocument === document && get_node_for_dom(native) === subject;
  }

  private writeAttrs(effects: NativeEffects, after: BrowserRealizationElement, alias: ReadonlyMap<HsonNode, HsonNode>,
    oldOwners: ReadonlyMap<HsonNode, BrowserRealizationElement>, paths: ReadonlyMap<HsonNode, LiveMapDocumentPath>,
    currentOverlay: () => LiveMapDocumentIdentityOverlay, assertCurrent: () => void, keepRootConcealed = false): void {
    const owners = this.qualifyAttributeOwners(after, alias);
    for (const { plan, native, subject, owns } of owners) {
      const previous = oldOwners.get(subject);
      const attrs = new Map(plan.attrs.map(({ name, value }) => [name, value]));
      for (const { name } of previous?.attrs ?? []) {
        if (!attrs.has(name)) write_native_attribute(effects, native as Element, name, null, owns);
        assertCurrent();
      }
      for (const [name, value] of attrs) {
        if (keepRootConcealed && native === this.target && name === "style") continue;
        write_native_attribute(effects, native as Element, name, value, owns);
        assertCurrent();
      }
      const quid = currentOverlay().quidAtPath(paths.get(plan.canonicalNode)!);
      write_native_attribute(effects, native as Element, "hson:quid", quid ?? null, owns);
      assertCurrent();
    }
  }

  private qualifyAttributeOwners(root: BrowserRealizationElement, alias: ReadonlyMap<HsonNode, HsonNode>) {
    const owners: { plan: BrowserRealizationElement; native: Element; subject: HsonNode; owns: () => boolean }[] = [];
    const realm = this.document.defaultView?.Node;
    const visit = (plan: BrowserRealizationNode, node: Node, document: Document, ownsParent: () => boolean): void => {
      if (!matches_native_kind(plan, node, document) || (realm !== undefined && !(node instanceof realm))) {
        throw new Error("Attribute preparation lost a qualified native placement.");
      }
      const subject = plan.canonicalNode === undefined ? undefined : alias.get(plan.canonicalNode) ?? plan.canonicalNode;
      if (get_node_for_dom(node) !== subject || (subject !== undefined && get_dom_for_node(subject) !== node)) {
        throw new Error("Attribute preparation lost exact native correspondence.");
      }
      const parent = node.parentNode, previous = node.previousSibling, next = node.nextSibling;
      const owns = () => ownsParent() && node.parentNode === parent && node.previousSibling === previous
        && node.nextSibling === next && node.ownerDocument === document && get_node_for_dom(node) === subject;
      if (plan.kind === "text" || plan.kind === "marker") return;
      const native = node as Element;
      if (plan.kind === "element") owners.push({ plan, native, subject: subject!, owns });
      if (locally_editable_leaf(plan)) return;
      const target = child_target(native, plan), children = direct_children(target);
      if (children.length !== plan.children.length) throw new Error("Attribute preparation found a changed native receiver.");
      for (const [index, child] of plan.children.entries()) {
        visit(child, children[index]!, target.ownerDocument, () => owns() && child_target(native, plan) === target);
      }
    };
    visit(root, this.target, this.document, () => this.ownsRoot());
    return owners;
  }

  captureRootCustody(): () => void {
    const subject = get_node_for_dom(this.target);
    const claim = subject !== undefined && this.ownsMappedSubject(subject) ? new WeakRef(subject) : undefined;
    return () => {
      const current = get_node_for_dom(this.target);
      if (!this.ownsRoot() || current !== undefined && current !== claim?.deref()) {
        throw new Error("Attached presentation lost its original native root custody.");
      }
    };
  }

  prepareWithdrawal(initialStyles: readonly Node[] = [], initialNative: readonly Node[] = []): () => void {
    const target = this.target;
    const styles = Array.from(target.querySelectorAll("style")).filter(style => this.options.ownsCssCarrier(style));
    const managed = [...new Set([...this.native, ...styles, ...initialStyles, ...initialNative])].filter(native => native !== target);
    const attributes = [...this.rootAttrs];
    const assertRoot = this.captureRootCustody();
    const claims = new WeakMap<Node, WeakRef<HsonNode>>();
    for (const native of managed) {
      const subject = get_node_for_dom(native);
      if (subject !== undefined && this.ownsMappedSubject(subject)) claims.set(native, new WeakRef(subject));
    }
    const owns = (native: Node): boolean => {
      const claim = get_node_for_dom(native);
      if (claim !== undefined && claims.get(native)?.deref() !== claim) return false;
      const childTarget = native.nodeType === 1 ? browser_realization_content_target(native as Element) : native;
      return Array.from(childTarget.childNodes).every(owns);
    };
    return () => {
      const failures: unknown[] = [];
      const attempt = (run: () => void) => { try { run(); } catch (cause) { failures.push(cause); } };
      for (const native of managed) {
        if (native.parentNode === null || managed.some(parent => parent !== native && parent.contains(native))) continue;
        attempt(() => {
          if (!owns(native)) throw new Error("Withdrawn material overlaps another native owner.");
          assertRoot();
          native.parentNode?.removeChild(native);
          if (native.parentNode !== null) throw new Error("Could not fully withdraw attached native material.");
        });
      }
      for (const name of attributes) attempt(() => {
        if (name === "style" && failures.length) return;
        assertRoot();
        target.removeAttribute(name);
        if (target.hasAttribute(name)) throw new Error("Could not remove a withdrawn native attribute.");
      });
      if (failures.length) throw new AggregateError(failures, "Document withdrawal cleanup is incomplete.");
    };
  }

  dispose(): void {
    this.disconnect?.();
    this.disconnect = undefined;
    this.stopNativeRegistration?.();
    this.stopNativeRegistration = undefined;
    this.state = "disposed";
    this.queueCssRetirement();
    for (const ref of this.tokens) {
      const subject = ref.deref();
      if (subject === undefined) continue;
      this.retire(subject);
    }
    this.tokens.clear();
    for (const release of this.documentListeners) this.pendingReleases.add(release);
    const root = this.lastRoot?.deref();
    if (root !== undefined) {
      for (const native of this.native) {
        const node = get_node_for_dom(native);
        const quid = node === undefined ? undefined : this.runtime.nodeToQuid.get(node);
        if (node === undefined || quid === undefined || native.nodeType !== 1) continue;
        const element = native as Element, owner = new WeakRef(node);
        this.pendingReleases.add(() => {
          const mapped = get_node_for_dom(element);
          if (mapped !== undefined && mapped !== owner.deref()) throw new Error("Receiving identity carrier has a new native owner.");
          if (element.getAttribute("hson:quid") === quid) element.removeAttribute("hson:quid");
          if (element.getAttribute("hson:quid") === quid) throw new Error("Receiving identity carrier release did not finish.");
        });
      }
      this.forget(root);
    }
    this.lastRoot = undefined;
    this.native.clear();
    this.releasePending();
    this.releaseDocument?.();
    this.releaseDocument = undefined;
  }
}
