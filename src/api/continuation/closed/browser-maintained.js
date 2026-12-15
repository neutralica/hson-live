import { hson_data_from_value } from "../../data/hson-data.js";
import { is_hson_data_value, hson_data_value } from "../../data/hson-data-state.js";
import { is_ordered_projected_object, optional_ordered_projected_value_equal } from "../../../core/ordered-projected-value.js";
import { evaluateBrowserQueries } from "../../../internal/browser-maintained-program.js";
import { maintainedInput, maintainedPresentation } from "../../livemap/closed/browser-local-binding.js";
import { prepareDecodedDocument } from "../../livemap/closed/semantic-document.js";

import { assert_canonical_hson_data_value } from "../../../core/projected-value-graph.js";
import { admit_projected_value } from "../../../core/projected-value-admission.js";

function dataCandidate(input) {
  let work = 0;
  const charge = units => {
    work += units;
    if (work > 1_000_000) throw new RangeError("Browser-local Data candidate material limit exceeded.");
  };
  if (!is_hson_data_value(input)) {
    const value = admit_projected_value(input, [], charge);
    assert_canonical_hson_data_value(value);
    return value;
  }
  const value = hson_data_value(input);
  const visit = item => {
    charge(1 + (typeof item === "string" ? item.length * 6 : 0));
    if (Array.isArray(item)) for (const child of item) visit(child);
    else if (is_ordered_projected_object(item)) for (const [name, child] of item.entries) {
      charge(1 + name.length * 6);
      visit(child);
    }
  };
  visit(value);
  return value;
}

export function browserMaintained(program, metrics) {
  const [sources, , uses, writes, current] = program;
  let data, display, authority, projected;
  const retired = new Set();
  const roles = sources.map(([site]) => site).concat(uses.map(([site]) => site));
  Object.assign(metrics, {localDataMs: 0, localQueryMs: 0, localCompositionMs: 0, localPublicationMs: 0});
  const measured = (key, run) => {
    const start = performance.now();
    try { return run(); } finally { metrics[key] += performance.now() - start; }
  };

  function evaluate(state, candidate) {
    const operands = authority === state ? projected : sources.map(input => retired.has(input[0]) ? undefined : maintainedInput(state.doc.root, input));
    return {operands, sample: measured("localQueryMs", () => evaluateBrowserQueries(program, operands, candidate))};
  }

  function compose(state, sample) {
    return measured("localCompositionMs", () => {
      // Every use is a scalar consequence at a fixed role. Only a qualified
      // effective predecessor for this very authority position is reusable.
      const prior = authority === state ? display?.state ?? state : state;
      const ops = [];
      for (const use of uses) {
        const [site, , , optional] = use;
        if (retired.has(site)) {
          if (optional) continue;
          throw new Error("Required browser-local Part occurrence retired.");
        }
        const {previous, replacement, name} = maintainedPresentation(prior.doc.root, use, sample.read);
        if (previous === replacement) continue;
        const target = {kind: "path", path: site[0]};
        if (name === null) ops.push({domain: "graph", op: "replace-content",
          target: {kind: "path", path: [...site[0], 0, 0]}, index: 0, replacement});
        else if (replacement === undefined) ops.push({domain: "graph", op: "remove-attr", target, name});
        else ops.push({domain: "graph", op: "set-attr", target, name, value: replacement});
      }
      if (!ops.length) return prior;
      const changes = prior.doc.scopes
        ? ops.map(op => ({type: "scoped", op, effect: {added: [], created: [], styles: []}}))
        : [{type: "flat", operations: ops}];
      const doc = prepareDecodedDocument(prior.doc, changes, {metrics, finalRootBudget: true}).state;
      return {...state, doc};
    });
  }

  return {
    query(index) {
      const value = display?.sample.results[index];
      return value === undefined ? undefined : hson_data_from_value(value);
    },
    prepare(state, input) {
      const candidate = measured("localDataMs", () => input === undefined ? undefined : dataCandidate(input));
      if (optional_ordered_projected_value_equal(candidate, data)) return undefined;
      const {sample} = evaluate(state, candidate);
      if (candidate !== undefined && writes.some(index => sample.failed[index])) {
        throw new Error("Browser-local Data proposal has an invalid dependent Query.");
      }
      const next = compose(state, sample);
      const unchanged = next === display?.state;
      return {state: next, unchanged, accept() { data = candidate; display = {state: next, sample}; }};
    },
    advance(steps, cut) {
      if (cut) { retired.clear(); return; }
      for (const site of roles) {
        let path = site[0];
        for (const step of steps ?? []) {
          // Native element lineage can survive a replacement that retires
          // the enclosing Part. A closed role never inherits that binding.
          path = step.mapPath(path, false, false);
          if (path === undefined) break;
        }
        if (path === undefined || JSON.stringify(path) !== JSON.stringify(site[0])) retired.add(site);
      }
    },
    present(state, fallbackOnly) {
      const {sample, operands} = evaluate(state, fallbackOnly ? undefined : data);
      const next = compose(state, sample);
      authority = state;
      projected = operands;
      display = fallbackOnly ? undefined : {state: next, sample};
      return next;
    },
    invalidate(reason) {
      if (current || ["disposed", "cut", "grant", "incompatible"].includes(reason)) data = undefined;
      display = undefined;
      authority = undefined;
      projected = undefined;
    },
  };
}
