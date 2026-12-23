import { is_css_custom_property } from "../../../core/css-custom-property.js";
import { custom_property_at, with_inline_custom_property } from "../../../internal/css/inline-custom-property.js";
import { action_event_arguments } from "../../../internal/action-args.js";
import { deliverReviewedOutcome } from "./browser-reviewed-outcomes.js";
import { parse_ordered_json_text } from "../../../core/exact-data-codec.js";
import { ELEM_TAG, STR_TAG } from "../../../core/constants.js";
import { is_ordinary_element_node, is_Node } from "../../../core/node-guards.js";
import { ordered_projected_value_at } from "../../../core/ordered-projected-value-mutation.js";
import { is_executable_data } from "../../../internal/executable-signature.js";
import { is_part_scalar_value, maintained_attribute_text, part_scalar_text } from "../../../internal/part-scalar.js";
import { document_stylesheet } from "../../../internal/css/portable-document-stylesheet.js";
import { compare_document_paths, document_path_is_prefix } from "../../livemap/livemap.document.path.js";
import { unpackTerm } from "../../livemap/closed/document-term.js";
import { admitEventCut } from "../../livemap/closed/events-core.js";
import { prepareDecodedDocument } from "../../livemap/closed/semantic-document.js";
import { hson_data_from_value, hson_data_value } from "../../data/hson-data.js";

const pathKey = path => JSON.stringify(path);
const at = (root, path) => path.reduce((node, index) => is_Node(node) ? node.$_content[index] : undefined, root);
const target = path => ({kind: "path", path});
const noResources = () => ({created: [], added: [], styles: []});
const graph = (op, effect = noResources()) => ({type: "scoped", op: {domain: "graph", ...op}, effect});

function rowPath(holder, index) {
  return [...holder, 0, index];
}

function addResources(effect, branch, path, enclosing) {
  const rebase = coordinate => [...path, ...coordinate.slice(1)];
  for (const scope of branch.scopes) {
    effect.created.push({root: rebase(scope.root), parent: scope.parent === null ? enclosing : rebase(scope.parent),
      bindings: scope.bindings.map(binding => ({...binding, path: rebase(binding.path)}))});
  }
  for (const style of branch.styles) {
    if (style.css.entries.length) {
      effect.styles.push({css: style.css, subjects: style.subjects.map(subject => ({...subject, path: rebase(subject.path)}))});
    }
  }
}

