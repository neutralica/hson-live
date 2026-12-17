import { is_element_listener_target, is_related_listener_target, native_realm_getter, resolve_related_listener_target } from "../../../internal/native-listener-placement.js";
import { borrowed_listener, qualify_borrowed_target, type NativeListenerOperations } from "../../../internal/borrowed-native-listener.js";
import { is_named_native_getter } from "../../../internal/native-getter-proof.js";
import type { HsonNode } from "../../../core/types.js";
import { listener_conveniences } from "../../../internal/listener-conveniences.js";
import { collect_subtree_nodes } from "../utils/subtree-traversal.js";
import { get_el_for_node } from "../utils/node-map-helpers.js";
import { assert_mutation_publication_available } from "../lifecycle/mutation-publication.js";
// listener-builder.ts

import { ListenerBuilder, ListenOpts, MissingPolicy, ListenerSub, ElemMap } from "../../../types/listen.types.js";
import type { InteractionListener, InteractionTiming } from "../../../types/interaction.descriptor.types.js";
import type { EventOccurrenceAccess, EventOccurrencePolicy } from "../../../internal/event-argument-plan.js";
import { make_event_timing } from "../../../internal/event-timing.js";
import type { LiveTree } from "../livetree.js";
import { assert_livetree_node_active, is_livetree_node_disposed } from "../livetree-state.js";
import { disposable_add_for_subject, disposable_remove_for_subject, type DocumentListenerBinding, type LifecycleOwner } from "./lifecycle-registry.js";
import {
  type AttachedTreeSubject,
  type LiveTreeRuntime,
  runtime_for_tree,
  active_subject_for_tree,
  attached_subject_for_tree,
  report_livetree_runtime_failure,
} from "../runtime/livetree-runtime.js";


export type MountedElementListenerSubject = Readonly<{
  kind: "mounted-element";
  owner: AttachedTreeSubject;
  runtime: LiveTreeRuntime;
  element: () => Element | undefined;
}>;
export type NativeListenerSubject = LiveTree | DocumentListenerBinding | MountedElementListenerSubject;

function is_mounted_element(subject: NativeListenerSubject): subject is MountedElementListenerSubject {
  return "kind" in subject && subject.kind === "mounted-element";
}
export function is_document_listener_binding(subject: NativeListenerSubject): subject is DocumentListenerBinding {
  return "kind" in subject && subject.kind === "document";
}
function listener_owner(subject: NativeListenerSubject): LifecycleOwner {
  if (is_document_listener_binding(subject)) return subject;
  if (is_mounted_element(subject)) return subject.owner;
  return attached_subject_for_tree(subject) ?? active_subject_for_tree(subject);
}
function assert_listener_owner(owner: LifecycleOwner): void {
  if ("kind" in owner) owner.assertActive();
  else assert_livetree_node_active(owner, "install listener");
}
function assert_listener_subject(subject: NativeListenerSubject): void {
  if (is_document_listener_binding(subject)) subject.assertActive();
  else if (is_mounted_element(subject)) {
    subject.owner.assertActive();
    assert_mutation_publication_available(subject.owner.resolve()!);
  }
  else assert_mutation_publication_available(active_subject_for_tree(subject));
}

export type ObserveListenerRetirement = (onRetire: () => void) => Readonly<{
  canDeliver: () => boolean;
  finish: () => boolean;
}> | undefined;
type InvokeCaptured<T> = (capture: T, event: Event | undefined, observeRetirement: ObserveListenerRetirement, access: EventOccurrenceAccess) => void;
export type DispatchCapturedEvent = <T>(capture: T, invoke: InvokeCaptured<T>, suffix?: true) => void;
type ListenerInvocation = (event: Event, consumeOnce: () => void, observeRetirement: ObserveListenerRetirement,
  dispatchCaptured: DispatchCapturedEvent, access: EventOccurrenceAccess) => void;

type RegistrationConfig = Readonly<{
  opts: Readonly<Omit<ListenOpts, "passive" | "target"> & Partial<Pick<InteractionListener, "passive" | "target">>>;
  missingPolicy: MissingPolicy;
  preventDefault: boolean;
  stopPropagation: boolean;
  stopImmediatePropagation: boolean;
  actionOwner?: LifecycleOwner;
  onNativeOnce?: () => void;
  onRollbackIncomplete?: () => void;
  isCurrent?: () => boolean;
  canInvoke?: () => boolean;
  canInvokeDeferred?: () => boolean;
  canObserve?: () => boolean;
  timing?: InteractionTiming;
  occurrence?: EventOccurrencePolicy;
  matchesOccurrence?: (event: Event) => boolean;
  signal?: AbortSignal;
  borrowed?: Readonly<{ name: import("../../../types/listen.types.js").BorrowedNativeInterface; instance: EventTarget }>;
  onInstalledTarget?: (target: EventTarget) => void;
}>;

