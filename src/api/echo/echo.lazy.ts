import { register_echo_terminal_observer_internal } from "./echo.terminal.internal.js";
import type { DocumentAuthoring } from "../livemap/livemap.document.authoring.js";
import type { LiveMap } from "../../types/livemap.types.js";
import type {
  Echo,
  EchoSync,
  EchoSyncDiagnostics,
  EchoSyncFailure,
  EchoSyncStatus,
  EchoSessionResult,
  EchoSession,
  EchoSessionOptions,
  LocusActionPayloads,
  LocusClientId,
  LocusDisposer,
} from "../../types/locus.types.js";
import type { EchoReplicaTransport } from "../../types/echo.transport.types.js";
import type { EchoMapManagementLease } from "../../internal/echo-map-capability.js";
import { internal_livemap_receiving_authority } from "../livemap/livemap.internal.js";
import { EchoSyncError } from "./echo.error.js";
import { make_echo_library_selector } from "./echo.governed.js";
import { register_echo_map_internal } from "../../internal/governor-maps.js";
import type { LiveMapDocumentLibrary } from "../../types/livemap.types.js";
import type { EchoDocumentAuthority } from "./echo.document-authority-registry.js";
import {
  create_deferred_echo_document_authority_internal,
  register_echo_document_authority,
  unregister_echo_document_authority,
} from "./echo.document-authority-registry.js";
import {
  create_echo_semantic_connection_internal,
  type EchoEndpointConnection,
} from "./echo.client.js";

const MAX_AUTOMATIC_RECONNECTION_ATTEMPTS = 3;

type EchoSyncResult = Readonly<{
  sessionId: string;
  logicalMapId: string;
  incarnationId: string;
  headRev: number;
  incarnationChanged: boolean;
}>;
export type ReplicaOptions<TMap extends object> = Readonly<{
  transport: EchoReplicaTransport;
  map: TMap;
  clientId?: LocusClientId;
  session?: EchoSessionOptions;
  initialStateFingerprint?: string;
  initialInitializerDigest?: string;
  initialSessionBinding?: string;
  transferredInitializers?: readonly import("../../types/locus.projection.types.js").LocusLocalInitializer[];
  /** @internal Authored seed support supplied by explicit Echo replica creation. */
  localAuthoring?: DocumentAuthoring;
}>;
export type ReplicaStrategy = Readonly<{
  sync: EchoSync & Readonly<{
    synchronize: (fresh?: boolean) => Promise<EchoSyncResult>;
  }>;
  dispose: LocusDisposer;
  readonly grantInvalidated: boolean;
  failEstablishment: (reason: Error) => void;
  ensureDocumentAuthority?: (selected: LiveMapDocumentLibrary) => EchoDocumentAuthority;
}>;
export type ReplicaComposition<TActions extends LocusActionPayloads> = Readonly<{
  connection: EchoEndpointConnection<TActions>;
  management: EchoMapManagementLease;
}>;
export type EchoShell<Extra extends object, TActions extends LocusActionPayloads> = Readonly<{
  echo: Echo<undefined, TActions> & Readonly<{ sync: EchoSync }> & Extra;
  rawSession: EchoSession;
  grantInvalidated: () => boolean;
  onAttachmentLost: EchoEndpointConnection<TActions>["onAttachmentLost"];
  attach: () => Promise<EchoSessionResult>;
  detach: () => Promise<void>;
  complete: () => Promise<EchoSyncResult>;
  completeFresh: () => Promise<EchoSyncResult>;
}>;

/** @internal Managed shell with a coalesced deferred strategy initializer. */
export function create_lazy_replica_echo_internal<
  TMap extends LiveMap,
  TActions extends LocusActionPayloads = LocusActionPayloads,
