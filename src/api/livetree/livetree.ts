import { realization_owner_for_tree, type LiveTreeRealization } from "./runtime/document-realization-owner.js";
import { assert_mutation_publication_available } from "./lifecycle/mutation-publication.js";
import { placement_nodes } from "./lifecycle/mutation-qualification.js";
// livetree.ts

import {
  admit_livetree_quid_graph,
  admit_livetree_quid_graph_preserving_absence,
  ensure_quid,
  get_quid,
  register_supplied_livetree_quid,
} from "./quid/data-quid.js";
import { HsonNode, type ReadonlyHsonNode } from "../../core/types.js";
import { observe_exact_hson_graph } from "../../internal/exact-node-qualification.js";
import { ListenerBuilder } from "../../types/listen.types.js";
import type { LiveTreeActions } from "../../types/livetree-action.types.js";
import { get_el_for_node } from "./utils/node-map-helpers.js";
import { CssTreeHandle, StyleHandle } from "../../types/css.types.js";
import { get_form_value, set_node_text_content, set_form_value, overwrite_node_text_content, insert_node_text_leaf, LiveTextApi, add_node_text_content, get_node_text_content, make_text_api, make_form_api } from "./managers/text-form-values.js";
import { DataApi, make_data_api } from "./managers/data-manager.js";
import { empty_contents } from "./methods/empty.js";
import { build_listener, install_livetree_listener } from "./managers/listener-builder.js";
import { FindMany, make_find_all_for, make_find_for } from "./methods/find.js"; // CHANGED
import { StyleManager } from "./managers/style-manager.js";
import { HtmlCreateHelper } from "../../types/livetree.types.js"; // CHANGED
import { append_branch } from "./methods/appends.js";
import { FindWithById, NodeRef } from "../../types/livetree.types.js";
import { make_class_api, make_id_api } from "./managers/id-classlist.js";
import { ClassApi, IdApi, LiveTreeDom } from "../../types/dom.types.js";
import { make_dom_api } from "./managers/dom-api.js";
import { TreeEvents } from "../../types/events.types.js";
import { make_tree_events } from "./managers/make-events.js";
import { clone_branch_method } from "./methods/clone.js";
import { type ContentManager, LiveTreeContentManager } from "./managers/content-manager.js";
import { css_for_tree } from "./methods/livetree.css-quids.js";
import { AttrHandle, FlagHandle } from "../../types/attrs.types.js";
import { attr_handle, flag_handle } from "./managers/attr-handle.js";
import { make_svg_tree_create } from "./methods/create/create-svg.js";
import { make_html_tree_create } from "./methods/create/create-html.js";
import { make_svg_api, SvgApi } from "./managers/svg-api.js";
import { AppendableLiveBranch, LiveFormApi, LiveTreeApi } from "../../types/livetree-internals.types.js";
import { make_canvas_api } from "./managers/canvas/make-canvas-api.js";
import { CanvasApi } from "./managers/canvas/canvas.types.js";
import { create_async_livetree_internal, type AsyncLiveTree } from "./async-livetree.js";
import { LiveTreeBindApi, make_livetree_bind_api } from "./methods/livetree.bind.js";
import { assert_livetree_node_active, is_livetree_node_disposed } from "./livetree-state.js";
import { index_subtree_ownership } from "./lifecycle/graph-ownership.js";
import {
  detach_livetree,
  detach_livetree_contents,
  remove_livetree_terminal,
} from "./lifecycle/public-lifecycle.js";
import type { DetachedLiveContent, LiveTreeLifecycleResult } from "../../types/lifecycle.types.js";
import { guard_api_surface } from "./utils/guard-api-surface.js";
import { record_livetree_materialization } from "./debug/materialization-profile.js";
import {
  assert_document_structural_mutation_allowed,
  document_binding_for_node,
  LiveTreeLinkedIdentityRequiredError,
} from "./lifecycle/document-binding-state.js";
import {
  attached_subject_for_tree,
  bind_attached_tree_subject,
  bind_graph_runtime,
  bind_tree_runtime,
  bind_tree_historic_root,
  inherit_tree_historic_root,
  historic_root_for_tree,
  default_livetree_runtime,
  linked_livetree_construction_requested,
  mark_linked_projection_subjects,
  is_linked_projection_subject,
  requested_runtime_for_construction,
  runtime_for_node,
  runtime_for_tree,
  subject_for_tree,
  type AttachedTreeSubject,
  type LiveTreeRuntime,
  active_subject_for_tree,
} from "./runtime/livetree-runtime.js";
import { admit_public_livetree_branch } from "./livetree.node-admission.js";
import { livetree_actions_for, parse_livetree_authored_event, remember_livetree_action_root } from "./livetree.actions.js";

