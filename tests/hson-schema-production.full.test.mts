import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import test from "node:test";
import { Hson, HsonDataValue, hsonLiveMap } from "../src/index.js";
import { interaction_schema_internal } from "../src/api/interactions/interactions.projection.js";
import { make_livemap_registry_authority } from "../src/api/livemap/livemap.core.js";
import { parse_authored_document_library } from "../src/api/livemap/livemap.document.quad-authoring.js";
import { admit_public_livemap_definitions } from "../src/api/livemap/livemap.authored-libraries.js";
import { HsonSchemaError } from "../src/api/livemap/livemap.error.js";
import {
  ANY_DATA, ANY_DOCUMENT, HsonSchema, admit_authored_hson_schema, compiled_hson_schema_of, hson_schema_digest,
} from "../src/api/schema/hson-schema.js";
import type { HsonData, HsonSchemaData } from "../src/api/transform/transform.types.js";
import { parse_canonical_hson_data } from "../src/core/hson-data-canonical-codec.js";
import { complete_document_source } from "../src/internal/complete-document.js";
import { recognize_hson_declaration } from "../src/internal/hson-declarative.js";
import type { HsonSchemaSourceRange } from "../src/internal/hson-schema/definition-source.js";
import { evaluate_static_schema_candidate } from "../src/internal/hson-schema/candidate-evaluation.js";
import { compile_hson_schema_declaration } from "../src/internal/hson-schema/authored/compile-source.js";
import "./fixtures/schema-2.0/direct-roots.mts";
import "./fixtures/schema-2.0/object-wildcards.mts";
import "./fixtures/schema-2.0/object-hosted.mts";
import { corpus } from "./fixtures/schema-2.0/corpus-goldens.js";

function admitted(source: string) {
  const schema = admit_authored_hson_schema(source);
  return { schema, value: compiled_hson_schema_of(schema) };
}

function rejected(source: string) {
  const result = compile_hson_schema_declaration(source);
  assert.ok(!result.ok);
  assert.throws(() => admit_authored_hson_schema(source));
  assert.ok(result.issues.every(issue => issue.range !== undefined));
  return result;
}

function assert_span(source: string, range: HsonSchemaSourceRange | undefined, spelling: string, start = source.indexOf(spelling), accuracy = "exact") {
  assert.ok(start >= 0);
  assert.deepEqual(range, { start, end: start + spelling.length, accuracy });
  assert.equal(source.slice(range.start, range.end), spelling);
}

test("literal heads dispatch raw source before Data, with existing Event and template admission", () => {
  const data = '<hson:schema:data <number int min=0>>';
  const document = "<hson:schema:document any>";
  for (const [body, domain] of [[data, "hson:schema:data"], [document, "hson:schema:document"]] as const) {
    const source = "// 🧭\r\n " + body;
    const head = recognize_hson_declaration(source);
    assert.equal(head.kind, "recognized");
    assert.equal(head.domain, domain);
    assert.equal(source.slice(head.nameRange.start, head.nameRange.end), domain);
    assert.throws(() => parse_canonical_hson_data(source));
    assert.ok(admitted(source).schema instanceof HsonSchema);
  }
  const escaped = Hson.schema`<hson:schema:data <defs <'Sc\u006fre' <number>>> <ref "Score">>`;
  const compiled = compiled_hson_schema_of(escaped);
  assert.equal(compiled.symbols.definitions[0]?.name, "Score");
  const spelling = String.raw`Sc\u006fre`;
  const rawSource = `<hson:schema:data <defs <'${spelling}' <number>>> <ref "Score">>`;
  assert_span(rawSource, compiled.symbols.definitions[0]?.declarationRange, spelling);
  assert.equal(Hson.schema`<hson:schema:data <number int min=0>>`.certify(3).scalar(), 3);
  assert.throws(() => Hson.schema`<type "data" root "any">`, TypeError);
  assert.throws(() => Hson.schema`<type "document">`, TypeError);
  const event = Hson.event`<hson:event on:click {local:RUN()}>`;
  assert.equal(recognize_hson_declaration(event).kind, "recognized");
  assert.equal(event, "<hson:event on:click {local:RUN()}>");
  for (const source of [event, "<hson:schema <data>>", "<data>", "<'hson:schema:data'>",
    '<type "data" root "any">', "<hson:schema:document <any>>",
    "<hson:schema:document any any>"]) rejected(source);
});

