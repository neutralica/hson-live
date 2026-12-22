import assert from "node:assert/strict";
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { setTimeout as wait } from "node:timers/promises";
import * as vscode from "vscode";
import { ui, rendered } from "./appearance.js";
import { paletteById, readPaletteState } from "../../src/construct-palette.js";
import { constructIds, constructs } from "../../src/appearance-constructs.js";

const rgb = (hex: string) => "rgb(" + [1, 3, 5].map(offset => parseInt(hex.slice(offset, offset + 2), 16)).join(", ") + ")";
const source = ['<section title="attributeproof" "documentproof"/>',
  '<product "dataproof">', "<hson:event on:click {local:go()}>",
  '<hson:schema:document any>', '<hson:query ?{store «path»}>',
  '<article hson:part data:row=%{row} "^{row}"/>'].join("\n");

export async function checkInstalledAppearance(workspace: string, reloaded = false): Promise<void> {
  const settings = vscode.workspace.getConfiguration("hson.appearance");
  const documentPath = join(workspace, "ed01-witness.hson");
  if (!reloaded) await writeFile(documentPath, source);
  const document = await vscode.workspace.openTextDocument(vscode.Uri.file(documentPath));
  await vscode.window.showTextDocument(document, vscode.ViewColumn.Two);
  const active = () => readPaletteState(settings.inspect("state")?.globalValue);
  const checkColors = async (label: string) => rendered(workspace, document, label, [
    { needle: "attributeproof", expected: rgb("#2277EE") },
    { needle: "documentproof", expected: rgb("#2277EE") },
    { needle: "dataproof", expected: rgb("#990044") },
    { needle: "hson:", length: 4, expected: rgb("#995511") },
    { needle: "hson:", offset: 4, length: 1, expected: rgb("#665599") },
    { needle: "event ", length: 5, expected: rgb("#006655") },
  ]);
  if (reloaded) {
    assert.equal(active().active, "house");
    assert.deepEqual(paletteById(active(), "house")?.previewBackgrounds, {light: "#EAF3DD", dark: "#222C39"});
    await checkColors("saved foregrounds after new extension host");
    return;
  }

  await vscode.commands.executeCommand("hson.openAppearance");
  const inspect = () => ui(workspace, { action: "inspect" });
  const input = (control: string, value: string) => ui(workspace, {action:"input", control, value});
  const click = (control: string) => ui(workspace, {action:"key-activate", control});
  const color = async (construct: string, context = "base") =>
    (await inspect()).rows.find(row => row.id === construct)?.cells[["base","document","data"].indexOf(context)];
  const eventually = async (test: () => Promise<boolean>, reason: string) => {
    for (let i = 0; i < 25; i++) {
      if (await test()) return;
      await wait(100);
    }
    assert.fail(reason);
  };
  const paint = async (construct: string, hex: string, context = "base") => {
    const old = await color(construct, context);
    if (old?.add) {
      await click("add-" + context + "-" + construct);
      await eventually(async () => Boolean((await color(construct, context))?.remove), "Override did not open");
    }
    await ui(workspace, {action:"type-field", control:"hex-" + context + "-" + construct, value:hex});
    await eventually(async () => (await color(construct, context))?.hex === hex, "Color did not become effective: " + hex);
  };
  const view = await inspect();
  assert.equal(view.backgroundControls, false);
  assert.deepEqual(view.titles, ["Construct", "Base", "Document", "Data"]);
  assert.deepEqual(view.rows.map(({id, label}) => [id, label]), constructIds.map(id => [id, constructs[id].label]));
  assert.equal(new Set(view.rows.map(row => row.label)).size, constructIds.length);
  assert.deepEqual(view.rows.find(row => row.id === "schema.declaration")?.cells.slice(1), [null, null]);
  assert.equal(view.geometry.nestedScrollers, 0);
  assert.ok(view.geometry.scrollHeight > view.geometry.height);
  await ui(workspace,{action:"scroll-end"});
  assert.equal((await inspect()).geometry.lastVisible,true);
  await ui(workspace,{action:"scroll-top"});
  await input("scope", "user");
  const theme = vscode.workspace.getConfiguration("workbench");
  const originalTheme = theme.inspect("colorTheme")?.workspaceValue;
  try {
    await theme.update("colorTheme", "Hson House Light", vscode.ConfigurationTarget.Workspace);
    await input("mode", "light");
    await eventually(async () => (await ui<string[]>(workspace, {action:"editor-background"})).includes(rgb("#FAF9F6")),
      "Native House Light editor background did not resolve");
    const relativeLuminance = (color: string) => {
      const rgb = [1, 3, 5].map(at => parseInt(color.slice(at, at + 2), 16) / 255)
        .map(channel => channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4);
      return rgb[0]! * 0.2126 + rgb[1]! * 0.7152 + rgb[2]! * 0.0722;
    };
    const light = await inspect();
    for (const row of light.rows) {
      const foreground = row.cells[0]?.hex;
      assert.ok(foreground && /^#[0-9A-F]{6}$/i.test(foreground), row.label);
      for (const background of ["#FAF9F6", "#F0EFEB", "#E4ECF4"]) {
        const contrast = (relativeLuminance(background) + 0.05) / (relativeLuminance(foreground) + 0.05);
        assert.ok(contrast >= 4.5, row.label + " contrast on " + background);
      }
    }
  } finally {
    await theme.update("colorTheme", originalTheme, vscode.ConfigurationTarget.Workspace);
  }
  await theme.update("colorCustomizations", {
    "[Hson House Light]": {"editor.background": "#F0EFEB"}, "sideBar.foreground": "#998877",
  }, vscode.ConfigurationTarget.Global);
  await theme.update("colorCustomizations", {
    "[Hson House Dark]": {"editor.background": "#1B293B"}, "editorLineNumber.foreground": "#AABBCC",
  }, vscode.ConfigurationTarget.Workspace);
  const workbenchState = () => {
    const workbench = vscode.workspace.getConfiguration("workbench");
    return [workbench.inspect("colorTheme"), workbench.inspect("colorCustomizations"), vscode.window.activeColorTheme.kind];
  };
  const editorHasOwnerBackground = async () => (await ui<string[]>(workspace, {action:"editor-background"})).includes(rgb("#1B293B"));
  await eventually(editorHasOwnerBackground, "Workspace background fixture did not resolve");
  const beforeAppearanceEdits = workbenchState();
  await input("scope", "workspace");
  await input("mode", "dark");
  await input("mode", "light");
  assert.deepEqual(workbenchState(), beforeAppearanceEdits);
  assert.ok(await editorHasOwnerBackground(), "Appearance mode changed an ordinary editor background");
  await input("scope", "user");
  await click("row-event.head");
  for (const [mode, fallback, background] of [
    ["light", "#FAF9F6", "#EAF3DD"], ["dark", "#0F141A", "#222C39"],
  ] as const) {
    await input("mode", mode);
    await eventually(async () => (await inspect()).exampleBackground === rgb(fallback), "Example mode background");
    await input("preview-background", background);
    await click("apply-preview-background");
    await eventually(async () => (await inspect()).exampleBackground === rgb(background), "Working example background");
    assert.equal(paletteById(active(), "house")?.previewBackgrounds, undefined);
    assert.ok(await editorHasOwnerBackground(), "Working example background reached the native editor");
  }
  await click("row-event.head");
  assert.deepEqual(workbenchState(), beforeAppearanceEdits);
  await ui(workspace, {action:"type-field", control:"hex-blue", value:"#38A1D4"});
  await click("apply-blue");
  await eventually(async () => {
    const {library, authoring} = (await inspect()).branding;
    return settings.inspect("blue")?.globalValue === "#38A1D4"
      && library[0]?.color === rgb("#38A1D4") && authoring[0]?.color === rgb("#38A1D4")
      && library[0]?.opacity === "1" && authoring[0]?.opacity === "0.7";
  }, "H/h branding color and strength");
  await ui(workspace, {action:"type-field", control:"hex-librarySeparatorColor", value:"#AA4499"});
  await click("apply-librarySeparatorColor");
  await eventually(async () => (await inspect()).branding.library[4]?.color === rgb("#AA4499"), "Library period preview");
  await click("reset-librarySeparatorColor");
  await eventually(async () => settings.inspect("librarySeparatorColor")?.globalValue === undefined, "Library period reset");
  await click("reset-blue");
  await eventually(async () => settings.inspect("blue")?.globalValue === undefined, "HSON blue reset did not restore theme inheritance");
  await paint("value.string", "#990044", "data");
  await paint("value.string", "#2277EE", "document");
  await click("row-value.attributeString");
  assert.equal((await inspect()).expanded,"value.attributeString");
  await input("source-value.attributeString", "link");
  await input("links-value.attributeString", "value.string");
  await eventually(async () => (await color("value.attributeString"))?.hex === "#2277EE", "Link did not follow effective Document foreground");
  await click("row-value.attributeString");
  assert.equal((await inspect()).expanded,undefined);
  await paint("declaration.prefix", "#995511");
  await paint("punctuation.qualifier", "#665599");
  await paint("event.head", "#006655");
  await input("mode", "light");
  await paint("event.head", "#AA5511");
  await input("mode", "dark");
  await wait(150);
  assert.equal((await color("event.head"))?.hex, "#006655");
  await ui(workspace, {action:"type-field", control:"hex-base-event.head", value:"#not-hex"});
  await wait(150);
  assert.match((await inspect()).inputError, /hexadecimal/);
  assert.equal((await inspect()).saveDisabled, true);
  await click("undo");
  await click("remove-data-value.string");
  await eventually(async () => Boolean((await color("value.string", "data"))?.add), "Override did not clear");
  await click("undo");
  await eventually(async () => (await color("value.string", "data"))?.hex === "#990044", "Undo did not restore override");
  await click("redo");
  await eventually(async () => Boolean((await color("value.string", "data"))?.add), "Redo did not clear override");
  await click("undo");
  await paint("event.head", "#116655");
  await click("row-event.head");
  await click("restore-event.head");
  await eventually(async () => (await color("event.head"))?.hex !== "#116655", "Restore did not recover the saved color");
  await paint("event.head", "#006655");
  await click("activate");
  await click("save");
  for (let i = 0; i < 40 && active().active !== "house"; i++) await wait(100);
  assert.equal(active().active, "house", JSON.stringify(await inspect()));
  assert.deepEqual(paletteById(active(), "house")?.constructs["event.head"]?.base, {
    light: { color: "#AA5511" }, dark: { color: "#006655" },
  });
  assert.equal(paletteById(active(), "house")?.constructs["value.attributeString"]?.base?.dark?.color instanceof Object, true);
  assert.deepEqual(paletteById(active(), "house")?.previewBackgrounds, {light: "#EAF3DD", dark: "#222C39"});
  await vscode.window.showTextDocument(document, vscode.ViewColumn.Two);
  await checkColors("saved distinct construct foregrounds and effective links");
  assert.deepEqual(workbenchState(), beforeAppearanceEdits);
  assert.ok(await editorHasOwnerBackground(), "Saving foregrounds changed an ordinary editor background");
  const pads = await Promise.all([
    vscode.commands.executeCommand<vscode.TextEditor>("hson.openScratchpad"),
    vscode.commands.executeCommand<vscode.TextEditor>("hson.openScratchpad"),
  ]);
  assert.equal(pads[0]?.document, pads[1]?.document);
  const pad = pads[0]!;
  const initial = pad.document.getText();
  const pathSource = '\n<hson:query ?{scratchState «witnessPath»}>\n<hson:query ?{scratchState «unfinished';
  await vscode.commands.executeCommand("hson.openAppearance");
  await paint("reference.pathDelimiters", "#DF27A8");
  await click("open-scratchpad");
  await eventually(async () => vscode.window.activeTextEditor?.document === pad.document,
    "Appearance did not reopen the same mixed Scratchpad");
  assert.ok(await pad.edit(edit => edit.insert(pad.document.positionAt(initial.length), pathSource)));
  await vscode.window.showTextDocument(pad.document, vscode.ViewColumn.Two);
  await rendered(workspace, pad.document, "maintained delimiters retain the Appearance foreground with native brackets enabled", [
    { needle: "«witnessPath", length:1, expected: rgb("#DF27A8") },
    { needle: "witnessPath»", offset:"witnessPath".length, length:1, expected: rgb("#DF27A8") },
    { needle: "«unfinished", length:1, expected: rgb("#DF27A8") },
  ]);
  await vscode.commands.executeCommand("undo");
  assert.equal(pad.document.getText(), initial);
  assert.equal(initial.match(/<hson:event/g)?.length, 1);
  await vscode.commands.executeCommand("hson.openAppearance");
  const expanded = await inspect();
  if (expanded.expanded !== "event.head") await click("row-event.head");
  const example = (await inspect()).example;
  assert.ok(example && example.includes("<hson:event"), "Event row has a raw example");
  await click("example-event.head");
  await eventually(async () => pad.document.getText() !== initial, "Add to Scratchpad did not append");
  assert.ok(pad.document.getText().startsWith(initial));
  assert.ok(pad.document.getText().slice(initial.length).trim() === example.trim());
  await vscode.window.showTextDocument(pad.document,vscode.ViewColumn.Two);
  await vscode.commands.executeCommand("undo");
  assert.equal(pad.document.getText(), initial);
  const offset = pad.document.positionAt(initial.length);
  assert.ok(await pad.edit(edit => edit.insert(offset, '"^{row}"\n')));
  await vscode.commands.executeCommand("undo");
  assert.equal(pad.document.getText(), initial);
  await writeFile(join(workspace, "appearance-report.json"), JSON.stringify({
    rows: view.rows.length, independentModes: true, savedForegrounds: true, nativeUndo: true, samePad: true,
  }, null, 2));
}
