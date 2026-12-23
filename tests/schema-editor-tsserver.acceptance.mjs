import assert from "node:assert/strict";
import { once } from "node:events";
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { createRequire } from "node:module";
import ts from "typescript";
import { Hson } from "../dist/hson-authoring.js";
import { compile_hson_schema_declaration } from "../dist/internal/hson-schema/authored/compile-source.js";
import { discover_hson_tagged_templates } from "../dist/internal/embedded-hson/discover-hson-tagged-templates.js";
import { admit_hson_tagged_source } from "../dist/internal/embedded-hson/hson-tagged-source-admission.js";
import { create_test_event_emitter } from "./test-events.mjs";

const events = create_test_event_emitter("tooling.schema-editor-tsserver", undefined, import.meta.url);
let checks = 0;
async function check(name, body) {
  events.case_begin(name, name);
  try { await body(); checks++; events.case_end(name, "pass"); }
  catch (error) { events.diagnostic(name, "assertion", String(error)); events.case_end(name, "fail"); events.terminal("fail"); throw error; }
}
assert.equal(ts.version, "5.9.3");
const require = createRequire(import.meta.url);
const hostPath = process.env.HSON_TEST_HOST_TYPESCRIPT;
const hostTypeScript = hostPath === undefined ? ts : require(hostPath);
const serverPath = hostPath === undefined ? require.resolve("typescript/lib/tsserver.js") : join(dirname(require.resolve(hostPath)), "tsserver.js");
const root = resolve(import.meta.dirname, "..");
mkdirSync(join(root, "tmp"), { recursive: true });
const directory = mkdtempSync(join(root, "tmp/schema-editor-tsserver-"));
const extension = join(root, "editors/vscode-hson");
const manifest = JSON.parse(readFileSync(join(extension, "package.json"), "utf8"));
const plugin = manifest.contributes.typescriptServerPlugins[0].name;
const schema = 'import { Hson, type JsonFromSchema } from "hson-live";\nconst before: number = "before";\nexport const Thing = Hson.schema`<hson:schema:data <root <\'name\' <string>>>>`;\nconst between: number = "between";\nexport const Slide = Hson.schema`<hson:schema:document any>`;\nexport const Twin = Hson.schema`<hson:schema:document any>`;\nexport const Page = Hson.schema`<hson:schema:document any>`;\nconst after: number = "after";\ndeclare const local: JsonFromSchema<typeof Thing>;\nlocal.na';
const consumer = 'import { hsonLiveMap, type JsonFromSchema, type HsonData, type HsonDocument } from "hson-live";\nimport { Thing, Slide, Twin, Page } from "./schema.js";\nimport { imported } from "./second.js";\ndeclare const value: JsonFromSchema<typeof Thing>;\nconst wrong: number = value.name;\ndeclare const doc: HsonDocument<typeof Slide>;\nconst wrongIdentity: HsonDocument<typeof Twin> = doc;\nconst sameIdentity: HsonDocument<typeof Slide> = imported;\ntype WrongMode = HsonData<typeof Slide>;\nconst map = hsonLiveMap.create({ home: { document: `<main "hello"/>` } });\nmap.doc.must("home").schema.use(Page);\nconst exactPage: typeof Page = map.doc.must("home").schema.get();\nconst pageText: string | undefined = map.doc.must("home").at([0]).snap();\n';
const file = name => join(directory, name);
writeFileSync(file("package.json"), '{"type":"module"}');
writeFileSync(file("part-producer.ts"), [
  'import { Hson } from "hson-live";',
  'const cls = "card";',
  "export const card = Hson.part`<hson:part:button class=\"${cls}\" str:t=%{title} event:pick={<hson:event on:click str:argument_title=^{t} {local:PICK(<'title' ^{argument_title}>)}>}/>`;",
].join("\n"));
writeFileSync(file("schema.ts"), schema);
writeFileSync(file("consumer.ts"), consumer);
writeFileSync(file("second.ts"), 'import { type HsonDocument } from "hson-live"; import { Slide } from "./schema.js"; export declare const imported: HsonDocument<typeof Slide>;\n');
writeFileSync(file("tsconfig.json"), JSON.stringify({ compilerOptions: { strict: true, exactOptionalPropertyTypes: true, noUncheckedIndexedAccess: true, target: "ESNext", module: "NodeNext", moduleResolution: "NodeNext", types: [], paths: { "hson-live": [join(root, "dist/index.d.ts")], "hson-live/hson": [join(root, "dist/hson-authoring.d.ts")], "hson-live/livemap": [join(root, "dist/api/livemap/index.d.ts")] } }, include: ["*.ts", "*.tsx", "*.mts", "*.cts"] }));
const completionSource = 'import { Hson, type HsonFromSchema } from "hson-live"; import { Thing as S } from "./schema.js"; type Alias<T> = HsonFromSchema<T>; const x: Alias<typeof S> = Hson.data`<na`;';
for (const ext of ["ts", "tsx", "mts", "cts"]) writeFileSync(file(`completion-${ext}.${ext}`), completionSource);
const contextual = JSON.parse(readFileSync(join(root, "tests/fixtures/contextual-completion.json"), "utf8"));
const contextualProducer = 'import { Hson } from "hson-live"; export const S = Hson.schema`' + contextual.schema + '`;';
writeFileSync(file("contextual-schema.ts"), contextualProducer);
const contextualRequests = [];
for (const ext of ["ts", "tsx", "mts", "cts", "local.ts"]) {
  const name = ext === "local.ts" ? "contextual-local.ts" : `contextual-${ext}.${ext}`;
  const prefix = 'import { Hson, type HsonFromSchema } from "hson-live";\n'
    + (ext === "local.ts" ? 'const S = Hson.schema`' + contextual.schema + '`;' : 'import { S } from "./contextual-schema.js";')
    + '\ntype Alias<T> = HsonFromSchema<T>;\nconst value: Alias<typeof S> = Hson.data`';
  for (const { name: title, body, expected } of contextual.cases) {
    const source = prefix + body.replace("|", "") + '`;\n';
    contextualRequests.push({ file: name, source, offset: prefix.length + body.indexOf("|"), title, expected });
  }
  writeFileSync(file(name), 'export {};\n');
}
const proofSource = 'import { Hson, type HsonData } from "hson-live";\nconst S = Hson.schema`<hson:schema:data <root <\'name\' <string>>>>`;\nconst bad: HsonData<typeof S> = Hson.data`<name 3>`;';
writeFileSync(file("proof.ts"), proofSource);
const partProducer = 'import { Hson } from "hson-live";\nexport const parts = { heading: { document: Hson.document`<hson:part:h1 title="%{Title-Case}" "%{content}"/>` }, nav: { document: Hson.document`<hson:part:nav "%{current}"/>` } } as const;';
writeFileSync(file("parts.ts"), partProducer);
const originals = new Map(readdirSync(directory).map(name => [name, readFileSync(file(name))]));
const child = spawn(process.execPath, [serverPath, "--globalPlugins", plugin, "--pluginProbeLocations", extension, "--disableAutomaticTypingAcquisition", "--logVerbosity", "verbose", "--logFile", file("server.log")], { stdio: ["pipe", "pipe", "pipe"] });
const stopped = once(child, "close");
// A request timeout reports missing replies. The listener also handles a launch failure while no request is pending.
void stopped.catch(() => {});
let sequence = 0, buffered = Buffer.alloc(0), stderr = "";
const pending = new Map();
child.stderr.on("data", data => { stderr += data; });
child.stdout.on("data", data => {
  buffered = Buffer.concat([buffered, data]);
  for (;;) {
    const boundary = buffered.indexOf("\r\n\r\n"); if (boundary < 0) return;
    const length = Number(buffered.subarray(0, boundary).toString().match(/Content-Length: (\d+)/)?.[1]);
    if (buffered.length < boundary + 4 + length) return;
    const value = JSON.parse(buffered.subarray(boundary + 4, boundary + 4 + length));
    buffered = buffered.subarray(boundary + 4 + length);
    if (value.type === "response") { const callback = pending.get(value.request_seq); pending.delete(value.request_seq); callback?.(value); }
  }
});
function request(command, args) {
  return new Promise((resolveRequest, reject) => {
    const seq = ++sequence;
    const timeout = setTimeout(() => reject(new Error(`tsserver timed out: ${command}\n${stderr}`)), 30_000);
    pending.set(seq, response => { clearTimeout(timeout); response.success ? resolveRequest(response.body) : reject(new Error(response.message)); });
    child.stdin.write(`${JSON.stringify({ seq, type: "request", command, arguments: args })}\n`);
  });
}
function location(text, offset) {
  const source = ts.createSourceFile("source.ts", text, ts.ScriptTarget.Latest);
  const position = source.getLineAndCharacterOfPosition(offset);
  return { line: position.line + 1, offset: position.character + 1 };
}
let live = schema;
async function edit(text) {
  await request("updateOpen", { changedFiles: [{ fileName: file("schema.ts"), textChanges: [{ start: { line: 1, offset: 1 }, end: location(live, live.length), newText: text }] }] });
  live = text;
}
let liveConsumer = consumer;
async function editConsumer(text) {
  await request("updateOpen", { changedFiles: [{ fileName: file("consumer.ts"), textChanges: [{ start: { line: 1, offset: 1 }, end: location(liveConsumer, liveConsumer.length), newText: text }] }] });
  liveConsumer = text;
}
const diagnostics = name => request("semanticDiagnosticsSync", { file: file(name) });
function assertConsumerDiagnostics(errors, source = consumer, { numericName = false, admitted = false } = {}) {
  const expected = [
    ...numericName ? [] : [{ anchor: "wrong:", length: 5, code: 2322, message: /string.*number/s }],
    { anchor: "wrongIdentity:", length: 13, code: 2322, message: /HsonDocument.*__TwinRootDocumentProof/s },
    { anchor: "typeof Slide>;\nconst map", length: 12, code: 2344, message: /"document".*"data"/s },
    ...admitted ? [] : [
      { anchor: "exactPage:", length: 9, code: 2322, message: /HsonSchema<unknown, "document".*unknown.*not assignable/s },
    ],
  ];
  const identity = error => ({ start: error.start, end: error.end, code: error.code, category: error.category });
  assert.deepEqual(errors.map(identity), expected.map(({ anchor, length, code }) => {
    const offset = source.indexOf(anchor);
    assert.ok(offset >= 0, anchor);
    return { start: location(source, offset), end: location(source, offset + length), code, category: "error" };
  }), JSON.stringify(errors));
  expected.forEach(({ message }, index) => assert.match(errors[index].text, message));
}
try {
  await check("contributed plugin activates in stock tsserver and supplies precise cross-module types", async () => {
    await request("open", { file: file("consumer.ts") }); await request("open", { file: file("schema.ts") });
    assert.match(readFileSync(file("server.log"), "utf8"), /Plugin validation succeeded/);
    const project = await request("projectInfo", { file: file("consumer.ts"), needFileNameList: true });
    assert.equal(project.configFileName, file("tsconfig.json"));
    assert.ok(project.fileNames.includes(file("schema.ts")));
    const errors = await diagnostics("consumer.ts"); assertConsumerDiagnostics(errors);
    assert.deepEqual(errors[0].start, location(consumer, consumer.indexOf("wrong:")));
    assert.equal(errors[0].code, 2322); assert.match(errors[0].text, /string.*number/);
    assert.equal((await diagnostics("second.ts")).length, 0);
    const hover = await request("quickinfo", { file: file("schema.ts"), ...location(schema, schema.indexOf("Slide =")) });
    assert.match(hover.displayString, /"document"/); assert.match(hover.displayString, /unique symbol/);
    assert.deepEqual(hover.start, location(schema, schema.indexOf("Slide =")));
  });
  await check("proof-only assignment errors are precise and clear after correction", async () => {
    await request("open", { file: file("proof.ts") });
    const errors = await diagnostics("proof.ts");
    assert.deepEqual(errors.map(error => error.code), [95002], JSON.stringify(errors));
    assert.deepEqual(errors[0].start, location(proofSource, proofSource.lastIndexOf("3")));
    const repaired = proofSource.replace("<name 3>", '<name "Ada">');
    await request("updateOpen", { changedFiles: [{ fileName: file("proof.ts"), textChanges: [{ start: { line: 1, offset: 1 }, end: location(proofSource, proofSource.length), newText: repaired }] }] });
    assert.deepEqual(await diagnostics("proof.ts"), []);
    await request("close", { file: file("proof.ts") });
  });
  await check("protocol diagnostics, definitions, references, rename and completions use authored ranges", async () => {
    const errors = await diagnostics("schema.ts"); assert.equal(errors.length, 4, JSON.stringify(errors));
    for (const name of ["before", "between", "after"]) assert.ok(errors.some(error => JSON.stringify(error.start) === JSON.stringify(location(schema, schema.indexOf(`const ${name}:`) + 6))));
    const definitions = await request("definition", { file: file("consumer.ts"), ...location(consumer, consumer.indexOf("typeof Slide") + 7) });
    assert.equal(definitions[0].file, file("schema.ts")); assert.deepEqual(definitions[0].start, location(schema, schema.indexOf("Slide =")));
    const refs = await request("references", { file: file("schema.ts"), ...location(schema, schema.indexOf("Slide =")) });
    assert.ok(refs.refs.some(reference => reference.file === file("consumer.ts") && reference.lineText.includes("HsonDocument")));
    assert.ok(refs.refs.every(reference => !reference.file.includes("/.hson/")));
    const rename = await request("rename", { file: file("schema.ts"), ...location(schema, schema.indexOf("Slide =")), findInComments: false, findInStrings: false });
    assert.equal(rename.info.canRename, true); assert.ok(rename.locs.every(group => !group.file.includes("/.hson/")));
    const completions = await request("completionInfo", { file: file("schema.ts"), ...location(schema, schema.length), includeExternalModuleExports: false });
    assert.ok(completions.entries.some(entry => entry.name === "name"));
    assert.deepEqual(completions.optionalReplacementSpan.start, location(schema, schema.length - 2));
  });
  await check("bundled production Hson completion resolves authored aliases and imports in all TS extensions", async () => {
    const offset = completionSource.indexOf('<na`') + 3;
    for (const ext of ["ts", "tsx", "mts", "cts"]) {
      const path = file(`completion-${ext}.${ext}`);
      await request("open", { file: path });
      const result = await request("completionInfo", { file: path, ...location(completionSource, offset), includeExternalModuleExports: false });
      assert.deepEqual(result.entries.map(entry => entry.name), ["name"], ext);
      assert.deepEqual(result.entries[0].replacementSpan, { start: location(completionSource, offset - 2), end: location(completionSource, offset) });
      const details = await request("completionEntryDetails", { file: path, ...location(completionSource, offset), entryNames: ["name"] });
      assert.match(details[0].displayParts.map(part => part.text).join(""), /required data member/);
    }
    await edit(schema.replace("'name' <string>", "'name' <broken>"));
    const invalid = await request("completionInfo", { file: file("completion-ts.ts"), ...location(completionSource, offset) }).catch(() => undefined);
    assert.ok(!invalid?.entries.some(entry => entry.name === "name"));
    await edit(schema);
    const repaired = await request("completionInfo", { file: file("completion-ts.ts"), ...location(completionSource, offset) });
    assert.deepEqual(repaired.entries.map(entry => entry.name), ["name"]);
  });
  await check("bundled Query completion and maintained Part diagnostics reach stock tsserver", async () => {
    const imports = 'import { Hson, hsonLiveMap } from "hson-live";\n';
    for (const [body, label, prefix] of [
      ["<hso", "hson:query", "hso"], ["<hson:query data:rows=?{input} <pi", "pick", "pi"],
    ]) {
      const source = imports + 'const active = Hson.query`' + body + '`;';
      await editConsumer(source);
      const end = source.lastIndexOf(prefix) + prefix.length;
      const completions = await request("completionInfo", { file: file("consumer.ts"), ...location(source, end) });
      const entry = completions.entries.find(entry => entry.name === label);
      assert.deepEqual(entry?.replacementSpan, { start: location(source, end - prefix.length), end: location(source, end) });
    }
    const valid = imports + [
      'const active = Hson.query`<hson:query ?{input}>`;',
      'const slide = Hson.document`<hson:part:p obj:slide=%{slide} "^{slide.id}"/>`;',
      'const page = Hson.document`<hson-part lib:at=parts/slide :slide:obj=?{presentation/active}/>`;',
      'hsonLiveMap.create({ input: { json: { id: "one" } }, presentation: { queries: { active } }, parts: { parts: { slide: { document: slide } } }, page: { document: page } });',
    ].join("\n");
    await editConsumer(valid.replace(":slide:obj=?{presentation/active}", ':slide:obj="invalid"'));
    const malformed = (await diagnostics("consumer.ts")).filter(issue => issue.code === 95002);
    assert.equal(malformed.length, 1);
    assert.match(malformed[0].text, /Invalid serialized obj for "slide"/);
    await editConsumer(valid);
    assert.deepEqual((await diagnostics("consumer.ts")).filter(issue => issue.code === 95002), []);
    await editConsumer(consumer);
  });
  await check("named hosted Events admit the same tagged and untagged capture", async () => {
    const event = '<hson:event on:pointer:move window :x:num=^{pointer.clientX} throttle=16>';
    const source = [
      'import { Hson, hsonLiveMap } from "hson-live";',
      'const move = EVENT;',
      'const loc = hsonLiveMap.locus.create({ page: { access: "shared",',
      '  document: Hson.document`<output "?{page/move «x» OR 0}"/>`, events: { move } } });',
    ].join("\n");
    const errors = async text => {
      await editConsumer(text);
      return (await diagnostics("consumer.ts")).filter(issue => issue.code === 95002);
    };
    assert.deepEqual(await errors(source.replace("EVENT", JSON.stringify(event))), []);
    assert.deepEqual(await errors(source.replace("EVENT", 'Hson.event`' + event + '`')), []);
    const bad = source.replace("EVENT", JSON.stringify(event.replace("clientX", "clientXx")));
    const [lookup] = await errors(bad);
    assert.match(lookup.text, /Unsupported pointer Event lookup/);
    assert.deepEqual(lookup.start, location(bad, bad.indexOf("^{pointer")));
    const part = source.replace(/const loc = [\s\S]+/, 'hsonLiveMap.create({ ui: { parts: { card: { document: "<hson:part:button event:move/>", events: { move } } } } });');
    const standalone = source.replace(/const loc = [\s\S]+/, 'declare const tree: import("hson-live").LiveTree; tree.listen.event(move);');
    for (const receiving of [part, standalone]) {
      assert.deepEqual(await errors(receiving.replace("EVENT", JSON.stringify(event))), []);
      assert.deepEqual(await errors(receiving.replace("EVENT", 'Hson.event`' + event + '`')), []);
    }
    await editConsumer(consumer);
  });
  await check("public Part tags restore mixed Library evidence in a hosted receiving Document", async () => {
    const valid = [
      'import { Hson, hsonLiveMap } from "hson-live";',
      'import { card as imported } from "./part-producer.js";',
      'const alias = imported;',
      'const parts = { card: alias, fresh: Hson.part`<hson:part:p "ok"/>`, old: { document: Hson.document`<hson:part:p "ok"/>` } };',
      'const loc = hsonLiveMap.locus.create({ ui: { parts }, page: { access: "shared", document: Hson.document`<hson-part lib:at=ui/card :title:str="ok"/>` } });',
    ].join("\n");
    const errors = async text => {
      await editConsumer(text);
      return (await diagnostics("consumer.ts")).filter(issue => issue.code === 95002);
    };
    assert.deepEqual(await errors(valid), []);
    const result = await request("completionInfo", { file: file("consumer.ts"), ...location(valid, valid.lastIndexOf("/card") + 3) });
    assert.ok(result.entries.some(entry => entry.name === "card"));
    const args = await request("completionInfo", { file: file("consumer.ts"), ...location(valid, valid.lastIndexOf(":title") + 4) });
    assert.ok(args.entries.some(entry => entry.name === ":title:str"));
    const defs = await request("definition", { file: file("consumer.ts"), ...location(valid, valid.lastIndexOf("/card") + 2) });
    assert.ok(defs.some(def => def.file === file("consumer.ts") && def.start.line === 4));
    const wrong = await errors(valid.replace(":title:str", ":typo:str"));
    assert.deepEqual(wrong.map(issue => issue.text).sort(), [
      'Missing Part parameter "title" for "ui/card".',
      'Unknown Part parameter ":typo:str" for "ui/card".',
    ]);
    const uncertain = valid.replace('const alias = imported;', 'declare const flag: boolean; const alias = flag ? imported : Hson.part`<hson:part:b/>`;');
    assert.deepEqual(await errors(uncertain), []);
    const duplicate = valid.replace('old: { document: Hson.document`<hson:part:p "ok"/>` }', "old: { document: \"<hson:part:p event:go event:go/>\", events: { go: \"<hson:event on:click {local:GO()}>\" } }");
    const repeat = (await errors(duplicate)).find(issue => /duplicate Hson attribute "event:go"/.test(issue.text));
    assert.equal(repeat?.relatedInformation?.length, 1);
    await editConsumer(consumer);
  });
  await check("packaged contextual completion covers collections, tuples, unions and literals in all TS extensions", async () => {
    for (const name of new Set(contextualRequests.map(item => item.file))) {
      await request("open", { file: file(name) });
      let previous = readFileSync(file(name), "utf8");
      for (const { source, offset, title, expected } of contextualRequests.filter(item => item.file === name)) {
        await request("updateOpen", { changedFiles: [{ fileName: file(name), textChanges: [{ start: { line: 1, offset: 1 }, end: location(previous, previous.length), newText: source }] }] });
        previous = source;
        const result = await request("completionInfo", { file: file(name), ...location(source, offset) }).catch(error => {
          if (!/No content available/.test(error.message)) throw error;
        });
        assert.deepEqual(result?.entries.map(entry => entry.name) ?? [], expected, `${name}: ${title}`);
        for (const entry of result?.entries ?? []) assert.ok(entry.replacementSpan, title);
      }
      await request("close", { file: file(name) });
    }
  });
  await check("packaged literal insertion preserves escaped identity, quotes and neighboring TypeScript", async () => {
    const values = ['tick`name', '${Math.random()}', 'quote"\\u0060\\Ω\n', 'e\u0301', '\u00e9', ''];
    const escaped = value => JSON.stringify(value).replace(/`/g, "\\u0060").replace(/\$\{/g, "\\u0024{");
    const schema = '<hson:schema:data <root <\'value\' <oneof [' + values.map(value => escaped(value)).join(', ') + ']>>>>';
    const prefix = '\uFEFFimport { Hson, type HsonData } from "hson-live";\r\nconst S = Hson.schema`' + schema + '`;\r\nconst x: HsonData<typeof S> = Hson.data`<value ';
    const suffix = '`;\r\nconst untouched = "keep"; // keep\r\nconst adjacent = Hson.data`<value "keep">`;';
    for (const [body, from, to] of [['|>', 0, 0], ['"|old">', 1, 4], ['"|', 1, 1]]) {
      const source = prefix + body.replace("|", "") + suffix;
      await editConsumer(source);
      const offset = prefix.length + body.indexOf("|");
      const result = await request("completionInfo", { file: file("consumer.ts"), ...location(source, offset) });
      assert.deepEqual(result.entries.map(entry => entry.name), values.map(value => JSON.stringify(value)));
      for (const [i, entry] of result.entries.entries()) {
        assert.deepEqual(entry.replacementSpan, { start: location(source, prefix.length + from), end: location(source, prefix.length + to) });
        assert.equal(entry.insertText, body.startsWith('"') ? escaped(values[i]).slice(1, -1) : escaped(values[i]));
        const repaired = source.slice(0, prefix.length + from) + entry.insertText + source.slice(prefix.length + to);
        assert.ok(repaired.endsWith(suffix));
        await editConsumer(repaired);
        assert.deepEqual(await request("syntacticDiagnosticsSync", { file: file("consumer.ts") }), []);
        const discovery = discover_hson_tagged_templates(file("consumer.ts"), repaired);
        assert.equal(discovery.interpolated.length, 0);
        assert.equal(discovery.sources.length, 3);
        if (body !== '"|') {
          const site = discovery.sources.find(site => site.authoringKind === "data");
          assert.ok(site);
          assert.deepEqual((Hson.data.fromSource(admit_hson_tagged_source(site))).materialize(), { value: values[i] });
        }
      }
    }
    await editConsumer(consumer);
  });
  await check("packaged contextual requests refresh imported Schema edits and preserve interpolation completion", async () => {
    const prefix = 'import { Hson, type HsonData } from "hson-live"; import { S } from "./contextual-schema.js"; declare const dynamic: string; const x: HsonData<typeof S> = Hson.data`';
    const marked = prefix + '<blocks [<kind "code" language |>]>`;';
    const source = marked.replace("|", "");
    await editConsumer(source);
    const complete = async () => (await request("completionInfo", { file: file("consumer.ts"), ...location(source, marked.indexOf("|")) }).catch(error => {
      if (!/No content available/.test(error.message)) throw error;
    }))?.entries.map(entry => entry.name) ?? [];
    assert.deepEqual(await complete(), ['"ts"', '"tsx"']);
    await request("open", { file: file("contextual-schema.ts") });
    let previous = contextualProducer;
    for (const [next, expected] of [
      [contextualProducer.replace('"tsx"', '"js"'), ['"ts"', '"js"']],
      [contextualProducer.replace('"code"', '"program"'), []],
      [contextualProducer.replace("hson:schema:data", "hson:schema:broken"), []],
      [contextualProducer, ['"ts"', '"tsx"']],
    ]) {
      await request("updateOpen", { changedFiles: [{ fileName: file("contextual-schema.ts"), textChanges: [{ start: { line: 1, offset: 1 }, end: location(previous, previous.length), newText: next }] }] });
      previous = next;
      for (let i = 0; i < 3; i++) assert.deepEqual(await complete(), expected);
    }
    const interpolated = prefix + '<blocks [<kind ${dynamic} >]>`;';
    await editConsumer(interpolated);
    const result = await request("completionInfo", { file: file("consumer.ts"), ...location(interpolated, interpolated.indexOf("dynamic}") + 3) });
    assert.ok(result.entries.some(entry => entry.name === "dynamic"));
    assert.ok(!result.entries.some(entry => ["title", "language", "items", "kind"].includes(entry.name)));
    for (const [body, expected] of [['<tones [${dynamic}, |]>', ['"Warm"', '"cool"']], ['<blocks [<kind "${dynamic}" |>]>', []]]) {
      const marked = prefix + body + '`;';
      const source = marked.replace("|", "");
      await editConsumer(source);
      const result = await request("completionInfo", { file: file("consumer.ts"), ...location(source, marked.indexOf("|")) }).catch(error => {
        if (!/No content available/.test(error.message)) throw error;
      });
      assert.deepEqual(result?.entries.map(entry => entry.name) ?? [], expected);
    }
    await editConsumer(consumer);
  });
  await check("bundled reference completion uses proven prefix and forward definitions", async () => {
    for (const [body, expected] of [
      ['<hson:schema:data <def:Before <number> def:First ^{|} def:Title <string> root ^{First}>>', ["Before", "First", "Title"]],
    ]) {
      for (const name of ["", "Missing"]) {
        const marked = 'import { Hson } from "hson-live"; const S = Hson.schema`' + body + '`;\nconst after = "untouched";';
        const offset = marked.indexOf('|'), source = marked.replace('|', name);
        await editConsumer(source);
        const result = await request("completionInfo", { file: file("consumer.ts"), ...location(source, offset + name.length) });
        assert.deepEqual(result.entries.map(entry => entry.name), name === "" ? ["Before"] : expected);
        for (const entry of result.entries) assert.deepEqual(entry.replacementSpan, { start: location(source, offset), end: location(source, offset + name.length) });
        // Schema declaration diagnostics belong to the existing authoring
        // provider; tsserver separately owns candidate/TypeScript diagnostics.
        const invalid = compile_hson_schema_declaration(body.replace('|', name));
        assert.ok(!invalid.ok && invalid.issues.some(issue => /ref|definition/i.test(issue.message)), "The original invalid reference retains its Schema diagnostic");
      }
    }
    await editConsumer(consumer);
  });
  await check("bundled inserted names survive TypeScript syntax and Hson Schema decoding exactly", async () => {
    const names = [
      ["tick_name", "'tick_name'"],
      ["Count-2", "'Count-2'"],
      ["_local", "'_local'"],
    ];
    const body = '<hson:schema:data <' + names.map(([name]) => 'def:' + name + ' <string>').join(' ') + ' root ^{}>>';
    const source = 'import { Hson } from "hson-live"; const S = Hson.schema`' + body + '`;\nconst after = "untouched"; // keep\nconst adjacent = Hson.data`<value "keep">`;';
    const offset = source.lastIndexOf('^{') + 2;
    await editConsumer(source);
    const result = await request("completionInfo", { file: file("consumer.ts"), ...location(source, offset) });
    assert.deepEqual(result.entries.map(entry => entry.name), names.map(([name]) => name));
    for (const entry of result.entries) {
      assert.equal(typeof entry.insertText, "string");
      assert.deepEqual(entry.replacementSpan, { start: location(source, offset), end: location(source, offset) });
      const repaired = source.slice(0, offset) + entry.insertText + source.slice(offset);
      assert.ok(repaired.endsWith(source.slice(offset)), "Host statements and the adjacent template survive unchanged");
      await editConsumer(repaired);
      assert.deepEqual(await request("syntacticDiagnosticsSync", { file: file("consumer.ts") }), []);
      const discovered = discover_hson_tagged_templates(file("consumer.ts"), repaired);
      assert.equal(discovered.interpolated.length, 0);
      assert.equal(discovered.sources.length, 2);
      const schema = discovered.sources.find(site => site.authoringKind === "schema");
      assert.ok(schema);
      const parsed = compile_hson_schema_declaration(admit_hson_tagged_source(schema));
      assert.ok(parsed.ok, entry.name);
      const reference = parsed.value.symbols.references[0];
      assert.equal(reference.name, entry.name);
      assert.equal(reference.targetId, parsed.value.symbols.definitions.find(definition => definition.name === entry.name).id);
      assert.equal((await diagnostics("consumer.ts")).length, 0);
    }
    await editConsumer(consumer);
  });
  await check("unsaved edits refresh evidence, invalid text withdraws proof, and repair restores it", async () => {
    await edit(schema.replace("'name' <string>", "'name' <number>"));
    const valid = await diagnostics("consumer.ts"); assertConsumerDiagnostics(valid, consumer, { numericName: true });
    assert.equal((await diagnostics("second.ts")).length, 0);
    await edit(schema.replace("'name' <string>", "'name' <broken>"));
    const invalid = await diagnostics("consumer.ts"); assert.ok(invalid.some(error => error.code === 2344 && error.text.includes("HsonSchemaMode")), JSON.stringify(invalid));
    await edit(schema.slice(0, schema.indexOf("'name' <string>")) + "'name' <");
    assert.ok((await diagnostics("consumer.ts")).some(error => error.code === 2344 && error.text.includes("HsonSchemaMode")));
    await edit(schema); assertConsumerDiagnostics(await diagnostics("consumer.ts"));
    const shifted = schema.replace("const before", "// inserted before\nconst before").replace("const between", "// inserted between\nconst between");
    await edit(shifted);
    const definitions = await request("definition", { file: file("consumer.ts"), ...location(consumer, consumer.indexOf("typeof Slide") + 7) });
    assert.deepEqual(definitions[0].start, location(shifted, shifted.indexOf("Slide =")));
  });
  await check("unsaved duplicate Schema names withdraw all proof and repair without restart", async () => {
    const duplicate = `${schema}\nexport const Thing = Hson.schema\`<hson:schema:data <root <'other' <number>>>>\`;\n`;
    await edit(duplicate);
    assert.ok((await diagnostics("schema.ts")).some(error => error.code === 2451));
    assert.ok((await diagnostics("consumer.ts")).some(error => error.code === 2344 && error.text.includes("HsonSchemaMode")));
    await edit(schema);
    assertConsumerDiagnostics(await diagnostics("consumer.ts"));
  });
  await check("unsaved Schema use preserves broad reads while admission supplies precise reads", async () => {
    const withoutAttachment = consumer.replace('map.doc.must("home").schema.use(Page);\n', "");
    await editConsumer(withoutAttachment);
    assertConsumerDiagnostics(await diagnostics("consumer.ts"), withoutAttachment);
    await editConsumer(consumer);
    assertConsumerDiagnostics(await diagnostics("consumer.ts"));
    const bracketSelection = consumer.replaceAll('doc.must("home")', 'doc["home"]');
    await editConsumer(bracketSelection);
    assertConsumerDiagnostics(await diagnostics("consumer.ts"), bracketSelection);
    const admitted = consumer.replace('document: `<main "hello"/>`', 'document: `<main "hello"/>`, schema: Page');
    await editConsumer(admitted);
    assertConsumerDiagnostics(await diagnostics("consumer.ts"), admitted, { admitted: true });
    const admittedWithoutUse = admitted.replace('map.doc.must("home").schema.use(Page);\n', "");
    await editConsumer(admittedWithoutUse);
    assertConsumerDiagnostics(await diagnostics("consumer.ts"), admittedWithoutUse, { admitted: true });
    await editConsumer(consumer);
  });
  await check("bundled tsserver completes final Library families, members and required reads", async () => {
    const prefix = `import { Hson, hsonLiveMap } from "hson-live";
import { Thing, Page } from "./schema.js";
const loc = hsonLiveMap.locus.create({
  deck: { json: { name: "Ada" }, schema: Thing },
  page: { document: Hson.document\`<main "hello"/>\`, schema: Page },
  components: { parts: { submit: { document: Hson.document\`<hson:part:button/>\` } } },
});
`;
    for (const [expression, present, absent] of [
      ["loc.", ["doc", "data", "parts", "admit"], ["lib", "addLibraries"]],
      ["loc.data.", ["deck", "must"], ["page", "components"]],
      ["loc.doc.", ["page"], ["deck"]],
      ["loc.parts.components.", ["submit", "snap", "hson"], ["render"]],
      ['loc.data.must("deck", Thing).snap().', ["name"], []],
      ["loc.doc.page.at([0]).must.", ["snap", "hson"], ["render", "data"]],
      ["loc.parts.components.schema.", ["get"], ["use"]],
    ]) {
      const text = prefix + expression;
      await editConsumer(text);
      const completion = await request("completionInfo", { file: file("consumer.ts"), ...location(text, text.length) });
      const names = completion.entries.map(entry => entry.name);
      for (const name of present) assert.ok(names.includes(name), `${expression}: missing ${name}`);
      for (const name of absent) assert.ok(!names.includes(name), `${expression}: obsolete/unsupported ${name}`);
    }
    const invalid = prefix + 'loc.admit({ incoming: { json: { name: 42 }, schema: Thing } });';
    await editConsumer(invalid);
    assert.equal((await diagnostics("consumer.ts")).filter(error => error.code === 95002).length, 1);
    await editConsumer(invalid.replace('name: 42', 'name: "new"'));
    assert.equal((await diagnostics("consumer.ts")).length, 0);
    await editConsumer(consumer);
  });
  await check("bundled Library diagnostics distinguish whole HSON source from nested literal strings", async () => {
    const text = 'import { Hson, hsonLiveMap } from "hson-live";\nconst source = Hson.data`<a 1>`;\nconst widened: string = source;\nhsonLiveMap.create({ badTag: { json: Hson.data`<a 1>` }, badVariable: { json: source }, badWidened: { json: widened } });\nhsonLiveMap.create({ literal: { json: "<a 1>" }, nested: { json: { source } }, array: { json: [source] }, parsed: { hson: source }, exact: { json: Hson.data.parse(source) } });\n';
    await editConsumer(text);
    const errors = await diagnostics("consumer.ts");
    const representation = errors.filter(error => error.code === 95002 && error.text.includes("HSON source supplied to json"));
    assert.equal(representation.length, 3, JSON.stringify(errors));
    assert.ok(errors.every(error => error.start.line === 4), JSON.stringify(errors));
    await editConsumer(text.replace('badTag: { json:', 'badTag: { hson:').replace('badVariable: { json:', 'badVariable: { hson:').replace('badWidened: { json:', 'badWidened: { hson:'));
    assert.deepEqual(await diagnostics("consumer.ts"), []);
    await editConsumer(consumer);
  });
  await check("bundled diagnostics withdraw stale native Data.from evidence and retain unchanged failures", async () => {
    const text = [
      'import { Hson } from "hson-live";',
      'const S = Hson.schema`<hson:schema:data <root <\'n\' <number>>>>`;',
      'const A = Hson.schema`<hson:schema:data <def:Numbers <array <number>> root ^{Numbers}>>`;',
      'const value: { n: string | number } = { n: "before" }; value.n = 1;',
      'S.certify(Hson.data.from(value));',
      'const array: (string | number)[] = ["before"]; array[0] = 1;',
      'A.certify(Hson.data.from(array));',
    ].join('\n');
    await editConsumer(text);
    assert.deepEqual(await diagnostics("consumer.ts"), []);
    await editConsumer(text + '\nconst unchanged = { n: "invalid" }; S.certify(Hson.data.from(unchanged));\nconst unchangedArray = ["invalid"]; A.certify(Hson.data.from(unchangedArray));\n');
    const errors = await diagnostics("consumer.ts");
    assert.equal(errors.length, 2, JSON.stringify(errors));
    assert.ok(errors.every(error => error.code === 95002 && error.text.includes("type mismatch")), JSON.stringify(errors));
    assert.deepEqual(errors.map(error => error.start.line), [8, 9]);
    await editConsumer(consumer);
  });
  await check("bundled diagnostics underline authored static candidates and clear on unsaved repair", async () => {
    const text = [
      'import { Hson, hsonLiveMap } from "hson-live";',
      "const S = Hson.schema`<hson:schema:data <root <'count' <number>>>>`;",
      "S.certify(Hson.data.parse`<>`);",
      'hsonLiveMap.create({ data: { json: { count: "wrong" }, schema: S } });',
    ].join("\n");
    await editConsumer(text);
    const errors = (await diagnostics("consumer.ts")).filter(error => error.code === 95002);
    assert.equal(errors.length, 2, JSON.stringify(errors));
    assert.ok(errors.some(error => /missing required/.test(error.text)), JSON.stringify(errors));
    assert.ok(errors.some(error => /expected number; received string/.test(error.text)), JSON.stringify(errors));
    assert.ok(errors.every(error => error.start.line === 3 || error.start.line === 4));
    assert.ok(errors.every(error => !error.text.includes(".hson/")));
    await editConsumer(text.replace("<>", "<count 1>").replace('count: "wrong"', "count: 1"));
    assert.equal((await diagnostics("consumer.ts")).length, 0);
    await editConsumer(consumer);
  });
  await check("bundled governed Data diagnostics follow source and dependency-only edits", async () => {
    const valid = 'import { Hson, hsonLiveMap } from "hson-live";\nimport { Thing } from "./schema.js";\n'
      + 'hsonLiveMap.create({ state: { hson: Hson.data`<name "hello">`, schema: Thing } });';
    const changed = valid.replace('name "hello"', 'name 7');
    const observe = async (source, spelling) => {
      const errors = await diagnostics("consumer.ts");
      if (spelling === undefined) { assert.deepEqual(errors, []); return; }
      assert.deepEqual(errors.map(error => error.code), [95002], JSON.stringify(errors));
      const start = source.lastIndexOf(spelling);
      assert.deepEqual(errors[0].start, location(source, start));
      assert.deepEqual(errors[0].end, location(source, start + spelling.length));
      assert.match(errors[0].text, /type mismatch at name/);
    };
    await editConsumer(valid);
    await observe(valid);
    await editConsumer(changed);
    await observe(changed, "7");
    await edit(schema.replace("'name' <string>", "'name' <number>"));
    await observe(changed);
    await edit(schema);
    await observe(changed, "7");
    await editConsumer(valid);
    await observe(valid);
    await editConsumer(consumer);
  });
  await check("bundled proof filtering follows malformed initializers through CRLF unsaved edits", async () => {
    const text = '\uFEFFimport { Hson, type HsonData, type JsonFromSchema } from "hson-live";\r\nconst S = Hson.schema`<hson:schema:data <root <\'name\' <string>>>>`;\r\nconst malformed: HsonData<typeof S> = Hson.data`\r\n <name "Ada"`;\r\nconst unrelated: number = "wrong";\r\nconst field: JsonFromSchema<typeof S> = { name: 37 };\r\ndeclare const dynamic: HsonData;\r\nconst unproven: HsonData<typeof S> = dynamic;\r\n';
    await editConsumer(text);
    const errors = await diagnostics("consumer.ts");
    assert.equal(errors.length, 3, JSON.stringify(errors));
    for (const name of ["unrelated:", "name: 37", "unproven:"]) assert.ok(errors.some(error => error.code === 2322
      && JSON.stringify(error.start) === JSON.stringify(location(text, text.indexOf(name)))), JSON.stringify(errors));
    const invalid = text.replace('<name "Ada"', '<name 37>');
    await editConsumer(invalid);
    const invalidErrors = await diagnostics("consumer.ts");
    const candidate = invalidErrors.find(error => error.code === 95002);
    assert.ok(candidate, JSON.stringify(invalidErrors));
    assert.deepEqual(candidate.start, location(invalid, invalid.indexOf("37>")));
    assert.deepEqual(candidate.end, location(invalid, invalid.indexOf("37>") + 2));
    assert.equal(invalidErrors.filter(error => error.code === 2322).length, 3);
    await editConsumer(text.replace('<name "Ada"', '<name "Ada">'));
    assert.equal((await diagnostics("consumer.ts")).length, 3);
    await editConsumer(consumer);
  });
  await check("bundled literal and uniqueness diagnostics preserve collision locations", async () => {
    const text = 'import { Hson } from "hson-live";\r\nconst Refined = Hson.schema`<hson:schema:data <root <\'lang\' "en">>>`;\r\nRefined.certify(Hson.data.parse`<\r\n lang "fr">`);\r\nconst Unique = Hson.schema`<hson:schema:data <root <\'items\' <array unique={<\n  by "kind"\n  cases «\n    «\n      "a",\n      «\n        "K"\n      »\n    »,\n    «\n      "b",\n      «\n        "K"\n      »\n    »\n  »\n>} <\'kind\' <string>>>>>>`;\r\nUnique.certify(Hson.data.parse`<items [\r\n<kind "a">,\r\n<kind "b">]>`);\r\n';
    await editConsumer(text);
    const errors = await diagnostics("consumer.ts");
    assert.equal(errors.length, 2, JSON.stringify(errors));
    const attr = errors.find(error => error.text.includes("satisfy Refined"));
    assert.match(attr.text, /at lang; expected "en"; received "fr"/);
    assert.deepEqual(attr.start, location(text, text.indexOf('"fr"')));
    const collision = errors.find(error => error.text.includes("satisfy Unique"));
    assert.deepEqual(collision.start, location(text, text.lastIndexOf('"b"')));
    const earlier = collision.relatedInformation?.[0];
    assert.equal(earlier.span.file, file("consumer.ts"));
    assert.deepEqual(earlier.span.start, location(text, text.lastIndexOf('"a"')));
    assert.deepEqual(earlier.span.end, location(text, text.lastIndexOf('"a"') + 3));
    assert.match(earlier.message, /items.0.kind.*"K"/);
    await editConsumer(consumer);
  });
  await check("bundled proof errors stay independent of expectation and nested-template failures", async () => {
    const text = '\uFEFFimport { Hson, type HsonData } from "hson-live";\r\nconst S = Hson.schema`<hson:schema:data <root <\'name\' <string>>>>`;\r\ndeclare const dynamic: string;\r\nconst unused: HsonData<typeof S> = Hson.data`<name ${(() => {\r\n// @hson-expect-error HSON_NUMBER_LEADING_PLUS\r\nreturn "Ada";\r\n})()}>`;\r\nconst nested: HsonData<typeof S> = Hson.data`<name ${Hson.data.parse`+1`}>`;\r\nconst own: HsonData<typeof S> = Hson.data`+1 ${missing}`;\r\nconst escaped: HsonData<typeof S> = Hson.data`// \\8\r\n<name "Ada">`;\r\nconst outer: HsonData<typeof S> = Hson.data`<name ${dynamic}>`;\r\nconst unrelated: number = "wrong";\r\n';
    const assertErrors = async (source, ownProof) => {
      const errors = await diagnostics("consumer.ts");
      const assignments = errors.filter(error => error.code === 2322);
      assert.equal(assignments.length, ownProof ? 5 : 4, JSON.stringify(errors));
      for (const name of ["unused:", "nested:", ...(ownProof ? ["own:"] : []), "outer:", "unrelated:"]) {
        assert.ok(assignments.some(error => JSON.stringify(error.start) === JSON.stringify(location(source, source.indexOf(name)))), `${name}: ${JSON.stringify(errors)}`);
      }
      assert.ok(errors.some(error => error.code === 2304 && JSON.stringify(error.start) === JSON.stringify(location(source, source.indexOf("missing")))), JSON.stringify(errors));
    };
    await editConsumer(text);
    await assertErrors(text, false);
    const repaired = text.replace('Hson.data.parse`+1`', 'Hson.data.parse`<name "Ada">`').replace('+1 ${missing}', '<name ${missing}>').replace('\\8', '\\\\8');
    await editConsumer(repaired);
    await assertErrors(repaired, true);
    await editConsumer(consumer);
  });
  await check("optional-chain candidate and producer tags retain grammar diagnostics until repaired", async () => {
    const schema = '<hson:schema:data <root <\'name\' <string>>>>';
    const text = '\uFEFF' + ['import { Hson, type HsonData } from "hson-live";', `const S = Hson.schema\`${schema}\`;`,
      'const access: HsonData<typeof S> = Hson?.data`<name "Ada">`;',
      'const tagged: HsonData<typeof S> = Hson.data?.`<name "Ada">`;',
      `const AccessSchema = Hson?.schema\`${schema}\`;`, 'const fromAccess: HsonData<typeof AccessSchema> = Hson.data`<name "Ada">`;',
      `const TaggedSchema = Hson.schema?.\`${schema}\`;`, 'const fromTagged: HsonData<typeof TaggedSchema> = Hson.data`<name "Ada">`;',
      'const valid: HsonData<typeof S> = Hson.data`<name "Ada">`;', 'const unrelated: number = "wrong";',
    ].join('\r\n');
    await editConsumer(text);
    const errors = await diagnostics("consumer.ts");
    assert.equal(errors.filter(error => error.code === 1358).length, 4, JSON.stringify(errors));
    for (const name of ["access:", "tagged:", "unrelated:"]) {
      assert.ok(errors.some(error => error.code === 2322 && JSON.stringify(error.start) === JSON.stringify(location(text, text.indexOf(name)))), `${name}: ${JSON.stringify(errors)}`);
    }
    for (const name of ["AccessSchema", "TaggedSchema"]) assert.ok(errors.some(error => error.code === 2344
      && JSON.stringify(error.start) === JSON.stringify(location(text, text.indexOf(`typeof ${name}`)))), JSON.stringify(errors));
    const repaired = text.replaceAll("Hson?.", "Hson.").replaceAll("?.`", "`");
    await editConsumer(repaired);
    const repairedErrors = await diagnostics("consumer.ts");
    assert.equal(repairedErrors.length, 1, JSON.stringify(repairedErrors));
    assert.equal(repairedErrors[0].code, 2322);
    assert.deepEqual(repairedErrors[0].start, location(repaired, repaired.indexOf("unrelated:")));
    await editConsumer(consumer);
  });
  await check("upstream Schema producer rejection withdraws admission precision and recovers unsaved", async () => {
    const body = '<hson:schema:data <root <\'name\' <string>>>>';
    const valid = `import { Hson, hsonLiveMap } from "hson-live";\r\nconst Bad = Hson.schema\`${body}\`;\r\nconst map = hsonLiveMap.create({ state: { json: { name: "Ada" }, schema: Bad } });\r\nmap.data.must("state").schema.use(Bad);\r\nconst name: string = map.data.must("state").at(["name"]).snap();\r\nconst wrong: number = map.data.must("state").at(["name"]).snap();\r\n`;
    const assertValid = async () => {
      const errors = await diagnostics("consumer.ts");
      assert.equal(errors.length, 1, JSON.stringify(errors));
      assert.equal(errors[0].code, 2322); assert.deepEqual(errors[0].start, location(valid, valid.indexOf("wrong:")));
      assert.match(errors[0].text, /string.*number/);
    };
    await editConsumer(valid); await assertValid();
    for (const initializer of [`Hson.schema\`// \\8\r\n${body}\``, `Hson?.schema\`${body}\``, `Hson.schema?.\`${body}\``, `(Hson?.schema\`${body}\`)`]) {
      const source = valid.replace(`Hson.schema\`${body}\``, initializer);
      await editConsumer(source);
      const errors = await diagnostics("consumer.ts");
      assert.ok(errors.some(error => error.code === 2322 && JSON.stringify(error.start) === JSON.stringify(location(source, source.indexOf("const name:") + 6))), JSON.stringify(errors));
      if (initializer.includes("?.")) assert.ok(errors.some(error => error.code === 1358), JSON.stringify(errors));
      await editConsumer(valid); await assertValid();
    }
    await editConsumer(consumer);
  });
  await check("bundled Part completion applies exact edits in all four contexts and refreshes imported inventories", async () => {
    const prefix = '\uFEFFimport { Hson, hson } from "hson-live";\r\nimport { parts } from "./parts.js";\r\ndeclare const dynamic: any;\r\nconst loc = hson.liveMap.locus.create({ components: { parts } });\r\nconst page = Hson.document`';
    const suffix = '`;\r\nconst untouched = "keep";';
    const fixtures = [
      ['<hson-part lib=|/>', 'components', '<hson-part lib=components/>'],
      ['<hson-part lib=|"co"/>', 'components', '<hson-part lib=components/>'],
      ['<hson-part lib=components lib:at=|/>', 'heading', '<hson-part lib=components lib:at=heading/>'],
      ['<hson-part lib=components lib:at=|"he"/>', 'heading', '<hson-part lib=components lib:at=heading/>'],
      ['<hson-part lib=co|', 'components', '<hson-part lib=components'],
      [String.raw`<hson-part lib=components lib:at=|"\u0068eading"/>`, 'heading', '<hson-part lib=components lib:at=heading/>'],
      ['<hson-part lib=components lib:at=heading Ti|:tle-old:str="x" :content:str="kept"/>', ':Title-Case:str', '<hson-part lib=components lib:at=heading :Title-Case:str="x" :content:str="kept"/>'],
      ['<main ${Hson.document`<hson-part lib=components lib:at=he|/>`}/>', 'heading', '<main ${Hson.document`<hson-part lib=components lib:at=heading/>`}/>'],
    ];
    const offsetAt = (source, position) => ts.createSourceFile("source.ts", source, ts.ScriptTarget.Latest).getPositionOfLineAndCharacter(position.line - 1, position.offset - 1);
    for (const [body, label, expected] of fixtures) {
      const source = prefix + body.replace("|", "") + suffix;
      const offset = prefix.length + body.indexOf("|"); await editConsumer(source);
      const result = await request("completionInfo", { file: file("consumer.ts"), ...location(source, offset) }).catch(cause => {
        throw new Error(`Completion failed for ${body}`, { cause });
      });
      const entry = result.entries.find(entry => entry.name === label); assert.ok(entry, JSON.stringify(result));
      const from = offsetAt(source, entry.replacementSpan.start), to = offsetAt(source, entry.replacementSpan.end);
      assert.equal(source.slice(0, from) + entry.insertText + source.slice(to), prefix + expected + suffix);
      const details = await request("completionEntryDetails", { file: file("consumer.ts"), ...location(source, offset), entryNames: [label] });
      assert.match(details[0].displayParts.map(part => part.text).join(""), /possible source context/);
    }
    for (const [body, label, expected] of [
      ['<h1 "%{Title-Case}" "%{Ti|}"/>', 'Title-Case', '<h1 "%{Title-Case}" "%{Title-Case}"/>'],
      ['<h1 title="%{content}" id=%{co|}/>', 'content', '<h1 title="%{content}" id=%{content}/>'],
      [String.raw`<h1 title="%{content}" id="%{\u0063o|}"/>`, 'content', '<h1 title="%{content}" id="%{content}"/>'],
      ['<script src="/app.js" title="%{content}" id="%{co|}"/>', 'content', '<script src="/app.js" title="%{content}" id="%{content}"/>'],
      ['<style media="%{content}" id=%{co|}/>', 'content', '<style media="%{content}" id=%{content}/>'],
    ]) {
      const before = 'import { Hson, hsonLiveMap } from "hson-live";\r\nconst page = Hson.document`';
      const after = '`;\r\nconst loc = hsonLiveMap.create({ components: { parts: { heading: { document: page } } } });';
      const marked = before + body + after, source = marked.replace('|', ''); await editConsumer(source);
      const spelling = (await request("completionInfo", { file: file("consumer.ts"), ...location(source, marked.indexOf("|")) })).entries.find(entry => entry.name === label);
      assert.ok(spelling, body);
      assert.equal(source.slice(0, offsetAt(source, spelling.replacementSpan.start)) + spelling.insertText + source.slice(offsetAt(source, spelling.replacementSpan.end)), before + expected + after);
    }
    for (const body of ['<hson-part lib="co|', '<hson-part lib=|"co', String.raw`<hson-part lib=|"co\q"/>`, '<script title="%{content}" <span id="%{co|}"/>/>', '<style media="%{content}" <span "%{co|}"/>/>', String.raw`<h1 title="%{content}" id="%{\u00|63o}"/>`]) {
      const after = '`;\r\nconst owned = hson.liveMap.create({ parts: { parts: { item: { document: page } } } });';
      const source = prefix + body.replace('|', '') + after; await editConsumer(source);
      const result = await request('completionInfo', { file: file('consumer.ts'), ...location(source, prefix.length + body.indexOf('|')) }).catch(error => {
        if (!/No content available/.test(error.message)) throw error;
      });
      assert.ok(!result?.entries.some(entry => ['content', 'components'].includes(entry.name)), body);
    }
    const body = '<hson-part lib=components lib:at=|/>';
    const consumerSource = prefix + body.replace("|", "") + suffix;
    await editConsumer(consumerSource); await request("open", { file: file("parts.ts") });
    const names = async () => (await request("completionInfo", { file: file("consumer.ts"), ...location(consumerSource, prefix.length + body.indexOf("|")) })).entries.map(entry => entry.name);
    assert.deepEqual(await names(), ["heading", "nav"]);
    const changed = partProducer.replace('heading:', 'hero:');
    await request("updateOpen", { changedFiles: [{ fileName: file("parts.ts"), textChanges: [{ start: { line: 1, offset: 1 }, end: location(partProducer, partProducer.length), newText: changed }] }] });
    assert.deepEqual(await names(), ["hero", "nav"]);
    await request("close", { file: file("parts.ts") });
    await editConsumer(consumer);
  });
  await check("bundled static Part diagnostics use authored ranges and withdraw on unsaved repair or uncertainty", async () => {
    const prefix = 'import { Hson, hsonLiveMap as maps } from "hson-live";\r\nconst page = Hson.document`// 🧪\r\n';
    const suffix = '`;\r\nconst loc = maps.create({ page: { document: page }, components: { parts: { heading: { document: Hson.document`<hson:part:h1 "%{content}"/>` } } } });';
    for (const [body, message, anchor] of [
      ['<hson-part lib=absent lib:at=heading/>', /Unknown Parts Library/, 'absent'],
      ['<hson-part lib=components lib:at=absent/>', /Unknown Part member/, 'absent'],
      ['<hson-part lib=components lib:at=heading/>', /Missing Part parameter "content"/, '<hson-part lib=components lib:at=heading'],
      ['<hson-part lib=components lib:at=heading :content:str="ok" :extra:str="x"/>', /Unknown Part parameter ":extra:str"/, ':extra:str'],
    ]) {
      const source = prefix + body + suffix; await editConsumer(source);
      const errors = (await diagnostics("consumer.ts")).filter(error => error.code === 95002);
      assert.equal(errors.length, 1, JSON.stringify(errors)); assert.match(errors[0].text, message);
      const start = source.indexOf(anchor);
      assert.deepEqual(errors[0].start, location(source, start)); assert.deepEqual(errors[0].end, location(source, start + anchor.length));
      const valid = prefix + '<hson-part lib=components lib:at=heading :content:str="ok"/>' + suffix;
      await editConsumer(valid); assert.deepEqual((await diagnostics("consumer.ts")).filter(error => error.code === 95002), []);
    }
    const unknown = prefix + '<hson-part lib=absent lib:at=heading/>' + suffix;
    for (const source of [
      unknown.replace('document: page }', 'document: true ? page : dynamic }').replace('const page =', 'declare const dynamic: any; const page ='),
      unknown.replace('({ page:', '({ ...dynamic, page:').replace('const page =', 'declare const dynamic: any; const page ='),
      unknown.replace('lib=absent lib:at=heading/>', 'lib=absent lib:at=heading'),
      unknown.replace('maps.create', 'maps.locus.resume').replace(' });', ' }, dynamic);').replace('const page =', 'declare const dynamic: any; const page ='),
    ]) {
      await editConsumer(source); assert.deepEqual((await diagnostics("consumer.ts")).filter(error => error.code === 95002), [], source);
    }
    await editConsumer(consumer);
  });
  await check("authored event inputs participate in Part contracts with adjacent source ranges", async () => {
    const valid = [
      'import { Hson, hsonLiveMap } from "hson-live";',
      'const loc = hsonLiveMap.create({',
      '  bits: { parts: {',
      '    typed: { document: Hson.document`<hson:part:button data:args=%{args} event:go/>`,',
      "      events: { go: \"<hson:event on:click data:argument_selection=^{args} {local:deck-go(<'selection' ^{argument_selection}>)}>\" } },",
      '    scalar: { document: Hson.document`<hson:part:button event:go/>`,',
      "      events: { go: \"<hson:event on:click data:argument_selection=%{text} {local:deck-go(<'selection' ^{argument_selection}>)}>\" } },",
      '  } },',
      '  page: { document: Hson.document`<main <hson-part lib=bits lib:at=scalar :text:str="hi"/> <hson-part lib=bits lib:at=typed :args:data={<>}/>/>` },',
      '});',
    ].join("\n");
    const hsonErrors = async source => {
      await editConsumer(source);
      return (await diagnostics("consumer.ts")).filter(error => error.code === 95002);
    };
    assert.deepEqual(await hsonErrors(valid), []);
    const input = valid.indexOf("^{args}") + 2;
    const definitions = await request("definition", { file: file("consumer.ts"), ...location(valid, input) });
    assert.deepEqual(definitions?.[0]?.start, location(valid, valid.indexOf("data:args") + "data:".length));
    const typedEvents = "events: { go: \"<hson:event on:click data:argument_selection=^{args} {local:deck-go(<'selection' ^{argument_selection}>)}>\" }";
    for (const replacement of ['events: opaque', '...opaque']) {
      const uncertain = valid.replace(typedEvents, replacement)
        .replace('const loc', 'declare const opaque: Record<string, string>;\nconst loc');
      assert.deepEqual(await hsonErrors(uncertain), []);
    }
    assert.deepEqual(await hsonErrors(valid.replace("on:click", "capture on:click")), []);
    for (const [source, message, span] of [
      [valid.replace("event:go", "event:unknown"), /Missing Part event declaration "unknown"/, 'event:unknown'],
      [valid.replace(typedEvents, ""), /requires a governed Part's events collection/, "event:go"],
      [valid.replace(typedEvents, "events: {}"), /Missing Part event declaration "go"/, "event:go"],
    ]) {
      const errors = await hsonErrors(source);
      assert.equal(errors.length, 1, JSON.stringify(errors));
      const attachment = errors.find(error => message.test(error.text));
      assert.deepEqual(attachment?.start, location(source, source.indexOf(span)));
      assert.deepEqual(attachment?.end, location(source, source.indexOf(span) + span.length));
    }
    const partial = valid.replace('const loc', 'declare const opaque: string;\nconst loc')
      .replace('event:go', 'event:go event:other')
      .replace(typedEvents, typedEvents.replace("^{args}", "^{unknown}").replace(/ }$/, ", other: opaque }"));
    const partialErrors = await hsonErrors(partial);
    assert.equal(partialErrors.length, 1, JSON.stringify(partialErrors));
    assert.match(partialErrors[0].text, /Unknown local reference "unknown"/);
    assert.deepEqual(partialErrors[0].start, location(partial, partial.indexOf("^{unknown}") + 2));
    assert.deepEqual(partialErrors[0].end, location(partial, partial.indexOf("^{unknown}") + 2 + "unknown".length));
    const reused = valid.replace('const loc', 'const shared = Hson.document`<hson:part:button event:go/>`;\nconst loc')
      .replace('document: Hson.document`<hson:part:button event:go/>`', 'document: shared')
      .replace('    scalar:', "    other: { document: shared, events: { go: \"<hson:event on:click data:argument_selection=%{other} {local:other(<'selection' ^{argument_selection}>)}>\" } },\n    scalar:")
      .replace(' <hson-part lib=bits lib:at=typed', ' <hson-part lib=bits lib:at=other :other:str="hi"/> <hson-part lib=bits lib:at=typed');
    assert.deepEqual(await hsonErrors(reused), []);
    for (const [source, message, span] of [
      [valid.replace(' :text:str="hi"', ''), /Missing Part parameter "text"/, '<hson-part lib=bits lib:at=scalar'],
      [valid.replace(' :text:str="hi"', ' :text:str="hi" :extra:str="x"'), /Unknown Part parameter ":extra:str"/, ':extra:str'],
      [valid.replace("%{text}", "^{missing}"), /Unknown local reference "missing"/, 'missing'],
      [valid.replace("^{args}", "^{args.}"), /one whole Part reference/, "^{args.}"],
      [valid.replace("^{args}", String.raw`\u005e{args.}`), /one whole Part reference/, String.raw`\u005e{args.}`],
      [valid.replace("on:click", "on:click unknownOption"), /Unsupported authored event header item/, 'unknownOption'],
      [valid.replace("{local:deck-go(<'selection' ^{argument_selection}>)}", "host:obsolete"), /Use an explicit \{host:obsolete\(\)\} Event application/, 'host:obsolete'],
    ]) {
      const errors = await hsonErrors(source);
      assert.equal(errors.length, 1, JSON.stringify(errors));
      assert.match(errors[0].text, message);
      const start = source.indexOf(span);
      assert.deepEqual(errors[0].start, location(source, start));
      assert.deepEqual(errors[0].end, location(source, start + span.length));
    }
    const table = "{ go: \"<hson:event on:click data:argument_selection=^{args.item} {local:deck-go(<'selection' ^{argument_selection}>)}>\" }";
    const scoped = [
      'import { Hson, hsonLiveMap } from "hson-live";',
      'const scopedMap = hsonLiveMap.create({ bits: { parts: { scoped: {  events: ' + table + ',',
      '  document: Hson.document`<hson:part:section data:args=%{args} data:items=%{items}',
      '    <button event:go/>',
      '    <div for:row:args=^{items} <div for:args=^{row.items} <button event:go/>/> <button event:go/>/>',
      '  />`,',
      '} } } });',
    ].join("\n");
    const errors = await hsonErrors(scoped);
    assert.equal(errors.length, 1, JSON.stringify(errors));
    assert.match(errors[0].text, /does not match its declared representation/);
    const at = scoped.indexOf("^{args.item}"), alias = scoped.indexOf("for:row:args") + "for:row:".length;
    assert.deepEqual(errors[0].start, location(scoped, at));
    assert.deepEqual(errors[0].end, location(scoped, at + "^{args.item}".length));
    const related = errors[0].relatedInformation?.[0]?.span;
    assert.equal(related?.file, file("consumer.ts"));
    assert.deepEqual(related?.start, location(scoped, alias));
    assert.deepEqual(related?.end, location(scoped, alias + "args".length));
    const attachment = errors[0].relatedInformation?.[1]?.span;
    assert.equal(attachment?.file, file("consumer.ts"));
    assert.deepEqual(attachment?.start, location(scoped, scoped.lastIndexOf("event:go")));
    assert.deepEqual(attachment?.end, location(scoped, scoped.lastIndexOf("event:go") + "event:go".length));
    const ambiguous = await request("definition", { file: file("consumer.ts"), ...location(scoped, at + 2) });
    const declarations = [scoped.indexOf("data:args") + "data:".length, alias, scoped.indexOf("for:args") + "for:".length];
    const spans = targets => (targets ?? []).map(target => [target.file, target.start, target.end]);
    const lexicalSpans = (text, offsets, name) => offsets.map(start =>
      [file("consumer.ts"), location(text, start), location(text, start + name.length)]);
    const byStart = (left, right) => left[1].line - right[1].line || left[1].offset - right[1].offset;
    assert.deepEqual(spans(ambiguous).sort(byStart), lexicalSpans(scoped, declarations, "args"));
    const shorthand = scoped.replace("const scopedMap", "const events = " + table + " as const;\nconst scopedMap").replace("events: " + table, "events");
    assert.deepEqual(await hsonErrors(shorthand), []);
    const unsupported = await request("definition", { file: file("consumer.ts"), ...location(shorthand, shorthand.indexOf("^{args.item}") + 2) });
    assert.deepEqual(unsupported ?? [], []);
    const write = shorthand.replace("data:items=%{items}", 'data:items=%{items} str:heading=%{title} "^{heading}"')
      + '\nscopedMap.parts.bits.scoped.write({ title: 23 });\nscopedMap.parts.bits.scoped.write({ tit });';
    const writes = await hsonErrors(write);
    assert.equal(writes.length, 1, JSON.stringify(writes));
    assert.match(writes[0].text, /Part.write.*"title"/);
    assert.deepEqual(writes[0].start, location(write, write.indexOf("23")));
    assert.deepEqual(writes[0].end, location(write, write.indexOf("23") + 2));
    const keys = await request("completionInfo", { file: file("consumer.ts"), ...location(write, write.lastIndexOf("tit") + 3) });
    assert.ok(keys?.entries.some(entry => entry.name === "title"));
    const repaired = scoped.replace("for:row:args", "for:row:index").replace("for:args", "for:entry");
    assert.deepEqual(await hsonErrors(repaired), []);
    const sharedTarget = await request("definition", { file: file("consumer.ts"), ...location(repaired, at + 2) });
    assert.deepEqual(sharedTarget?.[0]?.start, location(repaired, repaired.indexOf("data:args") + "data:".length));

    const shared = [
      'import { Hson, hsonLiveMap } from "hson-live";',
      'declare const fragment: string;',
      "const go = \"<hson:event on:click data:argument_selection=^{args.item} {local:go(<'selection' ^{argument_selection}>)}>\";",
      'hsonLiveMap.create({ bits: { parts: {',
      '  first: {  events: { go }, document: Hson.document`<hson:part:button data:args=%{args} event:go/>` },',
      '  second: {  events: { go }, document: Hson.document`<hson:part:section <button event:go/> <button event:go/>/>` },',
      '} } });',
    ].join("\n");
    const sameErrors = await hsonErrors(shared);
    const operand = shared.indexOf("^{args.item}");
    assert.equal(sameErrors.length, 2, JSON.stringify(sameErrors));
    assert.equal(sameErrors[0].text, sameErrors[1].text);
    for (const error of sameErrors) {
      assert.deepEqual(error.start, location(shared, operand + 2));
      assert.deepEqual(error.end, location(shared, operand + 2 + "args".length));
    }
    assert.match(sameErrors[0].text, /Unknown local reference "args"/);
    const badAttachments = [...shared.matchAll(/event:go/g)].slice(1).map(match => match.index);
    assert.deepEqual(sameErrors.map(error => error.relatedInformation?.map(info => info.span)), badAttachments.map(index => [{
      file: file("consumer.ts"), start: location(shared, index), end: location(shared, index + "event:go".length),
    }]));
    const targetAtOperand = () => request("definition", { file: file("consumer.ts"), ...location(shared, operand + 2) });
    assert.deepEqual(spans(await targetAtOperand()), lexicalSpans(shared, [shared.indexOf("data:args") + 5], "args"));
    assert.deepEqual(await hsonErrors(shared.replace('<hson:part:section ', '<hson:part:section ${fragment} ')), []);
    assert.deepEqual(spans(await targetAtOperand()), lexicalSpans(shared, [shared.indexOf("data:args") + 5], "args"));
    assert.deepEqual(await hsonErrors(shared.replace('  second:', '  // second:')), []);
    assert.deepEqual((await targetAtOperand())?.[0]?.start, location(shared, shared.indexOf("data:args") + 5));
    await editConsumer(consumer);
  });
  await check("bundled Event definitions retain every exact target from independent supported attachments", async () => {
    const prefix = [
      'import { Hson, hsonLiveMap } from "hson-live";',
      'declare const branch: boolean, opaque: string, fragment: string, collection: Record<string, string>;',
      "const shared = \"<hson:event on:click data:argument_selection=^{row.label} {local:go(<'selection' ^{argument_selection}>)}>\";",
      "const other = \"<hson:event on:click data:argument_selection={null} {local:go(<'selection' ^{argument_selection}>)}>\";",
    ].join("\n");
    const resolved = '<hson:part:section data:row=%{rows} <button event:go/>/>';
    const unresolved = '<hson:part:section <button event:go/>/>';
    const part = (body, events) => '{ document: Hson.document`' + body + '`, events: ' + events + ' }';
    const source = (first = part(resolved, '{ go: shared }'), second) => prefix
      + '\nhsonLiveMap.create({ bits: { parts: { first: ' + first + (second === undefined ? '' : ', second: ' + second) + ' } } });';
    const cases = [
      ["one use", source(), [0]],
      ["two uses of one binding", source(part(resolved.replace('/>/>', '/> <button event:go/>/>'), '{ go: shared }')), [0]],
      ["different bindings", source(undefined, part(resolved, '{ go: shared }')), [0, 1]],
      ["conditional value beside a supported attachment", source(undefined, part(unresolved, '{ go: branch ? shared : other }')), [0]],
      ["conditional value alone", source(part(resolved, '{ go: branch ? shared : other }')), []],
      ["conditional collection beside a supported attachment", source(undefined, part(unresolved, 'branch ? { go: shared } : { go: other }')), [0]],
      ["conditional Part beside a supported attachment", source(undefined, 'branch ? ' + part(unresolved, '{ go: shared }') + ' : ' + part(unresolved, '{ go: other }')), [0]],
      ["inactive value", source(undefined, part(unresolved, '{ go: false ? shared : other }')), [0]],
      ["inactive collection", source(undefined, part(unresolved, 'false ? { go: shared } : { go: other }')), [0]],
      ["inactive Part", source(undefined, 'false ? ' + part(unresolved, '{ go: shared }') + ' : ' + part(unresolved, '{ go: other }')), [0]],
      ["structural interpolation beside a supported attachment", source(undefined, part(unresolved.replace(/(<hson:part:[A-Za-z-]+)/, '$1 ${fragment}'), '{ go: branch ? shared : other }')), [0]],
      ["opaque value beside an exact property", source(part(resolved.replace('event:go', 'event:go event:maybe'), '{ go: shared, maybe: branch ? shared : opaque }')), [0]],
      ["only the second collection is inline", source(part(resolved, 'branch ? { go: shared } : collection'), part(resolved, '{ go: shared }')), [1]],
      ["unattached opaque alternative", source(part(resolved, '{ go: shared, spare: branch ? shared : opaque }')), [0]],
    ];
    for (const [name, text, targets] of cases) {
      await editConsumer(text);
      const offset = text.indexOf("^{row.label}") + 2;
      const matches = await request("definition", { file: file("consumer.ts"), ...location(text, offset) });
      const declarations = [...text.matchAll(/data:row=%\{rows\}/g)];
      assert.deepEqual((matches ?? []).map(target => [target.file, target.start, target.end]), targets.map(index => {
        const start = declarations[index].index + "data:".length;
        return [file("consumer.ts"), location(text, start), location(text, start + "row".length)];
      }), name);
    }
    const distinct = source(part(resolved, '{ go: branch ? shared : copy }'))
      .replace('hsonLiveMap.create', "const copy = \"<hson:event on:click data:argument_selection=^{row.label} {local:go(<'selection' ^{argument_selection}>)}>\";\nhsonLiveMap.create");
    await editConsumer(distinct);
    for (const operand of distinct.matchAll(/\^\{row\.label\}/g)) {
      const targets = await request("definition", { file: file("consumer.ts"), ...location(distinct, operand.index + 2) });
      assert.deepEqual(targets ?? [], [], "A conditional value cannot link either operand, even with identical source text");
    }
    await editConsumer(consumer);
  });
  await check("validated event Data paths use the caller Schema and report every proven attachment", async () => {
    const source = [
      'import { Hson, hsonLiveMap, type HsonDataValue } from "hson-live";',
      'const Shape = Hson.schema`<hson:schema:data <root <\'title\' <string>>>>`;',
      'const input: HsonDataValue<typeof Shape> = Hson.data.parse`<title "present">`;',
      'hsonLiveMap.create({ bits: { parts: { card: { ',
      '  document: Hson.document`<hson:part:main data:args=%{args} <button event:go/> <div <button event:go/>/>/>`,',
      "  events: { go: \"<hson:event on:click data:argument_selection=^{args.missing} {local:go(<'selection' ^{argument_selection}>)}>\" },",
      '} } }, page: { document: Hson.document`<article <hson-part lib:at=bits/card :args:data={${input.toHson()}}/> <hson-part lib:at=bits/card :args:data={${input.toHson()}}/>/>` } });',
    ].join("\n");
    const hsonErrors = async source => {
      await editConsumer(source);
      return (await diagnostics("consumer.ts")).filter(error => error.code === 95002);
    };
    const optional = '<aside part:optional title="%{extra?}"/>';
    const sibling = source.replace('<div <button event:go/>/>', optional);
    const partial = sibling.replace('const Shape', 'declare const opaque: string;\nconst Shape')
      .replace(optional, optional.replace('/>', ' event:spare/>'))
      .replace('events: { go:', 'events: { spare: opaque, go:');
    for (const [text, count] of [
      [source, 2],
      [source.replace(' <div <button event:go/>/>', ''), 1],
      [sibling, 1],
      [partial, 1],
      [source.replace('<div <button event:go/>/>', '<div <button event:go/>/> ' + optional), 2],
      [source.replace('<div ', '<div part:optional title="%{extra?}" '), 1],
      [source.replace('<div <button event:go/>/>', '<button part:optional title="%{extra?}" event:go/>'), 1],
      [sibling.replace('<button event:go/> ' + optional, '<aside part:optional title="%{extra?}" <button event:go/>/>'), 0],
      [sibling.replace('<button event:go/> ' + optional, '<button part:optional title="%{extra?}" event:go/>'), 0],
    ]) {
      const errors = await hsonErrors(text);
      const calls = [...text.matchAll(/bits\/card/g)];
      const flags = [...text.matchAll(/event:go/g)].slice(0, count);
      const operand = text.indexOf("^{args.missing}");
      for (const error of errors) {
        assert.match(error.text, /cannot succeed for this invocation's validated Data Schema/);
        const related = error.relatedInformation.map(info => info.span);
        assert.deepEqual(related[0], { file: file("consumer.ts"), start: location(text, operand), end: location(text, operand + "^{args.missing}".length) });
        assert.deepEqual(related[1].start, location(text, text.indexOf("data:args") + 5));
        assert.equal(related[2].file, file("consumer.ts"));
      }
      assert.deepEqual(errors.map(error => [error.start, error.end, error.relatedInformation[3].span]),
        flags.flatMap(flag => calls.map(call => [location(text, call.index), location(text, call.index + call[0].length), {
          file: file("consumer.ts"), start: location(text, flag.index), end: location(text, flag.index + flag[0].length),
        }])), text);
    }
    assert.equal((await hsonErrors(source.replace('<button event:go/>', '<p "^{args.missing}"/> <button event:go/>'))).length, 6);
    assert.equal((await hsonErrors(sibling.replace('<button event:go/>', '<p "^{args.missing}"/> <button event:go/>'))).length, 4);
    assert.equal((await hsonErrors(sibling.replace(optional, '<aside part:optional title="%{extra?}" <p "^{args.missing}"/>/>'))).length, 2);
    assert.deepEqual(await hsonErrors(source.replace('^{args.missing}', '^{args.missing?}')), []);
    assert.equal((await hsonErrors(source.replace('^{args.missing}', '^{args.title.nested?}'))).length, 4);
    for (const valid of [
      sibling.replace('^{args.missing}', '^{args.title}'),
      sibling.replace('HsonDataValue<typeof Shape>', 'HsonDataValue'),
    ]) assert.deepEqual(await hsonErrors(valid), []);
    for (const shape of [
      sibling.replace("'title' <string>", "'title' <string> 'missing' optional <string>"),
      sibling.replace("<root <'title' <string>>>", "<root <any>>"),
    ]) {
      const absence = await hsonErrors(shape);
      assert.equal(absence.length, 2);
      assert.ok(absence.every(error => /Value is absent.*Event capture/.test(error.text)));
    }
    await editConsumer(consumer);
  });
  await check("omitted optional Event captures project an empty input separately from Part diagnostics", async () => {
    const operand = 'str:argument_selection=%{label}';
    const application = "{local:go(<'selection' ^{argument_selection?}>)}";
    const source = [
      'import { Hson, hsonLiveMap } from "hson-live";',
      'const Args = Hson.schema`<hson:schema:data <root <\'selection\' <string>>>>`;',
      'const map = hsonLiveMap.create({ bits: { parts: { card: { ',
      '  document: Hson.document`<hson:part:p str:local=%{label?} event:go/>`,',
      '  events: { go: "<hson:event on:click ' + operand + ' ' + application + '>" },',
      '} } }, page: { document: Hson.document`<hson-part lib:at=bits/card/>` } });',
      'map.actions.define("go", () => {}, { args: { schema: Args } });',
    ].join("\n");
    const hsonErrors = async text => {
      await editConsumer(text);
      return (await diagnostics("consumer.ts")).filter(error => error.code === 95002);
    };
    const missingSelection = /Action "go" requires argument "selection"/;
    const omitted = await hsonErrors(source);
    assert.equal(omitted.length, 1, JSON.stringify(omitted));
    assert.match(omitted[0].text, missingSelection);
    assert.deepEqual(omitted[0].relatedInformation.map(info => info.message), ["Action argument Schema.", "Event attachment."]);
    for (const valid of [
      source.replace("'selection' <string>", "'selection' optional <string>"),
      source.replace(' ' + operand, '').replace(application, '{local:go()}').replace('str:local=%{label?} ', ''),
      source.replace('at=bits/card', 'at=bits/card :label:str="provided"'),
    ]) {
      assert.deepEqual(await hsonErrors(valid), [], valid);
    }
    const required = source.replace("%{label?}", "%{label}");
    const errors = await hsonErrors(required);
    assert.equal(errors.length, 1, JSON.stringify(errors));
    assert.match(errors[0].text, /Missing Part parameter "label"/);
    const at = required.indexOf("<hson-part lib:at=bits/card");
    assert.deepEqual(errors[0].start, location(required, at));
    assert.deepEqual(errors[0].end, location(required, at + "<hson-part lib:at=bits/card".length));
    assert.deepEqual(await hsonErrors(source), omitted);
    await editConsumer(consumer);
  });
  await check("E1 resolves Part coordinates and receiving inputs in owner scope", async () => {
    const src = [
      'import { Hson, hsonLiveMap } from "hson-live";',
      'import { card as imported } from "./part-producer.js";',
      'const shared = Hson.part`<hson:part:section <hson-part lib:at=child/>/>`;',
      'const map = hsonLiveMap.create({ ui: { parts: { landing: shared, child: imported } },',
      '  page: { document: "<main \\"🧪\\" <hson-part lib:at=ui/child :title:str=\\"ok\\"/>/>" } });',
    ].join("\r\n");
    const producer = originals.get("part-producer.ts").toString();
    const assertTarget = async (name, offset, expectedSource, targetFile, expectedStart, length) => {
      const result = await request("definition", { file: file("consumer.ts"), ...location(name, offset) });
      assert.ok(result?.some(target => target.file === file(targetFile)
        && JSON.stringify(target.start) === JSON.stringify(location(expectedSource, expectedStart))
        && JSON.stringify(target.end) === JSON.stringify(location(expectedSource, expectedStart + length))), JSON.stringify(result));
    };
    await editConsumer(src);
    const at = src.lastIndexOf("at=ui/child") + 3;
    const entry = src.indexOf("child: imported");
    await assertTarget(src, at, src, "consumer.ts", src.indexOf("ui: { parts"), 2);
    await assertTarget(src, at + 3, src, "consumer.ts", entry, 5);
    await assertTarget(src, at + 3, producer, "part-producer.ts", producer.indexOf("hson:part:"), 10);
    const enclosing = src.indexOf("at=child") + 3;
    await assertTarget(src, enclosing, src, "consumer.ts", entry, 5);
    const completion = await request("completionInfo", {file: file("consumer.ts"), ...location(src, enclosing + 1)});
    assert.ok(completion.entries.some(item => item.name === "child" && item.insertText === "child"));
    await assertTarget(src, src.lastIndexOf(":title:str") + 1, producer, "part-producer.ts", producer.indexOf("%{title}") + 2, 5);
    const ambiguous = src + '\r\nconst second = hsonLiveMap.create({ next: { parts: { landing: shared, child: Hson.part`<hson:part:p "second"/>` } } });';
    await editConsumer(ambiguous);
    const targets = await request("definition", {file: file("consumer.ts"), ...location(ambiguous, src.indexOf("at=child") + 3)});
    assert.deepEqual(targets.filter(target => target.file === file("consumer.ts")).map(target => target.start), [location(ambiguous, entry), location(ambiguous, ambiguous.lastIndexOf("child: Hson"))]);
    await editConsumer(consumer);
  });
  await check("E1 Action destinations use current registrations and retain owner ambiguity", async () => {
    const literal = '<hson:event on:click num:row=1 {local:SAVE(^{row})}>';
    const src = [
      'import { Hson, hsonLiveMap } from "hson-live";',
      'import { save as handler } from "./part-producer.js";',
      'const go = ' + JSON.stringify(literal.replace("SAVE", "\\u0053AVE")).replace("\\\\u0053", "\\u0053") + ';',
      'const inPart = Hson.part`<hson:part:button event:go={'+literal+'}/>\u0060;',
      'const map = hsonLiveMap.create({ ui: { parts: { row: {document: "<hson:part:button event:go/>", events:{go}}, inPart } } });',
      'map.actions.define("SAVE", handler);',
      'const prose = ' + JSON.stringify(literal) + ';',
    ].join("\r\n");
    const producer = originals.get("part-producer.ts").toString();
    const dependency = producer + '\nexport function save() {}\n';
    const dep = async (before, after) => request("updateOpen", {changedFiles: [{fileName: file("part-producer.ts"),
      textChanges: [{start: {line: 1, offset: 1}, end: location(before, before.length), newText: after}]}]});
    await request("open", {file: file("part-producer.ts"), fileContent: producer, projectRootPath: directory});
    const action = src.indexOf("\\u0053AVE") + 6, inline = src.indexOf("local:SAVE") + 6;
    const defs = async (text, offset) => await request("definition", {file: file("consumer.ts"), ...location(text, offset)}) ?? [];
    const suggestions = async (text, offset) => {
      try { return (await request("completionInfo", {file: file("consumer.ts"), ...location(text, offset)}))?.entries ?? []; }
      catch (error) { if (/No content available/.test(error.message)) return []; throw error; }
    };
    await editConsumer(src);
    try {
      assert.deepEqual(await defs(src, action), []);
      await dep(producer, dependency);
      for (const offset of [action, inline]) {
        const matches = await defs(src, offset);
        assert.deepEqual(matches.map(target => [target.start, target.end]), [[location(src, src.indexOf('"SAVE", handler')),
          location(src, src.indexOf('"SAVE", handler') + 6)]]);
      }
      assert.ok((await suggestions(src, inline + 2)).some(entry => entry.name === "local:SAVE"));
      assert.deepEqual(await defs(src, src.lastIndexOf("local:SAVE") + 6), []);
      const other = src + '\r\nconst second = hsonLiveMap.create({ other: { parts: { a: {document: "<hson:part:button event:go/>", events:{go}}, inPart } } });\r\nsecond.actions.define("SAVE", handler);';
      await editConsumer(other);
      assert.deepEqual(await defs(other, action), []);
      assert.deepEqual(await defs(other, inline), []);
      assert.ok((await suggestions(other, inline + 2)).some(entry => entry.name === "local:SAVE"));
      await editConsumer(src);
      await dep(dependency, dependency.replace("function save()", "function renamed()"));
      assert.deepEqual(await defs(src, action), []);
      assert.ok(!(await suggestions(src, inline + 2)).some(entry => entry.name === "local:SAVE"));
      await dep(dependency.replace("function save()", "function renamed()"), dependency);
      assert.equal((await defs(src, action)).length, 1);
      await dep(dependency, producer);
    } finally {
      await request("close", {file: file("part-producer.ts")});
      await editConsumer(consumer);
    }
  });
  await check("E1 outgoing Event fields and Schema composition retain authored ranges", async () => {
    const source = [
      'import { Hson, hsonLiveMap } from "hson-live";',
      'const body = Hson.part`<hson:part:p event:move={<hson:event on:pointer:move :x:num=^{pointer.clientX?} :y:num=^{pointer.clientY}>}',
      ' num:n=?{local:F(?{move «x»}) OR 0} <span "?{move «y» OR 0}"/>/>`;',
      'const S = Hson.schema`<hson:schema:data <root ^{Combined} def:Combined <join [^{Left}, ^{Right}]>',
      " def:Left <'key' <number>> def:Right <'other' <string>> def:Reduced <ref ^{Combined} 'key' <number min=0>>",
      " def:Nested <ref ^{Reduced} 'key' <number min=1>>>>`;",
    ].join("\r\n");
    await editConsumer(source);
    for (const [use, declaration, length] of [
      ['«x»', ':x:num', 1], ['«y»', ':y:num', 1], ['{Combined}', 'def:Combined', 8], ['{Left}', 'def:Left', 4], ['{Right}', 'def:Right', 5], ['{Reduced}', 'def:Reduced', 7],
    ]) {
      const from = source.indexOf(use) + 1;
      const expected = source.indexOf(declaration) + declaration.indexOf(":") + 1;
      const result = await request("definition", {file: file("consumer.ts"), ...location(source, from)});
      assert.deepEqual(result?.map(item => [item.start, item.end]), [[location(source, expected), location(source, expected + length)]], use);
    }
    const field = source.indexOf("«x»") + 2;
    const result = await request("completionInfo", {file: file("consumer.ts"), ...location(source, field)});
    const x = result.entries.find(entry => entry.name === "x");
    assert.equal(x.insertText, "x");
    assert.deepEqual(x.replacementSpan, {start: location(source, field - 1), end: location(source, field)});
    const unknown = source.replace("«x»", "«z»");
    await editConsumer(unknown);
    assert.deepEqual(await request("definition", {file: file("consumer.ts"), ...location(unknown, field - 1)}) ?? [], []);
    await editConsumer(consumer);
  });
  await check("E1 resolves maintained Query and Document Event addresses and preserves their paths", async () => {
    const read = '<value ?{view/active}>', receiving = '<value ?{controls/move «x» OR 0}>';
    const source = [
      'import { Hson, hsonLiveMap, hsonLiveHost } from "hson-live";',
      'const active = Hson.query`<hson:query data:n=?{input} ^{n}>`;',
      'const motion = Hson.event`<hson:event on:pointer:move :x:num=^{pointer.clientX} :y:num=^{pointer.clientY}>`;',
      'const go = Hson.event`<hson:event on:click {host:save()} ok {local:record()}>`;',
      'const map = hsonLiveMap.locus.create({ input:{json:{title:"A"}}, view:{queries:{active}},',
      '  display: {hson:' + JSON.stringify(read) + '}, info: {hson:' + JSON.stringify(receiving) + '},',
      '  controls:{document:"<button/>", events:{move:motion, go}} });',
      'const app = hsonLiveHost.create({name:"receiver", actions:{save:{target:"host", authority:"locus", handler(){}}, record:{target:"local", handler(){}}}});',
      'app.bind(map);',
    ].join("\r\n");
    await editConsumer(source);
    for (const [use, target, length] of [
      ["?{input}", "input:{json", 5],
      ["^{n}", "n=?{input}", 1],
      ["view/active", "view:{queries", 4],
      ["/active}", "query`<hson:query", "hson:query".length],
      ["«x»", "x:num", 1],
      ["host:save", "save:{target", 4],
      ["local:record", "record:{target", 6],
    ]) {
      const from = source.indexOf(use) + (use.startsWith("?") || use.startsWith("^") ? 2 : use.startsWith("host:") ? 5 : use.startsWith("local:") ? 6 : use === "view/active" ? 0 : 1);
      const to = source.indexOf(target) + (target.startsWith("query`") ? "query`<".length : 0);
      const result = await request("definition", {file: file("consumer.ts"), ...location(source, from)});
      assert.deepEqual(result?.map(item => [item.start, item.end]), [[location(source, to), location(source, to + length)]], use);
    }
    await editConsumer(consumer);
  });
  await check("E1 updates outgoing and destination evidence on dependency-only changes", async () => {
    const saved = originals.get("part-producer.ts").toString();
    const controls = (fields, direction) => [
      saved,
      'import { hsonLiveMap } from "hson-live"; import { page, packet } from "./consumer.js";',
      'const move = Hson.event`<hson:event on:pointer:move ' + fields + '>`;',
      'const other = Hson.event`<hson:event on:pointer:move :z:num=^{pointer.clientX}>`;',
      'const map = hsonLiveMap.locus.create({ui:{parts:{ card:card }}, page:{document:page},',
      ' board:{document:"<button/>", events:{direction:' + direction + '}}, receiving:{hson:packet}});',
    ].join("\r\n");
    const original = controls(':x:num=^{pointer.clientX?}', 'move');
    const variant = controls(':x:num=^{pointer.clientX?}', 'other');
    const ambiguity = controls(':x:num=^{pointer.clientX?}', 'Math.random() ? move : other');
    const renamed = original.replace("parts:{ card:card }", "parts:{ renamed:card }");
    const fieldRenamed = controls(':y:num=^{pointer.clientY}', 'move');
    const consumerSource = [
      'import { Hson } from "hson-live";',
      'export const page = Hson.document`<hson-part lib:at=ui/card :title:str="hello"/>`;',
      'export const packet = "<direction ?{board/direction «x» OR 0}>";',
    ].join("\r\n");
    const at = consumerSource.indexOf("ui/card") + 3, field = consumerSource.indexOf("«x»") + 1;
    await request("open", {file: file("part-producer.ts"), fileContent: original, projectRootPath: directory});
    await editConsumer(consumerSource);
    let dependency = original;
    const update = async next => {
      await request("updateOpen", {changedFiles: [{fileName: file("part-producer.ts"),
        textChanges: [{start: {line: 1, offset: 1}, end: location(dependency, dependency.length), newText: next}]}]});
      dependency = next;
    };
    const definitions = async offset => await request("definition", {file: file("consumer.ts"), ...location(consumerSource, offset)}) ?? [];
    const fieldNames = async offset => {
      try { return (await request("completionInfo", {file: file("consumer.ts"), ...location(consumerSource, offset)}))?.entries.map(entry => entry.name) ?? []; }
      catch (error) { if (/No content available/.test(error.message)) return []; throw error; }
    };
    try {
      assert.ok((await definitions(at)).length > 0);
      assert.deepEqual((await definitions(field)).map(entry => [entry.file, entry.start]), [[file("part-producer.ts"), location(original, original.indexOf(":x:num") + 1)]]);
      assert.ok((await fieldNames(field)).includes("x"));
      for (const next of [variant, ambiguity, fieldRenamed]) {
        await update(next);
        assert.deepEqual(await definitions(field), []);
        assert.ok(!(await fieldNames(field)).includes("x"));
      }
      await update(renamed);
      assert.deepEqual(await definitions(at), []);
      assert.ok(!(await fieldNames(at + 1)).includes("card"));
      await update(original);
      assert.ok((await definitions(at)).length > 0);
      assert.ok((await fieldNames(at + 1)).includes("card"));
      assert.equal((await definitions(field)).length, 1);
      assert.ok((await fieldNames(field)).includes("x"));
      await update(saved);
    } finally {
      await request("close", {file: file("part-producer.ts")});
      await editConsumer(consumer);
    }
  });
  await check("E1 withholds false Action and outgoing targets across possible owners", async () => {
    const source = [
      'import {Hson, hsonLiveMap} from "hson-live";',
      'declare const conditional: boolean;',
      'const ev = Hson.event`<hson:event on:click {local:SAVE()}>`;',
      'const other = Hson.event`<hson:event on:click {local:OTHER()}>`;',
      'const first = hsonLiveMap.create({page:{document:"<button/>", events:{go:ev}}});',
      'first.actions.define("SAVE",()=>{}); first.actions.define("SAVE.extra",()=>{});',
      'const second = hsonLiveMap.create({page:{document:"<button/>", events:{go:conditional ? ev : other}}});',
      'second.actions.define("SAVE",()=>{});',
      'const movement = Hson.event`<hson:event on:pointer:move :x:num=1>`;',
      'const alternate = Hson.event`<hson:event on:pointer:move :x:num=2>`;',
      'const data = "<value ?{page/go «x» OR 0}>";',
      'hsonLiveMap.locus.create({page:{document:"<button/>", events:{go:movement}}, state:{hson:data}});',
      'hsonLiveMap.locus.create({page:{document:"<button/>", events:{go:conditional ? movement : alternate}}, state:{hson:data}});',
    ].join("\r\n");
    await editConsumer(source);
    for (const offset of [source.indexOf("local:SAVE") + 7, source.indexOf("«x»") + 1]) {
      assert.deepEqual(await request("definition", {file:file("consumer.ts"), ...location(source, offset)}) ?? [], []);
    }
    const cursor = source.indexOf("local:SAVE") + 7;
    const offered = await request("completionInfo", {file:file("consumer.ts"), ...location(source, cursor)});
    assert.ok(offered.entries.some(entry => entry.name === "local:SAVE"));
    assert.ok(!offered.entries.some(entry => entry.name === "local:SAVE.extra"));
    for (const second of [
      'const second = hsonLiveMap.create({page:conditional ? {document:"<button/>",events:{go:ev}} : {document:"<button/>",events:{go:other}}});',
      'const second = hsonLiveMap.create(conditional ? {page:{document:"<button/>",events:{go:ev}}} : {page:{document:"<button/>",events:{go:other}}});',
    ]) {
      const changed = source.replace(/^const second = .*;/m, () => second)
        .replace('hsonLiveMap.locus.create({page:{document:"<button/>", events:{go:conditional ? movement : alternate}}, state:{hson:data}});',
          'hsonLiveMap.locus.create(conditional ? {page:{document:"<button/>",events:{go:movement}}, state:{hson:data}} : {page:{document:"<button/>",events:{go:alternate}}, state:{hson:data}});');
      await editConsumer(changed);
      for (const offset of [changed.indexOf("local:SAVE") + 7, changed.indexOf("«x»") + 1]) {
        assert.deepEqual(await request("definition", {file:file("consumer.ts"), ...location(changed, offset)}) ?? [], []);
      }
    }
    const unused = source.replace(/^const second = .*;/m, () =>
      'const second = hsonLiveMap.create({next:{parts:{card:{document:"<hson:part:button/>",events:{idle:ev}}}}});');
    await editConsumer(unused);
    const exact = await request("definition", {file:file("consumer.ts"), ...location(unused, cursor)});
    assert.deepEqual(exact.map(entry => entry.start), [location(unused, unused.indexOf('"SAVE",()=>{}'))]);
    await editConsumer(unused.replace('<hson:part:button/>', '<hson:part:button event:idle/>'));
    assert.deepEqual(await request("definition", {file:file("consumer.ts"), ...location(unused, cursor)}) ?? [], []);
    const partialMember = unused.replace('document:"<hson:part:button/>",events:{idle:ev}',
      'document:"<hson:part:button/>",...override,events:{idle:ev}') + '\r\ndeclare const override: object;';
    await editConsumer(partialMember);
    assert.deepEqual(await request("definition", {file:file("consumer.ts"), ...location(partialMember, cursor)}) ?? [], []);
    const branches = [...Array(16).fill('"<hson:part:button/>"'), '"<hson:part:button event:idle/>"'];
    const balanced = expressions => {
      if (expressions.length === 1) return expressions[0];
      const middle = Math.floor(expressions.length / 2);
      return `(conditional ? ${balanced(expressions.slice(0, middle))} : ${balanced(expressions.slice(middle))})`;
    };
    const exhausted = unused.replace('"<hson:part:button/>"', balanced(branches));
    await editConsumer(exhausted);
    assert.deepEqual(await request("definition", {file:file("consumer.ts"), ...location(exhausted, cursor)}) ?? [], []);
    await editConsumer(consumer);
  });
  await check("E1 preserves maintained suffix validity and filters Schema composition edits", async () => {
    const source = [
      'import {Hson} from "hson-live";',
      'const P = Hson.part`<hson:part:button event:go={<hson:event on:pointer:move :xx:num=1 :xy:data={<value 1>}>} str:value=?{go «xy.value» OR ""}/>`;',
      "const S = Hson.schema`<hson:schema:data <root ^{Combined} def:First <'a' <number>> def:Second <'b' <number>>",
      ' def:Combined <join [^{First}, ^{Second}]>>>`;',
      'const T = Hson.schema`<hson:schema:data <root ^{Own} def:Other <number> def:Own <ref ^Other <number min=1>>>>`;',
    ].join("\r\n");
    await editConsumer(source);
    const complete = offset => request("completionInfo", {file:file("consumer.ts"), ...location(source, offset)});
    const path = await complete(source.indexOf("«xy.value»") + 2);
    assert.deepEqual(path.entries.map(entry => entry.name), ["xy"]);
    for (const [text, accepted] of [["^{Second}]", "Second"], ["^Other ", "Other"]]) {
      const result = await complete(source.indexOf(text) + (text[1] === "{" ? 3 : 2));
      assert.deepEqual(result.entries.map(entry => entry.name), [accepted]);
    }
    await editConsumer(consumer);
  });
  await check("E2 aggregates proven member failures and refreshes cross-file related spans", async () => {
    const saved = originals.get("part-producer.ts").toString();
    const reads = '^{row.missing} ^{row.other} ^{row.missing} ^{row.title}';
    const producer = [
      'import {Hson} from "hson-live";',
      'const astral = "😀"; export const card = Hson.part`<hson:part:p data:row=%{row} "' + reads + '"/>`;',
    ].join("\r\n");
    const source = [
      'import {Hson, hsonLiveMap, type HsonDataValue} from "hson-live"; import {card as selected} from "./part-producer.js";',
      "const Shape = Hson.schema`<hson:schema:data <root <'title' <string>>>>`;",
      'const row: HsonDataValue<typeof Shape> = Hson.data.parse`<title "ok">`;',
      'hsonLiveMap.create({ui:{parts:{selected}}, page:{document:Hson.document`<hson-part lib:at=ui/selected :row:data={${row.toHson()}}/>`}});',
    ].join("\r\n");
    await request("open", {file:file("part-producer.ts"), fileContent:producer, projectRootPath:directory});
    await editConsumer(source);
    let dependency = producer;
    const change = async next => {
      await request("updateOpen", {changedFiles: [{fileName:file("part-producer.ts"), textChanges: [
        {start:{line:1, offset:1}, end:location(dependency, dependency.length), newText:next},
      ]}]});
      dependency = next;
    };
    const errors = async () => (await diagnostics("consumer.ts")).filter(issue => issue.code === 95002 && /cannot succeed/.test(issue.text));
    const referenceSpans = (text, pattern) => [...text.matchAll(pattern)].map(match => ({
      file:file("part-producer.ts"), start:location(text, match.index), end:location(text, match.index + match[0].length),
    }));
    try {
      const found = await errors();
      assert.equal(found.length, 2, JSON.stringify(found));
      assert.deepEqual(found.map(issue => [issue.start, issue.end]), Array.from({length:2}, () => [
        location(source, source.indexOf("ui/selected")), location(source, source.indexOf("ui/selected") + "ui/selected".length),
      ]));
      const related = issue => issue.relatedInformation.filter(info => info.message === "Authored Part reference.").map(info => info.span);
      assert.deepEqual(related(found[0]), referenceSpans(producer, /\^\{row\.missing\}/g));
      assert.deepEqual(related(found[1]), referenceSpans(producer, /\^\{row\.other\}/g));
      const repaired = producer.replace(reads, '^{row.title}');
      await change(repaired);
      assert.deepEqual(await errors(), []);
      const moved = '\r\n' + producer;
      await change(moved);
      assert.deepEqual(related((await errors())[0]), referenceSpans(moved, /\^\{row\.missing\}/g));
      await change(saved);
    } finally {
      await request("close", {file:file("part-producer.ts")});
      await editConsumer(consumer);
    }
  });
  await check("E2 locates maintained Data members in imported cooked source and withdraws ambiguous provenance", async () => {
    const saved = originals.get("part-producer.ts").toString();
    const data = "<rows «<'dot.key' \"ok\">»>";
    const sourceData = String.raw`<rows «<'dot\u002ekey' "ok">»>`;
    const producer = [
      'export const source = ' + JSON.stringify(sourceData) + ';',
      'export const alternate = ' + JSON.stringify(data.replace('"ok"', '3')) + ';',
    ].join("\r\n");
    const path = 'rows.0."dot.key"';
    const source = [
      'import { Hson, hsonLiveMap } from "hson-live"; import { source as graph, alternate } from "./part-producer.js";',
      'declare const condition: boolean;',
      'const reading = ' + JSON.stringify('<value ?{source «' + path + '» OR 0}>') + ';',
      'const shape = Hson.schema`<hson:schema:data any>`;',
      'hsonLiveMap.create({source:{hson:graph,schema:shape},output:{hson:reading}});',
      'const unrelated = ' + JSON.stringify('<value ?{source «' + path + '» OR 0}>') + ';',
    ].join("\r\n");
    await request("open", {file:file("part-producer.ts"), fileContent:producer, projectRootPath:directory});
    await editConsumer(source);
    const position = source.indexOf("dot.key");
    const definitions = (text, offset) => request("definition", {file:file("consumer.ts"), ...location(text, offset)});
    try {
      const targets = await definitions(source, position);
      const start = producer.indexOf("'dot"), end = producer.indexOf("key'") + "key'".length;
      assert.deepEqual(targets?.map(item => [item.file, item.start, item.end]), [[
        file("part-producer.ts"), location(producer, start), location(producer, end),
      ]]);
      const rows = source.indexOf(path.slice(0, "rows.0".length));
      const rowStart = producer.indexOf("rows");
      assert.deepEqual((await definitions(source, rows))?.map(item => [item.start, item.end]), [[
        location(producer, rowStart), location(producer, rowStart + 4),
      ]]);
      assert.equal((await definitions(source, rows + 5))?.length, 1);
      const hover = await request("quickinfo", {file:file("consumer.ts"), ...location(source, position)});
      assert.match(hover.displayString, /Authored initial Data member: string.*Presence at this read is unknown/);
      assert.deepEqual(await definitions(source, source.lastIndexOf("dot.key")) ?? [], []);
      await editConsumer(source.replace("hson:graph", "hson:condition ? graph : alternate"));
      assert.deepEqual(await definitions(source, position) ?? [], []);
      const structural = source.replace("hson:graph", 'json:{rows:[{"dot.key":"ok"}]}');
      await editConsumer(structural);
      assert.deepEqual(await definitions(structural, position) ?? [], []);
      const kind = await request("quickinfo", {file:file("consumer.ts"), ...location(structural, position)});
      assert.match(kind.displayString, /Structural initial Data member: string/);
      const shared = source + '\r\nhsonLiveMap.create({source:{hson:alternate},mirror:{hson:reading}});';
      await editConsumer(shared);
      const distinct = await definitions(shared, position);
      assert.equal(distinct?.length, 2);
      assert.ok(distinct.every(item => item.file === file("part-producer.ts")));
      const partialOwner = source + '\r\ndeclare const rest: object; hsonLiveMap.create({...rest,source:{hson:alternate},mirror:{hson:reading}});';
      await editConsumer(partialOwner);
      assert.deepEqual(await definitions(partialOwner, position) ?? [], []);
      await editConsumer(source);
      const change = async (from, to) => request("updateOpen", {changedFiles: [{fileName:file("part-producer.ts"), textChanges: [
        {start:{line:1, offset:1}, end:location(from, from.length), newText:to},
      ]}]});
      const removed = producer.replace("dot", "other");
      await change(producer, removed);
      assert.deepEqual(await definitions(source, position) ?? [], []);
      await change(removed, producer);
      assert.deepEqual(await definitions(source, position), targets);
      await change(producer, saved);
    } finally {
      await request("close", {file:file("part-producer.ts")});
      await editConsumer(consumer);
    }
  });
  await check("E2 keeps independent Action, packet and Schema failures with authored evidence", async () => {
    const saved = originals.get("part-producer.ts").toString();
    const producer = [
      'import {Hson} from "hson-live";',
      'const astral = "😀"; export const motion = Hson.event`<hson:event on:pointer:move :y:num=1>`;',
      'export const click = Hson.event`<hson:event on:click {local:run(1 true)}>`;',
      "export const Shape = Hson.schema`<hson:schema:data <root <'x' <string> 'y' <number>>>>`;",
      'export const invalid = Hson.data.parse`<x 3 y "bad">`;',
    ].join("\r\n");
    const source = [
      'import { Hson, hsonLiveMap } from "hson-live"; import {motion, click, Shape, invalid as imported} from "./part-producer.js";',
      'declare const conditional: boolean;',
      'const output = "<one ?{board/motion «x» OR 0} two ?{board/motion «y.child» OR 0}>";',
      'const map = hsonLiveMap.create({board:{document:"<p/>",events:{motion, click, second:click}}, receiving:{hson:output}});',
      'map.actions.define("run", () => {}, {signature:{parameters:[{name:"left",type:"str"},{name:"right",type:"str"}],result:"data",successive:false}});',
      'Shape.certify(imported);',
    ].join("\r\n");
    await request("open", {file:file("part-producer.ts"), fileContent:producer, projectRootPath:directory});
    await editConsumer(source);
    const errors = async name => (await diagnostics(name)).filter(issue => issue.code === 95002);
    let dependency = producer;
    const change = async next => {
      await request("updateOpen", {changedFiles:[{fileName:file("part-producer.ts"), textChanges:[
        {start:{line:1,offset:1}, end:location(dependency, dependency.length), newText:next},
      ]}]});
      dependency = next;
    };
    try {
      const actions = (await errors("part-producer.ts")).filter(error => /Invalid argument/.test(error.text));
      assert.equal(actions.length, 4, JSON.stringify(actions));
      const argumentSpans = [1, 4].flatMap((length, index) => {
        const start = producer.indexOf("run(1 true)") + (index ? 6 : 4);
        return Array.from({length:2}, () => [location(producer, start), location(producer, start + length)]);
      });
      assert.deepEqual(actions.map(error => [error.start, error.end]), argumentSpans);
      const attachments = ["click", "second"].map(name => {
        const start = name === "click" ? source.lastIndexOf("motion, click") + "motion, ".length : source.indexOf("second:click");
        return {file:file("consumer.ts"), start:location(source, start), end:location(source, start + name.length)};
      });
      assert.deepEqual(actions.map(error => error.relatedInformation[1].span), [...attachments, ...attachments]);
      assert.ok(actions.every(error => error.relatedInformation[0].span.file === file("consumer.ts")));
      const packet = async () => (await errors("consumer.ts")).filter(error => /Event board\/motion/.test(error.text));
      const failed = await packet();
      assert.deepEqual(failed.map(error => [error.start, error.end]), [
        [source.indexOf("«x»") + 1, 1], [source.indexOf("y.child") + 2, 5],
      ].map(([start, length]) => [location(source, start), location(source, start + length)]));
      assert.deepEqual(failed[1].relatedInformation[0].span, {
        file:file("part-producer.ts"), start:location(producer, producer.indexOf(":y:num") + 1),
        end:location(producer, producer.indexOf(":y:num") + 2),
      });
      const schemaErrors = async () => (await errors("consumer.ts")).filter(error => /Static Hson does not satisfy Shape/.test(error.text));
      const staticErrors = await schemaErrors();
      assert.equal(staticErrors.length, 2);
      assert.deepEqual(staticErrors.map(error => error.relatedInformation[0].span), ["3", '"bad"'].map(value => {
        const start = producer.lastIndexOf(value);
        return {file:file("part-producer.ts"), start:location(producer, start), end:location(producer, start + value.length)};
      }));
      const alternative = source.replace("Shape.certify(imported);", 'Shape.certify(conditional ? imported : Hson.data.parse`<y "bad">`);');
      await editConsumer(alternative);
      const all = await schemaErrors();
      assert.equal(all.length, 2, JSON.stringify(all));
      const shared = all.find(error => /type mismatch at y; expected number; received string/.test(error.text));
      assert.ok(shared, JSON.stringify(all));
      assert.equal(shared.relatedInformation.filter(info => /Static input/.test(info.message)).length, 2);
      await editConsumer(source);
      const cannotCapture = producer.replace(":y:num=1", ":x:num=^{noX} :y:num=^{noY}");
      await change(cannotCapture);
      const deferred = (await errors("part-producer.ts")).filter(error => /Standalone event arguments/.test(error.text));
      assert.deepEqual(deferred.map(error => [error.start, error.end]), [...cannotCapture.matchAll(/\^\{no[XY]\}/g)]
        .map(match => [location(cannotCapture, match.index), location(cannotCapture, match.index + match[0].length)]));
      assert.ok(deferred.every(error => error.relatedInformation[0].span.file === file("consumer.ts")));
      assert.deepEqual(await packet(), []);
      const repaired = producer.replace(':y:num=1', ":x:num=1 :y:data={<child 2>}").replace('run(1 true)', 'run("a" "b")')
        .replace("'x' <string> 'y' <number>", "'x' <number> 'y' <string>");
      await change(repaired);
      assert.deepEqual(await packet(), []);
      assert.deepEqual(await errors("part-producer.ts"), []);
      assert.deepEqual(await errors("consumer.ts"), []);
      await change(producer);
      assert.deepEqual(await packet(), failed);
      await editConsumer(source.replace('events:{motion, click, second:click}', 'events:{motion:conditional ? motion : click, click}'));
      assert.deepEqual(await packet(), []);
      const owner = '\nconst good = Hson.event`<hson:event on:pointer:move :x:num=1 :y:data={<child 1>}>`;';
      for (const receiving of ['...{receiving:{hson:output}}', 'receiving:{...{hson:output}}',
        'receiving:{...(conditional ? {hson:output} : {json:{one:1}})}']) {
        await editConsumer(source + owner + '\nhsonLiveMap.create({board:{document:"<p/>",events:{motion:good}},' + receiving + '});');
        assert.deepEqual(await packet(), []);
      }
      await editConsumer(source + owner + '\nhsonLiveMap.create({board:{document:"<p/>",events:{motion:good}},receiving:{...(false ? {hson:output} : {json:{one:1}})}});');
      assert.deepEqual(await packet(), failed);
      await editConsumer(source.replace('map.actions.define', 'if (conditional) map.actions.define'));
      assert.deepEqual(await errors("part-producer.ts"), []);
      await change(saved);
    } finally {
      await request("close", {file:file("part-producer.ts")});
      await editConsumer(consumer);
    }
  });
  await check("presence diagnostics and hover follow unchanged cross-file Part consumers", async () => {
    const producer = [
      'import {Hson, type HsonDataValue} from "hson-live";',
      "const astral = '😀'; export const Shape = Hson.schema`<hson:schema:data <root <'review' optional <'title' <string>> 'score' optional <number>>>>`;",
      'export const row: HsonDataValue<typeof Shape> = Hson.data.parse`<>`;',
    ].join("\r\n");
    const source = [
      'import { Hson, hsonLiveMap } from "hson-live"; import {row} from "./part-producer.js";',
      'const Leaf = Hson.part`<hson:part:span data:entry=%{renamed} "^{entry.review.title} ^{entry.score} ^{entry.score}"/>`;',
      'const Relay = Hson.part`<hson:part:main data:record=%{incoming} <hson-part lib:at=ui/leaf :renamed:data=^{record}/>/>`;',
      'hsonLiveMap.create({ui:{parts:{leaf:Leaf,relay:Relay}}, page:{document:Hson.document`<hson-part lib:at=ui/relay :incoming:data={${row.toHson()}}/>`}});',
    ].join("\r\n");
    await request("open", {file:file("part-producer.ts"), fileContent:producer, projectRootPath:directory});
    await editConsumer(source);
    let dependency = producer;
    const change = async next => {
      await request("updateOpen", {changedFiles:[{fileName:file("part-producer.ts"), textChanges:[
        {start:{line:1,offset:1}, end:location(dependency, dependency.length), newText:next},
      ]}]});
      dependency = next;
    };
    const errors = async () => (await diagnostics("consumer.ts")).filter(error => /Value (?:is|may be) absent/.test(error.text));
    const hover = () => request("quickinfo", {file:file("consumer.ts"), ...location(source, source.indexOf("review.title") + 1)});
    try {
      const failures = await errors();
      assert.equal(failures.length, 2, JSON.stringify(failures));
      for (const [index, member] of ["review", "score"].entries()) {
        const at = source.indexOf("entry." + member) + "entry.".length;
        assert.deepEqual([failures[index].start, failures[index].end], [location(source, at), location(source, at + member.length)]);
        assert.ok(failures[index].relatedInformation.some(info => /Forwarded to incoming renamed/.test(info.message)));
      }
      const start = producer.indexOf("'review' optional");
      const end = producer.indexOf(" 'score' optional");
      assert.deepEqual(failures[0].relatedInformation[1].span, {file:file("part-producer.ts"), start:location(producer, start), end:location(producer, end)});
      assert.ok(failures[1].relatedInformation.some(info => /Another authored use/.test(info.message)));
      assert.match((await hover()).displayString, /Absent in the established occurrence/);
      await change(producer.replaceAll(" optional", ""));
      assert.deepEqual(await errors(), []);
      const present = producer.replace('parse`<>`','parse`<review <title ""> score 0>`').replaceAll(" optional", "");
      await change(present);
      assert.deepEqual(await errors(), []);
      assert.match((await hover()).displayString, /Present in the established occurrence/);
      await change(producer.replace("const astral", "// moved\r\nconst astral"));
      const moved = (await errors())[0].relatedInformation[1].span;
      assert.equal(moved.start.line, failures[0].relatedInformation[1].span.start.line + 1);
      await change(producer.replace('Hson.data.parse`<>`','Hson.data.from(dynamic)').replace('const astral', 'declare const dynamic:any; const astral'));
      assert.deepEqual(await errors(), []);
      assert.doesNotMatch((await hover())?.displayString ?? "", /Absent in the established occurrence/);
    } finally {
      await request("close", {file:file("part-producer.ts")});
      await editConsumer(consumer);
    }
  });
  await check("maintained presence follows Event packets, Query chains and exact falsy fallbacks", async () => {
    const source = [
      'import { Hson, hsonLiveMap } from "hson-live";',
      'const motion=Hson.event`<hson:event on:focus:in str:origin=^{focus.relatedTarget.id?} :renamed:str=^{origin?}>`;',
      'const seed=Hson.query`<hson:query ?{board/motion «renamed»}>`;',
      'const relay=Hson.query`<hson:query data:captured=?{read/seed} ^{captured}>`;',
      'hsonLiveMap.create({board:{document:"<p/>",events:{motion}}, read:{queries:{seed,relay}},',
      ' occurrence:{hson:`<kept false selected ?{board/motion «renamed»}>`}, out:{hson:`<unsafe ?{read/relay} first ?{read/relay OR 0} second ?{read/relay OR false} third ?{read/relay OR ""} fourth ?{read/relay OR null}>`}});',
    ].join("\n");
    try {
      await editConsumer(source);
      const errors = async () => (await diagnostics("consumer.ts")).filter(error => /Value (?:is|may be) absent/.test(error.text));
      const failed = await errors();
      const target = failed.find(error => /receiving Data/.test(error.text));
      assert.ok(target, JSON.stringify(failed));
      assert.deepEqual(target.start, location(source, source.indexOf("unsafe ?{read/relay}") + "unsafe ?{read/".length));
      assert.ok(target.relatedInformation.some(info => /Optional native/.test(info.message)));
      assert.equal(target.relatedInformation.filter(info => /Query result/.test(info.message)).length, 2);
      assert.equal(failed.filter(error => /receiving Data/.test(error.text)).length, 1);
      for (const literal of ['0', 'false', '""', 'null']) {
        const at = source.indexOf("relay OR " + literal);
        const hover = await request("quickinfo", {file:file("consumer.ts"), ...location(source, at)});
        assert.match(hover.displayString, /Present with the authored OR fallback/);
      }
      await editConsumer(source.replace('unsafe ?{read/relay}', 'unsafe ?{read/relay OR ?{read/seed}}'));
      assert.ok((await errors()).some(error => /receiving Data/.test(error.text)));
      await editConsumer(source.replace('unsafe ?{read/relay}', 'unsafe ?{read/relay OR ?{missing/value}}'));
      assert.equal((await errors()).filter(error => /receiving Data/.test(error.text)).length, 0);
    } finally { await editConsumer(consumer); }
  });
  await check("maintained presence refreshes after dependency-only fallback, outgoing and attachment edits", async () => {
    const producer = [
      'import {Hson} from "hson-live";',
      'export const motion=Hson.event`<hson:event on:focus:in :x:str=^{focus.relatedTarget.id?}>`;',
      'export const seed=Hson.query`<hson:query ?{board/motion «x»}>`;',
    ].join("\r\n");
    const source = [
      'import {hsonLiveMap} from "hson-live"; import {motion, seed} from "./part-producer.js";',
      'hsonLiveMap.create({board:{document:"<p/>",events:{motion}}, q:{queries:{seed}},',
      ' direct:{hson:"<x ?{board/motion «x»}>"}, out:{hson:"<value ?{q/seed}>"} });',
    ].join("\r\n");
    await request("open", {file:file("part-producer.ts"), fileContent:producer, projectRootPath:directory});
    await editConsumer(source);
    let dependency = producer;
    const change = async next => {
      await request("updateOpen", {changedFiles:[{fileName:file("part-producer.ts"), textChanges:[
        {start:{line:1,offset:1}, end:location(dependency, dependency.length), newText:next},
      ]}]});
      dependency = next;
    };
    const errors = async name => (await diagnostics(name)).filter(error => /Value (?:is|may be) absent/.test(error.text));
    const hover = () => request("quickinfo", {file:file("consumer.ts"), ...location(source, source.indexOf("seed}>"))});
    try {
      const initial = await errors("consumer.ts");
      assert.equal(initial.length, 1);
      assert.ok(initial[0].relatedInformation.some(info => /Optional native/.test(info.message) && info.span.file === file("part-producer.ts")));
      assert.equal((await errors("part-producer.ts")).length, 1);
      await change(producer.replace('«x»}>', '«x» OR ""}>'));
      assert.deepEqual(await errors("consumer.ts"), []);
      assert.deepEqual(await errors("part-producer.ts"), []);
      assert.match((await hover()).displayString, /Present/);
      await change(producer.replace('^{focus.relatedTarget.id?}', '""'));
      assert.equal((await errors("consumer.ts")).length, 1);
      assert.ok(!(await errors("consumer.ts"))[0].relatedInformation.some(info => /Optional native/.test(info.message)));
      assert.deepEqual(await errors("part-producer.ts"), []);
      await change(producer.replace('export const motion=Hson.event', 'declare const flag:boolean; export const motion=flag ? Hson.event')
        .replace('id?}>`;', 'id?}>` : Hson.event`<hson:event on:focus:in :other:str="ok">`;'));
      assert.deepEqual(await errors("consumer.ts"), []);
      await change(producer);
      assert.deepEqual(await errors("consumer.ts"), initial);
    } finally {
      await request("close", {file:file("part-producer.ts")});
      await editConsumer(consumer);
    }
  });
  await check("receiving optionality and an explicit Action contract refresh unrelated authored buffers", async () => {
    const source = [
      'import {Hson} from "hson-live";',
      'export const relay=Hson.part`<hson:part:main data:row=%{row?} <hson-part lib:at=ui/leaf :taken:data=^{row?}/>/>`;',
      'export const executable=Hson.part`<hson:part:p num:input=%{input?} num:label=?{local:SCORE(^{input?}) OR 0} "^{label}"/>`;',
    ].join("\n");
    const producer = [
      'import {Hson,hsonLiveMap} from "hson-live"; import {relay,executable} from "./consumer.js";',
      'const leaf=Hson.part`<hson:part:p data:item=%{taken} "^{item.label?}"/>`;',
      'const map=hsonLiveMap.create({ui:{parts:{relay,leaf,executable}}, page:{document:"<main <hson-part lib:at=ui/relay/> <hson-part lib:at=ui/executable/>/>"}});',
      'map.actions.define("SCORE", () => 0, {signature:{parameters:[{name:"value",type:"num"}],result:"num",successive:false}});',
    ].join("\n");
    await request("open", {file:file("part-producer.ts"), fileContent:producer, projectRootPath:directory});
    await editConsumer(source);
    let dependency = producer;
    const change = async next => {
      await request("updateOpen", {changedFiles:[{fileName:file("part-producer.ts"), textChanges:[
        {start:{line:1,offset:1}, end:location(dependency, dependency.length), newText:next},
      ]}]});
      dependency = next;
    };
    const errors = async () => (await diagnostics("consumer.ts")).filter(error => /Value (?:is|may be) absent/.test(error.text));
    try {
      const initial = await errors();
      assert.equal(initial.length, 2, JSON.stringify(initial));
      assert.ok(initial.some(error => /receiving Part argument taken/.test(error.text)));
      assert.ok(initial.some(error => /Action parameter value requires a present value/.test(error.text)));
      await change(producer.replace('%{taken}', '%{taken?}'));
      assert.deepEqual((await errors()).map(issue => issue.text), [initial.find(error => /Action parameter/.test(error.text)).text]);
      await change(dependency.replace('name:"value",type:"num"', 'name:"value",type:"num",optional:true'));
      assert.deepEqual(await errors(), []);
      await change(producer);
      assert.deepEqual(await errors(), initial);
    } finally {
      await request("close", {file:file("part-producer.ts")});
      await editConsumer(consumer);
    }
  });
  await check("real tsserver never writes authored source or generated evidence to disk", async () => {
    for (const [name, original] of originals) assert.deepEqual(readFileSync(file(name)), original);
    assert.equal(existsSync(file(".hson")), false);
    assert.deepEqual(readdirSync(directory).sort(), [...originals.keys(), "server.log"].sort());
  });
} finally {
  if (child.exitCode === null && child.signalCode === null) child.kill();
  try { await stopped; } finally { rmSync(directory, { recursive: true, force: true }); }
}
events.terminal("pass");
console.log(JSON.stringify({ schemaEditorTsserver: "passed", checks, typescript: hostTypeScript.version }));
