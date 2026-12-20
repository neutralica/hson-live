import { is_css_custom_property } from "../../../core/css-custom-property.js";
import { custom_property_at, custom_property_operation } from "../../../internal/css/inline-custom-property.js";
import { ELEM_TAG } from "../../../core/constants.js";
import { browserVisitorRegions } from "./browser-visitor-regions.js";
import { STR_TAG } from "../../../core/constants.js";
import { is_Node, is_ordinary_element_node } from "../../../core/node-guards.js";
import { canonical_hson_graph_equal } from "../../../core/canonical-hson-equal.js";
import { browserDocumentResult, browserDocumentSnapshot, documentRoleChild, qualifyPresentation } from "../../livemap/closed/browser-document-operand.js";
import { prepareBrowserGraph } from "../../../internal/browser-executable-graph.js";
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

export function browserMaintained(program, metrics, selections, graph, partText, document, visitorText) {
  const [sources, , uses, writes, current] = program;
  const evaluator = prepareBrowserQueries(program);
  const documents = (graph?.returns ?? []).filter(site => site.document !== undefined);
  const visitor = graph?.regions === undefined ? undefined : browserVisitorRegions(graph.regions, document, metrics, visitorText);
  let discloseVisitor = false;
  const structural = documents.length > 0 || uses.some(use => use[5] === "omit");
  const linked = graph === undefined ? undefined : prepareBrowserGraph(graph, sources.length);
  const empty = new Map();
  let data, draft, display, authority, projected, accepted = empty, selectionLifetime = 0;
  const selectedRoles = selections?.length ? new Set(
    [...evaluator.projectedSources(selections.map(([, index]) => index))].map(index => sources[index][0])) : undefined;
  const retired = new Set();
  const documentRoles = new Map(documents.flatMap(site => [site.document.target, ...(site.document.input === undefined ? [] : [site.document.input.role])])
    .map(role => [role, {path: role[0], epoch: {}}]));
  let roleGeneration;
  const roles = sources.map(([site]) => site).concat(uses.map(([site]) => site));
  Object.assign(metrics, {localDataMs: 0, localQueryMs: 0, localQueryReuses: 0, localInvalidationMs: 0, localCompositionMs: 0, localPublicationMs: 0});
  const measured = (key, run) => {
    const start = performance.now();
    try { return run(); } finally { metrics[key] += performance.now() - start; }
  };

  function evaluate(state, candidate, override, results = accepted) {
    const continuing = authority === state;
    const base = continuing ? projected : sources.map(input => retired.has(input[0]) ? undefined : maintainedInput(state.doc.root, input));
    const operands = override !== undefined && !retired.has(sources[graph.edit.source][0])
      ? base.with(graph.edit.source, override) : base;
    const reusable = continuing && optional_ordered_projected_value_equal(override, draft) ? display?.sample : undefined;
    return measured("localQueryMs", () => {
      const material = linked?.sample(operands, results);
      const sample = evaluator.evaluate(operands, material?.data ?? candidate, reusable);
      metrics.localQueryReuses += sample.reused;
      return {base, operands, sample, material};
    });
  }

  function documentPosition(state, role) {
    const live = documentRoles.get(role);
    if (live.path === undefined) return;
    const located = [live.path, role[1], role[2]];
    const child = documentRoleChild(state.doc.root, located);
    if (child === undefined) return;
    const path = [...live.path, 0, 0];
    const overlaps = other => path.every((part, index) => part === other[index]);
    if (state.events.records.some(({spec}) => spec.subject.kind !== "document" && overlaps(spec.subject.path))
      || (state.doc.scopes?.subjects ?? state.doc.subjects).some(subject => overlaps(subject.path))
      || state.doc.scopes?.document.some(binding => overlaps(binding.path))
      || state.doc.scopes?.occurrences.some(occurrence => overlaps(occurrence.root) || occurrence.bindings.some(binding => overlaps(binding.path)))) return;
    return {located, child, path, epoch: live.epoch};
  }

  function documentDestination(state, site) {
    const position = documentPosition(state, site.document.target);
    if (position === undefined) return;
    try { qualifyPresentation(position.child); }
    catch { return; }
    return position;
  }

  function compose(state, sample, authoritative = false, withdrawal = false, material, pendingPart, fallbackOnly = false) {
    return measured("localCompositionMs", () => {
      // Every use is a scalar consequence at a fixed role. Only a qualified
      // effective predecessor for this very authority position is reusable.
      const prior = !fallbackOnly && !structural && authority === state ? display?.state ?? state : state;
      const ops = [], omissions = [], replacements = [];
      for (const use of uses) {
        const [site, , reference, optional] = use;
        if (retired.has(site)) {
          if (optional || authoritative) continue;
          throw new Error("Required browser-local Part occurrence retired.");
        }
        const {previous, replacement, name, unavailable, invalid} = maintainedPresentation(prior.doc.root, use, sample.presentation);
        const required = unavailable && !withdrawal && (!linked || display?.sample.presentation(reference).value !== undefined);
        if (!authoritative && (invalid || required) && evaluator.dependsOnLocal(reference)) {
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
      const propertyStyles = new Map();
      for (const {path, value, attribute, remove, authoredStyle} of (fallbackOnly ? [] : partText?.(pendingPart, state.doc.root) ?? [])) {
        let node = prior.doc.root;
        for (const index of path) node = is_Node(node) ? node.$_content[index] : undefined;
        if (attribute !== undefined) {
          if (!is_ordinary_element_node(node)) throw new Error("Hosted attribute no longer owns its element.");
          if (is_css_custom_property(attribute)) {
            const style = propertyStyles.has(node) ? propertyStyles.get(node) : node.$_attrs?.style;
            const replacement = value === undefined && !remove
              ? custom_property_at(path.reduce((node, index) => node.$_content[index], state.doc.root), attribute) : value;
            const operation = custom_property_operation(path, style, attribute, replacement, authoredStyle);
            if (operation !== undefined) {
              propertyStyles.set(node, operation.value);
              ops.push(operation);
            }
            continue;
          }
          const owned = ({$_attrs}) => $_attrs !== undefined && Object.hasOwn($_attrs, attribute) ? $_attrs[attribute] : undefined;
          const replacement = value === undefined && !remove
            ? owned(path.reduce((node, index) => node.$_content[index], state.doc.root)) : value;
          if (owned(node) !== replacement) {
            const target = {kind: "path", path};
            ops.push(replacement === undefined ? {domain: "graph", op: "remove-attr", target, name: attribute}
              : {domain: "graph", op: "set-attr", target, name: attribute, value: replacement});
          }
          continue;
        }
        if (node?.$_tag !== STR_TAG || node.$_content.length !== 1) throw new Error("Part executable text no longer owns its consequence.");
        let replacement = value;
        if (replacement === undefined) {
          let fallback = state.doc.root;
          for (const index of path) fallback = is_Node(fallback) ? fallback.$_content[index] : undefined;
          if (fallback?.$_tag !== STR_TAG || typeof fallback.$_content[0] !== "string") throw new Error("Unavailable Part fallback text.");
          replacement = fallback.$_content[0];
        }
        if (node.$_content[0] !== replacement) ops.push({domain: "graph", op: "replace-content", target: {kind: "path", path}, index: 0, replacement});
      }
      const scalarCount = ops.length;
      for (const site of documents) {
        const value = material?.accepted.get(site)?.value;
        if (value === undefined) continue;
        const destination = documentDestination(state, site);
        if (destination === undefined) {
          if (authoritative) continue;
          throw new Error("Executable Document destination is unavailable.");
        }
        const {child, path} = destination;
        const replacement = browserDocumentResult(value);
        if (!canonical_hson_graph_equal(child, replacement)) {
          const op = {domain: "graph", op: "replace-content", target: {kind: "path", path: path.slice(0, -1)}, index: 0, replacement};
          replacements.push({site, child, value});
          ops.push(op);
        }
      }
      const omittedByParent = new Map();
      for (const path of omissions) {
        const parent = path.slice(0, -1);
        const key = JSON.stringify(parent);
        const group = omittedByParent.get(key) ?? {parent, paths: []};
        group.paths.push(path);
        omittedByParent.set(key, group);
      }
      const removals = [];
      for (const {parent, paths} of omittedByParent.values()) {
        const group = parent.reduce((node, index) => is_Node(node) ? node.$_content[index] : undefined, prior.doc.root);
        // The canonical representation removes the relationship when its final child is omitted.
        if (group?.$_tag === ELEM_TAG && group.$_content.length === paths.length) removals.push(parent);
        else removals.push(...paths);
      }
      for (const path of removals.sort((left, right) => compare_document_paths(right, left))) {
        ops.push({domain: "graph", op: "remove-content", target: {kind: "path", path: path.slice(0, -1)}, index: path.at(-1)});
      }
      const changes = prior.doc.scopes
        ? ops.map(op => ({type: "scoped", op, effect: {added: [], created: [], styles: []}}))
        : [{type: "flat", operations: ops}];
      const {state: doc, steps} = ops.length ? prepareDecodedDocument(prior.doc, changes, {metrics, finalRootBudget: true})
        : {state: prior.doc, steps: []};
      // Scalar consequences preserve native element paths. Structural steps alter the wire predecessor.
      const structuralCount = ops.length - scalarCount;
      const structuralSteps = structuralCount ? steps.slice(-structuralCount) : [];
      const projection = structuralSteps.map(({mapPath}, index) => ({mapPath, document: replacements[index]}));
      const events = structuralSteps.length ? {...state.events,
        records: relocateEvents(state.events.records.filter(record => record.token), structuralSteps)} : state.events;
      if (visitor === undefined || fallbackOnly) {
        return {state: doc === prior.doc && events === prior.events ? prior : {...state, doc, events}, projection};
      }
      const viewed = visitor.compose(state, doc, material, display?.visitor, prior !== state, discloseVisitor, pendingPart, sample.presentation, structuralSteps);
      const displayedEvents = viewed.events.size === 0 ? events : {...events,
        records: [...events.records, ...Array.from(viewed.events.values(), entry => entry.record)]};
      return {state: {...state, doc: viewed.doc, events: displayedEvents}, projection: [...projection, {visitor: viewed.layout}], visitor: viewed};
    });
  }

  function acceptDisplay(next, sample, material) {
    display = {...next, sample, material};
    visitor?.retain(next.visitor?.events);
  }

  function prepareValue(state, candidate, contract, nextDraft = draft, nextResults = accepted, failed = false) {
    if (contract !== undefined) qualifyExecutableResult(contract, candidate);
    const sameDraft = optional_ordered_projected_value_equal(nextDraft, draft);
    const equal = optional_ordered_projected_value_equal(candidate, data) && sameDraft;
    if (!linked && equal && contract === undefined) return undefined;
    const {sample, material} = evaluate(state, candidate, nextDraft, nextResults);
    const withdrawal = material?.withdrawal === true;
    if (!failed && (material?.data ?? candidate) !== undefined
      && (writes.some(index => sample.failed[index] && !withdrawal && (!linked || !display?.sample.failed[index]))
      || sample.invalid.some((invalid, index) => invalid && evaluator.dependsOnLocal([sources.length + 1 + index])))) {
      throw new Error("Browser-local Data proposal has an invalid dependent Query.");
    }
    const next = compose(state, sample, failed, withdrawal, material);
    if (!linked && equal) return undefined;
    const unchanged = next.state === display?.state;
    const changed = linked === undefined || !sameDraft || !optional_ordered_projected_value_equal(material.data, display?.material.data);
    return {...next, unchanged, changed, accept() {
      data = candidate;
      draft = nextDraft;
      if (material !== undefined) accepted = material.accepted;
      acceptDisplay(next, sample, material);
    }};
  }

  return {
    producers: linked?.producers,
    visitorEvent(record) {
      const binding = display?.visitor?.events.get(record.spec.id);
      return binding?.record.token === record.token ? binding : undefined;
    },
    invokeVisitor: visitor?.invoke,
    retireVisitorOutcomes() { visitor?.retain(); },
    visitorParts() { return display?.visitor?.parts ?? []; },
    partNativePath(lane) {
      if (lane.row === undefined) {
        let path = lane.path;
        for (const step of display?.projection ?? []) {
          if (step.visitor !== undefined) continue;
          path = step.mapPath(path, false, false);
          if (path === undefined) return;
        }
        return path;
      }
      const root = display?.visitor?.parts.find(part => part.id === lane.row)?.path;
      return root === undefined ? undefined : [...root, ...lane.site.owner.slice(1)];
    },
    documentDestination,
    documentSnapshot(state, role) {
      const position = documentPosition(state, role);
      if (position === undefined) return;
      const value = browserDocumentSnapshot(state.doc.root, position.located);
      return value === undefined ? undefined : {value, epoch: position.epoch};
    },
    discard(sites) {
      for (const site of sites) {
        const previous = accepted.get(site);
        if (previous?.publication !== undefined) accepted.set(site, {lifetime: previous.lifetime, provenance: [], retired: true});
      }
    },
    eventSubject(record) {
      return display?.state.events.records.find(item => item.token === record.token && item.spec.id === record.spec.id)?.spec.subject;
    },
    select(reference, type) { return display?.material?.select(reference, type); },
    sourceLost(provenance) { return display?.material?.sourceLost(provenance) === true; },
    preparePart(state, pending) {
      const {sample, material} = evaluate(state, data, draft);
      const next = compose(state, sample, false, false, material, pending);
      return {...next, changed: true, unchanged: next.state === display?.state, accept() {
        acceptDisplay(next, sample, material);
      }};
    },
    prepareField(state, site, value, lifetime) {
      const result = { value, provenance: display?.material?.provenance(site) ?? [],
        ...(lifetime === undefined ? {} : {publication: {}, lifetime}) };
      return prepareValue(state, undefined, undefined, draft, new Map(accepted).set(site, result), value === undefined);
    },
    prepareEdit(state, value) {
      const source = sources[graph.edit.source];
      if (retired.has(source[0]) || typeof value !== "string" || value.length > 65536) {
        throw new Error("Unavailable browser-local draft edit.");
      }
      const base = draft ?? maintainedInput(state.doc.root, source);
      if (!source[1] && typeof base === "string") return prepareValue(state, undefined, undefined, value);
      if (!is_ordered_projected_object(base) || typeof ordered_projected_value_at(base, [graph.edit.field]) !== "string") {
        throw new Error("Unavailable browser-local draft source.");
      }
      return prepareValue(state, undefined, undefined, ordered_projected_value_set(base, [graph.edit.field], value));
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
    advance(steps, cut, preserveVisitor) {
      if (!preserveVisitor) visitor?.advance(steps, cut);
      measured("localInvalidationMs", () => {
        if (cut) {
          retired.clear();
          for (const [role, live] of documentRoles) {
            live.path = role[0];
            live.epoch = {};
          }
          return;
        }
        for (const live of documentRoles.values()) {
          for (const step of steps ?? []) {
            if (live.path === undefined) break;
            const child = step.mapPath([...live.path, 0, 0]);
            live.path = step.mapPath(live.path, false, false);
            if (live.path === undefined || child === undefined || child.length !== live.path.length + 2
              || child.at(-2) !== 0 || child.at(-1) !== 0 || !live.path.every((part, index) => child[index] === part)) {
              live.epoch = {};
            }
          }
        }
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
    prepareDocumentRoles(generation, admittedRoles) {
      if (roleGeneration === generation) return;
      const holders = graph?.regions?.length ?? 0;
      if (admittedRoles === undefined ? holders > 0 : admittedRoles.length !== documentRoles.size + holders) {
        throw new Error("Unexpected reviewed Document role count.");
      }
      let index = 0;
      for (const [role, live] of documentRoles) {
        live.path = admittedRoles === undefined ? role[0] : admittedRoles[index++] ?? undefined;
        live.epoch = {};
      }
      visitor?.admitPositions(admittedRoles.slice(index));
      roleGeneration = generation;
    },
    present(state, fallbackOnly, observe, disclosed) {
      discloseVisitor = disclosed === true;
      if (draft !== undefined && state !== authority) {
        const source = sources[graph.edit.source];
        const owningValue = retired.has(source[0]) ? undefined : maintainedInput(state.doc.root, source);
        if (typeof (source[1] ? ordered_projected_value_at(owningValue, [graph.edit.field]) : owningValue) !== "string") {
          draft = undefined;
        }
      }
      let {sample, operands, base, material} = evaluate(state, fallbackOnly ? undefined : data,
        fallbackOnly ? undefined : draft, fallbackOnly ? empty : accepted);
      if (!fallbackOnly && observe?.(sample, selectionLifetime) && data !== undefined) {
        // Drop the accepted local sample before computing a replacement. The
        // predecessor may contain both unavailable values and reusable proofs.
        data = display = undefined;
        sample = measured("localQueryMs", () => evaluator.evaluate(operands, undefined));
      }
      const next = compose(state, sample, true, false, material, undefined, fallbackOnly);
      if (!fallbackOnly) {
        authority = state;
        projected = base;
        if (material !== undefined) accepted = material.accepted;
        acceptDisplay(next, sample, material);
      }
      return next;
    },
    invalidate(reason) {
      visitor?.retain();
      if (current || ["disposed", "cut", "grant", "incompatible"].includes(reason)) {
        data = draft = undefined;
        accepted = empty;
      }
      display = undefined;
      authority = undefined;
      projected = undefined;
    },
  };
}
