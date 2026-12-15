import { declarative_data_qualifier, is_declarative_data_value } from "./declarative-data-qualifier.js";
import { query_index, query_path_value, query_pick } from "./query-evaluation.js";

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
const overlaps = (left, right) => left.slice(0, Math.min(left.length, right.length)).every((part, index) => part === right[index]);

export function browserMaintainedProgram(program) {
  const check = condition => { if (!condition) throw new TypeError("Invalid browser-local maintained program."); };
  check(tuple(program, 6));
  const [inputs, queries, uses, writes, current, proofs] = program;
  check(typeof current === "boolean");
  check(list(inputs, 32) && inputs.every(input => tuple(input, 2) && role(input[0]) && typeof input[1] === "boolean") && list(queries, 256) && queries.length > 0
    && list(uses, 64) && list(writes, 64) && distinct(writes));
  const sources = inputs.length + 1; // Local Data follows the projected operands.
  for (const [index, definition] of queries.entries()) {
    check(tuple(definition, 3));
    const [locals, result, fallback] = definition;
    const base = sources + index;
    check(list(locals, 128) && locals.every((row, at) => tuple(row, 2) && declarative_data_qualifier(row[0]) !== undefined
      && ref(row[1], base + at)));
    check(fallback === null || ref(fallback, base));
    check(tuple(result, 2) && result[0] === "value" && ref(result[1], base + locals.length)
      || tuple(result, 4) && result[0] === "pick" && ref(result[1], base + locals.length)
      && [result[2], result[3]].every(slot => slot === -1 || slot === -2 || integer(slot, locals.length))
      || tuple(result, 3) && result[0] === "index" && ref(result[1], base + locals.length)
      && ref(result[2], base + locals.length));
  }
  check(writes.every(slot => integer(slot, queries.length)));
  for (const [index, use] of uses.entries()) {
    check(tuple(use, 5) && role(use[0]) && (use[1] === null ? leafText(use[0][1]) && use[3] === false : attr(use[1]))
      && ref(use[2], sources + queries.length) && use[2][0] >= sources && typeof use[3] === "boolean" && (use[4] === null || ["str", "num", "bool"].includes(use[4])));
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
  };
  freeze(program);
  return program;
}

export function evaluateBrowserQueries(program, inputs, local) {
  const [, queries] = program;
  const results = [], failed = [];
  const values = [...inputs, local];
  let work = 0;
  const charge = amount => {
    work += amount;
    if (work > 4_000_000) throw new RangeError("Browser-local Query candidate material limit exceeded.");
  };
  for (const [locals, result, fallback] of queries) {
    const bindings = [];
    const read = ([slot, path]) => query_path_value(slot < values.length ? values[slot] : bindings[slot - values.length], path, charge);
    let value;
    for (const [type, reference] of locals) {
      const input = read(reference);
      if (input === undefined || !is_declarative_data_value(type, input)) break;
      bindings.push(input);
    }
    if (bindings.length === locals.length) {
      const [op, first, second, third] = result;
      const input = read(first);
      if (op === "value") value = input;
      else if (op === "index") {
        const index = read(second);
        if (query_index(index) && Array.isArray(input)) value = input[index];
      } else if (Array.isArray(input)) {
        const term = slot => (item, index) => slot === -1 ? item : slot === -2 ? index : bindings[slot];
        const invalid = {};
        try { value = query_pick(input, term(second), term(third), charge, () => { throw invalid; }); }
        catch (cause) { if (cause !== invalid) throw cause; }
      }
    }
    failed.push(value === undefined);
    if (value === undefined && fallback !== null) value = read(fallback);
    results.push(value);
    values.push(value);
  }
  return {results, failed, read: reference => query_path_value(values[reference[0]], reference[1], charge)};
}
