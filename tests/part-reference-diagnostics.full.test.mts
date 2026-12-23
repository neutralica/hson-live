import { presence_hover, presence_work } from "../src/internal/editor-introspection/presence-source.ts";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import ts from "typescript";
import { tmpdir } from "node:os";
import { static_part_reference_diagnostics, static_schema_candidate_diagnostics } from "../src/internal/hson-schema/candidate-diagnostics.ts";
import { collect_part_source_facts } from "../src/internal/hson-schema/part-source.ts";
import { inspect_schema_data } from "../src/internal/hson-schema/data-projection.ts";
import { install_live_schema_view } from "../editors/vscode-hson/src/schema-editor-view.ts";
import { create_schema_language_service } from "../editors/vscode-hson/src/schema-language-service.ts";
import { HsonEditorCompletionCache } from "../editors/vscode-hson/src/editor-completion.ts";
import { produce_document_diagnostics } from "../editors/vscode-hson/src/document-diagnostics.ts";
import { Hson } from "../src/hson-authoring.ts";
import { hsonLiveMap } from "../src/api/livemap/livemap.facade.ts";
import type { LiveMapPartsLibraryInput } from "../src/types/livemap.types.ts";
import { forwarding_fixture } from "./fixtures/part-forwarding-cases.mts";
import { part_data_contexts } from "../src/internal/editor-introspection/part-data-evidence.ts";
import { inferred_part_argument_hover } from "../src/internal/editor-introspection/part-kind-hover.ts";
import { part_definition_targets } from "../src/internal/editor-introspection/part-definition-target.ts";
import { hson_source_syntactic_eligibility, selected_hson_value_declaration } from "../src/internal/embedded-hson/discover-hson-tagged-templates.ts";
import { imported_part_write_cases, part_write_target_cases } from "./fixtures/part-write-target-cases.mts";
import { create_test_event_emitter } from "./test-events.mjs";


const events = create_test_event_emitter("part-reference-diagnostics", undefined, import.meta.url);
function check(name: string, run: () => void): void {
  events.case_begin(name, name);
  try { run(); events.case_end(name, "pass"); }
  catch (error) { events.diagnostic(name, "assertion", String(error)); events.case_end(name, "fail"); events.terminal("fail"); throw error; }
}
const root = resolve(import.meta.dirname, "..");
const directory = mkdtempSync(join(tmpdir(), "part-reference-diagnostics-"));
process.once("exit", () => rmSync(directory, { recursive: true, force: true }));
writeFileSync(join(directory, "package.json"), '{"type":"module"}');
const files = new Map<string, string>();
const versions = new Map<string, string>();
let revision = 0;
const file = (name: string) => join(directory, name);
const edit = (name: string, text: string) => {
  const path = file(name);
  files.set(path, text);
  versions.set(path, String(++revision));
};
const remove = (name: string) => {
  const path = file(name);
  files.delete(path);
  versions.set(path, String(++revision));
};
let options: ts.CompilerOptions = { strict: true, allowJs: true, target: ts.ScriptTarget.ESNext, module: ts.ModuleKind.NodeNext,
  moduleResolution: ts.ModuleResolutionKind.NodeNext, skipLibCheck: true, noEmit: true, types: [], baseUrl: root,
  paths: { "hson-live": ["src/index.ts"], "hson-live/hson": ["src/hson-authoring.ts"], "hson-live/livemap": ["src/api/livemap/index.ts"],
    "hson-live/livehost": ["src/api/livehost/index.ts"] } };
const host: ts.LanguageServiceHost = {
  getCompilationSettings: () => options, getScriptFileNames: () => [...files.keys()], getProjectVersion: () => String(revision),
  // Fixture buffers change independently; disk dependencies stay unchanged in this suite.
  getScriptVersion: path => versions.get(path) ?? "0", getScriptSnapshot: path => {
    const text = files.get(path) ?? ts.sys.readFile(path); return text === undefined ? undefined : ts.ScriptSnapshot.fromString(text);
  }, getCurrentDirectory: () => directory, getDefaultLibFileName: ts.getDefaultLibFilePath,
  fileExists: path => files.has(path) || ts.sys.fileExists(path), readFile: path => files.get(path) ?? ts.sys.readFile(path),
  directoryExists: ts.sys.directoryExists, getDirectories: ts.sys.getDirectories, readDirectory: ts.sys.readDirectory,
};
const service = ts.createLanguageService(host);
const imports = 'import { Hson, hson, hsonLiveMap as maps } from "hson-live";\n'
  + 'declare const dynamic: any, condition: boolean, key: string;\n';
const parts = '{ heading: { document: Hson.document`<hson:part:h1 title="%{Title-Case}" "%{content}"/>` }, plain: { document: "<hson:part:p/>" } }';
function application(body: string, collection = parts, constructor = 'maps.create'): string {
  return imports + 'const page = Hson.document`' + body + '`;\nconst loc = ' + constructor
    + '({ page: { document: page }, components: { parts: ' + collection + ' } });';
}
function inspect(text: string) {
  edit("app.ts", text);
  const program = service.getProgram()!, facts = collect_part_source_facts(ts, program);
  const certainty = facts.documents.map(document => [document.admission, document.parameterCompleteness,
    document.receivers.map(receiver => receiver.certainty)]);
  const diagnostics = static_part_reference_diagnostics(facts);
  assert.deepEqual(facts.documents.map(document => [document.admission, document.parameterCompleteness,
    document.receivers.map(receiver => receiver.certainty)]), certainty, "diagnostics never change source-fact certainty");
  assert.deepEqual(static_part_reference_diagnostics(facts), diagnostics, "repeat queries are stable");
  assert.equal(new Set(diagnostics.map(diagnostic => JSON.stringify(diagnostic))).size, diagnostics.length);
  return { text, program, facts, diagnostics, codes: diagnostics.map(diagnostic => diagnostic.code),
    slices: diagnostics.map(diagnostic => program.getSourceFile(diagnostic.file)!.text.slice(diagnostic.start, diagnostic.end)) };
}
const valid = '<hson-part lib=components lib:at=heading :content:str="Hello" :Title-Case:str="Title"/>';
const missingLibrary = '<hson-part lib=absent lib:at=heading/>';
const missingMember = '<hson-part lib=components lib:at=absent/>';
check('inferred typed lexical sends use the source binding in production diagnostics', () => {
  const collection = '{parent:Hson.part`<hson:part:section arr:allSpecs=%specs <hson-part lib:at=child :allRecipes=^allSpecs/>/>'
    + '`,child:Hson.part`<hson:part:p arr:recipes=%allRecipes "ready"/>`}';
  const result = inspect(application('<hson-part lib:at=components/parent :specs:arr={«»}/>', collection));
  assert.deepEqual(result.codes, []);
  const parent = result.facts.documents.find(document => document.connectors.some(connector =>
    connector.attributes.some(attribute => attribute.name === ':allRecipes')))!;
  const use = parent.bindingSources?.references.find(reference => reference.reference.name === 'allSpecs');
  assert.equal(use?.declaration?.kind, 'arr');
  assert.equal(result.text.slice(use!.root.start, use!.root.end), 'allSpecs');
  const hover = inferred_part_argument_hover(result.facts, file('app.ts'), result.text.indexOf(':allRecipes=') + 2);
  assert.match(hover?.text ?? '', /allRecipes: arr/);
  assert.match(hover?.text ?? '', /does not establish presence/);
});
check('typed Part literals and unused declarations agree with production admission', () => {
  const good = '<hson:part:p str:text="foo" num:zero=-0 bool:flag=false "^{text}:^{zero}:^{flag}"/>';
  const collection = (body: string) => '{p:{document:Hson.document`' + body + '`}}';
  assert.deepEqual(inspect(application('<hson-part lib:at=components/p/>', collection(good))).codes, []);
  assert.deepEqual(inspect(application('<hson-part lib:at=components/p/>', collection('<hson:part:p str:unused="ok"/>'))).codes, []);
  const bad = inspect(application('<hson-part lib:at=components/p/>', collection('<hson:part:p num:count="16" "^{count}"/>')));
  assert.ok(bad.diagnostics.some(issue => issue.code === 'HSON_PART_REFERENCE_INVALID'));
});
check('quoted structured operands retain their string kind in diagnostics', () => {
  const definition = '{p:{document:Hson.document`<hson:part:p obj:item=%{item} "^{item.label}"/>`}}';
  const quoted = inspect(application('<hson-part lib:at=components/p :item:obj="{}"/>', definition));
  assert.ok(quoted.codes.includes('HSON_PART_DATA_INVALID'));
  assert.deepEqual(inspect(application('<hson-part lib:at=components/p :item:obj={<label "ready">}/>', definition)).codes, []);
});
check('braced static evidence is qualified before iterator analysis', () => {
  const array = '{p:{document:Hson.document`<hson:part:ul arr:items=%{incoming} <li for:item=^{items} "^{item}"/>/>`}}';
  const object = '{p:{document:Hson.document`<hson:part:ul obj:items=%{incoming} <li per:key:value=^{items} "^{key}"/>/>`}}';
  for (const [definition, operand] of [[array, ':incoming:arr={<k 1>}'], [object, ':incoming:obj={«»}']] as const) {
    const result = inspect(application(`<hson-part lib:at=components/p ${operand}/>`, definition));
    assert.ok(result.codes.includes('HSON_PART_DATA_INVALID'));
    assert.ok(!result.codes.includes('HSON_PART_REFERENCE_INVALID'));
  }
});
check('optional local initialization is recognized without Schema evidence', () => {
  const definition = '{p:{document:Hson.document`<hson:part:p data:spec=%{spec} str:expiry=^{spec.expiry?} <span part:optional "^{expiry}"/>/>`}}';
  const result = inspect(application('<hson-part lib:at=components/p :spec:data={<>}/>', definition));
  assert.deepEqual(result.codes, []);
});
check('lexical fallback is admitted and keeps the local binding', () => {
  const definition = '{p:{document:Hson.document`<hson:part:p data:spec=%{spec} str:expiry=^{spec.expiry OR ""} "^{expiry}"/>`}}';
  assert.deepEqual(inspect(application('<hson-part lib:at=components/p :spec:data={<>}/>', definition)).codes, []);
});
check("typed Part scalar facts distinguish literals from references and report exact source ranges", () => {
  const collection = (body: string) => '{x:{document:Hson.document`' + body + '`}}';
  const receiver = '<hson:part:p num:n=%{value} str:s=%{text} "^{s}:^{n}"/>';
  const call = (fields: string) => '<hson-part lib:at=components/x ' + fields + '/>';
  const good = inspect(application(call(String.raw`:value:num=-0 :text:str="\u0025{literal}"`), collection(receiver)));
  assert.deepEqual(good.codes, []);
  const selected = good.facts.documents.find(document => document.connectors.length > 0)!;
  assert.equal(selected.connectors[0]!.attributes.find(field => field.name === ':text:str')?.value, '%{literal}');
  const definition = good.facts.documents.find(document => document.receivingDeclarations.length > 0)!;
  assert.deepEqual([...definition.signature!.parameters], [['value', 'num'], ['text', 'str']]);
  const count = definition.bindingSources?.references.find(use => use.reference.reference === 'n' && use.reference.namespace === 'local');
  assert.equal(count?.declaration?.kind, 'num');
  assert.equal(good.text.slice(count?.location.start, count?.location.end), '^{n}');
  assert.equal(good.text.slice(count?.declaration?.location.start, count?.declaration?.location.end), 'n');
  for (const [fields, range, wording] of [
    [':value:num=1e309 :text:str="ok"', '1e309', /bare finite number/],
    [':value:num="1^{n}" :text:str="ok"', '"1^{n}"', /bare finite number/],
    [':value:str="1" :text:str="ok"', ':value:str', /requires num .*supplied str/],
    [':value:bool="1" :text:str="ok"', '"1"', /Boolean/],
  ] as const) {
    const bad = inspect(application(call(fields), collection(receiver)));
    const i = bad.diagnostics.findIndex(diagnostic => diagnostic.code === 'HSON_PART_ARGUMENT_INVALID' && wording.test(diagnostic.message));
    assert.ok(i >= 0, JSON.stringify(bad.diagnostics));
    assert.equal(bad.slices[i], range);
  }
  const ordinary = inspect(application('<main/>', collection('<hson:part:p hx:label=%{label} hx:num=%{label} "ok"/>')));
  assert.deepEqual(ordinary.diagnostics, []);
  assert.deepEqual([...ordinary.facts.documents.find(document => document.signature)?.signature?.parameters ?? []], [['label', 'scalar']]);
  const malformed = inspect(application('<main/>', collection('<hson:part:p num:n="5" "ok"/>')));
  assert.ok(malformed.diagnostics.some((diagnostic, i) => /requires a compatible num operand/.test(diagnostic.message) && malformed.slices[i] === '"5"'));
  const body = '<hson:part:p str:s=%{text} <hson-part lib:at=leaf :value:num=^{s}/>/>';
  const mismatch = inspect(application('<main/>', collection(body)));
  const i = mismatch.diagnostics.findIndex(diagnostic => /local s is declared str/.test(diagnostic.message));
  assert.ok(i >= 0);
  assert.equal(mismatch.slices[i], '^{s}');
  assert.equal(mismatch.text.slice(mismatch.diagnostics[i]!.related?.[0]?.start, mismatch.diagnostics[i]!.related?.[0]?.end), 's');

  const wrongWrite = inspect(application('<main/>', collection(receiver)) + '\nloc.parts.components.x.write({ value: "5", text: 5 });');
  const writes = static_part_reference_diagnostics(wrongWrite.facts, ts, wrongWrite.program.getTypeChecker());
  assert.deepEqual(writes.map(issue => wrongWrite.text.slice(issue.start, issue.end)), ['"5"', '5']);
  assert.deepEqual(static_schema_candidate_diagnostics(ts, wrongWrite.program), [], 'Part editor checks do not become Schema CLI policy');
  const annotated = inspect(application('<main/>', collection(receiver))
    + '\nconst n: {} = 5; const s: String = "hello";'
    + '\ndeclare const invalid: boolean | string;'
    + '\nloc.parts.components.x.write({ value: n, text: s });'
    + '\nloc.parts.components.x.write({ value: invalid, text: s });');
  const annotatedWrites = static_part_reference_diagnostics(annotated.facts, ts, annotated.program.getTypeChecker());
  assert.deepEqual(annotatedWrites.map(issue => annotated.text.slice(issue.start, issue.end)), ['invalid']);
});

check("numeric Part template slots report the rejected substitution", () => {
  const body = '<hson-part lib:at=components/x :text:str="prefix ${true}" :value:num="${5}"/>';
  const text = application(body);
  const diagnostics = produce_document_diagnostics({ fileName: file('app.ts'), text, languageId: 'typescript' });
  assert.deepEqual(diagnostics.map(issue => [issue.code, issue.precision, text.slice(issue.range.start, issue.range.end)]),
    [['HSON_PART_ARGUMENT_INVALID', 'exact', '${5}']]);
  assert.match(diagnostics[0]!.message, /does not accept quoted template interpolation/);
});

check("qualified selector diagnostics share runtime coordinates and original value locations", () => {
  assert.deepEqual(inspect(application(valid.replace('lib=components lib:at=heading', 'lib:at=components/heading'))).codes, []);
  for (const selector of ['/heading', 'components/', 'components//heading', 'components/heading/extra']) {
    const result = inspect(application(`<hson-part lib:at=${selector}/>`));
    assert.deepEqual(result.codes, ['HSON_PART_COORDINATES_INVALID']);
    assert.deepEqual(result.slices, [selector]);
  }
  for (const selector of ['/', '//']) {
    const text = application(`<hson-part lib:at=${selector}/>`);
    assert.ok(produce_document_diagnostics({fileName: file('app.ts'), text, languageId: 'typescript'}).length > 0);
  }
  for (const body of ['<hson-part/>', '<hson-part lib:at=heading/>', '<hson-part lib=components/>', '<hson-part lib=components lib:at=components/heading/>']) {
    assert.deepEqual(inspect(application(body)).codes, ['HSON_PART_COORDINATES_INVALID']);
  }
  const missing = inspect(application('<hson-part lib:at=components/absent/>'));
  assert.deepEqual(missing.codes, ['HSON_PART_MEMBER_UNKNOWN']);
  assert.deepEqual(missing.slices, ['components/absent']);
  const escaped = inspect(application(String.raw`<hson-part lib:at=components\u002fabsent/>`));
  assert.deepEqual(escaped.codes, ['HSON_PART_COORDINATES_INVALID']);
  assert.ok(escaped.slices[0]?.endsWith(String.raw`components\u002fabsent`));
  assert.deepEqual(inspect(application('<hson-part lib:at=absent/heading/>')).codes, ['HSON_PART_LIBRARY_UNKNOWN']);
  assert.match(inspect(application('<hson-part lib:at="components/heading"/>')).diagnostics[0]!.message, /written bare/);
  const quotedReference = inspect(application('<hson-part lib:at="^member"/>'));
  assert.deepEqual(quotedReference.codes, ['HSON_PART_COORDINATES_INVALID']);
  assert.match(quotedReference.diagnostics[0]!.message, /written bare/);
  const retired = inspect(application('<hson-part at=components/heading/>'));
  assert.deepEqual(retired.codes, ['HSON_PART_COORDINATES_INVALID']);
  assert.deepEqual(retired.slices, ['at']);
  assert.match(retired.diagnostics[0]!.message, /retired/);
  for (const selector of ['${dynamic}', '${dynamic}/heading']) {
    const combined = inspect(application(`<main <hson-part lib:at=${selector}/> <hson-part lib:at=components/absent/>/>`));
    assert.deepEqual(combined.codes, ['HSON_PART_MEMBER_UNKNOWN']);
    assert.deepEqual(combined.slices, ['components/absent']);
  }
  assert.deepEqual(inspect(application('<hson-part lib:at=components/${dynamic}/>')).codes, []);
});

check("reserved Part metadata diagnostics retain the exact name", () => {
  for (const name of ['part:', 'part:unknown']) {
    const result = inspect(application(`<span ${name} optional/>`));
    assert.deepEqual(result.codes, ['HSON_SYSTEM_ATTRIBUTE_INVALID']);
    assert.deepEqual(result.slices, [name]);
  }
  for (const name of ['metadata:row', 'foo:part:optional', 'particle:optional']) {
    assert.deepEqual(inspect(application(`<span ${name}/>`)).codes, []);
  }
});

check("missing Library diagnostics distinguish Part, ordinary Document and unknown receiving contexts", () => {
  const source = '<hson:part:main <hson-part lib:at=plain/>/>';
  const detached = imports + 'export const definition=Hson.document`' + source + '`;';
  const unknown = inspect(detached);
  assert.deepEqual(unknown.codes, []);
  assert.deepEqual(unknown.facts.documents[0]!.receivers, [], 'an unregistered source has no proven receiving context');
  const registered = inspect(detached + 'const loc=maps.create({components:{parts:{'
    + 'host:{document:definition},plain:{document:Hson.document`<hson:part:p/>`}}}});');
  assert.deepEqual(registered.codes, []);
  assert.equal(registered.facts.documents[0]!.receivers[0]!.library?.family, 'parts');
  const ordinary = inspect(application('<main <hson-part lib:at=plain/>/>'));
  assert.deepEqual(ordinary.codes, ['HSON_PART_COORDINATES_INVALID']);
  assert.ok(ordinary.facts.documents[0]!.receivers.some(receiver => receiver.library?.family === 'document' && receiver.certainty === 'certain'));
  const dynamic = inspect(application('<main title="${dynamic}" <hson-part lib:at=plain/>/>'));
  assert.deepEqual(dynamic.codes, ['HSON_PART_COORDINATES_INVALID']);
  assert.ok(dynamic.facts.documents[0]!.receivers.some(receiver => receiver.placementCertain && receiver.certainty === 'possible'),
    'opaque values do not withdraw proven ordinary Document placement');
  const conditional = inspect(application('<main <hson-part lib:at=plain/>/>').replace('document: page }', 'document: condition ? page : dynamic }'));
  assert.deepEqual(conditional.codes, []);
  assert.ok(conditional.facts.documents[0]!.receivers.every(receiver => receiver.certainty === 'possible' && !receiver.placementCertain),
    'conditional placement cannot prove the enclosing Library is absent');
  assert.deepEqual(inspect(imports + 'export const definition=Hson.document`<hson-part lib:at=components/plain/>`;').codes, []);
  assert.doesNotThrow(() => hsonLiveMap.create({ components: { parts: {
    host: { document: source }, plain: { document: '<hson:part:p/>' },
  } }, page: { document: '<hson-part lib:at=components/host/>' } }));
  assert.throws(() => hsonLiveMap.create({ components: { parts: { plain: { document: '<hson:part:p/>' } } },
    page: { document: '<hson-part lib:at=plain/>' } }), /Unqualified hson-part lib:at requires/);
});

check("unknown registration withholds context errors but retains independent coordinate errors", () => {
  for (const attributes of [
    'lib:at=/plain', 'lib:at=components/', 'lib:at=components//plain', 'lib:at=components/plain/extra',
    'lib=components lib:at=components/plain', 'lib=other lib:at=components/plain',
    'lib="" lib:at=plain', 'lib=bad/name lib:at=plain',
  ]) {
    const result = inspect(imports + 'export const definition=Hson.document`<hson:part:main <hson-part ' + attributes + '/>/>`;');
    assert.deepEqual(result.codes, ['HSON_PART_COORDINATES_INVALID'], attributes);
    assert.deepEqual(result.facts.documents[0]!.receivers, [], attributes);
  }
  for (const body of ['<hson:part:main <hson-part lib:at=plain', '<hson:part:main <hson-part lib:at="components/']) {
    const result = inspect(imports + 'export const definition=Hson.document`' + body + '`;');
    assert.deepEqual(result.codes, [], body);
    assert.equal(result.facts.documents[0]!.admission, 'unknown', 'incomplete source is not promoted to validity');
    assert.deepEqual(result.facts.documents[0]!.receivers, []);
  }
});

check("imported and aliased Part sources retain unknown context until a supported receiver is proven", () => {
  edit('inherited-definition.ts', 'import { Hson as Text } from "hson-live/hson";'
    + 'export const definition=Text.document`<hson:part:main <hson-part lib:at=plain/>/>`;');
  const imported = imports + 'import { definition as shared } from "./inherited-definition.js"; const alias=shared;';
  const unknown = inspect(imported);
  assert.deepEqual(unknown.codes, []);
  assert.deepEqual(unknown.facts.documents.find(document => document.location.file === file('inherited-definition.ts'))!.receivers, []);
  const registration = 'maps.create({components:{parts:{host:{document:alias},'
    + 'plain:{document:Hson.document`<hson:part:p/>`}}}});';
  const known = inspect(imported + registration);
  assert.deepEqual(known.codes, []);
  assert.equal(known.facts.documents.find(document => document.location.file === file('inherited-definition.ts'))!.receivers[0]!.library?.family, 'parts');
  const recovered = inspect(imported + registration.replace('components:', 'broken: , components:'));
  assert.deepEqual(recovered.codes, []);
  assert.ok(recovered.program.getSyntacticDiagnostics().length > 0);
  assert.ok(recovered.facts.documents.find(document => document.location.file === file('inherited-definition.ts'))!.receivers.every(receiver => receiver.certainty === 'possible'));
  edit('inherited-definition.ts', 'import { Hson as Text } from "hson-live/hson";'
    + 'export const definition=Text.document`<main <hson-part lib:at=plain/>/>`;');
  const ordinary = inspect(imported + 'maps.create({page:{document:alias}});');
  assert.deepEqual(ordinary.codes, ['HSON_PART_COORDINATES_INVALID']);
  assert.equal(ordinary.diagnostics[0]!.file, file('inherited-definition.ts'));
  edit('inherited-definition.ts', 'export {};');
});

