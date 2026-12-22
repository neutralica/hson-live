import type { ClientProjectionInstallation } from "../livemap/livemap.hosted.internal.types.js";
import type { ReceivingDelivery, ReceivingTopologyToken } from "../livemap/livemap.receiving-consequence.js";
import { internal_livemap_receiving_authority } from "../livemap/livemap.internal.js";
import { hson_schema_source_digest } from "../../internal/hson-schema/qualified-definition.js";
import type { DocumentAuthoring } from "../livemap/livemap.document.authoring.js";
import type { JsonValue } from "../../core/types.js";
import type {
  LiveMap,
} from "../../types/livemap.types.js";
import type {
  LocusActionTerminalOutcome,
  LocusClientActionResult,
  LocusDisposer,
  EchoActionRequest,
  EchoActionStatusResult,
  EchoSession,
  EchoSessionOptions,
  LocusActionPayloads,
} from "../../types/locus.types.js";
import type { EchoReplicaTransport, EchoSynchronizationSubscription, EchoSynchronizationEnd } from "../../types/echo.transport.types.js";
import type { EchoMapManagementLease } from "../../internal/echo-map-capability.js";
import type { AuthorityProjectionSnapshot, LocusLocalInitializer } from "../../types/locus.projection.types.js";
import { DEFAULT_HOSTED_HTTP_REQUEST_MS, HOSTED_RECOVERY_DELAYS_MS } from "../livemap/livemap.hosted-limits.internal.js";
import { install_client_projection_internal } from "./echo.projection.js";
import { admit_locus_local_initializers, assert_hosted_data_initializers_internal, install_client_local_initializers_internal, locus_local_initializer_digest } from "../locus/locus.local-initializer.js";
import { decode_locus_live_projected_envelope_internal, type LocusLiveProjectedWireEnvelope } from "../locus/locus.live-projection.js";
import { AUTHORITY_PROJECTION_SNAPSHOT_FORMAT, assert_hosted_projection_without_parts, admit_authority_projection_snapshot, client_projection_installation_internal, bind_client_projection_identity_internal, replace_client_projection_identity_internal, advance_client_projection_identity_internal, client_projection_identity_internal, client_projection_features_internal } from "../locus/locus.authority-projection-snapshot.js";
import { locus_projection_contract_digest } from "../locus/locus.projection.js";
import {
  create_echo_semantic_connection_internal,
  type EchoEndpointConnection,
} from "./echo.client.js";
import type {
  LocusHostedAggregateSynchronizationRequest,
} from "../locus/locus.aggregate.transport.internal.js";
import {
  create_echo_replica_lifecycle, editableReplicaInstallation, type EchoReplicaInstallation,
  type EchoAggregateReplicaCapability,
} from "./echo.aggregate-replica.lifecycle.js";
import type { EchoSynchronizationOutput } from "../../types/echo.transport.types.js";
import { EchoSessionError, EchoSyncError } from "./echo.error.js";
import type { DocumentCssActionPosition } from "../../internal/css/document-css-action-subjects.js";


type HostedPlanOutcome = "current" | "reconcile";
const MAX_ESTABLISHMENT_ATTEMPTS = 3;
const OPEN_RETRY_DELAY_MS = 1_000;
const AUTHORIZATION_UNAVAILABLE = "LOCUS_PROJECTION_UNAVAILABLE";
const GRANT_CHANGED = "LOCUS_SYNC_GRANT_CHANGED";
const FEED_OVERFLOW = "LOCUS_SYNC_FEED_OVERFLOW";
const FEED_INTERRUPTED = "LOCUS_SYNC_FEED_INTERRUPTED";
type AggregateSynchronizationOutput = EchoSynchronizationOutput;
type ReceivingAttachment = Readonly<{
  id: string;
  sessionId: string;
  sessionEpoch: number;
  assertManagement: () => void;
}>;

/** @internal */
export type EchoAggregateClientOptions<TActions extends LocusActionPayloads = LocusActionPayloads, Map extends object = LiveMap> = Readonly<{
  transport: EchoReplicaTransport<TActions>;
  /** Required for an unbootstrapped Echo; an existing receiving map supplies it. */
  logicalMapId?: string;
  /** An existing receiving map is restored in place during snapshot recovery. */
  map?: Map;
  clientId?: string;
  actionId?: () => string;
  actionAttemptId?: () => string;
  actionStatusId?: () => string;
  session?: EchoSessionOptions;
  /** @internal Common public Echo shell supplied by deferred replica composition. */
  connection?: EchoEndpointConnection<TActions>;
  /** @internal Management acquired synchronously by the public Echo shell. */
  management?: EchoMapManagementLease;
  /** Unverified transferred current-state evidence; cleared after the first caught-up synchronization. */
  initialStateFingerprint?: string;
  initialInitializerDigest?: string;
  initialSessionBinding?: string;
  transferredInitializers?: readonly LocusLocalInitializer[];
  localAuthoring?: DocumentAuthoring;
  /** Ordinary automatic mounts own this retry schedule. Explicit Echo retains its caller-owned lifecycle. */
  automaticRecovery?: true;
  /** @internal Already-admitted session-authorized initializer definitions. */
  initializers?: readonly LocusLocalInitializer[];
}>;

/** @internal */
export type EchoAggregateRecovery = Readonly<{
  outcome: HostedPlanOutcome;
  revision: number;
}>;

/** @internal */
export type EchoAggregateClient<Map extends object = LiveMap> = Readonly<{
  /** Undefined until an aggregate bootstrap snapshot has passed every validation check. */
  readonly map: Map | undefined;
  readonly logicalMapId: string;
  readonly incarnationId: string | undefined;
  readonly registryDigest: string | undefined;
  readonly lastAppliedRev: number | undefined;
  readonly grantInvalidated: boolean;
  failEstablishment: (reason: Error) => void;
  captureCssActionPosition: () => Readonly<{ at: DocumentCssActionPosition; assertCurrent: () => void }>;
  observeAuthorityPosition: (listener: (revision: number) => void) => LocusDisposer;
  /** @internal Exact aggregate replica owner used by full-Echo composition. */
  readonly replica: EchoAggregateReplicaCapability<Map>;
  readonly clientId: string;
  readonly session: EchoSession;
  /** @internal Direct aggregate synchronization orchestration for mechanism proofs. */
  connect: () => Promise<EchoAggregateRecovery>;
  attachTransport: () => LocusDisposer;
  disconnect: () => void;
  recover: (fresh?: boolean) => Promise<EchoAggregateRecovery>;
  action: (name: string, payload?: JsonValue) => Promise<LocusClientActionResult> & Readonly<{ request: EchoActionRequest }>;
  retryAction: (request: EchoActionRequest) => Promise<LocusClientActionResult> & Readonly<{ request: EchoActionRequest }>;
  actionStatus: (requestId: string) => Promise<EchoActionStatusResult>;
  wait_until_ready: () => Promise<void>;
  dispose: () => void;
  diagnostics: () => Readonly<{
    status: "idle" | "recovering" | "live" | "failed" | "closed";
    pendingLive: number;
  }>;
}>;

/** @internal Aggregate replica/recovery capability composed with the common endpoint. */
export function create_echo_aggregate_client_internal<
  TActions extends LocusActionPayloads = LocusActionPayloads,
>(options: EchoAggregateClientOptions<TActions>): EchoAggregateClient {
  return create_echo_aggregate_receiver<TActions, LiveMap>(options, {
    ...editableReplicaInstallation,
    create: install_client_projection_internal,
    installLocal: (map, seeds, assertCurrent) =>
      install_client_local_initializers_internal(map, seeds, assertCurrent, options.localAuthoring),
  });
}

type EchoProjectionInstallation<Map extends object> = EchoReplicaInstallation<Map> & Readonly<{
  create: (snapshot: ClientProjectionInstallation, scoped: boolean) => Map;
  assertScope?: (projection: Readonly<{ libraries: readonly Pick<AuthorityProjectionSnapshot["libraries"][number], "name" | "mode">[] }>, seeds: readonly LocusLocalInitializer[]) => void;
  installLocal: (map: Map, seeds: readonly LocusLocalInitializer[], assertCurrent?: () => void) => void;
}>;

