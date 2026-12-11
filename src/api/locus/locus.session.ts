import { sha256_sync } from "../../core/sha256-sync.js";
import { make_session_credential_issuer } from "../../internal/session-credential.js";
import type {
  LocusConnectionEpoch,
  LocusConnectionContext,
  LocusDisposer,
  LocusResult,
  LocusRequestedProjection,
  LocusSessionCredential,
  LocusSessionDiagnostic,
  LocusSessionDiagnostics,
  LocusSessionId,
  LocusSessionLifecycleEvent,
  LocusSessionOptions,
  LocusSessionRejectCode,
  LocusSessionState,
} from "../../types/locus.types.js";
import { withdraw_locus_libraries, type LocusEffectiveProjection } from "./locus.projection.js";
import type { OrdinaryDocumentScope } from "../../internal/ordinary-hosted-locus.js";

const DEFAULT_GRACE_MS = 30_000;
const FIRST_ATTACHMENT_MS = 30_000;

type SessionAttachment = Readonly<{
  fence: (sessionId: LocusSessionId, epoch: LocusConnectionEpoch, revoked?: true) => void;
  /** A destination reservation must survive all old-attachment callbacks. */
  current?: () => boolean;
  /** Publish the new epoch before attached observers may close the destination. */
  committed?: (sessionId: LocusSessionId, epoch: LocusConnectionEpoch) => void;
}>;

export type LocusActionSessionAuthority = Readonly<{
  epoch: LocusConnectionEpoch;
  connection: LocusConnectionContext | undefined;
}>;

export type LocusHeldActionSession = Readonly<{
  current: () => LocusActionSessionAuthority | undefined;
  release: LocusDisposer;
}>;

type SessionRecord = {
  readonly key: object;
  readonly binding: string;
  readonly sessionId: LocusSessionId;
  credential?: LocusSessionCredential;
  readonly resumable: boolean;
  readonly principalId?: string;
  ordinary?: OrdinaryDocumentScope;
  ordinaryProjectionAuthorization?: object;
  retiring?: true;
  readonly serverOwned: boolean;
  issuanceContext?: LocusConnectionContext;
  releaseActivity?: LocusDisposer;
  onTermination?: LocusDisposer;
  effectiveProjection?: LocusEffectiveProjection;
  projectionSequence: number;
  requestedProjection?: LocusRequestedProjection;
  /** Granted names whose admitted lifetime is still installed, even if access later narrowed. */
  readonly seenLibraries: Set<string>;
  libraryCeiling?: ReadonlySet<string>;
  state: LocusSessionState;
  epoch: LocusConnectionEpoch;
  attachment?: SessionAttachment;
  stopExpiry?: LocusDisposer;
  disconnectedAt?: number;
  expiresAt?: number;
  reattachmentCount: number;
  fencingCount: number;
  expiryCount: number;
  actionWork?: { count: number; authority?: LocusActionSessionAuthority };
};

type SessionSuccess = Readonly<{
  sessionId: LocusSessionId;
  epoch: LocusConnectionEpoch;
  resumable: boolean;
  credential?: LocusSessionCredential;
  effectiveProjection?: LocusEffectiveProjection;
}>;

