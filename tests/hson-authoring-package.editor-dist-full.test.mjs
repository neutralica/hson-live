import assert from "node:assert/strict";
import { realpathSync } from "node:fs";
import { createRequire } from "node:module";
import { resolve, sep } from "node:path";
import { Worker } from "node:worker_threads";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";
import { create_test_event_emitter } from "./test-events.mjs";


const cases = {
  narrowExport: "actual /hson export resolves to the narrow authoring module",
  aggregateBoundary: "authoring does not traverse aggregate or full LiveMap core",
  dependencyBoundary: "authoring has no third-party dependency",
  dependencyNegativeControl: "dependency control rejects third-party inputs",
  mutationMachinery: "tree-shaken authoring retains no mutation history or session machinery",
  d5Tooling: "D5 tooling never enters the ordinary authoring graph",
  d6Tooling: "D6 completion query/provider machinery never enters production Hson",
  schemaValidators: "same-object certify retains real Schema validators in tag-only bundle",
  bundleSize: "authoring retains a narrow bundle",
  certifyGraph: "referencing certify does not unexpectedly import another subsystem",
  nodeExecution: "production authoring bundle executes without a browser",
  alphabet: "browser-targeted authoring executes alphabet semantics",
  any: "browser-targeted authoring executes canonical any semantics",
  data: "browser-targeted authoring executes exact HsonData semantics",
  document: "browser-targeted authoring executes exact HsonDocument semantics",
  action: "browser-targeted bundle executes the configured-action payload path",
  workerAlphabet: "actual Worker executes the same alphabet semantics",
  workerAction: "actual Worker executes the configured-action payload path",
};
const testEvents = create_test_event_emitter("core.hson-authoring-package", Object.values(cases), import.meta.url);
const root = realpathSync(fileURLToPath(new URL("..", import.meta.url)));
const editor = resolve(root, "editors/vscode-hson");
const editorRequire = createRequire(resolve(editor, "package.json"));

function requireLocal(resolver, specifier, directory) {
  const path = realpathSync(resolver.resolve(specifier));
  if (!path.startsWith(directory + sep)) {
    throw Object.assign(new Error(`Package acceptance requires a local ${specifier}; resolved to ${path}. Install dependencies in this checkout.`),
      { code: "ERR_VALIDATION_SETUP" });
  }
  return path;
}