export function create_echo_aggregate_receiver<TActions extends LocusActionPayloads, Map extends object>(
  options: EchoAggregateClientOptions<TActions, Map>, installation: EchoProjectionInstallation<Map>,
): EchoAggregateClient<Map> {
  if (options.connection !== undefined) {
    return create_registry_echo_semantic_client_internal(Object.freeze({ ...options, connection: options.connection }), false, installation);
  }
  const connection = create_echo_semantic_connection_internal<TActions>({
    transport: options.transport,
    ...(options.clientId === undefined ? {} : { clientId: options.clientId }),
    ...(options.session === undefined ? {} : { session: options.session }),
    ids: {
      ...(options.actionId === undefined ? {} : { actionId: options.actionId }),
      ...(options.actionAttemptId === undefined ? {} : { actionAttemptId: options.actionAttemptId }),
      ...(options.actionStatusId === undefined ? {} : { actionStatusId: options.actionStatusId }),
    },
    operationLossError: (reason) => new Error(reason === "ended"
      ? "Hosted aggregate Echo session ended before the pending operation completed."
      : reason === "fenced"
        ? "Hosted aggregate session attachment was fenced."
        : "Hosted aggregate transport interrupted."),
  });
  return create_registry_echo_semantic_client_internal(Object.freeze({ ...options, connection }), true, installation);
}

function create_registry_echo_semantic_client_internal<
  TActions extends LocusActionPayloads, Map extends object,
