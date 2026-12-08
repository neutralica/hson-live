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
import type { LocusEffectiveProjection } from "./locus.projection.js";
import type { OrdinaryDocumentScope } from "../../internal/ordinary-hosted-locus.js";

const DEFAULT_GRACE_MS = 30_000;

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
  readonly credential?: LocusSessionCredential;
  readonly resumable: boolean;
  readonly principalId?: string;
  /** Preserve the credential fence after expiry without retaining its mount. */
  readonly deliveryScope?: WeakRef<object>;
  ordinary?: OrdinaryDocumentScope;
  effectiveProjection?: LocusEffectiveProjection;
  projectionSequence: number;
  requestedProjection?: LocusRequestedProjection;
  readonly disposeResources: LocusDisposer;
  readonly subscriptionCount: () => number;
  state: LocusSessionState;
  epoch: LocusConnectionEpoch;
  attachment?: SessionAttachment;
  stopExpiry?: LocusDisposer;
  disconnectedAt?: number;
  expiresAt?: number;
  reattachmentCount: number;
  fencingCount: number;
  expiryCount: number;
  resourcesDisposed: boolean;
  actionWork?: { count: number; authority: LocusActionSessionAuthority };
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
    attachment: SessionAttachment,
    disposeResources: LocusDisposer,
    subscriptionCount: () => number,
    context?: LocusConnectionContext,
    effectiveProjection?: LocusEffectiveProjection,
    requestedProjection?: LocusRequestedProjection,
    ordinary?: OrdinaryDocumentScope,
  ) => LocusResult<SessionSuccess>;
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
  requested_projection: (sessionId: LocusSessionId) => LocusRequestedProjection | undefined;
  ordinary_scope: (sessionId: LocusSessionId) => OrdinaryDocumentScope | undefined;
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

