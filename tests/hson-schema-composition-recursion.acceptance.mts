import assert from "node:assert/strict";
import { performance } from "node:perf_hooks";
import { Hson, type HsonSchema } from "../src/index.ts";
import { compile_portable_schema_definition } from "../src/internal/hson-schema/portable-definition.ts";
import { generate_hson_schema_types } from "../src/internal/hson-schema/generate-types.ts";
import { create_test_event_emitter } from "./test-events.mjs";

export const HSON_LIVE_TEST_METADATA = Object.freeze({
  id: "hson-schema-composition-recursion",
  title: "Hson Schema composition and recursion",
  category: "LiveMap",
  runtime: "node",
  tags: Object.freeze(["hson-schema", "composition", "recursion"]),
});

const testEvents = create_test_event_emitter("hson-schema-composition-recursion");
let checks = 0;
const check = (name: string, run: () => void): void => {
  testEvents.case_begin(name, name);
  try {
    run();
    testEvents.case_end(name, "pass");
  } catch (error) {
    const message = error instanceof Error ? error.message : "Check failed.";
    testEvents.diagnostic(name, "assertion", message.slice(0, 1_000));
    testEvents.case_end(name, "fail");
    testEvents.terminal("fail");
    throw error;
  } console.log(`ok ${++checks} - ${name}`); };
const compile = (source: string) => compile_portable_schema_definition(source);

const compositionSource = `<schema "hson:schema"
   type "data"
  defs <Address <object <city "string" country "string">>>
  root <object <billing <ref "Address"> shipping <ref "Address">>>
>`;
const treeSource = `<schema "hson:schema"
   type "data"
  defs <Tree <object <value "string" children <array <ref "Tree">>>>>
  root <ref "Tree">
>`;
const mutualSource = `<schema "hson:schema"
   type "data"
  defs <
    A <object <name <exact "a"> bs <array <ref "B">>>>
    B <object <name <exact "b"> as <array <ref "A">>>>
  >
  root <ref "A">
>`;

check("defs/ref ordinary composition shares one canonical definition authority", () => {
  const result = compile(compositionSource);
  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.equal(result.value.definitions.length, 1);
  assert.equal(result.value.referenceUses.length, 2);
  const refs = result.value.graph.nodes.filter((node) => node.kind === "projected-ref");
  assert.equal(refs.length, 2);
  if (refs[0]?.kind === "projected-ref" && refs[1]?.kind === "projected-ref") assert.equal(refs[0].target, refs[1].target);
});

check("forward, backward, and case-sensitive local refs resolve deterministically", () => {
  const source = `<schema "hson:schema" type "data" defs <A <object <b <ref "B">>> B <object <value "string">>> root <ref "A">>`;
  const left = compile(source), right = compile(source);
  assert.equal(left.ok, true); assert.equal(right.ok, true);
  if (left.ok && right.ok) assert.deepEqual(left.value.graph, right.value.graph);
  assert.equal(compile(`<schema "hson:schema" type "data" defs <Name "string"> root <ref "name">>`).ok, false);
});

check("compiler exposes stable authored def/ref facts for editor-neutral tooling", () => {
  const source = `<schema "hson:schema" type "data" defs <'display name' <object <next <ref "display name">>> Later "string"> root <ref "Later">>`;
  const result = compile(source);
  assert.equal(result.ok, true);
  if (!result.ok) return;
  const definition = result.value.symbols.definitions.find(symbol => symbol.name === "display name");
  assert.ok(definition);
  assert.equal(source.slice(definition.declarationRange.start, definition.declarationRange.end), "'display name'");
  assert.equal(definition.referenceRanges.length, 1);
  assert.equal(source.slice(definition.referenceRanges[0]!.start, definition.referenceRanges[0]!.end), '"display name"');
  assert.equal(result.value.symbols.references.every(reference => reference.targetId !== undefined), true);
  const unresolved = compile(`<schema "hson:schema" type "data" defs <Known "string"> root <ref "Missing">>`);
  assert.equal(unresolved.ok, false);
  if (!unresolved.ok) {
    assert.equal(unresolved.symbols?.definitions[0]?.name, "Known");
    assert.equal(unresolved.symbols?.references[0]?.targetId, undefined);
  }
});

