import { part_scalar_text } from "./part-scalar.js";
import { declarative_data_qualifier, is_declarative_data_value } from "./declarative-data-qualifier.js";
import { ordered_projected_object } from "../core/ordered-projected-value.js";
import { parse_ordered_json_text } from "../core/exact-data-codec.js";
import { checked_projected_value_at } from "../core/ordered-projected-value-mutation.js";
import { is_projected_scalar } from "../core/exact-scalar.js";
import { query_index, query_pick } from "./query-evaluation.js";

// All references use resolved slots. There is no source language in this asset.
const integer = (value, count) => Number.isSafeInteger(value) && value >= 0 && value < count && !Object.is(value, -0);
const tuple = (value, length) => Array.isArray(value) && value.length === length;
const list = (value, count) => Array.isArray(value) && value.length <= count;
const path = value => list(value, 64) && value.every(part => typeof part === "string" && part.length <= 2048 || integer(part, Infinity));
const role = value => tuple(value, 3) && list(value[0], 64) && value[0].every(part => integer(part, Infinity))
  && typeof value[1] === "string" && typeof value[2] === "string" && /^[a-zA-Z][a-zA-Z0-9-]{0,63}$/u.test(value[1]) && /^[A-Za-z_$][A-Za-z0-9_$-]{0,127}$/u.test(value[2]);
const attr = value => typeof value === "string" && (["title", "aria-label", "data-value", "width", "height", "x", "y", "cx", "cy", "r", "fill", "stroke"].includes(value)
  || /^style:--[A-Za-z][A-Za-z0-9-]{0,62}$/u.test(value));
const leafText = tag => /^(?:h[1-6]|div|p|output|span|strong|em|small|aside|li)$/u.test(tag);
const distinct = values => new Set(values).size === values.length;
const ref = (value, sources) => tuple(value, 2) && integer(value[0], sources) && path(value[1]);
const predicateSlot = (slot, count) => slot === -1 || slot === -2 || integer(slot, count);
const predicateLiteral = term => typeof term === "string" && term.length <= 262144 && is_projected_scalar(parse_ordered_json_text(term));
const overlaps = (left, right) => left.slice(0, Math.min(left.length, right.length)).every((part, index) => part === right[index]);

