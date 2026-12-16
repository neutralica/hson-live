import type { LiveMapAnyOp, LiveMapCoreCommit, LiveMapRootMode } from "../../types/livemap.types.js";
import type { LiveMapAggregateCommit } from "./livemap.library.js";
import { report_livemap_observer_failure } from "./livemap.observer-delivery.js";

/** Opaque prepared map-authority transition. @internal */
export type PreparedLiveMapAuthorityTransition = Readonly<{
  readonly kind: "authority";
  readonly commit: LiveMapAggregateCommit;
  readonly baseRevision: number;
  readonly nextRevision: number;
  readonly privateChanged?: true;
  readonly libraryModes: readonly LiveMapRootMode[];
}>;

/** Internal acceptance result retaining the non-serializable aggregate commit. @internal */
export type LiveMapAuthorityTransitionAcceptance = Readonly<{
  commit: LiveMapAggregateCommit;
}>;

export type LiveMapTransitionErrorCode =
  | "LIVEMAP_TRANSITION_FOREIGN"
  | "LIVEMAP_TRANSITION_STALE"
  | "LIVEMAP_TRANSITION_ALREADY_ACCEPTED"
  | "LIVEMAP_TRANSITION_DISCARDED"
  | "LIVEMAP_TRANSITION_INVALID"
  | "LIVEMAP_MANAGED_MUTATION_REJECTED"
  | "LIVEMAP_ALREADY_MANAGED";

export class LiveMapTransitionError extends Error {
  readonly code: LiveMapTransitionErrorCode;

  constructor(code: LiveMapTransitionErrorCode, message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = "LiveMapTransitionError";
    this.code = code;
  }
}

type TransitionState = "pending" | "accepted" | "discarded" | "stale";

type AuthorityTransitionRecord<TCommit> = {
  state: TransitionState;
  baseRevision: number;
  generation: number;
  commit: TCommit;
  terminalError?: unknown;
  pending?: {
    baseStillCurrent: () => boolean;
    assertManagementCurrent?: () => void;
    installationStarted?: () => boolean;
    install: () => void;
    requiresInstallation: boolean;
    observeInstalled?: () => void;
    notify: (commit: TCommit) => void;
    release?: () => void;
  };
};

type MapAuthorityTransitionRecord = AuthorityTransitionRecord<LiveMapAggregateCommit>;

/** Internal aggregate preparation accepted by the same map-wide controller. @internal */
export type LiveMapAuthorityTransitionPreparation = Readonly<{
  commit: LiveMapAggregateCommit;
  libraryModes: readonly LiveMapRootMode[];
  baseStillCurrent: () => boolean;
  /** Retain the invocation's exact management grant even across reservation/no-op acceptance. */
  assertManagementCurrent?: () => void;
  /** Whether installation crossed its first write. Omission is conservative. */
  installationStarted?: () => boolean;
  install: () => void;
  /** An obligation change advances the preparation fence without a public revision. */
  privateChanged?: boolean;
  observeInstalled?: () => void;
  notify: (commit: LiveMapAggregateCommit) => void;
  /** Release planning-only state; publication evidence has its own owner. */
  release?: () => void;
}>;

export type LiveMapTransitionController = Readonly<{
  /** @internal */
  prepareAuthority: (
    preparation: LiveMapAuthorityTransitionPreparation,
  ) => PreparedLiveMapAuthorityTransition;
  /** @internal */
  acceptAuthority: (
    transition: PreparedLiveMapAuthorityTransition,
    afterInstall?: () => void,
  ) => LiveMapAuthorityTransitionAcceptance;
  /** Fence local identity and competing transitions while installation is reserved. @internal */
  reserveAuthority: (transition: PreparedLiveMapAuthorityTransition) => () => void;
  assertLocalIdentityAllowed: () => void;
  /** Check existing transition provenance and fences without reserving. @internal */
  assertPreparedAuthority: (transition: PreparedLiveMapAuthorityTransition) => void;
  /** @internal */
  discardAuthority: (transition: PreparedLiveMapAuthorityTransition) => void;
  invalidate: () => void;
  fenceWithdrawal: () => void;
  assertPublicMutationAllowed: () => void;
  /** Fence direct writes while one synchronous public batch describes commands. */
  withPublicBatch: <T>(callback: () => T) => T;
  /** The owner currently executing a privileged transition, if any. @internal */
  managedExecutionOwner: () => object | undefined;
  /** Retain the exact existing management grant, including release/reacquire with one owner. @internal */
  captureManagementFence: (owner: object) => () => void;
  captureManagementPosition: () => () => void;
  claimManagement: (owner: object, schedule: LiveMapManagedMutationScheduler<object>) => void;
  releaseManagement: (owner: object) => void;
  /** Run a preparation owned by the current exclusive manager. @internal */
  runManaged: <T>(owner: object, operation: () => T) => T;
  runUnmanaged: <T>(operation: () => T) => T;
  scheduleManaged: (
    mutation: (draft: object) => LiveMapCoreCommit<LiveMapAnyOp>,
  ) => Promise<LiveMapCoreCommit<LiveMapAnyOp>> | undefined;
  readonly generation: number;
}>;

