import assert from "node:assert/strict";
import { resolve } from "node:path";
import { readFile } from "node:fs/promises";

export async function assertEditorCompletion(path, { mode, trusted = true, extension }) {
  const result = JSON.parse(await readFile(path, "utf8"));
  assert.equal(result.mode, mode);
  assert.equal(result.trusted, trusted);
  assert.match(result.vscode, /^\d+\.\d+\.\d+/);
  assert.match(result.version, /^\d+\.\d+\.\d+/);
  assert.equal(resolve(result.extension), resolve(extension));
  console.log("VS Code completed", result);
  return result;
}

export async function assertSchemaAndPartsCompletion(path, extension) {
  const shared = await assertEditorCompletion(path, { mode: "schema-parts", extension });
  for (const mode of ["schema", "parts"]) {
    const witness = await assertEditorCompletion(path + "." + mode, { mode, extension });
    assert.equal(witness.vscode, shared.vscode);
    assert.equal(witness.version, shared.version);
  }
}