const TARGET_LISTENER_REG = new WeakMap<EventTarget, Set<() => void>>();
type NativeListenerRelease = {
  type: string;
  detached: boolean;
  retired: boolean;
  remove: () => void;
  restore: (reordering?: true) => void;
};
const NATIVE_RELEASE_FOR_OFF = new WeakMap<() => void, NativeListenerRelease>();

/** Stage native release before terminal acceptance. Rollback restores active
 * registrations. A target that removes and then throws can change their order:
 * EventTarget can re-add a listener only at the end of its listener list. @internal */
export function prepare_native_listener_release(nodes: readonly HsonNode[], runtime: LiveTreeRuntime,
  assertCurrent: () => void = () => {}, canRestore: () => boolean = () => true): () => void {
  // An authored listener can be indexed by both its subject and its action owner.
  const disposers = new Set(nodes.flatMap(node => [...(runtime.ownerDisposables.get(node) ?? [])]));
  const releases = [...disposers]
    .flatMap(off => { const release = NATIVE_RELEASE_FOR_OFF.get(off); return release && !release.detached ? [release] : []; });
  const completed = new Set<NativeListenerRelease>();
  const restore = (): void => {
    const failures: unknown[] = [];
    for (const release of completed) {
      try { release.restore(); } catch (cause) { failures.push(cause); }
    }
    completed.clear();
    if (failures.length) throw new AggregateError(failures, "Native listener restoration failed.");
  };
  try {
    for (const release of releases) {
      completed.add(release);
      release.remove();
      assertCurrent();
    }
  } catch (cause) {
    try { if (canRestore()) restore(); } catch (failure) {
      throw new AggregateError([cause, failure], "Native listener release and restoration failed.", { cause });
    }
    throw cause;
  }
  return restore;
}

function is_event_target(value: unknown): value is EventTarget {
  if (typeof value !== "object" || value === null) return false;
  const candidate = value as { addEventListener?: unknown; removeEventListener?: unknown };
  return typeof candidate.addEventListener === "function"
    && typeof candidate.removeEventListener === "function";
}

/** Discover the realm from actual realization mappings, including a synthetic graph root. */
export function realized_document_for_listener(tree: LiveTree): Document | undefined {
  for (const node of collect_subtree_nodes(active_subject_for_tree(tree))) {
    const element = get_el_for_node(node);
    if (element !== undefined) return element.ownerDocument;
  }
  return undefined;
}

/** Resolve the exact targets selected by one normalized listener target. @internal */
export function resolve_livetree_listener_targets_internal(
  tree: NativeListenerSubject,
  target: InteractionListener["target"] | undefined,
): readonly EventTarget[] {
  if (is_document_listener_binding(tree)) {
    tree.assertActive();
    if (is_element_listener_target(target)) throw new TypeError("A Document interaction subject cannot use element listener placement.");
    const nativeTarget = target === "window" ? tree.document?.defaultView
      : target === undefined || target === "document" ? tree.document : resolve_related_listener_target(target, tree.document);
    return nativeTarget === null || nativeTarget === undefined ? [] : [nativeTarget];
  }
  const elementForSubject = () => is_mounted_element(tree) ? tree.element() : tree.dom.el();
  if (target !== undefined && target !== "element") {
    try {
      const mappedElement = elementForSubject();
      const nativeTarget = target === "window" ? mappedElement?.ownerDocument.defaultView
        : target === "document" ? mappedElement?.ownerDocument
          : mappedElement == null ? undefined : resolve_related_listener_target(target, undefined, mappedElement);
      return nativeTarget === null || nativeTarget === undefined ? [] : [nativeTarget];
    } catch { return []; }
  }
  const element = elementForSubject();
  return element === null || element === undefined ? [] : [element];
}

class ListenerSubscription implements ListenerSub {
  public constructor(private readonly releases: Array<() => void>) {}

  public off(): void {
    for (const off of [...this.releases]) off();
    this.releases.length = 0;
  }

