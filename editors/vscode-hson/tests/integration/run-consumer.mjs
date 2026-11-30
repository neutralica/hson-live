import { test } from "node:test";
import { assertEditorCompletion } from "./completion.mjs";
import { vscodeIsolationArgs } from "../../../../scripts/validation-host-flags.mjs";
import { mkdtemp, mkdir, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { execFile } from "node:child_process";
import { promisify } from "node:util";

import { runTests } from "@vscode/test-electron";
import { linkPackedDependencies, unpackHson } from "../../../../tests/packed-hson.mjs";

await test("VS Code and packed Schema consumer", async () => {
  const here = dirname(fileURLToPath(import.meta.url));
  const testRoot = await mkdtemp(process.env.HSON_VSCODE_TEST_ROOT
    ? join(process.env.HSON_VSCODE_TEST_ROOT, "consumer-") : join(tmpdir(), "hson-vscode-consumer-"));
  const userDataDir = join(testRoot, "user");
  const extensionsDir = join(testRoot, "extensions");
  const workspace = join(testRoot, "workspace");
  const result = join(testRoot, "result.json");
  const extension = resolve(here, "../..");
  const repository = resolve(here, "../../../..");
  const exec = promisify(execFile);
  try {
    // Keep the startup Chat editor from receiving native typing commands.
    await mkdir(join(userDataDir, "User"), { recursive: true });
    await writeFile(join(userDataDir, "User", "settings.json"), JSON.stringify({ "chat.disableAIFeatures": true }));
    await mkdir(extensionsDir);
    await mkdir(workspace);
    const installed = unpackHson(workspace);
    linkPackedDependencies(repository, installed);
    await symlink(join(repository, "node_modules/typescript"), join(workspace, "node_modules/typescript"), "junction");
    await writeFile(join(workspace, "package.json"), '{"type":"module"}');
    await writeFile(join(workspace, "tsconfig.json"), JSON.stringify({
      compilerOptions: {
        strict: true, exactOptionalPropertyTypes: true, noUncheckedIndexedAccess: true,
        target: "ESNext", module: "NodeNext", types: [],
      },
      include: ["src/**/*.ts"],
    }));
    for (const [file, name, schema] of [
      ["state/shell.schema.ts", "DEMO_LIVEMAP_SCHEMA", `<defs <'Kind' <exact "color-sudoku">>> <ref "Kind">`],
      ["demos/cellsheet/cellsheet.state.ts", "CELL_SCHEMA", `<defs <'Cell' <object <'row' <number> 'column' <number>>>>> <array <ref "Cell">>`],
      ["demos/oklch/oklch.state.ts", "COLOR_SCHEMA", `<defs <'Channel' <number>>> <object <'lightness' <ref "Channel">>>`],
      ["demos/towl/towl.schema.ts", "TOWL_SCHEMA", `<defs <'State' <union [<exact "edit">, <exact "read">]>>> <ref "State">`],
    ]) {
      const source = join(workspace, "src/app", file);
      await mkdir(dirname(source), { recursive: true });
      await writeFile(source, 'import { Hson } from "hson-live";\nexport const ' + name
        + ' = Hson.schema`<hson:schema:data ' + schema + '>`;\n');
    }
    await runTests({
      extensionDevelopmentPath: extension,
      extensionTestsPath: resolve(here, "../../.test-dist/integration.cjs"),
      ...(process.env.HSON_VSCODE_EXECUTABLE === undefined
        ? { version: "1.95.3" }
        : { vscodeExecutablePath: process.env.HSON_VSCODE_EXECUTABLE }),
      launchArgs: [
        ...vscodeIsolationArgs,
        workspace,
        "--disable-workspace-trust",
        "--disable-extensions",
        `--user-data-dir=${userDataDir}`,
        `--extensions-dir=${extensionsDir}`,
      ],
      extensionTestsEnv: { HSON_TEST_WORKSPACE: workspace, HSON_SCHEMA_CONSUMER_TEST: "1", HSON_REQUIRE_NATIVE_TYPING: "0", HSON_VSCODE_TEST_RESULT: result },
    });
    await assertEditorCompletion(result, { mode: "consumer", extension });
    if (process.platform !== "win32") {
      await new Promise(resolveWait => setTimeout(resolveWait, 500));
      const { stdout } = await exec("ps", ["-axo", "command="]);
      const zombie = stdout.split("\n").find(line => line.includes("hson-schema.mjs watch") && line.includes(workspace));
      if (zombie !== undefined) throw new Error(`Extension disposal left a Schema watcher running: ${zombie.trim()}`);
    }
  } finally {
    await rm(testRoot, { recursive: true, force: true });
  }

});
