import { writeFile } from "node:fs/promises";
import * as vscode from "vscode";

export async function completeEditorTest(mode: string, suffix = ""): Promise<void> {
  const resultPath = process.env.HSON_VSCODE_TEST_RESULT;
  if (!resultPath) return; // The suite is also available to a manual development host.
  const extension = vscode.extensions.getExtension("terminal-gothic.hson-language");
  if (!extension?.isActive) throw new Error("Hson extension never activated in the test host");
  await writeFile(resultPath + suffix, JSON.stringify({ mode, vscode: vscode.version, trusted: vscode.workspace.isTrusted,
    extension: extension.extensionPath, version: extension.packageJSON.version }), { flag: "wx" });
}
