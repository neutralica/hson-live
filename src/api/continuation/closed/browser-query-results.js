import { is_css_custom_property } from "../../../core/css-custom-property.js";
import { custom_property_at } from "../../../internal/css/inline-custom-property.js";
import { emitBrowserQueryData, legacyBrowserQuerySignature, visitBrowserQuerySources } from "../../../internal/browser-query-plan.js";
import { browserExecutableGraph } from "./browser-executable-graph.js";
import { parse_ordered_json_text } from "../../../core/exact-data-codec.js";
import { optional_ordered_projected_value_equal } from "../../../core/ordered-projected-value.js";
import { is_projected_scalar } from "../../../core/exact-scalar.js";
import { construct_data } from "../../../internal/data-construction.js";
import { is_declarative_data_value } from "../../../internal/declarative-data-qualifier.js";
import { is_executable_data } from "../../../internal/executable-signature.js";
import { part_scalar_text, maintained_attribute_text } from "../../../internal/part-scalar.js";
import { resolve_document_path } from "../../livemap/livemap.document.path.js";
import { is_ordered_projected_object } from "../../../core/ordered-projected-value.js";
import { ordered_projected_value_at } from "../../../core/ordered-projected-value-mutation.js";
import { query_index, query_path_value, query_pick } from "../../../internal/query-evaluation.js";
import { HOSTED_MAX_DOCUMENT_UPDATE_BYTES } from "../../livemap/livemap.hosted-limits.internal.js";

