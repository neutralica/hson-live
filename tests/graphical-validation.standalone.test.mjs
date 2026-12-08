import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { focusWorkbench } from "../editors/vscode-hson/tests/integration/appearance-driver.mjs";
import { assertSchemaAndPartsCompletion } from "../editors/vscode-hson/tests/integration/completion.mjs";

test("renderer focus requests stay on the chosen workbench and avoid redundant activation", async () => {
  const actions = [];
  const send = async (...args) => { actions.push(args); };
  const evaluate = current => async (expression, session) => {
    assert.equal(expression, "document.hasFocus()");
    assert.equal(session, "owned");
    return current;
  };
  await focusWorkbench(send, evaluate(true), "owned");
  assert.deepEqual(actions, []);
  await focusWorkbench(send, evaluate(false), "owned");
  assert.deepEqual(actions, [["Page.bringToFront", {}, "owned"]]);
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
