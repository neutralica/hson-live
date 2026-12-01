import { register_scout_session, register_scout_capture } from "../../internal/scout-delivery-session.js";
import type {
  LiveMap,
  LiveMapStagedWriter,
} from "../../types/livemap.types.js";
import type {
  LocusDocumentClientActionMessage,
  LocusConnectionContext,
  Locus,
  LocusRegistryOptions,
  LocusSessionId,
  LocusSession,
  LocusSessionNow,
  LocusSessionHtmlNow,
  AuthorityProjectionSnapshot,
} from "../../types/locus.types.js";
import { register_locus_application_port } from "../../internal/application-actions.js";
import { live_subscription } from "../../internal/library-observation.js";
import { alias_locus_retained_action_status_internal } from "./locus.action-status.internal.js";
import { make_locus_activity_controller } from "./locus.activity.js";
import { internal_livemap_aggregate_authority } from "../livemap/livemap.internal.js";
import {
  create_locus_hosted_aggregate_authority_internal,
  type LocusHostedAggregateRecovery,
} from "./locus.aggregate.authority.js";
import type { LocusHostedAggregateGateInput } from "./locus.aggregate.js";
import { cut_hosted_projection } from "../../internal/document-cut.js";
import { capture_selected_authority_projection_snapshot } from "./locus.authority-projection-snapshot.js";
import { LocusProjectionUnavailableError } from "./locus.projection.js";
import { make_locus_hosted_projection_policy } from "./locus.projection.js";
import { register_locus_semantic_attachment_internal } from "./locus.transport.internal.js";
import { make_locus_stage } from "./locus.stage.js";
import { register_locus_map_internal } from "../../internal/governor-maps.js";

function establish_authority_identity(
  map: LiveMap,
  logicalMapId: string | undefined,
  incarnationId: string | undefined,
): void {
  if (logicalMapId === undefined && incarnationId === undefined) return;
  const aggregate = internal_livemap_aggregate_authority(map);
  const position = aggregate.hostedPosition();
  if ((logicalMapId === undefined || logicalMapId === position.authority.logicalMapId)
    && (incarnationId === undefined || incarnationId === position.authority.incarnationId)) return;
  if (position.revision !== 0) {
    throw new Error("A hosted registry Locus identity may be set only before its first transition.");
  }
  aggregate.setInitialHostedAuthority(Object.freeze({
    logicalMapId: logicalMapId ?? position.authority.logicalMapId,
    incarnationId: incarnationId ?? position.authority.incarnationId,
  }));
}

/**
 * Route a public Library registry through the aggregate authority while
 * preserving the ordinary Locus construction and action callback shape.
 */
export function create_registry_locus<
  TMap extends LiveMap,
>(
  options: LocusRegistryOptions<TMap>,
): Locus<TMap> {
  return create_registry_locus_internal(options, { scopedDocuments: "auto" }).locus;
}

/** Shared in-package composition point for the ordinary and durable Locus views. */
export function create_registry_locus_internal<
  TMap extends LiveMap,
