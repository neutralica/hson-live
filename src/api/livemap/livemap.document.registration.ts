import { is_ordinary_element_node } from "../../core/node-guards.js";
import type { HsonNode } from "../../core/types.js";
import {
  read_hson_node_quid,
} from "../../core/hson-node-quid.js";
import type {
  LiveMapDocumentCommitTarget,
  LiveMapDocumentPath,
} from "../../types/livemap.types.js";
import {
  LiveMapDocumentIdentityRegistrationError,
  LiveMapDocumentMutationError,
} from "./livemap.error.js";
import { document_path_equal, resolve_document_path } from "./livemap.document.path.js";
import {
  type LiveMapDocumentMutationController,
} from "./livemap.document.mutation.js";
import type { LiveMapRuntimeIdentityParticipant } from "./livemap.runtime-identity.js";
import {
  allocate_livemap_quid,
  LIVEMAP_QUID_MINT_RETRY_LIMIT,
  set_livemap_quid_candidate_source_for_tests,
} from "./livemap.quid-allocation.js";
import type { LiveMapIdentityEpochController } from "./livemap.identity-epoch.js";
import type { DocumentCallbackListener, NativeListenerSub } from "../../types/native-listener.types.js";

export const LIVEMAP_DOCUMENT_QUID_MINT_RETRY_LIMIT = LIVEMAP_QUID_MINT_RETRY_LIMIT;

export type AttachDocumentCallback = (
  path: LiveMapDocumentPath | Readonly<{ kind: "document" }>,
  install: (builder: DocumentCallbackListener) => NativeListenerSub,
) => NativeListenerSub;

type LiveMapDocumentIdentityAuthority = LiveMapDocumentMutationController & Readonly<{
  identityEpoch: LiveMapIdentityEpochController;
}>;

const authorityForOwner = new WeakMap<object, LiveMapDocumentIdentityAuthority>();
type ReceivingNativeParticipant = Readonly<{
  attachCallback: AttachDocumentCallback;
  listenerBinding: import("../livetree/managers/lifecycle-registry.js").DocumentListenerBinding;
  quidUnavailable: (quid: string) => boolean;
  acquireIdentity: (path: LiveMapDocumentPath, quid: string) => LiveMapRuntimeIdentityParticipant;
}>;
const receivingNativeForAuthority = new WeakMap<object, ReceivingNativeParticipant>();

/** A receiving mount participates in native custody. It receives no write or identity issuance capability. */
export function register_livemap_receiving_native(owner: object, participant: ReceivingNativeParticipant): () => void {
  const authority = require_authority(owner);
  if (receivingNativeForAuthority.has(authority)) {
    throw new Error("Document already has a native realization.");
  }
  receivingNativeForAuthority.set(authority, participant);
  return () => { if (receivingNativeForAuthority.get(authority) === participant) receivingNativeForAuthority.delete(authority); };
}

const reservedForAuthority = new WeakMap<object, Set<string>>();

/** Register the internal map authority behind one frozen document façade. */
export function register_livemap_document_identity_authority(
  owner: object,
  controller: LiveMapDocumentIdentityAuthority,
  libraryOwner?: object,
): void {
  authorityForOwner.set(owner, controller);
  if (libraryOwner !== undefined) authorityForOwner.set(libraryOwner, controller);
  reservedForAuthority.set(controller, new Set());
}

/** Reuse the registered projection's namespace for unpublished incoming subject allocation. @internal */
export function livemap_document_identity_quid_unavailable(owner: object, quid: string): boolean {
  const authority = authorityForOwner.get(owner);
  return authority !== undefined && receivingNativeForAuthority.get(authority)?.quidUnavailable(quid) === true;
}

/** Resolve the attached native Document without acquiring canonical identity. @internal */
export function livemap_document_callback_realization(owner: object): AttachDocumentCallback | undefined {
  const authority = authorityForOwner.get(owner);
  return authority === undefined ? undefined : receivingNativeForAuthority.get(authority)?.attachCallback;
}

/** The Document attachment owns this native binding, independent of element identity. */
export function livemap_document_listener_binding(owner: object) {
  const authority = authorityForOwner.get(owner);
  return authority === undefined ? undefined : receivingNativeForAuthority.get(authority)?.listenerBinding;
}

/** Exact installed Document graph for in-package qualification. @internal */
export function livemap_document_root_for_realization(owner: object): HsonNode {
  return require_authority(owner).root();
}

/** Narrow deterministic allocator seam for authoritative tests only. @internal */
export function set_livemap_document_quid_candidate_source_for_tests(
  owner: object,
  source: (() => string) | undefined,
): void {
  const authority = require_authority(owner);
  set_livemap_quid_candidate_source_for_tests(authority, source);
}

/** Authority-owned acquisition for the internal map-local capability. */
export function ensure_livemap_document_canonical_identity(
  owner: object,
  target: LiveMapDocumentCommitTarget,
): string {
  const authority = require_authority(owner);
  const native = receivingNativeForAuthority.get(authority);
  const endpoint = resolve_document_path(authority.root(), authority.mode, target.path);
  if (!is_ordinary_element_node(endpoint)) {
    throw new LiveMapDocumentMutationError(
      "DOCUMENT_IDENTITY_INELIGIBLE",
      "ensure-quid",
      "target must resolve to an eligible ordinary document element",
    );
  }
  const overlay = authority.overlay();
  const metadata = read_hson_node_quid(endpoint);
  const existing = overlay.quidAtPath(target.path);
  const indexedPath = existing === undefined ? undefined : overlay.pathForQuid(existing);
  if ((metadata !== undefined && metadata !== existing)
    || (existing !== undefined
      && (indexedPath === undefined || !document_path_equal(indexedPath, target.path)))) {
    throw new LiveMapDocumentMutationError(
      "INVALID_DOCUMENT_IDENTITY",
      "ensure-quid",
      "document identity metadata and runtime overlay disagree",
    );
  }
  if (existing !== undefined) {
    return existing;
  }

  const reserved = reservedForAuthority.get(authority) ?? new Set<string>();
  reservedForAuthority.set(authority, reserved);
  const allocated = allocate_livemap_quid(
    authority,
    (candidateQuid) => reserved.has(candidateQuid)
      || authority.identityEpoch.issued().has(candidateQuid)
      || authority.overlay().pathForQuid(candidateQuid) !== undefined
      || native?.quidUnavailable(candidateQuid) === true,
    (candidateQuid) => {
    reserved.add(candidateQuid);
    try {
      authority.acquireLocalIdentity(target.path, candidateQuid, native?.acquireIdentity(target.path, candidateQuid));
      return Object.freeze({ claimed: true, value: candidateQuid });
    } finally {
      reserved.delete(candidateQuid);
    }
  });
  if (allocated !== undefined) return allocated;
  throw new LiveMapDocumentIdentityRegistrationError(
    "LIVEMAP_IDENTITY_ALLOCATOR_EXHAUSTED",
    `LiveMap could not allocate an available document QUID after ${LIVEMAP_DOCUMENT_QUID_MINT_RETRY_LIMIT} secure attempts.`,
  );
}

function require_authority(owner: object): LiveMapDocumentIdentityAuthority {
  const authority = authorityForOwner.get(owner);
  if (authority !== undefined) return authority;
  throw new LiveMapDocumentIdentityRegistrationError(
    "LIVEMAP_IDENTITY_PARTICIPANT_REQUIRED",
    "LiveMap document façade has no registered identity authority.",
  );
}
