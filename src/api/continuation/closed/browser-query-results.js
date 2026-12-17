import { legacyBrowserQuerySignature, visitBrowserQuerySources } from "../../../internal/browser-query-plan.js";
import { browserExecutableGraph } from "./browser-executable-graph.js";
import { parse_ordered_json_text } from "../../../core/exact-data-codec.js";
import { optional_ordered_projected_value_equal } from "../../../core/ordered-projected-value.js";
import { is_projected_scalar } from "../../../core/exact-scalar.js";
import { construct_data } from "../../../internal/data-construction.js";
import { is_declarative_data_value } from "../../../internal/declarative-data-qualifier.js";
import { is_executable_data } from "../../../internal/executable-signature.js";
import { part_scalar_text } from "../../../internal/part-scalar.js";
import { query_index, query_path_value, query_pick } from "../../../internal/query-evaluation.js";

/** The attachment owns samples and accepted answers. The shared scheduler owns attempts. */
export function browserQueryResults(plan, handlers, owner) {
  let answers = new Map(), packets = new Map(), inputs, graph, canExecute = false;
  const literals = new Map(), indexes = new Map();

  const sites = plan.sites.map((site, index) => {
    const lowered = {...site,
      signature: site.signature ?? legacyBrowserQuerySignature(site.operands.length),
    };
    indexes.set(lowered, index);
    return lowered;
  });
  const linked = Object.fromEntries(plan.sites.map(({name, signature}) => [name, signature ? handlers[name] : async function* (...args) {
    const result = await handlers[name](...args);
    if (typeof result === "string") yield result;
    else yield* result;
  }]));

  function literal(text) {
    if (!literals.has(text)) literals.set(text, parse_ordered_json_text(text));
    return literals.get(text);
  }
  function read(operand, accepted, captured, dependencies, provenance, charge, renderFallback) {
    charge(1);
    const get = child => read(child, accepted, captured, dependencies, provenance, charge, renderFallback);
    if (typeof operand === "string") return literal(operand);
    if (Array.isArray(operand)) {
      const [kind, slot] = operand;
      if (kind === "input") return inputs?.[slot];
      if (kind === "answer") {
        const site = sites[slot];
        dependencies.add(site);
        const answer = accepted.get(slot);
        if (answer !== undefined || !renderFallback) return answer;
        if (site.fallbackInput !== undefined) return inputs?.[site.fallbackInput];
        return site.fallback === undefined ? undefined : literal(site.fallback);
      }
      const sample = captured.get(slot);
      if (sample !== undefined) provenance.add(sample.token);
      return sample?.value;
    }
    if ("at" in operand) return query_path_value(get(operand.at), operand.path, charge);
    if ("or" in operand) {
      for (const branch of operand.or) {
        const chosen = new Set(), tokens = new Set();
        const value = read(branch, accepted, captured, chosen, tokens, charge, renderFallback);
        if (value === undefined) continue;
        for (const site of chosen) dependencies.add(site);
        for (const token of tokens) provenance.add(token);
        return value;
      }
      return;
    }
    if ("requires" in operand) {
      for (const {operand: source, qualifier} of operand.requires) {
        const value = get(source);
        if (value === undefined || !is_declarative_data_value(qualifier, value)) return;
      }
      return get(operand.value);
    }
    if ("index" in operand) {
      const index = get(operand.index);
      return query_index(index) ? query_path_value(get(operand.array), [index], charge) : undefined;
    }
    if ("pick" in operand) {
      const array = get(operand.pick);
      if (!Array.isArray(array)) return;
      const compare = predicate => predicate === "member" ? item => item
        : predicate === "index" ? (_item, index) => index : () => get(predicate.operand);
      return query_pick(array, compare(operand.left), compare(operand.right), charge, () => {
        throw new TypeError("Hosted Query predicate requires scalar Data.");
      });
    }
    const slots = [];
    for (const {path, operand: source} of operand.slots) {
      const value = get(source);
      if (value === undefined) return;
      slots.push({path, operand: value});
    }
    return construct_data({shape: literal(operand.shape), slots}, value => value);
  }

  function reading(operand, accepted = answers, captured = packets, renderFallback = false) {
    const producers = new Set(), provenance = new Set();
    let work = 4_000_000;
    const value = read(operand, accepted, captured, producers, provenance, amount => {
      if ((work -= amount) < 0) throw new RangeError("Hosted Query evaluation exceeds its Data budget.");
    }, renderFallback);
    return {value, producers: [...producers], provenance: [...provenance]};
  }
  const possibleProducers = new Map();
  function producers(operand) {
    if (!possibleProducers.has(operand)) {
      const result = new Set();
      visitBrowserQuerySources(operand, ([kind, index]) => {
        if (kind === "answer") result.add(sites[index]);
      });
      possibleProducers.set(operand, [...result]);
    }
    return possibleProducers.get(operand);
  }

  function available(accepted, captured) {
    for (const [index, site] of sites.entries()) {
      if (!accepted.has(index)) continue;
      if (site.operands.some((operand, position) => {
        const {value} = reading(operand, accepted, captured);
        return value === undefined || !is_executable_data(site.signature.parameters[position].type, value);
      })) accepted.delete(index);
    }
    return accepted;
  }

  function install(next, check, installed) {
    owner.publish(next, check, () => {
      ({answers, packets} = next);
      installed();
    });
  }

  return {
    display(current, records, executionGranted) {
      if (current?.length !== plan.inputs.length) throw new Error("Missing granted hosted Query inputs.");
      inputs = current.map(value => value === null ? undefined : parse_ordered_json_text(value));
      canExecute = executionGranted;
      if (!canExecute) {
        graph?.dispose(false);
        graph = undefined;
        answers.clear();
      }
      for (const [index, sample] of packets) {
        if (!records.some(record => record.token === sample.token && record.spec.id === plan.events[index].id)) packets.delete(index);
      }
      available(answers, packets);
    },
    capture(index, token, value, check) {
      const previous = packets.get(index);
      if (previous?.token === token && optional_ordered_projected_value_equal(previous.value, value)) return;
      const captured = new Map(packets).set(index, {token, value});
      const accepted = available(new Map(answers), captured);
      install({answers: accepted, packets: captured}, check, () => graph?.refresh());
    },
    schedule() {
      if (!canExecute || inputs === undefined) return;
      graph ??= browserExecutableGraph({sites}, linked, {
        ready: owner.ready, report: owner.report, producers,
        select: operand => reading(operand),
        publish(site, value, check, installed) {
          const index = indexes.get(site);
          if (optional_ordered_projected_value_equal(answers.get(index), value)) { check(); installed(); return; }
          const accepted = available(new Map(answers).set(index, value), packets);
          install({answers: accepted, packets}, check, installed);
        },
        fail() { /* The owner retains the last accepted answer. */ },
      });
      graph.refresh();
    },
    text(pending) {
      return plan.outputs.map(({path, fragments}) => {
        let text = "";
        for (const fragment of fragments) {
          if (typeof fragment === "string") {
            text += fragment;
            continue;
          }
          const {source, qualifier} = fragment;
          // Rendering can use each answer's fallback while its invocation is pending.
          const {value} = reading(source, pending?.answers ?? answers, pending?.packets ?? packets, true);
          if (value === undefined) return {path};
          if (!is_projected_scalar(value) || qualifier !== undefined && !is_declarative_data_value(qualifier, value)) {
            throw new TypeError("Hosted Query text requires qualified scalar Data.");
          }
          text += part_scalar_text(value);
        }
        return {path, value: text};
      });
    },
    clear() {
      graph?.dispose(false);
      graph = inputs = undefined;
      canExecute = false;
      answers.clear();
      packets.clear();
    },
  };
}
