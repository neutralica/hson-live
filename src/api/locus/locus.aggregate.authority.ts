import type { PreparedLiveMapSemanticCheckpoint } from "../livemap/livemap.internal.js";
import type { LocusHostedProjectionPolicy } from "./locus.projection.js";
import { is_locus_document_action_name } from "./locus.document-actions.js";
import type { OwnedLibraryDefinition } from "../livemap/livemap.libraries.js";
import { own_document_quads } from "../livemap/livemap.document.quad.js";
import { clone_live_root } from "../livemap/livemap.editor.js";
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
import { make_livemap_hosted_mirror_from_snapshot_internal } from "../livemap/livemap.libraries.js";
import { decode_hosted_root, encode_hosted_root } from "../livemap/livemap.hosted.js";
import { locus_client_error_message } from "./locus.client-error.js";
import { LocusPersistenceError } from "./locus.persistence.error.js";
import { validate_document_path } from "../livemap/livemap.document.path.js";
import { make_locus_action_dedupe_store } from "./locus.actions.js";
import { make_locus_action_response, type LocusActionResponse } from "./locus.action-response.js";
import { make_locus_session_manager, type LocusActionSessionAuthority, type LocusHeldActionSession } from "./locus.session.js";
import { LocusProjectionUnavailableError, make_locus_hosted_projection_policy, normalize_locus_effective_projection, runtime_locus_ownership_entries, snapshot_locus_requested_projection, type LocusEffectiveProjection } from "./locus.projection.js";
import { LOCUS_LIVE_PROJECTED_WIRE_FORMAT, project_locus_live_transition_internal, projected_registry_digest, type LocusLiveProjectedEvent } from "./locus.live-projection.js";
import { capture_selected_authority_projection_snapshot, authority_projection_state_fingerprint_internal } from "./locus.authority-projection-snapshot.js";
import type { AuthorityProjectionSnapshot } from "../../types/locus.projection.types.js";
import { require_interaction_system_internal } from "../../internal/interaction-storage.js";
import { authorize_locus_action } from "./locus.action-authorization.js";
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
  type LocusHostedAggregateGateInput,
} from "./locus.aggregate.js";
import {
  admit_locus_aggregate_external_action,
  capture_locus_action_message,
  type LocusAggregateAdmittedAction,
  type LocusAggregateValidatedAction,
  type LocusAggregateActionAuthorityInternals,
} from "./locus.aggregate.action-admission.js";
import {
  read_locus_retained_action_status_internal,
  register_locus_retained_action_status_internal,
} from "./locus.action-status.internal.js";
import type {
  LocusHostedAggregateSynchronizationRequest,
  LocusHostedProjectionChange,
  LocusHostedAggregateSemanticAttachment,
} from "./locus.aggregate.transport.internal.js";
import type {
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

type HostedRequest =
  | LocusHostedAggregateSynchronizationRequest
  | Readonly<{ type: "session-create"; id: string; projection?: LocusRequestedProjection }>
  | Readonly<{ type: "session-attach"; id: string; credential?: unknown }>
  | Readonly<{ type: "session-detach"; id: string }>
  | Readonly<{ type: "session-goodbye"; id: string }>
  | Readonly<{ type: "action-status"; id: string; clientId: string; requestId: string }>
  | Readonly<{
    type: "action";
    id: string;
    name: string;
    payload?: HsonDataInput;
    requestId?: string;
    attemptId?: string;
    clientId?: string;
    retry?: true;
  }>;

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

/** @internal Typed aggregate output before adapter framing. */
function is_hosted_aggregate_downstream_output(value: unknown): value is Readonly<{ type: string; readonly [field: string]: unknown }> {
  return typeof value === "object"
    && value !== null
    && "type" in value
    && typeof value.type === "string";
}

/** Validated startup position for the one Locus that will own the receiving map. @internal */
export type LocusHostedAggregateRecovery = Readonly<{
  owner: object;
  checkpoint: PreparedLiveMapSemanticCheckpoint;
  projectionPolicy: LocusHostedProjectionPolicy;
}>;

export type LocusHostedAggregateAuthorityOptions = Readonly<{
  map: LiveMap;
  /** Durable runtime additions, updated in the accepted install boundary. @internal */
  runtimeOwnership?: Map<string, "private" | "shared">;
  libraries: readonly LocusLibraryCatalogEntry[];
  defaultProjection?: LocusRequestedProjection;
  authorizeProjection?: LocusProjectionAuthorizer;
  gate?: (input: LocusHostedAggregateGateInput) => void | Promise<void>;
  prepareGate?: (input: LocusHostedAggregateGateInput) => void;
  maxWireBytes?: number;
  /** Prepare complete scoped evidence before authority acceptance. @internal */
  scopedDocuments?: true | "auto";
  sessionId?: LocusSessionId | (() => LocusSessionId);
  sessions?: LocusSessionOptions;
  actionDedupe?: LocusActionDedupeOptions;
  /** Internal deterministic interleave seam for pending-live proof coverage. */
  internal?: Readonly<{
    recovery?: LocusHostedAggregateRecovery;
    afterRecoveryCut?: () => void | Promise<void>;
    beforeRecoveryCaughtUp?: () => void | Promise<void>;
    afterRecoveryCaughtUp?: () => void | Promise<void>;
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
  ) => LocusHostedAggregateSemanticAttachment<TActions>;
  stage: LocusHostedAggregate["stage"];
  add_libraries: (definitions: LiveMapDefinitions, ownership?: Readonly<Record<string, Exclude<LocusLibraryOwnership, "local">>>,
    css?: Readonly<Record<string, import("../../types/document-css.types.js").DocumentCssRecord>>) => Promise<void>;
  /** @internal Continue sources already owned by public admission. */
  add_owned_libraries: (definitions: readonly OwnedLibraryDefinition[], ownership?: Readonly<Record<string, Exclude<LocusLibraryOwnership, "local">>>,
    css?: Readonly<Record<string, import("../../types/document-css.types.js").DocumentCssRecord>>) => Promise<void>;
  application: LocusApplicationPort;
  dispatch_message: (message: LocusClientActionMessage) => Promise<LocusActionResponse>;
  create_session: (request: LocusRequestedProjection, options?: import("../../types/locus.types.js").LocusSessionCreateOptions) => Promise<LocusSessionId>;
  sessions: Readonly<{ key: ReturnType<typeof make_locus_session_manager>["key"]; binding: ReturnType<typeof make_locus_session_manager>["binding"]; credential: ReturnType<typeof make_locus_session_manager>["credential"]; debug: ReturnType<typeof make_locus_session_manager>["debug"]; onChange: ReturnType<typeof make_locus_session_manager>["onChange"]; revoke: ReturnType<typeof make_locus_session_manager>["revoke"]; projection: ReturnType<typeof make_locus_session_manager>["projection"]; updateProjection: (sessionId: LocusSessionId, request: LocusRequestedProjection, context?: LocusConnectionContext, expectedKey?: object) => Promise<Readonly<{ changed: boolean; sequence: number; digest: string; authorityRev: number }>>; dispose: () => void }>;
  actionRequests: Readonly<{ debug: ReturnType<typeof make_locus_action_dedupe_store>["debug"]; dispose: () => void }>;
  /** Ordered internal barrier used by persistence checkpointing. */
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
  const maxWireBytes = bounded(
    options.maxWireBytes,
    DEFAULT_LOCUS_HOSTED_AGGREGATE_MAX_WIRE_BYTES,
    "live wire",
    DEFAULT_LOCUS_HOSTED_AGGREGATE_MAX_WIRE_BYTES,
  );
  const aggregate = internal_livemap_aggregate_authority(options.map);
  const recovery = options.internal?.recovery;
  const recovered = recovery?.checkpoint;
  const initial = recovered === undefined ? aggregate.hostedPosition() : {
    authority: recovered.authority, revision: recovered.revision, registryDigest: recovered.registry.digest,
  };
  const registry = recovered?.registry ?? aggregate.hostedRegistry();
  const projectionPolicy = recovery?.projectionPolicy ?? make_locus_hosted_projection_policy(registry, initial.authority, options.libraries,
    options.defaultProjection, options.authorizeProjection, options.map);
  const bindings = recovered?.bindings.filter(binding => binding.scope === undefined).map(binding => binding.identity)
    ?? aggregate.libraries();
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
  }

  let disposed = false;
  const connections = new Set<HostedAttachment>();
  const preparedSystemRoots = new WeakMap<object, Readonly<{ before: HsonNode; after: HsonNode }>>();
  let admissionBarrier: Promise<void> | undefined;
  let releaseAdmissionBarrier: (() => void) | undefined;
  let releaseOnConstructionFailure: (() => void) | undefined;
  let releaseSessionsOnConstructionFailure: (() => void) | undefined;
  let releaseActionsOnConstructionFailure: (() => void) | undefined;
  let uncertainAppendCause: LocusPersistenceError | undefined;
  try {
  let sessions!: ReturnType<typeof make_locus_session_manager>;
  const locus = create_locus_hosted_aggregate_internal({
    map: options.map,
    ...(options.scopedDocuments === undefined ? {} : { scopedDocuments: options.scopedDocuments }),
    ...(options.gate === undefined ? {} : { gate: options.gate }),
    ...(options.prepareGate === undefined ? {} : { prepareGate: options.prepareGate }),
    beforeAccept({ transition, commit }) {
      // LiveMap can overwrite its installed system root during acceptance.
      // Keep the prior value through this turn, including for feeds opened during append.
      const before = aggregate.systemRoot(require_interaction_system_internal(aggregate));
      const after = aggregate.preparedSystemRoot(transition);
      preparedSystemRoots.set(commit, Object.freeze({ before: before === after ? before : clone_live_root(before), after }));
      admissionBarrier = new Promise<void>((resolve) => { releaseAdmissionBarrier = resolve; });
      return Object.freeze({
        release: () => {
          preparedSystemRoots.delete(commit);
          releaseAdmissionBarrier?.();
          releaseAdmissionBarrier = undefined;
          admissionBarrier = undefined;
        },
      });
    },
    onFault: () => fault_authority(),
    uncertainGateFailure(cause) {
      if (!(cause instanceof LocusPersistenceError) || cause.code !== "LOCUS_PERSISTENCE_APPEND_UNCERTAIN") return false;
      uncertainAppendCause = cause;
      return true;
    },
  }, recovery === undefined ? undefined : { owner: recovery.owner, authority: initial.authority });
  releaseOnConstructionFailure = locus.dispose;
  let seq = 0;
  let generatedSessionId = 0;
  sessions = make_locus_session_manager(options.sessions);
  releaseSessionsOnConstructionFailure = sessions.dispose;
  const actionRequests = make_locus_action_dedupe_store(
    () => locus.rev,
    () => seq,
    options.actionDedupe,
  );
  releaseActionsOnConstructionFailure = actionRequests.dispose;
  const acquireActionActivity = options.internal?.acquireActionActivity ?? (() => () => {});

  function next_session_id(): string {
    const configured = options.sessionId;
    if (typeof configured === "function") return configured();
    if (configured !== undefined) return configured;
    generatedSessionId += 1;
    return `locus-session-${Date.now().toString(36)}-${generatedSessionId.toString(36)}`;
  }

  const stopWire = locus.on_commit((commit) => {
    if (disposed) return;
    const roots = preparedSystemRoots.get(commit);
    for (const connection of [...connections]) {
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
      try {
        const event = project_locus_live_transition_internal(commit, effective, roots.before, roots.after);
        const output = projected_live_output(connection, event, effective);
        const bytes = encoded_bytes(output);
        if (bytes + MAX_PUBLICATION_ENVELOPE_RESERVE_BYTES > maxWireBytes
          || (subscription.recovering && subscription.pendingLiveBytes + bytes > MAX_PENDING_SUCCESSOR_BYTES)) {
          invalidate_feed(connection, "LOCUS_SYNC_FEED_OVERFLOW");
          continue;
        }
        if (subscription.recovering) {
          subscription.pendingLiveBytes += bytes;
          subscription.pendingLive.push(Object.freeze({ output, bytes }));
        } else enqueue_sync(connection, output, bytes);
      } catch { close_failed_publication(connection, subscription); }
    }
  });

  async function add_libraries(definitions: LiveMapDefinitions,
    ownership?: Readonly<Record<string, "private" | "shared">>,
    css: Readonly<Record<string, import("../../types/document-css.types.js").DocumentCssRecord>> = {}): Promise<void> {
    if (disposed) throw new Error("Hosted Locus authority is disposed.");
    if (typeof definitions !== "object" || definitions === null || Array.isArray(definitions)) throw new Error("Hosted Library definitions are malformed.");
    const captured = Object.freeze(Object.fromEntries(Object.entries(definitions)));
    return install_library_ownership(Object.keys(captured), ownership,
      (installed, entries) => locus.add_libraries_internal(captured, installed, entries, css));
  }

  async function add_owned_libraries(definitions: readonly OwnedLibraryDefinition[],
    ownership?: Readonly<Record<string, "private" | "shared">>,
    css: Readonly<Record<string, import("../../types/document-css.types.js").DocumentCssRecord>> = {}): Promise<void> {
    if (disposed) throw new Error("Hosted Locus authority is disposed.");
    return install_library_ownership(definitions.map(definition => definition.name), ownership,
      (installed, entries) => locus.add_owned_libraries_internal(definitions, installed, entries, css));
  }

  async function install_library_ownership(names: readonly string[], ownership: Readonly<Record<string, "private" | "shared">> | undefined,
    submit: (installed: () => void, entries: readonly Readonly<{ name: string; ownership: "private" | "shared" }>[]) => Promise<unknown>): Promise<void> {
    const entries = runtime_locus_ownership_entries(names, ownership);
    for (const entry of entries) {
      if (projectionPolicy.local.has(entry.name)) {
        throw new Error(`Authority Library ${JSON.stringify(entry.name)} collides with a local initializer.`);
      }
    }
    await submit(() => {
      const nextRegistry = aggregate.hostedRegistry();
      projectionPolicy.installRuntimeOwnership(entries, nextRegistry);
      for (const entry of entries) options.runtimeOwnership?.set(entry.name, entry.ownership);
      const bindings = aggregate.libraries();
      for (const entry of entries) {
        const index = nextRegistry.libraries.findIndex((candidate) => candidate.name === entry.name);
        const identity = bindings[index];
        if (identity !== undefined) identitiesByName.set(entry.name, identity);
      }
    }, entries);
  }

  // Server-created sessions have an attachment fence, but require no transport.
  const serverSessionContexts = new Map<LocusSessionId, LocusConnectionContext | undefined>();
  function create_session(request: LocusRequestedProjection,
    creation: import("../../types/locus.types.js").LocusSessionCreateOptions = {}): Promise<LocusSessionId> {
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
    return locus.run_exclusive(async () => {
      if (disposed) throw new LocusProjectionUnavailableError();
      const effective = await normalize_locus_effective_projection(projectionPolicy, requested, context);
      if (disposed) throw new LocusProjectionUnavailableError();
      const sessionId = next_session_id();
      const created = sessions.create(sessionId, resumable, Object.freeze({ fence: () => {} }),
        () => { serverSessionContexts.delete(sessionId); }, () => 0, context, effective, requested);
      if (!created.ok || sessions.projection(sessionId) !== effective) throw new LocusProjectionUnavailableError();
      serverSessionContexts.set(sessionId, context);
      return sessionId;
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
      && !candidate.fenced && sessions.is_active(sessionId, candidate.sessionEpoch));
    try {
      suppliedContext = authorization_context_snapshot(context);
      requested = snapshot_locus_requested_projection(request);
    } catch { return Promise.reject(new LocusProjectionUnavailableError()); }
    return locus.run_exclusive(async () => {
      if (disposed || (expectedKey !== undefined && sessions.key(sessionId) !== expectedKey)) throw new LocusProjectionUnavailableError();
      const connection = [...connections].find((candidate) => candidate.sessionId === sessionId
        && candidate.sessionEpoch !== undefined && !candidate.closed
        && !candidate.fenced && sessions.is_active(sessionId, candidate.sessionEpoch));
      if (connection !== enteredConnection) throw new LocusProjectionUnavailableError();
      const previous = sessions.projection(sessionId);
      const retainedEpoch = sessions.epoch(sessionId);
      const hasTransport = () => [...connections].some(candidate => candidate.sessionId === sessionId
        && candidate.sessionEpoch !== undefined && !candidate.closed && !candidate.fenced
        && sessions.is_active(sessionId, candidate.sessionEpoch));
      const serverOwned = !hasTransport() && serverSessionContexts.has(sessionId);
      const attachedCapability = connection !== undefined && expectedKey !== undefined;
      const serverContext = serverSessionContexts.get(sessionId);
      if (serverOwned && suppliedContext !== undefined && suppliedContext.principalId !== serverContext?.principalId) {
        throw new LocusProjectionUnavailableError();
      }
      const disconnected = connection === undefined && suppliedContext !== undefined
        && sessions.disconnected_with_principal(sessionId, suppliedContext);
      if (previous === undefined || (!serverOwned && !disconnected && (connection === undefined
        || connection.effectiveProjection !== previous || (!attachedCapability && connection.subscription.recoveryId === undefined)
        || connection.sessionEpoch === undefined))) {
        throw new LocusProjectionUnavailableError();
      }
      const epoch = connection?.sessionEpoch;
      const attachedContext = connection?.graphContext;
      const authorizationContext = connection === undefined ? suppliedContext ?? serverContext
        : attachedContext ?? authorization_context_snapshot(connection.context);
      const next = await normalize_locus_effective_projection(projectionPolicy, requested, authorizationContext);
      if (sessions.projection(sessionId) !== previous || sessions.epoch(sessionId) !== retainedEpoch
        || (expectedKey !== undefined && sessions.key(sessionId) !== expectedKey)
        || (serverOwned ? !serverSessionContexts.has(sessionId) || hasTransport()
            || authorizationContext?.principalId !== serverContext?.principalId
            || !sessions.principal_matches(sessionId, authorizationContext)
          : disconnected ? suppliedContext === undefined || !sessions.disconnected_with_principal(sessionId, suppliedContext)
          : connection === undefined || epoch === undefined || !attachment_current(connection, sessionId, epoch)
            || (!attachedCapability && connection.subscription.recoveryId === undefined) || connection.effectiveProjection !== previous
            || connection.graphContext !== attachedContext
            || !sessions.principal_matches(sessionId, authorizationContext))) {
        throw new LocusProjectionUnavailableError();
      }
      const added = next.libraries.filter((entry) => !previous.includesLibrary(entry.name));
      const contraction = previous.libraries.some((entry) => !next.includesLibrary(entry.name))
        || previous.systemFeatures.some((feature) => !next.hasSystemFeature(feature))
        || previous.writableDocuments.some((name) => !next.canAuthorDocument(name))
        || previous.initializerDigest !== next.initializerDigest;
      const reconcile = JSON.stringify(previous.systemFeatures) !== JSON.stringify(next.systemFeatures)
        || added.some((entry) => entry.mode === "document");
      const currentSequence = sessions.projection_sequence(sessionId);
      if (currentSequence === undefined) throw new LocusProjectionUnavailableError();
      if (next.compositionDigest === previous.compositionDigest) {
        sessions.update_projection(sessionId, previous, next, requested);
        if (connection !== undefined && !connection.graphQualified && connection.subscription.recoveryId === undefined) {
          install_graph_qualification(connection, previous, authorizationContext, true);
        }
        return Object.freeze({ changed: false, sequence: currentSequence,
          digest: previous.digest, authorityRev: locus.rev });
      }
      if (disconnected || serverOwned || connection === undefined || !connection.subscription.live || contraction) {
        const sequence = sessions.update_projection(sessionId, previous, next, requested);
        if (connection !== undefined) {
          const hasFeed = connection.subscription.recoveryId !== undefined;
          install_graph_qualification(connection, next, authorizationContext, !hasFeed);
          if (hasFeed) invalidate_feed(connection, "LOCUS_SYNC_GRANT_CHANGED");
        }
        return Object.freeze({ changed: true, sequence, digest: next.digest, authorityRev: locus.rev });
      }
      if (connection === undefined || connection.subscription.recoveryId === undefined) throw new LocusProjectionUnavailableError();
      const sequence = sessions.update_projection(sessionId, previous, next, requested);
      install_graph_qualification(connection, next, authorizationContext, false);
      try {
        const snapshot = reconcile || added.length > 0
          ? capture_selected_authority_projection_snapshot(options.map, next, true) : undefined;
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
        } else send(connection, event);
      } catch { invalidate_feed(connection, "LOCUS_SYNC_GRANT_CHANGED"); }
      return Object.freeze({ changed: true, sequence, digest: next.digest, authorityRev: locus.rev });
    });
  }

  function projected_live_output(connection: HostedAttachment, event: LocusLiveProjectedEvent, effective: LocusEffectiveProjection) {
    const id = connection.subscription.recoveryId;
    if (id === undefined) throw new Error("Live publication has no feed identity.");
    return projected_output(id, event, effective,
      connection.sessionId === undefined ? 0 : sessions.projection_sequence(connection.sessionId) ?? 0);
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

  function fault_authority(): void {
    if (disposed) return;
    disposed = true;
    release_application(applicationOwner);
    stopWire();
    for (const connection of [...connections]) {
      close_failed_publication(connection);
      reject_pending(connection, "Locus authority faulted.");
    }
    actionRequests.dispose();
    sessions.dispose();
    // Keep LiveMap's management claim. A durable decision may exist beyond
    // this runtime revision, so the old map must not serve new mutations.
  }

  function send(connection: HostedAttachment, message: unknown): void {
    if (connection.closed) return;
    if (!is_hosted_aggregate_downstream_output(message)) {
      throw new Error("Hosted aggregate semantic output is malformed.");
    }
    const semantic: Record<string, unknown> = { ...message };
    if (semantic.type === "commit" || semantic.type === "progress" || semantic.type === "projection-change"
      || semantic.type === "recovery-plan"
      || semantic.type === "recovery-snapshot"
      || semantic.type === "recovery-caught-up") {
      enqueue_sync(connection, semantic as LocusOrderedSynchronizationOutput);
      return;
    }
    if (semantic.type === "synchronization-failure") {
      enqueue_sync(connection, semantic as LocusOrderedSynchronizationOutput);
      return;
    }
    const outcome = semantic as LocusFiniteOperationOutcome;
    const id = outcome.id;
    if (id === undefined) return;
    const pending = connection.pendingFinite.get(id);
    if (pending !== undefined) {
      connection.pendingFinite.delete(id);
      pending.resolve(outcome);
    }
  }

  function attachment_current(connection: HostedAttachment, sessionId: string, epoch: number): boolean {
    return !connection.closed
      && !connection.fenced
      && connection.sessionId === sessionId
      && connection.sessionEpoch === epoch
      && sessions.is_active(sessionId, epoch);
  }

  function recovery_attachment_current(connection: HostedAttachment, recovery: HostedRecoveryAttachment): boolean {
    return connection.subscription === recovery.subscription
      && connection.subscription.recoveryId === recovery.id
      && attachment_current(connection, recovery.sessionId, recovery.epoch);
  }

  function recovery_delivery_current(connection: HostedAttachment, recovery: HostedRecoveryAttachment): boolean {
    return connection.subscription.recovering && recovery_attachment_current(connection, recovery)
      && sessions.projection(recovery.sessionId) === recovery.projection
      && connection.effectiveProjection === recovery.projection;
  }

  function stop_recovery(connection: HostedAttachment): void {
    connection.subscription.recovering = false;
    connection.subscription.live = false;
    connection.subscription.recoveryId = undefined;
    connection.subscription.cutRevision = undefined;
    connection.subscription.pendingLive.length = 0;
    connection.subscription.pendingLiveBytes = 0;
    connection.subscription.releaseRecoveryActivity?.();
    connection.subscription.releaseRecoveryActivity = undefined;
  }

  function end_subscription(connection: HostedAttachment, subscription = connection.subscription, cause?: unknown): void {
    if (connection.subscription !== subscription || connection.endingSubscription) return;
    connection.endingSubscription = true;
    try {
      stop_recovery(connection);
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
    send(connection, Object.freeze({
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
    const binding = bind_session(connection, false);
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
      || sessions.projection(sessionId) !== effective) return;

    const cutSessionBinding = sessions.binding(sessionId);
    const sequence = sessions.projection_sequence(sessionId);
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

    let snapshot: AuthorityProjectionSnapshot | undefined;
    if (reason !== undefined || cursor?.initialSessionBinding !== undefined || cursor?.initialStateFingerprint !== undefined) {
      try {
        snapshot = capture_selected_authority_projection_snapshot(options.map, effective, true);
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
      ...(sequence === 0 ? {} : { projectionSequence: sequence }),
      headRev: head,
      ...(reason === undefined ? { outcome: "current" as const } : { outcome: "reconcile" as const, reason }),
    });
    const body = reason === undefined || snapshot === undefined ? undefined
      : Object.freeze({ type: "recovery-snapshot" as const, id: request.id, snapshot, local: effective.local });
    if (body !== undefined && encoded_bytes(body) + MAX_PUBLICATION_ENVELOPE_RESERVE_BYTES > HOSTED_MAX_SNAPSHOT_BYTES) {
      reject(connection, "LOCUS_SYNC_CUT_TOO_LARGE", "Current authorized state exceeds the transfer limit.", request.id);
      return;
    }
    if (connection.subscription !== subscription || !attachment_current(connection, sessionId, epoch)
      || sessions.projection(sessionId) !== effective) return;

    // No await separates the installed cut from eligibility for its successors.
    const activeRecovery = Object.freeze({ id: request.id, sessionId, epoch, projection: effective, subscription });
    subscription.cutRevision = head;
    subscription.recovering = true;
    subscription.releaseRecoveryActivity = options.internal?.acquireRecoveryActivity?.();
    await options.internal?.afterRecoveryCut?.();
    if (!recovery_delivery_current(connection, activeRecovery)) return;
    send(connection, plan);
    if (!recovery_delivery_current(connection, activeRecovery)) return;
    if (body !== undefined) send(connection, body);
    if (!recovery_delivery_current(connection, activeRecovery)) return;
    await options.internal?.beforeRecoveryCaughtUp?.();
    if (!recovery_delivery_current(connection, activeRecovery)) return;
    send(connection, Object.freeze({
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
    await options.internal?.afterRecoveryCaughtUp?.();
    if (!recovery_delivery_current(connection, activeRecovery)) return;
    while (subscription.pendingLive.length > 0) {
      const pending = subscription.pendingLive.shift()!;
      subscription.pendingLiveBytes -= pending.bytes;
      enqueue_sync(connection, pending.output, pending.bytes);
      if (!recovery_delivery_current(connection, activeRecovery)) return;
    }
    subscription.recovering = false;
    subscription.live = true;
    subscription.releaseRecoveryActivity?.();
    subscription.releaseRecoveryActivity = undefined;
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

  function bind_session(connection: HostedAttachment, resumable: boolean,
    capturedContext?: LocusConnectionContext, canRequalify = true): boolean | Promise<boolean> {
    if (connection.sessionId !== undefined) {
      return !connection.establishing && connection.sessionEpoch !== undefined
        && !connection.fenced
        && sessions.is_active(connection.sessionId, connection.sessionEpoch);
    }
    if (connection.establishing) return false;
    connection.establishing = true;
    const policyRegistry = projectionPolicy.registry;
    let projection: LocusEffectiveProjection | Promise<LocusEffectiveProjection>;
    let authorizationContext: LocusConnectionContext | undefined;
    try {
      authorizationContext = capturedContext ?? authorization_context_snapshot(connection.context);
      projection = normalize_locus_effective_projection(projectionPolicy, undefined, authorizationContext);
    } catch {
      connection.establishing = false;
      return false;
    }
    const finish = (effectiveProjection: LocusEffectiveProjection): boolean | Promise<boolean> => {
      if (admissionBarrier !== undefined) return admissionBarrier.then(() => finish(effectiveProjection));
      if (projectionPolicy.registry !== policyRegistry) {
        connection.establishing = false;
        return canRequalify && bind_session(connection, resumable, authorizationContext, false);
      }
      if (connection.closed || connection.fenced || connection.sessionId !== undefined) {
        connection.establishing = false;
        return false;
      }
      const sessionId = next_session_id();
      const created = sessions.create(
        sessionId,
        resumable,
        session_attachment(connection),
        () => {},
        () => 0,
        authorizationContext,
        effectiveProjection,
      );
      if (!created.ok) {
        connection.establishing = false;
        return false;
      }
      connection.sessionId = created.value.sessionId;
      connection.sessionEpoch = created.value.epoch;
      connection.sessionResumable = created.value.resumable;
      install_graph_qualification(connection, effectiveProjection, authorizationContext, true);
      connection.establishing = false;
      return true;
    };
    if (projection instanceof Promise) return projection.then(finish, () => { connection.establishing = false; return false; });
    return finish(projection);
  }

  function session_create(connection: HostedAttachment, request: Extract<HostedRequest, { type: "session-create" }>,
    capturedContext?: LocusConnectionContext, canRequalify = true): void | Promise<void> {
    if (connection.sessionId !== undefined || connection.establishing) {
      send(connection, Object.freeze({ type: "session-rejected", id: request.id, code: "LOCUS_SESSION_NOT_ATTACHED", message: "This transport already owns a Locus session." }));
      return;
    }
    connection.establishing = true;
    const policyRegistry = projectionPolicy.registry;
    const failProjection = (): void => {
      connection.establishing = false;
      if (!connection.closed) send(connection, Object.freeze({ type: "session-rejected", id: request.id, code: "LOCUS_PROJECTION_UNAVAILABLE", message: "Requested client projection is unavailable." }));
    };
    let projection: LocusEffectiveProjection | Promise<LocusEffectiveProjection>;
    let authorizationContext: LocusConnectionContext | undefined;
    let requested: LocusRequestedProjection | undefined;
    try {
      authorizationContext = capturedContext ?? authorization_context_snapshot(connection.context);
      requested = request.projection === undefined ? undefined : snapshot_locus_requested_projection(request.projection);
      projection = normalize_locus_effective_projection(projectionPolicy, requested, authorizationContext);
    } catch {
      failProjection();
      return;
    }
    const finish = (effectiveProjection: LocusEffectiveProjection): void | Promise<void> => {
      if (admissionBarrier !== undefined) return admissionBarrier.then(() => finish(effectiveProjection));
      if (projectionPolicy.registry !== policyRegistry) {
        if (!canRequalify) {
          failProjection();
          return;
        }
        connection.establishing = false;
        return session_create(connection, Object.freeze({ type: "session-create", id: request.id,
          ...(requested === undefined ? {} : { projection: requested }) }), authorizationContext, false);
      }
      if (connection.closed || connection.fenced || connection.sessionId !== undefined) {
        connection.establishing = false;
        return;
      }
      const sessionId = next_session_id();
      const created = sessions.create(sessionId, true, session_attachment(connection), () => {}, () => 0,
        authorizationContext, effectiveProjection, requested);
      if (!created.ok || created.value.credential === undefined) {
        connection.establishing = false;
        send(connection, Object.freeze({ type: "session-rejected", id: request.id, code: "LOCUS_SESSION_NOT_ATTACHED", message: "Locus could not create a resumable session." }));
        return;
      }
      connection.sessionId = created.value.sessionId;
      connection.sessionEpoch = created.value.epoch;
      connection.sessionResumable = true;
      install_graph_qualification(connection, effectiveProjection, authorizationContext, true);
      connection.establishing = false;
      send(connection, Object.freeze({
        type: "session-created",
        id: request.id,
        sessionId: created.value.sessionId,
        credential: created.value.credential,
        epoch: created.value.epoch,
        logicalMapId: locus.logicalMapId,
        incarnationId: locus.incarnationId,
      }));
    };
    if (projection instanceof Promise) return projection.then(finish, failProjection);
    finish(projection);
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
    const previous = sessions.projection(sessionId);
    if (previous === undefined) throw new LocusProjectionUnavailableError();
    const requested = sessions.requested_projection(sessionId);
    const registry = projectionPolicy.registry;
    let capturedContext: LocusConnectionContext | undefined;
    const finish = (next: LocusEffectiveProjection | undefined): ReturnType<typeof refresh_graph_projection> => {
      if (!attachment_current(connection, sessionId, epoch) || !current()) throw new LocusProjectionUnavailableError();
      if (projectionPolicy.registry !== registry || sessions.projection(sessionId) !== previous
        || sessions.requested_projection(sessionId) !== requested) {
        if (!canRequalify) throw new LocusProjectionUnavailableError();
        return refresh_graph_projection(connection, current, capturedContext, false);
      }
      // A hard policy rejection retires graph access without altering retained Action eligibility.
      const decided = next ?? normalize_locus_effective_projection(projectionPolicy, { libraries: [] });
      if (decided instanceof Promise) throw new Error("Empty graph grant cannot require application authorization.");
      sessions.update_projection(sessionId, previous, decided, requested);
      const effective = sessions.projection(sessionId);
      if (effective === undefined) throw new LocusProjectionUnavailableError();
      connection.effectiveProjection = effective;
      connection.graphContext = capturedContext;
      connection.graphQualified = true;
      return Object.freeze({ effective, registry, authorized: next !== undefined });
    };
    let normalized: LocusEffectiveProjection | Promise<LocusEffectiveProjection>;
    try {
      capturedContext = authorization_context_snapshot(context);
      normalized = normalize_locus_effective_projection(projectionPolicy, requested, capturedContext);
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
      send(connection, Object.freeze({ type: "session-rejected", id: request.id, code: "LOCUS_SESSION_NOT_ATTACHED", message: "A different projection requires a new Locus session." }));
      return;
    }
    if (connection.sessionId !== undefined || connection.establishing) {
      send(connection, Object.freeze({ type: "session-rejected", id: request.id, code: "LOCUS_SESSION_NOT_ATTACHED", message: "This transport already owns a Locus session." }));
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
    let attached: ReturnType<typeof sessions.reattach>;
    try { attached = sessions.reattach(request.credential, attachment, connection.context); }
    finally {
      connection.pendingAttachment = undefined;
      connection.establishing = false;
    }
    if (!attached.ok) {
      if (!connection.closed) send(connection, Object.freeze({ type: "session-rejected", id: request.id,
        code: attached.error.code ?? "LOCUS_SESSION_NOT_ATTACHED", message: attached.error.message }));
      return;
    }
    if (connection.closed || connection.fenced || !connections.has(connection)) {
      sessions.detach(attached.value.sessionId, attached.value.epoch);
      return;
    }
    connection.sessionId = attached.value.sessionId;
    connection.sessionEpoch = attached.value.epoch;
    connection.sessionResumable = attached.value.resumable;
    connection.effectiveProjection = attached.value.effectiveProjection;
    send(connection, Object.freeze({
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
      send(connection, Object.freeze({ type: "session-rejected", id: request.id, code: "LOCUS_SESSION_NOT_ATTACHED", message: "This transport does not own a Locus session." }));
      return;
    }
    const sessionId = connection.sessionId;
    const epoch = connection.sessionEpoch;
    const ended = sessions.goodbye(sessionId, epoch);
    if (!ended.ok) {
      send(connection, Object.freeze({ type: "session-rejected", id: request.id, code: ended.error.code ?? "LOCUS_SESSION_ALREADY_GONE", message: ended.error.message }));
      return;
    }
    send(connection, Object.freeze({ type: "session-ended", id: request.id, sessionId, epoch }));
    connection.fenced = true;
    end_subscription(connection);
  }

  function session_detach(connection: HostedAttachment, request: Extract<HostedRequest, { type: "session-detach" }>): void {
    if (connection.sessionId === undefined || connection.sessionEpoch === undefined || connection.fenced) {
      send(connection, Object.freeze({ type: "session-rejected", id: request.id, code: "LOCUS_SESSION_NOT_ATTACHED",
        message: "This transport does not own an active Locus session." }));
      return;
    }
    const sessionId = connection.sessionId;
    const epoch = connection.sessionEpoch;
    end_subscription(connection);
    sessions.detach(sessionId, epoch);
    connection.sessionId = undefined;
    connection.sessionEpoch = undefined;
    connection.sessionResumable = false;
    connection.effectiveProjection = undefined;
    connection.firstFeedDecision = undefined;
    connection.graphDecision = undefined;
    connection.graphQualified = false;
    connection.graphContext = undefined;
    send(connection, Object.freeze({ type: "session-detached", id: request.id, sessionId, epoch }));
  }

  async function execute_action(
    admitted: LocusAggregateAdmittedAction,
    reportPersistenceFailure = false,
  ): Promise<LocusActionTerminalOutcome> {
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
      // Only the durable gate can establish uncertainty. Preserve its safe
      // error as the cause for a local trigger, with the existing action code.
      const uncertain = reportPersistenceFailure && cause === uncertainAppendCause ? uncertainAppendCause : undefined;
      const rejection = typeof cause === "object" && cause !== null ? queuedActionRejections.get(cause) : undefined;
      return Object.freeze({
        state: "failed",
        seq,
        completionRev: locus.rev,
        error: Object.freeze({
          code: rejection?.code ?? "LOCUS_ACTION_FAILED",
          message: rejection?.message ?? (admitted.redactExecutionFailure ? "Hosted aggregate action failed."
            : locus_client_error_message(cause, "Hosted aggregate action failed.")),
          ...(uncertain === undefined ? {} : { cause: new LocusPersistenceError(uncertain.code, uncertain.message) }),
        }),
      });
    }
  }

  type ApplicationOwner = Readonly<{ binding: LocusApplicationBinding; onClose: () => void }>;
  // Undefined is a virgin slot. A released concrete authority cannot transfer
  // its identity and retained request history to a different application.
  let applicationOwner: ApplicationOwner | null | undefined;
  const makeActionContext = make_locus_action_context(options.map, () => {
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
    async invoke(action) {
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
      const releaseActivity = acquireActionActivity();
      try {
        return await execute_action({
          ok: true,
          payload: undefined,
          run: () => locus.executeAction(writer => {
            if (applicationOwner !== owner) reject_queued_action("LOCUS_ACTION_FORBIDDEN", "The owning application is unavailable.");
            return action.run(makeActionContext(writer, directOrigin));
          }),
        }, true);
      } finally {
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
    const owner = document ? undefined : applicationOwner ?? undefined;
    const key = sessions.key(origin.sessionId);
    let heldSession: LocusHeldActionSession | undefined;
    const remote = { origin, connection, currentAuthority: () => heldSession?.current() };
    return admit_locus_aggregate_external_action(actionAuthority, {
      message: request,
      ...(connection === undefined ? {} : { connection }),
      attachmentCurrent,
      validateAction: () => document && !graphQualified()
        ? Object.freeze({ ok: false, code: "LOCUS_ACTION_FORBIDDEN", message: "Document authoring is unavailable for this session." })
        : validate_action_request(request, remote, owner),
      ...(owner === undefined ? {} : {
        application: {
          isAccepting: () => applicationOwner === owner && owner.binding.accepting(),
          track: owner.binding.track,
          holdSession: () => {
            if (key !== undefined) heldSession = sessions.hold_action(origin.sessionId, key, origin.epoch, connection);
            return heldSession?.release;
          },
        },
      }),
    });
  }

  async function action(connection: HostedAttachment, request: Extract<HostedRequest, { type: "action" }>): Promise<void> {
    const binding = bind_session(connection, false);
    if (!(binding instanceof Promise ? await binding : binding) || connection.sessionId === undefined || connection.sessionEpoch === undefined) {
      if (!connection.closed && !connection.fenced) send(connection, Object.freeze({ type: "session-rejected", id: request.id,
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
    const admitted = await admit_external_action(request, origin, connection.context, current, () => connection.graphQualified);
    if (!attachment_current(connection, capturedSessionId, capturedEpoch)) return;
    send(connection, admitted);
  }

  function validate_action_request(
    request: Extract<HostedRequest, { type: "action" }>,
    remote?: Readonly<{
      origin: SessionActionOrigin;
      connection: LocusConnectionContext | undefined;
      currentAuthority: () => LocusActionSessionAuthority | undefined;
    }>,
    owner?: ApplicationOwner,
  ): LocusAggregateValidatedAction {
    const origin = remote?.origin ?? directOrigin;
    if (disposed) return uncertainAppendCause === undefined
      ? Object.freeze({ ok: false, code: "LOCUS_DISPOSED", message: "Locus is disposed." })
      : Object.freeze({ ok: false, code: "LOCUS_ACTION_FAILED", message: "Hosted aggregate Locus authority is closed or faulted." });
    try {
      const { payload } = request;
      const admittedPayload = payload === undefined ? undefined : admit_data_input(payload);
      if (is_locus_document_action_name(request.name)) {
        const record = exact_record(admittedPayload?.materialize(), `Hosted document action ${request.name}`);
        const libraryName = required_string(record.library);
        if (origin.kind === "session" && (libraryName === undefined
          || !sessions.projection(origin.sessionId)?.canAuthorDocument(libraryName))) {
          return Object.freeze({ ok: false, code: "LOCUS_ACTION_FORBIDDEN", message: "Document authoring is unavailable for this session." });
        }
        const identity = libraryName === undefined ? undefined : identitiesByName.get(libraryName);
        if (libraryName === undefined || identity === undefined) throw new Error("Hosted document action requires a known library.");
        const selected = options.map.doc.must(libraryName);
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
          const projection = origin.kind === "session" ? sessions.projection(origin.sessionId) : undefined;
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
              || at.projectionSequence !== sessions.projection_sequence(origin.sessionId) || at.revision !== locus.rev) {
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
          run: () => locus.executeAction(executeDocument),
        });
      }
      const prepare = owner?.binding.resolve(request.name);
      if (prepare === undefined || remote === undefined || owner === undefined) {
        return Object.freeze({ ok: false, code: "LOCUS_UNKNOWN_ACTION", message: `Unknown Locus action: ${request.name}` });
      }
      const prepared: PreparedLocusAction = prepare(admittedPayload);
      const authorize = ({ epoch, connection }: LocusActionSessionAuthority) => {
        const context: LiveHostActionAuthorizationContext = Object.freeze({
          action: request.name,
          session: Object.freeze({
            sessionId: remote.origin.sessionId, epoch, resumable: remote.origin.resumable,
          }),
          logicalMapId: locus.logicalMapId,
          incarnationId: locus.incarnationId,
          ...(connection === undefined ? {} : { connection }),
        });
        return authorize_locus_action(prepared.authorize, context);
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
        authorize: () => authorize({ epoch: remote.origin.epoch, connection: remote.connection }),
        run: () => locus.executeAction(async writer => {
          let current = currentAuthority();
          for (;;) {
            const authorization = authorize(current);
            const authorized = authorization instanceof Promise ? await authorization : authorization;
            const confirmed = currentAuthority();
            if (confirmed === current) {
              if (!authorized.ok) reject_queued_action(authorized.code, authorized.message);
              return prepared.run(makeActionContext(writer, remote.origin));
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
      const outcome = await execute_action(validation);
      return Object.freeze(make_locus_action_response(request.id, outcome));
    } finally { release(); }
  }

  async function action_status(connection: HostedAttachment, request: Extract<HostedRequest, { type: "action-status" }>): Promise<void> {
    const binding = bind_session(connection, false);
    if (!(binding instanceof Promise ? await binding : binding) || connection.sessionId === undefined || connection.sessionEpoch === undefined) {
      if (!connection.closed && !connection.fenced) send(connection, Object.freeze({ type: "session-rejected", id: request.id,
        code: "LOCUS_SESSION_NOT_ATTACHED", message: "Locus session attachment is unavailable." }));
      return;
    }
    const capturedSessionId = connection.sessionId;
    const capturedEpoch = connection.sessionEpoch;
    if (!attachment_current(connection, capturedSessionId, capturedEpoch)) return;
    const status = read_locus_retained_action_status_internal(server, {
      clientId: request.clientId,
      requestId: request.requestId,
      ...(connection.context === undefined ? {} : { connection: connection.context }),
    });
    if (!attachment_current(connection, capturedSessionId, capturedEpoch)) return;
    if (!status.ok) {
      send(connection, Object.freeze({
        type: "session-rejected",
        id: request.id,
        code: status.code,
        message: status.message,
      }));
      return;
    }
    send(connection, Object.freeze({
      type: "action-status",
      id: request.id,
      requestId: request.requestId,
      state: status.state,
      ...(status.outcome === undefined ? {} : { outcome: status.outcome }),
    }));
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

  function attach(
    notice: (event: LocusAttachmentNotice) => void,
    context?: LocusConnectionContext,
    onClose?: LocusDisposer,
  ): LocusHostedAggregateSemanticAttachment<TActions> {
    // Bind the authenticated principal at transport attachment, including
    // across an asynchronous projection decision.
    const attachedContext = context === undefined ? undefined : Object.freeze({
      ...(context.principalId === undefined ? {} : { principalId: context.principalId }),
      ...(context.attachment === undefined ? {} : { attachment: context.attachment }),
    });
    if (disposed) {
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
    const releaseConnectionActivity = options.internal?.acquireConnectionActivity?.();
    const connection: HostedAttachment = {
      notice,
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
    const dispose = (): void => {
      if (connection.closed) return;
      connection.closed = true;
      end_subscription(connection);
      reject_pending(connection, "Locus attachment closed.");
      connections.delete(connection);
      if (connection.sessionId !== undefined && connection.sessionEpoch !== undefined) {
        sessions.detach(connection.sessionId, connection.sessionEpoch);
      } else if (connection.pendingAttachment?.sessionId !== undefined
        && connection.pendingAttachment.epoch !== undefined) {
        sessions.detach(connection.pendingAttachment.sessionId, connection.pendingAttachment.epoch);
      }
      connection.pendingAttachment = undefined;
      connection.releaseActivity?.();
      connection.releaseActivity = undefined;
      connection.onClose?.();
    };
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
            subscription.recovering = false;
            subscription.cutRevision = undefined;
            subscription.pendingLive.length = 0;
            subscription.pendingLiveBytes = 0;
            subscription.releaseRecoveryActivity?.();
            subscription.releaseRecoveryActivity = undefined;
            reject(connection, "LOCUS_SYNC_FAILED", "Hosted aggregate synchronization failed.", request.id);
          });
          return () => {
            if (connection.subscription !== subscription) return;
            end_subscription(connection, subscription);
          };
        },
      }),
      close: dispose,
    });
  }

  function qualified_session_projection(sessionId: LocusSessionId): LocusEffectiveProjection | undefined {
    const epoch = sessions.epoch(sessionId);
    if (epoch !== undefined && sessions.is_active(sessionId, epoch)) {
      const qualifying = [...connections].some(connection => !connection.closed && !connection.fenced
        && !connection.graphQualified && ((connection.sessionId === sessionId && connection.sessionEpoch === epoch)
          || (connection.pendingAttachment?.sessionId === sessionId && connection.pendingAttachment.epoch === epoch)));
      if (qualifying) return undefined;
    }
    return sessions.projection(sessionId);
  }

  const server = Object.freeze({
    map: options.map,
    logicalMapId: locus.logicalMapId,
    incarnationId: locus.incarnationId,
    get registryDigest() { return locus.registryDigest; },
    get rev() { return locus.rev; },
    attach,
    stage: locus.stage,
    add_libraries,
    add_owned_libraries,
    application,
    dispatch_message,
    create_session,
    sessions: Object.freeze({ key: sessions.key, binding: sessions.binding, credential: sessions.credential, debug: sessions.debug, onChange: sessions.onChange, revoke: sessions.revoke,
      projection: qualified_session_projection, updateProjection: update_projection, dispose: sessions.dispose }),
    actionRequests: Object.freeze({ debug: actionRequests.debug, dispose: actionRequests.dispose }),
    run_exclusive: locus.run_exclusive,
    debug: () => Object.freeze({
      connections: connections.size,
      effectiveLiveWireBytes: maxWireBytes,
      effectiveSnapshotWireBytes: HOSTED_MAX_SNAPSHOT_BYTES,
    }),
    dispose: () => {
      if (disposed) return;
      disposed = true;
      release_application(applicationOwner);
      stopWire();
      for (const connection of [...connections]) {
        connection.closed = true;
        end_subscription(connection);
        reject_pending(connection, "Locus authority closed.");
        connection.onClose?.();
        connection.releaseActivity?.();
        connection.releaseActivity = undefined;
      }
      connections.clear();
      actionRequests.dispose();
      sessions.dispose();
      locus.dispose();
    },
  });
  register_locus_retained_action_status_internal(server, (ingress) => {
    if (disposed) throw new Error("Locus retained action status authority is unavailable.");
    return actionRequests.status(
      ingress.clientId,
      ingress.requestId,
      ingress.connection?.principalId,
    );
  });
  register_locus_application_port(server, application);
  register_locus_semantic_attachment_internal(server,
    ({ notice, connection, onClose }) => attach(notice, connection, onClose), maxWireBytes);
  return server;
  } catch (cause) {
    releaseActionsOnConstructionFailure?.();
    releaseSessionsOnConstructionFailure?.();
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