for (const golden of [...corpus, {
  id: "D02-excerpt",
  definition: '<schema "hson:schema" type "data" root <object <displayName <string <minlen 1 maxlen 80>> address <object <line1 "string" line2 <optional "string"> city "string">>>>>',
  digest: "604988600e675a505052366dd9314eb3b3d9b64e381911e2df81d2bbad905f97",
  valid: '<displayName "Mina" address <line1 "18 Cedar Lane" city "Bristol">>',
  invalid: '<displayName "Mina" address <line1 "18 Cedar Lane" line2 null city "Bristol">>',
  mutations: [],
}]) {
  test(`${golden.id} matches the independent definition, digest, graph and certification cases`, () => {
    const authoredSource = readFileSync(new URL(`./fixtures/schema-2.0/authored/${golden.id}.hson`, import.meta.url), "utf8");
    const { schema, value } = admitted(authoredSource);
    const portable = HsonSchema.fromHson(golden.definition);
    const control = compiled_hson_schema_of(portable);
    assert.deepEqual(value.orderedDefinition, control.orderedDefinition);
    assert.deepEqual(value.graph, control.graph);
    assert.equal(hson_schema_digest(schema), golden.digest);
    assert.equal(value.recursiveSccCount, golden.id === "D09" ? 1 : control.recursiveSccCount);
    const candidates = [
      { source: golden.valid, accept: true },
      { source: golden.invalid, accept: false },
      ...golden.mutations.map(mutation => ({ source: golden.valid.replace(mutation.from, mutation.to), accept: mutation.accept })),
    ];
    for (const { source, accept } of candidates) {
      const candidate = HsonDataValue.fromSource(source);
      if (accept) {
        assert.equal(schema.certify(candidate), candidate);
        assert.equal(portable.certify(candidate), candidate);
      } else {
        assert.throws(() => schema.certify(candidate), (error: unknown) => {
          assert.ok(error instanceof HsonSchemaError);
          assert.throws(() => portable.certify(candidate), (controlError: unknown) => {
            assert.ok(controlError instanceof HsonSchemaError);
            assert.deepEqual(error.issues, controlError.issues);
            return true;
          });
          return true;
        });
      }
    }
  });
}

test("direct Data expressions reuse the existing verified graphs and runtime admission", () => {
  for (const [expression, definition, accept, reject] of [
    ["<string>", '"string"', '"x"', "1"],
    ['<number int min=0>', "<number <int true min 0>>", "0", "-1"],
    ["<boolean>", '"boolean"', "false", "0"],
    ["<null>", '"null"', "null", "false"],
    ['<exact "ready">', '<exact "ready">', '"ready"', '"later"'],
    ["<array <string>>", '<array "string">', '["x"]', "[1]"],
    ["<tuple [<string>, <number>]>", '<tuple ["string", "number"]>', '["x",1]', '["x"]'],
    ["<union [<string>, <number>]>", '<union ["string", "number"]>', "2", "false"],
  ]) {
    const result = admitted(`<hson:schema:data ${expression}>`);
    const control = HsonSchema.fromHson(`<schema "hson:schema" type "data" root ${definition}>`);
    assert.deepEqual(result.value.graph, compiled_hson_schema_of(control).graph);
    assert.equal(hson_schema_digest(result.schema), hson_schema_digest(control));
    const accepted = HsonDataValue.fromSource(accept);
    assert.equal(result.schema.certify(accepted), accepted);
    assert.throws(() => result.schema.certify(HsonDataValue.fromSource(reject)), HsonSchemaError);
  }
});

