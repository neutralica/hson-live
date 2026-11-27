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

export const HSON_LIVE_TEST_METADATA = Object.freeze({
  id: "parts-members", title: "Direct governed Parts member selection", category: "LiveMap", runtime: "node",
  tags: Object.freeze(["public-api", "libraries", "typescript", "declarations", "worker", "authority"]),
});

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
  heading: { kind: "document", document: "<h1 hson:part/>" }, submit: { kind: "document", document: "<button hson:part/>" }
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
assert.equal(root, hsonLiveMap);
const map = hsonLiveMap.fromLibraries({components: {parts: {submit: {kind: 'document', document: '<button hson:part/>'}}}});
assert.equal(map.parts.components.submit.snap().document, '<button hson:part/>');
assert.equal('render' in map.parts.components.submit, false);
const invocation = map.parts.components.submit.write();
assert.equal(invocation, map.parts.components.at(['submit']).write());
map.addLibraries({page: {document: invocation}});
assert.match(JSON.stringify(map.doc.must('page').root()), /button/);
const RecordSchema = Hson.schema\`<hson:schema:data <object <'count' <number> 'label' <string>>>>\`;
const direct = hsonLiveMap.fromLibraries({components: {parts: {
  record: {kind: 'document', document: '<p hson:part data:d="%{incoming}" "^{d.label}:^{d.count}"/>'}
}}});
const record = {count: 42, label: 'Example'};
const directSource = direct.parts.components.record.write({incoming: record});
assert.equal(directSource, direct.parts.components.record.write({incoming: Hson.data.from(record)}));
const carrier = Hson.data.from(record);
assert.equal(RecordSchema.certify(carrier), carrier);
assert.ok(RecordSchema.certify(record).equals(carrier));
assert.ok(ANY_DATA.certify(-0).equals(Hson.data.parse\`-0\`));
direct.addLibraries({page: {document: directSource}});
assert.ok(direct.doc.must('page').render().includes('<p>Example:42</p>'));
const styled = hsonLiveMap.fromLibraries({parts:{parts:{
  ordinary:{kind:'document',document:'<b hson:part/>',stylesheet:'b{color:blue}'},
  optional:{kind:'document',document:'<p hson:part part:optional data:d="%{payload}" "^{d.title}"/>',stylesheet:'p{color:red}'},
}},page:{document:'<main <i/>/>'}});
const page = styled.doc.must('page'), target = {kind:'path',path:[0,0,1,0,0,0]};
const replacement = (at, payload) => ({$_tag:'hson-part',$_attrs:{lib:'parts',at,...(payload===undefined?{}:{'payload:data':payload})},$_content:[]});
const sequence = commit => commit.operations.map(({operation}) => operation.domain==='css' ? 'css/'+operation.kind : operation.domain+'/'+operation.op);
assert.deepEqual(sequence(page.document.content.replace(target,0,replacement('ordinary'))),['graph/replace-content','css/replace']);
page.document.content.replace(target,0,replacement('optional','<title 0>'));
assert.deepEqual(sequence(page.document.content.replace(target,0,replacement('optional','<>'))),['graph/remove-content','css/replace']);
assert.equal(page.css.snapshot(),'');
const loc = hsonLiveMap.locus.create({components: {parts: {submit: {kind: 'document', document: '<button hson:part/>'}}}});
await assert.rejects(loc.parts.components.submit.set({document: '<button hson:part "Updated"/>'}), /Immutable Part/);
assert.equal(loc.parts.components.submit.snap().document, '<button hson:part/>');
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
