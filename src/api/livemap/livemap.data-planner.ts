import type { HsonNode, JsonValue } from "../../core/types.js";
import { ordered_projected_array_move, ordered_projected_array_splice, ordered_projected_object_rename } from "../../core/ordered-projected-value-mutation.js";
import { is_ordered_projected_object, optional_ordered_projected_value_equal, ordered_projected_value_equal,
  type OrderedProjectedObject, type OrderedProjectedValue } from "../../core/ordered-projected-value.js";
import type { LiveMapDataOp, LivePath } from "../../types/livemap.types.js";
import type { CollectionCommand } from "./livemap.collection-command.js";
import { materialize_livemap_projected_op, type LiveMapProjectedDataOp } from "./livemap.data-operation.js";
import { check_candidate_data_location } from "./livemap.data-refinement.js";
import { kind_live_path, project_live_path, resolve_value_node, set_live_path_from_projected,
  replace_live_path_from_projected, delete_live_path, snap_live_path, keys_live_path, length_live_path, snap_live_array_range } from "./livemap.editor.js";
import { LiveMapProjectedMutationError } from "./livemap.error.js";
import { must_live_path, must_ordered_projected_value, path_kind_error } from "./livemap.guard.js";
import { make_livemap_array_api } from "./livemap.handle-array.js";
import { make_livemap_object_api } from "./livemap.handle-object.js";
import type { LiveMapAggregateWrite } from "./livemap.library.js";
import { append_live_path, clone_live_path, format_live_path } from "./livemap.path.js";
import type { LiveMapProjectedDeleteWrite, LiveMapProjectedMoveWrite, LiveMapProjectedRenameWrite,
  LiveMapProjectedReplaceWrite, LiveMapProjectedSetWrite, LiveMapProjectedSpliceWrite,
  LiveMapProjectedPropagation, LiveMapProjectedPropagationWrite } from "./livemap.projected-propagation.js";
import { is_livemap_projected_identity_target, livemap_projected_identity_has_at_or_below,
  type LiveMapProjectedIdentityOverlay } from "./livemap.projected.identity.js";

type LiveMapConstructiveSetWriteOp = Readonly<{
  kind: "constructive-set";
  path: LivePath;
  value: OrderedProjectedObject;
}>;

type LiveMapProjectedSetWriteOp = LiveMapProjectedSetWrite & Readonly<{ before?: string }>;
/** Exact root assignment that retains the living map's identity epoch. */
type LiveMapRootAssignmentWriteOp = Readonly<{
  kind: "root-assignment";
  path: readonly [];
  value: OrderedProjectedValue;
}>;
type LiveMapProjectedReplaceWriteOp = LiveMapProjectedReplaceWrite;
type LiveMapProjectedDeleteWriteOp = LiveMapProjectedDeleteWrite;
type LiveMapProjectedSpliceWriteOp = LiveMapProjectedSpliceWrite;
type LiveMapProjectedRenameWriteOp = LiveMapProjectedRenameWrite;
type LiveMapProjectedMoveWriteOp = LiveMapProjectedMoveWrite;

export type LiveMapCoreWriteOp =
  | LiveMapProjectedSetWriteOp
  | LiveMapRootAssignmentWriteOp
  | LiveMapProjectedReplaceWriteOp
  | LiveMapProjectedDeleteWriteOp
  | LiveMapProjectedSpliceWriteOp
  | LiveMapProjectedRenameWriteOp
  | LiveMapProjectedMoveWriteOp
  | LiveMapConstructiveSetWriteOp;


