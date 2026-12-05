import { canonical_hson_graph_equal } from "../../core/canonical-hson-equal.js";
import { sha256_sync } from "../../core/sha256-sync.js";
import type { HostedLiveMapSnapshot } from "../../types/livemap.types.js";
import type { HsonNode } from "../../core/types.js";
import { projected_value_from_hson_node } from "../../core/projected-value-graph.js";
import { INTERACTION_RESERVED_LIBRARY_TRANSPORT_NAME } from "../../internal/interaction-storage.js";
import { interaction_descriptors_from_root } from "../../internal/interaction-partitions.js";
import { decode_hosted_root, encode_hosted_root, make_portable_aggregate_commit, encode_authoritative_scoped_commit, encode_authoritative_topology_commit, make_hosted_registry, type HostedAggregateCommit, type PortableAggregateCommit, type PrivateScopedAggregateOperation, type HostedRegistryBinding } from "../livemap/livemap.hosted.js";
import { encode_livemap_replay_transport } from "../livemap/livemap.transport.js";
import { project_authority_snapshot } from "./locus.authority-projection-snapshot.js";
import { HsonSchema } from "../schema/hson-schema.js";
import { interaction_schema_internal, project_interaction_state_internal } from "../interactions/interactions.projection.js";
import { is_locus_effective_projection_internal, type LocusEffectiveProjection } from "./locus.projection.js";

/** Session-projected commit contract for visible authority effects. */
export const LOCUS_LIVE_PROJECTED_COMMIT_FORMAT = "hson-locus-live-projected-client-commit" as const;
export const LOCUS_LIVE_PROJECTED_WIRE_FORMAT = "hson-locus-live-projected-client-wire" as const;

export type LocusLiveProjectedCommit = Readonly<{
  format: typeof LOCUS_LIVE_PROJECTED_COMMIT_FORMAT;
  authority: HostedAggregateCommit["authority"];
  registryDigest: string;
  previousRegistryDigest?: string;
  topology?: import("../../types/livemap.types.js").LiveMapLibraryAddOperation;
  prevRev: number;
  rev: number;
  operations: readonly PrivateScopedAggregateOperation[];
}>;

export type LocusLiveProjectedEvent =
  | Readonly<{ kind: "commit"; commit: LocusLiveProjectedCommit }>
  | Readonly<{ kind: "progress"; progress: Readonly<{
    logicalMapId: string; incarnationId: string; registryDigest: string; prevRev: number; rev: number;
  }> }>;

export type LocusLiveProjectedWireEnvelope = Readonly<{
  format: typeof LOCUS_LIVE_PROJECTED_WIRE_FORMAT;
  logicalMapId: string;
  incarnationId: string;
  registryDigest: string;
  commit: LocusLiveProjectedCommit;
}>;

function exact_record(value: unknown, keys: readonly string[]): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)
    || Reflect.ownKeys(value).length !== keys.length
    || Reflect.ownKeys(value).some((key) => typeof key !== "string" || !keys.includes(key))) {
    throw new Error("Projected live commit is malformed.");
  }
  const result: Record<string, unknown> = Object.create(null);
  for (const key of keys) {
    const property = Object.getOwnPropertyDescriptor(value, key);
    if (property === undefined || !property.enumerable || !("value" in property)) throw new Error("Projected live commit is malformed.");
    result[key] = property.value;
  }
  return result;
}

/** Admit the current live envelope before handing operations to LiveMap's full codec. */
export function decode_locus_live_projected_envelope_internal(
  input: unknown,
  expected: Readonly<{ logicalMapId: string; incarnationId: string; registryDigest: string }>,
): Omit<PortableAggregateCommit, "operations"> & Readonly<{ operations: readonly PrivateScopedAggregateOperation[] }> {
  const envelope = exact_record(input, ["format", "logicalMapId", "incarnationId", "registryDigest", "commit"]);
  if (envelope.format !== LOCUS_LIVE_PROJECTED_WIRE_FORMAT
    || envelope.logicalMapId !== expected.logicalMapId
    || envelope.incarnationId !== expected.incarnationId) throw new Error("Projected live wire fence is incompatible.");
  const topology = typeof envelope.commit === "object" && envelope.commit !== null
    && Object.hasOwn(envelope.commit, "topology");
  const commit = exact_record(envelope.commit, topology
    ? ["format", "authority", "registryDigest", "previousRegistryDigest", "topology", "prevRev", "rev", "operations"]
    : ["format", "authority", "registryDigest", "prevRev", "rev", "operations"]);
  const authority = exact_record(commit.authority, ["logicalMapId", "incarnationId"]);
  if (commit.format !== LOCUS_LIVE_PROJECTED_COMMIT_FORMAT
    || authority.logicalMapId !== envelope.logicalMapId
    || authority.incarnationId !== envelope.incarnationId
    || commit.registryDigest !== envelope.registryDigest
    || (topology && commit.previousRegistryDigest !== expected.registryDigest)
    || (!topology && commit.registryDigest !== expected.registryDigest)) {
    throw new Error("Projected live commit fence is incompatible.");
  }
  return Object.freeze({ ...commit, format: "hson-portable-aggregate-commit" }) as Omit<PortableAggregateCommit, "operations"> & Readonly<{ operations: readonly PrivateScopedAggregateOperation[] }>;
}

