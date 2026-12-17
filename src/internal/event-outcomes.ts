import { hson_data_value, type HsonDataValue } from "../api/data/hson-data.js";
import type { ObserveListenerRetirement } from "../api/livetree/managers/listener-builder.js";
import { is_ordered_projected_object, ordered_projected_array, ordered_projected_object, type OrderedProjectedValue } from "../core/ordered-projected-value.js";
import { ordered_projected_value_at, type OrderedProjectedPath } from "../core/ordered-projected-value-mutation.js";
import type { AuthoredEventOutcomeName } from "../core/authored-event-names.js";
import type { LocalActionResult } from "../types/local-action.types.js";
import type { PartReference } from "./part-placeholder.js";

export const EVENT_OUTCOME_ROOTS = ["args", "result", "settlement"] as const;
export type EventOutcomeRoot = typeof EVENT_OUTCOME_ROOTS[number];
export type EventOutcomeScope = Readonly<{
  status: AuthoredEventOutcomeName;
  args?: HsonDataValue;
  result?: HsonDataValue;
}>;

export function event_outcome_root(reference: PartReference): EventOutcomeRoot | undefined {
  return reference.namespace === "local" ? EVENT_OUTCOME_ROOTS.find(root => root === reference.name) : undefined;
}

export function event_outcome_lookup(scope: EventOutcomeScope, root: EventOutcomeRoot, path: OrderedProjectedPath): OrderedProjectedValue | undefined {
  if (root === "settlement") {
    return ordered_projected_value_at(ordered_projected_object([["status", scope.status]]), path);
  }
  const source = root === "args" ? scope.args : scope.status === "ok" ? scope.result : undefined;
  let value = source === undefined ? undefined : hson_data_value(source);
  if (root === "args" && Array.isArray(value)) {
    const [index, ...remaining] = path;
    if (index === undefined) {
      if (!value.every(slot => Array.isArray(slot) && slot.length === 1)) return undefined;
      return ordered_projected_array(value.map(slot => slot[0]));
    }
    if (typeof index !== "number") throw new TypeError("Positional Event arguments use numeric member selection.");
    const slot = value[index];
    value = Array.isArray(slot) ? slot[0] : undefined;
    path = remaining;
  }
  for (const key of path) {
    if (value === undefined) break;
    if (typeof key === "number" ? !Array.isArray(value) : !is_ordered_projected_object(value)) {
      throw new TypeError(`Event outcome lookup of ${root} encountered an incompatible Data container.`);
    }
    value = ordered_projected_value_at(value, [key]);
  }
  return value;
}

type TerminalStatus = Exclude<AuthoredEventOutcomeName, "pend">;
type Observation = {
  canDeliver: () => boolean;
  finish: () => boolean;
  deliver: (scope: EventOutcomeScope) => void;
  report: (cause: unknown) => void;
  entered: boolean;
  waiting: boolean;
  args?: HsonDataValue;
};
type ObservationCell = { current?: Observation };

/** One releasable cell for one attempted invocation. No native Event crosses the settlement boundary. */
export function observe_event_invocation(observeRetirement: ObserveListenerRetirement,
  deliver: (scope: EventOutcomeScope) => void, report: (cause: unknown) => void) {
  const cell: ObservationCell = {};
  const lease = observeRetirement(() => { cell.current = undefined; });
  if (lease === undefined) return undefined;
  cell.current = { ...lease, deliver, report, entered: false, waiting: false };
  return {
    onInvoke(args: HsonDataValue | undefined) {
      const observation = cell.current;
      if (observation === undefined || observation.entered) return;
      observation.entered = true;
      observation.args = args;
    },
    onPending() {
      const observation = cell.current;
      if (observation === undefined || !observation.entered || observation.waiting) return;
      observation.waiting = true;
      try {
        if (observation.canDeliver() && cell.current === observation) {
          observation.deliver(Object.freeze({ status: "pend", args: observation.args }));
        }
      }
      catch (cause) { observation.report(cause); }
    },
    follow(settlement: Promise<LocalActionResult>) { follow_local_action(settlement, cell); },
    diagnose(cause: unknown) { cell.current?.report(cause); },
    settle(status: TerminalStatus, result?: HsonDataValue) { settle_event_invocation(cell, status, result); },
    cancel() { release_event_observation(cell); },
  };
}

function settle_event_invocation(cell: ObservationCell, status: TerminalStatus, result?: HsonDataValue): void {
  const observation = cell.current;
  cell.current = undefined;
  if (observation === undefined) return;
  try {
    if (observation.finish() && observation.entered) {
      observation.deliver(Object.freeze({ status, args: observation.args, result: status === "ok" ? result : undefined }));
    }
  } catch (cause) { observation.report(cause); }
}

function follow_local_action(settlement: Promise<LocalActionResult>, cell: ObservationCell): void {
  void settlement.then(result => {
    if (result.ok) settle_event_invocation(cell, "ok", result.result);
    else settle_event_invocation(cell, "fail");
  }, cause => { release_event_observation(cell)?.report(cause); });
}

function release_event_observation(cell: ObservationCell): Observation | undefined {
  const observation = cell.current;
  cell.current = undefined;
  if (observation === undefined) return undefined;
  try { observation.finish(); }
  catch (cause) { observation.report(cause); }
  return observation;
}