/** Run the established helpers over the progressively updated candidate. */
function plan_collection_command(root: HsonNode, path: LivePath, command: CollectionCommand): readonly LiveMapProjectedPropagationWrite[] {
  let writes: readonly LiveMapProjectedPropagationWrite[] = [];
  const authority: LiveMapProjectedPropagation<void> = {
    read: path => project_live_path(root, path),
    snap: path => snap_live_path(root, path),
    kind: path => kind_live_path(root, path),
    keys: path => keys_live_path(root, path),
    length: path => length_live_path(root, path),
    arrayRange: (path, bounds) => snap_live_array_range(root, path, bounds),
    commit: ops => { writes = ops; },
  };
  if (command.collection === "array") {
    const api = make_livemap_array_api<JsonValue, void>({} as never, path, authority);
    Reflect.apply(api[command.method], undefined, command.args);
  } else {
    const api = make_livemap_object_api<JsonValue, void>({} as never, path, authority);
    Reflect.apply(api[command.method], undefined, command.args);
  }
  return writes;
}

export function aggregate_write_ops(
  write: Extract<LiveMapAggregateWrite, { kind: "set" | "set-key" | "replace" | "delete" | "splice" | "rename" | "move" | "collection" | "assert-data-location" }>,
  root: HsonNode,
): readonly LiveMapCoreWriteOp[] {
  const path = clone_live_path(must_live_path(write.target.path));
  if (write.kind === "assert-data-location") {
    check_candidate_data_location({ path, expected: write.expected }, kind_live_path(root, path));
    return [];
  }
  if (write.kind === "collection") {
    return plan_collection_command(root, path, write.command).flatMap(op => aggregate_write_ops({
      ...op, target: { ...write.target, path: op.path },
    }, root));
  }
  if (write.kind === "set-key") {
    if (kind_live_path(root, path) !== "object") throw new Error(`LiveMap set-key path is not an object: ${format_live_path(path)}`);
    return [Object.freeze({ kind: "set" as const, path: [...path, write.key], value: write.value })];
  }
  if (write.kind === "set") {
    return write_ops_from_set(path, write.value, root);
  }
  if (write.kind === "replace") {
    return [Object.freeze({
      kind: "replace" as const,
      path,
      value: must_ordered_projected_value(write.value, path),
    })];
  }
  if (write.kind === "splice") {
    return [Object.freeze({
      kind: "splice" as const,
      path,
      start: write.start,
      deleteCount: write.deleteCount,
      items: write.items,
    })];
  }
  if (write.kind === "rename") {
    return [Object.freeze({ kind: "rename" as const, path, from: write.from, to: write.to })];
  }
  if (write.kind === "move") {
    return [Object.freeze({ kind: "move" as const, path, from: write.from, to: write.to })];
  }
  return [Object.freeze({ kind: "delete" as const, path })];
}

export function must_core_array_value(value: OrderedProjectedValue | undefined, path: LivePath): readonly OrderedProjectedValue[] {
  if (!Array.isArray(value)) throw path_kind_error(path, "array");
  return value;
}

function must_core_object_value(value: OrderedProjectedValue | undefined, path: LivePath): OrderedProjectedObject {
  if (!is_ordered_projected_object(value)) throw path_kind_error(path, "object");
  return value;
}

function must_core_move_index(
  value: readonly OrderedProjectedValue[],
  path: LivePath,
  index: number,
  role: "source" | "destination",
): void {
  if (Number.isSafeInteger(index) && index >= 0 && index < value.length) return;
  throw new LiveMapProjectedMutationError(
    role === "source" ? "INVALID_ARRAY_MOVE_SOURCE" : "INVALID_ARRAY_MOVE_DESTINATION",
    "move",
    path,
    `${role} index ${String(index)} does not resolve in the staged array`,
  );
}

/**
 * Normalize public `set` into internal write intents.
 *
 * Plain object values at an existing object endpoint become constructive child
 * writes, including at the root. Other values stay as direct endpoint writes:
 * root assignments use a same-epoch intent, while child assignments use `set`.
 */
function write_ops_from_set(path: LivePath, value: unknown, root: HsonNode): readonly LiveMapCoreWriteOp[] {
  const projectedValue = must_ordered_projected_value(value, path);
  const kind = kind_live_path(root, path);
  if (kind === "missing") throw new Error(`LiveMap set path does not resolve: ${format_live_path(path)}`);
  if (is_ordered_projected_object(projectedValue) && kind === "object") {
    return [{ kind: "constructive-set", path, value: projectedValue }];
  }
  // Equal ordinary assignment is an identity no-op; explicit replace retains its intent.
  if (optional_ordered_projected_value_equal(project_live_path(root, path), projectedValue)) return [];
  return path.length === 0 ? [{ kind: "root-assignment", path: [], value: projectedValue }]
    : [{ kind: "set", path, value: projectedValue }];
}

