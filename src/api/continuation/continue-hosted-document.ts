import { document_concealment } from "../../internal/browser-realization/document-concealment.js";
import { DEFAULT_HOSTED_HTTP_REQUEST_MS } from "../livemap/livemap.hosted-limits.internal.js";
import { ReceivingDocumentAttachment } from "../livetree/runtime/receiving-document-attachment.js";
import { IncrementalNativeFailure } from "../../internal/browser-realization/native-effects.js";
import { get_node_for_dom } from "../livetree/utils/node-map-helpers.js";
import { browser_realization_content_target } from "../../internal/browser-realization/browser-realization-dom.js";
import { capture_startup_dom, capture_static_presentation } from "./continuation.startup-dom.js";
import type { ReceivingDocumentHandoff, ReceivingDocumentHandoffOwner } from "../livemap/livemap.internal.js";
import type { InteractionActionDispatcher, InteractionFailure } from "../../types/interaction.types.js";
import type { HsonNode } from "../../core/types.js";
import { echo_receiving_document_handoff_internal, prepare_echo_replica_internal } from "../echo/echo.receiving-replica.js";
import { echo_document_authority_for } from "../echo/echo.document-authority.js";
import { create_echo_http_transport } from "../echo/echo.http.js";
import { release_echo_transport_owner_internal, suspend_echo_transport_internal } from "../echo/echo.transport-owner.internal.js";
import { observe_echo_terminal_internal } from "../echo/echo.terminal.internal.js";
import { document_realization_source, observe_library_retirement_internal } from "../livemap/livemap.libraries.js";
import type { LocusSessionNow } from "../../types/locus.core.types.js";
import { client_projection_identity_internal } from "../locus/locus.authority-projection-snapshot.js";
import { internal_livemap_aggregate_authority } from "../livemap/livemap.internal.js";
import { is_staged_thenable } from "../livemap/livemap.staged.js";
import { activate_document_interactions_internal, type DocumentEventRealization } from "../interactions/interactions.js";
import { bind_document_css_tree } from "../livetree/managers/bound-document-css.js";
import {
  reserve_continuation_root,
  activate_continuation_root,
  resolve_continuation_document,
  validate_continuation_root,
  validate_interaction_shape,
  schedule_continuation_runtime_activation,
  continuation_document_library_name,
} from "./continuation.common.js";
import { DocumentContinuationError } from "./continuation.error.js";
import type { HostedDocumentContinuation } from "./continuation.types.js";
import type { HostedContinuationOptions } from "./continue-hosted-document.lazy.js";

type HostedStartupPoint = "adopted" | "native" | "realization" | "recovered" | "publish";
let startupFaultHook: ((point: HostedStartupPoint, echo: ReturnType<typeof prepare_echo_replica_internal>["echo"]) => void) | undefined;

