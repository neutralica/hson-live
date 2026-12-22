import { eventFingerprint, fromEventCarrier } from "../livemap/closed/events-core.js";
import { authored_document_events, owns_authored_event_occurrence } from "../../internal/authored-event-occurrence.js";
import { livemap_document_listener_binding } from "../livemap/livemap.document.registration.js";
import type { DocumentListenerBinding } from "../livetree/managers/lifecycle-registry.js";
import type { LiveMapDocumentLibrary } from "../../types/livemap.types.js";
import { is_Node } from "../../core/node-guards.js";
import { ROOT_TAG } from "../../core/constants.js";
import { document_path_equal, validate_document_path, resolve_document_path } from "../livemap/livemap.document.path.js";
import { map_receiving_subject, type ReceivingDocumentConsequence } from "../livemap/livemap.receiving-consequence.js";
import { wrap_in_tree } from "../livetree/creation/create-livetree.js";
import { internal_livemap_aggregate_authority, type ReceivingLiveMapAuthority, type InternalLiveMapAggregateAuthority } from "../livemap/livemap.internal.js";
import { observe_library_retirement_internal } from "../livemap/livemap.libraries.js";
import { resolve_livemap_action_internal } from "../livemap/livemap.actions.js";
import { kind_live_path, project_live_path } from "../livemap/livemap.editor.js";
import {
  is_ordered_projected_object,
  ordered_projected_array,
  ordered_projected_object,
  type OrderedProjectedObject,
  type OrderedProjectedValue,
} from "../../core/ordered-projected-value.js";
import {
  hson_data_from_value,
  hson_data_value,
  type HsonDataValue,
} from "../data/hson-data.js";
import { emit_ordered_json } from "../../core/exact-data-codec.js";
import { event_argument_origin, event_occurrence_policy, run_event_occurrence, read_event_argument_plan, type EventOccurrenceAccess } from "../../internal/event-argument-plan.js";
import { is_native_listener_target, is_related_listener_target } from "../../internal/native-listener-placement.js";
import { DOCUMENT_OCCURRENCE_KEY } from "../../internal/document-occurrences.js";
import { observe_event_invocation, type EventOutcomeScope } from "../../internal/event-outcomes.js";
import { event_outcome_arguments, read_event_outcomes, type EventOutcomePlan } from "../../internal/event-outcome-plan.js";
import type { LocusClientActionResult } from "../../types/locus.protocol.types.js";
import { read_ordered_interaction_timing } from "../../internal/event-timing.js";
import type { LiveMap, LiveMapStagedWriter } from "../../types/livemap.types.js";
import type { LiveTree } from "../livetree/livetree.js";
import { install_livetree_listener, suspend_livetree_listener_internal, resolve_livetree_listener_targets_internal, realized_document_for_listener, is_document_listener_binding, type DispatchCapturedEvent, type NativeListenerSubject, type ObserveListenerRetirement } from "../livetree/managers/listener-builder.js";
import type {
  InteractionActivationOptions,
  InteractionDescriptor,
  InteractionFailure,
  InteractionListener,
  InteractionSubject,
} from "../../types/interaction.types.js";
import {
  commit_interaction_edit_internal,
  interaction_draft_capability_internal,
  require_interaction_system_internal,
} from "../../internal/interaction-storage.js";
import { document_binding_for_node } from "../livetree/lifecycle/document-binding-state.js";
import {
  type AttachedTreeSubject,
  observe_livetree_realizations_internal,
  active_subject_for_tree,
  attached_subject_for_tree,
  runtime_for_tree,
  report_livetree_runtime_failure,
} from "../livetree/runtime/livetree-runtime.js";

import { descriptor_array, descriptor_id, descriptor_to_value, interaction_addition, interaction_descriptor } from "./interactions.descriptor.js";

type Storage = Readonly<{
  update: (edit: (current: OrderedProjectedValue) => OrderedProjectedValue) => void;
}>;

type RuntimeRecord = Readonly<{
  fingerprint: string;
  owner: object;
  documentBinding?: DocumentListenerBinding;
  target: EventTarget | undefined;
  sub: ReturnType<typeof install_livetree_listener>;
  state: { consumed: boolean; retired: boolean };
}>;

type UnresolvedBehavior = Readonly<{
  fingerprint: string;
  node: object | undefined;
}>;
type DefaultFailureReporter = (failure: InteractionFailure, duringExtraction: boolean) => void;
type RuntimeDescriptor = ReturnType<typeof interaction_descriptor>;
/** The explicit Echo continuation returns the verified original attempt. @internal */
export type DispatchHostedEvent = (key: string, data: HsonDataValue | undefined) =>
  Readonly<{ waiting: boolean; reply: Promise<LocusClientActionResult> }> | undefined;

/** @internal */
export type DocumentEventRealization = Readonly<{
  qualify: (assertCurrent: () => void, accepted?: readonly OrderedProjectedValue[]) => void;
  observeIntent: (events: Readonly<{
    before: readonly OrderedProjectedValue[];
    after: readonly OrderedProjectedValue[];
    resetLibraries?: readonly string[];
  }>, release: (off: () => void) => void, change?: ReceivingDocumentConsequence) => void;
}>;

type ActivationSnapshot = Readonly<{
  aggregate: ReceivingLiveMapAuthority & Partial<Pick<InternalLiveMapAggregateAuthority, "observe" | "observeRestore">>;
  resolveSubject: (descriptor: InteractionDescriptor) => NativeListenerSubject | undefined;
  document: string;
  documentHandle: object;
  localAction?: (key: string) => ReturnType<typeof resolve_livemap_action_internal>;
  authoredDocumentEvents?: ReadonlySet<string>;
  documentOccurrence?: InternalLiveMapAggregateAuthority["resolveDocumentOccurrence"];
  documentActionSubject?: LiveMapDocumentLibrary;
  documentBinding: DocumentListenerBinding | undefined;
  fixedReceiving?: Readonly<{ subject: AttachedTreeSubject; canInvoke: () => boolean }>;
  observeRealizations?: (reconcile: () => void) => () => void;
  dispatch: InteractionActivationOptions["dispatch"];
  dispatchHosted?: DispatchHostedEvent;
  onFailure: InteractionActivationOptions["onFailure"];
}>;

