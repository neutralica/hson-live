import assert from "node:assert/strict";
import { test } from "node:test";
import { Hson } from "../src/hson-authoring.js";
import { compile_hson_schema_declaration } from "../src/internal/hson-schema/authored/compile-source.js";
import { local_hson_schema_reference_completion, local_hson_schema_symbols, rename_hson_schema_definition, schema_reference_completion } from "../editors/vscode-hson/src/hson-schema-symbols.js";
import { produce_document_diagnostics } from "../editors/vscode-hson/src/document-diagnostics.js";
import { observe_hson_schema_source } from "../src/internal/hson-schema/authored/editor-source.js";

const wrap = (body: string) => "<hson:schema:data <" + body + ">>";
const compile = (body: string) => compile_hson_schema_declaration(wrap(body));

test("ref is an expression with a named subject and one constraint body", () => {
  const schema = Hson.schema`<hson:schema:data <
    def:Base <'category' <oneof «"cocktail", "prep"»> 'size' optional <number min=0>>
    def:Drinks <join «<ref ^Base 'category' "cocktail" 'size' <number min=1>>, <'glass' <string>>»>
    root <
      'direct' <ref ^Base 'category' "cocktail">
      'array' <array <ref ^{Base} 'category' "prep">>
      'tuple' <tuple «<ref ^Base 'category' "prep">, ^Drinks»>
      'choice' <oneof «<ref ^Base 'category' "cocktail">, <ref ^Base 'category' "prep">»>
    >
  >>`;
  const cocktail = { category: "cocktail" };
  const prep = { category: "prep" };
  const accepted = {
    direct: cocktail, array: [prep], tuple: [prep, { ...cocktail, size: 1, glass: "coupe" }], choice: prep,
  };
  assert.doesNotThrow(() => schema.certify(accepted));
  assert.throws(() => schema.certify({ ...accepted, direct: prep }));
  assert.throws(() => schema.certify({ ...accepted, tuple: [prep, { ...cocktail, glass: "coupe" }] }));
  const root = Hson.schema`<hson:schema:data <root <ref ^Number <number min=2>> def:Number <number min=0>>>`;
  assert.doesNotThrow(() => root.certify(2));
  assert.throws(() => root.certify(1));
  for (const syntax of [
    "def:Base <number> def:Old ref=^Base <number> root ^Old",
    "def:Base <number> root <ref ^Base>",
    "root <ref <number> 1>",
    "def:Base <number> root <ref ^Base 1 2>",
  ]) assert.equal(compile(syntax).ok, false, syntax);
});

test("anonymous refinement retains supplied and inherited ranges", () => {
  const source = wrap("def:Base <'size' <number min=2>> root <array <ref ^Base 'size' <number min=1>>>");
  const result = compile_hson_schema_declaration(source);
  assert.ok(!result.ok);
  const issue = result.issues[0]!;
  assert.equal(source.slice(issue.range?.start, issue.range?.end), "min=1");
  assert.equal(source.slice(issue.related?.[0]?.start, issue.related?.[0]?.end), "min=2");
  const observation = observe_hson_schema_source(source, source.lastIndexOf("^Base") + 3);
  assert.equal(observation.completion?.kind, "reference");
  assert.equal(observation.lexicalSymbols?.references[0]?.targetId, observation.lexicalSymbols?.definitions[0]?.id);
  const partial = source.slice(0, source.lastIndexOf("^Base") + 3);
  assert.equal(observe_hson_schema_source(partial, partial.length).completion?.kind, "reference");
  for (const unfinished of [partial, partial.replace("^Ba", "^{Ba") + " "]) {
    const end = unfinished.trimEnd().length;
    assert.deepEqual(schema_reference_completion(unfinished, end)?.definitions.map(item => item.name), ["Base"]);
  }
});

test("distributive join preserves authored order, recursive targets and portable identity", () => {
  const distributed = Hson.schema`<hson:schema:data <
    def:Base <'children' <array ^Base>>
    def:First <oneof «<'a' "A">, <'a' "B">»>
    root <join «^Base, ^First, <oneof «<'c' "C">, <'c' "D">»>»>
  >>`;
  const manual = Hson.schema`<hson:schema:data <
    def:Base <'children' <array ^Base>>
    def:First <oneof «<'a' "A">, <'a' "B">»>
    root <oneof «
      <'children' <array ^Base> 'a' "A" 'c' "C">,
      <'children' <array ^Base> 'a' "A" 'c' "D">,
      <'children' <array ^Base> 'a' "B" 'c' "C">,
      <'children' <array ^Base> 'a' "B" 'c' "D">
    »>
  >>`;
  assert.equal(distributed.toHson(), manual.toHson());
  for (const schema of [distributed, manual, Hson.schema.fromHson(distributed.toHson())]) {
    for (const a of ["A", "B"]) for (const c of ["C", "D"]) {
      assert.doesNotThrow(() => schema.certify({ children: [{ children: [] }], a, c }));
    }
    assert.throws(() => schema.certify({ children: [], a: "A", c: "D", extra: true }));
    assert.throws(() => schema.certify({ children: [], a: "X", c: "D" }));
    assert.throws(() => schema.certify({ children: [], a: "A" }));
  }
});

