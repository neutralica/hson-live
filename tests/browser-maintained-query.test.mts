import assert from "node:assert/strict";
import { test } from "node:test";
import { Hson, hsonLiveMap } from "../src/index.js";
import { compileBrowserMaintained } from "../src/api/locus/closed/compile-browser-maintained.js";
import { browserMaintainedProgram, evaluateBrowserQueries } from "../src/internal/browser-maintained-program.js";
import { admit_projected_value } from "../src/core/projected-value-admission.js";
import { ordered_projected_value_equal } from "../src/core/ordered-projected-value.js";
import { browserMaintained } from "../src/api/continuation/closed/browser-maintained.js";
import { document_authoring } from "../src/api/livemap/livemap.document.authoring.js";
import { document_path_effect_for_graph_operation, map_document_operation_path, validate_document_path } from "../src/api/livemap/livemap.document.path.js";
import type { DocumentGraphReplaceContentOp } from "../src/api/livemap/livemap.document.lineage.js";
import { hson_data_value } from "../src/api/data/hson-data-state.js";

const queries = {
  chosen: Hson.query`<hson:query arr:xs=?{visitor «rows»} num:n=?{visitor «offset»} <pick for:row:ix=^{xs} where={ix IS n}>>`,
  content: Hson.query`<hson:query ?{selection/chosen «payload»}>`,
  nested: Hson.query`<hson:query obj:entry=?{selection/chosen} ^{entry.payload}>`,
  byValue: Hson.query`<hson:query arr:xs=?{visitor «values»} num:n=?{visitor «number»} <pick for:value=^{xs} where={value IS n}>>`,
  choice: Hson.query`<hson:query ?{visitor «exact.1»}>`,
};
const composition = {root: {$_tag: "$_ROOT", $_content: []}, textRecipes: []};

test("compiled Queries agree with rich HSON for structured values, typed paths and signed zero", () => {
  const {program, querySlot} = compileBrowserMaintained(composition, {local: "visitor", queries: {selection: queries}, uses: []});
  for (const payload of [-0, null, "", [], {}, false, {keys: [1, -0, null, "", false]}]) {
    const local = {rows: [{payload: "first"}, {payload}], offset: 1, values: [0, -0], number: -0, exact: ["a", "b"]};
    const rich = hsonLiveMap.create({visitor: {json: local}, selection: {queries}});
    const browser = evaluateBrowserQueries(program, [], admit_projected_value(local));
    for (const name of Object.keys(queries)) {
      const richValue = rich.queries.read("selection/" + name);
      assert.ok(richValue !== undefined);
      const result = browser.results[querySlot("selection/" + name)];
      assert.ok(result !== undefined && ordered_projected_value_equal(result, hson_data_value(richValue)), name);
    }
  }
});

test("missing and invalid operands do not yield an enclosing Query or revive a previous snapshot", () => {
  const own = {
    whole: Hson.query`<hson:query ?{visitor}>`,
    nested: Hson.query`<hson:query num:n=?{selection/whole «item.number»} ^{n}>`,
    child: Hson.query`<hson:query ?{selection/nested}>`,
  };
  const compiled = compileBrowserMaintained(composition, {local: "visitor", queries: {selection: own}, uses: []});
  const sample = (value: unknown) => evaluateBrowserQueries(compiled.program, [], value === undefined ? undefined : admit_projected_value(value));
  const index = compiled.querySlot("selection/child");
  const first = sample({item: {number: 0}});
  assert.equal(first.results[index], 0);
  assert.equal(sample(undefined).results[index], undefined);
  assert.equal(sample({item: null}).results[index], undefined);
  assert.equal(sample({item: {number: false}}).results[index], undefined);
  assert.equal(sample({item: {number: 0}}).results[index], 0);
  assert.equal(first.results[index], 0);
  assert.throws(() => hsonLiveMap.create({visitor: {json: {item: null}}, selection: {queries: own}}), /required source or path/i);
});

test("residual plans reject forward slots, negative-zero coordinates and unqualified native text sinks", () => {
  assert.throws(() => browserMaintainedProgram([[], [[[], ["value", [1, []]], null]], [], [], false, []]), /maintained program/);
  assert.throws(() => browserMaintainedProgram([[], [[[], ["value", [0, [-0]]], null]], [], [], false, []]), /maintained program/);
  const query = [[], ["value", [0, []]], null];
  for (const [tag, optional] of [["style", false], ["span", true]]) {
    assert.throws(() => browserMaintainedProgram([[], [query], [[[[0], tag, "bad"], null, [1, []], optional, null]], [], false, []]), /maintained program/);
  }
});

