import { test } from "node:test";
import { assertEditorCompletion } from "./completion.mjs";
import { runEditorWorkbench, withEditorRun } from "./workbench.mjs";
import { mkdtemp, mkdir, realpath, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

await test("VS Code legibility and formatting", () => withEditorRun(async () => {
  const root = fileURLToPath(new URL("../..", import.meta.url));
  const testRoot = await realpath(await mkdtemp(process.env.HSON_VSCODE_TEST_ROOT
    ? join(process.env.HSON_VSCODE_TEST_ROOT, "legibility-") : "/tmp/hson-legibility-"));
  try {
    const workspace = join(testRoot, "workspace");
    await mkdir(join(workspace, ".vscode"), { recursive: true });
    await mkdir(join(testRoot, "extensions"));
    await writeFile(join(workspace, ".vscode/settings.json"), JSON.stringify({ 'editor.detectIndentation': false, 'editor.formatOnSave': false }));
    const result = join(testRoot, "result.json");
    await runEditorWorkbench({
      root: testRoot, workspace, user: join(testRoot, "user"), extensions: join(testRoot, "extensions"),
      development: root, tests: join(root, ".test-dist/legibility-integration.cjs"),
      env: { HSON_LEGIBILITY_WORKSPACE: workspace, HSON_VSCODE_TEST_RESULT: result },
    });
    await assertEditorCompletion(result, { mode: "legibility", extension: root });
  } finally {
    await rm(testRoot, { recursive: true, force: true });
  }

}));
