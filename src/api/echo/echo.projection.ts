import { nominal_hson_schema } from "../schema/hson-schema.js";
import { INTERACTION_RESERVED_LIBRARY_KEY } from "../../internal/interaction-storage.js";
import type { LiveMap } from "../../types/livemap.types.js";
import type { ClientProjectionInstallation } from "../livemap/livemap.hosted.internal.types.js";
import {
  make_livemap_from_canonical_libraries_internal,
  type CanonicalLibraryDefinition,
} from "../livemap/livemap.libraries.js";
import type { InitialSystemState } from "../livemap/livemap.core.js";

/** Make a fresh authoritative partition before independently owned seeds are installed. @internal */
export function install_client_projection_internal(installation: ClientProjectionInstallation, scoped: boolean): LiveMap {
  const { inputs, systems } = client_projection_definitions_internal(installation);
  return make_livemap_from_canonical_libraries_internal(inputs, systems, installation, undefined, scoped);
}

/** Describe the graph and system inputs of an admitted projection. @internal */
export function client_projection_definitions_internal(installation: ClientProjectionInstallation) {
  const inputs: CanonicalLibraryDefinition[] = [];
  const systems: InitialSystemState[] = [];
  for (const entry of installation.libraries) {
    const { name, mode, schema, root, validation, scopes, quads } = entry;
    if (entry.scope === "hson-internal") {
      systems.push({ key: INTERACTION_RESERVED_LIBRARY_KEY, transportName: name, root, hsonSchema: schema });
    } else {
      inputs.push({ name, family: mode === "document" ? "document" : "data", schema: nominal_hson_schema(schema), root,
        ...(validation === undefined ? {} : { validation }),
        ...(scopes === undefined ? {} : { scopes }),
        ...(quads === undefined ? {} : { quads }) });
    }
  }
  return { inputs, systems };
}
