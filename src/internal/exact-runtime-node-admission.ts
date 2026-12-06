import type { LiveMap, LiveMapInput, LiveMapKnownDefinitions } from "../types/livemap.types.js";
import { make_livemap_from_exact_libraries_internal } from "../api/livemap/livemap.authored-libraries.js";

/** Exact construction for internally owned registry state. @internal */
export function admit_exact_runtime_livemap_libraries<const T extends LiveMapInput>(
  libraries: T,
): LiveMap<LiveMapKnownDefinitions<T>> {
  return make_livemap_from_exact_libraries_internal(libraries);
}