test("definitions, names, members, wildcards and repeated references carry distinct authored intervals", () => {
  const score = `<hson:schema:data <defs <'Score' <number>>> <ref "Score">>`;
  const { value } = admitted(score);
  assert_span(score, value.symbols.definitions[0]?.declarationRange, "Score");
  assert_span(score, value.symbols.references[0]?.range, "Score", score.lastIndexOf("Score"));
  assert.equal(value.symbols.references[0]?.targetId, value.symbols.definitions[0]?.id);
  assert_span(score, value.source.range(["defs", "Score"], "declaration"), "'Score' <number>");
  assert_span(score, value.source.range(["root", "ref"], "value"), '"Score"');

  const source = String.raw`// 🧭
<hson:schema:data
  <defs <'A\u002dB' <number min=-0> 'Outer' <object <
    '10' <ref "A-B"> '2' optional <ref "A-B"> 'any' <string> any <ref "A-B">
  >>>>
  <ref "Outer">
>`.replaceAll("\n", "\r\n");
  const nested = admitted(source).value;
  assert_span(source, nested.symbols.definitions[0]?.declarationRange, String.raw`A\u002dB`);
  const illegal = source.replace(String.raw`A\u002dB`, String.raw`A\u0020B`).replaceAll("A-B", "A B");
  const [invalidName] = rejected(illegal).issues;
  assert.equal(invalidName?.message, 'Invalid governed Schema definition name "A B".');
  assert.equal(invalidName?.code, "INVALID_REFERENCE");
  assert.deepEqual(invalidName?.path, ["defs", "A B"]);
  assert_span(illegal, invalidName?.range, "<number min=-0>");
  const refOffsets = [...source.matchAll(/"A-B"/g)].map(match => match.index + 1);
  const references = nested.symbols.references.filter(ref => ref.name === "A-B");
  assert.equal(references.length, 3);
  references.forEach((ref, i) => assert_span(source, ref.range, "A-B", refOffsets[i]));
  assert.equal(nested.symbols.definitions[0]?.referenceRanges.length, 3);
  assert_span(source, nested.source.range(["defs", "Outer", "object", "10"], "name"), "10");
  assert_span(source, nested.source.range(["defs", "Outer", "object", "2"], "declaration"), `'2' optional <ref "A-B">`);
  assert_span(source, nested.source.range(["defs", "Outer", "object", "any"], "declaration"), "'any' <string>");
  assert_span(source, nested.source.range(["defs", "Outer", "any"], "declaration"), 'any <ref "A-B">');
  assert_span(source, nested.source.range(["defs", "A-B", "number", "min"], "name"), "min");
  assert_span(source, nested.source.range(["defs", "A-B", "number", "min"], "value"), "-0");
  const { semantic, definitions } = nested;
  assert.equal(semantic.kind, "ref");
  assert.ok(definitions[1]?.schema.kind === "object");
  assert.deepEqual(definitions[1].schema.members.map(member => member.name), ["10", "2", "any"]);
  const defaultRoot = "<hson:schema:data>";
  const broad = admitted(defaultRoot).value;
  assert.equal(broad.source.range(["root"], "coverage"), undefined);
  assert_span(defaultRoot, broad.semanticRanges.get(broad.semantic), defaultRoot, 0, "anchor");
});