// Attach the browser subject type without pulling LiveTree's DOM declarations
// into portable LiveMap entrypoints.
declare module "../../types/local-behavior.types.js" {
  interface LocalBehaviorSubjectTypes {
    subject: LiveTree;
  }
}

// This capability is scoped to internal construction calls, never to a node's
// provenance. Public `new LiveTree(node)` captures a private QUID-free branch.
const EXACT_NODE_CONSTRUCTION = new WeakSet<HsonNode>();
const STAGED_NODE_CONSTRUCTION = new WeakSet<HsonNode>();

/** Factory-owned candidate: runtime routing without identity publication. @internal */
export function construct_staged_runtime_livetree(node: HsonNode): LiveTree {
  STAGED_NODE_CONSTRUCTION.add(node);
  try { return construct_exact_runtime_livetree(node); }
  finally { STAGED_NODE_CONSTRUCTION.delete(node); }
}

/** Construct an exact handle for an already local runtime graph. @internal */
export function construct_exact_runtime_livetree(node: HsonNode): LiveTree {
  EXACT_NODE_CONSTRUCTION.add(node);
  try {
    return new LiveTree(node);
  } finally {
    EXACT_NODE_CONSTRUCTION.delete(node);
  }
}

/**
 * Create a stable `NodeRef` for a given `HsonNode`.
 *
 * Behavior:
 * - Retains the exact node independently of whether canonical identity exists.
 * - Resolves standalone `q` locally and delegates linked acquisition through
 *   the active canonical document binding.
 * - Provides `resolveNode()` which currently returns the original
 *   `HsonNode` directly.
 * - Provides `resolveElement()` which returns the associated DOM
 *   `Element`, if any, via `element_for_node(node)`.
 *
 * This is the primary bridge between Hson nodes, their QUID identity,
 * and any DOM elements registered in `NODE_ELEMENT_MAP`.
 *
 * @param node - The Hson node to wrap in a reference.
 * @returns A `NodeRef` that exposes QUID, node, and DOM element lookup.
 * @see ensure_quid
 * @see get_el_for_node
 */
class LiveTreeNodeRef implements NodeRef {
  public constructor(
    private readonly referencedNode: HsonNode,
    private readonly runtime: LiveTreeRuntime,
    private readonly linked: boolean,
  ) {}

  public get q(): string {
    if (this.linked) {
      const binding = document_binding_for_node(this.referencedNode);
      if (binding !== undefined) {
        if (get_quid(this.referencedNode, this.runtime) === undefined) assert_mutation_publication_available(this.referencedNode);
        return binding.requireCanonicalIdentity();
      }
      throw new LiveTreeLinkedIdentityRequiredError("QUID access on a stale linked binding");
    }
    const existing = get_quid(this.referencedNode, this.runtime);
    if (existing !== undefined) return existing;
    assert_mutation_publication_available(this.referencedNode);
    return ensure_quid(this.referencedNode, undefined, this.runtime);
  }

  public resolveNode(): HsonNode {
    return this.referencedNode;
  }

  public resolveElement(): Element | undefined {
    return get_el_for_node(this.referencedNode) ?? undefined;
  }
}

class AttachedNodeRef implements NodeRef {
  public constructor(private readonly subject: AttachedTreeSubject) {}
  public get q(): string { return this.subject.quid(); }
  public resolveNode(): HsonNode | undefined { return this.subject.resolve(); }
  public resolveElement(): Element | undefined {
    const node = this.subject.resolve();
    return node === undefined ? undefined : get_el_for_node(node);
  }
}

