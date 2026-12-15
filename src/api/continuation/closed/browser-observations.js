import { hson_data_from_value } from "../../data/hson-data.js";
import { optional_ordered_projected_value_equal as equal } from "../../../core/ordered-projected-value.js";
import { cancelInvocation, invocationDiagnostic, settleInvocation } from "./browser-invocation.js";
import { presentationOperations } from "./browser-presentation-operations.js";

const unchanged = (left, right) => left !== undefined && right !== undefined
  && left.identity === right.identity && equal(left.value, right.value);

export function browserObservations(specs, {resolve, native, report, metrics, informationReady, presentationReady}) {
  const lanes = specs.map(spec => ({spec, definition: resolve(spec.name), presentation: !Object.hasOwn(spec.source, "query")}));
  const roles = lanes.filter(lane => lane.presentation);
  const operate = roles.length ? presentationOperations() : undefined;
  if (roles.length) native.observeRoles(roles.map(({spec}) => spec.source.id));
  let timer;
  Object.assign(metrics, {observationSamples: 0, observationStarts: 0, observationActive: 0, observationMs: 0, presentationOperationMs: 0, presentationOperations: 0});
  const safeReport = cause => {
    try { report(cause); } catch { /* Reporting cannot interrupt retirement. */ }
  };

  function retire(lane, reason) {
    const attempt = lane.active;
    if (!attempt) return;
    lane.active = undefined;
    attempt.slot.use = attempt.slot.report = attempt.slot.finish = undefined;
    metrics.observationActive--;
    cancelInvocation(attempt.abort, reason, attempt.cleanup, attempt.release);
  }

  function resetLane(lane, reason) {
    retire(lane, reason);
    lane.wanted = lane.delivered = lane.baseline = undefined;
  }

  function sample(lane, wanted) {
    metrics.observationSamples++;
    if (!wanted) { resetLane(lane, "unavailable"); return; }
    if (unchanged(wanted, lane.wanted)) return;
    retire(lane, "superseded");
    lane.wanted = wanted;
    schedule();
  }

  function allowed(lane, sample = lane.wanted) {
    return lane.presentation ? presentationReady() && native.continues(sample) && presentationReady()
      && lane.wanted === sample : informationReady();
  }

  function flush() {
    timer = undefined;
    const start = performance.now();
    try {
      for (const lane of lanes) {
        try {
          if (!lane.wanted || unchanged(lane.wanted, lane.baseline) || !allowed(lane)) continue;
          if (!lane.spec.initial && lane.baseline === undefined) lane.baseline = lane.wanted;
          else invoke(lane);
        } catch (cause) { safeReport(cause); }
      }
    } finally { metrics.observationMs += performance.now() - start; }
  }

  function schedule() {
    if (timer === undefined) timer = setTimeout(flush, 0);
  }

  function invoke(lane) {
    const wanted = lane.wanted;
    const continuing = () => allowed(lane, wanted) && lane.wanted === wanted;
    if (lane.presentation) {
      native.verify();
      if (!continuing()) return;
      operate.qualify(lane.spec.source.operation, wanted.peer);
      if (!continuing()) return;
    }

    const previous = lane.delivered;
    const value = wanted.value === undefined ? undefined : hson_data_from_value(wanted.value);
    const prior = lane.spec.previous && previous?.value !== undefined ? hson_data_from_value(previous.value) : undefined;
    const args = {
      initial: previous === undefined && lane.spec.initial,
      changed: previous === undefined || !equal(wanted.value, previous.value),
      replaced: previous !== undefined && wanted.identity !== previous.identity,
    };
    lane.baseline = lane.delivered = wanted;

    const abort = new AbortController();
    const slot = {};
    const resource = {};
    const cleanup = [];
    const attempt = {abort, slot, cleanup, release() {
      try { resource.release?.(); } catch (cause) { safeReport(cause); }
    }};
    lane.active = attempt;
    metrics.observationActive++;
    metrics.observationStarts++;
    const live = () => continuing() && lane.active === attempt;
    const check = () => {
      if (!live()) throw new Error("Obsolete browser observation.");
    };
    const verify = () => { check(); native.verify(); check(); };
    const fail = cause => {
      if (lane.active !== attempt) return;
      retire(lane, "failed");
      safeReport(cause);
    };
    slot.report = fail;
    slot.finish = () => { if (lane.active === attempt) retire(lane, "settled"); };
    let operating = false;
    slot.use = (name, ...values) => {
      check();
      if (name === "value") return value;
      if (name === "previous") return prior;
      if (name === "cleanup") {
        if (typeof values[0] !== "function" || cleanup.length >= 64) throw new TypeError("Invalid observation cleanup.");
        cleanup.push(() => { try { values[0](); } catch (cause) { safeReport(cause); } });
        return;
      }
      if (operating) throw new Error("Reentrant presentation operation.");
      operating = true;
      const started = performance.now();
      metrics.presentationOperations++;
      try {
        verify();
        operate.run(lane.spec.source.operation, name, wanted.peer, values, check, resource);
        verify();
      } catch (cause) {
        fail(cause);
        throw cause;
      } finally {
        operating = false;
        metrics.presentationOperationMs += performance.now() - started;
      }
    };
    const context = observationContext(slot, abort.signal, lane.spec);
    let pending = false;
    const result = lane.definition.invoke(args,
      {context, onFailure: invocationDiagnostic(slot), onPending() { pending = true; }});
    if (pending) settleInvocation(result, slot);
    else if (lane.active === attempt) retire(lane, "settled");
  }

  return {
    schedule,
    reset(reason) {
      clearTimeout(timer);
      timer = undefined;
      for (const lane of lanes) {
        if (reason !== "connection" && reason !== "compatible-cut") resetLane(lane, reason);
        else {
          retire(lane, reason);
          lane.wanted = undefined;
          // Keep exact delivered information and a peer-free identity token.
          if (lane.delivered?.peer) lane.delivered = {identity: lane.delivered.identity, value: lane.delivered.value};
          lane.baseline = lane.delivered ?? lane.baseline;
        }
      }
    },
    information(read) {
      for (const lane of lanes) {
        if (!lane.presentation) sample(lane, read && {value: read(lane.spec.source.query)});
      }
    },
    presented() {
      for (const lane of roles) sample(lane, native.presentation(lane.spec.source));
      if (roles.length) schedule();
    },
  };
}

function observationContext(slot, signal, {source: {operation}, previous}) {
  const use = (name, ...values) => {
    if (!slot.use) throw new Error("Obsolete browser observation.");
    return slot.use(name, ...values);
  };
  return Object.freeze({
    signal,
    value: () => use("value"),
    ...(previous && {previous: () => use("previous")}),
    onCleanup: fn => use("cleanup", fn),
    ...(operation === "frame" && {frame: value => use("frame", value)}),
    ...(operation === "selection" && {focus: () => use("focus"), select: (start, end) => use("select", start, end)}),
    ...((operation === "opacity" || operation === "scaleX") && {animate: (from, to, milliseconds) => use("animate", from, to, milliseconds)}),
  });
}