check("malformed, missing, nested, and extra-member refs reject with source ranges", () => {
  for (const source of [
    `<schema "hson:schema" type "data" defs <Known "string"> root <ref "Missing">>`,
    `<schema "hson:schema" type "data" defs <Known "string"> root <ref 1>>`,
    `<schema "hson:schema" type "data" defs <Known "string"> root <object <ref "Known" extra true>>>`,
    `<schema "hson:schema" type "data" defs <Outer <defs <Inner "string"> content <value "string">>> root <ref "Outer">>`,
  ]) {
    const result = compile(source);
    assert.equal(result.ok, false, source);
    if (!result.ok) assert.ok(result.issues[0]?.range !== undefined || result.issues[0]?.code === "INVALID_ROOT");
  }
});

check("duplicate definitions reject in portable Data admission", () => {
  assert.throws(() => compile(`<schema "hson:schema" type "data" defs <Thing "string" Thing "number"> root <ref "Thing">>`));
});

check("unused definitions are excluded under canonical reachability authority", () => {
  const base = compile(`<schema "hson:schema" type "data" root <object <value "string">>>`);
  const unused = compile(`<schema "hson:schema" type "data" defs <Unused <object <n "number">>> root <object <value "string">>>`);
  assert.equal(base.ok, true); assert.equal(unused.ok, true);
  if (base.ok && unused.ok) {
    assert.equal(unused.value.definitions.length, 1);
    assert.equal(unused.value.referenceUses.length, 0);
    assert.deepEqual(unused.value.graph, base.value.graph);
  }
});

check("productive self recursion lowers to a finite real graph cycle", () => {
  const result = compile(treeSource);
  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.equal(result.value.recursiveSccCount, 1);
  assert.ok(result.value.graph.nodes.length < 10);
  const recursive = result.value.graph.nodes.find((node, index) => node.kind === "projected-ref" && node.target < index);
  assert.ok(recursive !== undefined);
});

check("productive mutual recursion lowers and emits finite mutually recursive aliases", () => {
  const result = compile(mutualSource);
  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.equal(result.value.recursiveSccCount, 1);
  const generated = generate_hson_schema_types("MutualSchema", result.value.semantic, result.value.definitions);
  assert.match(generated.declarations, /type A/);
  assert.match(generated.declarations, /type B/);
  assert.ok(generated.declarations.length < 10_000);
});

check("existing canonical productivity authority rejects zero-progress recursion at the ref range", () => {
  const result = compile(`<schema "hson:schema" type "data" defs <Loop <ref "Loop">> root <ref "Loop">>`);
  assert.equal(result.ok, false);
  if (!result.ok) {
    assert.equal(result.issues[0]?.code, "INVALID_SCHEMA_GRAPH");
    assert.match(result.issues[0]?.message ?? "", /no consuming validation progress/);
    assert.ok(result.issues[0]?.range !== undefined);
  }
});

check("refs compose through array, tuple, restricted union, and refinements", () => {
  const result = compile(`<schema "hson:schema"
     type "data"
    defs <Age <number <int true min 0>> Text "string" Count "number">
    root <object <age <ref "Age"> ages <array <ref "Age">> pair <tuple [<ref "Text">, <ref "Count">]> choice <union [<ref "Text">, <ref "Count">]>>>
  >`);
  assert.equal(result.ok, true);
  if (result.ok) assert.equal(result.value.graph.nodes.filter((node) => node.kind === "projected-refinement").length, 2);
});

check("refs preserve finite exact-domain distinguishability through nested unions", () => {
  const result = compile(`<schema "hson:schema"
     type "data"
    defs <
      Lobby <exact "lobby">
      Ready <exact "ready">
      Active <union [<ref "Lobby">, <union [<ref "Ready">, <exact "playing">]>]>
    >
    root <object <pair <union [<ref "Lobby">, <ref "Ready">]> phase <ref "Active">>>
  >`);
  assert.equal(result.ok, true);
  if (result.ok) assert.equal(result.value.graph.nodes.filter((node) => node.kind === "projected-union").length, 3);
});

check("finite exact-domain duplicates and cycles reached through refs fail closed", () => {
  for (const source of [
    `<schema "hson:schema" type "data" defs <Left <exact "same"> Right <exact "same">> root <object <value <union [<ref "Left">, <ref "Right">]>>>>`,
    `<schema "hson:schema" type "data" defs <Domain <union [<exact "a">, <exact "b">]> Duplicate <exact "b">> root <object <value <union [<ref "Domain">, <ref "Duplicate">]>>>>`,
    `<schema "hson:schema" type "data" defs <Cycle <union [<exact "a">, <ref "Cycle">]>> root <ref "Cycle">>`,
  ]) {
    const result = compile(source);
    assert.equal(result.ok, false, source);
    if (!result.ok) assert.equal(result.issues.some((entry) => entry.code === "INVALID_UNION"), true);
  }
});