export function browserMaintainedProgram(program) {
  const check = condition => { if (!condition) throw new TypeError("Invalid browser-local maintained program."); };
  check(tuple(program, 6));
  const [inputs, queries, uses, writes, current, proofs] = program;
  check(typeof current === "boolean");
  check(list(inputs, 32) && inputs.every(input => tuple(input, 2) && role(input[0]) && typeof input[1] === "boolean") && list(queries, 256)
    && list(uses, 64) && list(writes, 64) && distinct(writes));
  const sources = inputs.length + 1; // Local Data follows the projected operands.
  const initializer = (value, before) => ref(value, before)
    || value !== null && typeof value === "object" && Object.keys(value).length === 1
      && list(value.interpolate, 128) && value.interpolate.length > 0
      && value.interpolate.every(fragment => typeof fragment === "string" ? fragment.length <= 65536 : ref(fragment, before));
  for (const [index, definition] of queries.entries()) {
    check(tuple(definition, 3));
    const [locals, result, fallback] = definition;
    const base = sources + index;
    check(list(locals, 128) && locals.every((row, at) => tuple(row, 2) && declarative_data_qualifier(row[0]) !== undefined
      && initializer(row[1], base + at)));
    check(fallback === null || ref(fallback, base));
    check(tuple(result, 2) && result[0] === "value" && ref(result[1], base + locals.length)
      || tuple(result, 4) && result[0] === "pick" && ref(result[1], base + locals.length)
      && [result[2], result[3]].every(term => predicateSlot(term, locals.length)
        || tuple(term, 2) && predicateSlot(term[0], locals.length) && path(term[1]) && term[1].length > 0
        || predicateLiteral(term))
      || tuple(result, 3) && result[0] === "index" && ref(result[1], base + locals.length)
      && ref(result[2], base + locals.length)
      || tuple(result, 2) && result[0] === "choose" && locals.length === 0 && fallback === null
      && list(result[1], 17) && result[1].length >= 2 && result[1].every(reference => ref(reference, base))
      || tuple(result, 2) && result[0] === "copy" && locals.length === 0 && fallback === null
      && list(result[1], 256) && result[1].every(row => tuple(row, 2) && typeof row[0] === "string"
        && row[0].length <= 2048 && ref(row[1], base)) && distinct(result[1].map(row => row[0]))
      || tuple(result, 2) && result[0] === "literal" && locals.length === 0 && fallback === null
      && typeof result[1] === "string" && result[1].length <= 262144);
    if (result[0] === "literal") parse_ordered_json_text(result[1]);
  }
  check(writes.every(slot => integer(slot, queries.length)));
  for (const [index, use] of uses.entries()) {
    const omission = tuple(use, 6) && use[1] === null && use[3] === true && use[5] === "omit";
    check((tuple(use, 5) || omission) && role(use[0]) && (use[1] === null
      ? leafText(use[0][1]) && (use[3] === false || omission) : attr(use[1]))
      && ref(use[2], sources + queries.length) && use[2][0] >= sources && typeof use[3] === "boolean" && (use[4] === null || ["str", "num", "bool"].includes(use[4])));
    if (omission) check(use[0][0].length > 2 && !inputs.some(([site]) => overlaps(site[0], use[0][0]))
      && !uses.some(other => other !== use && overlaps(other[0][0], use[0][0])));
    check(!uses.slice(0, index).some(previous => JSON.stringify(previous[0][0]) === JSON.stringify(use[0][0])
      && (previous[1] === use[1] || previous[1]?.startsWith("style:") && use[1]?.startsWith("style:"))));
    // Attribute names can coexist at one role. Text only edits the sole STR.
    check(use[1] !== null || !uses.some(other => other !== use && other[0][0].length > use[0][0].length
      && overlaps(use[0][0], other[0][0])));
  }
  check(list(proofs, 64) && proofs.length === uses.filter(use => use[1] === null).length
    && proofs.every(proof => typeof proof === "string" && /^[a-f0-9]{64}$/u.test(proof)));
  const freeze = value => {
    if (Array.isArray(value)) { for (const child of value) freeze(child); Object.freeze(value); }
    else if (value !== null && typeof value === "object") { freeze(value.interpolate); Object.freeze(value); }
  };
  freeze(program);
  return program;
}

const invalid = Symbol();
export { invalid as invalidBrowserQueryValue };
const literals = new WeakMap();

const invalidPath = () => invalid;
function checkedPath(value, path, charge) {
  return value === invalid ? invalid : checked_projected_value_at(value, path, invalidPath, charge);
}

function valid(value) {
  return value === invalid ? undefined : value;
}

export function prepareBrowserQueries(program) {
  const [inputs, queries] = program;
  const dependent = [...inputs.map(() => false), true];
  const start = dependent.length;
  const reads = queries.map(([locals, result, fallback]) => {
    const [op, first, second] = result;
    const references = locals.flatMap(([, reference]) => Array.isArray(reference)
      ? [reference] : reference.interpolate.filter(fragment => typeof fragment !== "string"));
    if (fallback !== null) references.push(fallback);
    if (op === "copy") for (const [, reference] of first) references.push(reference);
    else if (op === "choose") references.push(...first);
    else if (op !== "literal") {
      references.push(first);
      if (op === "index") references.push(second);
    }
    return references.map(([slot]) => slot);
  });
  for (const slots of reads) dependent.push(slots.some(slot => dependent[slot]));
  const localSlots = dependent.slice(start);
  return {
    evaluate(projected, local, previous) {
      return evaluateBrowserQueries(program, projected, local, localSlots, previous);
    },
    dependsOnLocal([slot]) { return dependent[slot]; },
  };
}

