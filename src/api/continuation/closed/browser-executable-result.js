import { hson_data_from_value } from "../../data/hson-data.js";
import { ordered_projected_object, optional_ordered_projected_value_equal } from "../../../core/ordered-projected-value.js";

import { invocationDiagnostic, settleInvocation } from "./browser-invocation.js";

const now = performance.now.bind(performance);

// One running invocation and one coalesced demand for the attachment's
// reserved optional Data root. A hung invocation can delay the latest start.
export function browserExecutableResult(spec, {resolve, ready, current, prepare, verify, install, report, record, metrics}) {
  const standing = spec.mode !== "return";
  let anchor, selected, selectionLifetime, running, active, timer, demand = false;
  Object.assign(metrics, {resultStarts: 0, resultRevocations: 0, resultPending: 0, resultRunning: 0, resultPublications: 0});
  let busy = false;

  function safeReport(cause) {
    try { report(cause); } catch { /* Diagnostics cannot hold the lane. */ }
  }

  function revoke(reason) {
    if (!active) return;
    const {slot, abort, proposal, native} = active;
    active = undefined;
    slot.publish = undefined;
    slot.report = undefined;
    slot.finish = finishLane;
    metrics.resultRevocations++;
    queueMicrotask(() => {
      abort.abort(reason);
      if (reason !== "settled") record(spec.name, {execution: "cancelled", proposal, native, reason});
    });
  }

  function reset(reason) {
    revoke(reason);
    clearTimeout(timer);
    timer = anchor = selected = undefined;
    demand = false;
    metrics.resultPending = 0;
    // Re-establishment cannot inherit a retired standing invocation's owner.
    if (running && (reason === "disposed" || spec.standing && (reason === "grant" || reason === "cut"))) {
      running.finish = undefined;
      running = undefined;
      metrics.resultRunning = 0;
    }
  }

  function schedule() {
    if (!demand || running || timer !== undefined) return;
    timer = setTimeout(() => {
      timer = undefined;
      if (!demand || !ready()) return;
      const value = hson_data_from_value(ordered_projected_object(spec.inputs.map(([name], index) => [name, selected[index]])));
      demand = false;
      metrics.resultPending = 0;
      start(value);
    }, 0);
  }

  function observe(sample, lifetime, binding) {
    const next = standing && binding !== undefined ? spec.inputs.map(([, index]) => sample.results[index]) : undefined;
    const changed = anchor !== binding || standing && selectionLifetime !== lifetime || next?.some((value, index) =>
      !optional_ordered_projected_value_equal(value, selected?.[index])) === true;
    if (!changed) return false;
    revoke("inputs");
    const invalidated = standing || anchor !== undefined;
    anchor = binding;
    selected = next;
    selectionLifetime = lifetime;
    demand = next !== undefined && next.every(value => value !== undefined);
    metrics.resultPending = Number(demand);
    schedule();
    return invalidated;
  }

  function finishLane() {
    const slot = running;
    if (slot) slot.finish = undefined;
    running = undefined;
    metrics.resultRunning = 0;
    schedule();
  }

  function start(args, binding = anchor, positional = false) {
    if (anchor === undefined || binding !== anchor || !ready() || busy || running) {
      if (!standing) record(spec.name, {execution: "refused", proposal: "none", native: "none"});
      return;
    }
    const abort = new AbortController();
    const slot = {report: safeReport};
    const attempt = {slot, abort, next: 1, proposal: "none", native: "none"};
    active = attempt;
    running = slot;
    metrics.resultStarts++;
    metrics.resultRunning = 1;

    function propose(ordinal, value) {
      if (active !== attempt || busy || !ready()) throw new Error("Executable result publication is unavailable.");
      if (ordinal !== attempt.next || !Number.isSafeInteger(ordinal) || ordinal > 1024) {
        throw new Error("Executable result publication is out of order or exhausted.");
      }
      busy = true;
      attempt.proposal = "rejected";
      try {
        const state = current();
        const start = now();
        let prepared;
        try {
          prepared = prepare(state, value, spec.result);
          verify();
          if (active !== attempt || current() !== state || !ready()) throw new Error("Obsolete executable result.");
          // Accept and advance the ordinal before native realization can call back.
          if (prepared !== undefined) prepared.accept();
          attempt.next++;
          metrics.resultPublications++;
          attempt.proposal = prepared === undefined ? "unchanged" : "result-accepted";
          attempt.native = "realized";
        } finally { metrics.localAcceptanceMs += now() - start; }
        if (prepared !== undefined) {
          try {
            install(prepared, () => {
              if (active !== attempt || current() !== state) throw new Error("Displaced executable result.");
            }, () => { attempt.native = "failed"; });
          } catch { attempt.native = "failed"; }
        }
      } finally { busy = false; }
    }

    if (spec.mode === "producer") slot.publish = propose;
    slot.finish = outcome => {
      if (active === attempt) {
        if (outcome.ok && spec.mode !== "producer") {
          try { propose(1, outcome.result); } catch (cause) { safeReport(cause); }
        }
        if (active === attempt) revoke("settled");
        record(spec.name, {execution: outcome.ok ? "succeeded" : "failed", proposal: attempt.proposal, native: attempt.native});
      }
      finishLane();
    };
    invoke(resolve, spec, args, positional, abort.signal, slot, metrics);
  }

  return {observe, start, reset, schedule, get busy() { return busy; }};
}

// The executor's Promise and any escaped handler context retain only the slot.
function invoke(resolve, spec, args, positional, signal, slot, metrics) {
  const started = now();
  let pending = false;
  const context = publicationContext(signal, slot, spec.mode === "producer");
  const result = resolve.invoke(args, {context, positional, onPending() { pending = true; }, onFailure: invocationDiagnostic(slot)});
  if (!pending) slot.publish = undefined;
  metrics.localInvocationMs += now() - started;
  settleInvocation(result, slot);
}

function publicationContext(signal, slot, producer) {
  return Object.freeze({signal, ...(producer && {
    publish(ordinal, value) {
      if (!slot.publish) throw new Error("Obsolete executable result.");
      slot.publish(ordinal, value);
    },
  })});
}