test("invalid declarations preserve original ranges and never issue a handle", () => {
  const invalid = [
    ['<hson:schema:document any="true">', "INVALID_SCHEMA_EXPRESSION", 'any="true"'],
    ['<hson:schema:data <exact []>>', "INVALID_SCHEMA_EXPRESSION", "<exact []>"],
    ['<hson:schema:data <array null>>', "INVALID_SCHEMA_EXPRESSION", "null"],
    ['<hson:schema:data <string len=-1>>', "INVALID_SCHEMA_EXPRESSION", "-1"],
    ['<hson:schema:data <object <any optional <number>>>>', "INVALID_SCHEMA_EXPRESSION", "optional"],
    ['<hson:schema:data <defs <any <number>>> <any>>', "INVALID_ROOT", "any", "first"],
    ['<hson:schema:data <tuple [<ref "Missing">, <number>]>>', "INVALID_REFERENCE", '"Missing"'],
    ['<hson:schema:data <defs <\'Unused\' <ref "Unused">>> <number>>', "INVALID_SCHEMA_GRAPH", '<ref "Unused">'],
    ['<hson:schema:data <object any <union [<number>, <number>]>>>', "INVALID_UNION", "<union [<number>, <number>]>"],
    ['<hson:schema:data <array unique={<by "slot" cases [["x", [false, false]]]>} <any>>>', "INVALID_SCHEMA_EXPRESSION", "false"],
  ] as const;
  for (const [body, code, spelling, occurrence] of invalid) {
    const source = "// 🧭\r\n  " + body;
    const issue = rejected(source).issues[0]!;
    assert.equal(issue.code, code);
    assert_span(source, issue.range, spelling, occurrence === "first" ? source.indexOf(spelling) : source.lastIndexOf(spelling));
  }
  const missingMarker = "<hson:schema:document>";
  assert_span(missingMarker, rejected(missingMarker).issues[0]?.range, missingMarker, 0, "anchor");
  for (const expression of ["<ref>", "<exact>", "<array>", "<tuple>", "<union>", "<defs>", "<object <'name'>>"]) {
    const source = `<hson:schema:data ${expression}>`;
    const owner = expression.startsWith("<object") ? "'name'" : expression;
    assert_span(source, rejected(source).issues[0]?.range, owner, undefined, "anchor");
  }
  const source = "// 🧭\r\n<hson:schema:data <array unique={<by false>} <any>>>";
  const [wrongBy, missingCases] = rejected(source).issues;
  assert_span(source, wrongBy?.range, "false");
  assert_span(source, missingCases?.range, "unique={<by false>}", undefined, "anchor");
  const missingClose = "// 🧭\r\n<hson:schema:data";
  assert_span(missingClose, rejected(missingClose).issues[0]?.range, "<", undefined, "anchor");
});

test("permissive Document uses the existing detached and governed qualification contexts", () => {
  const schema = Hson.schema`<hson:schema:document any>`;
  const value = compiled_hson_schema_of(schema);
  assert.equal(value.semantic.kind, "document");
  assert.deepEqual(value.graph, compiled_hson_schema_of(ANY_DOCUMENT).graph);
  const detached = Hson.document`<main <p "hello"/>/>`;
  assert.equal(schema.certify(detached), detached);
  const data = admitted("<hson:schema:data>").schema;
  const interpretedAsData = data.certify(detached);
  assert.ok(interpretedAsData instanceof HsonDataValue);
  assert.equal(interpretedAsData.scalar(), detached);
  assert.throws(() => schema.certify(Hson.data`<status 1>`));
  assert.throws(() => schema.certify("<status 1>"));
  assert.throws(() => schema.certify(Hson.data`[1, true]`));
  const authored = Hson.document`<main @:page <button @:action/>/>`;
  assert.throws(() => schema.certify(authored));
  const [captured] = admit_public_livemap_definitions({ page: { document: authored, schema } }).definitions;
  assert.ok(captured);
  const completed = complete_document_source(captured);
  const { aggregate, identities: [page] } = make_livemap_registry_authority([
    { ...completed, family: "document", hsonSchema: captured.schema },
  ]);
  assert.ok(page);
  const [html] = aggregate.root(page).$_content;
  assert.ok(typeof html === "object" && html !== null && "$_tag" in html);
  assert.equal(html.$_tag, "html");
  assert.ok(aggregate.documentOverlay(page));
  assert.throws(() => make_livemap_registry_authority([{ ...completed, family: "document", hsonSchema: data }]));
  const candidate = { source: authored, family: "document" } as const;
  assert.equal(evaluate_static_schema_candidate(value, candidate, "detached-document").kind, "unknown");
  assert.equal(evaluate_static_schema_candidate(value, candidate, { kind: "document-library", name: "page" }).kind, "valid");
  assert.throws(() => parse_authored_document_library('<main @:same <button @:same/>/>'), /duplicate.*QUAD/i);
});

