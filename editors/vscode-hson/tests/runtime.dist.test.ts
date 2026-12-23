import { test } from "node:test";
import ts from "typescript";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

import { authored_event_completion_checkpoint, recognize_hson_declaration } from "../../../src/internal/hson-declarative.js";
import { parse_authored_event } from "../../../src/internal/authored-events.js";
import { complete_authored_event, type EventCompletion } from "../../../src/internal/editor-introspection/event-completion.js";
import { collect_part_source_facts } from "../../../src/internal/hson-schema/part-source.js";
import { static_part_reference_diagnostics } from "../../../src/internal/hson-schema/candidate-diagnostics.js";
import { TransformError } from "../../../src/core/errors.js";
import { hson } from "../../../src/hson.js";
import { Hson } from "../../../src/hson-authoring.js";
import { hsonLiveMap } from "../../../src/api/livemap/livemap.facade.js";
import { mixed_source_revision, source_region } from "../src/source-revision.js";
import { admit_hson_tagged_source } from "../../../src/internal/embedded-hson/hson-tagged-source-admission.js";
import { discover_hson_tagged_templates } from "../../../src/internal/embedded-hson/discover-hson-tagged-templates.js";
import {
  DIAGNOSTIC_SOURCE,
  produce_document_diagnostics,
  transform_error_to_standalone_diagnostic,
  type DocumentDiagnosticSpec,
} from "../src/document-diagnostics.js";
import {
  start_diagnostics,
  type DiagnosticDocument,
  type DiagnosticHost,
  type DiagnosticPublisher,
  type Disposable,
} from "../src/diagnostics.js";
import { local_hson_schema_declarations } from "../src/hson-schema-local.js";
import {
  local_hson_schema_completion,
  local_hson_schema_symbols,
  rename_hson_schema_definition,
  schema_target_at,
} from "../src/hson-schema-symbols.js";
import { discover_schema_project, resolve_workspace_hson_schema_tool, schema_tool_arguments, schema_watch_output_state } from "../src/schema-tooling.js";
import { HsonEditorCompletionCache } from "../src/editor-completion.js";
import { hson_event_host_fixture } from "../../../tests/fixtures/hson-event-host.mjs";
import "./diagnostic-expectations.cases.js";

const check = (name: string, body: () => void): void => { void test(name, body); };

check("Schema tooling resolves only an installed workspace hson-live executable", () => {
  const workspace = mkdtempSync(join(tmpdir(), "hson-vscode-tooling-"));
  const packageRoot = join(workspace, "node_modules", "hson-live");
  mkdirSync(join(packageRoot, "dist"), { recursive: true });
  writeFileSync(join(packageRoot, "package.json"), JSON.stringify({ name: "hson-live", version: "3.3.0", main: "./dist/index.js", bin: { "hson-schema": "./dist/hson-schema.mjs" } }));
  writeFileSync(join(packageRoot, "dist", "index.js"), "export {};");
  writeFileSync(join(packageRoot, "dist", "hson-schema.mjs"), "#!/usr/bin/env node\n");
  writeFileSync(join(workspace, "tsconfig.json"), "{}");
  const resolved = resolve_workspace_hson_schema_tool(workspace);
  assert.equal(resolved.executable, resolve(packageRoot, "dist", "hson-schema.mjs"));
  assert.deepEqual(schema_tool_arguments(resolved, "generate", resolve(workspace, "tsconfig.json")), [resolved.executable, "generate", "--project", resolve(workspace, "tsconfig.json")]);
  assert.equal(discover_schema_project(workspace), resolve(workspace, "tsconfig.json"));
  assert.throws(() => resolve_workspace_hson_schema_tool(mkdtempSync(join(tmpdir(), "hson-vscode-missing-"))), /workspace-local hson-live dependency/);
  const incompatible = mkdtempSync(join(tmpdir(), "hson-vscode-incompatible-"));
  mkdirSync(join(incompatible, "node_modules", "hson-live"), { recursive: true });
  writeFileSync(join(incompatible, "node_modules", "hson-live", "package.json"), JSON.stringify({ name: "hson-live", version: "old", bin: {} }));
  assert.throws(() => resolve_workspace_hson_schema_tool(incompatible), /does not expose the required public hson-schema executable/);
});

check("Schema watch lifecycle output maps to truthful extension states", () => {
  assert.equal(schema_watch_output_state('{"hsonSchema":"generate"}'), undefined);
  assert.equal(schema_watch_output_state("Hson Schema watch: current; watching."), undefined);
  assert.equal(schema_watch_output_state('{"hsonSchema":"watch","state":"current","diagnostics":[]}'), "watching");
  assert.equal(schema_watch_output_state('{"hsonSchema":"watch","state":"current","diagnostics":["invalid Schema"]}'), "error");
});

function diagnose(
  text: string,
  languageId = "hson",
  fileName = "/workspace/fixture.hson",
): readonly DocumentDiagnosticSpec[] {
  return produce_document_diagnostics({ languageId, fileName, text });
}

const eventPrefix = 'import { Hson as E } from "hson-live/hson";\r\nconst source = E.event`';
const eventHost = hson_event_host_fixture(resolve(existsSync("src/hson-authoring.ts") ? "." : "../.."));
const eventFile = join(eventHost, "events.ts");
const diagnoseEvent = (text: string) => diagnose(text, "typescript", eventFile);

check("A named Document Event can omit its Action with or without receiving Data", () => {
  const source = [
    'import { hsonLiveMap } from "hson-live";',
    'const map = hsonLiveMap.create({',
    '  pos: { hson: "<x ?{page/move «x»}>" },',
    '  page: { document: "<main/>", events: {',
    '    move: "<hson:event on:pointer:move window :x:num=^{pointer.clientX}>"',
    '  } }',
    '});',
  ].join("\n");
  const config = ts.readConfigFile(join(eventHost, "tsconfig.json"), ts.sys.readFile);
  const options = { ...ts.parseJsonConfigFileContent(config.config, ts.sys, eventHost).options, skipLibCheck: true };
  const inspect = (text: string) => {
    const host = ts.createCompilerHost(options);
    const getSourceFile = host.getSourceFile;
    host.getSourceFile = (file, version, ...rest) => file === eventFile
      ? ts.createSourceFile(file, text, version, true) : getSourceFile(file, version, ...rest);
    const program = ts.createProgram([eventFile], options, host);
    return static_part_reference_diagnostics(collect_part_source_facts(ts, program));
  };
  assert.deepEqual(inspect(source), []);
  const tagged = source.replace("{ hsonLiveMap }", "{ Hson, hsonLiveMap }")
    .replace(/move: "([^"]+)"/, "move: Hson.event`$1`");
  assert.deepEqual(inspect(tagged), []);
  assert.deepEqual(inspect(tagged.replace("?{page/move «x»}", "0")), []);
  assert.deepEqual(inspect(source.replace("?{page/move «x»}", "0")), []);
  const lexical = inspect(source.replace("pointer.clientX", "localData"));
  assert.equal(lexical[0]?.code, "HSON_EVENT_REFERENCE_INVALID");
  assert.match(lexical[0]?.message ?? "", /cannot resolve Part references/);
  const move = Hson.event`<hson:event on:pointer:move window :x:num=^{pointer.clientX}>`;
  const page = {document: "<main/>", events: {move}};
  for (const map of [hsonLiveMap.create({page}), hsonLiveMap.create({page, pos: {hson: "<x ?{page/move «x»}>"}})]) {
    assert.match(map.doc.must("page").render(), /<main><\/main>/);
  }
  assert.throws(() => hsonLiveMap.create({page: {document: "<main/>", events: {move}},
    pos: {hson: "<x ?{page/move «missing»}>"}}), /missing/);
});

function eventEdits(marked: string) {
  const cursor = marked.indexOf("|");
  assert.ok(cursor >= 0);
  const source = marked.replace("|", "");
  return { source, edits: complete_authored_event(source, cursor) };
}

function applyEventEdit(source: string, { range, candidate, cursorInInsert }: EventCompletion): string {
  const caret = cursorInInsert ?? candidate.insertText.length;
  return source.slice(0, range.start) + candidate.insertText.slice(0, caret) + "|" + candidate.insertText.slice(caret) + source.slice(range.end);
}

function expectEventEdit(marked: string, label: string, expected: string, admit = false): void {
  const { source, edits } = eventEdits(marked);
  const edit = edits.find(edit => edit.candidate.label === label);
  assert.ok(edit, `${marked}: missing ${label} in ${edits.map(edit => edit.candidate.label)}`);
  assert.equal(applyEventEdit(source, edit), expected);
  if (admit) assert.ok(parse_authored_event(expected.replace("|", "")));
}

check("Contextual Action references use the shared Event completion and source boundaries", () => {
  expectEventEdit("<hson:event on:click |>", "local:", "<hson:event on:click {local:|}>");
  expectEventEdit("<hson:event on:click {lo|>", "local:", "<hson:event on:click {local:|}>");
  assert.throws(() => parse_authored_event("<hson:event on:click {local:go}>"), /explicit parenthesized argument list/);
  assert.ok(!eventEdits("<hson:event on:click {local:go}|").edits.some(edit => edit.candidate.label === ">"));
  expectEventEdit("<hson:event on:click {local:go}|", "Apply Action and close Event", "<hson:event on:click {local:go()}>|", true);
  expectEventEdit("<hson:event on:click {local:go()}|", ">", "<hson:event on:click {local:go()}>|", true);
  expectEventEdit("<hson:event on:click {local:go()} |>", "ok", "<hson:event on:click {local:go()} ok|>");
  assert.ok(!eventEdits("<hson:event on:click {local:go()} |>").edits.some(edit => edit.candidate.label === "unk"));
  expectEventEdit("<hson:event on:click {host:go()} u|>", "unk", "<hson:event on:click {host:go()} unk|>");
  expectEventEdit("<hson:event on:click {local:go()} 'f|'>", "fail", "<hson:event on:click {local:go()} fail|>");
  assert.deepEqual(eventEdits("<hson:event on:pointer:down {local:go()} ok :x:num=^{p|}>").edits, []);
  assert.deepEqual(eventEdits("<hson:event on:click {local:go()} ok {ho|}>").edits, []);
  expectEventEdit("<hson:event on:click {local:go()} o|k {local:next(true)}>",
    "ok", "<hson:event on:click {local:go()} ok| {local:next(true)}>", true);
  expectEventEdit("<hson:event on:click :ready:bool=t| {local:go()} ok {local:next(true)}>",
    "true", "<hson:event on:click :ready:bool=true| {local:go()} ok {local:next(true)}>", true);
  assert.throws(() => parse_authored_event('<hson:event on:click {local:go()} ok :ready:bool=true {local:next()}>'),
    /Write outcome arguments inside its executable application/);
  assert.deepEqual(eventEdits('<hson:event on:click {local:go()} ok :ready:bool="t|" {local:next()}>').edits, []);
});

check("Obsolete bare destinations keep their diagnostic without Action roles or obstructing later edits", () => {
  const source = "<hson:event on:key:down host:obsolete :x:str=^{key.code} {local:go()}>";
  const spans = authored_event_completion_checkpoint(source)?.spans ?? [];
  const text = (role: string) => spans.filter(span => span.role === role).map(span => source.slice(span.start, span.end));
  assert.deepEqual(text("destinationDomain"), ["local"]);
  assert.deepEqual(text("action"), ["go"]);
  const [issue] = diagnoseEvent(eventPrefix + source + "`;");
  assert.equal(issue?.code, "HSON_EVENT_DECLARATION_INVALID");
  assert.match(issue?.message ?? "", /Use an explicit \{host:obsolete\(\)\} Event application/);
  expectEventEdit(source.replace("key.code", "key.co|de"), "key.code",
    source.replace("key.code}", "key.code}|"));
  expectEventEdit("<hson:event on:click host:DECK_GO|>", "{host:DECK_GO()}", "<hson:event on:click {host:DECK_GO()}|>", true);
  expectEventEdit("<hson:event on:click local:go |>", "{local:go()}", "<hson:event on:click {local:go()}| >", true);
  expectEventEdit("<hson:event on:click {host:go()} ok local:sh|ow>", "{local:show()}",
    "<hson:event on:click {host:go()} ok {local:show()}|>", true);
  assert.deepEqual(eventEdits("<hson:event on:click host:old| once>").edits, []);
  assert.deepEqual(eventEdits("<hson:event on:click {host:go()} ok host:show|>").edits, []);
});

check("Event head, qualified selector and the declaration closer have bounded edits", () => {
  expectEventEdit("<hson:ev|", "hson:event", "<hson:event |>");
  expectEventEdit("|", "hson:event", "<hson:event |>");
  expectEventEdit("<hson:event on:pointer:d|x {local:deck-move()}>", "on:pointer:down",
    "<hson:event on:pointer:down| {local:deck-move()}>", true);
  expectEventEdit("<hson:event on:pointer:| {local:deck-move()}>", "on:pointer:cancel",
    "<hson:event on:pointer:cancel| {local:deck-move()}>", true);
  expectEventEdit("<hson:event on:click {local:go()}|", ">", "<hson:event on:click {local:go()}>|", true);
  expectEventEdit("<hson:event on:click {local:go()} |", ">", "<hson:event on:click {local:go()} >|", true);
  for (const operand of [':x:str="text <>>"', ':x:num=^{value}', ':x:data={<nested <>>}']) {
    const source = '<hson:event on:click ' + operand + ' {local:go()}';
    expectEventEdit(source + '|', ">", source + '>|', true);
  }
  assert.ok(!eventEdits("<hson:event on:click {local:go()} |>").edits.some(edit => edit.candidate.label === ">"));
  for (const text of ["<other:ev|", "<'hson:ev|'", "<hson:event on:click {local:go()} <x|>>", "<hson:event on:click {local:go()} <>> <|"]) {
    assert.deepEqual(eventEdits(text).edits, [], text);
  }
});

check("Event selectors complete one colon segment at a time", () => {
  const labels = (text: string) => eventEdits(text).edits.map(edit => edit.candidate.label).sort();
  expectEventEdit("<hson:event on:anim|ation:start {local:RUN()}>", "on:animation:",
    "<hson:event on:animation:| {local:RUN()}>");
  assert.deepEqual(labels("<hson:event on:animation:| {local:RUN()}>"), [
    "on:animation:cancel", "on:animation:end", "on:animation:iteration", "on:animation:start",
  ]);
  assert.deepEqual(labels("<hson:event on:transition:| {local:RUN()}>"), [
    "on:transition:cancel", "on:transition:end", "on:transition:run", "on:transition:start",
  ]);
  assert.deepEqual(labels("<hson:event on:selection:| {local:RUN()}>"), [
    "on:selection:control:", "on:selection:document:", "on:selection:start",
  ]);
  expectEventEdit('<hson:event on:selection:document:change :state:str=^{selection.target.read|} {local:RUN()}>',
    "selection.target.readyState", '<hson:event on:selection:document:change :state:str=^{selection.target.readyState}| {local:RUN()}>', true);
  expectEventEdit('<hson:event on:focus:in :name:str=^{focus.relatedTarget.i|} {local:RUN()}>',
    "focus.relatedTarget.id", '<hson:event on:focus:in :name:str=^{focus.relatedTarget.id}| {local:RUN()}>', true);
  expectEventEdit('<hson:event on:selection:control:change :end:data=^{selection.target.selectionE|} {local:RUN()}>',
    "selection.target.selectionEnd", '<hson:event on:selection:control:change :end:data=^{selection.target.selectionEnd}| {local:RUN()}>', true);
  assert.ok(!labels('<hson:event on:selection:control:change :end:num=^{selection.target.selectionE|} {local:RUN()}>')
    .includes("selection.target.selectionEnd"));
  expectEventEdit('<hson:event on:animation:start :name:str=^{animation.na|me} {local:RUN()}>',
    "animation.name", '<hson:event on:animation:start :name:str=^{animation.name}| {local:RUN()}>', true);
  assert.deepEqual(labels("<hson:event on:navigation:| {local:RUN()}>"), [
    "on:navigation:entry:", "on:navigation:error", "on:navigation:start", "on:navigation:success",
  ]);
  assert.ok(labels("<hson:event on:navigation:start navi| {local:RUN()}>").includes("navigation"));
  assert.ok(labels("<hson:event on:audio:track:change audioT| {local:RUN()}>").includes("audioTracks"));
  assert.ok(!labels("<hson:event on:audio:track:change videoT| {local:RUN()}>").includes("videoTracks"));
  expectEventEdit('<hson:event on:fonts:loading:done fonts :family:str=^{fonts.fontfaces.0.fa|} {local:RUN()}>',
    "fonts.fontfaces.0.family", '<hson:event on:fonts:loading:done fonts :family:str=^{fonts.fontfaces.0.family}| {local:RUN()}>', true);
  expectEventEdit('<hson:event on:click :x:num=^{click.cli|entX} {local:RUN()}>',
    "click.clientX", '<hson:event on:click :x:num=^{click.clientX}| {local:RUN()}>', true);
  expectEventEdit('<hson:event on| {local:RUN()}>', 'on="..."', "<hson:event on=\"|\" {local:RUN()}>");
  assert.ok(labels('<hson:event on="deck:ready" | {local:RUN()}>').every(name => !name.startsWith("on:") && name !== "on=\"...\""));
  assert.deepEqual(labels("<hson:event on=\"deck:|ready\" {local:RUN()}>"), []);
});

