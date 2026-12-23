import assert from "node:assert/strict";
import test from "node:test";
import { setImmediate } from "node:timers/promises";
import { browserPartExecution } from "../src/api/continuation/closed/browser-part-execution.js";
import { ordered_projected_object } from "../src/core/ordered-projected-value.js";

test("a structured downstream input waits for the current result and ignores stale completions", async () => {
  const pending = new Map(), calls = [], reports = [];
  const coordinate = [0];
  const signature = type => ({parameters: [{name: "value", type}], result: "num", successive: false});
  const site = (name, operands, type, text = []) => ({
    name, local: name, owner: coordinate, operands, qualifier: "num", signature: signature(type), captures: 0, optional: [], text,
  });
  const baseline = ["result", 0, [], ["literal", "1"]];
  const parts = [
    site("Compute", [["item", ["value"]]], "num", [
      [[0, 0], [], {operand: ["interpolate", ["Result ", ["fallback", baseline, "9"]]]}],
    ]),
    site("Consume", [["construct", "[null]", [[[0], ["fallback", ["result", 0, []], "9"]]]]], {array: "num"}),
  ];
  const runner = browserPartExecution([], {
    Compute(value) { return new Promise(resolve => pending.set(value, resolve)); },
    Consume(value) { calls.push(value); return value[0]; },
  }, {
    ready: () => true,
    sourceLost: () => false,
    report: cause => reports.push(cause),
    publish(_lane, _result, check, installed) {
      check();
      installed();
      runner.refresh();
    },
  });
  const visit = value => {
    runner.visitor([{id: "row", item: ordered_projected_object([["value", value]]), path: [1], parts, captures: [[], []]}]);
    runner.refresh();
  };
  const show = () => runner.visitorText("row")[0].value;
  try {
    visit(1);
    assert.equal(show(), "Result 1");
    await setImmediate();
    assert.deepEqual(calls, []);
    pending.get(1)(10);
    await setImmediate();
    assert.equal(show(), "Result 10");
    assert.deepEqual(calls, [[10]]);
    visit(2);
    await setImmediate();
    assert.equal(show(), "Result 10");
    visit(3);
    await setImmediate();
    pending.get(2)(20);
    await setImmediate();
    assert.equal(show(), "Result 10");
    assert.deepEqual(calls, [[10]]);
    pending.get(3)(30);
    await setImmediate();
    assert.equal(show(), "Result 30");
    assert.deepEqual(calls, [[10], [30]]);
    visit(4);
    await setImmediate();
    pending.get(4)("invalid");
    await setImmediate();
    assert.equal(show(), "Result 1");
    assert.match(String(reports[0]), /invalid value/);
    assert.deepEqual(calls, [[10], [30]]);
  } finally {
    runner.clear();
  }
});