let activationInitializationHook: (() => void) | undefined;
let activationInitializationMaterializationHook: (() => void) | undefined;

/** @internal Deterministic acceptance-test seam; never exported by a package entrypoint. */
export function set_interaction_activation_initialization_hook_for_tests(
  hook: (() => void) | undefined,
): void {
  activationInitializationHook = hook;
}

/** @internal Deterministic post-materialization acceptance-test seam; never exported by a package entrypoint. */
export function set_interaction_activation_initialization_materialization_hook_for_tests(
  hook: (() => void) | undefined,
): void {
  activationInitializationMaterializationHook = hook;
}

/** Confirm the canonical interaction storage already provisioned by LiveMap. */
export function enable_interactions(map: LiveMap): void {
  require_interaction_system_internal(internal_livemap_aggregate_authority(map));
}

export function add_interaction(target: LiveMap | LiveMapStagedWriter<LiveMap, void>, descriptor: InteractionDescriptor): void {
  const storage = interaction_storage(target);
  storage.update(interaction_addition(descriptor));
}

export function replace_interaction(target: LiveMap | LiveMapStagedWriter<LiveMap, void>, descriptor: InteractionDescriptor): void {
  const storage = interaction_storage(target);
  const value = descriptor_to_value(descriptor);
  const id = descriptor.id;
  storage.update((descriptors) => {
    const current = descriptor_array(descriptors);
    const index = current.findIndex((entry) => descriptor_id(entry) === id);
    if (index < 0) throw new Error(`Canonical interaction ${JSON.stringify(id)} does not exist.`);
    const next = [...current];
    next[index] = value;
    return ordered_projected_array(next);
  });
}

export function remove_interaction(target: LiveMap | LiveMapStagedWriter<LiveMap, void>, descriptorId: string): void {
  if (typeof descriptorId !== "string") throw new TypeError("Canonical interaction ID must be a string.");
  const storage = interaction_storage(target);
  storage.update((descriptors) => {
    const current = descriptor_array(descriptors);
    const index = current.findIndex((entry) => descriptor_id(entry) === descriptorId);
    if (index < 0) throw new Error(`Canonical interaction ${JSON.stringify(descriptorId)} does not exist.`);
    return ordered_projected_array(current.filter((_, candidate) => candidate !== index));
  });
}

/** Materialize current canonical interaction intent against one fixed active LiveTree. */
export function activate_interactions(options: InteractionActivationOptions): () => void {
  const activation = snapshot_activation(options);
  const canInvoke = activation.fixedReceiving?.canInvoke;
  return activate_event_bindings(activation, undefined, canInvoke, undefined, false, canInvoke !== undefined);
}

/** Document lifecycle owns this provider; public activation retains fixed-tree semantics. @internal */
export function activate_document_interactions_internal(
  options: InteractionActivationOptions, currentTree: () => LiveTree, reportDefault?: DefaultFailureReporter,
  canInvoke?: () => boolean, captureRealization?: (realization: DocumentEventRealization) => void,
  dispatchHosted?: DispatchHostedEvent, canObserve?: () => boolean,
): () => void {
  return activate_event_bindings(snapshot_activation(options, currentTree, dispatchHosted), reportDefault, canInvoke, captureRealization,
    attached_subject_for_tree(options.tree) !== undefined, true, canObserve);
}

/** @internal */
export function activate_receiving_document_interactions(
  options: Omit<InteractionActivationOptions, "tree" | "document" | "map"> & Readonly<{
    aggregate: ReceivingLiveMapAuthority & Partial<Pick<InternalLiveMapAggregateAuthority, "observe" | "observeRestore">>;
    document: string;
    selected: object;
  }>,
  subjectAt: (path?: import("../../types/livemap.types.js").LiveMapDocumentPath) => NativeListenerSubject | undefined,
  reportDefault: DefaultFailureReporter, canInvoke: () => boolean,
  captureRealization: (realization: DocumentEventRealization) => void,
): () => void {
  return activate_event_bindings({
    aggregate: options.aggregate, document: options.document, documentHandle: options.selected, dispatch: options.dispatch, onFailure: options.onFailure,
    get documentBinding() {
      const subject = subjectAt();
      return subject !== undefined && is_document_listener_binding(subject) ? subject : undefined;
    },
    resolveSubject: descriptor => descriptor.subject.library === options.document
      ? subjectAt(descriptor.subject.kind === "document" ? undefined : validate_document_path(descriptor.subject.path))
      : undefined,
  }, reportDefault, canInvoke, captureRealization, true, true);
}