check("Event header observations exclude occupied tokens on both sides and distinguish valued domains", () => {
  const labels = (text: string) => eventEdits(text).edits.map(edit => edit.candidate.label);
  const options = labels('<hson:event once | capture document on:click :host:str="x" :x:num=0 {local:go()}>');
  for (const item of ["once", "capture", "document", "window", "on:click", "host:", "local:", "stopPropagation"]) assert.ok(!options.includes(item), item);
  for (const item of ["passive", "preventDefault", "stopProp", "stopImmediateProp", ":name:type=value"]) assert.ok(options.includes(item), item);
  const selectors = labels('<hson:event on:| {host:go()}>');
  for (const name of ['animation:', 'change', 'click', 'click:', 'focus:', 'formdata', 'input', 'input:', 'key:', 'media:',
    'network:', 'page:', 'pointer:', 'selection:', 'submit', 'touch:', 'transition:', 'viewport:', 'wheel']) {
    assert.ok(selectors.includes(`on:${name}`), name);
  }
  assert.ok(!selectors.includes("on:focus:gain"));
  assert.ok(!labels('<hson:event on:click | :host:str="x">').includes("host:"));
  expectEventEdit('<hson:event on:click :host:str="x" |>', 'host:', '<hson:event on:click :host:str="x" {host:|}>');
  assert.ok(!labels('<hson:event on:click :age:| :age:num=0 {local:go()}>').includes(":age:num"));
  assert.ok(!labels('<hson:event on:click once| once {local:go()}>').includes("once"));
  assert.deepEqual(labels("<hson:event on:click {local:go()} // cap|ture\r\n>"), []);
  expectEventEdit('<hson:event on:click lo|>', 'local:', '<hson:event on:click {local:|}>');
  expectEventEdit('<hson:event on:click :host:n|um  = 1 {local:go()}>', ':host:num', '<hson:event on:click :host:num|  = 1 {local:go()}>', true);
  expectEventEdit('<hson:event on:click :arbitrary:b| {local:go()}>', ':arbitrary:bool', '<hson:event on:click :arbitrary:bool=| {local:go()}>');
});

check("Event typed operand edits use only supported literal and reference forms", () => {
  for (const [qualifier, label, insertion] of [
    ["str", '""', '"|"'], ["num", "0", "0|"], ["bool", "false", "false|"],
    ["arr", "{[]}", "{[|]}"], ["data", "{<>}", "{<|>}"], ["data", "{null}", "{null}|"],
  ]) expectEventEdit(`<hson:event on:click :x:${qualifier}=| {host:go()}>`, label!, `<hson:event on:click :x:${qualifier}=${insertion} {host:go()}>`, true);
  expectEventEdit('<hson:event on:click :x:str=^| {local:go()}>', '^{name}', '<hson:event on:click :x:str=^{|} {local:go()}>');
  expectEventEdit('<hson:event on:click :x:data=%{props."nested|', 'Close Part reference', '<hson:event on:click :x:data=%{props."nested"}|', false);
  expectEventEdit('<hson:event on:click :x:data=%{props."nested}|', 'Close Part reference',
    '<hson:event on:click :x:data=%{props."nested}"}|');
  assert.deepEqual(eventEdits('<hson:event on:click :x:bool={tr|} {local:go()}>').edits, []);
  expectEventEdit('<hson:event on:click :x:bool=tr| {local:go()}>', "true",
    '<hson:event on:click :x:bool=true| {local:go()}>', true);
  expectEventEdit('<hson:event on:click :x:arr={|} {local:go()}>', "[]",
    '<hson:event on:click :x:arr={[|]} {local:go()}>', true);
  expectEventEdit("<hson:event on:click bool:argument_x=tr|ue {local:go(<'x' ^{argument_x}>)}>", "true",
    "<hson:event on:click bool:argument_x=true| {local:go(<'x' ^{argument_x}>)}>", true);
  assert.deepEqual(eventEdits('<hson:event on:click :x:num="-0|').edits, []);
  expectEventEdit('<hson:event on:click :x:str="literal } braces|', '"', '<hson:event on:click :x:str="literal } braces"|');
  assert.deepEqual(eventEdits(String.raw`<hson:event on:pointer:down :x:num="\u005e{pointer.cli|`).edits, []);
});

check("Event Boolean completion edits only a bare word", () => {
  const prefix = '<hson:event on:click \r\n :note:str="🧪\\\"ok" :x:bool=';
  for (const tail of [' once {local:go()}>', ' :n:num=7 {local:go()}>', ' window capture {local:go()}>', ' {local:go()}>', '//keep\r\n{local:go()}>']) {
    expectEventEdit(prefix + "tr|ue" + tail, "true", prefix + "true|" + tail, true);
    assert.deepEqual(eventEdits(prefix + '"tr|ue"' + tail).edits, [], tail);
  }
  assert.deepEqual(eventEdits(prefix + 'tr|ue :n:num=7 {local:go()}>').edits.find(edit => edit.candidate.label === "true")?.range,
    { start: prefix.length, end: prefix.length + 4 });
});

check("A bounded missing Boolean quote preserves following Event evidence", () => {
  const prefix = '<hson:event on:key:up \r\n :note:str="🧪\\"ok" :broken:bool="tr';
  const suffix = ' :native:bool=^{key.repeat} once window {local:go()}>';
  const spans = (source: string) => authored_event_completion_checkpoint(source)?.spans ?? [];
  for (const tail of [
    suffix,
    ' :native:bool=^{key.repeat} once window {local:go()}>',
    '\r\n // keep "quoted" 🧭\r\n :native:bool=^{key.repeat} once {local:go()}>',
    '\r\n' + String.raw` :note2:str="a 🧪 \"once\"" window {local:go()}>`,
    ' once\r\n :text:str="text with space 🧭" window {local:go()}>',
    ' once window {local:go()}>',
    ' once :comment:str="blue" {local:go()}>',
    ' :native:bool=^{key.repeat} :comment:str="blue" once {local:go()}>',
    ' once\r\n :native:bool=^{key.repeat} :comment:str="blue" {local:go()}>',
    '// keep 🧪\r\n :native:bool=^{key.repeat} once {local:go()}>',
  ]) {
    const before = prefix + tail;
    assert.throws(() => parse_authored_event(before));
    assert.deepEqual(eventEdits(prefix + "|" + tail).edits, [], tail);
    const relative = (source: string, start: number) => spans(source)
      .filter(span => span.start >= start)
      .map(span => [span.role, span.start - start, span.end - start, source.slice(span.start, span.end)]);
    assert.deepEqual(relative(before, prefix.length), relative(prefix + 'ue"' + tail, prefix.length + 3), tail);
  }
  expectEventEdit(prefix + suffix.replace("repeat", "re|peat"), "key.repeat", prefix + suffix.replace("repeat}", "repeat}|"));
  expectEventEdit(prefix + suffix.replace("once", "|once"), "capture", prefix + suffix.replace("once", "capture |once"));
  for (const tail of [' once upon a time>', ' once "glued>', ' once>">', '\\" once>']) {
    assert.ok(!spans(prefix + tail).some(({ role }) => role === "option"), tail);
  }
  for (const tail of [
    ' once\r\n :native:bool=^{key.repeat} window>">',
    ' once\r\n :native:bool=^{key.repeat} window \\">">',
    ' once\r\n :note2:str=" might close the operand>',
  ]) {
    const before = prefix + tail;
    assert.throws(() => parse_authored_event(before), { code: "HSON_EVENT_DECLARATION_INVALID" });
    assert.ok(!spans(before).some(span => span.start >= prefix.length && (span.role === "option" || span.role === "nativeProperty")), tail);
    assert.deepEqual(eventEdits(prefix + "|" + tail).edits, [], tail);
    assert.deepEqual(eventEdits(prefix + tail.replace("once", "|once")).edits, [], tail);
  }
  for (const newline of ["\n", "\r\n"]) {
    const source = prefix + newline + ' capture :other:str=" // " 🧪' + newline
      + ' :native:bool=^{key.repeat} window>';
    assert.throws(() => parse_authored_event(source), { code: "HSON_EVENT_DECLARATION_INVALID" });
    assert.deepEqual(eventEdits(prefix + "|" + source.slice(prefix.length)).edits, []);
    const observed = spans(source);
    assert.deepEqual(observed.filter(span => span.role === "option" || span.role === "argument")
      .map(span => source.slice(span.start, span.end)), ["note", "broken", "native", "window"]);
    assert.ok(observed.some(span => span.role === "comment" && source.slice(span.start, span.end) === '// " 🧪'));
    assert.ok(observed.some(span => span.role === "nativeProperty" && source.slice(span.start, span.end) === "repeat"));
  }
  const bracket = ' :native:bool=^{key.repeat} once {local:go()}>';
  expectEventEdit(prefix + bracket.replace("repeat", "re|peat"), "key.repeat", prefix + bracket.replace("repeat}", "repeat}|"));
  const formPrefix = '<hson:event on:formdata :broken:bool="tr';
  const formTail = ' :field:str=^{formdata:get("em 🧪")} once {host:go()}>';
  assert.deepEqual(eventEdits(formPrefix + "|" + formTail).edits, []);
  expectEventEdit(formPrefix + formTail.replace(":get", ":ge|t"), "formdata:get",
    formPrefix + formTail.replace('")}', '")}|'));
  for (const tail of [' once :note2:str="oops window>', ' once :note2:str=" a 🧪 window>',
    ' once :note2:str=" a 🧪" :note3:str="oops window>']) {
    const before = prefix + tail;
    assert.throws(() => parse_authored_event(before));
    assert.ok(!spans(before).some(span => span.start >= prefix.length && span.role === "option"), tail);
    assert.deepEqual(eventEdits(prefix + "|" + tail).edits, [], tail);
  }
  assert.ok(spans(prefix + 'ue"' + suffix).some(({ role, start }) => role === "string" && start === prefix.length - 2));
  const beforeMissing = ' :missing:arr=';
  expectEventEdit(prefix + beforeMissing + '|' + suffix, "{[]}",
    prefix + beforeMissing + '{[|]}' + suffix);
  assert.throws(() => parse_authored_event(prefix + beforeMissing + '{[]}' + suffix), { code: "HSON_STRING_UNTERMINATED" });
  assert.deepEqual(eventEdits(prefix + "|" + beforeMissing + "{[]}" + suffix).edits, []);
});

check("Closed invalid Boolean strings retain the reader's quote and content boundaries", () => {
  const head = '<hson:event on:key:up :bad:bool=';
  for (const value of ['tr once //', 'tr once', 'tr  window', String.raw`tr \"once\" 🧪`,
    'tr ^{key.repeat}', 'tr :item:data={true}>']) {
    const quoted = '"' + value + '"';
    const source = head + quoted + ' window>';
    assert.throws(() => parse_authored_event(source), { code: "HSON_EVENT_DECLARATION_INVALID" });
    const spans = authored_event_completion_checkpoint(source)?.spans ?? [];
    assert.deepEqual(spans.filter(span => span.role === "quote").map(span => span.start), [head.length, head.length + quoted.length - 1], value);
    assert.deepEqual(spans.filter(span => span.role === "option").map(span => span.start), [head.length + quoted.length + 1], value);
    assert.ok(!spans.some(span => ["comment", "nativeProperty", "dataPunctuation"].includes(span.role)), value);
    assert.deepEqual(eventEdits(head + quoted.replace("tr", "tr|") + ' window>').edits, [], value);
    expectEventEdit(head + quoted + ' |window>', 'capture', head + quoted + ' capture |window>');
  }
  for (const content of ['fa capture //', String.raw`fa \"window\" 🧪 //`, 'fa window']) {
    const quoted = '"' + content + '"';
    const neighbor = 'junk\r\n :lookup:bool=^{key.repeat}>';
    const source = head + quoted + neighbor;
    const spans = authored_event_completion_checkpoint(source)?.spans ?? [];
    assert.throws(() => parse_authored_event(source), /Expected trivia between authored event header items/);
    assert.deepEqual(spans.filter(span => span.role === "quote").map(span => span.start),
      [head.length, head.length + quoted.length - 1], content);
    assert.ok(!spans.some(span => ["option", "comment", "nativeProperty"].includes(span.role)), content);
    assert.deepEqual(eventEdits(head + quoted.replace("fa", "fa|") + neighbor).edits, [], content);
  }
  const commentInData = head + '"fa :x:data={ // "junk\r\n true} :lookup:bool=^{key.repeat}>';
  assert.ok(!authored_event_completion_checkpoint(commentInData)?.spans.some(span =>
    ["option", "comment", "nativeProperty", "dataPunctuation"].includes(span.role)));
});

check("Boolean recovery keeps lexically established operands before later independent errors", () => {
  const broken = '<hson:event on:key:up :bad:bool="tr';
  const prefix = broken + '\r\n :native:bool=^{key.repeat} once';
  for (const [tail, code] of [
    [':note:str="unfinished window>', "HSON_EVENT_DECLARATION_INVALID"],
    [':note:data=^{row."unfinished', "HSON_EVENT_DECLARATION_INVALID"],
    [':note:data={<node [true', "HSON_STRING_UNTERMINATED"],
  ]) {
    const source = prefix + '\r\n ' + tail;
    const spans = authored_event_completion_checkpoint(source)?.spans ?? [];
    assert.throws(() => parse_authored_event(source), { code });
    for (const [role, word] of [["nativeProperty", "repeat"], ["option", "once"]]) {
      assert.ok(spans.some(span => span.role === role && source.slice(span.start, span.end) === word), tail);
    }
    assert.ok(!spans.some(span => span.role === "option" && source.slice(span.start, span.end) === "window"), tail);
    assert.ok(eventEdits(source.replace("repeat", "re|peat")).edits.some(edit => edit.candidate.label === "key.repeat"), tail);
    assert.ok(eventEdits(source.replace("once", "|once")).edits.some(edit => edit.candidate.label === "capture"), tail);
  }
  const optionOnly = broken + '\r\n once\r\n :note:str="unfinished';
  assert.ok(eventEdits(optionOnly.replace("once", "|once")).edits.some(edit => edit.candidate.label === "capture"));
  for (const tail of [':later:data={<item "unclosed', ':later:data=^{row."unclosed']) {
    const source = broken + ' :lookup:bool=^{key.repeat}\r\n ' + tail;
    assert.deepEqual(eventEdits(source.replace('"tr', '"tr|')).edits, []);
    expectEventEdit(source.replace("repeat", "re|peat"), "key.repeat", source.replace("repeat}", "repeat}|"));
  }
  const sameLine = broken.replace('"tr', '"fa') + ' :lookup:bool=^{key.repeat}';
  for (const tail of [' bogus>', ' :task:unknown="hello">',
    ' // 🧭\r\n :bad:data=^{row."unfinished', ' :watch:data={<item [true']) {
    const before = sameLine + tail;
    const repaired = before.replace('"fa ', '"false" ');
    assert.throws(() => parse_authored_event(before), TransformError, tail);
    assert.throws(() => parse_authored_event(repaired), TransformError, tail);
    const roles = (source: string) => authored_event_completion_checkpoint(source)?.spans
      .filter(span => span.role === "nativeProperty").map(span => source.slice(span.start, span.end));
    assert.deepEqual(roles(before), ["repeat"], tail);
    assert.deepEqual(roles(repaired), ["repeat"], tail);
    assert.deepEqual(eventEdits(before.replace('"fa ', '"fa| ')).edits, []);
    expectEventEdit(before.replace("repeat", "re|peat"), "key.repeat", before.replace("repeat}", "repeat}|"));
  }
  const two = broken + '\r\n :next:bool="fa  \r\n :native:bool=^{key.repeat} once {local:go()}>';
  const fixFirst = two.replace('"tr', '"true"');
  assert.deepEqual(eventEdits(two.replace('"tr', '"tr|')).edits, []);
  assert.deepEqual(eventEdits(fixFirst.replace('"fa', '"fa|')).edits, []);
});

check("Bounded malformed Event quotes own their contents and leave subsequent operands editable", () => {
  const head = '<hson:event on:key:up ';
  const suffix = ' :lookup:bool=^{key.repeat} window {local:go()}>';
  for (const [argument, code] of [
    [':bad:bool="tr\r\n capture bogus "', "HSON_EVENT_DECLARATION_INVALID"],
    [':bad:bool="tr\n capture bogus "', "HSON_EVENT_DECLARATION_INVALID"],
    [':bad:bool="tr\r\n capture words \\"once\\" 🧪 "', "HSON_EVENT_DECLARATION_INVALID"],
    [String.raw`:bad:bool="tr \z capture"`, "invalid-json-escape"],
    [String.raw`:bad:str="a \z \"once\" 🧪 \u0041"`, "invalid-json-escape"],
    [String.raw`:bad:str="a \u12"`, "invalid-json-escape"],
  ]) {
    const source = head + argument + suffix;
    assert.throws(() => parse_authored_event(source), { code });
    const { spans = [] } = authored_event_completion_checkpoint(source) ?? {};
    const expectedOptions = spans.filter(span => span.role === "option").map(span => source.slice(span.start, span.end));
    assert.deepEqual(expectedOptions, ["window"], argument);
    assert.ok(spans.some(span => span.role === "quote" && span.start === head.length + argument.length - 1), argument);
    assert.ok(spans.some(span => span.role === "nativeProperty" && source.slice(span.start, span.end) === "repeat"), argument);
    assert.deepEqual(eventEdits(source.slice(0, source.indexOf('"') + 3) + "|" + source.slice(source.indexOf('"') + 3)).edits, [], argument);
    expectEventEdit(source.replace("repeat", "re|peat"), "key.repeat", source.replace("repeat}", "repeat}|"));
    assert.ok(spans.every((span, index) => span.start < span.end && span.end <= source.length
      && (!index || spans[index - 1]!.end <= span.start)));
  }
  for (const draft of [String.raw`:bad:str="a \u12 once|`, String.raw`:bad:str="a \z \"capture|`, ':bad:str="a \\|']) {
    const { source, edits } = eventEdits(head + draft);
    assert.throws(() => parse_authored_event(source), { code: "invalid-json-escape" });
    assert.deepEqual(edits, [], draft);
    assert.ok(!authored_event_completion_checkpoint(source)?.spans.some(span => span.role === "option"), draft);
  }
});