>(
  options: EchoAggregateClientOptions<TActions, Map> & Readonly<{
    connection: EchoEndpointConnection<TActions>;
  }>,
  ownsConnection: boolean, installation: EchoProjectionInstallation<Map>,
): EchoAggregateClient<Map> {
  const { localAuthoring } = options;
  const initializers = admit_locus_local_initializers(options.initializers ?? []);
  if (localAuthoring === undefined) assert_hosted_data_initializers_internal(initializers);
  let map = options.map;
  const replica = create_echo_replica_lifecycle(installation, map, options.management);
  let logicalMapId = options.logicalMapId;
  let incarnationId: string | undefined;
  let registryDigest: string | undefined;
  let projectionDigest: string | undefined = map === undefined ? undefined : client_projection_identity_internal(map);
  let projectionSequence = 0;
  let cutSessionBinding: string | undefined;
  let grantInvalidated = false;
  let initialStateFingerprint = options.initialStateFingerprint;
  let initialInitializerDigest = options.initialInitializerDigest
    ?? (options.initializers === undefined ? undefined : locus_local_initializer_digest(initializers));
  let installedInitializerDigest = initialInitializerDigest;
  let initialSessionBinding = options.initialSessionBinding;
  let transferredInitializers = options.transferredInitializers;
  let projectionFeatures: readonly string[] = map === undefined ? [] : client_projection_features_internal(map) ?? [];
  let authorityRev: number | undefined;
  const authorityPositionListeners = new Set<(revision: number) => void>();
  const publishAuthorityPosition = (assertCurrent?: () => void): void => {
    if (authorityRev === undefined) return;
    for (const listener of [...authorityPositionListeners]) {
      assertCurrent?.();
      listener(authorityRev);
    }
    assertCurrent?.();
  };
  if (map !== undefined) {
    const projection = replica.clientProjection();
    const snapshot = projection === undefined ? replica.hostedPosition() : undefined;
    logicalMapId ??= projection?.authority.logicalMapId ?? snapshot?.authority.logicalMapId;
    incarnationId = projection?.authority.incarnationId ?? snapshot?.authority.incarnationId;
    registryDigest = projection?.registry.digest ?? snapshot?.registryDigest;
    authorityRev = projection?.revision ?? snapshot?.revision;
  }
  if (logicalMapId === undefined || logicalMapId.length === 0) {
    replica.dispose();
    throw new Error("Hosted aggregate Echo requires logicalMapId before bootstrap.");
  }
  const clientLogicalMapId = logicalMapId;
  let status: "idle" | "recovering" | "live" | "failed" | "closed" = "idle";
  let attachmentAvailable = false;
  let syncSubscription: EchoSynchronizationSubscription | undefined;
  let openingRecovery: Readonly<{ id: string; controller: AbortController }> | undefined;
  let preservedControlId: string | undefined;
  const compositionDisposers: LocusDisposer[] = [];
  // Keep the cursor current before installation listeners can accept another
  // message.
  function observeInstalledPosition(installedMap: Map): void {
    compositionDisposers.push(internal_livemap_receiving_authority(installedMap).observeAuthorityPosition(() => {
      authorityRev = replica.clientProjection()?.revision ?? replica.hostedPosition().revision;
    }, "installed"));
  }
  if (map !== undefined) observeInstalledPosition(map);
  let nextId = 0;
  let recovery: ReceivingAttachment & Readonly<{
    resolve: (value: EchoAggregateRecovery) => void;
    reject: (reason: Error) => void;
    outcome?: HostedPlanOutcome;
    projectionDigest?: string;
    cutSessionBinding?: string;
    initializerDigest?: string;
    projectionSequence?: number;
    registryDigest?: string;
    snapshotInitializers?: readonly LocusLocalInitializer[];
    snapshotReceiving?: boolean;
    completing?: boolean;
    headRev?: number;
  }> | undefined;
  let liveRecovery: ReceivingAttachment | undefined;
  let reopening: Readonly<{ attachment: ReceivingAttachment; generation: number; delay: boolean }> | undefined;
  let cancelRetryDelay: (() => void) | undefined;
  let automaticRetry: ReturnType<typeof setTimeout> | undefined;
  let automaticDeadline: ReturnType<typeof setTimeout> | undefined;
  let automaticAttempts = 0;
  let automaticEnabled = false;
  let automaticRenewAttempted = false;
  let automaticEpisode = 0;
  let lastCaughtUp: number | undefined;
  let failure: Error | undefined;
  const readyWaiters = new Set<Readonly<{ resolve: () => void; reject: (reason: Error) => void }>>();

  const endpoint = options.connection.endpoint;
  const clientId = endpoint.clientId;

  function onSessionStateChange(): void {
    if (endpoint.session.status !== "disposed" || status === "closed" || replica.disposed) return;
    const error = new Error("Hosted aggregate Echo session is disposed.");
    // The session owns terminality. Reuse the existing failure and replica
    // disposal machinery, including waiter rejection and management release.
    try { interruptRecovery(error, true, true); }
    finally { replica.dispose(); }
  }
  compositionDisposers.push(options.connection.onReadyChange(onSessionStateChange));
  onSessionStateChange();
  compositionDisposers.push(options.connection.onAttachmentLost((reason, error) => {
    const retryAttachment = reason === "disconnect" && error instanceof EchoSessionError
      && error.code === "LOCUS_SESSION_NOT_ATTACHED";
    if (!retryAttachment) {
      automaticEnabled = false;
      automaticEpisode += 1;
    }
    if (reason === "ended") {
      failReplica(new EchoSyncError(AUTHORIZATION_UNAVAILABLE, error.message, error));
    } else if (reason === "fenced") interruptRecovery(error, false, true);
    else if (retryAttachment) scheduleAutomaticRecovery(true);
  }));
  compositionDisposers.push(options.connection.onAvailabilityChange((nextConnected) => {
      if (nextConnected) {
        attachmentAvailable = true;
        return;
      }
      if (!attachmentAvailable) return;
      attachmentAvailable = false;
      const error = new Error("Hosted aggregate Echo disconnected.");
      interruptRecovery(error, false, true);
  }));

  function onSyncEnd(id: string, input: EchoSynchronizationEnd): void {
    const active = recovery ?? liveRecovery;
    if (active?.id !== id) return;
    const stillOwns = () => recovery === active || liveRecovery === active;
    let end: EchoSynchronizationEnd;
    try {
      const assertManagement = replica.captureManagementFence();
      end = Object.freeze({ kind: input.kind, cause: input.cause });
      assertManagement(); active.assertManagement();
    } catch (cause) {
      if (stillOwns()) failReplica(cause instanceof Error ? cause : new Error("Hosted synchronization end was revoked."));
      return;
    }
    if (!stillOwns()) return;
    syncSubscription = undefined;
    if (status === "closed" || end.kind === "cancelled") return;
    if (end.kind === "invalid") {
      failReplica(end.cause instanceof Error ? end.cause : new Error("Invalid hosted synchronization."));
      return;
    }
    const error = end.cause instanceof EchoSyncError ? end.cause
      : new EchoSyncError(FEED_INTERRUPTED, "Hosted synchronization was interrupted.", end.cause);
    interruptFeed(id, error, openingRecovery?.id === id);
  }

  function canReopen(session: ReceivingAttachment, generation: number): boolean {
    if (nextId !== generation || recovery !== undefined || liveRecovery !== undefined
      || status !== "idle" || replica.disposed || !attachmentAvailable
      || endpoint.session.status !== "attached" || endpoint.session.sessionId !== session.sessionId
      || endpoint.session.epoch !== session.sessionEpoch) return false;
    try { session.assertManagement(); return true; }
    catch { return false; }
  }

  function interruptFeed(id: string, error: EchoSyncError, failedWhileOpening = false): void {
    const live = liveRecovery, active = recovery ?? live;
    if (active?.id !== id) return;
    if (error.code === GRANT_CHANGED) {
      grantInvalidated = true;
      cutSessionBinding = undefined;
    }
    const generation = nextId;
    if (options.automaticRecovery && lastCaughtUp !== undefined) {
      if (live !== undefined && performance.now() - lastCaughtUp >= 30_000) automaticAttempts = 0;
      interruptRecovery(error, false, true);
      scheduleAutomaticRecovery();
      return;
    }
    reopening = Object.freeze({ attachment: active, generation, delay: failedWhileOpening });
    try { interruptRecovery(error, false, true); }
    finally {
      if (live?.id === id && canReopen(live, generation)) queueMicrotask(() => {
        if (canReopen(live, generation)) void recover_feed().catch(() => {});
      });
    }
  }

  function scheduleAutomaticRecovery(renew = false): void {
    if (!automaticEnabled || lastCaughtUp === undefined || endpoint.session.credential === undefined || replica.disposed
      || status !== "idle" || automaticRetry !== undefined) return;
    const immediateRenewal = renew && !automaticRenewAttempted;
    if (immediateRenewal) automaticRenewAttempted = true;
    const delay = immediateRenewal ? 40 : HOSTED_RECOVERY_DELAYS_MS[Math.min(automaticAttempts++, HOSTED_RECOVERY_DELAYS_MS.length - 1)]!;
    const generation = nextId;
    const episode = automaticEpisode;
    automaticRetry = setTimeout(() => {
      automaticRetry = undefined;
      if (status !== "idle" || generation !== nextId || episode !== automaticEpisode || replica.disposed) return;
      void connect_client().catch(cause => {
        if (episode !== automaticEpisode) return;
        if (cause instanceof EchoSessionError && (cause.code === "LOCUS_SESSION_ALREADY_GONE"
          || cause.code === "LOCUS_SESSION_CREDENTIAL_EXPIRED" || cause.code === "LOCUS_SESSION_CREDENTIAL_REVOKED")) {
          failReplica(cause);
        } else scheduleAutomaticRecovery();
      });
    }, delay);
  }

  function stopRetryDelay(): void {
    const cancel = cancelRetryDelay;
    cancelRetryDelay = undefined;
    cancel?.();
  }

  function waitForRetryDelay(): Promise<boolean> {
    return new Promise(resolve => {
      const timer = setTimeout(() => {
        cancelRetryDelay = undefined;
        resolve(true);
      }, OPEN_RETRY_DELAY_MS);
      cancelRetryDelay = () => { clearTimeout(timer); resolve(false); };
    });
  }

  function next(prefix: string): string {
    nextId += 1;
    return `${prefix}-${nextId}`;
  }

  function interruptRecovery(error: Error, failed = false, cancelSubscription = false): void {
    stopRetryDelay();
    clearTimeout(automaticRetry);
    automaticRetry = undefined;
    clearTimeout(automaticDeadline);
    const active = recovery, opening = openingRecovery;
    // Attachment fencing and failed establishment retain the control channel
    // for session reattachment/detach. Transport loss and terminal session
    // disposal cancel that binding.
    const subscription = cancelSubscription ? syncSubscription : undefined;
    if (cancelSubscription) preservedControlId = undefined;
    const waiters = failed ? [...readyWaiters] : [];
    if (failed) readyWaiters.clear();
    // Detach every resource of this invocation before application callbacks can
    // open a replacement. The remaining cleanup uses only captured resources.
    recovery = undefined;
    liveRecovery = undefined;
    openingRecovery = undefined;
    if (cancelSubscription) syncSubscription = undefined;
    const publish = status !== "closed" && (failed || status === "recovering" || status === "live");
    if (publish) status = failed ? "failed" : "idle";
    active?.reject(error);
    for (const waiter of waiters) waiter.reject(error);
    try {
      if (publish) {
        if (failed) replica.markFailed(error);
        else replica.markRecovering();
      }
    } finally {
      try { if (opening?.id !== preservedControlId) opening?.controller.abort(error); }
      finally { subscription?.cancel(); }
    }
  }

  function recoveryCurrent(active: NonNullable<typeof recovery>): boolean {
    return recovery === active
      && endpoint.session.status === "attached"
      && endpoint.session.sessionId === active.sessionId
      && endpoint.session.epoch === active.sessionEpoch;
  }

  function receivingDelivery(assertCurrent: () => void, afterDigest = projectionDigest,
    afterSequence = projectionSequence, continuity?: ReceivingDelivery["continuity"]): ReceivingDelivery {
    const before = Object.freeze({ digest: projectionDigest, sequence: projectionSequence });
    const after = Object.freeze({ digest: afterDigest, sequence: afterSequence });
    return Object.freeze({ before, after, continuity, assertCurrent: () => {
      assertCurrent();
      // Cut installation can publish before Echo advances its authorized grant cursor.
      if (![before, after].some(position => position.digest === projectionDigest && position.sequence === projectionSequence)) {
        throw new Error("Receiving consequence grant has been superseded.");
      }
    } });
  }

  function retireReceived(): void {
    cutSessionBinding = undefined;
    initialStateFingerprint = undefined;
    initialInitializerDigest = undefined;
    initialSessionBinding = undefined;
    transferredInitializers = undefined;
    if (map === undefined || incarnationId === undefined || authorityRev === undefined
      || replica.clientProjection()?.libraries.length === 0 && projectionFeatures.length === 0) return;
    const authority = Object.freeze({ logicalMapId: clientLogicalMapId, incarnationId });
    const digest = locus_projection_contract_digest(authority, [], [], []);
    const snapshot = admit_authority_projection_snapshot(Object.freeze({
      format: AUTHORITY_PROJECTION_SNAPSHOT_FORMAT,
      authority, revision: authorityRev, projectionDigest: digest, libraries: Object.freeze([]),
      systemFeatures: Object.freeze([]), writableDocuments: Object.freeze([]), system: null,
    }));
    const composition = client_projection_installation_internal(snapshot);
    const assertManagement = replica.captureManagementFence();
    replica.restoreHosted(composition, assertManagement, {
      ...receivingDelivery(assertManagement, digest), terminalWithdrawal: true,
    });
    assertManagement();
    replace_client_projection_identity_internal(map, projectionDigest, snapshot);
    projectionDigest = digest;
    registryDigest = composition.registry.digest;
    projectionFeatures = snapshot.systemFeatures;
  }

  function failReplica(error: Error, keepControlId?: string): void {
    if (status === "closed" || replica.disposed) return;
    const mustRetire = grantInvalidated || (error instanceof EchoSyncError && error.code === AUTHORIZATION_UNAVAILABLE)
      || (error instanceof EchoSessionError && (error.code === "LOCUS_SESSION_CREDENTIAL_REVOKED"
        || error.code === "LOCUS_SESSION_CREDENTIAL_EXPIRED" || error.code === "LOCUS_SESSION_ALREADY_GONE"));
    if (status === "failed") {
      if (mustRetire) retireReceived();
      return;
    }
    failure = error;
    preservedControlId = keepControlId;
    const generation = nextId;
    try { interruptRecovery(error, true, keepControlId === undefined); }
    finally { if (mustRetire && generation === nextId && !replica.disposed) retireReceived(); }
  }

  function disconnect(): void {
    options.connection.echo.disconnect();
  }

  function attachTransport(): LocusDisposer {
    return options.connection.echo.connect();
  }

  async function recover_feed(fresh = false): Promise<EchoAggregateRecovery> {
    for (let attempt = 1; ; attempt += 1) {
      const opening = recover_once(fresh);
      const generation = nextId;
      try { return await opening; }
      catch (cause) {
        const interrupted = reopening;
        if (!(cause instanceof EchoSyncError)
          || (cause.code !== FEED_INTERRUPTED && cause.code !== FEED_OVERFLOW && cause.code !== GRANT_CHANGED)
          || interrupted?.generation !== generation || !canReopen(interrupted.attachment, generation)) throw cause;
        if (attempt >= MAX_ESTABLISHMENT_ATTEMPTS) {
          const error = new EchoSyncError(cause.code, "Hosted synchronization repeatedly failed to establish a current cut.", cause);
          failReplica(error);
          throw error;
        }
        if (interrupted.delay && (!(await waitForRetryDelay()) || !canReopen(interrupted.attachment, generation))) throw cause;
      }
    }
  }

  function recover_once(fresh: boolean): Promise<EchoAggregateRecovery> {
    if (status === "closed") return Promise.reject(new Error("Hosted aggregate Echo is closed."));
    if (endpoint.session.status === "disposed") return Promise.reject(new Error("Hosted aggregate Echo session is disposed."));
    if (!attachmentAvailable) return Promise.reject(new Error("Hosted aggregate synchronization requires a connected transport."));
    if (recovery !== undefined) return Promise.reject(new Error("Hosted aggregate synchronization is already in progress."));
    if (endpoint.session.status !== "attached" || endpoint.session.sessionId === undefined || endpoint.session.epoch === undefined) {
      return Promise.reject(new Error("Hosted aggregate synchronization requires an attached session."));
    }
    if (endpoint.session.logicalMapId !== clientLogicalMapId) {
      return Promise.reject(new Error("Hosted aggregate session authority does not match the configured synchronization target."));
    }
    if (map !== undefined) {
      const projection = replica.clientProjection();
      if (projection !== undefined) {
        incarnationId = projection.authority.incarnationId;
        registryDigest = projection.registry.digest;
        authorityRev = projection.revision;
      } else {
        const snapshot = replica.hostedPosition();
        incarnationId = snapshot.authority.incarnationId;
        registryDigest = snapshot.registryDigest;
      }
      projectionDigest = client_projection_identity_internal(map);
    }
    const assertManagement = replica.captureManagementFence();
    stopRetryDelay();
    reopening = undefined;
    clearTimeout(automaticRetry);
    automaticRetry = undefined;
    const id = next("recover");
    const controller = new AbortController();
    if (options.automaticRecovery) automaticDeadline = setTimeout(() => {
      // A framing-ready stream may still be holding a cut. This deadline owns
      // cancellation, unlike the transport end callback for a closed stream.
      interruptFeed(id, new EchoSyncError(FEED_INTERRUPTED, "Hosted recovery exceeded its request window."),
        openingRecovery?.id === id);
    }, DEFAULT_HOSTED_HTTP_REQUEST_MS);
    preservedControlId = undefined;
    liveRecovery = undefined;
    openingRecovery = Object.freeze({ id, controller });
    const recoverySessionId = endpoint.session.sessionId;
    const recoverySessionEpoch = endpoint.session.epoch;
    return new Promise<EchoAggregateRecovery>((resolve, reject) => {
      recovery = Object.freeze({
        id,
        sessionId: recoverySessionId,
        sessionEpoch: recoverySessionEpoch,
        assertManagement,
        resolve,
        reject,
      });
      const active = recovery;
      status = "recovering";
      failure = undefined;
      try {
        replica.markRecovering();
        assertManagement();
        if (!recoveryCurrent(active)) throw new Error("Hosted recovery changed while opening.");
      } catch (cause) {
        const error = cause instanceof Error ? cause : new Error("Hosted recovery failed while opening.");
        if (recovery === active) failReplica(error);
        reject(error);
        return;
      }
      const request: LocusHostedAggregateSynchronizationRequest = Object.freeze({
        type: "recover",
        id,
        logicalMapId: clientLogicalMapId,
        ...(fresh || incarnationId === undefined || registryDigest === undefined || projectionDigest === undefined || authorityRev === undefined
          ? {}
          : { cursor: Object.freeze({ incarnationId, registryDigest, projectionDigest,
            projectionSequence, lastAppliedRev: authorityRev,
            ...(cutSessionBinding === undefined ? {} : { cutSessionBinding }),
            ...(initialStateFingerprint === undefined ? {} : { initialStateFingerprint }),
            ...(initialInitializerDigest === undefined ? {} : { initialInitializerDigest }),
            ...(initialSessionBinding === undefined ? {} : { initialSessionBinding }) }) }),
      });
      const openFailed = (cause: unknown): void => {
        // Keep the opening identity until onSyncEnd chooses the existing retry
        // policy. Older failures cannot clear a callback's replacement opening.
        try { onSyncEnd(id, Object.freeze({ kind: "interrupted", cause })); }
        catch (error) { report_recovery_callback_failure(error); }
        finally { if (openingRecovery?.id === id) openingRecovery = undefined; }
      };
      try {
        void options.transport.synchronization.open(request, Object.freeze({
          onOutput(output) {
            if (recovery?.id !== id && liveRecovery?.id !== id) return;
            try { receiveReplica(output); }
            catch (cause) {
              // An older invocation cannot fail a replacement recovery opened by a callback.
              if (recovery?.id === id || liveRecovery?.id === id) {
                failReplica(cause instanceof Error ? cause : new Error("Hosted aggregate replica failed."));
              }
            }
          },
          onEnd: (end) => onSyncEnd(id, end),
        }), { signal: controller.signal }).then((subscription) => {
          if (openingRecovery?.id === id) openingRecovery = undefined;
          if (status === "closed" || (recovery?.id !== id && liveRecovery?.id !== id && preservedControlId !== id)) {
            subscription.cancel();
          } else syncSubscription = subscription;
        }, openFailed).catch(report_recovery_callback_failure);
      } catch (cause) { openFailed(cause); }
    });
  }

  async function connect_client(): Promise<EchoAggregateRecovery> {
    attachTransport();
    if (endpoint.session.status !== "attached") {
      if (endpoint.session.credential === undefined) await endpoint.session.create();
      else await endpoint.session.reattach(endpoint.session.credential);
    }
    return recover_feed();
  }

  function receiveReplica(message: AggregateSynchronizationOutput): void {
    // Retain the entry grant before even the envelope's discriminant can run caller code.
    const assertEntry = replica.captureRestorationFence();
    const assertManagement = replica.captureManagementFence();
    const entryRecovery = recovery, entryLive = liveRecovery;
    let invocation = entryRecovery ?? entryLive;
    const entryRevision = authorityRev, entryDigest = projectionDigest, entrySequence = projectionSequence;
    const assertInvocation = () => {
      assertManagement();
      invocation?.assertManagement();
      if (invocation === undefined || (invocation !== recovery && invocation !== liveRecovery)
        || endpoint.session.status !== "attached" || endpoint.session.sessionId !== invocation.sessionId
        || endpoint.session.epoch !== invocation.sessionEpoch) throw new Error("Hosted message invocation was revoked.");
    };
    const assertAdmission = () => {
      assertEntry(); assertInvocation();
      if (authorityRev !== entryRevision || projectionDigest !== entryDigest || projectionSequence !== entrySequence) {
        throw new Error("Hosted message position changed during admission.");
      }
    };
    const type = message.type;
    const id = message.id;
    // Stale receipts have no authority, including permission to fail a new feed.
    if (invocation === undefined || invocation.id !== id) return;
    assertInvocation();
    if (type === "synchronization-failure") {
      if (recovery?.id !== id && liveRecovery?.id !== id) return;
      const error = new EchoSyncError(message.error.code ?? "LOCUS_SYNC_FAILED", message.error.message);
      assertAdmission();
      if (error.code === FEED_OVERFLOW || error.code === GRANT_CHANGED) interruptFeed(id, error);
      else failReplica(error, id);
      return;
    }
    if (type === "recovery-plan") {
      const active = current_recovery(id, entryRecovery);
      if (active === undefined) return;
      if (active.outcome !== undefined) throw new Error("Hosted recovery received a duplicate plan.");
      const outcome = message.outcome;
      const plan = Object.freeze({ headRev: message.headRev, logicalMapId: message.logicalMapId,
        incarnationId: message.incarnationId, outcome, projectionDigest: message.projectionDigest,
        registryDigest: message.registryDigest, projectionSequence: message.projectionSequence ?? 0,
        cutSessionBinding: message.cutSessionBinding, initializerDigest: message.initializerDigest });
      if (!Number.isSafeInteger(plan.headRev) || plan.headRev < 0
        || (plan.incarnationId === incarnationId && authorityRev !== undefined && plan.headRev < authorityRev)) {
        throw new Error("Hosted recovery plan revision is stale or invalid.");
      }
      if (plan.logicalMapId !== clientLogicalMapId
        || plan.logicalMapId !== endpoint.session.logicalMapId
        || plan.incarnationId !== endpoint.session.incarnationId) {
        throw new Error("Hosted recovery plan authority fence is incompatible with the attached session.");
      }
      if ((plan.outcome !== "current" && plan.outcome !== "reconcile")
        || !Number.isSafeInteger(plan.projectionSequence) || plan.projectionSequence < 0
        || typeof plan.cutSessionBinding !== "string" || plan.cutSessionBinding.length === 0) {
        throw new Error("Hosted cut plan is invalid.");
      }
      const transferred = cutSessionBinding === undefined && initialStateFingerprint !== undefined
        && initialInitializerDigest !== undefined && initialSessionBinding !== undefined;
      const installedBinding = transferred ? initialSessionBinding : cutSessionBinding;
      if (plan.outcome === "current" && (plan.headRev !== authorityRev || plan.incarnationId !== incarnationId
        || plan.registryDigest !== registryDigest || plan.projectionDigest !== projectionDigest
        || (!transferred && plan.projectionSequence !== projectionSequence) || plan.cutSessionBinding !== installedBinding
        || plan.initializerDigest !== installedInitializerDigest)) {
        throw new Error("Hosted confirmation does not match the installed authorized cut.");
      }
      assertAdmission();
      if (!recoveryCurrent(active)) throw new Error("Hosted recovery attachment changed during plan admission.");
      recovery = Object.freeze({ ...active, outcome: plan.outcome, headRev: plan.headRev,
        projectionDigest: plan.projectionDigest, registryDigest: plan.registryDigest,
        projectionSequence: plan.projectionSequence, cutSessionBinding: plan.cutSessionBinding, initializerDigest: plan.initializerDigest });
      return;
    }
    if (type === "recovery-snapshot") {
      const active = current_recovery(id, entryRecovery);
      if (active === undefined) {
        if (liveRecovery?.id === id) throw new Error("Hosted recovery received a duplicate snapshot after completion.");
        return;
      }
      if (active.outcome !== "reconcile" || active.snapshotInitializers !== undefined || active.snapshotReceiving) throw new Error("Hosted recovery received an unexpected or duplicate aggregate snapshot.");
      // Reserve this single receipt before inspection; reentrant delivery cannot install another.
      const receiving = Object.freeze({ ...active, snapshotReceiving: true });
      recovery = receiving;
      invocation = receiving;
      const snapshotInitializers = install_snapshot(message.snapshot, message.local, message.continuingLibraries, message.continuingEvents,
        receiving, assertAdmission, assertInvocation);
      if (recoveryCurrent(receiving)) recovery = Object.freeze({
        ...receiving, snapshotReceiving: false, snapshotInitializers,
      });
      return;
    }
    if (type === "commit" || type === "progress" || type === "projection-change") {
      if (status !== "live" || entryLive?.id !== id) {
        throw new Error("Hosted live publication arrived before its current cut.");
      }
      if (type === "projection-change") apply_projection_change(message, assertAdmission, assertInvocation);
      else {
        assert_projection_message(message);
        if (type === "commit") apply_live_envelope(message.commit, assertAdmission, assertInvocation);
        else apply_progress(message.progress, assertAdmission, assertInvocation);
      }
      return;
    }
    if (type === "recovery-caught-up") {
      const active = current_recovery(id, entryRecovery);
      if (active === undefined) return;
      if (active.completing) throw new Error("Hosted recovery received a reentrant completion.");
      const completing = Object.freeze({ ...active, completing: true });
      recovery = completing;
      invocation = completing;
      const evidence = Object.freeze({ throughRev: message.throughRev, logicalMapId: message.logicalMapId,
        incarnationId: message.incarnationId, registryDigest: message.registryDigest,
        projectionDigest: message.projectionDigest, projectionSequence: message.projectionSequence ?? 0 });
      const assertCut = () => {
        assertInvocation();
        if (authorityRev !== entryRevision || projectionDigest !== entryDigest || projectionSequence !== entrySequence
          || !recoveryCurrent(completing)) throw new Error("Hosted recovery attachment changed during completion.");
        const installed = replica.clientProjection();
        if (installed !== undefined && (installed.revision !== authorityRev
          || installed.authority.logicalMapId !== clientLogicalMapId || installed.authority.incarnationId !== incarnationId
          || installed.registry.digest !== registryDigest)) throw new Error("Hosted recovery installed position is incompatible.");
      };
      assertAdmission();
      assertCut();
      if (active.outcome === undefined || (active.outcome === "reconcile" && active.snapshotInitializers === undefined)
        || active.headRev === undefined || !Number.isSafeInteger(evidence.throughRev)
        || evidence.throughRev !== active.headRev) throw new Error("Hosted recovery has not established its announced cut.");
      if (evidence.logicalMapId !== clientLogicalMapId || evidence.incarnationId !== incarnationId
        || evidence.registryDigest !== registryDigest || evidence.projectionDigest !== projectionDigest) {
        throw new Error("Hosted recovery caught-up fence is incompatible with this receiving map.");
      }
      if (authorityRev !== evidence.throughRev) {
        throw new Error("Hosted recovery caught-up authority revision does not match the Echo cursor.");
      }
      if (evidence.projectionSequence !== active.projectionSequence) {
        throw new Error("Hosted recovery projection sequence is incompatible.");
      }
      const cutInitializers = active.outcome === "current" ? transferredInitializers : active.snapshotInitializers;
      if (cutInitializers !== undefined && map !== undefined) {
        installation.installLocal(map, cutInitializers, assertAdmission);
      }
      const assertInstalled = replica.captureRestorationFence();
      const assertCompletion = () => { assertInstalled(); assertCut(); };
      assertCompletion();
      status = "live";
      clearTimeout(automaticDeadline);
      if (options.automaticRecovery) {
        automaticEnabled = true;
        automaticRenewAttempted = false;
        lastCaughtUp = performance.now();
      }
      replica.markReady(assertCompletion);
      // Readiness listeners can revoke the grant or attachment too.
      assertCompletion();
      projectionSequence = evidence.projectionSequence;
      initialStateFingerprint = undefined;
      initialInitializerDigest = undefined;
      initialSessionBinding = undefined;
      transferredInitializers = undefined;
      cutSessionBinding = active.cutSessionBinding;
      installedInitializerDigest = active.initializerDigest;
      grantInvalidated = false;
      recovery = undefined;
      liveRecovery = Object.freeze({ id: active.id, sessionId: active.sessionId, sessionEpoch: active.sessionEpoch,
        assertManagement: active.assertManagement });
      active.resolve(Object.freeze({ outcome: active.outcome, revision: evidence.throughRev }));
      if (endpoint.ready) {
        for (const waiter of [...readyWaiters]) waiter.resolve();
        readyWaiters.clear();
      }
      return;
    }
    throw new Error("Unknown hosted aggregate synchronization output.");
  }

  function assert_projection_message(message: Readonly<{ projectionSequence: number; projectionDigest: string }>): void {
    if (message.projectionSequence !== projectionSequence || message.projectionDigest !== projectionDigest) {
      throw new Error("Hosted authority message projection fence is incompatible.");
    }
  }

  function current_recovery(id: string, active: typeof recovery): NonNullable<typeof recovery> | undefined {
    if (active === undefined || active.id !== id || !recoveryCurrent(active)) return undefined;
    return active;
  }

  function install_snapshot(input: AuthorityProjectionSnapshot, inputLocal: unknown, continuing: unknown, continuingEvents: unknown,
    active: NonNullable<typeof recovery>, assertEntry: () => void, assertManagement: () => void): readonly LocusLocalInitializer[] {
    const assertAcceptance = () => {
      assertEntry();
      if (!recoveryCurrent(active)) throw new Error("Hosted recovery attachment changed during restoration.");
    };
    const snapshot = admit_authority_projection_snapshot(input, true);
    const local = admit_locus_local_initializers(inputLocal);
    if (locus_local_initializer_digest(local) !== active.initializerDigest) {
      throw new Error("Hosted cut initializers do not match the authorized plan.");
    }
    if (active.outcome !== "reconcile" || snapshot.revision !== active.headRev
      || active.projectionDigest !== snapshot.projectionDigest
      || snapshot.authority.logicalMapId !== clientLogicalMapId
      || snapshot.authority.incarnationId !== endpoint.session.incarnationId) {
      throw new Error("Hosted projected snapshot fence is incompatible.");
    }
    const composition = client_projection_installation_internal(snapshot, true);
    assertAcceptance();
    if (active.registryDigest !== composition.registry.digest) throw new Error("Hosted projected snapshot registry is incompatible.");
    const admitContinuity = (input: unknown, events: boolean): readonly string[] | undefined => {
      if (input === undefined) return undefined;
      const selected = new Set(snapshot.libraries.filter(entry => !events || entry.mode === "document").map(entry => entry.name));
      const owned = own_sync_evidence(input);
      if (cutSessionBinding === undefined || active.cutSessionBinding !== cutSessionBinding
        || snapshot.authority.incarnationId !== incarnationId || snapshot.projectionDigest !== projectionDigest
        || active.projectionSequence !== projectionSequence || composition.registry.digest !== registryDigest
        || events && !snapshot.systemFeatures.includes("interactions")
        || !Array.isArray(owned) || owned.length === 0 || owned.length > selected.size
        || new Set(owned).size !== owned.length
        || [...owned].some(name => typeof name !== "string" || !selected.has(name))) {
        throw new Error("Hosted cut continuity is outside the established projection.");
      }
      return Object.freeze(owned);
    };
    const continuity = Object.freeze({ libraries: admitContinuity(continuing, false), events: admitContinuity(continuingEvents, true) });
    try {
      installation.assertScope?.(snapshot, local);
      if (localAuthoring === undefined) {
        assert_hosted_data_initializers_internal(local);
        assert_hosted_projection_without_parts(snapshot.libraries);
      }
    } catch (cause) {
      // An unsupported cut cannot preserve a superseded projection when
      // the grant changed while disconnected and no invalidation reached us.
      if (snapshot.projectionDigest !== projectionDigest) grantInvalidated = true;
      throw cause;
    }
    if (map === undefined) {
      if (composition.registry.libraries.length > 0 || local.length > 0 || initializers.length > 0) {
        const created = installation.create(composition, true);
        installation.installLocal(created, initializers);
        assertAcceptance();
        replica.attachMap(created);
        map = created;
        observeInstalledPosition(created);
      }
    } else {
      if (replica.clientProjection() === undefined) throw new Error("Hosted projected restore requires a composed client LiveMap.");
      replica.restoreHosted(composition, assertAcceptance,
        receivingDelivery(assertManagement, snapshot.projectionDigest, active.projectionSequence, continuity));
    }
    const assertInstalledCut = () => {
      const installed = replica.clientProjection();
      // Installation may have synchronously accepted further work. Adopt its
      // actual position, then reject this obsolete attempt without undoing it.
      if (installed !== undefined) authorityRev = installed.revision;
      assertManagement();
      if (!recoveryCurrent(active)) throw new Error("Hosted recovery attachment changed during snapshot completion.");
      if (installed !== undefined && (installed.revision !== snapshot.revision
        || installed.authority.logicalMapId !== snapshot.authority.logicalMapId
        || installed.authority.incarnationId !== snapshot.authority.incarnationId
        || installed.registry.digest !== composition.registry.digest)) {
        throw new Error("Hosted recovery advanced beyond its snapshot cut during installation.");
      }
    };
    assertInstalledCut();
    if (map !== undefined) {
      if (client_projection_identity_internal(map) === undefined) bind_client_projection_identity_internal(map, snapshot, true);
      else replace_client_projection_identity_internal(map, projectionDigest, snapshot, true);
    }
    incarnationId = snapshot.authority.incarnationId;
    registryDigest = composition.registry.digest;
    projectionDigest = snapshot.projectionDigest;
    projectionFeatures = snapshot.systemFeatures;
    if (map === undefined) authorityRev = snapshot.revision;
    publishAuthorityPosition(assertInstalledCut);
    assertInstalledCut();
    return local;
  }

  function apply_projection_change(message: import("../locus/locus.aggregate.transport.internal.js").LocusHostedProjectionChange,
    assertAcceptance: () => void, assertInvocation: () => void): void {
    message = own_sync_evidence(message);
    const local = admit_locus_local_initializers(message.local);
    if (locus_local_initializer_digest(local) !== message.initializerDigest) {
      throw new Error("Hosted projection initializers do not match their digest.");
    }
    const previousSequence = projectionSequence;
    const assertProjectionPosition = () => {
      assertInvocation();
      if (authorityRev !== message.authorityRev || projectionSequence !== previousSequence
        || projectionDigest !== message.previousDigest) throw new Error("Projection changed during installation publication.");
    };
    assertAcceptance();
    if (authorityRev === undefined || projectionDigest === undefined
      || registryDigest === undefined || incarnationId === undefined
      || message.logicalMapId !== clientLogicalMapId || message.incarnationId !== incarnationId
      || !Number.isSafeInteger(message.sequence) || message.sequence < 0
      || message.authorityRev !== authorityRev
      || message.sequence !== projectionSequence + 1
      || message.previousDigest !== projectionDigest
      || (message.reconciliation === undefined
        && JSON.stringify(message.systemFeatures) !== JSON.stringify(projectionFeatures))) {
      throw new Error("Hosted projection change fence is incompatible.");
    }
    const nextDigest = locus_projection_contract_digest(Object.freeze({ logicalMapId: clientLogicalMapId, incarnationId }),
      message.libraries, message.systemFeatures, message.writableDocuments);
    if (nextDigest !== message.projectionDigest) throw new Error("Hosted projection change digest is incompatible.");
    if (localAuthoring === undefined) assert_hosted_data_initializers_internal(local);
    installation.assertScope?.(message, local);
    if (message.reconciliation !== undefined) {
      if (message.topology !== undefined || message.system !== undefined) {
        throw new Error("Hosted projection reconciliation is ambiguous.");
      }
      const snapshot = admit_authority_projection_snapshot(message.reconciliation, true);
      const composition = client_projection_installation_internal(snapshot, true);
      if (snapshot.authority.logicalMapId !== clientLogicalMapId
        || snapshot.authority.incarnationId !== incarnationId
        || snapshot.revision !== authorityRev || snapshot.projectionDigest !== nextDigest
        || composition.registry.digest !== message.registryDigest
        || JSON.stringify(snapshot.libraries.map(({ root: _root, css: _css, schema: _schema, ...entry }) => { delete entry.quads; delete entry.scopes; return entry; }))
          !== JSON.stringify(message.libraries.map(({ schema: _schema, ...entry }) => entry))
        || JSON.stringify(snapshot.systemFeatures) !== JSON.stringify(message.systemFeatures)
        || JSON.stringify(snapshot.writableDocuments) !== JSON.stringify(message.writableDocuments)) {
        throw new Error("Hosted projection reconciliation fence is incompatible.");
      }
      if (localAuthoring === undefined) assert_hosted_projection_without_parts(snapshot.libraries);
      if (map === undefined) {
        if (composition.registry.libraries.length > 0 || initializers.length > 0) {
          const created = installation.create(composition, true);
          installation.installLocal(created, initializers);
          assertAcceptance();
          replica.attachMap(created);
          map = created;
          observeInstalledPosition(created);
          bind_client_projection_identity_internal(created, snapshot, true);
        }
      } else {
        replica.restoreHosted(composition, assertAcceptance,
          receivingDelivery(assertInvocation, nextDigest, message.sequence));
        assertProjectionPosition();
        if (replica.clientProjection()?.revision !== message.authorityRev) throw new Error("Projection changed during reconciliation publication.");
        advance_client_projection_identity_internal(map, incarnationId, projectionDigest, nextDigest, message.systemFeatures);
      }
      assertProjectionPosition();
      projectionDigest = nextDigest;
      registryDigest = message.registryDigest;
      projectionFeatures = message.systemFeatures;
      projectionSequence = message.sequence;
      installedInitializerDigest = message.initializerDigest;
      if (map !== undefined) {
        const assertSeedPosition = replica.captureRestorationFence();
        installation.installLocal(map, local, () => { assertSeedPosition(); assertInvocation(); });
      }
      assertInvocation();
      return;
    }
    const current = replica.clientProjection();
    if (map !== undefined && current === undefined) {
      throw new Error("Hosted projection change requires a composed client map.");
    }
    const oldEntries = current?.registry.libraries.filter((entry) => entry.scope === undefined) ?? [];
    for (const old of oldEntries) {
      const next = message.libraries.find((entry) => entry.name === old.name);
      if (next === undefined || next.mode !== old.mode || hson_schema_source_digest(next.schema) !== hson_schema_source_digest(old.schema)
        || next.schemaDigest !== old.schemaDigest || next.rootCodec !== old.rootCodec || next.validation !== old.validation) {
        throw new Error("Hosted projection change cannot replace an existing Library contract.");
      }
    }
    const oldNames = new Set(oldEntries.map((entry) => entry.name));
    const added = message.libraries.filter((entry) => !oldNames.has(entry.name));
    let topologyEvidence: ReceivingTopologyToken | undefined;
    if (added.length === 0) {
      if (map === undefined || message.topology !== undefined || message.system !== undefined
        || message.registryDigest !== registryDigest) {
        throw new Error("Hosted projection change topology is incompatible.");
      }
    } else {
      const topology = message.topology;
      if (topology === undefined || topology.operation.kind !== "library-add"
        || topology.operation.libraries.length !== added.length
        || topology.operation.libraries.some((entry, index) => {
          const contract = added[index];
          return contract === undefined || entry.name !== contract.name || entry.mode !== contract.mode || entry.validation !== contract.validation
            || hson_schema_source_digest(entry.schema) !== hson_schema_source_digest(contract.schema);
        })) throw new Error("Hosted projection change lacks its exact Library addition.");
      if (added.some((entry) => entry.mode === "document") && projectionFeatures.includes("interactions")
        && message.system === undefined) throw new Error("Hosted projection change lacks projected interactions.");
      if (!projectionFeatures.includes("interactions") && message.system !== undefined) {
        throw new Error("Hosted projection change has unexpected interactions.");
      }
      if (localAuthoring === undefined) assert_hosted_projection_without_parts(added);
      if (map === undefined) {
        const empty = admit_authority_projection_snapshot(Object.freeze({
          format: AUTHORITY_PROJECTION_SNAPSHOT_FORMAT,
          authority: Object.freeze({ logicalMapId: clientLogicalMapId, incarnationId }),
          revision: authorityRev, projectionDigest, libraries: Object.freeze([]),
          systemFeatures: Object.freeze([]), writableDocuments: Object.freeze([]), system: null,
        }));
        const composition = client_projection_installation_internal(empty);
        if (composition.registry.digest !== registryDigest) throw new Error("Empty projected topology fence is incompatible.");
        const created = installation.create(composition, false);
        assertAcceptance();
        replica.attachMap(created);
        map = created;
        observeInstalledPosition(created);
        bind_client_projection_identity_internal(created, empty);
      }
      topologyEvidence = replica.installProjectedTopology(topology, message.registryDigest, message.system, assertAcceptance);
      assertInvocation();
      if (replica.clientProjection()?.registry.digest !== message.registryDigest) {
        throw new Error("Hosted projection topology installation is incomplete.");
      }
    }
    if (map === undefined) throw new Error("Hosted projection change requires a composed client map.");
    assertProjectionPosition();
    const delivery = receivingDelivery(assertInvocation, nextDigest, message.sequence);
    advance_client_projection_identity_internal(map, incarnationId, projectionDigest, message.projectionDigest, message.systemFeatures);
    projectionDigest = message.projectionDigest;
    registryDigest = message.registryDigest;
    projectionFeatures = message.systemFeatures;
    projectionSequence = message.sequence;
    installedInitializerDigest = message.initializerDigest;
    if (topologyEvidence !== undefined) replica.publishReceivingTopology(topologyEvidence, delivery);
    const assertSeedPosition = replica.captureRestorationFence();
    installation.installLocal(map, local, () => { assertSeedPosition(); assertInvocation(); });
    assertInvocation();
  }

  function apply_live_envelope(envelope: LocusLiveProjectedWireEnvelope,
    assertAcceptance: () => void, assertInvocation: () => void): void {
    envelope = own_sync_evidence(envelope);
    if (incarnationId === undefined || registryDigest === undefined) {
      throw new Error("Projected live commit requires a hosted bootstrap.");
    }
    const liveDigest = replica.clientProjection()?.registry.digest ?? registryDigest;
    const admitted = decode_locus_live_projected_envelope_internal(envelope, Object.freeze({
      logicalMapId: clientLogicalMapId, incarnationId, registryDigest: liveDigest,
    }));
    if (authorityRev === undefined || admitted.prevRev !== authorityRev) {
      throw new Error("Projected live commit is not contiguous with the Echo authority cursor.");
    }
    assertAcceptance();
    if (admitted.topology !== undefined) {
      if (map === undefined || admitted.previousRegistryDigest !== registryDigest
        || admitted.operations.length !== 0) {
        throw new Error("Projected topology commit is incompatible with this Echo map.");
      }
      if (localAuthoring === undefined) assert_hosted_projection_without_parts(admitted.topology.operation.libraries);
      const topology = replica.installProjectedTopology(admitted.topology, admitted.registryDigest, undefined, assertAcceptance);
      assertInvocation();
      if (replica.clientProjection()?.revision !== admitted.prevRev) throw new Error("Topology advanced during publication.");
      replica.advanceHostedProgress(Object.freeze({ logicalMapId: clientLogicalMapId,
        incarnationId, registryDigest: admitted.registryDigest,
        prevRev: admitted.prevRev, rev: admitted.rev }), assertInvocation, receivingDelivery(assertInvocation), topology ?? null);
      registryDigest = admitted.registryDigest;
      authorityRev = replica.clientProjection()?.revision ?? admitted.rev;
      assertInvocation();
      publishAuthorityPosition(assertInvocation);
      assertInvocation();
      return;
    }
    const commit = Object.freeze({ ...admitted, registryDigest });
    if (map !== undefined) replica.replayHosted(commit, authorityRev, assertAcceptance, receivingDelivery(assertInvocation));
    // Publication can accept independent newer work. Never restore the older cursor.
    authorityRev = replica.clientProjection()?.revision ?? commit.rev;
    assertInvocation();
    publishAuthorityPosition(assertInvocation);
    assertInvocation();
  }

  function apply_progress(input: import("../locus/locus.aggregate.transport.internal.js").LocusHostedAggregateProgress,
    assertAcceptance: () => void, assertInvocation: () => void): void {
    const progress = Object.freeze({ logicalMapId: input.logicalMapId, incarnationId: input.incarnationId,
      registryDigest: input.registryDigest, prevRev: input.prevRev, rev: input.rev });
    if (incarnationId === undefined || registryDigest === undefined) {
      throw new Error("Hosted authority progress arrived before aggregate bootstrap.");
    }
    const expectedDigest = registryDigest;
    if (progress.logicalMapId !== clientLogicalMapId || progress.incarnationId !== incarnationId
      || progress.registryDigest !== expectedDigest) throw new Error("Hosted authority progress fence is incompatible.");
    if (authorityRev === undefined || progress.prevRev !== authorityRev
      || !Number.isSafeInteger(progress.prevRev) || progress.prevRev < 0
      || !Number.isSafeInteger(progress.rev) || progress.rev !== progress.prevRev + 1) {
      throw new Error("Hosted progress is not contiguous with the Echo authority cursor.");
    }
    assertAcceptance();
    if (map !== undefined) replica.advanceHostedProgress(progress, assertAcceptance, receivingDelivery(assertInvocation));
    authorityRev = replica.clientProjection()?.revision ?? progress.rev;
    assertInvocation();
    publishAuthorityPosition(assertInvocation);
    assertInvocation();
  }

  function wait_until_ready(): Promise<void> {
    if (endpoint.session.status === "disposed") return Promise.reject(new Error("Hosted aggregate Echo session is disposed."));
    if (status === "live" && recovery === undefined && replica.ready && endpoint.ready) return Promise.resolve();
    if (status === "closed") return Promise.reject(new Error("Hosted aggregate Echo is closed."));
    if (failure !== undefined) return Promise.reject(failure);
    return new Promise((resolve, reject) => { readyWaiters.add(Object.freeze({ resolve, reject })); });
  }

  const session = endpoint.session;
  const action = endpoint.action;
  const retryAction = endpoint.retryAction;
  const actionStatus = endpoint.actionStatus;

  return Object.freeze({
    get map() { return map; },
    logicalMapId: clientLogicalMapId,
    get incarnationId() { return incarnationId; },
    get registryDigest() { return registryDigest; },
    get lastAppliedRev() { return authorityRev; },
    get grantInvalidated() {
      return grantInvalidated || (recovery?.projectionDigest !== undefined && recovery.projectionDigest !== projectionDigest);
    },
    failEstablishment: failReplica,
    captureCssActionPosition() {
      const assertReplica = replica.captureRestorationFence();
      const sessionId = endpoint.session.sessionId, epoch = endpoint.session.epoch;
      if (!endpoint.ready || !replica.ready || authorityRev === undefined || incarnationId === undefined || sessionId === undefined) {
        throw new Error("CSS subject correspondence requires a current authenticated replica.");
      }
      const at = Object.freeze({ logicalMapId: clientLogicalMapId, incarnationId, sessionId,
        revision: authorityRev, projectionSequence });
      const digest = projectionDigest;
      const assertCurrent = () => {
        assertReplica();
        if (!endpoint.ready || !replica.ready || endpoint.session.sessionId !== sessionId || endpoint.session.epoch !== epoch
          || incarnationId !== at.incarnationId || authorityRev !== at.revision
          || projectionSequence !== at.projectionSequence || projectionDigest !== digest) {
          throw new Error("CSS subject correspondence projection changed before dispatch.");
        }
      };
      assertCurrent();
      return Object.freeze({ at, assertCurrent });
    },
    observeAuthorityPosition(listener) {
      authorityPositionListeners.add(listener);
      return () => authorityPositionListeners.delete(listener);
    },
    replica,
    clientId,
    session,
    connect: connect_client,
    attachTransport,
    disconnect,
    recover: recover_feed,
    action: action as EchoAggregateClient["action"],
    retryAction: retryAction as EchoAggregateClient["retryAction"],
    actionStatus,
    wait_until_ready,
    dispose: () => {
      if (status === "closed") return;
      status = "closed";
      const failures: unknown[] = [];
      const clean = (run: () => void): void => { try { run(); } catch (cause) { failures.push(cause); } };
      const subscription = syncSubscription;
      syncSubscription = undefined;
      clean(() => subscription?.cancel());
      if (ownsConnection) clean(disconnect);
      const error = new Error("Hosted aggregate Echo is closed.");
      clean(() => interruptRecovery(error));
      if (ownsConnection) clean(options.connection.echo.dispose);
      while (compositionDisposers.length > 0) clean(compositionDisposers.pop()!);
      for (const waiter of readyWaiters) waiter.reject(error);
      readyWaiters.clear();
      clean(replica.dispose);
      authorityPositionListeners.clear();
      if (failures.length) throw new AggregateError(failures, "Echo synchronization disposal failed.");
    },
    diagnostics: () => Object.freeze({
      status,
      pendingLive: 0,
    }),
  });
}

