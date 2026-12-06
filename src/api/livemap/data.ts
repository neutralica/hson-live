import { create_live_map } from "./livemap.creation.js";
import type {
  LiveMap, LiveMapDefinitionCandidates, LiveMapDefinitionsCheck, LiveMapKnownDefinitions,
} from "../../types/livemap.types.js";
import type { LiveMapAuthoring } from "./livemap.authoring-capability.js";

type NativeDataDefinitions = Readonly<Record<string, Extract<LiveMapDefinitionCandidates[string],
  { readonly json: unknown } | { readonly hson: string }>>>;

function create(definitions?: undefined, authoring?: LiveMapAuthoring): LiveMap<{}>;
function create<const T extends NativeDataDefinitions>(definitions: T & LiveMapDefinitionsCheck<NoInfer<T>>): LiveMap<LiveMapKnownDefinitions<T>>;
function create<const T extends LiveMapDefinitionCandidates>(definitions: T & LiveMapDefinitionsCheck<NoInfer<T>>,
  authoring: LiveMapAuthoring): LiveMap<LiveMapKnownDefinitions<T>>;
function create<const T extends LiveMapDefinitionCandidates>(definitions?: T, authoring?: LiveMapAuthoring): LiveMap<LiveMapKnownDefinitions<T>> {
  return create_live_map(definitions, authoring);
}

/** Standalone Library creation with native Data admission available by default. */
export const hsonLiveMap = /* @__PURE__ */ Object.freeze({ create });

export type { LiveMap, LiveMapDefinitions, LiveMapLibraryAdmission } from "../../types/livemap.types.js";
export type { LiveMapAuthoring } from "./livemap.authoring-capability.js";
