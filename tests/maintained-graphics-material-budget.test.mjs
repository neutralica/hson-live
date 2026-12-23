import assert from "node:assert/strict";
import {test} from "node:test";
import {browserQueryResults} from "../src/api/continuation/closed/browser-query-results.js";

// Exercise the presentation material guard directly: hosted admission may reject
// the same large values earlier under its independent snapshot/disclosure limits.
test("maintained scalar presentation shares the material budget across destinations", () => {
  const limit = 4 * 1024 * 1024;
  const make = lengths => browserQueryResults({inputs: [], sites: [], events: [], outputs:
    lengths.map((length, i) => ({path: [i], fragments: ["x".repeat(length)]}))}, {}, {}, undefined);
  const exact = make([limit / 2, limit / 2]);
  const values = exact.text(undefined, undefined, undefined);
  assert.deepEqual(values.map(value => value.value.length), [limit / 2, limit / 2]);
  assert.throws(() => make([limit / 2, limit / 2 + 1]).text(undefined, undefined, undefined),
    /Hosted scalar presentation exceeds the Document material budget/);
});