  /** Canonical subscriptions have one target. Detach its native callback while
   * keeping the registration, its scheduler and its settlement observers. */
  static suspend(sub: ListenerSubscription): () => void {
    const off = sub.releases[0];
    const release = off === undefined ? undefined : NATIVE_RELEASE_FOR_OFF.get(off);
    if (release === undefined || release.retired || release.detached) {
      throw new Error("Canonical Event registration is unavailable for reordering.");
    }
    try {
      release.remove();
      if (release.retired) throw new Error("Canonical Event registration was retired during reordering.");
    } catch (cause) {
      try { sub.off(); }
      catch (cleanup) { throw new AggregateError([cause, cleanup], "Canonical Event reorder rollback failed."); }
      throw cause;
    }
    return () => {
      if (release.retired) throw new Error("Canonical Event registration was retired before reordering finished.");
      release.restore(true);
    };
  }
}

export const suspend_livetree_listener_internal = ListenerSubscription.suspend;

/**
 * Adds an event listener and returns an `off()` function that removes it.
 *
 * The returned callback is stored in a WeakMap registry keyed by the target.
 * This enables:
 *   • one-shot detaching of a specific listener (`off()`),
 *   • or grouped teardown of *all* listeners for a target
 *     via `_listeners_off_for_target()`.
 *
 * The target → off-callbacks relationship is ephemeral and garbage-collectable
 * because the registry uses a WeakMap.
 *
 * @param target - The DOM EventTarget to attach to.
 * @param type - Event type (e.g. `"click"`).
 * @param handler - Listener function or object.
 * @param opts - Standard `addEventListener` options.
 * @returns A function that removes the registered listener.
 */