export type LiveMapPlannedOps = Readonly<{
  ops: readonly LiveMapDataOp[];
  effects: readonly LiveMapProjectedDataOp[];
}>;

/**
 * The existing aggregate planner edits its caller-owned private graph in place.
 * Only selected endpoints/containers become ordered scratch or immutable evidence.
 * Physical container replacement never changes the authored semantic operation.
 */
export function plan_write_ops(
  candidate: HsonNode,
  writeOps: readonly LiveMapCoreWriteOp[],
  overlay?: LiveMapProjectedIdentityOverlay,
  retainAcceptedIdentityIntent = false,
): LiveMapPlannedOps {
  const effects: LiveMapProjectedDataOp[] = [];
  for (const op of writeOps) {
    if (op.kind === "constructive-set") {
      effects.push(...plan_constructive_set_write_op(candidate, op));
      continue;
    }
    if (op.kind === "splice") {
      const current = must_resolved_projected_value("set", op.path, project_live_path(candidate, op.path));
      const result = ordered_projected_array_splice(current, [], op.start, op.deleteCount, op.items);
      const next = must_core_array_value(result.value, op.path);
      // Splice retains its array identity; only removed eligible children can retire.
      const acceptedIdentityIntent = retainAcceptedIdentityIntent && result.removed.some((_item, index) => {
        const endpoint = resolve_value_node(candidate, [...op.path, op.start + index]);
        return endpoint !== undefined && is_livemap_projected_identity_target(endpoint);
      });
      replace_live_path_from_projected(candidate, op.path, next, true, current);
      if (ordered_projected_value_equal(current, next)
        && !acceptedIdentityIntent
        && !(op.deleteCount > 0 && overlay !== undefined
          && result.removed.some((_item, index) => livemap_projected_identity_has_at_or_below(overlay, [...op.path, op.start + index])))) continue;
      effects.push(Object.freeze({ kind: "splice", path: clone_live_path(op.path),
        start: op.start, removed: result.removed, inserted: op.items,
        prev: must_core_array_value(current, op.path), next }));
      continue;
    }
    if (op.kind === "rename") {
      const current = must_core_object_value(project_live_path(candidate, op.path), op.path);
      if (!current.entries.some(([key]) => key === op.from)) {
        throw new LiveMapProjectedMutationError("OBJECT_RENAME_SOURCE_NOT_FOUND", "rename", op.path,
          `source key ${JSON.stringify(op.from)} is not an own entry`);
      }
      if (op.from === op.to) continue;
      const next = must_core_object_value(ordered_projected_object_rename(current, [], op.from, op.to), op.path);
      replace_live_path_from_projected(candidate, op.path, next, true, current);
      effects.push(Object.freeze({ kind: "rename", path: clone_live_path(op.path),
        from: op.from, to: op.to, prev: current, next }));
      continue;
    }
    if (op.kind === "move") {
      const current = must_core_array_value(project_live_path(candidate, op.path), op.path);
      must_core_move_index(current, op.path, op.from, "source");
      must_core_move_index(current, op.path, op.to, "destination");
      if (op.from === op.to) continue;
      const next = must_core_array_value(ordered_projected_array_move(current, [], op.from, op.to), op.path);
      replace_live_path_from_projected(candidate, op.path, next, true, current);
      effects.push(Object.freeze({ kind: "move", path: clone_live_path(op.path),
        from: op.from, to: op.to, prev: current, next }));
      continue;
    }
    if (op.kind === "root-assignment" || op.kind === "replace") {
      const endpoint = retainAcceptedIdentityIntent && op.kind === "replace"
        ? resolve_value_node(candidate, op.path) : undefined;
      const acceptedIdentityIntent = endpoint !== undefined && is_livemap_projected_identity_target(endpoint);
      const edit = replace_live_path_from_projected(candidate, op.path, op.value);
      const current = must_resolved_projected_value(op.kind === "replace" ? "replace" : "set", op.path, edit.prev);
      if (ordered_projected_value_equal(current, op.value)
        && !acceptedIdentityIntent
        && !(op.kind === "replace" && overlay !== undefined
          && livemap_projected_identity_has_at_or_below(overlay, op.path))) continue;
      effects.push(Object.freeze({ kind: op.kind === "root-assignment" ? "set" : "replace",
        path: clone_live_path(op.path), prev: current, next: op.value }));
      continue;
    }
    if (op.kind === "set") {
      const edit = set_live_path_from_projected(candidate, op.path, op.value, op.before);
      if (!edit.changed) continue;
      effects.push(Object.freeze({ kind: "set", path: clone_live_path(op.path), prev: edit.prev, next: op.value,
        ...(op.before === undefined ? {} : { before: op.before }) }));
      continue;
    }
    const current = must_resolved_projected_value("delete", op.path, project_live_path(candidate, op.path));
    delete_live_path(candidate, op.path);
    effects.push(Object.freeze({ kind: "delete", path: clone_live_path(op.path), prev: current, next: undefined }));
  }
  const frozenEffects = Object.freeze(effects);
  return Object.freeze({ ops: Object.freeze(frozenEffects.map(materialize_livemap_projected_op)), effects: frozenEffects });
}

