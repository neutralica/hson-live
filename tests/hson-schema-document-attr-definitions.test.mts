import assert from "node:assert/strict";
import { test } from "node:test";
import { HsonSchema } from "../src/api/schema/hson-schema.ts";
import { compile_portable_schema_definition as compile } from "../src/internal/hson-schema/portable-definition.ts";

const schema = (defs: string, root: string) => `<schema "hson:schema" type "${root.startsWith('root ') ? 'data' : 'document'}" defs <${defs}> ${root}>`;
const element = (name: string, ref: string) => `${name} <tag "p" attrs <props <a <ref "${ref}">>>>`;
const issueSpans = (source: string) => {
  const result = compile(source);
  assert.equal(result.ok, false);
  if (result.ok) throw new Error("Expected invalid schema");
  return result.issues.map(issue => [issue.code, issue.range && source.slice(issue.range.start, issue.range.end)]);
};

await test("reachable and detached Document attributes use the same string capability", () => {
  for (const root of ['content <sequence [<ref "E">]>', 'tag "main"', 'root "string"']) {
    for (const defs of [`N "number" ${element("E", "N")}`, `${element("E", "N")} N "number"`]) {
      const source = schema(defs, root);
      assert.deepEqual(issueSpans(source), [["INVALID_REFERENCE", '<ref "N">']]);
      assert.throws(() => HsonSchema.fromHson(source));
    }
    for (const value of ['"string"', '<exact "ready">']) {
      for (const defs of [`S ${value} ${element("E", "S")}`, `${element("E", "S")} S ${value}`]) {
        const source = schema(defs, root);
        const result = compile(source); assert.ok(result.ok, source);
        assert.doesNotThrow(() => HsonSchema.fromHson(source));
      }
    }
  }
});
await test("shared and cyclic Document references report each invalid rule once in traversal order", () => {
  const defs = `N "number" ${element("A", "N")} B <tag "b" content <sequence [<ref "A">, <ref "A">]>> C <tag "c" attrs <props <v <ref "N">>> content <repeat <ref "C">>>`;
  const source = schema(defs, 'content <sequence [<ref "C">, <ref "B">, <ref "C">]>');
  const result = compile(source); assert.equal(result.ok, false);
  if (result.ok) throw new Error("Expected invalid schema");
  assert.deepEqual(result.issues.map(issue => issue.code), ["INVALID_REFERENCE", "INVALID_REFERENCE"]);
  const offsets = result.issues.map(issue => issue.range?.start);
  assert.deepEqual(offsets, [source.lastIndexOf('<ref "N">'), source.indexOf('<ref "N">')]);
  for (const issue of result.issues) assert.equal(source.slice(issue.range!.start, issue.range!.end), '<ref "N">');
});
await test("invalid references and aliases retain their existing located errors", () => {
  const missing = schema(element("E", "Missing"), 'tag "main"');
  assert.deepEqual(issueSpans(missing), [["INVALID_REFERENCE", '"Missing"']]);
  const mismatch = schema(`${element("A", "B")} B <tag "b">`, 'tag "main"');
  assert.deepEqual(issueSpans(mismatch), [["INVALID_REFERENCE", '"B"']]);
  const reachableMismatch = schema(`${element("A", "B")} B <tag "b">`, 'content <sequence [<ref "A">]>');
  assert.deepEqual(issueSpans(reachableMismatch), [["INVALID_REFERENCE", '"B"'], ["INVALID_REFERENCE", '<ref "B">']]);
  const cyclic = schema(`A <ref "B"> B <ref "A"> ${element("E", "A")}`, 'root "string"');
  assert.deepEqual(issueSpans(cyclic), [["INVALID_SCHEMA_GRAPH", '<ref "B">']]);
});
