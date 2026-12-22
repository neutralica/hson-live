import { action_event_arguments } from "../../../internal/action-args.js";
import { is_ordered_projected_object } from "../../../core/ordered-projected-value.js";
import { ordered_projected_value_at, ordered_projected_value_set } from "../../../core/ordered-projected-value-mutation.js";
import { maintainedInput } from "../../livemap/closed/browser-local-binding.js";

export function editArgument(args) {
  const selected = action_event_arguments(args, {parameters: [{name: "value", type: "str"}]});
  return selected?.materialize()?.value;
}

export function draftEdit(state, value, sources, graph, retired, draft) {
  const source = sources[graph.edit.source];
  if (retired.has(source[0]) || typeof value !== "string" || value.length > 65536) {
    throw new Error("Unavailable browser-local draft edit.");
  }
  const base = draft ?? maintainedInput(state.doc.root, source);
  if (!source[1] && typeof base === "string") return value;
  if (!is_ordered_projected_object(base) || typeof ordered_projected_value_at(base, [graph.edit.field]) !== "string") {
    throw new Error("Unavailable browser-local draft source.");
  }
  return ordered_projected_value_set(base, [graph.edit.field], value);
}