// Keep the editor's established bundler inside this checkout.
const { build } = editorRequire(requireLocal(editorRequire, "esbuild", resolve(editor, "node_modules/esbuild")));
const sources = {
  tag: 'import { Hson } from "hson-live/hson"; export const value = Hson.canonical`<foo/>`;',
  validation: 'import { Hson } from "hson-live/hson"; export const value = Hson.schema`<hson:schema:data <string>>`.certify(Hson.data.parse`"hello"`);',
  alphabet: 'import { Hson } from "hson-live/hson"; const schema = Hson.schema`<hson:schema:data <object <\'key\' <string len="3" alphabet="abc">>>>`; const valid = Hson.data.parse`<key "cba">`; let rejects = false; try { schema.certify(Hson.data.parse`<key "abd">`); } catch { rejects = true; } export const parity = { accepts: schema.certify(valid) === valid, rejects };',
  any: 'import { Hson } from "hson-live/hson"; const schema = Hson.schema`<hson:schema:data <object <\'args\' <any> \'payload\' <any>>>>`; const valid = Hson.data.parse`<args [null, true, -0] payload <z 1 a <nested []>>>`; let rejectsDocument = false; try { schema.certify(Hson.data.parse`<main/>`); } catch { rejectsDocument = true; } export const parity = { accepts: schema.certify(valid) === valid, rejectsDocument, preservesNegativeZero: valid.toHson().includes("-0"), preservesOrder: valid.toHson().indexOf("z 1") < valid.toHson().indexOf("a <nested") };',
  data: 'import { Hson } from "hson-live/hson"; const value = Hson.data.parse`<\'10\' -0 \'2\' <__proto__ true>>`; const entries=value.entries(); export const parity = { order: entries.map(([name]) => name), negativeZero: Object.is(entries[0][1].materialize(), -0), safeProto: Object.hasOwn(entries[1][1].materialize(), "__proto__"), roundTrip: Hson.data.from(value) === value };',
  document: 'import { ANY_DOCUMENT, Hson } from "hson-live/hson"; const rejects=(run)=>{try{run();return false}catch{return true}}; const text=ANY_DOCUMENT.certify(Hson.document`""`); const value=ANY_DOCUMENT.certify(Hson.document`<main/><aside/>`); export const parity={emptyRejected:rejects(()=>Hson.document.fromHson("")),nodeRejected:rejects(()=>Hson.document.fromNode({$_tag:"_hson_root",$_content:[]})),absence:Hson.document`<main ${undefined}/>`===Hson.document`<main/>`,wholeRejected:rejects(()=>Hson.document`${undefined}`),emptySlotRejected:rejects(()=>Hson.document`<main ${""}/>`),quotedText:Hson.document`<main "${""}"/>`===Hson.document`<main ""/>`,textItems:Hson.document.toNode(text).$_content.length,root:Hson.document.toNode(value).$_tag,items:Hson.document.toNode(value).$_content.length,roundTrip:Hson.document.fromHson(value)===value,primitive:typeof value==="string"};',
  action: 'import { Hson, hson } from "hson-live"; const transport={operations:{async submit(){return {kind:"not-submitted"}}},attachment:{observe(){return()=>{}}}}; let executions=0; const projection={libraries:["state"],systemFeatures:[]}; const locus=hson.liveMap.locus.create({state:{json:{value:"ready"},schema:Hson.schema`<hson:schema:data <object <\'value\' <string>>>>`,access:"shared"}},{defaultProjection:projection,authorizeProjection:()=>({...projection,writableDocuments:[]})}); const app=hson.liveHost.create({name:"authoring-package",actions:{echo:{target:"host", authority:"locus",handler(_c,p){executions++;return p}}}}); app.bind(locus); const session=await locus.session.create({libraries:["state"]}); const projectionReady=typeof session.now().sessionBinding==="string"&&typeof session.credential==="string"; const echo=hson.liveMap.echo.create({transport}); echo.connect(); const value=Hson.data.fromSource(Hson.canonical`<\'10\' -0 \'2\' <__proto__ true> tail <b 2 a 1>>`); const outcome=await app.actions.invokeOn(locus,"echo",value); let reservedRejected=false; try{echo.action("echo",{_hson_root:true})}catch{reservedRejected=true} const entries=value.entries(); export const parity={projectionReady,ack:outcome.state==="succeeded",equal:outcome.state==="succeeded"&&outcome.result===value,order:entries.map(([name])=>name),negativeZero:Object.is(entries[0][1].materialize(),-0),safeProto:Object.hasOwn(entries[1][1].materialize(),"__proto__"),reservedRejected,executions}; echo.dispose(); await app.dispose(); locus.dispose();',
  aggregate: 'import { hson } from "hson-live"; console.log(hson.liveMap);',
  transform: 'import { hsonTransform } from "hson-live/transform"; console.log(hsonTransform);',
  livemap: 'import { hsonLiveMap } from "hson-live/livemap"; console.log(hsonLiveMap);',
};
const results = {};
for (const [name, contents] of Object.entries(sources)) {
  const options = { absWorkingDir: root, stdin: { contents, resolveDir: root, sourcefile: `${name}.js` }, bundle: true, write: false, format: "esm", platform: "browser", target: "es2022", treeShaking: true, legalComments: "none", metafile: true };
  const raw = await build(options);
  const min = await build({ ...options, minify: true });
  const inputs = Object.values(min.metafile.outputs).flatMap(output => Object.entries(output.inputs)).filter(([, input]) => input.bytesInOutput > 0).map(([path]) => path);
  results[name] = { graph: min.metafile.inputs, raw: raw.outputFiles[0].contents.length, min: min.outputFiles[0].contents.length, gzip: gzipSync(min.outputFiles[0].contents, { level: 9 }).length, inputs, parsed: Object.keys(min.metafile.inputs), code: min.outputFiles[0].text };
}
let checks = 0;
function check(name, run) {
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
  }
  console.log(`ok ${++checks} - ${name}`);
}
const narrow = results.tag;
check(cases.narrowExport, () => assert.ok(narrow.inputs.some(path => path.endsWith("dist/hson-authoring.js"))));
check(cases.aggregateBoundary, () => assert.ok(narrow.parsed.every(path => !/(?:dist\/hson\.js|livemap\.(?:core|document\.composition)\.js|\/part-definition\.js|\/livetree\/|\/livehost\/|\/locus\/|\/reflect\/|\/inspect\/)/.test(path))));
function assertAuthoringDependencies(graph) {
  for (const path of Object.keys(graph)) assert.doesNotMatch(path, /(?:node_modules|transform\.browser|\/safety\/)/);
}
check(cases.dependencyBoundary, () => assertAuthoringDependencies(narrow.graph));
check(cases.dependencyNegativeControl, () => {
  assert.throws(() => assertAuthoringDependencies({ ...narrow.graph, "node_modules/postcss/lib/parse.js": { imports: [] } }));
});
check(cases.mutationMachinery, () => assert.ok(narrow.inputs.every(path => !/livemap\.(?:mutation|replay|history|session|store|install)/.test(path))));
// The Hson Schema compiler uses source provenance for exact authored diagnostics.
// No retired capture, provider, lifecycle, or protocol module may join it.
check(cases.d5Tooling, () => assert.ok(narrow.parsed.every(path =>
  !/trusted-schema-diagnostics|embedded-hson|source-provenance/.test(path)
  || path.endsWith("internal/embedded-hson/embedded-hson-source.js")
  || path.endsWith("hson-source-provenance/hson-source-provenance.js")
  || path.endsWith("hson-source-provenance/parse-hson-with-provenance.js"))));
