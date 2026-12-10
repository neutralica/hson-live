import { DEFAULT_HOSTED_HTTP_REQUEST_MS } from "../livemap/livemap.hosted-limits.internal.js";
import { ReceivingDocumentAttachment } from "../livetree/runtime/receiving-document-attachment.js";
import { IncrementalNativeFailure } from "../../internal/browser-realization/native-effects.js";
import { collect_subtree_nodes } from "../livetree/utils/subtree-traversal.js";
import { get_dom_for_node, get_node_for_dom } from "../livetree/utils/node-map-helpers.js";
import { runtime_for_node, subject_for_tree } from "../livetree/runtime/livetree-runtime.js";
import { browser_realization_content_target } from "../../internal/browser-realization/browser-realization-dom.js";
import { lower_browser_attribute_value } from "../../internal/browser-realization/browser-realization-plan.js";
import { prepare_portable_native_handoff } from "./continuation.portable.js";
import { capture_startup_dom } from "./continuation.startup-dom.js";
import type { ReceivingDocumentHandoff, ReceivingDocumentHandoffOwner } from "../livemap/livemap.internal.js";
import type { InteractionActionDispatcher, InteractionFailure } from "../../types/interaction.types.js";
import type { HsonNode } from "../../core/types.js";
import { echo_receiving_document_handoff_internal, prepare_echo_replica_internal } from "../echo/echo.receiving-replica.js";
import { echo_document_authority_for } from "../echo/echo.document-authority.js";
import { create_echo_http_transport } from "../echo/echo.http.js";
import { release_echo_transport_owner_internal, suspend_echo_transport_internal } from "../echo/echo.transport-owner.internal.js";
import { observe_echo_terminal_internal } from "../echo/echo.terminal.internal.js";
import { observe_library_retirement_internal } from "../livemap/livemap.libraries.js";
import type { LocusSessionNow } from "../../types/locus.core.types.js";
import { client_projection_identity_internal } from "../locus/locus.authority-projection-snapshot.js";
import { internal_livemap_aggregate_authority } from "../livemap/livemap.internal.js";
import { is_staged_thenable } from "../livemap/livemap.staged.js";
import { activate_document_interactions_internal } from "../interactions/interactions.js";
import { runtime_for_tree } from "../livetree/runtime/livetree-runtime.js";
import { bind_document_css_tree } from "../livetree/managers/bound-document-css.js";
import { reflect_existing_document_in_runtime } from "../mirror/mirror.document.js";
import { adopt_exact_existing_document, type ExactDocumentAdoption } from "./continuation.adopt.js";
import {
  reserve_continuation_root,
  activate_continuation_root,
  resolve_continuation_document,
  validate_continuation_root,
  validate_interaction_shape,
  schedule_continuation_runtime_activation,
  continuation_document_library_name,
  capture_continuation_document_root,
} from "./continuation.common.js";
import { DocumentContinuationError } from "./continuation.error.js";
import type { HostedDocumentContinuation } from "./continuation.types.js";
import type { HostedContinuationOptions } from "./continue-hosted-document.lazy.js";

type HostedStartupPoint = "adopted" | "native" | "mirror" | "recovered" | "publish";
let startupFaultHook: ((point: HostedStartupPoint, echo: ReturnType<typeof prepare_echo_replica_internal>["echo"]) => void) | undefined;

/** @internal Deterministic startup fault seam; not a package export. */
export function set_hosted_startup_fault_hook_for_tests(hook: typeof startupFaultHook): void {
  startupFaultHook = hook;
}

export async function continue_hosted_document(options: HostedContinuationOptions): Promise<HostedDocumentContinuation> {
  return continue_hosted_document_internal(options);
}

/** @internal Lazy package-root composition point. */
export async function continue_hosted_document_internal(options: HostedContinuationOptions): Promise<HostedDocumentContinuation> {
  return prepare_hosted_document_internal(options).start();
}

/** The browser mount owns the transport from acquisition and Echo owns its connection. */
export function start_browser_hosted_document(
  view: Window, root: Element, state: Readonly<{ now: LocusSessionNow; document: string; credential: string; endpoint: string }>,
): Promise<HostedDocumentContinuation> {
  const transport = create_echo_http_transport({ endpoint: new URL(state.endpoint, view.location.origin).href });
  try {
    return prepare_hosted_document_internal({ ...state, root, transport, interactions: {} }, {
      view, suspend: () => suspend_echo_transport_internal(transport),
    }).start();
  } catch (cause) {
    release_echo_transport_owner_internal(transport);
    throw cause;
  }
}

