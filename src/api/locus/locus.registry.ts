import { register_hosted_delivery_capture } from "../../internal/hosted-delivery-session.js";
import { await_hosted_authorization, register_ordinary_hosted_locus, type OrdinaryDocumentAcquisition } from "../../internal/ordinary-hosted-locus.js";
import type {
  LiveMap,
  LiveMapCutOptions,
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
  LocusRequestedProjection,
  LocusSessionCreateOptions,
  AuthorityProjectionSnapshot,
} from "../../types/locus.types.js";
import { register_locus_application_port } from "../../internal/application-actions.js";
import { live_subscription } from "../../internal/library-observation.js";
import { alias_locus_retained_action_status_internal } from "./locus.action-status.internal.js";
import { make_locus_activity_controller } from "./locus.activity.js";
import { internal_livemap_aggregate_authority } from "../livemap/livemap.internal.js";
import { cut_locus_libraries_internal } from "../livemap/livemap.libraries.js";
import { create_locus_hosted_aggregate_authority_internal } from "./locus.aggregate.authority.js";
import { cut_hosted_projection } from "../../internal/document-cut.js";
import { capture_selected_authority_projection_snapshot } from "./locus.authority-projection-snapshot.js";
import {
  LocusProjectionUnavailableError, make_locus_hosted_projection_policy, type LocusEffectiveProjection,
} from "./locus.projection.js";
import { register_locus_semantic_attachment_internal } from "./locus.transport.internal.js";
import { make_locus_stage } from "./locus.stage.js";
import { register_locus_map_internal } from "../../internal/governor-maps.js";

// A graph revision can advance while this capture's full disclosure is still authorized.
function authorizes_delivery_capture(current: LocusEffectiveProjection, captured: LocusEffectiveProjection): boolean {
  if (current === captured) return true;
  return captured.libraries.every(entry => current.libraries.some(candidate =>
    candidate.name === entry.name && candidate.mode === entry.mode && candidate.schema === entry.schema
    && candidate.schemaDigest === entry.schemaDigest && candidate.rootCodec === entry.rootCodec
    && candidate.validation === entry.validation))
    && captured.local.every(entry => current.local.some(candidate =>
      candidate.name === entry.name && candidate.fingerprint === entry.fingerprint))
    && captured.systemFeatures.every(current.hasSystemFeature)
    && captured.writableDocuments.every(current.canAuthorDocument);
}

