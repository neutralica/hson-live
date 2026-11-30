import assert from "node:assert/strict";
import { test } from "node:test";
import { rm } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const extensionRoot = fileURLToPath(new URL("..", import.meta.url));
export const entryPoints = {
  scratchpads: "tests/scratchpads.test.ts",
  appearance: ["tests/appearance.test.ts", "built"],
  "appearance-integration": "tests/integration/appearance.ts",
  house: ["tests/house.test.ts", "built"],
  bindings: ["tests/bindings.test.ts", "built"],
  "native-semantic": ["tests/native-semantic-tokens.test.ts", "built"],
  "house-integration": "tests/integration/house.ts",
  unit: ["tests/runtime.test.ts", "dist"],
  workspace: "tests/workspace-diagnostics.test.ts",
  settings: "tests/settings.test.ts",
  "status-ui": "tests/status-ui.test.ts",
  structural: "tests/structural-editing.test.ts",
  depth: ["tests/delimiter-depth.test.ts", "built"],
  "local-host": ["tests/local-host.test.ts", "dist"],
  "local-host-process": ["tests/local-host-process.test.ts", "local-host"],
  "local-host-extension": ["tests/local-host-extension.test.ts", "local-host"],
  "development-actions": "tests/development-actions.test.ts",
  integration: "tests/integration/suite.ts",
  "baseline-integration": "tests/integration/baseline.ts",
  "legibility-integration": "tests/integration/legibility.ts",
  baseline: ["tests/baseline.test.ts", "built"],
  benchmark: "tests/benchmark.ts",
};

// Entries with an additional runtime dependency opt into its group. VS Code
// launches select their own integration entry and the benchmark is manual.
export function editorNodeFiles(group) {
  const paths = group === "standalone" ? ["tests/grammar.test.mjs", "tests/vscode-local.test.mjs"]
    : group === "built" ? ["tests/themes.test.mjs"] : [];
  for (const [name, entry] of Object.entries(entryPoints)) {
    const [source, lane = "source"] = typeof entry === "string" ? [entry] : entry;
    if (source.endsWith(".test.ts") && lane === group) paths.push(".test-dist/" + name + ".cjs");
  }
  return paths;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  await test("Build the editor test bundles", async () => {
    const { build } = await import("esbuild");
    await rm(new URL("../.test-dist", import.meta.url), { recursive: true, force: true });
    const { metafile } = await build({
      absWorkingDir: extensionRoot,
      entryPoints: Object.fromEntries(Object.entries(entryPoints).map(([name, entry]) =>
        [name, typeof entry === "string" ? entry : entry[0]])),
      outdir: ".test-dist",
      metafile: true,
      outExtension: { ".js": ".cjs" },
      bundle: true,
      external: ["vscode", "typescript"],
      format: "cjs",
      platform: "node",
      target: "node20",
      legalComments: "none",
      logLevel: "warning",
    });
    for (const name of Object.keys(entryPoints)) {
      assert.ok(metafile.outputs[".test-dist/" + name + ".cjs"], "Missing editor build output " + name);
    }
  });
}
