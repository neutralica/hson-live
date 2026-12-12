import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import * as vscode from "vscode";
import { AppearanceScratchpads } from "../../src/scratchpads.js";
import { checkNativeDurability } from "./scratchpad-durability.js";

const key = "hson.appearance.scratchpads.v1";

export async function checkScratchpads(workspace: string, storage?: vscode.Memento): Promise<void> {
  assert.ok(storage);
  const lifecycle = join(workspace, "scratchpad-lifecycle.json");
  const stage = await readFile(lifecycle, "utf8").catch(() => "");
  const resumed = process.env.HSON_APPEARANCE_RELOAD === "1";
  if (!stage) {
    await checkNativeDurability(workspace, storage, false);
    await writeFile(lifecycle, "recover");
    try { await vscode.commands.executeCommand("workbench.action.restartExtensionHost"); }
    catch (error) { if (!(error instanceof Error && error.name === "Canceled")) throw error; }
    return new Promise<never>(() => {});
  }
  if (stage === "recover") {
    await checkNativeDurability(workspace, storage, true);
    await storage.update(key, []);
  }
  const pads = new AppearanceScratchpads(storage);
  try {
    const [mixed, concurrent] = await Promise.all([pads.openMixed(), pads.openMixed()]);
    assert.equal(mixed.document, concurrent.document);
    if (resumed) assert.equal(mixed.document.getText(), "", "authored empty source survives without a hot-exit backup");
    else {
      const text = mixed.document.getText();
      assert.equal(text.match(/<hson:event/g)?.length, 1);
      assert.ok(await mixed.edit(edit => edit.delete(new vscode.Range(mixed.document.positionAt(0), mixed.document.positionAt(text.length)))));
    }
    for (const example of ["Document", "Data", "Interpolation"] as const) for (const mode of ["light", "dark"] as const) {
      const editor = await pads.open(example, "palette:house", mode, "House");
      const expected = example === "Data" && mode === "light" ? "" : "// retained " + example + " " + mode + "\n";
      if (resumed) assert.equal(editor.document.getText(), expected);
      else {
        const range = new vscode.Range(editor.document.positionAt(0), editor.document.positionAt(editor.document.getText().length));
        assert.ok(await editor.edit(edit => edit.replace(range, expected)));
      }
      assert.equal(pads.context(editor.document)?.mode, mode);
      assert.equal(pads.context(editor.document)?.example, example);
    }
    await pads.flush();
    await writeFile(lifecycle, "retained");
  } finally { pads.dispose(); }
}