check("Confirmed Event header and operand edits survive incomplete syntax to their right", () => {
  for (const tail of [' :text:str="unclosed', ' :text:str=^{row."unclosed', ' :items:arr={[1,', ' :value:data={<item "unfinished']) {
    expectEventEdit('<hson:event on:cli| {local:go()}' + tail, "on:click", '<hson:event on:click| {local:go()}' + tail);
    expectEventEdit('<hson:event on:click {lo|cal}' + tail, "local:", '<hson:event on:click {local:|}' + tail);
    expectEventEdit('<hson:event on:click :amount:nu|m = 1 {local:go()}' + tail, ":amount:num",
      '<hson:event on:click :amount:num| = 1 {local:go()}' + tail);
    expectEventEdit('<hson:event on:pointer:down :x:num=^{pointer.cli|entX} {local:go()}' + tail, "pointer.clientX",
      '<hson:event on:pointer:down :x:num=^{pointer.clientX}| {local:go()}' + tail);
    const gap = '<hson:event on:click window |once {local:go()}' + tail;
    const { edits } = eventEdits(gap);
    const at = gap.indexOf("|");
    assert.deepEqual(edits.find(edit => edit.candidate.label === "capture")?.range, { start: at, end: at });
    assert.ok(!edits.some(edit => ["once", "window", "document"].includes(edit.candidate.label)));
    expectEventEdit(gap, "capture", '<hson:event on:click window capture |once {local:go()}' + tail);
  }
});

check("Bare Event references keep every path span up to the authoring limit", () => {
  const prefix = '// 🧪\r\n<hson:event on:key:up :x:data=^{a';
  for (const segments of [2, 4_000, 63_970]) {
    const source = prefix + ".b".repeat(segments) + "} {local:go()}>";
    assert.ok(source.length < 128_000);
    assert.doesNotThrow(() => parse_authored_event(source));
    const observation = authored_event_completion_checkpoint(source);
    assert.ok(observation);
    const { spans } = observation;
    assert.equal(spans.filter(span => span.role === "referencePath").length, segments);
    assert.equal(spans.filter(span => span.role === "referenceSeparator").length, segments);
    assert.ok(spans.every((span, index) => span.start < span.end
      && span.end <= source.length && (!index || spans[index - 1]!.end <= span.start)));
    const last = prefix.length + 2 * segments;
    assert.deepEqual(spans.find(span => span.start === last), { start: last, end: last + 1, role: "referencePunctuation" });
  }
  const malformed = prefix + ".b".repeat(63_970) + ".!} {local:go()}>";
  assert.throws(() => parse_authored_event(malformed), { code: "HSON_EVENT_DECLARATION_INVALID" });
  assert.equal(authored_event_completion_checkpoint(malformed)?.spans.filter(span => span.role === "referencePath").length, 63_970);
});

check("Long Boolean headers retain all closed or independently recoverable operands", () => {
  for (const [literal, role] of [['"tr // "', 'string'], ['"tr', 'string'], ['{true}', 'boolean']]) {
    const count = 6000;
    const source = '<hson:event on:key:up\n'
      + Array.from({ length: count }, (_, i) => ` :x${i.toString(36)}:bool=${literal}\n`).join('') + ' once {local:go()}>';
    assert.ok(source.length < 128_000);
    const observed = authored_event_completion_checkpoint(source);
    assert.equal(observed?.arguments.length, count, literal);
    assert.equal(observed?.spans.filter(span => span.role === role).length, count, literal);
    assert.ok(observed?.spans.some(span => span.role === "option" && source.slice(span.start, span.end) === "once"), literal);
    assert.ok(!observed?.spans.some(span => span.role === "comment"), literal);
  }
});

check("Missing Event operands insert without consuming the next header item or comment", () => {
  const prefix = "<hson:event on:key:up";
  for (const [qualifier, label, inserted] of [
    ["str", '""', '"|"'], ["num", "0", "0|"], ["bool", "true", "true|"],
    ["arr", "{[]}", "{[|]}"], ["data", "{null}", "{null}|"],
  ] as const) {
    for (const tail of [' once {local:go()}>', ' :y:num=2 once {local:go()}>', ' // keep 🧪\r\n once {local:go()}>', ' {local:go()}>']) {
      const draft = `${prefix} :x:${qualifier}=|${tail}`;
      const point = draft.indexOf("|");
      assert.deepEqual(eventEdits(draft).edits.find(edit => edit.candidate.label === label)?.range, { start: point, end: point });
      expectEventEdit(draft, label,
        `${prefix} :x:${qualifier}=${inserted}${tail}`, true);
    }
  }
  expectEventEdit('<hson:event :x:bool=| on:key:up {local:go()}>', "true",
    '<hson:event :x:bool=true| on:key:up {local:go()}>', true);
  expectEventEdit('<hson:event on:key:up :x:bool= |{local:go()}>', "true",
    '<hson:event on:key:up :x:bool= true |{local:go()}>', true);
  expectEventEdit(prefix + ' :x:bool= // keep 🧪\r\n |once {local:go()}>', "true",
    prefix + ' :x:bool= // keep 🧪\r\n true |once {local:go()}>', true);
  expectEventEdit(prefix + ' :x:bool=| >', "true", prefix + ' :x:bool=true| >');
  for (const tail of [' once=wrong>', ' y:typo="2">', ' once-more>', ' ^{key.repeat}>']) {
    assert.ok(!eventEdits(prefix + ' :x:bool=|' + tail).edits.some(edit => edit.candidate.label === "true"), tail);
  }
  assert.deepEqual(eventEdits(prefix + ' :x:bool= // ke|ep\r\n once>').edits, []);
});

check("Event header gaps preserve the complete items on both sides", () => {
  const prefix = "<hson:event on:click";
  for (const item of ["once", "document", "window", "capture", ':n:num=1']) {
    const after = eventEdits(prefix + " |" + item + " {local:go()}>");
    const label = item === "capture" ? "passive" : "capture";
    const edit = after.edits.find(candidate => candidate.candidate.label === label);
    assert.ok(edit, item);
    assert.deepEqual(edit.range, { start: prefix.length + 1, end: prefix.length + 1 });
    assert.equal(applyEventEdit(after.source, edit), prefix + " " + label + " |" + item + " {local:go()}>");
    assert.ok(parse_authored_event(applyEventEdit(after.source, edit).replace("|", "")));
    for (const blocked of [item, ...(item === "window" ? ["document"] : item === "document" ? ["window"] : [])]) {
      assert.ok(!after.edits.some(candidate => candidate.candidate.label === blocked), blocked);
    }
  }
  expectEventEdit(prefix + "| once {local:go()}>", "capture", prefix + " capture| once {local:go()}>", true);
  expectEventEdit(prefix + " once| window {local:go()}>", "capture", prefix + " once capture| window {local:go()}>", true);
  expectEventEdit(prefix + " on|ce {local:go()}>", "once", prefix + " once| {local:go()}>", true);
  expectEventEdit(prefix + " |{local:go()}>", "capture", prefix + " capture |{local:go()}>", true);
  expectEventEdit(prefix + ' :n:n|um=7 {local:go()}>', ":n:num", prefix + ' :n:num|=7 {local:go()}>', true);
  expectEventEdit(prefix + ' :n:num=7| once {local:go()}>', "capture", prefix + ' :n:num=7 capture| once {local:go()}>', true);
  expectEventEdit(prefix + ' // 🧪\r\n|once {local:go()}>', "capture", prefix + ' // 🧪\r\ncapture |once {local:go()}>', true);
});

check("Event head completion agrees with Declarative recognition and admission", () => {
  const cache = new HsonEditorCompletionCache();
  for (const [marked, kind, code, hasEventHead] of [
    ["<hson:ev|", "incomplete", "HSON_DECLARATIVE_NAME_INCOMPLETE", true],
    ["<hson:event| on:click {local:go()}>", "recognized", undefined, true],
    ['<h| title="ok"/>', "ordinary", "HSON_DECLARATIVE_ROOT_REQUIRED", false],
    ['<h| title="ok" "nested"> // trailing\r\n', "ordinary", "HSON_DECLARATIVE_ROOT_REQUIRED", false],
    ["<'hson:event|'/>", "ordinary", "HSON_DECLARATIVE_ROOT_REQUIRED", false],
    ["<hson:schema:data|>", "recognized", "HSON_DECLARATIVE_DOMAIN_MISMATCH", false],
    ["<hson:unknown|>", "unsupported", "HSON_DECLARATIVE_DOMAIN_UNSUPPORTED", false],
    ["<hson:event|=oops>", "malformed", "HSON_DECLARATIVE_HEAD_MALFORMED", false],
  ] as const) {
    const body = marked.replace("|", "");
    const text = eventPrefix + body + "`;";
    const template = Object.freeze(Object.assign([body], { raw: Object.freeze([body]) }));
    assert.equal(recognize_hson_declaration(body).kind, kind, body);
    assert.equal(authored_event_completion_checkpoint(body)?.spans.some(span => span.role === "head") ?? false, hasEventHead, body);
    if (code !== undefined) assert.throws(() => Hson.event(template), { code }, body);
    else assert.equal(Hson.event(template), body);
    assert.deepEqual(diagnoseEvent(text).map(issue => issue.code), code ? [code] : [], body);
    const edits = cache.complete(eventFile, text, 1, eventPrefix.length + marked.indexOf("|"));
    assert.equal(edits.some(edit => edit.candidate.label === "hson:event"), kind === "incomplete", body);
  }
});

check("a complete Part delegates inline native Event completion to the Event reader", () => {
  const cache = new HsonEditorCompletionCache();
  const marked = 'import { Hson } from "hson-live/hson";\r\n'
    + 'const part = Hson.part`<button hson:part str:label=%{name} // 🧪\r\n'
    + 'event:select={<hson:event on:click :label:str=^{label} :x:num=^{click.cl|ientX} {local:SELECT()}>}/>`;';
  const cursor = marked.indexOf("|");
  const text = marked.replace("|", "");
  const edit = cache.complete(eventFile, text, 1, cursor).find(item => item.candidate.label === "click.clientX");
  assert.ok(edit);
  assert.equal(text.slice(edit.range.start, edit.range.end), "click.clientX}");
  assert.equal(applyEventEdit(text, edit), text.replace("click.clientX}", "click.clientX}|"));
});
check("unfinished Part and Event retain scanner-framed native completion", () => {
  const cache = new HsonEditorCompletionCache();
  const prefix = 'import { Hson as A } from "hson-live";\r\nconst part = A.part`<button hson:part // 🧭\r\n';
  const body = prefix + 'event:choose={<hson:event on:click :x:num=^{click.cli';
  const edit = cache.complete(eventFile, body, 1, body.length).find(item => item.candidate.label === "click.clientX");
  assert.ok(edit);
  assert.equal(body.slice(edit.range.start, edit.range.end), "click.cli");
  const quoted = prefix + 'title="event:choose={<hson:event on:click :x:num=^{click.cli"';
  assert.equal(cache.complete(eventFile, quoted, 2, quoted.length - 1).some(item => item.candidate.label === "click.clientX"), false);
});
check("Event native lookup edits filter families, paths and carriers and preserve operation punctuation", () => {
  expectEventEdit('<hson:event on:pointer:down :x:num=^{pointer.cl|x?} {local:go()}>', 'pointer.clientX',
    '<hson:event on:pointer:down :x:num=^{pointer.clientX?}| {local:go()}>', true);
  expectEventEdit('<hson:event on:submit :x:bool=^{submit.submitter.che| {local:go()}>', 'submit.submitter.checked',
    '<hson:event on:submit :x:bool=^{submit.submitter.checked}| {local:go()}>', true);
  expectEventEdit('<hson:event :x:data=^{input.target.va|lue} on:input {local:go()}>', 'input.target.value',
    '<hson:event :x:data=^{input.target.value}| on:input {local:go()}>', true);
  expectEventEdit(`<hson:event on:formdata str:argument_x=^{formdata:ge|} {host:save(<'x' ^{argument_x}>)}>`, 'formdata:get',
    "<hson:event on:formdata str:argument_x=^{formdata:get(\"|\")} {host:save(<'x' ^{argument_x}>)}>", true);
  expectEventEdit(`<hson:event on:formdata arr:argument_x=^{formdat|} {host:save(<'x' ^{argument_x}>)}>`, 'formdata:getAll',
    "<hson:event on:formdata arr:argument_x=^{formdata:getAll(\"|\")} {host:save(<'x' ^{argument_x}>)}>", true);
  expectEventEdit(String.raw`<hson:event on:formdata bool:argument_x=^{formdata:h|} {host:save(<'x' ^{argument_x}>)}>`, 'formdata:has',
    String.raw`<hson:event on:formdata bool:argument_x=^{formdata:has("|")} {host:save(<'x' ^{argument_x}>)}>`, true);
  for (const marked of [
    '<hson:event on:click :x:num=^{pointer.cli|} {local:go()}>',
    '<hson:event on:pointer:down :x:str=^{pointer.cli|} {local:go()}>',
    '<hson:event on:pointer:down :x:num=^{pointer.nope|} {local:go()}>',
    '<hson:event on:pointer:down :x:num=^{pointer.cli|}junk {local:go()}>',
    '<hson:event on:formdata :x:num=^{formdata:ge|} {local:go()}>',
    '<hson:event on:formdata :x:str=^{formdata:ge|t("a")}.bad {local:go()}>',
  ]) assert.deepEqual(eventEdits(marked).edits, [], marked);
});

check("Event scanner roles stay exact in partial and complete UTF-16 source", () => {
  const source = String.raw`<hson:event on:pointer:down once str:argument_host="é🧪 { \" }" num:argument_x=^{pointer.clientX} data:argument_d={<flag true empty null>} str:argument_label="x%{from.\"key}\"?}" {host:deck-next(<'host' ^{argument_host} 'x' ^{argument_x} 'd' ^{argument_d} 'label' ^{argument_label}>)}>`;
  const spans = authored_event_completion_checkpoint(source)?.spans ?? [];
  assert.ok(spans.every((range, index) => range.start < range.end && (!index || spans[index - 1]!.end <= range.start)));
  const text = (role: string) => spans.filter(span => span.role === role).map(span => source.slice(span.start, span.end));
  const selectorSpans = (spans: readonly {role: string; start: number; end: number}[]) =>
    spans.filter(span => span.role.startsWith("selector")).map(({role, start, end}) => [role, start, end]);
  const qualifiedSelector = [
    ["selectorDomain", 12, 14],
    ["selectorFamilyColon", 14, 15],
    ["selectorFamily", 15, 22],
    ["selectorNameColon", 22, 23],
    ["selectorName", 23, 27],
  ];
  assert.deepEqual(text("action"), ["deck-next"]);
  assert.deepEqual(text("argument"), ["argument_host", "argument_x", "argument_d", "argument_label"]);
  assert.deepEqual(selectorSpans(spans), qualifiedSelector);
  assert.deepEqual(text("nativeProperty"), ["clientX"]);
  assert.deepEqual(text("referenceRoot"), ["from", "argument_host", "argument_x", "argument_d", "argument_label"]);
  assert.deepEqual(text("referencePath"), []);
  assert.deepEqual(text("referenceKey"), ["key}"]);
  assert.deepEqual(text("boolean"), ["true"]);
  assert.deepEqual(text("dataValue"), ["null"]);
  assert.deepEqual(text("applicationParenthesis"), ["(", ")"]);
  assert.deepEqual(["structural", "actionDelimiter", "declarationClose"].flatMap(text), ["<", "{", "}", ">"]);
  assert.ok(text("escape").includes('\\"'));
  assert.ok(parse_authored_event(source));
  const partial = '<hson:event on:pointer:down\r\n //note\r\n :x:num="🧪\\u12\r';
  assert.throws(() => parse_authored_event(partial));
  const partialSpans = authored_event_completion_checkpoint(partial)?.spans ?? [];
  assert.deepEqual(selectorSpans(partialSpans), qualifiedSelector);
  assert.ok(partialSpans.some(span => span.role === "comment" && partial.slice(span.start, span.end) === "//note"));
  assert.ok(partialSpans.some(span => span.role === "escape" && partial.slice(span.start, span.end) === '\\u12'));
  const single = '<hson:event on:click {local:go()}>';
  assert.deepEqual(selectorSpans(authored_event_completion_checkpoint(single)?.spans ?? []), [
    ["selectorDomain", 12, 14],
    ["selectorNameColon", 14, 15],
    ["selectorName", 15, 20],
  ]);
});

check("genuine Event tags preserve normalized raw coordinates and recover incomplete regions", () => {
  const cache = new HsonEditorCompletionCache();
  const body = '<hson:event on:formdata\r\n :a:str="é🧪" :f:str=^{formdata:ge|} {host:go()}>';
  const marked = eventPrefix + body + '`';
  const source = marked.replace("|", "");
  const version = 1;
  const edit = cache.complete(eventFile, source, version, marked.indexOf("|")).find(edit => edit.candidate.label === "formdata:get");
  assert.ok(edit);
  assert.equal(applyEventEdit(source, edit), eventPrefix + body.replace('ge|}', 'get("|")}') + '`');
  const unterminated = eventPrefix + '<hson:ev';
  assert.ok(cache.complete(eventFile, unterminated, 2, unterminated.length).some(edit => edit.candidate.label === "hson:event"));
  let probeVersion = 2;
  for (const text of [
    marked.replace('import { Hson as E } from "hson-live/hson";', 'const E = { event: String.raw };'),
    marked.replace('import {', 'import type {'),
    marked.replace('E.event`', '`'),
    eventPrefix + '<hson:event on:click ${on|} {host:go()}>`',
  ]) {
    assert.deepEqual(cache.complete(eventFile, text.replace("|", ""), ++probeVersion, text.indexOf("|")), [], text);
  }
});