function makeRef(node: HsonNode, tree: LiveTree): NodeRef {
  assert_livetree_node_active(node, "create a LiveTree handle");
  return new LiveTreeNodeRef(
    node,
    runtime_for_tree(tree),
    document_binding_for_node(node) !== undefined || linked_livetree_construction_requested(node) || is_linked_projection_subject(node),
  );
}

/**
 * Instrumented wrapper around a single `HsonNode`, providing a high-level API.
 *
 * Core surfaces:
 * - Traversal and selection (`find`, `findAll`).
 * - Structural editing (`append`, `empty`, `detachContents`, `detach`, `remove`).
 * - Attribute/flag, content/form, style/data/css, and event helpers.
 * - Typed element creation via `.create`.
 *
 * Instances maintain:
 * - nodeRef: A `NodeRef` that pins the exact current node and resolves QUID on demand.
 * - historic root: stored privately in the runtime handle registry.
 * - Lazily constructed managers for style (`StyleManager`) and dataset (`DataManager`).
 */
export class LiveTree implements LiveTreeApi<LiveTree> {
  /* the HsonNode being referenced */
  declare private nodeRef: NodeRef;
  /* inline style editor */
  declare private styleApiInternal?: StyleHandle<this, true>;
  /* dataset property manager */
  declare private dataApiInternal?: DataApi<this>;
  /* accessor api for a node's effective children (skips _VSNs) */
  declare private contentManager?: ContentManager;
  /* provides api for quid-scoped stylesheet editing */
  declare private cssApiInternal?: CssTreeHandle;
  /* tree-scoped event emitter (separate from DOM listeners) */
  declare private eventsInternal?: TreeEvents;
  /* convenience handle for the `id` _attr */
  declare private idApi?: IdApi<this>;
  /* convenience handle for the `class` _attr */
  declare private classApi?: ClassApi<this>;
  /* attribute (_attr) API handle */
  declare private _attrs?: AttrHandle<this>;
  /* "flag" (HTML boolean attributes) API handle */
  declare private _flags?: FlagHandle<this>;
  /* namespace for SvgLiveTree-specific operations */
  declare private svgApi?: SvgApi<this>;
  /* LiveTree DOM api */
  declare private domApiInternal?: LiveTreeDom;
  /* text content API */
  declare private textApiInternal?: LiveTextApi<this>;
  /* form-specific API for inputs, form-value, etc */
  declare private formApiInternal?: LiveFormApi<this>;
  /* canvas-specific namespace */
  declare private canvasApi?: CanvasApi<this>;
  /* liveMap binding handle */
  declare private bindApiInternal?: LiveTreeBindApi<this>;
  declare private asyncApiInternal?: AsyncLiveTree<this>;
  declare private findApiInternal?: FindWithById;
  declare private findAllApiInternal?: FindMany;
  /**
   * Internal helper to assign `nodeRef` from either a raw `HsonNode`
   * or another `LiveTree`.
   *
   * Behavior:
   * - When given a `LiveTree`, re-wraps its registered subject in a fresh `NodeRef`
   *   to ensure a stable QUID and consistent `resolve*` behavior.
   * - When given a `HsonNode`, wraps it directly via `makeRef`.
   *
   * This method centralizes creation of the `NodeRef` used by the
   * `node` getter and QUID-based DOM resolution.
   *
   * @param input - Either a `HsonNode` or another `LiveTree`.
   * @see makeRef
   */
  private setRef(input: HsonNode | LiveTree): void {
    this.invalidate_dom_api();
    if (input instanceof LiveTree) {
      this.nodeRef = makeRef(active_subject_for_tree(input), this);
      return;
    }
    this.nodeRef = makeRef(input, this);
  }
  /**
   * Internal helper to assign the `hostRoot` for this `LiveTree`.
   *
   * Behavior:
   * - When given a `LiveTree`, inherits its `hostRoot` so that branches
   *   grafted from an existing tree carry forward the same historic root.
   * - When given a `HsonNode`, treats that node as the root for this
   *   instance.
   *
   * Stores the context in the internal runtime handle registry.
   *
   * @param input - Either a `HsonNode` or another `LiveTree`.
   */
  private setRoot(input: HsonNode | LiveTree): void {
    this.invalidate_dom_api();
    if (input instanceof LiveTree) inherit_tree_historic_root(this, input);
    else bind_tree_historic_root(this, input);
  }
  /**
   * Construct a new `LiveTree` from either a raw `HsonNode` or another
   * `LiveTree`.
   *
   * Initialization steps:
   * - Exactly admit newly supplied raw input into private mutable ownership.
   * - Reuse a registered handle's pinned subject without cloning.
   * - Derive and store the admitted `hostRoot` via `setRoot`.
   * - Create a `NodeRef` and QUID association via `setRef(input)`.
   *
   * When constructed from another `LiveTree`, both the root and the
   * referenced node are inherited so the new instance views the same
   * subtree within the same root context.
   *
   * @param input - A `HsonNode` to wrap, or another `LiveTree` to clone
   *                references from.
   */
  constructor(input: HsonNode | LiveTree) {
    const inputIsHandle = input instanceof LiveTree;
    let inputNode = inputIsHandle ? subject_for_tree(input) : input;
    if (inputIsHandle || EXACT_NODE_CONSTRUCTION.has(inputNode)) {
      const attached = bind_attached_tree_subject(this, inputNode, inputIsHandle ? input : undefined);
      if (attached !== undefined) {
        this.nodeRef = new AttachedNodeRef(attached);
        record_livetree_materialization("liveTreeInstances");
        return;
      }
    }
    if (!inputIsHandle && !EXACT_NODE_CONSTRUCTION.has(inputNode)) {
      inputNode = admit_public_livetree_branch(inputNode, "LiveTree.constructor");
    }
    const runtime = inputIsHandle
      ? runtime_for_tree(input)
      : requested_runtime_for_construction(inputNode)
        ?? runtime_for_node(inputNode)
        ?? default_livetree_runtime();
    assert_livetree_node_active(inputNode, "create a LiveTree handle");
    if (!inputIsHandle) placement_nodes([inputNode], "create a LiveTree owner");
    const linkedConstruction = linked_livetree_construction_requested(inputNode) || is_linked_projection_subject(inputNode);
    if (STAGED_NODE_CONSTRUCTION.has(inputNode)) {
      bind_graph_runtime(inputNode, runtime);
    } else if (linkedConstruction) {
      admit_livetree_quid_graph_preserving_absence(inputNode, runtime);
      mark_linked_projection_subjects(inputNode);
    } else if (document_binding_for_node(inputNode) !== undefined) {
      register_supplied_livetree_quid(inputNode, runtime);
    } else {
      admit_livetree_quid_graph(inputNode, runtime);
    }
    bind_tree_runtime(this, runtime, inputNode);
    record_livetree_materialization("liveTreeInstances");
    this.setRoot(inputIsHandle ? input : inputNode);
    this.setRef(inputNode);
    const node = this.nodeRef.resolveNode();
    if (!node) throw new Error("LiveTree constructor: ref did not resolve");
    index_subtree_ownership(node);
    remember_livetree_action_root(this, node);
  }

