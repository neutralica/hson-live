import { admit_authority_projection_snapshot, authority_projection_as_client_composition_internal, client_projection_identity_internal } from "../../src/api/locus/locus.authority-projection-snapshot.ts";
import { make_livemap_staged_writer } from "../../src/api/livemap/livemap.staged.ts";
import { prepare_hosted_admitted_libraries_internal } from "../../src/api/livemap/livemap.libraries.ts";
import { capture_hosted_library_sources_internal } from "../../src/api/livemap/livemap.authored-libraries.ts";
import type { LiveMapDefinitions, LiveMapStagedWriter } from "../../src/types/livemap.types.ts";
import type { PreparedLiveMapAuthorityTransition } from "../../src/api/livemap/livemap.authority.ts";
import { internal_livemap_aggregate_authority, type InternalLiveMapAggregateAuthority } from "../../src/api/livemap/livemap.internal.ts";
import type { PortableAggregateSnapshot } from "../../src/api/livemap/livemap.hosted.internal.types.ts";
import type { LiveMapAggregateWrite } from "../../src/api/livemap/livemap.library.ts";
import type { LiveMap } from "../../src/types/livemap.types.ts";
import type { AuthorityProjectionSnapshot, LocusLocalInitializer } from "../../src/types/locus.projection.types.ts";
import type { LocusEffectiveProjection } from "../../src/api/locus/locus.projection.ts";
import { compose_client_projection_internal } from "../../src/api/echo/echo.projection.ts";
import { create_echo_aggregate_replica_capability_internal, type EchoAggregateReplicaCapability } from "../../src/api/echo/echo.aggregate-replica.lifecycle.ts";
import { prepare_locus_live_representation, project_prepared_locus_live_transition } from "../../src/api/locus/locus.live-projection.ts";
import type { HostedAggregateCommit, PortableAggregateCommit, PrivateScopedAggregateCommit } from "../../src/api/livemap/livemap.hosted.ts";
import { acquire_echo_map_management_internal, type EchoMapManagementLease } from "../../src/internal/echo-map-capability.ts";
import { decode_hosted_root } from "../../src/api/livemap/livemap.hosted.ts";
import type { HsonNode } from "../../src/core/types.ts";

/** Current portable state for fixtures that grant access to their complete test registry. */
export function capture_current_test_snapshot(aggregate: InternalLiveMapAggregateAuthority): PortableAggregateSnapshot {
  const registry = aggregate.hostedRegistry();
  const selected = aggregate.captureSelectedHosted(registry.libraries.filter(entry => entry.scope === undefined)
    .map(entry => entry.name), registry.libraries.some(entry => entry.scope === "hson-internal"));
  const byName = new Map(selected.libraries.map(entry => [entry.name, entry]));
  const libraries = registry.libraries.map(entry => {
    const captured = byName.get(entry.name);
    const { name, mode, schema, schemaDigest } = entry;
    if (captured !== undefined) return Object.freeze({ mode, schema, schemaDigest, ...captured });
    if (entry.scope !== "hson-internal" || selected.system === null) throw new Error("Missing current test binding.");
    return Object.freeze({ name, mode, schema, schemaDigest, root: selected.system });
  });
  return Object.freeze({ format: "hson-portable-aggregate-snapshot", revision: selected.revision,
    registry, registryDigest: registry.digest, libraries: Object.freeze(libraries), authority: selected.authority });
}

/** Publish raw fixture instructions through the same pending authority gate as Locus. */
export function publish_test_writes(aggregate: InternalLiveMapAggregateAuthority, writes: readonly LiveMapAggregateWrite[], scoped?: true) {
  return publish_test_transition(aggregate, owner => ({ transition: aggregate.prepareManaged(owner, writes, scoped) }));
}

export function publish_test_stage(map: LiveMap, run: (writer: LiveMapStagedWriter<LiveMap, void>) => void, scoped?: true) {
  const aggregate = internal_livemap_aggregate_authority(map);
  const stage = make_livemap_staged_writer(aggregate);
  try { run(stage.writer); } catch (error) { stage.discard(); throw error; }
  finally { stage.close(); }
  return publish_test_writes(aggregate, stage.writes(), scoped);
}

