import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";
import { resolve } from "node:path";

const repo = resolve(process.argv[2]);
const load = path => import(pathToFileURL(resolve(repo, "dist", path)).href);
const { ordered_projected_array, ordered_projected_object } = await load("core/ordered-projected-value.js");
const { strict_maintained_path } = await load("internal/event-packet-path.js");
const { browserMaintainedProgram, evaluateBrowserQueries, invalidBrowserQueryValue } = await load("internal/browser-maintained-program.js");

const object = entries => ordered_projected_object(entries);
const row = object([["measure", ordered_projected_array([-0, null])], ["literalNull", null], ["other", 0]]);
const selections = [
  [], ["measure", 0], ["measure", 1], ["measure", 2, "ignored"],
  ["missing", "ignored"], ["literalNull", "invalid"], ["measure", "invalid"], [0],
];
const observations = [];
const record = value => value === invalidBrowserQueryValue ? "invalid" : Object.is(value, -0) ? "-0" : value;
for (const path of selections) {
  const charges = [];
  let strict;
  try { strict = record(strict_maintained_path(row, path, work => charges.push(work))); }
  catch (cause) { strict = String(cause); }
  const program = browserMaintainedProgram([[[[[], "div", "input"], false]], [[[], ["value", [0, path]], [1, []]]], [], [], false, []]);
  const fromArray = evaluateBrowserQueries(program, [row], "fallback");
  observations.push({path, charges, strict, result: record(fromArray.results[0]),
    failed: fromArray.failed[0], invalid: fromArray.invalid[0]});
}
assert.deepEqual(observations.map(value => value.charges), [
  [], [25, 1], [25, 1], [25, 1], [25], [37], [25], [],
]);
assert.deepEqual(observations.map(value => [value.failed, value.invalid]), [
  [false, false], [false, false], [false, false], [true, false], [true, false], [true, true], [true, true], [true, true],
]);

const largeKey = "k".repeat(2000);
const large = object([[largeKey, 2], ...Array.from({length: 1999}, (_, index) => [String(index), index])]);
const chargeCheck = browserMaintainedProgram([[[[[], "div", "input"], false]], [
  [[], ["value", [0, [largeKey]]], null],
], [], [], false, []]);
assert.throws(() => evaluateBrowserQueries(chargeCheck, [large], undefined), /candidate material limit exceeded/);
const singleMeasured = [];
assert.equal(strict_maintained_path(large, [largeKey], charge => singleMeasured.push(charge)), 2);
assert.deepEqual(singleMeasured, [4_002_001]);
console.log(JSON.stringify({observations, singleMeasured}));
