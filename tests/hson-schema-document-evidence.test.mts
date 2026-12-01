import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import ts from "typescript";
import { Hson, hsonTransform } from "../src/index.ts";
import { HsonSchema } from "../src/api/schema/hson-schema.ts";
import { compile_portable_schema_definition } from "../src/internal/hson-schema/portable-definition.ts";
import { generate_hson_schema_types } from "../src/internal/hson-schema/generate-types.ts";

await test("generated Document evidence describes certified physical content", () => {
  const directory = mkdtempSync(join(tmpdir(), "hson-document-evidence-"));
  try {
    const schemas = {
      empty: 'tag "p" content "empty"',
      sequence: 'tag "p" content <sequence []>',
      zero: 'tag "p" content <repeat <tag "x" content "empty"> count 0>',
      variable: 'defs <X <tag "x" content "empty">> tag "p" content <repeat <ref "X">>',
      variableOther: 'defs <X <tag "x" content "empty">> tag "p" content <repeat <ref "X">>',
      one: 'tag "p" content <repeat <tag "x" content "empty"> count 1>',
      two: 'tag "p" content <repeat <tag "x" content "empty"> count 2>',
      large: 'tag "p" content <repeat <tag "x" content "empty"> count 10000>',
      text: 'tag "p" content "string"',
      root: 'content <repeat <tag "x" content "empty">>',
    };
    let nestedContent = '<tag "x" content "empty">';
    for (let depth = 0; depth < 8; depth++) nestedContent = `<tag "x" content <repeat ${nestedContent}>>`;
    const runtime = new Map<string, HsonSchema>();
    for (const [name, body] of Object.entries(schemas)) {
      const source = `<schema "hson:schema" type "document" ${body}>`;
      const compiled = compile_portable_schema_definition(source);
      assert.equal(compiled.ok, true, name);
      if (!compiled.ok) throw new Error("Schema compilation failed");
      const generated = generate_hson_schema_types(name, compiled.value.semantic, compiled.value.definitions);
      writeFileSync(join(directory, `${name}.ts`), generated.declarations);
      runtime.set(name, HsonSchema.fromHson(source));
      if (name === "large") assert.ok(generated.declarations.length < 10_000);
    }
    const nested = compile_portable_schema_definition(`<schema "hson:schema" type "document" tag "p" content <repeat ${nestedContent}>>`);
    assert.equal(nested.ok, true);
    if (!nested.ok) throw new Error("Nested Schema compilation failed");
    const nestedTypes = generate_hson_schema_types("Nested", nested.value.semantic, nested.value.definitions);
    assert.ok(nestedTypes.declarations.length < 16_000, `nested declarations: ${nestedTypes.declarations.length}`);
    writeFileSync(join(directory, "nested.ts"), nestedTypes.declarations);
    const recursive = compile_portable_schema_definition('<schema "hson:schema" type "document" defs <X <tag "x" content <repeat <ref "X">>>> tag "p" content <repeat <ref "X">>>');
    assert.equal(recursive.ok, true);
    if (!recursive.ok) throw new Error("Recursive Schema compilation failed");
    const recursiveTypes = generate_hson_schema_types("Recursive", recursive.value.semantic, recursive.value.definitions);
    assert.ok(recursiveTypes.declarations.length < 5_000);
    writeFileSync(join(directory, "recursive.ts"), recursiveTypes.declarations);
    const graph = (name: string, input: string) => {
      const transform = hsonTransform.fromHson(input);
      const document = Hson.document.fromHson(transform.toHson().serialize());
      assert.equal(runtime.get(name)!.certify(document), document);
      return JSON.parse(JSON.stringify(transform.toNode()));
    };
    const empty = { $_tag: "_hson_elem", $_content: [{ $_tag: "p", $_content: [] }] };
    for (const name of ["empty", "sequence", "zero", "variable"]) assert.deepEqual(graph(name, "<p/>"), empty);
    for (const [name, input, count] of [["variable", "<p <x/>/>", 1], ["variable", "<p <x/> <x/>/>", 2],
      ["one", "<p <x/>/>", 1], ["two", "<p <x/> <x/>/>", 2]] as const) {
      assert.deepEqual(graph(name, input), { $_tag: "_hson_elem", $_content: [{ $_tag: "p", $_content: [
        { $_tag: "_hson_elem", $_content: Array.from({ length: count }, () => ({ $_tag: "x", $_content: [] })) },
      ] }] });
    }
    assert.deepEqual(graph("text", '<p ""/>'), { $_tag: "_hson_elem", $_content: [{ $_tag: "p", $_content: [
      { $_tag: "_hson_elem", $_content: [{ $_tag: "_hson_str", $_content: [""] }] },
    ] }] });
    for (const [name, input] of [["zero", "<p <x/>/>"], ["one", "<p/>"], ["two", "<p <x/>/>"],
      ["variable", "<p <wrong/>/>"], ["empty", '<p ""/>']] as const) {
      assert.throws(() => graph(name, input));
    }
    graph("root", "<x/>");
    graph("root", "<x/><x/>");
    const consumer = `
import type { Evidence as Nested } from "./nested.js";
import type { Evidence as Recursive } from "./recursive.js";
import type { Evidence as Empty } from "./empty.js";
import type { Evidence as Sequence } from "./sequence.js";
import type { Evidence as Zero } from "./zero.js";
import type { Evidence as Variable } from "./variable.js";
import type { Evidence as VariableOther } from "./variableOther.js";
import type { Evidence as One } from "./one.js";
import type { Evidence as Two } from "./two.js";
import type { Evidence as Large } from "./large.js";
import type { Evidence as Text } from "./text.js";
import type { Evidence as Root } from "./root.js";
declare const nested: Nested["value"], recursive: Recursive["value"];
const nestedTag: "p" = nested.$_content[0].$_tag, recursiveTag: "p" = recursive.$_content[0].$_tag;
type Children<E extends {value: {readonly $_content: readonly [unknown]}}> = E["value"]["$_content"][0] extends {readonly $_content: infer C} ? C : never;
declare const empty: Children<Empty>, sequence: Children<Sequence>, zero: Children<Zero>;
const e: readonly [] = empty, s: readonly [] = sequence, z: readonly [] = zero;
declare const variable: Children<Variable>;
if (variable.length === 0) { const absent: readonly [] = variable; }
else { const tag: "x" = variable[0].$_content[0].$_tag; const present: readonly [unknown, ...unknown[]] = variable[0].$_content;
  // @ts-expect-error The first physical child has the declared tag.
  const wrongTag: "wrong" = variable[0].$_content[0].$_tag; }
declare const variableDocument: Variable["value"];
// @ts-expect-error Separate generated Schemas retain distinct proof identities.
const otherDocument: VariableOther["value"] = variableDocument;
declare const one: Children<One>, two: Children<Two>, large: Children<Large>, text: Children<Text>;
const first: "x" = one[0].$_content[0].$_tag;
const second: "x" = two[0].$_content[1].$_tag;
// @ts-expect-error Exact one-child repeat cannot expose a second child.
const badOne: "x" = one[0].$_content[1].$_tag;
// @ts-expect-error Exact two-child repeat cannot expose a third child.
const badTwo: "x" = two[0].$_content[2].$_tag;
const largeItem: "x" | undefined = large[0].$_content[0]?.$_tag;
const textTag: "_hson_str" = text[0].$_content[0].$_tag;
// @ts-expect-error Text has a physical child and is not empty.
const noText: readonly [] = text;
declare const root: Root["value"]["$_content"];
const rootItem: "x" | undefined = root[0]?.$_tag;
`;
    const consumerFile = join(directory, "consumer.ts");
    writeFileSync(consumerFile, consumer);
    const program = ts.createProgram([consumerFile], { strict: true, noUncheckedIndexedAccess: true, noEmit: true,
      target: ts.ScriptTarget.ESNext, module: ts.ModuleKind.NodeNext, moduleResolution: ts.ModuleResolutionKind.NodeNext, types: [] });
    const diagnostics = ts.getPreEmitDiagnostics(program);
    assert.deepEqual(diagnostics.map(d => ts.flattenDiagnosticMessageText(d.messageText, "\n")), []);
  } finally { rmSync(directory, { recursive: true, force: true }); }
});
