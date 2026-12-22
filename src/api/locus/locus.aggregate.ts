import { register_closed_publication_graphs } from "../livemap/livemap.closed-publication.js";
import { require_interaction_system_internal } from "../../internal/interaction-storage.js";
import { assert_locus_interaction_binding } from "./locus.projection.js";
import { is_Node } from "../../core/node-guards.js";
import { has_part_connector } from "../livemap/livemap.document.construction-markers.js";
import { prepare_locus_live_representation } from "./locus.live-projection.js";
import type { JsonValue } from "../../core/types.js";
import { is_ordered_projected_object, type OrderedProjectedValue } from "../../core/ordered-projected-value.js";
import { qualifyExecutableResult, type ExecutableResultContract } from "../../internal/executable-result.js";
import { hson_data_value } from "../data/hson-data-state.js";
import { type HsonDataValue, admit_data_input } from "../data/hson-data.js";
import { capture_before_submission, capture_plain_instruction, freeze_owned_instruction } from "../../internal/capture-instruction.js";
import type {
  LiveMap,
  LiveMapDefinitions,
  LiveMapStagedWriter,
  LiveMapSynchronousAuthoring,
} from "../../types/livemap.types.js";
import { internal_livemap_aggregate_authority } from "../livemap/livemap.internal.js";
import {
  type HostedAggregateCommit,
  type HostedAuthorityFence,
  type HostedRegistry,
} from "../livemap/livemap.hosted.js";
import type { AuthoredQueryMember } from "../livemap/livemap.queries.js";
import type { PreparedLiveMapAuthorityTransition } from "../livemap/livemap.authority.js";
import type { LiveMapAggregateCommit, LiveMapAggregateWrite, LiveMapLibraryIdentity, LiveMapRetirementSelection } from "../livemap/livemap.library.js";
import { type OwnedLibraryDefinition, prepare_hosted_admitted_libraries_internal } from "../livemap/livemap.libraries.js";
import { capture_hosted_library_sources_internal } from "../livemap/livemap.authored-libraries.js";
import { is_staged_thenable, make_livemap_staged_writer } from "../livemap/livemap.staged.js";

export { DEFAULT_LOCUS_HOSTED_AGGREGATE_MAX_WIRE_BYTES } from "./locus.aggregate.protocol.js";

export type LocusHostedAggregateStageWriter = LiveMapStagedWriter<LiveMap, void>;
export type LocusHostedAggregateDocumentStage = Extract<ReturnType<LocusHostedAggregateStageWriter["doc"]["must"]> | ReturnType<LocusHostedAggregateStageWriter["data"]["must"]>, Readonly<{ mode: "document" }>>;
export type LocusHostedAggregateDataStage = Exclude<ReturnType<LocusHostedAggregateStageWriter["doc"]["must"]> | ReturnType<LocusHostedAggregateStageWriter["data"]["must"]>, LocusHostedAggregateDocumentStage>;

export type LocusHostedAggregateOptions = Readonly<{
  map: LiveMap;
  /** Registry already qualified by the projection owner. */
  qualifiedRegistry?: HostedRegistry;
  initialAuthority?: HostedAuthorityFence;
  /** Public delivery selects scoped preparation only when the transaction needs it. @internal */
  scopedDocuments?: true | "auto";
  /** Request prepared path and occurrence endpoints for the closed subscription. @internal */
  closedGraphNeeded?: () => boolean;
  /** Prepare and release the system-state witness used by connected publication. @internal */
  beforeInstall?: (transition: PreparedLiveMapAuthorityTransition, commit: HostedAggregateCommit) => (() => void) | void;
  /** Notification that this authority can no longer serve safely. @internal */
  onFault?: (cause: unknown) => void;
}>;

type CommitListener = (commit: HostedAggregateCommit, representation: ReturnType<typeof prepare_locus_live_representation>) => void;

type ResultDestination = Readonly<{
  library: string;
  member: string;
  create: boolean;
  result: ExecutableResultContract;
}>;
type ResultPublication = Readonly<{
  signal: AbortSignal;
  publish: (ordinal: number, value: unknown) => Promise<HostedAggregateCommit>;
  close: () => void;
}>;
type ResultSlot = { publish?: ResultPublication["publish"]; close?: () => void };
type ResultLifetime = "snapshot" | "standing" | "once";
type ResultWriter = Readonly<{
  lifetime: ResultLifetime;
  check: () => void;
  install: (revision: number, published: boolean) => void;
  close: () => void;
}>;

