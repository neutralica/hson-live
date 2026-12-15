import { is_ordered_projected_object, type OrderedProjectedValue } from "../core/ordered-projected-value.js";
import type { InteractionTiming } from "../types/interaction.descriptor.types.js";

// Larger timeouts may be clamped to 1 ms by a host timer implementation.
export const MAX_EVENT_TIMING_MS = 2_147_483_647;

export function read_interaction_timing(value: unknown): InteractionTiming {
  if (typeof value === "object" && value !== null && !Array.isArray(value) && Reflect.ownKeys(value).length === 2) {
    const kind = Object.getOwnPropertyDescriptor(value, "kind");
    const duration = Object.getOwnPropertyDescriptor(value, "milliseconds");
    const milliseconds: unknown = duration?.value;
    if (kind?.enumerable && (kind.value === "debounce" || kind.value === "throttle") && duration?.enumerable
      && typeof milliseconds === "number" && Number.isInteger(milliseconds) && milliseconds > 0 && milliseconds <= MAX_EVENT_TIMING_MS) {
      return Object.freeze({ kind: kind.value, milliseconds });
    }
  }
  throw new TypeError(`Event timing requires debounce or throttle and an integer duration from 1 to ${MAX_EVENT_TIMING_MS} milliseconds.`);
}

export function read_ordered_interaction_timing(value: OrderedProjectedValue): InteractionTiming {
  if (!is_ordered_projected_object(value)) throw new TypeError("Canonical Event timing must be an object.");
  return read_interaction_timing(Object.fromEntries(value.entries));
}

/** State for one realized attachment. The owner provides capture, dispatch and teardown. */
export function make_event_timing(timing: InteractionTiming) {
  let next = 0;
  let latest = 0;
  let deadline = 0;
  let pending: { timeout?: ReturnType<typeof setTimeout> } | undefined;
  const cancel = () => {
    const previous = pending;
    pending = undefined;
    if (previous?.timeout !== undefined) clearTimeout(previous.timeout);
  };
  return {
    begin(captureSuppressed = false) {
      const now = performance.now();
      if (!captureSuppressed && timing.kind === "throttle" && now < deadline) return undefined;
      return { ordinal: ++next, at: now };
    },
    /** True dispatches synchronously. Debounce delivers only the latest valid capture. */
    select<T>(occurrence: Readonly<{ ordinal: number; at: number }>, capture: T, dispatch: (capture: T) => void): boolean {
      const now = performance.now();
      if (timing.kind === "throttle") {
        if (now < deadline) return false;
        deadline = now + timing.milliseconds;
        return true;
      }
      // An operand getter can reenter with a later native occurrence before
      // this capture finishes. An older capture cannot replace that selection.
      if (occurrence.ordinal <= latest) return false;
      latest = occurrence.ordinal;
      cancel();
      const selected: NonNullable<typeof pending> = {};
      pending = selected;
      const remaining = Math.max(0, Math.ceil(occurrence.at + timing.milliseconds - now));
      selected.timeout = setTimeout(() => {
        if (pending !== selected) return;
        pending = undefined;
        dispatch(capture);
      }, remaining);
      return false;
    },
    pending: () => pending !== undefined,
    cancel,
  };
}
