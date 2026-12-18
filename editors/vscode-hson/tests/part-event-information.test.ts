import assert from "node:assert/strict";
import { test } from "node:test";
import ts from "typescript";
import { HsonEditorCompletionCache } from "../src/editor-completion.js";
import { existsSync } from "node:fs";
import { join, resolve } from "node:path";
import { hson_event_host_fixture } from "../../../tests/fixtures/hson-event-host.mjs";
import { collect_part_source_facts } from "../../../src/internal/hson-schema/part-source.js";

const directory = hson_event_host_fixture(resolve(existsSync("src/hson-authoring.ts") ? "." : "../.."));
const eventFile = join(directory, "part-event-information.ts");
const config = ts.readConfigFile(join(directory, "tsconfig.json"), ts.sys.readFile);
const options = ts.parseJsonConfigFileContent(config.config, ts.sys, directory).options;
function program(source: string): ts.Program {
  const host = ts.createCompilerHost(options);
  const read = host.getSourceFile.bind(host);
  host.getSourceFile = (file, version, ...rest) => file === eventFile
    ? ts.createSourceFile(file, source, version, true) : read(file, version, ...rest);
  return ts.createProgram([eventFile], options, host);
}

test("inline and separately authored Part Events complete the same lexical binding", () => {
  const prefix = 'import { Hson, hsonLiveMap } from "hson-live";\n';
  const event = '<hson:event on:click :title:str=^{tit|le}>';
  const samples = [
    prefix + 'const part = Hson.part`<output hson:part str:title=%{value} event:read={' + event + '}/>`;',
    prefix + 'const event = Hson.event`' + event + '`;\n'
      + 'hsonLiveMap.create({ ui: { parts: { p: {document: "<output hson:part str:title=%{value} event:read/>", events: {read: event}} } } });',
  ];
  const cache = new HsonEditorCompletionCache();
  for (const [version, marked] of samples.entries()) {
    const source = marked.replace("|", "");
    const edits = cache.complete(eventFile, source, version + 1, marked.indexOf("|"), program(source));
    assert.ok(edits.some(edit => edit.candidate.label === "title"), marked);
  }
});
test("known informational Event fields are checked in Part text and executable operands", () => {
  const prefix = 'import { Hson, hsonLiveMap } from "hson-live";\n';
  const event = '<hson:event on:pointer:move :x:num=^{pointer.clientX}>';
  for (const body of ['"?{move «bogus» OR 0}"', 'num:d=?{local:DISTANCE(?{move «bogus»}) OR 0} "^{d}"']) {
    const inline = prefix + 'const p = Hson.part`<output hson:part event:move={' + event + '} ' + body + '/>`;'
      + 'hsonLiveMap.create({ ui: { parts: { p } } });';
    const separate = prefix + 'const move = Hson.event`' + event + '`;'
      + 'hsonLiveMap.create({ ui: { parts: { p: { document: `<output hson:part event:move ' + body + '/>`, events: {move} } } } });';
    for (const source of [inline, separate]) {
      assert.ok(collect_part_source_facts(ts, program(source)).documents.some(document =>
        document.referenceIssues.some(issue => issue.message === "Part Event move has no outgoing field bogus.")), source);
    }
  }
});
