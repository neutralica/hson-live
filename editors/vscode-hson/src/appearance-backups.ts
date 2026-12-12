import { createHash, randomUUID } from 'node:crypto';
import * as vscode from 'vscode';

const digest = (data: Uint8Array) => createHash('sha256').update(data).digest('hex');
const missing = (error: unknown) => error instanceof vscode.FileSystemError && error.code === 'FileNotFound';

export class AppearanceBackups {
  constructor(private readonly storage: vscode.Uri | undefined) {}

  private directory(): vscode.Uri {
    if (!this.storage) throw new Error('Appearance storage is unavailable.');
    return vscode.Uri.joinPath(this.storage, 'appearance-backups');
  }

  async keep(original: unknown): Promise<void> {
    const directory = this.directory();
    const bytes = Buffer.from(JSON.stringify(original, null, 2) + '\n');
    const name = digest(bytes) + '.json';
    const file = vscode.Uri.joinPath(directory, name);
    if (await this.verify(file, bytes)) return;

    const temporary = vscode.Uri.joinPath(directory, randomUUID() + '.tmp');
    await vscode.workspace.fs.createDirectory(directory);
    try {
      await vscode.workspace.fs.writeFile(temporary, bytes);
      try {
        await vscode.workspace.fs.rename(temporary, file, { overwrite: false });
      } catch (error) {
        // Another window may have finished saving these same bytes.
        if (!await this.verify(file, bytes)) throw error;
      }
      if (!await this.verify(file, bytes)) throw new Error('The Appearance backup could not be read back.');
    } finally {
      try { await vscode.workspace.fs.delete(temporary); }
      catch (error) { if (!missing(error)) throw error; }
    }
  }

  private async verify(file: vscode.Uri, expected: Buffer): Promise<boolean> {
    let found: Uint8Array;
    try { found = await vscode.workspace.fs.readFile(file); }
    catch (error) { if (missing(error)) return false; throw error; }
    if (!expected.equals(found)) throw new Error('The stored Appearance backup differs from the original settings.');
    return true;
  }

  async choose(): Promise<unknown> {
    const directory = this.directory();
    const files = await Promise.resolve(vscode.workspace.fs.readDirectory(directory)).catch(error => {
      if (!missing(error)) throw error;
      return [];
    });
    const choices = await Promise.all(files.filter(([name, type]) => type === vscode.FileType.File && /^[a-f0-9]{64}\.json$/.test(name))
      .map(async ([name]) => {
        const uri = vscode.Uri.joinPath(directory, name);
        const { mtime } = await vscode.workspace.fs.stat(uri);
        return { uri, name, mtime, label: new Date(mtime).toLocaleString(), description: name.slice(0, 12) };
      }));
    if (!choices.length) {
      void vscode.window.showInformationMessage('There are no original Appearance settings saved for this scope.');
      return undefined;
    }
    const choice = choices.length === 1 ? choices[0] : await vscode.window.showQuickPick(
      choices.sort((left, right) => right.mtime - left.mtime), { title: 'Choose original Appearance settings' });
    if (!choice) return undefined;
    const bytes = await vscode.workspace.fs.readFile(choice.uri);
    if (digest(bytes) + '.json' !== choice.name) throw new Error('The original Appearance settings were changed in storage.');
    return JSON.parse(Buffer.from(bytes).toString('utf8'));
  }
}