function addWithOff(
  target: EventTarget,
  type: string,
  handler: (event: Event, consumeOnce: () => void, observeRetirement: ObserveListenerRetirement,
    dispatchCaptured: DispatchCapturedEvent | undefined, access: EventOccurrenceAccess) => void,
  opts: AddEventListenerOptions,
  owner: LifecycleOwner,
  tree: NativeListenerSubject,
  owningListeners: Set<() => void> | undefined,
  onOff: (release: () => void) => void,
  config: RegistrationConfig,
  nativeOperations?: NativeListenerOperations,
): (() => void) | undefined {
  const { actionOwner, canInvoke, canInvokeDeferred, canObserve = canInvoke, isCurrent, onNativeOnce, onRollbackIncomplete } = config;
  const ordered = config.occurrence;
  const policy = ordered?.timing ?? config.timing;
  const timing = policy === undefined ? undefined : make_event_timing(policy);
  const signal = opts.signal;
  const aborted = () => signal?.aborted === true;
  const gated = nativeOperations !== undefined || ordered !== undefined || timing !== undefined
    || canInvoke !== undefined || config.matchesOccurrence !== undefined;
  const runtime = is_document_listener_binding(tree) || is_mounted_element(tree) ? tree.runtime : runtime_for_tree(tree);
  const additionalOwner = actionOwner === owner ? undefined : actionOwner;
  const bindingListeners = "kind" in owner ? owner.listeners : undefined;
  const attachmentOwned = config.borrowed !== undefined || ("kind" in owner && owner.kind === "attached") || bindingListeners !== undefined;
  // A failed install has no subscription to retry. Clear retired wrappers for
  // this target and event before adding another one.
  for (const off of [...(TARGET_LISTENER_REG.get(target) ?? [])]) {
    const release = NATIVE_RELEASE_FOR_OFF.get(off);
    if (release?.retired && release.type === type) {
      off();
      if (NATIVE_RELEASE_FOR_OFF.has(off)) throw new Error("LiveTree native listener removal is already in progress.");
    }
  }

  const addNative = nativeOperations?.add ?? target.addEventListener.bind(target);
  let installation: "adding" | "rollback" | "restoring" | "finished" = "adding";
  let removing = false;
  let released = false;
  let consumed = false;
  let dispatching = false;
  let dispatches = 0;
  let nativeOptions = opts;
  const once = ordered === undefined ? !!config.opts.once : ordered.once !== undefined;
  const consumeOnce = () => {
    if (!once || consumed) return;
    consumed = true;
    // Native once has already removed the wrapper before invoking it.
    if (nativeOptions.once) nativeRelease.detached = true;
    onNativeOnce?.();
  };
  // A consumed native once listener may still own settlement delivery.
  // Retain its existing owner release until the last observation is complete.
  const observations = new Set<() => void>();
  const observeRetirement: ObserveListenerRetirement = (onRetire) => {
    if (aborted() || canInvoke?.() === false || nativeRelease.retired) return undefined;
    observations.add(onRetire);
    return {
      canDeliver() {
        if (aborted() || !observations.has(onRetire) || canObserve?.() === false) return false;
        return observations.has(onRetire) && !nativeRelease.retired;
      },
      finish() {
        if (!observations.delete(onRetire)) return false;
        const ending = consumed && observations.size === 0 && dispatches === 0 && timing?.pending() !== true;
        if (ending) nativeRelease.remove();
        try { return !aborted() && canObserve?.() !== false && !nativeRelease.retired; }
        finally { if (ending) off(); }
      },
    };
  };
  const finishDispatch = (installing: boolean) => {
    dispatching = false;
    if (--dispatches !== 0 || !consumed || installing) return;
    if (observations.size !== 0 || timing?.pending() === true) nativeRelease.remove();
    // Native removal may reenter off() and clear the pending delivery.
    if (observations.size === 0 && timing?.pending() !== true) off();
  };
  // Scheduled work owns the immutable capture and a registration callback.
  // Neither comes from a closure that can see the Event.
  const invokeDeferred = <T>({ capture, invoke, suffix }: Readonly<{ capture: T; invoke: InvokeCaptured<T>; suffix?: true }>) => {
    dispatches++;
    try {
      const reserved = ordered?.once === "prefix";
      if (aborted() || !reserved && consumed || dispatches > 1 || removing || nativeRelease.retired
        || !reserved && nativeRelease.detached || isCurrent?.() === false
        || canInvokeDeferred?.() === false || canInvoke?.() === false || nativeRelease.retired) return;
      dispatching = once;
      if (!suffix) consumeOnce();
      let ownsSelection = reserved;
      const current = () => !aborted() && (!consumed || ownsSelection) && !nativeRelease.retired && !removing
        && isCurrent?.() !== false && canInvokeDeferred?.() !== false && canInvoke?.() !== false;
      invoke(capture, undefined, observeRetirement, { current, consume() {
        if (!current()) return;
        ownsSelection = true;
        consumeOnce();
      } });
    } catch (cause) { report_livetree_runtime_failure("Deferred Event dispatch failed.", cause); }
    finally {
      try { finishDispatch(false); }
      catch (cause) { report_livetree_runtime_failure("Deferred Event listener cleanup failed.", cause); }
    }
  };
  const dispatch: EventListener = (event) => {
    const installing = installation !== "finished";
    if (aborted() || consumed || dispatching || removing || nativeRelease.detached
      || installation === "restoring" || gated && installing) return;
    dispatches++;
    const arrived = ordered === undefined ? undefined : timing?.begin(true);
    dispatching = ordered === undefined && once && policy?.kind !== "debounce";
    try {
      if (canInvoke?.() === false || config.matchesOccurrence?.(event) === false) return;
      if (ordered === undefined && timing === undefined && (!gated || onNativeOnce === undefined)) consumeOnce();
      if (nativeRelease.retired || (installing && actionOwner !== undefined)) return;
      let reserved = false;
      const live = () => !nativeRelease.retired && !aborted() && !removing && !nativeRelease.detached && (!consumed || reserved);
      const current = () => live() && isCurrent?.() !== false && live();
      if (ordered !== undefined && !current()) return;
      const reserve = () => {
        if (!current()) return;
        reserved = true;
        consumeOnce();
      };
      const occurrence = arrived ?? timing?.begin();
      const dispatchCaptured: DispatchCapturedEvent | undefined = timing !== undefined && occurrence === undefined
        ? undefined
        : (capture, invoke, suffix) => {
          if (ordered === undefined ? nativeRelease.retired : !current()) return;
          if (timing !== undefined && occurrence !== undefined) {
            if (removing || nativeRelease.detached || isCurrent?.() === false || canInvoke?.() === false
              || nativeRelease.retired || ordered !== undefined && !current()) return;
            if (!timing.select(occurrence, { capture, invoke, suffix }, invokeDeferred)) return;
          }
          if (!suffix && (ordered === undefined || ordered.once === "selected")) consumeOnce();
          invoke(capture, suffix || ordered?.timing === undefined ? event : undefined, observeRetirement, { current, consume: reserve });
        };
      handler(event, consumeOnce, observeRetirement, dispatchCaptured, { current, consume: reserve });
    } finally { finishDispatch(installing); }
  };
  const nativeHandler = gated && "kind" in owner && owner.scopeNativeDispatch !== undefined
    ? owner.scopeNativeDispatch(dispatch) : dispatch;

  const nativeRelease: NativeListenerRelease = {
    type,
    detached: false,
    retired: false,
    remove() {
      if (nativeRelease.detached) return;
      if (removing) throw new Error("LiveTree native listener removal is already in progress.");
      removing = true;
      try {
        if (nativeOperations === undefined) target.removeEventListener(type, nativeHandler, nativeOptions);
        else nativeOperations.remove(type, nativeHandler, nativeOptions);
        nativeRelease.detached = true;
      } finally { removing = false; }
    },
    restore(reordering) {
      if (nativeRelease.retired) return;
      nativeRelease.detached = false;
      if (!reordering && nativeOperations === undefined) {
        addNative(type, nativeHandler, nativeOptions);
        return;
      }
      // During reordering, a reentrant native occurrence must stay fenced.
      // Native once would consume the callback before it could check that fence.
      if (nativeOptions.once) nativeOptions = Object.freeze({ ...nativeOptions, once: false });
      installation = "restoring";
      try {
        addNative(type, nativeHandler, nativeOptions);
        if (nativeRelease.retired) throw new Error("LiveTree native listener was retired during restoration.");
      } finally {
        installation = "finished";
        if (aborted() || nativeOperations !== undefined && nativeRelease.retired) off();
      }
    },
  };
  const off = (): void => {
    nativeRelease.retired = true;
    timing?.cancel();
    for (const retire of observations) retire();
    observations.clear();
    if (released) return;
    if (installation === "restoring" || attachmentOwned && (installation === "adding" || removing && installation === "rollback")) {
      throw new Error("LiveTree native listener installation has a pending release.");
    }
    if (removing) return;
    // Keep every cleanup entry until native removal has completed.
    nativeRelease.remove();
    released = true;
    signal?.removeEventListener("abort", onAbort);
    disposable_remove_for_subject(owner, off, runtime);
    if (additionalOwner !== undefined) disposable_remove_for_subject(additionalOwner, off, runtime);
    NATIVE_RELEASE_FOR_OFF.delete(off);
    const set = TARGET_LISTENER_REG.get(target);
    set?.delete(off);
    if (set?.size === 0) TARGET_LISTENER_REG.delete(target);
    bindingListeners?.delete(off);
    owningListeners?.delete(off);
    onOff(off);
  };
  const onAbort = (): void => {
    // Native signal steps remove the edge. If add is reentrant, finish the
    // owner rollback as soon as that call returns.
    if (installation === "adding" || installation === "restoring") return;
    try { off(); }
    catch (cause) { report_livetree_runtime_failure("Aborted Event listener release failed.", cause); }
  };
  const track = (): void => {
    let set = TARGET_LISTENER_REG.get(target);
    if (!set) { set = new Set(); TARGET_LISTENER_REG.set(target, set); }
    set.add(off);
    NATIVE_RELEASE_FOR_OFF.set(off, nativeRelease);
    if ("kind" in owner || !is_livetree_node_disposed(owner)) disposable_add_for_subject(owner, off, "listener", runtime);
    if (additionalOwner !== undefined && ("kind" in additionalOwner || !is_livetree_node_disposed(additionalOwner))) {
      disposable_add_for_subject(additionalOwner, off, "listener", runtime);
    }
    bindingListeners?.add(off);
    owningListeners?.add(off);
  };

  // Native add and its rollback can both reenter attachment disposal.
  // Reserve the exact release before either call can run application code.
  if (attachmentOwned) track();
  try {
    signal?.addEventListener("abort", onAbort, { once: true });
    addNative(type, nativeHandler, opts);
    if (aborted()) {
      installation = "rollback";
      off();
      return undefined;
    }
    assert_listener_owner(owner);
    if (nativeRelease.retired) throw new Error("LiveTree native listener was retired during installation.");
    if (actionOwner !== undefined) {
      assert_listener_owner(actionOwner);
      if (nativeRelease.detached) throw new Error("Authored once listener was consumed during native installation.");
    }
  } catch (cause) {
    installation = "rollback";
    try { off(); }
    catch {
      // Keep a failed removal reachable even without a subscription.
      if (!attachmentOwned) track();
      onRollbackIncomplete?.();
    }
    throw cause;
  } finally { installation = "finished"; }
  if (nativeRelease.detached) {
    if (attachmentOwned) off();
    return undefined;
  }
  if (!attachmentOwned) track();
  return off;
}

