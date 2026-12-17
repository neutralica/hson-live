import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { resolve, join } from "node:path";
import ts from "typescript";

const require = createRequire(import.meta.url);
const serverPath = require.resolve("typescript/lib/tsserver.js");
const root = resolve(import.meta.dirname, "../..");
const extension = join(root, "editors/vscode-hson");
const plugin = JSON.parse(readFileSync(join(extension, "package.json"), "utf8"))
  .contributes.typescriptServerPlugins[0].name;
assert.equal(ts.version, JSON.parse(readFileSync(join(root, "package-lock.json"), "utf8"))
  .packages["node_modules/typescript"].version);
mkdirSync(join(root, "tmp"), { recursive: true });
const directory = mkdtempSync(join(root, "tmp/m07-tsserver-"));
const file = name => join(directory, name);
mkdirSync(file("node_modules"));
symlinkSync(root, file("node_modules/hson-live"), "dir");
writeFileSync(file("package.json"), '{"type":"module"}');
writeFileSync(file("tsconfig.json"), JSON.stringify({ compilerOptions: {
  strict: true, target: "ESNext", module: "NodeNext", types: [],
}, include: ["*.ts"] }));
const proof = 'import { Hson, type HsonData } from "hson-live";\r\n'
  + 'const S = Hson.schema`<hson:schema:data <object <\'name\' <string>>>>`;\r\n'
  + 'const ordinary: number = "ordinary";\r\n'
  + 'const bad: HsonData<typeof S> = Hson.data`<name "Ada">`;';
const completion = 'import { Hson, type HsonFromSchema } from "hson-live"; '
  + 'const S = Hson.schema`<hson:schema:data <object <\'name\' <string>>>>`; '
  + 'const value: HsonFromSchema<typeof S> = Hson.data`<na`;';
const lookalike = 'const Hson = { data: (parts: TemplateStringsArray) => parts };'
  + completion.slice(completion.indexOf("const value:")).replace("value: HsonFromSchema<typeof S>", "value");
const eventCompletion = 'import { Hson } from "hson-live";\r\n'
  + "const value = Hson.event`<hson:event on:transition: {local:RUN()}>`;";
for (const [name, source] of [["event-complete.ts", eventCompletion], ["proof.ts", proof], ["complete.ts", completion], ["lookalike.ts", lookalike]]) {
  writeFileSync(file(name), source);
}
const child = spawn(process.execPath, [serverPath, "--globalPlugins", plugin, "--pluginProbeLocations", extension, "--disableAutomaticTypingAcquisition", "--logVerbosity", "verbose", "--logFile", file("server.log")], { stdio: ["pipe", "pipe", "pipe"] });
const stopped = once(child, "close");
const started = once(child, "spawn");
void started.catch(() => {});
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

try {
  await started;
  const diagnostics = filename => request("semanticDiagnosticsSync", { file: file(filename) });
  const shape = errors => errors.map(({ code, start, end }) => ({ code, start, end }));
  const range = (source, text, code) => {
    const offset = source.lastIndexOf(text);
    assert.notEqual(offset, -1);
    return { code, start: location(source, offset), end: location(source, offset + text.length) };
  };
  const change = (oldText, newText) => request("updateOpen", { changedFiles: [{
    fileName: file("proof.ts"), textChanges: [{ start: { line: 1, offset: 1 },
      end: location(oldText, oldText.length), newText }],
  }] });
  await request("open", { file: file("proof.ts") });
  assert.match(readFileSync(file("server.log"), "utf8"), /Plugin validation succeeded/);
  const ordinary = range(proof, "ordinary:", 2322);
  ordinary.end.offset--;
  assert.deepEqual(shape(await diagnostics("proof.ts")), [ordinary]);
  const edit = proof.replace('"Ada"', "3");
  await change(proof, edit);
  const edited = await diagnostics("proof.ts");
  assert.deepEqual(shape(edited), [ordinary, range(edit, "3", 95002)], JSON.stringify(edited));
  await change(edit, proof);
  assert.deepEqual(shape(await diagnostics("proof.ts")), [ordinary]);
  assert.equal(readFileSync(file("proof.ts"), "utf8"), proof, "unsaved edit did not write the fixture");

  await request("open", { file: file("event-complete.ts") });
  const at = eventCompletion.indexOf("on:transition:") + "on:transition:".length;
  const eventEntries = (await request("completionInfo", { file: file("event-complete.ts"), ...location(eventCompletion, at),
    includeExternalModuleExports: false, includeInsertTextCompletions: true })).entries.filter(entry => entry.name.startsWith("on:"));
  assert.deepEqual(eventEntries.map(entry => entry.name).sort(), [
    "on:transition:cancel", "on:transition:end", "on:transition:run", "on:transition:start",
  ]);
  const run = eventEntries.find(entry => entry.name === "on:transition:run");
  assert.equal(run.insertText, "on:transition:run");
  assert.deepEqual(run.replacementSpan, { start: location(eventCompletion, at - "on:transition:".length), end: location(eventCompletion, at) });
  for (const [name, source, expected] of [["complete.ts", completion, ["name"]], ["lookalike.ts", lookalike, []]]) {
    await request("open", { file: file(name) });
    const offset = source.lastIndexOf("<na") + 3;
    const result = await request("completionInfo", { file: file(name), ...location(source, offset),
      includeExternalModuleExports: false }).catch(error => {
      if (expected.length || !/No content available/.test(error.message)) throw error;
    });
    assert.deepEqual(result?.entries.map(entry => entry.name) ?? [], expected, name);
    if (expected.length) assert.deepEqual(result.entries[0].replacementSpan, {
      start: location(source, offset - 2), end: location(source, offset),
    });
  }
} finally {
  child.stdin.end();
  const [code, signal] = await stopped;
  rmSync(directory, { recursive: true, force: true });
  assert.deepEqual([code, signal], [0, null], "stock tsserver must shut down normally");
}
process.send?.({ witness: "stock-tsserver", pid: child.pid, version: ts.version });
