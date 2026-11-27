import assert from "node:assert/strict";
import { create_test_event_emitter } from "./test-events.mjs";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import ts from "typescript";
import { filter_verified_schema_assignment_diagnostics, verified_schema_assignment_ranges as assignment_ranges } from "../editors/vscode-hson/src/schema-editor-proof.ts";
import { install_live_schema_view } from "../editors/vscode-hson/src/schema-editor-view.ts";
import { static_schema_candidate_diagnostics } from "../src/internal/hson-schema/candidate-diagnostics.ts";
import { produce_document_diagnostics } from "../editors/vscode-hson/src/document-diagnostics.ts";
import { resolve_hson_schema_annotation } from "../src/internal/hson-schema/schema-annotation.ts";


export const HSON_LIVE_TEST_METADATA = Object.freeze({
  id: "tooling.schema-editor-proof",
  title: "Schema editor diagnostic proof",
  category: "Tooling",
  runtime: "node",
  tags: Object.freeze(["schema", "editor", "typescript", "diagnostics"]),
});

const testEvents = create_test_event_emitter("tooling.schema-editor-proof");
const editorProofCase = "verified schema assignments filter only proven editor diagnostics";
testEvents.case_begin(editorProofCase, editorProofCase);
try {

const repositoryRoot = resolve(import.meta.dirname, "..");
const mvpConfig = resolve(repositoryRoot, "tests/fixtures/hson-schema-mvp/tsconfig.json");
const mvpConsumer = resolve(repositoryRoot, "tests/fixtures/hson-schema-mvp/consumer.ts");
const mvpGenerated = resolve(repositoryRoot, "tests/fixtures/hson-schema-mvp/.hson/editor-evidence/producer.ts/UserSchema.hson-schema.generated.ts");
const mvpProofs = resolve(repositoryRoot, "tests/fixtures/hson-schema-mvp/proof.types.ts");
const documentConfig = resolve(repositoryRoot, "tests/fixtures/hson-schema-document/tsconfig.json");
const documentConsumer = resolve(repositoryRoot, "tests/fixtures/hson-schema-document/consumer.ts");

const evidence = new WeakMap<ts.Program, (producer: string, name: string) => string | undefined>();
const authoredPrograms = new WeakMap<ts.Program, ts.Program>();
let mvpGeneratedText: string | undefined;
with_program(mvpConfig, new Map(), (mvp) => {
  assert.equal(schema_assignment_errors(mvp, mvpConsumer).length, 5);
  assert.equal(filtered_schema_assignment_errors(mvp, mvpConsumer).length, 0);
  assert.equal(verified_schema_assignment_ranges(ts, mvp, mvpConsumer).length, 5);
  assert.equal(assignment_ranges(ts, mvp, mvpConsumer).length, 0, "No implicit colocated evidence fallback");
  mvpGeneratedText = mvp.getSourceFile(mvpGenerated)?.text;
  assert.equal(verified_schema_assignment_ranges(ts, mvp, mvpProofs).length, 0);
});

with_program(documentConfig, new Map(), (document) => {
  assert.equal(schema_assignment_errors(document, documentConsumer).length, 0);
  assert.equal(filtered_schema_assignment_errors(document, documentConsumer).length, 0);
  assert.equal(verified_schema_assignment_ranges(ts, document, documentConsumer).length, 0);
});

const consumerText = readFileSync(mvpConsumer, "utf8");
(() => {
  with_program(mvpConfig, new Map([[mvpConsumer,
    consumerText.replace('const authored: HsonData<typeof UserSchema> = Hson.data', 'const authored: HsonData<typeof UserSchema> = BrokenHson.data')
    + '\nimport { Hson as BrokenHson } from "hson-live\n']]), (malformedProducerImport) => {
    assert.ok(malformedProducerImport.getSyntacticDiagnostics().length > 0);
    assert.equal(verified_schema_assignment_ranges(ts, malformedProducerImport, mvpConsumer).length, 4,
      "A recovered producer import cannot suppress assignment proof errors; unrelated producers survive");
    assert.equal(filtered_schema_assignment_errors(malformedProducerImport, mvpConsumer).length, 1);
    assert.deepEqual(static_schema_candidate_diagnostics(ts, authoredPrograms.get(malformedProducerImport)!), []);
  });
})();
const mvpProducer = resolve(repositoryRoot, "tests/fixtures/hson-schema-mvp/producer.ts");
const aliases = `
import type { HsonSchema, HsonFromSchema, HsonData as Data } from "hson-live";
import type { ImportedDeck } from "./producer.js";
type HsonDeck = HsonFromSchema<typeof UserSchema>; type HsonChain = HsonDeck;
type HsonWrapped<S extends HsonSchema> = HsonFromSchema<S>;
type Deck = HsonData<typeof UserSchema>;
export type ExportedDeck = Deck;
type Chain = ExportedDeck;
type Wrapped<S extends HsonSchema<unknown, "data">> = Data<S>;
type WrappedAgain<S extends HsonSchema<unknown, "data">> = Wrapped<S>;
`;
for (const annotation of ["Deck", "ExportedDeck", "Chain", "WrappedAgain<typeof UserSchema>", "ImportedDeck", "HsonFromSchema<typeof UserSchema>", "HsonDeck", "HsonChain", "HsonWrapped<typeof UserSchema>"]) {
  const text = consumerText.replace("const authored: HsonData<typeof UserSchema>", `const authored: ${annotation}`) + aliases;
  with_program(mvpConfig, new Map([[mvpConsumer, text], [mvpProducer,
    readFileSync(mvpProducer, "utf8") + '\nimport type { HsonData } from "hson-live"; export type ImportedDeck = HsonData<typeof UserSchema>;\n']]), (aliasProgram) => {
    assert.equal(verified_schema_assignment_ranges(ts, aliasProgram, mvpConsumer).length, 5, annotation);
    assert.equal(filtered_schema_assignment_errors(aliasProgram, mvpConsumer).length, 0, annotation);
  });
}
const documentText = readFileSync(documentConsumer, "utf8").replace(/(PageSchema|ListSchema|DocumentSequenceSchema)\.certify\((Hson.document`[^`]*`)\)/g, "$2");
for (const annotation of ["HsonFromSchema<typeof $1>", "HsonDocAlias<typeof $1>"]) {
  with_program(documentConfig, new Map([[documentConsumer,
    documentText.replace(/HsonDocument<typeof (\w+)>/g, annotation)
    + '\nimport type { HsonFromSchema, HsonSchema } from "hson-live"; type HsonDocBase<S extends HsonSchema> = HsonFromSchema<S>; type HsonDocAlias<S extends HsonSchema> = HsonDocBase<S>;\n']]), (unifiedDocument) => {
    assert.equal(verified_schema_assignment_ranges(ts, unifiedDocument, documentConsumer).length, 0, annotation);
    assert.equal(filtered_schema_assignment_errors(unifiedDocument, documentConsumer).length, 2, annotation);
  });
}

with_program(documentConfig, new Map([[documentConsumer,
  documentText.replace(/HsonDocument<typeof (\w+)>/g, "DocumentAlias<typeof $1>")
  + '\nimport type { HsonSchema } from "hson-live"; type DocumentBase<S extends HsonSchema<unknown, "document">> = HsonDocument<S>; export type DocumentAlias<S extends HsonSchema<unknown, "document">> = DocumentBase<S>;\n']]), (documentAliases) => {
  assert.equal(verified_schema_assignment_ranges(ts, documentAliases, documentConsumer).length, 0);
  assert.equal(filtered_schema_assignment_errors(documentAliases, documentConsumer).length, 2);
});

// Identical candidate failures and proof withdrawal through a transparent alias.
with_program(mvpConfig, new Map([[mvpConsumer, consumerText.replace('<name "Ada"', "<name 37")]]), (directInvalid) => {
  const failures = (program: ts.Program) => static_schema_candidate_diagnostics(ts, authoredPrograms.get(program)!)
    .filter(entry => entry.file === mvpConsumer).map(({ code, message }) => ({ code, message }));
  with_program(mvpConfig, new Map([[mvpConsumer,
    consumerText.replace('<name "Ada"', "<name 37").replace("const authored: HsonData<typeof UserSchema>", "const authored: Chain") + aliases]]), (aliasInvalid) => {
    assert.deepEqual(failures(aliasInvalid), failures(directInvalid));
    assert.equal(failures(aliasInvalid).length, 1);
    assert.equal(verified_schema_assignment_ranges(ts, aliasInvalid, mvpConsumer).length, 4);
  });
  for (const annotation of ["HsonFromSchema<typeof UserSchema>", "HsonChain"]) {
    with_program(mvpConfig, new Map([[mvpConsumer,
      consumerText.replace('<name "Ada"', "<name 37").replace("const authored: HsonData<typeof UserSchema>", `const authored: ${annotation}`) + aliases]]), (unifiedInvalid) => {
      assert.deepEqual(failures(unifiedInvalid), failures(directInvalid), annotation);
      assert.equal(verified_schema_assignment_ranges(ts, unifiedInvalid, mvpConsumer).length, 4, annotation);
    });
  }
});
const alternateDocumentText = documentText.replace('<section "body"/>', '<aside "body"/>');
with_program(documentConfig, new Map([[documentConsumer, alternateDocumentText]]), (directDocumentAlternate) => {
  const documentFailures = (program: ts.Program) => static_schema_candidate_diagnostics(ts, authoredPrograms.get(program)!)
    .filter(entry => entry.file === documentConsumer).map(({ code, message }) => ({ code, message }));
  assert.equal(documentFailures(directDocumentAlternate).length, 0);
  for (const annotation of ["HsonFromSchema<typeof $1>", "InvalidDocumentAlias<typeof $1>"]) {
    with_program(documentConfig, new Map([[documentConsumer,
      alternateDocumentText.replace(/HsonDocument<typeof (\w+)>/g, annotation)
      + '\nimport type { HsonFromSchema, HsonSchema } from "hson-live"; type InvalidDocumentAlias<S extends HsonSchema> = HsonFromSchema<S>;\n']]), (unifiedInvalid) => {
      assert.deepEqual(documentFailures(unifiedInvalid), documentFailures(directDocumentAlternate), annotation);
      assert.equal(verified_schema_assignment_ranges(ts, unifiedInvalid, documentConsumer).length, 0, annotation);
    });
  }
});


const safetyText = consumerText.replace("const authored: HsonData<typeof UserSchema>", "const authored: Unresolved") + `
type Unresolved = HsonData<typeof MissingSchema>;
type Unrelated = string;
type CycleA = CycleB; type CycleB = CycleA;
type Shadow = Fake.HsonData<typeof UserSchema>;
declare namespace Fake { type HsonData<S> = string; }
type Value = JsonFromSchema<typeof UserSchema>;
const projected: Value = Hson.data\`<name "Ada">\`;
const unrelated: Unrelated = Hson.data\`<name "Ada">\`;
const cyclic: CycleA = Hson.data\`<name "Ada">\`;
const shadowed: Shadow = Hson.data\`<name "Ada">\`;
${aliases}
${Array.from({ length: 18 }, (_, index) => `type Deep${index} = ${index === 17 ? "Deck" : `Deep${index + 1}`};`).join("\n")}
const bounded: Deep0 = Hson.data\`<name "Ada">\`;
`;
with_program(mvpConfig, new Map([[mvpConsumer, safetyText]]), (safety) => {
  assert.equal(verified_schema_assignment_ranges(ts, safety, mvpConsumer).length, 4);
  const targeted = static_schema_candidate_diagnostics(ts, authoredPrograms.get(safety)!).filter(entry => entry.file === mvpConsumer);
  assert.deepEqual(targeted.map(entry => entry.code), ["HSON_SCHEMA_PROOF_UNRESOLVED", "HSON_PROJECTED_VALUE_ANNOTATION"]);
  assert.match(targeted[1]!.message, /JSON\/JS value representation.*HsonFromSchema<typeof UserSchema>/);
  const safetySource = safety.getSourceFile(mvpConsumer)!;
  for (const statement of safetySource.statements) if (ts.isVariableStatement(statement)) for (const declaration of statement.declarationList.declarations) {
    if (ts.isIdentifier(declaration.name) && ["unrelated", "cyclic", "shadowed", "bounded"].includes(declaration.name.text)) {
      assert.equal(resolve_hson_schema_annotation(ts, safety.getTypeChecker(), declaration.type!), undefined, declaration.name.text);
    }
  }
});
with_program(mvpConfig, new Map([[mvpConsumer, consumerText.replace('<name "Ada"', "<name 37")]]), (invalid) => {
  assert.equal(verified_schema_assignment_ranges(ts, invalid, mvpConsumer).length, 4);
  assert.equal(filtered_schema_assignment_errors(invalid, mvpConsumer).length, 1);
});

with_program(mvpConfig, new Map([[mvpConsumer, consumerText.replace('<name "Ada"', '<name +1')]]), (malformed) => {
  assert.equal(verified_schema_assignment_ranges(ts, malformed, mvpConsumer).length, 4, "Malformed Hson never receives verified proof");
  const malformedRanges = assignment_ranges(ts, malformed, mvpConsumer, evidence.get(malformed), true);
  assert.equal(malformedRanges.filter(range => range.failed).length, 1);
  assert.equal(schema_assignment_errors(malformed, mvpConsumer).length, 5, "Underlying TypeScript proof failures remain intact");
  assert.equal(filter_verified_schema_assignment_diagnostics(schema_assignment_errors(malformed, mvpConsumer), malformedRanges).length, 0);
});

with_program(mvpConfig, new Map([[mvpConsumer, consumerText.replace('key "abc"', 'key "abd"')]]), (invalidAlphabet) => {
  assert.equal(verified_schema_assignment_ranges(ts, invalidAlphabet, mvpConsumer).length, 4);
  assert.equal(filtered_schema_assignment_errors(invalidAlphabet, mvpConsumer).length, 1);
});

with_program(mvpConfig, new Map([[mvpConsumer, consumerText.replace(
  'Hson.data`<args <target "browser" options [null, true, -0, <nested []>]> payload <action "rename" values ["Ada", "Grace"]>>`',
  'Hson.document`<main/>`',
)]]), (documentAgainstAny) => {
  assert.equal(verified_schema_assignment_ranges(ts, documentAgainstAny, mvpConsumer).length, 4);
  assert.equal(filtered_schema_assignment_errors(documentAgainstAny, mvpConsumer).length, 1);
});

with_program(mvpConfig, new Map([[mvpConsumer, consumerText.replace("const authored: HsonData<typeof UserSchema>", "const authored: HsonData<typeof TreeSchema>")]]), (wrongAssociation) => {
  assert.equal(verified_schema_assignment_ranges(ts, wrongAssociation, mvpConsumer).length, 4);
  assert.equal(filtered_schema_assignment_errors(wrongAssociation, mvpConsumer).length, 1);
});

with_program(mvpConfig, new Map([[mvpGenerated, `${mvpGeneratedText}\n`]]), (staleGenerated) => {
  assert.equal(verified_schema_assignment_ranges(ts, staleGenerated, mvpConsumer).length, 4);
  assert.equal(filtered_schema_assignment_errors(staleGenerated, mvpConsumer).length, 1);
});


with_program(mvpConfig, new Map([[mvpConsumer, consumerText.replace(
  '<position "top-left" body "b">',
  '<position "top-half" body "b">',
)]]), (invalidRelationalUnique) => {
  assert.equal(verified_schema_assignment_ranges(ts, invalidRelationalUnique, mvpConsumer).length, 4);
  assert.equal(filtered_schema_assignment_errors(invalidRelationalUnique, mvpConsumer).length, 1);
});

const escapeSpellings = ["\\8", "\\9", "\\unicode", "\\xG0", "\\u{110000}"];
const adversarialText = '\uFEFF' + [
  'import { Hson, type HsonData, type HsonDocument, type JsonFromSchema } from "hson-live";',
  'const S = Hson.schema`<hson:schema:data <object <\'name\' <string>>>>`;',
  'const Doc = Hson.schema`<hson:schema:document any>`;',
  'declare const dynamic: string;',
  'const unused: HsonData<typeof S> = Hson.data`<name ${(() => {\r\n// @hson-expect-error HSON_NUMBER_LEADING_PLUS\r\nreturn "Ada";\r\n})()}>`;',
  'const nested: HsonData<typeof S> = Hson.data`<name ${Hson.data.parse`+1`}>`;',
  'const ownSyntax: HsonData<typeof S> = Hson.data`+1 ${missing}`;',
  ...escapeSpellings.map((escape, index) => `const escape${index}: HsonData<typeof S> = Hson.data\`// ${escape}\r\n<name "Ada">\`;`),
  'const escapedDoc: HsonDocument<typeof Doc> = Hson.document`// \\9\r\n<main/>`;',
  'const valid: HsonData<typeof S> = Hson.data`<name "Ada">`;',
  'const raw: HsonData<typeof S> = Hson.data`<name "\\\\n">`;',
  'const validComment: HsonData<typeof S> = Hson.data`// \\n \\u0041 \\0\r\n<name "Ada">`;',
  'const outer: HsonData<typeof S> = Hson.data`<name ${dynamic}>`;',
  'const partial: HsonData<typeof S> = Hson.data`<name "A${dynamic}a">`;',
  'const unrelated: number = "wrong";',
  'const field: JsonFromSchema<typeof S> = { name: 37 };',
].join('\r\n');
with_program(mvpConfig, new Map([[mvpConsumer, adversarialText]]), (adversarial) => {
  const adversarialSource = adversarial.getSourceFile(mvpConsumer)!;
  const rangeNames = (includeFailures: boolean) => assignment_ranges(ts, adversarial, mvpConsumer, evidence.get(adversarial), includeFailures)
    .map(range => ({ name: adversarialSource.text.slice(range.start, range.end), failed: range.failed === true }));
  assert.deepEqual(rangeNames(false), ["valid", "raw", "validComment"].map(name => ({ name, failed: false })),
    "Only actually admitted, substitution-free candidates receive verified proof");
  assert.deepEqual(rangeNames(true).filter(range => range.failed).map(range => range.name), ["ownSyntax", ...escapeSpellings.map((_, index) => `escape${index}`)],
    "Only the assigned template's admission failures permit proof-only filtering");
  const adversarialErrors = filter_verified_schema_assignment_diagnostics(schema_assignment_errors(adversarial, mvpConsumer),
    assignment_ranges(ts, adversarial, mvpConsumer, evidence.get(adversarial), true));
  assert.deepEqual(adversarialErrors.map(error => adversarialSource.text.slice(error.start, error.start! + error.length!)), ["unused", "nested", "escapedDoc", "outer", "partial", "unrelated", "name"]);
});
const authoring = produce_document_diagnostics({ fileName: mvpConsumer, text: adversarialText, languageId: "typescript" });
assert.equal(authoring.filter(issue => issue.code === "HSON_TAGGED_TEMPLATE_REQUIRED").length, escapeSpellings.length + 1);
assert.ok(authoring.some(issue => issue.code === "HSON_EXPECT_ERROR_UNUSED"));
for (const issue of authoring.filter(issue => issue.code === "HSON_TAGGED_TEMPLATE_REQUIRED")) {
  assert.equal(adversarialText.slice(issue.range.start, issue.range.end).startsWith("// \\"), true);
}
with_program(mvpConfig, new Map([[mvpConsumer,
  adversarialText.replace('Hson.schema`<hson:schema:data', 'Hson.schema`// \\8\r\n<hson:schema:data')]]), (invalidProducer) => {
  assert.equal(verified_schema_assignment_ranges(ts, invalidProducer, mvpConsumer).length, 0, "Rejected Schema tagged admission cannot establish assignment proof either");
});

// Use TypeScript's tagged-expression OptionalChain flag for both consumers and
// producers. Parentheses around the expression preserve the syntax violation;
// parentheses around only the tag end the chain and are valid JS syntax.
for (const member of ["data", "schema"]) for (const tag of [`Hson?.${member}`, `Hson.${member}?.`]) for (const parenthesized of [false, true]) {
  const schema = '<hson:schema:data <object <\'name\' <string>>>>';
  const template = `${tag}\`${member === "schema" ? schema : '<name "Ada">'}\``;
  const initializer = parenthesized ? `(${template})` : template;
  const source = 'import { Hson, type HsonData } from "hson-live";\r\n'
    + (member === "schema" ? `const S = ${initializer};\r\nconst value: HsonData<typeof S> = Hson.data\`<name "Ada">\`;`
      : `const S = Hson.schema\`${schema}\`;\r\nconst value: HsonData<typeof S> = ${initializer};`);
  with_program(mvpConfig, new Map([[mvpConsumer, source]]), (program) => {
    assert.equal(assignment_ranges(ts, program, mvpConsumer, evidence.get(program)).length, 0, source);
    assert.equal(assignment_ranges(ts, program, mvpConsumer, evidence.get(program), true).length, 0, "Optional chains cannot establish filtering evidence either");
    assert.equal(program.getSemanticDiagnostics(program.getSourceFile(mvpConsumer)).filter(error => error.code === 1358).length, 1, source);
  });
  const repaired = source.replace("Hson?.", "Hson.").replace("?.`", "`");
  with_program(mvpConfig, new Map([[mvpConsumer, repaired]]), (valid) => {
    assert.equal(assignment_ranges(ts, valid, mvpConsumer, evidence.get(valid)).length, parenthesized ? 0 : 1,
      "Removing the chain restores the existing direct-template proof boundary");
    assert.equal(valid.getSemanticDiagnostics(valid.getSourceFile(mvpConsumer)).filter(error => error.code === 1358).length, 0);
  });
}
for (const parenthesizedTag of [
  'import { Hson, type HsonData } from "hson-live";\r\nconst S = Hson.schema`<hson:schema:data <object <\'name\' <string>>>>`;\r\nconst value: HsonData<typeof S> = (Hson?.data)`<name "Ada">`;',
  'import { Hson, type HsonData } from "hson-live";\r\nconst S = (Hson?.schema)`<hson:schema:data <object <\'name\' <string>>>>`;\r\nconst value: HsonData<typeof S> = Hson.data`<name "Ada">`;',
]) {
  with_program(mvpConfig, new Map([[mvpConsumer, parenthesizedTag]]), (validParenthesizedTag) => {
    assert.equal(validParenthesizedTag.getSemanticDiagnostics(validParenthesizedTag.getSourceFile(mvpConsumer)).filter(error => error.code === 1358).length, 0);
    assert.equal(assignment_ranges(ts, validParenthesizedTag, mvpConsumer, evidence.get(validParenthesizedTag)).length, 0,
      "A valid parenthesized tag retains the existing conservative proof boundary");
  });
}

// D4c static evaluation uses value semantics and the official producer binding.
{
  const source = [
    'import { Hson, hsonLiveMap } from "hson-live";',
    'const NumberValue = Hson.schema`<hson:schema:data <defs <\'Value\' <number>>> <ref "Value">>`;',
    'NumberValue.certify("42");',
    'NumberValue.certify(Hson.data.from("42"));',
    'NumberValue.certify(Hson.data.fromSource("42"));',
    'NumberValue.certify(Hson.data`42`);',
    'NumberValue.certify(Hson.data.parse`42`);',
    'hsonLiveMap.fromLibraries({ literal: { json: Hson.data`42`, schema: NumberValue }, parsed: { hson: Hson.data`42`, schema: NumberValue } });',
    'NumberValue.certify(Hson.canonical`42`);',
    'const exact = Hson.data.fromSource("42");',
    'NumberValue.certify(exact);',
    'hsonLiveMap.fromLibraries({ value: { json: exact, schema: NumberValue } });',
    'declare function unknownValue(): unknown;',
    'NumberValue.certify(unknownValue());',
    'function shadow(Hson: { data: { fromSource(source: string): unknown } }) { NumberValue.certify(Hson.data.fromSource("42")); }',
  ].join('\n');
  with_program(mvpConfig, new Map([[mvpConsumer, source]]), (program) => {
    const diagnostics = static_schema_candidate_diagnostics(ts, authoredPrograms.get(program)!).filter(entry => entry.file === mvpConsumer);
    assert.deepEqual(diagnostics.map(entry => source.slice(entry.start, entry.end)), ['"42"', 'Hson.data.from("42")', 'Hson.data`42`', 'Hson.data`42`', 'Hson.canonical`42`']);
    assert.deepEqual(diagnostics.map(entry => entry.code), ["TYPE_MISMATCH", "TYPE_MISMATCH", "TYPE_MISMATCH", "HSON_LIBRARY_JSON_SOURCE", "TYPE_MISMATCH"]);
  });
}

// Native carrier conversion must use the same mutation boundary as direct Data.
{
  const source = [
    'import { Hson } from "hson-live";',
    'const S = Hson.schema`<hson:schema:data <object <\'n\' <number>>>>`;',
    'const A = Hson.schema`<hson:schema:data <defs <\'Numbers\' <array <number>>>> <ref "Numbers">>`;',
    'const value: { n: string | number } = { n: "before" }; value.n = 1;',
    'S.certify(Hson.data.from(value));',
    'const array: (string | number)[] = ["before"]; array[0] = 1;',
    'A.certify(Hson.data.from(array));',
    'const appended: (string | number)[] = ["before"]; appended.splice(0, 1, 1);',
    'A.certify(Hson.data.from(appended));',
    'const unchanged = { n: "invalid" }; S.certify(Hson.data.from(unchanged));',
    'const unchangedArray = ["invalid"]; A.certify(Hson.data.from(unchangedArray));',
    'S.certify(Hson.data.from({ n: 1 })); A.certify(Hson.data.from([1]));',
    'S.certify(Hson.data.parse`<n 1>`); S.certify(Hson.data.parse("<n 1>"));',
    "S.certify(Hson.data.fromSource('{\"n\":1}'));",
    'S.certify(Hson.data.parse`<n "invalid">`);',
    "S.certify(Hson.data.parse('<n \"invalid\">'));",
    "S.certify(Hson.data.fromSource('{\"n\":\"invalid\"}'));",
    'S.certify(Hson.data.from("<n 1>"));',
  ].join('\n');
  with_program(mvpConfig, new Map([[mvpConsumer, source]]), (program) => {
    const diagnostics = static_schema_candidate_diagnostics(ts, authoredPrograms.get(program)!).filter(entry => entry.file === mvpConsumer);
    assert.deepEqual(diagnostics.map(entry => source.slice(entry.start, entry.end)), [
      'Hson.data.from(unchanged)', 'Hson.data.from(unchangedArray)', '"invalid"',
      "'<n \"invalid\">'", "Hson.data.fromSource('{\"n\":\"invalid\"}')", 'Hson.data.from("<n 1>")',
    ]);
    assert.ok(diagnostics.every(entry => entry.code === "TYPE_MISMATCH"));
  });
}

const failedRange = [{ start: 10, end: 15, failed: true as const }];
with_program(mvpConfig, new Map([[mvpConsumer, [
  'import { Hson, type HsonData, type HsonDataValue } from "hson-live";',
  'const S = Hson.schema`<hson:schema:data <object <\'name\' <string>>>>`;',
  'const source: HsonData<typeof S> = Hson.data`<name "Ada">`;',
  'const exact: HsonDataValue<typeof S> = Hson.data.parse`<name "Ada">`;',
  'const wrongValue: HsonDataValue<typeof S> = Hson.data`<name "Ada">`;',
  'const wrongSource: HsonData<typeof S> = Hson.data.parse`<name "Ada">`;',
].join('\n')]]), (program) => {
  assert.equal(verified_schema_assignment_ranges(ts, program, mvpConsumer).length, 2);
  const retained = filtered_schema_assignment_errors(program, mvpConsumer);
  assert.equal(retained.length, 2);
  assert.ok(retained.every(error => error.code === 2322 || error.code === 2740));
});

with_program(mvpConfig, new Map([[mvpConsumer, [
  'import { Hson, type JsonFromSchema } from "hson-live";',
  'const S = Hson.schema`<hson:schema:data <object <\'name\' <string>>>>`;',
  'const projected: JsonFromSchema<typeof S> = Hson.data.parse`<name "Ada">`;',
].join('\n')]]), (program) => {
  const diagnostics = static_schema_candidate_diagnostics(ts, authoredPrograms.get(program)!).filter(entry => entry.file === mvpConsumer);
  assert.deepEqual(diagnostics.map(entry => entry.code), ["HSON_PROJECTED_VALUE_ANNOTATION"]);
  assert.match(diagnostics[0]!.message, /Hson\.data\.parse.*exact HsonDataValue.*For exact Data, use HsonDataValue<typeof S>/);
});

with_program(mvpConfig, new Map([[mvpConsumer, [
  'import { Hson, hsonLiveMap, type HsonData } from "hson-live";',
  'const source = Hson.data`<a 1>`; const widened: string = source;',
  'declare const branded: HsonData; declare const ordinary: string;',
  'hsonLiveMap.fromLibraries({ direct: { json: Hson.data`<a 1>` }, variable: { json: source }, typed: { json: branded }, widened: { json: widened } });',
  'const map = hsonLiveMap.fromLibraries({ literal: { json: "<a 1>" }, ordinary: { json: ordinary }, native: { json: { source } }, array: { json: [source] }, parsed: { hson: source }, exact: { json: Hson.data.parse(source) } });',
  'map.addLibraries({ next: { json: source } });',
  'const locus = hsonLiveMap.locus.create({ wrong: { json: source } }, { local: [{ name: "seed", initializer: { json: source } }] });',
  'hsonLiveMap.locus.resume({ wrong: { json: source } }, {} as never);',
  'const valid = hsonLiveMap.locus.create({ state: { json: true } }); valid.admit({ next: { json: source } });',
].join('\n')]]), (program) => {
  const diagnostics = static_schema_candidate_diagnostics(ts, authoredPrograms.get(program)!).filter(entry => entry.file === mvpConsumer);
  assert.equal(diagnostics.length, 9);
  assert.ok(diagnostics.every(entry => entry.code === "HSON_LIBRARY_JSON_SOURCE"));
});

const schemaProof: ts.DiagnosticMessageChain = { messageText: "Types of property '[HSON_SCHEMA_PROOF]' are incompatible.", category: ts.DiagnosticCategory.Error, code: 2326 };
const assignment = (messageText: string | ts.DiagnosticMessageChain): ts.Diagnostic => ({ file: undefined, start: 10, length: 3, category: ts.DiagnosticCategory.Error, code: 2322, messageText });
assert.equal(filter_verified_schema_assignment_diagnostics([assignment(schemaProof)], failedRange).length, 0);
const nestedProof: ts.DiagnosticMessageChain = { messageText: "The types of '[HSON_SCHEMA_PROOF][HSON_SCHEMA_EVIDENCE].value' are incompatible between these types.", category: ts.DiagnosticCategory.Error, code: 2200 };
assert.equal(filter_verified_schema_assignment_diagnostics([assignment(nestedProof)], failedRange).length, 0);
assert.equal(filter_verified_schema_assignment_diagnostics([assignment(nestedProof)], []).length, 1, "Message spelling alone is not evidence");
const carrierProof: ts.DiagnosticMessageChain = {
  messageText: 'Type \'HsonDataValue<HsonSchema<unknown, "data", unknown>>\' is not assignable to type \'HsonDataValue<HsonSchema<{ name: string }, "data", unique symbol>>\'.',
  category: ts.DiagnosticCategory.Error, code: 2322,
  next: [{ messageText: 'Type \'HsonSchema<unknown, "data", unknown>\' is not assignable to type \'HsonSchema<{ name: string }, "data", unique symbol>\'.', category: ts.DiagnosticCategory.Error, code: 2322,
    next: [{ messageText: "Type 'unknown' is not assignable to type '{ name: string }'.", category: ts.DiagnosticCategory.Error, code: 2322 }] }],
};
assert.equal(filter_verified_schema_assignment_diagnostics([assignment(carrierProof)], failedRange).length, 0);
assert.equal(filter_verified_schema_assignment_diagnostics([assignment({ ...carrierProof, messageText: 'Type \'HsonDataValue<HsonSchema<unknown, "data", unknown>>\' is not assignable to type \'Imported\'.' })], failedRange).length, 0, "Transparent proof aliases retain their verified identity");
assert.equal(filter_verified_schema_assignment_diagnostics([assignment(carrierProof)], []).length, 1, "Carrier spelling alone is not proof");
assert.equal(filter_verified_schema_assignment_diagnostics([assignment({ ...carrierProof, next: [...carrierProof.next!, { messageText: "Other property failure", category: ts.DiagnosticCategory.Error, code: 2326 }] })], failedRange).length, 1, "Unrelated carrier incompatibility remains visible");
assert.equal(filter_verified_schema_assignment_diagnostics([assignment({ ...nestedProof, messageText: "The types of 'other[HSON_SCHEMA_PROOF].value' are incompatible between these types." })], failedRange).length, 1);
assert.equal(filter_verified_schema_assignment_diagnostics([assignment({ messageText: "Assignment failure", category: ts.DiagnosticCategory.Error, code: 2322, next: [nestedProof, { messageText: "Other property failure", category: ts.DiagnosticCategory.Error, code: 2326 }] })], failedRange).length, 1);
assert.equal(filter_verified_schema_assignment_diagnostics([assignment("Unrelated assignment failure")], failedRange).length, 1);
assert.equal(filter_verified_schema_assignment_diagnostics([assignment({ messageText: "Assignment failure", category: ts.DiagnosticCategory.Error, code: 2322, next: [schemaProof, { messageText: "Property other is incompatible", category: ts.DiagnosticCategory.Error, code: 2326 }] })], failedRange).length, 1);
console.log(JSON.stringify({ schemaEditorProofAcceptance: "ok", aliasForms: 9, targetedDiagnosticKinds: 2 }));

/** Each proof owns both compiler services only for its assertion scope. */
function with_program(configPath: string, replacements: ReadonlyMap<string, string>, run: (program: ts.Program) => void): void {
  const read = ts.readConfigFile(configPath, ts.sys.readFile);
  if (read.error !== undefined) throw new Error(ts.flattenDiagnosticMessageText(read.error.messageText, "\n"));
  const parsed = ts.parseJsonConfigFileContent(read.config, ts.sys, dirname(configPath), undefined, configPath);
  if (parsed.errors.length > 0) throw new Error(parsed.errors.map((entry) => ts.flattenDiagnosticMessageText(entry.messageText, "\n")).join("\n"));
  const host: ts.LanguageServiceHost = {
    getCompilationSettings: () => parsed.options, getScriptFileNames: () => parsed.fileNames,
    getScriptVersion: () => "0", getCurrentDirectory: () => dirname(configPath),
    getDefaultLibFileName: ts.getDefaultLibFilePath,
    getScriptSnapshot: file => {
      const text = replacements.get(resolve(file)) ?? ts.sys.readFile(file);
      return text === undefined ? undefined : ts.ScriptSnapshot.fromString(text);
    },
    fileExists: ts.sys.fileExists, readFile: ts.sys.readFile, readDirectory: ts.sys.readDirectory,
  };
  const view = install_live_schema_view(ts, host, configPath);
  let service: ts.LanguageService | undefined;
  let program: ts.Program | undefined;
  try {
    view.refresh();
    const original = host.getScriptSnapshot;
    host.getScriptSnapshot = file => {
      // Authored replacements feed the view; only evidence tampering bypasses it.
      const text = file.includes("/.hson/") ? replacements.get(resolve(file)) : undefined;
      return text === undefined ? original(file) : ts.ScriptSnapshot.fromString(text);
    };
    service = ts.createLanguageService(host);
    program = service.getProgram()!;
    evidence.set(program, view.evidence_file);
    authoredPrograms.set(program, view.authoredService.getProgram()!);
    run(program);
  } finally {
    if (program !== undefined) { evidence.delete(program); authoredPrograms.delete(program); }
    service?.dispose();
    view.dispose();
  }
}

function verified_schema_assignment_ranges(typescript: typeof ts, program: ts.Program, file: string) {
  return assignment_ranges(typescript, program, file, evidence.get(program));
}

function schema_assignment_errors(program: ts.Program, fileName: string): readonly ts.Diagnostic[] {
  return ts.getPreEmitDiagnostics(program, program.getSourceFile(fileName)).filter((diagnostic) => (diagnostic.code === 2322 || diagnostic.code === 2740) && diagnostic.file?.fileName === fileName);
}

function filtered_schema_assignment_errors(program: ts.Program, fileName: string): readonly ts.Diagnostic[] {
  const diagnostics = schema_assignment_errors(program, fileName);
  return filter_verified_schema_assignment_diagnostics(diagnostics, verified_schema_assignment_ranges(ts, program, fileName));
}
  testEvents.case_end(editorProofCase, "pass");
  testEvents.terminal("pass");
} catch (error) {
  const message = error instanceof Error ? error.message : "Check failed.";
  testEvents.diagnostic(editorProofCase, "assertion", message.slice(0, 1_000));
  testEvents.case_end(editorProofCase, "fail");
  testEvents.terminal("fail");
  throw error;
}