/**
 * Removes *all* listeners previously attached to a target via `addWithOff()`.
 *
 * This walks the stored off-callbacks for the given target, calls each one,
 * and then clears the registry entry. If the target has no registered
 * listeners, the function does nothing.
 *
 * This is the internal mechanism LiveTree uses when:
 *   • cleaning up listeners during node removal,
 *   • re-grafting,
 *   • or explicitly flushing listeners created by the `.listen` builder.
 *
 * @param target - The EventTarget whose listeners should be removed.
 */
export function _listeners_off_for_target(target: EventTarget): void {
  const set = TARGET_LISTENER_REG.get(target);
  if (!set) return;

  for (const off of [...set]) off();
}

export function _listeners_debug_hard_reset(): void {
  if (typeof document !== "undefined") {
    _listeners_off_for_target(document);
  }

  if (typeof window !== "undefined") {
    _listeners_off_for_target(window);
  }
}

/** Authored and canonical listeners use the same normalized native registration. @internal */
export function install_livetree_listener(
  tree: NativeListenerSubject, listener: InteractionListener, handler: ListenerInvocation,
  { actionOwner, owningListeners, onNativeOnce, isCurrent, canInvoke, canInvokeDeferred, canObserve, onRollbackIncomplete, matchesOccurrence, signal, onInstalledTarget, occurrence }: {
    actionOwner?: LifecycleOwner;
    owningListeners?: Set<() => void>;
    onNativeOnce?: () => void;
    onRollbackIncomplete?: () => void;
    isCurrent?: () => boolean;
    canInvoke?: () => boolean;
    canInvokeDeferred?: () => boolean;
    canObserve?: () => boolean;
    matchesOccurrence?: (event: Event) => boolean;
    signal?: AbortSignal;
    onInstalledTarget?: (target: EventTarget) => void;
    occurrence?: EventOccurrencePolicy;
  } = {},
): ListenerSubscription {
  assert_listener_subject(tree);
  if (actionOwner !== undefined) assert_listener_owner(actionOwner);
  return attachListener(tree, listener.event, handler, {
    opts: listener,
    missingPolicy: listener.missingTarget,
    preventDefault: listener.preventDefault,
    stopPropagation: listener.stopPropagation,
    stopImmediatePropagation: listener.stopImmediatePropagation,
    actionOwner,
    onNativeOnce,
    onRollbackIncomplete,
    isCurrent,
    canInvoke,
    canInvokeDeferred,
    canObserve,
    matchesOccurrence,
    timing: listener.timing,
    occurrence,
    signal,
    onInstalledTarget,
  }, owningListeners);
}