  //  the underlying bound element can change during lifetime:
  private invalidate_dom_api(): void {
    delete this.domApiInternal;
    delete this.cssApiInternal;
  }

  /*  ---------- DOM adapter ---------- */
  /**
   * Resolve this tree's node to its associated DOM `Element`, if any.
   *
   * Uses the stored `NodeRef` to call `resolveElement()` and returns
   * the result. If the node has no mapped element, `undefined` is
   * returned instead of throwing.
   *
   * @returns The DOM `Element` corresponding to this tree's node, or
   *          `undefined` if not mounted.
   * @see NodeRef.resolveElement
   */
  private resolveDomElement(): Element | undefined {
    this.assertActive("access DOM");
    const firstRef = this.nodeRef;
    if (!firstRef) return undefined;
    return firstRef.resolveElement();
  }

  /***************************************
   * LiveTree API
   ***************************************/
  /***************************************
   * Core tree operations
   *
   * Public branch mutation and query surface.
   *
   * @see LiveTreeContent
   * @see LiveTreeQuery
   ***************************************/

  /** Append another branch into this branch's content. */
  public append(branch: AppendableLiveBranch<this>, index?: number): this {
    append_branch.call(this, branch, index);
    return this;
  }

  /** Remove all content from this branch. */
  public empty(): this {
    empty_contents.call(this);
    return this;
  }

