import { isBrowserStandingPlan } from "../../internal/browser-local-plan.js";
import { prepare_closed_graph_record } from "./locus.semantic-codec.internal.js";
import { closed_delivery, uses_closed_delivery } from "./locus.closed-delivery.js";
import type { ClosedCut, ClosedPosition, ClosedTransition } from "./closed/closed-publication.types.js";
import {closedPublicationGraphs} from "../livemap/livemap.closed-publication.js";
import { standingRecoveryFingerprint } from "../livemap/closed/closed-grant.js";
import { assert_shareable_authored_part_source, assert_shareable_part_collection, assert_shareable_part_definition, PART_COLLECTION_VALIDATION } from "../livemap/livemap.parts.js";
import { ordered_projected_array, ordered_projected_value_equal, type OrderedProjectedValue } from "../../core/ordered-projected-value.js";
import { ordered_projected_value_at } from "../../core/ordered-projected-value-mutation.js";
import { interaction_descriptors_from_root } from "../../internal/interaction-partitions.js";
import { materialize_projected_hson_node, projected_value_from_hson_node } from "../../core/projected-value-graph.js";
import type { AuthoredQueryMember } from "../livemap/livemap.queries.js";
import type { LocusHostedProjectionPolicy } from "./locus.projection.js";
import type { LiveMapRetirementSelection } from "../livemap/livemap.library.js";
import type { LocusRetirement } from "./locus.retirement.internal.js";
import { await_hosted_authorization, ordinary_event_projection,
  type OrdinaryDocumentAcquisition, type OrdinaryDocumentScope } from "../../internal/ordinary-hosted-locus.js";
import { is_locus_document_action_name } from "./locus.document-actions.js";
import { resolve_livemap_library_internal, type OwnedLibraryDefinition } from "../livemap/livemap.libraries.js";
import { with_action_document } from "../../internal/action-document.js";
import { own_document_quads } from "../livemap/livemap.document.quad.js";
import { resolve_document_css_action_subjects } from "../../internal/css/document-css-action-subjects.js";
import type { HsonNode, JsonValue } from "../../core/types.js";
import { admit_data_input, type HsonDataInput } from "../data/hson-data.js";
import type {
  LiveMapDocumentCommitTarget,
  LiveMapDocumentRequestTarget,
  LiveMapGraphCommit,
  LiveMapLibraryAddOperation,
  LiveMap,
  LiveMapDefinitions,
} from "../../types/livemap.types.js";
import type {
  LocusActionOrigin,
  LocusActionPayloads,
  LocusActionTerminalOutcome,
  LocusClientActionMessage,
  LocusConnectionContext,
  LocusDisposer,
  LocusSessionId,
  LocusSessionOptions,
  LocusActionDedupeOptions,
  LocusLibraryCatalogEntry,
  LocusLibraryOwnership,
  LocusProjectionAuthorizer,
  LocusRequestedProjection,
} from "../../types/locus.types.js";
import { is_locus_json_value } from "./locus.protocol.js";
import { internal_livemap_aggregate_authority } from "../livemap/livemap.internal.js";
import { decode_hosted_root, encode_hosted_root } from "../livemap/livemap.hosted.js";
import { locus_client_error_message } from "./locus.client-error.js";
import { validate_document_path } from "../livemap/livemap.document.path.js";
import { EMPTY_LOCUS_ACTION_DEDUPE_DIAGNOSTICS, make_locus_action_dedupe_store,
  qualify_locus_action_dedupe_options } from "./locus.actions.js";
import { make_locus_action_response, type LocusActionResponse } from "./locus.action-response.js";
import { EMPTY_LOCUS_SESSION_DIAGNOSTICS, make_locus_session_manager, qualify_locus_session_options, type LocusActionSessionAuthority, type LocusHeldActionSession } from "./locus.session.js";
import { decide_ordinary_access, hosted_delivery_projection, LocusProjectionUnavailableError, make_locus_hosted_projection_policy,
  normalize_locus_effective_projection, normalize_ordinary_projection, runtime_locus_ownership_entries,
  snapshot_locus_requested_projection, type LocusEffectiveProjection } from "./locus.projection.js";
import type { prepare_locus_live_representation } from "./locus.live-projection.js";
import { LOCUS_LIVE_PROJECTED_WIRE_FORMAT, project_prepared_locus_live_transition, projected_registry_digest, type LocusLiveProjectedEvent } from "./locus.live-projection.js";
import { capture_selected_authority_projection_snapshot, authority_projection_state_fingerprint_internal } from "./locus.authority-projection-snapshot.js";
import type { AuthorityEventProjection } from "../interactions/interactions.projection.js";
import type { AuthorityProjectionSnapshot } from "../../types/locus.projection.types.js";
import { INTERACTION_RESERVED_LIBRARY_TRANSPORT_NAME, require_interaction_system_internal } from "../../internal/interaction-storage.js";
import { authorize_locus_action, current_locus_action_authorization } from "./locus.action-authorization.js";
import { make_locus_action_context } from "./locus.action-context.js";
import {
  register_locus_application_port,
  type LocusApplicationBinding,
  type LocusApplicationPort,
  type PreparedLocusAction,
} from "../../internal/application-actions.js";
import type { LiveHostActionAuthorizationContext } from "../../types/livehost.types.js";
import {
  resolve_locus_document_action,
  type LocusDocumentActionTarget,
} from "./locus.document-actions.js";
import {
  HOSTED_MAX_SNAPSHOT_BYTES,
} from "../livemap/livemap.hosted.js";
import {
  DEFAULT_LOCUS_HOSTED_AGGREGATE_MAX_WIRE_BYTES,
  create_locus_hosted_aggregate_internal,
  type LocusHostedAggregate,
  type LocusHostedAggregateDocumentStage,
  type LocusHostedAggregateStageWriter,
} from "./locus.aggregate.js";
import {
  admit_locus_aggregate_external_action,
  capture_locus_action_message,
  type LocusAggregateAdmittedAction,
  type LocusAggregateValidatedAction,
  type LocusAggregateActionAuthorityInternals,
} from "./locus.aggregate.action-admission.js";
import {
  register_locus_retained_action_status_internal,
} from "./locus.action-status.internal.js";
import type {
  LocusHostedAggregateSynchronizationRequest,
  LocusHostedProjectionChange,
  LocusHostedAggregateSemanticAttachment,
} from "./locus.aggregate.transport.internal.js";
import { guard_locus_action_settlement, unavailable_locus_action_settlement } from "./locus.transport.internal.js";
import type {
  LocusActionSettlementGuard,
  LocusFiniteOperationRequest,
  LocusFiniteOperationOutcome,
  LocusAttachmentNotice,
  LocusOrderedSynchronizationSink,
  LocusOrderedSynchronizationOutput,
} from "./locus.transport.internal.js";
import { LocusSynchronizationInvalidation, register_locus_semantic_attachment_internal } from "./locus.transport.internal.js";

type SessionActionOrigin = Extract<LocusActionOrigin, { kind: "session" }>;

const queuedActionRejections = new WeakMap<object, Readonly<{ code: string; message: string }>>();

function reject_queued_action(code: string, message: string): never {
  const cause = new Error(message);
  queuedActionRejections.set(cause, { code, message });
  throw cause;
}

const MAX_PENDING_SUCCESSOR_BYTES = 4 * 1_024 * 1_024;
const MAX_SYNCHRONIZATION_BUFFER_BYTES = HOSTED_MAX_SNAPSHOT_BYTES + MAX_PENDING_SUCCESSOR_BYTES;
const MAX_PUBLICATION_ENVELOPE_RESERVE_BYTES = 128;
const MAX_RECOVERY_REQUEST_ID_BYTES = 1_024;

type HostedRequest = LocusFiniteOperationRequest | LocusHostedAggregateSynchronizationRequest;
type CreatedSession = Extract<ReturnType<ReturnType<typeof make_locus_session_manager>["create"]>, { ok: true }>["value"];

type HostedReconcileReason = "no_usable_revision" | "incarnation_mismatch" | "registry_mismatch" | "projection_changed";

type QueuedSuccessor = Readonly<{ output: LocusOrderedSynchronizationOutput; bytes: number }>;

type HostedRecoveryAttachment = Readonly<{
  id: string;
  sessionId: string;
  epoch: number;
  projection: LocusEffectiveProjection;
  subscription: HostedSynchronizationSubscription;
}>;

type HostedSynchronizationSubscription = {
  recoveryId: string | undefined;
  recovering: boolean;
  closedPosition?: ClosedPosition;
  live: boolean;
  cutRevision?: number;
  readonly pendingLive: QueuedSuccessor[];
  pendingLiveBytes: number;
  readonly queue: Array<Readonly<{ output: LocusOrderedSynchronizationOutput; bytes: number }>>;
  queuedBytes: number;
  draining: boolean;
  sink?: LocusOrderedSynchronizationSink;
  onEnd?: (cause?: unknown) => void;
  releaseRecoveryActivity?: LocusDisposer;
};

function empty_subscription(): HostedSynchronizationSubscription {
  return { recoveryId: undefined, recovering: false, live: false, pendingLive: [], pendingLiveBytes: 0,
    queue: [], queuedBytes: 0, draining: false };
}

type HostedGraphQualification = Readonly<{
  effective: LocusEffectiveProjection;
  registry: LocusHostedProjectionPolicy["registry"];
  authorized: boolean;
}>;
type HostedGraphDecision = HostedGraphQualification | Promise<HostedGraphQualification>;

type HostedAttachment = {
  readonly deliveryScope?: object;
  readonly notice: (event: LocusAttachmentNotice) => void;
  readonly pendingFinite: Map<string, Readonly<{ resolve: (outcome: LocusFiniteOperationOutcome) => void; reject: (cause: unknown) => void }>>;
  readonly onClose?: LocusDisposer;
  subscription: HostedSynchronizationSubscription;
  closed: boolean;
  releaseActivity?: LocusDisposer;
  readonly context?: LocusConnectionContext;
  sessionId: string | undefined;
  sessionEpoch: number | undefined;
  sessionResumable: boolean;
  establishing: boolean;
  pendingAttachment?: { sessionId?: string; epoch?: number };
  effectiveProjection?: LocusEffectiveProjection;
  graphContext?: LocusConnectionContext;
  graphAuthorityGeneration: number;
  graphQualified: boolean;
  graphDecision?: HostedGraphDecision;
  /** One matching authorization decision can qualify a new attachment's first feed. */
  firstFeedDecision?: HostedGraphDecision;
  fenced: boolean;
  endingSubscription: boolean;
};

/** Selected-root topology for live grant expansions. */
function projection_change_topology(
  added: LocusEffectiveProjection["libraries"], snapshot: AuthorityProjectionSnapshot,
): LiveMapLibraryAddOperation | undefined {
  const additions = added.map((entry) => {
    const captured = snapshot.libraries.find((candidate) => candidate.name === entry.name);
    if (captured === undefined) throw new LocusProjectionUnavailableError();
    return Object.freeze({ name: entry.name, mode: entry.mode, schema: entry.schema, root: captured.root,
      ...(entry.validation === undefined ? {} : { validation: entry.validation }),
      ...(own_document_quads(captured) === undefined ? {} : { quads: own_document_quads(captured) }) });
  });
  const first = additions[0];
  return first === undefined ? undefined : Object.freeze({ library: first.name,
    operation: Object.freeze({ kind: "library-add" as const, libraries: Object.freeze(additions) }) });
}

/** Detach authorization input from caller-owned objects before any queued work. */
function authorization_context_snapshot(context?: LocusConnectionContext): LocusConnectionContext | undefined {
  if (context === undefined) return undefined;
  const principalId = context.principalId;
  const originalAttachment = context.attachment;
  let attachment: unknown;
  try {
    attachment = originalAttachment === undefined ? undefined : structuredClone(originalAttachment);
  } catch {
    throw new LocusProjectionUnavailableError();
  }
  const seen = new WeakSet<object>();
  const rejectSharedMemory = (value: unknown): void => {
    if (typeof value !== "object" || value === null || seen.has(value)) return;
    seen.add(value);
    if (typeof SharedArrayBuffer !== "undefined" && value instanceof SharedArrayBuffer) {
      throw new LocusProjectionUnavailableError();
    }
    if (ArrayBuffer.isView(value)) rejectSharedMemory(value.buffer);
    if (value instanceof Map) for (const [key, entry] of value) { rejectSharedMemory(key); rejectSharedMemory(entry); }
    if (value instanceof Set) for (const entry of value) rejectSharedMemory(entry);
    for (const entry of Object.values(value)) rejectSharedMemory(entry);
  };
  rejectSharedMemory(attachment);
  return Object.freeze({
    ...(principalId === undefined ? {} : { principalId }),
    ...(attachment === undefined ? {} : { attachment }),
  });
}

export type LocusHostedAggregateAuthorityOptions = Readonly<{
  map: LiveMap;
  libraries: readonly LocusLibraryCatalogEntry[];
  defaultProjection?: LocusRequestedProjection;
  authorizeProjection?: LocusProjectionAuthorizer;
  maxWireBytes?: number;
  logicalMapId?: string;
  /** Prepare complete scoped evidence before authority acceptance. @internal */
  scopedDocuments?: true | "auto";
  sessionId?: LocusSessionId | (() => LocusSessionId);
  sessions?: LocusSessionOptions;
  actionDedupe?: LocusActionDedupeOptions;
  /** Internal deterministic interleave seam for pending-live proof coverage. */
  internal?: Readonly<{
    afterRecoveryCut?: () => void | Promise<void>;
    beforeRecoveryCaughtUp?: () => void | Promise<void>;
    afterRecoveryCaughtUp?: () => void | Promise<void>;
    acquireSessionActivity?: () => LocusDisposer;
    acquireActionActivity?: () => LocusDisposer;
    acquireConnectionActivity?: () => LocusDisposer;
    acquireRecoveryActivity?: () => LocusDisposer;
  }>;
}>;

export type LocusHostedAggregateSocketServer<
  TActions extends LocusActionPayloads = LocusActionPayloads,
