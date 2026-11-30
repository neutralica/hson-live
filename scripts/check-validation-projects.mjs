import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { readFile } from "node:fs/promises";
import { basename, dirname, join, resolve } from "node:path";
import { test } from "node:test";
import { promisify } from "node:util";

const exec = promisify(execFile);
const [mode, ...projects] = process.argv.slice(2);
assert.ok(projects.length > 0, "No configured projects selected");
assert.ok(["typescript", "editor-typescript", "schema"].includes(mode), "Unknown project check");

for (const project of projects) {
  await test(mode + " project " + project, async () => {
    const authored = resolve(project);
    if (mode === "schema") {
      const { stdout } = await exec(process.execPath, ["--import=tsx", "scripts/hson-schema.mts", "check", "--project", project]);
      const result = JSON.parse(stdout);
      const directory = join(dirname(authored), ".hson", "compiler-input", basename(authored));
      const manifest = JSON.parse(await readFile(join(directory, "manifest.json"), "utf8"));
      assert.equal(result.hsonSchema, "check");
      assert.equal(result.project, join(directory, basename(authored)));
      assert.match(result.revision, /^[a-f0-9]{64}$/);
      assert.equal(result.revision, manifest.revision);
      console.log(result);
    } else {
      const compiler = resolve(mode === "editor-typescript" ? "editors/vscode-hson" : ".", "node_modules/typescript/bin/tsc");
      const { stdout } = await exec(process.execPath, [compiler, "-p", authored, "--noEmit", "--pretty", "false", "--listFiles"],
        { maxBuffer: 4 * 1024 * 1024 });
      const files = stdout.trim().split("\n");
      assert.ok(files.some(file => file.startsWith(dirname(authored) + "/") && !file.includes("/node_modules/") && /\.[cm]?tsx?$/.test(file)),
        "TypeScript did not report project source files");
      console.log(`TypeScript compiled ${project} (${files.length} files)`);
    }
  });
}