export type LocusSessionManager = Readonly<{
  create: (
    sessionId: LocusSessionId,
    resumable: boolean,
    attachment: SessionAttachment | undefined,
    context?: LocusConnectionContext,
    effectiveProjection?: LocusEffectiveProjection,
    requestedProjection?: LocusRequestedProjection,
    ordinary?: OrdinaryDocumentScope,
    issueCredential?: () => string,
  ) => LocusResult<SessionSuccess>;
  revoke_initial: (sessionId: LocusSessionId, expectedKey: object) => void;
  lease_initial: (sessionId: LocusSessionId, expectedKey: object) => void;
  on_termination: (sessionId: LocusSessionId, expectedKey: object, release: LocusDisposer) => void;
  issued: (sessionId: LocusSessionId) => boolean;
  server_context: (sessionId: LocusSessionId) => LocusConnectionContext | undefined;
  server_owned: (sessionId: LocusSessionId) => boolean;
  credential_gone: (credential: unknown, context?: LocusConnectionContext, deliveryScope?: object, proof?: string) => boolean;
  reattach: (
    credential: unknown,
    attachment: SessionAttachment,
    context?: LocusConnectionContext,
    deliveryScope?: object,
  ) => LocusResult<SessionSuccess>;
  detach: (sessionId: LocusSessionId, epoch: LocusConnectionEpoch) => boolean;
  goodbye: (sessionId: LocusSessionId, epoch: LocusConnectionEpoch) => LocusResult<void>;
  revoke: (sessionId: LocusSessionId, expectedKey?: object) => boolean;
  is_active: (sessionId: LocusSessionId, epoch: LocusConnectionEpoch) => boolean;
  key: (sessionId: LocusSessionId) => object | undefined;
  binding: (sessionId: LocusSessionId) => string | undefined;
  epoch: (sessionId: LocusSessionId) => LocusConnectionEpoch | undefined;
  credential: (sessionId: LocusSessionId) => LocusSessionCredential | undefined;
  projection: (sessionId: LocusSessionId) => LocusEffectiveProjection | undefined;
  projection_sequence: (sessionId: LocusSessionId) => number | undefined;
  retire_libraries: (names: ReadonlySet<string>, defaultProjection?: LocusRequestedProjection) => Readonly<{
    contracted: ReadonlySet<LocusSessionId>;
    revoke: () => void;
  }>;
  requested_projection: (sessionId: LocusSessionId) => LocusRequestedProjection | undefined;
  allows_requested_libraries: (sessionId: LocusSessionId, names: readonly string[]) => boolean;
  ordinary_scope: (sessionId: LocusSessionId) => OrdinaryDocumentScope | undefined;
  ordinary_projection_authorization: (sessionId: LocusSessionId) => object | undefined;
  hold_action: (sessionId: LocusSessionId, key: object, epoch: LocusConnectionEpoch,
    context?: LocusConnectionContext) => LocusHeldActionSession | undefined;
  principal_matches: (sessionId: LocusSessionId, context?: LocusConnectionContext) => boolean;
  disconnected_with_principal: (sessionId: LocusSessionId, context: LocusConnectionContext) => boolean;
  update_projection: (sessionId: LocusSessionId, expected: LocusEffectiveProjection,
    next: LocusEffectiveProjection, requested?: LocusRequestedProjection) => number;
  debug: () => LocusSessionDiagnostics;
  onChange: (listener: (event: LocusSessionLifecycleEvent) => void) => LocusDisposer;
  dispose: LocusDisposer;
}>;

function ok<T>(value: T): LocusResult<T> {
  return { ok: true, value };
}

function fail(code: LocusSessionRejectCode, message: string): LocusResult<never> {
  return { ok: false, error: { code, message } };
}

function default_schedule(delayMs: number, callback: () => void): LocusDisposer {
  const timer = setTimeout(callback, delayMs);
  return () => clearTimeout(timer);
}

// A trusted scheduler can retain the callback after cancellation. Keep its
// enclosing scope independent of the Session, authority and transport.
function cancellable_callback(action: (() => void) | undefined) {
  return { invoke: () => action?.(), release: () => { action = undefined; } };
}

