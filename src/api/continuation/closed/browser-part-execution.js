import { strict_maintained_path } from "../../../internal/event-packet-path.js";
import { is_projected_scalar } from "../../../core/exact-scalar.js";
import { STR_TAG } from "../../../core/constants.js";
import { is_Node, is_ordinary_element_node } from "../../../core/node-guards.js";
import { parse_ordered_json_text } from "../../../core/exact-data-codec.js";
import { is_declarative_data_value } from "../../../internal/declarative-data-qualifier.js";
import { construct_data } from "../../../internal/data-construction.js";
import { ordered_projected_value_at } from "../../../core/ordered-projected-value-mutation.js";
import { is_executable_data } from "../../../internal/executable-signature.js";
import { bind_positional_executable } from "../../../internal/executable-invocation.js";
import { maintained_attribute_text, part_scalar_text } from "../../../internal/part-scalar.js";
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

function ownsPresentation(root, path, recipe) {
  const node = at(root, path);
  const options = recipe[2];
  return options?.attribute === undefined ? node?.$_tag === STR_TAG : is_ordinary_element_node(node);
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
        if (!owners.has(key(path)) || text.some((leaf, index) => !ownsPresentation(state.doc.root, leaf, site.text[index]))) {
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
        || text.some((leaf, index) => leaf !== null && (!path.every((part, at) => leaf[at] === part) || !ownsPresentation(state.doc.root, leaf, site.text[index])))) {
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
  const empty = {producers: []};
  function merge(samples) {
    return {producers: samples.flatMap(sample => sample?.producers ?? []),
      provenance: samples.flatMap(sample => sample?.provenance ?? []),
      withdrawn: samples.some(sample => sample?.withdrawn), pending: samples.some(sample => sample?.pending)};
  }
  function stage(operand, type) {
    switch (operand[0]) {
      case "absent": return () => empty;
      case "literal": {
        const value = parse_ordered_json_text(operand[1]);
        return () => ({value, producers: []});
      }
      case "capture": return lane => ({value: lane.captured[operand[1]], producers: []});
      case "source": return (_, presentation) => owner.select(operand[1], type, presentation);
      case "item": return (lane, presentation) => ({value: ordered_projected_value_at(presentation?.item ?? lane.item, operand[1]), producers: []});
      case "result": {
        const baseline = operand[3] === undefined ? undefined : stage(operand[3]);
        return (lane, presentation) => {
          const source = lane.group.get(operand[1]);
          if (presentation !== undefined) {
            // Presentation is committed atomically with the proposal. Pending
            // Action inputs, independently, must wait for a current answer.
            const result = source !== undefined && presentation.pending?.lane === source ? presentation.pending.result : source?.result;
            return result === undefined ? baseline?.(lane, presentation) ?? empty
              : {value: strict_maintained_path(result.value, operand[2]), ...empty};
          }
          if (source === undefined || source.withdrawn) return {...empty, withdrawn: true};
          if (source.engine === undefined || !source.engine.current(source.destination) || source.result === undefined) {
            return {...empty, pending: true};
          }
          const value = strict_maintained_path(source.result.value, operand[2]);
          return {value, ...empty, provenance: lane.index === undefined ? [source.result] : [source.result, ...source.result.provenance]};
        };
      }
      case "project":
      case "qualify":
      case "fallback": {
        const read = stage(operand[1]);
        const fallback = operand[0] === "fallback" ? parse_ordered_json_text(operand[2]) : undefined;
        return (lane, presentation) => {
          const sample = read(lane, presentation) ?? empty;
          if (sample.pending || sample.withdrawn) return sample;
          const {value} = sample;
          if (operand[0] === "fallback") return value === undefined ? {...sample, value: fallback} : sample;
          if (operand[0] === "qualify") {
            if (!(value === undefined && operand[3]) && !is_declarative_data_value(operand[2], value)) {
              throw new TypeError("Part executable operand fails its lexical qualifier.");
            }
            return sample;
          }
          if (value === undefined && operand[3] === "optional-base") return sample;
          const selected = strict_maintained_path(value, operand[2]);
          if (selected === undefined && operand[3] !== "optional") throw new TypeError("Missing required maintained projection.");
          return {...sample, value: selected};
        };
      }
      case "interpolate": {
        const fragments = operand[1].map(fragment => typeof fragment === "string" ? fragment : stage(fragment));
        return (lane, presentation) => {
          const samples = [], text = [];
          let size = 0, missing = false;
          for (const fragment of fragments) {
            let value = fragment;
            if (typeof fragment !== "string") {
              const sample = fragment(lane, presentation) ?? empty;
              samples.push(sample);
              if (sample.value === undefined) { missing = true; continue; }
              if (!is_projected_scalar(sample.value)) throw new TypeError("Part interpolation requires scalar Data.");
              value = part_scalar_text(sample.value);
            }
            size += value.length;
            if (size > 4_000_000) throw new RangeError("Part interpolation exceeds its material budget.");
            text.push(value);
          }
          const state = merge(samples);
          return {...state, value: missing || state.withdrawn || state.pending ? undefined : text.join("")};
        };
      }
      case "construct": {
        const shape = parse_ordered_json_text(operand[1]);
        const slots = operand[2].map(([path, read]) => ({path, operand: stage(read)}));
        const construction = {shape, slots};
        return (lane, presentation) => {
          const items = slots.map(({operand}) => operand(lane, presentation));
          const state = merge(items);
          if (state.pending || state.withdrawn) return state;
          return {...state, value: construct_data(construction, (_read, index) => items[index]?.value)};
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
    const site = lane.site;
    lane.reads = stageInputs(site);
    // Lexical results are addressed within this occurrence, independent of Data Libraries.
    lane.destination = Symbol(site.local);
    lane.engine = executable_receiving([lane.destination], {
      ready: () => owner.ready() && lane.inputReady === true && activeLane(index, lane),
      replacePending: true,
      admit() {
        return bind_positional_executable(site.name, {signature: site.signature, invoke: handlers[site.name]},
          site.operands.map((_, index) => ({
            optional: site.optional.includes(index),
            producers: [],
            sample: () => lane.samples[index],
          })));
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
      lane.inputReady = !requiredInputLost && !lane.samples.some(sample => sample?.pending);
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
  const derivedText = new WeakMap();
  function textResults(pending, material, group = lanes, item) {
    const replacements = [];
    for (const lane of group.values()) {
      const result = pending?.lane === lane ? pending.result : lane.result;
      for (const [index, path] of lane.text.entries()) {
        if (path === null) continue;
        const [, selection, literals] = lane.site.text[index];
        if (literals !== undefined && "operand" in literals) {
          let read = derivedText.get(literals);
          if (read === undefined) derivedText.set(literals, read = stage(literals.operand));
          const value = read(lane, {pending, material, item})?.value;
          if (value !== undefined && !is_projected_scalar(value)) throw new TypeError("Part executable text requires scalar Data.");
          const {attribute, scalar, optional, authoredStyle} = literals;
          const text = scalar ? maintained_attribute_text(attribute, value) : value === undefined ? undefined : part_scalar_text(value);
          replacements.push({path, value: text, attribute, authoredStyle,
            remove: attribute !== undefined && (value !== undefined || optional === true)});
          continue;
        }
        if (result === undefined) {
          replacements.push({path, value: undefined});
          continue;
        }
        const value = selection.length === 0 ? result.value : ordered_projected_value_at(result.value, selection);
        if (value !== null && typeof value !== "string" && typeof value !== "boolean" && typeof value !== "number") {
          throw new TypeError("Part executable text requires a present scalar.");
        }
        const scalar = part_scalar_text(value);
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
    visitorText: (id, pending, material, item) => visitorGroups.has(id) ? textResults(pending, material, visitorGroups.get(id), item) : []};
}