function readQueryOperand(operand, resolve, literal, charge, dependencies, provenance) {
  charge(1);
  const get = child => readQueryOperand(child, resolve, literal, charge, dependencies, provenance);
  if (typeof operand === "string") return literal(operand);
  if (Array.isArray(operand)) return resolve(operand[0], operand[1], dependencies, provenance);
  if ("at" in operand) return query_path_value(get(operand.at), operand.path, charge);
  if ("or" in operand) {
    for (const branch of operand.or) {
      const chosen = new Set(), tokens = new Set();
      const value = readQueryOperand(branch, resolve, literal, charge, chosen, tokens);
      if (value === undefined) continue;
      for (const site of chosen) dependencies?.add(site);
      for (const token of tokens) provenance?.add(token);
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
      : predicate === "index" ? (_item, index) => index
      : "from" in predicate ? (item, index) => query_path_value(predicate.from === "member" ? item : index, predicate.path, charge)
      : () => get(predicate.operand);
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

function boundedQueryRead(operand, resolve, literal, dependencies, provenance) {
  let work = 4_000_000;
  return readQueryOperand(operand, resolve, literal, amount => {
    if ((work -= amount) < 0) throw new RangeError("Hosted Query evaluation exceeds its Data budget.");
  }, dependencies, provenance);
}

function renderQueryText(output, read, lexical, result, limit = HOSTED_MAX_DOCUMENT_UPDATE_BYTES) {
  const {fragments, scalar, attribute} = output;
  let text = "", slot = 0, absent = false;
  const append = fragment => {
    if (text.length + fragment.length > limit) throw new RangeError("Hosted scalar presentation exceeds the Document material budget.");
    text += fragment;
  };
  for (const fragment of fragments) {
    if (typeof fragment === "string") {
      append(fragment);
      continue;
    }
    if (fragment === null) {
      const slice = lexical(slot++, text.length);
      if (slice === undefined) return;
      append(slice);
      continue;
    }
    const {source, qualifier} = fragment;
    const accepted = source === undefined ? result(fragment) : undefined;
    if (accepted?.rendered !== undefined) {
      append(accepted.rendered);
      continue;
    }
    const value = source === undefined ? accepted?.value : read(source);
    if (value === undefined) {
      if (attribute === undefined) return;
      absent = true;
      continue;
    }
    if (!is_projected_scalar(value) || qualifier !== undefined && !is_declarative_data_value(qualifier, value)) {
      throw new TypeError("Hosted Query text requires qualified scalar Data.");
    }
    const replacement = scalar ? maintained_attribute_text(attribute, value) : part_scalar_text(value);
    if (replacement === undefined) return {value: undefined};
    append(replacement);
  }
  return absent ? undefined : {value: text};
}

/** A reviewed iterator recipe has only occurrence operands and authored fallbacks. */
export function matchesBrowserQueryFallback(output, baseline, spans) {
  const read = operand => boundedQueryRead(operand, () => undefined, parse_ordered_json_text);
  return renderQueryText(output, read, (slot, offset) => {
    const [start, end] = spans[slot];
    return start === offset ? baseline.slice(start, end) : undefined;
  })?.value === baseline;
}

/** The attachment owns samples and accepted answers. The shared scheduler owns attempts. */
export function browserQueryResults(initialPlan, handlers, owner) {
  let plan;
  let answers = new Map(), packets = new Map(), inputs, placements, graph, canExecute = false;
  const literals = new Map(), lostPackets = new WeakSet(), linked = Object.create(null);
  const address = ({library, key}) => `${library}/${key}`;
  let sites = [], bindings = new Map(), wireOperands = new Map();

  function bindSites(layout) {
    if (plan === layout) return;
    const next = [], active = new Map(), operands = new Map(), continuing = new Set();
    for (const recipe of layout.sites) {
      const {fallback, fallbackInput, fallbackSource, name, signature} = recipe;
      const reads = new Map(), dependencies = new Set();
      function inspect(operand) {
        visitBrowserQuerySources(operand, source => {
          const [kind, index] = source;
          if (kind === "answer") {
            const producer = next[index];
            dependencies.add(producer);
            reads.set(source, [kind, address(producer)]);
          } else reads.set(source, [kind, kind === "input" ? layout.inputs[index] : layout.events[index]]);
        });
      }
      recipe.operands.forEach(inspect);
      if (fallbackSource !== undefined) inspect(fallbackSource);
      // The wire slots open authored relationships. They can move independently of those relationships.
      const proof = JSON.stringify([
        recipe.owner, name, signature === undefined ? null : emitBrowserQueryData(signature), recipe.operands,
        fallback, fallbackInput === undefined ? null : layout.inputs[fallbackInput], fallbackSource,
      ], (_key, value) => reads.get(value) ?? value);
      const key = address(recipe), prior = bindings.get(key);
      const site = prior?.proof === proof && [...dependencies].every(source => continuing.has(source))
        ? prior.site : {library: recipe.library, key: recipe.key, name, signature: signature ?? legacyBrowserQuerySignature(recipe.operands.length),
          // The scheduler retains these read handles while the attachment updates their wire operands.
          operands: recipe.operands.map(operand => typeof operand === "string" ? operand : Object.freeze({}))};
      if (site === prior?.site) continuing.add(site);
      else linked[name] = signature ? handlers[name] : async function* (...args) {
        const result = await handlers[name](...args);
        if (typeof result === "string") yield result;
        else yield* result;
      };
      site.operands.forEach((read, at) => {
        if (typeof read !== "string") operands.set(read, recipe.operands[at]);
      });
      active.set(key, {site, proof});
      next.push(site);
    }
    for (const site of answers.keys()) if (!continuing.has(site)) answers.delete(site);
    plan = layout;
    bindings = active;
    wireOperands = operands;
    const changed = sites.length !== next.length || next.some((site, index) => site !== sites[index]);
    sites = next;
    if (changed) graph?.reconcile(sites);
  }

  function literal(text) {
    if (!literals.has(text)) literals.set(text, parse_ordered_json_text(text));
    return literals.get(text);
  }
  function reading(operand, accepted = answers, captured = packets, renderFallback = false, occurrence) {
    const producers = new Set(), provenance = new Set();
    const value = boundedQueryRead(operand, (kind, slot, dependencies, tokens) => {
      if (kind === "input") return inputs?.[slot];
      if (kind === "answer") {
        const site = sites[slot];
        dependencies.add(site);
        const answer = accepted.get(site);
        if (answer !== undefined || !renderFallback) return answer;
        const {fallbackSource, fallbackInput, fallback: fallbackLiteral} = plan.sites[slot];
        if (fallbackSource !== undefined) {
          const fallback = reading(fallbackSource, accepted, captured, true, occurrence).value;
          if (fallback !== undefined && !is_executable_data(site.signature.result, fallback)) {
            throw new TypeError("Executable Query fallback does not satisfy its result contract.");
          }
          return fallback;
        }
        if (fallbackInput !== undefined) return inputs?.[fallbackInput];
        return fallbackLiteral === undefined ? undefined : literal(fallbackLiteral);
      }
      const sample = captured.get(occurrence ?? (plan.parts === undefined ? slot : plan.events[slot].id));
      if (sample !== undefined) tokens.add(sample.provenance);
      return sample?.value;
    }, literal, producers, provenance);
    return {value, producers: [...producers], provenance: [...provenance]};
  }
  bindSites(initialPlan);
  function producers(operand) {
    const result = new Set();
    visitBrowserQuerySources(wireOperands.get(operand), ([kind, index]) => {
      if (kind === "answer") result.add(sites[index]);
    });
    return [...result];
  }

  function available(accepted, captured) {
    for (const [index, site] of sites.entries()) {
      if (!accepted.has(site)) continue;
      if (plan.sites[index].operands.some((operand, position) => {
        const {value} = reading(operand, accepted, captured);
        return value === undefined || !is_executable_data(site.signature.parameters[position].type, value);
      })) accepted.delete(site);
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
    producersReady(producers) { return producers.every(source => graph?.current(source) === true); },
    select(operand) { return reading(operand); },
    sourceLost(provenance) {
      return provenance.some(token => lostPackets.has(token));
    },
    display(current, records, executionGranted, eventPlacements, layout = initialPlan) {
      bindSites(layout);
      placements = eventPlacements;
      if (current?.length !== plan.inputs.length) throw new Error("Missing granted hosted Query inputs.");
      inputs = current.map(value => value === null ? undefined : parse_ordered_json_text(value));
      canExecute = executionGranted;
      if (!canExecute) {
        graph?.dispose(false);
        graph = undefined;
        answers.clear();
      }
      const registered = plan.parts === undefined ? undefined : new Set(plan.events.map(event => event.id));
      for (const [index, sample] of packets) {
        if (registered !== undefined && !registered.has(index) || !records.some(record => record.token === sample.token && record.spec.id === (typeof index === "string" ? index : plan.events[index]?.id))) {
          lostPackets.add(sample.provenance);
          packets.delete(index);
        }
      }
      available(answers, packets);
      graph?.refresh();
    },
    capture(index, token, value, check) {
      const previous = packets.get(index);
      if (previous?.token === token && optional_ordered_projected_value_equal(previous.value, value)) return;
      if (previous !== undefined && previous.token !== token) lostPackets.add(previous.provenance);
      const provenance = previous?.token === token ? previous.provenance : Object.freeze({});
      const captured = new Map(packets).set(index, {token, provenance, value});
      const accepted = available(new Map(answers), captured);
      install({answers: accepted, packets: captured}, check, () => graph?.refresh());
    },
    schedule() {
      if (!canExecute || inputs === undefined) return;
      graph ??= browserExecutableGraph({sites}, linked, {
        ready: owner.ready, report: owner.report, producers,
        select: operand => reading(wireOperands.get(operand)),
        publish(site, value, check, installed) {
          if (optional_ordered_projected_value_equal(answers.get(site), value)) { check(); installed(); return; }
          const accepted = available(new Map(answers).set(site, value), packets);
          install({answers: accepted, packets}, check, installed);
        },
        fail() { /* The owner retains the last accepted answer. */ },
      });
      graph.refresh();
    },
    text(pending, root, readPart) {
      const results = [];
      // Code units bound provisional output before graph preparation. The exact
      // successor check charges UTF-8, escaping, and the rest of the Document.
      let remaining = HOSTED_MAX_DOCUMENT_UPDATE_BYTES;
      const outputs = plan.events[0]?.subject === undefined
        ? plan.outputs.map(output => ({output,path:output.path}))
        : (placements ?? []).map(([recipe,occurrence,,path,spans]) => ({output:plan.outputs[recipe],path,occurrence,spans}));
      for (const {output, path, occurrence, spans} of outputs) {
        const baseline = spans === undefined ? undefined : resolve_document_path(root, "document", path).$_content[0];
        // Rendering can use each answer's fallback while its invocation is pending.
        const rendered = renderQueryText(output,
          source => reading(source, pending?.answers ?? answers, pending?.packets ?? packets, true, occurrence).value,
          slot => {
            const [start, end] = spans[slot];
            return baseline.slice(start, end);
          }, ({part, selection, optional, fallback}) => {
            const accepted = part === undefined ? undefined : readPart(part);
            if (accepted === undefined) {
              if (!Array.isArray(fallback)) return fallback === null ? undefined : {value: literal(fallback)};
              // The cut already carries the exact fallback at this destination.
              const node = resolve_document_path(root, "document", path);
              const baseline = output.attribute === undefined ? node?.$_content[0]
                : is_css_custom_property(output.attribute) ? custom_property_at(node, output.attribute)
                : Object.hasOwn(node.$_attrs ?? {}, output.attribute) ? node.$_attrs[output.attribute] : undefined;
              const [start, end] = fallback;
              if (typeof baseline !== "string" || end > baseline.length) throw new Error("Unavailable Part presentation fallback.");
              return {rendered: baseline.slice(start, end)};
            }
            let value = accepted.value;
            for (const key of selection) {
              if (value === undefined) break;
              if (typeof key === "number" ? !Array.isArray(value) : !is_ordered_projected_object(value)) {
                throw new TypeError("Invalid Part executable presentation path.");
              }
              value = ordered_projected_value_at(value, [key]);
            }
            if (value === undefined && !optional) throw new TypeError("Missing Part executable presentation value.");
            return {value};
          }, remaining);
        remaining -= rendered?.value?.length ?? 0;
        results.push({path, value: rendered?.value, attribute: output.attribute, authoredStyle: output.authoredStyle,
          remove: output.attribute !== undefined && (rendered !== undefined || output.optional === true)});
      }
      return results;
    },
    clear() {
      graph?.dispose(false);
      graph = inputs = placements = undefined;
      canExecute = false;
      answers.clear();
      for (const sample of packets.values()) lostPackets.add(sample.provenance);
      packets.clear();
    },
  };
}