type PreparedHostedDocument = Readonly<{
  start: () => Promise<HostedDocumentContinuation>;
  dispose: () => void;
}>;

/** Prepare a hosted replica and reserve its exact root without inspecting the DOM. @internal */
type HostedBrowser = Readonly<{ view: Window; suspend: () => void }>;

export function prepare_hosted_document_internal(options: HostedContinuationOptions, browser?: HostedBrowser): PreparedHostedDocument {
  if (typeof options !== "object" || options === null) {
    throw new TypeError("Hosted document continuation options must be an object.");
  }
  validate_continuation_root(options.root);
  validate_interaction_shape(options.interactions);
  const releaseRoot = reserve_continuation_root(options.root);
  let prepared: ReturnType<typeof prepare_echo_replica_internal> | undefined;
  try {
    prepared = prepare_echo_replica_internal(options);
    const replica = prepared;
    const echo = replica.echo;
    const documentName = options.document ?? ("document" in options.now ? options.now.document : undefined);
    const explicitDocument = documentName === undefined ? undefined : replica.map.doc.must(documentName);
    if (explicitDocument !== undefined && explicitDocument.mode !== "document") {
      throw new Error("Explicit continuation selection is not a document library.");
    }
    const resolved = resolve_continuation_document(replica.map, explicitDocument);
    const snapshot = replica.projection;
    const aggregate = internal_livemap_aggregate_authority(resolved.aggregate);
    const projection = aggregate.clientProjection();
    const selectedName = documentName ?? continuation_document_library_name(resolved.aggregate, resolved.selected);
    if (projection === undefined
      || client_projection_identity_internal(resolved.aggregate) !== snapshot.projectionDigest
      || projection.authority.logicalMapId !== snapshot.authority.logicalMapId
      || projection.authority.incarnationId !== snapshot.authority.incarnationId
      || projection.revision !== snapshot.revision
      || !snapshot.documentNames.includes(selectedName)) {
      throw new Error("Hosted continuation authority projection does not match its selected document.");
    }
    if (echo_document_authority_for(resolved.selected) === undefined) {
      throw new Error("Selected document is not governed by the supplied Echo replica.");
    }
    const handoffOwner = echo_receiving_document_handoff_internal(echo);
    const handoff = handoffOwner.prepare(selectedName);
    const revision = resolved.selected.rev;
    const canonicalRoot = browser === undefined ? capture_continuation_document_root(resolved.selected) : undefined;
    const root = options.root;
    const interactions = options.interactions;
    let state: "prepared" | "starting" | "started" | "failed" | "disposed" = "prepared";
    let startupFailure: Error | undefined;
    let rejectPending: ((cause: Error) => void) | undefined;
    const cancel = (cause: Error): void => {
      startupFailure ??= cause;
      rejectPending?.(startupFailure);
    };
    const assertStarting = (): void => { if (startupFailure !== undefined) throw startupFailure; };
    return Object.freeze({
      start(): Promise<HostedDocumentContinuation> {
        if (state !== "prepared") return Promise.reject(new Error(`Hosted continuation cannot start from ${state} state.`));
        state = "starting";
        const stopLoss = replica.onAttachmentLost((_reason, cause) => cancel(cause));
        return start_hosted_document({
          prepared: replica, resolved, revision, canonicalRoot, root, interactions, releaseRoot, handoffOwner, handoff,
          browser, cancel,
          assertStarting,
          async waitFor(operation) {
            assertStarting();
            try {
              await new Promise<void>((resolve, reject) => {
                rejectPending = reject;
                operation().then(resolve, reject);
              });
            } finally { rejectPending = undefined; }
            assertStarting();
          },
          settle(ready) {
            stopLoss();
            state = ready ? "started" : "failed";
          },
        });
      },
      dispose(): void {
        if (state === "disposed" || state === "failed") return;
        if (state === "starting") {
          cancel(new Error("Hosted continuation startup was cancelled."));
          return;
        }
        if (state !== "prepared") throw new Error(`Hosted continuation preparation cannot dispose from ${state} state.`);
        state = "disposed";
        releaseRoot();
        echo.dispose();
      },
    });
  } catch (cause) {
    releaseRoot();
    try { prepared?.echo.dispose(); } catch { /* Preserve preparation failure. */ }
    throw cause;
  }
}