export function listener_source_aborted(source: AbortSignal): boolean {
  const getter = native_realm_getter(globalThis, "AbortSignal", "aborted");
  if (!is_named_native_getter("aborted", getter)) throw new TypeError("Native AbortSignal is unavailable.");
  try { return Reflect.apply(getter, source, []) === true; }
  catch { throw new TypeError("Listener lifetime requires a native AbortSignal."); }
}

export const inert_livetree_listener: ListenerSub = Object.freeze({ off() {} });

function attachListener(
  tree: NativeListenerSubject, type: string, handler: ListenerInvocation, config: RegistrationConfig, owningListeners?: Set<() => void>,
): ListenerSubscription {
  const wrapped = (event: Event, consumeOnce: () => void, observeRetirement: ObserveListenerRetirement,
    dispatchCaptured: DispatchCapturedEvent | undefined, access: EventOccurrenceAccess) => {
    if (config.isCurrent?.() === false) return;
    if (config.stopImmediatePropagation) event.stopImmediatePropagation();
    if (config.stopPropagation) event.stopPropagation();
    if (config.preventDefault) event.preventDefault();
    if (dispatchCaptured !== undefined) handler(event, consumeOnce, observeRetirement, dispatchCaptured, access);
  };

  // The private dependent signal receives abort even if a source listener
  // stops propagation. No user callback can consume its abort notification.
  if (config.signal !== undefined && listener_source_aborted(config.signal)) return new ListenerSubscription([]);
  if (config.signal !== undefined && typeof AbortSignal.any !== "function") {
    throw new TypeError("Listener lifetime requires native AbortSignal.any().");
  }
  const signal = config.signal === undefined ? undefined : AbortSignal.any([config.signal]);
  if (signal?.aborted) return new ListenerSubscription([]);
  const borrowed = config.borrowed;
  const nativeOperations = borrowed === undefined ? undefined : qualify_borrowed_target(borrowed.name, borrowed.instance,
    is_document_listener_binding(tree) ? tree.document : undefined,
    is_document_listener_binding(tree) ? undefined : (is_mounted_element(tree) ? tree.element() : tree.dom.el()) ?? undefined);
  const targets = borrowed === undefined ? resolve_livetree_listener_targets_internal(tree, config.opts.target) : [borrowed.instance];
  for (const target of targets) {
    if (borrowed === undefined && !is_event_target(target)) throw new Error("listen.attach(): non-EventTarget in selection");
  }
  if (targets.length === 0) {
    const message = is_related_listener_target(config.opts.target)
      ? `Required native Event placement is unavailable: ${config.opts.target}`
      : "listen.attach(): no targets in selection";
    const missingPolicy = config.missingPolicy;
    if (missingPolicy === "throw") throw new Error(message);
    if (missingPolicy === "warn") console.warn(message, { tree });
    return new ListenerSubscription([]);
  }

  // A gated once listener is consumed only when its invocation is permitted.
  // Borrowed add can reenter before acceptance, so fence that dispatch and
  // consume the exact edge only on the first accepted occurrence.
  const options: AddEventListenerOptions = Object.freeze({
    capture: !!config.opts.capture,
    once: borrowed === undefined && config.occurrence === undefined && config.matchesOccurrence === undefined
      && config.canInvoke === undefined && config.timing === undefined && !!config.opts.once,
    ...(config.opts.passive === null ? {} : { passive: !!config.opts.passive }),
    ...(signal === undefined ? {} : { signal }),
  });
  const offs: Array<() => void> = [];
  const sub = new ListenerSubscription(offs);

  try {
    for (const target of targets) {
      const currentTarget = () => {
        try { return resolve_livetree_listener_targets_internal(tree, config.opts.target)[0] === target; }
        catch { return false; } // The attachment can temporarily lack a current realization.
      };
      const guardTarget = is_related_listener_target(config.opts.target) || config.occurrence !== undefined
        && (config.opts.target === "document" || config.opts.target === "window");
      const guarded = guardTarget ? {
        ...config,
        isCurrent: () => currentTarget() && config.isCurrent?.() !== false,
        matchesOccurrence: (event: Event) => currentTarget() && config.matchesOccurrence?.(event) !== false,
        canInvokeDeferred: () => currentTarget() && config.canInvokeDeferred?.() !== false,
        canObserve: () => currentTarget() && (config.canObserve ?? config.canInvoke)?.() !== false,
      } : config;
      const off = addWithOff(target, String(type), wrapped, options, listener_owner(tree), tree, owningListeners, release => {
        const index = offs.indexOf(release);
        if (index >= 0) offs.splice(index, 1);
      }, guarded, nativeOperations);
      if (off !== undefined) {
        offs.push(off);
        config.onInstalledTarget?.(target);
      }
    }
  } catch (error) {
    try { sub.off(); }
    catch { config.onRollbackIncomplete?.(); /* Pending removal is still tracked. */ }
    throw error;
  }
  return sub;
}