  /** Find the first matching descendant or helper query. */
  public get find(): FindWithById {
    return this.findApiInternal ??= make_find_for(this);
  }

  /** Find all matching descendants or helper query results. */
  public get findAll(): FindMany {
    return this.findAllApiInternal ??= make_find_all_for(this);
  }


  /***************************************
   * DOM projection
   *
   * Access mounted DOM projection helpers.
   *
   * @see LiveTreeDomAccess
   ***************************************/

  /** DOM helper bound to this tree's mounted element. */
  public get dom(): LiveTreeDom {
    this.assertActive("access DOM");
    return this.domApiInternal ??= guard_api_surface(
      make_dom_api(this, () => this.resolveDomElement()),
      () => this.assertActive("access DOM"),
      this,
    );
  }


  /***************************************
   * Branch removal
   *
   * Structural removal operations against the backing Hson node graph.
   *
   * @see LiveTreeContent
   ***************************************/

  /** Identity-preserving removal of all ordered content. */
  public detachContents(): DetachedLiveContent {
    return detach_livetree_contents(this);
  }

  /** Identity-preserving removal of this branch from its current owner. */
  public detach(): LiveTreeLifecycleResult {
    return detach_livetree(this);
  }

  /** Terminally remove and dispose this complete branch. */
  public remove(): void {
    const node = this.nodeRef.resolveNode();
    if (!node) return;
    remove_livetree_terminal(node, runtime_for_tree(this));
  }


  /***************************************
   * Child creation
   *
   * Namespace-aware child factory.
   *
   * @see LiveTreeDomAccess
   ***************************************/

  /** Create HTML or SVG children according to the current namespace scope. */
  public get create(): HtmlCreateHelper {
    this.assertActive("create content");
    assert_document_structural_mutation_allowed(active_subject_for_tree(this), "create content");
    return (
      this.svg.inScope() ? make_svg_tree_create(this) : make_html_tree_create(this)
    ) as unknown as HtmlCreateHelper;
  }


  /***************************************
   * Identity and host-root context
   *
   * Stable branch identity and root ownership.
   *
   * @see LiveTreeIdentity
   ***************************************/

  /** Stable QUID for this branch. */
  public get quid(): string {
    this.assertActive("access QUID");
    return this.nodeRef.q;
  }

  /** The state of the native realization established by this handle. */
  public get realization(): LiveTreeRealization | undefined {
    return realization_owner_for_tree(this)?.observe();
  }

  /** Resolve the current root without renewing this handle's subject lifetime. */
  public currentRoot(): LiveTree | undefined {
    return realization_owner_for_tree(this)?.current();
  }

  /** Release the native realization established by this handle. */
  public disposeAttachment(): void {
    realization_owner_for_tree(this)?.dispose();
  }

  /** Whether terminal lifecycle disposal has reached this node. */
  public get isDisposed(): boolean {
    const attached = attached_subject_for_tree(this);
    if (attached !== undefined) return attached.retired();
    const node = this.nodeRef.resolveNode();
    return node ? is_livetree_node_disposed(node) : false;
  }

  /** Fresh detached, deeply frozen observation of this branch's historic root. */
  public hostRootNode(): ReadonlyHsonNode {
    this.assertActive("access host root");
    return observe_exact_hson_graph(historic_root_for_tree(this), "LiveTree.hostRootNode");
  }

  /** Content manager bound to this branch. */
  public get content(): ContentManager {
    this.assertActive("access content");
    return (this.contentManager ??= guard_api_surface(
      new LiveTreeContentManager(this),
      () => this.assertActive("access content"),
      this,
    ));
  }

  /** Adopt an actual same-runtime owned root; observations and copies cannot
   * establish historic-root provenance. */
  public adoptRoots(root: HsonNode): this {
    this.assertActive("adopt roots");
    const subject = active_subject_for_tree(this);
    if (attached_subject_for_tree(this) !== undefined) assert_document_structural_mutation_allowed(subject, "adopt roots");
    else assert_mutation_publication_available(subject);
    assert_livetree_node_active(root, "adopt disposed root");
    bind_tree_historic_root(this, root);
    return this;
  }

