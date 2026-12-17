import { resolve_livemap_library_internal } from "../livemap/livemap.libraries.js";
import { DOCUMENT_DEFINITION } from "../livemap/closed/schema-program.js";
import { isClosedGrantText } from "../echo/closed/closed-recovery.js";
import { exceedsCompactDocumentProfile } from "./closed/authority-publication.js";
import {closedDelivery, select_closed_delivery} from "./locus.closed-delivery.js";
import {internal_livemap_aggregate_authority} from "../livemap/livemap.internal.js";
import {projected_registry_digest} from "./locus.live-projection.js";
import {publishClosedCut} from "./closed/authority-publication.js";
import { register_hosted_delivery_capture } from "../../internal/hosted-delivery-session.js";
import { await_hosted_authorization, ordinary_event_projection, register_ordinary_hosted_locus,
  type OrdinaryDocumentAcquisition } from "../../internal/ordinary-hosted-locus.js";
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
import { cut_locus_libraries_internal } from "../livemap/livemap.libraries.js";
import { create_locus_hosted_aggregate_authority_internal } from "./locus.aggregate.authority.js";
import { cut_hosted_projection } from "../../internal/document-cut.js";
import { capture_selected_authority_projection_snapshot } from "./locus.authority-projection-snapshot.js";
import {
  LocusProjectionUnavailableError, type LocusEffectiveProjection,
} from "./locus.projection.js";
import { register_locus_semantic_attachment_internal } from "./locus.transport.internal.js";
import { make_locus_stage } from "./locus.stage.js";
import { register_locus_map_internal } from "../../internal/governor-maps.js";
import { register_locus_retirement_internal } from "./locus.retirement.internal.js";