check("Event grammar diagnostics follow the authored value import through unresolved packages and remaps", () => {
  const directory = mkdtempSync(join(tmpdir(), "hson-event-remap-"));
  try {
    writeFileSync(join(directory, "tsconfig.json"), JSON.stringify({ compilerOptions: {
      module: "ESNext", moduleResolution: "Bundler", paths: { "hson-live/hson": ["./shim.ts"] },
    } }));
    writeFileSync(join(directory, "shim.ts"), 'export const Hson = { event: String.raw };');
    const text = eventPrefix + '<div/>`;';
    const fileName = join(directory, "consumer.ts");
    const codes = (input: string) => diagnose(input, "typescript", fileName).map(issue => issue.code);
    assert.deepEqual(codes(text), ["HSON_DECLARATIVE_ROOT_REQUIRED"]);
    assert.deepEqual(codes(text.replace("hson-live/hson", "hson-live")), ["HSON_DECLARATIVE_ROOT_REQUIRED"], "unresolved package");
    assert.deepEqual(codes('Hson.event`<div/>`;'), [], "bare spelling is only a presentation and editing match");
    assert.deepEqual(codes(text.replace("import {", "import type {")), []);
    assert.deepEqual(codes(text.replace("E.event", 'E["event"]')), []);
  } finally { rmSync(directory, { recursive: true, force: true }); }
});

check("all supported TypeScript host extensions own tagged Event syntax diagnostics", () => {
  const text = eventPrefix + '<div/>`;';
  for (const suffix of ["ts", "tsx", "mts", "cts"]) {
    const diagnostics = diagnose(text, suffix === "tsx" ? "typescriptreact" : "typescript", join(eventHost, "events." + suffix));
    assert.deepEqual(diagnostics.map(issue => issue.code), ["HSON_DECLARATIVE_ROOT_REQUIRED"], suffix);
  }
  assert.deepEqual(diagnose(text, "javascript", join(eventHost, "events.js")), []);
});

check("Event template admission reports each malformed host escape at TypeScript's location", () => {
  const prefix = eventPrefix + '<hson:event on:click \r\n :note:str="🧪\\u0061';
  const text = prefix + '\\xZZ \\u0QQQ \\u{110000} \\9" {local:save()}>`;';
  const expected = ["ZZ", "QQQ", "110000", "\\9"].map((part, index) => {
    const start = text.indexOf(part);
    return { start, end: start + [1, 1, 6, 2][index]! };
  });
  const diagnostics = diagnoseEvent(text);
  assert.deepEqual(diagnostics.map(issue => [issue.code, issue.range]), expected.map(range => ["HSON_TAGGED_TEMPLATE_REQUIRED", range]));
  assert.deepEqual(diagnoseEvent(prefix + '" {local:save()}>`;'), []);
  const [hole] = diagnoseEvent(text.replace('>', ' ${value}>'));
  assert.equal(hole?.code, "HSON_TAGGED_TEMPLATE_REQUIRED");
  const withHole = text.replace('>', ' ${value}>');
  assert.equal(withHole.slice(hole?.range.start, hole?.range.end), "${value}");
});

check("short Event escapes select the authored sequence at quotes, line endings and the template boundary", () => {
  const prefix = eventPrefix + '<hson:event on:click :a:str="🧪';
  for (const escape of ['\\x', '\\x1', '\\u', '\\u123', '\\u{', '\\u{123']) {
    for (const ending of ['">', '\n">', '\r\n">', '\r">', '']) {
      const text = prefix + escape + ending + '`;';
      assert.deepEqual(diagnoseEvent(text).map(issue => [issue.code, issue.range]), [
        ["HSON_TAGGED_TEMPLATE_REQUIRED", { start: prefix.length, end: prefix.length + escape.length }],
      ], JSON.stringify([escape, ending]));
    }
  }
  const adjacent = prefix + '\\x\\u12">`;';
  assert.deepEqual(diagnoseEvent(adjacent).map(issue => adjacent.slice(issue.range.start, issue.range.end)), ['\\x', '\\u12']);
});

check("unattached Event tags use the authoritative Event contract", () => {
  for (const body of [
    "<hson:event on:key:down str:argument_key=^{key.code} {host:save(<'key' ^{argument_key}>)}>",
    "<hson:event on:formdata once capture str:argument_a=^{formdata:get(\"email\")} arr:argument_b=^{formdata:getAll(\"tag\")} bool:argument_c=^{formdata:has(\"file\")} {local:save(<'a' ^{argument_a} 'b' ^{argument_b} 'c' ^{argument_c}>)}>",
    "<hson:event on:click str:argument_a=^{partLocal} data:argument_b=%{incoming} {local:save(<'a' ^{argument_a} 'b' ^{argument_b}>)}>",
    "<hson:event on:click str:argument_note=\"\\u0061\" {local:save(<'note' ^{argument_note}>)}>",
  ]) assert.deepEqual(diagnoseEvent(eventPrefix + body + '`;'), [], body);

  for (const [body, code, message] of [
    ['<main/>', 'HSON_DECLARATIVE_ROOT_REQUIRED', /Expected a literal <hson:event/],
    ['<hson:schema:data <root <any>>>', 'HSON_DECLARATIVE_DOMAIN_MISMATCH', /found <hson:schema/],
    ['<hson:ev', 'HSON_DECLARATIVE_NAME_INCOMPLETE', /Finish the hson:event/],
    ["<hson:event on:unknown {local:save()}>", 'HSON_EVENT_DECLARATION_INVALID', /Unsupported Event selector/],
    ['<hson:event on:click {local:}>', 'HSON_EVENT_DECLARATION_INVALID', /followed by a governed Action identifier inside/],
    ['<hson:event on:click host:save>', 'HSON_EVENT_DECLARATION_INVALID', /Use an explicit \{host:save\(\)\} Event application/],
    ['<hson:event on:click {local:save()} ok {host:save()}>', 'HSON_EVENT_DECLARATION_INVALID', /Event outcome/],
    ["<hson:event on:click document window {local:save()}>", 'HSON_EVENT_DECLARATION_INVALID', /mutually exclusive/],
    ['<hson:event on:click :x:doc="oops" {local:save()}>', 'HSON_EVENT_DECLARATION_INVALID', /Invalid Event argument/],
    ["<hson:event on:click num:argument_x=\"no\" {local:save(<'x' ^{argument_x}>)}>", 'HSON_EVENT_DECLARATION_INVALID', /literals and typed references bare/],
    ['<hson:event on:formdata :x:str=^{formdata:get(key)} {local:save()}>', 'HSON_EVENT_DECLARATION_INVALID', /Invalid FormData Event operation/],
    ['<hson:event on:click {local:save()} <value 1>>', 'HSON_EVENT_DECLARATION_INVALID', /outcome bodies are unsupported/],
    ['<hson:event on:click {local:save()} <>>', 'HSON_EVENT_DECLARATION_INVALID', /outcome bodies are unsupported/],
    ["<hson:event on:click {local:save()}>z", 'HSON_EVENT_DECLARATION_INVALID', /exactly one authored event declaration/],
    ['<hson:event on:click :note:str="\\uQ" {local:save()}>', 'HSON_TAGGED_TEMPLATE_REQUIRED', /invalid Hson tagged template/],
  ] as const) {
    const diagnostics = diagnoseEvent(eventPrefix + body + '`;');
    assert.deepEqual(diagnostics.map(issue => issue.code), [code], body);
    assert.match(diagnostics[0]!.message, message);
  }
});

check("Event offsets preserve raw escapes, CRLF, UTF-16, related positions, and EOF", () => {
  const prefix = eventPrefix + '<hson:event on:key:down \r\n :note:str="🧪\\u0061"\r\n ';
  const operand = '^{key.nope}';
  const lookup = prefix + ':key:str=' + operand + ' {local:save()}>`;';
  const [invalid] = diagnoseEvent(lookup);
  const start = lookup.indexOf(operand), end = start + operand.length;
  assert.equal(invalid?.code, 'HSON_EVENT_REFERENCE_INVALID');
  assert.equal(invalid?.precision, 'exact');
  assert.deepEqual(invalid?.range, { start, end });
  assert.deepEqual(invalid?.related.map(issue => issue.range), [{ start: end, end: end + 1 }]);

  const duplicate = prefix + 'once\r\n once {local:save()}>`;';
  const [repeated] = diagnoseEvent(duplicate);
  const first = duplicate.indexOf("once"), second = duplicate.lastIndexOf("once");
  assert.match(repeated!.message, /Duplicate authored event header/);
  assert.deepEqual(repeated?.range, { start: second, end: second + 1 });
  assert.deepEqual(repeated?.related.map(issue => issue.range), [{ start: first, end: first + 1 }]);

  const partial = eventPrefix + '<hson:event on:click {local:save()}\r\n';
  assert.deepEqual(diagnoseEvent(partial), []);
  const [eof] = diagnoseEvent(partial + '`;');
  assert.equal(eof?.precision, 'eof');
  assert.deepEqual(eof?.range, { start: partial.length, end: partial.length });
});

check("Event JavaScript substitutions own a single diagnostic, including unfinished holes", () => {
  const prefix = eventPrefix + '<hson:event on:click :x:str="';
  for (const [hole, rest] of [
    ['${Hson.data`1`}', '">`;'],
    ['${call({ value: 1 })', ''],
  ]) {
    const issues = diagnoseEvent(prefix + hole + rest);
    assert.deepEqual(issues.map(issue => issue.code), ['HSON_TAGGED_TEMPLATE_REQUIRED']);
    assert.deepEqual(issues[0]?.range, { start: prefix.length, end: prefix.length + hole.length });
  }
  assert.deepEqual(diagnoseEvent(prefix + '\\${literal}">`;').map(issue => issue.code), ['invalid-json-escape']);
});

check("standalone valid Hson has no diagnostics", () => {
  assert.deepEqual(diagnose('<main\n  <h1 "Hello">\n>'), []);
});

check("standalone malformed point evidence receives a visible range", () => {
  const diagnostics = diagnose("+1");
  assert.equal(diagnostics.length, 1);
  assert.deepEqual(diagnostics[0]?.range, { start: 0, end: 1 });
  assert.equal(diagnostics[0]?.precision, "point");
  assert.equal(diagnostics[0]?.source, DIAGNOSTIC_SOURCE);
});

check("leading diagnostic-ignore-file pragma suppresses only ordinary extension diagnostics", () => {
  assert.equal(diagnose("// @hson-diagnostics-ignore-file\n+1").length, 0);
  assert.equal(diagnose("  // fixture context\r\n// @hson-diagnostics-ignore-file\r\n+1").length, 0);
  assert.equal(diagnose('/* license */\n// @hson-diagnostics-ignore-file\nimport { Hson } from "hson-live";\nHson.canonical`+1`;', "typescript", "/workspace/fixture.ts").length, 0);
  assert.equal(diagnose('"// @hson-diagnostics-ignore-file"\n+1').length, 1);
  assert.equal(diagnose('<valid/>\n// @hson-diagnostics-ignore-file\n+1').length, 1);
});

check("diagnostic-ignore-file pragma does not alter explicit fixture parsing", () => {
  const fixture = readFileSync(resolve("tests/fixtures/standalone.hson"), "utf8");
  assert.deepEqual(diagnose(fixture), []);
  assert.throws(() => hson.fromHson(fixture).toNode());
});

check("standalone EOF evidence remains zero-width", () => {
  const text = "";
  const diagnostic = diagnose(text)[0];
  assert.ok(diagnostic);
  assert.equal(diagnostic.precision, "eof");
  assert.deepEqual(diagnostic.range, { start: text.length, end: text.length });
});

check("standalone source-less and malformed evidence use a conservative fallback", () => {
  const sourceLess = new TransformError("source-less", {
    operation: "synthetic",
    code: "SOURCE_LESS",
  });
  const malformed = new TransformError("malformed", {
    operation: "synthetic",
    code: "MALFORMED",
    source: { index: Number.NaN, line: 1, column: 1 },
  });
  assert.deepEqual(transform_error_to_standalone_diagnostic(sourceLess, "abc")?.range, {
    start: 0,
    end: 3,
  });
  assert.equal(transform_error_to_standalone_diagnostic(sourceLess, "")?.range.end, 0);
  assert.equal(transform_error_to_standalone_diagnostic(malformed, "abc")?.precision, "fallback");
});

check("standalone related declaration evidence becomes related diagnostics", () => {
  const diagnostic = diagnose("<a 1 a 2>")[0];
  assert.ok(diagnostic);
  assert.equal(diagnostic.related.length, 1);
  assert.equal(diagnostic.related[0]?.message, "Related Hson source (first-declaration).");
  assert.equal("<a 1 a 2>".slice(
    diagnostic.related[0]?.range.start,
    diagnostic.related[0]?.range.end,
  ), "a");
});

check("standalone CRLF offsets remain exact", () => {
  const text = "<a 1\r\n a 2>";
  const diagnostic = diagnose(text)[0];
  assert.ok(diagnostic);
  assert.equal(text.slice(diagnostic.range.start, diagnostic.range.end), "a");
});

check("standalone astral point spans the complete surrogate pair", () => {
  const error = new TransformError("astral", {
    operation: "synthetic",
    code: "ASTRAL",
    source: { index: 0, line: 1, column: 1 },
  });
  assert.deepEqual(transform_error_to_standalone_diagnostic(error, "😀x")?.range, {
    start: 0,
    end: 2,
  });
});

function local_hson_schema_diagnostics(fileName: string, text: string) {
  return produce_document_diagnostics({ fileName, text, languageId: /\.tsx$/.test(fileName) ? "typescriptreact" : "typescript" })
    .filter(item => item.source === "Hson Schema");
}

const officialImport = 'import { Hson, hson } from "hson-live";';

check("local Schema compiler diagnostics retain UTF-16 ranges and fallback anchors", () => {
  const prefix = officialImport + "\r\nexport const S = Hson.schema`// 🧭\r\n";
  const spec = (body: string) => local_hson_schema_diagnostics("/workspace/schema.ts", prefix + body + "`;");
  assert.deepEqual(spec("<hson:schema:data <root <'name' <string alphabet=\"abc\">>>>"), []);
  assert.deepEqual(spec("<hson:schema:document any>"), []);
  const bad = '<hson:schema:data <root <\'name\' <string alphabet="abca">>>>';
  const [issue] = spec(bad);
  assert.equal(issue?.code, "INVALID_SCHEMA_EXPRESSION");
  assert.equal(issue?.precision, "exact");
  assert.equal((prefix + bad).slice(issue?.range.start, issue?.range.end), '"abca"');
  const missing = "<hson:schema:document>";
  const [anchor] = spec(missing);
  assert.equal(anchor?.precision, "anchor");
  assert.match(anchor?.message ?? "", /\(source anchor\)$/);
  assert.equal((prefix + missing).slice(anchor?.range.start, anchor?.range.end), missing);
  for (const expression of ["<join>", "<array>"]) {
    const body = `<hson:schema:data <root ${expression}>>`;
    const [issue] = spec(body);
    assert.equal(issue?.precision, "anchor");
    assert.match(issue?.message ?? "", /\(source anchor\)$/);
    assert.equal((prefix + body).slice(issue?.range.start, issue?.range.end), expression);
  }
});

check("Schema evidence discovery stays binding-aware and does not generate", () => {
  const source = 'import { Hson } from "hson-live"; export const UserSchema = Hson.schema`<hson:schema:data <root <string>>>`;';
  assert.deepEqual(local_hson_schema_declarations(source).map(declaration => declaration.name), ["UserSchema"]);
  assert.deepEqual(local_hson_schema_declarations(source.replace('Hson.schema', 'markup.schema').replace('Hson }', 'Hson as markup }')).map(declaration => declaration.name), ["UserSchema"]);
  assert.deepEqual(local_hson_schema_declarations(source.replace('from "hson-live"', 'from "other"')), []);
  assert.deepEqual(local_hson_schema_declarations(source.replace('Hson.schema', 'Hson.data')), []);
  assert.deepEqual(local_hson_schema_declarations(`declare const Hson: unknown; const Wrong = Hson.schema\`x\`;`), []);
});

check("local defs/ref symbols are compiler-resolved, scoped, and source-exact", () => {
  const text = `import { Hson, type HsonSchema } from "hson-live";
const FooSchema: HsonSchema = Hson.schema\`<hson:schema:data <def:Age <number int min=0> def:User <'age' ^{Age}> root ^{User}>>\`;
const BarSchema: HsonSchema = Hson.schema\`<hson:schema:data <def:Age <string> root ^{Age}>>\`;
const ordinary = "Age";`;
  const symbols = local_hson_schema_symbols("/workspace/schema.ts", text);
  assert.equal(symbols.definitions.length, 3);
  assert.equal(symbols.references.length, 3);
  const fooAge = symbols.definitions.find(symbol => symbol.name === "Age" && symbol.schemaId.includes(":51:"));
  assert.ok(fooAge);
  assert.equal(fooAge.references.length, 1);
  const fooUse = symbols.references.find(symbol => symbol.targetId === fooAge.id);
  assert.ok(fooUse);
  assert.equal(text.slice(fooUse.range.start, fooUse.range.end), "Age");
  assert.equal(schema_target_at(symbols, fooUse.range.start + 1)?.id, fooAge.id);
  assert.equal(symbols.references.filter(symbol => symbol.name === "Age" && symbol.targetId === fooAge.id).length, 1);
});