function resultPublication(slot: ResultSlot, signal: AbortSignal): ResultPublication {
  return Object.freeze({
    signal,
    publish(ordinal: number, value: unknown) {
      return slot.publish?.(ordinal, value) ?? Promise.reject(new Error("Obsolete authoritative publication."));
    },
    close() { slot.close?.(); },
  });
}

export type LocusHostedAggregate = Readonly<{
  map: LiveMap;
  readonly logicalMapId: string;
  readonly incarnationId: string;
  readonly registryDigest: string;
  readonly rev: number;
  stage: LiveMapSynchronousAuthoring<LocusHostedAggregateStageWriter, Promise<HostedAggregateCommit | undefined>>;
  /** @internal Stage one ordinary LiveMap library-add batch. */
  add_libraries_internal: (definitions: LiveMapDefinitions, afterInstall?: () => void,
    css?: Readonly<Record<string, import("../../types/document-css.types.js").DocumentCssRecord>>) => Promise<HostedAggregateCommit>;
  /** Continue sources already owned by the public admission capture. @internal */
  add_owned_libraries_internal: (definitions: readonly OwnedLibraryDefinition[], afterInstall?: () => void,
    css?: Readonly<Record<string, import("../../types/document-css.types.js").DocumentCssRecord>>,
    queries?: readonly AuthoredQueryMember[]) => Promise<HostedAggregateCommit>;
  retire_internal: (selection: LiveMapRetirementSelection, author: ((writer: LocusHostedAggregateStageWriter) => void) | undefined,
    qualify: (selection: LiveMapRetirementSelection) => void,
    afterInstall: (selection: LiveMapRetirementSelection) => void) => Promise<LiveMapAggregateCommit>;
  /** Exclusive, ordered private producer for a top-level member of ordinary owned Data. */
  beginResultInternal: (destination: ResultDestination) => ResultPublication;
  /** Private, input-free producer. Disjoint standing producers can share a Data Library. */
  beginStandingResultInternal: (destination: ResultDestination) => ResultPublication;
  /** Private publisher for one accepted result from an already authorized occurrence. */
  beginOneShotResultInternal: (destination: ResultDestination) => ResultPublication;
  executeAction: (operation: (writer: LocusHostedAggregateStageWriter) => unknown) => Promise<Readonly<{
    result: HsonDataValue | undefined; completionRev: number;
  }>>;
  /** @internal Ordered non-mutation barrier shared with aggregate mutations. */
  run_exclusive: <TResult>(operation: () => TResult | Promise<TResult>) => Promise<TResult>;
  /** Internal feed for connected publication of installed transitions. */
  on_commit: (listener: CommitListener) => () => void;
  dispose: () => void;
}>;

/**
 * Internal aggregate server authority. It owns one existing aggregate LiveMap
 * and lowers every action into exactly one exact map-authority transition.
 */