function activate_event_bindings(
  activation: ActivationSnapshot, reportDefault?: DefaultFailureReporter,
  canInvoke?: () => boolean, captureRealization?: (realization: DocumentEventRealization) => void,
  consequenceDriven = false, recheckIntent = false, canObserve?: () => boolean,
): () => void {
  const aggregate = activation.aggregate;
  const library = aggregate.libraryBindings().find(binding => binding.name === activation.document);
  if (library === undefined) throw new Error("Selected interaction Document binding is unavailable.");
  const isCurrent = () => !disposed && aggregate.libraryBinding(library.identity) !== undefined;
  const system = require_interaction_system_internal(aggregate);
  const isInformational = (descriptor: RuntimeDescriptor) =>
    descriptor.kind === "browser" && descriptor.key === DOCUMENT_OCCURRENCE_KEY;
  const authoredInformation = (descriptor: RuntimeDescriptor) =>
    owns_authored_event_occurrence(descriptor.id, descriptor.subject.library)
    || descriptor.subject.kind === "document" && activation.authoredDocumentEvents?.has(
      eventFingerprint(fromEventCarrier(descriptor_to_value(descriptor)))) === true;
  const occurrence = (descriptor: RuntimeDescriptor) => activation.documentOccurrence?.(library.identity, descriptor.id, "path" in descriptor.subject ? descriptor.subject.path : undefined);
  const records = new Map<string, RuntimeRecord>();
  const owningListeners = new Set<() => void>();
  // An isolated installation refusal during activation is inert for the
  // same registration. A new subject or intent is qualified normally.
  const initialRefusals = new Map<string, Readonly<{
    fingerprint: string;
    owner: object;
    target: EventTarget | undefined;
  }>>();
  let unresolvedBehaviors = new Map<string, UnresolvedBehavior>();
  let disposed = false;
  let disposing = false;
  let reconciling = false;
  let pending = false;
  let initializing = true;
  let stopCommit: (() => void) | undefined;
  let stopRestore: (() => void) | undefined;
  let stopReceiving: (() => void) | undefined;
  let stopRealizations: (() => void) | undefined;
  let stopRetirement: (() => void) | undefined;

  let qualificationFailures: unknown[] | undefined;
  let qualificationGuard: (() => void) | undefined;
  const reportObserverFailure = (cause: unknown) =>
    report_livetree_runtime_failure("Canonical Event failure observer failed.", reportDefault === undefined ? cause : undefined);
  const report = (descriptor: InteractionDescriptor, phase: InteractionFailure["phase"], cause: unknown,
    duringExtraction = false): void => {
    if (!duringExtraction && (phase === "listener-installation" || phase === "subject-resolution")) {
      qualificationFailures?.push(cause);
    }
    try {
      const failure = Object.freeze({ descriptor, phase, cause });
      const observed: unknown = activation.onFailure === undefined
        ? reportDefault?.(failure, duringExtraction) : activation.onFailure(failure);
      if (observed !== undefined) void Promise.resolve(observed).catch(reportObserverFailure);
    } catch (observerFailure) { reportObserverFailure(observerFailure); }
  };

  const previouslyRefused = (descriptor: RuntimeDescriptor, subject: NativeListenerSubject, target: EventTarget | undefined): boolean => {
    const refusal = initialRefusals.get(descriptor.id);
    if (refusal === undefined) return false;
    if (refusal.fingerprint === descriptor_fingerprint(descriptor) && refusal.owner === native_subject_identity(subject)
      && refusal.target === target) return true;
    initialRefusals.delete(descriptor.id);
    return false;
  };

  const reconcile = (accepted?: readonly OrderedProjectedValue[]): void => {
    if (!isCurrent()) return;
    if (reconciling) { pending = true; return; }
    reconciling = true;
    const suspended = new Map<string, () => void>();
    try {
      do {
        pending = false;
        const desired = read_descriptors(accepted ?? installed_descriptors(aggregate.systemRoot(system)));
        const desiredById = new Map(desired.map((descriptor) => [descriptor.id, descriptor] as const));
        for (const id of initialRefusals.keys()) {
          if (!desiredById.has(id)) initialRefusals.delete(id);
        }

        for (const [id, record] of [...records]) {
          qualificationGuard?.();
          const descriptor = desiredById.get(id);
          let subject: NativeListenerSubject | undefined;
          let target: EventTarget | undefined;
          try {
            subject = descriptor === undefined ? undefined : activation.resolveSubject(descriptor);
            if (descriptor !== undefined && subject !== undefined && (consequenceDriven || is_document_listener_binding(subject) || is_related_listener_target(descriptor.listener.target))) {
              target = resolve_livetree_listener_targets_internal(subject, descriptor.listener.target)[0];
            }
          }
          catch { subject = undefined; }
          const fingerprint = descriptor === undefined ? undefined : descriptor_fingerprint(descriptor);
          // A Document can renew its native callback bindings while keeping the
          // canonical registration. Only active callbacks need reinstalling.
          const bindingChanged = subject !== undefined && is_document_listener_binding(subject)
            && subject !== record.documentBinding;
          if (record.state.retired || descriptor === undefined || subject === undefined
            || isInformational(descriptor) && occurrence(descriptor) === undefined && !authoredInformation(descriptor)
            || registration_owner(subject) !== record.owner
            || (bindingChanged && !record.state.consumed)
            || ((consequenceDriven || is_document_listener_binding(subject) || is_related_listener_target(descriptor.listener.target)) && target !== record.target) || fingerprint !== record.fingerprint) {
            record.sub.off();
            records.delete(id);
          }
        }

        // Native listeners can only be appended after those we retain. Keep
        // the longest desired active prefix already in installation order,
        // then move only the remaining active records. A consumed once record
        // has no installed listener and keeps its state across a reorder.
        const nextUnresolved = new Map<string, UnresolvedBehavior>();
        const installable = desired.filter((descriptor) => {
          if (descriptor.subject.library !== activation.document) return false;
          if (isInformational(descriptor) && occurrence(descriptor) === undefined && !authoredInformation(descriptor)) return false;
          if (records.has(descriptor.id)) return true;
          let subject: NativeListenerSubject | undefined;
          let node: object | undefined;
          try {
            subject = activation.resolveSubject(descriptor);
            if (subject !== undefined) node = native_subject_identity(subject);
          } catch { subject = undefined; }
          if (descriptor.kind === "browser" && !isInformational(descriptor) && occurrence(descriptor) === undefined && !authoredInformation(descriptor)) {
            const previous = unresolvedBehaviors.get(descriptor.id);
            const defined = activation.localAction?.(descriptor.key) !== undefined;
            if (previous !== undefined || !defined) {
              const fingerprint = descriptor_fingerprint(descriptor);
              const sameIntent = previous?.fingerprint === fingerprint ? previous : undefined;
              // Follow the exact subject through path rewrites and temporary loss of
              // realization. A different resolved subject gets a new binding attempt.
              if (!defined || (sameIntent !== undefined && (node === undefined || sameIntent.node === node))) {
                nextUnresolved.set(descriptor.id, { fingerprint, node: node ?? sameIntent?.node });
                return false;
              }
            }
          }
          try {
            if (subject === undefined || (descriptor.kind === "locus" && activation.dispatch === undefined && occurrence(descriptor) === undefined)) return false;
            const target = resolve_livetree_listener_targets_internal(subject, descriptor.listener.target)[0];
            return target !== undefined && !previouslyRefused(descriptor, subject, target);
          } catch { return false; }
        }).map(({ id }) => id);
        unresolvedBehaviors = nextUnresolved;
        const desiredActive = installable.filter((id) => !records.get(id)?.state.consumed);
        const installedActive = [...records].filter(([, record]) => !record.state.consumed)
          .map(([id]) => id);
        const retained = new Set<string>();
        let nextInstalledIndex = 0;
        for (const id of desiredActive) {
          const index = installedActive.indexOf(id, nextInstalledIndex);
          if (index < 0) break;
          retained.add(id);
          nextInstalledIndex = index + 1;
        }
        for (const [id, record] of [...records]) {
          qualificationGuard?.();
          if (record.state.consumed || retained.has(id)) continue;
          try { suspended.set(id, suspend_livetree_listener_internal(record.sub)); }
          catch (cause) {
            records.delete(id);
            throw cause;
          }
        }

        for (const descriptor of desired) {
          qualificationGuard?.();
          if (!isCurrent()) break;
          const resume = suspended.get(descriptor.id);
          if (resume !== undefined) {
            const record = records.get(descriptor.id)!;
            try { resume(); }
            catch (cause) {
              suspended.delete(descriptor.id);
              records.delete(descriptor.id);
              try { record.sub.off(); }
              catch (cleanup) { cause = new AggregateError([cause, cleanup], "Canonical Event reorder rollback failed."); }
              report(descriptor, "listener-installation", cause);
              continue;
            }
            qualificationGuard?.();
            if (!isCurrent()) break;
            records.delete(descriptor.id);
            records.set(descriptor.id, record);
            suspended.delete(descriptor.id);
            continue;
          }
          if (descriptor.subject.library !== activation.document || records.has(descriptor.id)) continue;
          const informational = isInformational(descriptor);
          if (informational && occurrence(descriptor) === undefined && !authoredInformation(descriptor)) continue;
          let subject: NativeListenerSubject | undefined;
          try { subject = activation.resolveSubject(descriptor); } catch (cause) {
            report(descriptor, "subject-resolution", cause);
            continue;
          }
          if (subject === undefined) {
            report(descriptor, "subject-resolution", new Error("Canonical interaction subject is not currently realized."));
            continue;
          }
          const invoke = descriptor.kind === "browser" && !informational && !unresolvedBehaviors.has(descriptor.id)
            ? activation.localAction?.(descriptor.key) : undefined;
          if (descriptor.kind === "browser" && !informational && invoke === undefined && occurrence(descriptor) === undefined) {
            report(descriptor, "browser-capability-resolution", new Error(
              `Unknown local interaction action ${JSON.stringify(descriptor.key)} at resolution. Define it on map.actions before activating this descriptor.`,
            ));
            continue;
          }
          if (descriptor.kind === "locus" && activation.dispatch === undefined && occurrence(descriptor) === undefined) {
            report(descriptor, "locus-capability-resolution", new Error("No authoritative interaction dispatcher is configured."));
            continue;
          }
          const state = { consumed: false, retired: false };
          const captured = descriptor.kind === "browser" ? descriptor.args : descriptor.payload;
          let materialized = false;
          const fingerprint = descriptor_fingerprint(descriptor);
          let targetAtStart: EventTarget | undefined;
          let installedTarget: EventTarget | undefined;
          const isolateRefusal = initializing && reportDefault !== undefined;
          let incompleteRollback = false;
          try {
            if (isolateRefusal || initialRefusals.has(descriptor.id)) {
              targetAtStart = resolve_livetree_listener_targets_internal(subject, descriptor.listener.target)[0];
              if (previouslyRefused(descriptor, subject, targetAtStart)) continue;
            }
            const plan = descriptor.eventArgs === undefined ? undefined
              : read_event_argument_plan(descriptor.listener.event, hson_data_value(descriptor.eventArgs));
            const policy = event_occurrence_policy(plan);
            const ownsObservation = () => isCurrent() && !state.retired
              && (canInvoke === undefined || records.get(descriptor.id)?.state === state);
            const mayInvoke = () => ownsObservation() && canInvoke?.() !== false
              && (!informational || occurrence(descriptor) !== undefined || authoredInformation(descriptor));
            const hasCurrentSubject = (): boolean => {
              if (recheckIntent) {
                // Resolve canonical intent, including maintained paths after movement.
                // Delayed work checks identity again before acting on its capture.
                try {
                  const currentEntry = descriptor_array(installed_descriptors(aggregate.systemRoot(system)))
                    .find(candidate => descriptor_id(candidate) === descriptor.id);
                  const currentDescriptor = currentEntry === undefined ? undefined : read_descriptor(currentEntry);
                  const current = currentDescriptor === undefined
                    || descriptor_fingerprint(currentDescriptor) !== fingerprint
                    ? undefined : activation.resolveSubject(currentDescriptor);
                  return current !== undefined && native_subject_identity(current) === native_subject_identity(subject);
                } catch (cause) { report(descriptor, "subject-resolution", cause); return false; }
              }
              if (is_document_listener_binding(subject)) {
                try { return activation.resolveSubject(descriptor) === subject; }
                catch (cause) { report(descriptor, "subject-resolution", cause); return false; }
              }
              return true;
            };
            const reactions = new Map<EventOutcomeScope["status"], Readonly<{
              plan: EventOutcomePlan;
              action: NonNullable<ReturnType<typeof resolve_livemap_action_internal>>;
            }>>();
            const dispatchHosted = activation.dispatchHosted;
            if (!informational && descriptor.eventOutcomes !== undefined) {
              if (invoke === undefined && dispatchHosted === undefined) {
                report(descriptor, "locus-capability-resolution", new Error("Hosted Event outcomes require a continuation that observes Action settlement."));
              } else {
                for (const plan of read_event_outcomes(hson_data_value(descriptor.eventOutcomes))) {
                  const action = activation.localAction?.(plan.key);
                  if (action === undefined) report(descriptor, "browser-capability-resolution",
                    new Error(`No local Action ${JSON.stringify(plan.key)} is registered for the Event's ${plan.name} outcome.`));
                  else reactions.set(plan.name, { plan, action });
                }
              }
            }
            const sourceFor = (event?: Event) => {
              if ("kind" in subject && subject.kind === "mounted-element") return undefined;
              return is_document_listener_binding(subject)
                ? { subjectKind: "document" as const, subject: activation.documentActionSubject!, ...(event === undefined ? {} : { event }) }
                : { subject, ...(event === undefined ? {} : { event }) };
            };
            const deliver = (scope: EventOutcomeScope): void => {
              if (!ownsObservation() || (canObserve ?? canInvoke)?.() === false || !hasCurrentSubject()) return;
              const reaction = reactions.get(scope.status);
              const source = sourceFor();
              if (reaction === undefined || source === undefined) return;
              const failure = (cause: unknown) => report(descriptor, "browser-invocation", cause);
              try {
                const data = event_outcome_arguments(reaction.plan, scope);
                void reaction.action(data, { ...source, onFailure: failure, positional: true }).catch(failure);
              } catch (cause) { failure(cause); }
            };
            const primaryFailure = (cause: unknown) => report(descriptor, descriptor.kind === "browser" ? "browser-invocation" : "locus-invocation", cause);
            const publish = (data: HsonDataValue | undefined): void => {
              if (!mayInvoke() || !hasCurrentSubject()) return;
              try { occurrence(descriptor)?.(data); } catch (cause) { primaryFailure(cause); }
            };
            const invokeCaptured = (data: HsonDataValue | undefined, event: Event | undefined,
              observeRetirement: ObserveListenerRetirement): void => {
              if (informational || !mayInvoke() || !hasCurrentSubject()) return;
              const observation = reactions.size === 0 ? undefined : observe_event_invocation(observeRetirement, deliver, primaryFailure);
              if (invoke !== undefined) {
                const source = sourceFor(event);
                if (source === undefined) { observation?.cancel(); return; }
                const result = invoke(data, { ...source, onFailure: primaryFailure,
                  ...(plan?.some(row => row[0] === "@apply") ? {positional: true as const} : {}),
                  onInvoke: observation?.onInvoke, onPending: observation?.onPending });
                if (observation !== undefined) observation.follow(result);
                else void result.catch(primaryFailure);
                return;
              }
              if (dispatchHosted !== undefined && observation !== undefined) {
                try {
                  const attempt = dispatchHosted(descriptor.key, data);
                  if (attempt === undefined) { observation.cancel(); return; }
                  observation.onInvoke(data);
                  if (attempt.waiting) observation.onPending();
                  follow_hosted_event(attempt.reply, observation);
                } catch (cause) {
                  observation.onInvoke(data);
                  observation.diagnose(cause);
                  observation.settle("fail");
                }
                return;
              }
              const dispatch = activation.dispatch;
              if (descriptor.kind !== "locus" || dispatch === undefined) return;
              try { void Promise.resolve(dispatch(descriptor.key, data)).catch(primaryFailure); }
              catch (cause) { primaryFailure(cause); }
            };
            const handler = (event: Event, _consumeOnce: () => void, observeRetirement: ObserveListenerRetirement,
              dispatchCaptured: DispatchCapturedEvent, access: EventOccurrenceAccess): void => {
              if (!mayInvoke() || !hasCurrentSubject()) return;
              try {
                if (plan === undefined) dispatchCaptured(captured, informational ? publish : invokeCaptured);
                else run_event_occurrence(plan, event, access,
                  (capture, resume) => dispatchCaptured(capture, (selected, native, _observe, guard) => resume(selected, native, guard), true),
                  { apply: (data, native) => invokeCaptured(data, native, observeRetirement), publish,
                    mayApply: () => descriptor.kind === "browser" ? invoke !== undefined : activation.dispatch !== undefined,
                    mayPublish: () => occurrence(descriptor) !== undefined,
                  });
              } catch (cause) {
                report(descriptor, descriptor.kind === "browser" ? "browser-invocation" : "locus-invocation", cause, true);
              }
            };
            // Hosted reporting handles this warning without exposing the native tree.
            const listener = reportDefault !== undefined && descriptor.listener.missingTarget === "warn"
              ? { ...descriptor.listener, missingTarget: "throw" as const } : descriptor.listener;
            const sub = install_livetree_listener(subject, listener, handler, {
              owningListeners,
              matchesOccurrence: event_argument_origin(plan),
              occurrence: policy,
              onInstalledTarget: target => { installedTarget = target; },
              isCurrent: () => !state.retired && isCurrent(),
              onNativeOnce: () => { state.consumed = true; },
              onRollbackIncomplete: () => { incompleteRollback = true; },
              ...(policy.timing?.kind === "debounce" ? { canInvokeDeferred: hasCurrentSubject } : {}),
              canObserve,
              ...(canInvoke === undefined && policy.timing === undefined ? {} : { canInvoke: mayInvoke }),
            });
            let target: EventTarget | undefined;
            try {
              if (isCurrent() && (!is_document_listener_binding(subject) || activation.documentBinding === subject)) {
                target = installedTarget;
              }
            } catch (cause) {
              try { sub.off(); } catch { incompleteRollback = true; /* Keep native rollback reachable through the activation. */ }
              throw cause;
            }
            if (target === undefined) {
              try { sub.off(); }
              catch (cause) { incompleteRollback = true; throw cause; }
              continue;
            }
            records.set(descriptor.id, Object.freeze({
              fingerprint,
              owner: registration_owner(subject),
              target,
              ...(is_document_listener_binding(subject) ? { documentBinding: subject } : {}),
              sub,
              state,
            }));
            materialized = true;
          } catch (cause) {
            if (isolateRefusal && incompleteRollback) {
              throw new Error("Event listener initialization left an unresolved native release.", { cause });
            }
            if (isolateRefusal && targetAtStart !== undefined) {
              initialRefusals.set(descriptor.id, { fingerprint, owner: native_subject_identity(subject), target: targetAtStart });
            }
            report(descriptor, "listener-installation", cause);
          }
          if (materialized && initializing) activationInitializationMaterializationHook?.();
        }
      } while (pending && isCurrent());
    } finally {
      for (const id of suspended.keys()) {
        const record = records.get(id);
        if (record === undefined) continue;
        records.delete(id);
        try { record.sub.off(); }
        catch (cause) { report_livetree_runtime_failure("Canonical Event reorder cleanup failed.", cause); }
      }
      reconciling = false;
    }
  };

  const dispose = (): void => {
    if (disposing) return;
    disposed = true;
    disposing = true;
    pending = false;
    const failures: unknown[] = [];
    const release = (operation: (() => void) | undefined): void => {
      try { operation?.(); } catch (cause) { failures.push(cause); }
    };
    try {
      release(stopCommit);
      release(stopRestore);
      release(stopRealizations);
      release(stopReceiving);
      release(stopRetirement);
      stopRetirement = undefined;
      stopCommit = undefined;
      stopRestore = undefined;
      stopRealizations = undefined;
      stopReceiving = undefined;
      // Native releases remove themselves from this scope only after detaching.
      for (const off of [...owningListeners]) release(off);
      records.clear();
      initialRefusals.clear();
      unresolvedBehaviors.clear();
    } finally { disposing = false; }
    if (failures.length > 0) throw failures[0];
  };

  try {
    stopRetirement = observe_library_retirement_internal(activation.documentHandle, dispose);
    if (!consequenceDriven) {
      if (aggregate.observe === undefined || aggregate.observeRestore === undefined) throw new Error("Editable Event observation is unavailable.");
      const fixed = activation.fixedReceiving?.subject;
      const onOrdinaryPublication = () => {
        // Hosted acceptance publishes commit and restore observers before exact
        // native correspondence. A fixed attached handle can be temporarily
        // unavailable during that gap without retiring its registrations.
        if (fixed !== undefined && !fixed.retired() && fixed.resolve() === undefined) return;
        reconcile();
      };
      stopCommit = aggregate.observe(onOrdinaryPublication, library.identity);
      stopRestore = aggregate.observeRestore(onOrdinaryPublication, library.identity);
      stopRealizations = activation.observeRealizations?.(onOrdinaryPublication);
      // The matching attachment subscribed first and qualifies its native
      // correspondence before this observer reads the accepted descriptors.
      if (fixed !== undefined) stopReceiving = aggregate.observeReceivingConsequences(() => reconcile());
    }
    activationInitializationHook?.();
    reconcile();
    initializing = false;
    captureRealization?.({
      qualify(assertCurrent, accepted) {
        if (!isCurrent() || reconciling) throw new Error("Canonical Event realization is unavailable for publication.");
        const failures: unknown[] = [];
        qualificationFailures = failures;
        qualificationGuard = assertCurrent;
        try { reconcile(accepted); } finally { qualificationFailures = undefined; qualificationGuard = undefined; }
        if (failures.length) throw new AggregateError(failures, "Canonical Event realization did not qualify.");
      },
      observeIntent({ before, after, resetLibraries }, release, change) {
        if (!isCurrent() || before.length === 0 || records.size === 0 && initialRefusals.size === 0) return;
        const predecessors = new Map(read_descriptors(before).map(entry => [entry.id, entry]));
        // A consequence can carry only the shared partition. Treat absence
        // as retirement only for intent observed in that exact predecessor.
        const successors = new Map(read_descriptors(after).map(entry => [entry.id, entry]));
        for (const [id, refusal] of initialRefusals) {
          const previous = predecessors.get(id), next = successors.get(id);
          if (previous !== undefined && (next === undefined || resetLibraries?.includes(previous.subject.library)
            || descriptor_fingerprint(next) !== refusal.fingerprint
            || !continues_registration_subject(previous.subject, next.subject, change))) initialRefusals.delete(id);
        }
        for (const [id, record] of records) {
          const previous = predecessors.get(id);
          if (record.state.retired || previous === undefined) continue;
          const next = successors.get(id);
          if (next !== undefined && !resetLibraries?.includes(previous.subject.library)
            && descriptor_fingerprint(next) === record.fingerprint
            && continues_registration_subject(previous.subject, next.subject, change)) continue;
          record.state.retired = true;
          release(() => {
            record.sub.off();
            if (records.get(id) === record) records.delete(id);
          });
        }
      },
    });
  } catch (cause) {
    try { dispose(); } catch { /* Preserve the initialization failure after complete rollback attempts. */ }
    throw cause;
  }

  return dispose;
}