>(
  options: ReplicaOptions<TMap>,
  management: EchoMapManagementLease,
  releaseHandoff?: () => void,
): Readonly<{
  echo: Echo<TMap, TActions>;
  rawSession: EchoSession;
  grantInvalidated: () => boolean;
  onAttachmentLost: EchoEndpointConnection<TActions>["onAttachmentLost"];
  attach: () => Promise<EchoSessionResult>;
  detach: () => Promise<void>;
  complete: () => Promise<EchoSyncResult>;
  completeFresh: () => Promise<EchoSyncResult>;
}> {
  const result = create_echo_replica_shell<TMap, TActions, object>(options, management, releaseHandoff, {
    async load() { return (await import("./echo.registry.js")).create_registry_echo; },
    expose(current, assertLive) {
      const families = make_echo_library_selector(options.map, selected => {
        const authority = current()?.ensureDocumentAuthority?.(selected);
        if (authority === undefined) throw new Error("Echo replica library authority is not ready.");
        return authority;
      }, assertLive);
      return {
        ...families, get rev() { return options.map.rev; },
        cut: options.map.cut.bind(options.map), commits: options.map.commits,
      };
    },
    registerAuthorities() {
      return management.documentMaps.flatMap(map => {
        const deferred = create_deferred_echo_document_authority_internal();
        register_echo_document_authority(map, deferred.authority);
        return [() => unregister_echo_document_authority(map, deferred.authority), deferred.dispose];
      });
    },
  });
  const echo = result.echo as unknown as Echo<TMap, TActions>;
  register_echo_map_internal(echo, options.map);
  return Object.freeze({ ...result, echo });
}

