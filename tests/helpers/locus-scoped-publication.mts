import { require_interaction_system_internal } from "../../src/internal/interaction-storage.js";
import type { LiveMap } from "../../src/types/livemap.types.js";
import type { PreparedLiveMapAuthorityTransition } from "../../src/api/livemap/livemap.authority.js";
import { internal_livemap_aggregate_authority } from "../../src/api/livemap/livemap.internal.js";
import { encode_authoritative_scoped_commit } from "../../src/api/livemap/livemap.hosted.js";
import type { LocusEffectiveProjection } from "../../src/api/locus/locus.projection.js";
import { projected_registry_digest } from "../../src/api/locus/locus.live-projection.js";
import { project_test_transition } from "./authority-current.mts";

/** Exercise actual pending publication against an optional fixture grant. */
export function prepare_locus_scoped_commit_internal(map: LiveMap,
  transition: PreparedLiveMapAuthorityTransition, effective?: LocusEffectiveProjection) {
  const aggregate = internal_livemap_aggregate_authority(map);
  aggregate.assertPrepared(transition);
  const commit = aggregate.prepareHostedPublication(transition), position = aggregate.hostedPosition();
  if (commit.prevRev !== position.revision || commit.rev !== commit.prevRev + 1
    || commit.registryDigest !== position.registryDigest
    || commit.authority.logicalMapId !== position.authority.logicalMapId
    || commit.authority.incarnationId !== position.authority.incarnationId) {
    throw new Error("Scoped preparation requires the current authoritative commit position.");
  }
  if (effective !== undefined && (effective.authority.logicalMapId !== commit.authority.logicalMapId
    || effective.authority.incarnationId !== commit.authority.incarnationId)) {
    throw new Error("Scoped projection belongs to another authority.");
  }
  if (effective === undefined) {
    const encoded = encode_authoritative_scoped_commit(commit);
    aggregate.assertPrepared(transition);
    return encoded;
  }
  const projected = project_test_transition(commit, effective,
    aggregate.systemRoot(require_interaction_system_internal(aggregate)),
    aggregate.preparedSystemRoot(transition));
  const operations = projected.kind === "commit" ? projected.commit.operations : [];
  aggregate.assertPrepared(transition);
  return Object.freeze({ authority: commit.authority, registryDigest: projected_registry_digest(effective),
    prevRev: commit.prevRev, rev: commit.rev, operationCount: operations.length, operations: Object.freeze(operations) });
}
