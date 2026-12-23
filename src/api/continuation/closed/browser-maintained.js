import { ELEM_TAG } from "../../../core/constants.js";
import { is_Node } from "../../../core/node-guards.js";
import { canonical_hson_graph_equal } from "../../../core/canonical-hson-equal.js";
import { browserDocumentResult, browserDocumentSnapshot, documentRoleChild, qualifyPresentation } from "../../livemap/closed/browser-document-operand.js";
import { prepareBrowserGraph } from "../../../internal/browser-executable-graph.js";
import { ordered_projected_value_at } from "../../../core/ordered-projected-value-mutation.js";
import { optional_ordered_projected_value_equal } from "../../../core/ordered-projected-value.js";
import { prepareBrowserQueries } from "../../../internal/browser-maintained-program.js";
import { maintainedInput, maintainedPresentation } from "../../livemap/closed/browser-local-binding.js";
import { compare_document_paths, document_path_is_prefix } from "../../livemap/livemap.document.path.js";
import { relocateEvents } from "../../livemap/closed/events-core.js";

import { appendScalarPresentation, preparePresentationDocument } from "./browser-presentation-document.js";

const samePath = (left, right) => right !== undefined && left.length === right.length && document_path_is_prefix(left, right);
const at = (root, path) => path.reduce((node, index) => is_Node(node) ? node.$_content[index] : undefined, root);

function samePresentationOperation(left, right, oldResult, newResult) {
  return right !== undefined && left.op === right.op && samePath(left.target.path, right.target.path)
    && left.index === right.index && left.name === right.name && Object.is(left.value, right.value)
    && (oldResult === undefined && newResult === undefined ? Object.is(left.replacement, right.replacement)
      : oldResult !== undefined && newResult !== undefined && oldResult.site === newResult.site
        && oldResult.child === newResult.child && oldResult.value === newResult.value);
}

