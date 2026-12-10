import type { HsonNode } from "../../../core/types.js";
import { is_Node } from "../../../core/node-guards.js";
import { assert_livetree_node_active } from "../livetree-state.js";
import type { LifecycleResourceKind, LifecycleOwner } from "../managers/lifecycle-registry.js";

/**
 * Internal ownership environment for active LiveTree claims and resources.
 *
 * This object is not node identity. It is never serialized and never forms part
 * of a public QUID value.
 *
 */
export type LiveTreeRuntime = {
  readonly quidToNode: Map<string, HsonNode>;
  readonly nodeToQuid: WeakMap<HsonNode, string>;
  readonly pendingQuidClaims: Map<string, HsonNode>;
  /** Every QUID lineage admitted or minted during this runtime lifetime. */
  readonly issuedQuids: Set<string>;
  /** Runtime resources follow exact realized subjects, never canonical QUID equality. */
  readonly ownerDisposables: Map<LifecycleOwner, Set<() => void>>;
  readonly ownerDisposableKinds: Map<LifecycleOwner, Map<() => void, LifecycleResourceKind>>;
  readonly styleDocuments: Set<Document>;
  /** Claimed documents not yet visible to runtime managers. */
  readonly silentStyleDocuments: Set<Document>;
  readonly styleDocumentListeners: Set<(document: Document) => void>;
  readonly realizationListeners: Set<() => void>;
  cssManager: unknown;
  disposeCss: (() => void) | undefined;
  disposed: boolean;
};

function make_runtime(): LiveTreeRuntime {
  return {
    quidToNode: new Map(),
    nodeToQuid: new WeakMap(),
    pendingQuidClaims: new Map(),
    issuedQuids: new Set(),
    ownerDisposables: new Map(),
    ownerDisposableKinds: new Map(),
    styleDocuments: new Set(),
    silentStyleDocuments: new Set(),
    styleDocumentListeners: new Set(),
    realizationListeners: new Set(),
    cssManager: undefined,
    disposeCss: undefined,
    disposed: false,
  };
}

const DEFAULT_LIVETREE_RUNTIME = make_runtime();
const RUNTIME_FOR_NODE = new WeakMap<HsonNode, LiveTreeRuntime>();
const RUNTIME_FOR_TREE = new WeakMap<object, LiveTreeRuntime>();
/** A handle owns an occurrence reference; the semantic owner resolves the current node. */
export type AttachedTreeSubject = Readonly<{
  kind: "attached";
  resolve: () => HsonNode | undefined;
  root: () => HsonNode | undefined;
  quid: () => string;
  assertActive: () => void;
  retired: () => boolean;
  listeners: Set<() => void>;
}>;

type AttachedTreeOwner = (node: HsonNode) => AttachedTreeSubject;
const ATTACHED_OWNER_FOR_NODE = new WeakMap<HsonNode, AttachedTreeOwner>();
const ATTACHED_SUBJECT_FOR_TREE = new WeakMap<object, AttachedTreeSubject>();

export function route_attached_nodes(nodes: readonly HsonNode[], owner: AttachedTreeOwner | undefined): void {
  for (const node of nodes) {
    if (owner === undefined) ATTACHED_OWNER_FOR_NODE.delete(node);
    else ATTACHED_OWNER_FOR_NODE.set(node, owner);
  }
}

export function attached_subject_for_tree(tree: object): AttachedTreeSubject | undefined {
  return ATTACHED_SUBJECT_FOR_TREE.get(tree);
}

export function bind_attached_tree_subject(tree: object, node: HsonNode, source?: object): AttachedTreeSubject | undefined {
  const subject = (source === undefined ? undefined : attached_subject_for_tree(source))
    ?? ATTACHED_OWNER_FOR_NODE.get(node)?.(node);
  if (subject !== undefined) {
    const runtime = runtime_for_node(node);
    if (runtime === undefined) throw new Error("Attached subject has no active realization runtime.");
    RUNTIME_FOR_TREE.set(tree, runtime);
    ATTACHED_SUBJECT_FOR_TREE.set(tree, subject);
  }
  return subject;
}