export type LiveMapManagedMutationScheduler<TMap extends object> = (
  mutation: (draft: TMap) => LiveMapCoreCommit<LiveMapAnyOp>,
) => Promise<LiveMapCoreCommit<LiveMapAnyOp>>;

/** Construct one closure-local transition controller for a single LiveMap authority. */
export function make_livemap_transition_controller(
  getRevision: () => number,
): LiveMapTransitionController {
  const authorityRecords = new WeakMap<PreparedLiveMapAuthorityTransition, MapAuthorityTransitionRecord>();
  let generation = 0;
  let managementGeneration = 0;
  let management: Readonly<{
    owner: object;
    schedule: LiveMapManagedMutationScheduler<object>;
  }> | undefined;
  let managedExecutionOwner: object | undefined;
  let reserved: PreparedLiveMapAuthorityTransition | undefined;
  let publicBatchActive = false;

  function authority_record_for(
    transition: PreparedLiveMapAuthorityTransition,
  ): MapAuthorityTransitionRecord {
    const record = authorityRecords.get(transition);
    if (record !== undefined) return record;
    throw new LiveMapTransitionError(
      "LIVEMAP_TRANSITION_FOREIGN",
      "Prepared LiveMap authority transition belongs to another authority.",
    );
  }

  function prepareAuthority(
    preparation: LiveMapAuthorityTransitionPreparation,
  ): PreparedLiveMapAuthorityTransition {
    const baseRevision = getRevision();
    const commit = preparation.commit;
    if (commit.prevRev !== baseRevision
      || commit.rev !== (commit.changed ? baseRevision + 1 : baseRevision)) {
      throw new LiveMapTransitionError(
        "LIVEMAP_TRANSITION_INVALID",
        "Prepared LiveMap authority transition revisions are invalid.",
      );
    }
    const token = Object.freeze({
      kind: "authority" as const,
      commit,
      baseRevision,
      nextRevision: commit.rev,
      ...(preparation.privateChanged ? { privateChanged: true as const } : {}),
      libraryModes: Object.freeze([...preparation.libraryModes]),
    });
    authorityRecords.set(token, {
      state: "pending",
      baseRevision,
      generation,
      commit,
      pending: { baseStillCurrent: preparation.baseStillCurrent,
        assertManagementCurrent: preparation.assertManagementCurrent,
        installationStarted: preparation.installationStarted,
        install: preparation.install, requiresInstallation: commit.changed || preparation.privateChanged === true,
        observeInstalled: preparation.observeInstalled, notify: preparation.notify, release: preparation.release },
    });
    return token;
  }

  function acceptAuthority(
    transition: PreparedLiveMapAuthorityTransition,
    afterInstall?: () => void,
  ): LiveMapAuthorityTransitionAcceptance {
    const record = authority_record_for(transition);
    return accept_record(record, "LiveMap authority", transition, afterInstall);
  }

  function release_planning<T>(record: AuthorityTransitionRecord<T>): void {
    const pending = record.pending;
    record.pending = undefined;
    pending?.release?.();
  }

  function stale<T>(record: AuthorityTransitionRecord<T>, cause?: unknown): never {
    const error = cause ?? new LiveMapTransitionError("LIVEMAP_TRANSITION_STALE", "Prepared LiveMap authority transition is stale.");
    record.state = "stale";
    record.terminalError = error;
    release_planning(record);
    throw error;
  }

  function assertPreparedAuthority(transition: PreparedLiveMapAuthorityTransition): void {
    const record = authority_record_for(transition);
    if ((reserved !== undefined && reserved !== transition) || record.state !== "pending") {
      throw new LiveMapTransitionError("LIVEMAP_TRANSITION_STALE", "Prepared LiveMap authority transition is stale.");
    }
    const pending = record.pending!;
    if (record.baseRevision !== getRevision() || record.generation !== generation || !pending.baseStillCurrent()) stale(record);
    try { pending.assertManagementCurrent?.(); } catch (cause) { stale(record, cause); }
  }

  function reserveAuthority(transition: PreparedLiveMapAuthorityTransition): () => void {
    assertPreparedAuthority(transition);
    if (reserved !== undefined) throw new LiveMapTransitionError("LIVEMAP_TRANSITION_STALE", "Authority is already reserved.");
    reserved = transition;
    return () => { if (reserved === transition) reserved = undefined; };
  }

  function accept_record<TCommit extends Readonly<{ changed: boolean }>>(
    record: AuthorityTransitionRecord<TCommit>,
    label: string,
    transition?: PreparedLiveMapAuthorityTransition,
    afterInstall?: () => void,
  ): Readonly<{ commit: TCommit }> {
    if (record.state === "accepted") {
      throw new LiveMapTransitionError("LIVEMAP_TRANSITION_ALREADY_ACCEPTED", `Prepared ${label} transition was already accepted.`);
    }
    if (record.state === "discarded") {
      throw new LiveMapTransitionError("LIVEMAP_TRANSITION_DISCARDED", `Prepared ${label} transition was discarded.`);
    }
    if (reserved !== undefined && reserved !== transition) {
      throw new LiveMapTransitionError("LIVEMAP_TRANSITION_STALE", `Prepared ${label} transition is fenced by another installation reservation.`);
    }
    if (record.state === "stale") {
      // A revoked grant can fail inside its reservation. Once the reservation
      // ends, the original revision/generation fence still determines the error.
      if (reserved !== transition && (record.baseRevision !== getRevision() || record.generation !== generation)) {
        throw new LiveMapTransitionError("LIVEMAP_TRANSITION_STALE", `Prepared ${label} transition is stale.`);
      }
      throw record.terminalError;
    }
    const pending = record.pending!;
    if (reserved !== transition && (record.baseRevision !== getRevision()
      || record.generation !== generation || !pending.baseStillCurrent())) stale(record);
    // A reservation retains the prepared candidate. Its management grant can still be revoked.
    // Unchanged acceptance has no installation callback to perform this check.
    try { pending.assertManagementCurrent?.(); } catch (cause) { stale(record, cause); }
    if (pending.requiresInstallation) {
      try { pending.install(); }
      catch (cause) {
        record.state = "discarded";
        // A rejected preflight cannot supersede an installed strict borrow.
        if (pending.installationStarted?.() !== false) generation += 1;
        release_planning(record);
        throw new LiveMapTransitionError("LIVEMAP_TRANSITION_INVALID", `Prepared ${label} transition installation failed.`, { cause });
      }
      generation += 1;
    }
    record.state = "accepted";
    try {
      if (record.commit.changed) {
        pending.observeInstalled?.();
        afterInstall?.();
        try { pending.notify(record.commit); }
        catch (cause) { report_livemap_observer_failure("transition", cause); }
      }
      return Object.freeze({ commit: record.commit });
    } finally {
      release_planning(record);
    }
  }

  function discardAuthority(transition: PreparedLiveMapAuthorityTransition): void {
    const record = authority_record_for(transition);
    if (record.state === "accepted") {
      throw new LiveMapTransitionError(
        "LIVEMAP_TRANSITION_ALREADY_ACCEPTED",
        "Accepted LiveMap authority transition cannot be discarded.",
      );
    }
    if (record.state !== "discarded") record.state = "discarded";
    record.terminalError = undefined;
    release_planning(record);
  }

  const assertPublicMutationAllowed = (): void => {
    if (publicBatchActive) throw new LiveMapTransitionError(
      "LIVEMAP_MANAGED_MUTATION_REJECTED",
      "Direct LiveMap mutation is unavailable during an active batch.",
    );
    if (management === undefined || managedExecutionOwner === management.owner) return;
    throw new LiveMapTransitionError(
      "LIVEMAP_MANAGED_MUTATION_REJECTED",
      "LiveMap mutation is controlled by an exclusive Locus authority.",
    );
  };

  return Object.freeze({
    prepareAuthority,
    acceptAuthority,
    reserveAuthority,
    assertPreparedAuthority,
    assertLocalIdentityAllowed(): void {
      if (reserved !== undefined) throw new LiveMapTransitionError(
        "LIVEMAP_MANAGED_MUTATION_REJECTED",
        "LiveMap local identity is reserved by a pending authority decision.",
      );
    },
    discardAuthority,
    invalidate(): void {
      if (reserved !== undefined) throw new LiveMapTransitionError(
        "LIVEMAP_MANAGED_MUTATION_REJECTED", "LiveMap authority has a pending installation reservation.",
      );
      generation += 1;
    },
    fenceWithdrawal(): void {
      // A prepared or reserved candidate cannot extend a publication right
      // beyond its lifetime, even while an application batch is open.
      reserved = undefined;
      generation += 1;
    },
    assertPublicMutationAllowed,
    withPublicBatch<T>(callback: () => T): T {
      if (publicBatchActive) throw new LiveMapTransitionError(
        "LIVEMAP_MANAGED_MUTATION_REJECTED",
        "Nested LiveMap batch is unavailable.",
      );
      if (management !== undefined) throw new LiveMapTransitionError(
        "LIVEMAP_MANAGED_MUTATION_REJECTED",
        "LiveMap batch is unavailable while this map is managed.",
      );
      assertPublicMutationAllowed();
      publicBatchActive = true;
      try { return callback(); }
      finally { publicBatchActive = false; }
    },
    managedExecutionOwner: () => managedExecutionOwner,
    captureManagementFence(owner) {
      const granted = management;
      if (granted === undefined || granted.owner !== owner) {
        throw new LiveMapTransitionError("LIVEMAP_MANAGED_MUTATION_REJECTED", "LiveMap management authority is unavailable.");
      }
      return () => {
        if (management !== granted) {
          throw new LiveMapTransitionError("LIVEMAP_MANAGED_MUTATION_REJECTED", "LiveMap management authority changed during preparation.");
        }
      };
    },
    captureManagementPosition() {
      const generation = managementGeneration;
      return () => {
        if (generation !== managementGeneration) {
          throw new LiveMapTransitionError("LIVEMAP_MANAGED_MUTATION_REJECTED", "LiveMap management position changed during preparation.");
        }
      };
    },
    claimManagement(owner, schedule): void {
      if (management !== undefined && management.owner !== owner) {
        throw new LiveMapTransitionError(
          "LIVEMAP_ALREADY_MANAGED",
          "LiveMap is already controlled by another exclusive authority.",
        );
      }
      management = Object.freeze({ owner, schedule });
      managementGeneration += 1;
    },
    releaseManagement(owner): void {
      if (management?.owner !== owner) return;
      management = undefined;
      managementGeneration += 1;
    },
    runManaged<T>(owner: object, operation: () => T): T {
      if (management?.owner !== owner) {
        throw new LiveMapTransitionError(
          "LIVEMAP_MANAGED_MUTATION_REJECTED",
          "LiveMap managed preparation belongs to another authority.",
        );
      }
      const previous = managedExecutionOwner;
      managedExecutionOwner = owner;
      try {
        return operation();
      } finally {
        managedExecutionOwner = previous;
      }
    },
    runUnmanaged<T>(operation: () => T): T {
      const previous = managedExecutionOwner;
      managedExecutionOwner = undefined;
      try { return operation(); }
      finally { managedExecutionOwner = previous; }
    },
    scheduleManaged(mutation) {
      return management?.schedule(mutation);
    },
    get generation() {
      return generation;
    },
  });
}
