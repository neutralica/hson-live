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
    for (const command of ["hson.showLocalAppLaunch", "hson.startLocalHost", "hson.restartLocalHost", "hson.runAndOpenLocalApp",
      "hson.checkSchemas", "hson.generateSchemaTypes", "hson.startSchemaWatch", "hson.runAll"]) {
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
      + 'const S = Hson.schema`<hson:schema:data <object <\'name\' <string>>>>`;\n'
      + 'const value: HsonFromSchema<typeof S> = Hson.data`<na`;\n';
    const accepted = source.replace("<na", "<name");
    assert.ok(await editor.edit(edit => edit.replace(new vscode.Range(doc.positionAt(0), doc.positionAt(doc.getText().length)), source)));
    await wait(() => !diagnostics().some(d => d.message === observed.message), "Static diagnostic did not withdraw");
    const caret = doc.positionAt(source.indexOf("<na") + 3);
    editor.selection = new vscode.Selection(caret, caret);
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
    await ui({ action: "focus-editor" });
    await vscode.commands.executeCommand("editor.action.triggerSuggest");
    const suggestion = await wait(() => ui({ action: "selected-suggestion" }), "Native suggestion widget never selected an item");
    assert.equal(suggestion.label, "name");
    await ui({ action: "editor-key", key: "Enter", code: "Enter", windowsVirtualKeyCode: 13 });
    await wait(() => doc.getText() !== source, "Native Enter did not accept the selected suggestion");
    assert.equal(doc.getText(), accepted);
    const after = doc.positionAt(accepted.indexOf("<name") + "<name".length);
    assert.equal(editor.selection.isEmpty, true);
    assert.ok(editor.selection.active.isEqual(after), "native suggestion caret");
    await vscode.commands.executeCommand("undo");
    assert.equal(doc.getText(), source, "one undo restored the pre-suggestion text");
    await checkInstalledAppearance(workspace);
  }
  const pad = await vscode.commands.executeCommand<vscode.TextEditor>("hson.openScratchpad");
  assert.ok(pad?.document.uri.scheme === "hson-scratchpad" && pad.document.languageId === "hson");
  const padText = pad.document.getText();
  assert.match(padText, /<hson:query/);
  assert.ok(!padText.includes("import "));
  const offset = padText.lastIndexOf("<hson:");
  assert.ok(offset >= 0);
  const candidates = await vscode.commands.executeCommand<vscode.CompletionList>("vscode.executeCompletionItemProvider",
    pad.document.uri, pad.document.positionAt(offset + 5));
  assert.ok(candidates?.items.length, "Local Scratchpad declaration completion is available");
  if (restricted) await noWorkspaceProcesses();
  await writeFile(process.env.HSON_PILOT_RESULT!, JSON.stringify({
    workspace, restricted, path: extension.extensionPath, version: extension.packageJSON.version,
    diagnostic: doc.fileName, mixedScratchpad: true, ...(restricted ? { blocked: true, processWitnesses: "absent" } : { corrected: true, accepted: true, undo: true, hostedRequest: true, lastGoodAfterFailedBuild: true }),
  }));
}