/** Project one qualified transition between two exact cuts. */
export function project_locus_live_revision_internal(
  authority: HostedAggregateCommit,
  before: HostedLiveMapSnapshot,
  after: HostedLiveMapSnapshot,
  effective: LocusEffectiveProjection,
): LocusLiveProjectedEvent {
  if (before.revision !== authority.prevRev || after.revision !== authority.rev
    || authority.rev !== authority.prevRev + 1
    || authority.authority.logicalMapId !== effective.authority.logicalMapId
    || authority.authority.incarnationId !== effective.authority.incarnationId
    || before.authority.logicalMapId !== effective.authority.logicalMapId
    || after.authority.logicalMapId !== effective.authority.logicalMapId
    || before.authority.incarnationId !== effective.authority.incarnationId
    || after.authority.incarnationId !== effective.authority.incarnationId) {
    throw new Error("Live projection authority transition is incompatible.");
  }
  // Snapshot validation stays with the Step 6B codec; the semantic boundary
  // below also accepts detached prepared roots before authority acceptance.
  const beforeVisible = project_authority_snapshot(before, effective);
  const afterVisible = project_authority_snapshot(after, effective);
  return project_locus_live_transition_internal(authority, effective,
    beforeVisible.system === null ? undefined : decode_hosted_root(beforeVisible.system.interactions),
    afterVisible.system === null ? undefined : decode_hosted_root(afterVisible.system.interactions));
}

const projected_registry_digests = new WeakMap<LocusEffectiveProjection, string>();

export function projected_registry_digest(effective: LocusEffectiveProjection): string {
  const owned = is_locus_effective_projection_internal(effective);
  const cached = owned ? projected_registry_digests.get(effective) : undefined;
  if (cached !== undefined) return cached;
  const digest = prepare_projected_registry_digest(effective);
  // Cache only successfully verified evidence. Derived topology subsets and
  // caller-created lookalikes retain the complete computation on every use.
  if (owned) projected_registry_digests.set(effective, digest);
  return digest;
}

function prepare_projected_registry_digest(effective: LocusEffectiveProjection): string {
  const bindings: HostedRegistryBinding[] = effective.libraries.map((entry) => Object.freeze({
    name: entry.name, mode: entry.mode, schema: HsonSchema.fromHson(entry.schema), identity: Object.freeze({}),
    ...(entry.validation === undefined ? {} : { validation: entry.validation }),
  }));
  if (effective.hasSystemFeature("interactions")) bindings.push(Object.freeze({
    name: INTERACTION_RESERVED_LIBRARY_TRANSPORT_NAME, scope: "hson-internal", mode: "data-object",
    schema: interaction_schema_internal(), identity: Object.freeze({}),
  }));
  if (bindings.length === 0) return sha256_sync(JSON.stringify({ format: "hson-hosted-registry", libraries: [] }));
  return make_hosted_registry(bindings).digest;
}

/** Prepare the authority-wide representation once, before the graph is accepted. @internal */
export function prepare_locus_live_representation(authority: HostedAggregateCommit) {
  if (!authority.changed) return undefined;
  return authority.topology !== undefined
    ? encode_authoritative_topology_commit(authority)
    : authority.replay.operations.some(entry => entry.scoped !== undefined || entry.flat !== undefined)
      ? encode_authoritative_scoped_commit(authority) : make_portable_aggregate_commit(authority);
}

type LocusLiveRepresentation = ReturnType<typeof prepare_locus_live_representation>;

/** Project one installed transition for a receiving session. */
export function project_locus_live_transition_internal(
  authority: HostedAggregateCommit,
  effective: LocusEffectiveProjection,
  beforeSystemRoot?: HsonNode,
  afterSystemRoot?: HsonNode,
): LocusLiveProjectedEvent {
  return project_prepared_locus_live_transition(authority, prepare_locus_live_representation(authority),
    effective, beforeSystemRoot, afterSystemRoot);
}

