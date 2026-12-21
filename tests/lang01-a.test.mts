
import assert from "node:assert/strict";
import { test } from "node:test";
import { Hson } from "../src/hson-authoring.js";
import { compile_hson_schema_declaration } from "../src/internal/hson-schema/authored/compile-source.js";
import { produce_document_diagnostics } from "../editors/vscode-hson/src/document-diagnostics.js";

const context = (base: string, patch: string) =>
  "<hson:schema:data <def:Base " + base + " def:Derived ref=^{Base} " + patch + " root ^{Derived}>>";

test("explicitly relaxed bounds, patterns and repertoires point to both authored constraints", () => {
  const cases = [
    ["<number min=0>", "<number min=-2>", "min=-2", "min=0"],
    ["<number over=0>", "<number min=0>", "min=0", "over=0"],
    ["<number under=4>", "<number max=4>", "max=4", "under=4"],
    ["<string len=3>", "<string minlen=2>", "minlen=2", "len=3"],
    ['<string prefix="AB">', '<string prefix="A">', 'prefix="A"', 'prefix="AB"'],
    ['<string suffix="AB">', '<string suffix="B">', 'suffix="B"', 'suffix="AB"'],
    ['<string contains="AB">', '<string contains="B">', 'contains="B"', 'contains="AB"'],
    ['<string alphabet="ab">', '<string alphabet="abc">', 'alphabet="abc"', 'alphabet="ab"'],
    ["<array minlen=2 <string>>", "<array minlen=1 <string>>", "minlen=1", "minlen=2"],
    ["<tuple maxlen=2 [<number>, <number>]>", "<tuple maxlen=3 [<number>, <number>]>", "maxlen=3", "maxlen=2"],
  ] as const;
  for (const [base, patch, authored, inherited] of cases) {
    const text = context(base, patch);
    const result = compile_hson_schema_declaration(text);
    assert.ok(!result.ok, text);
    const issue = result.issues[0]!;
    assert.ok(issue.range);
    assert.match(issue.message, /relaxes|excluded by the inherited/);
    assert.equal(text.slice(issue.range.start, issue.range.end), authored);
    const related = issue.related?.[0];
    assert.ok(related);
    assert.equal(text.slice(related.start, related.end), inherited);
  }
});

test("inherited constraint provenance follows the original contributor and later narrowing", () => {
  const text = '<hson:schema:data <def:One <\'x\' <number min=0 max=5>> def:Two <\'y\' <string>> '
    + "def:Joined <join [^{One}, ^{Two}]> def:Narrower ref=^{Joined} <'x' <number min=2>> "
    + "def:Result ref=^{Narrower} <'x' <number min=1>> root ^{Result}>>";
  const checked = compile_hson_schema_declaration(text);
  assert.ok(!checked.ok);
  const { range, related } = checked.issues[0]!;
  assert.equal(text.slice(range!.start, range!.end), "min=1");
  assert.equal(text.slice(related![0]!.start, related![0]!.end), "min=2");
  const fixed = text.replace("min=1", "min=2");
  const source = Object.freeze(Object.assign([fixed], { raw: Object.freeze([fixed]) }));
  const schema = Hson.schema(source);
  assert.doesNotThrow(() => schema.certify({ x: 2, y: "x" }));
  assert.throws(() => schema.certify({ x: 6, y: "x" }));
});

test("mixed and tagged diagnostics map inherited ranges to physical source", () => {
  const body = context("<number min=2>", "<number min=1>");
  const tick = String.fromCharCode(96);
  const prefix = 'import { Hson } from "hson-live";\nconst S = Hson.schema';
  for (const [input, text] of [
    [{ fileName: "sample.hson", languageId: "hson", mixedScratchpad: true as const }, "// 🧭\r\n" + body],
    [{ fileName: "sample.ts", languageId: "typescript" }, prefix + tick + body + tick],
  ] as const) {
    const issue = produce_document_diagnostics({ ...input, text }).find(value => /relaxes/.test(value.message));
    assert.ok(issue);
    assert.equal(text.slice(issue.range.start, issue.range.end), "min=1");
    const related = issue.related[0]!;
    assert.equal(text.slice(related.range.start, related.range.end), "min=2");
  }
});