function random_session_binding(): string {
  const bytes = new Uint8Array(16);
  globalThis.crypto.getRandomValues(bytes);
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function valid_credential(value: unknown): value is LocusSessionCredential {
  return typeof value === "string" && value.length >= 16 && value.length <= 512;
}

export function qualify_locus_session_options(options: LocusSessionOptions = {}) {
  const graceMs = options.graceMs ?? DEFAULT_GRACE_MS;
  if (!Number.isFinite(graceMs) || graceMs < 0) throw new Error("Locus session graceMs must be non-negative and finite.");
  return { graceMs, now: options.now ?? Date.now, schedule: options.schedule ?? default_schedule,
    makeCredential: options.credential };
}

export const EMPTY_LOCUS_SESSION_DIAGNOSTICS: LocusSessionDiagnostics = Object.freeze({
  activeSessionCount: 0, attachedSessionCount: 0, disconnectedSessionCount: 0, expiredSessionCount: 0,
  revokedSessionCount: 0, reattachmentCount: 0, fencingCount: 0, expiryCount: 0,
  rejectedCredentialCounts: Object.freeze({}), sessions: Object.freeze([]),
});

export function make_locus_session_manager(
  { graceMs, now, schedule, makeCredential }: ReturnType<typeof qualify_locus_session_options>,
  acquireActivity?: () => LocusDisposer, customSessionIds = false,
): LocusSessionManager {
  // Configured generators can repeat output. Keep only credential and scope digests
  // so exact retirement can still be recognized after closing Session admission.
  const customIssued = makeCredential === undefined ? undefined : new Map<string, string>();
  const issuedIds = customSessionIds ? new Set<LocusSessionId>() : undefined;
  const sessions = new Map<LocusSessionId, SessionRecord>();
  const detachedWork = new Map<LocusSessionId, SessionRecord>();
  const credentials = new Map<LocusSessionCredential, SessionRecord>();
  const scopeIds = new WeakMap<object, string>();
  let nextScope = 0;
  const issuer = make_session_credential_issuer();
  const listeners = new Set<(event: LocusSessionLifecycleEvent) => void>();
  const rejected = new Map<LocusSessionRejectCode, number>();
  let totalReattachments = 0;
  let totalFencing = 0;
  let totalExpiry = 0;
  let totalRevoked = 0;
  let disposed = false;

  function emit(event: LocusSessionLifecycleEvent): void {
    for (const listener of [...listeners]) {
      try {
        listener(event);
      } catch {
        // Lifecycle observers are isolated from session authority transitions.
      }
    }
  }

  function onChange(listener: (event: LocusSessionLifecycleEvent) => void): LocusDisposer {
    if (disposed) return () => {};
    listeners.add(listener);
    let active = true;
    return () => {
      if (!active) return;
      active = false;
      listeners.delete(listener);
    };
  }

  function reject(code: LocusSessionRejectCode, message: string): LocusResult<never> {
    rejected.set(code, (rejected.get(code) ?? 0) + 1);
    return fail(code, message);
  }

  function credential_scope(principalId?: string, deliveryScope?: object, proof?: string): string | undefined {
    const scope = deliveryScope === undefined ? undefined : scopeIds.get(deliveryScope);
    if (deliveryScope !== undefined && scope === undefined) return undefined;
    return JSON.stringify([principalId, scope, proof]);
  }

  function credential_gone(credential: unknown, context?: LocusConnectionContext, deliveryScope?: object, proof?: string): boolean {
    if (!valid_credential(credential) || credentials.has(credential)) return false;
    const scope = credential_scope(context?.principalId, deliveryScope, proof);
    if (scope === undefined) return false;
    if (customIssued !== undefined) return customIssued.get(sha256_sync(JSON.stringify(credential))) === sha256_sync(scope);
    return issuer.issued(credential, scope);
  }

  // Retire the indexed authorization before calling any disconnect or release observers.
  function terminate(record: SessionRecord, state: "expired" | "revoked",
    reason?: "goodbye" | "policy_revoked" | "locus_disposed"): void {
    const attachment = record.attachment;
    const stopExpiry = record.stopExpiry;
    const releaseActivity = record.releaseActivity;
    const onTermination = record.onTermination;
    sessions.delete(record.sessionId);
    detachedWork.delete(record.sessionId);
    if (record.credential !== undefined) credentials.delete(record.credential);
    record.credential = undefined;
    record.attachment = undefined;
    record.stopExpiry = undefined;
    record.releaseActivity = undefined;
    record.onTermination = undefined;
    record.ordinary = undefined;
    record.ordinaryProjectionAuthorization = undefined;
    record.issuanceContext = undefined;
    record.effectiveProjection = undefined;
    record.requestedProjection = undefined;
    record.seenLibraries.clear();
    record.libraryCeiling = undefined;
    record.expiresAt = undefined;
    record.state = state;
    if (detached_with_action_work(record)) detachedWork.set(record.sessionId, record);
    else {
      if (record.actionWork !== undefined) record.actionWork.authority = undefined;
      record.actionWork = undefined;
      record.disconnectedAt = undefined;
    }
    if (state === "expired") {
      record.expiryCount++;
      totalExpiry++;
    } else totalRevoked++;

    let failure: { cause: unknown } | undefined;
    function release(disposer?: LocusDisposer): void {
      try { disposer?.(); } catch (cause) { failure ??= { cause }; }
    }
    release(stopExpiry);
    if (attachment !== undefined && reason === "policy_revoked") {
      release(() => attachment.fence(record.sessionId, record.epoch, true));
      record.fencingCount++;
      totalFencing++;
      emit(Object.freeze({ kind: "fenced", sessionId: record.sessionId, epoch: record.epoch }));
    }
    release(onTermination);
    if (reason !== undefined) emit(Object.freeze({ kind: "revoked", session: diagnostic(record), reason }));
    else emit(Object.freeze({ kind: "expired", session: diagnostic(record) }));
    release(releaseActivity);
    if (failure !== undefined) throw failure.cause;
  }

  // A cancelled callback may still be held or invoked by a supplied scheduler.
  function arm_expiry(record: SessionRecord, delay: number, state: "issued" | "disconnected"): void {
    const callback = cancellable_callback(() => {
      if (record.stopExpiry === cancel && record.state === state) {
        terminate(record, state === "issued" ? "revoked" : "expired", state === "issued" ? "policy_revoked" : undefined);
      }
    });
    let active = true;
    let stop: LocusDisposer | undefined;
    function cancel(): void {
      active = false;
      callback.release();
      const release = stop;
      stop = undefined;
      release?.();
    }
    record.stopExpiry = cancel;
    try {
      stop = schedule(delay, callback.invoke);
      if (!active) cancel();
    } catch (cause) {
      if (record.stopExpiry === cancel) {
        try { terminate(record, "revoked", "policy_revoked"); } catch { /* Preserve the scheduling failure. */ }
      }
      throw cause;
    }
  }

  function schedule_expiry(record: SessionRecord): void {
    if (record.state !== "disconnected" || record.stopExpiry !== undefined || !record.resumable) return;
    arm_expiry(record, graceMs, "disconnected");
  }

  function revoke_initial(sessionId: LocusSessionId, expectedKey: object): void {
    const record = sessions.get(sessionId);
    if (record?.key === expectedKey && record.state === "issued") revoke(sessionId, expectedKey);
  }

  function lease_initial(sessionId: LocusSessionId, expectedKey: object): void {
    const record = sessions.get(sessionId);
    if (disposed || record?.key !== expectedKey || record.state !== "issued" || record.stopExpiry !== undefined) {
      throw new Error("Hosted delivery requires an unattached server-created session.");
    }
    arm_expiry(record, FIRST_ATTACHMENT_MS, "issued");
  }

  function on_termination(sessionId: LocusSessionId, expectedKey: object, release: LocusDisposer): void {
    const record = sessions.get(sessionId);
    if (disposed || record?.key !== expectedKey || record.onTermination !== undefined) {
      throw new Error("Hosted delivery session is unavailable.");
    }
    record.onTermination = release;
  }

  function create(
    sessionId: LocusSessionId,
    resumable: boolean,
    attachment: SessionAttachment | undefined,
    context?: LocusConnectionContext,
    effectiveProjection?: LocusEffectiveProjection,
    requestedProjection?: LocusRequestedProjection,
    ordinary?: OrdinaryDocumentScope,
    issueCredential?: () => string,
  ): LocusResult<SessionSuccess> {
    if (disposed) return fail("LOCUS_SESSION_ALREADY_GONE", "Locus session manager is disposed.");
    if (sessions.has(sessionId) || issuedIds?.has(sessionId)) return fail("LOCUS_SESSION_CREDENTIAL_UNKNOWN", `Locus session ID is already in use: ${sessionId}`);
    let credential: LocusSessionCredential | undefined;
    if (resumable) {
      if (ordinary !== undefined && !scopeIds.has(ordinary.deliveryScope)) {
        if (nextScope === Number.MAX_SAFE_INTEGER) throw new Error("Locus delivery scope space exhausted.");
        scopeIds.set(ordinary.deliveryScope, String(++nextScope));
      }
      const scope = credential_scope(context?.principalId, ordinary?.deliveryScope, ordinary?.credentialContext)!;
      if (issueCredential !== undefined) {
        // A dynamic ordinary mount issues unique credentials across all its Loci.
        credential = issueCredential();
      } else if (makeCredential !== undefined) {
        credential = makeCredential();
        if (!valid_credential(credential)) throw new Error("Locus generated session credential is malformed.");
        const fingerprint = sha256_sync(JSON.stringify(credential));
        if (customIssued!.has(fingerprint)) throw new Error("Locus generated a duplicate session credential.");
        if (disposed) return fail("LOCUS_SESSION_ALREADY_GONE", "Locus session manager is disposed.");
        if (sessions.has(sessionId) || issuedIds?.has(sessionId)) {
          return fail("LOCUS_SESSION_CREDENTIAL_UNKNOWN", "Locus session ID is already in use.");
        }
        customIssued!.set(fingerprint, sha256_sync(scope));
      } else {
        credential = issuer.issue(scope);
      }
    }
    if (disposed) return fail("LOCUS_SESSION_ALREADY_GONE", "Locus session manager is disposed.");
    if (credential !== undefined && credentials.has(credential)) throw new Error("Locus generated a duplicate session credential.");
    const record: SessionRecord = {
      key: Object.freeze({}),
      binding: random_session_binding(),
      sessionId,
      ...(credential ? { credential } : {}),
      resumable,
      ...(context?.principalId === undefined ? {} : { principalId: context.principalId }),
      ordinary,
      ...(ordinary === undefined ? {} : { ordinaryProjectionAuthorization: {} }),
      serverOwned: attachment === undefined,
      issuanceContext: attachment === undefined ? context : undefined,
      ...(effectiveProjection === undefined ? {} : { effectiveProjection }),
      projectionSequence: 0,
      seenLibraries: new Set(effectiveProjection?.libraries.map(entry => entry.name)),
      requestedProjection,
      state: attachment === undefined ? "issued" : "attached",
      epoch: attachment === undefined ? 0 : 1,
      attachment,
      reattachmentCount: 0,
      fencingCount: 0,
      expiryCount: 0,
    };
    issuedIds?.add(sessionId);
    sessions.set(sessionId, record);
    if (credential) credentials.set(credential, record);
    if ((resumable || attachment === undefined) && acquireActivity !== undefined) {
      const release = acquireActivity();
      if (sessions.get(sessionId) === record) record.releaseActivity = release;
      else release();
    }
    const current = () => !disposed && sessions.get(sessionId) === record
      && record.effectiveProjection === effectiveProjection && record.attachment === attachment
      && (attachment === undefined ? record.state === "issued" : record.state === "attached");
    if (attachment !== undefined && current()) {
      emit(Object.freeze({ kind: "attached", session: diagnostic(record), attachment: "created" }));
    }
    if (!current()) {
      return fail("LOCUS_SESSION_ALREADY_GONE", "Locus session changed during creation.");
    }
    return ok({ sessionId, epoch: record.epoch, resumable, ...(credential ? { credential } : {}),
      ...(effectiveProjection === undefined ? {} : { effectiveProjection }),
    });
  }

  function reattach(
    credential: unknown,
    attachment: SessionAttachment,
    context?: LocusConnectionContext,
    deliveryScope?: object,
  ): LocusResult<SessionSuccess> {
    if (credential === undefined || credential === null || credential === "") {
      return reject("LOCUS_SESSION_CREDENTIAL_MISSING", "Locus session credential is missing.");
    }
    if (!valid_credential(credential)) {
      return reject("LOCUS_SESSION_CREDENTIAL_MALFORMED", "Locus session credential is malformed.");
    }
    const record = credentials.get(credential);
    if (record === undefined && credential_gone(credential, context, deliveryScope)) {
      return reject("LOCUS_SESSION_ALREADY_GONE", "Locus session is already gone.");
    }
    if (disposed || record === undefined || record.ordinary?.deliveryScope !== deliveryScope || record.principalId !== context?.principalId) {
      return reject("LOCUS_SESSION_CREDENTIAL_UNKNOWN", "Locus session credential is unknown.");
    }

    if (record.retiring) return reject("LOCUS_SESSION_ALREADY_GONE", "Locus session is already gone.");
    const previous = record.attachment;
    const previousEpoch = record.epoch;
    const first = record.state === "issued";
    if (previous) {
      previous.fence(record.sessionId, previousEpoch);
      record.fencingCount += 1;
      totalFencing += 1;
      emit(Object.freeze({ kind: "fenced", sessionId: record.sessionId, epoch: previousEpoch }));
    }
    // Fencing and lifecycle observers may synchronously terminate or replace
    // this attachment. Their transition wins over the suspended reattachment.
    const stillCurrent = () => !disposed && !record.retiring && sessions.get(record.sessionId) === record
      && credentials.get(credential) === record
      && (record.state === "issued" || record.state === "attached" || record.state === "disconnected")
      && record.epoch === previousEpoch && record.attachment === previous;
    const destinationCurrent = () => attachment.current?.() !== false;
    const checked = () => {
      if (!stillCurrent()) return false;
      if (!destinationCurrent()) {
        if (stillCurrent()) {
          if (record.state === "attached") detach(record.sessionId, previousEpoch);
          else if (record.state === "disconnected" && record.stopExpiry === undefined) schedule_expiry(record);
        }
        return false;
      }
      return stillCurrent();
    };
    const interrupted = () => credentials.has(credential)
      ? reject("LOCUS_SESSION_ATTACHMENT_FENCED", "Locus session attachment changed during establishment.")
      : reject("LOCUS_SESSION_ALREADY_GONE", "Locus session is already gone.");
    if (!checked()) return interrupted();
    const stopExpiry = record.stopExpiry;
    record.stopExpiry = undefined;
    record.disconnectedAt = undefined;
    record.expiresAt = undefined;
    record.epoch += 1;
    record.attachment = attachment;
    record.state = "attached";
    if (!first) {
      record.reattachmentCount++;
      totalReattachments++;
    }
    const committedCurrent = () => destinationCurrent() && !disposed && !record.retiring
      && sessions.get(record.sessionId) === record && credentials.get(credential) === record
      && record.state === "attached" && record.epoch === previousEpoch + 1
      && record.attachment === attachment;
    try {
      attachment.committed?.(record.sessionId, record.epoch);
      stopExpiry?.();
    }
    catch {
      detach(record.sessionId, previousEpoch + 1);
      return interrupted();
    }
    if (!committedCurrent()) {
      detach(record.sessionId, previousEpoch + 1);
      return interrupted();
    }
    if (record.actionWork !== undefined) {
      record.actionWork.authority = Object.freeze({ epoch: record.epoch, connection: context });
    }
    emit(Object.freeze({ kind: "attached", session: diagnostic(record), attachment: first ? "created" : "reattached" }));
    if (!committedCurrent()) {
      detach(record.sessionId, previousEpoch + 1);
      return interrupted();
    }
    return ok({ sessionId: record.sessionId, epoch: record.epoch, resumable: record.resumable,
      ...(record.effectiveProjection === undefined ? {} : { effectiveProjection: record.effectiveProjection }),
    });
  }

  function detach(sessionId: LocusSessionId, epoch: LocusConnectionEpoch): boolean {
    const record = sessions.get(sessionId);
    if (!record || record.state !== "attached" || record.epoch !== epoch) return false;
    record.attachment = undefined;
    record.state = "disconnected";
    let disconnectedAt: number;
    try { disconnectedAt = now(); }
    catch (cause) {
      if (sessions.get(sessionId) === record && record.state === "disconnected" && record.epoch === epoch) {
        try { terminate(record, "revoked", "policy_revoked"); } catch { /* Keep the clock failure primary. */ }
      }
      throw cause;
    }
    if (sessions.get(sessionId) !== record || record.state !== "disconnected" || record.epoch !== epoch) return true;
    record.disconnectedAt = disconnectedAt;
    if (record.resumable) record.expiresAt = disconnectedAt + graceMs;
    emit(Object.freeze({ kind: "detached", session: diagnostic(record) }));
    if (sessions.get(sessionId) !== record || record.state !== "disconnected" || record.epoch !== epoch) return true;
    if (record.resumable) schedule_expiry(record);
    else terminate(record, "expired");
    return true;
  }

  function goodbye(sessionId: LocusSessionId, epoch: LocusConnectionEpoch): LocusResult<void> {
    const record = sessions.get(sessionId);
    if (record === undefined) return reject("LOCUS_SESSION_ALREADY_GONE", "Locus session is already gone.");
    if (record.state !== "attached" || record.epoch !== epoch) {
      return reject("LOCUS_SESSION_ATTACHMENT_FENCED", "Locus session attachment is no longer authoritative.");
    }
    terminate(record, "revoked", "goodbye");
    return ok(undefined);
  }

  function revoke(sessionId: LocusSessionId, expectedKey?: object): boolean {
    const record = sessions.get(sessionId) ?? (expectedKey === undefined ? undefined : detachedWork.get(sessionId));
    if (disposed || record === undefined || (expectedKey !== undefined && record.key !== expectedKey)) return false;
    terminate(record, "revoked", "policy_revoked");
    return true;
  }

  function is_active(sessionId: LocusSessionId, epoch: LocusConnectionEpoch): boolean {
    const record = sessions.get(sessionId);
    return !disposed && record?.state === "attached" && !record.retiring && record.epoch === epoch && record.attachment !== undefined;
  }

  function key(sessionId: LocusSessionId): object | undefined {
    return projection(sessionId) === undefined ? undefined : sessions.get(sessionId)?.key;
  }

  function binding(sessionId: LocusSessionId): string | undefined {
    return projection(sessionId) === undefined ? undefined : sessions.get(sessionId)?.binding;
  }

  function epoch(sessionId: LocusSessionId): LocusConnectionEpoch | undefined {
    return projection(sessionId) === undefined ? undefined : sessions.get(sessionId)?.epoch;
  }

  function credential(sessionId: LocusSessionId): LocusSessionCredential | undefined {
    return projection(sessionId) === undefined ? undefined : sessions.get(sessionId)?.credential;
  }

  function projection(sessionId: LocusSessionId): LocusEffectiveProjection | undefined {
    const record = sessions.get(sessionId);
    return !disposed && record !== undefined && !record.retiring ? record.effectiveProjection : undefined;
  }

  function projection_sequence(sessionId: LocusSessionId): number | undefined {
    const record = sessions.get(sessionId);
    return !disposed && record !== undefined ? record.projectionSequence : undefined;
  }

  function requested_projection(sessionId: LocusSessionId): LocusRequestedProjection | undefined {
    return projection(sessionId) === undefined ? undefined : sessions.get(sessionId)?.requestedProjection;
  }

  function disconnected_with_principal(sessionId: LocusSessionId, context: LocusConnectionContext): boolean {
    const record = sessions.get(sessionId);
    return !disposed && record?.state === "disconnected" && record.resumable
      && record.principalId === context.principalId;
  }

  function detached_with_action_work(record: SessionRecord): boolean {
    return record.state === "expired" && !record.resumable && record.disconnectedAt !== undefined
      && record.actionWork !== undefined;
  }

  function hold_action(sessionId: LocusSessionId, key: object, epoch: LocusConnectionEpoch,
    context?: LocusConnectionContext): LocusHeldActionSession | undefined {
    const record = sessions.get(sessionId);
    if (record?.key !== key || record.principalId !== context?.principalId || !is_active(sessionId, epoch)) return undefined;
    const work = record.actionWork ??= { count: 0, authority: Object.freeze({ epoch, connection: context }) };
    work.count++;
    let held = true;
    return Object.freeze({
      current: () => {
        if (!held || disposed || record.actionWork !== work) return undefined;
        return record.state === "attached" || record.state === "disconnected" || detached_with_action_work(record)
          ? work.authority : undefined;
      },
      release: () => {
        if (!held) return;
        held = false;
        work.count--;
        if (record.actionWork === work && work.count === 0) {
          work.authority = undefined;
          record.actionWork = undefined;
          if (detachedWork.get(sessionId) === record) detachedWork.delete(sessionId);
        }
      },
    });
  }

  function principal_matches(sessionId: LocusSessionId, context?: LocusConnectionContext): boolean {
    const record = sessions.get(sessionId);
    return !disposed && record !== undefined
      && record.principalId === context?.principalId;
  }

  function update_projection(sessionId: LocusSessionId, expected: LocusEffectiveProjection, next: LocusEffectiveProjection,
    requested?: LocusRequestedProjection): number {
    const record = sessions.get(sessionId);
    if (disposed || record === undefined
      || (record.state === "attached" && record.attachment === undefined)
      || record.effectiveProjection !== expected) {
      throw new Error("Locus session projection update is stale or unavailable.");
    }
    record.requestedProjection = requested;
    for (const entry of next.libraries) record.seenLibraries.add(entry.name);
    // Replace the authorization even when the wire projection is identical.
    // A qualified loss of the selected Document ends this Action participation.
    if (record.ordinary !== undefined && record.ordinaryProjectionAuthorization !== undefined) {
      record.ordinaryProjectionAuthorization = next.includesLibrary(record.ordinary.document) ? {} : undefined;
    }
    if (next.compositionDigest !== expected.compositionDigest) {
      record.effectiveProjection = next;
      record.projectionSequence += 1;
    }
    return record.projectionSequence;
  }

  function retire_libraries(names: ReadonlySet<string>, defaultProjection?: LocusRequestedProjection) {
    const contracted = new Set<LocusSessionId>();
    const terminal: SessionRecord[] = [];
    for (const record of sessions.values()) {
      const previous = record.effectiveProjection;
      if (previous === undefined) continue;
      if (record.ordinary !== undefined && names.has(record.ordinary.document)) {
        // Fence all selected records before any termination callback can reattach a sibling.
        record.retiring = true;
        record.ordinaryProjectionAuthorization = undefined;
        terminal.push(record);
        continue;
      }
      const requested = record.requestedProjection ?? defaultProjection;
      if (record.libraryCeiling !== undefined) {
        record.libraryCeiling = new Set([...record.libraryCeiling].filter(name => !names.has(name)));
      }
      let lostRelationship = false;
      for (const name of names) if (record.seenLibraries.delete(name)) lostRelationship = true;
      if (lostRelationship || requested?.libraries.some(name => names.has(name))) {
        const survivors = Object.freeze((requested?.libraries ?? []).filter(name => !names.has(name)));
        // Bound future grants to surviving requests without retaining retired names.
        record.libraryCeiling ??= new Set(survivors);
        record.requestedProjection = Object.freeze({ ...requested, libraries: survivors });
      }
      const next = withdraw_locus_libraries(previous, names);
      if (next !== previous) {
        record.effectiveProjection = next;
        record.projectionSequence++;
        contracted.add(record.sessionId);
      }
    }
    return Object.freeze({ contracted, revoke: () => {
      for (const record of terminal) {
        try { revoke(record.sessionId, record.key); }
        catch { /* Termination releases its claims before reporting a lifecycle observer failure. */ }
      }
    } });
  }

  function diagnostic(record: SessionRecord): LocusSessionDiagnostic {
    return Object.freeze({
      sessionId: record.sessionId,
      state: record.state,
      resumable: record.resumable,
      activeConnectionEpoch: record.epoch,
      transportAttached: record.attachment !== undefined,
      subscriptionCount: 0,
      ...(record.disconnectedAt !== undefined ? { disconnectedAt: record.disconnectedAt } : {}),
      ...(record.expiresAt !== undefined ? { expiresAt: record.expiresAt } : {}),
      reattachmentCount: record.reattachmentCount,
      fencingCount: record.fencingCount,
      expiryCount: record.expiryCount,
    });
  }

  function debug(): LocusSessionDiagnostics {
    const records = [...sessions.values()];
    const sessionDiagnostics = Object.freeze(records.map(diagnostic));
    const rejectedCredentialCounts: Partial<Record<LocusSessionRejectCode, number>> = {};
    for (const [code, count] of rejected) rejectedCredentialCounts[code] = count;
    return Object.freeze({
      activeSessionCount: records.length,
      attachedSessionCount: records.filter((record) => record.state === "attached").length,
      disconnectedSessionCount: records.filter((record) => record.state === "disconnected").length,
      expiredSessionCount: totalExpiry,
      revokedSessionCount: totalRevoked,
      reattachmentCount: totalReattachments,
      fencingCount: totalFencing,
      expiryCount: totalExpiry,
      rejectedCredentialCounts: Object.freeze(rejectedCredentialCounts),
      sessions: sessionDiagnostics,
    });
  }

  function dispose(): void {
    if (disposed) return;
    disposed = true;
    let failure: { cause: unknown } | undefined;
    for (const record of sessions.values()) {
      try { terminate(record, "revoked", "locus_disposed"); }
      catch (cause) { failure ??= { cause }; }
    }
    for (const record of detachedWork.values()) {
      if (record.actionWork !== undefined) record.actionWork.authority = undefined;
      record.actionWork = undefined;
    }
    detachedWork.clear();
    issuedIds?.clear();
    listeners.clear();
    if (failure !== undefined) throw failure.cause;
  }

  return Object.freeze({ create, reattach, detach, goodbye, revoke, is_active,
    revoke_initial, lease_initial, on_termination, credential_gone,
    issued: sessionId => sessions.get(sessionId)?.state === "issued",
    server_context: sessionId => sessions.get(sessionId)?.issuanceContext,
    server_owned: sessionId => sessions.get(sessionId)?.serverOwned === true,
    ordinary_scope: sessionId => sessions.get(sessionId)?.ordinary,
    ordinary_projection_authorization: sessionId => sessions.get(sessionId)?.ordinaryProjectionAuthorization,
    allows_requested_libraries: (sessionId, names) => {
      const ceiling = sessions.get(sessionId)?.libraryCeiling;
      return ceiling === undefined || names.every(name => ceiling.has(name));
    },
    key, binding, epoch, credential, projection, projection_sequence, requested_projection, hold_action, principal_matches, disconnected_with_principal,
    update_projection, retire_libraries, debug, onChange, dispose });
}