test("a covered replacement cannot transfer a receiving binding through native element lineage", () => {
  const root = document_authoring.parse('<output id="source" "first"/>').root;
  const next = document_authoring.parse('<output id="source" "replacement"/>').root;
  const {program} = compileBrowserMaintained({root, textRecipes: []}, {
    local: "visitor", projectedText: {remote: "source"}, queries: {part: {title: "<hson:query ?{remote}>"}}, uses: [],
  });
  const binding = browserMaintained(program, {});
  binding.present({doc: {root}}, false);
  assert.equal(binding.query(0)?.scalar(), "first");
  const empty = validate_document_path([]);
  const op: DocumentGraphReplaceContentOp = {domain: "graph", op: "replace-content", target: {kind: "path", path: empty},
    index: 0, replacement: next.$_content[0]!, lineage: [{source: empty, destination: empty}]};
  const effect = document_path_effect_for_graph_operation(op);
  assert.deepEqual(map_document_operation_path(validate_document_path([0]), effect, op.lineage), [0]);
  binding.advance([{mapPath(path: readonly number[], reverse: boolean, lineage: boolean) {
    return map_document_operation_path(validate_document_path(path), effect, lineage ? op.lineage : undefined, reverse);
  }}], false);
  binding.present({doc: {root: next}}, false);
  assert.equal(binding.query(0), undefined);
});

test("authored maintained Data copies agree with LiveMap and close unavailable ancestor reads", () => {
  const authored = '<before "independent" payload ?{selection/payload} present null>';
  const formulas = {
    payload: Hson.query`<hson:query ?{visitor «choice.payload»}>`,
    whole: Hson.query`<hson:query ?{copy}>`,
    field: Hson.query`<hson:query ?{copy «payload»}>`,
    sibling: Hson.query`<hson:query ?{copy «before»}>`,
  };
  const options = {local: "visitor", dataCopies: {copy: authored}, queries: {selection: formulas}, uses: []};
  const {program, querySlot} = compileBrowserMaintained(composition, options);
  const whole = querySlot("selection/whole"), field = querySlot("selection/field"), sibling = querySlot("selection/sibling");
  for (const value of [null, -0, "", [false, null], {first: 2, second: 1}]) {
    const visitor = {choice: {payload: value}};
    const rich = hsonLiveMap.create({visitor: {json: visitor}, copy: {hson: authored}, selection: {queries: formulas}});
    const sample = evaluateBrowserQueries(program, [], admit_projected_value(visitor));
    const expected = rich.queries.read("selection/whole");
    assert.ok(expected !== undefined && sample.results[whole] !== undefined);
    assert.ok(ordered_projected_value_equal(sample.results[whole], hson_data_value(expected)));
  }
  const missing = evaluateBrowserQueries(program, [], admit_projected_value({choice: {}}));
  assert.equal(missing.results[whole], undefined);
  assert.equal(missing.results[field], undefined);
  assert.equal(missing.results[sibling], "independent");
  assert.equal(missing.invalid[field], false);
  const malformed = evaluateBrowserQueries(program, [], admit_projected_value({choice: null}));
  assert.equal(malformed.invalid[field], true);
  assert.equal(malformed.results[sibling], "independent");
  assert.throws(() => compileBrowserMaintained(composition, {...options, dataCopies: {copy: '<payload ?{copy «payload»}>'}}), /cycle/i);
});

test("a malformed fallback is distinguishable from an absent fallback", () => {
  const {program} = compileBrowserMaintained(composition, {
    local: "visitor", queries: {sample: {value: "<hson:query ?{visitor «primary»}>"}}, uses: [],
    fallbacks: {"sample/value": "?{visitor «fallback.member»}"},
  });
  const evaluate = (value: unknown) => evaluateBrowserQueries(program, [], admit_projected_value(value));
  assert.deepEqual(evaluate({fallback: null}).invalid, [true]);
  assert.deepEqual(evaluate({fallback: {}}).invalid, [false]);
  assert.deepEqual(evaluate({fallback: {member: null}}).results, [null]);
});
