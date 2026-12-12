import type { HsonDataValue } from "../data/hson-data.js";
import { encode_hson_data_internal } from "../data/hson-data-state.js";
import type {
  LocusActionDedupeDiagnostics,
  LocusActionDedupeOptions,
  LocusActionDelivery,
  LocusActionRequestErrorCode,
  LocusActionRequestId,
  LocusActionStatusState,
  LocusActionTerminalOutcome,
  LocusDisposer,
  LocusClientId,
} from "../../types/locus.types.js";

// `LocusClientId` is the retry-safe client identity, never an authority or map ID.
type ClientIdentity = LocusClientId;

const DEFAULT_MAX_TERMINAL_RECORDS = 1_024;
const DEFAULT_MAX_TERMINAL_BYTES = 4 * 1_024 * 1_024;
const DEFAULT_TERMINAL_RETENTION_MS = 5 * 60_000;
const DEFAULT_MAX_EXPIRED_TOMBSTONES = 1_024;
const textEncoder = new TextEncoder();
const storeUnavailable = Object.freeze({
  ok: false,
  code: "LOCUS_ACTION_DEDUPE_STORE_UNAVAILABLE",
  message: "Locus action dedupe store is unavailable.",
} as const);
const ownershipMismatch: Readonly<{
  ok: false;
  code: "LOCUS_SESSION_CREDENTIAL_UNKNOWN";
  message: string;
}> = Object.freeze({
  ok: false,
  code: "LOCUS_SESSION_CREDENTIAL_UNKNOWN",
  message: "Locus session access is unavailable.",
});

type PendingRecord = {
  readonly state: "pending";
  readonly key: string;
  readonly ownerPrincipalId: string | undefined;
  readonly fingerprint: string;
  readonly promise: Promise<LocusActionTerminalOutcome | undefined>;
  readonly resolve: (outcome: LocusActionTerminalOutcome | undefined) => void;
  waiterCount: number;
};

type TerminalRecord = {
  readonly state: "succeeded" | "failed";
  readonly key: string;
  readonly ownerPrincipalId: string | undefined;
  readonly fingerprint: string;
  readonly outcome: LocusActionTerminalOutcome;
  readonly charge: number;
  readonly completedAt: number;
  readonly expiresAt: number;
  stopExpiry: LocusDisposer;
};

type ActionRecord = PendingRecord | TerminalRecord;

export type LocusActionExecuteRequest = Readonly<{
  clientId: ClientIdentity;
  receiptScope?: string | undefined;
  requestId: LocusActionRequestId;
  ownerPrincipalId: string | undefined;
  actionName: string;
  payload: HsonDataValue | undefined;
  retry: boolean;
  acquireExecutionActivity?: () => LocusDisposer;
  run: () => Promise<LocusActionTerminalOutcome>;
}>;

export type LocusActionExecuteResult =
  | Readonly<{
    ok: true;
    outcome: LocusActionTerminalOutcome;
    delivery: Exclude<LocusActionDelivery, "rejected">;
  }>
  | Readonly<{
    ok: false;
    code: LocusActionRequestErrorCode | "LOCUS_SESSION_CREDENTIAL_UNKNOWN";
    message: string;
  }>;

export type LocusActionStatusResult =
  | Readonly<{
    ok: true;
    state: LocusActionStatusState;
    outcome?: LocusActionTerminalOutcome;
  }>
  | Readonly<{
    ok: false;
    code: "LOCUS_SESSION_CREDENTIAL_UNKNOWN";
    message: string;
  }>;

export type LocusActionDedupeStore = Readonly<{
  execute: (request: LocusActionExecuteRequest) => Promise<LocusActionExecuteResult>;
  status: (clientId: ClientIdentity, requestId: LocusActionRequestId, ownerPrincipalId: string | undefined, receiptScope?: string) => LocusActionStatusResult;
  debug: () => LocusActionDedupeDiagnostics;
  dispose: LocusDisposer;
}>;

function bound(value: number | undefined, fallback: number, name: string): number {
  if (value === undefined) return fallback;
  if (Number.isFinite(value) && value >= 0) return Math.trunc(value);
  throw new Error(`Locus action dedupe ${name} must be a non-negative finite number.`);
}

