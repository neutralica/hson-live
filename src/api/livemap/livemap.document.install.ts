import { assert_complete_document } from "../../internal/complete-document-validation.js";
import type { LiveMapDocumentCapture } from "./livemap.document.capture.js";
import { collect_hson_node_quid_claims } from "../../core/hson-node-quid.js";
import type { HsonNode } from "../../core/types.js";
export { canonical_hson_graph_equal as canonical_graph_equal } from "../../core/canonical-hson-equal.js";
import type {
  LiveMapDocumentInstallOptions,
  LiveMapDocumentMode,
  LiveMapGraphCommit,
  LiveMapGraphReplaceRootOp,
} from "../../types/livemap.types.js";
import { LiveMapDocumentInstallError, LiveMapRevError } from "./livemap.error.js";
import {
  same_epoch_livemap_document_overlay,
  validate_livemap_document_admission,
  type LiveMapDocumentIdentityEpochController,
} from "./livemap.document.capture.js";
import { classify_live_root_mode } from "./livemap.document.js";
import {
  build_livemap_document_identity_overlay,
  LiveMapDocumentIdentityError,
  type LiveMapDocumentIdentityOverlay,
} from "./livemap.document.identity.js";
import { seal_livemap_graph, admit_owned_livemap_root, own_livemap_document_occurrences, qualify_livemap_document } from "./livemap.node-admission.js";

export type PreparedDocumentInstall = Readonly<{
  mode: LiveMapDocumentMode;
  root: HsonNode;
  overlay: LiveMapDocumentIdentityOverlay;
}>;

/** Internal bridge that keeps the public document façade narrower than Core. */
export type LiveMapDocumentInstallController = Readonly<{
  mode: LiveMapDocumentMode;
  rev: () => number;
  overlay: () => LiveMapDocumentIdentityOverlay;
  identityEpoch: LiveMapDocumentIdentityEpochController;
  apply: (
    candidate: PreparedDocumentInstall,
    continuity: "same-epoch" | "new-epoch",
  ) => LiveMapGraphCommit<LiveMapGraphReplaceRootOp>;
  restore: (
    candidate: PreparedDocumentInstall,
    revision: number,
    continuity: "same-epoch" | "new-epoch",
  ) => void;
}>;

/** Validate an exact canonical capture with optional sparse QUID metadata, then apply it. */
export function install_livemap_document_capture(
  controller: LiveMapDocumentInstallController,
  capture: LiveMapDocumentCapture,
  options?: LiveMapDocumentInstallOptions,
): LiveMapGraphCommit<LiveMapGraphReplaceRootOp> {
  assert_install_options(options, controller.rev());
  assert_capture_object(capture);
  const identity = validate_livemap_document_admission(
    controller.identityEpoch,
    capture,
    options?.identity,
  );
  const candidate = prepare_document_install(capture, controller.mode, identity);
  // Bind authority to the exact private graph that will be installed, rather
  // than a second observation of mutable caller/capture storage.
  validate_livemap_document_admission(controller.identityEpoch, capture, identity, undefined, candidate.root);
  return controller.apply(candidate, identity === "same-epoch" ? "same-epoch" : "new-epoch");
}

/** Restore a canonical capture and its revision without creating a local revision. */
export function restore_livemap_document_capture(
  controller: LiveMapDocumentInstallController,
  capture: LiveMapDocumentCapture,
  options?: LiveMapDocumentInstallOptions,
): void {
  assert_install_options(options, controller.rev());
  assert_capture_object(capture);
  const identity = validate_livemap_document_admission(
    controller.identityEpoch,
    capture,
    options?.identity,
  );
  const candidate = prepare_document_install(capture, controller.mode, identity);
  // Bind authority to the exact private graph that will be installed, rather
  // than a second observation of mutable caller/capture storage.
  validate_livemap_document_admission(controller.identityEpoch, capture, identity, undefined, candidate.root);
  controller.restore(
    candidate,
    capture.rev,
    identity === "same-epoch" ? "same-epoch" : "new-epoch",
  );
}