const SUBJECT_FOR_TREE = new WeakMap<object, HsonNode>();
const HISTORIC_ROOT_FOR_TREE = new WeakMap<object, HsonNode>();
const REQUESTED_CONSTRUCTION_RUNTIME = new WeakMap<HsonNode, LiveTreeRuntime>();
const REQUESTED_LINKED_CONSTRUCTION = new WeakSet<HsonNode>();
const LINKED_PROJECTION_SUBJECTS = new WeakSet<HsonNode>();

/** Persist the no-mint projection policy of an authorized linked owner. @internal */
export function mark_linked_projection_subjects(root: HsonNode): void {
  for (const node of collect_runtime_graph(root)) LINKED_PROJECTION_SUBJECTS.add(node);
}

/** Projection policy only: this does not confer identity or root authority. @internal */
export function is_linked_projection_subject(node: HsonNode): boolean {
  return LINKED_PROJECTION_SUBJECTS.has(node);
}
const RUNTIME_FOR_DOCUMENT = new WeakMap<Document, LiveTreeRuntime>();

function collect_runtime_graph(root: HsonNode): readonly HsonNode[] {
  const nodes: HsonNode[] = [];
  const visited = new WeakSet<HsonNode>();
  const visit = (node: HsonNode): void => {
    if (visited.has(node)) return;
    visited.add(node);
    nodes.push(node);
    for (const child of node.$_content) {
      if (is_Node(child)) visit(child);
    }
  };
  visit(root);
  return nodes;
}

/** @internal */
export function default_livetree_runtime(): LiveTreeRuntime {
  return DEFAULT_LIVETREE_RUNTIME;
}

/** @internal */
export function create_livetree_runtime(): LiveTreeRuntime {
  return make_runtime();
}

/** Continuations in one physical browser Document share its QUID runtime. @internal */
export function continuation_runtime_for_document(document: Document): LiveTreeRuntime {
  return RUNTIME_FOR_DOCUMENT.get(document) ?? create_livetree_runtime();
}

/** @internal */
export function runtime_for_node(node: HsonNode): LiveTreeRuntime | undefined {
  return RUNTIME_FOR_NODE.get(node);
}

/** @internal */
export function runtime_for_tree(tree: object): LiveTreeRuntime {
  return RUNTIME_FOR_TREE.get(tree) ?? DEFAULT_LIVETREE_RUNTIME;
}

/** @internal */
export function bind_tree_runtime(tree: object, runtime: LiveTreeRuntime, subject: HsonNode): void {
  const current = RUNTIME_FOR_TREE.get(tree);
  if (current !== undefined && current !== runtime) {
    throw new Error("LiveTree handle cannot change runtime scope.");
  }
  RUNTIME_FOR_TREE.set(tree, runtime);
  SUBJECT_FOR_TREE.set(tree, subject);
}

/** Resolve the exact runtime realization subject pinned by a LiveTree alias. @internal */
export function subject_for_tree(tree: object): HsonNode {
  const subject = attached_subject_for_tree(tree)?.resolve() ?? SUBJECT_FOR_TREE.get(tree);
  if (subject === undefined) throw new Error("LiveTree handle has no runtime subject.");
  return subject;
}

/** Ordinary operations retain the lifecycle eligibility of LiveTree.node. @internal */
export function active_subject_for_tree(tree: object): HsonNode {
  const subject = subject_for_tree(tree);
  assert_livetree_node_active(subject, "access node");
  return subject;
}

