import { validate_interaction_state_internal, interaction_schema_internal } from "../interactions/interactions.projection.js";
import { merge_interaction_descriptors } from "../../internal/interaction-partitions.js";
import { INTERACTION_RESERVED_LIBRARY_KEY, INTERACTION_RESERVED_LIBRARY_TRANSPORT_NAME } from "../../internal/interaction-storage.js";
import { ordered_projected_object } from "../../core/ordered-projected-value.js";
import { projected_value_to_hson_root } from "../../core/projected-value-graph.js";
import type { AuthorityProjectionSnapshot } from "../../types/locus.projection.types.js";
import type { LocusLocalInitializer } from "../../types/locus.projection.types.js";
import type { LiveMap } from "../../types/livemap.types.js";
import type { ClientProjectionInstallation, PortableAggregateSnapshot } from "../livemap/livemap.hosted.internal.types.js";
import { HsonSchema } from "../schema/hson-schema.js";
import {
  make_livemap_from_canonical_libraries_internal,
  type CanonicalLibraryDefinition,
  portable_aggregate_inputs_internal,
} from "../livemap/livemap.libraries.js";
import type { InitialSystemState } from "../livemap/livemap.core.js";
import { decode_hosted_root, HOSTED_MAX_SNAPSHOT_BYTES } from "../livemap/livemap.hosted.js";
import { admit_locus_local_initializers, local_initializer_authoring, retain_client_local_seed_contracts_internal } from "../locus/locus.local-initializer.js";
import type { DocumentCssRecord } from "../../types/document-css.types.js";
import {
  admit_authority_projection_snapshot,
  client_projection_installation_internal,
  bind_client_projection_identity_internal,
} from "../locus/locus.authority-projection-snapshot.js";

/** @internal Admit current session composition and construct one fresh client runtime. */
export function compose_client_projection_internal(
  authority: AuthorityProjectionSnapshot,
  local: readonly LocusLocalInitializer[],
  scoped = false,
): LiveMap {
  const admitted = admit_authority_projection_snapshot(authority, scoped);
  const installation = client_projection_installation_internal(admitted, scoped);
  const { inputs, systems } = projection_definitions(installation);
  const map = compose_client_libraries(installation, inputs, systems, local, scoped);
  bind_client_projection_identity_internal(map, admitted, scoped);
  return map;
}

/** Make a fresh authoritative partition before independently owned seeds are installed. @internal */
export function install_client_projection_internal(installation: ClientProjectionInstallation, scoped: boolean): LiveMap {
  const { inputs, systems } = projection_definitions(installation);
  return make_livemap_from_canonical_libraries_internal(inputs, systems, installation, undefined, scoped);
}

function projection_definitions(installation: ClientProjectionInstallation) {
  const inputs: CanonicalLibraryDefinition[] = [];
  const systems: InitialSystemState[] = [];
  for (const entry of installation.libraries) {
    const { name, mode, schema, root, validation, scopes, quads } = entry;
    if (entry.scope === "hson-internal") {
      systems.push({ key: INTERACTION_RESERVED_LIBRARY_KEY, transportName: name, root, hsonSchema: schema });
    } else {
      inputs.push({ name, family: mode === "document" ? "document" : "data", schema, root,
        ...(validation === undefined ? {} : { validation }),
        ...(scopes === undefined ? {} : { scopes }),
        ...(quads === undefined ? {} : { quads }) });
    }
  }
  return { inputs, systems };
}

/** Construct one composed client map from portable and canonical local material. @internal */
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
  const map = make_livemap_from_canonical_libraries_internal(Object.freeze(inputs), systems, snapshot, css, scoped, local_initializer_authoring(initializers));
  retain_client_local_seed_contracts_internal(map, initializers);
  return map;
}