function snapshot_activation(options: InteractionActivationOptions, currentTree?: () => LiveTree,
  dispatchHosted?: DispatchHostedEvent): ActivationSnapshot {
  const map = options.map;
  const tree = options.tree;
  const documentNames = internal_livemap_aggregate_authority(map).hostedRegistry().libraries
    .filter((entry) => entry.scope === undefined && entry.mode === "document").map((entry) => entry.name);
  const document = options.document ?? (documentNames.length === 1 ? documentNames[0] : undefined);
  if (document === undefined || !documentNames.includes(document)) {
    throw new TypeError("Canonical interaction activation requires a selected document Library.");
  }
  const dispatch = options.dispatch;
  const onFailure = options.onFailure;
  const eventInformation = options.eventInformation;
  if (eventInformation !== undefined && typeof eventInformation !== "boolean") {
    throw new TypeError("Event information permission must be a boolean.");
  }
  if (dispatch !== undefined && typeof dispatch !== "function") {
    throw new TypeError("Canonical interaction dispatcher must be a function.");
  }
  if (onFailure !== undefined && typeof onFailure !== "function") {
    throw new TypeError("Canonical interaction failure observer must be a function.");
  }
  const runtime = runtime_for_tree(tree);
  const documentHandle = map.doc.must(document);
  const aggregate = internal_livemap_aggregate_authority(map);
  const attached = currentTree === undefined ? attached_subject_for_tree(tree) : undefined;
  const initialNode = attached?.resolve();
  const receiving = initialNode === undefined ? undefined : aggregate.currentReceivingDocument(document);
  const binding = receiving === undefined ? undefined : livemap_document_listener_binding(documentHandle.document);
  const canInvoke = initialNode !== undefined && binding !== undefined && binding.realization === attached?.root()
    ? document_binding_for_node(initialNode)?.nativeCallbacks?.canInvoke : undefined;
  const fixedReceiving = attached === undefined || canInvoke === undefined ? undefined : { subject: attached, canInvoke };
  const getTree = () => {
    const current = currentTree === undefined ? tree : currentTree();
    if (runtime_for_tree(current) !== runtime) throw new Error("Document interaction provider changed its owning runtime.");
    return current;
  };
  const standaloneBinding: DocumentListenerBinding = Object.freeze({
    kind: "document", get realization() { return active_subject_for_tree(getTree()); }, library: documentHandle.document, runtime,
    get document() { return realized_document_for_listener(getTree()); },
    assertActive() {
      if (getTree().isDisposed) throw new Error("Document interaction realization is disposed.");
      void documentHandle.rev;
    },
  });
  const documentBinding = () => {
    const realization = active_subject_for_tree(getTree());
    const candidate = livemap_document_listener_binding(documentHandle.document);
    return candidate !== undefined && candidate.runtime === runtime && candidate.realization === realization
      ? candidate : standaloneBinding;
  };
  return Object.freeze({
    aggregate, document, documentHandle, documentActionSubject: documentHandle, fixedReceiving,
    get documentBinding() { return documentBinding(); }, dispatch, dispatchHosted, onFailure,
    authoredDocumentEvents: authored_document_events(map),
    localAction: (key: string) => resolve_livemap_action_internal(map, key),
    // Only the owned Document activation can associate a portable descriptor with a local transfer.
    ...(currentTree === undefined || dispatchHosted !== undefined || eventInformation === false
      ? {} : { documentOccurrence: aggregate.resolveDocumentOccurrence }),
    observeRealizations: (reconcile: () => void) => observe_livetree_realizations_internal(getTree(), reconcile),
    resolveSubject(descriptor: InteractionDescriptor): NativeListenerSubject | undefined {
      if (descriptor.subject.library !== document) return undefined;
      if (descriptor.subject.kind === "document") {
        const binding = documentBinding();
        binding.assertActive();
        return binding;
      }
      const path = validate_document_path(descriptor.subject.path);
      const tree = getTree(), subject = active_subject_for_tree(tree);
      const root = subject.$_tag === ROOT_TAG ? subject : { $_tag: ROOT_TAG, $_content: [subject] };
      let node;
      try { node = resolve_document_path(root, "document", path); }
      catch { return undefined; }
      return is_Node(node) ? wrap_in_tree(tree, node) : undefined;
    },
  });
}

