import { required_reads } from "../../internal/required-reads.js";
import { require_data_location, type DataLocationCheck } from "./livemap.data-refinement.js";
// handle-api.ts

import type { JsonValue } from "../../core/types.js";
import type { DataValueRead } from "../../core/data-value.types.js";
import type {
  LiveMapCore,
  LiveMapDisposer,
  LiveMapPathHandle,
  LiveMapPathKind,
  LivePath,
} from "../../types/livemap.types.js";
import { must_ordered_projected_value, must_live_path } from "./livemap.guard.js";
import { make_livemap_array_api } from "./livemap.handle-array.js";
import { make_livemap_object_api } from "./livemap.handle-object.js";
import { clone_live_path } from "./livemap.path.js";
import { livemap_projected_propagation } from "./livemap.projected-propagation.js";
import { hson_data_text_from_value } from "../data/hson-data-hson.js";


type LiveMapPathHandleCore = Pick<LiveMapCore<JsonValue | undefined>, "snap" | "at" | "set" | "replace" | "setMany" | "delete" | "feed" | "splice" | "rev">;

const projectedLocations = new WeakSet<object>();

/** Exact-object evidence for a data location created by LiveMap. @internal */
export function is_livemap_projected_location(value: unknown): boolean {
  return typeof value === "object" && value !== null && projectedLocations.has(value);
}

/**
 * Create a small ergonomic handle for one projected LiveMap path.
 *
 * The handle copies the path once at creation time. That keeps the handle stable
 * even if a caller passed a mutable array and later changes it at runtime.
 *
 * `update` is deliberately just read/compute/set. It does not introduce
 * derived state, async lifecycle, patch/merge semantics, or batching.
 *
 * `set` requires the handle path to resolve and assigns primitives, arrays,
 * and null exactly; plain objects are shallow child writes that preserve
 * unspecified siblings. `replace` is exact replacement at the handle path with
 * replace-shaped commit ops. `setMany`
 * writes object properties below the handle path without removing unspecified
 * siblings. None of these imply array append, array insert, or deep merge.
 *
 * `delete` delegates to Core delete for this handle path. Delete is distinct
 * from setting undefined because undefined is not a JSON value.
 */
export function make_livemap_path_handle<TValue = JsonValue | undefined>(
  core: LiveMapPathHandleCore,
  path: LivePath,
  watch: (listener: (next: TValue) => void) => LiveMapDisposer,
  check?: DataLocationCheck,
): LiveMapPathHandle<TValue> {
  const handlePath = must_live_path(path);
  const read = () => check?.() === false ? undefined : core.snap(handlePath);
  const projected = livemap_projected_propagation(core);
  // Shape helpers already require this capability; setters use the same exact path.
  if (projected === undefined) throw new Error("LiveMap object helper has no projected propagation capability.");
  const checkedAuthority = {
    ...projected,
    read: (path: LivePath) => check?.() === false ? undefined : projected.read(path),
    snap: (path: LivePath) => check?.() === false ? undefined : projected.snap(path),
    kind: (path: LivePath) => check?.() === false ? "missing" as const : projected.kind(path),
    keys: (path: LivePath) => check?.() === false ? undefined : projected.keys(path),
    arrayRange: (path: LivePath, bounds: (length: number) => readonly [number, number]) => check?.() === false ? undefined : projected.arrayRange(path, bounds),
    length: (path: LivePath) => check?.() === false ? undefined : projected.length(path),
  };
  const objectApi = make_livemap_object_api<TValue>(core, handlePath, checkedAuthority);
  const arrayApi = make_livemap_array_api<TValue>(core, handlePath, checkedAuthority);
  const currentKind = (): LiveMapPathKind => checkedAuthority.kind(handlePath);
  const refine = (kind: "present" | "object" | "array" | "scalar") =>
    make_livemap_path_handle<TValue>(core, handlePath, watch, () => check?.() !== false
      && (kind === "present" ? projected.kind(handlePath) !== "missing" : projected.kind(handlePath) === kind));
  const objectCapabilities = omit_object_discriminant(objectApi);
  const arrayCapabilities = omit_array_collisions(arrayApi);

  const hson = () => {
    if (check?.() === false) return undefined;
    const value = livemap_projected_propagation(core)?.read(handlePath);
    return value === undefined ? undefined : hson_data_text_from_value(value);
  };
  const handle = {
    get rev() { return core.rev; },
    path: () => clone_live_path(handlePath),
    snap: () => read() as TValue,
    hson,
    must: required_reads(() => read() as TValue, hson),
    at: ((path: LivePath) => {
      const childPath = [...handlePath, ...must_live_path(path)];
      return make_livemap_path_handle<DataValueRead | undefined>(core, childPath, listener => core.at(childPath).watch(listener), check);
    }) as unknown as LiveMapPathHandle<TValue>["at"],
    set: (value) => projected.commit([{ kind: "set", path: handlePath, value: must_ordered_projected_value(value, handlePath) }]),
    replace: (value) => projected.commit([{ kind: "replace", path: handlePath, value: must_ordered_projected_value(value, handlePath) }]),
    delete: () => core.delete(handlePath),
    update: (updater) => {
      require_data_location(check);
      return projected.commit([{ kind: "set", path: handlePath, value: must_ordered_projected_value(updater(read() as TValue), handlePath) }]);
    },
    kind: currentKind,
    present: () => currentKind() === "missing"
      ? undefined
      : refine("present"),
    asObject: () => currentKind() === "object"
      ? refine("object")
      : undefined,
    asArray: () => currentKind() === "array"
      ? refine("array")
      : undefined,
    asScalar: () => currentKind() === "scalar"
      ? refine("scalar")
      : undefined,
    feed: (listener) => core.feed(handlePath, listener),
    watch: (listener) => watch(next => listener((check === undefined ? next : read()) as TValue)),
    ...(currentKind() === "object" ? { object: Object.freeze(objectCapabilities) } : {}),
    ...(currentKind() === "array" ? { array: Object.freeze(arrayCapabilities) } : {}),
  } as LiveMapPathHandle<TValue>;

  projectedLocations.add(handle);
  return handle;
}


function omit_object_discriminant<TValue>(api: ReturnType<typeof make_livemap_object_api<TValue>>) {
  const { is: _is, ...capabilities } = api;
  return capabilities;
}

function omit_array_collisions<TValue>(api: ReturnType<typeof make_livemap_array_api<TValue>>) {
  const { is: _is, ...capabilities } = api;
  return capabilities;
}
