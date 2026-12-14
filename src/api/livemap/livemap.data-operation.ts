import type { JsonValue } from "../../core/types.js";
import type { OrderedProjectedObject, OrderedProjectedValue } from "../../core/ordered-projected-value.js";
import { materialize_projected_value } from "../../core/projected-value-materialization.js";
import type { LiveMapDataOp, LiveMapMoveOp, LiveMapRenameOp, LiveMapSpliceOp, LivePath } from "../../types/livemap.types.js";

type ProjectedSetOrReplaceOp = Readonly<{
  path: LivePath;
  prev: OrderedProjectedValue | undefined;
  next: OrderedProjectedValue;
}> & (Readonly<{ kind: "set"; before?: string }> | Readonly<{ kind: "replace" }>);

type ProjectedDeleteOp = Readonly<{
  kind: "delete";
  path: LivePath;
  prev: OrderedProjectedValue | undefined;
  next: undefined;
}>;

type ProjectedSpliceOp = Readonly<{
  kind: "splice";
  path: LivePath;
  start: number;
  removed: readonly OrderedProjectedValue[];
  inserted: readonly OrderedProjectedValue[];
  prev: readonly OrderedProjectedValue[];
  next: readonly OrderedProjectedValue[];
}>;

type ProjectedRenameOp = Readonly<{
  kind: "rename";
  path: LivePath;
  from: string;
  to: string;
  prev: OrderedProjectedObject;
  next: OrderedProjectedObject;
}>;

type ProjectedMoveOp = Readonly<{
  kind: "move";
  path: LivePath;
  from: number;
  to: number;
  prev: readonly OrderedProjectedValue[];
  next: readonly OrderedProjectedValue[];
}>;

export type LiveMapProjectedDataOp =
  | ProjectedSetOrReplaceOp
  | ProjectedDeleteOp
  | ProjectedSpliceOp
  | ProjectedRenameOp
  | ProjectedMoveOp;

export function materialize_livemap_projected_op(op: LiveMapProjectedDataOp): LiveMapDataOp {
  if (op.kind === "delete") {
    return Object.freeze({
      kind: op.kind,
      path: Object.freeze([...op.path]),
      prev: materialize_optional(op.prev),
      next: undefined,
    });
  }
  if (op.kind === "splice") {
    const splice: LiveMapSpliceOp = Object.freeze({
      kind: op.kind,
      path: Object.freeze([...op.path]),
      start: op.start,
      removed: Object.freeze(op.removed.map(materialize_projected_value)),
      inserted: Object.freeze(op.inserted.map(materialize_projected_value)),
      prev: materialize_projected_value(op.prev),
      next: materialize_projected_value(op.next),
    });
    return splice;
  }
  if (op.kind === "rename") {
    const rename: LiveMapRenameOp = Object.freeze({
      kind: op.kind,
      path: Object.freeze([...op.path]),
      from: op.from,
      to: op.to,
      prev: materialize_projected_value(op.prev),
      next: materialize_projected_value(op.next),
    });
    return rename;
  }
  if (op.kind === "move") {
    const move: LiveMapMoveOp = Object.freeze({
      kind: op.kind,
      path: Object.freeze([...op.path]),
      from: op.from,
      to: op.to,
      prev: materialize_projected_value(op.prev),
      next: materialize_projected_value(op.next),
    });
    return move;
  }
  return Object.freeze({
    kind: op.kind,
    path: Object.freeze([...op.path]),
    prev: materialize_optional(op.prev),
    next: materialize_projected_value(op.next),
    ...(op.kind === "set" && op.before !== undefined ? { before: op.before } : {}),
  });
}

function materialize_optional(value: OrderedProjectedValue | undefined): JsonValue | undefined {
  return value === undefined ? undefined : materialize_projected_value(value);
}
