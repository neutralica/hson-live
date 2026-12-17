import { action_event_arguments } from "../../../internal/action-args.js";
import { event_outcome_arguments } from "../../../internal/event-outcome-plan.js";
import { hson_data_from_value, hson_data_value } from "../../data/hson-data.js";
import { ordered_projected_value_at } from "../../../core/ordered-projected-value-mutation.js";
import { is_executable_data } from "../../../internal/executable-signature.js";

/** Run an independently reviewed secondary effect for one invocation's admitted operands. */
export function deliverReviewedOutcome(record, effects, handlers, args, status, result, current, report) {
  const outcome = record.outcomes?.find(item => item.name === status);
  const effect = effects?.find(item => item.phase === status && item.name === outcome?.key);
  if (effect === undefined || !current()) return;
  try {
    const payload = action_event_arguments(event_outcome_arguments(outcome, {status, args, result}), effect);
    const named = payload === undefined ? undefined : hson_data_value(payload);
    const values = effect.parameters.map(parameter => {
      const field = named === undefined ? undefined : ordered_projected_value_at(named, [parameter.name]);
      if (field === undefined && parameter.optional) return;
      if (field === undefined || !is_executable_data(parameter.type, field)) throw new TypeError("Invalid Event outcome argument.");
      const data = hson_data_from_value(field);
      return parameter.exactData ? data : data.materialize();
    });
    if (!current()) return;
    const returned = handlers[effect.name](...values);
    if (returned !== undefined) void Promise.resolve(returned).catch(report);
  } catch (cause) { report(cause); }
}