function random_credential(): LocusSessionCredential {
  const bytes = new Uint8Array(32);
  globalThis.crypto.getRandomValues(bytes);
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function random_session_binding(): string {
  const bytes = new Uint8Array(16);
  globalThis.crypto.getRandomValues(bytes);
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function valid_credential(value: unknown): value is LocusSessionCredential {
  return typeof value === "string" && value.length >= 16 && value.length <= 512;
}

export function make_locus_session_manager(options: LocusSessionOptions = {}): LocusSessionManager {
  const graceMs = options.graceMs ?? DEFAULT_GRACE_MS;
  if (!Number.isFinite(graceMs) || graceMs < 0) throw new Error("Locus session graceMs must be non-negative and finite.");
  const now = options.now ?? Date.now;
  const schedule = options.schedule ?? default_schedule;
  const makeCredential = options.credential ?? random_credential;
  const sessions = new Map<LocusSessionId, SessionRecord>();
  const credentials = new Map<LocusSessionCredential, SessionRecord>();
  const listeners = new Set<(event: LocusSessionLifecycleEvent) => void>();
  const rejected = new Map<LocusSessionRejectCode, number>();
  let totalReattachments = 0;
  let totalFencing = 0;
  let totalExpiry = 0;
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

  function dispose_resources(record: SessionRecord): void {
    if (record.resourcesDisposed) return;
    record.resourcesDisposed = true;
    record.effectiveProjection = undefined;
    record.requestedProjection = undefined;
    record.ordinary = undefined;
    record.disposeResources();
  }

  function expire(record: SessionRecord): void {
    if (record.state !== "disconnected") return;
    record.state = "expired";
    const stopExpiry = record.stopExpiry;
    record.stopExpiry = undefined;
    stopExpiry?.();
    record.expiresAt = undefined;
    record.expiryCount += 1;
    totalExpiry += 1;
    dispose_resources(record);
    emit(Object.freeze({ kind: "expired", session: diagnostic(record) }));
  }

  function schedule_expiry(record: SessionRecord): void {
    record.stopExpiry?.();
    const disconnectedAt = now();
    record.disconnectedAt = disconnectedAt;
    record.expiresAt = disconnectedAt + graceMs;
    record.stopExpiry = schedule(graceMs, () => expire(record));
  }

  function create(
    sessionId: LocusSessionId,
    resumable: boolean,
    attachment: SessionAttachment,
    disposeResources: LocusDisposer,
    subscriptionCount: () => number,
    context?: LocusConnectionContext,
    effectiveProjection?: LocusEffectiveProjection,
    requestedProjection?: LocusRequestedProjection,
    ordinary?: OrdinaryDocumentScope,
  ): LocusResult<SessionSuccess> {
    if (disposed) return fail("LOCUS_SESSION_ALREADY_GONE", "Locus session manager is disposed.");
    if (sessions.has(sessionId)) return fail("LOCUS_SESSION_CREDENTIAL_UNKNOWN", `Locus session ID is already in use: ${sessionId}`);
    let credential: LocusSessionCredential | undefined;
    if (resumable) {
      credential = makeCredential();
      if (!valid_credential(credential)) throw new Error("Locus generated session credential is malformed.");
      if (credentials.has(credential)) throw new Error("Locus generated a duplicate session credential.");
    }
    if (disposed) return fail("LOCUS_SESSION_ALREADY_GONE", "Locus session manager is disposed.");
    const record: SessionRecord = {
      key: Object.freeze({}),
      binding: random_session_binding(),
      sessionId,
      ...(credential ? { credential } : {}),
      resumable,
      ...(context?.principalId === undefined ? {} : { principalId: context.principalId }),
      ...(ordinary === undefined ? {} : { ordinary, deliveryScope: new WeakRef(ordinary.deliveryScope) }),
      ...(effectiveProjection === undefined ? {} : { effectiveProjection }),
      projectionSequence: 0,
      requestedProjection,
      disposeResources,
      subscriptionCount,
      state: "attached",
      epoch: 1,
      attachment,
      reattachmentCount: 0,
      fencingCount: 0,
      expiryCount: 0,
      resourcesDisposed: false,
    };
    sessions.set(sessionId, record);
    if (credential) credentials.set(credential, record);
    emit(Object.freeze({ kind: "attached", session: diagnostic(record), attachment: "created" }));
    if (disposed || projection(sessionId) !== effectiveProjection || record.state !== "attached") {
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
    if (disposed) return reject("LOCUS_SESSION_ALREADY_GONE", "Locus session manager is disposed.");
    if (credential === undefined || credential === null || credential === "") {
      return reject("LOCUS_SESSION_CREDENTIAL_MISSING", "Locus session credential is missing.");
    }
    if (!valid_credential(credential)) {
      return reject("LOCUS_SESSION_CREDENTIAL_MALFORMED", "Locus session credential is malformed.");
    }
    const record = credentials.get(credential);
    if (!record || (record.deliveryScope === undefined ? deliveryScope !== undefined
      : deliveryScope === undefined || record.deliveryScope.deref() !== deliveryScope)) {
      return reject("LOCUS_SESSION_CREDENTIAL_UNKNOWN", "Locus session credential is unknown.");
    }
    if (record.state === "expired") return reject("LOCUS_SESSION_CREDENTIAL_EXPIRED", "Locus session credential has expired.");
    if (record.state === "revoked") return reject("LOCUS_SESSION_CREDENTIAL_REVOKED", "Locus session credential has been revoked.");
    if (record.principalId !== context?.principalId) {
      return reject("LOCUS_SESSION_CREDENTIAL_UNKNOWN", "Locus session credential is unknown.");
    }

    const previous = record.attachment;
    const previousEpoch = record.epoch;
    if (previous) {
      previous.fence(record.sessionId, previousEpoch);
      record.fencingCount += 1;
      totalFencing += 1;
      emit(Object.freeze({ kind: "fenced", sessionId: record.sessionId, epoch: previousEpoch }));
    }
    // Fencing and lifecycle observers may synchronously terminate or replace
    // this attachment. Their transition wins over the suspended reattachment.
    const stillCurrent = () => !disposed && sessions.get(record.sessionId) === record
      && credentials.get(credential) === record
      && (record.state === "attached" || record.state === "disconnected")
      && record.epoch === previousEpoch && record.attachment === previous;
    const destinationCurrent = () => attachment.current?.() !== false;
    const checked = () => {
      if (!stillCurrent()) return false;
      if (!destinationCurrent()) {
        if (stillCurrent()) {
          if (record.state === "attached") detach(record.sessionId, previousEpoch);
          else if (record.stopExpiry === undefined) schedule_expiry(record);
        }
        return false;
      }
      return stillCurrent();
    };
    if (!checked()) return reject("LOCUS_SESSION_ALREADY_GONE", "Locus session changed during reattachment.");
    const stopExpiry = record.stopExpiry;
    record.stopExpiry = undefined;
    stopExpiry?.();
    if (!checked()) return reject("LOCUS_SESSION_ALREADY_GONE", "Locus session changed during reattachment.");
    record.disconnectedAt = undefined;
    record.expiresAt = undefined;
    record.epoch += 1;
    record.attachment = attachment;
    record.state = "attached";
    record.reattachmentCount += 1;
    totalReattachments += 1;
    const committedCurrent = () => destinationCurrent() && !disposed
      && sessions.get(record.sessionId) === record && credentials.get(credential) === record
      && record.state === "attached" && record.epoch === previousEpoch + 1
      && record.attachment === attachment;
    try { attachment.committed?.(record.sessionId, record.epoch); }
    catch {
      detach(record.sessionId, previousEpoch + 1);
      return reject("LOCUS_SESSION_ALREADY_GONE", "Locus session changed during reattachment.");
    }
    if (!committedCurrent()) {
      detach(record.sessionId, previousEpoch + 1);
      return reject("LOCUS_SESSION_ALREADY_GONE", "Locus session changed during reattachment.");
    }
    if (record.actionWork !== undefined) {
      record.actionWork.authority = Object.freeze({ epoch: record.epoch, connection: context });
    }
    emit(Object.freeze({ kind: "attached", session: diagnostic(record), attachment: "reattached" }));
    if (!committedCurrent()) {
      detach(record.sessionId, previousEpoch + 1);
      return reject("LOCUS_SESSION_ALREADY_GONE", "Locus session changed during reattachment.");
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
    if (record.resumable) schedule_expiry(record);
    else record.disconnectedAt = now();
    emit(Object.freeze({ kind: "detached", session: diagnostic(record) }));
    if (!record.resumable) expire(record);
    return true;
  }

  function goodbye(sessionId: LocusSessionId, epoch: LocusConnectionEpoch): LocusResult<void> {
    const record = sessions.get(sessionId);
    if (!record || record.state === "expired" || record.state === "revoked") {
      return reject("LOCUS_SESSION_ALREADY_GONE", "Locus session is already gone.");
    }
    if (record.state !== "attached" || record.epoch !== epoch) {
      return reject("LOCUS_SESSION_ATTACHMENT_FENCED", "Locus session attachment is no longer authoritative.");
    }
    record.state = "revoked";
    record.attachment = undefined;
    const stopExpiry = record.stopExpiry;
    record.stopExpiry = undefined;
    stopExpiry?.();
    record.disconnectedAt = undefined;
    record.expiresAt = undefined;
    dispose_resources(record);
    emit(Object.freeze({ kind: "revoked", session: diagnostic(record), reason: "goodbye" }));
    return ok(undefined);
  }

  function revoke(sessionId: LocusSessionId, expectedKey?: object): boolean {
    const record = sessions.get(sessionId);
    if (disposed || record === undefined || record.state === "revoked"
      || (expectedKey !== undefined && record.key !== expectedKey)) return false;
    if (record.state === "expired" && (expectedKey !== record.key || !detached_with_action_work(record))) return false;
    const previous = record.attachment;
    const stopExpiry = record.stopExpiry;
    record.stopExpiry = undefined;
    record.attachment = undefined;
    record.state = "revoked";
    record.disconnectedAt = undefined;
    record.expiresAt = undefined;
    // Teardown callbacks may fail after the terminal transition. Complete every
    // release and notify the authority before propagating the first failure.
    const failures: unknown[] = [];
    function release(disposer: LocusDisposer): void {
      try { disposer(); } catch (cause) { failures.push(cause); }
    }
    if (stopExpiry) release(stopExpiry);
    if (previous) {
      release(() => previous.fence(record.sessionId, record.epoch, true));
      record.fencingCount += 1;
      totalFencing += 1;
      emit(Object.freeze({ kind: "fenced", sessionId: record.sessionId, epoch: record.epoch }));
    }
    release(() => dispose_resources(record));
    emit(Object.freeze({ kind: "revoked", session: diagnostic(record), reason: "policy_revoked" }));
    if (failures.length) throw failures[0];
    return true;
  }

  function is_active(sessionId: LocusSessionId, epoch: LocusConnectionEpoch): boolean {
    const record = sessions.get(sessionId);
    return !disposed && record?.state === "attached" && record.epoch === epoch && record.attachment !== undefined;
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
    return !disposed && (record?.state === "attached" || record?.state === "disconnected") ? record.effectiveProjection : undefined;
  }

  function projection_sequence(sessionId: LocusSessionId): number | undefined {
    const record = sessions.get(sessionId);
    return !disposed && (record?.state === "attached" || record?.state === "disconnected") ? record.projectionSequence : undefined;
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
        if (record.actionWork === work && work.count === 0) record.actionWork = undefined;
      },
    });
  }

  function principal_matches(sessionId: LocusSessionId, context?: LocusConnectionContext): boolean {
    const record = sessions.get(sessionId);
    return !disposed && (record?.state === "attached" || record?.state === "disconnected")
      && record.principalId === context?.principalId;
  }

  function update_projection(sessionId: LocusSessionId, expected: LocusEffectiveProjection, next: LocusEffectiveProjection,
    requested?: LocusRequestedProjection): number {
    const record = sessions.get(sessionId);
    if (disposed || record === undefined || (record.state !== "attached" && record.state !== "disconnected")
      || (record.state === "attached" && record.attachment === undefined)
      || record.effectiveProjection !== expected) {
      throw new Error("Locus session projection update is stale or unavailable.");
    }
    record.requestedProjection = requested;
    if (next.compositionDigest !== expected.compositionDigest) {
      record.effectiveProjection = next;
      record.projectionSequence += 1;
    }
    return record.projectionSequence;
  }

  function diagnostic(record: SessionRecord): LocusSessionDiagnostic {
    return Object.freeze({
      sessionId: record.sessionId,
      state: record.state,
      resumable: record.resumable,
      activeConnectionEpoch: record.epoch,
      transportAttached: record.attachment !== undefined,
      subscriptionCount: record.resourcesDisposed ? 0 : record.subscriptionCount(),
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
      activeSessionCount: records.filter((record) => record.state === "attached" || record.state === "disconnected").length,
      attachedSessionCount: records.filter((record) => record.state === "attached").length,
      disconnectedSessionCount: records.filter((record) => record.state === "disconnected").length,
      expiredSessionCount: records.filter((record) => record.state === "expired").length,
      revokedSessionCount: records.filter((record) => record.state === "revoked").length,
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
    for (const record of sessions.values()) {
      record.stopExpiry?.();
      record.stopExpiry = undefined;
      record.attachment = undefined;
      record.actionWork = undefined;
      const revoke = record.state !== "expired" && record.state !== "revoked";
      if (revoke) record.state = "revoked";
      record.disconnectedAt = undefined;
      record.expiresAt = undefined;
      dispose_resources(record);
      if (revoke) emit(Object.freeze({ kind: "revoked", session: diagnostic(record), reason: "locus_disposed" }));
    }
    credentials.clear();
    listeners.clear();
  }

  return Object.freeze({ create, reattach, detach, goodbye, revoke, is_active,
    ordinary_scope: sessionId => sessions.get(sessionId)?.ordinary,
    key, binding, epoch, credential, projection, projection_sequence, requested_projection, hold_action, principal_matches, disconnected_with_principal,
    update_projection, debug, onChange, dispose });
}
