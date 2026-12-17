import { native_origin_rule } from "../../internal/native-event-profiles.js";
import type { HsonNode } from "../../core/types.js";
import type { LiveTreeActionContext, LiveTreeActions } from "../../types/livetree-action.types.js";
import type { InteractionListener } from "../../types/interaction.descriptor.types.js";
import { is_ordinary_element_node } from "../../core/node-guards.js";
import { authored_event_args, fail_event_reference, parse_named_document_event, standalone_event_reference_issue, type AuthoredEventReference } from "../../internal/authored-events.js";
import { prepare_event_outcomes } from "../../internal/authored-event-outcomes.js";
import { event_outcome_arguments, outcome_needs_scope } from "../../internal/event-outcome-plan.js";
import { observe_event_invocation, type EventOutcomeScope } from "../../internal/event-outcomes.js";
import { encode_event_argument_plan, event_argument_origin, event_occurrence_policy, read_event_argument_plan, fixed_event_application, run_event_occurrence, type DeferredEventArgument, type EventOccurrenceAccess, type EventOccurrencePolicy } from "../../internal/event-argument-plan.js";
import { make_local_actions } from "../../internal/local-actions.js";
import { hson_data_from_value, type HsonDataValue } from "../data/hson-data.js";
import { create_staged_livetree_in_runtime } from "./creation/create-livetree.js";
import { parent_for_node } from "./lifecycle/graph-ownership.js";
import { assert_mutation_publication_available } from "./lifecycle/mutation-publication.js";
import { assert_livetree_node_active, observe_livetree_node_terminal } from "./livetree-state.js";
import { construct_exact_runtime_livetree, type LiveTree } from "./livetree.js";
import type { DispatchCapturedEvent, ObserveListenerRetirement } from "./managers/listener-builder.js";
import type { LifecycleOwner } from "./managers/lifecycle-registry.js";
import {
  active_subject_for_tree,
  attached_subject_for_tree,
  report_livetree_runtime_failure,
  runtime_for_node,
  runtime_for_tree,
} from "./runtime/livetree-runtime.js";

type EventSource = Required<Pick<LiveTreeActionContext, "subject">> & Pick<LiveTreeActionContext, "event">;
type ActionEnvironment = ReturnType<typeof make_local_actions<LiveTreeActionContext, EventSource>>;

const rootHandles = new WeakMap<HsonNode, WeakRef<LiveTree>>();
const actionEnvironments = new WeakMap<LifecycleOwner, ActionEnvironment>();

/** Keep the original root handle available for context without retaining unused handles. @internal */
export function remember_livetree_action_root(tree: LiveTree, node: HsonNode): void {
  if (parent_for_node(node) === undefined && rootHandles.get(node)?.deref() === undefined) {
    rootHandles.set(node, new WeakRef(tree));
  }
}

function actionRootFor(subject: HsonNode): HsonNode {
  assert_mutation_publication_available(subject);
  // Current graph ownership keeps aliases in sync through detach and reattachment.
  let root = subject;
  for (let parent = parent_for_node(subject); parent !== undefined; parent = parent_for_node(parent)) {
    // Relationship wrappers and borrowed carriers without a tree handle do not own an environment.
    if (rootHandles.has(parent) || is_ordinary_element_node(parent)) root = parent;
  }
  return root;
}

function attachedActionOwner(tree: LiveTree): Readonly<{ tree: LiveTree; subject: NonNullable<ReturnType<typeof attached_subject_for_tree>> }> | undefined {
  const attached = attached_subject_for_tree(tree);
  if (attached === undefined) return undefined;
  attached.assertActive();
  const root = attached.root()!;
  const owner = root === attached.resolve() ? tree : construct_exact_runtime_livetree(root);
  return { tree: owner, subject: attached_subject_for_tree(owner)! };
}

export function livetree_actions_for(tree: LiveTree): LiveTreeActions {
  const attached = attachedActionOwner(tree);
  if (attached !== undefined) {
    let environment = actionEnvironments.get(attached.subject);
    if (environment === undefined) {
      const owner = attached.tree;
      environment = make_local_actions<LiveTreeActionContext, EventSource>(
        source => source === undefined ? { tree: owner } : { tree: owner, subject: source.subject,
          ...(source.event === undefined ? {} : { event: source.event }) },
        attached.subject.assertActive,
      );
      actionEnvironments.set(attached.subject, environment);
    }
    return environment.registry;
  }
  const subject = active_subject_for_tree(tree);
  const root = actionRootFor(subject);
  const runtime = runtime_for_tree(tree);
  let environment = actionEnvironments.get(root);
  if (environment === undefined) {
    // Wrap an already-owned root without minting identity if no handle remains.
    const owner = rootHandles.get(root)?.deref()
      ?? (root === subject ? tree : create_staged_livetree_in_runtime(root, runtime));
    environment = make_local_actions<LiveTreeActionContext, EventSource>(
      source => source === undefined ? { tree: owner } : { tree: owner, subject: source.subject,
          ...(source.event === undefined ? {} : { event: source.event }) },
      () => {
        assert_livetree_node_active(root, "use actions");
        if (runtime_for_node(root) !== runtime) throw new Error("LiveTree action owner is no longer active in its runtime.");
      },
    );
    actionEnvironments.set(root, environment);
    observe_livetree_node_terminal(root, () => {
      actionEnvironments.delete(root);
      rootHandles.delete(root);
    });
  }
  return environment.registry;
}