check("complete initial inventories diagnose only the failing coordinate or argument", () => {
  assert.deepEqual(inspect(application(valid)).codes, []);
  assert.deepEqual(inspect(application('<hson-part lib=components lib:at=plain/>')).codes, []);
  const library = inspect(application(missingLibrary));
  assert.deepEqual(library.codes, ["HSON_PART_LIBRARY_UNKNOWN"]); assert.deepEqual(library.slices, ['absent']);
  const member = inspect(application(missingMember));
  assert.deepEqual(member.codes, ["HSON_PART_MEMBER_UNKNOWN"]); assert.deepEqual(member.slices, ['absent']);
  assert.deepEqual(inspect(application('<hson-part lib=page lib:at=heading/>')).codes, ["HSON_PART_LIBRARY_UNKNOWN"]);
  const missing = inspect(application('<hson-part lib=components lib:at=heading :content:str="Hello"/>'));
  assert.deepEqual(missing.codes, ["HSON_PART_ARGUMENT_MISSING"]);
  assert.deepEqual(missing.slices, ['<hson-part lib=components lib:at=heading :content:str="Hello"']);
  assert.match(missing.diagnostics[0]!.message, /Title-Case/);
  const extra = inspect(application(valid.replace('/>', ' :unexpected:str="x"/>')));
  assert.deepEqual(extra.codes, ["HSON_PART_ARGUMENT_UNKNOWN"]); assert.deepEqual(extra.slices, [':unexpected:str']);
  const both = inspect(application('<hson-part lib=components lib:at=heading :extra:str="x"/>'));
  assert.deepEqual(both.codes, ["HSON_PART_ARGUMENT_MISSING", "HSON_PART_ARGUMENT_MISSING", "HSON_PART_ARGUMENT_UNKNOWN"]);
  assert.deepEqual(both.slices.slice(-1), [':extra:str']);
});
check("runtime parameter validation remains the authority, including coordinates and placement", () => {
  const components: LiveMapPartsLibraryInput = { parts: { heading: { document: Hson.document`<hson:part:h1 title="%{Title-Case}" "%{content}"/>` } } };
  assert.doesNotThrow(() => hsonLiveMap.create({ components, page: { document: valid } }));
  assert.throws(() => hsonLiveMap.create({ components, page: { document: valid.replace(' :Title-Case:str="Title"', '') } }), /missing scalar input Title-Case/);
  assert.throws(() => hsonLiveMap.create({ components, page: { document: valid.replace('/>', ' :extra:str="x"/>') } }), /unexpected str input extra/);
  for (const body of ['<hson:part:h1 onclick="%{bad}"/>', '<hson:part:style "%{bad}"/>', '<hson:part:script "%{bad}"/>', '<hson:part:h1 style="color:%{bad}"/>', '<hson:part:h1 "%{bad!}"/>']) {
    const result = inspect(application('<hson-part lib=components lib:at=heading :extra:str="x"/>', '{ heading: { document: Hson.document`' + body + '` } }'));
    assert.deepEqual(result.codes, body.includes("%{bad!}") ? ["HSON_PART_REFERENCE_INVALID"] : [], body);
    assert.equal(result.facts.batches[0]!.libraries[1]!.members[0]!.documents[0]!.parameterCompleteness, "unknown");
  }
  assert.throws(() => hsonLiveMap.create({ components, page: { document: valid.replace('/>', ' style="color:red"/>') } }), /Invalid hson-part parameter "style"/);
  for (const body of ['<hson-part lib=components lib:at=heading style="color:red"/>', '<hson-part lib=components lib:at=heading style=<color "red">/>', '<hson-part lib=components lib:at=heading bad.name="x"/>']) {
    assert.deepEqual(inspect(application(body)).codes, ["HSON_PART_ARGUMENT_INVALID"], body);
  }
  const reserved = inspect(application('<hson-part lib=components lib:at=heading/>', '{ heading: { document: Hson.document`<hson:part:h1 "%{lib} %{at}"/>` } }'));
  assert.deepEqual(reserved.codes, ['HSON_PART_ARGUMENT_MISSING', 'HSON_PART_ARGUMENT_MISSING']);
  const script = inspect(application('<hson-part lib=components lib:at=heading/>', '{ heading: { document: Hson.document`<hson:part:script src="%{source}"/>` } }'));
  assert.deepEqual(script.codes, ['HSON_PART_ARGUMENT_MISSING']);
});
check("same-batch forward references and all supported official constructor aliases work", () => {
  const aliases = '\nimport { hsonLiveMap as direct } from "hson-live/livemap";\nimport * as namespace from "hson-live/livemap";\n';
  for (const constructor of ['maps.create', 'maps.locus.create', 'hson.liveMap.create', 'hson.liveMap.locus.create', 'direct.create', 'direct.locus.create', 'namespace.hsonLiveMap.create', 'namespace.locus.create']) {
    const text = application(missingMember, parts, constructor).replace(imports, imports + aliases);
    assert.deepEqual(inspect(text).codes, ["HSON_PART_MEMBER_UNKNOWN"], constructor);
    const reversed = text.replace('page: { document: page }, components: { parts: ' + parts + ' }', 'components: { parts: ' + parts + ' }, page: { document: page }');
    assert.deepEqual(inspect(reversed).codes, ["HSON_PART_MEMBER_UNKNOWN"], constructor);
  }
  assert.deepEqual(inspect(application(missingMember).replaceAll('Hson.', 'Text.').replace('{ Hson,', '{ Hson as Text,')).codes, ['HSON_PART_MEMBER_UNKNOWN']);
});
check("open-world later admissions and resume cannot establish absence", () => {
  for (const [initial, admission] of [
    ['maps.create({})', 'loc.admit'], ['maps.locus.create({})', 'loc.admit'],
  ]) {
    const text = imports + 'const page = Hson.document`' + missingLibrary + '`;\nconst loc = ' + initial + ';\n'
      + admission + '({ page: { document: page }, components: { parts: ' + parts + ' } });';
    assert.deepEqual(inspect(text).codes, [], admission);
  }
  assert.deepEqual(inspect(application(missingLibrary, parts, 'maps.locus.resume').replace(' });', ' }, dynamic);')).codes, []);
  const stored = imports + 'maps.create({ components: { parts: { stored: { document: Hson.document`<hson:part:main ' + missingLibrary + '/>` } } } });';
  assert.deepEqual(inspect(stored).codes, [], 'stored Parts have no initial composition receiver');
  assert.doesNotThrow(() => hsonLiveMap.create({ components: { parts: { stored: { document: '<hson:part:main ' + missingLibrary + '/>' } } } }));
});
check("partial, mutable, imported and unsupported inventories never prove absence", () => {
  edit('parts.ts', 'import { Hson } from "hson-live/hson"; export const parts = ' + parts + ';');
  const baseline = application(missingLibrary);
  for (const text of [
    baseline.replace('({ page:', '({ ...dynamic, page:'),
    baseline.replace('components: { parts: ' + parts + ' }', '[key]: { parts: ' + parts + ' }'),
    baseline.replace('components: { parts: ' + parts + ' }', 'components: { parts: { ...dynamic } }'),
    baseline.replace('({ page:', '({ ["unknown"]: dynamic, page:'),
    baseline.replace('const loc =', 'const definitions = { page: { document: page } };\nconst loc =').replace('({ page: { document: page }, components: { parts: ' + parts + ' } })', '(definitions)'),
    baseline.replace('const page =', 'let page ='),
    baseline.replace('const loc =', 'import { parts as imported } from "./parts.js";\nconst loc =').replace('parts: ' + parts, 'parts: imported'),
    baseline.replace('const loc =', 'const fake: typeof maps = dynamic;\nconst loc =').replace('maps.create', 'fake.create'),
  ]) assert.deepEqual(inspect(text).codes, [], text);
  for (const body of [valid, missingMember, '<hson-part lib=components lib:at=heading :extra:str="x"/>']) {
    assert.deepEqual(inspect(application(body, parts.replace('plain:', '...dynamic, plain:'))).codes, [], body);
  }
});
check("conditional or ambiguous receivers retain every alternative and withdraw diagnostics", () => {
  for (const choice of ['condition ? page : dynamic', 'condition ? dynamic : page', 'condition ? page : Hson.document`<p/>`', 'condition ? page : page']) {
    const result = inspect(application(missingLibrary).replace('document: page }', 'document: ' + choice + ' }'));
    assert.deepEqual(result.codes, [], choice);
    assert.ok(result.facts.documents.find(document => document.producer.getText().includes('absent'))!.receivers.every(receiver => receiver.certainty === "possible"));
  }
  assert.deepEqual(inspect(application(missingLibrary) + '\nmaps.create({ again: { document: page } });').codes, []);
  assert.deepEqual(inspect(application(missingLibrary).replace('page: { document: page }, ', '')).codes, []);
  for (const branch of ['dynamic', 'Hson.canonical`<p/>`']) {
    const collection = parts.replace('Hson.document`<hson:part:h1 title="%{Title-Case}" "%{content}"/>`', 'condition ? Hson.document`<hson:part:p/>` : ' + branch);
    assert.deepEqual(inspect(application(missingMember, collection)).codes, [], branch);
  }
});
check("malformed producers and provenance withdraw without suppressing independent syntax errors", () => {
  for (const producer of ['Hson?.document`<p/>`', 'Hson.document?.`<p/>`', 'Hson.canonical`<p/>`', 'Hson.document`<p/><p/>`', 'Hson.document`// \\8\n<p/>`', 'Hson.document`<p`']) {
    const result = inspect(application(missingMember, '{ heading: { document: ' + producer + ' } }'));
    assert.deepEqual(result.codes, [], producer);
  }
  for (const body of ['<hson-part lib=absent lib:at=heading', '<hson-part lib=absent lib:at="hea', missingLibrary + '<bad attr="', missingLibrary + '<p']) {
    const result = inspect(application(body)); assert.deepEqual(result.codes, body.includes("%{bad!}") ? ["HSON_PART_REFERENCE_INVALID"] : [], body);
    assert.ok(produce_document_diagnostics({ fileName: file('app.ts'), text: result.text, languageId: 'typescript' }).length > 0, body);
  }
  assert.deepEqual(inspect(application(missingLibrary).replace('"hson-live";', '"hson-live;')).codes, []);
  assert.deepEqual(inspect(application(missingLibrary).replace('components: {', 'broken: , components: {')).codes, []);
  const duplicate = inspect(application('<main @:same <hson-part @:same lib=absent lib:at=heading/>/>'));
  assert.deepEqual(duplicate.codes, []);
  const document = duplicate.facts.documents.find(document => document.connectors.length > 0)!;
  assert.equal(document.admission, 'qualified'); assert.equal(document.librarySourceAdmission, 'unknown');
  assert.equal(document.receivers[0]!.certainty, 'certain', 'existing completion evidence is unchanged');
  assert.ok(produce_document_diagnostics({ fileName: file('app.ts'), text: duplicate.text, languageId: 'typescript' })
    .some(diagnostic => diagnostic.code === 'HSON_LIBRARY_QUAD_DUPLICATE'));
});
check("literal coordinates and original ranges respect JS escapes, CRLF and nested templates", () => {
  const escaped = inspect(application(String.raw`<main` + '\r\n ' + String.raw`<hson-part lib=\u0061bsent lib:at=heading/>` + '\r\n/>').replaceAll('\n', '\r\n').replaceAll('\r\r\n', '\r\n'));
  assert.deepEqual(escaped.codes, ['HSON_PART_COORDINATES_INVALID']);
  const literal = imports + 'const loc = maps.create({ page: { document: ' + String.raw`'<main\r\n <hson-part lib=components lib:at=\u0061bsent/>/>'` + ' }, components: { parts: ' + parts + ' } });';
  const js = inspect(literal); assert.deepEqual(js.codes, ['HSON_PART_MEMBER_UNKNOWN']); assert.deepEqual(js.slices, ['\\u0061bsent']);
  const quoted = inspect(imports + 'maps.create({ page: { document: ' + JSON.stringify(missingMember) + ' }, components: { parts: ' + parts + ' } });');
  assert.deepEqual(quoted.codes, ['HSON_PART_MEMBER_UNKNOWN']); assert.deepEqual(quoted.slices, ['absent']);
  const nested = inspect(imports + 'const outer = Hson.document`<main ${(() => { ' + application(missingMember).slice(imports.length) + 'return page; })()}/>`;');
  assert.deepEqual(nested.codes, ['HSON_PART_MEMBER_UNKNOWN']); assert.deepEqual(nested.slices, ['absent']);
  assert.equal(nested.diagnostics[0]!.start, nested.text.indexOf('lib:at=absent') + 'lib:at='.length);
  for (const body of ['<hson-part lib=${key} lib:at=heading/>', '<hson-part lib=components lib:at=${key}/>', '<hson-part lib=com${key}ponents lib:at=heading/>', '<hson-part lib=%{library} lib:at=heading/>', '<main ${Hson.document`' + missingLibrary + '`}/>']) {
    assert.deepEqual(inspect(application(body)).codes, [], body);
  }
});
check("Schema and composition diagnostics remain independently provable and unduplicated", () => {
  const schema = `const S = Hson.schema\`<hson:schema:data <root <'title' <string>>>>\`;
S.certify(Hson.data.parse\`<title 3>\`);
`;
  const result = inspect(application(missingLibrary).replace('const page =', schema + 'const page ='));
  assert.deepEqual(result.codes, ['HSON_PART_LIBRARY_UNKNOWN']);
  const independent = static_schema_candidate_diagnostics(ts, result.program);
  assert.equal(independent.length, 1);
  assert.match(independent[0]!.message, /received number|received 3/);
});
check("existing editor candidate publication refreshes on unsaved upstream edits", () => {
  const editorHost = { ...host };
  const editor = create_schema_language_service(ts, ts.createLanguageService(editorHost), editorHost, file('tsconfig.json'));
  try {
    edit('definition.ts', 'import { Hson } from "hson-live/hson"; export const heading = Hson.document`<hson:part:h1 "%{content}"/>`;');
    edit('app.ts', imports + 'import { heading } from "./definition.js";\nconst loc = maps.create({ page: { document: Hson.document`<hson-part lib=components lib:at=heading/>` }, components: { parts: { heading: { document: heading } } } });');
    const published = () => editor.getSemanticDiagnostics(file('app.ts')).filter(diagnostic => diagnostic.code === 95002);
    assert.equal(published().length, 1); assert.match(String(published()[0]!.messageText), /Missing Part parameter "content"/);
    edit('definition.ts', 'import { Hson } from "hson-live/hson"; export const heading = Hson.document`<hson:part:h1/>`;');
    assert.deepEqual(published(), []);
    edit('definition.ts', 'import { Hson } from "hson-live/hson"; export const heading = Hson.document`<hson:part:h1 "%{next}"/>`;');
    assert.equal(published().length, 1); assert.match(String(published()[0]!.messageText), /Missing Part parameter "next"/);
  } finally { editor.dispose(); }
});
check("structured arguments normalize bindings, diagnose conflicts and keep literal placeholders opaque", () => {
  const definition = '{ x: {document:Hson.document`<hson:part:p data:slide="%{slide}" "^{slide.title}"/>`} }';
  const invoke = (attrs: string) => application('<hson-part lib=components lib:at=x ' + attrs + '/>', definition);
  assert.deepEqual(inspect(invoke(':slide:data={<title "%{literal}">}')).codes, []);
  assert.deepEqual(inspect(invoke('')).codes, ['HSON_PART_ARGUMENT_MISSING']);
  for (const attrs of [':slide:str="x" :slide:data="null"', ':slide:data="null" :slide:str="x"']) {
    assert.ok(inspect(invoke(attrs)).codes.includes('HSON_PART_ARGUMENT_CONFLICT'));
  }
  for (const name of [':data', 'lib:data', 'at:data', 'slide:Data']) assert.ok(inspect(invoke(name + '="null"')).codes.includes('HSON_PART_ARGUMENT_INVALID'));
  assert.ok(!inspect(invoke(':slide:data="malformed"')).codes.includes('HSON_PART_DATA_INVALID'));
  assert.deepEqual(inspect(invoke(':slide:data="${dynamic}"')).codes, []);
  const bad = '{ x: {document:Hson.document`<hson:part:p data:slide="%{slide}" "^{slide.-1}"/>`} }';
  assert.ok(inspect(application('<hson-part lib=components lib:at=x :slide:data="null"/>', bad)).codes.includes('HSON_PART_REFERENCE_INVALID'));
  const forwarding = '{ x: {document:Hson.document`<hson:part:p data:slide="%{slide}" <hson-part lib:at=child :payload:data=^{slide.details}/>/>`}, child:{document:Hson.document`<hson:part:b data:payload="%{payload}" "^{payload.title}"/>`} }';
  assert.deepEqual(inspect(application('<hson-part lib=components lib:at=x :slide:data={<details <title "ok">>}/>', forwarding)).codes, []);
});
check("maintained Part input has its own role and preserves literal validation", () => {
  const fixture = (attrs: string, receiving = 'data:local=%{slide} "^{local.title}"', data = '{ title: "active" }') =>
    imports + 'const activeSlide = Hson.query`<hson:query ?{input}>`;\n'
    + 'const loc = maps.create({ input: { json: ' + data + ' }, presentation: { queries: { activeSlide } },'
    + ' components: { parts: { slide: { document: Hson.document`<hson:part:section '
    + receiving + '/>` } } }, page: { document: Hson.document`<main <hson-part lib:at=components/slide ' + attrs + '/>/>` } });';
  const canonical = ':slide:data=?{presentation/activeSlide}';
  const good = inspect(fixture(canonical));
  assert.deepEqual(good.codes, []);
  const operand = good.facts.documents.flatMap(document => document.connectors.flatMap(connector => connector.attributes))
    .find(attribute => attribute.name === ':slide:data')!;
  assert.equal(operand.dynamicValue, true);
  assert.equal(operand.maintainedReference?.member, 'activeSlide');
  assert.deepEqual(inspect(fixture(canonical, undefined, 'dynamic')).codes, [], 'unknown maintained source must remain opaque');
  assert.deepEqual(inspect(fixture(':slide:data={<>}')).codes, ['HSON_PRESENCE_REQUIRED']);
  for (const literal of [':slide:data="invalid"', ':slide:data="?{presentation/activeSlide}"']) {
    assert.ok(!inspect(fixture(literal)).codes.includes('HSON_PART_DATA_INVALID'));
  }
  assert.deepEqual(inspect(fixture(':slide:num=?{presentation/activeSlide}', 'num:local=%{slide} "^{local}"')).codes,
    ['HSON_PART_ARGUMENT_INVALID']);
  assert.deepEqual(inspect(fixture(':slide:num=?{presentation/activeSlide}', 'num:local=%{slide} "^{local}"', '7')).codes, []);
  const doc = inspect(fixture(':slide:doc=?{presentation/activeSlide}', 'doc:local=%{slide} <hson-part ^{local}/>'));
  assert.deepEqual(doc.codes, ['HSON_PART_ARGUMENT_INVALID']);
  assert.match(doc.diagnostics[0]!.message, /cannot initialize a Document argument/);
  const editorHost = { ...host };
  const editor = create_schema_language_service(ts, ts.createLanguageService(editorHost), editorHost, file('tsconfig.json'));
  try {
    edit('app.ts', fixture(':slide:data="invalid"'));
    assert.equal(editor.getSemanticDiagnostics(file('app.ts')).filter(diagnostic => diagnostic.code === 95002).length, 0);
    edit('app.ts', fixture(canonical));
    assert.equal(editor.getSemanticDiagnostics(file('app.ts')).filter(diagnostic => diagnostic.code === 95002).length, 0);
  } finally { editor.dispose(); }
});
check("legacy direction diagnostics identify receiving declarations and sending argument names", () => {
  for (const kind of ['data', 'doc']) {
    const content = kind === 'data' ? '"^{local}"' : '<hson-part ^{local}/>';
    const definition = (attribute: string) => '{x:{document:Hson.document`<hson:part:section '
      + attribute + '=%{input} ' + content + '/>`}}';
    const receiving = inspect(application('<main/>', definition(`local:${kind}`)));
    assert.ok(receiving.diagnostics.some(issue => issue.message.includes('receiving declarations use type:local')));
    assert.ok(receiving.slices.includes(`local:${kind}`));
    const sending = inspect(application(`<hson-part lib:at=components/x ${kind}:input="null"/>`, definition(`${kind}:local`)));
    assert.ok(sending.diagnostics.some(issue => issue.message.includes('sending arguments use :name:type')));
    assert.ok(sending.slices.includes(`${kind}:input`));
  }
  assert.deepEqual(inspect(application('<main data:blocks="ordinary" doc:nav="ordinary" blocks:data="ordinary" nav:doc="ordinary"/>')).codes, []);
});
check("structured receiving interfaces diagnose local errors and retain dynamic uncertainty", () => {
  const collection = (body: string) => '{x:{document:Hson.document`' + body + '`}}';
  const valid = '<hson:part:p data:slide="%{payload}" "^{slide.title}"/>';
  const invocation = (attrs: string) => '<hson-part lib=components lib:at=x ' + attrs + '/>';
  assert.deepEqual(inspect(application(invocation(':payload:data={<title 0>}'), collection(valid))).codes, []);
  assert.ok(inspect(application(invocation('payload="scalar"'), collection(valid))).codes.includes('HSON_PART_ARGUMENT_INVALID'));
  assert.ok(inspect(application(invocation(':payload:data="null" :slide:str="conflict"'), collection(valid))).codes.includes('HSON_PART_ARGUMENT_UNKNOWN'));
  assert.ok(inspect(application(invocation(':payload:obj="<>"'), collection('<hson:part:p "%{payload}"/>'))).codes.includes('HSON_PART_ARGUMENT_INVALID'));
  for (const body of ['<hson:part:p data:slide="%{payload.title}" "%{slide}"/>', '<hson:part:p data:slide="before%{payload}" "%{slide}"/>',
    '<hson:part:p <b data:slide="%{payload}" "^{slide}"/>/>', '<hson:part:p data:slide="%{payload}" "%{payload}"/>']) {
    const result = inspect(application(invocation(':payload:data="null"'), collection(body)));
    assert.ok(result.codes.includes('HSON_PART_REFERENCE_INVALID'), body);
    assert.ok(result.slices.some(slice => slice.includes('%{')), body);
  }
  assert.deepEqual(inspect(application(invocation(':payload:data="null"'), collection('<hson:part:p data:slide="%{payload}"/>'))).codes, []);
  const dynamic = inspect(application(invocation(':payload:data="${dynamic}"'), collection(valid)));
  assert.deepEqual(dynamic.codes, []);
  assert.deepEqual(inspect(application(invocation(':payload:data="null"'), collection('<hson:part:p data:slide="${dynamic}" "%{slide.title}"/>'))).codes, []);
  const nested = '{x:{document:Hson.document`<hson:part:p data:local="%{payload}" <hson-part lib:at=y :data:data=^{local}/>/>`},y:{document:Hson.document`<hson:part:b data:data="%{data}" "^{data.title}"/>`}}';
  assert.deepEqual(inspect(application(invocation(':payload:data={<title 0>}'), nested)).codes, []);
});
check("Hson Data argument diagnostics agree with composition without inventing Schema evidence", () => {
  const body = '<hson:part:ul data:items="%{incoming}" <li per:key:value="^{items}" "^{key}"/>/>';
  const definition = '{x:{document:Hson.document`' + body + '`}}';
  const runtime = hsonLiveMap.create({ components: { parts: { x: { document: body } } } });
  for (const source of ["<'10' -0 '2' []>", "<>"]) {
    const invocation = '<hson-part lib:at=components/x :incoming:data={' + source + '}/>';
    assert.deepEqual(inspect(application(invocation, definition)).codes, [], source);
    runtime.admit({ ["page" + runtime.rev]: { document: invocation } });
  }
  for (const source of ["[]", "«»"]) {
    const invocation = '<hson-part lib:at=components/x :incoming:data={' + source + '}/>';
    assert.deepEqual(inspect(application(invocation, definition)).codes, ['HSON_PART_REFERENCE_INVALID']);
    assert.throws(() => runtime.admit({ rejected: { document: invocation } }), /object/);
  }
  for (const source of ['<nested <_hson_quid "000000001">>', '<p/>']) {
    const invocation = '<hson-part lib:at=components/x :incoming:data={' + source + '}/>';
    const text = application(invocation, definition);
    assert.ok(produce_document_diagnostics({fileName: file('app.ts'), text, languageId: 'typescript'}).length > 0, source);
    assert.throws(() => runtime.admit({ rejected: { document: invocation } }));
  }
});
check("optional diagnostics validate flags and preserve omitted forwarding uncertainty", () => {
  const definition = '{x:{document:Hson.document`<hson:part:section part:optional data:d="%{payload}" <p part:optional "^{d.title}"/> <hson-part part:optional lib:at=leaf :payload:data=^{d.child}/>/>`},leaf:{document:Hson.document`<hson:part:b part:optional data:d="%{payload}" "^{d.value}"/>`}}';
  const invocation = '<hson-part lib=components lib:at=x :payload:data={<>}/>';
  assert.deepEqual(inspect(application(invocation, definition)).codes, []);
  assert.deepEqual(inspect(application(invocation.replace(':payload:data={<>}', ':payload:data="${dynamic}"'), definition)).codes, []);
  for (const body of ['<hson:part:p part:optional="false"/>', '<hson:part:p <b part:optional=""/>/>']) {
    const result = inspect(application('', '{x:{document:Hson.document`' + body + '`}}'));
    assert.ok(result.codes.includes('HSON_PART_OPTIONAL_INVALID'));
    assert.ok(result.slices.includes('part:optional'));
  }
  assert.ok(inspect(application('<p part:optional/>')).codes.includes('HSON_PART_OPTIONAL_INVALID'));
  const unknown = definition.replace('^{d.title}', '%{unknown.title}');
  assert.ok(inspect(application(invocation, unknown)).codes.includes('HSON_PART_REFERENCE_INVALID'));
  assert.ok(inspect(application(invocation.replace(':payload:data={<>}', ''), definition)).codes.includes('HSON_PART_ARGUMENT_MISSING'));
  const empty = '{x:{document:Hson.document`<hson:part:p part:optional data:d="%{payload}"/>`}}';
  assert.deepEqual(inspect(application(invocation, empty)).codes, []);
  assert.deepEqual(inspect(application(invocation.replace(':payload:data={<>}', ''), empty)).codes, []);
});
check("Document bindings diagnose representation, namespace and required optional inputs", () => {
  const definition = (body: string) => '{x:{document:Hson.document`' + body + '`}}';
  const body = '<hson:part:main doc:c="%{control}" data:d="%{payload}" "^{d.label}" <hson-part ^{c}/>/>';
  const invocation = '<hson-part lib=components lib:at=x :control:doc="<b/>" :payload:data={<label 0>}/>';
  assert.deepEqual(inspect(application(invocation, definition(body))).codes, []);
  assert.ok(inspect(application(invocation.replace('control:doc', 'control:data'), definition(body))).codes.includes('HSON_PART_ARGUMENT_INVALID'));
  assert.ok(inspect(application(invocation.replace('<b/>', 'broken'), definition(body))).codes.includes('HSON_PART_DOCUMENT_INVALID'));
  for (const invalid of [body.replace('^{d.label}', '%{d.label}'), body.replace('^{c}', '^{d}'),
    body.replace('data:d="%{payload}"', 'data:c="%{payload}"'), body.replace('^{d.label}', '^{unknown.label}'),
    body.replace('<hson-part ^{c}/>', '<hson-part lib:at=child :control:data=^{c}/>')]) {
    assert.ok(inspect(application(invocation, definition(invalid))).codes.includes('HSON_PART_REFERENCE_INVALID'), invalid);
  }
  const optional = '<hson:part:main part:optional doc:c="%{control}"/>';
  assert.ok(inspect(application('<hson-part lib=components lib:at=x/>', definition(optional))).codes.includes('HSON_PART_ARGUMENT_MISSING'));
  assert.deepEqual(inspect(application(invocation.replace(':control:doc="<b/>"', ':control:doc="${dynamic}"'), definition(body))).codes, []);
});
check("Part declarations diagnose known ownership and local form with exact source ranges", () => {
  const definition = (body: string) => '{ x: { document:Hson.document`' + body + '` } }';
  for (const body of ['<button/>', '<p part:optional/>']) {
    const result = inspect(application('<main/>', definition(body)));
    assert.deepEqual(result.codes, ['HSON_PART_DECLARATION_MISSING']);
    assert.deepEqual(result.slices, [body.slice(0, -2)]);
  }
  assert.deepEqual(inspect(application('<main/>', definition('<hson:part:button/>'))).codes, []);
  for (const body of ['<p hson:part=""/>', '<p hson:part="hson:part"/>', '<p hson:part="true"/>', '<p HSON:PART/>',
    '<hson:part:p <hson:part:b/>/>', '<hson:part:p <hson:part:hson-part lib:at=x/>/>']) {
    const result = inspect(application('<main/>', definition(body)));
    assert.ok(result.codes.includes('HSON_PART_DECLARATION_INVALID'), body);
    assert.ok(result.slices.some(slice => slice.toLowerCase() === 'hson:part'), body);
  }
  assert.deepEqual(inspect(application('<hson:part:p/>')).codes, ['HSON_PART_DECLARATION_INVALID']);
  assert.deepEqual(inspect(application('<hson:part:hson-part lib=components lib:at=plain/>')).codes, ['HSON_PART_DECLARATION_INVALID']);
  for (const body of ['<p/>', '<hson:part:p/>']) {
    assert.deepEqual(inspect(imports + 'const source = Hson.document`' + body + '`;').codes, []);
  }
  assert.deepEqual(inspect(imports + 'const source = Hson.document`<main <hson:part:p/>/>`;').codes, ['HSON_PART_DECLARATION_INVALID']);
  assert.ok(produce_document_diagnostics({fileName: file('app.ts'), text: imports + 'Hson.document`<p hson:part=/>`;', languageId: 'typescript'}).length > 0);
});
check("iterator source facts use shared lexical validation and source-located diagnostics", () => {
  const definition = (body: string) => '{ list: { document: Hson.document`' + body + '` } }';
  const body = '<hson:part:ul data:items="%{items}" <li for:item:i="^{items}" "^{i}:^{item.title}"/>/>';
  const good = inspect(application('<main/>', definition(body)));
  assert.deepEqual(good.codes, []);
  const source = good.facts.documents.find(document => document.iteratorDeclarations.length)!;
  assert.equal(source.parameterCompleteness, 'complete');
  assert.deepEqual(source.parameters.map(parameter => parameter.name), ['items']);
  assert.equal(source.iteratorDeclarations[0]!.declaration!.index, 'i');
  for (const invalid of ['for:', 'for:item:', 'for:item:item', 'for:item:i:extra']) {
    const result = inspect(application('<main/>', definition(body.replace('for:item:i', invalid))));
    assert.ok(result.codes.includes('HSON_PART_REFERENCE_INVALID'));
    assert.ok(result.slices.includes(invalid));
  }
  const outside = inspect(application('<main/>', definition(body.replace('/>/>', '/> <b "^{item}"/>/>'))));
  assert.deepEqual(outside.codes, ['HSON_PART_REFERENCE_INVALID']); assert.deepEqual(outside.slices, ['"^{item}"']);
  const shadow = inspect(application('<main/>', definition('<hson:part:ul data:items="%{items}" <li for:item="^{items}" <b for:item:i="^{item.children}" "^{item.name}:^{i}"/> "^{item.title}"/>/>')));
  assert.deepEqual(shadow.codes, []);
  const unused = inspect(application('<main/>', definition('<hson:part:ul data:item="%{unused}" data:items="%{items}" <li for:item="^{items}" "^{item}"/>/>')));
  assert.deepEqual(unused.codes, []);
  const optionalShadow = '<hson:part:ul part:optional data:x="%{unused}" data:items="%{items}" <li for:x="^{items}" "^{x}"/>/>';
  const omitted = inspect(application('<hson-part lib=components lib:at=list :items:data={«»}/>', definition(optionalShadow)));
  assert.deepEqual(omitted.codes, [], 'an inner alias use is not a use of the shadowed incoming parameter');
  assert.deepEqual(omitted.facts.documents.find(document => document.iteratorDeclarations.length)!.parameters.find(parameter => parameter.name === 'unused')!.uses, []);
  assert.deepEqual(inspect(application('<main/>', definition(body))).codes, [], 'repairs discard stale diagnostics');
});
check('quoted interpolation retains provable lexical errors and exact offending-use locations', () => {
  const definition = (body: string) => '{ list: { document: Hson.document`' + body + '` } }';
  const prefix = '<hson:part:ul class="${dynamic}" data:items="%{items}" ';
  const good = inspect(application('<main/>', definition(prefix + '<li for:item:i="^{items}" "^{i}:^{item.title}"/>/>')));
  assert.deepEqual(good.codes, []);
  const invalid = inspect(application('<main/>', definition(prefix + '<li for:item:i="^{items}" "^{unknown}"/>/>')));
  assert.deepEqual(invalid.codes, ['HSON_PART_REFERENCE_INVALID']);
  assert.deepEqual(invalid.slices, ['"^{unknown}"']);
  const sibling = inspect(application('<main/>', definition(prefix + '<li for:item="^{items}"/> <b "^{item}"/>/>')));
  assert.deepEqual(sibling.slices, ['"^{item}"']);
  const forwarded = inspect(application('<main/>', definition(prefix + '<hson-part for::items="^{items}" lib:at=leaf :arg:doc=^{items}/>/>')));
  assert.deepEqual(forwarded.codes, ['HSON_PART_REFERENCE_INVALID']);
  assert.equal(forwarded.diagnostics[0]!.start, forwarded.text.indexOf(':arg:doc=^{items}') + ':arg:doc='.length);
  const fragmented = inspect(application('<main/>', definition(prefix + '<li for:item="^{items}" title="^{unk${dynamic}nown}" "${dynamic}"/>/>')));
  assert.deepEqual(fragmented.codes, [], 'a dynamic value cannot manufacture a provable reference');
  const opaque = inspect(application('<main/>', definition('<hson:part:ul ${dynamic} <li for:item="^{items}" "^{unknown}"/>/>')));
  assert.deepEqual(opaque.codes, [], 'structural slots withhold lexical proof');
  const dynamicSource = inspect(application('<main/>', definition('<hson:part:ul data:items="%{items}" <li for:item="${dynamic}" "^{item}"/>/>')));
  assert.deepEqual(dynamicSource.codes, [], 'an interpolated directive source cannot prove invalid syntax');
  assert.deepEqual(inspect(application('<main <li for:item="${dynamic}"/>/>')).codes, ['HSON_PART_REFERENCE_INVALID'], 'ordinary Document placement is invalid regardless of its source value');
});
check('Part conflicts retain the offending attribute through unrelated interpolation and repeated spellings', () => {
  const definition = (body: string) => '{ list: { document: Hson.document`' + body + '` } }';
  for (const unrelated of ['', ' class="${dynamic}"']) {
    for (const [body, attribute, message] of [
      [`<hson:part:ul${unrelated} data:items="%{items}" title="%{items}" <li for:item="^{items}" "^{item}"/>/>`, 'title', 'Conflicting Part input "items".'],
      [`<hson:part:ul${unrelated} data:items="%{items}" data:extra="%{items}" title="%{items}" <li for:item="^{items}" data-extra="^{extra.0}" "^{item}"/>/>`, 'title', 'Conflicting Part input "items".'],
      [`<hson:part:ul${unrelated} data:items="%{items}" doc:items="%{other}" <hson-part ^{items}/>/>`, 'doc:items', 'Conflicting Part local binding "items".'],
      [`<hson:part:ul${unrelated} data:items="%{items}" doc:content="%{items}" <li for:item="^{items}" "^{item}"/> <hson-part ^{content}/>/>`, 'doc:content', 'Conflicting Part input "items".'],
    ]) {
      const result = inspect(application('<main/>', definition(body)));
      const value = attribute === 'doc:items' ? '"%{other}"' : '"%{items}"';
      const start = result.text.indexOf(`${attribute}=${value}`) + attribute.length + 1;
      assert.deepEqual(result.diagnostics.filter(diagnostic => diagnostic.message === message), [{
        file: file('app.ts'), start, end: start + value.length, code: 'HSON_PART_REFERENCE_INVALID', message,
      }], body);
      const source = result.facts.documents.find(document => document.partDeclarations.length > 0);
      assert.ok(source);
      assert.equal(source.parameterCompleteness, 'unknown');
      if (unrelated) assert.equal(source.admission, 'unknown');
    }
  }
});
check('incoming scalar use preserves the independent receiver beside a conflicting local', () => {
  for (const [attributes, duplicate] of [
    ['str:x=%{v} str:y=%{v} num:x=%{w}', 'num:x=%{w}'],
    ['num:x=%{w} str:y=%{v} str:x=%{v}', 'str:x=%{v}'],
  ] as const) {
    const body = '<hson:part:p ' + attributes + ' title=%{v} alt=^{x}/>';
    const result = inspect(application('<main/>', '{ p: { document: Hson.document`' + body + '` } }'));
    const messages = result.diagnostics.map(issue => issue.message);
    assert.deepEqual(messages.sort(), ['Conflicting Part local binding "x".']);
    const conflict = result.diagnostics.find(issue => issue.message === 'Conflicting Part local binding "x".')!;
    const start = result.text.indexOf(duplicate) + duplicate.indexOf('=') + 1;
    assert.deepEqual([conflict.start, conflict.end], [start, start + 4]);
    const bindings = result.facts.documents.find(document => document.partDeclarations.length)?.bindingSources;
    assert.ok(bindings);
    assert.deepEqual(bindings.declarations.map(declaration => declaration.name), ['y']);
    const incoming = bindings.references.find(ref => ref.context === 'value' && ref.reference.namespace === 'incoming');
    assert.equal(incoming?.declaration?.location.start, result.text.indexOf('str:y') + 4);
    const local = bindings.references.find(ref => ref.context === 'value' && ref.reference.namespace === 'local');
    assert.equal(local?.resolution, 'unresolved');
    assert.equal(local.declaration, undefined);
  }
});
check('conflicted receiver placement preserves authoritative binding ranges and governed usage', () => {
  const strX = 'str:x=%{w}', numX = 'num:x=%{v}', dataX = 'data:x=%{v}';
  const y = 'str:y=%{v}', z = 'str:z=%{v}', count = 'num:count=%{count}';
  for (const { fields, target, localConflicts, inputConflicts } of [
    { fields: [strX, y, numX], target: y, localConflicts: [numX], inputConflicts: [numX] },
    { fields: [numX, y, strX], target: y, localConflicts: [strX], inputConflicts: [y] },
    { fields: [strX, numX, y, z, count], target: y, localConflicts: [numX], inputConflicts: [y, z] },
    { fields: [y, strX, numX, z, count], target: y, localConflicts: [numX], inputConflicts: [numX] },
    { fields: [y, z, count, numX, strX], target: y, localConflicts: [strX], inputConflicts: [numX] },
    { fields: [strX, numX, z, y, count], target: z, localConflicts: [numX], inputConflicts: [z, y] },
    { fields: [dataX, strX, numX, y, z, count], target: y, localConflicts: [strX, numX], inputConflicts: [numX, y, z] },
    { fields: [strX, numX], target: undefined, localConflicts: [numX], inputConflicts: [] },
    { fields: [numX, strX], target: undefined, localConflicts: [strX], inputConflicts: [] },
  ]) {
    const body = '<hson:part:p ' + fields.join(' ') + ' title=%{v} alt=^{x}' + (fields.includes(count) ? ' width=^{count}' : '') + '/>';
    const result = inspect(application('<main/>', '{ p: { document: Hson.document`' + body + '` } }'));
    const location = (start: number, end: number) => ({ file: file('app.ts'), start, end, precision: 'exact' });
    const valueLocation = (field: string) => {
      const start = result.text.indexOf(field);
      assert.ok(start >= 0, field);
      return location(start + field.indexOf('=') + 1, start + field.length);
    };
    const definitionLocation = (field: string) => {
      const start = result.text.indexOf(field);
      assert.ok(start >= 0, field);
      return location(start + field.indexOf(':') + 1, start + field.indexOf('='));
    };
    const diagnostic = (field: string, message: string) => {
      const { file, start, end } = valueLocation(field);
      return { file, start, end, code: 'HSON_PART_REFERENCE_INVALID', message };
    };
    const byLocation = (a: { start: number; message: string }, b: { start: number; message: string }) =>
      a.start - b.start || a.message.localeCompare(b.message);
    assert.deepEqual([...result.diagnostics].sort(byLocation), [
      ...localConflicts.map(field => diagnostic(field, 'Conflicting Part local binding "x".')),
      ...inputConflicts.map(field => diagnostic(field, 'Conflicting Part input "v".')),
    ].sort(byLocation), body);

    const bindings = result.facts.documents.find(document => document.partDeclarations.length)?.bindingSources;
    assert.ok(bindings, body);
    assert.deepEqual(bindings.declarations.map(declaration => declaration.location),
      fields.filter(field => field === y || field === z || field === count).map(definitionLocation), body);
    const uses = bindings.references.filter(reference => reference.context === 'value');
    const expectedUses = [
      { field: 'title=%{v}', definition: target, resolution: 'unavailable' },
      { field: 'alt=^{x}', definition: undefined, resolution: 'unresolved' },
    ];
    if (fields.includes(count)) expectedUses.push({ field: 'width=^{count}', definition: count, resolution: 'resolved' });
    assert.deepEqual(uses.map(use => [use.location, use.root, use.declaration?.location, use.resolution]),
      expectedUses.map(({ field, definition, resolution }) => {
        const value = valueLocation(field);
        return [value, location(value.start + 2, value.end - 1), definition === undefined ? undefined : definitionLocation(definition), resolution];
      }), body);
  }
});
check('Part conflict provenance does not upgrade incomplete or dynamically authored evidence', () => {
  const definition = (body: string) => '{ list: { document: Hson.document`' + body + '` } }';
  for (const body of [
    '<hson:part:ul data:items="%{items}" title="%{items}',
    '<hson:part:ul ${dynamic} data:items="%{items}" title="%{items}" <li for:item="^{items}" "^{item}"/>/>',
    '<hson:part:ul data:items="${dynamic}" title="%{items}" <li for:item="^{items}" "^{item}"/>/>',
    '<hson:part:ul data:items="%{items}" title="%{it${dynamic}ems}" <li for:item="^{items}" "^{item}"/>/>',
  ]) {
    const result = inspect(application('<main/>', definition(body)));
    assert.deepEqual(result.codes, [], body);
    const source = result.facts.documents.find(document => document.partDeclarations.length > 0);
    assert.ok(source);
    assert.equal(source.parameterCompleteness, 'unknown');
  }
});
check('iterator directives diagnose known ordinary Document receivers without interpreting literal text', () => {
  for (const body of ['<main <li for:item="^{items}"/>/>', '<main for:item="^{items}"/>', '<main <li for:item:item="^{items}"/>/>']) {
    const result = inspect(application(body));
    assert.deepEqual(result.codes, ['HSON_PART_REFERENCE_INVALID']);
    assert.ok(result.slices[0]!.startsWith('for:'));
  }
  assert.deepEqual(inspect(application('<main title="for:item" "for:item=\\"#{literal}\\""/>')).codes, []);
  assert.deepEqual(inspect(imports + 'const unconnected = Hson.document`<main <li for:item="^{items}"/>/>`;').codes, []);
});
check("object iterator diagnostics share syntax validation and exact lexical ranges", () => {
  const definition = (body: string) => '{ list: { document: Hson.document`' + body + '` } }';
  const body = '<hson:part:ul data:items="%{items}" <li per:key:value="^{items}" "^{key}:^{value.title}"/>/>';
  for (const invalid of ['per:', 'per::', 'per:key:', 'per:key:key', 'per:key:value:extra', 'per:bad.name', 'per:0key']) {
    const result = inspect(application('<main/>', definition(body.replace('per:key:value', invalid))));
    assert.ok(result.codes.includes('HSON_PART_REFERENCE_INVALID')); assert.ok(result.slices.includes(invalid));
  }
  for (const unrelated of ['', 'class="${dynamic}" ']) {
    const source = body.replace('<hson:part:ul ', '<hson:part:ul ' + unrelated);
    assert.deepEqual(inspect(application('<main/>', definition(source))).codes, []);
    const outside = inspect(application('<main/>', definition(source.replace('/>/>', '/> <b "^{value}"/>/>'))));
    assert.deepEqual(outside.codes, ['HSON_PART_REFERENCE_INVALID']); assert.deepEqual(outside.slices, ['"^{value}"']);
    const scalar = inspect(application('<main/>', definition(source.replace('^{key}:^{value.title}', '^{key.value}'))));
    assert.deepEqual(scalar.codes, ['HSON_PART_REFERENCE_INVALID']); assert.deepEqual(scalar.slices, ['"^{key.value}"']);
  }
  const duplicate = inspect(application('<main/>', definition(body.replace('per:key:value=', 'for:item="^{items}" per:key:value='))));
  assert.ok(duplicate.slices.includes('per:key:value')); assert.ok(duplicate.diagnostics.some(issue => /one Part iterator/.test(issue.message)));
  assert.deepEqual(inspect(application('<main/>', definition(body))).codes, []);
  const ordinary = inspect(application('<main <b per:key="^{items}"/>/>'));
  assert.deepEqual(ordinary.codes, ['HSON_PART_REFERENCE_INVALID']); assert.deepEqual(ordinary.slices, ['per:key']);
});
check("collection source diagnostics belong to proven invocations, never a universal Part Schema", () => {
  const body = '<hson:part:ul data:items="%{items}" <li per:key:value="^{items}" "^{key}"/>/>';
  const definition = '{ list: { document: Hson.document`' + body + '` } }';
  const literal = (data: string) => application('<hson-part lib=components lib:at=list :items:data={' + data + '}/>', definition);
  for (const data of ['«»', 'null', 'false', '2']) {
    const result = inspect(literal(data));
    assert.deepEqual(result.codes, ['HSON_PART_REFERENCE_INVALID']); assert.deepEqual(result.slices, ['{' + data + '}']);
    assert.match(result.diagnostics[0]!.message, /requires object Data for this invocation/);
  }
  assert.deepEqual(inspect(literal('<>')).codes, []);
  const annotated = (shape: string, input = '${records.toHson()}', definitionBody = body) => imports
    + 'import type { HsonDataValue } from "hson-live"; const Records=Hson.schema`<hson:schema:data <def:Input ' + shape + ' root ^{Input}>>`;'
    + 'declare const records: HsonDataValue<typeof Records>; const loc=maps.create({components:{parts:{list:{document:Hson.document`' + definitionBody + '`}}},'
    + 'page:{document:Hson.document`<hson-part lib=components lib:at=list :items:data=' + (input === '${dynamic}' ? '"' + input + '"' : '{' + input + '}') + '/>`}});';
  const quotedCarrier = inspect(annotated('<number>').replace(':items:data={${records.toHson()}}', ':items:data="${records.toHson()}"'));
  assert.ok(quotedCarrier.facts.documents.every(document => document.connectors.every(connector => connector.attributes.every(attribute => attribute.dataSchema === undefined))), 'quoted serialized Data is a string, not Schema evidence');
  for (const shape of ['<number>', '<array <string>>']) {
    const result = inspect(annotated(shape));
    assert.ok(result.facts.documents.some(document => document.connectors.some(connector => connector.attributes.some(attribute => attribute.dataSchema !== undefined))));
    assert.deepEqual(result.codes, ['HSON_PART_REFERENCE_INVALID']);
    assert.deepEqual(result.slices, [':items:data'], 'dynamic values use the exact sending attribute name');
  }
  for (const shape of ["<'first' <string> 'second' <number>>", '<any>']) assert.deepEqual(inspect(annotated(shape)).codes, []);
  assert.deepEqual(inspect(annotated('<number>', '${dynamic}')).codes, []);
  const nested = '<hson:part:ul data:items="%{items}" <li per::value="^{items}" <b per:key="^{value}" "^{key}"/>/>/>';
  assert.deepEqual(inspect(annotated("<'first' optional <number>>", '${records.toHson()}', nested)).codes, [], 'possibly empty outer iteration cannot prove execution');
  assert.deepEqual(inspect(application('<main/>', definition)).codes, [], 'an uninvoked reusable Part has no inferred source type');
});
check("nested iterator value diagnostics require enclosing execution across for and per", () => {
  for (const outer of ['for', 'per']) for (const inner of ['for', 'per']) {
    const empty = outer === 'for' ? '«»' : '<>';
    const nonempty = outer === 'for' ? '«0»' : '<first 0>';
    const correct = inner === 'for' ? '«1»' : '<second 1>';
    for (const unrelated of ['', ' class="${dynamic}"']) for (const shadow of [false, true]) {
      const outerDirective = outer === 'for' ? 'for:alias' : 'per:key:alias';
      const innerDirective = inner === 'for' ? `for:${shadow ? 'alias' : 'value'}` : `per:${shadow ? 'key' : 'name'}:${shadow ? 'alias' : 'value'}`;
      const body = `<hson:part:ul${unrelated} data:items="%{items}" data:other="%{other}" <li ${outerDirective}="^{items}" <b ${innerDirective}="^{other}" "^{${shadow ? 'alias' : 'value'}}"/>/>/>`;
      const definition = '{list:{document:Hson.document`' + body + '`}}';
      for (const items of [empty, nonempty]) for (const other of [correct, '2']) {
        const invocation = `<hson-part lib=components lib:at=list :items:data={${items}} :other:data={${other}}/>`;
        const result = inspect(application(invocation, definition));
        const invalid = items === nonempty && other === '2';
        assert.deepEqual(result.codes, invalid && !unrelated ? ['HSON_PART_REFERENCE_INVALID'] : [], `${outer}/${inner}: ${items}, ${other}, shadow=${shadow}${unrelated}`);
        if (invalid && !unrelated) assert.deepEqual(result.slices, ['{2}']);
        const source = result.facts.documents.find(document => document.iteratorDeclarations.length === 2)!;
        if (unrelated) assert.equal(source.parameterCompleteness, 'unknown', 'quoted definition slots retain existing interface uncertainty');
        assert.deepEqual(source.iteratorDeclarations.map(iterator => iterator.enclosingIterators?.length), [0, 1]);
        assert.deepEqual(source.iteratorDeclarations[1]!.enclosingIterators, [source.iteratorDeclarations[0]!.location]);
        if (!unrelated) {
          const run = () => hsonLiveMap.create({ components: { parts: { list: { document: body } } }, page: { document: invocation } });
          if (invalid) assert.throws(run, /(?:requires|resolve to) .* Data/);
          else {
            const map = run();
            if (items === empty) assert.equal(map.doc.must('page').render(), '<!doctype html><html><head></head><body><ul></ul></body></html>');
          }
        }
      }
      // A value interpolation in the outer input cannot prove nested execution.
      assert.deepEqual(inspect(application('<hson-part lib=components lib:at=list :items:data="${dynamic}" :other:data={2}/>', definition)).codes, []);
    }
    const body = `<hson:part:ul data:items="%{items}" data:other="%{other}" <li ${outer}:item="^{items}" <b ${inner}:value="^{other}"/>/>/>`;
    const invocation = `<main title="${'${dynamic}'}" <hson-part lib=components lib:at=list :items:data={${nonempty}} :other:data={2}/>/>`;
    assert.deepEqual(inspect(application(invocation, '{list:{document:Hson.document`' + body + '`}}')).codes, ['HSON_PART_REFERENCE_INVALID'], 'unrelated receiving interpolation does not hide a proven invocation error');
  }
});
check("nested iterator structural diagnostics survive skipped execution", () => {
  for (const outer of ['for:item', 'per:key:item']) for (const inner of ['for:value', 'per:name:value']) {
    const empty = outer.startsWith('for:') ? '«»' : '<>';
    const body = `<hson:part:ul class="${'${dynamic}'}" data:items="%{items}" data:other="%{other}" <li ${outer}="^{items}" <b ${inner}="^{other}" "^{value}"/>/>/>`;
    const invocation = `<hson-part lib=components lib:at=list :items:data={${empty}} :other:data={2}/>`;
    for (const invalid of [body.replace(inner, inner + ':extra:invalid'), body.replace('^{other}', '^{unknown}'),
      body.replace('"^{value}"', '"^{missing}"'), body.replace(`${inner}=`, `for:duplicate="^{other}" ${inner}=`)]) {
      const result = inspect(application(invocation, '{list:{document:Hson.document`' + invalid + '`}}'));
      assert.ok(result.codes.includes('HSON_PART_REFERENCE_INVALID'), invalid);
      assert.ok(result.diagnostics.every(issue => !issue.message.includes('requires ') || !issue.message.includes('Data for this invocation')), 'structural errors do not borrow a skipped value error');
    }
  }
});
check("nested collection projections preserve source-before-shadow and conservative Schema multiplicity", () => {
  for (const outer of ['for', 'per']) for (const inner of ['for', 'per']) {
    const outerDirective = outer === 'for' ? 'for:items' : 'per:key:items';
    const innerDirective = inner === 'for' ? 'for:items' : 'per:key:items';
    const body = `<hson:part:ul data:items="%{items}" <li ${outerDirective}="^{items}" <b ${innerDirective}="^{items}"/>/>/>`;
    const definition = '{list:{document:Hson.document`' + body + '`}}';
    const correct = inner === 'for' ? '«»' : '<>';
    const data = (value: string) => outer === 'for' ? `«${value}»` : `<first ${value}>`;
    for (const value of [correct, '2']) {
      const result = inspect(application(`<hson-part lib=components lib:at=list :items:data={${data(value)}}/>`, definition));
      assert.deepEqual(result.codes, value === '2' ? ['HSON_PART_REFERENCE_INVALID'] : [], `${outer}/${inner} shadowed collection`);
    }
    const shape = outer === 'for' ? '<array <number>>' : "<'first' optional <number>>";
    const annotated = imports + 'import type { HsonDataValue } from "hson-live"; const Items=Hson.schema`<hson:schema:data <def:Input ' + shape + ' root ^{Input}>>`;'
      + 'declare const items: HsonDataValue<typeof Items>; const loc=maps.create({components:{parts:' + definition + '},page:{document:Hson.document`<hson-part lib=components lib:at=list :items:data={${items.toHson()}}/>`}});';
    assert.deepEqual(inspect(annotated).codes, [], 'Schema collection elements do not establish outer execution');
  }
});
check("independent inner Schemas require literal outer execution and deeper correlations remain conservative", () => {
  for (const outer of ['for:item', 'per:key:item']) for (const inner of ['for:value', 'per:name:value']) {
    const body = `<hson:part:ul data:items="%{items}" data:other="%{other}" <li ${outer}="^{items}" <b ${inner}="^{other}"/>/>/>`;
    const prefix = imports + 'import type { HsonDataValue } from "hson-live"; const Other=Hson.schema`<hson:schema:data <def:Input <number> root ^{Input}>>`; declare const other:HsonDataValue<typeof Other>;';
    for (const nonempty of [false, true]) {
      const items = outer.startsWith('for:') ? nonempty ? '«0»' : '«»' : nonempty ? '<first 0>' : '<>';
      const result = inspect(prefix + 'const loc=maps.create({components:{parts:{list:{document:Hson.document`' + body
        + '`}}},page:{document:Hson.document`<hson-part lib=components lib:at=list :items:data={' + items + '} :other:data={${other.toHson()}}/>`}});');
      assert.deepEqual(result.codes, nonempty ? ['HSON_PART_REFERENCE_INVALID'] : []);
      if (nonempty) assert.deepEqual(result.slices, [':other:data']);
    }
  }
  const body = '<hson:part:ul data:items="%{items}" <li for:item="^{items}" <b for:unused="^{item.children}" <i per:key="^{item.other}" "^{key}"/>/>/>/>';
  const invocation = '<hson-part lib=components lib:at=list :items:data={«<children «» other 2>,<children «0» other <>>»}/>';
  const result = inspect(application(invocation, '{list:{document:Hson.document`' + body + '`}}'));
  assert.deepEqual(result.codes, [], 'a different element cannot establish execution for a skipped source');
  assert.doesNotThrow(() => hsonLiveMap.create({components:{parts:{list:{document:body}}},page:{document:invocation}}));
  const boundedBody = body.replace('for:unused="^{item.children}"', 'for:child="^{item.children}" <em for:unused="^{child.children}"').replace('/>/>/>/>', '/>/>/>/>/>');
  const children = Array.from({length: 512}, () => '<children «0»>').join(',');
  const boundedInvocation = `<hson-part lib=components lib:at=list :items:data={«<children «${children}» other <>>,<children «<children «»>» other 2>»}/>`;
  const bounded = inspect(application(boundedInvocation, '{list:{document:Hson.document`' + boundedBody + '`}}'));
  assert.deepEqual(bounded.codes, [], 'truncated projections cannot prove all execution contexts');
  assert.doesNotThrow(() => hsonLiveMap.create({components:{parts:{list:{document:boundedBody}}},page:{document:boundedInvocation}}));
});
check("old executable hash references produce actionable migration diagnostics with source ranges", () => {
  const mixed = (text: string) => produce_document_diagnostics({
    languageId: "hson", fileName: file("old.hson"), text, mixedScratchpad: true,
  });
  const tag = (body: string) => imports + 'Hson.part`' + body + '`;';
  for (const body of [
    '<hson:part:p data:d="%{payload}" "#{d.title}"/>',
    '<hson:part:p data:d="%{payload}" title="#{d.title}"/>',
    String.raw`<hson:part:p title="\u0023{literal}"/>`,
    '<p title="#{literal} ^{literal}" "#{literal} ^{literal}"/>',
  ]) {
    assert.deepEqual(mixed(body), [], body);
    for (const producer of ['Hson.document`' + body + '`', JSON.stringify(body)]) {
      const result = inspect(application('<main/>', '{x:{document:' + producer + '}}'));
      assert.ok(result.diagnostics.every(issue => !issue.message.includes('Local Part references use ^{')), body);
    }
  }

  const literal = hsonLiveMap.create({
    ui: {parts: {label: Hson.part`<hson:part:p title="#{d.title}" "#{d.title}"/>`}},
    page: {document: Hson.document`<hson-part lib:at=ui/label/>`},
  });
  assert.match(literal.doc.must("page").render(), /<p title="#\{d.title\}">#\{d.title\}<\/p>/);

  const structural = '<hson-part #{c}/>';
  for (const [languageId, fileName, text] of [
    ['hson', 'old.hson', structural], ['typescript', 'old.ts', imports + 'Hson.document`' + structural + '`;'],
  ]) {
    const diagnostics = produce_document_diagnostics({ languageId: languageId!, fileName: file(fileName!), text: text! });
    assert.equal(diagnostics.length, 1);
    const start = text!.indexOf('#{');
    assert.deepEqual([diagnostics[0]!.code, diagnostics[0]!.range],
      ['HSON_PART_REFERENCE_INVALID', {start, end: start + 1}]);
    assert.match(diagnostics[0]!.message, /Local Part references use \^\{/);
  }
  assert.equal(mixed(structural)[0]?.range.start, structural.indexOf('#'));

  for (const coordinates of ['<hson-part lib:at=components/#{d}/>', '<hson:part:p <hson-part lib:at=components/#{d}/>/>']) {
    const tagged = imports + 'Hson.document`' + coordinates + '`;';
    for (const [text, issues] of [
      [coordinates, mixed(coordinates)],
      [tagged, produce_document_diagnostics({languageId: "typescript", fileName: file("old.ts"), text: tagged})],
    ] as const) {
      assert.equal(issues.length, 1);
      assert.equal(issues[0]?.code, "HSON_PART_REFERENCE_INVALID");
      assert.equal(text.slice(issues[0]?.range.start, issues[0]?.range.end), "#{d}");
    }
  }

  assert.throws(() => Hson.document`<hson-part lib:at=components/#{d}/>`, {code: "HSON_PART_REFERENCE_INVALID"});
  const connector = (kind: "data" | "doc") =>
    `<hson:part:main ${kind}:d="%{payload}" <hson-part lib:at=child :payload:${kind}="#{d}"/>/>`;
  const iteration = (directive: "for:item" | "per:key:value") =>
    `<hson:part:ul data:d="%{payload}" <li ${directive}="#{d}" "literal"/>/>`;
  for (const operand of [String.raw`\u0023{d}`, String.raw`\u005e{d}`]) {
    const [issue] = mixed(iteration("for:item").replace("#{d}", operand));
    assert.match(issue?.message ?? "", /requires one whole local/);
  }
  for (const body of [connector("data"), connector("doc"), iteration("for:item"), iteration("per:key:value")]) {
    for (const [text, issues] of [
      [body, mixed(body)],
      [tag(body), produce_document_diagnostics({languageId: "typescript", fileName: file("old.ts"), text: tag(body)})],
    ] as const) {
      const start = text.indexOf("#{d}");
      assert.equal(issues.length, 1, body);
      assert.deepEqual([issues[0]!.code, issues[0]!.range],
        ["HSON_PART_REFERENCE_INVALID", {start, end: start + 4}], body);
      assert.match(issues[0]!.message, /Local Part references use \^\{/);
    }
    const raw = inspect(application('<main/>', '{x:{document:' + JSON.stringify(body) + '}}'));
    assert.ok(raw.diagnostics.some(issue => issue.code === "HSON_PART_REFERENCE_INVALID"
      && /Local Part references use/.test(issue.message)), body);
  }
});
check("explicit optional references share requiredness and retain exact source facts", () => {
  const definition = '{x:{document:Hson.document`<hson:part:main data:model="%{payload?}" doc:control="%{content?}" title="%{title?}" "^{model.label?}" <hson-part ^{control?}/>/ >`}}'.replace('/ >', '/>');
  const result = inspect(application('<hson-part lib:at=components/x/>', definition));
  assert.deepEqual(result.codes, []);
  const source = result.facts.documents.find(document => document.parameters.some(parameter => parameter.name === 'payload'))!;
  assert.equal(source.parameterCompleteness, 'complete');
  assert.deepEqual([...source.signature!.requiredness.values()], ['optional', 'optional', 'optional']);
  assert.ok(source.parameters.flatMap(parameter => parameter.uses).every(use => use.optional));
  assert.ok(source.parameters.flatMap(parameter => parameter.uses).some(use => result.text.slice(use.location.start, use.location.end).includes('^{model.label?}')));
  const strict = inspect(application('<hson-part lib:at=components/x/>', definition.replace('%{title?}', '%{title}')));
  assert.deepEqual(strict.codes, ['HSON_PART_ARGUMENT_MISSING']);
  assert.match(strict.diagnostics[0]!.message, /title/);
  const invalid = inspect(application('<hson-part lib:at=components/x/>', definition.replace('^{model.label?}', '^{unknown.label?}')));
  assert.ok(invalid.codes.includes('HSON_PART_REFERENCE_INVALID'));
  assert.ok(invalid.slices.some(slice => slice.includes('^{unknown.label?}')));
});
check("conditional Data beneath empty and nested iterators does not invent missing inputs", () => {
  for (const child of ['<i for:row="^{rows}" "^{model.title}"/>',
    '<i for:row="^{rows}" <b per:key:value="^{model}" "^{value}"/>/>']) {
    const definition = '{x:{document:Hson.document`<hson:part:main part:optional data:rows="%{rows}" data:model="%{payload}" ' + child + '/>`}}';
    const result = inspect(application('<hson-part lib:at=components/x :rows:data={«»}/>', definition));
    assert.deepEqual(result.codes, []);
    const source = result.facts.documents.find(document => document.signature?.parameters.has('payload'))!;
    assert.equal(source.signature!.requiredness.get('payload'), 'conditional');
    assert.deepEqual(inspect(application('<hson-part lib:at=components/x :rows:data={«0»}/>', definition)).codes, [], 'composition determines executed conditional reads');
    const required = inspect(application('<hson-part lib:at=components/x :rows:data={«»}/>', definition.replace(' part:optional', '')));
    assert.deepEqual(required.codes, ['HSON_PART_ARGUMENT_MISSING']);
    assert.match(required.diagnostics[0]!.message, /payload/);
  }
});
check("known names and representation mismatches survive dynamically evaluated values", () => {
  const definition = '{x:{document:Hson.document`<hson:part:h1 "%{content?}"/>`}}';
  for (const [argument, code, slice] of [
    [':block:data="${dynamic}"', 'HSON_PART_ARGUMENT_UNKNOWN', ':block:data'],
    [':content:arr="${dynamic}"', 'HSON_PART_ARGUMENT_INVALID', ':content:arr'],
    [':content:doc="${dynamic}"', 'HSON_PART_ARGUMENT_INVALID', ':content:doc'],
    [':wrong:str="${dynamic}"', 'HSON_PART_ARGUMENT_UNKNOWN', ':wrong:str'],
  ]) {
    const result = inspect(application('<hson-part lib:at=components/x ' + argument + '/>', definition));
    assert.deepEqual(result.codes, [code]);
    assert.deepEqual(result.slices, [slice]);
  }
  const uncertain = application('<hson-part lib:at=components/${dynamic} :block:data="${dynamic}"/>', definition);
  assert.deepEqual(inspect(uncertain).codes, []);
  const missing = inspect(application('<hson-part lib:at=components/x :content:str="${dynamic}"/>', definition.replace('%{content?}', '%{content?} %{title}')));
  assert.deepEqual(missing.codes, ['HSON_PART_ARGUMENT_MISSING']);
  assert.deepEqual(missing.slices, ['lib:at']);
  assert.match(missing.diagnostics[0]!.message, /title/);
  const duplicate = application('<main @:same <hson-part @:same lib:at=components/x :wrong:str="${dynamic}"/>/>', definition);
  assert.deepEqual(inspect(duplicate).codes, [], 'invalid QUAD ownership withdraws value-independent contract evidence');
});
check("shared binding declarations enrich existing diagnostics without moving their primary ranges", () => {
  const definition = '{x:{document:Hson.document`<hson:part:main data:model=%{payload} <hson-part :body:doc=^{model}/>/ >`}}'.replace('/ >', '/>');
  const mismatch = inspect(application('<hson-part lib:at=components/x/>', definition));
  const issue = mismatch.diagnostics.find(issue => issue.message.includes('same declared representation'))!;
  assert.ok(issue);
  assert.equal(mismatch.text.slice(issue.start, issue.end), '^{model}');
  assert.equal(issue.related?.length, 1);
  assert.equal(mismatch.text.slice(issue.related![0]!.start, issue.related![0]!.end), 'model');
  assert.equal(issue.related![0]!.start, mismatch.text.indexOf('data:model') + 5);
  assert.equal(issue.related![0]!.file, file('app.ts'));
  const validDefinition = definition.replace('<hson-part :body:doc=^{model}/>', '<p title=^{model.title}/>');
  const contract = inspect(application('<hson-part lib:at=components/x/>', validDefinition));
  assert.deepEqual(contract.codes, ['HSON_PART_ARGUMENT_MISSING']);
  const missing = contract.diagnostics[0]!;
  assert.equal(contract.text.slice(missing.related![0]!.start, missing.related![0]!.end), 'model');
  assert.equal(collect_part_source_facts(ts, contract.program), contract.facts, 'immutable Program reuses analysis for diagnostics, completion and navigation');
  const edited = inspect(application('<hson-part lib:at=components/x/>', validDefinition.replaceAll('model', 'renamed')));
  assert.notEqual(edited.facts, contract.facts);
  assert.equal(edited.text.slice(edited.diagnostics[0]!.related![0]!.start, edited.diagnostics[0]!.related![0]!.end), 'renamed');
});
check("native TypeScript member navigation retains authored declarations through Parts mapped types", () => {
  const source = imports + 'const components = { heading: {document:"<hson:part:h1/>"} } as const;'
    + 'const loc = maps.locus.create({components:{parts:components}}); components.heading; loc.parts.components.heading;';
  edit('app.ts', source);
  const direct = service.getDefinitionAtPosition(file('app.ts'), source.indexOf('components.heading') + 12);
  const governed = service.getDefinitionAtPosition(file('app.ts'), source.lastIndexOf('heading') + 2);
  assert.equal(direct?.length, 1); assert.equal(governed?.length, 1);
  assert.deepEqual(governed![0]!.textSpan, direct![0]!.textSpan);
  assert.equal(governed![0]!.textSpan.start, source.indexOf('heading:'));
});
check("marked argument names remain distinct from iterator directives", () => {
  for (const name of ['for', 'per']) for (const kind of ['data', 'doc']) for (const optional of ['', '?']) {
    const content = kind === "data" ? '"^{local.title}"' : '<hson-part ^{local}/>';
    const operand = JSON.stringify(kind === "data" ? '<title "first">' : '<p "first"/>');
    const definition = `{x:{document:Hson.document\`<hson:part:main ${kind}:local=%{${name}${optional}} ${content}/>\`}}`;
    assert.deepEqual(inspect(application(`<hson-part lib:at=components/x :${name}:${kind}=${operand}/>`, definition)).codes, []);
  }
  assert.deepEqual(inspect(application('<hson-part lib:at=components/x :for:str="first" :per:str="second"/>',
    '{x:{document:Hson.document`<hson:part:p "%{for}:%{per}"/>`}}')).codes, []);
});
check("on-prefixed structured forwarding retains typed source facts and representation diagnostics", () => {
  for (const name of ['one', 'only', 'onload']) for (const kind of ['data', 'doc']) {
    const content = kind === 'data' ? '"^{local}"' : '<hson-part ^{local}/>';
    const definition = `{x:{document:Hson.document\`<hson:part:main ${kind}:local=%{payload} <hson-part lib:at=leaf :${name}:${kind}=^{local}/>/ >\`},leaf:{document:Hson.document\`<hson:part:section ${kind}:local=%{${name}} ${content}/ >\`}}`.replaceAll('/ >', '/>');
    const value = kind === 'data' ? '1' : '<b/>';
    const result = inspect(application(`<hson-part lib:at=components/x :payload:${kind}=${JSON.stringify(value)}/>`, definition));
    assert.deepEqual(result.codes, []);
    const source = result.facts.documents.find(document => document.connectors.some(connector => connector.attributes.some(attr => attr.name === `:${name}:${kind}`)))!;
    const uses = source.parameterSpellings.flatMap(parameter => parameter.uses).filter(use => use.supply === kind);
    assert.equal(uses.length, 1);
    assert.equal(uses[0]!.namespace, 'local');
    const wrong = definition.replace(`:${name}:${kind}=`, `:${name}:${kind === 'data' ? 'doc' : 'data'}=`);
    assert.ok(inspect(application(`<hson-part lib:at=components/x :payload:${kind}=${JSON.stringify(value)}/>`, wrong)).diagnostics
      .some(issue => /same declared representation|cannot widen or change established/.test(issue.message)));
  }
});
const eventDeclaration = (reference: string) => JSON.stringify(`<hson:event on:click :selection:data=${reference} {local:go()}>`);
check("Event links follow eight immutable declarations and one direct relative named import", () => {
  const exported = "import {Hson as E} from \"hson-live/hson\";\nexport const ev=E.event`<hson:event on:click data:argument_item=^{row.field} {local:go(<'item' ^{argument_item}>)}>`;";
  const producer = file("event-source.ts"), at = exported.indexOf("row.field");
  const member = (value: string, body = '"<hson:part:button data:row=%{rows} event:go/>"') =>
    '{document:' + body + ',events:{go:' + value + '}}';
  const call = (value: string) => 'maps.create({bits:{parts:{card:' + member(value) + '}}});';
  const imported = imports + 'import {ev as source} from "./event-source.js";\n';
  const targets = (source: string) => part_definition_targets(inspect(source).facts, producer, at).map(item => item.name);
  edit("event-source.ts", exported);
  edit("event-relay.ts", 'export {ev} from "./event-source.js";');
  try {
    for (const [setup, value, expected] of [
      ["", "(source)", 1], ["const alias=(source);", "alias", 1],
      ["const alias:string=source;", "alias", 0], ["let alias=source;", "alias", 0], ["declare const alias=source;", "alias", 0],
      ["", "source as string", 0], ["", "source satisfies string", 0], ["", "source!", 0],
      ["", "true ? source : source", 0], ["", "(() => source)()", 0],
      ["const a=b,b=a;", "a", 0], ["const {value}={value:source};", "value", 0],
    ] as const) assert.deepEqual(targets(imported + setup + call(value)), expected ? ["row"] : [], value);
    const aliases = Array.from({ length: 8 }, (_, i) => 'const a' + i + '=' + (i ? 'a' + (i-1) : 'source') + ';').join('');
    assert.deepEqual(targets(imported + aliases + call("a6")), ["row"]);
    assert.deepEqual(targets(imported + aliases + call("a7")), []);
    assert.deepEqual(targets(imported.replace("./event-source.js", "./event-relay.js") + call("source")), []);
    const direct = call("source");
    for (const expression of [
      direct.replace("events:{go:source}", "events:{...dynamic,go:source}"),
      direct.replace("card:{", "...dynamic,card:{"), direct.replace("bits:{", "...dynamic,bits:{"),
      direct.replace("{document:", "{...dynamic,document:"), direct.replace("parts:{", "...dynamic,parts:{"),
      "const table={go:source};" + direct.replace("{go:source}", "table"),
      direct.replace('document:"', 'document:condition ? dynamic : "'), direct.replace('document:"', 'document:("').replace('event:go/>"', 'event:go/>" as string)'),
      direct.replace("event:go/>", "/>"), direct.replace("{document:", "{unknownField:true,document:"),
      "function factory(){return " + direct + "}", direct.replace("source}", "later}") + "const later=source;",
      "const wrapped={" + "build(){" + direct + "}};",
    ]) assert.deepEqual(targets(imported + expression), [], expression);
    const original = imported + direct;
    assert.deepEqual(targets(original), ["row"]);
    edit("event-source.ts", exported.replace("export const ev=", "export let ev="));
    assert.deepEqual(targets(original), []);
    edit("event-source.ts", exported);
    assert.deepEqual(targets(original), ["row"]);
  } finally { remove("event-source.ts"); remove("event-relay.ts"); }
});

check("Document and imperative uses preserve each exact Part target", () => {
  for (const tagged of [true, false]) {
    const body = "<hson:event on:click data:argument_a=^{row.title} {local:go(<'a' ^{argument_a}>)}>";
    const declaration = imports + 'import {hsonLiveTree} from "hson-live"; const go='
      + (tagged ? 'Hson.event`' + body + '`' : JSON.stringify(body)) + ';';
    const part = '{document:"<hson:part:button data:row=%{rows} event:go/>",events:{go}}';
    const unsupported = 'const tree=hsonLiveTree.create.button(); if(condition) tree.listen.event(go); tree.actions.define("other",()=>{});';
    const result = inspect(declaration + unsupported + 'maps.create({page:{document:"<main/>",events:{go}},bits:{parts:{a:' + part + ',b:' + part + '}}});');
    const targets = part_definition_targets(result.facts, file("app.ts"), result.text.indexOf("row.title"));
    assert.deepEqual(targets.map(item => item.target.start), [...result.text.matchAll(/data:row/g)].map(m => m.index + 5));
    assert.deepEqual(result.codes, ["HSON_EVENT_REFERENCE_INVALID"]);
    assert.deepEqual(result.diagnostics[0]?.related?.map(r => result.text.slice(r.start,r.end)), ["{go}"]);
    const native = inspect(result.text.replace("on:click", "on:pointer:down").replace("row.title", "pointer.clientX").replaceAll("data:row", "data:pointer"));
    assert.deepEqual(part_definition_targets(native.facts, file("app.ts"), native.text.indexOf("pointer.clientX")), []);
  }
});

check("Deck-style literal admissions expose owner-specific Action declarations, required flags and Data Schemas", () => {
  const schema = 'const Args=Hson.schema`<hson:schema:data <root <\'index\' <number>>>>`;';
  const fields = '{target:"host", authority:"locus",handler(){},args:{required:true,schema:Args}}';
  const localCall = 'map.actions.define("deck-preview",()=>{},{args:{required:false,schema:Args}});';
  const cache = new HsonEditorCompletionCache(ts);
  for (const [owner, create, admit, domain, name] of [
    ["loc", 'hson.liveMap.locus.create({})', "admit", "host", "deck-advance"],
    ["map", "maps.create()", "admit", "local", "deck-preview"],
  ] as const) for (const part of [true,false]) {
    const doc = 'const pageTest=Hson.document`<main/>`;';
    const event = 'const go=Hson.event`<hson:event on:click {' + domain + ':deck-}>`;';
    const meta = part ? 'bits:{parts:{slide:{document:"<hson:part:button event:go/>",events:{go}}}}'
      : 'pageTest:{document:pageTest,events:{go}' + (domain === "host" ? ',access:"shared"' : '') + '}';
    const prefix = imports + schema + doc + event + 'const ' + owner + '=' + create + ';';
    const define = domain === "local" ? 'if(condition){' + localCall + '}'
      : 'const app=hson.liveHost.create({name:"deck",actions:{"deck-advance":' + fields + ',"deck-next":' + fields + '}});app.bind(loc);';
    const other = 'const unrelated=maps.create({}); unrelated.actions.define("deck-foreign",()=>{});';
    const app = prefix + (part ? define : '') + 'await ' + owner + '.' + admit + '({' + meta + '});' + (part ? '' : define) + other;
    const result = inspect(app);
    assert.deepEqual(result.codes, []);
    const action = result.facts.actionDeclarations.find(item => item.name === name);
    assert.ok(action);
    assert.equal(action.domain, domain);
    assert.equal(action.required, domain === "host");
    assert.ok(action.schema);
    assert.ok(action.schema.value.graph.capabilities.projectedRoot !== undefined);
    assert.equal(app.slice(action.schema.location.start, action.schema.location.end), 'Args');
    assert.equal(app.slice(action.location.start, action.location.end), JSON.stringify(name));
    const names = (text: string) => {
      const { program } = inspect(text);
      return cache.complete(file("app.ts"), text, revision, text.indexOf(':deck-') + ':deck-'.length, program)
        .map(item => item.candidate.label).filter(label => label.includes("deck-"));
    };
    assert.deepEqual(names(app).sort(), domain === "local" ? ["local:deck-preview"] : ["host:deck-advance","host:deck-next"]);
    assert.deepEqual(names(app.replace('({' + meta + '})', '(Object.fromEntries(dynamic))')), []);
  }
});

check("Action declarations retain their own contracts across duplicate keys and unrelated owners", () => {
  const fixture = imports + 'const map=maps.create(), other=maps.create({});'
    + 'const S=Hson.schema`<hson:schema:data <root <\'count\' <number>>>>`;'
    + 'map.actions.define("same",()=>{},{args:{required:true,schema:S}});'
    + 'if(condition) map.actions.define("same",()=>{},{args:{required:false}});'
    + 'other.actions.define("same",()=>{},{args:{required:true}});'
    + '(map as typeof map).actions.define("asserted",()=>{});'
    + 'dynamic.actions.define("unowned",()=>{}); map.actions.define(key,()=>{});';
  const { facts, codes } = inspect(fixture);
  assert.deepEqual(codes, []);
  const declarations = facts.actionDeclarations;
  assert.deepEqual(declarations.map(action => [action.name, action.domain, action.required, !!action.schema]),
    [["same", "local", true, true], ["same", "local", false, false], ["same", "local", true, false]]);
  assert.equal(declarations[0]!.owner, declarations[1]!.owner);
  assert.notEqual(declarations[0]!.owner, declarations[2]!.owner);
});

const actionContract = (members: string) => 'const Args=Hson.schema`<hson:schema:data <root <' + members + '>>>`;';
// The contract fixtures build the explicit Data argument from independently declared local values.
const namedEventApplication = (body: string, destination: string, aliases: Readonly<Record<string, string>> = {}) => {
  const fields: string[] = [];
  const locals = body.trimEnd().replace(/(^|\s):([A-Za-z_][\w-]*):(str|num|bool|data|arr|obj)=/gu,
    (_, space: string, name: string, type: string) => {
      const binding = aliases[name] ?? name;
      fields.push(`'${name}' ^{${binding}}`);
      return space + `${type}:${binding}=`;
    });
  return locals + ` {${destination}(${fields.length ? `<${fields.join(" ")}>` : ""})}`;
};
const attachedAction = (domain: "host" | "local", body: string, required = true, key = "run") =>
  application('<main/>', '{card:{document:Hson.document`<hson:part:button event:go/>`,events:{go:Hson.event`'
    + '<hson:event on:' + namedEventApplication(body.replace(' DEST ', ' '), domain + ':' + key) + '>`}}}',
    domain === "host" ? "maps.locus.create" : "maps.create")
  + (domain === "local" ? '\nloc.actions.define("run", () => {}, {args:{required:' + required + ',schema:Args}});'
    : '\nimport { hsonLiveHost } from "hson-live/livehost";\nconst app = hsonLiveHost.create({name:"app",actions:{'
      + 'run:{target:"host", authority:"locus",handler(){},args:{required:' + required + ',schema:Args}}}});\napp.bind(loc);');

check("tagged outcomes preserve contextual, lexical, and attachment source boundaries", () => {
  for (const member of ["ok", "'ok'"]) {
    const escapes = String.raw`\u0041`.repeat(12);
    const source = imports + 'const tagged = Hson.event`<hson:event on:click :x:str="' + escapes
      + '" {local:RUN()} ' + member + ' {local:DONE(^{result.message?})}>`;';
    const documentTail = 'maps.create({ page: { document: "<main/>", events: { open: tagged } } });';
    const partTail = 'maps.create({ parts: { parts: { open: { document: "<hson:part:button event:open/>", events: { open: tagged } } } } });';
    assert.deepEqual(inspect(source + documentTail).codes, []);
    assert.deepEqual(inspect(source + partTail).codes, []);
    const direct = inspect(source.replace("^{result.message?}", "^{caption}") + documentTail);
    assert.ok(direct.diagnostics.some(issue => /no lexical Part bindings/.test(issue.message)));
    assert.deepEqual(direct.slices, ["^{caption}"]);
    const collision = inspect(source + partTail.replace("event:open", "str:result=%{title} event:open"));
    assert.ok(collision.diagnostics.some(issue => /conflicts with the Event outcome binding/.test(issue.message)));
  }
});

check("attached host and local Action contracts validate exact payloads and authored locations", () => {
  for (const domain of ["host", "local"] as const) {
    const schema = actionContract("'a' <string> 'note' optional <string>");
    assert.deepEqual(inspect(schema + attachedAction(domain, 'click DEST :a:str="12"')).codes, []);
    assert.deepEqual(inspect(schema + attachedAction(domain, 'click DEST :a:str=""')).codes, []);
    const bad = inspect((schema + attachedAction(domain, 'click DEST \n  :note:str="🧪" :a:num=12')).replaceAll('\n', '\r\n'));
    assert.deepEqual(bad.codes, ['HSON_EVENT_ARGUMENT_INVALID']);
    assert.deepEqual(bad.slices, ['num:a=12']);
    assert.deepEqual(bad.diagnostics[0]?.related?.map(({ start, end }) => bad.text.slice(start, end)), ['Args', 'event:go']);
    const omitted = inspect(schema + attachedAction(domain, 'click DEST '));
    assert.deepEqual(omitted.codes, ['HSON_EVENT_INPUT_REQUIRED']);
    assert.match(omitted.slices[0]!, /^Hson\.event`/);
    assert.deepEqual(omitted.diagnostics[0]?.related?.map(({ start, end }) => omitted.text.slice(start, end)), ['true', 'event:go']);
    assert.deepEqual(inspect(schema + attachedAction(domain, 'click DEST ', false)).codes, []);
    assert.deepEqual(inspect(schema + attachedAction(domain, 'click DEST :note:str="ok"')).codes, ['HSON_EVENT_ARGUMENT_MISSING']);
    assert.deepEqual(inspect(schema + attachedAction(domain, 'click DEST :a:str="ok" :extra:bool=false')).slices, ['bool:extra=false']);
    const nullable = actionContract("'a' <oneof [<string>, <null>]> 'note' optional <string>");
    assert.deepEqual(inspect(nullable + attachedAction(domain, 'click DEST :a:data={null}')).codes, []);
    assert.deepEqual(inspect(nullable + attachedAction(domain, 'click DEST :a:data={null} :note:data={null}')).codes, ['HSON_EVENT_ARGUMENT_INVALID']);
    const exact = actionContract("'a' \"ready\" 'note' optional <string minlen=1>");
    assert.deepEqual(inspect(exact + attachedAction(domain, 'click DEST :a:str="ready" :note:str=""')).slices, ['str:note=""']);
    assert.deepEqual(inspect(exact + attachedAction(domain, 'click DEST :a:str="other"')).slices, ['str:a="other"']);
  }
});

check("unknown Event values preserve proven failures and nullable native alternatives", () => {
  const schema = actionContract("'x' <number min=1> 'a' <string>");
  const event = 'pointer:move DEST :x:num=^{pointer.clientX}';
  assert.deepEqual(inspect(schema + attachedAction("local", event + ' :a:str="ok"')).codes, []);
  assert.deepEqual(inspect(schema + attachedAction("local", event + ' :a:num=12')).slices, ['num:a=12']);
  assert.deepEqual(inspect(schema + attachedAction("local", event)).codes, ['HSON_EVENT_ARGUMENT_MISSING']);
  assert.deepEqual(inspect(actionContract("'a' <string>") + attachedAction("local", event + ' :a:str="ok"')).slices, ['num:x=^{pointer.clientX}']);
  assert.deepEqual(inspect(actionContract("'x' <string> 'a' <string>") + attachedAction("local", event + ' :a:str="ok"')).slices, ['num:x=^{pointer.clientX}']);
  const form = 'formdata DEST :a:data=^{formdata:get("field")}';
  assert.deepEqual(inspect(actionContract("'a' <null>") + attachedAction("local", form)).codes, []);
  assert.deepEqual(inspect(actionContract("'a' <number>") + attachedAction("local", form)).codes, ['HSON_EVENT_ARGUMENT_INVALID']);
  const reference = attachedAction("local", 'click DEST :a:data=^{row.value}').replace('hson:part event', 'hson:part data:row=%{row} event');
  assert.deepEqual(inspect(actionContract("'a' <string>") + reference).codes, []);
  const union = 'const Args=Hson.schema`<hson:schema:data <root <oneof [<\'a\' <string> \'tag\' "one">,'
    + '<\'a\' <number> \'tag\' "two">]>>>`;';
  assert.deepEqual(inspect(union + attachedAction("local", 'click DEST :tag:str="two"')).codes, ['HSON_EVENT_ARGUMENT_MISSING']);

});

check("Part Event fields follow receiving absence at the definition and at concrete invocations", () => {
  const interpolation = ':extra:str="Label: ^{label}"';
  const closed = "'a' <string>", withOptionalNumber = closed + " 'extra' optional <number>";
  const fixture = (domain: "host" | "local", members: string, operands: string, supplied?: string, receiver = 'str:label=%{label?}') =>
    actionContract(members) + attachedAction(domain, 'click DEST ' + operands).replace('hson:part event', 'hson:part ' + receiver + ' event')
      .replace('<main/>', supplied === undefined ? '<main/>' : '<main <hson-part lib:at=components/card' + supplied + '/>/>');
  for (const domain of ["host", "local"] as const) {
    const check = (members: string, supplied?: string, control = ':a:str="ok"') =>
      inspect(fixture(domain, members, control + ' ' + interpolation, supplied));
    for (const members of [closed, withOptionalNumber]) {
      assert.deepEqual(check(members).codes, [], "an uninvoked reusable Part does not prove presence");
      assert.deepEqual(check(members, '').codes, [], "an omitted input produces only the control field");
      for (const supplied of [' :label:str="Ready"', ' :label:str=""']) {
        const bad = check(members, supplied);
        assert.deepEqual(bad.codes, ['HSON_EVENT_ARGUMENT_INVALID']);
        assert.deepEqual(bad.slices, [interpolation.replace(":extra:str=", "str:extra=")]);
        assert.deepEqual(bad.diagnostics[0]?.related?.map(({ start, end }) => bad.text.slice(start, end)), ['Args', 'event:go']);
        assert.deepEqual(check(closed + " 'extra' <string>", supplied).codes, []);
      }
    }
    assert.deepEqual(check(closed, ' :label:str=${dynamic}').codes, [], "an unavailable input supplies no static value proof");
    assert.deepEqual(inspect(fixture(domain, closed, ':a:str="ok" ' + interpolation, undefined, 'str:label=%{label}')).slices, [interpolation.replace(":extra:str=", "str:extra=")]);
    assert.deepEqual(check(closed, '', ':a:num=12').slices, ['num:a=12']);
    const missing = check(closed + " 'extra' <string>", '');
    assert.deepEqual(missing.codes, ['HSON_EVENT_ARGUMENT_MISSING']);
    assert.match(missing.slices[0]!, /^Hson\.event\x60/);
    assert.deepEqual(missing.diagnostics[0]?.related?.map(({ start, end }) => missing.text.slice(start, end)), ['Args', 'event:go']);
    const emptyArgs = fixture(domain, "'extra' optional <string>", interpolation, '');
    assert.deepEqual(inspect(emptyArgs).codes, [], "all omitted fields still supply an empty object");
    assert.deepEqual(inspect(emptyArgs.replace("'extra' optional <string>", "'extra' <string>")).codes, ['HSON_EVENT_ARGUMENT_MISSING']);
    assert.deepEqual(inspect(fixture(domain, closed, '', '', '')).codes, ['HSON_EVENT_INPUT_REQUIRED']);
  }
  const data = (members: string, operand: string, supplied: string) =>
    inspect(fixture("local", members, ':a:str="ok" ' + operand, supplied, 'data:model=%{model?}'));
  const strict = ':extra:str="Label: ^{model.label}"';
  assert.deepEqual(data(closed + " 'extra' <string>", strict, '').codes, ['HSON_EVENT_ARGUMENT_MISSING']);
  assert.deepEqual(data(closed, strict, ' :model:data={<>}').codes.filter(code => code.startsWith('HSON_EVENT_ARGUMENT')), []);
  const optional = ':extra:data=^{model.label?}';
  assert.deepEqual(data(closed + " 'extra' <null>", optional, ' :model:data={<>}').codes, ['HSON_EVENT_ARGUMENT_MISSING']);
  assert.deepEqual(data(closed + " 'extra' <null>", optional, ' :model:data={<label null>}').codes, []);
  assert.deepEqual(data(closed, optional, ' :model:data={<label null>}').slices, [optional.replace(":extra:data=", "data:extra=")]);
  const nil = data(withOptionalNumber, optional, ' :model:data={<label null>}');
  assert.deepEqual(nil.codes, ['HSON_EVENT_ARGUMENT_INVALID']);
  assert.deepEqual(nil.slices, [optional.replace(":extra:data=", "data:extra=")]);
  assert.match(nil.diagnostics[0]?.message ?? "", /expected number; received null/);
  assert.deepEqual(data(withOptionalNumber, optional, ' :model:data={<>}').codes, []);
  assert.deepEqual(data(withOptionalNumber, optional, ' :model:data={<label 7>}').codes, []);
  assert.deepEqual(data(closed + " 'extra' optional <oneof [<number>, <null>]>", optional, ' :model:data={<label null>}').codes, []);
  assert.deepEqual(data(closed + " 'extra' optional 8", optional, ' :model:data={<label 7>}').slices, [optional.replace(":extra:data=", "data:extra=")]);
  assert.deepEqual(data(withOptionalNumber, optional, ' :model:data="${dynamic}"').codes, []);
  assert.deepEqual(inspect(fixture("local", withOptionalNumber, ':a:num=12 ' + optional,
    ' :model:data="${dynamic}"', 'data:model=%{model?}')).slices, ['num:a=12']);
});

check("a reused Event reports every invalid Part attachment once regardless of declaration order", () => {
  const operand = ':extra:str="Label: ^{label}"';
  const member = (name: string) => name + ':{document:Hson.document`<hson:part:button str:label=%{caption?} event:'
    + name + '/>`,events:{' + name + ':shared}}';
  const invoke = (name: string, caption = "") => '<hson-part lib:at=components/' + name + caption + '/>';
  const schema = actionContract("'a' <string>") + 'const shared=Hson.event`<hson:event on:click ' + namedEventApplication(':a:str="ok" ' + operand, "local:run") + '>`;';
  const run = (order: readonly string[], body: string) => inspect(schema + application('<main ' + body + '/>', '{'
    + order.map(member).join(",") + '}') + 'loc.actions.define("run", () => {}, {args:{schema:Args}});');
  const related = (result: ReturnType<typeof inspect>) => result.diagnostics.map(diagnostic =>
    diagnostic.related?.map(({ start, end }) => result.text.slice(start, end)).at(-1)).sort();
  const supplied = ' :caption:str="Ready"';
  for (const order of [["left", "right"], ["right", "left"]]) {
    const mixed = run(order, invoke("left") + invoke("right", supplied).repeat(2));
    assert.deepEqual(mixed.codes, ['HSON_EVENT_ARGUMENT_INVALID']);
    assert.deepEqual(mixed.slices, [operand.replace(":extra:str=", "str:extra=")]);
    assert.deepEqual(related(mixed), ['event:right']);
    const both = run(order, invoke("left", supplied) + invoke("right", supplied));
    assert.deepEqual(both.codes, ['HSON_EVENT_ARGUMENT_INVALID', 'HSON_EVENT_ARGUMENT_INVALID']);
    assert.deepEqual(both.slices, [operand, operand].map(value => value.replace(":extra:str=", "str:extra=")));
    assert.deepEqual(related(both), ['event:left', 'event:right']);
    const unknown = run(order, invoke("left", ' :caption:str="${dynamic}"') + invoke("right", supplied));
    assert.deepEqual(related(unknown), ['event:right']);
  }
});

check("host Action checking requires a unique static Application binding to the Event owner", () => {
  const schema = actionContract("'a' <string>");
  const text = schema + attachedAction("host", 'click DEST :a:num=12');
  const empty = 'const other = maps.locus.create({});';
  const unrelated = 'const unrelated = hsonLiveHost.create({name:"other",actions:{'
    + 'run:{target:"host", authority:"locus",handler(){},args:{schema:Args}}}});';
  const bound = 'app.bind(loc);';
  assert.deepEqual(inspect(text).codes, ['HSON_EVENT_ARGUMENT_INVALID']);
  assert.deepEqual(inspect(schema + attachedAction("host", 'click DEST ', true, 'undeclared')).codes, []);
  assert.deepEqual(inspect(text.replace('host:run', 'local:run')).codes, []);
  assert.deepEqual(inspect(text.replace(bound, '')).codes, []);
  assert.deepEqual(inspect(text.replace(bound, empty + 'app.bind(other);')).codes, []);
  assert.deepEqual(inspect(text + empty + unrelated + 'unrelated.bind(other);').codes, ['HSON_EVENT_ARGUMENT_INVALID']);
  assert.deepEqual(inspect(text + empty + 'app.bind(other);').codes, ['HSON_EVENT_ARGUMENT_INVALID']);
  assert.deepEqual(inspect(text + unrelated + 'unrelated.bind(loc);').codes, []);
  assert.deepEqual(inspect(text + unrelated + 'if(condition) unrelated.bind(loc);').codes, []);
  assert.deepEqual(inspect(text.replace(bound, 'if(condition) ' + bound)).codes, []);
  assert.deepEqual(inspect(text.replace(bound, 'dynamic.bind(loc);')).codes, []);
  assert.deepEqual(inspect(text.replace('target:"host", authority:"locus"', 'target:"host"')).codes, []);
  assert.deepEqual(inspect(text.replace(' event:go', '')).codes, []);
  assert.deepEqual(inspect(text.replace('schema:Args', 'schema:dynamic')).codes, []);
  assert.deepEqual(inspect(text.replace('import { hsonLiveHost } from "hson-live/livehost";',
    'declare const hsonLiveHost: typeof import("hson-live/livehost").hsonLiveHost;')).codes, []);
});

check("a shared Event is checked against each established Application owner", () => {
  const text = imports + 'import {hsonLiveHost} from "hson-live/livehost";'
    + 'const StringArgs=Hson.schema`<hson:schema:data <root <\'a\' <string>>>>`;'
    + 'const NumberArgs=Hson.schema`<hson:schema:data <root <\'a\' <number>>>>`;'
    + "const shared=Hson.event`<hson:event on:click num:a=12 {host:run(<'a' ^{a}>)}>`;"
    + 'const left=maps.locus.create({parts:{parts:{card:{document:Hson.document`<hson:part:button event:left/>`,events:{left:shared}}}}});'
    + 'const right=maps.locus.create({parts:{parts:{card:{document:Hson.document`<hson:part:button event:right/>`,events:{right:shared}}}}});'
    + 'const A=hsonLiveHost.create({name:"left",actions:{run:{target:"host", authority:"locus",args:{required:true,schema:StringArgs},handler(){}}}});A.bind(left);'
    + 'const B=hsonLiveHost.create({name:"right",actions:{run:{target:"host", authority:"locus",args:{required:true,schema:NumberArgs},handler(){}}}});B.bind(right);';
  const observed = inspect(text);
  assert.deepEqual(observed.codes, ["HSON_EVENT_ARGUMENT_INVALID"]);
  assert.deepEqual(observed.slices, ['num:a=12']);
  assert.deepEqual(observed.diagnostics[0]?.related?.map(({start, end}) => text.slice(start, end)), ["StringArgs", "event:left"]);
});

check("typed named Application Actions retain exact contracts across direct imports", () => {
  const attached = attachedAction("host", 'click DEST :a:num=12');
  const text = attached.slice(0, attached.indexOf('const app = '))
    + 'const app = hsonLiveHost.create({name:"app",actions:{run}});app.bind(loc);';
  const action = 'const run: LiveHostGovernedActionDefinition<typeof Args, true> = {'
    + 'target:"host", authority:"locus",handler(){},args:{required:true,schema:Args}};';
  const typeImport = 'import type { LiveHostGovernedActionDefinition } from "hson-live/livehost";';
  const schema = actionContract("'a' <string>");
  const local = inspect(typeImport + schema + action + text);
  assert.deepEqual(local.codes, ['HSON_EVENT_ARGUMENT_INVALID']);
  assert.deepEqual(local.slices, ['num:a=12']);
  assert.deepEqual(inspect(schema + action.replace(/: LiveHostGovernedActionDefinition[^=]+/, ' ') + text).codes, []);
  assert.deepEqual(inspect(typeImport.replace('import type { LiveHostGovernedActionDefinition } from "hson-live/livehost";',
    'type LiveHostGovernedActionDefinition<A,B> = any;') + schema + action + text).codes, []);
  edit('action.ts', imports + typeImport + schema + 'export ' + action);
  try {
    const imported = inspect('import { run } from "./action.js";' + text);
    assert.deepEqual(imported.codes, ['HSON_EVENT_ARGUMENT_INVALID']);
    assert.deepEqual(imported.slices, ['num:a=12']);
    const related = imported.diagnostics[0]?.related?.[0];
    assert.equal(related?.file, file('action.ts'));
    const source = files.get(file('action.ts'))!;
    assert.equal(source.slice(related?.start, related?.end), 'Args');
  } finally { remove('action.ts'); }
});

check("Action Schema edits update diagnostics while reusing the attached Event body", () => {
  const editorHost = { ...host };
  const editor = install_live_schema_view(ts, editorHost, file('tsconfig.json'));
  const event = 'import {Args} from "./action-schema.js";'
    + attachedAction("local", 'click DEST :a:str="🧪" :extra:str="Label: ^{label}"')
      .replace('hson:part event', 'hson:part str:label=%{label?} event');
  edit('app.ts', event);
  const diagnostics = () => { editor.refresh(); return editor.candidate_diagnostics(file('app.ts')); };
  const upstream = (members: string) => edit('action-schema.ts', imports + 'export ' + actionContract(members));
  try {
    upstream("'a' <number>");
    assert.deepEqual(diagnostics().map(d => event.slice(d.start!, d.start! + d.length!)), ['str:a="🧪"']);
    const before = collect_part_source_facts(ts, editor.authoredService.getProgram()!);
    const body = [...before.parsedEvents.values()][0]!.event.bindings[0]!.operand;
    assert.deepEqual([...editor.changed_diagnostic_files()], [file('app.ts')]);
    upstream("'a' <string>");
    assert.deepEqual([...editor.changed_diagnostic_files()], [file('app.ts')]);
    assert.deepEqual(diagnostics(), []);
    const after = collect_part_source_facts(ts, editor.authoredService.getProgram()!);
    assert.equal([...after.parsedEvents.values()][0]!.event.bindings[0]!.operand, body);
    upstream("'a' <number> 'next' <string>");
    assert.equal(diagnostics().length, 2);
    upstream("'a' <string>");
    assert.deepEqual([...editor.changed_diagnostic_files()], [file('app.ts')]);
    assert.deepEqual(diagnostics(), []);
  } finally { editor.dispose(); remove('action-schema.ts'); }
});

check("authored diagnostic recipients follow the Program's case rules", () => {
  const name = "Prİme.ts", recipient = file(name);
  const body = (local: string) => imports + 'maps.create({group:{parts:{p:{document:\'<hson:part:p "^{'
    + local + '}"/>\'}}}});';
  try {
    for (const sensitive of [false, true]) {
      edit(name, body("absent"));
      const base = { ...host, useCaseSensitiveFileNames: () => sensitive, getScriptFileNames: () => [recipient] };
      const native = ts.createLanguageService(base);
      const view = create_schema_language_service(ts, native, base, file("tsconfig.json"));
      try {
        assert.deepEqual([...view.changedDiagnosticFiles()], [recipient]);
        const lookup = sensitive ? recipient : file("prİme.ts");
        assert.ok(view.getSemanticDiagnostics(lookup).some(issue => issue.code === 95002
          && issue.file?.fileName === recipient && String(issue.messageText).includes("absent")));
        assert.deepEqual([...view.changedDiagnosticFiles()], []);
        edit(name, 'export {};');
        assert.deepEqual([...view.changedDiagnosticFiles()], [recipient]);
        assert.deepEqual([...view.changedDiagnosticFiles()], []);
      } finally { view.dispose(); }
    }
  } finally { remove(name); }
});

check("general Part alternatives preserve lexical and write diagnostics independently of Event links", () => {
  for (const expression of ["A", "A as string", "A satisfies string", "true ? A : A"]) {
    for (const metadata of ["", ",events:{go}", ",events:dynamic"]) {
      const source = (body: string, argument: string) => imports
        + "const go=\"<hson:event on:click data:argument_x=^{row.title} {local:go(<'x' ^{argument_x}>)}>\"; const A=" + JSON.stringify(body) + ';'
        + 'const m=maps.create({group:{parts:{p:{document:' + expression + metadata + '}}}});'
        + 'm.parts.group.p.write({needed:' + argument + '});';
      const body = '<hson:part:p str:key=%{needed} "^{key}"/>';
      const invalid = inspect(source(body, '42'));
      assert.ok(static_part_reference_diagnostics(invalid.facts, ts, invalid.program.getTypeChecker())
        .some(issue => issue.message.includes('Part.write argument "needed" requires a string')));
      assert.deepEqual(inspect(source(body, '"ok"')).codes, []);
      assert.ok(inspect(source(body.replace('^{key}', '^{unknown}'), '"ok"')).diagnostics
        .some(issue => issue.message.includes('Missing Part local declaration "unknown"')));
      const attached = inspect(source('<hson:part:p data:row=%{needed} event:go/>', '{}'));
      const target = part_definition_targets(attached.facts, file("app.ts"), attached.text.indexOf("row.title"));
      assert.equal(target.length, Number(expression === "A" && metadata === ",events:{go}"));
    }
  }
});

check("Event owners require the selected package route and a concrete declaration site", () => {
  const meta = '{group:{parts:{p:{document:"<hson:part:p data:row=%{rows} event:go/>",events:{go}}}}}';
  const app = 'import {hsonLiveMap as M} from "hson-live"; const go=' + eventDeclaration('^{row.title}') + ';';
  const construction = 'M.create(' + meta + ')';
  const remapped = ts.createLanguageService({ ...host, getCompilationSettings: () => ({
    ...options, paths: { ...options.paths, "hson-live": [file("map-shim.ts")] },
  }) });
  try {
    const text = app + 'const m=' + construction + '; m.actions.define("run",()=>{});';
    edit("app.ts", text);
    for (const shim of ['export {hsonLiveMap} from "hson-live/livemap";',
      'export const hsonLiveMap={create:(x:unknown)=>x};', 'export {hsonLiveMap} from "hson-live/livemap";']) {
      edit("map-shim.ts", shim);
      const facts = collect_part_source_facts(ts, remapped.getProgram()!);
      assert.equal(facts.actionDeclarations.length, 0);
      assert.equal(facts.eventLiterals.size, 0);
      if (shim.startsWith("export {")) assert.ok(facts.batches.some(batch => batch.libraries.length > 0));
    }
    // General Library provenance still authorizes the reachable Part branch through this barrel.
    edit("app.ts", app + 'const A=\'<hson:part:p str:key=%{needed} "^{key}"/>\'; const m=M.create('
      + meta.replace('"<hson:part:p data:row=%{rows} event:go/>"', 'true ? A : opaque') + ');m.parts.group.p.write({needed:42});');
    const program = remapped.getProgram()!;
    const forwarded = collect_part_source_facts(ts, program);
    assert.ok(static_part_reference_diagnostics(forwarded, ts, program.getTypeChecker())
      .some(issue => issue.message.includes('Part.write argument "needed" requires a string')));
    assert.equal(forwarded.eventLiterals.size, 0);
    for (const [prefix, count] of [["", 1], ["const m=", 1], ["declare const m=", 0], ["const m:any=", 0]] as const) {
      const { facts } = inspect(app + prefix + construction + ';');
      assert.equal(part_definition_targets(facts, file("app.ts"), app.indexOf("row.title")).length, count);
    }
    for (const [imported, receiver] of [
      ['import * as api from "hson-live/livemap";', "api.hsonLiveMap"],
      ['import {hsonLiveMap as api} from "hson-live/livemap";', "api"],
      ['import {hson as api} from "hson-live";', "api.liveMap"],
    ]) {
      const source = app + imported + 'const owner=' + receiver + '.create(' + meta + '); owner.actions.define("run",()=>{});';
      const { facts } = inspect(source);
      assert.deepEqual(facts.actionDeclarations.map(item => item.name), ["run"]);
      assert.equal(part_definition_targets(facts, file("app.ts"), app.indexOf("row.title")).length, 1);
    }
    const sibling = inspect(app + 'declare const bad=' + construction + '; const good=' + construction
      + '; bad.actions.define("bad",()=>{});good.actions.define("good",()=>{});');
    assert.deepEqual(sibling.facts.actionDeclarations.map(item => item.name), ["good"]);
    assert.equal(part_definition_targets(sibling.facts, file("app.ts"), app.indexOf("row.title")).length, 1);
    edit("owner.ts", 'import {hsonLiveMap as M} from "hson-live";export const m=M.create();');
    for (const [module, awaited, count] of [["owner", false, 1], ["owner", true, 0],
      ["relay", false, 0], ["relay", true, 0], ["owner", false, 1]] as const) {
      edit("relay.ts", 'import {m as original} from "./owner.js";export const m=' + (awaited ? 'await ' : '') + 'original;');
      const { facts } = inspect(app + 'import {m} from "./' + module + '.js";const selected='
        + (module === "owner" && awaited ? 'await m' : '(m)') + ';selected.admit(' + meta
        + ');selected.actions.define("run",()=>{});');
      assert.equal(facts.actionDeclarations.length, count);
      assert.equal(part_definition_targets(facts, file("app.ts"), app.indexOf("row.title")).length, count);
    }
  } finally {
    remapped.dispose();
    for (const name of ["map-shim.ts", "owner.ts", "relay.ts"]) remove(name);
  }
});

check("qualified Part writes retain known types across Document and Event eligibility boundaries", () => {
  for (const marker of ["", " event:go"]) for (const expression of ["D", "D as string", "D satisfies string", "true ? D : dynamic"]) {
    const text = imports + 'const D=\'<hson:part:p str:k=%{needed}' + marker + ' "^{k}"/>\';'
      + 'const o=maps.create({g:{parts:{p:{document:' + expression
      + ",events:{go:\"<hson:event on:click {local:go()}>\"}},sibling:{document:\"<hson:part:i/>\"}}}});"
      + 'o.parts.g.p.write({needed:42});o.parts.g.p.write({needed:"ok"});';
    const { facts, program } = inspect(text);
    const diagnostics = static_part_reference_diagnostics(facts, ts, program.getTypeChecker());
    assert.deepEqual(diagnostics.map(item => text.slice(item.start, item.end)), ["42"]);
    assert.equal(facts.writes[0]?.definition.signature?.parameters.get("needed"), "str");
    assert.deepEqual(facts.batches[0]?.libraries[0]?.members.map(member => member.name), ["p", "sibling"]);
  }
});

check("Schema collection admission reads a genuine forwarded Event value independently of attachment eligibility", () => {
  edit("shim.ts", 'export {Hson} from "hson-live";');
  edit("producer.ts", "import {Hson} from \"hson-live/hson\";export const e=Hson.event`<hson:event on:click {local:go()}>`;");
  const remapped = ts.createLanguageService({ ...host, getCompilationSettings: () => ({
    ...options, paths: { ...options.paths, "hson-live/hson": [file("shim.ts")] },
  }) });
  try {
    for (const selected of ["e", "e as typeof e", "e satisfies typeof e"]) for (const tag of ["p", "h1"]) {
      edit("app.ts", imports + 'import {e} from "./producer.js";const go=' + selected + ';'
        + 'const S=Hson.schema`<hson:schema:document any>`;'
        + 'const m=maps.create({page:{document:Hson.document`<main <hson-part lib=bits lib:at=title/>/>`,schema:S},'
        + 'bits:{parts:{title:{document:"<' + tag + ' hson:part/>",events:{go}}}},'
        + 'peer:{parts:{title:{document:"<hson:part:h1/>"}}}});');
      const program = remapped.getProgram()!, facts = collect_part_source_facts(ts, program);
      assert.deepEqual(facts.batches[0]!.libraries.flatMap(library => library.members.map(member => member.admission)), ["qualified", "qualified"]);
      assert.equal(facts.eventOwners.size, 0);
      const diagnostics = static_schema_candidate_diagnostics(ts, program);
      assert.deepEqual(diagnostics, []);
    }
    edit("producer.ts", "import {Hson} from \"hson-live/hson\";export const e=Hson.event`<hson:event on:click data:argument_x=^{row.id} {local:go(<'x' ^{argument_x}>)}>`;");
    edit("app.ts", imports + 'import {e} from "./producer.js";maps.create({g:{parts:{p:{'
      + 'document:"<hson:part:i data:row=%{rows} event:go/>",events:{go:e}}}}});');
    const forwarded = collect_part_source_facts(ts, remapped.getProgram()!);
    assert.equal(forwarded.batches[0]!.libraries[0]!.members[0]!.admission, "qualified");
    assert.equal(forwarded.eventOwners.size, 0);
    assert.equal(forwarded.eventLiterals.size, 0);
  } finally { remapped.dispose(); remove("shim.ts"); remove("producer.ts"); }
});

check("scalar receiving kinds survive opaque, invalid and unused Event operands without inventing a read", () => {
  for (const [event, alias, read, unused] of [
    [':note:str=^{label}', 'E', true, false], [':note:str=%{needed}', 'E', true, false],
    [':note:str=^{label}', 'E as typeof E', false, false], [':note:str=^{label}', 'E satisfies typeof E', false, false],
    ['', 'E', false, true], [':note:str=^{absent}', 'E', false, true], [':note:str=^{label}', 'dynamic', false, false],
    ['invalid=', 'E', false, false],
  ] as const) {
    for (const textRead of [false, true]) {
      const text = imports + 'const E="<hson:event on:click ' + event + ' {local:go()}>";const go=' + alias + ';'
        + 'const m=maps.create({g:{parts:{p:{document:\'<hson:part:p str:label=%{needed} event:go'
        + (textRead ? ' "^{label}"' : '') + '/>\',events:{go}}}}});'
        + 'm.parts.g.p.write({needed:42});m.parts.g.p.write({needed:"ok"});';
      const { facts, program, diagnostics } = inspect(text);
      const doc = facts.batches[0]!.libraries[0]!.members[0]!.documents[0]!;
      assert.equal(doc.parameters.find(parameter => parameter.name === "needed")?.uses.some(use => use.context === "event"), read, event + alias);
      assert.equal(diagnostics.some(issue => issue.message.includes("Unused Part str")), false);
      assert.deepEqual(static_part_reference_diagnostics(facts, ts, program.getTypeChecker()).filter(issue => issue.message.includes("Part.write"))
        .map(issue => text.slice(issue.start, issue.end)), ["42"], event + alias);
    }
  }
});

check("write diagnostics use the selected receiving declaration and exact argument span", () => {
  for (const { name, source, kind } of part_write_target_cases) {
    const { facts, program } = inspect(source);
    const writes = static_part_reference_diagnostics(facts, ts, program.getTypeChecker()).filter(item => item.message.startsWith("Part.write"));
    const value = kind === "str" ? "81" : '"ok"';
    const start = source.lastIndexOf(value);
    const binding = source.indexOf(kind + ':label=%{needed}') + (kind?.length ?? 0) + 1;
    assert.deepEqual(writes.map(issue => [issue.file, issue.code, issue.start, issue.end, issue.message,
      issue.related?.map(range => [range.file, range.start, range.end])]), kind ? [[file("app.ts"), "HSON_PART_ARGUMENT_INVALID",
      start, start + value.length, 'Part.write argument "needed" requires ' + (kind === 'str' ? 'a string.' : 'a finite number.'),
      [[file("app.ts"), binding, binding + "label".length]]]] : [], name);
  }
});

check("imported records preserve lexical navigation and the inline sibling's exact diagnostics", () => {
  const names = new Set<string>();
  try {
    for (const { name, source, dependencies } of imported_part_write_cases) {
      for (const [path, text] of Object.entries(dependencies)) { edit(path, text); names.add(path); }
      const { facts, program } = inspect(source);
      const writes = static_part_reference_diagnostics(facts, ts, program.getTypeChecker())
        .filter(issue => issue.message.startsWith("Part.write"));
      const record = dependencies["namespace-record.ts"];
      const declaration = (source: string, fileName: string, field: string) => {
        const start = source.indexOf(field + "=%{");
        return [file(fileName), start, start + field.length];
      };
      const expected = [
        ["peer", '"bad"', declaration(source, "app.ts", "peerLabel")] as const,
      ];
      assert.deepEqual(writes.map(issue => [
        issue.file, issue.code, issue.start, issue.end, issue.related?.map(range => [range.file, range.start, range.end]),
      ]), expected.map(([key, value, binding]) => {
        const start = source.indexOf(key + ":" + value) + key.length + 1;
        return [file("app.ts"), "HSON_PART_ARGUMENT_INVALID", start, start + value.length, [binding]];
      }), name);
      const offset = record.indexOf("^{label}") + 2;
      const definitions = part_definition_targets(facts, file("namespace-record.ts"), offset);
      assert.deepEqual(definitions.map(({ target }) => [target.file, target.start, target.end]),
        [declaration(record, "namespace-record.ts", "label")], name);
    }
  } finally { for (const name of names) remove(name); }
});

check("Part writes check independently known keys through Library aliases and partial records", () => {
  const part = '{document:\'<hson:part:p str:s=%{needed} num:n=%{count} MARK "^{s}:^{n}"/>\',events:{go}}';
  const table = '{g:{parts:{p:' + part + ',peer:{document:"<hson:part:b/>"}}}}';
  const calls = ['needed:41, extra:"ok"', 'extra:"ok", needed:42', 'needed:"ok", extra:1',
    'needed:43, count:"wrong", extra:"x"', 'needed:44, extra:1, extra:2', 'needed:1, needed:2, count:"duplicate sibling"',
    'needed:45, ...dynamic', '...dynamic, needed:46', 'needed:47, [key]:0', 'unknown:1'];
  try {
    for (const marker of ["", "event:go"]) for (const alias of ["E", "E as typeof E"]) for (const route of ["inline", "local", "import"]) {
      const declarations = "const E=\"<hson:event on:click {local:go()}>\";const go=" + alias + ';';
      const libraries = table.replace("MARK", marker);
      const named = 'const libraries=' + libraries + ' as const;';
      edit("libraries.ts", declarations + 'export ' + named);
      const text = imports + declarations + (route === "import" ? 'import {libraries} from "./libraries.js";' : route === "local" ? named : '')
        + 'const m=maps.create(' + (route === "inline" ? libraries : 'libraries') + ');'
        + calls.map(fields => 'm.parts.g.p.write({' + fields + '});').join('');
      const { facts, program } = inspect(text);
      const diagnostic = static_part_reference_diagnostics(facts, ts, program.getTypeChecker()).filter(issue => issue.message.includes("Part.write"));
      assert.deepEqual(diagnostic.map(issue => text.slice(issue.start, issue.end)), route === "import" ? [] : ["41","42","43",'"wrong"',"44",'"duplicate sibling"',"46"], route);
      assert.equal(facts.writes.some(write => write.partial), route !== "import");
      if (route !== "inline" || alias !== "E") assert.equal(facts.eventOwners.size, 0);
    }
    for (const parts of ['p:dynamic', 'p:' + part + ',...dynamic', 'p:' + part + ',p:dynamic']) {
      const { facts } = inspect(imports + 'const go=dynamic;const m=maps.create({g:{parts:{' + parts.replace("MARK","") + '}}});m.parts.g.p.write({needed:42});');
      assert.equal(facts.writes.length, 0);
    }
  } finally { remove("libraries.ts"); }
});



check("a direct imported owner follows its selected value through legal type-space merges", () => {
  const text = imports + 'import {o} from "./owner.js";'
    + "const go=\"<hson:event on:click data:argument_x=^{row.id} data:argument_y=^{absent.id} {local:go(<'x' ^{argument_x} 'y' ^{argument_y}>)}>\";"
    + 'o.admit({g:{parts:{p:{document:"<hson:part:p data:row=%{rows} event:go/>",events:{go}}}}});'
    + 'o.actions.define("owned",()=>{});const peer=maps.create();peer.actions.define("peer",()=>{});';
  try {
    for (const [decl, valid] of [
      ["export const o=maps.create();", true],
      ["export type o=string;export const o=maps.create();", true], ["export const o=maps.create();export type o=string;", true],
      ["export interface o{};export const o=maps.create();", true], ["export type o=number;", false],
      ["export const o=maps.create();export const o=0;", false], ["export const o=0;export const o=maps.create();", false],
      ["export declare const o:ReturnType<typeof maps.create>;", false], ["export const other:number=false;export const o=maps.create();", true],
    ] as const) {
      edit("owner.ts", imports + decl);
      const { facts, diagnostics, program } = inspect(text);
      if (valid && !decl.includes("other")) assert.deepEqual(program.getSemanticDiagnostics(program.getSourceFile(file("owner.ts"))!), []);
      assert.deepEqual(facts.actionDeclarations.map(action => action.name), valid ? ["owned", "peer"] : ["peer"]);
      assert.equal(part_definition_targets(facts, file("app.ts"), text.indexOf("row.id")).length, Number(valid));
      assert.equal(diagnostics.some(issue => issue.message.includes('Unknown local reference "absent"')), valid);
    }
  } finally { remove("owner.ts"); }
});



check("general Schema composition retains qualified Parts with unused wrapped Event aliases", () => {
  for (const alias of ["event", "event as typeof event", "event satisfies typeof event"]) for (const tag of ["p", "h1"]) {
    const text = imports + 'const S=Hson.schema`<hson:schema:document any>`;'
      + "const event=Hson.event`<hson:event on:click {local:go()}>`;const selected=" + alias + ';'
      + 'maps.create({page:{document:Hson.document`<main <hson-part lib=bits lib:at=title/>/>`,schema:S},'
      + 'bits:{parts:{title:{document:"<' + tag + ' hson:part/>",events:{go:selected}}}}});';
    const { facts, program } = inspect(text);
    assert.equal(facts.eventOwners.size, 0);
    const errors = static_schema_candidate_diagnostics(ts, program);
    assert.deepEqual(errors, []);
  }
});

check("Event owner sites require the selected ordinary const and preserve valid neighbors", () => {
  const base = imports + "const go=\"<hson:event on:click data:argument_x=^{row.id} {local:run(<'x' ^{argument_x}>)}>\";";
  const call = 'maps.create({g:{parts:{p:{document:"<hson:part:p data:row=%{rows} event:go/>",events:{go}}}}});';
  for (const [before, after, valid] of [
    ["const m=", "", true], ["type m=string; const m=", "", true], ["const unrelated:number=false;const m=", "", true],
    ["const m=0;const m=", "", false], ["const m=", "const m=0;", false],
    ["// @ts-ignore\nconst m=0;\n// @ts-ignore\nconst m=", "", false],
    ["let m=", "", false], ["var m=", "", false], ["using m=", "", false], ["await using m=", "", false],
    ["declare const m=", "", false],
  ] as const) {
    const { facts } = inspect(base + before + call + after + 'm.actions.define("run",()=>{}); const sibling=maps.create();sibling.actions.define("other",()=>{});');
    assert.equal(part_definition_targets(facts, file("app.ts"), base.indexOf("row.id")).length, Number(valid), before);
    assert.deepEqual(facts.actionDeclarations.map(action => action.name), valid ? ["run","other"] : ["other"], before);
  }
  for (const kind of ["const","await using"]) {
    const { facts } = inspect(base + 'const owner=maps.create();' + kind + ' m=owner;m.admit('
      + call.slice('maps.create('.length) + 'm.actions.define("run",()=>{});');
    assert.equal(facts.eventOwners.size, Number(kind === "const"));
    assert.equal(facts.actionDeclarations.length, Number(kind === "const"));
  }
});

check("Action Schema references preserve the authored value binding and reference range", () => {
  const head = imports + 'import {ANY_DATA as schema,ANY_DOCUMENT} from "hson-live/hson"; const m=maps.create();';
  const call = (field: string) => 'm.actions.define("run",()=>{},{args:{required:true,' + field + '}});';
  for (const [declarations, field, expected] of [
    ["", "schema:schema", "schema"], ["", "schema", "schema"], ["", "schema:(schema)", "schema"],
    ["const copy=schema;", "schema:copy", "copy"], ['const S=Hson.schema`<hson:schema:data <root <number>>>`;', "schema:S", "S"],
    ["", "schema:ANY_DOCUMENT", undefined], ["const fake={};", "schema:fake", undefined],
    ["let copy=schema;", "schema:copy", undefined], ["", "schema:schema as typeof schema", undefined],
    ["", "schema:unresolved", undefined],
  ] as const) {
    const result = inspect(head + declarations + call(field));
    const action = result.facts.actionDeclarations[0]!;
    assert.equal(action.name, "run");
    assert.equal(action.required, true);
    const ref = action.schema?.location;
    assert.equal(ref && result.text.slice(ref.start, ref.end), expected);
    if (expected) assert.ok(action.schema?.value.graph.capabilities.projectedRoot !== undefined);
  }
  assert.equal(inspect(head + call('["schema"]:schema')).facts.actionDeclarations[0]?.schema, undefined);
  try {
    const text = head + 'import {contract} from "./contract.js";' + call('schema:contract');
    for (const [exported, known] of [["ANY_DATA", true], ["ANY_DOCUMENT", false], ["ANY_DATA", true]] as const) {
      edit("contract.ts", 'import {' + exported + ' as S} from "hson-live/hson"; export const contract=S;');
      assert.equal(!!inspect(text).facts.actionDeclarations[0]?.schema, known);
    }
  } finally { remove("contract.ts"); }
});


check("Repeated procedural listener calls require no binder-list iteration or warm reconstruction", () => {
  const source = 'import {Hson,hsonLiveTree} from "hson-live";\nconst tree=hsonLiveTree.create.button();'
    + "const go=Hson.event`<hson:event on:click {local:go()}>`;\n"
    + Array.from({length: 32}, (_, i) => 'let name' + i + ';let name' + i + ';').join('\n')
    + 'tree.listen.event(go as string);\n'.repeat(40);
  edit("app.ts", source);
  const program = service.getProgram()!;
  program.getTypeChecker();
  const app: ts.SourceFile & { bindDiagnostics?: ts.Diagnostic[] } = program.getSourceFile(file("app.ts"))!;
  const diagnostics = app.bindDiagnostics;
  assert.ok(diagnostics && diagnostics.length === 64);
  let scans = 0;
  const iterate = diagnostics[Symbol.iterator];
  Object.defineProperty(diagnostics, Symbol.iterator, { configurable: true, value() { scans++; return iterate.call(this); } });
  try {
    const facts = collect_part_source_facts(ts, program);
    assert.equal(facts.eventLiterals.size, 0);
    for (let i = 0; i < 100; i++) assert.equal(collect_part_source_facts(ts, program), facts);
    assert.equal(scans, 0);
  } finally { Reflect.deleteProperty(diagnostics, Symbol.iterator); }
});

check('pointer Event diagnostics retain lexical and source-range evidence', () => {
  const event = (arguments_: string, family = 'pointer:move') =>
    JSON.stringify(`<hson:event on:${family} ${namedEventApplication(arguments_, "local:go")}>`);
  const make = (args: string, body = '<hson:part:button event:go/>', family?: string) => application('<main/>',
    '{card:{document:Hson.document`' + body + '`, events:{go:' + event(args, family) + '}}}')
    .replace('const page =', 'const Args = Hson.schema`<hson:schema:data <root <\'x\' <number> \'title\' <string>>>>`;\nconst page =')
    + '\nloc.actions.define("go", () => {}, {args:{required:true, schema:Args}});';
  assert.deepEqual(inspect(make(':x:num=^{pointer.clientX} :title:str="Ready"')).codes, []);
  for (const [args, span, issue, family, code] of [
    [':x:num=^{pointer.pressureUnknown} :title:str="Ready"', '^{pointer.pressureUnknown}', /Unsupported pointer Event lookup/, undefined, "HSON_EVENT_REFERENCE_INVALID"],
    [':x:num=^{pointer.clientX.} :title:str="Ready"', '^{pointer.clientX.}', /bare finite number or a whole typed reference/, undefined, "HSON_EVENT_DECLARATION_INVALID"],
    [':x:num=^{pointer.clientX} :title:str=^{pointer.clientY}', '^{pointer.clientY}', /requires a whole :num or :data argument/, undefined, "HSON_EVENT_REFERENCE_INVALID"],
    [':x:num=^{pointer.clientX} :title:str="Ready"', '^{pointer.clientX}', /native pointer binding requires/, 'click', 'HSON_PART_REFERENCE_INVALID'],
  ] as const) {
    const bad = inspect(make(args, undefined, family));
    assert.deepEqual(bad.codes, [code]);
    assert.deepEqual(bad.slices, [span]);
    assert.match(bad.diagnostics[0]!.message, issue);
    assert.equal(bad.diagnostics[0]?.related?.some(({ start, end }) => bad.text.slice(start, end) === 'event:go'), true);
  }
  const conflicting = inspect(make(':x:num=^{pointer.clientX} :title:str="Ready"',
    '<hson:part:main data:rows=%{rows} <button for:pointer=^{rows} event:go "^{pointer.label}"/>/>'));
  assert.deepEqual(conflicting.slices, ['event:go']);
  assert.match(conflicting.diagnostics[0]!.message, /Rename the Part local or its iterator alias/);
  assert.deepEqual(conflicting.diagnostics[0]?.related?.map(({ start, end }) => conflicting.text.slice(start, end)), ['for:pointer']);
  const ordinary = '<hson:part:button data:pointer=%{stored} event:go "^{pointer.label}"/>';
  assert.deepEqual(inspect(make(':x:num=^{pointer.clientX} :title:str="Ready"', ordinary, 'click')).codes, []);
  const opaque = make(':x:num=^{pointer.clientX}', ordinary).replace('events:{go:', 'events:{go:condition ? dynamic : ');
  assert.deepEqual(inspect(opaque).codes, []);
});

check("Procedural listeners leave native compiler identity and conflict diagnostics intact", () => {
  const relay = "selected-tree-relay.mts";
  const official = 'export {hsonLiveTree as selected} from "hson-live";';
  const fake = 'const trees = { fromHson: (_: string) => ({ actions: { define: (_key: string, _fn: () => void) => {} },'
    + ' listen: { event: (_: unknown) => {} } }) };';
  const listen = (facade: string) => 'const tree = ' + facade + '.fromHson("<button/>");\n'
    + 'tree.actions.define("other", () => {});\n'
    + "tree.listen.event(\"<hson:event on:click data:argument_item=^{row.field} {local:go(<'item' ^{argument_item}>)}>\");";
  const renamed = 'import {hsonLiveTree as trees} from "hson-live";';
  const relayed = 'import {selected as trees} from "./selected-tree-relay.mjs";';
  const verify = (program: ts.Program, codes: readonly number[]) => {
    const app = program.getSourceFile(file("app.ts"))!;
    assert.deepEqual(program.getSemanticDiagnostics(app).map(d => d.code), codes);
    const facts = collect_part_source_facts(ts, program);
    assert.equal(facts.eventLiterals.size, 0);
    assert.deepEqual(static_part_reference_diagnostics(facts), []);
    return app;
  };
  try {
    edit(relay, official);
    for (const [preamble, facade, codes] of [
      ['import {hsonLiveTree} from "hson-live";', "hsonLiveTree", []],
      [renamed, "trees", []],
      [relayed, "trees", []],
      [relayed + 'const alias = (trees);', "alias", []],
      ['import {hson as root} from "hson-live";', "root.liveTree", []],
      ['import {Hson} from "hson-live";' + fake, "trees", []],
      [renamed + fake, "trees", [2440]],
      [renamed + 'let alias = trees;', "alias", []],
      [renamed.replace("import ", "import type "), "trees", [1361]],
      [renamed + 'const unrelated: number = false;', "trees", [2322]],
    ] as const) {
      edit("app.ts", preamble + listen(facade));
      const program = service.getProgram()!;
      const app = verify(program, codes);
      if (codes.some(code => code === 2440)) {
        const declaration = app.statements.filter(ts.isVariableStatement)[0]!.declarationList.declarations[0]!;
        const checker = program.getTypeChecker();
        const symbol = checker.getSymbolAtLocation(declaration.name)!;
        assert.equal(symbol.valueDeclaration, declaration);
        assert.equal(checker.getAliasedSymbol(symbol).name, "hsonLiveTree");
        assert.equal(selected_hson_value_declaration(ts, checker, symbol, hson_source_syntactic_eligibility(ts, program)), undefined);
      }
    }
    edit("app.ts", renamed + "{" + fake + listen("trees") + "}");
    verify(service.getProgram()!, []);
    edit("app.ts", relayed + listen("trees"));
    const original = verify(service.getProgram()!, []);
    edit(relay, 'export type {hsonLiveTree as selected} from "hson-live";');
    assert.equal(verify(service.getProgram()!, [1362]), original);
    edit(relay, official);
    assert.equal(verify(service.getProgram()!, []), original);
  } finally {
    remove(relay);
  }
});

check("Wrapped constructor diagnostics preserve independent tagged and cooked Part targets", () => {
  const ref = "<hson:event on:click data:argument_item=^{row.field} {local:go(<'item' ^{argument_item}>)}>";
  const draft = '<hson:event on:click >';
  const source = 'import {Hson,hsonLiveMap,hsonLiveTree as trees} from "hson-live";\n';
  const part = 'hsonLiveMap.create({bits:{parts:{card:{'
    + 'document:Hson.document`<hson:part:button data:row=%{rows} event:go event:draft/>`,events:{go:ev,draft}}}}});\n';
  for (const tagged of [true, false]) for (const [argument, directive, native] of [
    ['(({ isolated: "bad" } as const))', '', [2322]],
    ['((<{isolated:"bad"}>{ isolated: "bad" }) satisfies {isolated:"bad"})', '', [2345]],
    ['(({ isolated: "bad" } as const))', '// @ts-expect-error\n', []],
    ['(({ isolated: "bad" } as const))', '// @ts-ignore\n', []],
    ['(({ isolated: true } as const) satisfies {isolated:boolean})', '', []],
    ['((<{isolated:boolean}>{ isolated: true }) satisfies {isolated:boolean})', '', []],
  ] as const) {
    const producer = (body: string) => tagged ? 'Hson.event`' + body + '`' : JSON.stringify(body);
    const text = source + 'const ev=' + producer(ref) + ', draft=' + producer(draft) + ';\n' + part
      + directive + 'const tree=trees.fromHson(("<button/>" as const), ' + argument + ');\n'
      + 'tree.listen.event(ev); tree.listen.event(draft);';
    const { program, facts, codes } = inspect(text);
    assert.deepEqual(program.getSemanticDiagnostics(program.getSourceFile(file("app.ts"))!).map(issue => issue.code), native, argument);
    assert.equal(codes.includes("HSON_EVENT_REFERENCE_INVALID"), false, argument);
    const definitions = part_definition_targets(facts, file("app.ts"), text.indexOf("row.field") + 1);
    assert.deepEqual(definitions.map(({ target }) => text.slice(target.start, target.end)), ["row"], argument);
    const at = text.indexOf(draft) + '<hson:event on:click '.length;
    const destinations = new HsonEditorCompletionCache(ts).complete(file("app.ts"), text, revision, at, program)
      .map(edit => edit.candidate.label).filter(label => label === "local:" || label === "host:");
    assert.deepEqual(destinations, ["host:", "local:"], argument);
  }
});

check('native Event completion uses the selector, qualifier, and authored replacement range', () => {
  const cache = new HsonEditorCompletionCache(ts);
  const complete = (text: string, includeDetail = false) => {
    const offset = text.indexOf('|');
    const source = text.replace('|', '');
    const { program } = inspect(source);
    return cache.complete(file('app.ts'), source, revision, offset, program).map(({ candidate, range }) =>
      [candidate.label, candidate.insertText, source.slice(range.start, range.end), ...(includeDetail ? [candidate.detail] : [])]);
  };
  const documentEvent = (source: string) => imports + 'maps.create({page:{document:"<main/>",events:{go:'
    + JSON.stringify(source) + '}}});';
  const call = (operand: string, family = 'pointer:down') => documentEvent(`<hson:event on:${family} ${operand} {local:go()}>`);
  assert.deepEqual(complete(call(':x:num=^{pointer.cli|entY}')),
    [['pointer.clientX', 'pointer.clientX}', 'pointer.clientY}'], ['pointer.clientY', 'pointer.clientY}', 'pointer.clientY}']]);
  assert.deepEqual(complete(call(':x:data=^{pointer.move|')), [
    ['pointer.movementX', 'pointer.movementX}', 'pointer.move'], ['pointer.movementY', 'pointer.movementY}', 'pointer.move'],
  ]);
  assert.deepEqual(complete(call(':x:num=^{pointer.clientX|?}')),
    [['pointer.clientX', 'pointer.clientX?}', 'pointer.clientX?}']]);
  assert.deepEqual(complete(documentEvent('<hson:event :x:num=^{pointer.cli|entY} on:pointer:down {local:go()}>')),
    [['pointer.clientX', 'pointer.clientX}', 'pointer.clientY}'], ['pointer.clientY', 'pointer.clientY}', 'pointer.clientY}']]);
  assert.deepEqual(complete(call(':x:num=^{pointer.cli|', 'click')), []);
  assert.deepEqual(complete(call(':x:str=^{pointer.cli|')), []);
  assert.deepEqual(complete(call(':x:data={"^{pointer.cli|}"}')), []);
  assert.deepEqual(complete(call(':x:num=^{pointer.cli|').replace('maps.create', 'opaque.create')), []);
  const part = application('<main/>', '{card:{document:Hson.document`<hson:part:button event:go/>`,events:{go:'
    + JSON.stringify('<hson:event on:pointer:move :x:num=^{pointer.|} {local:go()}>') + '}}}');
  const numeric = complete(part).map(item => item[0]);
  for (const path of ['pointer.clientX', 'pointer.clientY', 'pointer.movementX', 'pointer.movementY',
    'pointer.pointerId', 'pointer.button', 'pointer.buttons', 'pointer.coalescedEvents.0.clientX']) assert.ok(numeric.includes(path), path);
  assert.ok(!numeric.includes('pointer.pointerType'));
  assert.deepEqual(complete(call(':kind:str=^{pointer.pointer|Id}', 'pointer:cancel')),
    [['pointer.pointerType', 'pointer.pointerType}', 'pointer.pointerId}']]);
  assert.deepEqual(complete(call(':key:str=^{key.k|}', 'key:down')),
    [['key.key', 'key.key}', 'key.k}']]);
  assert.deepEqual(complete(call(':location:num=^{key.lo|', 'key:up')), [['key.location', 'key.location}', 'key.lo']]);
  assert.deepEqual(complete(call(':repeat:data=^{key.re|peat?}', 'key:up')),
    [['key.repeat', 'key.repeat?}', 'key.repeat?}']]);
  assert.deepEqual(complete(call(':value:str=^{key.cod|e}', 'key:down')),
    [['key.code', 'key.code}', 'key.code}']]);
  assert.deepEqual(complete(call(':value:str="^{key.co|de} suffix"', 'key:down')), []);
  assert.deepEqual(complete(call(':value:data="^{key.re|}suffix"', 'key:up')), []);
  assert.deepEqual(complete(call(':value:str=^{key.co|de}suffix', 'key:down')), []);
  const keyPaths = complete(call(':x:data=^{key.|}', 'key:down')).map(item => item[0]);
  for (const path of ['key.key', 'key.code', 'key.location', 'key.repeat', 'key.isComposing',
    'key.altKey', 'key.ctrlKey', 'key.metaKey', 'key.shiftKey']) assert.ok(keyPaths.includes(path), path);
  assert.deepEqual(complete(call(':x:data=^{key.|}', 'pointer:up')), []);
  assert.deepEqual(complete(call(':x:data=^{keyboard.|}', 'key:down')), []);
  assert.deepEqual(complete(call(':x:data=^{pointer.|}', 'key:down')), []);
  assert.deepEqual(complete(call('', 'in|put')), [
    ['on:input:', 'on:input:', 'on:input'], ['on:input', 'on:input', 'on:input'],
    ['on:invalid', 'on:invalid', 'on:input'],
  ]);
  assert.deepEqual(complete(call('', 'input:be|')), [['on:input:before', 'on:input:before', 'on:input:be']]);
  assert.deepEqual(complete(call('', 'ch|')), [['on:change', 'on:change', 'on:ch']]);
  assert.deepEqual(complete(call('', 'sub|')), [['on:submit', 'on:submit', 'on:sub']]);
  assert.deepEqual(complete(call('', 'form|')), [['on:formdata', 'on:formdata', 'on:form']]);
  assert.deepEqual(complete(call(':name:str=^{submit.submitter.na|}', 'submit')),
    [['submit.submitter.name', 'submit.submitter.name}', 'submit.submitter.na}']]);
  assert.deepEqual(complete(call(':id:str=^{formdata.target.i|}', 'formdata')),
    [['formdata.target.id', 'formdata.target.id}', 'formdata.target.i}']]);
  assert.deepEqual(complete(call(':checked:bool=^{change.target.ch|}', 'change')),
    [['change.target.checked', 'change.target.checked}', 'change.target.ch}']]);
  assert.deepEqual(complete(call(':x:str=^{formdata:g|}', 'formdata')).map(item => item.slice(0, 2)),
    [['formdata:get', String.raw`formdata:get(\"\")}`]]);
  const formdata = call(':x:str=^{formdata:g|}', 'formdata');
  const [operationEdit] = complete(formdata);
  assert.ok(operationEdit);
  const edited = formdata.replace('formdata:g|}', operationEdit[1]!);
  assert.equal(JSON.parse(edited.slice(edited.lastIndexOf('events:{go:') + 'events:{go:'.length, -5)),
    '<hson:event on:formdata :x:str=^{formdata:get("")} {local:go()}>');
  assert.deepEqual(inspect(edited).codes, []);
  assert.deepEqual(complete(call(':x:arr=^{formdata:g|}', 'formdata')).map(item => item[0]), ['formdata:getAll']);
  assert.deepEqual(complete(call(':x:bool=^{formdata:h|}', 'formdata')).map(item => item[0]), ['formdata:has']);
  assert.deepEqual(complete(call(':x:data=^{formdata:|}', 'formdata')).map(item => item[0]), ['formdata:get', 'formdata:getAll', 'formdata:has']);
  assert.deepEqual(complete(call(':x:num=^{formdata:g|}', 'formdata')), []);
  assert.deepEqual(complete(call(':x:data=^{formdata:entries|}', 'formdata')), []);
  assert.deepEqual(complete(call(':x:data=^{submit:g|}', 'submit')), []);
  assert.deepEqual(complete(call(':x:str=^{formdata:ge|t("email")}', 'formdata')).map(item => item.slice(0, 2)),
    [['formdata:get', String.raw`formdata:get(\"email\")}`]]);
  assert.deepEqual(complete(call(':x:str=^{input.target.tagN|', 'input')).map(item => item[0]), ['input.target.tagName']);
  const change = complete(call(':x:data=^{change.target.|}', 'change'), true);
  for (const property of ['tagName', 'id', 'name', 'type', 'value', 'checked']) {
    assert.deepEqual(change.find(([label]) => label === `change.target.${property}`),
      [`change.target.${property}`, `change.target.${property}}`, 'change.target.}',
        property === 'checked' ? 'Event boolean' : 'Event string']);
  }
  assert.deepEqual(complete(call(':x:data=^{input.target.v|alue?}', 'input')),
    [['input.target.value', 'input.target.value?}', 'input.target.value?}']]);
  assert.deepEqual(complete(call(':x:str=^{input.target.ch|}', 'input')), []);
  assert.ok(complete(call(':x:num=^{input.target.|}', 'input')).some(([label]) => label === 'input.target.selectedIndex'));
  assert.deepEqual(complete(call(':x:data=^{input.va|}', 'input')), []);
  assert.deepEqual(complete(call(':x:data=^{input.target.|}', 'change')), []);
  assert.deepEqual(complete(call('', 'key:|down')), [
    ['on:key:down', 'on:key:down', 'on:key:down'], ['on:key:up', 'on:key:up', 'on:key:down'],
  ]);
  assert.deepEqual(complete(call('', 'pointer:ca|')), [
    ['on:pointer:capture:', 'on:pointer:capture:', 'on:pointer:ca'], ['on:pointer:cancel', 'on:pointer:cancel', 'on:pointer:ca'],
  ]);
  assert.deepEqual(complete(call('', 'pointer:u|')), [['on:pointer:up', 'on:pointer:up', 'on:pointer:u']]);
  assert.deepEqual(complete(call('', 'click on:key:|')), []);
  assert.deepEqual(complete(call('', 'key:down o|')), [['once', 'once', 'o'], ['obj:name=value', 'obj:', 'o']]);
  assert.deepEqual(complete(call('', 'key:down').replace('on:key:down', 'o| on:key:down')), [['once', 'once', 'o'], ['obj:name=value', 'obj:', 'o']]);
  const header = (source: string) => documentEvent(`<hson:event ${source}>`);
  assert.deepEqual(complete(header('on:k| :count:num=bad on:key:down {local:go}')), []);
  assert.deepEqual(complete(header(':count:num=bad on:k| on:key:down {local:go}')), []);
  assert.deepEqual(complete(header('on:key:down :count:num=bad on:k| {local:go}')), []);
  assert.deepEqual(complete(header('on:k| :count:num= on:key:down {local:go}')), []);
  assert.deepEqual(complete(header(':count:data={} on:k| on:key:down {local:go}')), []);
  assert.deepEqual(complete(header(String.raw`on:k| :count:num="\q" on:key:down {local:go()}`)), []);
  assert.deepEqual(complete(header('on:k| :x:data=^{root."unterminated on:key:down')), [
    ['on:key:', 'on:key:', 'on:k'],
  ]);
  assert.deepEqual(complete(header('on:k| :x:data=^{root."closed" on:key:down {local:go}')), []);
  assert.deepEqual(complete(header(':count:num=bad on:key:|down :other:num=bad local:go')), [
    ['on:key:down', 'on:key:down', 'on:key:down'], ['on:key:up', 'on:key:up', 'on:key:down'],
  ]);
  assert.deepEqual(complete(header('on:k| :count:num=bad :label:str="on:key:down" // on:key:up\n{local:go}')), [
    ['on:key:', 'on:key:', 'on:k'],
  ]);
  assert.deepEqual(complete(header(':count:num=bad on:key:down :value:str=^{key.cod|e} {local:go}')),
    [['key.code', 'key.code}', 'key.code}']]);
  for (const source of [
    '<hson:event :count:num=bad on:key:down {local:go()}>',
    '<hson:event on:key:down :x:data=^{root."unterminated on:key:down>',
  ]) {
    assert.throws(() => hsonLiveMap.create({ parts: { parts: { button: {
      document: '<hson:part:button event:go/>',
      events: { go: source },
    } } } }), /whole (?:typed|Part) reference/);
  }
  const selectorRoots = complete(call('', 'key:down').replace('on:key:down', 'o|')).map(item => item[0]);
  for (const name of ['on:click', 'on:pointer:', 'on:key:', 'on:input', 'on:change', 'on:submit', 'on:formdata', 'once']) {
    assert.ok(selectorRoots.includes(name), name);
  }
  assert.deepEqual(complete(header('on:formdata :ready:b| {local:go}')).map(item => item.slice(0, 2)), [[':ready:bool', ':ready:bool=']]);
  assert.deepEqual(complete(header('on:formdata :tags:a| {local:go}')).map(item => item.slice(0, 2)), [[':tags:arr', ':tags:arr=']]);
});

check('submission Event diagnostics retain native result categories and bounded operation grammar', () => {
  const call = (operand: string) => imports + 'maps.create({page:{document:"<form/>",events:{go:'
    + JSON.stringify(`<hson:event on:formdata ${operand} {local:go()}>`) + '}}});';
  for (const operand of [':value:str=^{formdata:get("email")}', ':value:arr=^{formdata:getAll("tag")}',
    ':value:bool=^{formdata:has("upload")}', ':value:arr={[false,null]}', ':value:bool=false']) {
    assert.deepEqual(inspect(call(operand)).codes, []);
  }
  assert.deepEqual(inspect(call(':value:str=^{formdata:get("missing")}')).codes, []);
  assert.deepEqual(inspect(call(':value:data=^{formdata:get("a").name}')).codes, []);
  for (const operand of [':value:str=^{formdata:get(name)}', ':value:str=^{formdata:get("a","b")}',
    ':value:data=^{formdata:entries("a")}', ':value:data=^{formdata:get("a").contents}']) {
    const result = inspect(call(operand));
    assert.deepEqual(result.codes, ['HSON_EVENT_DECLARATION_INVALID']);
    assert.match(result.diagnostics[0]!.message, /FormData Event operation/);
  }
});

check('Event listener options complete as bare flags and diagnose structural errors at authored ranges', () => {
  const cache = new HsonEditorCompletionCache(ts);
  const call = (header: string) => imports + 'maps.create({page:{document:"<main/>",events:{go:'
    + JSON.stringify(`<hson:event on:click ${header} {local:go()}>`) + '}}});';
  const clickFlags = ['once', 'capture', 'passive', 'active', 'preventDefault', 'stopProp', 'stopImmediateProp', 'document', 'window'];
  const flags = [...clickFlags, 'viewport', 'fonts', 'orientation', 'textTracks'];
  const edits = (text: string) => {
    const offset = text.indexOf('|'), source = text.replace('|', '');
    const { program } = inspect(source);
    return cache.complete(file('app.ts'), source, revision, offset, program);
  };
  const complete = (text: string) => edits(text)
    .filter(({ candidate }) => flags.includes(candidate.label))
    .map(({ candidate, range }) => {
      assert.equal(candidate.kind, 'syntax');
      assert.equal(candidate.insertText, candidate.label);
      return [candidate.label, text.replace('|', '').slice(range.start, range.end)];
    });
  const timing = (header: string) => edits(call(header))
    .filter(({ candidate }) => candidate.label === 'debounce' || candidate.label === 'throttle')
    .map(({ candidate }) => candidate.insertText);
  assert.deepEqual(complete(call('|')).map(entry => entry[0]), clickFlags);
  assert.deepEqual(complete(call('view|').replace('on:click', 'on:viewport:resize')), [['viewport', 'view']]);
  assert.deepEqual(complete(call('font|').replace('on:click', 'on:fonts:loading:done')), [['fonts', 'font']]);
  assert.deepEqual(complete(call('|').replace('on:click', 'on:fonts:loading:done')).map(entry => entry[0]),
    [...clickFlags.filter(flag => flag !== 'document' && flag !== 'window'), 'fonts']);
  assert.deepEqual(complete(call('doc|').replace('on:click', 'on:fonts:loading:done')), []);
  assert.deepEqual(complete(call('win|').replace('on:click', 'on:viewport:resize')), [['window', 'win']]);
  assert.deepEqual(complete(call('ori|').replace('on:click', 'on:orientation:change')), [['orientation', 'ori']]);
  assert.deepEqual(complete(call('textT|').replace('on:click', 'on:text:track:add')), [['textTracks', 'textT']]);
  assert.deepEqual(timing('|'), [String.raw`debounce=250`, String.raw`throttle=16`]);
  assert.deepEqual(timing('debounce=250 |'), []);
  assert.deepEqual(complete(call('cap|ture')), [['capture', 'capture']]);
  assert.deepEqual(complete(call('passive | document')).map(entry => entry[0]), clickFlags.filter(flag => !['passive', 'active', 'document', 'window'].includes(flag)));
  assert.deepEqual(complete(call('doc| window')), []);
  assert.deepEqual(complete(call('window doc|')), []);
  assert.deepEqual(complete(call('capture cap|')), []);
  assert.deepEqual(complete(call('cap| capture')), []);
  assert.deepEqual(complete(call('capture|="true"')), []);
  assert.deepEqual(complete(call(':capture:str="cap|"')), []);
  assert.deepEqual(complete(call(':x:data={"cap|"}')), []);
  assert.deepEqual(complete(call('// cap|\n')), []);
  assert.deepEqual(complete(call('/|/ options\n')), []);
  assert.deepEqual(complete(call('// options\n cap|')), [['capture', 'cap']]);
  assert.deepEqual(complete(call('cap|').replace('cap|', String.raw`\u0063ap|`)), [['capture', String.raw`\u0063ap`]]);
  const part = (header: string) => application('<main/>', '{card:{document:Hson.document`<hson:part:button event:go/>`,events:{go:'
    + JSON.stringify(`<hson:event on:click ${header} {local:go()}>`) + '}}}') + '\nloc.actions.define("go", () => {});';
  assert.deepEqual(complete(part('win|')), [['window', 'win']]);
  for (const build of [call, part]) {
    assert.deepEqual(inspect(build('document capture once passive preventDefault stopProp stopImmediateProp')).codes, []);
    assert.deepEqual(inspect(build('window passive preventDefault')).codes, []);
    for (const [header, range, message] of [
      ['document window', 'window', /Ambiguous listener target/], ['window document', 'document', /Ambiguous listener target/],
      ['capture capture', 'capture', /Duplicate authored event header/],
      ['passive active', 'active', /mutually exclusive/],
      ['passive="true"', 'passive', /Invalid Event argument/], ['stopImmediatePropagation', 'stopImmediatePropagation', /Unsupported authored event header/],
      ['element', 'element', /Unsupported authored event header/], ['capture:true', 'capture:true', /Unsupported authored event header/],
    ] as const) {
      const result = inspect(build(header));
      assert.deepEqual(result.codes, ['HSON_EVENT_DECLARATION_INVALID']);
      assert.deepEqual(result.slices, [range]);
      assert.match(result.diagnostics[0]!.message, message);
      if (header === 'document window' || header === 'window document' || header === 'capture capture') {
        const related = result.diagnostics[0]!.related?.[0];
        assert.ok(related);
        assert.equal(result.text.slice(related.start, related.end), header.split(' ')[0]);
      }
      assert.deepEqual(static_schema_candidate_diagnostics(ts, result.program), [], 'Editor findings do not expand Schema CLI enforcement');
    }
  }
});

check('proven standalone Event attachment diagnoses only the absent local root', () => {
  const event = "const go = Hson.event`<hson:event on:pointer:down num:argument_x=^{pointer.clientX} str:argument_itemId=^{item.id} {host:BEGIN_DRAG(<'x' ^{argument_x} 'itemId' ^{argument_itemId}>)}>`;";
  const body = '{page:{document:"<main/>",events:{go}}}';
  const source = imports + event;
  const result = inspect(source + 'hson.liveMap.locus.create(' + body + ');');
  assert.deepEqual(result.codes, ['HSON_EVENT_REFERENCE_INVALID']);
  assert.deepEqual(result.slices, ['item']);
  assert.equal(result.diagnostics[0]!.message, 'Unknown local reference "item".');
  assert.deepEqual(inspect(source).codes, [], 'Reusable Event has no established attachment');
  assert.deepEqual(inspect(source.replace('^{item.id}', '"item"') + 'hson.liveMap.locus.create(' + body + ');').codes, []);
});

check('keyboard Event diagnostics retain lexical evidence across qualifiers', () => {
  const source = (args: string, body = '<hson:part:button event:go/>', selector = 'on:key:up', schema = "<'key' <string> 'flag' <boolean> 'location' <number>>") => application('<main/>',
    '{card:{document:Hson.document`' + body + '`, events:{go:'
    + JSON.stringify(`<hson:event ${selector} ${namedEventApplication(args, "local:go", {key: "pressedKey"})}>`) + '}}}')
    .replace('const page =', 'const Args = Hson.schema`<hson:schema:data <root ' + schema + '>>`;\nconst page =')
    + '\nloc.actions.define("go", () => {}, {args:{required:true, schema:Args}});';
  const valid = ':key:data=^{key.key} :flag:data=^{key.isComposing?} :location:data=^{key.location}';
  assert.deepEqual(inspect(source(valid)).codes, []);
  for (const [args, range, message, selector, code] of [
    [':key:str=^{key.keyCode}', '^{key.keyCode}', /Unsupported key Event lookup/, undefined, "HSON_EVENT_REFERENCE_INVALID"],
    [':pressed:str=^{key.pressed}', '^{key.pressed}', /Unsupported key Event lookup/, undefined, "HSON_EVENT_REFERENCE_INVALID"],
    [':pressed:str=^{keyboard.key}', 'keyboard', /Unknown local reference "keyboard"/, undefined, "HSON_PART_REFERENCE_INVALID"],
    [':key:str=^{key.repeat}', '^{key.repeat}', /requires a whole :bool or :data argument/, undefined, "HSON_EVENT_REFERENCE_INVALID"],
    [':key:num=^{key.code}', '^{key.code}', /requires a whole :str or :data argument/, undefined, "HSON_EVENT_REFERENCE_INVALID"],
    [':key:str=^{key.key}', '^{key.key}', /native key binding requires on:key:down or on:key:up/, 'on:pointer:up', "HSON_PART_REFERENCE_INVALID"],
    [':location:num=^{pointer.pointerId}', '^{pointer.pointerId}', /native pointer binding requires/, undefined, "HSON_PART_REFERENCE_INVALID"],
  ] as const) {
    const bad = inspect(source(args, undefined, selector).replace('schema:Args', 'schema:undefined'));
    assert.deepEqual(bad.codes, [code]);
    assert.deepEqual(bad.slices, [range]);
    assert.match(bad.diagnostics[0]!.message, message);
    assert.deepEqual(bad.diagnostics[0]?.related?.map(({ start, end }) => bad.text.slice(start, end)), ['event:go']);
  }
  const local = '<hson:part:main data:rows=%{rows} <button for:key=^{rows} event:go "^{key.key}"/>/>';
  const collision = inspect(source(valid, local));
  assert.deepEqual(collision.slices, ['event:go']);
  assert.match(collision.diagnostics[0]!.message, /Part local "key" conflicts/);
  assert.deepEqual(collision.diagnostics[0]?.related?.map(({ start, end }) => collision.text.slice(start, end)), ['for:key']);
  assert.deepEqual(inspect(source(':key:str=^{key.key}', local, 'on:click', "<'key' <string>>")).codes, []);
  assert.deepEqual(inspect(source(':key:str=^{key.key}', local).replace('events:{go:', 'events:{go:condition ? dynamic : ')).codes, []);
});

check('input and change Event diagnostics preserve target paths and native argument types', () => {
  const source = (selector: string, args: string, schema = "<'value' <string> 'checked' <boolean>>", local = '') =>
    application('<main/>', '{card:{document:Hson.document`<hson:part:input ' + local + ' event:go/>`,events:{go:'
      + JSON.stringify(`<hson:event on:${selector} ${namedEventApplication(args, "local:go")}>`) + '}}}')
      .replace('const page =', 'const Args = Hson.schema`<hson:schema:data <root ' + schema + '>>`;\nconst page =')
      + '\nloc.actions.define("go", () => {}, {args:{required:true, schema:Args}});';
  const args = ':value:data=^{change.target.value} :checked:data=^{change.target.checked}';
  assert.deepEqual(inspect(source('change', args)).codes, []);
  for (const [selector, ref, message, code] of [
    ['input', 'change.target.value', /native change binding requires on:change/, "HSON_PART_REFERENCE_INVALID"],
    ['change', 'change.value', /Unsupported change Event lookup/, "HSON_EVENT_REFERENCE_INVALID"],
    ['change', 'change.target.checked', /requires a whole :bool or :data/, "HSON_EVENT_REFERENCE_INVALID"],
    ['input', 'input.target.value.length', /Unsupported input Event lookup/, "HSON_EVENT_REFERENCE_INVALID"],
  ] as const) {
    const result = inspect(source(selector, `:value:str=^{${ref}} :checked:bool=true`));
    assert.deepEqual(result.codes, [code]);
    assert.deepEqual(result.slices, [`^{${ref}}`]);
    assert.match(result.diagnostics[0]!.message, message);
  }
  const collision = inspect(source('change', args, undefined, 'data:change=%{stored}'));
  assert.match(collision.diagnostics[0]!.message, /Part local "change" conflicts/);
});

check('known incoming requirements survive opaque event values and opaque sibling Parts', () => {
  const caller = '<hson-part lib:at=components/card :bogus:str="extra" :bogusData:obj={<>}';
  const missing = ['HSON_PART_ARGUMENT_MISSING', caller];
  const unexpected = ['HSON_PART_ARGUMENT_UNKNOWN', ':bogus:str'];
  const unexpectedData = ['HSON_PART_ARGUMENT_UNKNOWN', ':bogusData:obj'];
  const cases = [
    { name: 'absent events', expected: [missing, unexpected, unexpectedData] },
    { name: 'unattached opaque event', events: '{spare:dynamic}', expected: [missing, unexpected, unexpectedData] },
    { name: 'attached opaque event', events: '{go:dynamic}', flag: 'event:go ', expected: [missing, unexpectedData] },
    { name: 'opaque collection', events: 'dynamic', flag: 'event:go ', expected: [missing, unexpectedData] },
    { name: 'opaque sibling', sibling: ',spare:dynamic', expected: [missing, unexpected, unexpectedData] },
  ];
  const actual = [], expected = [];
  for (const { name, events, flag = '', sibling = '', expected: diagnostics } of cases) {
    const member = 'card:{document:Hson.document`<hson:part:button ' + flag + '"%{title}"/>`'
      + (events === undefined ? '' : ',events:' + events) + '}';
    const result = inspect(application(caller + '/>', '{' + member + sibling + '}'));
    actual.push([name, result.diagnostics.map((issue, index) => {
      const related = issue.related?.[0];
      return [issue.code, result.slices[index], related === undefined ? undefined
        : [related.file, related.start, related.end]];
    })]);
    expected.push([name, diagnostics.map(([code, span]) => {
      const title = code === 'HSON_PART_ARGUMENT_MISSING';
      const start = result.text.indexOf(title ? '%{title}' : member) + (title ? 2 : 0);
      return [code, span, [file('app.ts'), start, start + (title ? 'title'.length : member.length)]];
    })]);
  }
  assert.deepEqual(actual, expected);
});

check('invalid bare attachment spelling is independent of the event collection value', () => {
  const body = '<hson:part:main <button event:bad.name/> <button event:ordinary="valued"/>/>';
  const result = inspect(application('<main/>', '{card:{document:Hson.document`' + body + '`,events:dynamic}}'));
  assert.deepEqual(result.diagnostics.map(issue => [issue.code, issue.start, issue.end]), [[
    'HSON_PART_REFERENCE_INVALID', result.text.indexOf('event:bad.name'),
    result.text.indexOf('event:bad.name') + 'event:bad.name'.length,
  ]]);
  assert.match(result.diagnostics[0]!.message, /requires an event:name flag on an ordinary Part element/);
});

check('adjacent event opacity only withdraws facts that need the unavailable value or scope', () => {
  const part = (body: string, events?: string) => '{document:Hson.document`' + body + '`'
    + (events === undefined ? '' : ',events:' + events) + '}';
  const source = (body: string, events?: string) => imports + 'maps.create({bits:{parts:{only:' + part(body, events) + '}}});';
  const body = '<hson:part:button data:record=%{incoming} event:go/>';
  for (const events of [undefined, '{}', '{other:dynamic}']) {
    const result = inspect(source(body, events));
    assert.equal(result.diagnostics.length, 1);
    assert.ok(result.diagnostics.some(issue => /requires a governed Part|Missing Part event declaration "go"/.test(issue.message)));
  }
  for (const events of ['{go:dynamic}', 'dynamic', '{...dynamic}']) assert.deepEqual(inspect(source(body, events)).codes, []);
  const partial = inspect(source(body.replace('event:go', 'event:go event:other'),
    '{other:dynamic,go:' + eventDeclaration('^{missing}') + '}'));
  assert.deepEqual(partial.diagnostics.map(issue => issue.message), ['Unknown local reference "missing".']);
  assert.deepEqual(partial.slices, ['missing']);
  const shadowed = '<hson:part:ul data:record=%{incoming} data:rows=%{rows} <li for:record=^{rows} event:go/>/>';
  assert.deepEqual(inspect(source(shadowed, '{go:dynamic}')).diagnostics.map(issue => issue.message), []);

  const valid = inspect(source(body.replace('event:go', 'event:go event:scalar'),
    '{go:' + eventDeclaration('^{record}') + ',scalar:' + eventDeclaration('%{text}') + ',other:dynamic}'));
  assert.deepEqual(valid.codes, []);
  const definition = valid.facts.documents.find(document => document.signature?.parameters.has('text'))!;
  assert.deepEqual([...definition.signature!.requiredness], [['incoming', 'required'], ['text', 'required']]);
  assert.deepEqual(definition.parameters.map(parameter => [parameter.name, parameter.uses.map(use => use.context)]),
    [['incoming', ['event']], ['text', ['event']]]);
});

check('inline and immutable aliased Event tags retain Part scopes and navigation', () => {
  const event = "E.event`<hson:event on:click\r\n str:argument_note=\"🧪\\u0061\" data:argument_row=^{row.id} str:argument_caption=^{label} str:argument_extra=%{extra} {local:go(<'note' ^{argument_note} 'row' ^{argument_row} 'caption' ^{argument_caption} 'extra' ^{argument_extra}>)}>`";
  const eventImport = 'import { Hson as E } from "hson-live/hson";\r\n';
  const external = eventImport + 'export const authored = ' + event + ';';
  edit('tagged-events.ts', external);
  try {
    const body = '<hson:part:ul data:rows=%{rows} str:label=%{label} <li for:row=^{rows} event:go/>/>';
    const collection = (value: string, document = body) => '{card:{document:Hson.document`'
      + document + '`,events:{go:' + value + '}}}';
    const imported = 'import { authored as original } from "./tagged-events.js";\nconst alias = original;\n';
    for (const [eventFile, setup, value] of [
      ['app.ts', eventImport, event],
      ['app.ts', eventImport + 'const eventSpec = ' + event + '; type eventSpec = number;\n', 'eventSpec'],
      ['app.ts', eventImport + 'interface eventSpec {} const eventSpec = ' + event + ';\n', 'eventSpec'],
      ['tagged-events.ts', imported, 'alias'],
    ]) {
      const result = inspect(setup + application('<main/>', collection(value)));
      assert.deepEqual(result.codes, []);
      assert.equal(result.facts.batches[0]?.libraries[1]?.members[0]?.admission, 'qualified');
      const definition = result.facts.documents.find(document => document.signature?.parameters.has('rows'));
      assert.deepEqual(definition?.parameters.flatMap(parameter => parameter.uses.filter(use => use.context === 'event')
        .map(use => [use.namespace, use.reference])), [['local', 'label'], ['incoming', 'extra']]);
      const authorship = eventFile === 'app.ts' ? result.text : external;
      const root = authorship.indexOf('^{row.id}') + 2;
      const targets = part_definition_targets(result.facts, file(eventFile!), root);
      assert.deepEqual(targets.map(target => [target.name, target.origin.start, target.target.file, target.target.start]),
        [['row', root, file('app.ts'), result.text.indexOf('for:row') + 4]]);
    }
    const missingScope = inspect(imported + application('<main/>', collection('alias',
      body.replace('data:rows=%{rows} ', '').replace('for:row=^{rows} ', ''))));
    assert.deepEqual(missingScope.slices, ['row']);
    assert.match(missingScope.diagnostics[0]!.message, /Unknown local reference "row"/);
    assert.equal(missingScope.diagnostics[0]!.file, file('tagged-events.ts'));
    assert.deepEqual(missingScope.diagnostics[0]!.related?.map(({ start, end }) => missingScope.text.slice(start, end)), ['event:go']);
    assert.deepEqual(produce_document_diagnostics({
      languageId: 'typescript', fileName: file('tagged-events.ts'), text: external, sourceProgram: missingScope.program,
    }), []);
  } finally { remove('tagged-events.ts'); }
});

check('tagged Events keep missing attachment diagnostics without duplicating source errors', () => {
  const makeSource = (event: string, attachment = 'event:go') => application('<main/>',
    '{card:{document:Hson.document`<hson:part:button ' + attachment + '/>`,events:{go:Hson.event`'
      + event + '`}}}')
    + '\nconst Args=Hson.schema`<hson:schema:data <root <\'value\' <string>>>>`;'
    + '\nloc.actions.define("go", () => {}, { args: { schema: Args } });';
  const ordinary = ({ text, program }: ReturnType<typeof inspect>) => produce_document_diagnostics({
    languageId: 'typescript', fileName: file('app.ts'), text, sourceProgram: program,
  });
  const valid = "<hson:event on:click num:argument_value=5 {local:go(<'value' ^{argument_value}>)}>";
  const action = inspect(makeSource(valid));
  assert.deepEqual(ordinary(action), []);
  assert.deepEqual(action.codes, ['HSON_EVENT_ARGUMENT_INVALID']);
  for (const [invalid, code, message] of [
    [valid.replace('on:click', 'on:unknown'), 'HSON_EVENT_DECLARATION_INVALID', /Unsupported Event selector/],
    [valid.replace('num:argument_value=5', 'num:argument_value=5 num:argument_value=6'), 'HSON_EVENT_DECLARATION_INVALID', /Duplicate Event (binding|local)/],
    [valid.replace('=5', '=${dynamic}'), 'HSON_TAGGED_TEMPLATE_REQUIRED', /substitution-free/],
  ] as const) {
    const source = inspect(makeSource(invalid));
    assert.deepEqual(source.codes, []);
    const syntax = ordinary(source);
    assert.deepEqual(syntax.map(issue => issue.code), [code]);
    assert.match(syntax[0]!.message, message);
  }
  const missing = inspect(makeSource(valid, 'event:absent'));
  assert.deepEqual(ordinary(missing), []);
  assert.deepEqual(missing.slices, ['event:absent']);
  assert.match(missing.diagnostics[0]!.message, /Missing Part event declaration "absent"/);
});

check('only supported Event producer files supply contextual tagged Event evidence', () => {
  const valid = "<hson:event on:click str:argument_a=^{partLocal} {local:save(<'a' ^{argument_a}>)}>";
  const invalid = "<hson:event on:key:down str:argument_a=^{key.nope} {local:save(<'a' ^{argument_a}>)}>";
  const producer = (event: string, tag: boolean) => 'import { Hson as A } from "hson-live/hson";\nexport const go = '
    + (tag ? 'A.event`' + event + '`' : JSON.stringify(event)) + ';';
  const consumer = (module: string) => application('<main/>',
    '{card:{document:Hson.document`<hson:part:button event:go/>`,events:{go}}}')
    + '\nimport {go} from "./' + module + '.js";';
  try {
    for (const [name, languageId] of [['producer.ts', 'typescript'], ['producer.js', 'javascript']] as const) {
      for (const body of [valid, invalid]) {
        const text = producer(body, true);
        edit(name, text);
        const programSource = inspect(consumer('producer'));
        assert.equal(programSource.program.getSourceFile(file(name))?.text, text);
        assert.deepEqual(programSource.codes, languageId === 'typescript' && body === valid ? ['HSON_PART_REFERENCE_INVALID'] : []);
        const syntax = produce_document_diagnostics({ languageId, fileName: file(name), text, sourceProgram: programSource.program });
        assert.deepEqual(syntax.map(issue => issue.code), languageId === 'typescript' && body === invalid ? ['HSON_EVENT_REFERENCE_INVALID'] : []);
        edit(name, producer(body, false));
        assert.deepEqual(inspect(consumer('producer')).codes,
          [body === valid ? 'HSON_PART_REFERENCE_INVALID' : 'HSON_EVENT_REFERENCE_INVALID']);
      }
      remove(name);
    }
    edit('bridge.js', 'export { go } from "./producer.js";');
    edit('producer.ts', producer(valid, true));
    assert.deepEqual(inspect(consumer('bridge')).codes, []);
    edit('producer.ts', producer(invalid, true));
    const invalidAlias = inspect(consumer('bridge'));
    assert.deepEqual(invalidAlias.codes, []);
    const syntax = produce_document_diagnostics({
      languageId: 'typescript', fileName: file('producer.ts'), text: producer(invalid, true), sourceProgram: invalidAlias.program,
    });
    assert.deepEqual(syntax.map(issue => issue.code), ['HSON_EVENT_REFERENCE_INVALID']);
  } finally { remove('producer.ts'); remove('producer.js'); remove('bridge.js'); }
});

check('a remapped Event keeps grammar diagnostics without inventing a contextual attachment', () => {
  const remapped = ts.createLanguageService({ ...host, getCompilationSettings: () => ({
    ...options, paths: { ...options.paths, 'hson-live/hson': [file('shim.ts')] },
  }) });
  try {
    edit('shim.ts', 'export const Hson = { event: String.raw };');
    const text = 'import { Hson as A } from "hson-live/hson"; A.event`<div/>`;'
      + application('<main/>', '{card:{document:Hson.document`<hson:part:button event:go/>`,events:{go:'
        + "A.event`<hson:event on:click str:argument_a=^{partLocal} {local:save(<'a' ^{argument_a}>)}>`}}}");
    edit('app.ts', text);
    const program = remapped.getProgram()!;
    assert.ok(program.getSourceFile(file('shim.ts')));
    assert.deepEqual(static_part_reference_diagnostics(collect_part_source_facts(ts, program)), []);
    assert.deepEqual(produce_document_diagnostics({ languageId: 'typescript', fileName: file('app.ts'), text, sourceProgram: program })
      .map(issue => issue.code), ["HSON_DECLARATIVE_ROOT_REQUIRED"]);
    edit('shim.ts', 'export {Hson} from "hson-live";');
    const forwarded = remapped.getProgram()!;
    assert.deepEqual(static_part_reference_diagnostics(collect_part_source_facts(ts, forwarded)), []);
    assert.ok(produce_document_diagnostics({ languageId: 'typescript', fileName: file('app.ts'), text, sourceProgram: forwarded }).length > 0,
      "The forwarded genuine tag retains intrinsic grammar while the application barrel establishes no Part attachment");
  } finally { remapped.dispose(); remove('shim.ts'); }
});

check('shared event operands retain separate attachment ranges and navigation preserves each exact lexical target', () => {
  const shared = 'export const go = ' + eventDeclaration('^{row.field}') + ';';
  edit('shared-events.ts', shared);
  const part = (body: string, events = '{go}') => '{document:Hson.document`' + body + '`,events:' + events + '}';
  const valid = '<hson:part:main data:row=%{rows} <button event:go/> <aside <button event:go/>/>/>';
  const source = (second?: string, events?: string) => imports + 'import {go} from "./shared-events.js";'
    + 'maps.create({bits:{parts:{first:' + part(valid) + (second === undefined ? '' : ',second:' + part(second, events)) + '}}});';
  const offset = shared.indexOf('^{row.field}') + 2;
  const targets = (result: ReturnType<typeof inspect>) => part_definition_targets(result.facts, file('shared-events.ts'), offset);
  const unique = inspect(source());
  assert.equal(targets(unique).length, 1);
  assert.equal(targets(unique)[0]!.target.start, unique.text.indexOf('data:row') + 5);
  const two = inspect(source(valid));
  assert.deepEqual(targets(two).map(item => item.target.start), [...two.text.matchAll(/data:row/g)].map(m => m.index + 5));
  const invalid = inspect(source('<hson:part:section <button event:go/> <button event:go/>/>'));
  const failing = [...invalid.text.matchAll(/event:go/g)].slice(2).map(match => match.index);
  assert.deepEqual(invalid.slices, ['row', 'row']);
  assert.ok(invalid.diagnostics.every(issue => issue.file === file('shared-events.ts') && issue.start === offset
    && issue.end === offset + 'row'.length && issue.message === 'Unknown local reference "row".'));
  assert.deepEqual(invalid.diagnostics.map(issue => issue.related?.map(related => [related.file, related.start, related.end])),
    failing.map(start => [[file('app.ts'), start, start + 'event:go'.length]]));
  assert.deepEqual(targets(invalid), targets(unique));
  const conditional = inspect(source('<hson:part:section <button event:go/> "^{alsoMissing}"/>',
    '{go:condition ? go : ' + eventDeclaration('{null}') + '}'));
  const uses = conditional.facts.documents.flatMap(document => document.bindingSources?.references.filter(use => use.context === 'event') ?? []);
  const attachmentStarts = [...conditional.text.matchAll(/event:go/g)].map(match => match.index);
  assert.deepEqual(uses.map(use => [use.resolution, use.conditional, use.root.file, use.root.start, use.root.end,
    use.attachment?.file, use.attachment?.start, use.attachment?.end]),
  attachmentStarts.slice(0, 2).map(start => ['resolved', undefined,
    file('shared-events.ts'), offset, offset + 'row'.length, file('app.ts'), start, start + 'event:go'.length]));
  assert.deepEqual(targets(conditional), targets(unique));
  assert.deepEqual(conditional.codes, ['HSON_PART_REFERENCE_INVALID']);
  assert.deepEqual(conditional.slices, ['"^{alsoMissing}"']);
  assert.deepEqual(targets(inspect(source('<hson:part:section ${dynamic} <button event:go/>/>'))), targets(unique));
  remove('shared-events.ts');
});

function schemaApplication(reference: string, shape = "<'title' <string>>", value = '<title "ok">', receiving = '%{incoming}', supplied = true, body?: string, events?: string): string {
  return imports + 'import type {HsonDataValue} from "hson-live"; const S=Hson.schema`<hson:schema:data <root ' + shape + '>>`;'
    + 'const input:HsonDataValue<typeof S>=Hson.data.parse`' + value + '`; const map=maps.create({components:{parts:{card:{document:Hson.document`'
    + (body ?? '<hson:part:p data:record="' + receiving + '" "' + reference + '"/>')
    + '`' + (events === undefined ? '' : ',events:' + events)
    + '}}},page:{document:Hson.document`<hson-part lib:at=components/card' + (supplied ? ' :incoming:data={${input.toHson()}}' : '') + '/>`}});';
}
const memberErrors = (result: ReturnType<typeof inspect>) => result.diagnostics.filter(diagnostic => diagnostic.code === 'HSON_PART_DATA_MEMBER_INVALID');
check('event inputs reuse validated path proof and identify nested and repeated attachments', () => {
  const eventSchema = (reference: string, shape?: string, value?: string, text = '') => schemaApplication('', shape, value, '%{incoming}', true,
    '<hson:part:main data:record=%{incoming} ' + text + '<button event:go/> <aside <button event:go/>/> <aside part:optional title="%{extra?}"/>/>',
    '{go:' + eventDeclaration(reference) + '}');
  const missing = '^{record.missing}';
  const source = eventSchema(missing);
  const invocation = '<hson-part lib:at=components/card :incoming:data={${input.toHson()}}/>';
  const repeated = inspect(source.replace(invocation, `<section ${invocation} ${invocation}/>`));
  const flags = [...repeated.text.matchAll(/event:go/g)].map(match => match.index);
  const calls = [...repeated.text.matchAll(/components\/card/g)].map(match => match.index);
  const errors = memberErrors(repeated);
  assert.deepEqual(errors.map(error => [error.start, error.related?.at(-1)?.start]), flags.flatMap(flag => calls.map(call => [call, flag])));
  for (const error of errors) assert.deepEqual(error.related?.map(related => repeated.text.slice(related.start, related.end)),
    [missing, 'record', 'S=Hson.schema`<hson:schema:data <root <\'title\' <string>>>>`', 'event:go']);
  assert.equal(memberErrors(inspect(eventSchema(missing, undefined, undefined, '"^{record.missing}" '))).length, 3);
  assert.deepEqual(memberErrors(inspect(eventSchema('^{record.missing?}'))), []);
  assert.equal(memberErrors(inspect(eventSchema('^{record.title.nested?}'))).length, 2);
  assert.deepEqual(memberErrors(inspect(eventSchema('^{record.title}'))), []);
  assert.deepEqual(memberErrors(inspect(eventSchema(missing, "<'title' <string> 'missing' optional <string>>"))), []);
  assert.deepEqual(memberErrors(inspect(source.replace('HsonDataValue<typeof S>', 'HsonDataValue'))), []);
  const opaque = inspect(source.replace('<hson:schema:data <root <\'title\' <string>>>>', '<hson:schema:data <root <any>>>'));
  assert.ok(opaque.facts.documents.some(document => part_data_contexts(opaque.facts, document, 'incoming')
    .some(context => context.executionCertain && context.evidence?.strength === 'validated')));
  assert.deepEqual(memberErrors(opaque), []);
});
check('partial event opacity preserves each independently invalid caller Schema path', () => {
  const missing = '^{record.missing}', selector = 'components/card';
  const source = schemaApplication('', undefined, undefined, '%{incoming}', true,
    '<hson:part:main data:record=%{incoming} <button event:go/> <aside <button event:go/>/>/>',
    '{go:' + eventDeclaration(missing) + '}');
  const cases = [
    [source.replace(' <aside <button event:go/>/>', ''), 1],
    [source.replace('<aside <button event:go/>/>', '<aside part:optional title="%{extra?}"/>'), 1],
    [source.replace('{go:', '{spare:dynamic,go:').replace('<aside <button event:go/>/>', '<aside part:optional title="%{extra?}" event:spare/>'), 1],
    [source.replace('<aside ', '<aside part:optional title="%{extra?}" '), 1],
    [source.replace('<aside <button event:go/>/>', '<button part:optional title="%{extra?}" event:go/>'), 1],
    [source.replace('<button event:go/> <aside ', '<aside part:optional title="%{extra?}" '), 0],
    [source.replace('<button event:go/> <aside <button event:go/>/>', '<button part:optional title="%{extra?}" event:go/>'), 0],
    [source.replace('<aside <button event:go/>/>', '<div for:row=^{record.rows} <button event:go/>/>')
      .replace("<'title' <string>>", "<'title' <string> 'rows' <array <number>>>").replace('<title "ok">', '<title "ok" rows «»>'), 1],
    [source.replace('<hson:part:main ', '<hson:part:main ${dynamic} '), 0],
    [source.replace(eventDeclaration(missing) + '}', 'condition ? ' + eventDeclaration(missing) + ' : ' + eventDeclaration('{null}') + '}'), 0],
    [source, 2],
    [source.replace('{go:', '{spare:dynamic,go:'), 2],
    [source.replace('{go:', '{spare:dynamic,go:').replace('<aside ', '<aside event:spare '), 2],
    [source.replace('{go:', '{...dynamic,go:'), 0],
    [source.replace(eventDeclaration(missing) + '}', eventDeclaration(missing) + ',...dynamic}'), 0],
    [source.replace('{go:', '{spare:dynamic,go:').replace('<hson:schema:data <root <\'title\' <string>>>>', '<hson:schema:data <root <any>>>'), 0],
  ] as const;
  for (const [text, count] of cases) {
    const result = inspect(text), caller = text.indexOf(selector);
    const sites = [...text.matchAll(/event:go/g)].slice(0, count).map(match => match.index);
    assert.equal(memberErrors(result).length, count, text);
    assert.deepEqual(memberErrors(result).map(error => [error.code, error.start, error.end, error.related?.at(-1)?.start, error.related?.at(-1)?.end]),
      sites.map(start => ['HSON_PART_DATA_MEMBER_INVALID', caller, caller + selector.length, start, start + 'event:go'.length]));
    for (const error of memberErrors(result)) assert.equal(text.slice(error.related![0]!.start, error.related![0]!.end), missing);
  }
});
check('validated direct input proves one invocation member error with exact reference and binding provenance', () => {
  const result = inspect(schemaApplication('^{record.typo}'));
  const errors = memberErrors(result);
  assert.equal(errors.length, 1, JSON.stringify(result.diagnostics));
  const error = errors[0]!;
  assert.equal(result.text.slice(error.start, error.end), 'components/card');
  assert.ok(result.text.indexOf('^{record.typo}') < error.start, 'the error belongs to the caller, not the reusable definition');
  assert.deepEqual(error.related!.slice(0, 2).map(related => result.program.getSourceFile(related.file)!.text.slice(related.start, related.end)), ['^{record.typo}', 'record']);
  assert.match(error.message, /validated/);
  const isolatedHost = { ...host };
  const integrated = create_schema_language_service(ts, ts.createLanguageService(isolatedHost), isolatedHost, join(directory, 'tsconfig.json'));
  try {
    const diagnostics = integrated.getSemanticDiagnostics(file('app.ts')).filter(diagnostic => String(diagnostic.messageText).includes('cannot succeed for this invocation'));
    assert.equal(diagnostics.length, 1); assert.equal(diagnostics[0]!.category, ts.DiagnosticCategory.Error);
    assert.equal(diagnostics[0]!.relatedInformation!.length, 3);
    assert.equal(diagnostics[0]!.start, error.start);
  } finally { integrated.dispose(); }
});
check('ordinary Data references share occurrence-specific optionality', () => {
  for (const [body, count] of [
    ['<p "^{record.typo}"/> <aside part:optional title="%{extra?}"/>', 1],
    ['<p part:optional title="%{extra?}" "^{record.typo}"/>', 0],
    ['<aside part:optional title="%{extra?}" <p "^{record.typo}"/>/>', 0],
  ] as const) {
    const result = inspect(schemaApplication('', undefined, undefined, '%{incoming}', true,
      '<hson:part:main data:record=%{incoming} ' + body + '/>'));
    const errors = memberErrors(result);
    assert.equal(errors.length, count, body);
    for (const error of errors) {
      assert.equal(result.text.slice(error.start, error.end), 'components/card');
      const reference = error.related![0]!;
      assert.equal(result.text.slice(reference.start, reference.end), '^{record.typo}');
    }
  }
});
check('optional references permit missing members but never necessarily present scalar or null traversal', () => {
  assert.equal(memberErrors(inspect(schemaApplication('^{record.typo?}'))).length, 0);
  for (const [shape, value, reference] of [
    ["<'title' <string>>", '<title "ok">', '^{record.title.child}'],
    ["<'title' <string>>", '<title "ok">', '^{record.title.child?}'],
    ["<'title' <null>>", '<title null>', '^{record.title.child?}'],
    ["<'title' <string>>", '<title "ok">', '^{record.title.0?}'],
  ]) assert.equal(memberErrors(inspect(schemaApplication(reference!, shape!, value!))).length, 1, reference);
  assert.equal(memberErrors(inspect(schemaApplication('^{record.title.child?}', "<'title' optional <string>>", '<>'))).length, 0, 'optional ancestors do not prove a necessarily present scalar');
});
check('optional incoming absence propagates while explicitly supplied values retain strict member checks', () => {
  assert.equal(memberErrors(inspect(schemaApplication('^{record.typo}', "<'title' <string>>", '<title "ok">', '%{incoming?}', false))).length, 0);
  assert.equal(memberErrors(inspect(schemaApplication('^{record.typo}', "<'title' <string>>", '<title "ok">', '%{incoming?}', true))).length, 1);
});
check('two distinct caller Schemas produce an error only for the proven failing invocation', () => {
  const source = schemaApplication('^{record.typo}')
    .replace('const map=', 'const Other=Hson.schema`<hson:schema:data <root <\'typo\' <string>>>>`; const other:HsonDataValue<typeof Other>=Hson.data.parse`<typo "valid">`; const map=')
    .replace('<hson-part lib:at=components/card :incoming:data={${input.toHson()}}/>', '<main <hson-part lib:at=components/card :incoming:data={${input.toHson()}}/> <hson-part lib:at=components/card :incoming:data={${other.toHson()}}/>/>');
  const result = inspect(source), errors = memberErrors(result);
  assert.equal(errors.length, 1); assert.equal(errors[0]!.start, result.text.indexOf('components/card'));
  assert.equal(result.text.slice(errors[0]!.start, errors[0]!.end), 'components/card');
  for (const count of [1, 2, 16, 64]) {
    const names = Array.from({length: count}, (_, index) => `^{record.bad${index}}`);
    const many = inspect(schemaApplication([...names, names[0]].join(" ")));
    const failures = memberErrors(many);
    assert.equal(failures.length, count);
    assert.deepEqual(failures.map(error => {
      const [use] = error.related!;
      return many.text.slice(use!.start, use!.end);
    }), names);
    assert.equal(failures[0]!.related!.filter(site => site.message === "Authored Part reference.").length, 2);
  }
});
check('unknown inputs advisory annotations and variant-dependent members remain member-diagnostic silent', () => {
  for (const source of [
    schemaApplication('^{record.typo}', "<'title' <string>>", '<>'),
    schemaApplication('^{record.typo}').replace('const input:HsonDataValue<typeof S>=Hson.data.parse`<title "ok">`', 'declare const input:HsonDataValue<typeof S>'),
    schemaApplication('^{record.typo}').replace('HsonDataValue<typeof S>', 'HsonDataValue'),
    schemaApplication('^{record.typo}').replace('Hson.data.parse`<title "ok">`', 'Hson.data.from(dynamic)'),
    schemaApplication('^{record.choice.title}', "<'choice' <oneof [<'kind' \"a\" 'title' <string>>, <'kind' \"b\" 'name' <string>>]>>", '<choice <kind "a" title "ok">>'),
    schemaApplication('^{record.title.typo}', "<'title' optional <'caption' <string>>>", '<>'),
  ]) assert.equal(memberErrors(inspect(source)).length, 0, source);
  assert.equal(memberErrors(inspect(schemaApplication('^{record.choice.typo}', "<'choice' <oneof [<'kind' \"a\" 'title' <string>>, <'kind' \"b\" 'name' <string>>]>>", '<choice <kind "a" title "ok">>'))).length, 1);
});
check('potentially empty iteration conditional structures and nested forwarding do not manufacture execution', () => {
  const shape = "<'title' <string> 'rows' <array <number>>>", value = '<title "ok" rows «»>';
  for (const body of [
    '<hson:part:ul data:record="%{incoming}" <li for:item="^{record.rows}" "^{record.typo} ^{item}"/>/>',
    '<hson:part:p part:optional data:record="%{incoming}" "^{record.typo}"/>',
    '<hson:part:main data:record="%{incoming}" <hson-part lib:at=other :payload:data=^{record.typo}/>/>',
  ]) assert.equal(memberErrors(inspect(schemaApplication('', shape, value, '%{incoming}', true, body))).length, 0, body);
});
check('TS and TSX escaped authored references retain exact diagnostic correspondence', () => {
  for (const extension of ['ts', 'tsx']) {
    const text = schemaApplication(String.raw`^{record.\"typo\"}`);
    edit('app.ts', extension === 'ts' ? text : 'export {};');
    if (extension === 'tsx') edit('member-app.tsx', text);
    const program = service.getProgram()!, diagnostics = static_part_reference_diagnostics(collect_part_source_facts(ts, program))
      .filter(diagnostic => diagnostic.code === 'HSON_PART_DATA_MEMBER_INVALID');
    assert.equal(diagnostics.length, 1, extension);
    const error = diagnostics[0]!;
    assert.equal(program.getSourceFile(error.file)!.text.slice(error.start, error.end), 'components/card');
    const reference = error.related![0]!;
    assert.equal(program.getSourceFile(reference.file)!.text.slice(reference.start, reference.end), String.raw`^{record.\"typo\"}`);
    edit('member-app.tsx', 'export {};');
  }
  const source = schemaApplication('^{record.typo}');
  const literal = JSON.stringify('<hson:part:p data:record="%{incoming}" "^{record.typo}"/>');
  const escaped = inspect(source.replace('Hson.document`<hson:part:p data:record="%{incoming}" "^{record.typo}"/>`', literal));
  assert.equal(memberErrors(escaped).length, 1);
  const reference = memberErrors(escaped)[0]!.related![0]!;
  assert.equal(escaped.text.slice(reference.start, reference.end), '^{record.typo}');
  assert.equal(memberErrors(inspect(source.replace('^{record.typo}', '^{record.typo'))).length, 0);
});
check('upstream-only edits withdraw and restore validated diagnostic evidence without changing consumer text', () => {
  const schema = (body: string) => 'import {Hson} from "hson-live";export const S=Hson.schema`<hson:schema:data <root ' + body + '>>`;';
  edit('member-schema.ts', schema("<'title' <string>>"));
  const source = schemaApplication('^{record.typo}').replace('const S=Hson.schema`<hson:schema:data <root <\'title\' <string>>>>`;', 'import {S} from "./member-schema.js";');
  assert.equal(memberErrors(inspect(source)).length, 1);
  const count = () => static_part_reference_diagnostics(collect_part_source_facts(ts, service.getProgram()!)).filter(diagnostic => diagnostic.code === 'HSON_PART_DATA_MEMBER_INVALID').length;
  edit('member-schema.ts', 'export const S='); assert.equal(count(), 0);
  edit('member-schema.ts', schema("<'title' <string>>")); assert.equal(count(), 1);
  edit('member-schema.ts', schema("<'title' <string> 'typo' optional <string>>")); assert.equal(count(), 0);
  edit('member-schema.ts', schema("<'title' <string>>")); assert.equal(count(), 1);
  assert.equal(files.get(file('app.ts')), source);
  edit('member-schema.ts', 'export {};');
});
check('introduced redirected and removed unsaved imports refresh member evidence', () => {
  const input = 'import {Hson,type HsonDataValue} from "hson-live";const S=Hson.schema`<hson:schema:data <root <\'title\' <string>>>>`;export const input:HsonDataValue<typeof S>=Hson.data.parse`<title "ok">`;';
  const source = schemaApplication('^{record.typo}').replace('const input:HsonDataValue<typeof S>=Hson.data.parse`<title "ok">`;', 'import {input} from "./lifecycle-input.js";');
  const count = () => static_part_reference_diagnostics(collect_part_source_facts(ts, service.getProgram()!))
    .filter(diagnostic => diagnostic.code === 'HSON_PART_DATA_MEMBER_INVALID').length;
  try {
    assert.equal(memberErrors(inspect(source)).length, 0);
    edit('lifecycle-input.ts', input); assert.equal(count(), 1);
    edit('lifecycle-input.ts', 'export {input} from "./lifecycle-alternate.js";'); assert.equal(count(), 0);
    edit('lifecycle-alternate.ts', input); assert.equal(count(), 1);
    remove('lifecycle-alternate.ts'); assert.equal(count(), 0);
    edit('lifecycle-alternate.ts', input); assert.equal(count(), 1);
    remove('lifecycle-input.ts'); assert.equal(count(), 0);
    edit('lifecycle-input.ts', input); assert.equal(count(), 1);
    assert.equal(files.get(file('app.ts')), source, 'dependency changes never replace the consumer buffer');
  } finally {
    remove('lifecycle-input.ts'); remove('lifecycle-alternate.ts');
    edit('app.ts', 'export {};');
  }
});
check('incomplete cross-file inputs and exhausted projection budgets cannot produce new member errors', () => {
  const unknown = schemaApplication('^{record.typo}').replace('const input:HsonDataValue<typeof S>=Hson.data.parse`<title "ok">`;', 'import {input} from "./missing-input.js";');
  assert.equal(memberErrors(inspect(unknown)).length, 0);
  edit('member-input.ts', 'import {Hson,type HsonDataValue} from "hson-live";const S=Hson.schema`<hson:schema:data <root <\'title\' <string>>>>`;export const input:HsonDataValue<typeof S>=Hson.data.parse`<title "ok">`;');
  const imported = schemaApplication('^{record.typo}').replace('const input:HsonDataValue<typeof S>=Hson.data.parse`<title "ok">`;', 'import {input} from "./member-input.js";');
  assert.equal(memberErrors(inspect(imported)).length, 1);
  assert.equal(memberErrors(inspect(imported.replace('import {input}', 'import type {input}'))).length, 0, 'a type-only value alias supplies no runtime evidence');
  let shape = "<'title' <string>>", value = '<title "ok">';
  for (let depth = 0; depth < 70; depth++) { shape = "<'next' " + shape + '>'; value = '<next ' + value + '>'; }
  const path = [...Array<string>(70).fill('next'), 'typo'];
  const result = inspect(schemaApplication('^{record.' + path.join('.') + '}', shape, value));
  const evidence = result.facts.documents.flatMap(document => document.connectors.flatMap(connector => connector.attributes.flatMap(attribute => attribute.dataEvidence ?? [])))[0]!;
  assert.equal(evidence.strength, 'validated');
  assert.ok(inspect_schema_data(evidence.schema, path).alternatives.some(alternative => alternative.kind === 'budget-exhausted'));
  assert.equal(memberErrors(result).length, 0);
});

check('C1 forwarding never extends direct member diagnostics or borrows guaranteed execution', () => {
  for (const intermediate of [
    '<hson:part:section data:outer="%{incoming}" <hson-part lib:at=B :payload:data=^{outer}/>/>',
    '<hson:part:section data:outer="%{incoming}" <hson-part part:optional lib:at=B :payload:data=^{outer}/>/>',
    '<hson:part:section data:outer="%{incoming}" <hson-part for:outer="^{outer.rows}" lib:at=B :payload:data=^{outer}/>/>',
  ]) {
    const result = inspect(forwarding_fixture({ shape: "<'rows' <array <'title' <string>>>>", value: '<rows «»>', intermediate,
      body: '<hson:part:p data:record="%{payload}" "^{record.typo}"/>' }));
    const child = result.facts.documents.find(document => document.receivingDeclarations.some(binding => binding.name === 'record'))!;
    assert.ok(part_data_contexts(result.facts, child, 'payload').length);
    assert.ok(part_data_contexts(result.facts, child, 'payload').every(context => !context.executionCertain));
    assert.deepEqual(memberErrors(result), []);
  }
  const direct = inspect(forwarding_fixture({ body: '<hson:part:p data:record="%{payload}" "^{record.typo}"/>' })
    .replace('<hson:part:section data:outer="%{incoming}"', '<hson:part:section data:outer="%{incoming}" "^{outer.typo}"'));
  assert.equal(memberErrors(direct).length, 1); assert.deepEqual(direct.slices.filter(slice => slice === 'components/A'), ['components/A']);
});



const absence = (result: ReturnType<typeof inspect>) => result.diagnostics.filter(issue => issue.code === "HSON_PRESENCE_REQUIRED");
const presenceAt = (result: ReturnType<typeof inspect>, marker: string) =>
  presence_hover(result.facts, file("app.ts"), result.text.lastIndexOf(marker))?.text ?? "";

check("presence distinguishes an absent slot, a present container and an invalid array construction", () => {
  const specimen = (construction: string, body: string, supplied = "") => imports
    + 'const outer=Hson.part`<hson:part:main data:r=%{r?} <hson-part lib:at=ui/inner ' + construction + '/>/>`;'
    + 'const inner=Hson.part`<hson:part:b ' + body + '/>`;'
    + 'maps.create({ui:{parts:{outer,inner}},page:{document:"<hson-part lib:at=ui/outer' + supplied + '/>"}});';
  const array = ':arg:arr={«^{r}»}', receiver = 'arr:x=%{arg} "^{x.0}"';
  const rejected = inspect(specimen(array, receiver));
  const [issue] = absence(rejected);
  assert.equal(absence(rejected).length, 1);
  assert.match(issue!.message, /array item requires a present value/);
  assert.doesNotMatch(presenceAt(rejected, 'x.0'), /Present in the established occurrence/);
  const valid = inspect(specimen(array, receiver, ' :r:data=\\"0\\"'));
  assert.deepEqual(absence(valid), []);
  assert.match(presenceAt(valid, "0}"), /Present in the established occurrence/);
  const container = inspect(specimen(':arg:obj={<member ^{r?}>}', 'obj:x=%{arg} "^{x.member?}"'));
  assert.deepEqual(absence(container), []);
  assert.match(presenceAt(container, "x.member"), /Present in the established occurrence/);
  assert.match(presenceAt(container, "member?}"), /Absent in the established occurrence/);
});

check("Event capture narrowing and direct occurrence Data keep their own consumption contracts", () => {
  const event = (operands: string) => '<hson:event on:focus:in str:origin=^{focus.relatedTarget.id?} ' + operands + '>';
  const read = (operands: string) => inspect(imports
    + 'const event=Hson.event`' + event(operands) + '`;'
    + 'maps.create({board:{document:"<p/>",events:{event}}, out:{hson:"<kept false item ?{board/event «renamed»}>"} });');
  const unguarded = read(':renamed:str=^{origin}');
  assert.equal(absence(unguarded).length, 1);
  assert.match(absence(unguarded)[0]!.message, /Event-local read.*Add \?/);
  const guarded = read('when={^{origin?} IS ""} :renamed:str=^{origin}');
  assert.deepEqual(absence(guarded), []);
  assert.match(presenceAt(guarded, '^{origin}'), /predicate requires the captured value/);
  const later = read(':renamed:str=^{origin} when={^{origin?} IS ""}');
  assert.equal(absence(later).length, 1);
  const optional = read(':renamed:str=^{origin?}');
  assert.deepEqual(absence(optional), []);
  assert.match(presenceAt(optional, 'renamed»'), /May be absent/);
  const map = hsonLiveMap.create({
    board: {document:"<p/>", events:{event: event(':renamed:str=^{origin?}')}},
    out: {hson:"<kept false item ?{board/event «renamed»}>"},
  });
  const snapshot = map.data.must("out").snap();
  assert.ok(typeof snapshot === "object" && snapshot !== null && !Array.isArray(snapshot));
  assert.deepEqual({...snapshot}, {kept: false});
  assert.throws(() => hsonLiveMap.create({
    board: {document:"<p/>", events:{event: event(':renamed:str=^{origin?}')}},
    out: {hson:'<kept false item ?{board/event «renamed» OR ""}>'},
  }), /informational Event in an OR selection/);
});

check("bounded and cyclic Query presence never becomes a fallback guarantee", () => {
  const prefix = imports + 'const motion=Hson.event`<hson:event on:focus:in :x:num=1>`;';
  const start = 'maps.create({board:{document:"<p/>",events:{motion}}, occurrence:{hson:"<x ?{board/motion «x»}>"}, q:{queries:{';
  const project = (count: number, first: string) => prefix + start
    + ['q0:Hson.query`<hson:query ' + first + '>`', ...Array.from({length: count}, (_, index) =>
      'q' + (index + 1) + ':Hson.query`<hson:query ?{q/q' + index + '}>`')].join(",")
    + '}}, out:{hson:"<value ?{q/q' + count + ' OR 0}>"}});';
  const unreachableCycle = project(2, '?{board/motion «x» OR 0}').replace('q2:Hson.query`<hson:query ?{q/q1}>`',
    'q2:Hson.query`<hson:query ?{q/q1 OR ?{q/q2}}>`');
  assert.throws(() => hsonLiveMap.create({
    board: {document:"<p/>", events:{motion: Hson.event`<hson:event on:focus:in :x:num=1>`}},
    occurrence: {hson:"<x ?{board/motion «x»}>"},
    q: {queries:{q0:Hson.query`<hson:query ?{board/motion «x» OR 0}>`,
      q2:Hson.query`<hson:query ?{q/q0 OR ?{q/q2}}>`}},
  }), /Query dependency cycle/);
  const unreachableUnknown = inspect(unreachableCycle.replace(
    'q1:Hson.query`<hson:query ?{q/q0}>`', 'q1:Hson.query`<hson:query ?{unknown/name}>`'));
  assert.deepEqual(absence(unreachableUnknown), []);
  assert.doesNotMatch(presenceAt(unreachableUnknown, "q2 OR"), /Present/);
  const shallow = inspect(project(6, '?{board/motion «x»}'));
  assert.deepEqual(absence(shallow), []);
  assert.match(presenceAt(shallow, "q6 OR"), /Present with the authored OR fallback/);
  for (const [fixture, marker] of [
    [project(36, '?{board/motion «x»}'), "q36 OR"],
    [project(2, '?{q/q2}'), "q2 OR"],
    [unreachableCycle, "q2 OR"],
  ] as const) {
    const result = inspect(fixture);
    assert.deepEqual(absence(result), []);
    assert.match(presenceAt(result, marker), /analysis limit/);
    assert.ok(presence_work(result.facts).limits > 0);
  }
});


check("typed Query forwarding keeps presence separate from admissible kind", () => {
  const source = imports + [
    'const motion=Hson.event`<hson:event on:focus:in :label:str=^{focus.relatedTarget.id?}>`;',
    'const seed=Hson.query`<hson:query ?{board/motion «label» OR ""}>`;',
    'const typed=Hson.query`<hson:query num:n=?{q/seed} ^{n}>`;',
    'maps.create({board:{document:"<p/>",events:{motion}}, q:{queries:{seed,typed}},',
    ' direct:{hson:"<in ?{board/motion «label»}>"}, out:{hson:"<value ?{q/typed}>"} });',
  ].join("\n");
  const invalid = inspect(source);
  assert.deepEqual(absence(invalid), []);
  assert.doesNotMatch(presenceAt(invalid, "typed}>"), /Present/);
  const valid = inspect(source.replace("num:n", "str:n"));
  assert.deepEqual(absence(valid), []);
  assert.match(presenceAt(valid, "typed}>"), /Present/);
});


check("presence follows a composed Schema to an escaped optional array member", () => {
  const reference = String.raw`^{record.rows.0.\"dot\\u002ekey\"}`;
  const basic = schemaApplication(reference, "<'rows' <array <'dot.key' optional <string>>>>", '<rows «<>» fixed 0>');
  const source = basic.replace(/Hson.schema`[^`]*`/, () =>
    "Hson.schema`<hson:schema:data <root ^{Combined} def:Combined <join [^{Rows}, ^{Fixed}]> "
    + "def:Rows <'rows' <array minlen=1 <'dot.key' optional <string>>>> def:Fixed <'fixed' <number>>>>`");
  const result = inspect(source);
  assert.equal(absence(result).length, 1, JSON.stringify(result.diagnostics));
  const [issue] = absence(result);
  assert.equal(result.text.slice(issue!.start, issue!.end), String.raw`\"dot\\u002ekey\"`);
  assert.ok(issue!.related?.some(site => result.text.slice(site.start, site.end) === "'dot.key' optional <string>"));
  const narrowed = source.replace('^{Combined} def:Combined', '^{FixedRows} def:FixedRows <ref ^{Combined} \'rows\' <array minlen=1 <\'dot.key\' <string>>>> def:Combined')
    .replace('<rows «<>» fixed 0>', "<rows «<'dot.key' \"\">» fixed 0>");
  assert.deepEqual(absence(inspect(narrowed)), []);
});
service.dispose();
events.terminal("pass");