type HostedStart = Readonly<{
  prepared: ReturnType<typeof prepare_echo_replica_internal>;
  resolved: ReturnType<typeof resolve_continuation_document>;
  revision: number;
  canonicalRoot: HsonNode | undefined;
  root: Element;
  interactions: HostedContinuationOptions["interactions"];
  releaseRoot: () => void;
  handoffOwner: ReceivingDocumentHandoffOwner;
  handoff: ReceivingDocumentHandoff;
  browser: HostedBrowser | undefined;
  cancel: (cause: Error) => void;
  assertStarting: () => void;
  waitFor: (operation: () => Promise<void>) => Promise<void>;
  settle: (ready: boolean) => void;
}>;

async function start_hosted_document(context: HostedStart): Promise<HostedDocumentContinuation> {
  const { prepared, resolved, revision, canonicalRoot, root, interactions, releaseRoot, handoffOwner, handoff,
    assertStarting, waitFor, browser } = context;
  const echo = prepared.echo;
  let adoption: ExactDocumentAdoption | undefined;
  let direct: ReceivingDocumentAttachment | undefined;
  let reflect: ReturnType<typeof reflect_existing_document_in_runtime> | undefined;
  let disposeInteractions: (() => void) | undefined;
  let disposeCssBinding: ((preserve?: boolean) => void) | undefined;
  let nativeHandoff: ReturnType<typeof prepare_portable_native_handoff> | undefined;
  let restoreDom: (() => void) | undefined;
  let stopActivation: (() => void) | undefined;
  let stopTerminal: (() => void) | undefined;
  let qualifyCss: ((assertCurrent: () => void) => () => void) | undefined;
  let verifyCss: ((assertCurrent: () => void) => void) | undefined;
  let ownsCssCarrier: ((node: Node) => boolean) | undefined;
  let qualifyEvents: ((assertCurrent: () => void) => void) | undefined;
  let stopRetirement: (() => void) | undefined;
  let published = false, closing = false, disposing = false, suspended = false, withdrawn = false;
  let cleanup: (() => void)[] | undefined, nativeFailure: IncrementalNativeFailure | undefined;
  let recoveringNative = false;
  let recoveryDeadline: ReturnType<typeof setTimeout> | undefined;
  let withdrawal: (() => void) | undefined;
  let releaseConcealment: (() => void) | undefined;
  const rootDocument = root.ownerDocument, rootParent = root.parentNode;
  let admittedTopLevel = Array.from(root.childNodes);
  const initialRootAttrs = new Set(root.getAttributeNames());
  const canRealize = (): boolean => !closing && !withdrawn
    && (direct === undefined ? !prepared.grantInvalidated() : !published || echo.session.status === "attached")
    && root.ownerDocument === rootDocument && root.parentNode === rootParent;
  const canDispatch = (): boolean => published && canRealize() && !prepared.grantInvalidated() && reflect?.status === "active"
    && echo.sync.status === "caught_up"
    && (direct?.hasQualifiedDispatch() ?? reflect.sourceRevision === resolved.selected.rev);
  const conceal = (): void => {
    const html = rootDocument.defaultView?.HTMLElement;
    if (html === undefined || !(root instanceof html)) return;
    const style = root.style;
    if (releaseConcealment === undefined) {
      const prior = style.getPropertyValue("display"), priority = style.getPropertyPriority("display");
      const hadStyle = root.hasAttribute("style");
      releaseConcealment = () => {
        if (style.getPropertyValue("display") !== "none" || style.getPropertyPriority("display") !== "important") return;
        if (prior) style.setProperty("display", prior, priority);
        else style.removeProperty("display");
        if (!hadStyle && root.getAttribute("style") === "") root.removeAttribute("style");
      };
    }
    style.setProperty("display", "none", "important");
    if (style.getPropertyValue("display") !== "none" || style.getPropertyPriority("display") !== "important") {
      throw new Error("Could not conceal hosted Document output.");
    }
  };
  const reveal = (): void => {
    releaseConcealment?.();
    releaseConcealment = undefined;
  };
  const recoverNative = async (): Promise<void> => {
    try {
      if (closing || withdrawn) return;
      if (echo.session.status !== "attached") throw new Error("The affected receiving Session is no longer attached.");
      const deadline = new Promise<never>((_resolve, reject) => {
        recoveryDeadline = setTimeout(() => reject(new Error("Hosted native recovery exceeded the HTTP request window.")),
          DEFAULT_HOSTED_HTTP_REQUEST_MS);
      });
      await Promise.race([prepared.completeFresh(), deadline]);
      if (closing || withdrawn) return;
      if (direct?.hasCurrentRealization() !== true) {
        throw direct?.failure ?? new Error("Authorized recovery did not realize the current Document.");
      }
      nativeFailure = undefined;
    } catch (cause) {
      if (closing || withdrawn) return;
      nativeFailure = new IncrementalNativeFailure(false,
        new AggregateError([nativeFailure, cause], "Hosted Document could not recover its native realization."),
        true, nativeFailure?.unresolvedNative);
      direct?.failedRecovery(nativeFailure);
      try { conceal(); } finally { closeBrowserMount(); }
    } finally {
      clearTimeout(recoveryDeadline);
      recoveryDeadline = undefined;
      recoveringNative = false;
    }
  };
  const onRealizationFailure = (failure?: IncrementalNativeFailure): void => {
    nativeFailure = failure;
    if (!published || closing || browser === undefined) return;
    if (direct !== undefined) {
      if (failure?.verifiedPrior !== true || prepared.grantInvalidated()) {
        try { conceal(); } catch (cause) {
          direct.failedRecovery(cause);
          closeBrowserMount();
          return;
        }
      }
      if (recoveringNative) return;
      recoveringNative = true;
      queueMicrotask(() => {
        try { if (!closing && direct?.status === "failed") conceal(); }
        finally { void recoverNative().catch(cause => globalThis.reportError?.(cause)); }
      });
      return;
    }
    if (disposeInteractions !== undefined) {
      // Keep this release reachable for a later withdrawal if native cleanup fails.
      const release = disposeInteractions;
      queueMicrotask(() => { try { release(); } catch { /* Disposal will retry pending releases. */ } });
    }
    if (failure?.verifiedPrior !== true || prepared.grantInvalidated()) conceal();
    else queueMicrotask(() => {
      if (!closing) {
        try { conceal(); } catch (cause) { globalThis.reportError?.(cause); }
      }
    });
  };
  const hide = (event: PageTransitionEvent): void => {
    if (closing) return;
    if (!published) context.cancel(new Error("Hosted Document navigation cancelled startup."));
    else if (!event.persisted) closeBrowserMount();
    else if (!suspended) {
      suspended = true;
      try { echo.disconnect(); } finally { browser?.suspend(); }
    }
  };
  const show = (event: PageTransitionEvent): void => {
    if (event.persisted && suspended && !closing) {
      suspended = false;
      echo.connect();
    }
  };
  const releaseBrowserObservers = (): void => {
    const failures: unknown[] = [];
    for (const release of [stopTerminal, stopRetirement,
      () => browser?.view.removeEventListener("pagehide", hide),
      () => browser?.view.removeEventListener("pageshow", show)]) {
      try { release?.(); } catch (cause) { failures.push(cause); }
    }
    if (failures.length) throw new AggregateError(failures, "Hosted lifecycle observer release did not finish.");
  };
  function closeBrowserMount(): void {
    if (closing) return;
    closing = true;
    clearTimeout(recoveryDeadline);
    withdrawn ||= prepared.grantInvalidated();
    // A lifecycle signal can arrive in a native reaction during Mirror's
    // current transaction. Fence Events now, then release at its boundary.
    queueMicrotask(() => {
      try { disposeMount(); }
      catch (cause) {
        try { globalThis.reportError?.(cause); }
        catch { /* Reporting is outside disposal. */ }
      }
    });
  }
  function prepareWithdrawal(): () => void {
    const runtime = reflect === undefined ? undefined : runtime_for_tree(reflect.tree);
    const managed = new Set<Node>([...admittedTopLevel, ...direct?.ownedNative().filter(node => node !== root) ?? []]);
    for (const child of direct === undefined ? Array.from(root.childNodes) : []) {
      const subject = get_node_for_dom(child);
      if (subject !== undefined && runtime_for_node(subject) === runtime) managed.add(child);
    }
    const attrs = new Set(direct?.ownedRootAttributes() ?? initialRootAttrs);
    if (!published) for (const name of initialRootAttrs) attrs.add(name);
    const rootSubject = reflect === undefined || direct !== undefined ? undefined : subject_for_tree(reflect.tree);
    if (rootSubject !== undefined) for (const subject of collect_subtree_nodes(rootSubject, "pre")) {
      const native = get_dom_for_node(subject);
      if (native !== undefined && native !== root && native.isConnected
        && get_node_for_dom(native) === subject && runtime_for_node(subject) === runtime) managed.add(native);
    }
    for (const [node, subject] of nativeFailure?.unresolvedNative?.nodes ?? []) {
      const owner = get_node_for_dom(node);
      if (owner === undefined || owner === subject) managed.add(node);
    }
    for (const node of nativeFailure?.unresolvedNative?.nativeOnly ?? []) {
      if (get_node_for_dom(node) === undefined) managed.add(node);
    }
    for (const [name, value] of Object.entries(rootSubject?.$_attrs ?? {})) {
      const lowered = lower_browser_attribute_value(name, value, "html");
      if (lowered !== undefined) attrs.add(lowered.name);
    }
    const preparedOwners = new WeakMap<Node, WeakRef<HsonNode>>();
    if (direct !== undefined) for (const native of managed) {
      const subject = get_node_for_dom(native);
      if (subject !== undefined && direct.ownsMappedSubject(subject)) preparedOwners.set(native, new WeakRef(subject));
    }
    const unresolvedAttrs = nativeFailure?.unresolvedNative?.attrs?.get(root);
    return () => {
      const failures: unknown[] = [];
      const attempt = (run: () => void): void => { try { run(); } catch (cause) { failures.push(cause); } };
      attempt(conceal);
      const connected = [...managed].filter(node => node.isConnected || node.parentNode === root);
      for (const native of connected) {
        if (connected.some(parent => parent !== native && parent.contains(native))) continue;
        attempt(() => {
          const owns = (candidate: Node): boolean => {
            const subject = get_node_for_dom(candidate);
            if (subject !== undefined && (direct === undefined ? runtime_for_node(subject) !== runtime
              : preparedOwners.get(candidate)?.deref() !== subject)) return false;
            if (direct === undefined) return true;
            const target = candidate.nodeType === 1 ? browser_realization_content_target(candidate as Element) : candidate;
            return Array.from(target.childNodes).every(owns);
          };
          if (!owns(native)) throw new Error("Withdrawn native material overlaps another realization.");
          if (native.parentNode === root || native.isConnected) native.parentNode?.removeChild(native);
        });
      }
      if ([...managed].some(native => native.isConnected || native.parentNode === root)) {
        failures.push(new Error("Managed native output remains connected after withdrawal."));
      }
      for (const [name, value] of unresolvedAttrs ?? []) {
        if (value !== null && root.getAttribute(name) === value) attrs.add(name);
      }
      for (const name of attrs) {
        // Keep concealment through the final call if any material remains.
        if (name === "style" && failures.length) continue;
        attempt(() => {
          root.removeAttribute(name);
          if (root.hasAttribute(name)) throw new Error("A withdrawn native attribute remains present.");
        });
      }
      if (failures.length === 0) attempt(() => releaseConcealment?.());
      if (failures.length) {
        attempt(conceal);
        throw new AggregateError(failures, "Hosted Document withdrawal was incomplete.");
      }
    };
  }
  function disposeMount(): void {
    if (disposing || cleanup?.length === 0) return;
    if (browser !== undefined && published && !closing && (reflect?.status === "replacing"
      || (reflect?.status === "active" && (direct === undefined
        ? reflect.sourceRevision !== resolved.selected.rev : !direct.hasCurrentRealization())))) {
      // Mirror still owns its in-flight graph reservation. Fence use and
      // conceal now, then release runtime ownership after the apply unwinds.
      closeBrowserMount();
      conceal();
      return;
    }
    disposing = true;
    closing = true;
    clearTimeout(recoveryDeadline);
    withdrawn ||= browser !== undefined && prepared.grantInvalidated();
    const failures: unknown[] = [];
    try {
      if (cleanup === undefined) {
        const canLeaveStatic = browser !== undefined && !withdrawn && reflect?.status === "active"
          && (direct?.hasCurrentRealization() ?? reflect.sourceRevision === resolved.selected.rev);
        cleanup = [];
        if (browser !== undefined && !withdrawn && !canLeaveStatic) cleanup.push(conceal);
        cleanup.push(releaseBrowserObservers, () => stopActivation?.(), () => disposeInteractions?.(),
          () => disposeCssBinding?.(canLeaveStatic));
        if (browser !== undefined && withdrawn) {
          // Capture exact ownership before dropping Mirror or adoption mappings.
          cleanup.push(() => { withdrawal ??= prepareWithdrawal(); withdrawal(); });
        }
        cleanup.push(() => reflect?.dispose());
        if (browser !== undefined) {
        if (direct === undefined) cleanup.push(() => adoption?.releaseNative(reflect?.tree));
        cleanup.push(echo.dispose);
      }
      }
      cleanup = cleanup.filter(run => {
        try { run(); return false; } catch (cause) { failures.push(cause); return true; }
      });
      if (cleanup.length === 0 || !withdrawn) releaseRoot();
    } finally { disposing = false; }
    if (failures.length) throw new AggregateError(failures, "Hosted continuation disposal failed.");
  }
  try {
    if (browser !== undefined) {
      browser.view.addEventListener("pagehide", hide);
      browser.view.addEventListener("pageshow", show);
      stopTerminal = observe_echo_terminal_internal(echo, () => {
        if (published) closeBrowserMount();
        else context.cancel(new Error("Hosted Session ended during startup."));
      });
    }
    assertStarting();
    restoreDom = capture_startup_dom(root);
    const assertHandoff = (): void => {
      assertStarting();
      handoffOwner.assert(handoff, handoff.libraryName);
    };
    const qualifyResources = (assertCurrent: () => void, reconcileEvents = true): (() => void) | undefined => {
      const checkCss = qualifyCss?.(assertCurrent);
      assertCurrent();
      if (reconcileEvents) qualifyEvents?.(assertCurrent);
      assertCurrent();
      if (direct !== undefined) checkCss?.();
      return checkCss;
    };
    try {
      assertHandoff();
      if (canonicalRoot === undefined) {
        direct = new ReceivingDocumentAttachment(internal_livemap_aggregate_authority(resolved.aggregate),
          handoff.libraryName, resolved.selected, root, { canRealize, canInvoke: canDispatch, canRead: () => !prepared.grantInvalidated(), initialAdoption: () => !published,
            ownsCssCarrier: node => ownsCssCarrier?.(node) === true,
            qualifyResources, failed: onRealizationFailure, reveal });
        adoption = direct.adopt(handoff, assertHandoff);
        reflect = direct;
      } else adoption = adopt_exact_existing_document(canonicalRoot, root, handoff.portableCss, { quads: handoff.quads });
      startupFaultHook?.("adopted", echo);
      assertHandoff();
      if (resolved.selected.rev !== revision) {
        throw new Error("Canonical document revision changed during exact DOM adoption.");
      }
    } catch (cause) {
      throw new DocumentContinuationError("adopt", cause);
    }
    try {
      if (direct === undefined) nativeHandoff = prepare_portable_native_handoff(adoption, {
        portableCss: handoff.portableCss, receivingCss: handoff.receivingCss, assertCurrent: assertHandoff,
      });
      nativeHandoff?.apply();
      startupFaultHook?.("native", echo);
      assertHandoff();
    } catch (cause) {
      throw new DocumentContinuationError("adopt", cause);
    }
    try {
      reflect ??= reflect_existing_document_in_runtime(
        resolved.selected,
        adoption.tree,
        runtime_for_tree(adoption.tree),
        { canRealize, failed: onRealizationFailure, ownTreeCallbacks: browser !== undefined, qualifyResources },
      );
      if (reflect.status !== "active" || reflect.sourceRevision !== revision) {
        throw new Error("Mirror did not establish exact correspondence at the captured revision.");
      }
    } catch (cause) {
      throw new DocumentContinuationError("mirror", cause);
    }
    // Consume adoption evidence synchronously before opening the current authorized
    // cut. The Mirror and CSS binding own subsequent changes.
    assertHandoff();
    if (browser !== undefined) stopRetirement = observe_library_retirement_internal(resolved.selected, () => {
      withdrawn = true;
      if (published) closeBrowserMount();
      else context.cancel(new Error("The hosted Document was withdrawn during startup."));
    });
    try {
      disposeCssBinding = bind_document_css_tree(reflect.tree, resolved.selected,
        adoption.managedStyles, true, () => reflect!.tree, () => (reflect!.status === "active" || direct?.status === "replacing") && canRealize(),
        browser === undefined ? undefined : (qualify, owns, verify) => {
          qualifyCss = qualify;
          ownsCssCarrier = owns;
          verifyCss = verify;
        });
    } catch (cause) {
      throw new DocumentContinuationError("adopt", cause);
    }
    assertHandoff();
    startupFaultHook?.("mirror", echo);
    assertHandoff();
    nativeHandoff?.finish();
    handoffOwner.release();
    try {
      await waitFor(prepared.attach);
      await waitFor(prepared.complete);
      if (echo.sync.status !== "caught_up") throw new Error("Echo sync did not reach caught-up state.");
      if (resolved.selected.rev !== prepared.map.rev) {
        throw new Error("Echo, aggregate, and selected document revisions are not current together.");
      }
    } catch (cause) {
      throw new DocumentContinuationError("recover", cause);
    }
    try {
      if (reflect.status !== "active" || !(direct?.hasCurrentRealization() ?? reflect.sourceRevision === resolved.selected.rev)) {
        throw reflect.failure ?? new Error("Mirror is not current after Echo synchronization.");
      }
    } catch (cause) {
      throw new DocumentContinuationError("mirror", cause);
    }
    startupFaultHook?.("recovered", echo);
    assertStarting();
    if (interactions !== undefined) {
      try {
        // Echo reconciles the composed LiveMap in place. Register on that same
        // receiver before deriving installations from the recovered descriptors.
        const registerActions = interactions.registerActions;
        if (registerActions !== undefined) {
          if (typeof registerActions !== "function") throw new TypeError("registerActions must be a function.");
          const configured = registerActions(resolved.aggregate.actions);
          if (is_staged_thenable(configured)) {
            void Promise.resolve(configured).catch(() => {});
            throw new TypeError("registerActions must be synchronous.");
          }
          assertStarting();
        }
        const dispatch: InteractionActionDispatcher = async (actionKey, payload) => {
          if (!canDispatch()) return;
          const outcome = await echo.action(actionKey, payload);
          if (outcome.type === "ack" && outcome.ok === true) return;
          const error = new Error(outcome.error.message, { cause: outcome.error });
          if (outcome.error.code !== undefined) {
            Object.defineProperty(error, "code", { value: outcome.error.code, enumerable: true });
          }
          throw error;
        };
        disposeInteractions = activate_document_interactions_internal({
          map: resolved.aggregate,
          tree: reflect.tree,
          document: handoff.libraryName,
          dispatch,
          ...(interactions.onFailure === undefined ? {} : { onFailure: interactions.onFailure }),
        }, () => {
          // A retained rollback tree does not authorize live interaction work.
          if (reflect!.status !== "active" && !(direct !== undefined && reflect!.status === "replacing")) {
            throw new Error("Document interaction binding is not active.");
          }
          return reflect!.tree;
        }, report_hosted_action_failure, canDispatch,
        browser === undefined ? undefined : qualify => { qualifyEvents = qualify; });
      } catch (cause) {
        throw new DocumentContinuationError("interactions", cause);
      }
    }
    const selected = echo.doc.must(handoff.libraryName);
    if (selected.mode !== "document" || selected.source !== "authority-projected") {
      throw new Error("Hosted continuation selected document is not authority-projected.");
    }
    const result: HostedDocumentContinuation = Object.freeze({
      echo,
      map: selected,
      get tree() { return reflect!.tree; },
      mirror: reflect,
      dispose: disposeMount,
    });
    startupFaultHook?.("publish", echo);
    stopActivation = schedule_continuation_runtime_activation(() => {
      if (published && !closing) adoption?.activateRuntimeManagers();
      if (direct !== undefined) adoption = undefined;
    }, "promise-resolution");
    activate_continuation_root(root);
    assertStarting();
    if (echo.session.status !== "attached" || echo.sync.status !== "caught_up") {
      throw new DocumentContinuationError("recover", new Error("Echo lost its current attachment before publication."));
    }
    if (direct !== undefined) verifyCss?.(() => {
      assertStarting();
      if (!canRealize() || direct?.hasQualifiedDispatch() !== true || echo.sync.status !== "caught_up") throw new Error("Receiving startup resources lost their current qualification.");
    });
    adoption.commit(() => reflect!.tree, browser === undefined);
    context.settle(true);
    published = true;
    if (direct !== undefined) admittedTopLevel = [];
    restoreDom = undefined;
    nativeHandoff = undefined;
    return result;
  } catch (cause) {
    const failures: unknown[] = [];
    context.settle(false);
    try { releaseBrowserObservers(); } catch (failure) { failures.push(failure); }
    stopActivation?.();
    try { disposeInteractions?.(); } catch (failure) { failures.push(failure); }
    try { disposeCssBinding?.(); } catch (failure) { failures.push(failure); }
    try { reflect?.dispose(); } catch (failure) { failures.push(failure); }
    try { adoption?.abort(reflect?.tree); } catch (failure) { failures.push(failure); }
    handoffOwner.release();
    try { nativeHandoff?.rollback(); } catch (failure) { failures.push(failure); }
    try { restoreDom?.(); } catch (failure) { failures.push(failure); }
    try { nativeHandoff?.finish(); } catch (failure) { failures.push(failure); }
    if (browser !== undefined && prepared.grantInvalidated()) {
      try { prepareWithdrawal()(); } catch (failure) { failures.push(failure); }
    }
    releaseRoot();
    try { echo.dispose(); } catch (failure) { failures.push(failure); }
    if (failures.length) throw new AggregateError([cause, ...failures], "Hosted continuation rollback failed.");
    throw cause;
  }
}