function native_subject_identity(subject: NativeListenerSubject): object {
  if (is_document_listener_binding(subject)) return subject;
  if ("kind" in subject && subject.kind === "mounted-element") return subject.owner;
  return attached_subject_for_tree(subject) ?? active_subject_for_tree(subject);
}

function registration_owner(subject: NativeListenerSubject): object {
  return (is_document_listener_binding(subject) ? subject.registrationOwner : undefined) ?? native_subject_identity(subject);
}

/** Read only the selected installed system member; drafts keep their ordered authority. */
function installed_descriptors(root: import("../../core/types.js").HsonNode): OrderedProjectedValue {
  if (kind_live_path(root, []) !== "object") throw new Error("Canonical interaction object is malformed.");
  const descriptors = project_live_path(root, ["descriptors"]);
  if (descriptors === undefined) throw new Error("Canonical interaction member descriptors is missing.");
  return descriptors;
}

function interaction_storage(target: object): Storage {
  const draft = interaction_draft_capability_internal(target);
  if (draft !== undefined) return Object.freeze({ update: draft.update });
  const aggregate = internal_livemap_aggregate_authority(target);
  return Object.freeze({
    update: (edit) => commit_interaction_edit_internal(aggregate, edit),
  });
}

function read_descriptors(value: OrderedProjectedValue): readonly RuntimeDescriptor[] {
  return Object.freeze(descriptor_array(value).map(read_descriptor));
}