> = Readonly<{
  map: LiveMap;
  readonly logicalMapId: string;
  readonly incarnationId: string;
  readonly registryDigest: string;
  readonly rev: number;
  /** @internal Typed operation/synchronization attachment below concrete transport adapters. */
  attach: (
    notice: (event: LocusAttachmentNotice) => void,
    context?: LocusConnectionContext,
    onClose?: LocusDisposer,
    deliveryScope?: object,
  ) => LocusHostedAggregateSemanticAttachment<TActions>;
  stage: LocusHostedAggregate["stage"];
  add_libraries: (definitions: LiveMapDefinitions, ownership?: Readonly<Record<string, Exclude<LocusLibraryOwnership, "local">>>,
    css?: Readonly<Record<string, import("../../types/document-css.types.js").DocumentCssRecord>>) => Promise<void>;
  /** @internal Continue sources already owned by public admission. */
  add_owned_libraries: (definitions: readonly OwnedLibraryDefinition[], ownership?: Readonly<Record<string, Exclude<LocusLibraryOwnership, "local">>>,
    css?: Readonly<Record<string, import("../../types/document-css.types.js").DocumentCssRecord>>,
    queries?: readonly AuthoredQueryMember[]) => Promise<void>;
  retirement: LocusRetirement;
  application: LocusApplicationPort;
  dispatch_message: (message: LocusClientActionMessage) => Promise<LocusActionResponse>;
  create_session: (request: LocusRequestedProjection, options?: import("../../types/locus.types.js").LocusSessionCreateOptions,
    ordinary?: OrdinaryDocumentAcquisition, signal?: AbortSignal) => Promise<Readonly<{ sessionId: LocusSessionId; key: object }>>;
  sessionAdmission: AbortSignal;
  ordinary_scope: ReturnType<typeof make_locus_session_manager>["ordinary_scope"];
  revoke_initial: ReturnType<typeof make_locus_session_manager>["revoke_initial"];
  lease_initial: ReturnType<typeof make_locus_session_manager>["lease_initial"];
  on_session_termination: ReturnType<typeof make_locus_session_manager>["on_termination"];
  credential_gone: ReturnType<typeof make_locus_session_manager>["credential_gone"];
  restrict_hosted_delivery: (sessionId: LocusSessionId, key: object) => void;
  event_projection: (sessionId: LocusSessionId) => AuthorityEventProjection | undefined;
  sessions: Readonly<{ key: ReturnType<typeof make_locus_session_manager>["key"]; binding: ReturnType<typeof make_locus_session_manager>["binding"]; credential: ReturnType<typeof make_locus_session_manager>["credential"]; debug: ReturnType<typeof make_locus_session_manager>["debug"]; onChange: ReturnType<typeof make_locus_session_manager>["onChange"]; revoke: ReturnType<typeof make_locus_session_manager>["revoke"]; projection: ReturnType<typeof make_locus_session_manager>["projection"]; updateProjection: (sessionId: LocusSessionId, request: LocusRequestedProjection, context?: LocusConnectionContext, expectedKey?: object) => Promise<Readonly<{ changed: boolean; sequence: number; digest: string; authorityRev: number }>>; dispose: () => void }>;
  actionRequests: Readonly<{ debug: ReturnType<typeof make_locus_action_dedupe_store>["debug"]; dispose: () => void }>;
  /** Established FIFO barrier for coherent authority work. */
  run_exclusive: LocusHostedAggregate["run_exclusive"];
  debug: () => Readonly<{
    connections: number;
    effectiveLiveWireBytes: number;
    effectiveSnapshotWireBytes: number;
  }>;
  dispose: () => void;
}>;

/**
 * Aggregate transport authority for authorized current cuts and their live successors.
 */
export function create_locus_hosted_aggregate_authority_internal<
  TActions extends LocusActionPayloads = LocusActionPayloads,