/** Project a previously prepared representation while publishing the accepted turn. @internal */
export function project_prepared_locus_live_transition(
  authority: HostedAggregateCommit,
  complete: LocusLiveRepresentation,
  effective: LocusEffectiveProjection,
  beforeSystemRoot?: HsonNode,
  afterSystemRoot?: HsonNode,
): LocusLiveProjectedEvent {
  if (authority.rev !== authority.prevRev + 1
    || authority.authority.logicalMapId !== effective.authority.logicalMapId
    || authority.authority.incarnationId !== effective.authority.incarnationId) {
    throw new Error("Live projection authority transition is incompatible.");
  }
  const includeInteractions = effective.hasSystemFeature("interactions");
  if (includeInteractions && (beforeSystemRoot === undefined || afterSystemRoot === undefined)) {
    throw new Error("Projected interaction state is unavailable.");
  }
  const registryDigest = projected_registry_digest(effective);
  if (complete !== undefined && "topology" in complete && complete.topology !== undefined) {
    const visible = complete.topology.operation.libraries.filter((entry) => effective.includesLibrary(entry.name));
    if (visible.length === 0) return Object.freeze({ kind: "progress", progress: Object.freeze({
      logicalMapId: effective.authority.logicalMapId, incarnationId: effective.authority.incarnationId,
      registryDigest, prevRev: authority.prevRev, rev: authority.rev,
    }) });
    const addedNames = new Set(visible.map((entry) => entry.name));
    const previousRegistryDigest = projected_registry_digest(Object.freeze({ ...effective,
      libraries: Object.freeze(effective.libraries.filter((entry) => !addedNames.has(entry.name))) }));
    const first = visible[0];
    if (first === undefined) throw new Error("Projected topology addition is empty.");
    const accepted = complete.topology.operation.interactionAdds;
    let interactionAdds: typeof accepted;
    if (accepted !== undefined && includeInteractions) {
      const documents = new Set(visible.filter((entry) => entry.mode === "document").map((entry) => entry.name));
      const projected = project_interaction_state_internal(decode_hosted_root(accepted), documents);
      if (interaction_descriptors_from_root(projected_value_from_hson_node(projected)).length > 0) {
        interactionAdds = encode_hosted_root(projected);
      }
    }
    return Object.freeze({ kind: "commit", commit: Object.freeze({
      format: LOCUS_LIVE_PROJECTED_COMMIT_FORMAT, authority: effective.authority,
      previousRegistryDigest, registryDigest, prevRev: authority.prevRev, rev: authority.rev,
      topology: Object.freeze({ library: first.name,
        operation: Object.freeze({ kind: "library-add" as const, libraries: Object.freeze(visible),
          ...(interactionAdds === undefined ? {} : { interactionAdds }) }) }),
      operations: Object.freeze([]),
    }) });
  }
  const operations: PrivateScopedAggregateOperation[] = complete?.operations.filter((entry) =>
    entry.library !== INTERACTION_RESERVED_LIBRARY_TRANSPORT_NAME && effective.includesLibrary(entry.library)) ?? [];
  if (includeInteractions && beforeSystemRoot !== undefined && afterSystemRoot !== undefined && beforeSystemRoot !== afterSystemRoot) {
    const includedDocuments = new Set(effective.libraries.filter((entry) => entry.mode === "document").map((entry) => entry.name));
    const previous = project_interaction_state_internal(beforeSystemRoot, includedDocuments);
    const next = project_interaction_state_internal(afterSystemRoot, includedDocuments);
    if (!canonical_hson_graph_equal(previous, next)) {
      const payload = encode_livemap_replay_transport([Object.freeze({
        kind: "replace", path: Object.freeze([]),
        prev: projected_value_from_hson_node(previous),
        next: projected_value_from_hson_node(next),
      })]).payload;
      operations.push(Object.freeze({ library: INTERACTION_RESERVED_LIBRARY_TRANSPORT_NAME,
        domain: "data", kind: "replace", format: "structural-json", payload }));
    }
  }
  if (operations.length === 0) return Object.freeze({ kind: "progress", progress: Object.freeze({
    logicalMapId: effective.authority.logicalMapId, incarnationId: effective.authority.incarnationId,
    registryDigest, prevRev: authority.prevRev, rev: authority.rev,
  }) });
  return Object.freeze({ kind: "commit", commit: Object.freeze({
    format: LOCUS_LIVE_PROJECTED_COMMIT_FORMAT, authority: effective.authority,
    registryDigest, prevRev: authority.prevRev, rev: authority.rev,
    operations: Object.freeze(operations),
  }) });
}
