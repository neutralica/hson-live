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
type RegistryRuntime = Readonly<{
  now?: () => number;
  schedule?: (delayMs: number, callback: () => void) => LocusDisposer;
  event?: (event: RegistryEvent) => void;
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
  sweep(): Promise<number>;
  diagnostics(): RegistryDiagnostics;
}>;

type PendingEntry<TAuthority extends ManagedLocus> = {
  readonly state: "loading";
  readonly promise: Promise<ReadyEntry<TAuthority> | undefined>;
  acquisitions: number;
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
  return create_livehost_locus_registry_internal(options);
}

/** @internal Deterministic runtime seam; not part of the public LiveHost contract. */
export function create_livehost_locus_registry_internal<
  TAuthority extends ManagedLocus = Locus,
>(
  options: LiveHostLocusRegistryOptions<TAuthority>,
  runtime: RegistryRuntime = {},
): InternalRegistry<TAuthority> {
  const maxAuthorities = positive_integer(options.maxLoci, "maxLoci");
  const idleMs = nonnegative_finite(options.idleMs, "idleMs");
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
    snapshot = entry_snapshot(entry),
  ): void {
    if (entry.state !== "ready") return;
    const active = entry.acquisitions > 0 || snapshot.state === "active";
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
      entry.generation += 1;
      event({ type: "became-idle", key });
    }
  }

  function reserve_loading(key: AcquisitionResidencyKey): PendingEntry<TAuthority> {
    const loading = Promise.resolve().then(() => options.create(key)).then(async (authority) => {
      if (state !== "accepting") {
        await dispose_authority(authority);
        return undefined;
      }
      const ready: ReadyEntry<TAuthority> = {
        state: "ready",
        authority,
        acquisitions: entry.acquisitions,
        generation: 0,
        lastUsedAt: 0,
        stopActivity: () => {},
      };
      try {
        ready.lastUsedAt = now();
        ready.stopActivity = authority.activity.onChange((snapshot) => {
          if (entries.get(key) === ready) update_idle(key, ready, snapshot);
        });
        ready.acquisitions = entry.acquisitions;
        if (state === "accepting") update_idle(key, ready);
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
      event({ type: "creation-completed", key });
      return ready;
    }).then((ready) => {
      if (entries.get(key) === entry) entries.delete(key);
      return ready;
    }, (cause) => {
      if (entries.get(key) === entry) entries.delete(key);
      event({ type: "creation-failed", key, code: "LIVEHOST_LOCUS_CREATION_FAILED" });
      throw cause;
    });
    const entry: PendingEntry<TAuthority> = { state: "loading", promise: loading, acquisitions: 0 };
    entries.set(key, entry);
    event({ type: "creation-started", key });
    return entry;
  }

  async function acquire_loading(
    key: AcquisitionResidencyKey,
    entry: PendingEntry<TAuthority>,
  ): Promise<LiveHostLocusRegistryResult<LiveHostLocusAcquisition<TAuthority>>> {
    entry.acquisitions += 1;
    try {
      const ready = await entry.promise;
      return ready !== undefined && entries.get(key) === ready
        ? acquire_ready(key, ready, true)
        : fail("LIVEHOST_LOCUS_REGISTRY_UNAVAILABLE", "LiveHost Locus is unavailable.");
    } catch (cause) {
      return fail(
        "LIVEHOST_LOCUS_CREATION_FAILED",
        cause instanceof Error ? cause.message : "LiveHost Locus creation failed.",
        cause,
      );
    }
  }

  function acquire_ready(
    key: AcquisitionResidencyKey,
    entry: ReadyEntry<TAuthority>,
    reserved = false,
  ): LiveHostLocusRegistryResult<LiveHostLocusAcquisition<TAuthority>> {
    if (state !== "accepting" || entry.state !== "ready") {
      if (reserved) entry.acquisitions = Math.max(0, entry.acquisitions - 1);
      return fail("LIVEHOST_LOCUS_REGISTRY_UNAVAILABLE", "LiveHost Locus registry is unavailable.");
    }
    if (!reserved) entry.acquisitions += 1;
    entry.lastUsedAt = now();
    entry.generation += 1;
    update_idle(key, entry);
    if (state !== "accepting") {
      entry.acquisitions -= 1;
      return fail("LIVEHOST_LOCUS_REGISTRY_UNAVAILABLE", "LiveHost Locus registry is unavailable.");
    }
    let held = true;
    return ok(Object.freeze({
      locus: entry.authority,
      release() {
        if (!held) return;
        held = false;
        entry.acquisitions = Math.max(0, entry.acquisitions - 1);
        entry.lastUsedAt = now();
        entry.generation += 1;
        update_idle(key, entry);
      },
    }));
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
    expectedGeneration?: number,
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
    if (expectedGeneration !== undefined && current.generation !== expectedGeneration) {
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
        await dispose_ready(current, () => {
          if (entries.get(key) === current) entries.delete(key);
        });
        event({ type: "eviction-completed", key });
        return Object.freeze({ status: "evicted" });
      } catch (cause) {
        if (state === "accepting" && entries.get(key) === current) {
          current.state = "ready";
          current.generation += 1;
          current.stopActivity = current.authority.activity.onChange((snapshot) => update_idle(key, current, snapshot));
          update_idle(key, current);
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
      const outcome = await evict_entry(candidate[0], candidate[1].generation);
      if (outcome.status !== "evicted" && entries.size >= maxAuthorities) return false;
    }
    return true;
  }

  async function acquire(
    key: AcquisitionResidencyKey,
  ): Promise<LiveHostLocusRegistryResult<LiveHostLocusAcquisition<TAuthority>>> {
    if (state !== "accepting") {
      return unavailable();
    }
    const existing = entries.get(key);
    if (existing !== undefined) return acquire_entry(key, existing);
    if (queuedAdmissions === 0 && entries.size < maxAuthorities) {
      return acquire_loading(key, reserve_loading(key));
    }
    // Reserve the acquisition while still inside admission. Awaiting the
    // acquisition itself would hold capacity admission open during creation.
    const admitted = await with_admission(async () => {
      if (state !== "accepting") return { result: unavailable() };
      const raced = entries.get(key);
      if (raced !== undefined) return { result: acquire_entry(key, raced) };

      const capacity = await ensure_capacity();
      if (state !== "accepting") return { result: unavailable() };
      if (!capacity) {
        event({ type: "capacity-rejected", key, code: "LIVEHOST_LOCUS_CAPACITY_EXHAUSTED" });
        return { result: fail<LiveHostLocusAcquisition<TAuthority>>(
          "LIVEHOST_LOCUS_CAPACITY_EXHAUSTED",
          "LiveHost Locus capacity is exhausted and no idle Locus can be evicted.",
        ) };
      }
      return { result: acquire_entry(key, entries.get(key) ?? reserve_loading(key)) };
    });
    return admitted.result;
  }

  function acquire_entry(key: AcquisitionResidencyKey, entry: Entry<TAuthority>) {
    if (entry.state === "loading") return acquire_loading(key, entry);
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
      for (const [key, entry] of idle_candidates(false)) {
        if (state !== "accepting") break;
        const result = await evict_entry(key, entry.generation);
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
    acquire,
    evict: evict_entry,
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
        acquisitionCount: ready.reduce((total, entry) => total + entry.acquisitions, 0),
      });
    },
    dispose,
  });
}