function establish_authority_identity(
  map: LiveMap,
  logicalMapId: string | undefined,
): void {
  if (logicalMapId === undefined) return;
  const aggregate = internal_livemap_aggregate_authority(map);
  const position = aggregate.hostedPosition();
  if (logicalMapId === position.authority.logicalMapId) return;
  if (position.revision !== 0) {
    throw new Error("A hosted registry Locus identity may be set only before its first transition.");
  }
  aggregate.setInitialHostedAuthority(Object.freeze({
    logicalMapId,
    incarnationId: position.authority.incarnationId,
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

/** Compose a public Locus over a qualified LiveMap. */
export function create_registry_locus_internal<
  TMap extends LiveMap,
>(
  options: LocusRegistryOptions<TMap>,
  internal: Readonly<{
    scopedDocuments?: true | "auto";
    afterRecoveryCut?: () => void | Promise<void>;
  }> = {},
): Readonly<{
  locus: Locus<TMap>;
  run_exclusive: <TResult>(operation: () => TResult | Promise<TResult>) => Promise<TResult>;
}> {
  const startingAuthority = internal_livemap_aggregate_authority(options.map);
  const startingPosition = startingAuthority.hostedPosition();
  make_locus_hosted_projection_policy(startingAuthority.hostedRegistry(), startingPosition.authority,
    options.libraries, options.defaultProjection, options.authorizeProjection, options.map);
  const probe = Object.freeze({});
  startingAuthority.claimManagement(probe);
  startingAuthority.releaseManagement(probe);
  let authorityForCleanup: Readonly<{ dispose: () => void }> | undefined;
  let activityForCleanup: Readonly<{ dispose: () => void }> | undefined;
  try {
  establish_authority_identity(options.map, options.logicalMapId);
  const activity = make_locus_activity_controller();
  activityForCleanup = activity;
  let disposed = false;
  const assertReadable = () => { if (disposed) throw new Error("Disposed Locus authority."); };
  const authority = create_locus_hosted_aggregate_authority_internal({
    map: options.map,
    ...(internal.scopedDocuments === undefined ? {} : { scopedDocuments: internal.scopedDocuments }),
    libraries: options.libraries,
    ...(options.defaultProjection === undefined ? {} : { defaultProjection: options.defaultProjection }),
    ...(options.authorizeProjection === undefined ? {} : { authorizeProjection: options.authorizeProjection }),
    ...(options.sessionId === undefined ? {} : { sessionId: options.sessionId }),
    ...(options.sessions === undefined ? {} : { sessions: options.sessions }),
    ...(options.actionDedupe === undefined ? {} : { actionDedupe: options.actionDedupe }),
    internal: Object.freeze({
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
      // Reserve before notifying observers who may reattach or revoke this Session.
      retainedSessionReleases.set(event.session.sessionId, () => {});
      const release = activity.acquire("session");
      if (!retainedSessionReleases.has(event.session.sessionId)) release();
      else retainedSessionReleases.set(event.session.sessionId, release);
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
  async function submit_mutation(submit: () => Promise<unknown>): Promise<void> {
    // Enter the FIFO before notifying activity observers, which can submit work
    // synchronously. The queued operation cannot run before the hold is visible.
    const settlement = submit();
    const release = activity.acquire("mutation");
    try { await settlement; }
    finally { release(); }
  }
  const submitStage = async (callback: (writer: LiveMapStagedWriter<LiveMap, void>) => void): Promise<void> => {
    assertStageSubmissionAllowed();
    return submit_mutation(() => authority.stage((writer) => {
      if (authoringStage) throw new Error("Nested Locus stage is forbidden.");
      authoringStage = true;
      try { return callback(writer); }
      finally { authoringStage = false; }
    }));
  };
  const governed = make_locus_stage(options.map, submitStage,
    (definitions, ownership, css) => submit_mutation(() => authority.add_owned_libraries(definitions, ownership, css)),
    assertStageSubmissionAllowed, assertReadable, (): Pick<Locus, "session"> => locus);

  function with_client_capture<TResult>(sessionId: LocusSessionId, key: object,
    consume: (snapshot: AuthorityProjectionSnapshot, effective: LocusEffectiveProjection) => TResult): TResult {
    if (disposed || authority.sessions.key(sessionId) !== key) throw new LocusProjectionUnavailableError();
    const effective = authority.sessions.projection(sessionId);
    if (effective === undefined) throw new LocusProjectionUnavailableError();
    const projected = capture_selected_authority_projection_snapshot(options.map, effective, true, authority.ordinary_scope(sessionId));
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
        const { capture, baseVerified, hasIgnition } = cut_hosted_projection(snapshot, html);
        const captured = Object.freeze({ ...base, ...capture });
        register_hosted_delivery_capture(captured, { session, begin: beginDelivery, release: () => authority.revoke_initial(sessionId),
          baseVerified, hasIgnition, assertCurrent() {
          const current = authority.sessions.projection(sessionId);
          if (disposed || authority.sessions.key(sessionId) !== key
            || current === undefined || !authorizes_delivery_capture(current, effective)) {
            throw new LocusProjectionUnavailableError();
          }
        } });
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
    function beginDelivery(claimed: () => void): void {
      if (deliveryStarted) throw new Error("A session can own only one initial hosted delivery.");
      if (!serverCreated.has(session)) {
        throw new Error("Hosted delivery requires an unattached server-created session.");
      }
      authority.restrict_hosted_delivery(sessionId, key);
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
        authority.revoke_initial(sessionId);
      };
      try {
        if (options.sessions?.schedule !== undefined) cancelTimer = options.sessions.schedule(30_000, expire);
        else { const timer = setTimeout(expire, 30_000); cancelTimer = () => clearTimeout(timer); }
        // A supplied scheduler may synchronously attach, dispose, or expire.
        if (!pending) cancelTimer();
      } catch (cause) { cancel(); throw cause; }
    }
    capabilities.set(sessionId, session);
    return session;
  }

  async function acquire_session(scope: LocusRequestedProjection, creation?: LocusSessionCreateOptions,
    ordinary?: OrdinaryDocumentAcquisition) {
    let acquired: string | undefined;
    const signal = ordinary === undefined ? authority.sessionAdmission
      : AbortSignal.any([authority.sessionAdmission, ordinary.signal]);
    signal.throwIfAborted();
    const pending = authority.create_session(scope, creation, ordinary, signal).then(sessionId => {
      acquired = sessionId;
      const release = () => authority.revoke_initial(sessionId);
      try {
        signal.throwIfAborted();
        const session = retained_session(sessionId);
        if (session === undefined) throw new LocusProjectionUnavailableError();
        serverCreated.add(session);
        return Object.freeze({ sessionId, session, release });
      } catch (cause) { release(); throw cause; }
    });
    // Establishment holds the authority until the retained Session owns its lifetime.
    const releaseActivity = activity.acquire("mutation");
    try {
      const result = await await_hosted_authorization(pending, signal);
      signal.throwIfAborted();
      return result;
    } catch (cause) {
      if (acquired !== undefined) authority.revoke_initial(acquired);
      throw cause;
    } finally { releaseActivity(); }
  }

  const locus = Object.freeze({
    doc: governed.doc, data: governed.data, parts: governed.parts,
    cut(cutOptions?: LiveMapCutOptions) {
      assertReadable();
      return cut_locus_libraries_internal(options.map, cutOptions);
    },
    commits: Object.freeze({ observe: live_subscription(options.map.commits.observe, assertReadable) }),
    admit: governed.admit,
    logicalMapId: authority.logicalMapId,
    incarnationId: authority.incarnationId,
    get rev() { return authority.rev; },
    activity: activity.public,
    session: Object.freeze({
      create: async (scope: LocusRequestedProjection, creation?: LocusSessionCreateOptions) =>
        (await acquire_session(scope, creation)).session,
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
    },
  });
  register_locus_map_internal(locus, options.map);
  register_ordinary_hosted_locus(locus, { create: input => acquire_session(
    { libraries: [input.document], systemFeatures: ["interactions"] },
    input.connection === undefined ? {} : { connection: input.connection }, input) });
  register_locus_semantic_attachment_internal(locus, ({ notice, connection, onClose, deliveryScope }) =>
    authority.attach(notice, connection, onClose, deliveryScope), authority.debug().effectiveLiveWireBytes);
  register_locus_application_port(locus, authority.application);
  alias_locus_retained_action_status_internal(locus, authority);
  return Object.freeze({ locus, run_exclusive: authority.run_exclusive });
  } catch (cause) {
    authorityForCleanup?.dispose();
    activityForCleanup?.dispose();
    if (startingAuthority.hostedPosition().revision === 0) {
      startingAuthority.setInitialHostedAuthority(startingPosition.authority);
    }
    throw cause;
  }
}
