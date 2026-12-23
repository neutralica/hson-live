import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { cpSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import { parts_member_cases, parts_member_echo_cases } from "./fixtures/parts-members-cases.mts";
import { parts_write_cases } from "./fixtures/parts-write-cases.mts";
import { repository_typescript_worker } from "./helpers/repository-typescript-worker.mts";
import { test } from "node:test";

await test("Part members through strict emitted declarations, completion, entrypoints, Node and Worker", async () => {
  const root = fileURLToPath(new URL("..", import.meta.url));
  const temporary = mkdtempSync(join(tmpdir(), "hson-parts-members-"));
  try {
    const compiler = join(root, "node_modules/typescript/bin/tsc");
    execFileSync(process.execPath, [compiler, "-p", join(root, "tsconfig.json"), "--outDir", join(temporary, "dist"),
      "--declarationMap", "false", "--sourceMap", "false"], { stdio: "inherit" });
    cpSync(join(root, "package.json"), join(temporary, "package.json"));
    cpSync(join(root, "tests/parts-members.types.ts"), join(temporary, "consumer.ts"));
    symlinkSync(join(root, "node_modules"), join(temporary, "node_modules"), "dir");
    for (const exact of ["false", "true"]) {
      execFileSync(process.execPath, [compiler, "--noEmit", "--strict", "--noUncheckedIndexedAccess",
        "--noPropertyAccessFromIndexSignature", "--target", "ESNext", "--module", "NodeNext",
        "--exactOptionalPropertyTypes", exact, join(temporary, "consumer.ts")], { stdio: "inherit" });
    }
    const editorFile = join(temporary, "editor.ts");
    const source = `import { hsonLiveMap } from "hson-live/livemap";
const loc = hsonLiveMap.locus.create({ components: { parts: {
  heading: { document: "<hson:part:h1/>" }, submit: { document: "<hson:part:button/>" }
} } });
loc.parts.components.`;
    writeFileSync(editorFile, source);
    const options: ts.CompilerOptions = { strict: true, target: ts.ScriptTarget.ESNext, module: ts.ModuleKind.NodeNext,
      noUncheckedIndexedAccess: true, noPropertyAccessFromIndexSignature: true };
    const service = ts.createLanguageService({
      getCompilationSettings: () => options, getScriptFileNames: () => [editorFile], getScriptVersion: () => "0",
      getScriptSnapshot: file => ts.sys.fileExists(file) ? ts.ScriptSnapshot.fromString(readFileSync(file, "utf8")) : undefined,
      getCurrentDirectory: () => temporary, getDefaultLibFileName: ts.getDefaultLibFilePath,
      fileExists: ts.sys.fileExists, readFile: ts.sys.readFile, readDirectory: ts.sys.readDirectory,
    });
    try {
      const names = service.getCompletionsAtPosition(editorFile, source.length, {})?.entries.map(entry => entry.name);
      for (const name of ["heading", "submit", "at", "snap", "schema"]) assert.ok(names?.includes(name), name);
      for (const name of ["render", "members", "parts", "unknown"]) assert.equal(names?.includes(name), false, name);
    } finally { service.dispose(); }
    // Verify actual package exports and one shared runtime through separately emitted entrypoints.
    writeFileSync(join(temporary, "runtime.mjs"), `
import assert from 'node:assert/strict';
import { hsonLiveMap as root } from 'hson-live';
import { hsonLiveMap } from 'hson-live/livemap';
import { Hson, ANY_DATA } from 'hson-live/hson';
import { hsonTransform } from 'hson-live/transform';
assert.equal(root, hsonLiveMap);
const map = hsonLiveMap.create({components: {parts: {submit: {document: '<hson:part:button/>'}}}});
assert.equal(map.parts.components.submit.snap().document, '<hson:part:button/>');
assert.equal('render' in map.parts.components.submit, false);
const invocation = map.parts.components.submit.write();
assert.equal(invocation, map.parts.components.at(['submit']).write());
map.admit({page: {document: invocation}});
assert.match(JSON.stringify(map.doc.must('page').root()), /button/);
const RecordSchema = Hson.schema\`<hson:schema:data <root <'count' <number> 'label' <string>>>>\`;
const direct = hsonLiveMap.create({components: {parts: {
  record: {document: '<hson:part:p data:d=%incoming "^{d.label}:^{d.count}"/>'}
}}});
const record = {count: 42, label: 'Example'};
const directSource = direct.parts.components.record.write({incoming: record});
assert.equal(directSource, direct.parts.components.record.write({incoming: Hson.data.from(record)}));
const carrier = Hson.data.from(record);
assert.equal(RecordSchema.certify(carrier), carrier);
assert.ok(RecordSchema.certify(record).equals(carrier));
assert.ok(ANY_DATA.certify(-0).equals(Hson.data.parse\`-0\`));
direct.admit({page: {document: directSource}});
assert.ok(direct.doc.must('page').render().includes('<p>Example:42</p>'));
const styled = hsonLiveMap.create({parts:{parts:{
  ordinary:{...Hson.part\`<hson:part:b/>\`,stylesheet:'b{color:blue}'},
  optional:{...Hson.part\`<hson:part:p part:optional data:d=%payload "^{d.title?}"/>\`,stylesheet:'p{color:red}'},
}}});
for (const [name, invocation, css] of [
  ['ordinary', styled.parts.parts.ordinary.write(), 'b{color:blue}'],
  ['present', styled.parts.parts.optional.write({payload:{title:0}}), 'p{color:red}'],
  ['absent', styled.parts.parts.optional.write({payload:{}}), ''],
]) {
  styled.admit({[name]: {document: Hson.document\`<main \${invocation}/>\`}});
  assert.equal(styled.doc.must(name).css.snapshot(), css);
}
assert.match(styled.doc.must('ordinary').render(), /<b[^>]*><\\/b>/);
assert.match(styled.doc.must('present').render(), /<p[^>]*>0<\\/p>/);
assert.match(styled.doc.must('absent').render(), /<main><\\/main>/);

const dataGraph = hsonTransform.fromHson('<x -0 y «1,true»>').toNode();
const exact = hsonTransform.fromNode(dataGraph);
assert.deepEqual(exact.toNode(), dataGraph);
assert.equal(exact.toHson().noBreak().serialize(), '<x -0 y «1,true»>');
const documentGraph = hsonTransform.fromHson('<main at="native" <b/>/>').toNode();
assert.deepEqual(hsonTransform.fromNode(documentGraph).toNode(), documentGraph);
assert.throws(() => hsonTransform.fromNode(documentGraph.$_content[0]), /canonical|complete|admi/i);

const loc = hsonLiveMap.locus.create({components: {parts: {submit: {document: '<hson:part:button/>'}}}});
await assert.rejects(loc.parts.components.submit.set({document: '<hson:part:button "Updated"/>'}), /Immutable Part/);
assert.equal(loc.parts.components.submit.snap().document, '<hson:part:button/>');
loc.dispose();
`);
    execFileSync(process.execPath, [join(temporary, "runtime.mjs")], { stdio: "inherit" });
  } finally { rmSync(temporary, { recursive: true, force: true }); }
  await parts_member_cases();
  await parts_member_echo_cases();
  await parts_write_cases();
  const worker = repository_typescript_worker(new URL("./fixtures/parts-members.worker.mts", import.meta.url));
  try {
    assert.deepEqual(await new Promise((resolve, reject) => {
      worker.once("message", resolve); worker.once("error", reject);
      worker.once("exit", code => reject(Error(`Worker exited ${code}`)));
    }), { passed: true, isMainThread: false, hasDocument: false });
  } finally { await worker.terminate(); }
  console.log("Parts members: strict emitted package declarations (both optional modes), completions, entrypoints, Node and Worker passed.");
});
