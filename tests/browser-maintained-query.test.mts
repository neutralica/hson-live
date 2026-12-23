import assert from "node:assert/strict";
import { test } from "node:test";
import { Hson, hsonLiveMap } from "../src/index.js";
import { compileBrowserMaintained } from "../src/api/locus/closed/compile-browser-maintained.js";
import { browserMaintainedProgram, evaluateBrowserQueries } from "../src/internal/browser-maintained-program.js";
import { admit_projected_value } from "../src/core/projected-value-admission.js";
import { ordered_projected_value_equal } from "../src/core/ordered-projected-value.js";
import { ordered_projected_value_at } from "../src/core/ordered-projected-value-mutation.js";
import { qualifyBrowserExecutableGraph } from "../src/internal/browser-executable-graph.js";
import { browserMaintained } from "../src/api/continuation/closed/browser-maintained.js";
import { document_authoring } from "../src/api/livemap/livemap.document.authoring.js";
import { document_path_effect_for_graph_operation, map_document_operation_path, validate_document_path } from "../src/api/livemap/livemap.document.path.js";
import type { DocumentGraphReplaceContentOp } from "../src/api/livemap/livemap.document.lineage.js";
import { hson_data_value } from "../src/api/data/hson-data-state.js";

const queries = {
  chosen: Hson.query`<hson:query arr:xs=?{visitor «rows»} num:n=?{visitor «offset»} <pick for:row:ix=^{xs} where={^{ix} IS ^{n}}>>`,
  content: Hson.query`<hson:query ?{selection/chosen «payload»}>`,
  nested: Hson.query`<hson:query obj:entry=?{selection/chosen} ^{entry.payload}>`,
  byValue: Hson.query`<hson:query arr:xs=?{visitor «values»} num:n=?{visitor «number»} <pick for:value=^{xs} where={^{value} IS ^{n}}>>`,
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

test("an independently owned preference survives unavailable results and can be read for a later edit", () => {
  const rows = [{payload: "Amber"}, {payload: "Blue"}, {payload: "Coral"}];
  const makeRecipient = () => hsonLiveMap.create({visitor: {json: {rows, offset: 0}}});
  const {program, querySlot} = compileBrowserMaintained(composition, {local: "visitor", uses: [],
    queries: {selection: {chosen: queries.chosen,
      label: Hson.query`<hson:query ?{selection/chosen «payload» OR "Unavailable"}>`,
    }}});
  const label = (recipient: ReturnType<typeof makeRecipient>) => evaluateBrowserQueries(program, [],
    admit_projected_value(recipient.data.must("visitor").snap())).results[querySlot("selection/label")];
  const first = makeRecipient(), second = makeRecipient();
  const preference = first.data.must("visitor").at(["offset"]);
  const ordinal = () => Number(preference.snap());
  const setIfAvailable = (index: number) => {
    if (index === ordinal()) return;
    const currentRows = first.data.must("visitor").at(["rows"]).snap();
    if (Array.isArray(currentRows) && Number.isSafeInteger(index) && index >= 0 && !Object.is(index, -0)
      && index < currentRows.length) preference.set(index);
  };
  setIfAvailable(ordinal() + 1);
  assert.equal(label(first), "Blue");
  setIfAvailable(ordinal() + 1);
  assert.equal(label(first), "Coral");
  second.data.must("visitor").at(["offset"]).set(1);
  assert.equal(label(second), "Blue");
  first.data.must("visitor").at(["rows"]).replace(rows.slice(0, 1));
  assert.equal(label(first), "Unavailable");
  assert.equal(ordinal(), 2);
  const revision = first.rev;
  for (const index of [2, 1, -0, NaN, 0.5]) setIfAvailable(index);
  assert.equal(first.rev, revision);
  assert.equal(ordinal(), 2);
  first.data.must("visitor").at(["rows"]).replace(rows);
  assert.equal(label(first), "Coral");
  assert.equal(label(second), "Blue");
});

test("a closed maintained writer cannot sample its own accepted preference as an input", () => {
  const {program} = compileBrowserMaintained(composition, {local: "visitor", queries: {}, uses: [], currentLocalData: true});
  const step = {library: "visitor", key: "ordinal", name: "STEP", fallback: "0", signature: {
    parameters: [{name: "previous", type: "num" as const}], result: "num" as const, successive: false,
  }};
  const graph = {library: "visitor", libraries: [{name: "visitor", members: ["ordinal"], initial: "{}"}],
    copies: [], sites: [{...step, operands: ["0"]}]};
  assert.doesNotThrow(() => qualifyBrowserExecutableGraph(structuredClone(graph), program));
  assert.throws(() => qualifyBrowserExecutableGraph({...graph, sites: [{...step, operands: [[0, ["visitor", "ordinal"]]]}]}, program),
    /dependency cycle/i);
});

test("shared pick operands select nested members identically in rich and residual Queries", () => {
  const queries = {
    rid: Hson.query`<hson:query arr:rows=?{visitor «recipes»} str:wanted=?{visitor «RID»}
      <pick for:r=^{rows} where={^{r.keys."0"} IS ^{wanted}}>>`,
    category: Hson.query`<hson:query arr:rows=?{visitor «recipes»}
      <pick for:r=^{rows} where={"prep" IS ^{r.categories.0}}>>`,
    binding: Hson.query`<hson:query arr:rows=?{visitor «flags»} bool:true=?{visitor «selected»}
      <pick for:r=^{rows} where={^{r} IS ^{true}}>>`,
    literal: Hson.query`<hson:query arr:rows=?{visitor «flags»} bool:true=?{visitor «selected»}
      <pick for:r=^{rows} where={^{r} IS true}>>`,
    negativeZero: Hson.query`<hson:query arr:rows=?{visitor «values»} <pick for:r=^{rows} where={-0 IS ^{r}}>>`,
    empty: Hson.query`<hson:query arr:rows=?{visitor «values»} <pick for:r=^{rows} where={^{r} IS ""}>>`,
    nil: Hson.query`<hson:query arr:rows=?{visitor «values»} <pick for:r=^{rows} where={null IS ^{r}}>>`,
  };
  const recipes = [
    {name: "first", keys: {"0": "A"}, categories: ["prep"]},
    {name: "second", keys: {"0": "B"}, categories: ["prep"]},
    {name: "third", keys: {"0": "B"}, categories: ["prep"]},
  ];
  const visitor = {recipes, RID: "B", flags: [false, true], selected: false, values: [0, -0, false, "", null]};
  const {program, querySlot} = compileBrowserMaintained(composition, {local: "visitor", queries: {selection: queries}, uses: []});
  const portable = browserMaintainedProgram(JSON.parse(JSON.stringify(program)));
  const browser = evaluateBrowserQueries(portable, [], admit_projected_value(visitor));
  const rich = hsonLiveMap.create({visitor: {json: visitor}, selection: {queries}});
  const expected = {rid: recipes[1], category: recipes[0], binding: false, literal: true, negativeZero: -0, empty: "", nil: null};
  for (const [key, value] of Object.entries(expected)) {
    const answer = rich.queries.read("selection/" + key)!;
    assert.deepEqual(answer.materialize(), value);
    assert.ok(ordered_projected_value_equal(browser.results[querySlot("selection/" + key)]!, hson_data_value(answer)), key);
  }
  assert.throws(() => rich.batch(writer => {
    writer.data.must("visitor").at(["recipes", 0, "keys"]).replace(["A"]);
    writer.data.must("visitor").at(["RID"]).set("A");
  }), /predicate .* requires scalar Data/);
  assert.equal(rich.rev, 0);
  assert.equal(rich.queries.read("selection/rid", ["name"])?.scalar(), "second");
  const broken = evaluateBrowserQueries(portable, [], admit_projected_value({
    ...visitor, recipes: [{...recipes[0], keys: ["A"]}, ...recipes.slice(1)],
  }));
  assert.equal(broken.invalid[querySlot("selection/rid")], true);
});

test("inline Query OR selects the first present value in rich and linked evaluation", () => {
  const inline = {
    answer: Hson.query`<hson:query ?{visitor «first.value» OR ?{visitor «second» OR -0}}>`,
    typed: Hson.query`<hson:query bool:value=?{visitor «flag» OR false} ^{value}>`,
    exact: Hson.query`<hson:query ?{visitor «third» OR <'9' "last" '2' -0>}>`,
  };
  const linked = compileBrowserMaintained(composition, {local: "visitor", queries: {inline}, uses: []});
  const sample = (value: unknown) => evaluateBrowserQueries(linked.program, [], admit_projected_value(value));
  const slot = (name: string) => linked.querySlot("inline/" + name);
  for (const input of [
    {first: {value: null}, second: 4}, {first: {}, second: ""}, {second: false}, {flag: true}, {},
  ]) {
    const map = hsonLiveMap.create({visitor: {json: input}, inline: {queries: inline}});
    const result = sample(input);
    for (const name of Object.keys(inline)) {
      const expected = map.queries.read("inline/" + name)!;
      assert.ok(ordered_projected_value_equal(result.results[slot(name)]!, hson_data_value(expected)), name);
    }
    assert.equal(result.failed[slot("answer")], false);
  }
  const invalid = sample({first: null, second: 8});
  assert.equal(invalid.results[slot("answer")], undefined);
  assert.equal(invalid.invalid[slot("answer")], true);
  assert.throws(() => hsonLiveMap.create({visitor: {json: {first: null, second: 8}}, inline: {queries: inline}}), /required source or path/i);
  const cycle = {cycle: Hson.query`<hson:query ?{visitor «second» OR ?{inline/cycle}}>`};
  assert.throws(() => hsonLiveMap.create({visitor: {json: {second: 8}}, inline: {queries: cycle}}), /cycle/i);
  assert.throws(() => compileBrowserMaintained(composition, {local: "visitor", queries: {inline: cycle}, uses: []}), /cycle/i);
});

test("linked Document text proves the entire authored choice and agrees with its rich updates", async () => {
  const source = '<main <hson-part lib:at=parts/status :state=?{visitor «current» OR ?{visitor «previous» OR "Offline"}}/>/>';
  const { css, ...part } = document_authoring.parse('<hson:part:output id="status" str:state=%{state} "^{state}"/>');
  assert.equal(css, undefined);
  const definitions = {
    visitor: {json: {previous: "Before"}},
    parts: {parts: {status: {document: '<hson:part:output id="status" str:state=%{state} "^{state}"/>'}}},
    page: {document: source},
  } as const;
  const locus = hsonLiveMap.locus.create(definitions);
  try {
    const read = (local: unknown) => {
      const root = admit_projected_value(local);
      return (reference: {path: readonly (string | number)[]}) => ordered_projected_value_at(root, reference.path);
    };
    const { css, ...document } = document_authoring.parse(source);
    assert.equal(css, undefined);
    const composed = document_authoring.compose("page", document, () => part, read({previous: "Before"}));
    const from = '?{visitor «current» OR ?{visitor «previous» OR "Offline"}}';
    const options = {local: "visitor", queries: {}};
    assert.throws(() => compileBrowserMaintained(composed, {...options, uses: [{id: "status", from: '?{visitor «current» OR "A different fallback"}'}]}), /consequence/i);
    const {program} = compileBrowserMaintained(composed, {...options, uses: [{id: "status", from}]});
    const value = program[2][0]![2];
    const visitor = locus.data.must("visitor");
    for (const [candidate, expected, update] of [
      [{current: "", previous: "Before"}, "", () => visitor.at([]).set({current: ""})],
      [{previous: "Before"}, "Before", () => visitor.at(["current"]).delete()],
      [{}, "Offline", () => visitor.at(["previous"]).delete()],
    ] as const) {
      await update();
      assert.match(locus.doc.must("page").snap(), new RegExp(`<output id="status">${expected}</output>`));
      const sample = evaluateBrowserQueries(program, [], admit_projected_value(candidate));
      assert.equal(sample.results[value[0] - program[0].length - 1], expected);
    }
  } finally { locus.dispose(); }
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
  const graph = {library: "visitor", libraries: [{name: "visitor", members: ["title"], initial: '{"title":"initial"}'}],
    sites: [], copies: [{library: "visitor", key: "title", from: [0, []]}]};
  const binding = browserMaintained(program, {}, graph, undefined, "page", undefined);
  const title = [1, ["visitor", "title"]];
  binding.present({doc: {root}}, false, true);
  assert.equal(binding.select(title, "str")?.value, "first");
  const empty = validate_document_path([]);
  const op: DocumentGraphReplaceContentOp = {domain: "graph", op: "replace-content", target: {kind: "path", path: empty},
    index: 0, replacement: next.$_content[0]!, lineage: [{source: empty, destination: empty}]};
  const effect = document_path_effect_for_graph_operation(op);
  assert.deepEqual(map_document_operation_path(validate_document_path([0]), effect, op.lineage), [0]);
  binding.advance([{mapPath(path: readonly number[], reverse: boolean, lineage: boolean) {
    return map_document_operation_path(validate_document_path(path), effect, lineage ? op.lineage : undefined, reverse);
  }}], false);
  binding.present({doc: {root: next}}, false, true);
  assert.equal(binding.select(title, "str")?.value, undefined);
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
