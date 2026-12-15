import { borrowed_listener } from "../../../internal/borrowed-native-listener.js";
import { listener_conveniences } from "../../../internal/listener-conveniences.js";
import type { ListenerBuilder, ListenerSub } from "../../../types/listen.types.js";
import { parse_livetree_authored_event } from "../livetree.actions.js";
import type { LiveTree } from "../livetree.js";
import { inert_livetree_listener, install_livetree_listener, listener_source_aborted } from "../managers/listener-builder.js";

function registerGroup<T>(subjects: readonly T[], attach: (subject: T) => ListenerSub): ListenerSub {
  const subscriptions: ListenerSub[] = [];
  const group: ListenerSub = {
    off(): void {
      // Take a snapshot so reentrant cleanup cannot repeat the same work.
      const pending = subscriptions.splice(0);
      const retry: ListenerSub[] = [];
      let failed = false;
      let firstError: unknown;
      for (const sub of pending) {
        try { sub.off(); }
        catch (error) {
          retry.push(sub);
          if (!failed) { failed = true; firstError = error; }
        }
      }
      subscriptions.push(...retry);
      if (failed) throw firstError;
    },
  };
  try {
    for (const subject of subjects) subscriptions.push(attach(subject));
  } catch (error) {
    try { group.off(); }
    catch { /* Exhaustive cleanup must preserve the registration failure. */ }
    throw error;
  }
  return group;
}

/** Forward one selection operation through the ordinary per-subject builders. @internal */
export function build_selection_listener(trees: readonly LiveTree[]): ListenerBuilder {
  type Configure = (builder: ListenerBuilder) => ListenerBuilder;
  let configuration: Configure[] = [];
  let signal: AbortSignal | undefined;
  const configure = (apply: Configure): ListenerBuilder => {
    configuration.push(apply);
    return api;
  };
  const register = (attach: (builder: ListenerBuilder) => ListenerSub): ListenerSub => {
    // Consume configuration even if a later subject rejects registration.
    const pending = configuration;
    const lifetime = signal;
    configuration = [];
    signal = undefined;
    if (lifetime !== undefined && listener_source_aborted(lifetime)) return inert_livetree_listener;
    return registerGroup(trees, tree => {
      const builder = pending.reduce((builder, apply) => apply(builder), tree.listen);
      return attach(lifetime === undefined ? builder : builder.until(lifetime));
    });
  };

  const api: ListenerBuilder = {
    on: (type, handler) => register(builder => builder.on(type, handler)),
    until(lifetime) { listener_source_aborted(lifetime); signal = lifetime; return api; },
    borrow(name, instance) {
      const pending = configuration;
      const lifetime = signal;
      configuration = [];
      signal = undefined;
      return borrowed_listener(name, lifetime, (type, handler, next) => {
        if (next !== undefined && listener_source_aborted(next)) return inert_livetree_listener;
        return registerGroup(trees, tree => {
          const builder = pending.reduce((configured, apply) => apply(configured), tree.listen);
          if (next !== undefined) builder.until(next);
          return builder.borrow(name, instance).on(type, handler);
        });
      }, listener_source_aborted);
    },
    event(source) {
      const lifetime = signal;
      signal = undefined;
      if (configuration.length !== 0) {
        configuration = [];
        throw new TypeError("listen.event() cannot combine fluent listener options with an authored declaration.");
      }
      if (lifetime !== undefined && listener_source_aborted(lifetime)) return inert_livetree_listener;
      // Resolve every selected action before the first native registration.
      const { listener, bind, matchesOccurrence, occurrence } = parse_livetree_authored_event(source);
      const prepared = trees.map(tree => ({ tree, ...bind(tree) }));
      return registerGroup(prepared, ({ tree, handler, actionOwner }) =>
        install_livetree_listener(tree, listener, handler, { actionOwner, matchesOccurrence, occurrence, signal: lifetime }));
    },
    onCustom: (type, handler) => register(builder => builder.onCustom(type, handler)),
    onCustomDetail: (type, handler) => register(builder => builder.onCustomDetail(type, handler)),
    ...listener_conveniences((event, handler) => register(builder => builder.onCustom(event, handler))),
    get document() { return configure(builder => builder.document); },
    get window() { return configure(builder => builder.window); },
    get element() { return configure(builder => builder.element); },
    once: () => configure(builder => builder.once()),
    passive: () => configure(builder => builder.passive()),
    capture: () => configure(builder => builder.capture()),
    toWindow: () => configure(builder => builder.toWindow()),
    toDocument: () => configure(builder => builder.toDocument()),
    strict: policy => configure(builder => builder.strict(policy)),
    preventDefault: () => configure(builder => builder.preventDefault()),
    stopProp: () => configure(builder => builder.stopProp()),
    stopImmediateProp: () => configure(builder => builder.stopImmediateProp()),
    stopAll: () => configure(builder => builder.stopAll()),
    clearStops: () => configure(builder => builder.clearStops()),
  };
  return api;
}