export function evaluateBrowserQueries(program, inputs, local, localSlots, previous) {
  const [, queries] = program;
  const results = [], failed = [], invalidResults = [];
  const values = [...inputs, local];
  let reused = 0, work = 0;
  const charge = amount => {
    work += amount;
    if (work > 4_000_000) throw new RangeError("Browser-local Query candidate material limit exceeded.");
  };
  for (const [locals, result, fallback] of queries) {
    const index = results.length;
    if (previous && !localSlots[index]) {
      const value = previous.raw(index);
      failed.push(previous.failed[index]);
      invalidResults.push(previous.invalid[index]);
      results.push(valid(value));
      values.push(value);
      reused++;
      continue;
    }
    const bindings = [];
    const read = ([slot, path]) => checkedPath(slot < values.length ? values[slot] : bindings[slot - values.length], path, charge);
    let value;
    function initialize(reference) {
      if (Array.isArray(reference)) return read(reference);
      let text = "", absent = false;
      for (const fragment of reference.interpolate) {
        const value = typeof fragment === "string" ? fragment : read(fragment);
        if (value === undefined) { absent = true; continue; }
        if (value === invalid || typeof value === "object" && value !== null) return invalid;
        const part = part_scalar_text(value);
        charge(part.length);
        text += part;
      }
      return absent ? undefined : text;
    }
    for (const [type, reference] of locals) {
      const input = initialize(reference);
      if (input === undefined) break;
      if (input === invalid || !is_declarative_data_value(type, input)) {
        value = invalid;
        break;
      }
      bindings.push(input);
    }
    if (bindings.length === locals.length) {
      const [op, first, second, third] = result;
      if (op === "literal") {
        if (!literals.has(result)) literals.set(result, parse_ordered_json_text(first));
        value = literals.get(result);
      } else if (op === "choose") {
        for (const reference of first) {
          value = read(reference);
          if (value !== undefined) break;
        }
      } else if (op === "copy") {
        const entries = [];
        for (const [name, reference] of first) {
          charge(name.length + 1);
          const member = read(reference);
          if (member === invalid || member === undefined) { value = member; break; }
          entries.push([name, member]);
        }
        if (entries.length === first.length) value = ordered_projected_object(entries);
      } else {
        const input = read(first);
        if (op === "value" || input === invalid || input === undefined) value = input;
        else if (!Array.isArray(input)) value = invalid;
        else if (op === "index") {
          const index = read(second);
          value = index === undefined ? undefined : query_index(index) ? input[index] : invalid;
        } else {
          const term = operand => {
            if (typeof operand === "string") {
              const value = parse_ordered_json_text(operand);
              return () => value;
            }
            const slot = Array.isArray(operand) ? operand[0] : operand;
            const root = (item, index) => slot === -1 ? item : slot === -2 ? index : bindings[slot];
            if (!Array.isArray(operand)) return root;
            return (item, index) => {
              const value = checkedPath(root(item, index), operand[1], charge);
              if (value === invalid) throw invalid;
              return value;
            };
          };
          try { value = query_pick(input, term(second), term(third), charge, () => { throw invalid; }); }
          catch (cause) { if (cause !== invalid) throw cause; value = invalid; }
        }
      }
    }
    const primaryInvalid = value === invalid;
    failed.push(value === undefined || primaryInvalid);
    if (failed.at(-1) && fallback !== null) value = read(fallback);
    invalidResults.push(primaryInvalid || value === invalid);
    results.push(valid(value));
    values.push(value);
  }
  const select = ([slot, path]) => checkedPath(values[slot], path, charge);
  return {results, failed, invalid: invalidResults, reused, raw: index => values[inputs.length + 1 + index],
    presentation(reference) {
      const value = select(reference);
      return {value: valid(value), invalid: value === invalid};
    },
    read: reference => valid(select(reference))};
}