function assert_install_options(
  options: LiveMapDocumentInstallOptions | undefined,
  actualRev: number,
): void {
  if (options === undefined) return;
  if (typeof options !== "object" || options === null || Array.isArray(options)) {
    throw new LiveMapDocumentInstallError("options must be an object");
  }

  const expectedRev = options.expectedRev;
  if (expectedRev === undefined) return;
  if (!Number.isInteger(expectedRev) || expectedRev < 0) {
    throw new LiveMapDocumentInstallError(
      `expectedRev must be a non-negative integer; observed ${String(expectedRev)}`,
    );
  }
  if (expectedRev !== actualRev) throw new LiveMapRevError(expectedRev, actualRev);
}

export function prepare_document_install(
  capture: LiveMapDocumentCapture,
  targetMode: LiveMapDocumentMode,
  identity: LiveMapDocumentInstallOptions["identity"] = "reject",
): PreparedDocumentInstall {
  assert_capture_object(capture);
  if (capture.kind !== "hson-document") {
    throw new LiveMapDocumentInstallError(`unsupported capture kind ${JSON.stringify(capture.kind)}`);
  }
  if (capture.mode !== "document") {
    throw new LiveMapDocumentInstallError(`unsupported capture mode ${JSON.stringify(capture.mode)}`);
  }
  if (!Number.isInteger(capture.rev) || capture.rev < 0) {
    throw new LiveMapDocumentInstallError(
      `capture revision must be a non-negative integer; observed ${String(capture.rev)}`,
    );
  }
  let root: HsonNode;
  let observedMode;
  try {
    root = admit_owned_livemap_root(capture.root, "document", "prepare_document_install");
    qualify_livemap_document(root, "prepare_document_install");
    assert_complete_document(root);
    observedMode = classify_live_root_mode(root);
  } catch (cause) {
    throw new LiveMapDocumentInstallError("capture requires a complete, browser-compatible html/head/body document; re-admit historical source through authored Document admission", { cause });
  }

  if (observedMode !== "document") {
    throw new LiveMapDocumentInstallError(
      `capture root classifies as ${observedMode}, not a document mode`,
    );
  }
  if (observedMode !== capture.mode) {
    throw new LiveMapDocumentInstallError(
      `capture declares mode ${capture.mode}, but its root classifies as ${observedMode}`,
    );
  }
  if (observedMode !== targetMode) {
    throw new LiveMapDocumentInstallError(
      `target mode ${targetMode} cannot install ${observedMode} capture`,
    );
  }

  if (identity !== "same-epoch" && collect_hson_node_quid_claims(root).length > 0) {
    throw new LiveMapDocumentInstallError(
      "identity policy rejects QUID-bearing external content",
      undefined,
      "IDENTITY_POLICY_MISMATCH",
    );
  }

  try {
    root = own_livemap_document_occurrences(root);
    return {
      mode: observedMode,
      root: seal_livemap_graph(root),
      overlay: identity === "same-epoch"
        ? same_epoch_livemap_document_overlay(capture)
          ?? build_livemap_document_identity_overlay(root, observedMode)
        : build_livemap_document_identity_overlay(root, observedMode),
    };
  } catch (cause) {
    throw new LiveMapDocumentInstallError(
      "capture document identity is invalid",
      { cause },
      cause instanceof LiveMapDocumentIdentityError && cause.code === "DUPLICATE_QUID"
        ? "DUPLICATE_PRESERVED_CLAIMS"
        : "MALFORMED_CAPTURE_ENVELOPE",
    );
  }
}

function assert_capture_object(capture: LiveMapDocumentCapture): void {
  if (typeof capture !== "object" || capture === null || Array.isArray(capture)) {
    throw new LiveMapDocumentInstallError("capture must be an object");
  }
  const keys = Reflect.ownKeys(capture);
  if (keys.length !== 4 || !keys.every((key) => typeof key === "string" && ["kind", "mode", "rev", "root"].includes(key))) {
    throw new LiveMapDocumentInstallError("capture contains missing or unknown fields");
  }
  for (const key of keys) {
    const descriptor = Reflect.getOwnPropertyDescriptor(capture, key);
    if (!descriptor?.enumerable || !Object.hasOwn(descriptor, "value")) {
      throw new LiveMapDocumentInstallError("capture fields must be own enumerable data properties");
    }
  }
}
