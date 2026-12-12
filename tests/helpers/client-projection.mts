import type { AuthorityProjectionSnapshot } from "../../src/types/locus.projection.types.ts";
import type { LiveMap, LiveMapLibraryDefinition } from "../../src/types/livemap.types.ts";
import { client_projection_definitions_internal } from "../../src/api/echo/echo.projection.ts";
import { document_authoring } from "../../src/api/livemap/livemap.document.authoring.ts";
import { validate_interaction_state_internal, interaction_schema_internal } from "../../src/api/interactions/interactions.projection.ts";
import { merge_interaction_descriptors } from "../../src/internal/interaction-partitions.ts";
import { INTERACTION_RESERVED_LIBRARY_KEY, INTERACTION_RESERVED_LIBRARY_TRANSPORT_NAME } from "../../src/internal/interaction-storage.ts";
import { ordered_projected_object } from "../../src/core/ordered-projected-value.ts";
import { projected_value_to_hson_root } from "../../src/core/projected-value-graph.ts";
import type { LocusLocalInitializer } from "../../src/types/locus.projection.types.ts";
import type { ClientProjectionInstallation, PortableAggregateSnapshot } from "../../src/api/livemap/livemap.hosted.internal.types.ts";
import { HsonSchema } from "../../src/api/schema/hson-schema.ts";
import { make_livemap_from_canonical_libraries_internal, type CanonicalLibraryDefinition,
  portable_aggregate_inputs_internal } from "../../src/api/livemap/livemap.libraries.ts";
import type { InitialSystemState } from "../../src/api/livemap/livemap.core.ts";
import { decode_hosted_root, HOSTED_MAX_SNAPSHOT_BYTES } from "../../src/api/livemap/livemap.hosted.ts";
import type { DocumentCssRecord } from "../../src/types/document-css.types.ts";
import { admit_authority_projection_snapshot, client_projection_installation_internal,
  bind_client_projection_identity_internal } from "../../src/api/locus/locus.authority-projection-snapshot.ts";
import { admit_locus_local_initializers, install_client_local_initializers_internal, make_locus_application_catalog, retain_client_local_seed_contracts_internal } from "../../src/api/locus/locus.local-initializer.ts";
import { hsonLiveMap } from "../../src/api/livemap/livemap.facade.ts";

/** Internal invariant seam for projection, partition, and reconciliation tests. */
export function client_projection_map(input: Readonly<{
  authority: AuthorityProjectionSnapshot;
  local: Readonly<Record<string, LiveMapLibraryDefinition>>;
  scoped?: true;
}>) {
  const catalog = make_locus_application_catalog(hsonLiveMap.create(), Object.entries(input.local).map(([name, initializer]) =>
    Object.freeze({ name, ownership: "local" as const, initializer })));
  return compose_client_projection_internal(input.authority, Object.freeze([...catalog.local.values()]), input.scoped);
}

/** Canonical local definitions for low-level transport partition tests. */
export function local_initializers(input: Readonly<Record<string, LiveMapLibraryDefinition>>) {
  const catalog = make_locus_application_catalog(hsonLiveMap.create(), Object.entries(input).map(([name, initializer]) =>
    Object.freeze({ name, ownership: "local" as const, initializer })));
  return Object.freeze([...catalog.local.values()]);
}

/** Fixture setup for an owned cut with optional initial local Libraries. */
export function compose_client_projection_internal(
  authority: AuthorityProjectionSnapshot,
  local: readonly LocusLocalInitializer[],
  scoped = false,
): LiveMap {
  const admitted = admit_authority_projection_snapshot(authority, scoped);
  const installation = client_projection_installation_internal(admitted, scoped);
  const { inputs, systems } = client_projection_definitions_internal(installation);
  const map = compose_client_libraries(installation, inputs, systems, local, scoped);
  bind_client_projection_identity_internal(map, admitted, scoped);
  return map;
}

/** Fixture setup for existing portable aggregate controls. */
export function compose_client_portable_aggregate_internal(
  snapshot: PortableAggregateSnapshot,
  local: readonly LocusLocalInitializer[],
  scoped = false,
): LiveMap {
  const admitted = portable_aggregate_inputs_internal(snapshot, scoped);
  return compose_client_libraries(snapshot, [...admitted.inputs], admitted.systems, local, scoped);
}

function compose_client_libraries(
  snapshot: PortableAggregateSnapshot | ClientProjectionInstallation,
  inputs: CanonicalLibraryDefinition[],
  projectedSystems: readonly InitialSystemState[],
  local: readonly LocusLocalInitializer[],
  scoped: boolean,
): LiveMap {
  // Keep the established Library order while admitting each complete seed.
  // The name set below rejects duplicate local and projected names together.
  const initializers = local.flatMap(initializer => admit_locus_local_initializers([initializer]));
  const css: Record<string, DocumentCssRecord> = Object.create(null);
  const names = new Set(inputs.map((entry) => entry.name));
  for (const initializer of initializers) {
    if (names.has(initializer.name)) {
      throw new Error(`Local initializer ${JSON.stringify(initializer.name)} collides with shared state.`);
    }
    const root = decode_hosted_root(initializer.root, HOSTED_MAX_SNAPSHOT_BYTES);
    const schema = HsonSchema.fromHson(initializer.schema);
    names.add(initializer.name);
    inputs.push({ name: initializer.name, family: initializer.mode === "document" ? "document" : "data", root, schema, ...(initializer.quads.length ? { quads: initializer.quads } : {}), ...(initializer.scopes === undefined ? {} : { scopes: initializer.scopes }), ...(initializer.validation === undefined ? {} : { validation: initializer.validation }) });
    if (initializer.css !== undefined) css[initializer.name] = initializer.css;
  }
  if (inputs.length === 0) {
    throw new Error("An action-only client session has no LiveMap; use endpoint-only Echo.");
  }
  const localDescriptors = initializers.flatMap(seed => seed.interactionAdds === undefined ? []
    : validate_interaction_state_internal(decode_hosted_root(seed.interactionAdds, HOSTED_MAX_SNAPSHOT_BYTES)));
  const systems = localDescriptors.length === 0 ? projectedSystems : [{
    key: INTERACTION_RESERVED_LIBRARY_KEY, transportName: INTERACTION_RESERVED_LIBRARY_TRANSPORT_NAME,
    hsonSchema: interaction_schema_internal(),
    root: projected_value_to_hson_root(ordered_projected_object([["descriptors", merge_interaction_descriptors(
      projectedSystems.flatMap(system => validate_interaction_state_internal(system.root)), localDescriptors)]])),
  }];
  const authoring = initializers.some(seed => seed.mode === "document" || seed.validation !== undefined)
    ? document_authoring : undefined;
  const map = make_livemap_from_canonical_libraries_internal(Object.freeze(inputs), systems, snapshot, css, scoped, authoring);
  retain_client_local_seed_contracts_internal(map, initializers);
  return map;
}

/** Exercise full Echo seed capabilities in private fixture setups. */
export function install_test_client_local_initializers(
  map: LiveMap, seeds: readonly LocusLocalInitializer[], assertAcceptance?: () => void,
): void {
  install_client_local_initializers_internal(map, seeds, assertAcceptance, document_authoring);
}