/** Consume installed canonical state, normalizing envelope order independently of exact Data order. */
function read_descriptor(entry: OrderedProjectedObject): RuntimeDescriptor {
  const kind = member(entry, "kind");
  const base = {
    id: require_string(member(entry, "id")),
    subject: read_subject(require_object(member(entry, "subject"))),
    listener: read_listener(require_object(member(entry, "listener"))),
    key: require_string(member(entry, "key")),
  };
  if (kind !== "browser" && kind !== "locus") throw new Error("Canonical interaction descriptor discriminant is malformed.");
  const input = member(entry, kind === "browser" ? "args" : "payload");
  const data = input === undefined ? undefined : hson_data_from_value(input);
  const plan = member(entry, "eventArgs");
  const outcomes = member(entry, "eventOutcomes");
  return Object.freeze(interaction_descriptor(base.id, base.subject, base.listener, kind, base.key, data,
    plan === undefined ? undefined : hson_data_from_value(plan),
    outcomes === undefined ? undefined : hson_data_from_value(outcomes)));
}

function read_subject(value: OrderedProjectedObject): InteractionSubject {
  const library = require_string(member(value, "library"));
  if (member(value, "kind") === "document") return Object.freeze({ library, kind: "document" });
  const path = validate_document_path(member(value, "path"));
  return Object.freeze({ library, path });
}