check("local ref completion and rename use compiler facts without executing workspace code", () => {
  const text = `import { Hson, type HsonSchema } from "hson-live";
const TreeSchema: HsonSchema = Hson.schema\`<hson:schema:data <def:Tree <'children' <array ^{Tree}>> def:DisplayName <string> root ^{Tree}>>\`;
const ordinary = "Tree";`;
  const cursor = text.indexOf("^{Tree}") + 3;
  assert.deepEqual(local_hson_schema_completion("/workspace/tree.ts", text, cursor).map(symbol => symbol.name), ["Tree", "DisplayName"]);
  const symbols = local_hson_schema_symbols("/workspace/tree.ts", text);
  const tree = symbols.definitions.find(symbol => symbol.name === "Tree");
  assert.ok(tree);
  const renamed = rename_hson_schema_definition(symbols, tree.range.start, "DisplayYears");
  assert.ok(renamed);
  const next = renamed.edits.reduceRight((current, edit) => current.slice(0, edit.start) + edit.text + current.slice(edit.end), text);
  assert.match(next, /def:DisplayYears/);
  assert.match(next, /\^\{DisplayYears\}/);
  assert.match(next, /const ordinary = "Tree"/);
  assert.equal(rename_hson_schema_definition(symbols, tree.range.start, "DisplayName"), undefined);
  assert.equal(rename_hson_schema_definition(symbols, tree.range.start, "display name"), undefined);
  assert.equal(rename_hson_schema_definition(symbols, tree.range.start, "_hson_private"), undefined);
});

check("local defs/ref symbol queries remain interactive for a moderate namespace", () => {
  const definitions = Array.from({ length: 100 }, (_, index) => `def:D${index} <string>`).join(" ");
  const text = `import { Hson, type HsonSchema } from "hson-live";
const Large: HsonSchema = Hson.schema\`<hson:schema:data <${definitions} root ^{D0}>>\`;`;
  const offset = text.lastIndexOf("D0") + 1;
  const started = performance.now();
  const symbols = local_hson_schema_symbols("/workspace/large.ts", text);
  const completion = local_hson_schema_completion("/workspace/large.ts", text, offset);
  const definition = schema_target_at(symbols, offset);
  const rename = definition === undefined ? undefined : rename_hson_schema_definition(symbols, definition.range.start, "Renamed");
  const elapsed = performance.now() - started;
  assert.equal(completion.length, 100);
  assert.ok(definition); assert.ok(rename);
  assert.ok(elapsed < 1_000, `defs/ref local tooling took ${elapsed}ms`);
  process.stdout.write(`${JSON.stringify({ schemaRefToolingMs: Math.round(elapsed * 100) / 100, definitions: completion.length, references: symbols.references.length })}\n`);
});

check("valid direct official template has no diagnostics", () => {
  const text = `${officialImport}\nconst page = Hson.canonical\`<main\n  <h1 "Hello">\n>\`;`;
  assert.deepEqual(diagnose(text, "typescript", "/workspace/page.ts"), []);
});

check("malformed direct template maps to the exact host range", () => {
  const text = `${officialImport}\nconst page = Hson.canonical\`+1\`;`;
  const diagnostic = diagnose(text, "typescript", "/workspace/page.ts")[0];
  assert.ok(diagnostic);
  assert.equal(text.slice(diagnostic.range.start, diagnostic.range.end), "+");
});

check("official import aliases are diagnosed semantically", () => {
  const text = 'import { Hson as markup } from "hson-live";\nconst page = markup.canonical\`01\`;';
  const diagnostic = diagnose(text, "typescript", "/workspace/page.ts")[0];
  assert.ok(diagnostic);
  assert.equal(text.slice(diagnostic.range.start, diagnostic.range.end), "1");
});

check("shadowed, wrong-package, and local same-name tags are excluded", () => {
  const shadowed = `${officialImport}\nfunction f(Hson: typeof String.raw) { Hson.canonical\`+1\`; }`;
  const wrong = 'import { Hson } from "other";\nHson.canonical\`+1\`;';
  const local = "const Hson = String.raw; Hson.canonical`+1`;";
  assert.deepEqual(diagnose(shadowed, "typescript", "/workspace/a.ts"), []);
  assert.deepEqual(diagnose(wrong, "typescript", "/workspace/b.ts"), []);
  assert.deepEqual(diagnose(local, "typescript", "/workspace/c.ts"), []);
});

check("multiple templates produce independent diagnostics", () => {
  const text = `${officialImport}\nconst a = Hson.canonical\`+1\`;\nconst b = Hson.canonical\`<main\n  <h1 "Hello">\n>\`;\nconst c = Hson.canonical\`01\`;`;
  const diagnostics = diagnose(text, "typescript", "/workspace/page.ts");
  assert.equal(diagnostics.length, 2);
  assert.deepEqual(diagnostics.map((item) => text.slice(item.range.start, item.range.end)), ["+", "1"]);
});

check("embedded CRLF and related evidence map to original host offsets", () => {
  const text = `${officialImport}\r\nconst page = Hson.canonical\`\r\n<a 1 a 2>\r\n\`;`;
  const diagnostic = diagnose(text, "typescript", "/workspace/page.ts")[0];
  assert.ok(diagnostic);
  assert.equal(text.slice(diagnostic.range.start, diagnostic.range.end), "a");
  assert.equal(diagnostic.related.length, 1);
  assert.equal(text.slice(
    diagnostic.related[0]?.range.start,
    diagnostic.related[0]?.range.end,
  ), "a");
});

check("TSX templates near JSX validate without affecting JSX", () => {
  const valid = `${officialImport}\nconst view = <section>{Hson.canonical\`<main\n  <h1 "Hello">\n>\`}</section>;`;
  const invalid = `${officialImport}\nconst view = <section>{Hson.canonical\`+1\`}</section>;`;
  assert.deepEqual(diagnose(valid, "typescriptreact", "/workspace/view.tsx"), []);
  const diagnostic = diagnose(invalid, "typescriptreact", "/workspace/view.tsx")[0];
  assert.ok(diagnostic);
  assert.equal(invalid.slice(diagnostic.range.start, diagnostic.range.end), "+");
});

check("interpolated templates are discovered without speculative diagnostics", () => {
  const text = `${officialImport}\nconst page = Hson.canonical\`not hson \${first} still not \${second}\`;`;
  const diagnostics = diagnose(text, "typescript", "/workspace/page.ts");
  assert.deepEqual(diagnostics, []);
});

check("document source diagnostics reject empty and trivia but retain empty text", () => {
  for (const source of ["", " ", "\t", "\n", "\r\n", "// comment", " // comment\n "]) {
    const text = officialImport + "\nconst value = Hson.document`" + source + "`;";
    assert.deepEqual(diagnose(text, "typescript", "/workspace/empty.ts").map(d => d.code), ["HSON_SOURCE_EMPTY"]);
  }
  assert.deepEqual(diagnose(officialImport + '\nconst value = Hson.document`""`;', "typescript", "/workspace/empty.ts"), []);
});

check("grammar-context interpolation diagnoses illegal positions and accepts partial strings", () => {
  const invalid = `${officialImport}\nconst x = Hson.document\`<\${value}/><p \"hello \${value}\"/>\`;`;
  const document = diagnose(invalid, "typescript", "/workspace/page.ts")[0];
  assert.equal(document?.code, "HSON_INTERPOLATION_POSITION_INVALID");
  assert.equal(invalid.slice(document?.range.start, document?.range.end), '${value}');
  const partial = `${officialImport}\nconst x = Hson.document\`<p \"hello \${value}\"/>\`;`;
  assert.deepEqual(diagnose(partial, "typescript", "/workspace/page.ts"), []);
});

check("complete official member tags agree with runtime contextual admission", () => {
  const cases = [
    ["canonical", "<foo 1>", true], ["canonical", "<foo/>", true], ["canonical", '"hello"', true], ["canonical", "", false],
    ["data", "<foo 1>", true], ["data", "[1, 2, 3]", true], ["data", '"hello"', true],
    ["data", "42", true], ["data", "true", true], ["data", "null", true],
    ["data", "<foo/>", false], ["data", '<main <p "x"/>/>', false], ["data", "", false],
    ["document", "", false], ["document", '"hello"', true], ["document", "<foo/>", true],
    ["document", '<main <p "x"/>/>', true], ["document", "<foo 1>", false],
    ["document", "<foo 1 bar 2>", false],
  ] as const;
  for (const [kind, body, accepted] of cases) {
    const text = `${officialImport}\nconst value = Hson.${kind}\`${body}\`;`;
    const diagnostics = diagnose(text, "typescript", "/workspace/modes.ts");
    assert.equal(diagnostics.length === 0, accepted, `${kind}: ${JSON.stringify(body)}`);
    const strings = Object.freeze(Object.assign([body], { raw: Object.freeze([body]) }));
    let runtimeAccepted = true;
    try { Reflect.apply(Hson[kind], undefined, [strings]); } catch { runtimeAccepted = false; }
    assert.equal(runtimeAccepted, accepted, `runtime ${kind}: ${JSON.stringify(body)}`);
    if (!accepted) {
      assert.ok(diagnostics[0]?.message);
      assert.ok(diagnostics[0]!.range.start >= text.indexOf("`") + 1);
      assert.ok(diagnostics[0]!.range.end <= text.lastIndexOf("`"));
    }
  }
});

check("complete Deck and nested data-object reproductions reject in runtime and editor", () => {
  const deck = '\n<main\n  <h1 "Deck"/>\n  <p "Deck is running."/>\n  <p "" "" ""/>\n/>';
  const nested = '\n<\n  data <\n    dsdf <\n      no "way" jose "!"\n    >\n  >\n  data2 2\n  data3 <\n    data4 4\n    data5 5\n    data6 6\n  >\n>';
  for (const [kind, body] of [["data", deck], ["document", nested]] as const) {
    const text = `${officialImport}\nconst ${kind === "data" ? "doc" : "x"} = Hson.${kind}\`${body}\`;`;
    assert.equal(diagnose(text, "typescript", "/workspace/reproduction.ts").length, 1);
    const strings = Object.freeze(Object.assign([body], { raw: Object.freeze([body]) }));
    assert.throws(() => Reflect.apply(Hson[kind], undefined, [strings]));
  }
});

check("member context remains tied to official bindings", () => {
  const alias = 'import { Hson as markup } from "hson-live"; markup.data`<main/>`; markup.document`<foo 1>`;';
  assert.equal(diagnose(alias, "typescript", "/workspace/alias.ts").length, 2);
  const fake = 'const Fake = { data(strings: TemplateStringsArray) { return strings.raw[0]; } }; Fake.data`<main/>`;';
  assert.deepEqual(diagnose(fake, "typescript", "/workspace/fake.ts"), []);
  const wrong = 'import { Hson } from "other"; Hson.data`<main/>`;';
  assert.deepEqual(diagnose(wrong, "typescript", "/workspace/wrong.ts"), []);
  const shadowed = `${officialImport}\nfunction local(Hson: typeof Fake) { Hson.data\`<main/>\`; }`;
  assert.deepEqual(diagnose(shadowed, "typescript", "/workspace/shadowed.ts"), []);
});

check("Schema tags use the production grammar in ordinary host expressions", () => {
  const valid = `${officialImport}\nvoid Hson.schema\`<hson:schema:data <root <'name' <string>>>>\`;`;
  assert.deepEqual(diagnose(valid, "typescript", "/workspace/schema.ts"), []);
  const invalid = valid.replace("<string>", "<unknown>");
  const issues = diagnose(invalid, "typescript", "/workspace/schema.ts");
  assert.equal(issues.length, 1);
  assert.equal(issues[0]?.source, "Hson Schema");
});

check("interpolation reports only fixed contextual violations", () => {
  const fixedData = `${officialImport}\nconst value = Hson.data\`<main/> // \${unknownValue}\`;`;
  const fixedDocument = `${officialImport}\nconst value = Hson.document\`<foo \${unknownValue}>\`;`;
  const quotedElementData = `${officialImport}\nconst value = Hson.data\`<main "\${unknownValue}"/>\`;`;
  const quotedObjectDocument = `${officialImport}\nconst value = Hson.document\`<foo "\${unknownValue}">\`;`;
  for (const text of [fixedData, fixedDocument, quotedElementData, quotedObjectDocument]) {
    const diagnostics = diagnose(text, "typescript", "/workspace/hole.ts");
    assert.equal(diagnostics.length, 1);
    assert.ok(diagnostics[0]?.range.start >= text.indexOf("`") + 1);
    assert.ok(diagnostics[0]?.range.end <= text.lastIndexOf("`") + 1);
  }
  const uncertain = `${officialImport}\nconst value = Hson.data\`<main \${unknownValue}/>\`;`;
  assert.equal(diagnose(uncertain, "typescript", "/workspace/hole.ts")[0]?.code, "HSON_STRUCTURAL_MODE_CROSSING");
});

check("standalone Hson retains neutral context", () => {
  assert.deepEqual(diagnose("<main/>", "hson", "/workspace/standalone.hson"), []);
  assert.deepEqual(diagnose("<foo 1>", "hson", "/workspace/standalone.hson"), []);
});

check("ordinary templates and damaged TypeScript candidates have no Hson diagnostics", () => {
  const ordinary = "const value = `+1`;";
  const damaged = `${officialImport}\notherTag\`unterminated`;
  const optional = `${officialImport}\notherTag?.\`+1\`;`;
  assert.deepEqual(diagnose(ordinary, "typescript", "/workspace/a.ts"), []);
  assert.deepEqual(diagnose(damaged, "typescript", "/workspace/b.ts"), []);
  assert.deepEqual(diagnose(optional, "typescript", "/workspace/c.ts"), []);
});

check("unsupported document kinds and mismatched TS paths fail closed", () => {
  const source = `${officialImport}\notherTag\`+1\`;`;
  assert.deepEqual(diagnose(source, "javascript", "/workspace/a.js"), []);
  assert.deepEqual(diagnose(source, "typescript", "/workspace/a.js"), []);
  assert.deepEqual(diagnose(source, "typescriptreact", "/workspace/a.ts"), []);
});

check("Markdown Hson fences remain presentation-only across diagnostic producers", () => {
  const markdown = "```hson\n+1\n```";
  assert.deepEqual(diagnose(markdown, "markdown", "/workspace/readme.md"), []);
  assert.deepEqual(local_hson_schema_diagnostics("/workspace/readme.md", markdown), []);
  assert.deepEqual(local_hson_schema_declarations(markdown, "/workspace/readme.md"), []);
});

check("diagnostic production does not mutate host text", () => {
  const text = `${officialImport}\nconst page = Hson.canonical\`+1\`;`;
  const before = text;
  diagnose(text, "typescript", "/workspace/page.ts");
  assert.equal(text, before);
});

const staticImports = 'import { hson, hsonTransform, hsonLiveMap, hsonLiveTree } from "hson-live";';

check("retired LiveMap fromHson receives no diagnostic authority", () => {
  const text = `${staticImports}\nhsonLiveMap.fromHson("+1");`;
  assert.deepEqual(diagnose(text, "typescript", "/workspace/static.ts"), []);
});

check("direct Transform fromHson literal receives secure syntax diagnostics", () => {
  const text = `${staticImports}\nhsonTransform.fromHson('01').toNode();`;
  const diagnostic = diagnose(text, "typescript", "/workspace/static.ts")[0];
  assert.ok(diagnostic); assert.equal(text.slice(diagnostic.range.start, diagnostic.range.end), "1");
});

check("LiveTree fromHson is also an official authored-source boundary", () => {
  const text = `${staticImports}\nhsonLiveTree.fromHson(\`+1\`);`;
  const diagnostic = diagnose(text, "typescript", "/workspace/static.ts")[0];
  assert.ok(diagnostic); assert.equal(text.slice(diagnostic.range.start, diagnostic.range.end), "+");
});

check("retired aggregate LiveMap is ignored while Transform admits mixed document content", () => {
  const map = `${staticImports}\nhson.liveMap.fromHson('\"before\" <em/>');`;
  const transform = `${staticImports}\nhson.fromHson('\"before\" <em/>').toNode();`;
  assert.deepEqual(diagnose(map, "typescript", "/workspace/map.ts"), []);
  assert.deepEqual(diagnose(transform, "typescript", "/workspace/transform.ts"), []);
  assert.doesNotThrow(() => hson.fromHson('"before" <em/>').toNode());
});

check("JavaScript escape diagnostics map to the complete authored escape", () => {
  const text = `${staticImports}\nhsonTransform.fromHson("\\x2b1");`;
  const diagnostic = diagnose(text, "typescript", "/workspace/static.ts")[0];
  assert.ok(diagnostic); assert.equal(text.slice(diagnostic.range.start, diagnostic.range.end), "\\x2b");
});

check("cooked end-of-input failures remain inside the literal body", () => {
  const text = `${staticImports}\nhsonTransform.fromHson("\\n<foo");`;
  const diagnostic = diagnose(text, "typescript", "/workspace/static.ts")[0];
  assert.ok(diagnostic);
  assert.ok(diagnostic.range.start >= text.indexOf("\\n<foo"));
  assert.ok(diagnostic.range.end <= text.lastIndexOf('"'));
});

check("const aliases retain the literal occurrence as diagnostic owner", () => {
  const text = `${staticImports}\nconst authored = "\\x2b1"; const source = authored; hsonTransform.fromHson(source);`;
  const diagnostic = diagnose(text, "typescript", "/workspace/static.ts")[0];
  assert.ok(diagnostic); assert.equal(text.slice(diagnostic.range.start, diagnostic.range.end), "\\x2b");
});

check("dynamic ordinary templates and concatenation remain unavailable", () => {
  const interpolated = `${staticImports}\nhsonTransform.fromHson(\`+\${value}\`);`;
  const concatenated = `${staticImports}\nhsonTransform.fromHson("+" + "1");`;
  assert.deepEqual(diagnose(interpolated, "typescript", "/workspace/a.ts"), []);
  assert.deepEqual(diagnose(concatenated, "typescript", "/workspace/b.ts"), []);
});

check("wrong package and local fromHson spellings receive no authority", () => {
  const wrong = 'import { hsonTransform } from "other"; hsonTransform.fromHson("+1");';
  const local = 'const local = { fromHson(value: string) { return value; } }; local.fromHson("+1");';
  assert.deepEqual(diagnose(wrong, "typescript", "/workspace/a.ts"), []);
  assert.deepEqual(diagnose(local, "typescript", "/workspace/b.ts"), []);
});

