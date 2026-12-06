import { receive_test_scoped_successor, open_test_projected_replica } from "./authority-current.mts";
import { capture_semantic_state } from "./semantic-state.mts";
import { make_locus_hosted_projection_policy, normalize_locus_effective_projection } from "../../src/api/locus/locus.projection.ts";
import { capture_selected_authority_projection_snapshot } from "../../src/api/locus/locus.authority-projection-snapshot.ts";
import type { PrivateScopedAggregateCommit } from "../../src/api/livemap/livemap.hosted.ts";
import { projected_registry_digest } from "../../src/api/locus/locus.live-projection.ts";
import { HsonSchema } from "../../src/api/schema/hson-schema.ts";
import { internal_livemap_aggregate_authority } from "../../src/api/livemap/livemap.internal.ts";
import { cut_locus_libraries_internal, type CanonicalLibraryDefinition } from "../../src/api/livemap/livemap.libraries.ts";
import { make_livemap_from_locus_cut_internal } from "../../src/api/livemap/livemap.authored-libraries.ts";
import type { LiveMap, LiveMapCut } from "../../src/types/livemap.types.ts";

/** Supply the same definitions for internal fixture rounds using the production cut admission. */
export function restore_test_semantic_state(source: LiveMap, transform?: (cut: LiveMapCut) => LiveMapCut): LiveMap {
  const state = capture_semantic_state(internal_livemap_aggregate_authority(source));
  const definitions: CanonicalLibraryDefinition[] = state.registry.libraries.flatMap((entry, index) => {
    if (entry.scope !== undefined) return [];
    return [{
      name: entry.name, family: entry.mode === "document" ? "document" : "data",
      root: state.libraries[index]!.root, schema: HsonSchema.fromHson(entry.schema),
      ...(entry.validation === undefined ? {} : { validation: entry.validation }),
    }];
  });
  const cut = cut_locus_libraries_internal(source);
  return make_livemap_from_locus_cut_internal(definitions, {}, transform?.(cut) ?? cut);
}

/** Admit the actual scoped receiving representation for connected replay controls. */
export function make_test_receiving_replica(source: LiveMap) {
  const position = internal_livemap_aggregate_authority(source).hostedPosition();
  const registry = internal_livemap_aggregate_authority(source).hostedRegistry();
  const catalog = registry.libraries.filter(entry => entry.scope === undefined)
    .map(entry => ({ name: entry.name, ownership: "shared" as const }));
  const requested = { libraries: catalog.map(entry => entry.name), systemFeatures: ["interactions"] as const };
  const policy = make_locus_hosted_projection_policy(registry, position.authority, catalog, requested, () => requested);
  const projection = normalize_locus_effective_projection(policy, requested);
  if (projection instanceof Promise) throw Error("Expected synchronous fixture authorization.");
  const replica = open_test_projected_replica(capture_selected_authority_projection_snapshot(source, projection, true));
  if (replica.map === undefined) throw Error("Expected a fixture receiver.");
  const registryDigest = projected_registry_digest(projection);
  return { map: replica.map, replay: (commit: PrivateScopedAggregateCommit) => receive_test_scoped_successor(replica, { ...commit, registryDigest }),
    dispose: replica.dispose };
}