test("distribution checks every branch, retains wildcard behavior and rejects excessive products", () => {
  const schema = Hson.schema`<hson:schema:data <root <join «<any <number>>, <oneof «<'kind' "a">, <'kind' "b">»>»>>>`;
  assert.doesNotThrow(() => schema.certify({ kind: "b", extra: 3 }));
  assert.throws(() => schema.certify({ kind: "b", extra: "3" }));
  for (const [source, expected] of [
    ["root <join «<'x' <number>>, <oneof «<'y' 1>, <'x' 2>»>»>", /Duplicate joined member/],
    ["root <join «<any <number>>, <oneof «<'tag' \"a\">, <'tag' \"b\" any <string>>»>»>", /Conflicting join wildcards/],
    ["root <join «<'x' <number>>, <oneof «<'tag' \"a\">, <'tag' \"a\">»>»>", /cannot be proven distinguishable/],
    ["root <join «<'x' <number>>, <oneof «<'tag' \"a\">»>»>", /at least two branches/],
    ["root <join «<'x' <number>>, <oneof «<'tag' \"a\">, <string>»>»>", /requires object/],
  ] as const) {
    const result = compile(source);
    assert.ok(!result.ok);
    assert.match(result.issues[0]!.message, expected);
  }
  const dimensions = Array.from({ length: 16 }, (_, i) => `<oneof «<'key${i}' "a">, <'key${i}' "b">»>`);
  const result = compile("root <join «" + dimensions.join(", ") + "»>");
  assert.ok(!result.ok);
  assert.match(result.issues[0]!.message, /branch product.*budget/);
});

test("a distributed diamond reports the repeated contribution use and its inherited value", () => {
  const source = wrap(`def:Branch <oneof «<'tag' "a">, <'tag' "b">»> root <join «^Branch, ^Branch»>`);
  const result = compile_hson_schema_declaration(source);
  assert.ok(!result.ok);
  const issue = result.issues[0]!;
  assert.equal(issue.range?.start, source.lastIndexOf("^Branch"));
  assert.equal(source.slice(issue.range?.start, issue.range?.end), "^Branch");
  assert.equal(source.slice(issue.related?.[0]?.start, issue.related?.[0]?.end), '"a"');
});

test("Schema interpolation imports genuine handles as hygienic, portable definitions", () => {
  const imported = Hson.schema`<hson:schema:data <
    root ^Later
    def:Node <'children' <array ^Node> 'value' <number>>
    def:Later <'node' ^Node>
  >>`;
  const composed = Hson.schema`<hson:schema:data <
    def:SchemaImport-1 <'reserved' <boolean>>
    def:Imported ${imported}
    def:Again ${imported}
    root <'first' ^Imported 'second' ^Again>
  >>`;
  const portable = composed.toHson();
  const roundTrip = Hson.schema.fromHson(portable);
  assert.equal(roundTrip.toHson(), portable);
  const good = { first: { node: { value: 0, children: [{ value: -0, children: [] }] } },
    second: { node: { value: -0, children: [] } } };
  for (const schema of [composed, roundTrip]) {
    assert.doesNotThrow(() => schema.certify(good));
    assert.throws(() => schema.certify({ ...good, first: { node: { value: "not a number", children: [] } } }));
  }
  const text = String(portable);
  assert.match(text, /SchemaImport-1/);
  assert.match(text, /SchemaImport-2/);
  const negativeZero = Hson.schema`<hson:schema:data <root -0>>`;
  const importedZero = Hson.schema`<hson:schema:data <def:Zero ${negativeZero} root ^Zero>>`;
  assert.doesNotThrow(() => importedZero.certify(-0));
  assert.throws(() => importedZero.certify(0));
});

test("separate interpolated handles keep same-named private definitions distinct", () => {
  const left = Hson.schema`<hson:schema:data <def:Shared <'left' <number>> root ^Shared>>`;
  const right = Hson.schema`<hson:schema:data <def:Shared <'right' <string>> root ^Shared>>`;
  const combined = Hson.schema`<hson:schema:data <
    def:Left ${left}
    def:Right ${right}
    root <'left' ^Left 'right' ^Right>
  >>`;
  assert.doesNotThrow(() => combined.certify({ left: { left: 3 }, right: { right: "ok" } }));
  assert.throws(() => combined.certify({ left: { right: "wrong" }, right: { right: "ok" } }));
  assert.throws(() => combined.certify({ left: { left: 3 }, right: { left: 4 } }));
});