check("editing a static literal recomputes and clears syntax diagnostics", () => {
  const invalid = `${staticImports}\nhsonTransform.fromHson("+1");`;
  const valid = invalid.replace("+1", "<a/>");
  assert.equal(diagnose(invalid, "typescript", "/workspace/static.ts").length, 1);
  assert.deepEqual(diagnose(valid, "typescript", "/workspace/static.ts"), []);
});

type Listener = (document: DiagnosticDocument) => void;

class FakeHost implements DiagnosticHost {
  documents: DiagnosticDocument[] = [];
  readonly opens: Listener[] = [];
  readonly changes: Listener[] = [];
  readonly closes: Listener[] = [];
  readonly timerCallbacks = new Map<number, () => void>();
  readonly clearedTimers = new Set<number>();
  readonly unexpected: unknown[] = [];
  private nextTimer = 1;

  openDocuments(): readonly DiagnosticDocument[] { return this.documents; }
  onDidOpen(listener: Listener): Disposable { return this.register(this.opens, listener); }
  onDidChange(listener: Listener): Disposable { return this.register(this.changes, listener); }
  onDidClose(listener: Listener): Disposable { return this.register(this.closes, listener); }
  setTimer(callback: () => void): unknown {
    const id = this.nextTimer;
    this.nextTimer += 1;
    this.timerCallbacks.set(id, callback);
    return id;
  }
  clearTimer(timer: unknown): void { this.clearedTimers.add(Number(timer)); }
  reportUnexpected(error: unknown): void { this.unexpected.push(error); }
  emit(listeners: readonly Listener[], document: DiagnosticDocument): void {
    for (const listener of listeners) listener(document);
  }
  runTimer(id: number): void { this.timerCallbacks.get(id)?.(); }
  private register(list: Listener[], listener: Listener): Disposable {
    list.push(listener);
    return { dispose: () => list.splice(list.indexOf(listener), 1) };
  }
}

class FakePublisher implements DiagnosticPublisher {
  readonly published = new Map<string, readonly DocumentDiagnosticSpec[]>();
  readonly deletions: string[] = [];
  set(document: DiagnosticDocument, diagnostics: readonly DocumentDiagnosticSpec[]): void {
    this.published.set(document.uri, diagnostics);
  }
  delete(uri: string): void {
    this.published.delete(uri);
    this.deletions.push(uri);
  }
}

function document(text: string, version: number, uri = "file:///fixture.hson"): DiagnosticDocument {
  return { uri, version, languageId: "hson", fileName: "/fixture.hson", text };
}

const markerDiagnostic = (text: string): readonly DocumentDiagnosticSpec[] => text === "valid"
  ? []
  : [{
      message: text,
      range: { start: 0, end: text.length },
      source: DIAGNOSTIC_SOURCE,
      precision: "fallback",
      related: [],
    }];

check("lifecycle analyzes initially open and newly opened documents", () => {
  const host = new FakeHost();
  const publisher = new FakePublisher();
  const first = document("initial", 1);
  host.documents = [first];
  const controller = start_diagnostics(host, publisher, { produce: (input) => markerDiagnostic(input.text) });
  assert.equal(publisher.published.get(first.uri)?.[0]?.message, "initial");
  const second = document("opened", 1, "file:///opened.hson");
  host.documents.push(second);
  host.emit(host.opens, second);
  assert.equal(publisher.published.get(second.uri)?.[0]?.message, "opened");
  controller.dispose();
});

check("quick changes discard stale versions and the valid edit clears diagnostics", () => {
  const host = new FakeHost();
  const publisher = new FakePublisher();
  const v1 = document("old", 1);
  host.documents = [v1];
  const controller = start_diagnostics(host, publisher, { produce: (input) => markerDiagnostic(input.text) });
  const v2 = document("stale", 2);
  host.documents = [v2];
  host.emit(host.changes, v2);
  const staleTimer = 1;
  const v3 = document("current", 3);
  host.documents = [v3];
  host.emit(host.changes, v3);
  const currentTimer = 2;
  assert.ok(host.clearedTimers.has(staleTimer));
  host.runTimer(staleTimer);
  assert.equal(publisher.published.get(v1.uri)?.[0]?.message, "old");
  host.runTimer(currentTimer);
  assert.equal(publisher.published.get(v1.uri)?.[0]?.message, "current");
  const v4 = document("valid", 4);
  host.documents = [v4];
  host.emit(host.changes, v4);
  host.runTimer(3);
  assert.deepEqual(publisher.published.get(v1.uri), []);
  controller.dispose();
});

check("legacy open-document controller preserves close-clears for trusted runtime diagnostics", () => {
  const host = new FakeHost();
  const publisher = new FakePublisher();
  const value = document("bad", 1);
  host.documents = [value];
  const controller = start_diagnostics(host, publisher, { produce: (input) => markerDiagnostic(input.text) });
  const changed = document("changed", 2);
  host.documents = [changed];
  host.emit(host.changes, changed);
  host.documents = [];
  host.emit(host.closes, changed);
  assert.ok(host.clearedTimers.has(1));
  assert.equal(publisher.published.has(value.uri), false);
  host.runTimer(1);
  assert.equal(publisher.published.has(value.uri), false);
  controller.dispose();
});

check("unsupported transitions and unexpected adapter errors clear stale diagnostics", () => {
  const host = new FakeHost();
  const publisher = new FakePublisher();
  const value = document("bad", 1);
  host.documents = [value];
  const controller = start_diagnostics(host, publisher, {
    produce(input) {
      if (input.text === "throw") throw new Error("unexpected");
      return markerDiagnostic(input.text);
    },
  });
  const thrown = document("throw", 2);
  host.documents = [thrown];
  host.emit(host.changes, thrown);
  host.runTimer(1);
  assert.equal(publisher.published.has(value.uri), false);
  assert.equal(host.unexpected.length, 1);
  const unsupported = { ...document("ignored", 3), languageId: "plaintext" };
  host.documents = [unsupported];
  host.emit(host.changes, unsupported);
  host.runTimer(2);
  assert.equal(publisher.published.has(value.uri), false);
  controller.dispose();
});

check("editor completion uses current same-file Schema and exact partial token ranges", () => {
  const cache = new HsonEditorCompletionCache();
  const complete = (file: string, text: string, version: number, offset: number) => {
    const options: ts.CompilerOptions = { noLib: true, moduleResolution: ts.ModuleResolutionKind.Bundler,
      module: ts.ModuleKind.ESNext, paths: { "hson-live": [resolve(existsSync("dist/index.d.ts") ? "dist/index.d.ts" : "../../dist/index.d.ts")] } };
    const host = ts.createCompilerHost(options);
    const read = host.readFile;
    host.readFile = name => name === file ? text : read(name);
    return cache.complete(file, text, version, offset, ts.createProgram([file], options, host));
  };
  const source = 'import { Hson, type HsonData } from "hson-live"; const S = Hson.schema`<hson:schema:data <root <\'count\' <number> \'color\' <string> \'presentation\' <\'theme\' <string>>>>>`; const x: HsonData<typeof S> = Hson.data`<co`';
  const result = complete("/workspace/completion.ts", source, 1, source.length - 1);
  assert.deepEqual(result.map(entry => entry.candidate.label), ["count", "color"]);
  const parsed = source.replaceAll('HsonData', 'HsonDataValue').replace('Hson.data`', 'Hson.data.parse`');
  assert.deepEqual(complete("/workspace/parsed-completion.ts", parsed, 1, parsed.length - 1).map(entry => entry.candidate.label), ["count", "color"]);
  assert.deepEqual(result[0]?.range, { start: source.length - 3, end: source.length - 1 });
  const nested = source.replace('Hson.data`<co`', 'Hson.data`<presentation <th`');
  assert.deepEqual(complete("/workspace/completion.ts", nested, 2, nested.length - 1).map(entry => entry.candidate.label), ["theme"]);
  const used = source.replace('Hson.data`<co`', 'Hson.data`<count 1 co`');
  assert.deepEqual(complete("/workspace/completion.ts", used, 3, used.length - 1).map(entry => entry.candidate.label), ["color"]);
  const noSchema = 'import { Hson } from "hson-live"; const x = Hson.data`<co`';
  assert.deepEqual(complete("/workspace/no-schema.ts", noSchema, 1, noSchema.length - 1), []);
  const schema = 'import { Hson } from "hson-live"; const S = Hson.schema`<hson:schema:data <root <one`';
  assert.deepEqual(complete("/workspace/schema-completion.ts", schema, 1, schema.length - 1).map(entry => entry.candidate.label), ["oneof"]);
  const interpolated = source.replace('Hson.data`<co`', 'Hson.data`<count ${count} co`');
  assert.deepEqual(complete("/workspace/completion.ts", interpolated, 4, interpolated.indexOf("${count}") + 3), []);
  assert.deepEqual(complete("/workspace/completion.ts", interpolated, 4, interpolated.length - 1).map(entry => entry.candidate.label), ["color"]);
  const partial = source.replace('Hson.data`<co`', 'Hson.data`<color "pre${value}post" co`');
  assert.deepEqual(complete("/workspace/completion.ts", partial, 5, partial.length - 1).map(entry => entry.candidate.label), ["count"]);
  assert.deepEqual(complete("/workspace/completion.ts", partial, 5, partial.indexOf('pre${') + 2), []);
  assert.deepEqual(complete("/workspace/completion.ts", partial, 5, partial.indexOf('}post') + 3), []);
});

check("partial quoted diagnostics preserve CRLF and raw escape expression ranges", () => {
  const prefix = 'import { Hson } from "hson-live/hson";\r\ndeclare const value: string;\r\n';
  for (const body of [
    'Hson.document`\r\n<a title="\\u0041${value}${undefined}suffix"/>`;',
    'Hson.data`\r\n<label "\\u0041${value}${undefined}suffix">`;',
    'Hson.canonical`"\\u0024{literal} %{part} ${value}${undefined}suffix"`;',
    'Hson.document`<a title="pre${Hson.document`<b title="pre${undefined}post"/>`}post"/>`;',
  ]) {
    const text = prefix + body;
    const diagnostics = diagnose(text, "typescript", "/workspace/quoted-source.ts");
    const start = text.indexOf("undefined");
    assert.deepEqual(diagnostics.map(d => ({ code: d.code, range: d.range, precision: d.precision })),
      [{ code: "HSON_QUOTED_INTERPOLATION_STATIC_TYPE", range: { start, end: start + 9 }, precision: "exact" }]);
  }
  for (const body of ['Hson.document`<a title="pre${null}${-0}${false}post"/>`;',
    'Hson.data`<label "pre${null}${-0}${false}post">`;',
    'Hson.document`<p "\\u0024{literal} %{part}${value}suffix"/>`;']) {
    assert.deepEqual(diagnose(prefix + body, "typescript", "/workspace/quoted-source.ts"), []);
  }
});

check("literal escape failures survive opaque partial quoted slots with exact host points", () => {
  for (const eol of ["\n", "\r\n"]) {
    const prefix = 'import { Hson } from "hson-live/hson";' + eol + 'declare const v: string;' + eol;
    for (const body of [
      'Hson.document`<a title="pre${v}\\q"/>`;',
      'Hson.document`<p "pre${v}\\q"/>`;',
      'Hson.data`<label "pre${v}\\q">`;',
      'Hson.canonical`"pre${v}\\q"`;',
      'Hson.document`<a title="\\u0041\\\\${v}\\q"/>`;',
      'Hson.document`<p "pre${v}' + eol + '\\q"/>`;',
      'Hson.data`"\\q${v}"`;',
    ]) {
      const text = prefix + body;
      const start = text.lastIndexOf('\\q');
      const diagnostics = diagnose(text, "typescript", "/workspace/literal-escape.ts");
      assert.deepEqual(diagnostics.map(d => ({ code: d.code, range: d.range, precision: d.precision })),
        [{ code: "invalid-json-escape", range: { start, end: start + 1 }, precision: "point" }], body);
    }
    for (const body of [
      'Hson.document`<a title="pre${v}\\\\q"/>`;',
      'Hson.document`<p "pre${v}\\u0041"/>`;',
      'Hson.data`<label "pre${"\\\\q"}post">`;',
    ]) assert.deepEqual(diagnose(prefix + body, "typescript", "/workspace/literal-escape.ts"), []);
  }
  assert.throws(() => Hson.document`<a title="pre${"v"}\q"/>`,
    (error: unknown) => error instanceof TransformError && error.code === "invalid-json-escape");
});

check("static interpolation diagnostics report position failures without inferring branded source", () => {
  const prefix = 'import { Hson, type HsonDataValue, type HsonDocument, type HsonCanonical } from "hson-live"; const S = Hson.schema`<hson:schema:data <root <\'value\' <string>>>>`; const D = Hson.schema`<hson:schema:document any>`; const data: HsonDataValue<typeof S> = Hson.data.parse`<value "x">`; const document: HsonDocument<typeof D> = D.certify(Hson.document`<main/>`); const plain: string = "<main/>"; declare const canonical: HsonCanonical; ';
  const codes = (body: string) => diagnose(prefix + body, "typescript", "/workspace/interpolation.ts").map(d => d.code).filter(code => code?.includes("STATIC_TYPE") || code?.includes("DATA_IN_DOCUMENT") || code?.includes("DOCUMENT_IN_DATA"));
  assert.deepEqual(codes('Hson.document`<main ${data}/>`;'), ["HSON_INTERPOLATION_DOCUMENT_STATIC_TYPE"]);
  assert.deepEqual(codes('Hson.document`<main ${data.toHson()}/>`;'), []);
  assert.deepEqual(codes('Hson.data`<value ${Hson.data`<a 1>`}>`;'), []);
  assert.deepEqual(codes('Hson.data`<value ${Hson.data.parse`<a 1>`}>`;'), ["HSON_INTERPOLATION_DATA_STATIC_TYPE"]);
  assert.deepEqual(codes('Hson.data.parse`<value ${Hson.data`<a 1>`}>`;'), []);
  assert.deepEqual(codes('Hson.data.parse`<value ${Hson.data.parse("true")}>`;'), ["HSON_INTERPOLATION_DATA_STATIC_TYPE"]);
  const mismatchSource = prefix + 'Hson.document`<main ${123}/>`;';
  const mismatch = diagnose(mismatchSource, "typescript", "/workspace/interpolation.ts").find(d => d.code === "HSON_INTERPOLATION_DOCUMENT_STATIC_TYPE");
  assert.deepEqual(mismatch?.range, { start: mismatchSource.lastIndexOf("${123}") + 2, end: mismatchSource.lastIndexOf("${123}") + 5 });
  assert.deepEqual(codes('Hson.data`<value ${document}>`;'), []);
  assert.deepEqual(codes('Hson.document`<main ${document}/>`;'), []);
  assert.deepEqual(codes('Hson.document`<main ${undefined}/>`;'), []);
  assert.deepEqual(codes('Hson.data`<value ${data}>`;'), ["HSON_INTERPOLATION_DATA_STATIC_TYPE"]);
  assert.deepEqual(codes('Hson.data`<value ${data.toHson()}>`;'), []);
  assert.deepEqual(codes('Hson.document`<main ${plain}/>`;'), []);
  assert.deepEqual(codes('Hson.document`<main ${canonical}/>`;'), []);
  assert.deepEqual(codes('Hson.document`<main "${data}"/>`;'), ["HSON_QUOTED_INTERPOLATION_STATIC_TYPE"]);
  assert.deepEqual(codes('Hson.document`<main "${123}"/>`;'), []);
  assert.deepEqual(codes('Hson.document`<main ${123}/>`;'), ["HSON_INTERPOLATION_DOCUMENT_STATIC_TYPE"]);
  assert.deepEqual(codes('Hson.document`<main ${true}/>`;'), ["HSON_INTERPOLATION_DOCUMENT_STATIC_TYPE"]);
  assert.deepEqual(codes('Hson.document`<main ${null}/>`;'), ["HSON_INTERPOLATION_DOCUMENT_STATIC_TYPE"]);
  assert.deepEqual(codes('Hson.data`<value ${123}>`;'), []);
  assert.deepEqual(codes('Hson.data`<value ${false}>`;'), []);
  assert.deepEqual(codes('Hson.data`<value ${null}>`;'), []);
  assert.deepEqual(codes('Hson.canonical`${123}`;'), []);
  assert.deepEqual(codes('Hson.canonical`"${null}"`;'), []);
  assert.deepEqual(codes('Hson.canonical`${{}}`;'), ["HSON_INTERPOLATION_CANONICAL_STATIC_TYPE"]);
  assert.deepEqual(codes('Hson.canonical`<main ${123}/>`;'), ["HSON_INTERPOLATION_DOCUMENT_STATIC_TYPE"]);
  assert.deepEqual(codes('Hson.document`"${{}}"`;'), ["HSON_QUOTED_INTERPOLATION_STATIC_TYPE"]);
  assert.deepEqual(codes('Hson.data`<value ${{ a: 1 }}> `;'), ["HSON_INTERPOLATION_DATA_STATIC_TYPE"]);
  assert.deepEqual(codes('Hson.document`<main ${[1, 2]}/>`;'), ["HSON_INTERPOLATION_DOCUMENT_STATIC_TYPE"]);
  assert.deepEqual(codes('Hson.data`<value ${new String("x")}>`;'), ["HSON_INTERPOLATION_DATA_STATIC_TYPE"]);
});

