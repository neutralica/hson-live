import assert from "node:assert/strict";
import { test } from "node:test";
import { repository_typescript_worker } from "./helpers/repository-typescript-worker.mts";
import { cssSubject, ruleFixture, structured_css_fixture } from "./helpers/structured-css-fixture.mts";
import { hsonLiveMap } from "../src/index.ts";
import { canonical_portable_document_css_op } from "../src/internal/css/portable-document-operations.ts";
import {
  decode_portable_document_stylesheet, portable_document_stylesheet_equal,
  render_portable_document_stylesheet, render_portable_document_stylesheet_carriers,
} from "../src/internal/css/portable-document-stylesheet.ts";

const sample = structured_css_fixture(ruleFixture("body", { color: "navy", "future-property": "unsupported(value)" }),
  ruleFixture(cssSubject("target", "portable"), { color: "white" }, ["@media (max-width: 600px)"]),
  { kind: "text", text: "/* boundary */" },
  { kind: "property", definition: { name: "--phase", syn: "<number>", inh: false, init: "0" } },
  { kind: "keyframes", definition: { name: "fade", steps: [{ at: "from", declarations: [["opacity", "0"]] },
    { at: "to", declarations: [["opacity", "1"]] }] } });

test("stylesheet JSON, declaration order and separate native carriers survive a real Worker", async () => {
  const record = decode_portable_document_stylesheet(JSON.parse(JSON.stringify(sample)));
  const carriers = render_portable_document_stylesheet_carriers(record);
  assert.equal(carriers.length, 3);
  assert.match(carriers[0]!, /body\{color:navy;future-property:unsupported\(value\);\}/);
  assert.match(carriers[0]!, /\[hson\\:quad="target"\]/);
  assert.equal(carriers[1], "/* boundary */");
  assert.match(carriers[2]!, /@property --phase[\s\S]*@keyframes fade/);
  assert.ok(portable_document_stylesheet_equal(record, decode_portable_document_stylesheet(JSON.parse(JSON.stringify(record)))));
  const worker = repository_typescript_worker(new URL("./fixtures/portable-document-stylesheet.worker.mts", import.meta.url), { workerData: sample });
  try {
    const result = await new Promise((resolve, reject) => {
      worker.once("message", resolve);
      worker.once("error", reject);
      worker.once("exit", code => reject(new Error("Stylesheet Worker exited " + code)));
    });
    assert.deepEqual(result, { record, css: render_portable_document_stylesheet(record) });
  } finally { await worker.terminate(); }
});

test("selector-addressed edits retain first-write order and re-add appends", () => {
  const map = hsonLiveMap.create({ page: { document: "<main/>" } });
  const css = map.doc.must("page").css, a = css.sel(".a"), b = css.sel(".b");
  a.setProp("color", "red");
  b.set.display("grid");
  a.set.backgroundColor("black");
  assert.equal(css.snapshot(), ".a{color:red;background-color:black;}\n\n.b{display:grid;}");
  const revision = map.rev;
  a.set.color("red"); assert.equal(map.rev, revision);
  a.drop(); a.set.color("red");
  assert.equal(css.snapshot(), ".b{display:grid;}\n\n.a{color:red;}");
});

test("legacy shapes, malformed data and unsafe generated slots reject before receipt", () => {
  let invoked = 0;
  const accessor = Object.defineProperty({ format: sample.format }, "entries", { enumerable: true, get() { invoked++; return []; } });
  for (const bad of [accessor, { rules: [], properties: [], keyframes: [], order: [] },
    structured_css_fixture(ruleFixture(".a", { color: "red; display: none" })),
    structured_css_fixture(ruleFixture("@font-face", { color: "red" })),
    structured_css_fixture({ kind: "keyframes", definition: { name: "broken}", steps: [{ at: "from", declarations: [["opacity", "0"]] }] } }),
    structured_css_fixture({ kind: "property", definition: { name: "--phase", syn: "*", inh: false, init: "red;" } }),
    structured_css_fixture(ruleFixture(".a", { color: "red" }, [], "duplicate"), ruleFixture(".b", { color: "blue" }, [], "duplicate")),
  ]) assert.throws(() => decode_portable_document_stylesheet(bad));
  assert.equal(invoked, 0);
  assert.doesNotThrow(() => decode_portable_document_stylesheet(structured_css_fixture(ruleFixture("p", { color: "unsupported" }, ["@media"]))));
  assert.throws(() => canonical_portable_document_css_op({ domain: "data", kind: "replace", stylesheet: sample }));
});