function read_listener(value: OrderedProjectedObject): InteractionListener {
  const timing = member(value, "timing");
  return Object.freeze({
    event: require_string(member(value, "event")),
    target: require_listener_target(member(value, "target")),
    capture: require_boolean(member(value, "capture")),
    once: require_boolean(member(value, "once")),
    passive: member(value, "passive") === null ? null : require_boolean(member(value, "passive")),
    missingTarget: require_missing_policy(member(value, "missingTarget")),
    preventDefault: require_boolean(member(value, "preventDefault")),
    stopPropagation: require_boolean(member(value, "stopPropagation")),
    stopImmediatePropagation: require_boolean(member(value, "stopImmediatePropagation")),
    ...(timing === undefined ? {} : { timing: read_ordered_interaction_timing(timing) }),
  });
}

function member(value: OrderedProjectedObject, name: string): OrderedProjectedValue | undefined {
  return value.entries.find(([key]) => key === name)?.[1];
}
function require_object(value: OrderedProjectedValue | undefined): OrderedProjectedObject {
  if (!is_ordered_projected_object(value)) throw new Error("Canonical interaction object is malformed.");
  return value;
}
function require_string(value: OrderedProjectedValue | undefined): string {
  if (typeof value !== "string") throw new Error("Canonical interaction string is malformed.");
  return value;
}
function require_boolean(value: OrderedProjectedValue | undefined): boolean {
  if (typeof value !== "boolean") throw new Error("Canonical interaction boolean is malformed.");
  return value;
}

