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
  const lanes = new Map(), visitorGroups = new Map();
  let generation, lastOpenings;
  let opened = false;

  function retire(index, group = lanes) {
    const lane = group.get(index);
    lane?.engine?.dispose(false);
    if (lane?.index !== undefined) lane.group.delete(lane.index);
    group.delete(index);
  }
  function retireVisitor() {
    for (const group of visitorGroups.values()) for (const index of group.keys()) retire(index, group);
    visitorGroups.clear();
  }
  function clear() {
    for (const index of lanes.keys()) retire(index);
    retireVisitor();
    opened = false;
    generation = lastOpenings = undefined;
  }
  function prepare(state, openings, currentSites) {
    if (currentSites !== undefined) {
      for (const lane of lanes.values()) if (lane.result !== undefined && owner.sourceLost(lane.result.provenance)) {
        lane.result = undefined;
        lane.withdrawn = true;
      }
      if (opened && generation === state.generation && openings === lastOpenings) return;
      const owners = new Set(state.doc.scopes?.occurrences.map(occurrence => key(occurrence.root)));
      const previous = new Map([...lanes.values()].map(lane => [lane.permit, lane]));
      const group = new Map();
      for (const [index, site] of currentSites.entries()) {
        const [path, text, captureWire, permit] = openings[index];
        if (!owners.has(key(path)) || text.some(leaf => at(state.doc.root, leaf)?.$_tag !== STR_TAG)) {
          throw new Error("Unqualified ordinary Part execution opening.");
        }
        const installed = previous.get(permit);
        const lane = installed ?? {permit, captureWire, captured: captureWire.map(value =>
          value === null ? undefined : parse_ordered_json_text(value))};
        if (installed && (site.name !== lane.site.name || site.local !== lane.site.local
          || site.qualifier !== lane.site.qualifier || captureWire.some((value, at) => value !== lane.captureWire[at]))) {
          throw new Error("Changed declaration on a continuing Part execution.");
        }
        if (installed) previous.delete(permit);
        Object.assign(lane, {site, group, index, path, text});
        if (lane.engine !== undefined) lane.reads = stageInputs(site);
        group.set(index, lane);
      }
      for (const lane of previous.values()) {
        lane.group.delete(lane.index);
        lane.engine?.dispose(false);
      }
      lanes.clear();
      for (const [index, lane] of group) lanes.set(index, lane);
      generation = state.generation;
      opened = true;
      lastOpenings = openings;
      return;
    }
    if (sites.length === 0) return;
    const installed = new Set(state.doc.scopes?.occurrences.map(occurrence => key(occurrence.root)));
    if (opened && generation === state.generation) {
      for (const [index, lane] of lanes) if (!installed.has(key(lane.path))) retire(index);
      return;
    }
    if (!Array.isArray(openings) || openings.length !== sites.length) throw new Error("Missing reviewed Part occurrence material.");
    const qualified = openings.map((opening, index) => {
      if (opening === null) return;
      const [path, text, captured, permit] = opening;
      const site = sites[index];
      if (captured.length !== site.captures || text.length !== site.text.length || !installed.has(key(path))
        || text.some(leaf => leaf !== null && (!path.every((part, at) => leaf[at] === part) || at(state.doc.root, leaf)?.$_tag !== STR_TAG))) {
        throw new Error("Unqualified Part execution opening.");
      }
      return {site, group: lanes, path, text, captureWire: captured, permit,
        captured: captured.map(value => value === null ? undefined : parse_ordered_json_text(value))};
    });
    for (const [index, candidate] of qualified.entries()) {
      const previous = lanes.get(index);
      if (candidate !== undefined && previous?.permit === candidate.permit) {
        if (candidate.captureWire.some((value, at) => value !== previous.captureWire[at])) {
          throw new Error("Changed capture on a continuing Part execution.");
        }
        previous.path = candidate.path;
        previous.text = candidate.text;
      } else {
        retire(index);
        if (candidate !== undefined) lanes.set(index, candidate);
      }
    }
    generation = state.generation;
    opened = true;
  }
  function advance(steps, cut, preserveVisitor) {
    if (cut) {
      if (!preserveVisitor) retireVisitor();
      return;
    }
    for (const [index, lane] of lanes) {
      if (lane.index !== undefined) continue;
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
      case "item": return lane => ({value: ordered_projected_value_at(lane.item, operand[1]), producers: []});
      case "result": return lane => {
        const source = lane.group.get(operand[1]);
        if (source === undefined || source.withdrawn) return {producers: [], withdrawn: true};
        if (source.engine === undefined || !source.engine.current(source.destination) || source.result === undefined) {
          return {producers: [], pending: true};
        }
        const value = operand[2].length === 0 ? source.result.value : ordered_projected_value_at(source.result.value, operand[2]);
        return {value, producers: [], provenance: lane.index === undefined ? [source.result] : [source.result, ...source.result.provenance]};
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
  const activeLane = (index, lane) => lane.group.get(lane.index ?? index) === lane;
  const stageInputs = site => site.operands.map((operand, at) => stage(operand, site.signature.parameters[at].type));
  function withdraw(index, lane) {
    const check = () => {
      if (!activeLane(index, lane) || !lane.withdrawn) throw new Error("Obsolete Part withdrawal.");
    };
    owner.publish(lane, undefined, check, () => { lane.result = undefined; });
  }
  function mount(index, lane) {
    const site = lane.site, initializers = stageInputs(site);
    const operands = initializers.map((_, id) => site.optional.includes(id)
      ? {kind: "lexical", start: 0, end: 0, reference: {namespace: "local", name: String(id), path: [id], optional: true}}
      : {kind: "maintained", start: 0, end: 0, reference: {library: "", path: [id]}});
    lane.reads = initializers;
    const destination = {library: "", key: site.local};
    const receiving = {...destination, application: {key: site.name, start: 0, end: 0, keyStart: 0, keyEnd: 0, closeArguments: 0, operands}};
    lane.destination = destination;
    lane.engine = executable_receiving([receiving], () => ({signature: site.signature, invoke: handlers[site.name]}), {
      ready: () => owner.ready() && lane.inputReady === true && activeLane(index, lane),
      replacePending: true,
      resolve(read) {
        return {producers: [], sample: () => lane.samples[read.reference.path[0]]};
      },
      publish(_site, value, check, installed) {
        if (!is_declarative_data_value(site.qualifier, value)) throw new TypeError("Part executable result fails its lexical qualifier.");
        const result = {value, provenance: lane.samples.flatMap(sample => sample?.provenance ?? [])};
        const guard = () => {
          check();
          if (!activeLane(index, lane)) throw new Error("Obsolete Part executable occurrence.");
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
  const activeLanes = () => [...lanes, ...Array.from(visitorGroups.values()).flatMap(group => [...group])];
  function pause() {
    for (const [, lane] of activeLanes()) lane.engine?.pause();
  }
  function resume() {
    for (const [, lane] of activeLanes()) lane.engine?.resume();
  }
  function refresh() {
    if (!owner.ready()) return;
    for (const [index, lane] of activeLanes()) {
      if (lane.engine === undefined) mount(index, lane);
      lane.samples = lane.reads.map(read => {
        try { return read(lane); }
        catch (cause) { owner.report(cause); return {producers: [], withdrawn: true}; }
      });
      const requiredInputLost = lane.samples.some((sample, index) =>
        sample?.withdrawn || !sample?.pending && (sample?.value === undefined
          ? !lane.site.optional.includes(index) : !is_executable_data(lane.site.signature.parameters[index].type, sample.value)));
      if (requiredInputLost) {
        lane.samples = lane.samples.map(sample => ({...sample, value: undefined}));
      }
      if (requiredInputLost || lane.result !== undefined && owner.sourceLost(lane.result.provenance)) {
        lane.withdrawn = true;
        if (lane.result !== undefined && !lane.withdrawing) {
          lane.withdrawing = true;
          queueMicrotask(() => {
            lane.withdrawing = false;
            if (!owner.ready() || !activeLane(index, lane) || !lane.withdrawn || lane.result === undefined) return;
            try { withdraw(index, lane); } catch (cause) { owner.report(cause); }
          });
        }
      }
      lane.inputReady = !requiredInputLost;
      lane.engine.refresh();
    }
    resume();
  }
  function visitor(entries) {
    const live = new Set();
    for (const {id, item, path, parts, captures} of entries) {
      live.add(id);
      let group = visitorGroups.get(id);
      if (group === undefined) {
        group = new Map();
        visitorGroups.set(id, group);
        for (const [index, site] of parts.entries()) {
          group.set(index, {site, group, row: id, captured: captures[index].map(value =>
            value === null ? undefined : parse_ordered_json_text(value)), text: site.text.map(([leaf]) => leaf.slice(1))});
        }
      }
      for (const lane of group.values()) {
        lane.item = item;
        lane.path = [...path, ...lane.site.owner.slice(1)];
      }
    }
    for (const [id, group] of visitorGroups) if (!live.has(id)) {
      for (const index of group.keys()) retire(index, group);
      visitorGroups.delete(id);
    }
  }
  function textResults(pending, group = lanes) {
    const replacements = [];
    for (const lane of group.values()) {
      const result = pending?.lane === lane ? pending.result : lane.result;
      for (const [index, path] of lane.text.entries()) {
        if (path === null) continue;
        if (result === undefined) {
          replacements.push({path, value: undefined});
          continue;
        }
        const [, selection, literals] = lane.site.text[index];
        const value = selection.length === 0 ? result.value : ordered_projected_value_at(result.value, selection);
        if (value !== null && typeof value !== "string" && typeof value !== "boolean" && typeof value !== "number") {
          throw new TypeError("Part executable text requires a present scalar.");
        }
        const scalar = Object.is(value, -0) ? "-0" : String(value);
        replacements.push({path, value: literals === undefined ? scalar : literals.join(scalar)});
      }
    }
    return replacements;
  }
  return {prepare, advance, clear, pause, refresh, textResults, visitor,
    read(index, pending) {
      const lane = lanes.get(index);
      return lane === undefined ? undefined : pending?.lane === lane ? pending.result : lane.result;
    },
    visitorText: (id, pending) => visitorGroups.has(id) ? textResults(pending, visitorGroups.get(id)) : []};
}