  /** Fresh detached, deeply frozen inspection; never grants runtime ownership. */
  public get node(): ReadonlyHsonNode {
    return observe_exact_hson_graph(active_subject_for_tree(this), "LiveTree.node");
  }

  private assertActive(operation: string): void {
    const attached = attached_subject_for_tree(this);
    if (attached !== undefined) attached.assertActive();
    else {
      const node = this.nodeRef.resolveNode();
      if (node) assert_livetree_node_active(node, operation);
    }
  }

  /***************************************
   * Style and CSS managers
   *
   * Inline style, scoped CSS, data, and event helper namespaces.
   *
   * @see LiveTreeStyling
   * @see LiveTreeData
   * @see LiveTreeEvents
   ***************************************/

  /** Inline style helper bound to this branch.
   * 
   * @see StyleManager
   * @see StyleSetter
   * @see StyleHandle
   */
  public get style(): StyleHandle<this, true> {
    this.assertActive("access style");
    if (!this.styleApiInternal) {
      const mgr = new StyleManager<this>(this);
      this.styleApiInternal = {
        ...mgr.setter,
        get: mgr.getter,
        getMany: mgr.getMany,
        var: mgr.var,
      };
      this.styleApiInternal = guard_api_surface(
        this.styleApiInternal,
        () => this.assertActive("access style"),
        this,
      );
    }
    return this.styleApiInternal;
  }

  /** QUID-scoped stylesheet helper for this branch. 
   * 
   * @see CssTreeHandle
   */
  public get css(): CssTreeHandle {
    this.assertActive("access CSS");
    if (!this.cssApiInternal) {
      const subject = active_subject_for_tree(this);
      if (is_linked_projection_subject(subject) && document_binding_for_node(subject) === undefined) {
        throw new LiveTreeLinkedIdentityRequiredError("CSS access on a stale linked binding");
      }
      this.cssApiInternal = guard_api_surface(
        css_for_tree(this),
        () => this.assertActive("access CSS"),
        this,
      );
    }
    return this.cssApiInternal;
  }

  /** Tree-local event registry/helper surface.
   * 
   * @see make_tree_events
   * @see TreeEvents
   */
  public get events(): TreeEvents {
    this.assertActive("access events");
    if (!this.eventsInternal) {
      this.eventsInternal = guard_api_surface(
        make_tree_events(attached_subject_for_tree(this) ?? active_subject_for_tree(this), runtime_for_tree(this)),
        () => this.assertActive("access events"),
        this,
      );
    }
    return this.eventsInternal;
  }

  /** Executable definitions shared by handles in this owned graph. */
  public get actions(): LiveTreeActions {
    return livetree_actions_for(this);
  }

  /** Fluent event-listener builder bound to this branch.
   * 
   * @see ListenerBuilder
   */
  public get listen(): ListenerBuilder {
    this.assertActive("listen");
    const callbacks = document_binding_for_node(active_subject_for_tree(this))?.nativeCallbacks;
    return guard_api_surface(
      build_listener(this, callbacks?.releases, source => {
        const { listener, bind } = parse_livetree_authored_event(source);
        const { actionOwner, handler } = bind(this);
        return install_livetree_listener(this, listener, handler, {
          actionOwner, owningListeners: callbacks?.releases, canInvoke: callbacks?.canInvoke,
        });
      }, callbacks?.canInvoke),
      () => this.assertActive("listen"),
      this,
    );
  }


  public get bind(): LiveTreeBindApi<this> {
    this.assertActive("bind");
    return this.bindApiInternal ??= guard_api_surface(
      make_livetree_bind_api(this),
      () => this.assertActive("bind"),
      this,
    );
  }

  /** Enter explicit Promise-settled exact document authoring. */
  public get async(): AsyncLiveTree<this> {
    this.assertActive("access async document authoring");
    return this.asyncApiInternal ??= create_async_livetree_internal(this);
  }
  
  /***************************************
   * Attribute helpers
   * 
   * getters/setters for attributes and "flags" AKA boolean attributes, plus convenience wrapeprs for e.g. id, class, text
  *
   * all helpers are bound to the current LiveTree node
   *
   * @see LiveTreeAttrs
   ***************************************/

