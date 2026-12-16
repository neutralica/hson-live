import { admit_data_input, hson_data_value } from "../../data/hson-data.js";
import { ordered_projected_value_at } from "../../../core/ordered-projected-value-mutation.js";
import { is_executable_data } from "../../../internal/executable-signature.js";
import { eventFingerprint } from "../../livemap/closed/events-core.js";
import { matchBrowserLocal } from "../../livemap/closed/browser-local-binding.js";

/** A result belongs to one admitted Event occurrence and one owned Data member. */
export function browserOccurrenceReturns(plan, handlers, owner) {
  const lanes = new Map();
  function retire(lane) {
    if (lane.attempt) lane.attempt.finish = undefined;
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
        next.set(site, {token: record.token, id: record.spec.id, fingerprint: eventFingerprint(record.spec)});
      }
      const removed = [];
      for (const [site, lane] of lanes) {
        if (next.get(site)?.token === lane.token && next.get(site)?.fingerprint === lane.fingerprint) continue;
        retire(lane);
        lanes.delete(site);
        removed.push(site);
      }
      owner.discard(removed);
      for (const [site, record] of next) {
        if (!lanes.has(site)) lanes.set(site, record);
      }
    },
    invoke(site, record, data, subject) {
      const lane = lanes.get(site);
      if (lane?.token !== record.token || lane.id !== record.spec.id) return;
      const value = data === undefined ? undefined : hson_data_value(data);
      const args = [];
      for (const parameter of site.signature.parameters) {
        const field = value === undefined ? undefined : ordered_projected_value_at(value, [parameter.name]);
        if (field === undefined && parameter.optional) args.push(undefined);
        else if (field === undefined || !is_executable_data(parameter.type, field)) return;
        else args.push(owner.materialize(field));
      }
      retire(lane);
      const attempt = {};
      lane.attempt = attempt;
      const check = () => {
        if (lanes.get(site) !== lane || lane.attempt !== attempt || !owner.current(record, subject)) {
          throw new Error("Obsolete occurrence return.");
        }
      };
      attempt.finish = (ok, value) => {
        if (lane.attempt !== attempt) return;
        try {
          if (!ok) { owner.report(value); return; }
          check();
          const result = hson_data_value(admit_data_input(value));
          if (!is_executable_data(site.signature.result, result)) throw new TypeError("Invalid one-shot Event result.");
          owner.publish(site, result, check, lane);
        } catch (cause) { owner.report(cause); }
        finally { if (lane.attempt === attempt) retire(lane); }
      };
      invoke(handlers[site.name], args, attempt);
    },
  };
}

// Promise callbacks retain a severable slot, including when an Action never settles.
function invoke(handler, args, attempt) {
  try {
    const result = handler(...args);
    const then = result !== null && (typeof result === "object" || typeof result === "function")
      ? Reflect.get(result, "then") : undefined;
    if (typeof then !== "function") {
      attempt.finish?.(true, result);
    } else {
      Promise.resolve({then(resolve, reject) { Reflect.apply(then, result, [resolve, reject]); }})
        .then(value => attempt.finish?.(true, value), cause => attempt.finish?.(false, cause));
    }
  } catch (cause) { attempt.finish?.(false, cause); }
}