>(
  options: LocusHostedAggregateAuthorityOptions,
): LocusHostedAggregateSocketServer<TActions> {
  const { map, libraries, defaultProjection, authorizeProjection, scopedDocuments, internal,
    logicalMapId, sessionId: configuredSessionId } = options;
  const acquireActionActivity = internal?.acquireActionActivity ?? (() => () => {});
  const acquireSessionActivity = internal?.acquireSessionActivity;
  const maxWireBytes = bounded(
    options.maxWireBytes,
    DEFAULT_LOCUS_HOSTED_AGGREGATE_MAX_WIRE_BYTES,
    "live wire",
    DEFAULT_LOCUS_HOSTED_AGGREGATE_MAX_WIRE_BYTES,
  );
  const aggregate = internal_livemap_aggregate_authority(map);
  const startingPosition = aggregate.hostedPosition();
  if (logicalMapId !== undefined && (typeof logicalMapId !== "string" || !logicalMapId)) {
    throw new Error("Locus logicalMapId must be a nonempty string.");
  }
  const authority = logicalMapId === undefined || logicalMapId === startingPosition.authority.logicalMapId
    ? startingPosition.authority : Object.freeze({ ...startingPosition.authority, logicalMapId });
  if (authority !== startingPosition.authority && startingPosition.revision !== 0) {
    throw new Error("A hosted registry Locus identity may be set only before its first transition.");
  }
  const registry = aggregate.hostedRegistry();
  const projectionPolicy = make_locus_hosted_projection_policy(registry, authority, libraries,
    defaultProjection, authorizeProjection, map);
  const sessionOptions = qualify_locus_session_options(options.sessions);
  const receiptOptions = qualify_locus_action_dedupe_options(options.actionDedupe);
  const qualifiedPosition = aggregate.hostedPosition();
  if (qualifiedPosition.authority !== startingPosition.authority || qualifiedPosition.revision !== startingPosition.revision
    || aggregate.hostedRegistry() !== registry) throw new Error("Locus map changed during qualification.");
  const bindings = aggregate.libraries();
  const identitiesByName = new Map<string, object>();
  let applicationIndex = 0;
  for (let index = 0; index < registry.libraries.length; index += 1) {
    const entry = registry.libraries[index];
    if (entry === undefined) throw new Error("Hosted aggregate registry identity binding is unavailable.");
    if (entry.scope === "hson-internal") continue;
    const identity = bindings[applicationIndex];
    applicationIndex += 1;
    if (identity === undefined) throw new Error("Hosted aggregate application identity binding is unavailable.");
    identitiesByName.set(entry.name, identity);
    if (entry.validation === PART_COLLECTION_VALIDATION && projectionPolicy.ownership.get(entry.name) === "shared") {
      assert_shareable_part_collection(aggregate.snap(identity, []));
    }
  }

  let disposed = false;
  const connections = new Set<HostedAttachment>();
  let recipients: Set<HostedAttachment> | undefined;
  let preparedSystemRoots: Readonly<{ commit: object; before: HsonNode; after: HsonNode; graphSteps?: ClosedTransition["graphSteps"] }> | undefined;
  // Only the most recent effect per current Library is needed to prove that
  // a cut spans no unseen operation on that Library. No payloads are retained.
  const changedAt = new Map<string, number>();
  const eventsChangedAt = new Map<string, number>();
  let continuityFloor = startingPosition.revision;
  let observedRevision = continuityFloor;
  let releaseOnConstructionFailure: (() => void) | undefined;
  try {
  const locus = create_locus_hosted_aggregate_internal({
    map,
    qualifiedRegistry: registry,
    ...(authority === startingPosition.authority ? {} : { initialAuthority: authority }),
    scopedDocuments,
    closedGraphNeeded: () => recipients !== undefined && [...recipients].some(connection => connection.subscription.closedPosition !== undefined),
    beforeInstall(transition, commit) {
      for (const { library, operation } of commit.operations) {
        if (projectionPolicy.ownership.get(library) !== "shared" || !("path" in operation) || !("next" in operation)
          || projectionPolicy.registry.libraries.find(entry => entry.name === library)?.validation !== PART_COLLECTION_VALIDATION) continue;
        for (const value of [operation.prev, operation.next]) {
          if (operation.path.length === 0) assert_shareable_part_collection(value);
          else if (operation.path.length === 1) assert_shareable_part_definition(value);
          else if (operation.path.length === 2 && operation.path[1] === "document") assert_shareable_authored_part_source(value);
        }
      }
      if (recipients === undefined
        && !commit.replay.operations.some(entry => entry.library === INTERACTION_RESERVED_LIBRARY_TRANSPORT_NAME)
        && !commit.operations.some(entry => entry.library === INTERACTION_RESERVED_LIBRARY_TRANSPORT_NAME)) return;
      // Both qualified Event versions remain coherent throughout publication.
      const before = aggregate.systemRoot(require_interaction_system_internal(aggregate));
      const after = aggregate.preparedSystemRoot(transition);
      preparedSystemRoots = Object.freeze({ commit, before, after, graphSteps: closedPublicationGraphs.get(transition) });
      return () => { preparedSystemRoots = undefined; closedPublicationGraphs.delete(transition); };
    },
    onFault: () => dispose_authority(new Error("Locus authority faulted.")),
  });
  const stopWire = locus.on_commit(publish);
  releaseOnConstructionFailure = () => { stopWire(); locus.dispose(); };
  let seq = 0;
  let generatedSessionId = 0;
  let sessionAdmission: AbortController | undefined;
  let sessionsClosed = false;
  let sessionStore: ReturnType<typeof make_locus_session_manager> | undefined;
  let receiptsClosed = false;
  let receiptStore: ReturnType<typeof make_locus_action_dedupe_store> | undefined;

  function session_signal(): AbortSignal {
    if (sessionAdmission !== undefined) return sessionAdmission.signal;
    if (sessionsClosed) return AbortSignal.abort(new LocusProjectionUnavailableError());
    return (sessionAdmission = new AbortController()).signal;
  }
  function sessions(): ReturnType<typeof make_locus_session_manager> {
    if (sessionStore !== undefined) return sessionStore;
    sessionStore = make_locus_session_manager(sessionOptions, acquireSessionActivity,
      configuredSessionId !== undefined);
    if (sessionsClosed) sessionStore.dispose();
    return sessionStore;
  }
  function actionRequests(): ReturnType<typeof make_locus_action_dedupe_store> {
    if (receiptStore !== undefined) return receiptStore;
    receiptStore = make_locus_action_dedupe_store(() => locus.rev, () => seq, receiptOptions);
    if (receiptsClosed) receiptStore.dispose();
    return receiptStore;
  }
  function dispose_receipts(): void {
    receiptsClosed = true;
    receiptStore?.dispose();
  }
  function next_session_id(): string {
    const configured = configuredSessionId;
    if (typeof configured === "function") return configured();
    if (configured !== undefined) return configured;
    if (generatedSessionId === Number.MAX_SAFE_INTEGER) throw new Error("Locus session ID space exhausted.");
    generatedSessionId += 1;
    return `locus-session-${Date.now().toString(36)}-${generatedSessionId.toString(36)}`;
  }

  function document_binding_current(name: string, binding: object): boolean {
    return !disposed && resolve_livemap_library_internal(map, name)?.handle === binding;
  }

  const bindingHolds = new WeakMap<object, number>();

  function hold_binding(binding: object): LocusDisposer {
    bindingHolds.set(binding, (bindingHolds.get(binding) ?? 0) + 1);
    let active = true;
    return () => {
      if (!active) return;
      active = false;
      const remaining = bindingHolds.get(binding)! - 1;
      if (remaining === 0) bindingHolds.delete(binding);
      else bindingHolds.set(binding, remaining);
    };
  }

  function qualify_retirement(selection: LiveMapRetirementSelection): void {
    if (disposed) throw new Error("Hosted Locus authority is disposed.");
    if (selection.libraries.some(binding => bindingHolds.has(binding.identity))
      || selection.queries.some(query => bindingHolds.has(query.lifetime))) {
      throw new Error("Locus retirement is blocked by retained material or admitted work.");
    }
  }

  function install_retirement(selection: LiveMapRetirementSelection): void {
    const names = new Set(selection.libraries.map(binding => binding.name));
    if (names.size === 0) return;
    projectionPolicy.retireRuntimeOwnership(names, aggregate.hostedRegistry());
    for (const name of names) identitiesByName.delete(name);
    const withdrawal = sessionStore?.retire_libraries(names, projectionPolicy.defaultProjection);
    if (withdrawal === undefined) return;

    const affected = [];
    for (const connection of connections) {
      const { sessionId, subscription } = connection;
      if (sessionId === undefined || !withdrawal.contracted.has(sessionId)) continue;
      connection.graphAuthorityGeneration++;
      connection.graphQualified = false;
      connection.graphDecision = undefined;
      connection.firstFeedDecision = undefined;
      connection.effectiveProjection = sessions().projection(sessionId);
      if (subscription.recoveryId !== undefined) affected.push({ connection, subscription });
    }
    withdrawal.revoke();
    for (const { connection, subscription } of affected) {
      if (connection.subscription === subscription) invalidate_feed(connection, "LOCUS_SYNC_GRANT_CHANGED");
    }
  }

  const retirement: LocusRetirement = Object.freeze({
    retire: (selection, author) => locus.retire_internal(selection, author, qualify_retirement, install_retirement),
    retain(member) {
      if (disposed) throw new Error("Hosted Locus authority is disposed.");
      if ("identity" in member) {
        if (aggregate.libraryBinding(member.identity) !== member) throw new Error("Retention requires a current Library binding.");
        return hold_binding(member.identity);
      }
      if (aggregate.queryLifetime(member.name) !== member.lifetime) throw new Error("Retention requires a current Query lifetime.");
      return hold_binding(member.lifetime);
    },
  });

  function capture_requested_bindings(request?: LocusRequestedProjection): () => boolean {
    const names = request?.libraries ?? projectionPolicy.defaultProjection?.libraries ?? [];
    const captured = names.map(name => ({ name, identity: identitiesByName.get(name) }));
    return () => captured.every(({ name, identity }) => identitiesByName.get(name) === identity);
  }

  function ordinary_action_qualification(sessionId: LocusSessionId, ordinary: OrdinaryDocumentScope): object | undefined {
    if (sessions().ordinary_scope(sessionId) !== ordinary
      || ordinary.issuerCurrent?.() === false
      || !document_binding_current(ordinary.document, ordinary.documentBinding)
      || sessions().projection(sessionId)?.includesLibrary(ordinary.document) !== true) return undefined;
    return sessions().ordinary_projection_authorization(sessionId);
  }

  function ordinary_events(sessionId: LocusSessionId) {
    const scope = sessions().ordinary_scope(sessionId);
    return scope === undefined ? undefined : ordinary_event_projection(scope);
  }

  function event_projection(sessionId: LocusSessionId): AuthorityEventProjection | undefined {
    const ordinary = ordinary_events(sessionId);
    if (ordinary !== undefined) return ordinary;
    const key = sessions().key(sessionId);
    return key !== undefined && hostedDelivery.has(key) ? "automatic" : undefined;
  }

  function partitionEvents(root: HsonNode): Map<string, OrderedProjectedValue[]> {
    const documents = new Map<string, OrderedProjectedValue[]>();
    for (const descriptor of interaction_descriptors_from_root(projected_value_from_hson_node(root))) {
      const name = ordered_projected_value_at(descriptor, ["subject", "library"]);
      if (typeof name !== "string") throw new Error("Canonical interaction subject is missing its Document.");
      const entries = documents.get(name) ?? [];
      entries.push(descriptor);
      documents.set(name, entries);
    }
    return documents;
  }

  function publish(commit: import("../livemap/livemap.hosted.js").HostedAggregateCommit,
    representation: ReturnType<typeof prepare_locus_live_representation>): void {
    if (disposed) return;
    if (observedRevision !== commit.prevRev || commit.previousRegistryDigest !== undefined || commit.topology !== undefined) {
      continuityFloor = Math.max(observedRevision, commit.rev);
      changedAt.clear();
      eventsChangedAt.clear();
    }
    observedRevision = Math.max(observedRevision, commit.rev);
    for (const { library } of commit.operations) changedAt.set(library, commit.rev);
    for (const { library } of commit.replay.operations) changedAt.set(library, commit.rev);
    const roots = preparedSystemRoots?.commit === commit ? preparedSystemRoots : undefined;
    if (roots !== undefined && roots.before !== roots.after) {
      try {
        const before = partitionEvents(roots.before);
        const after = partitionEvents(roots.after);
        for (const name of new Set([...before.keys(), ...after.keys()])) {
          if (!ordered_projected_value_equal(ordered_projected_array(before.get(name) ?? []),
            ordered_projected_array(after.get(name) ?? []))) eventsChangedAt.set(name, commit.rev);
        }
      } catch {
        continuityFloor = Math.max(continuityFloor, commit.rev);
      }
    } else if (roots === undefined && changedAt.get(INTERACTION_RESERVED_LIBRARY_TRANSPORT_NAME) === commit.rev) {
      continuityFloor = Math.max(continuityFloor, commit.rev);
    }
    if (recipients === undefined) return;
    for (const connection of [...recipients]) {
      const subscription = connection.subscription;
      if (subscription.cutRevision === undefined || commit.rev <= subscription.cutRevision
        || (!subscription.recovering && !subscription.live) || subscription.recoveryId === undefined
        || connection.sessionId === undefined || connection.sessionEpoch === undefined
        || !attachment_current(connection, connection.sessionId, connection.sessionEpoch)) continue;
      const effective = connection.effectiveProjection;
      if (roots === undefined || effective === undefined) {
        close_failed_publication(connection, subscription);
        continue;
      }
      const prior = subscription.closedPosition;
      const closed = closed_delivery(sessions().ordinary_scope(connection.sessionId));
      const recoverClosed = () => {
        if (closed === undefined || prior === undefined || connection.subscription !== subscription) return;
        if (closed.profile === "compact") closed.promotionRequested = true;
        invalidate_feed(connection, "LOCUS_SYNC_PROFILE_REQUIRED");
      };
      try {
        let output: LocusOrderedSynchronizationOutput;
        let bytes: number;
        if (prior !== undefined) {
          if (closed === undefined) { close_failed_publication(connection, subscription); continue; }
          const projectionSequence=sessions().projection_sequence(connection.sessionId) ?? 0;
          const canonical = closed.publication.publishClosedTransition({aggregate,effective,ordinary:ordinary_events(connection.sessionId),
            browserLocal: closed.browserLocal, registryDigest:projected_registry_digest(effective),id:subscription.recoveryId,sequence:projectionSequence,
            prior,commit,beforeSystem:roots.before,afterSystem:roots.after,graphSteps:roots.graphSteps});
          output = Object.freeze({ type: "closed-update", id: subscription.recoveryId, projectionSequence,
            projectionDigest: effective.digest, frame: canonical.frame });
          const preparedBytes = prepare_closed_graph_record(output, maxWireBytes);
          if (preparedBytes === undefined) { recoverClosed(); continue; }
          bytes = preparedBytes;
          subscription.closedPosition = canonical.next;
        } else {
          const event = project_prepared_locus_live_transition(commit, representation, effective, roots.before, roots.after,
            event_projection(connection.sessionId), aggregate.iteratorEventSources());
          output = projected_live_output(connection, event, effective);
          bytes = encoded_bytes(output);
        }
        if ((prior === undefined && bytes + MAX_PUBLICATION_ENVELOPE_RESERVE_BYTES > maxWireBytes)
          || (subscription.recovering && subscription.pendingLiveBytes + bytes > MAX_PENDING_SUCCESSOR_BYTES)) {
          invalidate_feed(connection, "LOCUS_SYNC_FEED_OVERFLOW");
          continue;
        }
        if (subscription.recovering) {
          subscription.pendingLiveBytes += bytes;
          subscription.pendingLive.push(Object.freeze({ output, bytes }));
        } else enqueue_sync(connection, output, bytes);
      } catch (cause) {
        if (prior?.profile === "compact" && closed?.publication.exceedsCompactDocumentProfile(cause)) recoverClosed();
        else close_failed_publication(connection, subscription);
      }
    }
  }

  function stop_receiving(connection: HostedAttachment): void {
    recipients?.delete(connection);
    if (recipients?.size === 0) recipients = undefined;
  }

  async function add_libraries(definitions: LiveMapDefinitions,
    ownership?: Readonly<Record<string, "private" | "shared">>,
    css: Readonly<Record<string, import("../../types/document-css.types.js").DocumentCssRecord>> = {}): Promise<void> {
    if (disposed) throw new Error("Hosted Locus authority is disposed.");
    if (typeof definitions !== "object" || definitions === null || Array.isArray(definitions)) throw new Error("Hosted Library definitions are malformed.");
    const captured = Object.freeze(Object.fromEntries(Object.entries(definitions)));
    for (const [name, definition] of Object.entries(captured)) {
      if (ownership?.[name] === "shared" && "parts" in definition) assert_shareable_part_collection(definition.parts);
    }
    return install_library_ownership(Object.keys(captured), ownership,
      installed => locus.add_libraries_internal(captured, installed, css));
  }

  async function add_owned_libraries(definitions: readonly OwnedLibraryDefinition[],
    ownership?: Readonly<Record<string, "private" | "shared">>,
    css: Readonly<Record<string, import("../../types/document-css.types.js").DocumentCssRecord>> = {},
    queries: readonly AuthoredQueryMember[] = []): Promise<void> {
    if (disposed) throw new Error("Hosted Locus authority is disposed.");
    if (definitions.length === 0 && queries.length !== 0) {
      await locus.add_owned_libraries_internal(definitions, undefined, css, queries);
      return;
    }
    for (const definition of definitions) {
      if (ownership?.[definition.name] === "shared" && definition.validation === PART_COLLECTION_VALIDATION) {
        assert_shareable_part_collection(materialize_projected_hson_node(definition.root));
      }
    }
    return install_library_ownership(definitions.map(definition => definition.name), ownership,
      installed => locus.add_owned_libraries_internal(definitions, installed, css, queries));
  }

  async function install_library_ownership(names: readonly string[], ownership: Readonly<Record<string, "private" | "shared">> | undefined,
    submit: (installed: () => void) => Promise<unknown>): Promise<void> {
    if (names.length === 0) return locus.run_exclusive(() => undefined);
    const entries = runtime_locus_ownership_entries(names, ownership);
    for (const entry of entries) {
      if (projectionPolicy.local.has(entry.name)) {
        throw new Error(`Authority Library ${JSON.stringify(entry.name)} collides with a local initializer.`);
      }
    }
    await submit(() => {
      const nextRegistry = aggregate.hostedRegistry();
      projectionPolicy.installRuntimeOwnership(entries, nextRegistry);
      const bindings = new Map(aggregate.libraryBindings().map(binding => [binding.name, binding.identity]));
      for (const entry of entries) {
        const identity = bindings.get(entry.name);
        if (identity !== undefined) identitiesByName.set(entry.name, identity);
      }
    });
  }

  const hostedDelivery = new WeakSet<object>();
  const deliveryNarrowing = new WeakMap<LocusEffectiveProjection, LocusEffectiveProjection>();

  function restrict_hosted_delivery(sessionId: LocusSessionId, key: object): void {
    const previous = sessions().projection(sessionId);
    if (disposed || previous === undefined || sessions().key(sessionId) !== key
      || !sessions().issued(sessionId)) {
      throw new LocusProjectionUnavailableError();
    }
    const restricted = hosted_delivery_projection(previous);
    sessions().update_projection(sessionId, previous, restricted, sessions().requested_projection(sessionId));
    if (restricted !== previous) deliveryNarrowing.set(previous, restricted);
    hostedDelivery.add(key);
  }

  function eligible_projection(sessionId: LocusSessionId, effective: LocusEffectiveProjection): LocusEffectiveProjection {
    const ordinary = sessions().ordinary_scope(sessionId);
    const selectedDelivery = closed_delivery(ordinary);
    if ((ordinary !== undefined && ordinary_action_qualification(sessionId, ordinary) === undefined)
      || (selectedDelivery?.discloseEvents === false && effective.hasSystemFeature("interactions"))) {
      // An ended ordinary relationship can receive an empty recovery cut but cannot rejoin.
      const empty = normalize_locus_effective_projection(projectionPolicy, { libraries: [] });
      if (empty instanceof Promise) throw new Error("Empty graph grant cannot require application authorization.");
      return empty;
    }
    const key = sessions().key(sessionId);
    return key !== undefined && hostedDelivery.has(key) ? hosted_delivery_projection(effective) : effective;
  }

  function create_session(request: LocusRequestedProjection,
    creation: import("../../types/locus.types.js").LocusSessionCreateOptions = {},
    ordinary?: OrdinaryDocumentAcquisition, signal = session_signal()): Promise<Readonly<{ sessionId: LocusSessionId; key: object }>> {
    if (typeof creation !== "object" || creation === null || Array.isArray(creation)
      || Reflect.ownKeys(creation).some(key => key !== "resumable" && key !== "connection")
      || (creation.resumable !== undefined && typeof creation.resumable !== "boolean")) {
      return Promise.reject(new LocusProjectionUnavailableError());
    }
    let context: LocusConnectionContext | undefined;
    let requested: LocusRequestedProjection;
    try {
      context = authorization_context_snapshot(creation.connection);
      requested = snapshot_locus_requested_projection(request);
    }
    catch { return Promise.reject(new LocusProjectionUnavailableError()); }
    const resumable = creation.resumable ?? true;
    const requestedCurrent = capture_requested_bindings(requested);
    const scope: OrdinaryDocumentScope | undefined = ordinary === undefined ? undefined : Object.freeze({
      document: ordinary.selected.name, documentBinding: ordinary.selected.binding,
      deliveryScope: ordinary.deliveryScope, applicationIdentity: ordinary.applicationIdentity, issuerCurrent: ordinary.issuerCurrent,
      credentialContext: ordinary.credentialContext, access: ordinary.access, withholdEvents: ordinary.withholdEvents,
      localExecution: ordinary.localExecution,
      onLocalActionOmitted: ordinary.onLocalActionOmitted, onEventOmitted: ordinary.onEventOmitted,
    });
    return locus.run_exclusive(async () => {
      if (disposed) throw new LocusProjectionUnavailableError();
      signal.throwIfAborted();
      const selectionCurrent = () => requestedCurrent()
        && (scope === undefined || (scope.issuerCurrent?.() !== false && document_binding_current(scope.document, scope.documentBinding)));
      if (!selectionCurrent()) throw new LocusProjectionUnavailableError();
      const decision = normalize_locus_effective_projection(projectionPolicy, requested, context, scope);
      const effective = await (decision instanceof Promise ? await_hosted_authorization(decision, signal) : decision);
      if (disposed) throw new LocusProjectionUnavailableError();
      signal.throwIfAborted();
      if (!selectionCurrent() || (scope !== undefined && !effective.includesLibrary(scope.document))) {
        throw new LocusProjectionUnavailableError();
      }
      const sessionId = next_session_id();
      signal.throwIfAborted();
      if (!selectionCurrent()) throw new LocusProjectionUnavailableError();
      const created = sessions().create(sessionId, resumable, undefined, context, effective, requested, scope, ordinary?.issueCredential);
      if (!created.ok || sessions().projection(sessionId) !== effective) throw new LocusProjectionUnavailableError();
      const key = sessions().key(sessionId);
      if (key === undefined) throw new LocusProjectionUnavailableError();
      if (signal.aborted) {
        sessions().revoke_initial(sessionId, key);
        signal.throwIfAborted();
      }
      return { sessionId, key };
    });
  }

  function update_projection(sessionId: LocusSessionId, request: LocusRequestedProjection,
    context?: LocusConnectionContext, expectedKey?: object): Promise<Readonly<{
    changed: boolean; sequence: number; digest: string; authorityRev: number;
  }>> {
    let suppliedContext: LocusConnectionContext | undefined;
    let requested: LocusRequestedProjection;
    const enteredConnection = [...connections].find((candidate) => candidate.sessionId === sessionId
      && candidate.sessionEpoch !== undefined && !candidate.closed
      && !candidate.fenced && sessions().is_active(sessionId, candidate.sessionEpoch));
    try {
      suppliedContext = authorization_context_snapshot(context);
      requested = snapshot_locus_requested_projection(request);
      const ordinary = sessions().ordinary_scope(sessionId);
      if (ordinary !== undefined) requested = Object.freeze({ ...requested,
        libraries: Object.freeze(requested.libraries.filter(name => name === ordinary.document
          || ordinary.localExecution?.offer.inputs.includes(name))),
        ...(ordinary.withholdEvents ? { systemFeatures: Object.freeze([]) } : {}) });
    } catch { return Promise.reject(new LocusProjectionUnavailableError()); }
    const requestedCurrent = capture_requested_bindings(requested);
    return locus.run_exclusive(async () => {
      if (disposed || !requestedCurrent() || !sessions().allows_requested_libraries(sessionId, requested.libraries)
        || (expectedKey !== undefined && sessions().key(sessionId) !== expectedKey)) throw new LocusProjectionUnavailableError();
      const connection = [...connections].find((candidate) => candidate.sessionId === sessionId
        && candidate.sessionEpoch !== undefined && !candidate.closed
        && !candidate.fenced && sessions().is_active(sessionId, candidate.sessionEpoch));
      if (connection !== enteredConnection) throw new LocusProjectionUnavailableError();
      const enteredProjection = sessions().projection(sessionId);
      const retainedEpoch = sessions().epoch(sessionId);
      const hasTransport = () => [...connections].some(candidate => candidate.sessionId === sessionId
        && candidate.sessionEpoch !== undefined && !candidate.closed && !candidate.fenced
        && sessions().is_active(sessionId, candidate.sessionEpoch));
      const serverOwned = !hasTransport() && sessions().server_owned(sessionId);
      const attachedCapability = connection !== undefined && expectedKey !== undefined;
      const serverContext = sessions().server_context(sessionId);
      if (serverOwned && suppliedContext !== undefined && suppliedContext.principalId !== serverContext?.principalId) {
        throw new LocusProjectionUnavailableError();
      }
      const disconnected = connection === undefined && suppliedContext !== undefined
        && sessions().disconnected_with_principal(sessionId, suppliedContext);
      if (enteredProjection === undefined || (!serverOwned && !disconnected && (connection === undefined
        || connection.effectiveProjection !== enteredProjection || (!attachedCapability && connection.subscription.recoveryId === undefined)
        || connection.sessionEpoch === undefined))) {
        throw new LocusProjectionUnavailableError();
      }
      const epoch = connection?.sessionEpoch;
      const attachedContext = connection?.graphContext;
      const authorizationContext = connection === undefined ? suppliedContext ?? serverContext
        : attachedContext ?? authorization_context_snapshot(connection.context);
      const authorized = await normalize_locus_effective_projection(projectionPolicy, requested, authorizationContext,
        sessions().ordinary_scope(sessionId));
      const current = sessions().projection(sessionId);
      // The first delivery claim can narrow this exact grant during an async
      // authorizer. That change must not discard a pending authority withdrawal.
      const previous = serverOwned && current !== undefined && deliveryNarrowing.get(enteredProjection) === current
        ? current : enteredProjection;
      if (sessions().projection(sessionId) !== previous || sessions().epoch(sessionId) !== retainedEpoch
        || (expectedKey !== undefined && sessions().key(sessionId) !== expectedKey)
        || (serverOwned ? !sessions().server_owned(sessionId) || hasTransport()
            || authorizationContext?.principalId !== serverContext?.principalId
            || !sessions().principal_matches(sessionId, authorizationContext)
          : disconnected ? suppliedContext === undefined || !sessions().disconnected_with_principal(sessionId, suppliedContext)
          : connection === undefined || epoch === undefined || !attachment_current(connection, sessionId, epoch)
            || (!attachedCapability && connection.subscription.recoveryId === undefined) || connection.effectiveProjection !== previous
            || connection.graphContext !== attachedContext
            || !sessions().principal_matches(sessionId, authorizationContext))) {
        throw new LocusProjectionUnavailableError();
      }
      // Delivery can claim the Session while application authorization is pending.
      const next = eligible_projection(sessionId, authorized);
      const added = next.libraries.filter((entry) => !previous.includesLibrary(entry.name));
      const contraction = previous.libraries.some((entry) => !next.includesLibrary(entry.name))
        || previous.systemFeatures.some((feature) => !next.hasSystemFeature(feature))
        || previous.writableDocuments.some((name) => !next.canAuthorDocument(name))
        || previous.initializerDigest !== next.initializerDigest;
      const reconcile = JSON.stringify(previous.systemFeatures) !== JSON.stringify(next.systemFeatures)
        || added.some((entry) => entry.mode === "document");
      const currentSequence = sessions().projection_sequence(sessionId);
      if (currentSequence === undefined) throw new LocusProjectionUnavailableError();
      if (next.compositionDigest === previous.compositionDigest) {
        sessions().update_projection(sessionId, previous, next, requested);
        if (connection !== undefined && !connection.graphQualified && connection.subscription.recoveryId === undefined) {
          install_graph_qualification(connection, previous, authorizationContext, true);
        }
        return Object.freeze({ changed: false, sequence: currentSequence,
          digest: previous.digest, authorityRev: locus.rev });
      }
      if (disconnected || serverOwned || connection === undefined || !connection.subscription.live || contraction
        || uses_closed_delivery(sessions().ordinary_scope(sessionId))) {
        const sequence = sessions().update_projection(sessionId, previous, next, requested);
        if (connection !== undefined) {
          const hasFeed = connection.subscription.recoveryId !== undefined;
          install_graph_qualification(connection, next, authorizationContext, !hasFeed);
          if (hasFeed) invalidate_feed(connection, "LOCUS_SYNC_GRANT_CHANGED");
        }
        return Object.freeze({ changed: true, sequence, digest: next.digest, authorityRev: locus.rev });
      }
      if (connection === undefined || connection.subscription.recoveryId === undefined) throw new LocusProjectionUnavailableError();
      const sequence = sessions().update_projection(sessionId, previous, next, requested);
      install_graph_qualification(connection, next, authorizationContext, false);
      try {
        const snapshot = reconcile || added.length > 0
          ? capture_selected_authority_projection_snapshot(map, next, true, event_projection(sessionId)) : undefined;
        const topology = snapshot === undefined || reconcile ? undefined : projection_change_topology(added, snapshot);
        const event: LocusHostedProjectionChange = Object.freeze({
          type: "projection-change", id: connection.subscription.recoveryId,
          logicalMapId: locus.logicalMapId, incarnationId: locus.incarnationId,
          authorityRev: locus.rev, sequence,
          previousDigest: previous.digest, projectionDigest: next.digest,
          registryDigest: projected_registry_digest(next),
          libraries: next.libraries,
          systemFeatures: next.systemFeatures, writableDocuments: next.writableDocuments,
          local: next.local, initializerDigest: next.initializerDigest,
          ...(reconcile ? { reconciliation: snapshot } : topology === undefined ? {} : { topology }),
        });
        if (encoded_bytes(event) + MAX_PUBLICATION_ENVELOPE_RESERVE_BYTES > (reconcile ? HOSTED_MAX_SNAPSHOT_BYTES : maxWireBytes)) {
          invalidate_feed(connection, "LOCUS_SYNC_GRANT_CHANGED");
        } else enqueue_sync(connection, event);
      } catch { invalidate_feed(connection, "LOCUS_SYNC_GRANT_CHANGED"); }
      return Object.freeze({ changed: true, sequence, digest: next.digest, authorityRev: locus.rev });
    });
  }

  function projected_live_output(connection: HostedAttachment, event: LocusLiveProjectedEvent, effective: LocusEffectiveProjection) {
    const id = connection.subscription.recoveryId;
    if (id === undefined) throw new Error("Live publication has no feed identity.");
    return projected_output(id, event, effective,
      connection.sessionId === undefined ? 0 : sessions().projection_sequence(connection.sessionId) ?? 0);
  }

  function projected_output(id: string, event: LocusLiveProjectedEvent, effective: LocusEffectiveProjection,
    projectionSequence: number) {
    return event.kind === "progress"
      ? Object.freeze({ type: "progress" as const, id, projectionSequence, projectionDigest: effective.digest,
        progress: event.progress })
      : Object.freeze({ type: "commit" as const, id, projectionSequence, projectionDigest: effective.digest,
        commit: Object.freeze({
        format: LOCUS_LIVE_PROJECTED_WIRE_FORMAT,
        logicalMapId: effective.authority.logicalMapId,
        incarnationId: effective.authority.incarnationId,
        registryDigest: event.commit.registryDigest,
        commit: event.commit,
      }) });
  }

  function close_failed_publication(connection: HostedAttachment,
    subscription = connection.subscription): void {
    if (connection.closed || connection.subscription !== subscription) return;
    end_subscription(connection, subscription, new Error("Locus synchronization subscription failed."));
  }

  function invalidate_feed(connection: HostedAttachment, code: LocusSynchronizationInvalidation["code"]): void {
    end_subscription(connection, connection.subscription, new LocusSynchronizationInvalidation(code));
  }

  function enqueue_sync(connection: HostedAttachment, output: LocusOrderedSynchronizationOutput, bytes = encoded_bytes(output)): void {
    const subscription = connection.subscription;
    if (subscription.sink === undefined) return;
    if (subscription.queuedBytes + subscription.pendingLiveBytes + bytes > MAX_SYNCHRONIZATION_BUFFER_BYTES) {
      invalidate_feed(connection, "LOCUS_SYNC_FEED_OVERFLOW");
      return;
    }
    subscription.queuedBytes += bytes;
    subscription.queue.push(Object.freeze({ output, bytes }));
    const drain = (): void => {
      if (subscription.draining || connection.subscription !== subscription || subscription.sink === undefined) return;
      while (subscription.queue.length > 0 && connection.subscription === subscription && subscription.sink !== undefined) {
        const queued = subscription.queue.shift()!;
        let delivery: void | Promise<void>;
        try { delivery = subscription.sink(queued.output); }
        catch { close_failed_publication(connection, subscription); return; }
        if (connection.subscription !== subscription) return;
        if (delivery !== undefined) {
          subscription.draining = true;
          void Promise.resolve(delivery).then(() => {
            if (connection.subscription !== subscription) return;
            subscription.queuedBytes -= queued.bytes;
            subscription.draining = false;
            drain();
          }, () => close_failed_publication(connection, subscription));
          return;
        }
        subscription.queuedBytes -= queued.bytes;
      }
    };
    drain();
  }

  function dispose_sessions(): void {
    if (sessionsClosed) return;
    sessionsClosed = true;
    sessionAdmission?.abort(new LocusProjectionUnavailableError());
    sessionStore?.dispose();
  }

  function dispose_authority(cause?: Error): void {
    if (disposed) return;
    disposed = true;
    const failures: unknown[] = [];
    const release = (cleanup: () => void) => {
      try { cleanup(); } catch (error) { failures.push(error); }
    };
    release(() => release_application(applicationOwner));
    for (const connection of connections) release(() => close_attachment(connection, cause));
    release(dispose_receipts);
    release(dispose_sessions);
    release(stopWire);
    changedAt.clear();
    eventsChangedAt.clear();
    // The aggregate retains its management claim after a failed installation.
    release(locus.dispose);
    if (failures.length === 1) throw failures[0];
    if (failures.length > 1) throw new AggregateError(failures, "Locus authority cleanup failed.");
  }

  type FiniteRejection = Omit<Extract<LocusFiniteOperationOutcome, { type: "session-rejected" }>, "code">
    & Readonly<{ code: string }>;

  function settle_operation(connection: HostedAttachment, outcome: LocusFiniteOperationOutcome | FiniteRejection): void {
    const id = outcome.id;
    if (connection.closed || id === undefined) return;
    const pending = connection.pendingFinite.get(id);
    if (pending === undefined) return;
    connection.pendingFinite.delete(id);
    // Projection and status policy also use this existing rejection frame.
    pending.resolve(outcome as LocusFiniteOperationOutcome);
  }

  function attachment_current(connection: HostedAttachment, sessionId: string, epoch: number): boolean {
    return !connection.closed
      && !connection.fenced
      && connection.sessionId === sessionId
      && connection.sessionEpoch === epoch
      && sessions().is_active(sessionId, epoch);
  }

  function recovery_attachment_current(connection: HostedAttachment, recovery: HostedRecoveryAttachment): boolean {
    return connection.subscription === recovery.subscription
      && connection.subscription.recoveryId === recovery.id
      && attachment_current(connection, recovery.sessionId, recovery.epoch);
  }

  function recovery_delivery_current(connection: HostedAttachment, recovery: HostedRecoveryAttachment): boolean {
    return connection.subscription.recovering && recovery_attachment_current(connection, recovery)
      && sessions().projection(recovery.sessionId) === recovery.projection
      && connection.effectiveProjection === recovery.projection;
  }

  function release_opening(subscription: HostedSynchronizationSubscription): void {
    subscription.recovering = false;
    subscription.pendingLive.length = 0;
    subscription.pendingLiveBytes = 0;
    const release = subscription.releaseRecoveryActivity;
    subscription.releaseRecoveryActivity = undefined;
    release?.();
  }

  function end_subscription(connection: HostedAttachment, subscription = connection.subscription, cause?: unknown): void {
    if (connection.subscription !== subscription || connection.endingSubscription) return;
    connection.endingSubscription = true;
    stop_receiving(connection);
    try {
      release_opening(subscription);
      subscription.sink = undefined;
      subscription.queue.length = 0;
      subscription.queuedBytes = 0;
      connection.subscription = empty_subscription();
      const onEnd = subscription.onEnd;
      subscription.onEnd = undefined;
      try { onEnd?.(cause); }
      catch { /* Adapter failure is isolated from authority work. */ }
    }
    finally { connection.endingSubscription = false; }
  }

  function reject(connection: HostedAttachment, code: string, message: string, id: string): void {
    enqueue_sync(connection, Object.freeze({
      type: "synchronization-failure",
      id,
      error: Object.freeze({ code, message, cause: Object.freeze({ id }) }),
    }));
  }

  async function recover(connection: HostedAttachment, request: LocusHostedAggregateSynchronizationRequest,
    feedContext?: LocusConnectionContext): Promise<void> {
    const subscription = connection.subscription;
    if (utf8_bytes(request.id) > MAX_RECOVERY_REQUEST_ID_BYTES || request.id.length === 0) {
      close_failed_publication(connection);
      return;
    }
    if (request.logicalMapId !== locus.logicalMapId) {
      reject(connection, "LOCUS_SYNC_INVALID_TARGET", "Hosted synchronization target is incompatible.", request.id);
      return;
    }
    if (feedContext !== undefined && feedContext.principalId !== connection.context?.principalId) {
      reject(connection, "LOCUS_PROJECTION_UNAVAILABLE", "Current graph authorization is unavailable.", request.id);
      return;
    }
    const binding = bind_session(connection);
    if (!(binding instanceof Promise ? await binding : binding)) {
      if (connection.subscription === subscription) {
        reject(connection, "LOCUS_SESSION_NOT_ATTACHED", "Hosted synchronization requires an active Locus session.", request.id);
      }
      return;
    }
    if (connection.subscription !== subscription || connection.sessionId === undefined || connection.sessionEpoch === undefined) return;
    const sessionId = connection.sessionId;
    const epoch = connection.sessionEpoch;
    let effective: LocusEffectiveProjection;
    try {
      const authorized = qualify_graph(connection, subscription, feedContext);
      effective = authorized instanceof Promise ? await authorized : authorized;
    } catch {
      if (connection.subscription === subscription && attachment_current(connection, sessionId, epoch)) {
        reject(connection, "LOCUS_PROJECTION_UNAVAILABLE", "Current graph authorization is unavailable.", request.id);
      }
      return;
    }
    if (connection.subscription !== subscription || !attachment_current(connection, sessionId, epoch)
      || sessions().projection(sessionId) !== effective) return;

    const cutSessionBinding = sessions().binding(sessionId);
    const sequence = sessions().projection_sequence(sessionId);
    if (cutSessionBinding === undefined || sequence === undefined) return;
    const cursor = request.cursor;
    const digest = projected_registry_digest(effective);
    const head = locus.rev;
    if (((cursor?.initialInitializerDigest !== undefined || cursor?.initialStateFingerprint !== undefined)
      && cursor.initialSessionBinding === undefined)
      || (cursor?.initialSessionBinding !== undefined && cursor.initialSessionBinding !== cutSessionBinding)) {
      reject(connection, "LOCUS_SESSION_NOW_BINDING_MISMATCH", "Transferred current state belongs to a different retained session.", request.id);
      return;
    }
    const sameSession = cursor?.cutSessionBinding === cutSessionBinding || cursor?.initialSessionBinding === cutSessionBinding;
    const sameIncarnation = cursor?.incarnationId === locus.incarnationId;
    if (cursor !== undefined && sameSession && sameIncarnation && cursor.lastAppliedRev > head) {
      reject(connection, "REVISION_AHEAD_OF_AUTHORITY", "Hosted synchronization cursor is ahead of authority.", request.id);
      return;
    }
    let reason: HostedReconcileReason | undefined;
    if (cursor === undefined) reason = "no_usable_revision";
    else if (!sameIncarnation) reason = "incarnation_mismatch";
    else if (cursor.projectionDigest !== effective.digest
      || (cursor.initialInitializerDigest !== undefined && cursor.initialInitializerDigest !== effective.initializerDigest)
      || (cursor.initialSessionBinding === undefined && cursor.projectionSequence !== sequence)) reason = "projection_changed";
    else if (cursor.registryDigest !== digest) reason = "registry_mismatch";
    else if (!sameSession || cursor.lastAppliedRev !== head) reason = "no_usable_revision";

    const continuityBase = cursor !== undefined && cursor.cutSessionBinding === cutSessionBinding
      && sameIncarnation && cursor.projectionDigest === effective.digest && cursor.projectionSequence === sequence
      && cursor.registryDigest === digest && observedRevision === head && cursor.lastAppliedRev >= continuityFloor
      ? cursor.lastAppliedRev : undefined;
    const untouched = (name: string) => continuityBase !== undefined && (changedAt.get(name) ?? 0) <= continuityBase;
    const eventsUntouched = (name: string) => continuityBase !== undefined && (eventsChangedAt.get(name) ?? 0) <= continuityBase;
    const scope = sessions().ordinary_scope(sessionId);
    const closed = closed_delivery(scope);
    if (closed === undefined && cursor?.closedProfile !== undefined) {
      reject(connection, "LOCUS_SYNC_INVALID_TARGET", "The retained Session was not delivered a closed profile.", request.id);
      return;
    }
    // Reopening standing execution needs a fresh cut unless the initial cursor proves its grant.
    if (isBrowserStandingPlan(closed?.browserLocal) && cursor?.initialSessionBinding === undefined) {
      reason ??= "no_usable_revision";
    }
    let closedCut: ClosedCut | undefined;
    let closedBody: LocusOrderedSynchronizationOutput | undefined;
    let closedBytes: number | undefined;
    let profile = closed?.profile;
    if (scope !== undefined && closed !== undefined && document_binding_current(scope.document, scope.documentBinding)) {
      const makeCut = (candidate: NonNullable<typeof profile>) => {
        const cut = closed.publication.publishClosedCut(aggregate, effective, ordinary_events(sessionId), digest, request.id, sequence,
          closed.pin, candidate, closed.browserLocal);
        const eventSource = aggregate.iteratorEventSources()?.get(scope.document);
        const continuous = untouched(scope.document) && (!cut.grant.disclose || eventsUntouched(scope.document))
          && (eventSource === undefined || untouched(eventSource))
          && (closed.browserLocal === undefined || !("query" in closed.browserLocal)
            || closed.browserLocal.query?.inputs.every(input => input.libraries.every(untouched)) !== false)
          && candidate === cursor?.closedProfile;
        const output = Object.freeze({ type: "closed-cut" as const, id: request.id, cut: cut.cut, grant: cut.grant,
          ...(continuous ? { continuous: true as const } : {}) });
        const bytes = prepare_closed_graph_record(output, HOSTED_MAX_SNAPSHOT_BYTES);
        if (bytes === undefined) throw new Error("Closed cut exceeds the recovery ceiling.");
        closedCut = cut;
        closedBody = output;
        closedBytes = bytes;
      };
      const preferred = closed.promotionRequested ? "exact" : closed.profile;
      try { makeCut(preferred); profile = preferred; }
      catch (cause) {
        const alternate = preferred === "exact" && closed.profile === "compact" ? "compact"
          : preferred === "compact" && closed.publication.exceedsCompactDocumentProfile(cause) ? "exact" : undefined;
        if (alternate !== undefined) {
          try { makeCut(alternate); profile = alternate; } catch { /* Qualify the incompatibility below. */ }
        }
      }
    }
    if (closed !== undefined && (closedCut === undefined || profile !== (cursor?.closedProfile ?? "compact")
      || (cursor?.initialSessionBinding !== undefined
        && cursor.initialStateFingerprint !== (standingRecoveryFingerprint(closedCut.grant, closedCut.seal) ?? closedCut.seal)))) {
      reason ??= "no_usable_revision";
    }
    let snapshot: AuthorityProjectionSnapshot | undefined;
    if (closed === undefined && (reason !== undefined || cursor?.initialSessionBinding !== undefined || cursor?.initialStateFingerprint !== undefined)) {
      try {
        snapshot = capture_selected_authority_projection_snapshot(map, effective, true, event_projection(sessionId));
      } catch {
        reject(connection, "LOCUS_SYNC_CUT_FAILED", "Current authorized state could not be captured within the transfer contract.", request.id);
        return;
      }
      if (snapshot.revision !== head) throw new Error("Hosted snapshot cut disagrees with the authority revision.");
      if (reason === undefined && (cursor?.initialStateFingerprint === undefined
        || cursor.initialInitializerDigest === undefined
        || cursor.initialStateFingerprint !== authority_projection_state_fingerprint_internal(snapshot, true))) {
        reason = "no_usable_revision";
      }
    }
    const plan = Object.freeze({
      type: "recovery-plan" as const,
      id: request.id,
      logicalMapId: locus.logicalMapId,
      incarnationId: locus.incarnationId,
      registryDigest: digest,
      projectionDigest: effective.digest,
      cutSessionBinding,
      initializerDigest: effective.initializerDigest,
      ...(profile === undefined ? {} : { closedProfile: profile, liveRecordLimit: maxWireBytes }),
      ...(sequence === 0 ? {} : { projectionSequence: sequence }),
      headRev: head,
      ...(reason === undefined ? { outcome: "current" as const } : { outcome: "reconcile" as const, reason }),
    });
    let body: LocusOrderedSynchronizationOutput | undefined;
    if (closed !== undefined && reason !== undefined) {
      body = closedBody;
      if (body === undefined) {
        enqueue_sync(connection, plan);
        if (connection.subscription === subscription && attachment_current(connection, sessionId, epoch)
          && sessions().projection(sessionId) === effective) {
          enqueue_sync(connection, Object.freeze({ type: "closed-incompatible", id: request.id }));
        }
        return;
      }
    } else if (reason !== undefined && snapshot !== undefined) {
      const continuingLibraries = snapshot.libraries.filter(entry => untouched(entry.name)).map(entry => entry.name);
      const continuingEvents = effective.hasSystemFeature("interactions")
        ? snapshot.libraries.filter(entry => entry.mode === "document" && eventsUntouched(entry.name)).map(entry => entry.name)
        : [];
      body = Object.freeze({ type: "recovery-snapshot", id: request.id, snapshot, local: effective.local,
        ...(continuingLibraries.length === 0 ? {} : { continuingLibraries: Object.freeze(continuingLibraries) }),
        ...(continuingEvents.length === 0 ? {} : { continuingEvents: Object.freeze(continuingEvents) }) });
      if (encoded_bytes(body) + MAX_PUBLICATION_ENVELOPE_RESERVE_BYTES > HOSTED_MAX_SNAPSHOT_BYTES) {
        reject(connection, "LOCUS_SYNC_CUT_TOO_LARGE", "Current authorized state exceeds the transfer limit.", request.id);
        return;
      }
    }
    if (connection.subscription !== subscription || !attachment_current(connection, sessionId, epoch)
      || sessions().projection(sessionId) !== effective) return;

    // No await separates the installed cut from eligibility for its successors.
    const activeRecovery = Object.freeze({ id: request.id, sessionId, epoch, projection: effective, subscription });
    subscription.cutRevision = head;
    if (closedCut !== undefined) {
      const { grant, opening, seal, scoped, profile, heldBrowserLocal, occurrenceEvents, eventPlacements, eventOrigins } = closedCut;
      if (closed !== undefined) { closed.profile = profile; delete closed.promotionRequested; }
      subscription.closedPosition = { grant, opening, seal, scoped, profile, ...(heldBrowserLocal && {heldBrowserLocal}), ...(occurrenceEvents === undefined ? {} : {occurrenceEvents}),
        ...(eventPlacements === undefined ? {} : {eventPlacements, eventOrigins}) };
    }
    subscription.recovering = true;
    (recipients ??= new Set()).add(connection);
    const activity = internal?.acquireRecoveryActivity?.();
    if (!recovery_delivery_current(connection, activeRecovery)) {
      activity?.();
      return;
    }
    subscription.releaseRecoveryActivity = activity;
    await internal?.afterRecoveryCut?.();
    if (!recovery_delivery_current(connection, activeRecovery)) return;
    enqueue_sync(connection, plan);
    if (!recovery_delivery_current(connection, activeRecovery)) return;
    if (body !== undefined) enqueue_sync(connection, body, closedBytes);
    if (!recovery_delivery_current(connection, activeRecovery)) return;
    await internal?.beforeRecoveryCaughtUp?.();
    if (!recovery_delivery_current(connection, activeRecovery)) return;
    enqueue_sync(connection, Object.freeze({
      type: "recovery-caught-up",
      id: request.id,
      logicalMapId: locus.logicalMapId,
      incarnationId: locus.incarnationId,
      registryDigest: digest,
      projectionDigest: effective.digest,
      ...(sequence === 0 ? {} : { projectionSequence: sequence }),
      throughRev: head,
    }));
    if (!recovery_delivery_current(connection, activeRecovery)) return;
    await internal?.afterRecoveryCaughtUp?.();
    if (!recovery_delivery_current(connection, activeRecovery)) return;
    while (subscription.pendingLive.length > 0) {
      const pending = subscription.pendingLive.shift()!;
      subscription.pendingLiveBytes -= pending.bytes;
      enqueue_sync(connection, pending.output, pending.bytes);
      if (!recovery_delivery_current(connection, activeRecovery)) return;
    }
    subscription.live = true;
    release_opening(subscription);
  }

  function reject_pending(connection: HostedAttachment, message: string): void {
    for (const pending of connection.pendingFinite.values()) pending.reject(new Error(message));
    connection.pendingFinite.clear();
  }

  function session_attachment(connection: HostedAttachment): Readonly<{ fence: (sessionId: string, epoch: number, revoked?: true) => void }> {
    return Object.freeze({
      fence(sessionId, epoch, revoked): void {
        if (connection.sessionId !== sessionId || connection.sessionEpoch !== epoch || connection.fenced) return;
        connection.fenced = true;
        try {
          connection.notice(revoked
            ? Object.freeze({ type: "session-ended", id: "session-revoked", sessionId, epoch })
            : Object.freeze({ type: "session-fenced", sessionId, epoch, code: "LOCUS_SESSION_ATTACHMENT_FENCED" }));
        } catch { /* Adapter notice failure does not prevent fencing. */ }
        finally {
          connection.firstFeedDecision = undefined;
          connection.graphDecision = undefined;
          end_subscription(connection);
          reject_pending(connection, "Locus attachment fenced.");
        }
      },
    });
  }

  /** Implicit endpoint binding and explicit session creation use the same admission. */
  function create_attached_session(connection: HostedAttachment, resumable: boolean, scope?: LocusRequestedProjection):
    CreatedSession | "occupied" | "projection" | "unavailable" | Promise<CreatedSession | "projection" | "unavailable"> {
    if (connection.sessionId !== undefined || connection.establishing) return "occupied";
    if (connection.deliveryScope !== undefined) return "unavailable";
    connection.establishing = true;
    let context: LocusConnectionContext | undefined;
    let requested: LocusRequestedProjection | undefined;
    try {
      context = authorization_context_snapshot(connection.context);
      requested = scope === undefined ? undefined : snapshot_locus_requested_projection(scope);
    } catch {
      connection.establishing = false;
      return "projection";
    }

    function authorize(canRequalify: boolean): CreatedSession | "projection" | "unavailable"
      | Promise<CreatedSession | "projection" | "unavailable"> {
      const registry = projectionPolicy.registry;
      const fail = (reason: "projection" | "unavailable") => {
        connection.establishing = false;
        return reason;
      };
      const finish = (effective: LocusEffectiveProjection): ReturnType<typeof authorize> => {
        if (connection.closed || connection.fenced || disposed || !requestedCurrent()) return fail("unavailable");
        if (projectionPolicy.registry !== registry) return canRequalify ? authorize(false) : fail("projection");
        try {
          const created = sessions().create(next_session_id(), resumable, session_attachment(connection),
            context, effective, requested);
          if (!created.ok) return "unavailable";
          if (connection.closed || connection.fenced || disposed || created.value.epoch !== 1) {
            if (created.value.epoch === 1) sessions().revoke(created.value.sessionId);
            return "unavailable";
          }
          connection.sessionId = created.value.sessionId;
          connection.sessionEpoch = created.value.epoch;
          connection.sessionResumable = created.value.resumable;
          install_graph_qualification(connection, effective, context, true);
          return created.value;
        } finally {
          connection.establishing = false;
        }
      };
      let projection: LocusEffectiveProjection | Promise<LocusEffectiveProjection>;
      try { projection = normalize_locus_effective_projection(projectionPolicy, requested, context); }
      catch { return fail("projection"); }
      return projection instanceof Promise ? projection.then(finish, () => fail("projection")) : finish(projection);
    }
    const requestedCurrent = capture_requested_bindings(requested);
    return authorize(true);
  }

  function bind_session(connection: HostedAttachment): boolean | Promise<boolean> {
    if (connection.sessionId !== undefined) {
      return !connection.establishing && connection.sessionEpoch !== undefined
        && attachment_current(connection, connection.sessionId, connection.sessionEpoch);
    }
    const created = create_attached_session(connection, false);
    return created instanceof Promise ? created.then(value => typeof value !== "string") : typeof created !== "string";
  }

  function session_create(connection: HostedAttachment, request: Extract<HostedRequest, { type: "session-create" }>): void | Promise<void> {
    const finish = (created: CreatedSession | "occupied" | "projection" | "unavailable"): void => {
      if (connection.closed || connection.fenced) return;
      if (typeof created === "string" || created.credential === undefined) {
        const code = created === "projection" ? "LOCUS_PROJECTION_UNAVAILABLE" : "LOCUS_SESSION_NOT_ATTACHED";
        const message = created === "occupied" ? "This transport already owns a Locus session."
          : created === "projection" ? "Requested client projection is unavailable."
          : "Locus could not create a resumable session.";
        settle_operation(connection, Object.freeze({ type: "session-rejected", id: request.id, code, message }));
        return;
      }
      settle_operation(connection, Object.freeze({
        type: "session-created",
        id: request.id,
        sessionId: created.sessionId,
        credential: created.credential,
        epoch: created.epoch,
        logicalMapId: locus.logicalMapId,
        incarnationId: locus.incarnationId,
      }));
    };
    const created = create_attached_session(connection, true, request.projection);
    if (created instanceof Promise) return created.then(finish);
    finish(created);
  }

  /** Commit a graph grant only while the captured session, request and attachment remain current. */
  function refresh_graph_projection(
    connection: HostedAttachment, current: () => boolean, context: LocusConnectionContext | undefined, canRequalify = true,
  ): HostedGraphDecision {
    const sessionId = connection.sessionId;
    const epoch = connection.sessionEpoch;
    if (sessionId === undefined || epoch === undefined || !attachment_current(connection, sessionId, epoch) || !current()) {
      throw new LocusProjectionUnavailableError();
    }
    const previous = sessions().projection(sessionId);
    if (previous === undefined) throw new LocusProjectionUnavailableError();
    const requested = sessions().requested_projection(sessionId);
    const registry = projectionPolicy.registry;
    let capturedContext: LocusConnectionContext | undefined;
    const finish = (next: LocusEffectiveProjection | undefined): ReturnType<typeof refresh_graph_projection> => {
      if (!attachment_current(connection, sessionId, epoch) || !current()) throw new LocusProjectionUnavailableError();
      if (projectionPolicy.registry !== registry || sessions().projection(sessionId) !== previous
        || sessions().requested_projection(sessionId) !== requested) {
        if (!canRequalify) throw new LocusProjectionUnavailableError();
        return refresh_graph_projection(connection, current, capturedContext, false);
      }
      // This completed decision can also end ordinary participation by withdrawing its Document.
      const decided = next ?? normalize_locus_effective_projection(projectionPolicy, { libraries: [] });
      if (decided instanceof Promise) throw new Error("Empty graph grant cannot require application authorization.");
      sessions().update_projection(sessionId, previous, eligible_projection(sessionId, decided), requested);
      const effective = sessions().projection(sessionId);
      if (effective === undefined) throw new LocusProjectionUnavailableError();
      connection.effectiveProjection = effective;
      connection.graphContext = capturedContext;
      connection.graphQualified = true;
      return Object.freeze({ effective, registry, authorized: next !== undefined });
    };
    let normalized: LocusEffectiveProjection | Promise<LocusEffectiveProjection>;
    try {
      capturedContext = authorization_context_snapshot(context);
      normalized = normalize_locus_effective_projection(projectionPolicy, requested, capturedContext, sessions().ordinary_scope(sessionId));
    } catch { return finish(undefined); }
    return normalized instanceof Promise ? normalized.then(finish, () => finish(undefined)) : finish(normalized);
  }

  function install_graph_qualification(connection: HostedAttachment, effective: LocusEffectiveProjection,
    context: LocusConnectionContext | undefined, forFirstFeed: boolean): void {
    connection.graphAuthorityGeneration++;
    connection.effectiveProjection = effective;
    connection.graphContext = context;
    connection.graphQualified = true;
    connection.graphDecision = undefined;
    connection.firstFeedDecision = forFirstFeed
      ? Object.freeze({ effective, registry: projectionPolicy.registry, authorized: true }) : undefined;
  }

  function start_graph_qualification(connection: HostedAttachment, current: () => boolean,
    context: LocusConnectionContext | undefined): HostedGraphDecision {
    const generation = ++connection.graphAuthorityGeneration;
    connection.graphQualified = false;
    connection.graphDecision = undefined;
    const decision = refresh_graph_projection(connection, () => connection.graphAuthorityGeneration === generation && current(), context);
    if (connection.graphAuthorityGeneration === generation) connection.graphDecision = decision;
    // No graph consumer is required on an endpoint-only attachment.
    if (decision instanceof Promise) void decision.catch(() => {
      if (connection.graphAuthorityGeneration === generation) connection.graphDecision = undefined;
    });
    return decision;
  }

  function qualify_graph(connection: HostedAttachment, subscription: HostedSynchronizationSubscription,
    feedContext?: LocusConnectionContext): LocusEffectiveProjection | Promise<LocusEffectiveProjection> {
    const first = connection.firstFeedDecision;
    connection.firstFeedDecision = undefined;
    const metadata = feedContext?.attachment;
    // An independently supplied mutable object does not prove equivalent policy input.
    const sameContext = feedContext === undefined || ((metadata === null
      || (typeof metadata !== "object" && typeof metadata !== "function"))
      && Object.is(metadata, connection.context?.attachment));
    const current = () => connection.subscription === subscription;
    const requireAuthorization = ({ effective, authorized }: HostedGraphQualification) => {
      if (!authorized || !current()) throw new LocusProjectionUnavailableError();
      return effective;
    };
    const fresh = () => {
      const refreshed = start_graph_qualification(connection, current, feedContext ?? connection.context);
      return refreshed instanceof Promise ? refreshed.then(requireAuthorization) : requireAuthorization(refreshed);
    };
    if (!sameContext || first === undefined) return fresh();
    const confirm = (decision: HostedGraphQualification) => {
      if (!current()) throw new LocusProjectionUnavailableError();
      return decision.registry === projectionPolicy.registry && decision.effective === connection.effectiveProjection
        ? requireAuthorization(decision) : fresh();
    };
    return first instanceof Promise ? first.then(confirm) : confirm(first);
  }

  function session_attach(connection: HostedAttachment, request: Extract<HostedRequest, { type: "session-attach" }>): void {
    if (connection.closed || connection.fenced) return;
    if (Object.prototype.hasOwnProperty.call(request, "projection")) {
      settle_operation(connection, Object.freeze({ type: "session-rejected", id: request.id, code: "LOCUS_SESSION_NOT_ATTACHED", message: "A different projection requires a new Locus session." }));
      return;
    }
    if (connection.sessionId !== undefined || connection.establishing) {
      settle_operation(connection, Object.freeze({ type: "session-rejected", id: request.id, code: "LOCUS_SESSION_NOT_ATTACHED", message: "This transport already owns a Locus session." }));
      return;
    }
    const reservation: { sessionId?: string; epoch?: number } = {};
    connection.establishing = true;
    connection.pendingAttachment = reservation;
    const previousAttachment = session_attachment(connection);
    const attachment = Object.freeze({
      fence: previousAttachment.fence,
      current: () => !connection.closed && !connection.fenced && connections.has(connection)
        && connection.establishing && connection.pendingAttachment === reservation
        && connection.sessionId === undefined,
      committed: (sessionId: string, epoch: number) => {
        reservation.sessionId = sessionId;
        reservation.epoch = epoch;
      },
    });
    let attached: ReturnType<ReturnType<typeof sessions>["reattach"]>;
    try { attached = sessions().reattach(request.credential, attachment, connection.context, connection.deliveryScope); }
    finally {
      connection.pendingAttachment = undefined;
      connection.establishing = false;
    }
    if (!attached.ok) {
      if (!connection.closed) settle_operation(connection, Object.freeze({ type: "session-rejected", id: request.id,
        code: attached.error.code ?? "LOCUS_SESSION_NOT_ATTACHED", message: attached.error.message }));
      return;
    }
    if (connection.closed || connection.fenced || !connections.has(connection)) {
      sessions().detach(attached.value.sessionId, attached.value.epoch);
      return;
    }
    connection.sessionId = attached.value.sessionId;
    connection.sessionEpoch = attached.value.epoch;
    connection.sessionResumable = attached.value.resumable;
    connection.effectiveProjection = attached.value.effectiveProjection;
    settle_operation(connection, Object.freeze({
      type: "session-attached",
      id: request.id,
      sessionId: attached.value.sessionId,
      epoch: attached.value.epoch,
      logicalMapId: locus.logicalMapId,
      incarnationId: locus.incarnationId,
    }));
    if (attachment_current(connection, attached.value.sessionId, attached.value.epoch)) {
      try {
        connection.firstFeedDecision = start_graph_qualification(connection,
          () => attachment_current(connection, attached.value.sessionId, attached.value.epoch), connection.context);
      } catch { /* A subsequent graph opening can qualify independently. */ }
    }
  }

  function session_goodbye(connection: HostedAttachment, request: Extract<HostedRequest, { type: "session-goodbye" }>): void {
    if (connection.sessionId === undefined || connection.sessionEpoch === undefined) {
      settle_operation(connection, Object.freeze({ type: "session-rejected", id: request.id, code: "LOCUS_SESSION_NOT_ATTACHED", message: "This transport does not own a Locus session." }));
      return;
    }
    const sessionId = connection.sessionId;
    const epoch = connection.sessionEpoch;
    const ended = sessions().goodbye(sessionId, epoch);
    if (!ended.ok) {
      settle_operation(connection, Object.freeze({ type: "session-rejected", id: request.id, code: ended.error.code ?? "LOCUS_SESSION_ALREADY_GONE", message: ended.error.message }));
      return;
    }
    settle_operation(connection, Object.freeze({ type: "session-ended", id: request.id, sessionId, epoch }));
    connection.fenced = true;
    end_subscription(connection);
  }

  function session_detach(connection: HostedAttachment, request: Extract<HostedRequest, { type: "session-detach" }>): void {
    if (connection.sessionId === undefined || connection.sessionEpoch === undefined || connection.fenced) {
      settle_operation(connection, Object.freeze({ type: "session-rejected", id: request.id, code: "LOCUS_SESSION_NOT_ATTACHED",
        message: "This transport does not own an active Locus session." }));
      return;
    }
    const sessionId = connection.sessionId;
    const epoch = connection.sessionEpoch;
    end_subscription(connection);
    sessions().detach(sessionId, epoch);
    connection.sessionId = undefined;
    connection.sessionEpoch = undefined;
    connection.sessionResumable = false;
    connection.effectiveProjection = undefined;
    connection.firstFeedDecision = undefined;
    connection.graphDecision = undefined;
    connection.graphQualified = false;
    connection.graphContext = undefined;
    settle_operation(connection, Object.freeze({ type: "session-detached", id: request.id, sessionId, epoch }));
  }

  async function execute_action(admitted: LocusAggregateAdmittedAction): Promise<LocusActionTerminalOutcome> {
    try {
      const { result, completionRev } = await admitted.run();
      seq += 1;
      return Object.freeze({
        state: "succeeded",
        seq,
        completionRev,
        ...(result === undefined ? {} : { result }),
      });
    } catch (cause) {
      const rejection = typeof cause === "object" && cause !== null ? queuedActionRejections.get(cause) : undefined;
      return Object.freeze({
        state: "failed",
        seq,
        completionRev: locus.rev,
        error: Object.freeze({
          code: rejection?.code ?? "LOCUS_ACTION_FAILED",
          message: rejection?.message ?? (admitted.redactExecutionFailure ? "Hosted aggregate action failed."
            : locus_client_error_message(cause, "Hosted aggregate action failed.")),
        }),
      });
    }
  }

  type ApplicationOwner = Readonly<{ binding: LocusApplicationBinding; onClose: () => void }>;
  // Undefined is a virgin slot. A released concrete authority cannot transfer
  // its identity and retained request history to a different application.
  let applicationOwner: ApplicationOwner | null | undefined;
  const makeActionContext = make_locus_action_context(map, () => {
    if (disposed) throw new Error("Disposed Locus authority.");
  });
  const directOrigin: LocusActionOrigin = Object.freeze({ kind: "direct" });

  function release_application(owner: ApplicationOwner | null | undefined): void {
    if (owner == null || owner !== applicationOwner) return;
    applicationOwner = null;
    owner.onClose();
  }

  const application: LocusApplicationPort = Object.freeze({
    bind(binding, onClose) {
      if (disposed || applicationOwner !== undefined) throw new Error("Locus is unavailable for an application binding.");
      const owner = Object.freeze({ binding, onClose });
      applicationOwner = owner;
      return () => release_application(owner);
    },
    async invoke(action, selected) {
      const owner = applicationOwner;
      if (disposed || owner == null || !owner.binding.accepting()) {
        return Object.freeze({
          state: "failed", seq, completionRev: locus.rev,
          error: Object.freeze({
            code: disposed ? "LOCUS_DISPOSED" : "LOCUS_ACTION_FORBIDDEN",
            message: "The application Locus is unavailable.",
          }),
        });
      }
      const identity = selected === undefined || !document_binding_current(selected.name, selected.binding)
        ? undefined : identitiesByName.get(selected.name);
      const releaseBinding = identity === undefined ? undefined : hold_binding(identity);
      const releaseActivity = acquireActionActivity();
      try {
        return await execute_action({
          ok: true,
          payload: undefined,
          run: () => locus.executeAction(writer => {
            if (applicationOwner !== owner) reject_queued_action("LOCUS_ACTION_FORBIDDEN", "The owning application is unavailable.");
            const context = makeActionContext(writer, directOrigin);
            if (selected === undefined) return action.run(context);
            if (!document_binding_current(selected.name, selected.binding)) {
              reject_queued_action("LOCUS_ACTION_FORBIDDEN", "The selected Document is unavailable.");
            }
            return with_action_document(context, selected.name, () => action.run(context));
          }),
        });
      } finally {
        releaseBinding?.();
        releaseActivity();
      }
    },
  });

  const actionAuthority: LocusAggregateActionAuthorityInternals = Object.freeze({
    actionRequests,
    currentSeq: () => seq,
    headRev: () => locus.rev,
    executeAction: execute_action,
    acquireActionActivity,
  });

  function admit_external_action(
    request: LocusClientActionMessage,
    origin: SessionActionOrigin,
    connection: LocusConnectionContext | undefined,
    attachmentCurrent: () => boolean,
    graphQualified: () => boolean,
  ) {
    const document = is_locus_document_action_name(request.name);
    const ordinary = sessions().ordinary_scope(origin.sessionId);
    const owner = !document && (ordinary === undefined || ordinary.applicationIdentity === applicationOwner?.binding.applicationIdentity)
      ? applicationOwner ?? undefined : undefined;
    const key = sessions().key(origin.sessionId);
    let heldSession: LocusHeldActionSession | undefined;
    const current = () => attachmentCurrent()
      && (ordinary === undefined || document_binding_current(ordinary.document, ordinary.documentBinding));
    const remote = { origin, connection, ordinary, attachmentCurrent: current, currentAuthority: () => heldSession?.current() };
    return admit_locus_aggregate_external_action(actionAuthority, {
      message: request,
      ...(ordinary === undefined ? {} : { receiptScope: sessions().binding(origin.sessionId) }),
      ...(connection === undefined ? {} : { connection }),
      attachmentCurrent: current,
      validateAction: () => document && !graphQualified()
        ? Object.freeze({ ok: false, code: "LOCUS_ACTION_FORBIDDEN", message: "Document authoring is unavailable for this session." })
        : validate_action_request(request, remote, owner),
      ...(owner === undefined ? {} : {
        application: {
          isAccepting: () => applicationOwner === owner && owner.binding.accepting(),
          track: owner.binding.track,
          holdSession: () => {
            if (key !== undefined) heldSession = sessions().hold_action(origin.sessionId, key, origin.epoch, connection);
            return heldSession?.release;
          },
        },
      }),
    });
  }

  async function action(connection: HostedAttachment, request: Extract<HostedRequest, { type: "action" }>): Promise<void> {
    const binding = bind_session(connection);
    if (!(binding instanceof Promise ? await binding : binding) || connection.sessionId === undefined || connection.sessionEpoch === undefined) {
      if (!connection.closed && !connection.fenced) settle_operation(connection, Object.freeze({ type: "session-rejected", id: request.id,
        code: "LOCUS_SESSION_NOT_ATTACHED", message: "Locus session attachment is unavailable." }));
      return;
    }
    const capturedSessionId = connection.sessionId;
    const capturedEpoch = connection.sessionEpoch;
    const origin = Object.freeze({
      kind: "session" as const,
      sessionId: capturedSessionId,
      epoch: capturedEpoch,
      resumable: connection.sessionResumable,
    });
    const current = () => attachment_current(connection, capturedSessionId, capturedEpoch);
    if (is_locus_document_action_name(request.name) && !connection.graphQualified) {
      try {
        const qualification = connection.graphDecision ?? start_graph_qualification(connection, current, connection.context);
        if (qualification instanceof Promise) await qualification;
      } catch { /* Document admission rejects an unqualified attachment below. */ }
    }
    const ordinary = sessions().ordinary_scope(capturedSessionId);
    const { response, settled } = await admit_external_action(request, origin, connection.context, current, () => connection.graphQualified);
    if (!current()) return;
    const guard = settled && ordinary !== undefined
      ? ordinary_settlement_guard(connection, capturedSessionId, capturedEpoch, ordinary) : undefined;
    settle_action_outcome(connection, request.id, response, guard);
  }

  function validate_action_request(
    request: Extract<HostedRequest, { type: "action" }>,
    remote?: Readonly<{
      origin: SessionActionOrigin;
      connection: LocusConnectionContext | undefined;
      ordinary: OrdinaryDocumentScope | undefined;
      attachmentCurrent: () => boolean;
      currentAuthority: () => LocusActionSessionAuthority | undefined;
    }>,
    owner?: ApplicationOwner,
  ): LocusAggregateValidatedAction {
    const origin = remote?.origin ?? directOrigin;
    if (disposed) return Object.freeze({ ok: false, code: "LOCUS_DISPOSED", message: "Locus is disposed." });
    try {
      const { payload } = request;
      const admittedPayload = payload === undefined ? undefined : admit_data_input(payload);
      if (is_locus_document_action_name(request.name)) {
        const record = exact_record(admittedPayload?.materialize(), `Hosted document action ${request.name}`);
        const libraryName = required_string(record.library);
        if (origin.kind === "session" && (libraryName === undefined
          || !sessions().projection(origin.sessionId)?.canAuthorDocument(libraryName))) {
          return Object.freeze({ ok: false, code: "LOCUS_ACTION_FORBIDDEN", message: "Document authoring is unavailable for this session." });
        }
        const identity = libraryName === undefined ? undefined : identitiesByName.get(libraryName);
        if (libraryName === undefined || identity === undefined) throw new Error("Hosted document action requires a known library.");
        const selected = map.doc.must(libraryName);
        if (selected.mode !== "document") throw new Error("Hosted document action library is not a document Library.");
        const localPayload: Record<string, unknown> = { ...record };
        delete localPayload.library;
        if (!is_locus_json_value(localPayload)) throw new Error("Hosted document action payload is malformed.");
        const resolution = resolve_locus_document_action(selected, request.name, localPayload);
        if (resolution.kind === "invalid" || resolution.kind === "unavailable") throw new Error(resolution.message);
        if (resolution.kind !== "ready") throw new Error(`Unknown hosted document action ${request.name}.`);
        const normalizedRecord = exact_record(resolution.payload, `Hosted document action ${request.name}`);
        const normalizedCandidate = Object.freeze({ library: libraryName, ...normalizedRecord });
        if (!is_locus_json_value(normalizedCandidate)) throw new Error("Hosted document action payload is not canonical JSON.");
        const normalized: JsonValue = normalizedCandidate;
        const executeDocument = (draft: LocusHostedAggregateStageWriter) => {
          // Check the current grant when authority work starts. Transport detach alone
          // does not cancel an admitted write, but a revoked session or grant does.
          if (identitiesByName.get(libraryName) !== identity) {
            reject_queued_action("LOCUS_ACTION_FORBIDDEN", "The selected Document is unavailable.");
          }
          const projection = origin.kind === "session" ? sessions().projection(origin.sessionId) : undefined;
          if (origin.kind === "session" && (projection === undefined
            || !projection.includesLibrary(libraryName) || !projection.canAuthorDocument(libraryName))) {
            throw new Error("Document authoring is unavailable for this session.");
          }
          const target = draft.doc.must(libraryName);
          if (!("graph" in target)) throw new Error("Hosted document action library is not a document Library.");
          const actionTarget = document_action_target(target, aggregate, identity);
          resolution.execute({ ...actionTarget, css: (operation, subjectContext) => {
            if (subjectContext === undefined) return target.css(operation);
            const at = subjectContext.at;
            if (origin.kind !== "session" || at.sessionId !== origin.sessionId || projection === undefined
              || at.logicalMapId !== locus.logicalMapId || at.incarnationId !== locus.incarnationId
              || at.projectionSequence !== sessions().projection_sequence(origin.sessionId) || at.revision !== locus.rev) {
              throw new Error("Document CSS subject correspondence position is stale or unauthorized.");
            }
            const assertCurrent = aggregate.captureFence();
            const translated = resolve_document_css_action_subjects(operation, subjectContext, {
              owner: identity, root: aggregate.root(identity), overlay: aggregate.documentOverlay(identity),
              issued: aggregate.identityEpoch().issued(), scopes: aggregate.documentScopes(identity), assertCurrent,
            });
            assertCurrent();
            return target.css(translated);
          } });
        };
        return Object.freeze({
          ok: true,
          payload: admit_data_input(normalized),
          acquireBindingWork: () => hold_binding(identity),
          run: () => locus.executeAction(executeDocument),
        });
      }
      const prepare = owner?.binding.resolve(request.name);
      if (prepare === undefined || remote === undefined || owner === undefined) {
        return Object.freeze({ ok: false, code: "LOCUS_UNKNOWN_ACTION", message: `Unknown Locus action: ${request.name}` });
      }
      const prepared: PreparedLocusAction = prepare(admittedPayload);
      const { ordinary } = remote;
      const identity = ordinary === undefined ? undefined : identitiesByName.get(ordinary.document);
      const sessionId = remote.origin.sessionId;
      const authorize = ({ epoch, connection }: LocusActionSessionAuthority, authorityCurrent: () => boolean) => {
        const context: LiveHostActionAuthorizationContext = Object.freeze({
          action: request.name,
          session: Object.freeze({
            sessionId: remote.origin.sessionId, epoch, resumable: remote.origin.resumable,
          }),
          logicalMapId: locus.logicalMapId,
          incarnationId: locus.incarnationId,
          ...(connection === undefined ? {} : { connection }),
        });
        if (ordinary === undefined) return authorize_locus_action(prepared.authorize, context);
        const qualification = ordinary_action_qualification(sessionId, ordinary);
        const granted = () => qualification !== undefined && authorityCurrent()
          && applicationOwner === owner
          && ordinary_action_qualification(sessionId, ordinary) === qualification;
        const { access } = ordinary;
        const authorizer = prepared.authorize;
        return authorize_locus_action(async () => {
          if (!granted()) return false;
          const decision = access === undefined ? undefined : await decide_ordinary_access(access, ordinary.document, connection);
          if (decision !== undefined && (!decision.read || !decision.execute?.includes(request.name) || !granted())) return false;
          // A new attachment can have a retained read grant while its Locus decision is pending.
          if (projectionPolicy.authorizeProjection !== undefined) {
            const requested = sessions().requested_projection(sessionId);
            const effective = access === undefined
              ? await normalize_locus_effective_projection(projectionPolicy, requested, connection)
              : await normalize_ordinary_projection(projectionPolicy, requested, connection, ordinary, access, decision);
            if (!effective.includesLibrary(ordinary.document) || !granted()) return false;
          }
          if (authorizer === undefined) return decision !== undefined;
          return await with_action_document(context, ordinary.document, () => authorizer(context), granted) === true && granted();
        }, context, granted);
      };
      const currentAuthority = (): LocusActionSessionAuthority => {
        const current = remote.currentAuthority();
        if (disposed || applicationOwner !== owner || current === undefined) {
          reject_queued_action("LOCUS_SESSION_ATTACHMENT_FENCED", "Locus session is no longer eligible for execution.");
        }
        return current;
      };
      return Object.freeze({
        ok: true,
        payload: admittedPayload,
        redactExecutionFailure: true,
        ...(identity === undefined ? {} : { acquireBindingWork: () => hold_binding(identity) }),
        authorize: () => authorize({ epoch: remote.origin.epoch, connection: remote.connection }, remote.attachmentCurrent),
        run: () => locus.executeAction(async writer => {
          let current = currentAuthority();
          for (;;) {
            const entered = current;
            const authorization = authorize(entered, () => remote.currentAuthority() === entered);
            const authorized = authorization instanceof Promise ? await authorization : authorization;
            const confirmed = currentAuthority();
            if (confirmed === current) {
              const decision = current_locus_action_authorization(authorized);
              if (!decision.ok) reject_queued_action(decision.code, decision.message);
              const context = makeActionContext(writer, remote.origin);
              // The qualified turn owns the binding until outcome settlement; later
              // withdrawal fences other invocations and the reply, not this handler.
              return ordinary === undefined ? prepared.run(context)
                : with_action_document(context, ordinary.document, () => prepared.run(context));
            }
            current = confirmed;
          }
        }),
      });
    } catch (cause) {
      return Object.freeze({
        ok: false,
        code: "LOCUS_SCHEMA_INVALID_PAYLOAD",
        message: locus_client_error_message(cause, "Locus action payload is invalid."),
      });
    }
  }

  async function dispatch_message(message: LocusClientActionMessage): Promise<LocusActionResponse> {
    const request = capture_locus_action_message(message);
    const release = acquireActionActivity();
    try {
      const validation = validate_action_request(request);
      if (!validation.ok) {
        return Object.freeze({
          type: "error",
          id: request.id,
          ok: false,
          seq,
          completionRev: locus.rev,
          delivery: "rejected",
          error: validation,
        });
      }
      const releaseBinding = validation.acquireBindingWork?.();
      try { return Object.freeze(make_locus_action_response(request.id, await execute_action(validation))); }
      finally { releaseBinding?.(); }
    } finally { release(); }
  }

  function ordinary_settlement_guard(connection: HostedAttachment, sessionId: LocusSessionId, epoch: number,
    ordinary: OrdinaryDocumentScope): LocusActionSettlementGuard {
    const qualification = ordinary_action_qualification(sessionId, ordinary);
    return {
      current: () => qualification !== undefined && attachment_current(connection, sessionId, epoch)
        && connection.graphQualified && ordinary_action_qualification(sessionId, ordinary) === qualification,
      async authorizeRead() {
        try {
          const grant = await normalize_locus_effective_projection(projectionPolicy,
            sessions().requested_projection(sessionId), connection.graphContext, ordinary);
          return grant.includesLibrary(ordinary.document);
        } catch { return false; }
      },
    };
  }

  function settle_action_outcome(connection: HostedAttachment, id: string, outcome: LocusFiniteOperationOutcome,
    guard?: LocusActionSettlementGuard): void {
    if (guard !== undefined) {
      if (!guard.current()) {
        settle_operation(connection, unavailable_locus_action_settlement(id));
        return;
      }
      guard_locus_action_settlement(outcome, guard);
    }
    settle_operation(connection, outcome);
  }

  async function action_status(connection: HostedAttachment, request: Extract<HostedRequest, { type: "action-status" }>): Promise<void> {
    const binding = bind_session(connection);
    if (!(binding instanceof Promise ? await binding : binding) || connection.sessionId === undefined || connection.sessionEpoch === undefined) {
      if (!connection.closed && !connection.fenced) settle_operation(connection, Object.freeze({ type: "session-rejected", id: request.id,
        code: "LOCUS_SESSION_NOT_ATTACHED", message: "Locus session attachment is unavailable." }));
      return;
    }
    const capturedSessionId = connection.sessionId;
    const capturedEpoch = connection.sessionEpoch;
    const current = () => attachment_current(connection, capturedSessionId, capturedEpoch);
    if (!current()) return;
    const ordinary = sessions().ordinary_scope(capturedSessionId);
    const guard = ordinary === undefined ? undefined : ordinary_settlement_guard(connection, capturedSessionId, capturedEpoch, ordinary);
    if (guard?.current() === false) {
      settle_operation(connection, unavailable_locus_action_settlement(request.id));
      return;
    }
    const status = actionRequests().status(request.clientId, request.requestId, connection.context?.principalId,
      ordinary === undefined ? undefined : sessions().binding(capturedSessionId));
    if (!current()) return;
    if (!status.ok) {
      settle_operation(connection, Object.freeze({
        type: "session-rejected",
        id: request.id,
        code: status.code,
        message: status.message,
      }));
      return;
    }
    const outcome = Object.freeze({
      type: "action-status" as const,
      id: request.id,
      requestId: request.requestId,
      state: status.state,
      ...(status.outcome === undefined ? {} : { outcome: status.outcome }),
    });
    settle_action_outcome(connection, request.id, outcome, guard);
  }

  function dispatch_request(connection: HostedAttachment, request: LocusFiniteOperationRequest): void | Promise<void> {
    if (request.type === "session-create") {
      return session_create(connection, request);
    }
    if (request.type === "session-attach") {
      return session_attach(connection, request);
    }
    if (request.type === "session-goodbye") {
      session_goodbye(connection, request);
      return;
    }
    if (request.type === "session-detach") {
      session_detach(connection, request);
      return;
    }
    if (request.type === "action-status") {
      return action_status(connection, request);
    }
    return action(connection, request);
  }

  function close_attachment(connection: HostedAttachment, cause?: Error): void {
    if (connection.closed) return;
    connection.closed = true;
    end_subscription(connection, connection.subscription, cause);
    reject_pending(connection, cause?.message ?? (disposed ? "Locus authority closed." : "Locus attachment closed."));
    connections.delete(connection);
    const sessionId = connection.sessionId ?? connection.pendingAttachment?.sessionId;
    const epoch = connection.sessionEpoch ?? connection.pendingAttachment?.epoch;
    connection.pendingAttachment = undefined;
    const releaseActivity = connection.releaseActivity;
    connection.releaseActivity = undefined;
    try {
      if (!disposed && sessionId !== undefined && epoch !== undefined) sessions().detach(sessionId, epoch);
    } finally {
      releaseActivity?.();
      try { connection.onClose?.(); } catch { /* Keep terminal cleanup independent of the transport. */ }
    }
  }

  function attach(
    notice: (event: LocusAttachmentNotice) => void,
    context?: LocusConnectionContext,
    onClose?: LocusDisposer,
    deliveryScope?: object,
  ): LocusHostedAggregateSemanticAttachment<TActions> {
    // Bind the authenticated principal at transport attachment, including
    // across an asynchronous projection decision.
    const attachedContext = context === undefined ? undefined : Object.freeze({
      ...(context.principalId === undefined ? {} : { principalId: context.principalId }),
      ...(context.attachment === undefined ? {} : { attachment: context.attachment }),
    });
    const releaseConnectionActivity = disposed ? undefined : internal?.acquireConnectionActivity?.();
    if (disposed) {
      releaseConnectionActivity?.();
      return Object.freeze({
        binding: Object.freeze({
          principalId: attachedContext?.principalId,
          logicalMapId: locus.logicalMapId,
          incarnationId: locus.incarnationId,
          get sessionId() { return undefined; },
          get attachmentEpoch() { return undefined; },
          get attached() { return false; },
        }),
        operations: Object.freeze({ submit: async () => { throw new Error("Locus is disposed."); } }),
        synchronization: Object.freeze({ open: () => () => {} }),
        close: () => {},
      });
    }
    const connection: HostedAttachment = {
      notice,
      ...(deliveryScope === undefined ? {} : { deliveryScope }),
      pendingFinite: new Map(),
      subscription: empty_subscription(),
      ...(onClose === undefined ? {} : { onClose }),
      closed: false,
      sessionId: undefined,
      sessionEpoch: undefined,
      sessionResumable: false,
      establishing: false,
      graphAuthorityGeneration: 0,
      graphQualified: false,
      fenced: false,
      endingSubscription: false,
      ...(releaseConnectionActivity === undefined ? {} : { releaseActivity: releaseConnectionActivity }),
      ...(attachedContext === undefined ? {} : { context: attachedContext }),
    };
    connections.add(connection);
    const binding = Object.freeze({
      principalId: attachedContext?.principalId,
      logicalMapId: locus.logicalMapId,
      incarnationId: locus.incarnationId,
      get sessionId() { return connection.sessionId; },
      get attachmentEpoch() { return connection.sessionEpoch; },
      get attached() {
        return connection.sessionId !== undefined
          && connection.sessionEpoch !== undefined
          && attachment_current(connection, connection.sessionId, connection.sessionEpoch);
      },
    });
    return Object.freeze({
      binding,
      operations: Object.freeze({
        submit(request: LocusFiniteOperationRequest<TActions>): Promise<LocusFiniteOperationOutcome> {
          if (connection.closed) return Promise.reject(new Error("Locus attachment closed."));
          const supplied = request.type === "action" ? capture_locus_action_message(request) : request;
          const id = supplied.id;
          if (connection.pendingFinite.has(id)) return Promise.reject(new Error("Duplicate Locus operation ID."));
          return new Promise((resolve, reject) => {
            connection.pendingFinite.set(id, Object.freeze({ resolve, reject }));
            try {
              void Promise.resolve(dispatch_request(connection, supplied)).catch((cause) => {
                if (connection.pendingFinite.get(id) === undefined) return;
                connection.pendingFinite.delete(id);
                reject(cause);
              });
            } catch (cause) {
              connection.pendingFinite.delete(id);
              reject(cause);
            }
          });
        },
      }),
      synchronization: Object.freeze({
        open(request: Extract<HostedRequest, { type: "recover" }>, sink: LocusOrderedSynchronizationSink,
          onEnd?: (cause?: unknown) => void, feedContext?: LocusConnectionContext) {
          if (connection.closed || connection.fenced || connection.endingSubscription) {
            try { onEnd?.(new Error("Locus attachment is unavailable.")); } catch { /* Isolate adapter callback. */ }
            return () => {};
          }
          end_subscription(connection);
          if (connection.closed || connection.fenced || connection.subscription.sink !== undefined) {
            try { onEnd?.(new Error("Locus synchronization opening was displaced.")); } catch { /* Isolate adapter callback. */ }
            return () => {};
          }
          const subscription = empty_subscription();
          subscription.recoveryId = request.id;
          subscription.sink = sink;
          subscription.onEnd = onEnd;
          connection.subscription = subscription;
          void recover(connection, request, feedContext).catch(() => {
            if (connection.closed || connection.fenced || connection.subscription !== subscription) return;
            stop_receiving(connection);
            subscription.cutRevision = undefined;
            release_opening(subscription);
            reject(connection, "LOCUS_SYNC_FAILED", "Hosted aggregate synchronization failed.", request.id);
          });
          return () => {
            if (connection.subscription !== subscription) return;
            end_subscription(connection, subscription);
          };
        },
      }),
      close: () => close_attachment(connection),
    });
  }

  function qualified_session_projection(sessionId: LocusSessionId): LocusEffectiveProjection | undefined {
    const epoch = sessionStore?.epoch(sessionId);
    if (epoch !== undefined && sessions().is_active(sessionId, epoch)) {
      const qualifying = [...connections].some(connection => !connection.closed && !connection.fenced
        && !connection.graphQualified && ((connection.sessionId === sessionId && connection.sessionEpoch === epoch)
          || (connection.pendingAttachment?.sessionId === sessionId && connection.pendingAttachment.epoch === epoch)));
      if (qualifying) return undefined;
    }
    return sessionStore?.projection(sessionId);
  }

  const server = Object.freeze<LocusHostedAggregateSocketServer<TActions>>({
    map,
    logicalMapId: locus.logicalMapId,
    incarnationId: locus.incarnationId,
    get registryDigest() { return locus.registryDigest; },
    get rev() { return locus.rev; },
    attach,
    stage: locus.stage,
    add_libraries,
    add_owned_libraries,
    retirement,
    application,
    dispatch_message,
    create_session,
    get sessionAdmission() { return session_signal(); },
    ordinary_scope: sessionId => sessionStore?.ordinary_scope(sessionId),
    revoke_initial: (sessionId, key) => sessionStore?.revoke_initial(sessionId, key),
    lease_initial: (sessionId, key) => sessions().lease_initial(sessionId, key),
    on_session_termination: (sessionId, key, release) => sessions().on_termination(sessionId, key, release),
    credential_gone: (credential, context, scope, proof) => sessionStore?.credential_gone(credential, context, scope, proof) === true,
    restrict_hosted_delivery,
    event_projection,
    sessions: Object.freeze<LocusHostedAggregateSocketServer<TActions>["sessions"]>({
      key: sessionId => sessionStore?.key(sessionId),
      binding: sessionId => sessionStore?.binding(sessionId),
      credential: sessionId => sessionStore?.credential(sessionId),
      debug: () => sessionStore?.debug() ?? EMPTY_LOCUS_SESSION_DIAGNOSTICS,
      onChange: listener => sessionsClosed ? () => {} : sessions().onChange(listener),
      revoke: (sessionId, key) => sessionStore?.revoke(sessionId, key) ?? false,
      projection: qualified_session_projection, updateProjection: update_projection, dispose: dispose_sessions,
    }),
    actionRequests: Object.freeze({
      debug: () => receiptStore?.debug() ?? (receiptsClosed
        ? Object.freeze({ ...EMPTY_LOCUS_ACTION_DEDUPE_DIAGNOSTICS, disposed: true }) : EMPTY_LOCUS_ACTION_DEDUPE_DIAGNOSTICS),
      dispose: dispose_receipts,
    }),
    run_exclusive: locus.run_exclusive,
    debug: () => Object.freeze({
      connections: connections.size,
      effectiveLiveWireBytes: maxWireBytes,
      effectiveSnapshotWireBytes: HOSTED_MAX_SNAPSHOT_BYTES,
    }),
    dispose: () => dispose_authority(),
  });
  register_locus_retained_action_status_internal(server, (ingress) => {
    if (disposed) throw new Error("Locus retained action status authority is unavailable.");
    return actionRequests().status(
      ingress.clientId,
      ingress.requestId,
      ingress.connection?.principalId,
    );
  });
  register_locus_application_port(server, application);
  register_locus_semantic_attachment_internal(server,
    ({ notice, connection, onClose, deliveryScope }) => attach(notice, connection, onClose, deliveryScope), maxWireBytes);
  return server;
  } catch (cause) {
    releaseOnConstructionFailure?.();
    throw cause;
  }
}

