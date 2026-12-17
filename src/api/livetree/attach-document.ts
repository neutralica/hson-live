import type { PortableDocumentHandoff } from "../livemap/livemap.internal.js";
import { document_concealment } from "../../internal/browser-realization/document-concealment.js";
import { is_Node } from "../../core/node-guards.js";
import type { LiveMapDocumentBindingSource } from "../../types/livemap.types.js";
import type { EchoLocalDocumentLibrary, EchoProjectedDocumentLibrary, LocusDocumentLibrary } from "../../types/governor.types.js";
import type { InteractionActionDispatcher, InteractionFailure } from "../../types/interaction.types.js";
import { selected_governed_document } from "../../internal/governed-document.js";
import { plan_browser_realization } from "../../internal/browser-realization/browser-realization-plan.js";
import { browser_realization_content_target, materialize_browser_realization } from "../../internal/browser-realization/browser-realization-dom.js";
import { captured_document_presentation } from "../../internal/document-cut.js";
import { document_realization_source, observe_library_retirement_internal } from "../livemap/livemap.libraries.js";
import { activate_document_interactions_internal, type DocumentEventRealization } from "../interactions/interactions.js";
import {
  activate_continuation_root, reserve_continuation_root, schedule_continuation_runtime_activation,
  validate_continuation_root, validate_interaction_shape,
} from "../continuation/continuation.common.js";
import { capture_startup_dom, capture_static_presentation } from "../continuation/continuation.startup-dom.js";
import { echo_document_authority_for } from "../echo/echo.document-authority-registry.js";
import type { LiveTree } from "./livetree.js";
import { bind_document_css_tree } from "./managers/bound-document-css.js";
import { construct_exact_runtime_livetree } from "./livetree.js";
import { attached_document_edits } from "./lifecycle/document-bound-edits.js";
import type { PortableDocumentStylesheet } from "../../internal/css/portable-document-stylesheet.js";
import { continuation_runtime_for_document } from "./runtime/livetree-runtime.js";
import { ReceivingDocumentAttachment } from "./runtime/receiving-document-attachment.js";
import { get_node_for_dom } from "./utils/node-map-helpers.js";

type DocumentSelection = LiveMapDocumentBindingSource | Omit<LocusDocumentLibrary, "at">
  | Omit<EchoProjectedDocumentLibrary, "at"> | Omit<EchoLocalDocumentLibrary, "at">;

type DocumentInteractions = Readonly<{
  dispatch?: InteractionActionDispatcher;
  onFailure?: (failure: InteractionFailure) => void;
  eventInformation?: boolean;
}>;

export type LiveTreeAttachOptions = Readonly<{
  interactions?: DocumentInteractions;
}> & (
  | Readonly<{ mount?: Element; adopt?: never }>
  | Readonly<{ mount?: never; adopt: Element }>
);

/** Realize an established Document with its existing semantic authority. */
export function attach_document(page: DocumentSelection, options: LiveTreeAttachOptions = {}): LiveTree {
  return attach_selected_document(page, options);
}

/** Adopt one owner-issued portable SSR cut before observation starts. @internal */
export function attach_portable_document(page: LiveMapDocumentBindingSource, adopt: Element, handoff: PortableDocumentHandoff): LiveTree {
  return attach_selected_document(page, { adopt }, handoff);
}