>(
  options: LocusRegistryOptions<TMap>,
  internal: Readonly<{
    gate?: (input: LocusHostedAggregateGateInput) => void | Promise<void>;
    prepareGate?: (input: LocusHostedAggregateGateInput) => void;
    maxHistoryBytes?: number;
    recovery?: LocusHostedAggregateRecovery;
    scopedDocuments?: true | "auto";
    afterRecoveryCut?: () => void | Promise<void>;
    runtimeOwnership?: Map<string, "private" | "shared">;
    onDispose?: (locus: Locus<TMap>) => void;
  }> = {},
): Readonly<{
  locus: Locus<TMap>;
  run_exclusive: <TResult>(operation: () => TResult | Promise<TResult>) => Promise<TResult>;
}> {
  const startingAuthority = internal_livemap_aggregate_authority(options.map);
  const startingPosition = startingAuthority.hostedPosition();
  if (internal.recovery === undefined) {
    make_locus_hosted_projection_policy(startingAuthority.hostedRegistry(), startingPosition.authority,
      options.libraries, options.defaultProjection, options.authorizeProjection, options.map);
  }
  const probe = Object.freeze({});
  startingAuthority.claimManagement(probe);
  startingAuthority.releaseManagement(probe);
  let authorityForCleanup: Readonly<{ dispose: () => void }> | undefined;
  let activityForCleanup: Readonly<{ dispose: () => void }> | undefined;
  try {
  establish_authority_identity(options.map, options.logicalMapId, options.incarnationId);
  const activity = make_locus_activity_controller();
  activityForCleanup = activity;
  let disposed = false;
  const assertReadable = () => { if (disposed) throw new Error("Disposed Locus authority."); };
  const authority = create_locus_hosted_aggregate_authority_internal({
    map: options.map,
    ...(internal.scopedDocuments === undefined ? {} : { scopedDocuments: internal.scopedDocuments }),
    ...(internal.runtimeOwnership === undefined ? {} : { runtimeOwnership: internal.runtimeOwnership }),
    libraries: options.libraries,
    ...(options.defaultProjection === undefined ? {} : { defaultProjection: options.defaultProjection }),
    ...(options.authorizeProjection === undefined ? {} : { authorizeProjection: options.authorizeProjection }),
    ...(internal.gate === undefined ? {} : { gate: internal.gate }),
    ...(internal.prepareGate === undefined ? {} : { prepareGate: internal.prepareGate }),
    ...(internal.maxHistoryBytes === undefined ? {} : { maxHistoryBytes: internal.maxHistoryBytes }),
    ...(options.sessionId === undefined ? {} : { sessionId: options.sessionId }),
    ...(options.sessions === undefined ? {} : { sessions: options.sessions }),
    ...(options.actionDedupe === undefined ? {} : { actionDedupe: options.actionDedupe }),
    internal: Object.freeze({
      ...(internal.recovery === undefined ? {} : { recovery: internal.recovery, recoveryFloorRevision: internal.recovery.checkpoint.revision }),
      ...(internal.afterRecoveryCut === undefined ? {} : { afterRecoveryCut: internal.afterRecoveryCut }),
      acquireActionActivity: () => activity.acquire("action"),
      acquireConnectionActivity: () => activity.acquire("connection"),
      acquireRecoveryActivity: () => activity.acquire("recovery"),
    }),
  });
  authorityForCleanup = authority;
  const capabilities = new Map<LocusSessionId, LocusSession>();
  const retainedSessionReleases = new Map<string, () => void>();
  const stopSessionActivity = authority.sessions.onChange((event) => {
    if (event.kind === "attached" && event.session.resumable && !retainedSessionReleases.has(event.session.sessionId)) {
      retainedSessionReleases.set(event.session.sessionId, activity.acquire("session"));
      return;
    }
    if (event.kind !== "expired" && event.kind !== "revoked") return;
    capabilities.delete(event.session.sessionId);
    const release = retainedSessionReleases.get(event.session.sessionId);
    retainedSessionReleases.delete(event.session.sessionId);
    release?.();
  });

  let authoringStage = false;
  const assertStageSubmissionAllowed = (): void => {
    if (authoringStage) throw new Error("Nested or direct Locus stage during an active stage callback is forbidden.");
  };
  const submitStage = async (callback: (writer: LiveMapStagedWriter<LiveMap, void>) => void): Promise<void> => {
    assertStageSubmissionAllowed();
    const release = activity.acquire("mutation");
    try {
      await authority.stage((writer) => {
        if (authoringStage) throw new Error("Nested Locus stage is forbidden.");
        authoringStage = true;
        try { return callback(writer); }
        finally { authoringStage = false; }
      });
    } finally {
      release();
    }
  };
  const governed = make_locus_stage(options.map, submitStage,
    (definitions, ownership, css) => authority.add_owned_libraries(definitions, ownership, css), assertStageSubmissionAllowed, assertReadable);

  function with_client_capture<TResult>(sessionId: LocusSessionId, key: object,
    consume: (snapshot: AuthorityProjectionSnapshot, effective: import("./locus.projection.js").LocusEffectiveProjection) => TResult): TResult {
    if (disposed || authority.sessions.key(sessionId) !== key) throw new LocusProjectionUnavailableError();
    const effective = authority.sessions.projection(sessionId);
    if (effective === undefined) throw new LocusProjectionUnavailableError();
    const projected = capture_selected_authority_projection_snapshot(options.map, effective, true);
    const result = consume(projected, effective);
    // Synchronous revocation observers can fence capture or rendering while it is built.
    if (authority.sessions.key(sessionId) !== key || authority.sessions.projection(sessionId) !== effective) throw new LocusProjectionUnavailableError();
    return result;
  }

  const serverCreated = new WeakSet<LocusSession>();
  function retained_session(sessionId: LocusSessionId): LocusSession | undefined {
    const currentKey = authority.sessions.key(sessionId);
    if (disposed || currentKey === undefined) return undefined;
    const key: object = currentKey;
    const previous = capabilities.get(sessionId);
    if (previous !== undefined) return previous;
    function now(options: Readonly<{ html: string }>): LocusSessionHtmlNow;
    function now(options?: Readonly<{ html?: undefined }>): LocusSessionNow;
    function now(options: Readonly<{ html?: string }>): LocusSessionNow | LocusSessionHtmlNow;
    function now(options: Readonly<{ html?: string }> = {}): LocusSessionNow | LocusSessionHtmlNow {
      if (typeof options !== "object" || options === null || Array.isArray(options)
        || Object.keys(options).some(key => key !== "html")) {
        throw new TypeError("Session now options may contain only html.");
      }
      const html = options.html;
      return with_client_capture(sessionId, key, (snapshot, effective) => {
        const base: LocusSessionNow = Object.freeze({
          format: "hson-locus-session-now",
          sessionBinding: authority.sessions.binding(sessionId)!,
          libs: snapshot,
          local: effective.local,
          initializerDigest: effective.initializerDigest,
        });
        if (html === undefined) return base;
        const captured = Object.freeze({ ...base, ...cut_hosted_projection(snapshot, html) });
        register_scout_capture(captured, session);
        return captured;
      });
    }
    const session: LocusSession = Object.freeze({
      get credential() {
        if (disposed || authority.sessions.key(sessionId) !== key) throw new LocusProjectionUnavailableError();
        return authority.sessions.credential(sessionId);
      },
      now,
      update: (scope, context) => authority.sessions.updateProjection(sessionId, scope, context, key),
      revoke: () => !disposed && authority.sessions.revoke(sessionId, key),
    });
    let deliveryStarted = false;
    register_scout_session(session, { map: options.map,
      assert() {
        if (disposed || authority.sessions.key(sessionId) !== key) throw new LocusProjectionUnavailableError();
      },
      begin(claimed) {
        if (deliveryStarted) throw new Error("A session can own only one initial Scout delivery.");
        const diagnostic = authority.sessions.debug().sessions.find(item => item.sessionId === sessionId);
        if (!serverCreated.has(session) || diagnostic?.activeConnectionEpoch !== 1 || diagnostic.state !== "attached") {
          throw new Error("Scout delivery requires an unattached server-created session.");
        }
        deliveryStarted = true;
        claimed();
        let pending = true;
        let cancelTimer: (() => void) | undefined;
        const cancel = () => {
          if (!pending) return;
          pending = false;
          stop();
          cancelTimer?.();
        };
        const stop = authority.sessions.onChange(event => {
          const id = event.kind === "fenced" ? event.sessionId : event.session.sessionId;
          if (id === sessionId && (event.kind === "attached" && event.attachment === "reattached"
            || event.kind === "revoked" || event.kind === "expired")) cancel();
        });
        const expire = () => {
          if (!pending) return;
          cancel();
          if (authority.sessions.key(sessionId) === key && authority.sessions.debug().sessions.some(item => item.sessionId === sessionId && item.activeConnectionEpoch === 1)) session.revoke();
        };
        try {
          if (options.sessions?.schedule !== undefined) cancelTimer = options.sessions.schedule(30_000, expire);
          else { const timer = setTimeout(expire, 30_000); cancelTimer = () => clearTimeout(timer); }
          // A supplied scheduler may synchronously attach, dispose, or expire.
          if (!pending) cancelTimer();
        } catch (cause) { cancel(); throw cause; }
      },
    });
    capabilities.set(sessionId, session);
    return session;
  }

  const locus = Object.freeze({
    doc: governed.doc, data: governed.data, parts: governed.parts,
    cut: options.map.cut.bind(options.map),
    commits: Object.freeze({ observe: live_subscription(options.map.commits.observe, assertReadable) }),
    admit: governed.admit,
    logicalMapId: authority.logicalMapId,
    incarnationId: authority.incarnationId,
    get rev() { return authority.rev; },
    activity: activity.public,
    session: Object.freeze({
      create: async (scope: import("../../types/locus.types.js").LocusRequestedProjection,
        creation?: import("../../types/locus.types.js").LocusSessionCreateOptions) => {
        const id = await authority.create_session(scope, creation);
        const session = retained_session(id);
        if (session === undefined) throw new LocusProjectionUnavailableError();
        serverCreated.add(session);
        return session;
      },
      get: retained_session,
      debug: authority.sessions.debug,
      onChange: authority.sessions.onChange,
      dispose: authority.sessions.dispose,
    }),
    actionRequests: authority.actionRequests,
    stage: governed.stage,
    dispatchAction: (message: LocusDocumentClientActionMessage) => authority.dispatch_message(message),
    dispose: () => {
      if (disposed) return;
      disposed = true;
      authority.dispose();
      stopSessionActivity();
      for (const release of retainedSessionReleases.values()) release();
      retainedSessionReleases.clear();
      capabilities.clear();
      activity.dispose();
      internal.onDispose?.(locus);
    },
  });
  register_locus_map_internal(locus, options.map);
  register_locus_semantic_attachment_internal(locus, ({ notice, connection, onClose }) =>
    authority.attach(notice, connection, onClose), authority.debug().effectiveLiveWireBytes);
  register_locus_application_port(locus, authority.application);
  alias_locus_retained_action_status_internal(locus, authority);
  return Object.freeze({ locus, run_exclusive: authority.run_exclusive });
  } catch (cause) {
    authorityForCleanup?.dispose();
    activityForCleanup?.dispose();
    if (internal.recovery === undefined && startingAuthority.hostedPosition().revision === 0) {
      startingAuthority.setInitialHostedAuthority(startingPosition.authority);
    }
    throw cause;
  }
}