/** Promise callbacks have no synchronous caller to receive notification errors.
 * Use the platform reporting contract without creating another rejected promise. */
function report_recovery_callback_failure(error: unknown): void {
  const reportingGlobal: typeof globalThis & { reportError?: (error: unknown) => void } = globalThis;
  try {
    const report = reportingGlobal.reportError;
    if (typeof report === "function") {
      Reflect.apply(report, globalThis, [error]);
      return;
    }
  } catch (reportingFailure) {
    queueMicrotask(() => { throw reportingFailure; });
    return;
  }
  queueMicrotask(() => { throw error; });
}

/** Own transport evidence without JSON coercion or retaining caller objects.
 * Domain codecs still validate the complete shape and semantic content. */
function own_sync_evidence<T>(input: T): T {
  const ancestors = new Set<object>();
  function copy(value: unknown): unknown {
    if (value === null || typeof value !== "object") {
      if (typeof value === "function" || typeof value === "symbol") throw new Error("Invalid synchronization evidence.");
      return value;
    }
    if (ancestors.has(value)) throw new Error("Cyclic synchronization evidence.");
    ancestors.add(value);
    const result = Array.isArray(value) ? [] : Object.create(null);
    for (const key of Reflect.ownKeys(value)) {
      if (Array.isArray(value) && key === "length") continue;
      const descriptor = Object.getOwnPropertyDescriptor(value, key);
      if (typeof key !== "string" || descriptor === undefined || !("value" in descriptor) || !descriptor.enumerable) {
        throw new Error("Synchronization evidence requires own data fields.");
      }
      Object.defineProperty(result, key, { value: copy(Reflect.get(value, key)), enumerable: true });
    }
    if (Array.isArray(value)) {
      Object.defineProperty(result, "length", { value: Object.getOwnPropertyDescriptor(value, "length")?.value });
    }
    ancestors.delete(value);
    return Object.freeze(result);
  }
  return copy(input) as T;
}
