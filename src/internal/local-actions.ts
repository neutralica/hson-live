import { admit_data_input, type HsonDataInput, type HsonDataValue } from "../api/data/hson-data.js";
import { is_hson_identifier } from "../core/hson-name.js";
import type { LocalActionRegistry, LocalActionResult } from "../types/local-action.types.js";
import { capture_action_args, action_args_error, action_event_arguments, capture_action_signature } from "./action-args.js";

type EventInvocation<Source> = Source & Readonly<{
  onFailure: (cause: unknown) => void;
  positional?: true;
  onInvoke?: (args: HsonDataValue | undefined) => void;
  onPending?: () => void;
}>;
type LocalActionDefinition<Source> = Readonly<{
  invoke: (args: HsonDataInput | undefined, source?: EventInvocation<Source>) => Promise<LocalActionResult>;
  bindArgs: (args: HsonDataInput | undefined) => (source: EventInvocation<Source>) => Promise<LocalActionResult>;
}>;

/** One local executor for immediate calls and listener-bound capabilities. */
export function make_local_actions<Context extends object, Source>(
  makeContext: (source: Source | undefined) => Context,
  assertOwnerActive?: () => void,
) {
  const definitions = new Map<string, LocalActionDefinition<Source>>();
  const registry: LocalActionRegistry<Context> = Object.freeze({
    define(name, handler, options) {
      assertOwnerActive?.();
      if (!is_hson_identifier(name)) throw new TypeError("Local action name must be a governed Hson identifier.");
      if (typeof handler !== "function") throw new TypeError(`Local action ${JSON.stringify(name)} requires an executable handler.`);
      const contract = capture_action_args(options, "Local action", "local action");
      const signature = capture_action_signature(options?.signature);
      // Options can call application getters that reenter registration or retire the owner.
      assertOwnerActive?.();
      if (definitions.has(name)) throw new TypeError(`Local action ${JSON.stringify(name)} is already defined.`);

      const captureArgs = (args: HsonDataInput | undefined): HsonDataValue | undefined =>
        args === undefined ? undefined : admit_data_input(args);
      const qualifyArgs = (data: HsonDataValue | undefined): void => {
        const error = action_args_error(contract, data, "Local action");
        if (error !== undefined) throw new TypeError(error);
      };
      const execute = async (getArgs: () => HsonDataValue | undefined, source?: EventInvocation<Source>,
        qualified?: Readonly<{ data: HsonDataValue | undefined }>): Promise<LocalActionResult> => {
        const onFailure = source?.onFailure;
        try {
          const selected = getArgs();
          const data = qualified !== undefined ? qualified.data : action_event_arguments(selected, signature, source?.positional === true);
          assertOwnerActive?.();
          source?.onInvoke?.(selected);
          if (!qualified) qualifyArgs(data);
          const context = Object.freeze(makeContext(source));
          const returned = handler(context, data);
          const pending = actionSettlement(returned);
          // Only an asynchronous return starts client waiting. Snapshot synchronous
          // Data before application microtasks can change it.
          if (pending !== undefined) {
            source?.onPending?.();
            // The invocation stack owns the native context. The Promise needs
            // only the diagnostic callback and result admission.
            return finish_async_action(pending, onFailure);
          }
          return action_success(returned);
        } catch (cause) {
          // Preserve the original cause and report synchronous failures during dispatch.
          onFailure?.(cause);
          return actionFailure(cause);
        }
      };
      definitions.set(name, {
        invoke: (args, source) => execute(() => captureArgs(args), source),
        bindArgs(args) {
          // Authored listeners validate once, before touching a native target.
          const selected = captureArgs(args);
          const data = action_event_arguments(selected, signature);
          qualifyArgs(data);
          return source => execute(() => selected, source, { data });
        },
      });
    },
    async trigger(name, args) {
      try { assertOwnerActive?.(); }
      catch (cause) { return actionFailure(cause); }
      if (!is_hson_identifier(name)) return actionFailure(new TypeError("Local action name must be a governed Hson identifier."));
      const definition = definitions.get(name);
      if (definition === undefined) return actionFailure(new Error(`Unknown local action ${JSON.stringify(name)}.`));
      return definition.invoke(args);
    },
  });
  return { registry, resolve: (name: string) => definitions.get(name) };
}

function actionSettlement(value: unknown): Promise<unknown> | undefined {
  if ((typeof value !== "object" || value === null) && typeof value !== "function") return undefined;
  try {
    // Keep native await semantics for Promises, including their own settlement and rejection.
    if (value instanceof Promise) return value;
  } catch { /* A trapping prototype can still expose a valid thenable. */ }

  const then: unknown = Reflect.get(value, "then");
  if (typeof then !== "function") return undefined;
  // Let Promise resolution schedule assimilation using the single captured getter result.
  return Promise.resolve({ then(resolve: (value: unknown) => void, reject: (cause: unknown) => void) {
    Reflect.apply(then, value, [resolve, reject]);
  } });
}

function action_success(value: unknown): LocalActionResult {
  return value === undefined ? Object.freeze({ ok: true })
    : Object.freeze({ ok: true, result: admit_data_input(value) });
}

async function finish_async_action(settlement: Promise<unknown>, onFailure: ((cause: unknown) => void) | undefined): Promise<LocalActionResult> {
  try { return action_success(await settlement); }
  catch (cause) {
    onFailure?.(cause);
    return actionFailure(cause);
  }
}

function actionFailure(cause: unknown): LocalActionResult {
  let message = "Local action failed.";
  try {
    if (cause instanceof Error) {
      const detail = cause.message;
      if (typeof detail === "string") message = detail;
    }
  } catch { /* A thrown value may have a trapping prototype or message accessor. */ }
  return Object.freeze({ ok: false, error: Object.freeze({ message, cause }) });
}