check(cases.d6Tooling, () => assert.ok(narrow.parsed.every(path => !/schema-completion|completion-source|editor-introspection|hson-schema\/part-source|vscode-hson/.test(path))));
check(cases.schemaValidators, () => {
  assert.ok(narrow.inputs.some(path => path.endsWith("internal/canonical-schema/verify.js")));
  assert.ok(narrow.inputs.some(path => path.endsWith("internal/schema-hson-validation/validate-canonical-hson.js")));
});
check(cases.bundleSize, () => {
  assert.ok(narrow.gzip < 135_000);
  assert.ok(narrow.gzip < results.aggregate.gzip / 4);
});
check(cases.certifyGraph, () => assert.deepEqual(results.validation.inputs.filter(path => path.startsWith("dist/")), narrow.inputs.filter(path => path.startsWith("dist/"))));
const execution = await import('data:text/javascript;base64,' + Buffer.from(narrow.code).toString('base64'));
check(cases.nodeExecution, () => assert.equal(execution.value, "<foo/>"));
const alphabetUrl = 'data:text/javascript;base64,' + Buffer.from(results.alphabet.code).toString('base64');
const alphabetExecution = await import(alphabetUrl);
check(cases.alphabet, () => assert.deepEqual(alphabetExecution.parity, { accepts: true, rejects: true }));
const anyExecution = await import('data:text/javascript;base64,' + Buffer.from(results.any.code).toString('base64'));
check(cases.any, () => assert.deepEqual(anyExecution.parity, { accepts: true, rejectsDocument: true, preservesNegativeZero: true, preservesOrder: true }));
const dataExecution = await import('data:text/javascript;base64,' + Buffer.from(results.data.code).toString('base64'));
check(cases.data, () => assert.deepEqual(dataExecution.parity, { order: ["10", "2"], negativeZero: true, safeProto: true, roundTrip: true }));
const documentExecution = await import('data:text/javascript;base64,' + Buffer.from(results.document.code).toString('base64'));
check(cases.document, () => assert.deepEqual(documentExecution.parity, { emptyRejected: true, nodeRejected: true, absence: true, wholeRejected: true, emptySlotRejected: true, quotedText: true, textItems: 1, root: "_hson_root", items: 2, roundTrip: true, primitive: true }));
const actionUrl = 'data:text/javascript;base64,' + Buffer.from(results.action.code).toString('base64');
const actionExecution = await import(actionUrl);
const actionParity = { projectionReady: true, ack: true, equal: true, order: ["10", "2", "tail"], negativeZero: true, safeProto: true, reservedRejected: true, executions: 1 };
check(cases.action, () => assert.deepEqual(actionExecution.parity, actionParity));
const workerParity = await new Promise((resolve, reject) => {
  const source = `const { parentPort } = require("node:worker_threads"); import(${JSON.stringify(alphabetUrl)}).then(({ parity }) => parentPort.postMessage(parity), (error) => { throw error; });`;
  const worker = new Worker(source, { eval: true });
  worker.once("message", resolve);
  worker.once("error", reject);
  worker.once("exit", (code) => { if (code !== 0) reject(new Error(`alphabet Worker exited with code ${code}`)); });
});
check(cases.workerAlphabet, () => assert.deepEqual(workerParity, { accepts: true, rejects: true }));
const workerActionParity = await new Promise((resolve, reject) => {
  const source = `const { parentPort } = require("node:worker_threads"); import(${JSON.stringify(actionUrl)}).then(({ parity }) => parentPort.postMessage(parity), (error) => { throw error; });`;
  const worker = new Worker(source, { eval: true });
  worker.once("message", resolve);
  worker.once("error", reject);
  worker.once("exit", (code) => { if (code !== 0) reject(new Error(`action Worker exited with code ${code}`)); });
});
check(cases.workerAction, () => assert.deepEqual(workerActionParity, actionParity));
for (const [name, { raw, min, gzip, inputs }] of Object.entries(results)) console.log(`# ${name}: ${JSON.stringify({ raw, min, gzip, retainedModules: inputs.length })}`);
console.log(`# ${checks} Hson authoring package checks passed`);
testEvents.terminal("pass");
