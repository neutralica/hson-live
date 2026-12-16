import { event_outcome_arguments } from "../../../internal/event-outcome-plan.js";
import { admit_data_input, hson_data_from_value, hson_data_value } from "../../data/hson-data.js";
import { ordered_projected_value_at } from "../../../core/ordered-projected-value-mutation.js";
import { is_executable_data } from "../../../internal/executable-signature.js";
import { eventFingerprint } from "../../livemap/closed/events-core.js";
import { matchBrowserLocal } from "../../livemap/closed/browser-local-binding.js";

/** A result belongs to one admitted Event occurrence and one owned Data member. */
export function browserOccurrenceReturns(plan, handlers, owner) {
  const lanes = new Map();
  function retire(lane) {
    for (const attempt of lane.observations) {
      attempt.finish = undefined;
      attempt.pending = undefined;
    }
    lane.observations.clear();
    lane.attempt = undefined;
  }
  function binding(record) {
    const fingerprint = eventFingerprint(record.spec);
    for (const [site, lane] of lanes) {
      if (lane.token === record.token && lane.fingerprint === fingerprint) return site;
    }
    return matchBrowserLocal(plan, record.spec);
  }
  function clear() {
    const removed = [...lanes.keys()];
    for (const lane of lanes.values()) retire(lane);
    lanes.clear();
    owner.discard(removed);
  }
  return {
    clear,
    binding,
    reconcile(records) {
      const next = new Map();
      for (const record of records) {
        if (!record.token) continue;
        const site = binding(record);
        if (site === undefined || !Object.hasOwn(site, "signature")) continue;
        if (next.has(site)) throw new Error("Overlapping one-shot Event bindings.");
        const destination = site.document === undefined ? undefined : owner.destination(site);
        if (site.document !== undefined && destination === undefined) continue;
        let snapshot;
        if (site.document?.input !== undefined) {
          try { snapshot = owner.snapshot(site); }
          catch (cause) { owner.report(cause); }
          if (snapshot === undefined) continue;
        }
        next.set(site, {token: record.token, id: record.spec.id, fingerprint: eventFingerprint(record.spec), snapshot, destination,
          observations: new Set()});
      }
      const removed = [];
      for (const [site, lane] of lanes) {
        const retained = next.get(site);
        if (retained?.token === lane.token && retained.fingerprint === lane.fingerprint
          && retained.destination === lane.destination && retained.snapshot?.epoch === lane.snapshot?.epoch) {
          if (retained.snapshot?.value !== lane.snapshot?.value) retire(lane);
          lane.snapshot = retained.snapshot;
          continue;
        }
        retire(lane);
        lanes.delete(site);
        removed.push(site);
      }
      owner.discard(removed);
      for (const [site, record] of next) {
        if (!lanes.has(site)) lanes.set(site, record);
      }
    },
    invoke(site, record, data, currentNative) {
      const lane = lanes.get(site);
      if (lane?.token !== record.token || lane.id !== record.spec.id) return;
      const value = data === undefined ? undefined : hson_data_value(data);
      const args = [];
      for (const parameter of site.signature.parameters) {
        const field = site.document?.input?.name === parameter.name ? lane.snapshot?.value
          : value === undefined ? undefined : ordered_projected_value_at(value, [parameter.name]);
        if (field === undefined && parameter.optional) args.push(undefined);
        else if (field === undefined || !is_executable_data(parameter.type, field)) return;
        else args.push(parameter.exactData ? hson_data_from_value(field) : owner.materialize(field));
      }
      if (site.outcomes === undefined) retire(lane);
      if (lane.observations.size >= 64) { owner.report(new RangeError("Too many outstanding Event outcomes.")); return; }
      const attempt = {};
      lane.attempt = attempt;
      lane.observations.add(attempt);
      const current = () => lanes.get(site) === lane && lane.observations.has(attempt) && owner.current(record) && currentNative();
      const check = () => {
        if (!current() || lane.attempt !== attempt) throw new Error("Obsolete occurrence return.");
      };
      const effect = (status, result) => {
        const plan = record.outcomes?.find(outcome => outcome.name === status);
        const linked = site.outcomes?.find(outcome => outcome.phase === status && outcome.name === plan?.key);
        if (linked === undefined || !current()) return;
        try {
          const payload = event_outcome_arguments(plan, {status, args: data, result});
          const named = payload === undefined ? undefined : hson_data_value(payload);
          const values = linked.parameters.map(parameter => {
            const field = named === undefined ? undefined : ordered_projected_value_at(named, [parameter.name]);
            if (field === undefined && parameter.optional) return;
            if (field === undefined || !is_executable_data(parameter.type, field)) throw new TypeError("Invalid Event outcome argument.");
            return parameter.exactData ? hson_data_from_value(field) : owner.materialize(field);
          });
          if (!current()) return;
          const returned = handlers[linked.name](...values);
          if (returned !== undefined) void Promise.resolve(returned).catch(owner.report);
        } catch (cause) { owner.report(cause); }
      };
      attempt.pending = () => effect("pend");
      attempt.finish = (ok, value) => {
        try {
          if (!current()) return;
          if (!ok) { effect("fail"); owner.report(value); return; }
          const result = admit_data_input(value);
          const admitted = hson_data_value(result);
          if (!is_executable_data(site.signature.result, admitted)) throw new TypeError("Invalid one-shot Event result.");
          if (lane.attempt === attempt) owner.publish(site, admitted, check, lane, record, currentNative);
          effect("ok", result);
        } catch (cause) {
          effect("fail");
          owner.report(cause);
        } finally {
          lane.observations.delete(attempt);
          if (lane.attempt === attempt) lane.attempt = undefined;
        }
      };
      invoke(handlers[site.name], args, attempt);
    },
  };
}

// Promise callbacks retain a severable slot, including when an Action never settles.
function invoke(handler, args, attempt) {
  const finish = (ok, value) => {
    const settle = attempt.finish;
    attempt.pending = attempt.finish = undefined;
    settle?.(ok, value);
  };
  try {
    const result = handler(...args);
    const then = result !== null && (typeof result === "object" || typeof result === "function")
      ? Reflect.get(result, "then") : undefined;
    if (typeof then !== "function") {
      finish(true, result);
    } else {
      attempt.pending?.();
      Promise.resolve({then(resolve, reject) { Reflect.apply(then, result, [resolve, reject]); }})
        .then(value => finish(true, value), cause => finish(false, cause));
    }
  } catch (cause) { finish(false, cause); }
}
