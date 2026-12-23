import assert from "node:assert/strict";
import { access, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import * as vscode from "vscode";
import { checkInstalledAppearance } from "./ed01-native.js";

async function wait<T>(read: () => T | Promise<T>, label: string): Promise<NonNullable<T>> {
  for (let i = 0; i < 150; i++) {
    const result = await read();
    if (result) return result;
    await delay(100);
  }
  throw new Error(label);
}

export async function run() {
  const workspace = process.env.HSON_PILOT_WORKSPACE!;
  const restricted = process.env.HSON_PILOT_RESTRICTED === "1";
  const extension = vscode.extensions.getExtension("terminal-gothic.hson-language");
  assert.ok(extension);
  assert.equal(extension.extensionPath, process.env.HSON_PILOT_INSTALLED);
  assert.equal(extension.packageJSON.version, process.env.HSON_PILOT_VERSION);
  assert.equal(vscode.workspace.isTrusted, !restricted);
  await extension.activate();
  assert.equal(extension.isActive, true);
  const folder = vscode.workspace.workspaceFolders?.[0];
  assert.equal(folder?.uri.fsPath, workspace);
  assert.ok(folder);

  const doc = await vscode.workspace.openTextDocument(vscode.Uri.file(join(workspace, "authoring.ts")));
  const editor = await vscode.window.showTextDocument(doc);
  let id = 0;
  const ui = async (request: Record<string, unknown>) => {
    await writeFile(join(workspace, "appearance-ui-request.json"), JSON.stringify({ id: ++id, ...request }));
    const response = await wait(async () => {
      const json = await readFile(join(workspace, "appearance-ui-response.json"), "utf8").then(JSON.parse).catch(() => undefined);
      return json?.id === id ? json : undefined;
    }, "Workbench did not reply to " + request.action);
    if (response.error) throw Error(response.error);
    return response.value;
  };
  const diagnostics = () => vscode.languages.getDiagnostics(doc.uri);
  const observed = await wait(() => diagnostics().find(d => doc.getText(d.range) === "\\x2b"), "Missing HSON static syntax range");
  assert.match(observed.message, /number|plus|unexpected/i);
  const marker = join(workspace, "workspace-executed");
  const processMarkers = [marker, ...["node-executed", "application-imported", "factory-executed"].map(name => join(workspace, name))];
  const url = "http://127.0.0.1:" + process.env.HSON_PILOT_APP_PORT;
  const noWorkspaceProcesses = async () => {
    for (const witness of processMarkers) await assert.rejects(access(witness), { code: "ENOENT" });
    await assert.rejects(access(join(workspace, ".hson")), { code: "ENOENT" });
    await assert.rejects(fetch(url, { signal: AbortSignal.timeout(1_000) }));
  };
  await noWorkspaceProcesses();

  if (restricted) {
    assert.ok((await vscode.commands.getCommands(true)).includes("hson.startLocalHost"));
    for (const command of ["hson.showLocalAppLaunch", "hson.startLocalHost", "hson.restartLocalHost",
      "hson.checkSchemas", "hson.generateSchemaTypes", "hson.startSchemaWatch", "hson.runAll", "hson.updateToolkit"]) {
      await vscode.commands.executeCommand(command, folder.uri);
    }
    await doc.save();
    await delay(500);
    await noWorkspaceProcesses();
  } else {
    assert.equal(await vscode.commands.executeCommand("hson.startLocalHost", folder.uri), true);
    await wait(() => readFile(marker, "utf8").catch(() => ""), "Trusted workspace command did not execute the same marker");
    for (const witness of processMarkers) assert.ok(await readFile(witness, "utf8"));
    const getHosted = async () => {
      const response = await fetch(url);
      assert.equal(response.status, 200);
      assert.match(await response.text(), /ED01 hosted page/);
    };
    await getHosted();
    const buildScript = join(workspace, "marker.mjs");
    const buildSource = await readFile(buildScript, "utf8");
    await writeFile(buildScript, "process.exitCode = 12;\n");
    await vscode.commands.executeCommand("hson.restartLocalHost", folder.uri);
    await getHosted();
    await writeFile(buildScript, buildSource);
    await vscode.commands.executeCommand("hson.restartLocalHost", folder.uri);
    await getHosted();
    await vscode.commands.executeCommand("hson.stopLocalHost", folder.uri);
    await assert.rejects(fetch(url, { signal: AbortSignal.timeout(1_000) }));

    const source = 'import { Hson, type HsonFromSchema } from "hson-live";\n'
      + 'const S = Hson.schema`<hson:schema:data <root <\'name\' <string>>>>`;\n'
      + 'const value: HsonFromSchema<typeof S> = Hson.data`<na`;\n';
    const accepted = source.replace("<na", "<name");
    assert.ok(await editor.edit(edit => edit.replace(new vscode.Range(doc.positionAt(0), doc.positionAt(doc.getText().length)), source)));
    await wait(() => !diagnostics().some(d => d.message === observed.message), "Static diagnostic did not withdraw");
    const caret = doc.positionAt(source.indexOf("<na") + 3);
    editor.selection = new vscode.Selection(caret, caret);
    await ui({ action: "focus-editor", file: "authoring.ts" });
    await ui({ action: "editor-key", file: "authoring.ts", key: " ", code: "Space", modifiers: 2, windowsVirtualKeyCode: 32 });
    const suggestion = await wait(() => ui({ action: "selected-suggestion" }), "Native suggestion widget never selected an item");
    assert.equal(suggestion.label, "name");
    await ui({ action: "editor-key", file: "authoring.ts", key: "Enter", code: "Enter", text: "\r", windowsVirtualKeyCode: 13 });
    await wait(() => doc.getText() !== source, "Native Enter did not accept the selected suggestion");
    assert.equal(doc.getText(), accepted);
    const after = doc.positionAt(accepted.indexOf("<name") + "<name".length);
    assert.equal(editor.selection.isEmpty, true);
    assert.ok(editor.selection.active.isEqual(after), "native suggestion caret");
    await ui({ action: "editor-key", file: "authoring.ts", key: "z", code: "KeyZ", modifiers: 4, windowsVirtualKeyCode: 90 });
    await wait(() => doc.getText() === source && editor.selection.active.isEqual(caret), "One keyboard undo must restore text and caret");
    await ui({ action: "editor-key", file: "authoring.ts", key: "Z", code: "KeyZ", modifiers: 12, windowsVirtualKeyCode: 90 });
    await wait(() => doc.getText() === accepted && editor.selection.active.isEqual(after), "One keyboard redo must restore completion text and caret");
    await checkInstalledAppearance(workspace);
  }
  if (restricted) await vscode.commands.executeCommand("workbench.action.closeActiveEditor");
  const pad = await vscode.commands.executeCommand<vscode.TextEditor>("hson.openScratchpad");
  assert.ok(pad?.document.uri.scheme === "hson-scratchpad" && pad.document.languageId === "hson");
  const padText = pad.document.getText();
  assert.match(padText, /<hson:query/);
  assert.ok(!padText.includes("import "));
  const probe = "\n<hson:qu>";
  assert.ok(await pad.edit(edit => edit.insert(pad.document.positionAt(padText.length), probe)));
  const candidates = await vscode.commands.executeCommand<vscode.CompletionList>("vscode.executeCompletionItemProvider",
    pad.document.uri, pad.document.positionAt(padText.length + probe.length - 1));
  assert.ok(candidates?.items.some(item => item.label === "hson:query"), "Local Scratchpad declaration completion is available");
  assert.ok(await pad.edit(edit => edit.delete(new vscode.Range(pad.document.positionAt(padText.length),
    pad.document.positionAt(padText.length + probe.length)))));
  assert.equal(pad.document.getText(), padText);
  if (restricted) {
    await noWorkspaceProcesses();
    const scratch = await vscode.window.showTextDocument(pad.document, { viewColumn: pad.viewColumn, preserveFocus: false, preview: false });
    assert.equal(vscode.window.activeTextEditor?.document, scratch.document);
    const seed = "<hson:q>", start = "<hson:qu>", accepted = "<hson:query>";
    const at = new vscode.Position(0, start.length - 1), after = new vscode.Position(0, accepted.length - 1);
    assert.ok(await scratch.edit(edit => edit.replace(new vscode.Range(scratch.document.positionAt(0),
      scratch.document.positionAt(scratch.document.getText().length)), seed)));
    const beforeTyping = new vscode.Position(0, seed.length - 1);
    scratch.selection = new vscode.Selection(beforeTyping, beforeTyping);
    const file = scratch.document.uri.path.split("/").at(-1);
    assert.ok(file);
    await ui({ action: "focus-editor", file, source: seed });
    await ui({ action: "editor-key", file, key: "u", code: "KeyU", text: "u", windowsVirtualKeyCode: 85 });
    await wait(() => scratch.document.getText() === start && scratch.selection.active.isEqual(at), "Restricted renderer did not type at the Scratchpad caret");
    const applicable = await vscode.commands.executeCommand<vscode.CompletionList>("vscode.executeCompletionItemProvider", scratch.document.uri, at);
    assert.ok(applicable?.items.some(item => item.label === "hson:query"), "Restricted provider must offer hson:query at the fixture caret");
    await ui({ action: "editor-key", file, key: " ", code: "Space", modifiers: 2, windowsVirtualKeyCode: 32 });
    const selected = (previous?: string) => wait(async () => {
      const item = await ui({ action: "selected-suggestion" });
      return item?.id !== previous ? item : undefined;
    }, "Restricted Scratchpad did not present a different native suggestion");
    let option = await selected();
    const visited = new Map<string, string>();
    while (option.label !== "hson:query") {
      assert.ok(!visited.has(option.id), "Restricted completion missing from the widget: " + [...visited.values()].join(", "));
      visited.set(option.id, option.label);
      await ui({ action: "editor-key", file, key: "ArrowDown", code: "ArrowDown", windowsVirtualKeyCode: 40 });
      option = await selected(option.id);
    }
    await ui({ action: "editor-key", file, key: "Enter", code: "Enter", text: "\r", windowsVirtualKeyCode: 13 });
    await wait(() => scratch.document.getText() === accepted && scratch.selection.active.isEqual(after), "Restricted native completion did not edit at the caret");
    await ui({ action: "editor-key", file, key: "z", code: "KeyZ", modifiers: 4, windowsVirtualKeyCode: 90 });
    await wait(() => scratch.document.getText() === start && scratch.selection.active.isEqual(at), "Restricted completion undo did not restore the scratchpad");
    await ui({ action: "editor-key", file, key: "Z", code: "KeyZ", modifiers: 12, windowsVirtualKeyCode: 90 });
    await wait(() => scratch.document.getText() === accepted && scratch.selection.active.isEqual(after), "Restricted completion redo did not restore the edit");
    await noWorkspaceProcesses();
  }
  await writeFile(process.env.HSON_PILOT_RESULT!, JSON.stringify({
    workspace, restricted, path: extension.extensionPath, version: extension.packageJSON.version,
    diagnostic: doc.fileName, mixedScratchpad: true, ...(restricted ? { blocked: true, processWitnesses: "absent", accepted: true, undo: true, redo: true } : { corrected: true, accepted: true, undo: true, redo: true, hostedRequest: true, lastGoodAfterFailedBuild: true }),
  }));
}