check("data/document capability mismatches reject in the single local namespace", () => {
  const result = compile(`<schema "hson:schema" type "data" defs <Element <tag "x" content "empty">> root <ref "Element">>`);
  assert.equal(result.ok, false);
  if (!result.ok) assert.equal(result.issues.some((entry) => entry.code === "INVALID_REFERENCE"), true);
});

check("document item composition and productive recursion use existing document graph edges", () => {
  const composition = compile(`<schema "hson:schema" type "document" defs <Child <tag "child" content "empty">> tag "root" content <sequence [<ref "Child">]>>`);
  const recursive = compile(`<schema "hson:schema" type "document" defs <Node <tag "node" content <sequence [<ref "Node">]>>> tag "root" content <sequence [<ref "Node">]>>`);
  assert.equal(composition.ok, true); assert.equal(recursive.ok, true);
  if (recursive.ok) {
    assert.equal(recursive.value.recursiveSccCount, 1);
    const generated = generate_hson_schema_types("RecursiveDocumentSchema", recursive.value.semantic, recursive.value.definitions);
    assert.match(generated.declarations, /type __RecursiveDocumentSchemaDefinition0/);
    assert.match(generated.declarations, /__RecursiveDocumentSchemaDefinition0/);
    assert.ok(generated.declarations.length < 5_000);
  }
  assert.equal(compile(`<schema "hson:schema" type "document" defs <Text "string"> tag "root" content <sequence [<ref "Text">]>>`).ok, false);
});

check("runtime certification validates finite recursive candidates and preserves exact identity", () => {
  const schema: HsonSchema = Hson.schema`<hson:schema:data <defs <'Tree' <object <'value' <string> 'children' <array <ref "Tree">>>>>> <ref "Tree">>`;
  const valid = Hson.canonical`<value "root" children [<value "leaf" children []>]>`;
  assert.equal((schema.certify(Hson.data.fromSource(valid))).toHson(), valid);
  assert.throws(() => schema.certify(Hson.data.fromSource(Hson.canonical`<value "root" children [<value 1 children []>]>`)));
  const mutual: HsonSchema = Hson.schema`<hson:schema:data <defs <'A' <object <'name' <exact "a"> 'bs' <array <ref "B">>>> 'B' <object <'name' <exact "b"> 'as' <array <ref "A">>>>>> <ref "A">>`;
  const mutualCandidate = Hson.canonical`<name "a" bs [<name "b" as []>]>`;
  assert.equal((mutual.certify(Hson.data.fromSource(mutualCandidate))).toHson(), mutualCandidate);
});

check("moderately nested recursive validation and generation remain bounded", () => {
  const result = compile(treeSource);
  assert.equal(result.ok, true);
  if (!result.ok) return;
  const generated = generate_hson_schema_types("TreeSchema", result.value.semantic, result.value.definitions);
  const candidate = Hson.canonical`<value "0" children [<value "1" children [<value "2" children [<value "3" children [<value "4" children []>]>]>]>]>`;
  const schema: HsonSchema = Hson.schema`<hson:schema:data <defs <'Tree' <object <'value' <string> 'children' <array <ref "Tree">>>>>> <ref "Tree">>`;
  const started = performance.now();
  assert.equal((schema.certify(Hson.data.fromSource(candidate))).toHson(), candidate);
  const elapsed = performance.now() - started;
  assert.ok(generated.declarations.length < 5_000);
  assert.ok(elapsed < 1_000, `recursive validation took ${elapsed}ms`);
  console.log(JSON.stringify({ recursionPerformance: "ok", defs: result.value.definitions.length, refs: result.value.referenceUses.length, recursiveSccs: result.value.recursiveSccCount, canonicalNodes: result.value.canonicalNodeCount, proofNodes: generated.proofNodeCount, generatedDeclarationBytes: Buffer.byteLength(generated.declarations), runtimeValidationMs: Math.round(elapsed * 100) / 100 }));
});

testEvents.terminal("pass");