function default_schedule(delayMs: number, callback: () => void): LocusDisposer {
  const timer = setTimeout(callback, Math.min(delayMs, 2_147_483_647));
  const scheduled = timer as unknown as {
    unref?: () => void;
  };

  scheduled.unref?.();

  return () => clearTimeout(timer);
}

function clone_outcome(outcome: LocusActionTerminalOutcome): LocusActionTerminalOutcome {
  if (outcome.state === "succeeded") {
    return Object.freeze({
      state: "succeeded",
      seq: outcome.seq,
      completionRev: outcome.completionRev,
      ...(outcome.result !== undefined ? { result: outcome.result } : {}),
    });
  }
  return Object.freeze({
    state: "failed",
    seq: outcome.seq,
    completionRev: outcome.completionRev,
    error: Object.freeze({
      message: outcome.error.message,
      ...(outcome.error.code ? { code: outcome.error.code } : {}),
      ...(outcome.error.path ? { path: Object.freeze([...outcome.error.path]) } : {}),
    }),
  });
}

function fingerprint(actionName: string, payload: HsonDataValue | undefined): string {
  return `${JSON.stringify(actionName)}|${payload === undefined ? "absent" : `present:${encode_hson_data_internal(payload)}`}`;
}

function client_request_key(clientId: ClientIdentity, requestId: LocusActionRequestId, receiptScope?: string): string {
  const scope = receiptScope === undefined ? "" : `@${receiptScope.length}:${receiptScope}`;
  return `${scope}${clientId.length}:${clientId}${requestId}`;
}

function valid_identity(value: string): boolean {
  return value.length > 0 && value.length <= 256;
}

function framed_bytes(value: string): number {
  const length = textEncoder.encode(value).byteLength;
  return String(length).length + 1 + length; // ASCII byte length, a colon, then UTF-8 contents.
}

function receipt_charge(request: PendingRecord, outcome: LocusActionTerminalOutcome): number {
  const accountableOutcome = outcome.state === "succeeded" && outcome.result !== undefined
    ? {
        state: outcome.state,
        seq: outcome.seq,
        completionRev: outcome.completionRev,
        resultData: encode_hson_data_internal(outcome.result),
      }
    : outcome;
  return framed_bytes(JSON.stringify(request.key))
    + framed_bytes(JSON.stringify(request.ownerPrincipalId ?? null))
    + framed_bytes(request.fingerprint)
    + framed_bytes(JSON.stringify(accountableOutcome));
}

export function qualify_locus_action_dedupe_options(options: LocusActionDedupeOptions = {}) {
  const maxTerminalRecords = bound(options.maxTerminalRecords, DEFAULT_MAX_TERMINAL_RECORDS, "maxTerminalRecords");
  const maxTerminalBytes = bound(options.maxTerminalBytes, DEFAULT_MAX_TERMINAL_BYTES, "maxTerminalBytes");
  const terminalRetentionMs = bound(options.terminalRetentionMs, DEFAULT_TERMINAL_RETENTION_MS, "terminalRetentionMs");
  const maxExpiredTombstones = bound(options.maxExpiredTombstones, DEFAULT_MAX_EXPIRED_TOMBSTONES, "maxExpiredTombstones");
  const configuredClock = options.now;
  const now = configuredClock ?? Date.now;
  // Report wall-clock completion times and enforce age with elapsed time.
  const retentionClock = configuredClock ?? (() => performance.now());
  const schedule = options.schedule ?? default_schedule;
  return { maxTerminalRecords, maxTerminalBytes, terminalRetentionMs, maxExpiredTombstones, now, retentionClock, configuredClock, schedule };
}

export const EMPTY_LOCUS_ACTION_DEDUPE_DIAGNOSTICS: LocusActionDedupeDiagnostics = Object.freeze({
  pendingRequestCount: 0, pendingWaiterCount: 0, retainedTerminalCount: 0, retainedTerminalBytes: 0,
  expiredTombstoneCount: 0, joinedPendingDuplicateCount: 0, cachedOutcomeResponseCount: 0,
  requestIdConflictCount: 0, expiredRecordCount: 0, unknownStatusQueryCount: 0,
  executionsStarted: 0, executionsSucceeded: 0, executionsFailed: 0, outcomeNormalizationFailureCount: 0,
  disposed: false,
});