/** The effective browser Document owns these branches and registrations. The wire Document is never mutated. */
export function browserVisitorRegions(regions, document, metrics, partText) {
  const positions = regions.map(region => region.holder[0]);
  const templates = new Map();
  function prepareTemplates(plans) {
    for (const region of plans) {
      const branches = new Map();
      for (const branch of region.branches) {
        const node = unpackTerm(branch.term, undefined, {maxNodes: 4096, maxDepth: 96});
        if (!is_ordinary_element_node(node)) throw new TypeError("Unqualified visitor Part material.");
        branches.set(branch.name, {...branch, node});
        if (branch.regions !== undefined) prepareTemplates(branch.regions);
      }
      templates.set(region, branches);
    }
  }
  prepareTemplates(regions);
  let nextId = 0;
  const invocations = new Set();
  function retain(registrations) {
    for (const invocation of invocations) {
      if (registrations?.get(invocation.id)?.record.token === invocation.token) continue;
      invocation.deliver = undefined;
      invocations.delete(invocation);
    }
  }
  function advance(steps, cut) {
    for (const [index, region] of regions.entries()) {
      if (cut) positions[index] = region.holder[0];
      else for (const step of steps ?? []) {
        if (positions[index] === undefined) break;
        positions[index] = step.mapPath(positions[index], false, false);
      }
    }
  }

  function rows(region, branches, value, old, material, query) {
    if (value === undefined) return [];
    if (!Array.isArray(value) || value.length > 256) throw new TypeError("Visitor composition requires a bounded Data array.");
    const seen = new Set(), previous = new Map(old.map(entry => [entry.key, entry]));
    return value.map(item => {
      const key = ordered_projected_value_at(item, region.key);
      if (!(typeof key === "string" && key.length <= 2048 || Number.isSafeInteger(key) && !Object.is(key, -0)) || seen.has(key)) {
        throw new TypeError("Visitor composition requires distinct authored item keys.");
      }
      seen.add(key);
      const variant = region.variant === undefined ? region.branches[0].name : ordered_projected_value_at(item, region.variant);
      const branch = branches.get(variant);
      if (branch === undefined) throw new TypeError("Unknown reviewed visitor Part.");
      const former = previous.get(key);
      const id = former?.branch === branch ? former.id : ++nextId;
      const scalars = branch.scalars.map(site => {
        const pieces = site.fragments.map(fragment => {
          if (typeof fragment === "string") return fragment;
          let selected;
          for (const [kind, operand] of fragment.choose) {
            if (kind === "item") selected = ordered_projected_value_at(item, operand);
            else if (kind === "source") selected = material?.select(operand).value;
            else if (kind === "query") selected = query(operand);
            else selected = parse_ordered_json_text(operand);
            if (selected !== undefined) break;
          }
          if (selected === undefined && site.optional) return;
          if (selected !== null && !["string", "number", "boolean"].includes(typeof selected)
            || fragment.qualifier !== undefined && !is_part_scalar_value(fragment.qualifier, selected)) {
            throw new TypeError("Visitor composition requires its authored scalar.");
          }
          return site.scalar ? maintained_attribute_text(site.attribute, selected) : part_scalar_text(selected);
        });
        return pieces.includes(undefined) ? undefined : pieces.join("");
      });
      return {key, id, branch, scalars, item};
    });
  }

  function patch(operations, path, row, previous) {
    const styles = new Map();
    for (const [index, use] of row.branch.scalars.entries()) {
      const relative = use.target.slice(1);
      const node = at(row.branch.node, relative);
      const replacement = row.scalars[index];
      const position = target([...path, ...relative]);
      const {attribute} = use;
      if (attribute !== undefined) {
        if (!is_ordinary_element_node(node)) throw new TypeError("Visitor attribute requires its authored element.");
        if (is_css_custom_property(attribute)) {
          const entry = styles.get(node) ?? {position, style: node.$_attrs?.style, changed: false};
          const prior = previous === undefined ? custom_property_at(node, attribute) : previous.scalars[index];
          entry.changed ||= prior !== replacement;
          entry.style = with_inline_custom_property(entry.style, attribute, replacement, use.authoredStyle);
          styles.set(node, entry);
          continue;
        }
        if ((previous?.scalars[index] ?? node.$_attrs?.[attribute]) !== replacement) {
          operations.push(graph({op: "set-attr", target: position, name: attribute, value: replacement}));
        }
      } else {
        if (node?.$_tag !== STR_TAG || node.$_content.length !== 1) throw new TypeError("Visitor text requires its authored carrier.");
        if ((previous?.scalars[index] ?? node.$_content[0]) !== replacement) {
          operations.push(graph({op: "replace-content", target: position, index: 0, replacement}));
        }
      }
    }
    for (const {position, style, changed} of styles.values()) if (changed) {
      operations.push(graph(style === undefined ? {op: "remove-attr", target: position, name: "style"}
        : {op: "set-attr", target: position, name: "style", value: style}));
    }
  }

  function reconcile(operations, path, before, after, enclosing) {
    const incoming = new Set(after.map(row => row.id));
    const old = new Map(before.map(row => [row.id, row]));
    const content = [...path, 0];
    if (!before.some(row => incoming.has(row.id))) {
      if (after.length === 0) {
        if (before.length) operations.push(graph({op: "remove-content", target: target(path), index: 0}));
        return;
      }
      const cluster = {$_tag: ELEM_TAG, $_content: after.map(row => row.branch.node)};
      const mutation = before.length === 0 ? {op: "insert-content", content: cluster} : {op: "replace-content", replacement: cluster};
      const effect = noResources();
      after.forEach((row, index) => addResources(effect, row.branch, rowPath(path, index), enclosing));
      operations.push(graph({...mutation, target: target(path), index: 0}, effect));
      after.forEach((row, index) => patch(operations, rowPath(path, index), row));
      return;
    }
    const current = before.map(row => row.id);
    for (let index = current.length - 1; index >= 0; index--) {
      if (incoming.has(current[index])) continue;
      operations.push(graph({op: "remove-content", target: target(content), index}));
      current.splice(index, 1);
    }
    after.forEach((row, index) => {
      const from = current.indexOf(row.id);
      if (from === -1) {
        const effect = noResources();
        addResources(effect, row.branch, rowPath(path, index), enclosing);
        operations.push(graph({op: "insert-content", target: target(content), index, content: row.branch.node}, effect));
      } else {
        if (index !== from) operations.push(graph({op: "move-content", target: target(content), from, to: index}));
        current.splice(from, 1);
      }
      current.splice(index, 0, row.id);
      patch(operations, rowPath(path, index), row, old.get(row.id));
    });
  }

  function orderStyles(doc, layout) {
    const order = layout.flatMap(region => region.rows.map((_, index) => rowPath(region.path, index)))
      .sort(compare_document_paths);
    if (order.length === 0 || doc.css.entries.length < 2) return doc;
    const subjects = doc.scopes.subjects;
    const ranks = new Map(subjects.map(({name, path}) => [name, order.findLastIndex(root => document_path_is_prefix(root, path))]));
    const rank = entry => ranks.get(entry.owner?.name) ?? -1;
    const entries = doc.css.entries.toSorted((a, b) => rank(a) - rank(b));
    if (entries.every((entry, index) => entry === doc.css.entries[index])) return doc;
    const css = document_stylesheet(entries);
    const op = {domain: "css", kind: "replace", stylesheet: css};
    const effect = {...noResources(), styles: [{css, subjects}]};
    return prepareDecodedDocument(doc, [{type: "scoped", op, effect}], {metrics}).state;
  }

  function compose(state, doc, material, previous, sameAuthority, disclosed, pendingPart, presentation, structuralSteps, reuse) {
    const priorRegions = new Map((previous?.layout ?? []).map(region => [pathKey([region.parent, region.index]), region.rows]));
    function query(reference) {
      const selected = presentation(reference);
      if (selected.invalid) throw new TypeError("Invalid maintained Query in visitor composition.");
      return selected.value;
    }
    function plan(probe) {
      const layout = [], operations = [];
      let budget = 2048;
      function expand(region, index, path, holder, enclosing, value, parent = 0, continuing = sameAuthority) {
        const [, tag, id] = region.holder;
        if (holder?.$_tag !== tag || holder.$_attrs?.id !== id || holder.$_content.length !== 0) {
          throw new TypeError("Displaced visitor-local composition holder.");
        }
        const prior = priorRegions.get(pathKey([parent, index])) ?? [];
        const next = rows(region, templates.get(region), value, prior, material, query);
        budget -= next.length;
        if (budget < 0) throw new RangeError("Visitor composition exceeds its total occurrence limit.");
        if (probe) {
          const old = previous.layout[layout.length];
          if (old === undefined || old.index !== index || old.parent !== parent || pathKey(old.path) !== pathKey(path)
            || old.rows.length !== next.length || !next.every((row, ordinal) => {
              const oldRow = old.rows[ordinal];
              return row.id === oldRow.id && Object.is(row.item, oldRow.item) && row.branch === oldRow.branch
                && row.scalars.every((value, slot) => value === oldRow.scalars[slot]);
            })) return false;
        } else reconcile(operations, path, continuing ? prior : [], next, enclosing);
        layout.push({index, path, parent, rows: next});
        const retained = continuing ? new Set(prior.map(row => row.id)) : undefined;
        for (const [ordinal, row] of next.entries()) {
          const root = rowPath(path, ordinal);
          for (const [childIndex, child] of (row.branch.regions ?? []).entries()) {
            const relative = child.holder[0].slice(1);
            const scope = row.branch.scopes.findLast(entry => document_path_is_prefix(entry.root, child.holder[0]));
            if (scope === undefined) throw new TypeError("Visitor-local child region has no enclosing Part.");
            if (!expand(child, childIndex, [...root, ...relative], at(row.branch.node, relative), [...root, ...scope.root.slice(1)],
              ordered_projected_value_at(row.item, child.fromItem), row.id, retained?.has(row.id) === true)) return false;
          }
        }
        return true;
      }
      for (const [index, region] of regions.entries()) {
        const position = positions[index];
        if (position === undefined) continue;
        let path = position;
        for (const step of structuralSteps) {
          path = step.mapPath(path, false, false);
          if (path === undefined) throw new TypeError("A separate local structure displaced a visitor holder.");
        }
        const scopes = doc.scopes?.occurrences ?? [];
        const enclosing = scopes.findLast(occurrence => document_path_is_prefix(occurrence.root, path))?.root ?? null;
        const value = region.query === undefined ? material?.select(region.from).value : query(region.query);
        if (!expand(region, index, path, at(state.doc.root, position), enclosing, value)) return;
      }
      if (!probe || layout.length === previous.layout.length) return {layout, operations};
    }
    let prepared, layout;
    if (reuse !== undefined && previous !== undefined) {
      const beforeId = nextId;
      // This is the already qualified stage before local Part text results.
      // The complete path keeps its original validation and reconciliation order.
      try {
        const verified = plan(true);
        if (verified !== undefined) {
          prepared = reuse(previous.composed);
          layout = verified.layout;
        }
      } catch { /* A speculative proof cannot refuse a proposal. */ }
      if (prepared === undefined) nextId = beforeId;
    }
    if (prepared === undefined) {
      const complete = plan(false);
      layout = complete.layout;
      const {operations} = complete;
      prepared = operations.length ? prepareDecodedDocument(doc, operations, {metrics, finalRootBudget: true}).state : doc;
    }
    const changedParts = [], parts = [];
    for (const region of layout) for (const [index, row] of region.rows.entries()) {
      if (row.branch.parts === undefined) continue;
      const root = rowPath(region.path, index);
      parts.push({id: row.id, item: row.item, path: root, parts: row.branch.parts, captures: row.branch.captures});
      for (const {path, value} of partText(row.id, pendingPart)) {
        const coordinate = [...root, ...path];
        const leaf = at(prepared.root, coordinate);
        const replacement = value ?? at(row.branch.node, path)?.$_content[0];
        if (leaf?.$_tag !== STR_TAG || typeof replacement !== "string") {
          throw new TypeError("Visitor Part executable no longer owns its text consequence.");
        }
        if (leaf.$_content[0] !== replacement) {
          changedParts.push(graph({op: "replace-content", target: target(coordinate), index: 0, replacement}));
        }
      }
    }
    if (parts.reduce((total, row) => total + row.parts.length, 0) > 256) {
      throw new RangeError("Visitor composition exceeds the executable occurrence limit.");
    }
    const rendered = changedParts.length ? prepareDecodedDocument(prepared, changedParts, {metrics, finalRootBudget: true}).state : prepared;
    const next = orderStyles(rendered, layout);
    const registered = new Map();
    const specs = [], continuing = [];
    if (disclosed) for (const region of layout) for (const [index, row] of region.rows.entries()) {
      for (const [ordinal, event] of row.branch.events.entries()) {
        const id = "visitor/" + row.id + "/" + ordinal;
        const path = [...rowPath(region.path, index), ...event.spec.subject.path.slice(1)];
        specs.push({...event.spec, id, subject: {library: document, path}});
        registered.set(id, event);
        const former = previous?.events.get(id);
        if (former !== undefined) continuing.push({...former.record, spec: {...former.record.spec, subject: {library: document, path}}});
      }
    }
    specs.sort((left, right) => compare_document_paths(left.subject.path, right.subject.path));
    const events = admitEventCut(specs, {document, disclose: disclosed, browserLocal: spec => registered.has(spec.id)},
      next.root, state.generation, state.events.records.map(({spec}) => spec.id), continuing);
    return {doc: next, composed: prepared, layout, parts, events: new Map(events.records.map(record => [record.spec.id, {record: {...record, visitor: true}, template: registered.get(record.spec.id)}]))};
  }

  function invoke(binding, value, handlers, current, report) {
    try {
      const qualified = action_event_arguments(value, binding.template.signature);
      const data = qualified === undefined ? undefined : hson_data_value(qualified);
      const args = binding.template.signature.parameters.map(parameter => {
        const field = ordered_projected_value_at(data, [parameter.name]);
        if (field === undefined && parameter.optional) return undefined;
        if (field === undefined || !is_executable_data(parameter.type, field)) throw new TypeError("Invalid visitor Event argument.");
        const argument = hson_data_from_value(field);
        return parameter.exactData ? argument : argument.materialize();
      });
      if (!current()) return;
      const {spec, effects} = binding.template;
      if (effects === undefined) {
        void Promise.resolve(handlers[spec.key](...args)).catch(report);
        return;
      }
      if (invocations.size >= 256) throw new RangeError("Too many pending visitor Event invocations.");
      const invocation = {id: binding.record.spec.id, token: binding.record.token, deliver(status, failure) {
        if (status !== "pend") invocations.delete(invocation);
        if (failure !== undefined && current()) report(failure);
        deliverReviewedOutcome(binding.record, effects, handlers, value, status, undefined, current, report);
      }};
      invocations.add(invocation);
      try { settleVisitorEvent(handlers[spec.key](...args), invocation); }
      catch (cause) {
        settleVisitorEvent(undefined, invocation, "fail");
        report(cause);
      }
    } catch (cause) { report(cause); }
  }
  return {advance, compose, invoke, retain, admitPositions(admitted) {
    admitted.forEach((path, index) => { positions[index] = path ?? undefined; });
  }};
}

