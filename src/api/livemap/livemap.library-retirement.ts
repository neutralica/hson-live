import { deliver_livemap_observers } from "./livemap.observer-delivery.js";

const LIBRARY_RETIREMENT = new WeakMap<object, Set<() => void>>();
const RETIRED_FACADES = new WeakSet<object>();

/** Observe terminal retirement of one selected Library binding. @internal */
export function observe_library_retirement_internal(value: object, listener: () => void): () => void {
  if (RETIRED_FACADES.has(value)) throw new Error("LiveMap Library binding has retired.");
  const listeners = LIBRARY_RETIREMENT.get(value) ?? new Set<() => void>();
  listeners.add(listener);
  LIBRARY_RETIREMENT.set(value, listeners);
  return () => { listeners.delete(listener); };
}

export function install_facade_retirement(value: object): (() => void) | undefined {
  RETIRED_FACADES.add(value);
  const listeners = LIBRARY_RETIREMENT.get(value);
  LIBRARY_RETIREMENT.delete(value);
  if (listeners === undefined) return undefined;
  return () => {
    try { deliver_livemap_observers([...listeners], listener => {
      if (listeners.has(listener)) listener();
    }, "library-retirement"); }
    finally { listeners.clear(); }
  };
}