function attach_selected_document(page: DocumentSelection, options: LiveTreeAttachOptions, handoff?: PortableDocumentHandoff): LiveTree {
  if (typeof page !== "object" || page === null) throw new TypeError("Select an established LiveMap Document Library.");
  if (typeof options !== "object" || options === null) throw new TypeError("Attachment options must be an object.");
  const { mount, adopt, interactions } = options;
  if (mount !== undefined && adopt !== undefined) throw new TypeError("Choose a mount container or an exact SSR root.");
  if (mount !== undefined) validate_continuation_root(mount);
  if (adopt !== undefined) validate_continuation_root(adopt);
  validate_interaction_shape(interactions);
  const selected = selected_governed_document(page) ?? page as LiveMapDocumentBindingSource;
  const { aggregate, identity, name, map } = document_realization_source(selected);
  const receiving = aggregate.currentReceivingDocument(name);
  const projected = receiving?.document.binding.identity === identity;
  const installed = projected ? receiving : aggregate.currentLocalDocument(identity);
  if (installed === undefined) throw new Error("The selected Document has no current realization authority.");
  if (handoff !== undefined) {
    aggregate.assertPortableDocumentHandoff(handoff);
    if (handoff.library !== identity) throw new Error("Portable SSR handoff selects another Document.");
  }
  const assertCurrent = handoff === undefined ? aggregate.captureFence() : handoff.assertCurrent;
  void page.rev;
  const captured = adopt === undefined || handoff !== undefined ? undefined
    : aggregate.captureSelectedHosted([name], false, aggregate.documentScopes(identity) !== undefined).libraries[0];
  const presentation = captured === undefined ? undefined : captured_document_presentation(captured);
  const portableCss = handoff?.portableCss ?? presentation?.css ?? [];
  const nativeDocument = (adopt ?? mount)?.ownerDocument ?? globalThis.document;
  if (nativeDocument === undefined) throw new Error("LiveTree attachment requires a native Document.");
  const root = installed.document.root;
  if (!is_Node(root)) throw new Error("The installed Document root is unavailable.");
  const plan = adopt === undefined ? plan_browser_realization(root, {
    parentNamespace: mount?.namespaceURI === "http://www.w3.org/2000/svg" && mount.localName !== "foreignObject" ? "svg" : "html",
  }) : undefined;
  const prepared = adopt ?? materialize_browser_realization(plan!, continuation_runtime_for_document(nativeDocument),
    nativeDocument, "unowned", assertCurrent);
  validate_continuation_root(prepared);
  const target = prepared;
  const { conceal, reveal } = document_concealment(target);
  const reserve = reserve_continuation_root(target);
  let attachment: ReceivingDocumentAttachment | undefined;
  let abort: (() => void) | undefined;
  let stopActivation: (() => void) | undefined;
  let stopRetirement: (() => void) | undefined;
  let stopEvents: (() => void) | undefined;
  let stopCss: ((preserve: boolean) => void) | undefined;
  let qualifyCss: ((assertCurrent: () => void, accepted?: PortableDocumentStylesheet, changed?: boolean) => () => void) | undefined;
  let verifyCss: ((assertCurrent: () => void) => void) | undefined;
  let events: DocumentEventRealization | undefined;
  let ownsCss: ((node: Node) => boolean) | undefined;
  let closing = false;
  let disposing = false;
  let published = false;
  let withdrawn = false;
  let releases: (() => void)[] | undefined;
  let restore: (() => void) | undefined;
  let withdrawNative: (() => void) | undefined;
  let verifyStatic: (() => boolean) | undefined;
  let originalCustody: (() => void) | undefined;
  const canRead = () => {
    if (closing || withdrawn) return false;
    try { void page.rev; return true; }
    catch { return false; }
  };
  const canInvoke = () => published && canRead() && attachment?.hasQualifiedDispatch() === true;
  const independent = (node: Node): boolean => {
    if (get_node_for_dom(node) !== undefined) return true;
    const children = node.nodeType === 1 ? browser_realization_content_target(node as Element).childNodes : node.childNodes;
    return Array.from(children).some(independent);
  };
  const removeMount = () => {
    if (mount === undefined || target.parentNode === null) return;
    if (target.parentNode !== mount || target.ownerDocument !== nativeDocument || independent(target)) {
      throw new Error("The mounted root no longer has the original native custody.");
    }
    mount.removeChild(target);
    if (target.parentNode !== null) throw new Error("The mounted root was retained during disposal.");
  };
  const retainWithdrawal = (assertRoot: () => void, withdraw: () => void): void => {
    withdrawNative = () => {
      assertRoot();
      conceal();
      try { withdraw(); }
      catch (cause) {
        assertRoot();
        conceal();
        throw cause;
      }
      assertRoot();
      reveal();
    };
  };
  function dispose(): void {
    if (disposing) return;
    if (!closing && attachment?.status === "replacing") {
      closing = true;
      queueMicrotask(() => { try { dispose(); } catch (cause) { globalThis.reportError?.(cause); } });
      return;
    }
    disposing = true;
    try {
      if (releases === undefined) {
        closing = true;
        const assertRoot = attachment!.captureRootCustody();
        originalCustody = assertRoot;
        retainWithdrawal(assertRoot, attachment!.prepareWithdrawal());
        let listenersReleased = false;
        let preserve: boolean | undefined;
        releases = [
          () => stopActivation?.(),
          () => {
            stopEvents?.();
            attachment!.releaseAttachmentListeners();
            listenersReleased = true;
          },
          () => {
            if (preserve === undefined) {
              preserve = false;
              if (adopt !== undefined && !withdrawn && listenersReleased && attachment!.hasQualifiedPresentation()) {
                try {
                  verifyCss?.(assertRoot);
                  verifyStatic = capture_static_presentation(target, assertRoot);
                  preserve = !withdrawn;
                } catch { /* Conceal unqualified material. */ }
              }
            }
            if (adopt !== undefined && !preserve && !withdrawn) { assertRoot(); conceal(); }
            stopCss?.(preserve && !withdrawn);
          },
          () => attachment?.dispose(), removeMount,
        ];
      }
      const failures: unknown[] = [];
      releases = releases.filter(release => {
        try { release(); return false; } catch (cause) { failures.push(cause); return true; }
      });
      if (!withdrawn && failures.length === 0 && verifyStatic?.() === false) {
        originalCustody?.();
        conceal();
      }
      if (withdrawn && (mount === undefined || target.parentNode !== null)) {
        try { withdrawNative?.(); } catch (cause) { failures.push(cause); }
      }
      if (failures.length) throw new AggregateError(failures, "Document attachment disposal is incomplete.");
      stopRetirement?.();
      withdrawNative = undefined;
      verifyStatic = undefined;
      originalCustody = undefined;
      reserve();
      attachment?.finishOwnership();
    } finally { disposing = false; }
  }

  try {
    stopRetirement = observe_library_retirement_internal(selected, () => {
      withdrawn = true;
      if (published) dispose();
    });
    if (adopt !== undefined) restore = capture_startup_dom(target);
    if (mount !== undefined) {
      mount.appendChild(target);
      if (target.parentNode !== mount || target.ownerDocument !== nativeDocument) {
        throw new Error("Fresh Document lost its requested mount.");
      }
    }
    assertCurrent();
    attachment = new ReceivingDocumentAttachment(aggregate, name, selected.document, target, {
      library: identity, ...(projected ? {} : { local: true }),
      canRealize: canRead, canRead, canInvoke, initialAdoption: () => false,
      exposeTree: construct_exact_runtime_livetree, edits: current => attached_document_edits(selected, current, true),
      ownsCssCarrier: node => ownsCss?.(node) === true,
      observeEvents: (intent, release, change) => events?.observeIntent(intent, release, change),
      qualifyResources: (assertPosition, accepted) => {
        const verify = qualifyCss?.(assertPosition, accepted.css, accepted.reconcileCss);
        if (accepted.reconcileEvents) events?.qualify(assertPosition, accepted.events);
        return verify;
      },
      failed: failure => { if (!failure.verifiedPrior) conceal(); }, reveal,
    });
    const adoption = attachment.adopt({
      revision: installed.position.revision, portableCss, receivingCss: handoff?.receivingCss ?? portableCss,
      quads: handoff?.quads ?? presentation?.quads, subjects: handoff?.quads ?? presentation?.quads ?? [],
    }, assertCurrent, handoff?.acceptCss, retainWithdrawal);
    abort = adoption.abort;
    const currentTree = () => attachment!.tree;
    stopCss = bind_document_css_tree(attachment.tree, selected, adoption.managedStyles,
      echo_document_authority_for(selected) !== undefined, currentTree, canRead,
      (qualify, owns, verify) => { qualifyCss = qualify; ownsCss = owns; verifyCss = verify; });
    if (interactions !== undefined) {
      stopEvents = activate_document_interactions_internal({ ...interactions, map: map(), document: name, tree: attachment.tree },
        currentTree, undefined, canInvoke, realization => { events = realization; });
    }
    events?.qualify(assertCurrent);
    verifyCss?.(assertCurrent);
    assertCurrent();
    if (!attachment.hasQualifiedDispatch()) throw new Error("Fresh realization did not retain native correspondence.");
    const tree = attachment.ownTree(dispose);
    activate_continuation_root(target);
    stopActivation = schedule_continuation_runtime_activation(adoption.activateRuntimeManagers, "synchronous-return");
    published = true;
    restore = undefined;
    return tree;
  } catch (cause) {
    closing = true;
    const cleanupFailures: unknown[] = [];
    for (const release of [stopActivation, stopEvents, stopCss, abort, removeMount]) {
      try { release?.(false); } catch (failure) { cleanupFailures.push(failure); }
    }
    if (!withdrawn) {
      try { restore?.(); } catch (failure) { cleanupFailures.push(failure); }
    }
    if (withdrawn && (mount === undefined || target.parentNode !== null)) {
      try { withdrawNative?.(); } catch (failure) { cleanupFailures.push(failure); }
    }
    stopRetirement?.();
    reserve();
    if (cleanupFailures.length) throw new AggregateError([cause, ...cleanupFailures], "Document attachment startup cleanup is incomplete.");
    throw cause;
  }
}
