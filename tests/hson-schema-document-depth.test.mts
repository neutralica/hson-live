import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { test } from "node:test";
import { Hson } from "../src/index.ts";
import { HsonSchema } from "../src/api/schema/hson-schema.ts";
import { compile_portable_schema_definition as compile } from "../src/internal/hson-schema/portable-definition.ts";
import { schema_definition_identity } from "../src/internal/hson-schema/definition-identity.ts";
import { generate_hson_schema_types } from "../src/internal/hson-schema/generate-types.ts";

const hash = (value: string) => createHash("sha256").update(value).digest("hex");
const witness = '<schema "hson:schema" type "document" defs <Str "string" Leaf <tag "leaf" attrs <props <id <ref "Str">>> content "empty"> Branch <tag "branch" content <sequence [<ref "Leaf">, <ref "Leaf">]>> Skip <tag "skip" content "empty">> content <sequence [<ref "Branch">, <ref "Leaf">]>>';
await test("Document graph keeps first discovery, sharing, attributes and separate definition identity", () => {
  const result = compile(witness);
  assert.ok(result.ok);
  assert.equal(schema_definition_identity(result.value).digest, "fe5d48eedf14650754014576f20b39f48f0742cc0f9497eb9b72a06a1706e032");
  assert.equal(hash(JSON.stringify(result.value.graph)), "bce36d73501db377092d0d2a4a7a9786ee399886d5a3b4f84e37d52acc2bb9dc");
  assert.deepEqual(result.value.graph.nodes, [
    { kind: "document-root", content: 1 }, { kind: "document-sequence", items: [2, 4] },
    { kind: "document-element", tag: "branch", content: 3 }, { kind: "document-sequence", items: [4, 4] },
    { kind: "document-element", tag: "leaf", attrs: 5, content: 8 },
    { kind: "document-attrs", exact: false, properties: [{ name: "id", optional: false, flag: false, value: 6 }] },
    { kind: "projected-ref", target: 7 }, { kind: "projected-string" }, { kind: "document-sequence", items: [] },
  ]);
  const generated = generate_hson_schema_types("Witness", result.value.semantic, result.value.definitions);
  assert.equal(hash(generated.declarations), "aaff536286e3aa0b15d52fe6afe889606e45160748f4abf1fbba0a7be13bfd67");
  assert.equal(generated.proofNodeCount, 9);
});
await test("flat Document chains compile without stack dependence, reachable or detached", () => {
  for (const count of [8, 1200, 2400]) for (const reachable of [true, false]) {
    const defs = Array.from({ length: count }, (_, i) => `T${i} <tag "p" ${i + 1 < count ? `content <sequence [<ref "T${i + 1}">]>` : ''}>`).join(" ");
    const result = compile(`<schema "hson:schema" type "document" defs <${defs}> ${reachable ? 'content <sequence [<ref "T0">]>' : 'tag "main"'}>`);
    assert.ok(result.ok, `${count} ${reachable}: ${JSON.stringify(result.ok ? [] : result.issues)}`);
    if (reachable) {
      const nodes = result.value.graph.nodes;
      assert.equal(nodes.length, count * 2 + 2);
      assert.deepEqual(nodes[0], { kind: "document-root", content: 1 });
      assert.deepEqual(nodes[1], { kind: "document-sequence", items: [2] });
      for (let i = 0; i < count; i++) {
        const at = 2 + i * 2;
        assert.deepEqual(nodes[at], { kind: "document-element", tag: "p", content: at + 1 });
        assert.deepEqual(nodes[at + 1], i + 1 < count ? { kind: "document-sequence", items: [at + 2] } : { kind: "document-broad-content" });
      }
      const generated = generate_hson_schema_types("Long", result.value.semantic, result.value.definitions);
      assert.ok(generated.declarations.length > 0);
    } else {
      assert.equal(result.value.graph.nodes.length, 4);
      assert.equal(result.value.graph.nodes.some(node => node.kind === "document-element" && node.tag === "p"), false);
    }
  }
});
await test("attribute aliases and productive recursion remain bounded and preserve diagnostics", () => {
  for (const count of [1, 8, 10000]) {
    const defs = Array.from({ length: count }, (_, i) => `D${i} ${i + 1 < count ? `<ref "D${i + 1}">` : '"string"'}`).join(" ");
    const result = compile(`<schema "hson:schema" type "document" defs <${defs}> tag "p" attrs <props <x <ref "D0">>>>`);
    assert.ok(result.ok, `${count}: ${JSON.stringify(result.ok ? [] : result.issues)}`);
  }
  for (const defs of ['A "number"', 'A <ref "B"> B <ref "A">']) {
    const source = `<schema "hson:schema" type "document" defs <${defs}> tag "p" attrs <props <x <ref "A">>>>`;
    const result = compile(source);
    assert.equal(result.ok, false);
    if (!result.ok) {
      const issue = result.issues.find(item => item.code === "INVALID_REFERENCE");
      assert.ok(issue?.range);
      assert.equal(source.slice(issue.range.start, issue.range.end), '<ref "A">');
    }
  }
  const missing = compile('<schema "hson:schema" type "document" tag "p" content <sequence [<ref "Missing">]>>');
  assert.equal(missing.ok, false);
  if (!missing.ok) assert.ok(missing.issues.some(issue => issue.code === "INVALID_REFERENCE" && issue.range));
  const recursive = '<schema "hson:schema" type "document" defs <Node <tag "node" content <repeat <ref "Node">>>> tag "main" content <repeat <ref "Node">>>';
  const result = compile(recursive); assert.ok(result.ok);
  const schema = HsonSchema.fromHson(recursive);
  for (const candidate of [Hson.document`<main/>`, Hson.document`<main <node <node/>/>/>`]) assert.equal(schema.certify(candidate), candidate);
  assert.throws(() => schema.certify(Hson.document`<main <node <other/>/>/>`));
  const nonproductive = compile('<schema "hson:schema" type "data" defs <A <ref "B"> B <ref "A">> root <ref "A">>');
  assert.equal(nonproductive.ok, false);
});

await test("reachable graph node overflow has a located first-excess source", () => {
  for (const count of [1190, 1191]) {
    const defs = Array.from({ length: count }, (_, i) => {
      const items = Array.from({ length: 41 }, () => '<tag "x">');
      if (i + 1 < count) items.push(`<ref "T${i + 1}">`);
      return `T${i} <tag "p" content <sequence [${items.join(", ")}]>>`;
    }).join(" ");
    const source = `<schema "hson:schema" type "document" defs <${defs}> content <sequence [<ref "T0">]>>`;
    const result = compile(source);
    if (count === 1190) {
      assert.ok(result.ok);
      assert.equal(result.value.graph.nodes.length, 99962);
    } else {
      assert.equal(result.ok, false);
      if (result.ok) throw new Error("Expected graph overflow");
      assert.equal(result.issues[0]?.code, "INVALID_SCHEMA_GRAPH");
      assert.deepEqual(result.issues[0]?.path, []);
      assert.match(result.issues[0]?.message ?? "", /Node table exceeds the format limit of 100000/);
      const range = result.issues[0]?.range;
      assert.ok(range);
      assert.equal(source.slice(range.start, range.end), '<tag "x">');
    }
  }
});
