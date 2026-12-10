import type {
  LiveMap, LiveMapDefinitions, LiveMapDefinitionCandidates, LiveMapKnownDefinitions, LiveMapDefinitionsCheck,
} from "../../types/livemap.types.js";
import { admit_public_livemap_definitions, make_livemap_from_admitted_libraries_internal } from "./livemap.libraries.js";
import type { DocumentAuthoring } from "./livemap.document.authoring.js";
import { read_live_map_authoring, type LiveMapAuthoring } from "./livemap.authoring-capability.js";

/** Admit the complete registry before making its owner observable. @internal */
export function create_live_map<T extends LiveMapDefinitionCandidates>(
  definitions: T | undefined, capability: LiveMapAuthoring | undefined, defaultAuthoring?: DocumentAuthoring,
): LiveMap<LiveMapKnownDefinitions<T>> {
  const authoring = capability === undefined ? defaultAuthoring : read_live_map_authoring(capability);
  const captured = admit_public_livemap_definitions(definitions === undefined ? {} : definitions, false, authoring);
  return make_livemap_from_admitted_libraries_internal(captured.definitions, [], undefined, captured.css, authoring, captured.queries) as LiveMap<LiveMapKnownDefinitions<T>>;
}

/** Bind the documented full-entrypoint default. @internal */
export function live_map_creation(defaultAuthoring: DocumentAuthoring) {
  function create(definitions?: undefined, capability?: LiveMapAuthoring): LiveMap<{}>;
  function create<const T extends LiveMapDefinitions>(definitions: T & LiveMapDefinitionsCheck<NoInfer<T>>, capability?: LiveMapAuthoring): LiveMap<LiveMapKnownDefinitions<T>>;
  function create<const T extends LiveMapDefinitionCandidates>(definitions: T & LiveMapDefinitionsCheck<NoInfer<T>>, capability?: LiveMapAuthoring): LiveMap<LiveMapKnownDefinitions<T>>;
  function create<const T extends LiveMapDefinitionCandidates>(definitions?: T, capability?: LiveMapAuthoring): LiveMap<LiveMapKnownDefinitions<T>> {
    return create_live_map(definitions, capability, defaultAuthoring);
  }

  return create;
}