test("named any shadows typed wildcards and productive recursive wildcards retain canonical execution", () => {
  const mixed = Hson.schema`<hson:schema:data <object <'any' <string> 'id' optional <boolean> any <number>>>>`;
  assert.doesNotThrow(() => mixed.certify({ any: "x", rest: 2 }));
  for (const input of [{ any: 2, rest: 2 }, { any: "x", rest: false }, { any: "x", id: 2 }]) {
    assert.throws(() => mixed.certify(input), HsonSchemaError);
  }
  const map = hsonLiveMap.create({ state: { json: { any: "x", rest: 2 }, schema: mixed } });
  const state = map.data.must("state");
  state.at(["rest"]).set(3);
  const revision = map.rev;
  assert.throws(() => state.at(["rest"]).set(false), HsonSchemaError);
  assert.equal(state.snap(["rest"]), 3);
  assert.equal(map.rev, revision);
  const closed = admitted("<hson:schema:data <object <'any' <string>>>>");
  assert.throws(() => closed.schema.certify({ any: "x", rest: 2 }), HsonSchemaError);
  const open = admitted("<hson:schema:data <object <'any' <string> any>>>");
  assert.doesNotThrow(() => open.schema.certify({ any: "x", rest: [false] }));
  const record = admitted('<hson:schema:data <defs <\'Tree\' <object any <ref "Tree">>>> <ref "Tree">>');
  assert.equal(record.value.recursiveSccCount, 1);
  record.schema.certify({ a: { b: {} } });
  assert.throws(() => record.schema.certify({ a: { b: 1 } }), (error: unknown) =>
    error instanceof HsonSchemaError && error.path.join(".") === "a.b");
});

test("portable Data round-trips signed zero, ordered and unused definitions in a fresh process", () => {
  const input = `<hson:schema:data <defs <'Unused' <string> 'Score' <exact -0>>> <ref "Score">>`;
  const score = admitted(input);
  const wire = score.schema.toHson();
  const ordinary: HsonData = wire;
  assert.equal(wire, '<\n  schema "hson:schema"\n  type "data"\n  defs <\n    Unused "string"\n    Score <exact -0>\n  >\n  root <ref "Score">\n>');
  assert.equal(HsonDataValue.fromSource(ordinary).toHson(), wire);
  const digest = hson_schema_digest(score.schema);
  const restored = Hson.schema.fromHson(wire);
  assert.equal(HsonSchema.fromHson("// transported trivia\n" + wire).toHson(), wire);
  assert.equal(restored.toHson(), wire);
  assert.equal(hson_schema_digest(restored), digest);
  assert.deepEqual(compiled_hson_schema_of(restored).graph, score.value.graph);
  const document = admitted("<hson:schema:document any>").schema;
  const processResult = spawnSync(process.execPath, ["--import=tsx", "--input-type=module", "-e", `
    import assert from "node:assert/strict";
    import { Hson } from "../src/hson-authoring.ts";
    import { hson_schema_digest } from "../src/api/schema/hson-schema.ts";
    for (const entry of JSON.parse(process.argv[1])) {
      const schema = Hson.schema.fromHson(entry.wire);
      assert.equal(hson_schema_digest(schema), entry.digest);
      assert.equal(schema.toHson(), entry.wire);
      if (entry.mode === "data") {
        assert.ok(Object.is(schema.certify(-0).scalar(), -0));
        assert.throws(() => schema.certify(0));
      } else {
        assert.equal(schema.certify("<main/>"), "<main/>");
        assert.throws(() => schema.certify("[1]"));
      }
    }
  `, JSON.stringify([{ mode: "data", wire, digest },
    { mode: "document", wire: document.toHson(), digest: hson_schema_digest(document) }])], { cwd: import.meta.dirname, encoding: "utf8" });
  assert.equal(processResult.status, 0, processResult.stderr || processResult.error?.message);
  for (const other of [
    input.replace("-0", "0"),
    input.replace(`'Unused' <string> 'Score' <exact -0>`, `'Score' <exact -0> 'Unused' <string>`),
    input.replace(`'Unused' <string> `, ""),
    input.replace("<string>", "<boolean>"),
  ]) assert.notEqual(hson_schema_digest(admitted(other).schema), digest);
  assert.equal(hson_schema_digest(admitted("// trivia\n" + input.replace("<ref", "\n<ref")).schema), digest);
  assert.deepEqual(admitted(input.replace("<string>", "<boolean>")).value.graph, score.value.graph);
  for (const [left, right] of [
    ["<number min=-0 int>", "<number int min=-0>"],
    ["<object <'10' <string> '2' <number>>>", "<object <'2' <number> '10' <string>>>"],
  ]) assert.notEqual(hson_schema_digest(admitted(`<hson:schema:data ${left}>`).schema),
    hson_schema_digest(admitted(`<hson:schema:data ${right}>`).schema));
  for (const wrong of [input, '<type "data" root "any">', '<type "data" schema "hson:schema" root "any">',
    '<schema "other" type "data" root "any">',
    '<schema "hson:schema" type "data" defs <Unused <ref "Unused">> root "any">']) {
    assert.throws(() => Hson.schema.fromHson(wrong as HsonSchemaData));
  }
  const refined = Hson.schema`<hson:schema:data <object <'10' <number min=-0 int> '2' <string prefix="a">>>>`;
  const reconstructed = Hson.schema.fromHson(refined.toHson());
  assert.equal(reconstructed.toHson(), refined.toHson());
  assert.equal(hson_schema_digest(reconstructed), hson_schema_digest(refined));
  reconstructed.certify({ "10": 0, "2": "abc" });
  assert.throws(() => reconstructed.certify({ "10": 1.5, "2": "abc" }), HsonSchemaError);
  assert.throws(() => reconstructed.certify({ "10": -1, "2": "abc" }), HsonSchemaError);
  assert.throws(() => reconstructed.certify({ "10": 0, "2": "xyz" }), HsonSchemaError);
});