/** Store the actual historic context; it cannot be inferred from parentage. @internal */
export function bind_tree_historic_root(tree: object, root: HsonNode): void {
  subject_for_tree(tree);
  const runtime = RUNTIME_FOR_TREE.get(tree);
  // Exact-object graph ownership includes structural and sparse linked roots;
  // QUID presence or an unregistered observation is not provenance.
  if (runtime === undefined || RUNTIME_FOR_NODE.get(root) !== runtime) {
    throw new Error("LiveTree historic root must be owned by the handle's runtime.");
  }
  HISTORIC_ROOT_FOR_TREE.set(tree, root);
}

/** Inherit pinned context from an authenticated active handle, including a retired root. @internal */
export function inherit_tree_historic_root(tree: object, source: object): void {
  inherit_trees_historic_root([tree], source);
}

/** Validate every authenticated handle before publishing batch context. @internal */
export function inherit_trees_historic_root(trees: readonly object[], source: object): void {
  const sourceSubject = active_subject_for_tree(source);
  const runtime = RUNTIME_FOR_TREE.get(source);
  for (const tree of trees) {
    const subject = active_subject_for_tree(tree);
    if (runtime === undefined || RUNTIME_FOR_TREE.get(tree) !== runtime
      || RUNTIME_FOR_NODE.get(subject) !== runtime || RUNTIME_FOR_NODE.get(sourceSubject) !== runtime) {
      throw new Error("LiveTree historic context inheritance requires active same-runtime handles.");
    }
  }
  // The source handle already authenticates this exact context. Its historic
  // root may have retired; do not re-admit or re-register that root.
  const root = historic_root_for_tree(source);
  for (const tree of trees) HISTORIC_ROOT_FOR_TREE.set(tree, root);
}

/** Historical correspondence/teardown access, without active-read eligibility. @internal */
export function historic_root_for_tree(tree: object): HsonNode {
  const root = attached_subject_for_tree(tree)?.root() ?? HISTORIC_ROOT_FOR_TREE.get(tree);
  if (root === undefined) throw new Error("LiveTree handle has no historic root.");
  return root;
}

/** Ordinary host-root reads retain the owning handle's lifecycle guard. @internal */
export function active_historic_root_for_tree(tree: object): HsonNode {
  assert_livetree_node_active(subject_for_tree(tree), "access host root");
  return historic_root_for_tree(tree);
}

/** Observe exact realization creation/release inside one active tree runtime. @internal */
export function observe_livetree_realizations_internal(
  tree: object,
  listener: () => void,
): () => void {
  const runtime = runtime_for_tree(tree);
  runtime.realizationListeners.add(listener);
  return () => { runtime.realizationListeners.delete(listener); };
}

/** Publish one completed realization boundary. @internal */
export function notify_livetree_realizations_internal(runtime: LiveTreeRuntime): void {
  for (const listener of [...runtime.realizationListeners]) {
    try { listener(); }
    catch (cause) { report_livetree_runtime_failure("LiveTree realization observer failed after publication.", cause); }
  }
}

/** Deliver runtime failures outside operations that have no caller to receive them. @internal */
export function report_livetree_runtime_failure(message: string, cause: unknown): void {
  let error: Error = new Error(message, { cause });
  try {
    const reporter = (globalThis as typeof globalThis & { reportError?: (error: unknown) => void }).reportError;
    if (typeof reporter === "function") { Reflect.apply(reporter, globalThis, [error]); return; }
  } catch (reportingFailure) {
    error = new AggregateError([error, reportingFailure], "LiveTree runtime error reporter failed.");
  }
  // Node and Workers without reportError use the existing runtime-manager
  // console reporting convention. If every reporting facility fails, host
  // survival takes precedence over guaranteed error delivery.
  try { console.error(error); }
  catch { /* All available nonfatal reporting attempts failed. */ }
}

/** Validate one complete graph before publishing any runtime correspondence. @internal */
export function assert_graph_runtime_available(root: HsonNode, runtime: LiveTreeRuntime): void {
  if (runtime.disposed) {
    throw new Error("LiveTree runtime scope has been disposed.");
  }
  for (const node of collect_runtime_graph(root)) {
    const current = RUNTIME_FOR_NODE.get(node);
    if (current !== undefined && current !== runtime) {
      throw new Error("LiveTree graph is already active in another runtime scope.");
    }
  }
}