export function publish_test_topology(map: LiveMap, definitions: LiveMapDefinitions) {
  return publish_test_transition(internal_livemap_aggregate_authority(map), owner =>
    prepare_hosted_admitted_libraries_internal(map, owner, capture_hosted_library_sources_internal(definitions)));
}

function publish_test_transition(aggregate: InternalLiveMapAggregateAuthority, prepare: (owner: object) =>
  Readonly<{ transition: PreparedLiveMapAuthorityTransition; afterInstall?: () => void }>) {
  const owner = Object.freeze({});
  aggregate.claimManagement(owner);
  try {
    const { transition, afterInstall } = prepare(owner);
    try {
      const hosted = aggregate.prepareHostedPublication(transition);
      prepare_locus_live_representation(hosted);
      const release = aggregate.reserve(transition);
      try { return { commit: aggregate.accept(transition, afterInstall).commit, hosted }; }
      finally { release(); }
    } catch (error) {
      // A failed reservation or preparation never publishes the transition.
      try { aggregate.discard(transition); } catch { /* Terminal acceptance already released it. */ }
      throw error;
    }
  } finally { aggregate.releaseManagement(owner); }
}

export function open_test_projected_replica(snapshot: AuthorityProjectionSnapshot, local: readonly LocusLocalInitializer[] = []) {
  return open_test_managed_replica(compose_client_projection_internal(snapshot, local, true));
}

export function project_test_transition(commit: HostedAggregateCommit, effective: LocusEffectiveProjection,
  before?: HsonNode, after?: HsonNode) {
  return project_prepared_locus_live_transition(commit, prepare_locus_live_representation(commit), effective, before, after);
}

const testManagement = new WeakMap<EchoAggregateReplicaCapability, EchoMapManagementLease>();

export function open_test_managed_replica(map: LiveMap, management = acquire_echo_map_management_internal(map)) {
  const replica = create_echo_aggregate_replica_capability_internal(map, management);
  testManagement.set(replica, management);
  return replica;
}

export function receive_test_scoped_successor(replica: EchoAggregateReplicaCapability, input: PrivateScopedAggregateCommit): number {
  const management = testManagement.get(replica);
  if (management !== undefined) {
    const map = replica.map;
    if (map === undefined) throw new Error("Missing test receiver.");
    const assertCurrent = replica.captureManagementFence();
    const aggregate = internal_livemap_aggregate_authority(map);
    return aggregate.replayClientHostedManaged(management.owner, input, aggregate.clientProjection()?.revision, true, assertCurrent).rev;
  }
  return replica.replayHosted({ format: "hson-portable-aggregate-commit", authority: input.authority,
    registryDigest: input.registryDigest, prevRev: input.prevRev, rev: input.rev, operations: input.operations },
    replica.clientProjection()?.revision);
}

export function open_test_ordinary_receiver(map: LiveMap) {
  const management = acquire_echo_map_management_internal(map);
  const replica = open_test_managed_replica(map, management);
  const aggregate = internal_livemap_aggregate_authority(map);
  return {
    replay(input: PortableAggregateCommit) {
      return aggregate.replayClientHostedManaged(management.owner, input,
        aggregate.clientProjection()?.revision, false, replica.captureManagementFence());
    },
    dispose: replica.dispose,
  };
}

export function test_interaction_root(snapshot: PortableAggregateSnapshot): HsonNode | undefined {
  const system = snapshot.libraries.find(entry => entry.name === "@hson/canonical-interactions");
  return system === undefined ? undefined : decode_hosted_root(system.root);
}

/** Present an authorized cut to the same managed restoration used by connected Echo. */
export function restore_test_projected_cut(replica: EchoAggregateReplicaCapability, input: AuthorityProjectionSnapshot) {
  if (replica.map === undefined) throw new Error("Missing test receiver.");
  const assertCurrent = replica.captureRestorationFence();
  const digest = client_projection_identity_internal(replica.map);
  const snapshot = admit_authority_projection_snapshot(input, true);
  if (snapshot.projectionDigest !== digest) throw new Error("Scoped restoration projection is unauthorized.");
  const composition = authority_projection_as_client_composition_internal(snapshot, true);
  assertCurrent();
  replica.restoreHosted(composition, assertCurrent);
}
