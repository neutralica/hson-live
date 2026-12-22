import * as vscode from "vscode";
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { access, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline";

const extensionId = "terminal-gothic.hson-language";
const editorDirectory = "editors/vscode-hson";
const archiveName = "hson-language.vsix";
const packageScript = "npm --prefix editors/vscode-hson run package:vsix";
type Authority = { extension?: { id?: string; version?: string }; package?: { file?: string; sha256?: string } };

async function isToolkitSource(folder: vscode.WorkspaceFolder): Promise<boolean> {
  if (folder.uri.scheme !== "file") return false;
  const root = folder.uri.fsPath;
  try {
    const manifest = JSON.parse(await readFile(join(root, "package.json"), "utf8"));
    const extension = JSON.parse(await readFile(join(root, editorDirectory, "package.json"), "utf8"));
    await access(join(root, ".git"));
    await access(join(root, editorDirectory, "scripts/vscode-local.mjs"));
    return manifest.name === "hson-live" && manifest.scripts?.["vscode:package"] === packageScript
      && extension.publisher + "." + extension.name === extensionId;
  } catch { return false; }
}

function packageToolkit(root: string, output: vscode.OutputChannel): Promise<string> {
  return new Promise((resolve, reject) => {
    // The Windows command line is fixed. The selected folder is passed only as cwd.
    const windows = process.platform === "win32";
    const child = spawn(windows ? "cmd.exe" : "npm", windows ? ["/d", "/c", "npm run vscode:package"] : ["run", "vscode:package"],
      { cwd: root, stdio: ["ignore", "pipe", "pipe"], windowsHide: true });
    const archiveDigests: string[] = [];
    const lines = createInterface({ input: child.stdout });
    lines.on("line", line => {
      output.appendLine(line);
      const digest = /^SHA-256:\s+([a-f0-9]{64})$/.exec(line)?.[1];
      if (digest) archiveDigests.push(digest);
    });
    child.stderr.setEncoding("utf8").on("data", (text: string) => output.append(text));
    child.once("error", reject);
    child.once("close", code => {
      if (code !== 0) reject(new Error("Toolkit packaging failed. See Hson Toolkit output."));
      else if (archiveDigests.length !== 1) reject(new Error("Toolkit packaging did not report a unique VSIX digest."));
      else resolve(archiveDigests[0]);
    });
  });
}

export function registerToolkitUpdate(context: vscode.ExtensionContext): void {
  let running = false;
  const output = vscode.window.createOutputChannel("Hson Toolkit");
  const available = () => vscode.workspace.isTrusted && vscode.env.remoteName === undefined;
  const current = (selected: vscode.WorkspaceFolder) => available()
    && vscode.workspace.workspaceFolders?.some(folder => folder.uri.toString() === selected.uri.toString());
  context.subscriptions.push(output, vscode.commands.registerCommand("hson.updateToolkit", async () => {
    if (!available()) {
      void vscode.window.showWarningMessage("Update Toolkit requires a trusted local VS Code workspace.");
      return;
    }
    if (running) return;
    running = true;
    let staged: string | undefined;
    try {
      const folders = vscode.workspace.workspaceFolders ?? [];
      const candidates = (await Promise.all(folders.map(async folder => await isToolkitSource(folder) ? folder : undefined)))
        .filter(folder => folder !== undefined);
      if (candidates.length === 0) throw new Error("Open the Hson toolkit source checkout as a workspace folder.");
      const selected = candidates.length === 1 ? candidates[0] : (await vscode.window.showQuickPick(
        candidates.map(folder => ({ label: folder.name, description: folder.uri.fsPath, folder })), { title: "Hson toolkit source" }))?.folder;
      if (!selected || !current(selected)) return;
      const root = selected.uri.fsPath;
      if (await vscode.window.showWarningMessage("Build the Hson toolkit from this checkout?", {
        modal: true, detail: root + "\n\nThis runs npm run vscode:package from the workspace. It rebuilds the library if needed, then checks, builds and validates a local VSIX.",
      }, "Build Toolkit") !== "Build Toolkit" || !current(selected) || !await isToolkitSource(selected) || !current(selected)) return;

      const expectedHash = await vscode.window.withProgress({ location: vscode.ProgressLocation.Notification, title: "Building Hson toolkit" },
        () => packageToolkit(root, output));
      if (!current(selected)) return;
      const source = join(root, editorDirectory);
      const authority: Authority = JSON.parse(await readFile(join(source, "hson-language.authority.json"), "utf8"));
      const bytes = await readFile(join(source, archiveName));
      const hash = createHash("sha256").update(bytes).digest("hex");
      const version = authority.extension?.version;
      if (hash !== expectedHash) throw new Error("The packaged VSIX changed after this update. Run Update Toolkit again.");
      if (authority.extension?.id !== extensionId || typeof version !== "string"
        || authority.package?.file !== archiveName || authority.package.sha256 !== hash) {
        throw new Error("The packaged VSIX does not match its build record.");
      }
      staged = await mkdtemp(join(tmpdir(), "hson-toolkit-vsix-"));
      const file = join(staged, archiveName);
      await writeFile(file, bytes, { mode: 0o600 });
      if (await vscode.window.showWarningMessage("Install the built Hson toolkit in this VS Code profile?", {
        modal: true, detail: extensionId + " " + version + "\n" + join(source, archiveName) + "\nSHA-256 " + hash,
      }, "Install VSIX") !== "Install VSIX" || !current(selected)) return;
      const approved = createHash("sha256").update(await readFile(file)).digest("hex");
      if (approved !== hash) throw new Error("The approved VSIX changed before installation.");
      if (!current(selected)) return;
      await vscode.commands.executeCommand("workbench.extensions.installExtension", vscode.Uri.file(file));
      void vscode.window.showInformationMessage("VS Code completed the Hson toolkit install command. Reload the window when you are ready to load it.");
    } catch (error) {
      output.appendLine(String(error));
      void vscode.window.showErrorMessage(String(error), "Show Hson Toolkit Output").then(action => {
        if (action) output.show(true);
      });
    } finally {
      try { if (staged) await rm(staged, { recursive: true, force: true }); }
      finally { running = false; }
    }
  }));
}