// A graph revision can advance while this capture's full disclosure is still authorized.
function authorizes_delivery_capture(current: LocusEffectiveProjection, captured: LocusEffectiveProjection): boolean {
  if (current === captured) return true;
  return (captured.standingExecution === undefined || captured.standingExecution === current.standingExecution)
    && (!captured.eventContinuity || current.eventContinuity === true)
    && (captured.eventInformation === false || current.eventInformation !== false || captured.informationLibraries === undefined)
    && (captured.informationLibraries === undefined || current.informationLibraries !== undefined
      && captured.informationLibraries.every(name => current.informationLibraries?.includes(name)))
    && captured.libraries.every(entry => current.libraries.some(candidate =>
    candidate.name === entry.name && candidate.mode === entry.mode && candidate.schema === entry.schema
    && candidate.schemaDigest === entry.schemaDigest && candidate.rootCodec === entry.rootCodec
    && candidate.validation === entry.validation))
    && captured.local.every(entry => current.local.some(candidate =>
      candidate.name === entry.name && candidate.fingerprint === entry.fingerprint))
    && captured.systemFeatures.every(current.hasSystemFeature)
    && captured.writableDocuments.every(current.canAuthorDocument);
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
    maxWireBytes?: number;
    afterRecoveryCut?: () => void | Promise<void>;
  }> = {},
): Readonly<{
  locus: Locus<TMap>;
  run_exclusive: <TResult>(operation: () => TResult | Promise<TResult>) => Promise<TResult>;
}> {
  const { map, libraries, logicalMapId, defaultProjection, authorizeProjection, sessionId, sessions, actionDedupe } = options;
  const { scopedDocuments, afterRecoveryCut, maxWireBytes } = internal;
  const observeCommits = map.commits.observe;
  let authorityForCleanup: Readonly<{ dispose: () => void }> | undefined;
  let activityForCleanup: Readonly<{ dispose: () => void }> | undefined;
  try {
  const activity = make_locus_activity_controller();
  activityForCleanup = activity;
  let disposed = false;
  const assertReadable = () => { if (disposed) throw new Error("Disposed Locus authority."); };
  const authority = create_locus_hosted_aggregate_authority_internal({
    map, libraries, logicalMapId, defaultProjection, authorizeProjection, sessionId, sessions, actionDedupe, scopedDocuments, maxWireBytes,
    internal: Object.freeze({
      afterRecoveryCut,
      acquireSessionActivity: () => activity.acquire("session"),
      acquireActionActivity: () => activity.acquire("action"),
      acquireConnectionActivity: () => activity.acquire("connection"),
      acquireRecoveryActivity: () => activity.acquire("recovery"),
    }),
  });
  authorityForCleanup = authority;
  const capabilities = new WeakMap<object, LocusSession>();

  let authoringStage = false;
  const assertStageSubmissionAllowed = (): void => {
    if (authoringStage) throw new Error("Nested or direct Locus stage during an active stage callback is forbidden.");
  };
  async function submit_mutation<TResult>(submit: () => Promise<TResult>): Promise<TResult> {
    // Enter the FIFO before notifying activity observers, which can submit work
    // synchronously. The queued operation cannot run before the hold is visible.
    const settlement = submit();
    const release = activity.acquire("mutation");
    try { return await settlement; }
    finally { release(); }
  }
  const submitStage = async (callback: (writer: LiveMapStagedWriter<LiveMap, void>) => void): Promise<void> => {
    assertStageSubmissionAllowed();
    await submit_mutation(() => authority.stage((writer) => {
      if (authoringStage) throw new Error("Nested Locus stage is forbidden.");
      authoringStage = true;
      try { return callback(writer); }
      finally { authoringStage = false; }
    }));
  };
  const governed = make_locus_stage(map, submitStage,
    (definitions, ownership, css, queries) => submit_mutation(() => authority.add_owned_libraries(definitions, ownership, css, queries)),
    assertStageSubmissionAllowed, assertReadable, (): Pick<Locus, "session"> => locus);

  function with_client_capture<TResult>(sessionId: LocusSessionId, key: object,
    consume: (snapshot: AuthorityProjectionSnapshot, effective: LocusEffectiveProjection) => TResult): TResult {
    if (disposed || authority.sessions.key(sessionId) !== key) throw new LocusProjectionUnavailableError();
    const effective = authority.sessions.projection(sessionId);
    if (effective === undefined) throw new LocusProjectionUnavailableError();
    const projected = capture_selected_authority_projection_snapshot(map, effective, true, authority.event_projection(sessionId));
    const result = consume(projected, effective);
    // Synchronous revocation observers can fence capture or rendering while it is built.
    if (authority.sessions.key(sessionId) !== key || authority.sessions.projection(sessionId) !== effective) throw new LocusProjectionUnavailableError();
    return result;
  }

  function retained_session(sessionId: LocusSessionId): LocusSession | undefined {
    const currentKey = authority.sessions.key(sessionId);
    if (disposed || currentKey === undefined) return undefined;
    const key: object = currentKey;
    const previous = capabilities.get(key);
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
        const deliveryScope = authority.ordinary_scope(sessionId);
        const selected = effective.libraries.length===1 ? effective.libraries[0] : undefined;
        if (deliveryScope !== undefined && selected?.mode === "document") {
          closedDelivery.set(captured, (discloseEvents, browserLocal) => {
            if (authority.sessions.key(sessionId) !== key || authority.sessions.projection(sessionId) !== effective
              || resolve_livemap_library_internal(map, selected.name)?.handle !== deliveryScope.documentBinding) {
              throw new LocusProjectionUnavailableError();
            }
            if (deliveryScope.access !== undefined || effective.local.length !== 0 || effective.writableDocuments.length !== 0
              || (!discloseEvents && effective.hasSystemFeature("interactions"))) return "SCOPE";
            if (selected.schemaDigest !== DOCUMENT_DEFINITION) return "SCHEMA";
            if (![effective.authority.logicalMapId, effective.authority.incarnationId, selected.name].every(isClosedGrantText)) {
              return "ENVELOPE";
            }
            const aggregate = internal_livemap_aggregate_authority(map);
            try {
              const cut = publishClosedCut(aggregate, effective, ordinary_event_projection(deliveryScope),
                projected_registry_digest(effective), crypto.randomUUID(), 0, undefined, "compact", browserLocal, true);
              if (cut.grant.revision !== snapshot.revision) return "REVISION";
              return { cut, select: () => select_closed_delivery(deliveryScope, discloseEvents, browserLocal) };
            } catch (cause) {
              if (exceedsCompactDocumentProfile(cause)) return "REPRESENTATION";
              throw cause;
            }
          });
        }
        register_hosted_delivery_capture(captured, { session, begin: beginDelivery, release: () => authority.revoke_initial(sessionId, key),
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
      authority.restrict_hosted_delivery(sessionId, key);
      deliveryStarted = true;
      claimed();
      authority.lease_initial(sessionId, key);
    }
    capabilities.set(key, session);
    return session;
  }

  async function acquire_session(scope: LocusRequestedProjection, creation?: LocusSessionCreateOptions,
    ordinary?: OrdinaryDocumentAcquisition) {
    let abandon: (() => void) | undefined;
    const signal = ordinary === undefined ? authority.sessionAdmission
      : AbortSignal.any([authority.sessionAdmission, ordinary.signal]);
    signal.throwIfAborted();
    const pending = authority.create_session(scope, creation, ordinary, signal).then(({ sessionId, key }) => {
      const release = () => authority.revoke_initial(sessionId, key);
      abandon = release;
      try {
        signal.throwIfAborted();
        const session = retained_session(sessionId);
        if (session === undefined) throw new LocusProjectionUnavailableError();
        return Object.freeze({ session, release,
          onTermination: (cleanup: () => void) => authority.on_session_termination(sessionId, key, cleanup) });
      } catch (cause) { release(); throw cause; }
    });
    // Establishment holds the authority until the retained Session owns its lifetime.
    const releaseActivity = activity.acquire("mutation");
    try {
      const result = await await_hosted_authorization(pending, signal);
      signal.throwIfAborted();
      return result;
    } catch (cause) {
      abandon?.();
      throw cause;
    } finally { releaseActivity(); }
  }

  const locus = Object.freeze({
    doc: governed.doc, data: governed.data, parts: governed.parts,
    queries: Object.freeze({
      names() { assertReadable(); return map.queries.names(); },
      read(name: string, path?: Parameters<LiveMap["queries"]["read"]>[1]) {
        assertReadable();
        return map.queries.read(name, path);
      },
    }),
    cut(cutOptions?: LiveMapCutOptions) {
      assertReadable();
      return cut_locus_libraries_internal(map, cutOptions);
    },
    commits: Object.freeze({ observe: live_subscription(observeCommits, assertReadable) }),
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
      try { authority.dispose(); }
      finally { activity.dispose(); }
    },
  });
  register_locus_map_internal(locus, map);
  register_locus_retirement_internal(locus, {
    retain: authority.retirement.retain,
    async retire(selection, author) {
      assertStageSubmissionAllowed();
      return submit_mutation(() => authority.retirement.retire(selection, author === undefined ? undefined : writer => {
        authoringStage = true;
        try { return author(writer); }
        finally { authoringStage = false; }
      }));
    },
  });
  register_ordinary_hosted_locus(locus, {
    async create(input) {
      if (input.selected.authority?.() !== locus) throw new LocusProjectionUnavailableError();
      return acquire_session(input.requested,
        input.connection === undefined ? {} : { connection: input.connection }, input);
    },
    credentialGone: authority.credential_gone });
  register_locus_semantic_attachment_internal(locus, ({ notice, connection, onClose, deliveryScope }) =>
    authority.attach(notice, connection, onClose, deliveryScope), authority.debug().effectiveLiveWireBytes);
  register_locus_application_port(locus, authority.application);
  alias_locus_retained_action_status_internal(locus, authority);
  return Object.freeze({ locus, run_exclusive: authority.run_exclusive });
  } catch (cause) {
    authorityForCleanup?.dispose();
    activityForCleanup?.dispose();
    throw cause;
  }
}