test("structured portable definitions retain existing rich internal Document contracts", () => {
  const document = HsonSchema.fromHson('<schema "hson:schema" type "document" tag "main" content "empty">');
  assert.equal(document.certify(Hson.document`<main/>`), "<main/>");
  assert.throws(() => document.certify(Hson.document`<main <p/>/>`), HsonSchemaError);
});

test("built-in Schema definitions retain canonical text, digests and authentic handle semantics", () => {
  for (const [fixed, authored, digest] of [
    [ANY_DATA, Hson.schema`<hson:schema:data>`, "062837ac47e3a04f70c34b46f21f062498fc819f0f307165bf2ba557a8480950"],
    [ANY_DOCUMENT, Hson.schema`<hson:schema:document any>`, "34bca931cddaad9f438444e4589345295ca52ce3a34d5a17adcdf4399cc7e6b0"],
  ] as const) {
    assert.ok(fixed instanceof HsonSchema);
    assert.equal(fixed.toHson(), authored.toHson());
    assert.equal(hson_schema_digest(fixed), digest);
    assert.deepEqual(compiled_hson_schema_of(fixed).graph, compiled_hson_schema_of(authored).graph);
  }
});

const currentInteractionSchemaDigest = "1758478751b058d1a8d342b1cc2dbc008a847ff6cd4eaf32744b981b558fad69";

test("the current reserved interaction Schema has its own canonical identity", () => {
  const canonical = interaction_schema_internal();
  assert.equal(interaction_schema_internal(), canonical);
  assert.equal(hson_schema_digest(canonical), currentInteractionSchemaDigest);
});

test("portable reconstruction independently matches the current interaction Schema identity", () => {
  const canonical = interaction_schema_internal();
  const reconstructed = Hson.schema.fromHson(canonical.toHson());
  assert.equal(hson_schema_digest(reconstructed), currentInteractionSchemaDigest);
  assert.deepEqual(compiled_hson_schema_of(reconstructed).graph, compiled_hson_schema_of(canonical).graph);
});
