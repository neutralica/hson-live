import type {
  Locus,
  LocusActivity,
  LocusActivityKind,
  LocusActivitySnapshot,
} from "../../../types/locus.core.types.js";
import type {
  LiveHostLocusAcquisition,
  LiveHostLocusEvictionResult,
  LiveHostLocusRegistry,
  LiveHostLocusRegistryOptions,
  LiveHostLocusRegistryResult,
} from "../../../types/livehost.types.js";
import type { LocusDisposer } from "../../../types/locus.shared.types.js";

// Application-owned coalescing, residency, release, and eviction key.
type AcquisitionResidencyKey = string;
type RegistryBlocker = LocusActivityKind | "acquisition" | "loading" | "disposing";
type RegistryEvent = Readonly<{
  type:
    | "creation-started"
    | "creation-completed"
    | "creation-failed"
    | "became-active"
    | "became-idle"
    | "eviction-requested"
    | "eviction-blocked"
    | "eviction-completed"
    | "eviction-failed"
    | "capacity-rejected"
    | "disposal-started"
    | "disposal-completed"
    | "disposal-failed";
  key?: string;
  code?: string;
  blockers?: readonly RegistryBlocker[];
}>;
type RegistryRuntime<TLocus> = Readonly<{
  now?: () => number;
  schedule?: (delayMs: number, callback: () => void) => LocusDisposer;
  event?: (event: RegistryEvent) => void;
  claimAuthority?: (locus: TLocus) => void;
  retireOnRelease?: boolean;
}>;
type ManagedLocus = Readonly<{ activity: LocusActivity; dispose(): void }>;
type RegistryDiagnostics = Readonly<{
  state: "accepting" | "disposing" | "disposed";
  entryCount: number;
  loadingCount: number;
  activeCount: number;
  idleCount: number;
  disposingCount: number;
  acquisitionCount: number;
}>;
type InternalRegistry<TLocus extends ManagedLocus> = LiveHostLocusRegistry<TLocus> & Readonly<{
  acquireForDelivery(key: string, signal: AbortSignal): Promise<LiveHostLocusRegistryResult<LiveHostLocusAcquisition<TLocus>>>;
  sweep(): Promise<number>;
  diagnostics(): RegistryDiagnostics;
}>;

type PendingEntry<TAuthority extends ManagedLocus> = {
  readonly state: "loading";
  readonly promise: Promise<ReadyEntry<TAuthority> | undefined>;
  readonly waiters: Set<(ready?: ReadyEntry<TAuthority>, failure?: { cause: unknown }) => void>;
};

type ReadyEntry<TAuthority extends ManagedLocus> = {
  state: "ready" | "disposing";
  readonly authority: TAuthority;
  acquisitions: number;
  generation: number;
  lastUsedAt: number;
  idleSince?: number;
  stopActivity: LocusDisposer;
  disposal?: Promise<LiveHostLocusEvictionResult>;
};

type Entry<TAuthority extends ManagedLocus> =
  | PendingEntry<TAuthority>
  | ReadyEntry<TAuthority>;

const currentAcquisitions = new WeakMap<object, () => boolean>();

/** Identity of the acquired entry, independent of whether the request still holds it. */
export function registry_acquisition_current(acquisition: LiveHostLocusAcquisition<Locus>): boolean {
  return currentAcquisitions.get(acquisition)?.() === true;
}

function ok<T>(value: T): LiveHostLocusRegistryResult<T> {
  return Object.freeze({ ok: true, value });
}

function fail<T>(code: string, message: string, cause?: unknown): LiveHostLocusRegistryResult<T> {
  return Object.freeze({
    ok: false,
    error: Object.freeze({ code, message, ...(cause === undefined ? {} : { cause }) }),
  });
}

function default_schedule(delayMs: number, callback: () => void): LocusDisposer {
  const timer = setTimeout(callback, delayMs);
  if (typeof timer === "object" && timer !== null && "unref" in timer) {
    const unref = Reflect.get(timer, "unref");
    if (typeof unref === "function") Reflect.apply(unref, timer, []);
  }
  return () => clearTimeout(timer);
}