  /** Canonical ordinary attributes.
   * 
   * @see AttrHandle
   */
  public get attrs(): AttrHandle<this> {
    this.assertActive("access attributes");
    // Every attrs operation reaches the guarded `node`/`quid` accessors. Keeping
    // the frozen handle intact also preserves the public frozen `must` façade.
    return (this._attrs ??= attr_handle(this));
  }

  /** "Flags" (HTML boolean attributes) - has/get/clear 
   * 
   * @see FlagHandle
  */
  public get flags(): FlagHandle<this> {
    this.assertActive("access flags");
    return (this._flags ??= guard_api_surface(flag_handle(this), () => this.assertActive("access flags"), this));
  }


  /***************************************
   * Dataset, id, classlist
   *
   * Get/set wrappers for common attribute calls 
   *
   * @see LiveTreeAttrs
   * @see LiveTreeData
   ***************************************/

  /** Dataset - (get/set/drop/setMany)
   * 
   * @see DataApi
   */
  public get data(): DataApi<this> {
    this.assertActive("access data");
    return this.dataApiInternal ??= guard_api_surface(make_data_api(this), () => this.assertActive("access data"), this);
  }

  /** ID - (get/set/clear)
   * 
   * @see IdApi
   */
  public get id(): IdApi<this> {
    this.assertActive("access id");
    return this.idApi ??= guard_api_surface(make_id_api(this), () => this.assertActive("access id"), this);
  }

  /** Classlist - (get/has/add/set/remove/toggle/clear)
   * 
   * @see ClassApi
  */
  public get classlist(): ClassApi<this> {
    this.assertActive("access class list");
    return this.classApi ??= guard_api_surface(make_class_api(this), () => this.assertActive("access class list"), this);
  }



  /***************************************
   * Textcontent, Form, Value, Inputs
   * 
   * get/set and handles for text nodes and common input methods
  *
   * all helpers are bound to the current LiveTree node
   *
   * @see LiveTreeText
   * @see LiveTreeForm
   ***************************************/

  /** 
   * Text-content
   * (set/get/add/overwrite/insert)
   * 
   * @see LiveTextApi
   */
  public get text(): LiveTextApi<this> {
    this.assertActive("access text");
    return this.textApiInternal ??= guard_api_surface(make_text_api(this), () => this.assertActive("access text"), this);
  }


  /** 
   * Form  
   * (set/get for value, checked, selected)
   * 
   * @see LiveFormApi
   */
  public get form(): LiveFormApi<this> {
    this.assertActive("access form");
    return this.formApiInternal ??= guard_api_surface(make_form_api(this), () => this.assertActive("access form"), this);
  }


  /***************************************
   * SVG
   * (inScope/preserveAspectRatio/viewBox/d/fill/stroke/strokeWidth/vectorEffect/bbox/must.bbox)
   * 
   * @see SvgApi
   ***************************************/
  public get svg(): SvgApi<this> {
    this.assertActive("access SVG");
    if (!this.svgApi) {
      this.svgApi = guard_api_surface(
        Object.freeze(make_svg_api(this)),
        () => this.assertActive("access SVG"),
        this,
      );
    }
    return this.svgApi;
  }


  /***************************************
   * Canvas methods
   * 
   * get/set convenience methods for common canvas properties and attributes
   * 
   * all helpers are bound to the current LiveTree node
   *
   * @see make_canvas_api
   * @see CanvasApi
   ***************************************/
  public get canvas(): CanvasApi<this> {
    this.assertActive("access canvas");
    return this.canvasApi ??= guard_api_surface(
      Object.freeze(make_canvas_api(this)),
      () => this.assertActive("access canvas"),
      this,
    );
  }

  /***************************************
 * Branch cloning
 *
 * Deep branch duplication with fresh identity.
 *
 * @see clone_branch_method
 ***************************************/

  /** Clone this branch as a new unattached LiveTree branch. */
  /** Clone this branch as a new unattached branch of the same LiveTree subtype. */
  public cloneBranch(): this {
    this.assertActive("clone branch");
    return clone_branch_method.call(this) as this;
  }


}