/** Publish exact-object runtime routing for a completely validated graph. @internal */
export function bind_graph_runtime(root: HsonNode, runtime: LiveTreeRuntime): void {
  assert_graph_runtime_available(root, runtime);
  for (const node of collect_runtime_graph(root)) {
    RUNTIME_FOR_NODE.set(node, runtime);
  }
}

/** Release exact-object runtime routing during terminal destruction. @internal */
export function release_nodes_runtime(
  nodes: readonly HsonNode[],
  runtime: LiveTreeRuntime,
): void {
  for (const node of nodes) {
    if (RUNTIME_FOR_NODE.get(node) === runtime) RUNTIME_FOR_NODE.delete(node);
  }
}

/**
 * Claim one physical DOM Document for one LiveTree runtime.
 *
 * The weak owner index is operational state only. It is never serialized or
 * reflected into DOM markup. Re-registering the same runtime is idempotent;
 * another runtime is rejected before listeners or style hosts can mutate.
 * @internal
 */
export function register_runtime_document(runtime: LiveTreeRuntime, document: Document): void {
  if (runtime.disposed) {
    throw new Error("LiveTree runtime scope has been disposed.");
  }
  const current = RUNTIME_FOR_DOCUMENT.get(document);
  if (current === runtime) {
    if (runtime.silentStyleDocuments.has(document)) {
      activate_runtime_document(runtime, document);
    }
    return;
  }
  if (current !== undefined) {
    throw new Error("DOM Document is already owned by another LiveTree runtime scope.");
  }
  RUNTIME_FOR_DOCUMENT.set(document, runtime);
  runtime.styleDocuments.add(document);
  try {
    for (const listener of runtime.styleDocumentListeners) listener(document);
  } catch (cause) {
    runtime.styleDocuments.delete(document);
    if (RUNTIME_FOR_DOCUMENT.get(document) === runtime) {
      RUNTIME_FOR_DOCUMENT.delete(document);
    }
    throw cause;
  }
}

export type SilentRuntimeDocumentClaim = Readonly<{
  ownedByAttempt: boolean;
  activate: () => void;
}>;

/** Claim a document without exposing it to managers until continuation publication. @internal */
export function claim_runtime_document_silently(
  runtime: LiveTreeRuntime,
  document: Document,
): SilentRuntimeDocumentClaim {
  assert_runtime_document_available(runtime, document);
  const ownedByAttempt = RUNTIME_FOR_DOCUMENT.get(document) !== runtime;
  if (ownedByAttempt) {
    RUNTIME_FOR_DOCUMENT.set(document, runtime);
    runtime.silentStyleDocuments.add(document);
  }
  return Object.freeze({
    ownedByAttempt,
    activate(): void {
      if (runtime.silentStyleDocuments.has(document) && RUNTIME_FOR_DOCUMENT.get(document) === runtime) {
        activate_runtime_document(runtime, document);
      }
    },
  });
}

/** Publish a successful silent claim and isolate manager failures from continuation. @internal */
function activate_runtime_document(runtime: LiveTreeRuntime, document: Document): void {
  runtime.silentStyleDocuments.delete(document);
  runtime.styleDocuments.add(document);
  for (const listener of [...runtime.styleDocumentListeners]) {
    try {
      listener(document);
    } catch (cause) {
      report_runtime_activation_failure(cause);
    }
  }
}

function report_runtime_activation_failure(cause: unknown): void {
  const reporter = (globalThis as { reportError?: (error: unknown) => void }).reportError;
  if (typeof reporter === "function") reporter(cause);
  else console.error("LiveTree runtime manager activation failed after continuation success.", cause);
}