export function parse_livetree_authored_event(source: string): Readonly<{
  listener: InteractionListener;
  occurrence: EventOccurrencePolicy;
  matchesOccurrence?: (event: Event) => boolean;
  bind: (tree: LiveTree) => Readonly<{
    actionOwner: LifecycleOwner;
    handler: (event: Event, consumeOnce: () => void, observeRetirement: ObserveListenerRetirement, dispatch: DispatchCapturedEvent, access: EventOccurrenceAccess) => void;
  }>;
}> {
  const operation = "LiveTree.listen.event";
  const { kind, key, listener, args, family, bindings, steps, outcomes } = parse_named_document_event(source, operation);
  if (kind === "locus") {
    throw new TypeError("LiveTree.listen.event requires a local: action. A standalone LiveTree cannot dispatch host: actions.");
  }
  const invalid = (message: string, site: AuthoredEventReference): never => fail_event_reference(message, site, operation);
  const read = (site: AuthoredEventReference) => invalid(standalone_event_reference_issue(site), site);
  const { data, eventArgs } = authored_event_args(args, read, invalid, () => {}, undefined, bindings, steps);
  const origin = family !== undefined && native_origin_rule(family) ? family : undefined;
  const authoredPlan: readonly DeferredEventArgument[] | undefined = origin === undefined ? eventArgs : [[origin], ...(eventArgs ?? [])];
  const plan = authoredPlan === undefined ? undefined : read_event_argument_plan(listener.event, encode_event_argument_plan(authoredPlan));
  const captured = data === undefined ? undefined : hson_data_from_value(data);
  const reactions = prepare_event_outcomes(outcomes, read, invalid, () => {});
  const onFailure = (cause: unknown) =>
    report_livetree_runtime_failure(`LiveTree action ${JSON.stringify(key)} failed during event dispatch.`, cause);
  return {
    listener,
    occurrence: event_occurrence_policy(plan),
    matchesOccurrence: event_argument_origin(plan),
    bind(tree) {
      const actionOwner = attachedActionOwner(tree)?.subject ?? actionRootFor(active_subject_for_tree(tree));
      const resolve = (key: string) => {
        const action = actionEnvironments.get(actionOwner)?.resolve(key);
        if (action === undefined) {
          throw new Error(`Unknown local action ${JSON.stringify(key)}. Define it on tree.actions before calling tree.listen.event().`);
        }
        return action;
      };
      // Prebind literal arguments before native setup, including secondary arguments.
      const action = kind === "informational" ? undefined : resolve(key);
      const fixed = plan === undefined ? { data: captured } : fixed_event_application(plan);
      const bound = fixed === undefined ? undefined : action?.bindArgs(fixed.data);
      const terminal = new Map(reactions.map(plan => {
        const outcome = resolve(plan.key);
        const boundOutcome = plan.fields.some(field => outcome_needs_scope(field.operand)) ? undefined
          : outcome.bindArgs(event_outcome_arguments(plan, { status: plan.name }));
        const onFailure = (cause: unknown) =>
          report_livetree_runtime_failure(`LiveTree Event ${plan.name} Action ${JSON.stringify(plan.key)} failed.`, cause);
        return [plan.name, (scope: EventOutcomeScope) => {
          const subject = { subject: tree, onFailure, positional: true as const };
          try {
            const settlement = boundOutcome === undefined
              ? outcome.invoke(event_outcome_arguments(plan, scope), subject) : boundOutcome(subject);
            void settlement.catch(onFailure);
          } catch (cause) { onFailure(cause); }
        }] as const;
      }));
      const invokeCaptured = (data: HsonDataValue | undefined, event: Event | undefined, observeRetirement: ObserveListenerRetirement) => {
        if (action === undefined) return;
        const invocation = { subject: tree, event, onFailure, positional: true as const };
        if (terminal.size === 0) {
          void (bound === undefined ? action.invoke(data, invocation) : bound(invocation));
          return;
        }
        const observation = observe_event_invocation(observeRetirement,
          scope => terminal.get(scope.status)?.(scope),
          cause => report_livetree_runtime_failure("LiveTree Event settlement observer failed.", cause));
        if (observation === undefined) return;
        const observed = { ...invocation, onInvoke: observation.onInvoke, onPending: observation.onPending };
        observation.follow(bound === undefined ? action.invoke(data, observed) : bound(observed));
      };
      return { actionOwner, handler: (event, _consumeOnce, observeRetirement, dispatch, access) => {
        try {
          if (plan === undefined) dispatch(captured, invokeCaptured);
          else run_event_occurrence(plan, event, access,
            (capture, resume) => dispatch(capture, (selected, native, _observe, guard) => resume(selected, native, guard), true),
            { apply: (data, native) => invokeCaptured(data, native, observeRetirement), publish() {} });
        } catch (cause) {
          report_livetree_runtime_failure(`LiveTree action ${JSON.stringify(key)} could not extract Event arguments.`, cause);
        }
      } };
    },
  };
}
