import { STR_TAG } from "../../../core/constants.js";
import { is_Node } from "../../../core/node-guards.js";
import { parse_ordered_json_text } from "../../../core/exact-data-codec.js";
import { is_declarative_data_value } from "../../../internal/declarative-data-qualifier.js";
import { construct_data } from "../../../internal/data-construction.js";
import { ordered_projected_value_at } from "../../../core/ordered-projected-value-mutation.js";
import { is_executable_data } from "../../../internal/executable-signature.js";
import { executable_receiving } from "../../../internal/executable-receiving.js";

const key = path => JSON.stringify(path);

function at(root, path) {
  let node = root;
  for (const segment of path) {
    if (!is_Node(node)) return undefined;
    node = node.$_content[segment];
  }
  return node;
}

/** An attachment owns the qualified lifetime and accepted lexical result of each Part declaration. */
export function browserPartExecution(sites, handlers, owner) {
  const lanes = new Map();
  let generation;
  let opened = false;

  function retire(index) {
    lanes.get(index)?.engine?.dispose(false);
    lanes.delete(index);
  }
  function clear() {
    for (const index of lanes.keys()) retire(index);
    opened = false;
    generation = undefined;
  }
  function prepare(state, openings) {
    const installed = new Set(state.doc.scopes?.occurrences.map(occurrence => key(occurrence.root)));
    if (opened && generation === state.generation) {
      for (const [index, lane] of lanes) if (!installed.has(key(lane.path))) retire(index);
      return;
    }
    clear();
    if (!Array.isArray(openings) || openings.length !== sites.length) throw new Error("Missing reviewed Part occurrence material.");
    for (const [index, opening] of openings.entries()) {
      if (opening === null) continue;
      const [path, text, captured] = opening;
      const site = sites[index];
      if (captured.length !== site.captures || text.length !== site.text.length || !installed.has(key(path))
        || text.some(leaf => leaf !== null && (!path.every((part, at) => leaf[at] === part) || at(state.doc.root, leaf)?.$_tag !== STR_TAG))) {
        throw new Error("Unqualified Part execution opening.");
      }
      lanes.set(index, {site, path, text, captured: captured.map(value => value === null ? undefined : parse_ordered_json_text(value))});
    }
    generation = state.generation;
    opened = true;
  }
  function advance(steps, cut) {
    if (cut) { clear(); return; }
    for (const [index, lane] of lanes) {
      for (const step of steps ?? []) {
        const next = step.mapPath(lane.path, false, false);
        if (next === undefined) { retire(index); break; }
        lane.path = next;
        lane.text = lane.text.map(path => path === null ? null : step.mapPath(path, false, false) ?? null);
      }
    }
  }
  function stage(operand, type) {
    switch (operand[0]) {
      case "literal": {
        const value = parse_ordered_json_text(operand[1]);
        return () => ({value, producers: []});
      }
      case "capture": return lane => ({value: lane.captured[operand[1]], producers: []});
      case "source": return () => owner.select(operand[1], type);
      case "result": return () => {
        const source = lanes.get(operand[1]);
        if (source === undefined || source.withdrawn) return {producers: [], withdrawn: true};
        if (source.engine === undefined || !source.engine.current(source.destination) || source.result === undefined) {
          return {producers: [], pending: true};
        }
        const value = operand[2].length === 0 ? source.result.value : ordered_projected_value_at(source.result.value, operand[2]);
        return {value, producers: [], provenance: [source.result]};
      };
      case "construct": {
        const shape = parse_ordered_json_text(operand[1]);
        const slots = operand[2].map(([path, read]) => ({path, read: stage(read)}));
        return lane => {
          const values = new Map(slots.map(({read}) => [read, read(lane)]));
          const items = [...values.values()];
          const value = construct_data({shape, slots: slots.map(({path, read}) => ({path, operand: read}))}, read => values.get(read)?.value);
          return {value, producers: [], provenance: items.flatMap(value => value?.provenance ?? []),
            withdrawn: items.some(item => item?.withdrawn), pending: items.some(item => item?.pending)};
        };
      }
    }
  }
  const inputs = sites.map(site => site.operands.map((operand, index) => stage(operand, site.signature.parameters[index].type)));
  function withdraw(index, lane) {
    const check = () => {
      if (lanes.get(index) !== lane || !lane.withdrawn) throw new Error("Obsolete Part withdrawal.");
    };
    owner.publish(lane, undefined, check, () => { lane.result = undefined; });
  }
  function mount(index, lane) {
    const site = lane.site, initializers = inputs[index];
    const operands = initializers.map((_, id) => site.optional.includes(id)
      ? {kind: "lexical", start: 0, end: 0, reference: {namespace: "local", name: String(id), path: [id], optional: true}}
      : {kind: "maintained", start: 0, end: 0, reference: {library: "", path: [id]}});
    lane.reads = initializers;
    const destination = {library: "", key: site.local};
    const receiving = {...destination, application: {key: site.name, start: 0, end: 0, keyStart: 0, keyEnd: 0, closeArguments: 0, operands}};
    lane.destination = destination;
    lane.engine = executable_receiving([receiving], () => ({signature: site.signature, invoke: handlers[site.name]}), {
      ready: () => owner.ready() && lanes.get(index) === lane,
      replacePending: true,
      resolve(read) {
        return {producers: [], sample: () => lane.samples[read.reference.path[0]]};
      },
      publish(_site, value, check, installed) {
        if (!is_declarative_data_value(site.qualifier, value)) throw new TypeError("Part executable result fails its lexical qualifier.");
        const result = {value, provenance: lane.samples.flatMap(sample => sample?.provenance ?? [])};
        const guard = () => {
          check();
          if (lanes.get(index) !== lane) throw new Error("Obsolete Part executable occurrence.");
        };
        owner.publish(lane, result, guard, () => {
          lane.result = result;
          installed();
          lane.withdrawn = false;
        });
      },
      fail() {
        lane.withdrawn = true;
        if (lane.result !== undefined) withdraw(index, lane);
        refresh();
      },
      report(_site, cause) { owner.report(cause); },
    });
  }
  function refresh() {
    if (!owner.ready()) return;
    for (const [index, lane] of lanes) {
      if (lane.engine === undefined) mount(index, lane);
      lane.samples = lane.reads.map(read => {
        try { return read(lane); }
        catch (cause) { owner.report(cause); return {producers: [], withdrawn: true}; }
      });
      const requiredInputLost = lane.samples.some((sample, index) =>
        sample?.withdrawn || !sample?.pending && (sample?.value === undefined
          ? !lane.site.optional.includes(index) : !is_executable_data(lane.site.signature.parameters[index].type, sample.value)));
      if (requiredInputLost || lane.result !== undefined && owner.sourceLost(lane.result.provenance)) {
        lane.withdrawn = true;
        if (lane.result !== undefined && !lane.withdrawing) {
          lane.withdrawing = true;
          queueMicrotask(() => {
            lane.withdrawing = false;
            if (!owner.ready() || lanes.get(index) !== lane || !lane.withdrawn || lane.result === undefined) return;
            try { withdraw(index, lane); } catch (cause) { owner.report(cause); }
          });
        }
      }
      lane.engine.refresh();
    }
  }
  function textResults(pending) {
    const replacements = [];
    for (const lane of lanes.values()) {
      const result = pending?.lane === lane ? pending.result : lane.result;
      for (const [index, path] of lane.text.entries()) {
        if (path === null) continue;
        if (result === undefined) {
          replacements.push({path, value: undefined});
          continue;
        }
        const selection = lane.site.text[index][1];
        const value = selection.length === 0 ? result.value : ordered_projected_value_at(result.value, selection);
        if (value !== null && typeof value !== "string" && typeof value !== "boolean" && typeof value !== "number") {
          throw new TypeError("Part executable text requires a present scalar.");
        }
        replacements.push({path, value: Object.is(value, -0) ? "-0" : String(value)});
      }
    }
    return replacements;
  }
  return {prepare, advance, clear, refresh, textResults};
}