export function make_locus_action_dedupe_store(
  headRev: () => number,
  currentSeq: () => number,
  { maxTerminalRecords, maxTerminalBytes, terminalRetentionMs, maxExpiredTombstones, now, retentionClock, configuredClock, schedule }:
    ReturnType<typeof qualify_locus_action_dedupe_options>,
): LocusActionDedupeStore {
  const records = new Map<string, ActionRecord>();
  const terminalOrder: string[] = [];
  const tombstones = new Map<string, string | undefined>();
  const tombstoneOrder: string[] = [];
  let terminalBytes = 0;
  let disposed = false;
  let joinedPendingDuplicateCount = 0;
  let cachedOutcomeResponseCount = 0;
  let requestIdConflictCount = 0;
  let expiredRecordCount = 0;
  let unknownStatusQueryCount = 0;
  let executionsStarted = 0;
  let executionsSucceeded = 0;
  let executionsFailed = 0;
  let outcomeNormalizationFailureCount = 0;

  function add_tombstone(key: string, ownerPrincipalId: string | undefined): void {
    if (maxExpiredTombstones === 0 || tombstones.has(key)) return;
    tombstones.set(key, ownerPrincipalId);
    tombstoneOrder.push(key);
    while (tombstoneOrder.length > maxExpiredTombstones) {
      const removed = tombstoneOrder.shift();
      if (removed) tombstones.delete(removed);
    }
  }

  function unlink_terminal(record: TerminalRecord): LocusDisposer | undefined {
    if (records.get(record.key) !== record) return;
    records.delete(record.key);
    terminalBytes -= record.charge;
    const index = terminalOrder.indexOf(record.key);
    if (index >= 0) terminalOrder.splice(index, 1);
    record_expiration(record);
    return record.stopExpiry;
  }

  function remove_terminal(record: TerminalRecord): void {
    const stop = unlink_terminal(record);
    if (stop !== undefined) cancel_expiry(stop);
  }

  function cancel_expiry(stop: LocusDisposer): void {
    try { stop(); } catch { /* Timer cleanup cannot undo receipt removal. */ }
  }

  function record_expiration(record: ActionRecord): void {
    add_tombstone(record.key, record.ownerPrincipalId);
    expiredRecordCount += 1;
  }

  function read_time(clock: () => number): number | undefined {
    try {
      const at = clock();
      return Number.isFinite(at) ? at : undefined;
    } catch { return undefined; }
  }

  function expire_if_due(record: TerminalRecord, at: number | undefined): boolean {
    if (at !== undefined && at < record.expiresAt) return false;
    remove_terminal(record);
    return true;
  }

  function lookup(key: string): ActionRecord | undefined {
    const record = records.get(key);
    if (record === undefined || record.state === "pending") return record;
    expire_if_due(record, read_time(retentionClock));
    return records.get(key);
  }

  function expire_due(at: number | undefined): void {
    for (const key of [...terminalOrder]) {
      const record = records.get(key);
      if (record !== undefined && record.state !== "pending") expire_if_due(record, at);
    }
  }

  function arm_expiry(record: TerminalRecord, owner: ActionRecord): LocusDisposer | undefined {
    const at = read_time(retentionClock);
    if (at === undefined || at >= record.expiresAt || records.get(record.key) !== owner) return;
    const delay = record.expiresAt - at;
    if (!Number.isFinite(delay)) return;
    let registering = true;
    let calledDuringRegistration = false;
    try {
      const stop = schedule(delay, () => {
        if (registering) {
          calledDuringRegistration = true;
          return;
        }
        if (records.get(record.key) === record) schedule_expiry(record);
      });
      if (calledDuringRegistration || records.get(record.key) !== owner) {
        cancel_expiry(stop);
        return;
      }
      return stop;
    } catch { return undefined; }
    finally { registering = false; }
  }

  function schedule_expiry(record: TerminalRecord): void {
    const stop = arm_expiry(record, record);
    if (stop === undefined) remove_terminal(record);
    else record.stopExpiry = stop;
  }

  function trim_terminals(): void {
    const cancellations: LocusDisposer[] = [];
    while (terminalOrder.length > maxTerminalRecords || terminalBytes > maxTerminalBytes) {
      const key = terminalOrder[0];
      const record = key ? records.get(key) : undefined;
      if (!record || record.state === "pending") {
        terminalOrder.shift();
        continue;
      }
      const stop = unlink_terminal(record);
      if (stop !== undefined) cancellations.push(stop);
    }
    // A disposer can reenter the store. Complete the eviction before invoking it.
    for (const stop of cancellations) cancel_expiry(stop);
  }

  function infrastructure_outcome(): LocusActionTerminalOutcome {
    return Object.freeze({
      state: "failed",
      seq: currentSeq(),
      completionRev: headRev(),
      error: Object.freeze({
        code: "LOCUS_ACTION_OUTCOME_NORMALIZATION_FAILED",
        message: "Locus could not normalize the terminal action outcome.",
      }),
    });
  }

  function settle(pending: PendingRecord, candidate: LocusActionTerminalOutcome): void {
    if (records.get(pending.key) !== pending) return;
    let outcome: LocusActionTerminalOutcome;
    try { outcome = clone_outcome(candidate); }
    catch { outcome = infrastructure_outcome(); }
    if (outcome.state === "failed" && outcome.error.code === "LOCUS_ACTION_OUTCOME_NORMALIZATION_FAILED") {
      outcomeNormalizationFailureCount += 1;
    }
    if (outcome.state === "succeeded") executionsSucceeded += 1;
    else executionsFailed += 1;
    pending.resolve(outcome);
    retain_outcome(pending, outcome);
  }

  function retain_outcome(pending: PendingRecord, outcome: LocusActionTerminalOutcome): void {
    const expirePending = () => {
      if (records.get(pending.key) !== pending) return;
      records.delete(pending.key);
      record_expiration(pending);
    };
    let charge: number;
    try { charge = receipt_charge(pending, outcome); }
    catch { expirePending(); return; }
    if (maxTerminalRecords === 0 || charge > maxTerminalBytes || terminalRetentionMs === 0) {
      expirePending();
      return;
    }

    const completedAt = read_time(now);
    const retentionStartedAt = configuredClock === undefined ? read_time(retentionClock) : completedAt;
    if (completedAt === undefined || retentionStartedAt === undefined) {
      expirePending();
      return;
    }
    const expiresAt = retentionStartedAt + terminalRetentionMs;
    if (!Number.isFinite(expiresAt)) { expirePending(); return; }
    expire_due(retentionStartedAt);
    if (records.get(pending.key) !== pending) return;
    const terminal: TerminalRecord = {
      state: outcome.state,
      key: pending.key,
      ownerPrincipalId: pending.ownerPrincipalId,
      fingerprint: pending.fingerprint,
      outcome,
      charge,
      completedAt,
      expiresAt,
      stopExpiry: () => {},
    };
    const stop = arm_expiry(terminal, pending);
    if (stop === undefined) { expirePending(); return; }
    terminal.stopExpiry = stop;
    records.set(pending.key, terminal);
    terminalOrder.push(pending.key);
    terminalBytes += terminal.charge;
    trim_terminals();
  }

  async function execute(request: LocusActionExecuteRequest): Promise<LocusActionExecuteResult> {
    if (disposed) return storeUnavailable;
    if (!valid_identity(request.clientId) || !valid_identity(request.requestId)) {
      return { ok: false, code: "LOCUS_ACTION_REQUEST_ID_MALFORMED", message: "Locus action request identity is malformed." };
    }
    const key = client_request_key(request.clientId, request.requestId, request.receiptScope);
    const existing = lookup(key);
    if (disposed) return storeUnavailable;
    if (existing) {
      // Ownership precedes fingerprint and state so mismatched attempts cannot
      // distinguish conflict, pending, or terminal lineage details.
      if (existing.ownerPrincipalId !== request.ownerPrincipalId) {
        return ownershipMismatch;
      }
      if (existing.fingerprint !== fingerprint(request.actionName, request.payload)) {
        requestIdConflictCount += 1;
        return { ok: false, code: "LOCUS_ACTION_REQUEST_ID_CONFLICT", message: "Locus action request ID was reused with different content." };
      }
      if (existing.state === "pending") {
        joinedPendingDuplicateCount += 1;
        existing.waiterCount += 1;
        const outcome = await existing.promise;
        if (!outcome) return { ok: false, code: "LOCUS_ACTION_DEDUPE_STORE_UNAVAILABLE", message: "Locus action dedupe store was disposed while the request was pending." };
        return {
          ok: true,
          outcome,
          delivery: "joined",
        };
      }
      cachedOutcomeResponseCount += 1;
      return {
        ok: true,
        outcome: existing.outcome,
        delivery: "cached",
      };
    }
    if (tombstones.has(key)) {
      if (tombstones.get(key) !== request.ownerPrincipalId) {
        return ownershipMismatch;
      }
      return { ok: false, code: "LOCUS_ACTION_REQUEST_EXPIRED", message: "Locus action request outcome has expired." };
    }
    if (request.retry) {
      return { ok: false, code: "LOCUS_ACTION_REQUEST_UNKNOWN", message: "Locus cannot prove a prior execution for this retry request." };
    }

    let resolveOutcome: (outcome: LocusActionTerminalOutcome | undefined) => void = () => {};
    const promise = new Promise<LocusActionTerminalOutcome | undefined>((resolve) => { resolveOutcome = resolve; });
    const pending: PendingRecord = {
      state: "pending",
      key,
      ownerPrincipalId: request.ownerPrincipalId,
      fingerprint: fingerprint(request.actionName, request.payload),
      promise,
      resolve: resolveOutcome,
      waiterCount: 1,
    };
    records.set(key, pending);
    executionsStarted += 1;
    const releaseExecutionActivity = request.acquireExecutionActivity?.();
    void (async () => {
      try {
        let outcome: LocusActionTerminalOutcome;
        try { outcome = await request.run(); }
        catch { outcome = infrastructure_outcome(); }
        settle(pending, outcome);
      } finally {
        releaseExecutionActivity?.();
      }
    })();
    const outcome = await promise;
    if (!outcome) return { ok: false, code: "LOCUS_ACTION_DEDUPE_STORE_UNAVAILABLE", message: "Locus action dedupe store was disposed while the request was pending." };
    return {
      ok: true,
      outcome,
      delivery: "executed",
    };
  }

  function status(clientId: ClientIdentity, requestId: LocusActionRequestId, ownerPrincipalId: string | undefined, receiptScope?: string): LocusActionStatusResult {
    if (!valid_identity(clientId) || !valid_identity(requestId)) return Object.freeze({ ok: true, state: "unknown" });
    const key = client_request_key(clientId, requestId, receiptScope);
    const record = lookup(key);
    if (record && record.ownerPrincipalId !== ownerPrincipalId) {
      return ownershipMismatch;
    }
    if (record?.state === "pending") return Object.freeze({ ok: true, state: "pending" });
    if (record) return Object.freeze({ ok: true, state: record.state, outcome: record.outcome });
    if (tombstones.has(key)) {
      if (tombstones.get(key) !== ownerPrincipalId) {
        return ownershipMismatch;
      }
      return Object.freeze({ ok: true, state: "expired" });
    }
    unknownStatusQueryCount += 1;
    return Object.freeze({ ok: true, state: "unknown" });
  }

  function debug(): LocusActionDedupeDiagnostics {
    expire_due(read_time(retentionClock));
    const pending = [...records.values()].filter((record): record is PendingRecord => record.state === "pending");
    const terminals = terminalOrder.map((key) => records.get(key)).filter((record): record is TerminalRecord => record !== undefined && record.state !== "pending");
    const oldest = terminals[0];
    return Object.freeze({
      pendingRequestCount: pending.length,
      pendingWaiterCount: pending.reduce((total, record) => total + record.waiterCount, 0),
      retainedTerminalCount: terminals.length,
      retainedTerminalBytes: terminalBytes,
      expiredTombstoneCount: tombstones.size,
      joinedPendingDuplicateCount,
      cachedOutcomeResponseCount,
      requestIdConflictCount,
      expiredRecordCount,
      unknownStatusQueryCount,
      executionsStarted,
      executionsSucceeded,
      executionsFailed,
      outcomeNormalizationFailureCount,
      ...(oldest ? { oldestRetainedTerminalCompletedAt: oldest.completedAt, oldestRetainedTerminalCompletionRev: oldest.outcome.completionRev } : {}),
      disposed,
    });
  }

  function dispose(): void {
    if (disposed) return;
    disposed = true;
    const active = [...records.values()];
    records.clear();
    terminalOrder.length = 0;
    terminalBytes = 0;
    tombstones.clear();
    tombstoneOrder.length = 0;
    for (const record of active) {
      if (record.state === "pending") record.resolve(undefined);
      else cancel_expiry(record.stopExpiry);
    }
  }

  return Object.freeze({ execute, status, debug, dispose });
}