function require_listener_target(value: OrderedProjectedValue | undefined): InteractionListener["target"] {
  if (is_native_listener_target(value)) return value;
  throw new Error("Canonical interaction listener target is malformed.");
}

function require_missing_policy(value: OrderedProjectedValue | undefined): InteractionListener["missingTarget"] {
  if (value === "ignore" || value === "warn" || value === "throw") return value;
  throw new Error("Canonical interaction missing-target policy is malformed.");
}

function continues_registration_subject(before: InteractionSubject, after: InteractionSubject,
  change: ReceivingDocumentConsequence | undefined): boolean {
  if (before.library !== after.library) return false;
  if (before.kind === "document" || after.kind === "document") return before.kind === after.kind;
  const from = validate_document_path(before.path);
  try {
    const retained = change === undefined ? from : map_receiving_subject(change, from);
    return retained !== undefined && document_path_equal(retained, validate_document_path(after.path));
  } catch { return false; }
}

function descriptor_fingerprint(descriptor: RuntimeDescriptor): string {
  const fields: Array<readonly [string, OrderedProjectedValue]> = [["id", descriptor.id]];
  // A canonical path rewrite follows the same local subject. It must not
  // replace that subject's listener or reset once/resource ownership.
  if (descriptor.subject.kind === "document") {
    fields.push(["subject", ordered_projected_object([["library", descriptor.subject.library], ["kind", "document"]])]);
  }
  // read_descriptor fixes listener field order. Its Data carriers are already
  // admitted; fingerprinting must not repeat public admission or plan decoding.
  fields.push(["listener", ordered_projected_object(Object.entries(descriptor.listener).map(([name, value]) =>
    [name, value !== null && typeof value === "object" ? ordered_projected_object(Object.entries(value)) : value]))],
    ["kind", descriptor.kind], ["key", descriptor.key]);
  const input = descriptor.kind === "browser" ? descriptor.args : descriptor.payload;
  if (input !== undefined) fields.push([descriptor.kind === "browser" ? "args" : "payload", hson_data_value(input)]);
  if (descriptor.eventArgs !== undefined) fields.push(["eventArgs", hson_data_value(descriptor.eventArgs)]);
  if (descriptor.eventOutcomes !== undefined) fields.push(["eventOutcomes", hson_data_value(descriptor.eventOutcomes)]);
  return emit_ordered_json(ordered_projected_object(fields));
}

function follow_hosted_event(reply: Promise<LocusClientActionResult>,
  observation: NonNullable<ReturnType<typeof observe_event_invocation>>): void {
  void reply.then(outcome => {
    if (outcome.type === "ack") { observation.settle("ok", outcome.result); return; }
    observation.diagnose(Object.assign(new Error(outcome.error.message, { cause: outcome.error }),
      { code: outcome.error.code }));
    observation.settle(outcome.error.code === "LOCUS_ACTION_OUTCOME_NORMALIZATION_FAILED" ? "unk" : "fail");
  }, (cause: unknown) => {
    observation.diagnose(cause);
    const known = cause instanceof Error && "delivery" in cause && cause.delivery === "not-submitted";
    observation.settle(known ? "fail" : "unk");
  });
}