function document_action_target(
  draft: LocusHostedAggregateDocumentStage,
  aggregate: ReturnType<typeof internal_livemap_aggregate_authority>,
  identity: object,
): LocusDocumentActionTarget {
  const commit = (): LiveMapGraphCommit => Object.freeze({
    changed: false,
    prevRev: aggregate.inspect().revision,
    rev: aggregate.inspect().revision,
    ops: Object.freeze([]),
  });
  const target = (request: LiveMapDocumentRequestTarget): LiveMapDocumentCommitTarget => {
    const resolved = document_target_for_library(request, aggregate, identity);
    if (resolved === undefined) throw new Error("Hosted document action target is malformed or belongs to another Library.");
    return resolved;
  };
  const attrs: LocusDocumentActionTarget["document"]["attrs"] = Object.freeze({
    set(request, name, value) { draft.attrs.set(target(request), name, value); return commit(); },
    drop(request, name) { draft.attrs.drop(target(request), name); return commit(); },
    setMany(request, values) { draft.attrs.setMany(target(request), values); return commit(); },
    dropMany(request, names) { draft.attrs.dropMany(target(request), names); return commit(); },
    clear(request) { draft.attrs.clear(target(request)); return commit(); },
    replace(request, values) { draft.attrs.replace(target(request), values); return commit(); },
  });
  const content: LocusDocumentActionTarget["document"]["content"] = Object.freeze({
    replace(request, index, replacement) {
      draft.graph(Object.freeze({ domain: "graph", op: "replace-content", target: target(request), index, replacement }));
      return commit();
    },
    insert(request, index, inserted) { draft.content.insert(target(request), index, inserted); return commit(); },
    remove(request, index) { draft.content.remove(target(request), index); return commit(); },
    move(request, from, to) { draft.content.move(target(request), from, to); return commit(); },
  });
  return Object.freeze({
    mode: "document" as const,
    css: draft.css,
    document: Object.freeze({ attrs, content }),
  });
}

function document_target_for_library(
  target: LiveMapDocumentRequestTarget | undefined,
  aggregate: ReturnType<typeof internal_livemap_aggregate_authority>,
  identity: object,
): LiveMapDocumentCommitTarget | undefined {
  if (target === undefined) return undefined;
  void aggregate;
  void identity;
  return Object.freeze({
    kind: "path" as const,
    path: validate_document_path(target.path),
  });
}

function bounded(value: number | undefined, fallback: number, label: string, ceiling: number): number {
  const result = value ?? fallback;
  if (!Number.isSafeInteger(result) || result <= 0 || result > ceiling) throw new Error(`Hosted aggregate ${label} bound is invalid.`);
  return result;
}

function encoded_bytes(value: unknown): number {
  return utf8_bytes(JSON.stringify(value));
}

function utf8_bytes(value: string): number {
  return new TextEncoder().encode(value).byteLength;
}

function exact_record(value: unknown, label: string): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)
    || (Object.getPrototypeOf(value) !== Object.prototype && Object.getPrototypeOf(value) !== null)) {
    throw new Error(`${label} is malformed.`);
  }
  return value as Record<string, unknown>;
}

function required_string(value: unknown): string | undefined {
  return typeof value === "string" && value.length > 0 ? value : undefined;
}