/**
 * Construct the `ListenerBuilder` used by `LiveTree.listen`.
 *
 * The builder accumulates one registration at a time and attaches it
 * immediately when an `on...` method is called. By default the target is the
 * tree's current DOM element; `.document`, `.window`, and `.element` switch
 * the target for the next registration.
 *
 * Supported builder concerns include:
 * - native listener options: `once`, `capture`, `passive`
 * - event-flow modifiers: `preventDefault`, `stopProp`, `stopImmediateProp`
 * - missing-target handling via `strict('ignore' | 'warn' | 'throw')`
 *
 * Ambient `document` and `window` listeners follow the exact realized subject
 * so cleanup never demands canonical QUID identity.
 *
 * @param tree - The owning `LiveTree`.
 * @param owningListeners - Optional binding scope that shares the native release functions.
 * @param authorEvent - Optional registration for a deliberate source authoring caller.
 * @returns A fluent listener-registration surface.
 */
export function build_listener(
  tree: NativeListenerSubject,
  owningListeners?: Set<() => void>,
  authorEvent?: (source: string, signal?: AbortSignal) => ListenerSub,
  canInvoke?: () => boolean,
): ListenerBuilder {
  let opts: ListenOpts = {};
  let missingPolicy: MissingPolicy = "warn";
  let hasMissingPolicy = false;
  let signal: AbortSignal | undefined;
  let stops: Partial<Pick<RegistrationConfig, "preventDefault" | "stopPropagation" | "stopImmediatePropagation">> = {};

  const reset = (): void => {
    opts = {};
    missingPolicy = "warn";
    hasMissingPolicy = false;
    signal = undefined;
    stops = {};
  };

  const takeRegistrationConfig = (): RegistrationConfig => {
    // Snapshot all registration behavior, then retire it before resolution can fail.
    const config: RegistrationConfig = Object.freeze({
      opts: Object.freeze({ ...opts }),
      missingPolicy,
      preventDefault: stops.preventDefault ?? false,
      stopPropagation: stops.stopPropagation ?? false,
      stopImmediatePropagation: stops.stopImmediatePropagation ?? false,
      signal,
      ...(canInvoke === undefined ? {} : { canInvoke }),
    });
    reset();
    return config;
  };

  const on = <K extends keyof ElemMap>(
    type: K,
    handler: (ev: ElemMap[K]) => void
  ): ListenerSub => {
    const config = takeRegistrationConfig();
    assert_listener_subject(tree);
    return attachListener(tree, type, event => handler(event as ElemMap[K]), config, owningListeners);
  };
  const onCustom = <E extends Event = Event>(type: string, handler: (ev: E) => void): ListenerSub =>
    on(type as unknown as keyof ElemMap, handler as unknown as (ev: Event) => void);
  let api: ListenerBuilder;

  api = {
    on,
    event(source) {
      const hasPending = Object.keys(opts).length !== 0 || hasMissingPolicy || Object.keys(stops).length !== 0;
      const lifetime = signal;
      reset();
      if (hasPending) throw new TypeError("listen.event() cannot combine fluent listener options with an authored declaration.");
      if (authorEvent === undefined) throw new TypeError("Document authored Events require canonical admission.");
      if (lifetime !== undefined && listener_source_aborted(lifetime)) return inert_livetree_listener;
      return authorEvent(source, lifetime);
    },

    until(source) { listener_source_aborted(source); signal = source; return api; },
    borrow(name, instance) {
      const config = takeRegistrationConfig();
      return borrowed_listener(name, config.signal, (type, handler, lifetime) => {
        assert_listener_subject(tree);
        return attachListener(tree, type, event => handler(event as Parameters<typeof handler>[0]), {
          ...config, opts: { ...config.opts, target: undefined }, borrowed: { name, instance }, signal: lifetime,
        }, owningListeners);
      }, listener_source_aborted);
    },

    // target selection
    get document() {
      opts.target = "document";
      return api;
    },

    get window() {
      opts.target = "window";
      return api;
    },

    get element() {
      opts.target = undefined;
      return api;
    },

    ...listener_conveniences(onCustom),

    // Custom events / escape hatches
    onCustom,
    onCustomDetail: <D>(type: string, handler: (ev: CustomEvent<D>) => void) => {
      return api.onCustom<CustomEvent<D>>(type, handler);
    },

    // options chain (unchanged)
    once: () => { opts = { ...opts, once: true }; return api; },
    passive: () => { opts = { ...opts, passive: true }; return api; },
    capture: () => { opts = { ...opts, capture: true }; return api; },
    toWindow: () => { opts = { ...opts, target: "window" }; return api; },
    toDocument: () => { opts = { ...opts, target: "document" }; return api; },

    strict(policy: MissingPolicy = "warn") { missingPolicy = policy; hasMissingPolicy = true; return api; },

    preventDefault(): ListenerBuilder { stops = { ...stops, preventDefault: true }; return api; },
    stopProp(): ListenerBuilder { stops = { ...stops, stopPropagation: true }; return api; },
    stopImmediateProp(): ListenerBuilder { stops = { ...stops, stopImmediatePropagation: true }; return api; },
    stopAll(): ListenerBuilder { stops = { stopImmediatePropagation: true, stopPropagation: true, preventDefault: true }; return api; },
    clearStops(): ListenerBuilder { stops = { stopImmediatePropagation: false, stopPropagation: false, preventDefault: false }; return api; },
  };

  return api;
}
