import { strict_maintained_path } from "../../../internal/event-packet-path.js";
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

function readQueryOperand(operand, resolve, literal, charge, dependencies, provenance, availability) {
  charge(1);
  const get = (child, evidence = availability) => readQueryOperand(child, resolve, literal, charge, dependencies, provenance, evidence);
  if (typeof operand === "string") return literal(operand);
  if (Array.isArray(operand)) return resolve(operand[0], operand[1], dependencies, provenance, availability);
  if ("absent" in operand) {
    if (availability !== undefined) availability.pending = true;
    return;
  }
  if ("at" in operand) {
    const base = get(operand.at);
    if (operand.strict === undefined) return query_path_value(base, operand.path, charge);
    const value = strict_maintained_path(base, operand.path, charge);
    if (value === undefined && operand.strict === "required") throw new TypeError("Missing required maintained projection.");
    return value;
  }
  if ("assertion" in operand) {
    const value = get(operand.assertion);
    if (value === undefined || !is_declarative_data_value(operand.qualifier, value)) {
      throw new TypeError(`Required maintained operand does not satisfy ${operand.qualifier}.`);
    }
    return value;
  }
  if ("interpolate" in operand) {
    let text = "", missing = false;
    for (const fragment of operand.interpolate) {
      let replacement = fragment;
      if (typeof fragment !== "string") {
        const value = get(fragment.operand);
        if (value === undefined) { missing = true; continue; }
        if (!is_projected_scalar(value)) throw new TypeError("Maintained interpolation requires scalar Data.");
        replacement = part_scalar_text(value);
      }
      charge(replacement.length);
      text += replacement;
    }
    return missing ? undefined : text;
  }
  if ("or" in operand) {
    for (const branch of operand.or) {
      const chosen = new Set(), tokens = new Set();
      const value = readQueryOperand(branch, resolve, literal, charge, chosen, tokens, availability);
      if (value === undefined) continue;
      for (const site of chosen) dependencies?.add(site);
      for (const token of tokens) provenance?.add(token);
      return value;
    }
    return;
  }
  if ("requires" in operand) {
    const evidence = operand.required ? {pending: false} : availability;
    const missing = () => {
      if (operand.required && !evidence.pending) throw new TypeError("Hosted Query is missing a required source or path.");
      if (availability !== undefined && evidence?.pending) availability.pending = true;
    };
    for (const {operand: source, qualifier} of operand.requires) {
      const value = get(source, evidence);
      if (value === undefined) return missing();
      if (!is_declarative_data_value(qualifier, value)) throw new TypeError(`Hosted Query local requires ${qualifier} Data.`);
    }
    const value = get(operand.value, evidence);
    return value === undefined ? missing() : value;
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
    if (value === undefined && !operand.omit) return;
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
      if (fragment.required) throw new TypeError("Maintained Event information requires a present fixed text slot.");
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
    // Concrete layouts can carry current scalar captures as literals.
    // Parsed values have the lifetime of that layout.
    literals.clear();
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
    const value = boundedQueryRead(operand, (kind, slot, dependencies, tokens, availability) => {
      const pending = value => {
        if (availability !== undefined && value === undefined) availability.pending = true;
        return value;
      };
      if (kind === "input") return pending(inputs?.[slot]);
      if (kind === "answer") {
        const site = sites[slot];
        dependencies.add(site);
        const answer = accepted.get(site);
        if (answer !== undefined || !renderFallback) return pending(answer);
        const {fallbackSource, fallbackInput, fallback: fallbackLiteral} = plan.sites[slot];
        if (fallbackSource !== undefined) {
          const fallback = reading(fallbackSource, accepted, captured, true, occurrence).value;
          if (fallback !== undefined && !is_executable_data(site.signature.result, fallback)) {
            throw new TypeError("Executable Query fallback does not satisfy its result contract.");
          }
          return pending(fallback);
        }
        if (fallbackInput !== undefined) return pending(inputs?.[fallbackInput]);
        return pending(fallbackLiteral === undefined ? undefined : literal(fallbackLiteral));
      }
      const sample = captured.get(occurrence ?? (plan.parts === undefined ? slot : plan.events[slot].id));
      if (sample !== undefined) tokens.add(sample.provenance);
      return pending(sample?.value);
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

  function qualifyCapturedInputs(index, captured) {
    if (!canExecute) return;
    const containsCapture = operand => {
      let used = false;
      visitBrowserQuerySources(operand, ([kind, slot]) => {
        if (kind === "event" && (plan.parts === undefined ? slot : plan.events[slot].id) === index) used = true;
      });
      return used;
    };
    const checkType = (value, type) => {
      if (value !== undefined && !is_executable_data(type, value)) {
        throw new TypeError("Captured Event value does not satisfy its executable input contract.");
      }
    };
    const read = operand => reading(operand, answers, captured).value;
    for (const [position, site] of sites.entries()) {
      for (const [at, operand] of plan.sites[position].operands.entries()) {
        if (containsCapture(operand)) checkType(read(operand), site.signature.parameters[at].type);
      }
    }
    const partSites = plan.parts?.[0] ?? [];
    for (const [ordinal, site] of partSites.entries()) {
      const captures = plan.parts[1][ordinal][2];
      function project(operand) {
        switch (operand[0]) {
          case "source": return {used: containsCapture(operand[1]), read: () => read(operand[1])};
          case "literal": return {read: () => literal(operand[1])};
          case "capture": return {read: () => captures[operand[1]] === null ? undefined : literal(captures[operand[1]])};
          case "construct": {
            const slots = operand[2].map(([path, item]) => ({path, operand: project(item)}));
            const used = slots.some(({operand}) => operand.used);
            if (!used) return {};
            if (slots.some(({operand}) => operand.read === undefined)) {
              for (const {operand} of slots) if (operand.used) operand.read?.();
              return {};
            }
            return {used, read: () => construct_data({shape: literal(operand[1]), slots}, slot => slot.read())};
          }
          default: return {};
        }
      }
      for (const [at, operand] of site.operands.entries()) {
        const prepared = project(operand);
        if (prepared.used) checkType(prepared.read(), site.signature.parameters[at].type);
      }
    }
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
      qualifyCapturedInputs(index, captured);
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
      literals.clear();
      for (const sample of packets.values()) lostPackets.add(sample.provenance);
      packets.clear();
    },
  };
}
