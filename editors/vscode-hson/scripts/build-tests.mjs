import assert from "node:assert/strict";
import { globSync } from "node:fs";
import { rm } from "node:fs/promises";
import { basename, matchesGlob, resolve } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const extensionRoot = fileURLToPath(new URL("..", import.meta.url));
const testPattern = "tests/*.test.{ts,mjs}";
const testFiles = (cwd = extensionRoot) => globSync(testPattern, { cwd }).sort();

export function editorNodeFiles(group, cwd, paths = testFiles(cwd)) {
  return paths.filter(file => matchesGlob(file, testPattern)).sort().flatMap(file => {
    const lane = /\.(built|dist|local-host)\.test\./.exec(file)?.[1] ?? (file.endsWith(".mjs") ? "standalone" : "source");
    if (lane !== group) return [];
    return file.endsWith(".ts") ? [".test-dist/" + basename(file, ".ts") + ".cjs"] : [file];
  });
}

// The running extension hosts have distinct entrypoints. Unit bundle names are
// derived from their test source names, including the preparation suffix.
if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  await test("Build the editor test bundles", async () => {
    const unitFiles = testFiles().filter(file => file.endsWith(".ts"));
    assert.ok(unitFiles.length, "No editor unit test sources");
    const entryPoints = {
      ...Object.fromEntries(unitFiles.map(file => [basename(file, ".ts"), file])),
      integration: "tests/integration/suite.ts",
      "appearance-integration": "tests/integration/appearance.ts",
      "baseline-integration": "tests/integration/baseline.ts",
      "house-integration": "tests/integration/house.ts",
      "legibility-integration": "tests/integration/legibility.ts",
      benchmark: "tests/benchmark.ts",
    };
    const { build } = await import("esbuild");
    await rm(new URL("../.test-dist", import.meta.url), { recursive: true, force: true });
    const { metafile } = await build({
      absWorkingDir: extensionRoot,
      entryPoints,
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
