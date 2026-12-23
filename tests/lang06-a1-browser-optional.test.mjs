import assert from "node:assert/strict";
import test from "node:test";
import { browserQueryResults } from "../src/api/continuation/closed/browser-query-results.js";

test("browser projection permits an absent base but requires a child of a present base", () => {
  const plan = {inputs: [{kind: "data", name: "source", path: [], libraries: []}], sites: [], events: [], outputs: []};
  const reader = browserQueryResults(plan, {}, {}, undefined);
  const operand = {at: ["input", 0], path: ["value"], strict: "optional-base"};
  reader.display([null], [], false, []);
  assert.equal(reader.select(operand).value, undefined);
  reader.display(["{}"], [], false, []);
  assert.throws(() => reader.select(operand), /Missing required maintained projection/);
  reader.display(['{"value":"ready"}'], [], false, []);
  assert.equal(reader.select(operand).value, "ready");
});