/** @internal Deterministic startup fault seam; not a package export. */
export function set_hosted_startup_fault_hook_for_tests(hook: typeof startupFaultHook): void {
  startupFaultHook = hook;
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
          prepared: replica, resolved, revision, root, interactions, releaseRoot, handoffOwner, handoff,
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
  const { prepared, resolved, revision, root, interactions, releaseRoot, handoffOwner, handoff,
    assertStarting, waitFor, browser } = context;
  const echo = prepared.echo;
  let adoption: ReturnType<ReceivingDocumentAttachment["adopt"]> | undefined;
  let direct: ReceivingDocumentAttachment | undefined;
  let disposeInteractions: (() => void) | undefined;
  let disposeCssBinding: ((preserve?: boolean) => void) | undefined;
  let restoreDom: (() => void) | undefined;
  let stopActivation: (() => void) | undefined;
  let stopTerminal: (() => void) | undefined;
  let qualifyCss: ((assertCurrent: () => void, accepted?: import("../../internal/css/portable-document-stylesheet.js").PortableDocumentStylesheet,
    changed?: boolean) => () => void) | undefined;
  let verifyCss: ((assertCurrent: () => void) => void) | undefined;
  let ownsCssCarrier: ((node: Node) => boolean) | undefined;
  let events: DocumentEventRealization | undefined;
  let stopRetirement: (() => void) | undefined;
  let published = false, closing = false, disposing = false, suspended = false, withdrawn = false;
  let cleanup: (() => void)[] | undefined, nativeFailure: IncrementalNativeFailure | undefined;
  let recoveringNative = false;
  let recoveryDeadline: ReturnType<typeof setTimeout> | undefined;
  let withdrawal: (() => void) | undefined;
  let verifyStatic: (() => boolean) | undefined;
  let originalCustody: (() => void) | undefined;
  const rootDocument = root.ownerDocument, rootParent = root.parentNode;
  let admittedTopLevel = Array.from(root.childNodes);
  const initialRootAttrs = new Set(root.getAttributeNames());
  const canRealize = (): boolean => !closing && !withdrawn
    && (!published || echo.session.status === "attached")
    && root.ownerDocument === rootDocument && root.parentNode === rootParent;
  const canDispatch = (): boolean => published && canRealize() && !prepared.grantInvalidated() && direct?.status === "active"
    && echo.sync.status === "caught_up"
    && direct.hasQualifiedDispatch();
  const { conceal, reveal } = document_concealment(root);
  const recoverNative = async (): Promise<void> => {
    try {
      if (closing || withdrawn) return;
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
    if (!published || closing || direct === undefined) return;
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
  const releaseBrowserObservers = (retirement = true): void => {
    const failures: unknown[] = [];
    for (const release of [stopTerminal, retirement ? stopRetirement : undefined,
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
    // Fence Events immediately and release after native placement unwinds.
    const release = (retry: boolean): void => {
      try { disposeMount(); }
      catch (cause) {
        if (withdrawn && retry) {
          // Retry the remaining releases under the same captured ownership.
          queueMicrotask(() => release(false));
          return;
        }
        try { globalThis.reportError?.(cause); }
        catch { /* Reporting is outside disposal. */ }
      }
    };
    queueMicrotask(() => release(true));
  }
  function prepareWithdrawal(): () => void {
    const styles = Array.from(root.querySelectorAll("style")).filter(style => ownsCssCarrier?.(style) === true);
    const managed = new Set<Node>([...admittedTopLevel, ...direct?.ownedNative().filter(node => node !== root) ?? [], ...styles]);
    const attrs = new Set(direct?.ownedRootAttributes() ?? initialRootAttrs);
    if (!published) for (const name of initialRootAttrs) attrs.add(name);
    for (const [node, subject] of nativeFailure?.unresolvedNative?.nodes ?? []) {
      const owner = get_node_for_dom(node);
      if (owner === undefined || owner === subject) managed.add(node);
    }
    for (const node of nativeFailure?.unresolvedNative?.nativeOnly ?? []) {
      if (get_node_for_dom(node) === undefined) managed.add(node);
    }
    const preparedOwners = new WeakMap<Node, WeakRef<HsonNode>>();
    if (direct !== undefined) for (const native of managed) {
      const subject = get_node_for_dom(native);
      if (subject !== undefined && direct.ownsMappedSubject(subject)) preparedOwners.set(native, new WeakRef(subject));
    }
    for (const [name, value] of nativeFailure?.unresolvedNative?.attrs?.get(root) ?? []) {
      if (value !== null && root.getAttribute(name) === value) attrs.add(name);
    }
    const assertRoot = direct?.captureRootCustody() ?? (() => {
      if (root.ownerDocument !== rootDocument || root.parentNode !== rootParent || get_node_for_dom(root) !== undefined) {
        throw new Error("Hosted withdrawal lost its native root custody.");
      }
    });
    let pendingAttrs: Map<string, string | null> | undefined;
    return () => {
      assertRoot();
      const failures: unknown[] = [];
      const attempt = (run: () => void): void => { try { run(); } catch (cause) { failures.push(cause); } };
      attempt(() => { assertRoot(); conceal(); });
      const expectedAttrs = pendingAttrs ??= new Map([...attrs].map(name => [name, root.getAttribute(name)]));
      const connected = [...managed].filter(node => node.isConnected || node.parentNode === root);
      for (const native of connected) {
        if (connected.some(parent => parent !== native && parent.contains(native))) continue;
        attempt(() => {
          const owns = (candidate: Node): boolean => {
            const subject = get_node_for_dom(candidate);
            if (subject !== undefined && preparedOwners.get(candidate)?.deref() !== subject) return false;
            const target = candidate.nodeType === 1 ? browser_realization_content_target(candidate as Element) : candidate;
            return Array.from(target.childNodes).every(owns);
          };
          if (native.ownerDocument !== rootDocument || !owns(native)) {
            throw new Error("Withdrawn native material overlaps another realization.");
          }
          assertRoot();
          if (native.parentNode === root || native.isConnected) native.parentNode?.removeChild(native);
        });
      }
      for (const native of managed) {
        if (!native.isConnected && native.parentNode !== root) managed.delete(native);
      }
      if (managed.size !== 0) failures.push(new Error("Managed native output remains connected after withdrawal."));
      for (const [name, expected] of expectedAttrs) {
        // Keep concealment through the final call if any material remains.
        if (name === "style" && failures.length) continue;
        if (expected === null || root.getAttribute(name) !== expected) {
          expectedAttrs.delete(name);
          continue;
        }
        attempt(() => {
          assertRoot();
          root.removeAttribute(name);
          if (root.getAttribute(name) === expected) throw new Error("A withdrawn native attribute remains present.");
        });
        if (root.getAttribute(name) !== expected) expectedAttrs.delete(name);
      }
      if (failures.length === 0) attempt(() => { assertRoot(); reveal(); });
      if (failures.length) {
        attempt(() => { assertRoot(); conceal(); });
        throw new AggregateError(failures, "Hosted Document withdrawal was incomplete.");
      }
    };
  }
  function disposeMount(): void {
    if (disposing || cleanup?.length === 0 && withdrawal === undefined) return;
    if (published && !closing && (direct?.status === "replacing"
      || (direct?.status === "active" && !direct.hasCurrentRealization()))) {
      // Reentrant disposal fences the in-flight apply before releasing ownership.
      closeBrowserMount();
      conceal();
      return;
    }
    disposing = true;
    closing = true;
    clearTimeout(recoveryDeadline);
    withdrawn ||= prepared.grantInvalidated();
    const failures: unknown[] = [];
    try {
      if (cleanup === undefined) {
        const assertRoot = direct?.captureRootCustody() ?? (() => {});
        originalCustody = assertRoot;
        withdrawal ??= prepareWithdrawal();
        let listenersReleased = false;
        let preserve: boolean | undefined;
        cleanup = [
          () => releaseBrowserObservers(false), () => stopActivation?.(),
          () => {
            disposeInteractions?.();
            direct?.releaseAttachmentListeners();
            listenersReleased = true;
          },
          () => {
            withdrawn ||= prepared.grantInvalidated();
            if (preserve === undefined) {
              preserve = false;
              if (!withdrawn && listenersReleased && direct?.hasQualifiedPresentation() === true) {
                try {
                  verifyCss?.(assertRoot);
                  verifyStatic = capture_static_presentation(root, assertRoot);
                  preserve = !prepared.grantInvalidated();
                }
                catch { /* Conceal unqualified material. */ }
              }
            }
            if (!preserve && !withdrawn) { assertRoot?.(); conceal(); }
            disposeCssBinding?.(preserve && !withdrawn);
          },
          () => direct?.dispose(),
        ];
        if (browser !== undefined) cleanup.push(echo.dispose);
      }
      cleanup = cleanup.filter(run => {
        try { run(); return false; } catch (cause) { failures.push(cause); return true; }
      });
      withdrawn ||= prepared.grantInvalidated();
      if (!withdrawn && cleanup.length === 0 && verifyStatic?.() === false) {
        originalCustody?.();
        conceal();
      }
      withdrawn ||= prepared.grantInvalidated();
      if (withdrawn) {
        try { withdrawal?.(); } catch (cause) { failures.push(cause); }
      }
      if (cleanup.length === 0 && failures.length === 0) {
        stopRetirement?.();
        withdrawal = undefined;
        verifyStatic = undefined;
        originalCustody = undefined;
        releaseRoot();
        direct?.finishOwnership();
      }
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
    try {
      assertHandoff();
      direct = new ReceivingDocumentAttachment(internal_livemap_aggregate_authority(resolved.aggregate),
        handoff.libraryName, resolved.selected, root, {
          canRealize, canInvoke: canDispatch, canRead: () => !prepared.grantInvalidated(),
          library: document_realization_source(resolved.selected).identity, allowWrites: browser === undefined, initialAdoption: () => !published,
          ownsCssCarrier: node => ownsCssCarrier?.(node) === true,
          observeEvents: (intent, release, change) => events?.observeIntent(intent, release, change),
          qualifyResources: (assertCurrent, accepted) => {
            const checkCss = qualifyCss?.(assertCurrent, accepted.css, accepted.reconcileCss);
            assertCurrent();
            if (accepted.reconcileEvents) events?.qualify(assertCurrent, accepted.events);
            assertCurrent();
            if (direct !== undefined) checkCss?.();
            return checkCss;
          },
          failed: onRealizationFailure, reveal,
        });
      adoption = direct.adopt(handoff, assertHandoff);
      startupFaultHook?.("adopted", echo);
      assertHandoff();
      if (resolved.selected.rev !== revision) {
        throw new Error("Canonical document revision changed during exact DOM adoption.");
      }
    } catch (cause) {
      throw new DocumentContinuationError("adopt", cause);
    }
    try {
      startupFaultHook?.("native", echo);
      assertHandoff();
    } catch (cause) {
      throw new DocumentContinuationError("adopt", cause);
    }
    if (direct.status !== "active" || direct.sourceRevision !== revision || !direct.hasQualifiedDispatch()) {
      throw new DocumentContinuationError("realization", new Error("SSR realization did not publish at the captured revision."));
    }
    assertHandoff();
    stopRetirement = observe_library_retirement_internal(resolved.selected, () => {
      withdrawn = true;
      if (published) closeBrowserMount();
      else context.cancel(new Error("The hosted Document was withdrawn during startup."));
    });
    try {
      disposeCssBinding = bind_document_css_tree(direct.tree, resolved.selected,
        adoption.managedStyles, true, () => direct!.tree, () => (direct?.status === "active" || direct?.status === "replacing") && canRealize(),
        (qualify, owns, verify) => {
          qualifyCss = qualify;
          ownsCssCarrier = owns;
          verifyCss = verify;
        });
    } catch (cause) {
      throw new DocumentContinuationError("adopt", cause);
    }
    assertHandoff();
    startupFaultHook?.("realization", echo);
    assertHandoff();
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
      if (!direct.hasCurrentRealization()) {
        throw direct.failure ?? new Error("Native realization is not current after Echo synchronization.");
      }
    } catch (cause) {
      throw new DocumentContinuationError("realization", cause);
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
          tree: direct.tree,
          document: handoff.libraryName,
          dispatch,
          ...(interactions.onFailure === undefined ? {} : { onFailure: interactions.onFailure }),
        }, () => {
          if (direct?.status !== "active" && direct?.status !== "replacing") {
            throw new Error("Document interaction binding is not active.");
          }
          return direct!.tree;
        }, report_hosted_action_failure, canDispatch,
        realization => { events = realization; });
      } catch (cause) {
        throw new DocumentContinuationError("interactions", cause);
      }
    }
    const result: HostedDocumentContinuation = Object.freeze({
      echo,
      tree: direct.ownTree(disposeMount),
    });
    startupFaultHook?.("publish", echo);
    stopActivation = schedule_continuation_runtime_activation(() => {
      if (published && !closing) adoption?.activateRuntimeManagers();
      adoption = undefined;
    }, "promise-resolution");
    activate_continuation_root(root);
    assertStarting();
    if (echo.session.status !== "attached" || echo.sync.status !== "caught_up") {
      throw new DocumentContinuationError("recover", new Error("Echo lost its current attachment before publication."));
    }
    const assertResources = () => {
      assertStarting();
      if (!canRealize() || direct?.hasQualifiedDispatch() !== true || echo.sync.status !== "caught_up") throw new Error("Receiving startup resources lost their current qualification.");
    };
    try { events?.qualify(assertResources); }
    catch (cause) { throw new DocumentContinuationError("interactions", cause); }
    verifyCss?.(assertResources);
    context.settle(true);
    published = true;
    admittedTopLevel = [];
    restoreDom = undefined;
    return result;
  } catch (cause) {
    const failures: unknown[] = [];
    context.settle(false);
    try { releaseBrowserObservers(); } catch (failure) { failures.push(failure); }
    stopActivation?.();
    try { disposeInteractions?.(); } catch (failure) { failures.push(failure); }
    try { disposeCssBinding?.(); } catch (failure) { failures.push(failure); }
    let retryNativeRelease = false;
    try { if (adoption === undefined) direct?.dispose(); else adoption.abort(); }
    catch (failure) { failures.push(failure); retryNativeRelease = true; }
    handoffOwner.release();
    try { restoreDom?.(); } catch (failure) { failures.push(failure); }
    if (retryNativeRelease) {
      try { direct?.dispose(); } catch (failure) { failures.push(failure); }
    }
    if (prepared.grantInvalidated()) {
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
