import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { pathToFileURL } from "node:url";

const root = pathToFileURL(process.cwd() + "/");
const source = filename => new URL(filename, root);
const { acceptPackedDocument, createDocumentMetrics } = await import(
  source("src/api/livemap/closed/semantic-document.js"),
);
const { admit_projected_value } = await import(source("src/core/projected-value-admission.ts"));
const { qualifyVisitorRegions } = await import(source("src/internal/browser-visitor-regions.ts"));
const filename = "src/api/continuation/closed/browser-visitor-regions.js";
const { browserVisitorRegions: candidate } = await import(source(filename));
const baselineText = execFileSync("git", ["show", "d180c716e1017547a1969baff867ed67aa536248:" + filename], {
  encoding: "utf8",
}).replace(/from "(\.+\/[^"]+)"/g, (_, relative) => "from " + JSON.stringify(new URL(relative, source(filename)).href));
const { browserVisitorRegions: baseline } = await import(
  "data:text/javascript;base64," + Buffer.from(baselineText).toString("base64"),
);

const branch = scalars => ({
  name: "row",
  term: ["p", 0],
  scopes: [{ root: [0], parent: null, bindings: [] }],
  styles: [],
  events: [],
  scalars,
});
const region = (id, index, scalars) => ({
  holder: [[0, 0, 1, 0, index], "section", id],
  query: [index],
  key: ["id"],
  branches: [branch(scalars)],
});
const regions = [
  region("first", 0, [{
    target: [0], attribute: "--sample", scalar: true, fragments: [{ choose: [["item", ["value"]]] }],
  }]),
  region("second", 1, []),
];
qualifyVisitorRegions(regions, () => {}, () => {}, () => {}, () => {});

const doc = acceptPackedDocument({
  term: [0, ["html", 0, ["head", 0, ["title", 0, "Test"]],
    ["body", 0, ["section", ["id", "first"]], ["section", ["id", "second"]]]]],
  subjects: [],
}, undefined);
const state = { doc, generation: 1, events: { records: [] } };
const admitted = [
  admit_projected_value([{ id: "a", value: "1" }]),
  admit_projected_value([{ id: "b" }]),
];
const rejected = [
  admit_projected_value([{ id: "a", value: "(" }]),
  admit_projected_value([{ id: "b" }, { id: "b" }]),
];
const diagnose = /CSS value must remain inside one declaration\./;
for (const [name, bind] of [["baseline", baseline], ["candidate", candidate]]) {
  const visitor = bind(regions, "page", createDocumentMetrics(), () => []);
  const sample = (values, previous, reuse) => visitor.compose(
    state, doc, undefined, previous, false, false, undefined, ([index]) => ({ value: values[index] }), [], reuse,
  );
  const first = sample(admitted);
  assert.throws(() => sample(rejected), diagnose, name + " cold diagnostic");
  assert.throws(() => sample(rejected, first, () => assert.fail("an invalid layout cannot qualify for stage reuse")),
    diagnose, name + " warm diagnostic");
  const again = sample(admitted, first, previous => previous);
  if (name === "candidate") assert.equal(again.composed, first.composed);
  console.log(name + " preserved CSS-first failure and accepted the original layout again");
}