test("Schema interpolation rejects counterfeit, proxy, string, document and misplaced values without coercion", () => {
  const genuine = Hson.schema`<hson:schema:data <root <number min=0>>>`;
  let coerced = false;
  const counterfeit = { toString() { coerced = true; return "<number>"; },
    [Symbol.toPrimitive]() { coerced = true; return "<number>"; } };
  const document = Hson.schema`<hson:schema:document any>`;
  for (const value of [counterfeit, new Proxy(genuine, {}), "root <number>", document]) {
    // @ts-expect-error Exercise runtime refusal beyond the public overload.
    assert.throws(() => Hson.schema`<hson:schema:data <def:Bad ${value} root ^Bad>>`);
  }
  assert.equal(coerced, false);
  assert.throws(() => Hson.schema`<hson:schema:data <root ${genuine}>>`);
  assert.throws(() => Hson.schema`<hson:schema:data <def:Bad ${genuine} 'extra' <number> root ^Bad>>`);
  assert.throws(() => Hson.schema`<hson:schema:data <def:Bad "${genuine}" root ^Bad>>`);
});

test("Schema interpolation composes with joins and named refinements", () => {
  const base = Hson.schema`<hson:schema:data <
    def:Record <'kind' <oneof «"a", "b"»> 'count' <number min=0>>
    root ^Record
  >>`;
  const refined = Hson.schema`<hson:schema:data <
    def:Base ${base}
    def:Narrow <ref ^Base 'kind' "a" 'count' <number min=2>>
    root <join «^Narrow, <'label' <string>>»>
  >>`;
  assert.doesNotThrow(() => refined.certify({ kind: "a", count: 2, label: "x" }));
  assert.throws(() => refined.certify({ kind: "b", count: 2, label: "x" }));
  assert.throws(() => refined.certify({ kind: "a", count: 1, label: "x" }));
});

test("equivalent independent handles have identical import identity and refinement admission", () => {
  const first = Hson.schema`<hson:schema:data <def:Node <'children' <array ^Node>> root ^Node>>`;
  const second = Hson.schema.fromHson(first.toHson());
  const compose = (other: typeof first) => Hson.schema`<hson:schema:data <
    def:A ${first} def:B ${other} def:Wrapper <'node' ^A>
    root <ref ^Wrapper 'node' ^B>
  >>`;
  assert.equal(compose(first).toHson(), compose(second).toHson());
  assert.doesNotThrow(() => compose(second).certify({ node: { children: [{ children: [] }] } }));
});

test("editor ownership follows local aliases across protected Schema substitutions", () => {
  const text = [
    'import {Hson} from "hson-live";',
    'const Base = Hson.schema`<hson:schema:data <def:Private <number> root ^Private>>`;',
    'const Outer = Hson.schema`<hson:schema:data <def:Local ${Base} root <ref ^Local 1>>>`;',
  ].join("\r\n");
  const symbols = local_hson_schema_symbols("schema.ts", text);
  const outer = symbols.declarations.find(declaration => declaration.name === "Outer");
  assert.ok(outer);
  const cursor = text.lastIndexOf("^Local") + 2;
  const renamed = rename_hson_schema_definition(symbols, cursor, "Value");
  assert.deepEqual(renamed?.edits.map(edit => text.slice(edit.start, edit.end)), ["Local", "Local"]);
  assert.deepEqual(local_hson_schema_reference_completion("schema.ts", text, cursor)?.definitions.map(item => item.name), ["Local"]);
  assert.equal(local_hson_schema_reference_completion("schema.ts", text, text.indexOf("${Base}") + 3), undefined);
});

test("editor retains exact tagged escape diagnostics around a protected import", () => {
  const text = [
    'import {Hson} from "hson-live";',
    'const Base = Hson.schema`<hson:schema:data <root <number>>>`;',
    'const Outer = Hson.schema`<hson:schema:data <def:Local ${Base} // \\xzz',
    'root ^Local>>`;',
  ].join("\r\n");
  const diagnostics = produce_document_diagnostics({ fileName: "schema.ts", languageId: "typescript", text });
  assert.equal(diagnostics.length, 1);
  assert.equal(diagnostics[0]?.code, "HSON_TAGGED_TEMPLATE_REQUIRED");
  assert.ok(diagnostics[0]!.range.start > text.indexOf("${Base}"));
});