check("Canonical static diagnostics accept string candidates and reject object candidates in whole slots", () => {
  const prefix = 'import { Hson, type HsonCanonical, type HsonDataValue, type HsonDocument } from "hson-live"; declare const dynamicString: string; declare const canonical: HsonCanonical; declare const data: HsonDataValue; declare const document: HsonDocument; ';
  const codes = (body: string) => diagnose(prefix + body, "typescript", "/workspace/canonical-candidates.ts").map(diagnostic => diagnostic.code);
  for (const candidate of ["dynamicString", "canonical", "data.toHson()", "document", '"37"', "37", "true", "null"]) {
    assert.deepEqual(codes('Hson.canonical`${' + candidate + '}`;'), []);
    assert.deepEqual(codes('Hson.canonical`"${' + candidate + '}"`;'), []);
  }
  // These are intentional rejection cases in the public entrypoint fixture.
  // TypeScript consumes the fixture's @ts-expect-error comments; Hson does not.
  for (const candidate of ["data", "{}", "[]", "() => {}"]) {
    assert.deepEqual(codes('// @ts-expect-error\nHson.canonical`${' + candidate + '}`;'), ["HSON_INTERPOLATION_CANONICAL_STATIC_TYPE"]);
    assert.deepEqual(codes('Hson.canonical`"${' + candidate + '}"`;'), ["HSON_QUOTED_INTERPOLATION_STATIC_TYPE"]);
  }
  assert.deepEqual(codes('Hson.canonical`"prefix${dynamicString}"`;'), []);
  assert.deepEqual(codes('Hson.canonical`"${dynamicString}${canonical}"`;'), []);
});

check("unsupported primitive candidates use context-specific diagnostics through literals, bindings, and aliases", () => {
  const prefix = 'import { Hson } from "hson-live"; const u = undefined; const b = 1n; declare const Symbol: (description?: string) => symbol; const s = Symbol(); declare const maybeBigint: bigint; declare const maybeSymbol: symbol; declare const uniqueSymbol: unique symbol; type U = undefined; type B = bigint; type S = symbol; type BL = -1n; declare const aliasU: U; declare const aliasB: B; declare const aliasS: S; declare const literalB: BL; ';
  const codes = (body: string) => diagnose(prefix + body, "typescript", "/workspace/unsupported-primitives.ts").map(diagnostic => diagnostic.code);
  const undefinedCandidates = ["undefined", "u", "aliasU"];
  const unsupportedCandidates = ["1n", "-1n", "b", "s", "maybeBigint", "maybeSymbol", "uniqueSymbol", "aliasB", "aliasS", "literalB"];
  for (const candidate of [...undefinedCandidates, ...unsupportedCandidates]) {
    assert.deepEqual(codes('Hson.canonical`${' + candidate + '}`;'), ["HSON_INTERPOLATION_CANONICAL_STATIC_TYPE"]);
    assert.deepEqual(codes('Hson.data`${' + candidate + '}`;'), ["HSON_INTERPOLATION_DATA_STATIC_TYPE"]);
    assert.deepEqual(codes('Hson.document`<main ${' + candidate + '}/>`;'),
      undefinedCandidates.includes(candidate) ? [] : ["HSON_INTERPOLATION_DOCUMENT_STATIC_TYPE"]);
  }
  // Shared compatibility tests cover the family/context matrix; integrate one
  // representative of each family through every tag's quoted-slot path.
  for (const tag of ["canonical", "data", "document"]) {
    for (const candidate of ["u", "b", "s"]) {
      assert.deepEqual(codes('Hson.' + tag + '`"${' + candidate + '}"`;'), ["HSON_QUOTED_INTERPOLATION_STATIC_TYPE"]);
    }
    assert.deepEqual(codes('Hson.' + tag + '`"x${u}"`;'), ["HSON_QUOTED_INTERPOLATION_STATIC_TYPE"]);
    assert.deepEqual(codes('Hson.' + tag + '`"${b}${s}"`;'), ["HSON_QUOTED_INTERPOLATION_STATIC_TYPE", "HSON_QUOTED_INTERPOLATION_STATIC_TYPE"]);
  }
  assert.deepEqual(codes('Hson.canonical`<main ${u}/>`;'), ["HSON_INTERPOLATION_DOCUMENT_STATIC_TYPE"]);
  assert.deepEqual(codes('Hson.canonical`<value ${u}>`;'), ["HSON_INTERPOLATION_DATA_STATIC_TYPE"]);
  assert.deepEqual(codes('Hson.document`<main attr=${u}/>`;'), ["HSON_INTERPOLATION_POSITION_INVALID"]);
});

check("mixed candidate unions and unavailable type evidence remain conservative", () => {
  const prefix = 'import { Hson } from "hson-live"; type OptionalBigint = bigint | undefined; type OptionalString = string | undefined; declare const aliasOptionalBigint: OptionalBigint; declare const aliasOptionalString: OptionalString; declare const opaque: unknown; declare const unchecked: any; declare const unreachable: never; ';
  const codes = (body: string) => diagnose(prefix + body, "typescript", "/workspace/candidate-unions.ts").map(diagnostic => diagnostic.code);
  for (const type of ["string | undefined", "number | undefined", "string | bigint", "string | symbol", "bigint | symbol", "bigint | undefined"]) {
    const declaration = 'declare const candidate: ' + type + '; ';
    for (const tag of ["canonical", "data", "document"]) {
      assert.deepEqual(codes(declaration + 'Hson.' + tag + '`${candidate}`;'), []);
      assert.deepEqual(codes(declaration + 'Hson.' + tag + '`"${candidate}"`;'), []);
    }
  }
  for (const candidate of ["aliasOptionalBigint", "aliasOptionalString", "opaque", "unchecked", "unreachable"]) {
    assert.deepEqual(codes('Hson.canonical`${' + candidate + '}`;'), []);
    assert.deepEqual(codes('Hson.document`"${' + candidate + '}"`;'), []);
  }
  assert.deepEqual(codes('declare const candidate: 1n | 2n; Hson.canonical`${candidate}`;'), ["HSON_INTERPOLATION_CANONICAL_STATIC_TYPE"]);
  assert.deepEqual(codes('type B = bigint; declare const candidate: B | B; Hson.canonical`${candidate}`;'), ["HSON_INTERPOLATION_CANONICAL_STATIC_TYPE"]);
  assert.deepEqual(codes('function f(undefined: string) { Hson.canonical`${undefined}`; }'), []);
  assert.deepEqual(codes('const Symbol = () => "37"; const s = Symbol(); Hson.canonical`${s}`;'), []);
  // The isolated source program has no standard library. An unresolved Symbol
  // call provides no semantic return type, so it cannot prove incompatibility.
  assert.deepEqual(codes('const s = Symbol(); Hson.canonical`${s}`;'), []);
});

check("mutable bindings use current checker evidence while immutable primitive aliases remain provable", () => {
  const prefix = 'import { Hson } from "hson-live"; ';
  const codes = (body: string) => diagnose(prefix + body, "typescript", "/workspace/mutable-candidates.ts").map(diagnostic => diagnostic.code);
  for (const binding of ["let", "var"]) {
    const reassigned = binding + ' x = undefined; x = "37"; ';
    assert.deepEqual(codes(reassigned + 'Hson.canonical`${x}`;'), []);
    assert.deepEqual(codes(reassigned + 'const y = x; Hson.canonical`${y}`;'), []);
    assert.deepEqual(codes(reassigned + 'Hson.document`"${x}"`;'), []);
  }
  assert.deepEqual(codes('const x = undefined; Hson.canonical`${x}`;'), ["HSON_INTERPOLATION_CANONICAL_STATIC_TYPE"]);
  for (const declaration of ["const x = undefined;", "const x = 1n;", "declare const x: symbol;"]) {
    assert.deepEqual(codes(declaration + 'const y = x; const z = y; Hson.canonical`${z}`;'), ["HSON_INTERPOLATION_CANONICAL_STATIC_TYPE"]);
  }
});

check("resolved callable and generic aliases retain their concrete candidate families", () => {
  const prefix = 'import { Hson } from "hson-live"; type Id<T> = T; ';
  const codes = (body: string) => diagnose(prefix + body, "typescript", "/workspace/resolved-aliases.ts").map(diagnostic => diagnostic.code);
  const invalidDeclarations = [
    "type F = () => void; declare const candidate: F;",
    "type F = new () => object; declare const candidate: F;",
    "type F = true extends true ? {} : string; declare const candidate: F;",
    "declare const candidate: Id<bigint>;",
    "declare const candidate: Id<symbol>;",
  ];
  for (const declaration of invalidDeclarations) {
    for (const tag of ["canonical", "data", "document"]) {
      const code = tag === "canonical" ? "HSON_INTERPOLATION_CANONICAL_STATIC_TYPE"
        : tag === "data" ? "HSON_INTERPOLATION_DATA_STATIC_TYPE" : "HSON_INTERPOLATION_DOCUMENT_STATIC_TYPE";
      assert.deepEqual(codes(declaration + 'Hson.' + tag + '`${candidate}`;'), [code]);
      assert.deepEqual(codes(declaration + 'Hson.' + tag + '`"${candidate}"`;'), ["HSON_QUOTED_INTERPOLATION_STATIC_TYPE"]);
    }
  }
  const undefinedAlias = "declare const candidate: Id<undefined>; ";
  assert.deepEqual(codes(undefinedAlias + 'Hson.canonical`${candidate}`;'), ["HSON_INTERPOLATION_CANONICAL_STATIC_TYPE"]);
  assert.deepEqual(codes(undefinedAlias + 'Hson.data`${candidate}`;'), ["HSON_INTERPOLATION_DATA_STATIC_TYPE"]);
  assert.deepEqual(codes(undefinedAlias + 'Hson.document`<main ${candidate}/>`;'), []);
  assert.deepEqual(codes(undefinedAlias + 'Hson.document`${candidate}`;'), []);
  assert.deepEqual(codes(undefinedAlias + 'Hson.document`"${candidate}"`;'), ["HSON_QUOTED_INTERPOLATION_STATIC_TYPE"]);
  for (const type of ["any", "unknown", "never", "string"]) {
    assert.deepEqual(codes('declare const candidate: Id<' + type + '>; Hson.canonical`${candidate}`;'), []);
  }
});

check("same-family semantic return unions classify while mixed nullable evidence remains conservative", () => {
  const prefix = 'import { Hson } from "hson-live"; declare const uniqueSymbol: unique symbol; ';
  const codes = (body: string) => diagnose(prefix + body, "typescript", "/workspace/semantic-unions.ts").map(diagnostic => diagnostic.code);
  for (const type of ["1n | 2n", "symbol | typeof uniqueSymbol"]) {
    const declaration = 'declare function candidate(): ' + type + '; ';
    assert.deepEqual(codes(declaration + 'Hson.canonical`${candidate()}`;'), ["HSON_INTERPOLATION_CANONICAL_STATIC_TYPE"]);
    assert.deepEqual(codes(declaration + 'Hson.document`"${candidate()}"`;'), ["HSON_QUOTED_INTERPOLATION_STATIC_TYPE"]);
  }
  for (const type of ["string | bigint", "string | undefined", "bigint | symbol", "bigint | undefined", "any", "unknown", "never"]) {
    const declaration = 'declare function candidate(): ' + type + '; ';
    for (const tag of ["canonical", "data", "document"]) {
      assert.deepEqual(codes(declaration + 'Hson.' + tag + '`${candidate()}`;'), []);
      assert.deepEqual(codes(declaration + 'Hson.' + tag + '`"${candidate()}"`;'), []);
    }
  }
  // Generic instantiation must preserve absence even through another alias.
  const nullable = 'type Optional<T> = T | undefined; type B = Optional<bigint>; declare const candidate: B; ';
  assert.deepEqual(codes(nullable + 'Hson.canonical`${candidate}`;'), []);
  assert.deepEqual(codes(nullable + 'Hson.document`"${candidate}"`;'), []);
});

check("positional failures suppress only their own candidate diagnostics", () => {
  const prefix = 'import { Hson } from "hson-live"; declare const s: string; ';
  const diagnostics = (body: string) => diagnose(prefix + body, "typescript", "/workspace/independent-slots.ts");
  const canonical = diagnostics('Hson.canonical`${{}} "prefix${s}"`;');
  assert.deepEqual(canonical.map(diagnostic => diagnostic.code), ["HSON_INTERPOLATION_CANONICAL_STATIC_TYPE"]);
  const document = diagnostics('Hson.document`<main ${1n} "prefix${s}"/>`;');
  assert.deepEqual(document.map(diagnostic => diagnostic.code), ["HSON_INTERPOLATION_DOCUMENT_STATIC_TYPE"]);
  assert.deepEqual(diagnostics('Hson.document`<main ${1n}/><other attr=${s}/>`;').map(diagnostic => diagnostic.code),
    ["HSON_INTERPOLATION_POSITION_INVALID", "HSON_INTERPOLATION_DOCUMENT_STATIC_TYPE"]);
  for (const tag of ["canonical", "data", "document"]) {
    assert.deepEqual(diagnostics('Hson.' + tag + '`"${1n}${undefined}"`;').map(diagnostic => diagnostic.code), ["HSON_QUOTED_INTERPOLATION_STATIC_TYPE", "HSON_QUOTED_INTERPOLATION_STATIC_TYPE"]);
  }
});

check("role recovery diagnoses independent later slots at their exact host ranges", () => {
  const prefix = 'import { Hson } from "hson-live"; declare const s: string; declare const t: string; declare const valid: string; ';
  const quoted = "HSON_QUOTED_INTERPOLATION_STATIC_TYPE";
  const candidate = "HSON_INTERPOLATION_DOCUMENT_STATIC_TYPE";
  const cases: readonly { body: string; expected: readonly [string, string][] }[] = [
    { body: 'Hson.document`<main "prefix${s}" ${1n}/>`;', expected: [[candidate, "1n"]] },
    { body: 'Hson.document`<main ${1n} "prefix${s}"/>`;', expected: [[candidate, "1n"]] },
    { body: 'Hson.document`<main ${1n} "prefix${s}" ${2n}/>`;', expected: [[candidate, "1n"], [candidate, "2n"]] },
    { body: 'Hson.document`<main "prefix${s}" "other${t}" ${1n}/>`;', expected: [[candidate, "1n"]] },
    { body: 'Hson.document`<main ${valid} "prefix${s}" "${valid}" ${valid} ${1n} "other${t}" ${valid}/>`;', expected: [[candidate, "1n"]] },
    { body: 'Hson.document`<main "${s}suffix" ${1n}/>`;', expected: [[candidate, "1n"]] },
    { body: 'Hson.document`<main "${1n}${undefined}" ${2n}/>`;', expected: [[quoted, "1n"], [quoted, "undefined"], [candidate, "2n"]] },
    { body: 'Hson.document`<main title="prefix${s}" ${1n}/>`;', expected: [[candidate, "1n"]] },
    { body: 'Hson.document`<main attr=${s}/><other ${1n}/>`;', expected: [["HSON_INTERPOLATION_POSITION_INVALID", "${s}"], [candidate, "1n"]] },
  ];
  for (const { body, expected } of cases) {
    const text = prefix + body;
    const diagnostics = diagnose(text, "typescript", "/workspace/recovered-slots.ts");
    assert.deepEqual(diagnostics.map(diagnostic => ({ code: diagnostic.code, range: diagnostic.range, precision: diagnostic.precision })),
      expected.map(([code, expression]) => {
        const start = text.indexOf(expression);
        assert.notEqual(start, -1);
        return { code, range: { start, end: start + expression.length }, precision: "exact" };
      }), body);
  }
});

check("role recovery leaves malformed public authoring templates rejected", () => {
  const value = "text";
  const invalid = (error: unknown) => error instanceof TransformError && error.code === "HSON_INTERPOLATION_CANDIDATE_INVALID";
  assert.throws(() => Hson.document`<main "prefix${value}" ${value}/>`, invalid);
  assert.throws(() => Hson.document`<main ${value} "prefix${value}"/>`, invalid);
  assert.throws(() => Hson.document`<main ${value} "prefix${value}" ${value}/>`, invalid);
  assert.throws(() => Hson.document`<main "prefix${value}" "other${value}" ${value}/>`, invalid);
  assert.throws(() => Hson.document`<main title="prefix${value}" ${value}/>`, invalid);
  assert.throws(() => Hson.document`<main attr=${value}/><other ${value}/>`,
    (error: unknown) => error instanceof TransformError && error.code === "HSON_INTERPOLATION_POSITION_INVALID");
});

check("role discovery respects original structural evidence and retains only observed candidates", () => {
  const prefix = 'import { Hson } from "hson-live"; declare const s: string; ';
  const text = prefix + 'Hson.document`<main "prefix${s}" <x ${37}> ${2n}/>`;';
  const diagnostics = diagnose(text, "typescript", "/workspace/original-structure.ts");
  assert.deepEqual(diagnostics.map(diagnostic => diagnostic.code), ["HSON_STRUCTURAL_MODE_CROSSING"]);

  const observed = prefix + 'Hson.document`<main ${1n} "${s}" <x ${37}> ${2n}/>`;';
  const retained = diagnose(observed, "typescript", "/workspace/partial-evidence.ts");
  assert.deepEqual(retained.map(diagnostic => diagnostic.code), ["HSON_STRUCTURAL_MODE_CROSSING", "HSON_INTERPOLATION_DOCUMENT_STATIC_TYPE"]);
  assert.deepEqual(retained.filter(diagnostic => diagnostic.code === "HSON_INTERPOLATION_DOCUMENT_STATIC_TYPE").map(diagnostic => diagnostic.range),
    [{ start: observed.indexOf("1n"), end: observed.indexOf("1n") + 2 }]);

  const value = "37";
  assert.throws(() => Hson.document`<main "prefix${value}" <x ${value}> ${value}/>`,
    (error: unknown) => error instanceof TransformError && error.code === "HSON_STRUCTURAL_MODE_CROSSING");
});