function positive_integer(value: number, name: string): number {
  if (!Number.isSafeInteger(value) || value <= 0) {
    throw new Error(`LiveHost Locus registry ${name} must be a positive integer.`);
  }
  return value;
}

function nonnegative_finite(value: number, name: string): number {
  if (!Number.isFinite(value) || value < 0) {
    throw new Error(`LiveHost Locus registry ${name} must be finite and non-negative.`);
  }
  return value;
}

/** Application-owned, activity-aware registry for finite Locus lifetimes. */
export function create_livehost_locus_registry<
  TAuthority extends ManagedLocus = Locus,
>(
  options: LiveHostLocusRegistryOptions<TAuthority>,
): LiveHostLocusRegistry<TAuthority> {
  const { acquireForDelivery: _acquireForDelivery, ...registry } = create_livehost_locus_registry_internal(options);
  return Object.freeze(registry);
}

/** @internal Deterministic runtime seam; not part of the public LiveHost contract. */
export function create_livehost_locus_registry_internal<
  TAuthority extends ManagedLocus = Locus,
>(
  options: LiveHostLocusRegistryOptions<TAuthority>,
  runtime: RegistryRuntime<TAuthority> = {},
): InternalRegistry<TAuthority> {
  const maxAuthorities = positive_integer(options.maxLoci, "maxLoci");
  const idleMs = nonnegative_finite(options.idleMs, "idleMs");
  const retireOnRelease = runtime.retireOnRelease === true;
  if (retireOnRelease && idleMs !== 0) throw new Error("Immediate registry retirement requires zero idle time.");
  const automaticSweep = options.automaticSweep ?? true;
  if (typeof automaticSweep !== "boolean") {
    throw new Error("LiveHost Locus registry automaticSweep must be boolean.");
  }
  if (!automaticSweep && options.sweepIntervalMs !== undefined) {
    throw new Error("LiveHost Locus registry automaticSweep false cannot specify sweepIntervalMs.");
  }
  const sweepIntervalMs = automaticSweep
    ? positive_integer(
      options.sweepIntervalMs ?? Math.max(1, Math.min(30_000, idleMs || 1_000)),
      "sweepIntervalMs",
    )
    : undefined;
  const now = runtime.now ?? (() => performance.now());
  const schedule = runtime.schedule ?? default_schedule;
  const event = (value: RegistryEvent): void => {
    try {
      runtime.event?.(Object.freeze(value));
    } catch {
      // Lifecycle policy cannot be changed by an operational observer.
    }
  };
  const entries = new Map<AcquisitionResidencyKey, Entry<TAuthority>>();
  let state: "accepting" | "disposing" | "disposed" = "accepting";
  let stopSweep: LocusDisposer | undefined;
  let sweepRunning: Promise<number> | undefined;
  let disposal: Promise<void> | undefined;
  let admissionTail = Promise.resolve();
  let queuedAdmissions = 0;

  async function with_admission<T>(run: () => T | Promise<T>): Promise<T> {
    queuedAdmissions += 1;
    const previous = admissionTail;
    let release!: () => void;
    const current = new Promise<void>((resolve) => { release = resolve; });
    admissionTail = previous.then(() => current);
    await previous;
    try {
      return await run();
    } finally {
      queuedAdmissions = Math.max(0, queuedAdmissions - 1);
      release();
    }
  }

  function dispose_authority(authority: TAuthority): void | Promise<void> {
    return options.dispose === undefined ? authority.dispose() : options.dispose(authority);
  }

  async function dispose_ready(entry: ReadyEntry<TAuthority>, released?: () => void): Promise<void> {
    const failures: unknown[] = [];
    try { entry.stopActivity(); }
    catch (cause) { failures.push(cause); }
    try {
      await dispose_authority(entry.authority);
      released?.();
    } catch (cause) { failures.push(cause); }
    if (failures.length === 1) throw failures[0];
    if (failures.length > 1) throw new AggregateError(failures, "LiveHost Locus observation release and disposal failed.");
  }

  function schedule_sweep(): void {
    if (!automaticSweep || sweepIntervalMs === undefined || state !== "accepting" || stopSweep !== undefined) return;
    stopSweep = schedule(sweepIntervalMs, () => {
      stopSweep = undefined;
      void sweep().finally(schedule_sweep);
    });
  }

  function entry_snapshot(entry: ReadyEntry<TAuthority>): LocusActivitySnapshot {
    return entry.authority.activity.snapshot();
  }

  function blockers(entry: ReadyEntry<TAuthority>): readonly RegistryBlocker[] {
    const values: RegistryBlocker[] = [];
    if (entry.acquisitions > 0) values.push("acquisition");
    values.push(...entry_snapshot(entry).blockers);
    return Object.freeze(values);
  }

  function update_idle(
    key: AcquisitionResidencyKey,
    entry: ReadyEntry<TAuthority>,
  ): void {
    if (entry.state !== "ready") return;
    const active = entry.acquisitions > 0 || entry_snapshot(entry).state === "active";
    if (active) {
      if (entry.idleSince !== undefined) {
        entry.idleSince = undefined;
        entry.generation += 1;
        event({ type: "became-active", key });
      }
      return;
    }
    if (entry.idleSince === undefined) {
      entry.idleSince = now();
      const generation = ++entry.generation;
      event({ type: "became-idle", key });
      if (retireOnRelease) queueMicrotask(() => {
        if (state === "accepting" && entries.get(key) === entry && entry.generation === generation) {
          void evict_entry(key, { entry, generation });
        }
      });
    }
  }

  function reserve_loading(key: AcquisitionResidencyKey): PendingEntry<TAuthority> {
    function complete(ready?: ReadyEntry<TAuthority>, failure?: { cause: unknown }): void {
      for (const waiter of entry.waiters) waiter(ready, failure);
    }
    const loading = Promise.resolve().then(() => options.create(key)).then(async (authority) => {
      // Establish ownership before a failed or closed acquisition can dispose the result.
      runtime.claimAuthority?.(authority);
      if (state !== "accepting") {
        await dispose_authority(authority);
        return undefined;
      }
      const ready: ReadyEntry<TAuthority> = {
        state: "ready",
        authority,
        acquisitions: 1, // Reserve the entry through the synchronous loading-to-request handoff.
        generation: 0,
        lastUsedAt: 0,
        stopActivity: () => {},
      };
      try {
        ready.lastUsedAt = now();
        ready.stopActivity = authority.activity.onChange(() => {
          if (entries.get(key) === ready) update_idle(key, ready);
        });
        if (state === "accepting") entry_snapshot(ready);
      } catch (cause) {
        try { await dispose_ready(ready); }
        catch (cleanup) { throw new AggregateError([cause, cleanup], "LiveHost Locus observation and cleanup failed."); }
        throw cause;
      }
      if (state !== "accepting") {
        await dispose_ready(ready);
        return undefined;
      }
      entries.set(key, ready);
      complete(ready);
      ready.acquisitions -= 1;
      update_idle(key, ready);
      event({ type: "creation-completed", key });
      return ready;
    }).then((ready) => {
      if (entries.get(key) === entry) entries.delete(key);
      if (ready === undefined) complete();
      return ready;
    }, (cause) => {
      if (entries.get(key) === entry) entries.delete(key);
      complete(undefined, { cause });
      event({ type: "creation-failed", key, code: "LIVEHOST_LOCUS_CREATION_FAILED" });
      throw cause;
    });
    void loading.catch(() => {}); // Disposal also joins this controlled loading operation.
    const entry: PendingEntry<TAuthority> = { state: "loading", promise: loading, waiters: new Set() };
    entries.set(key, entry);
    event({ type: "creation-started", key });
    return entry;
  }

  function acquire_loading(key: AcquisitionResidencyKey, entry: PendingEntry<TAuthority>, signal?: AbortSignal):
    Promise<LiveHostLocusRegistryResult<LiveHostLocusAcquisition<TAuthority>>> {
    return new Promise((resolve, reject) => {
      const cancel = () => {
        entry.waiters.delete(complete);
        reject(signal?.reason);
      };
      const complete = (ready?: ReadyEntry<TAuthority>, failure?: { cause: unknown }) => {
        entry.waiters.delete(complete);
        signal?.removeEventListener("abort", cancel);
        if (failure !== undefined) {
          const { cause } = failure;
          resolve(fail("LIVEHOST_LOCUS_CREATION_FAILED",
            cause instanceof Error ? cause.message : "LiveHost Locus creation failed.", cause));
        } else {
          try {
            resolve(ready === undefined ? fail("LIVEHOST_LOCUS_REGISTRY_UNAVAILABLE", "LiveHost Locus is unavailable.")
              : acquire_ready(key, ready));
          }
          catch (cause) { reject(cause); }
        }
      };
      if (signal?.aborted) cancel();
      else {
        entry.waiters.add(complete);
        signal?.addEventListener("abort", cancel, { once: true });
      }
    });
  }

  function acquire_ready(
    key: AcquisitionResidencyKey,
    entry: ReadyEntry<TAuthority>,
  ): LiveHostLocusRegistryResult<LiveHostLocusAcquisition<TAuthority>> {
    if (state !== "accepting" || entries.get(key) !== entry || entry.state !== "ready") {
      return fail("LIVEHOST_LOCUS_REGISTRY_UNAVAILABLE", "LiveHost Locus registry is unavailable.");
    }
    entry.acquisitions += 1;
    entry.lastUsedAt = now();
    entry.generation += 1;
    update_idle(key, entry);
    if (state !== "accepting") {
      entry.acquisitions -= 1;
      return fail("LIVEHOST_LOCUS_REGISTRY_UNAVAILABLE", "LiveHost Locus registry is unavailable.");
    }
    let held = true;
    const acquisition = Object.freeze({
      locus: entry.authority,
      release() {
        if (!held) return;
        held = false;
        entry.acquisitions = Math.max(0, entry.acquisitions - 1);
        entry.lastUsedAt = now();
        entry.generation += 1;
        update_idle(key, entry);
      },
    });
    currentAcquisitions.set(acquisition, () => state === "accepting" && entries.get(key) === entry
      && entry.state === "ready" && entry_snapshot(entry).state !== "disposed");
    return ok(acquisition);
  }

  function idle_candidates(ignoreIdleDuration: boolean): readonly [AcquisitionResidencyKey, ReadyEntry<TAuthority>][] {
    return [...entries.entries()]
      .filter((item): item is [AcquisitionResidencyKey, ReadyEntry<TAuthority>] => {
        const entry = item[1];
        return entry.state === "ready"
          && blockers(entry).length === 0
          && entry.idleSince !== undefined
          && (ignoreIdleDuration || now() - entry.idleSince >= idleMs);
      })
      .sort((left, right) => {
        const idleDifference = (left[1].idleSince ?? 0) - (right[1].idleSince ?? 0);
        return idleDifference || left[1].lastUsedAt - right[1].lastUsedAt || left[0].localeCompare(right[0]);
      });
  }

  async function evict_entry(
    key: AcquisitionResidencyKey,
    expected?: Readonly<{ entry: ReadyEntry<TAuthority>; generation: number }>,
  ): Promise<LiveHostLocusEvictionResult> {
    event({ type: "eviction-requested", key });
    const current = entries.get(key);
    if (current === undefined) return Object.freeze({ status: "not-found" });
    if (state !== "accepting" || current.state === "disposing") return Object.freeze({ status: "disposing" });
    if (current.state === "loading") {
      const result = Object.freeze({ status: "busy" as const, blockers: Object.freeze(["loading" as const]) });
      event({ type: "eviction-blocked", key, blockers: result.blockers });
      return result;
    }
    if (expected !== undefined && (current !== expected.entry || current.generation !== expected.generation)) {
      const result = Object.freeze({ status: "busy" as const, blockers: blockers(current) });
      event({ type: "eviction-blocked", key, blockers: result.blockers });
      return result;
    }
    const activeBlockers = blockers(current);
    if (activeBlockers.length > 0) {
      const result = Object.freeze({ status: "busy" as const, blockers: activeBlockers });
      event({ type: "eviction-blocked", key, blockers: activeBlockers });
      return result;
    }

    current.state = "disposing";
    current.generation += 1;
    const operation = Promise.resolve().then(async (): Promise<LiveHostLocusEvictionResult> => {
      try {
        // A held server handle can start work after the registry fences acquisition.
        const remaining = blockers(current);
        if (remaining.length > 0) {
          current.state = "ready";
          update_idle(key, current);
          event({ type: "eviction-blocked", key, blockers: remaining });
          return Object.freeze({ status: "busy", blockers: remaining });
        }
        await dispose_ready(current, () => {
          if (entries.get(key) === current) entries.delete(key);
        });
        event({ type: "eviction-completed", key });
        return Object.freeze({ status: "evicted" });
      } catch (cause) {
        if (state === "accepting" && entries.get(key) === current) {
          if (retireOnRelease) entries.delete(key);
          else {
            current.state = "ready";
            current.generation += 1;
            current.stopActivity = current.authority.activity.onChange(() => update_idle(key, current));
            update_idle(key, current);
          }
        }
        const error = Object.freeze({
          code: "LIVEHOST_LOCUS_EVICTION_FAILED",
          message: cause instanceof Error ? cause.message : "LiveHost Locus eviction failed.",
          cause,
        });
        event({ type: "eviction-failed", key, code: error.code });
        return Object.freeze({ status: "failed", error });
      } finally {
        if (current.state === "ready") current.disposal = undefined;
      }
    });
    current.disposal = operation;
    return operation;
  }

  async function ensure_capacity(): Promise<boolean> {
    while (entries.size >= maxAuthorities) {
      const candidate = idle_candidates(true)[0];
      if (candidate === undefined) return false;
      const [key, entry] = candidate;
      const outcome = await evict_entry(key, { entry, generation: entry.generation });
      if (outcome.status !== "evicted" && entries.size >= maxAuthorities) return false;
    }
    return true;
  }

  async function acquire(
    key: AcquisitionResidencyKey, signal?: AbortSignal,
  ): Promise<LiveHostLocusRegistryResult<LiveHostLocusAcquisition<TAuthority>>> {
    signal?.throwIfAborted();
    if (state !== "accepting") {
      return unavailable();
    }
    const existing = entries.get(key);
    if (existing !== undefined) return acquire_entry(key, existing, signal);
    if (queuedAdmissions === 0 && entries.size < maxAuthorities) {
      return acquire_loading(key, reserve_loading(key), signal);
    }
    // Reserve the acquisition while still inside admission. Awaiting the
    // acquisition itself would hold capacity admission open during creation.
    const admitted = await with_admission(async () => {
      signal?.throwIfAborted();
      if (state !== "accepting") return { result: unavailable() };
      const raced = entries.get(key);
      if (raced !== undefined) return { result: acquire_entry(key, raced, signal) };

      const capacity = await ensure_capacity();
      signal?.throwIfAborted();
      if (state !== "accepting") return { result: unavailable() };
      if (!capacity) {
        event({ type: "capacity-rejected", key, code: "LIVEHOST_LOCUS_CAPACITY_EXHAUSTED" });
        return { result: fail<LiveHostLocusAcquisition<TAuthority>>(
          "LIVEHOST_LOCUS_CAPACITY_EXHAUSTED",
          "LiveHost Locus capacity is exhausted and no idle Locus can be evicted.",
        ) };
      }
      return { result: acquire_entry(key, entries.get(key) ?? reserve_loading(key), signal) };
    });
    return admitted.result;
  }

  function acquire_entry(key: AcquisitionResidencyKey, entry: Entry<TAuthority>, signal?: AbortSignal) {
    if (entry.state === "loading") return acquire_loading(key, entry, signal);
    if (entry.state === "ready") return acquire_ready(key, entry);
    return fail<LiveHostLocusAcquisition<TAuthority>>("LIVEHOST_LOCUS_DISPOSING", "LiveHost Locus is disposing.");
  }

  function unavailable() {
    return fail<LiveHostLocusAcquisition<TAuthority>>(
      "LIVEHOST_LOCUS_REGISTRY_DISPOSED", "LiveHost Locus registry is disposed.",
    );
  }

  async function sweep(): Promise<number> {
    if (state !== "accepting") return 0;
    if (sweepRunning !== undefined) return sweepRunning;
    sweepRunning = (async () => {
      let removed = 0;
      const candidates = idle_candidates(false).map(([key, entry]) => ({ key, entry, generation: entry.generation }));
      for (const { key, entry, generation } of candidates) {
        if (state !== "accepting") break;
        const result = await evict_entry(key, { entry, generation });
        if (result.status === "evicted") removed += 1;
      }
      return removed;
    })();
    try {
      return await sweepRunning;
    } finally {
      sweepRunning = undefined;
    }
  }

  function dispose(): Promise<void> {
    if (disposal !== undefined) return disposal;
    state = "disposing";
    const closing = [...entries];
    const pending = closing.flatMap(([, entry]) => entry.state === "loading" ? [entry] : []);
    disposal = Promise.resolve().then(async () => {
      const failures: unknown[] = [];
      try { stopSweep?.(); }
      catch (cause) { failures.push(cause); }
      stopSweep = undefined;
      event({ type: "disposal-started" });
      await Promise.all(pending.map((entry) => entry.promise.catch((cause) => { failures.push(cause); })));
      for (const [key, entry] of closing) {
        if (entry.state === "disposing") {
          try {
            const outcome = await entry.disposal;
            if (outcome?.status === "failed") failures.push(outcome.error.cause ?? outcome.error);
          } catch (cause) { failures.push(cause); }
        } else if (entry.state === "ready") {
          entry.state = "disposing";
          try { await dispose_ready(entry); }
          catch (cause) { failures.push(cause); }
        }
        entries.delete(key);
      }
      await admissionTail;
      state = "disposed";
      if (failures.length > 0) {
        event({ type: "disposal-failed", code: "LIVEHOST_LOCUS_REGISTRY_DISPOSAL_FAILED" });
        throw new AggregateError(failures, "LiveHost Locus registry disposal failed.");
      }
      event({ type: "disposal-completed" });
    });
    return disposal;
  }

  schedule_sweep();

  return Object.freeze({
    acquire: key => acquire(key),
    acquireForDelivery: acquire,
    evict: key => evict_entry(key),
    sweep,
    has: (key: AcquisitionResidencyKey) => entries.has(key),
    diagnostics() {
      const values = [...entries.values()];
      const ready = values.filter((entry): entry is ReadyEntry<TAuthority> => entry.state !== "loading");
      return Object.freeze({
        state,
        entryCount: entries.size,
        loadingCount: values.filter((entry) => entry.state === "loading").length,
        activeCount: ready.filter((entry) => entry.state === "ready" && blockers(entry).length > 0).length,
        idleCount: ready.filter((entry) => entry.state === "ready" && blockers(entry).length === 0).length,
        disposingCount: ready.filter((entry) => entry.state === "disposing").length,
        acquisitionCount: values.reduce((total, entry) =>
          total + (entry.state === "loading" ? entry.waiters.size : entry.acquisitions), 0),
      });
    },
    dispose,
  });
}