/** Validate a document claim without publishing it. @internal */
export function assert_runtime_document_available(
  runtime: LiveTreeRuntime,
  document: Document,
): void {
  if (runtime.disposed) {
    throw new Error("LiveTree runtime scope has been disposed.");
  }
  const current = RUNTIME_FOR_DOCUMENT.get(document);
  if (current !== undefined && current !== runtime) {
    throw new Error("DOM Document is already owned by another LiveTree runtime scope.");
  }
}

/** Release a document claim installed by an aborted internal operation. @internal */
export function release_runtime_document_claim(
  runtime: LiveTreeRuntime,
  document: Document,
): void {
  if (RUNTIME_FOR_DOCUMENT.get(document) !== runtime) return;
  RUNTIME_FOR_DOCUMENT.delete(document);
  runtime.styleDocuments.delete(document);
  runtime.silentStyleDocuments.delete(document);
}

/** Release an inactive internal runtime and its physical Document claims. @internal */
export function dispose_livetree_runtime(runtime: LiveTreeRuntime): void {
  if (runtime === DEFAULT_LIVETREE_RUNTIME) {
    throw new Error("The compatibility-default LiveTree runtime cannot be disposed.");
  }
  if (runtime.disposed) return;
  if (
    runtime.quidToNode.size !== 0
    || runtime.pendingQuidClaims.size !== 0
    || runtime.ownerDisposables.size !== 0
    || runtime.ownerDisposableKinds.size !== 0
  ) {
    throw new Error("Cannot dispose a LiveTree runtime while active claims or resources remain.");
  }

  runtime.disposeCss?.();
  runtime.disposeCss = undefined;
  runtime.cssManager = undefined;
  runtime.styleDocumentListeners.clear();
  runtime.realizationListeners.clear();
  for (const document of runtime.styleDocuments) {
    if (RUNTIME_FOR_DOCUMENT.get(document) === runtime) {
      RUNTIME_FOR_DOCUMENT.delete(document);
    }
  }
  runtime.styleDocuments.clear();
  runtime.silentStyleDocuments.clear();
  runtime.issuedQuids.clear();
  runtime.disposed = true;
}

/** Exact-object ownership diagnostic for internal tests. @internal */
export function runtime_owns_document(runtime: LiveTreeRuntime, document: Document): boolean {
  return RUNTIME_FOR_DOCUMENT.get(document) === runtime;
}

/** @internal */
export function requested_runtime_for_construction(node: HsonNode): LiveTreeRuntime | undefined {
  return REQUESTED_CONSTRUCTION_RUNTIME.get(node);
}

/** Whether an internal document projection requested authority-preserving construction. @internal */
export function linked_livetree_construction_requested(node: HsonNode): boolean {
  return REQUESTED_LINKED_CONSTRUCTION.has(node);
}

/** Synchronous construction seam used by internal factories and diagnostics. @internal */
export function with_livetree_construction_runtime<T>(
  node: HsonNode,
  runtime: LiveTreeRuntime,
  construct: () => T,
): T {
  const prior = REQUESTED_CONSTRUCTION_RUNTIME.get(node);
  REQUESTED_CONSTRUCTION_RUNTIME.set(node, runtime);
  try {
    return construct();
  } finally {
    if (prior === undefined) REQUESTED_CONSTRUCTION_RUNTIME.delete(node);
    else REQUESTED_CONSTRUCTION_RUNTIME.set(node, prior);
  }
}

/** Construct one LiveMap-linked handle without granting standalone mint authority. @internal */
export function with_linked_livetree_construction_runtime<T>(
  node: HsonNode,
  runtime: LiveTreeRuntime,
  construct: () => T,
): T {
  const wasLinked = REQUESTED_LINKED_CONSTRUCTION.has(node);
  REQUESTED_LINKED_CONSTRUCTION.add(node);
  try {
    return with_livetree_construction_runtime(node, runtime, construct);
  } finally {
    if (!wasLinked) REQUESTED_LINKED_CONSTRUCTION.delete(node);
  }
}