export function create_locus_hosted_aggregate_internal(
  options: LocusHostedAggregateOptions,
): LocusHostedAggregate {
  const aggregate = internal_livemap_aggregate_authority(options.map);
  require_interaction_system_internal(aggregate);
  const registry = aggregate.hostedRegistry();
  if (options.qualifiedRegistry !== registry) assert_locus_interaction_binding(registry);
  const previousAuthority = aggregate.hostedPosition().authority;
  const authority = options.initialAuthority ?? previousAuthority;
  const owner = Object.freeze({});
  let commitListeners: Set<CommitListener> | undefined;
  let disposed = false;
  let faulted = false;
  let reservedDecision = false, preparingDecision = false;
  let tail = Promise.resolve();
  const resultWriters = new Map<LiveMapLibraryIdentity, Map<string, ResultWriter>>();

  function closeResultWriters() {
    for (const writers of resultWriters.values()) {
      for (const writer of writers.values()) writer.close();
    }
  }

  function installResultWriters(revision: number, publication: ResultWriter | undefined) {
    for (const writers of resultWriters.values()) {
      for (const writer of writers.values()) {
        if (writer === publication || publication !== undefined && writer.lifetime === "standing") {
          writer.install(revision, writer === publication);
        } else {
          writer.close();
        }
      }
    }
  }

  function refuseReservedWrites(writes: readonly LiveMapAggregateWrite[]) {
    if (writes.some(({target, kind}) => kind !== "assert-data-location"
      && target.domain === "application" && resultWriters.has(target.library))) {
      throw new Error("Ordinary write overlaps a reserved executable result Library.");
    }
  }

  const accept_prepared = (
    transition: PreparedLiveMapAuthorityTransition,
    afterInstall?: () => void,
    publication?: ResultWriter,
  ): HostedAggregateCommit => {
    let hosted: HostedAggregateCommit;
    let representation: ReturnType<typeof prepare_locus_live_representation>;
    let releaseReservation: (() => void) | undefined;
    let releaseWitness: (() => void) | void = undefined;
    function releaseDecision() {
      try { releaseWitness?.(); }
      finally {
        releaseReservation?.();
        reservedDecision = false;
        if (disposed && !faulted) aggregate.releaseManagement(owner);
      }
    }
    try {
      hosted = aggregate.prepareHostedPublication(transition, topology => { representation = topology; });
      if (options.scopedDocuments === undefined && hosted.replay.operations.some(entry => entry.scoped !== undefined)) {
        throw new Error("Scoped document publication requires Echo support.");
      }
      representation ??= prepare_locus_live_representation(hosted);
      if (transition.commit.changed || transition.privateChanged) {
        releaseReservation = aggregate.reserve(transition);
        reservedDecision = true;
        if (transition.commit.changed) releaseWitness = options.beforeInstall?.(transition, hosted);
      }
      // All foreign work, including the authority's publication preparation,
      // precedes this check in the same protected accepting turn.
      publication?.check();
    } catch (cause) {
      try { aggregate.discard(transition); } finally { releaseDecision(); }
      throw cause;
    }
    if (!transition.commit.changed && !transition.privateChanged) {
      // Consume a no-op with the usual validity checks. It has no live successor.
      aggregate.accept(transition);
      publication?.install(transition.nextRevision, true);
      return hosted;
    }
    try {
      aggregate.accept(transition, () => {
        installResultWriters(transition.nextRevision, publication);
        afterInstall?.();
      });
      // A private-only transition installs without an observation callback.
      if (!transition.commit.changed) installResultWriters(transition.nextRevision, publication);
      for (const listener of !transition.commit.changed || commitListeners === undefined ? [] : [...commitListeners]) {
        try { listener(hosted, representation); } catch { /* External observers are isolated. */ }
      }
      return hosted;
    } catch (cause) {
      faulted = true;
      closeResultWriters();
      try { options.onFault?.(cause); } catch { /* A failed installation leaves the authority fenced. */ }
      throw cause;
    } finally {
      releaseDecision();
    }
  };

  function prepareDecision<T>(operation: () => T): T {
    preparingDecision = true;
    try { return operation(); }
    finally { preparingDecision = false; }
  }

  function run_exclusive<TResult>(operation: () => TResult | Promise<TResult>): Promise<TResult> {
    const next = tail.then(() => {
      if (disposed || faulted) throw new Error("Hosted aggregate Locus authority is closed or faulted.");
      return operation();
    });
    tail = next.then(() => undefined, () => undefined);
    return next;
  }

  const enqueue = (
    operation: (writer: LocusHostedAggregateStageWriter) => unknown,
    synchronous = false,
  ) => run_exclusive(async () => {
    const accumulator = make_livemap_staged_writer<LiveMap>(aggregate);
    let returned: unknown;
    try {
      const submitted = operation(accumulator.writer);
      if (synchronous && is_staged_thenable(submitted)) {
        void Promise.resolve(submitted).catch(() => {});
        throw new TypeError("Locus stage callback must be synchronous.");
      }
      returned = synchronous ? undefined : await submitted;
    } catch (cause) {
      accumulator.discard();
      throw cause;
    } finally {
      accumulator.close();
    }
    const writes = accumulator.writes();
    // Result reflection can run caller code. The writer is closed and no managed preparation has started.
    const result = returned === undefined ? undefined : admit_data_input(returned);
    if (writes.length === 0) return Object.freeze({ result, commit: undefined, completionRev: options.map.rev });
    refuseReservedWrites(writes);

    const scoped = options.scopedDocuments === true || options.scopedDocuments === "auto" && writes.some(write => {
      // A staged shape assertion does not submit a Document effect.
      if (write.kind === "graph" && write.assertDocumentShape !== undefined) return false;
      if (write.target.library !== undefined && aggregate.documentScopes(write.target.library) !== undefined) return true;
      if (write.kind !== "graph") return false;
      const op = write.operation;
      const content = op.op === "insert-content" ? op.content : op.op === "replace-content" ? op.replacement
        : op.op === "replace-root" ? op.root : undefined;
      return is_Node(content) && has_part_connector(content);
    });
    const commit = prepareDecision(() => accept_prepared(
      aggregate.prepareManaged(owner, writes, scoped ? options.scopedDocuments : undefined),
    ));
    return Object.freeze({ result, commit, completionRev: options.map.rev });
  });

  function enqueue_libraries(prepare: () => ReturnType<typeof prepare_hosted_admitted_libraries_internal>,
    afterInstall?: () => void) {
    return run_exclusive(() => prepareDecision(() => {
      const prepared = prepare();
      return accept_prepared(prepared.transition, () => { prepared.afterInstall(); afterInstall?.(); });
    }));
  }

  function beginResult(destination: ResultDestination, lifetime: ResultLifetime): ResultPublication {
    if (disposed || faulted || preparingDecision || reservedDecision) throw new Error("Authoritative publication is unavailable.");
    const {library, member, create, result} = freeze_owned_instruction(capture_plain_instruction(destination));
    if (disposed || faulted || preparingDecision || reservedDecision || typeof member !== "string" || typeof create !== "boolean") {
      throw new Error("Invalid authoritative result destination.");
    }
    const binding = aggregate.libraryBindings().find(binding => binding.name === library);
    if (!binding || binding.mode === "document" || binding.validation !== undefined
      || aggregate.hasMaintainedData(binding.identity)) {
      throw new Error("Invalid or conflicting authoritative result writer.");
    }
    const identity = binding.identity;
    const writers = resultWriters.get(identity) ?? new Map<string, ResultWriter>();
    if (writers.has(member) || writers.size > 0
      && (lifetime === "snapshot" || [...writers.values()].some(writer => writer.lifetime === "snapshot"))) {
      throw new Error("Invalid or conflicting authoritative result writer.");
    }
    const parent = aggregate.projectData(identity, []);
    if (!is_ordered_projected_object(parent) || !create && aggregate.projectData(identity, [member]) === undefined) {
      throw new Error("Unavailable authoritative result destination.");
    }
    const abort = new AbortController(), slot: ResultSlot = {};
    let expected = options.map.rev, next = 1, pending = false;
    let proposed: OrderedProjectedValue | undefined;
    function release(cancelled: boolean) {
      if (writers.get(member) !== publication) return;
      writers.delete(member);
      if (writers.size === 0) resultWriters.delete(identity);
      delete slot.publish;
      delete slot.close;
      proposed = undefined;
      if (cancelled) queueMicrotask(() => abort.abort());
    }
    const publication: ResultWriter = {
      lifetime,
      check() {
        if (disposed || faulted || writers.get(member) !== publication || options.map.rev !== expected) {
          throw new Error("Obsolete authoritative publication.");
        }
      },
      install(revision, published) {
        expected = revision;
        if (!published) return;
        next++;
        if (lifetime === "once") release(false);
      },
      close() { release(true); },
    };
    writers.set(member, publication);
    resultWriters.set(identity, writers);
    slot.close = publication.close;
    slot.publish = (ordinal, input) => {
      let claimed = false;
      try {
        publication.check();
        if (pending || ordinal !== next || !Number.isSafeInteger(ordinal) || ordinal > 1024) {
          throw new Error("Authoritative publication is busy, out of order or exhausted.");
        }
        pending = claimed = true;
        const snapshot = input === undefined ? undefined : hson_data_value(admit_data_input(input));
        qualifyExecutableResult(result, snapshot);
        publication.check();
        proposed = snapshot;
        return run_exclusive(() => prepareDecision(() => {
          publication.check();
          const value = proposed;
          if (value === undefined) throw new Error("Obsolete authoritative snapshot.");
          const write: LiveMapAggregateWrite = aggregate.projectData(identity, [member]) === undefined
            ? {target: aggregate.target(identity, []), kind: "set-key", key: member, value}
            : {target: aggregate.target(identity, [member]), kind: "replace", value};
          return accept_prepared(aggregate.prepareManaged(owner, [write], options.scopedDocuments), undefined, publication);
        })).finally(() => { pending = false; proposed = undefined; });
      } catch (cause) {
        if (claimed) { pending = false; proposed = undefined; }
        return Promise.reject(cause);
      }
    };
    return resultPublication(slot, abort.signal);
  }

  const locus: LocusHostedAggregate = Object.freeze({
    map: options.map,
    logicalMapId: authority.logicalMapId,
    incarnationId: authority.incarnationId,
    get registryDigest() { return aggregate.hostedPosition().registryDigest; },
    get rev() { return options.map.rev; },
    async stage(callback) {
      return (await enqueue(callback, true)).commit;
    },
    add_libraries_internal: (definitions, afterInstall, css) => capture_before_submission(() => {
      const captured = freeze_owned_instruction(capture_hosted_library_sources_internal(definitions));
      const capturedCss = capture_plain_instruction(css);
      return enqueue_libraries(() => prepare_hosted_admitted_libraries_internal(options.map, owner, captured, capturedCss),
        afterInstall);
    }),
    add_owned_libraries_internal: (definitions, afterInstall, css, queries) => enqueue_libraries(
      () => prepare_hosted_admitted_libraries_internal(options.map, owner, definitions, css, queries), afterInstall),
    retire_internal: (selection, author, qualify, afterInstall) => capture_before_submission(() => {
      const captured = Object.freeze({
        libraries: Object.freeze([...selection.libraries]),
        queries: Object.freeze(selection.queries.map(({ name, lifetime }) => Object.freeze({ name, lifetime }))),
      });
      return run_exclusive(() => {
        qualify(captured);
        const accumulator = make_livemap_staged_writer<LiveMap>(aggregate);
        try {
          const returned = author?.(accumulator.writer);
          if (is_staged_thenable(returned)) {
            void Promise.resolve(returned).catch(() => {});
            throw new TypeError("Locus retirement stage callback must be synchronous.");
          }
        } catch (cause) {
          accumulator.discard();
          throw cause;
        } finally {
          accumulator.close();
        }
        qualify(captured);
        const writes = accumulator.writes();
        refuseReservedWrites(writes);
        return prepareDecision(() => {
          const transition = aggregate.prepareRetirementManaged(owner, captured, writes);
          accept_prepared(transition, () => afterInstall(captured));
          return transition.commit;
        });
      });
    }),
    beginResultInternal: destination => beginResult(destination, "snapshot"),
    beginStandingResultInternal: destination => beginResult(destination, "standing"),
    beginOneShotResultInternal: destination => beginResult(destination, "once"),
    executeAction: (operation) => enqueue(operation),
    run_exclusive,
    on_commit(listener) {
      (commitListeners ??= new Set()).add(listener);
      return () => {
        commitListeners?.delete(listener);
        if (commitListeners?.size === 0) commitListeners = undefined;
      };
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      closeResultWriters();
      if (!faulted && !reservedDecision) aggregate.releaseManagement(owner);
    },
  });
  aggregate.claimManagement(owner);
  if (options.closedGraphNeeded !== undefined) register_closed_publication_graphs(owner, options.closedGraphNeeded);
  try {
    if (authority !== previousAuthority) aggregate.setInitialHostedAuthority(authority, owner);
  } catch (cause) {
    try {
      if (aggregate.hostedPosition().authority.logicalMapId === authority.logicalMapId) {
        aggregate.setInitialHostedAuthority(previousAuthority, owner);
      }
    } finally { aggregate.releaseManagement(owner); }
    throw cause;
  }
  return locus;
}