export function browserMaintained(program, metrics, graph, partText, document, visitorText, bindVisitor = undefined, draftEdit = undefined) {
  const [sources, , uses, writes, current] = program;
  const evaluator = prepareBrowserQueries(program);
  const documents = (graph?.returns ?? []).filter(site => site.document !== undefined);
  const visitor = graph?.regions === undefined ? undefined : bindVisitor(graph.regions, document, metrics, visitorText);
  let discloseVisitor = false;
  const structural = documents.length > 0 || uses.some(use => use[5] === "omit");
  const linked = graph === undefined ? undefined : prepareBrowserGraph(graph, sources.length);
  const empty = new Map();
  let draft, display, authority, projected, accepted = empty;
  const retired = new Set();
  const documentRoles = new Map(documents.flatMap(site => [site.document.target, ...(site.document.input === undefined ? [] : [site.document.input.role])])
    .map(role => [role, {path: role[0], epoch: {}}]));
  let roleGeneration;
  const roles = sources.map(([site]) => site).concat(uses.map(([site]) => site));
  Object.assign(metrics, {localQueryMs: 0, localQueryReuses: 0, localInvalidationMs: 0, localCompositionMs: 0});
  const measured = (key, run) => {
    const start = performance.now();
    try { return run(); } finally { metrics[key] += performance.now() - start; }
  };

  function evaluate(state, override, results = accepted) {
    const continuing = authority === state;
    const base = continuing ? projected : sources.map(input => retired.has(input[0]) ? undefined : maintainedInput(state.doc.root, input));
    const operands = override !== undefined && !retired.has(sources[graph.edit.source][0])
      ? base.with(graph.edit.source, override) : base;
    const reusable = continuing && optional_ordered_projected_value_equal(override, draft) ? display?.sample : undefined;
    return measured("localQueryMs", () => {
      const material = linked?.sample(operands, results);
      const sample = evaluator.evaluate(operands, material?.data, reusable);
      metrics.localQueryReuses += sample.reused;
      return {base, sample, material};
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
      if (!fallbackOnly && partText !== undefined) {
        appendScalarPresentation(ops, prior.doc.root, state.doc.root, partText(pendingPart, state.doc.root, material));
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
      const priorStage = !fallbackOnly && structural && authority === state && visitor !== undefined
        && display?.disclosed === discloseVisitor ? display.stage : undefined;
      const resultAt = index => replacements[index - scalarCount];
      const extra = ops.length - (priorStage?.ops.length ?? 0);
      const added = extra === 1 && priorStage?.replacements.length + 1 === replacements.length
        ? replacements.findIndex(result => !priorStage.replacements.some(old => old.site === result.site)) + scalarCount
        : -1;
      const sameBase = priorStage !== undefined && (extra === 0 || added >= scalarCount)
        && priorStage.ops.every((operation, index) => {
          const next = added !== -1 && index >= added ? index + 1 : index;
          return samePresentationOperation(operation, ops[next], priorStage.replacements[index - priorStage.scalarCount], resultAt(next));
        });
      const prepared = sameBase && extra === 0 ? priorStage.prepared : preparePresentationDocument(prior.doc, ops, metrics);
      const {state: doc, steps} = prepared;
      // Scalar consequences preserve native element paths. Structural steps alter the wire predecessor.
      const structuralCount = ops.length - scalarCount;
      const structuralSteps = structuralCount ? steps.slice(-structuralCount) : [];
      const projection = structuralSteps.map(({mapPath}, index) => ({mapPath, document: replacements[index]}));
      const events = structuralSteps.length ? {...state.events,
        records: relocateEvents(state.events.records.filter(record => record.token), structuralSteps)} : state.events;
      if (visitor === undefined || fallbackOnly) {
        return {state: doc === prior.doc && events === prior.events ? prior : {...state, doc, events}, projection};
      }
      let reuseVisitor = sameBase && extra === 0 ? base => base : undefined;
      if (sameBase && extra === 1 && display?.visitor !== undefined) {
        // One new Document result can share the admitted visitor graph when
        // its slot is unchanged by the other presentation operations and is
        // disjoint from every continuing outer holder.
        const operation = ops[added];
        const parent = operation.target.path;
        const slot = [...parent, operation.index];
        const independent = structuralSteps.every(step => samePath(parent, step.mapPath(parent, false, false)))
          && display.visitor.layout.every(region => region.parent !== 0 || !document_path_is_prefix(region.path, slot)
            && !document_path_is_prefix(slot, region.path));
        if (independent && at(display.visitor.composed.root, slot) === resultAt(added).child
          && canonical_hson_graph_equal(at(doc.root, slot), operation.replacement)) {
          reuseVisitor = base => preparePresentationDocument(base, [operation], metrics).state;
        }
      }
      const viewed = visitor.compose(state, doc, material, display?.visitor, prior !== state,
        discloseVisitor, pendingPart, sample.presentation, structuralSteps, reuseVisitor);
      const displayedEvents = viewed.events.size === 0 ? events : {...events,
        records: [...events.records, ...Array.from(viewed.events.values(), entry => entry.record)]};
      return {state: {...state, doc: viewed.doc, events: displayedEvents}, projection: [...projection, {visitor: viewed.layout}],
        visitor: viewed, disclosed: discloseVisitor, stage: structural ? {prepared, ops, scalarCount, replacements} : undefined};
    });
  }

  function acceptDisplay(next, sample, material) {
    display = {...next, sample, material};
    visitor?.retain(next.visitor?.events);
  }

  function prepareValue(state, nextDraft = draft, nextResults = accepted, failed = false) {
    const sameDraft = optional_ordered_projected_value_equal(nextDraft, draft);
    const {sample, material} = evaluate(state, nextDraft, nextResults);
    const withdrawal = material.withdrawal === true;
    if (!failed && material.data !== undefined
      && (writes.some(index => sample.failed[index] && !withdrawal && !display?.sample.failed[index])
      || sample.invalid.some((invalid, index) => invalid && evaluator.dependsOnLocal([sources.length + 1 + index])))) {
      throw new Error("Browser-local Data proposal has an invalid dependent Query.");
    }
    const next = compose(state, sample, failed, withdrawal, material);
    const unchanged = next.state === display?.state;
    const changed = !sameDraft || !optional_ordered_projected_value_equal(material.data, display?.material.data);
    return {...next, unchanged, changed, accept() {
      draft = nextDraft;
      accepted = material.accepted;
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
      let changes;
      for (const site of sites) {
        const previous = accepted.get(site);
        if (previous?.publication !== undefined) (changes ??= new Map(accepted)).set(site, {lifetime: previous.lifetime, provenance: [], retired: true});
      }
      if (changes !== undefined) accepted = changes;
    },
    eventSubject(record) {
      return display?.state.events.records.find(item => item.token === record.token && item.spec.id === record.spec.id)?.spec.subject;
    },
    select(reference, type) { return display?.material?.select(reference, type); },
    sourceLost(provenance) { return display?.material?.sourceLost(provenance) === true; },
    preparePart(state, pending) {
      const {sample, material} = evaluate(state, draft);
      const next = compose(state, sample, false, false, material, pending);
      return {...next, changed: true, unchanged: next.state === display?.state, accept() {
        acceptDisplay(next, sample, material);
      }};
    },
    prepareField(state, site, value, lifetime) {
      const result = { value, provenance: display?.material?.provenance(site) ?? [],
        ...(lifetime === undefined ? {} : {publication: {}, lifetime}) };
      return prepareValue(state, draft, new Map(accepted).set(site, result), value === undefined);
    },
    prepareEdit(state, value) {
      return prepareValue(state, draftEdit(state, value, sources, graph, retired, draft));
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
    present(state, fallbackOnly, disclosed) {
      discloseVisitor = disclosed === true;
      if (draft !== undefined && state !== authority) {
        const source = sources[graph.edit.source];
        const owningValue = retired.has(source[0]) ? undefined : maintainedInput(state.doc.root, source);
        if (typeof (source[1] ? ordered_projected_value_at(owningValue, [graph.edit.field]) : owningValue) !== "string") {
          draft = undefined;
        }
      }
      const {sample, base, material} = evaluate(state, fallbackOnly ? undefined : draft, fallbackOnly ? empty : accepted);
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
        draft = undefined;
        accepted = empty;
      }
      display = undefined;
      authority = undefined;
      projected = undefined;
    },
  };
}