function settleVisitorEvent(result, invocation, immediate = "ok") {
  const settle = (status, cause) => {
    const deliver = invocation.deliver;
    invocation.deliver = undefined;
    deliver?.(status, cause);
  };
  if (result === undefined) { settle(immediate); return; }
  const thenable = result !== null && (typeof result === "object" || typeof result === "function") && typeof result.then === "function";
  if (!thenable) throw new TypeError("A visitor Event effect must return no Data.");
  invocation.deliver?.("pend");
  void Promise.resolve(result).then(value => {
    if (value === undefined) settle("ok");
    else settle("fail", new TypeError("A visitor Event effect must return no Data."));
  }, cause => settle("fail", cause));
}

/** Rebase native paths through a verified visitor occurrence before considering wire movement. */
export function visitorNativeSteps(former, successor, steps) {
  const deepest = former.toSorted((left, right) => right.path.length - left.path.length);
  const next = new Map(successor.flatMap(region => region.rows.map(({id}, index) => [id, rowPath(region.path, index)])));
  return [{mapPath(path) {
    for (const region of deepest) {
      const row = path[region.path.length + 1];
      if (row === undefined || path[region.path.length] !== 0 || !document_path_is_prefix(region.path, path)) continue;
      const prior = region.rows[row];
      if (prior === undefined) return undefined;
      const destination = next.get(prior.id);
      return destination === undefined ? undefined : [...destination, ...path.slice(region.path.length + 2)];
    }
    for (const step of steps) {
      path = step.mapPath(path);
      if (path === undefined) return;
    }
    return path;
  }}];
}