test("joined controls and explicit refinements have the same portable definition as manual expansion", () => {
  const common = String.raw`
    def:Identifiable <'id' <string> 'name' <string>>
    def:Adjustable <'kind' <oneof ["slider", "knob"]> 'value' <number> 'enabled' <boolean>>
  `;
  const wrapControls = (body: string) =>
    "<hson:schema:data <" + common + body + "root <array <oneof [^{Knob}, ^{Slider}]>>>>";
  const authored = wrapControls(String.raw`
    def:Control <join [^{Identifiable}, ^{Adjustable}]>
    def:Knob ref=^{Control} <'kind' "knob" 'name' <oneof ["LFO", "filter"]> 'value' <number min=0 max=100>>
    def:Slider ref=^{Control} <'kind' "slider" 'name' <oneof ["bass", "mid", "treble"]> 'value' <number min=-20 max=20>>
  `);
  const manual = wrapControls(String.raw`
    def:Control <'id' <string> 'name' <string> 'kind' <oneof ["slider", "knob"]> 'value' <number> 'enabled' <boolean>>
    def:Knob <'id' <string> 'name' <oneof ["LFO", "filter"]> 'kind' "knob" 'value' <number min=0 max=100> 'enabled' <boolean>>
    def:Slider <'id' <string> 'name' <oneof ["bass", "mid", "treble"]> 'kind' "slider" 'value' <number min=-20 max=20> 'enabled' <boolean>>
  `);
  const handle = (body: string) => Hson.schema(Object.freeze(Object.assign([body], { raw: Object.freeze([body]) })));
  const composed = handle(authored);
  assert.equal(composed.toHson(), handle(manual).toHson());
  const knob = { id: "k1", name: "LFO", kind: "knob", value: 60, enabled: true };
  const slider = { id: "s1", name: "bass", kind: "slider", value: -20, enabled: true };
  for (const schema of [composed, Hson.schema.fromHson(composed.toHson())]) {
    assert.doesNotThrow(() => schema.certify([knob, slider]));
    assert.throws(() => schema.certify([{ ...knob, value: 101 }]));
    assert.throws(() => schema.certify([{ ...slider, extra: null }]));
    assert.throws(() => schema.certify([{ ...knob, kind: "slider" }]));
  }
});

test("join diagnoses diamonds and eager cycles without expanding ordinary recursive references", () => {
  for (const [body, diagnostic] of [
    ["def:X <'key' <string>> def:Left <join [^{X}, <'l' <string>>]> def:Right <join [^{X}, <'r' <string>>]> root <join [^{Left}, ^{Right}]>", /Duplicate joined/],
    ["def:X <join [^{Y}, <'x' <string>>]> def:Y ^{X} root ^{X}", /expansion cycle/],
    ["root <join [<any <string>>, <any <string>>]>", /wildcards/],
  ] as const) {
    const result = compile_hson_schema_declaration("<hson:schema:data <" + body + ">>");
    assert.ok(!result.ok);
    assert.match(result.issues[0]!.message, diagnostic);
    assert.equal(result.issues[0]?.related?.length, 1);
  }
  const result = compile_hson_schema_declaration("<hson:schema:data <def:Node <'children' <array ^{Node}>> def:Labelled <join [^{Node}, <'label' <string>>]> root ^{Labelled}>>");
  assert.ok(result.ok);
  assert.equal(result.value.recursiveSccCount, 1);
});

test("expansion preflights nested materialization while ordinary references retain sharing", () => {
  const prefixes = ["def:L0 <'leaf' <string>>"];
  const references = [...prefixes];
  for (let i = 1; i <= 16; i++) {
    const prior = "^{L" + (i - 1) + "}";
    prefixes.push("def:L" + i + " <'l' <join [" + prior + ", <'x' <number>>]> 'r' <join [" + prior + ", <'y' <number>>]>>");
    references.push("def:L" + i + " <'l' " + prior + " 'r' " + prior + ">");
  }
  const input = (definitions: string[]) => "<hson:schema:data <" + definitions.join(" ") + " root ^{L16}>>";
  const expanded = compile_hson_schema_declaration(input(prefixes));
  assert.ok(!expanded.ok);
  assert.match(expanded.issues[0]!.message, /materialized output budget/);
  const shared = compile_hson_schema_declaration(input(references));
  assert.ok(shared.ok);
  assert.ok(shared.value.graph.nodes.length < 100);
});
