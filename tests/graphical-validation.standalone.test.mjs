import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { assertWorkbenchTitle, rendererEndpoint, selectWorkbench } from "../editors/vscode-hson/tests/integration/workbench-renderer.mjs";
import { assertSchemaAndPartsCompletion } from "../editors/vscode-hson/tests/integration/completion.mjs";

test("renderer identity fails closed for another endpoint, window or nonce", () => {
  const own = "ws://127.0.0.1:4000/devtools/browser/11-22";
  assert.equal(rendererEndpoint("DevTools listening on " + own + "\n"), own);
  assert.equal(rendererEndpoint("DevTools listening on ws://0.0.0.0:4000/devtools/browser/11-22"), undefined);
  assert.equal(rendererEndpoint("ws://127.0.0.1:4000/devtools/browser/11-22"), undefined);
  const workbench = { type: "page", url: "vscode-file://vscode-app/vs/code/electron-browser/workbench/workbench.html" };
  assert.equal(selectWorkbench([{ type: "iframe", url: workbench.url }, workbench]), workbench);
  assert.throws(() => selectWorkbench([workbench, { ...workbench, targetId: "second" }]));
  assert.doesNotThrow(() => assertWorkbenchTitle("private-run-1", "private-run-1"));
  assert.throws(() => assertWorkbenchTitle("private-run-2", "private-run-1"));
});

test("shared Schema and Part evidence requires both witnesses from the trusted development extension", async context => {
  const directory = mkdtempSync(join(tmpdir(), "hson-shared-editor-"));
  context.after(() => rmSync(directory, { recursive: true, force: true }));
  const path = join(directory, "result.json");
  const extension = join(directory, "extension");
  const write = (suffix, mode, overrides) => writeFileSync(path + suffix, JSON.stringify({
    mode, trusted: true, vscode: "1.148.0", version: "3.5.0", extension, ...overrides,
  }));
  write("", "schema-parts");
  write(".schema", "schema");
  await assert.rejects(assertSchemaAndPartsCompletion(path, extension), { code: "ENOENT" });
  write(".parts", "parts", { trusted: false });
  await assert.rejects(assertSchemaAndPartsCompletion(path, extension));
  write(".parts", "parts", { extension: join(directory, "unrelated") });
  await assert.rejects(assertSchemaAndPartsCompletion(path, extension));
  write(".parts", "parts", { vscode: "1.149.0" });
  await assert.rejects(assertSchemaAndPartsCompletion(path, extension));
  write(".parts", "parts", { version: "3.5.1" });
  await assert.rejects(assertSchemaAndPartsCompletion(path, extension));
  write(".parts", "parts");
  await assertSchemaAndPartsCompletion(path, extension);
});
