import { parse_ordered_json_text } from "../../../core/exact-data-codec.js";
import { ordered_projected_value_at, ordered_projected_value_set } from "../../../core/ordered-projected-value-mutation.js";
import { hson_data_from_value } from "../../data/hson-data.js";
import { is_hson_data_value, hson_data_value } from "../../data/hson-data-state.js";
import { is_ordered_projected_object, optional_ordered_projected_value_equal } from "../../../core/ordered-projected-value.js";
import { qualifyExecutableResult } from "../../../internal/executable-result.js";
import { prepareBrowserQueries } from "../../../internal/browser-maintained-program.js";
import { maintainedInput, maintainedPresentation } from "../../livemap/closed/browser-local-binding.js";
import { compare_document_paths } from "../../livemap/livemap.document.path.js";
import { relocateEvents } from "../../livemap/closed/events-core.js";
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

export function browserMaintained(program, metrics, selections, graph) {
  const [sources, , uses, writes, current] = program;
  const evaluator = prepareBrowserQueries(program);
  const structural = uses.some(use => use[5] === "omit");
  const initial = graph === undefined ? undefined : parse_ordered_json_text(graph.initial);
  let data, draft, display, authority, projected, selectionLifetime = 0;
  const selectedRoles = selections?.length ? new Set(
    [...evaluator.projectedSources(selections.map(([, index]) => index))].map(index => sources[index][0])) : undefined;
  const retired = new Set();
  const roles = sources.map(([site]) => site).concat(uses.map(([site]) => site));
  Object.assign(metrics, {localDataMs: 0, localQueryMs: 0, localQueryReuses: 0, localInvalidationMs: 0, localCompositionMs: 0, localPublicationMs: 0});
  const measured = (key, run) => {
    const start = performance.now();
    try { return run(); } finally { metrics[key] += performance.now() - start; }
  };

  function evaluate(state, candidate, override) {
    const continuing = authority === state;
    const base = continuing ? projected : sources.map(input => retired.has(input[0]) ? undefined : maintainedInput(state.doc.root, input));
    const operands = override !== undefined && !retired.has(sources[graph.edit.source][0])
      ? base.with(graph.edit.source, override) : base;
    const reusable = continuing && optional_ordered_projected_value_equal(override, draft) ? display?.sample : undefined;
    const sample = measured("localQueryMs", () => evaluator.evaluate(operands, candidate, reusable));
    metrics.localQueryReuses += sample.reused;
    return {base, operands, sample};
  }

  function compose(state, sample, authoritative = false) {
    return measured("localCompositionMs", () => {
      // Every use is a scalar consequence at a fixed role. Only a qualified
      // effective predecessor for this very authority position is reusable.
      const prior = !structural && authority === state ? display?.state ?? state : state;
      const ops = [], omissions = [];
      for (const use of uses) {
        const [site, , reference, optional] = use;
        if (retired.has(site)) {
          if (optional || authoritative) continue;
          throw new Error("Required browser-local Part occurrence retired.");
        }
        const {previous, replacement, name, unavailable, invalid} = maintainedPresentation(prior.doc.root, use, sample.presentation);
        if (!authoritative && (invalid || unavailable) && evaluator.dependsOnLocal(reference)) {
          throw new Error("Browser-local proposal violates a presentation obligation.");
        }
        if (use[5] === "omit" && replacement === undefined && previous !== undefined) {
          omissions.push(site[0]);
          continue;
        }
        if (previous === replacement) continue;
        const target = {kind: "path", path: site[0]};
        if (name === null) ops.push({domain: "graph", op: "replace-content",
          target: {kind: "path", path: [...site[0], 0, 0]}, index: 0, replacement});
        else if (replacement === undefined) ops.push({domain: "graph", op: "remove-attr", target, name});
        else ops.push({domain: "graph", op: "set-attr", target, name, value: replacement});
      }
      for (const path of omissions.sort((left, right) => compare_document_paths(right, left))) {
        ops.push({domain: "graph", op: "remove-content", target: {kind: "path", path: path.slice(0, -1)}, index: path.at(-1)});
      }
      if (!ops.length) return {state: prior, projection: []};
      const changes = prior.doc.scopes
        ? ops.map(op => ({type: "scoped", op, effect: {added: [], created: [], styles: []}}))
        : [{type: "flat", operations: ops}];
      const {state: doc, steps} = prepareDecodedDocument(prior.doc, changes, {metrics, finalRootBudget: true});
      // Scalar slot changes keep the canonical paths of native element peers.
      // Only structural effects change the relationship to the wire predecessor.
      const projection = omissions.length ? steps.slice(-omissions.length) : [];
      const events = projection.length ? {...state.events,
        records: relocateEvents(state.events.records.filter(record => record.token), projection)} : state.events;
      return {state: {...state, doc, events}, projection: projection.map(({mapPath}) => ({mapPath}))};
    });
  }

  function prepareValue(state, candidate, contract, nextDraft = draft) {
    if (contract !== undefined) qualifyExecutableResult(contract, candidate);
    const equal = optional_ordered_projected_value_equal(candidate, data)
      && optional_ordered_projected_value_equal(nextDraft, draft);
    if (equal && contract === undefined) return undefined;
    const {sample} = evaluate(state, candidate, nextDraft);
    if (candidate !== undefined && (writes.some(index => sample.failed[index])
      || sample.invalid.some((invalid, index) => invalid && evaluator.dependsOnLocal([sources.length + 1 + index])))) {
      throw new Error("Browser-local Data proposal has an invalid dependent Query.");
    }
    const next = compose(state, sample);
    if (equal) return undefined;
    const unchanged = next.state === display?.state;
    return {...next, unchanged, accept() { data = candidate; draft = nextDraft; display = {...next, sample}; }};
  }

  return {
    localSlot: sources.length,
    read(reference) { return display?.sample.read(reference); },
    prepareField(state, key, value) {
      return prepareValue(state, ordered_projected_value_set(data ?? initial, [key], value));
    },
    prepareEdit(state, value) {
      const source = sources[graph.edit.source];
      if (retired.has(source[0]) || typeof value !== "string" || value.length > 65536) {
        throw new Error("Unavailable browser-local draft edit.");
      }
      const base = draft ?? maintainedInput(state.doc.root, source);
      if (!source[1] && typeof base === "string") return prepareValue(state, data ?? initial, undefined, value);
      if (!is_ordered_projected_object(base) || typeof ordered_projected_value_at(base, [graph.edit.field]) !== "string") {
        throw new Error("Unavailable browser-local draft source.");
      }
      return prepareValue(state, data ?? initial, undefined, ordered_projected_value_set(base, [graph.edit.field], value));
    },
    observed(index) { return display?.sample.results[index]; },
    query(index) {
      const value = display?.sample.results[index];
      return value === undefined ? undefined : hson_data_from_value(value);
    },
    prepare(state, input, contract) {
      const candidate = measured("localDataMs", () => input === undefined ? undefined : dataCandidate(input));
      return prepareValue(state, candidate, contract);
    },
    advance(steps, cut) {
      measured("localInvalidationMs", () => {
        if (cut) { retired.clear(); return; }
        for (const site of roles) {
          if (retired.has(site)) continue;
          let path = site[0];
          for (const step of steps ?? []) {
            // Native element lineage can survive a replacement that retires
            // the enclosing Part. A closed role never inherits that binding.
            path = step.mapPath(path, false, false);
            if (path === undefined) break;
          }
          if (path === undefined || path.length !== site[0].length
            || path.some((part, index) => part !== site[0][index])) {
            retired.add(site);
            if (selectedRoles?.has(site)) selectionLifetime++;
          }
        }
      });
    },
    present(state, fallbackOnly, observe, withdraw) {
      if (draft !== undefined && state !== authority) {
        const source = sources[graph.edit.source];
        const owningValue = retired.has(source[0]) ? undefined : maintainedInput(state.doc.root, source);
        if (typeof (source[1] ? ordered_projected_value_at(owningValue, [graph.edit.field]) : owningValue) !== "string") {
          draft = undefined;
        }
      }
      let {sample, operands, base} = evaluate(state, fallbackOnly ? initial : data ?? initial, fallbackOnly ? undefined : draft);
      const withdrawn = fallbackOnly ? undefined : withdraw?.(sample.read);
      if (withdrawn?.length) {
        display = undefined;
        if (data !== undefined) {
          for (const key of withdrawn) data = ordered_projected_value_set(data, [key], ordered_projected_value_at(initial, [key]));
          sample = measured("localQueryMs", () => evaluator.evaluate(operands, data));
        }
      }
      if (!fallbackOnly && observe?.(sample, selectionLifetime) && data !== undefined) {
        // Drop the accepted local sample before computing a replacement. The
        // predecessor may contain both unavailable values and reusable proofs.
        data = display = undefined;
        sample = measured("localQueryMs", () => evaluator.evaluate(operands, undefined));
      }
      const next = compose(state, sample, true);
      authority = state;
      projected = base;
      display = fallbackOnly ? undefined : {...next, sample};
      return next;
    },
    invalidate(reason) {
      if (current || ["disposed", "cut", "grant", "incompatible"].includes(reason)) data = draft = undefined;
      display = undefined;
      authority = undefined;
      projected = undefined;
    },
  };
}