check("coincident quoted slots stay unknown despite later malformed source and high slot counts", () => {
  const prefix = 'import { Hson } from "hson-live"; declare const s: string; ';
  for (const count of [3, 257]) {
    const body = '<main "prefix${s}" ' + '${s} '.repeat(count - 3) + '"${1n}${undefined}" "unfinished/>';
    assert.deepEqual(diagnose(prefix + 'Hson.document`' + body + '`;', "typescript", "/workspace/coincident-slots.ts"), []);
  }
  const resumed = prefix + 'Hson.document`<main "prefix${s}" ' + '${s} '.repeat(255) + '${1n}/>`;';
  const diagnostics = diagnose(resumed, "typescript", "/workspace/high-slot-count.ts");
  assert.deepEqual(diagnostics.map(diagnostic => diagnostic.code), ["HSON_INTERPOLATION_DOCUMENT_STATIC_TYPE"]);
  assert.deepEqual(diagnostics[0]?.range, { start: resumed.indexOf("1n"), end: resumed.indexOf("1n") + 2 });
});

check("inferred Data carriers require serialization while source qualification stays at runtime", () => {
  const prefix = 'import { Hson } from "hson-live"; ';
  const familyCodes = (body: string) => diagnose(prefix + body, "typescript", "/workspace/inferred.ts")
    .map(diagnostic => diagnostic.code)
    .filter(code => code?.includes("STATIC_TYPE") || code === "HSON_INTERPOLATION_DATA_IN_DOCUMENT" || code === "HSON_INTERPOLATION_DOCUMENT_IN_DATA");
  for (const [body, code] of [
    ['const data = Hson.data.parse`<x 1>`; Hson.document`<main ${data}/>`;', "HSON_INTERPOLATION_DOCUMENT_STATIC_TYPE"],
    ['const data = Hson.data.parse`<x 1>`; Hson.data.parse`<x ${data}>`;', "HSON_INTERPOLATION_DATA_STATIC_TYPE"],
    ['const data = Hson.data.parse`"hello"`; Hson.document`${data}`;', "HSON_INTERPOLATION_DOCUMENT_STATIC_TYPE"],
    ['const data = Hson.data.parse`<x 1>`; Hson.document`<p "${data}"/>`;', "HSON_QUOTED_INTERPOLATION_STATIC_TYPE"],
    ['const data = Hson.data.parse`<main "">`; Hson.document`<html <head/> ${data}/>`;', "HSON_INTERPOLATION_DOCUMENT_STATIC_TYPE"],
    ['const data = Hson.data.parse`<main "">`; const route = "/"; Hson.document`<html <head <style "a>b"/> /> ${data} <body <iframe src=${route} title="Pulse"/> /> />`;', "HSON_INTERPOLATION_DOCUMENT_STATIC_TYPE"],
  ] as const) {
    assert.deepEqual(familyCodes(body), [code]);
    assert.deepEqual(familyCodes(body.replaceAll('${data}', '${data.toHson()}')), []);
  }
  assert.deepEqual(familyCodes('const doc = Hson.document`<main/>`; Hson.data`<x ${doc}>`;'), []);
  assert.deepEqual(familyCodes('const doc = Hson.document`<main/>`; Hson.document`<body ${doc}/>`;'), []);
  assert.deepEqual(familyCodes('const doc = Hson.document`"hello"`; Hson.data`${doc}`;'), []);
  assert.deepEqual(familyCodes('const source: string = "<main/>"; Hson.document`${source}`;'), []);
});

check("authored QUAD syntax diagnostics are distinct from canonical producer proof", () => {
  const text = 'import { Hson } from "hson-live"; Hson.document`<nav @:navigation <a @:next/>/>`;';
  assert.deepEqual(diagnose(text, "typescript", "/workspace/source.ts"), []);
  const source = discover_hson_tagged_templates("/workspace/source.ts", text).sources[0]!;
  assert.equal(admit_hson_tagged_source(source), '<nav @:navigation <a @:next/>/>');
  for (const body of ['<main @:bad-name/>', '<main @:same <p @:same/>/>', '<main @:valid @000000001/>', '<script @:valid/>']) {
    const invalid = text.slice(0, text.indexOf('`') + 1) + body + '`;';
    assert.equal(diagnose(invalid, "typescript", "/workspace/source.ts").length, 1);
    if (!body.includes('@:same')) assert.throws(() => admit_hson_tagged_source(discover_hson_tagged_templates("/workspace/source.ts", invalid).sources[0]!));
  }
});

check("QUAD and portable-QUID errors around slots retain literal positions and related declarations", () => {
  const prefix = 'import { Hson } from "hson-live";\r\ndeclare const value: string;\r\nHson.document`';
  for (const [body, code, occurrence] of [
    ['<main @: "${value}"/>', 'HSON_LIBRARY_QUAD_INVALID', '@:'],
    ['<main @:bad-name "${value}"/>', 'HSON_LIBRARY_QUAD_INVALID', '@:bad-name'],
    ['<main "${value}"\r\n <p @:bad-name/>/>', 'HSON_LIBRARY_QUAD_INVALID', '@:bad-name'],
    ['<main @:first @:second "${value}"/>', 'HSON_LIBRARY_QUAD_DUPLICATE', '@:second'],
    ['<main @000000001 "${value}"/>', 'PORTABLE_RUNTIME_QUID_FORBIDDEN', '@000000001'],
    ['<main "😀" "${value}" <p @000000001/>/>', 'PORTABLE_RUNTIME_QUID_FORBIDDEN', '@000000001'],
  ]) {
    const text = prefix + body + '`;';
    const diagnostics = diagnose(text, "typescript", "/workspace/source.ts");
    assert.equal(diagnostics.length, 1, body);
    assert.equal(diagnostics[0]?.code, code, body);
    assert.deepEqual(diagnostics[0]?.range, { start: text.indexOf(occurrence!), end: text.indexOf(occurrence!) + 1 });
    if (code === 'HSON_LIBRARY_QUAD_DUPLICATE') assert.deepEqual(diagnostics[0]?.related[0]?.range,
      { start: text.indexOf('@:first'), end: text.indexOf('@:first') + 1 });
  }
  assert.deepEqual(diagnose(prefix + '<main @:main "${value}" <p @:child/>/>`;', "typescript", "/workspace/source.ts"), []);
  assert.equal(diagnose(prefix + '<main @:${value}/>`;', "typescript", "/workspace/source.ts")[0]?.code,
    'HSON_INTERPOLATION_POSITION_INVALID');
  assert.equal(diagnose(prefix + '<main @:main ${42}/>`;', "typescript", "/workspace/source.ts")[0]?.code,
    'HSON_INTERPOLATION_DOCUMENT_STATIC_TYPE');
});

check("literal QUAD duplicates retain primary and related positions across quoted and structural holes", () => {
  const prefix = 'import { Hson } from "hson-live/hson";\r\nconst text = "body";\r\ndeclare const fragment: string;\r\nHson.document`\r\n';
  for (const body of [
    '<main @:same "${text}"\r\n  <p @:same/>\r\n/>',
    '<main @:same ${fragment}\r\n  <p @:same/>\r\n/>',
    '<main @:same "body"\r\n  <p @:same/>\r\n/>',
    '<main "😀" ${fragment}\r\n <p @:same/> "${text}" <aside @:distinct/> ${fragment} <p @:same/>/>',
    '<main @:same "${(() => {\r\n return text;\r\n})()}" <p @:same/>/>',
  ]) {
    const text = prefix + body + '`;';
    const issues = diagnose(text, "typescript", "/workspace/quad.ts");
    assert.equal(issues.length, 1, body);
    assert.equal(issues[0]?.code, "HSON_LIBRARY_QUAD_DUPLICATE", body);
    assert.equal(issues[0]?.precision, "point");
    assert.deepEqual(issues[0]?.range, { start: text.lastIndexOf("@:same"), end: text.lastIndexOf("@:same") + 1 });
    assert.deepEqual(issues[0]?.related, [{ message: "Related Hson source (first-declaration).",
      range: { start: text.indexOf("@:same"), end: text.indexOf("@:same") + 1 } }]);
  }
});

check("literal QUAD diagnostics keep each first declaration across multiple opaque slots", () => {
  const text = 'import { Hson } from "hson-live/hson"; declare const unknown: string;\n'
    + 'Hson.document`<main @:one ${unknown} <p @:two/> "${unknown}" <p @:one/> ${unknown} <p @:two/> <p @:one/>/>`;';
  const issues = diagnose(text, "typescript", "/workspace/quad.ts");
  assert.equal(issues.length, 3);
  for (const [index, name] of ["one", "two", "one"].entries()) {
    const first = text.indexOf(`@:${name}`);
    const duplicate = index === 2 ? text.lastIndexOf(`@:${name}`) : text.indexOf(`@:${name}`, first + 1);
    assert.equal(issues[index]?.code, "HSON_LIBRARY_QUAD_DUPLICATE");
    assert.deepEqual(issues[index]?.range, { start: duplicate, end: duplicate + 1 });
    assert.deepEqual(issues[index]?.related[0]?.range, { start: first, end: first + 1 });
  }
});

check("unfinished interpolation retains only scanner-observed literal duplicate evidence", () => {
  const prefix = 'import { Hson } from "hson-live/hson";\r\nHson.document`';
  for (const body of [
    '<main @:same "${}" <p @:same/>/>`;',
    '<main @:same ${value.} <p @:same/>/>`;',
    '<main @:same ${value} <p @:same/> ${value.',
    '<main @:same <p @:same ${',
    '<main @:same "${value}" <p @:same/>',
  ]) {
    const text = prefix + body;
    // Recovery does not broaden authoritative discovery, even for parseable literals.
    assert.deepEqual(discover_hson_tagged_templates("/workspace/quad.ts", text), { sources: [], interpolated: [], incompleteEvents: [], incompleteSchemas: [], incompleteQueries: [], incompleteContainers: [] });
    const issues = diagnose(text, "typescript", "/workspace/quad.ts");
    assert.equal(issues.length, 1, body);
    assert.equal(issues[0]?.code, "HSON_LIBRARY_QUAD_DUPLICATE", body);
    assert.equal(issues[0]?.range.start, text.lastIndexOf("@:same"));
    assert.equal(issues[0]?.related[0]?.range.start, text.indexOf("@:same"));
  }
  for (const body of [
    '<main @:same ${value.} <p @:other/>/>`;',
    '<main @:same ${"<p @:same/>"}/>;',
  ]) assert.deepEqual(diagnose(prefix + body, "typescript", "/workspace/quad.ts"), []);
  const local = prefix.replace('"hson-live/hson"', '"other"') + '<main @:same ${} <p @:same/>/>`;';
  assert.deepEqual(diagnose(local, "typescript", "/workspace/quad.ts"), []);
});

check("opaque values and separate templates cannot invent or share literal QUAD names", () => {
  const prefix = 'import { Hson } from "hson-live/hson"; declare const unknown: string;\n';
  for (const body of [
    'Hson.document`<main @:one ${unknown} <p @:two/> "${unknown}" <p @:three/>/>`;',
    'Hson.document`<main @:same ${"<p @:same/>"}/>`;',
    'Hson.document`<main @:same ${Hson.document`<p @:same/>`}/>`;',
    'Hson.document`<main @:same ${unknown}/>`; Hson.document`<p @:same "${unknown}"/>`;',
    'Hson.document`<main @:same "literal @:same" "${unknown}"/>`;',
  ]) assert.deepEqual(diagnose(prefix + body, "typescript", "/workspace/quad.ts"), [], body);
});

check("editing a duplicate name clears the production published diagnostic and related location", () => {
  const host = new FakeHost(), publisher = new FakePublisher();
  const text = 'import { Hson } from "hson-live/hson"; const text="body"; Hson.document`<main @:same "${text}" <p @:same/>/>`;';
  const first: DiagnosticDocument = { uri: "file:///quad.ts", fileName: "/quad.ts", languageId: "typescript", version: 1, text };
  host.documents = [first];
  const controller = start_diagnostics(host, publisher);
  assert.equal(publisher.published.get(first.uri)?.[0]?.code, "HSON_LIBRARY_QUAD_DUPLICATE");
  assert.equal(publisher.published.get(first.uri)?.[0]?.related.length, 1);
  const edited = { ...first, version: 2, text: text.replace("<p @:same", "<p @:other") };
  host.documents = [edited]; host.emit(host.changes, edited); host.runTimer(1);
  assert.deepEqual(publisher.published.get(first.uri), []);
  assert.deepEqual(host.unexpected, []);
  controller.dispose();
});

check("standalone Document admission is explicit, with authored QUAD diagnostics and strict canonical identities", () => {
  const badPart = '<p hson:part num:x=^{missing}/>';
  const partSource = 'import { Hson } from "hson-live/hson";\r\n// 🧪\r\nHson.part`' + badPart + '`;';
  const mixed = (text: string) => produce_document_diagnostics({
    languageId: "hson", fileName: "scratch.hson", text, mixedScratchpad: true,
  });
  const badPartText = '"🧭"\r\n' + badPart;
  const [taggedPartIssue] = diagnoseEvent(partSource);
  const [mixedPartIssue] = mixed(badPartText);
  assert.match(taggedPartIssue?.message ?? "", /Missing Part local declaration "missing"/);
  assert.equal(mixedPartIssue?.message, taggedPartIssue?.message);
  assert.equal(badPartText.slice(mixedPartIssue?.range.start, mixedPartIssue?.range.end), badPart);
  assert.throws(() => Hson.part`<p hson:part num:x=^{missing}/>`, /Missing Part local declaration "missing"/);
  assert.deepEqual(mixed(badPartText.replace('^{missing}', '%{value}')), []);
  assert.deepEqual(mixed('<hson-part lib:at=notInThisScratchpad/>'), []);

  const nested = '<div hson:part <button event:e={<hson:event on:pointer:move :bad:num=^{pointer.invalid}>}/>/>';
  const revision = mixed_source_revision(nested);
  const source = revision.structure(source_region(revision.regions[0]!, "part"));
  const [event] = source.events;
  assert.equal(source.events.length, 1);
  assert.equal(event?.scope, 0);
  assert.equal(event?.attachment, nested.indexOf('{<hson:event'));
  assert.equal(event?.complete, true);
  assert.equal(event?.literal.raw, '<hson:event on:pointer:move :bad:num=^{pointer.invalid}>');
  assert.deepEqual(mixed(nested).map(issue => issue.code), ["HSON_EVENT_REFERENCE_INVALID"]);
  assert.deepEqual(mixed(nested.replace("pointer.invalid", "pointer.clientX")), []);

  for (const selector of ["a/", "a///", "a/b/c"]) {
    const body = `<hson-part lib:at=${selector}/>`;
    const raw = '"🧪"\r\n' + body + '\r\n<hson-part lib:at=b/>';
    const tagged = partSource.replace("Hson.part", "Hson.document").replace(badPart, body);
    for (const [text, diagnostics] of [[raw, mixed(raw)], [tagged, diagnoseEvent(tagged)]] as const) {
      assert.equal(diagnostics.length, 1);
      assert.equal(diagnostics[0]?.code, "HSON_PART_SELECTOR_INVALID");
      const start = text.indexOf("at=") + "at=".length;
      assert.deepEqual(diagnostics[0]?.range, {start, end: start + selector.length});
    }
  }
  assert.deepEqual(mixed('<button hson:part event:external/>'), []);
  assert.deepEqual(mixed('<button hson:part num:x=?{external «detail»} event:external/>'), []);
  assert.match(mixed('<button hson:part num:x=^{missing} event:external/>')[0]?.message ?? "", /Missing Part local declaration/);
  assert.deepEqual(mixed('<hson-part lib:at=a // comment with />\r\n/>'), []);

  const input = {languageId:'hson',fileName:'/workspace/authored.hson',text:'<main @:title <p @:body "text"/>/>'};
  assert.deepEqual(produce_document_diagnostics({...input,authoringMode:'document'}), []);
  for (const authoringMode of [undefined, 'canonical', 'data'] as const) {
    const errors = produce_document_diagnostics({...input,authoringMode});
    assert.equal(errors[0]?.code, 'HSON_ELEMENT_QUID_INVALID');
    assert.match(errors[0]!.message, /invalid persisted QUID/);
  }
  for (const [text, code] of [
    ['<main @:bad-name/>','HSON_LIBRARY_QUAD_INVALID'],
    ['<main @:same <p @:same/>/>','HSON_LIBRARY_QUAD_DUPLICATE'],
    ['<main @not-a-quid/>','HSON_ELEMENT_QUID_INVALID'],
    ['<main @000000001/>','PORTABLE_RUNTIME_QUID_FORBIDDEN'],
  ]) {
    const errors = produce_document_diagnostics({...input,text,authoringMode:'document'});
    assert.equal(errors[0]?.code, code, text);
    assert.equal(errors[0]?.range.start, text.lastIndexOf('@'));
    if (code === 'HSON_LIBRARY_QUAD_DUPLICATE') assert.equal(errors[0]?.related.length, 1);
  }
  assert.match(produce_document_diagnostics({...input,text:'<script @:title/>',authoringMode:'document'})[0]!.message,/requires src/);
  for (const text of ['<main @:', '<main @:title', '<main @:title <p "unfinished']) {
    const errors = produce_document_diagnostics({...input,text,authoringMode:'document'});
    assert.ok(errors.length, text);
    assert.notEqual(errors[0]?.code, 'HSON_ELEMENT_QUID_INVALID', text);
  }
  assert.deepEqual(produce_document_diagnostics({...input,text:'<catalog <title "data">>',authoringMode:'data'}), []);
  assert.ok(produce_document_diagnostics({...input,text:'<catalog <title "data">>',authoringMode:'document'}).length);
  for (const authoringMode of ['canonical','data','document'] as const) {
    assert.equal(produce_document_diagnostics({...input,text:'<main @000000001/>',authoringMode})[0]?.code,'PORTABLE_RUNTIME_QUID_FORBIDDEN');
  }
});