function plan_constructive_set_write_op(
  root: HsonNode,
  op: LiveMapConstructiveSetWriteOp,
): readonly LiveMapProjectedDataOp[] {
  if (kind_live_path(root, op.path) !== "object") {
    throw new Error(`LiveMap set path is not an object: ${format_live_path(op.path)}`);
  }
  const ops: LiveMapProjectedDataOp[] = [];
  // Shallow assignment, in submitted order; nested objects are endpoints.
  for (const [key, value] of op.value.entries) {
    const childPath = append_live_path(op.path, key);
    const edit = set_live_path_from_projected(root, childPath, value);
    if (!edit.changed) continue;
    ops.push(Object.freeze({ kind: "set", path: childPath, prev: edit.prev, next: value }));
  }
  return Object.freeze(ops);
}

function must_resolved_projected_value(
  action: "delete" | "replace" | "set",
  path: LivePath,
  value: OrderedProjectedValue | undefined,
): OrderedProjectedValue {
  if (value !== undefined) return value;
  throw new Error(`LiveMap ${action} path does not resolve: ${format_live_path(path)}`);
}

/** Compile one already-admitted replay operation into carrier-native planning. */
export function write_op_from_projected_effect(op: LiveMapProjectedDataOp): Exclude<LiveMapCoreWriteOp, LiveMapConstructiveSetWriteOp> {
  if (op.kind === "set" && op.path.length === 0) {
    const assignment: LiveMapRootAssignmentWriteOp = {
      kind: "root-assignment", path: [], value: op.next,
    };
    return Object.freeze(assignment);
  }
  if (op.kind === "delete") {
    return Object.freeze({ kind: "delete", path: clone_live_path(op.path) });
  }
  if (op.kind === "splice") {
    return Object.freeze({
      kind: "splice",
      path: clone_live_path(op.path),
      start: op.start,
      deleteCount: op.removed.length,
      items: op.inserted,
    });
  }
  if (op.kind === "rename") {
    return Object.freeze({
      kind: op.kind,
      path: clone_live_path(op.path),
      from: op.from,
      to: op.to,
    });
  }
  if (op.kind === "move") {
    return Object.freeze({
      kind: op.kind,
      path: clone_live_path(op.path),
      from: op.from,
      to: op.to,
    });
  }
  return Object.freeze({
    kind: op.kind,
    path: clone_live_path(op.path),
    value: op.next,
    ...(op.kind === "set" && op.before !== undefined ? { before: op.before } : {}),
  });
}
