import type { LiveMap, LiveMapSnapshot } from "../../types/livemap.types.js";
import { restore_livemap_from_snapshot_internal } from "./livemap.authored-libraries.js";

/** Install one detached complete aggregate snapshot into a fresh runtime domain. */
export function install_libraries_snapshot(snapshot: LiveMapSnapshot): Readonly<{ map: LiveMap }> {
  return Object.freeze({ map: restore_livemap_from_snapshot_internal(snapshot) });
}