/** Share Session establishment and bounded recovery with the unexposed browser mount. */
export function create_echo_replica_shell<Map extends object, TActions extends LocusActionPayloads, Extra extends object>(
  options: ReplicaOptions<Map>, management: EchoMapManagementLease, releaseHandoff: (() => void) | undefined,
  profile: Readonly<{
    load: () => Promise<(options: ReplicaOptions<Map>, composition: ReplicaComposition<TActions>) => ReplicaStrategy>;
    expose?: (current: () => ReplicaStrategy | undefined, assertLive: () => void) => Extra;
    registerAuthorities?: () => readonly LocusDisposer[];
  }>,
): EchoShell<Extra, TActions> {
  const logicalMapId = internal_livemap_receiving_authority(options.map).clientProjection()?.authority.logicalMapId;
  if (logicalMapId === undefined) throw new Error("Echo replica requires an admitted authority projection.");
  const connection = create_echo_semantic_connection_internal<TActions>({
    transport: options.transport,
    ...(options.clientId === undefined ? {} : { clientId: options.clientId }),
    ...(options.session === undefined ? {} : { session: options.session }),
    ...({
      operationLossError: (reason: "disconnect" | "fenced" | "ended") => new Error(reason === "ended"
        ? "Hosted aggregate Echo session ended before the pending operation completed."
        : reason === "fenced"
          ? "Hosted aggregate session attachment was fenced."
          : "Hosted aggregate transport interrupted."),
      additionalReady: () => !disposed && !pendingRecovery && strategy?.sync.status === "caught_up",
    }),
  });
  // Only the endpoint retains the reattachment credential. The deferred strategy
  // holds configuration without the sensitive session options.
  const strategyOptions: ReplicaOptions<Map> = Object.freeze({
    transport: options.transport,
    map: options.map,
    ...(options.clientId === undefined ? {} : { clientId: options.clientId }),
    ...(options.initialStateFingerprint === undefined ? {} : { initialStateFingerprint: options.initialStateFingerprint }),
    ...(options.initialInitializerDigest === undefined ? {} : { initialInitializerDigest: options.initialInitializerDigest }),
    ...(options.initialSessionBinding === undefined ? {} : { initialSessionBinding: options.initialSessionBinding }),
    ...(options.transferredInitializers === undefined ? {} : { transferredInitializers: options.transferredInitializers }),
    ...(options.localAuthoring === undefined ? {} : { localAuthoring: options.localAuthoring }),
  });
  const releaseAuthorities = profile.registerAuthorities?.() ?? [];
  let strategy: ReplicaStrategy | undefined;
  let initialization: Promise<ReplicaStrategy> | undefined;
  let pendingRecovery = false;
  let disposed = false;
  let shellStatus: EchoSyncStatus = "idle";
  let shellFailure: EchoSyncFailure | undefined;
  let previouslyConnected = false;
  let established = false;
  let reconnecting: Promise<EchoSessionResult> | undefined;
  let automaticAttempts = 0;
  let disconnectedDuringReconnect = false;
  const startAutomaticReconnect = (): void => {
    if (!established || disposed || automaticAttempts >= MAX_AUTOMATIC_RECONNECTION_ATTEMPTS
      || reconnecting !== undefined || !connection.available || connection.endpoint.session.status !== "detached") return;
    automaticAttempts += 1;
    void reattachAndRecover(undefined, true).catch(() => {});
  };
  const stopShellConnection = connection.onAvailabilityChange((connected) => {
    // Fence before later availability listeners can reenter or throw during cancellation.
    if (previouslyConnected && !connected) releaseHandoff?.();
    if (connected && !previouslyConnected && shellStatus === "failed" && strategy === undefined) {
      shellStatus = "idle";
      shellFailure = undefined;
      initialization = undefined;
    }
    previouslyConnected = connected;
    if (!connected && !disposed) {
      shellStatus = "idle";
      if (reconnecting !== undefined) disconnectedDuringReconnect = true;
    }
    if (connected) startAutomaticReconnect();
  });

  const initialize = (): Promise<ReplicaStrategy> => {
    if (strategy !== undefined) return Promise.resolve(strategy);
    if (initialization !== undefined) return initialization;
    initialization = profile.load().then(createReplica => {
        if (disposed) {
          throw new EchoSyncError("LOCUS_SYNC_DISPOSED", "Echo synchronization is disposed.");
        }
        const created = createReplica(strategyOptions, Object.freeze({ connection, management }));
        strategy = created;
        return created;
      })
      .catch((cause: unknown) => {
        if (cause instanceof EchoSyncError && cause.code === "LOCUS_SYNC_DISPOSED") throw cause;
        const error = new EchoSyncError(
          "LOCUS_SYNC_FAILED",
          cause instanceof Error ? cause.message : "Echo replica implementation could not be loaded.",
          cause,
        );
        shellStatus = "failed";
        shellFailure ??= Object.freeze({ code: error.code, message: error.message, cause });
        throw error;
      });
    return initialization;
  };

  const recover = (fresh = false): Promise<EchoSyncResult> => {
    if (disposed) {
      return Promise.reject(new EchoSyncError("LOCUS_SYNC_DISPOSED", "Echo synchronization is disposed."));
    }
    if (!connection.available) {
      return Promise.reject(new EchoSyncError("LOCUS_SYNC_DISCONNECTED", "Locus synchronization requires a connected transport."));
    }
    if (connection.endpoint.session.status !== "attached") {
      return Promise.reject(new EchoSyncError("LOCUS_SESSION_NOT_ATTACHED", "Locus synchronization requires an attached session."));
    }
    if (connection.endpoint.session.logicalMapId !== logicalMapId) {
      const error = new EchoSyncError(
        "LOCUS_SESSION_AUTHORITY_MISMATCH",
        "Locus session authority does not match the configured synchronization target.",
      );
      shellStatus = "failed";
      shellFailure ??= Object.freeze({ code: error.code, message: error.message, cause: error });
      return Promise.reject(error);
    }
    if (pendingRecovery) {
      return Promise.reject(new EchoSyncError("LOCUS_SYNC_IN_PROGRESS", "Locus synchronization is already in progress."));
    }
    if (shellStatus === "failed" && strategy === undefined) {
      return Promise.reject(new EchoSyncError(
        "LOCUS_SYNC_LIFECYCLE_INVALID",
        "Locus synchronization requires a reconnect after failure.",
      ));
    }
    pendingRecovery = true;
    shellStatus = "syncing";
    shellFailure = undefined;
    return initialize()
      .then((created) => created.sync.synchronize(fresh))
      .then((result) => {
        shellStatus = "caught_up";
        shellFailure = undefined;
        established = true;
        return result;
      })
      .catch((cause: unknown) => {
        if (strategy === undefined && shellStatus !== "failed") {
          shellStatus = "failed";
          shellFailure ??= Object.freeze({
            code: "LOCUS_SYNC_FAILED",
            message: cause instanceof Error ? cause.message : "Echo synchronization failed.",
            cause,
          });
        }
        throw cause;
      })
      .finally(() => { pendingRecovery = false; });
  };

  const reattachAndRecover = (credential?: string, automatic = false): Promise<EchoSessionResult> => {
    if (reconnecting !== undefined) return reconnecting;
    if (disposed) return Promise.reject(new EchoSyncError("LOCUS_SYNC_DISPOSED", "Echo synchronization is disposed."));
    if (!automatic) automaticAttempts = 0;
    shellFailure = undefined;
    shellStatus = "syncing";
    disconnectedDuringReconnect = false;
    const task = (async (): Promise<EchoSessionResult> => {
      const result = await echo.session.reattach(credential);
      await recover();
      automaticAttempts = 0;
      return result;
    })().catch((cause: unknown) => {
      if (!disposed) {
        const terminal = cause instanceof EchoSyncError && cause.code !== "LOCUS_SYNC_FEED_INTERRUPTED"
          && cause.code !== "LOCUS_SYNC_FEED_OVERFLOW" && cause.code !== "LOCUS_SYNC_GRANT_CHANGED";
        if (terminal || !disconnectedDuringReconnect || automaticAttempts >= MAX_AUTOMATIC_RECONNECTION_ATTEMPTS) {
          automaticAttempts = MAX_AUTOMATIC_RECONNECTION_ATTEMPTS;
          const error = cause instanceof Error ? cause : new Error("Echo replica reconnect failed.", { cause });
          try { strategy?.failEstablishment(error); }
          finally {
            shellStatus = "failed";
            shellFailure = Object.freeze({ code: error instanceof EchoSyncError ? error.code : "LOCUS_SYNC_FAILED",
              message: error.message, cause: error });
          }
        }
      }
      throw cause;
    }).finally(() => {
      if (reconnecting !== task) return;
      reconnecting = undefined;
      if (disconnectedDuringReconnect) startAutomaticReconnect();
    });
    reconnecting = task;
    return task;
  };

  const sync = Object.freeze({
    get appliedRev(): number | undefined {
      return strategy?.sync.appliedRev ?? management.initialRecovery.lastAppliedRev;
    },
    get status(): EchoSyncStatus {
      if (disposed) return "disposed";
      if (shellFailure !== undefined) return "failed";
      if (pendingRecovery || reconnecting !== undefined) return "syncing";
      return strategy?.sync.status ?? shellStatus;
    },
    get failure(): EchoSyncFailure | undefined { return shellFailure ?? strategy?.sync.failure; },
    debug(): EchoSyncDiagnostics {
      const details = strategy?.sync.debug();
      return Object.freeze({
        status: sync.status,
        logicalMapId,
        ...((details?.incarnationId ?? management.initialRecovery.incarnationId) === undefined ? {} : {
          incarnationId: details?.incarnationId ?? management.initialRecovery.incarnationId,
        }),
      });
    },
  });

  const echo = connection.echo;
  const stopHandoffLoss = connection.onAttachmentLost(() => releaseHandoff?.());
  const stopHandoffStatus = connection.onReadyChange(() => {
    if (echo.session.status === "disposed") releaseHandoff?.();
  });
  const extras = profile.expose?.(() => strategy, () => { if (disposed) throw new Error("Disposed Echo authority."); });
  const disconnectReplica = (): void => {
    releaseHandoff?.();
    if (connection.available && echo.session.status === "attached") {
      void connection.endpoint.detachSession().catch(() => {});
    }
    echo.disconnect();
  };
  const publicEcho = {
    sync,
    clientId: echo.clientId,
    session: Object.freeze({
      get status() { return echo.session.status; },
      get sessionId() { return echo.session.sessionId; },
      get credential() { return echo.session.credential; },
      get epoch() { return echo.session.epoch; },
      get logicalMapId() { return echo.session.logicalMapId; },
      get incarnationId() { return echo.session.incarnationId; },
      get failure() { return echo.session.failure; },
      async create() {
        const result = await echo.session.create();
        await recover();
        return result;
      },
      async reattach(credential?: string) {
        return reattachAndRecover(credential);
      },
      goodbye: echo.session.goodbye,
      dispose: echo.session.dispose,
      debug: echo.session.debug,
    }),
    connect(): LocusDisposer {
      echo.connect();
      if (established && echo.session.status !== "attached") void reattachAndRecover().catch(() => {});
      return disconnectReplica;
    },
    disconnect: disconnectReplica,
    action: echo.action,
    retryAction: echo.retryAction,
    actionStatus: echo.actionStatus,
    dispose(): void {
      if (disposed) return;
      disposed = true;
      shellStatus = "disposed";
      const failures: unknown[] = [];
      const clean = (run: () => void): void => { try { run(); } catch (cause) { failures.push(cause); } };
      clean(disconnectReplica);
      clean(() => { if (strategy === undefined) management.release(); else strategy.dispose(); });
      for (const release of releaseAuthorities) clean(release);
      clean(stopShellConnection);
      clean(stopHandoffLoss);
      clean(stopHandoffStatus);
      clean(echo.dispose);
      if (failures.length) throw new AggregateError(failures, "Echo replica disposal failed.");
    },
  };
  // Copy property descriptors so public revision stays a live getter.
  if (extras !== undefined) Object.defineProperties(publicEcho, Object.getOwnPropertyDescriptors(extras));
  const governedEcho = Object.freeze(publicEcho) as EchoShell<Extra, TActions>["echo"];
  register_echo_terminal_observer_internal(governedEcho, listener => {
    let active = true;
    const check = () => {
      if (echo.session.status === "failed" || echo.session.status === "ended") {
        queueMicrotask(() => { if (active) listener(); });
      }
    };
    const stop = connection.onReadyChange(check);
    check();
    return () => { active = false; stop(); };
  });
  return Object.freeze({
    echo: governedEcho,
    rawSession: echo.session,
    grantInvalidated: () => {
      const code = echo.session.failure?.code;
      return strategy?.grantInvalidated === true || echo.session.status === "ended"
        || code === "LOCUS_SESSION_CREDENTIAL_REVOKED" || code === "LOCUS_SESSION_CREDENTIAL_EXPIRED"
        || code === "LOCUS_SESSION_ALREADY_GONE";
    },
    onAttachmentLost: connection.onAttachmentLost,
    attach: () => echo.session.reattach(),
    async detach(): Promise<void> {
      if (!connection.available) return;
      try { await connection.endpoint.detachSession(); }
      catch (cause) { if (connection.available) throw cause; }
    },
    complete: () => recover(),
    async completeFresh() {
      try { return await recover(true); }
      catch (cause) {
        // A stream can close before it receives terminal withdrawal. An
        // invalid HTTP capability only proves that the attachment was lost.
        if (disposed || reconnecting !== undefined || echo.session.status !== "detached"
          || echo.session.failure?.code !== "LOCUS_SESSION_NOT_ATTACHED") throw cause;
        const { sessionId, epoch } = echo.session;
        if (sessionId === undefined || epoch === undefined) throw cause;
        try {
          const resumed = await echo.session.reattach();
          if (resumed.sessionId !== sessionId || resumed.epoch <= epoch
            || echo.session.sessionId !== sessionId || echo.session.epoch !== resumed.epoch) {
            throw new EchoSyncError("LOCUS_SESSION_AUTHORITY_MISMATCH", "Native recovery requires the original hosted Session.");
          }
        } catch (failure) {
          if (failure instanceof Error) strategy?.failEstablishment(failure);
          throw failure;
        }
        return recover(true);
      }
    },
  });
}