function report_hosted_action_failure(failure: InteractionFailure, duringExtraction: boolean): void {
  // Only identify the authorized Action and fixed failure text. Descriptors and
  // error objects can contain captured values, transport data and server details.
  const operation = `[HSON hosted Action] ${JSON.stringify(failure.descriptor.key)}`;
  if (duringExtraction) {
    console.warn(`${operation} [extraction] Event arguments could not be read or converted.`);
    return;
  }
  switch (failure.phase) {
    case "subject-resolution":
    case "listener-installation":
      console.warn(`${operation} [activation] The Event listener could not be installed on its subject.`);
      return;
    case "browser-capability-resolution":
    case "locus-capability-resolution":
      console.warn(`${operation} [resolution] The configured Action is unavailable.`);
      return;
    case "browser-invocation":
      console.warn(`${operation} [execution] The browser Action could not complete.`);
      return;
    case "locus-invocation":
      break;
  }
  const { cause } = failure;
  const code = cause instanceof Error && "code" in cause ? cause.code : undefined;
  switch (code) {
    case "LOCUS_UNKNOWN_ACTION":
    case "LOCUS_ACTION_UNAVAILABLE":
      console.warn(`${operation} [resolution] The host could not resolve this Action.`);
      break;
    case "LOCUS_ACTION_FORBIDDEN":
    case "LOCUS_ACTION_AUTHORIZATION_FAILED":
      console.warn(`${operation} [authorization] The host did not authorize this invocation.`);
      break;
    case "LOCUS_SCHEMA_INVALID_PAYLOAD":
    case "LOCUS_ACTION_INVALID":
      console.warn(`${operation} [admission] The host rejected the Action arguments.`);
      break;
    case "LOCUS_ACTION_FAILED":
      console.warn(`${operation} [execution] The host reported an Action failure.`);
      break;
    case "LOCUS_ACTION_OUTCOME_NORMALIZATION_FAILED":
      console.warn(`${operation} [execution] The host could not report the Action outcome. It may have executed.`);
      break;
    default:
      console.warn(cause instanceof Error && "delivery" in cause && cause.delivery === "not-submitted"
        ? `${operation} [transport] The Action request could not be submitted.`
        : `${operation} [transport] The Action outcome is unavailable. It may have executed.`);
  }
}
