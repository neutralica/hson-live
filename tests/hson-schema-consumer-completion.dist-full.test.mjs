import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";

const root = resolve(import.meta.dirname, "..");

for (const [consumer, operation] of [
  ["hson-schema-consumer", "check"],
  ["hson-schema-document-consumer", "build"],
]) {
  test(`${consumer} rejects a silent generate or ${operation} exit`, context => {
    const temporary = mkdtempSync(join(tmpdir(), "hson-silent-schema-cli-"));
    context.after(() => rmSync(temporary, { recursive: true, force: true }));
    const preload = join(temporary, "silent-cli.mjs");
    writeFileSync(preload, `
      import { resolve } from "node:path";
      if (process.argv[1] && resolve(process.argv[1]) === ${JSON.stringify(resolve(root, "scripts/hson-schema.mts"))} &&
          process.argv[2] === process.env.HSON_TEST_SILENT_CLI_OPERATION) process.exit(0);
    `);
    const env = { ...process.env, NODE_OPTIONS: "--import=" + pathToFileURL(preload) };
    delete env.NODE_TEST_CONTEXT;
    for (const silent of ["generate", operation]) {
      env.HSON_TEST_SILENT_CLI_OPERATION = silent;
      const child = spawnSync(process.execPath, [`tests/${consumer}.dist-full.test.mjs`], { cwd: root, encoding: "utf8", env });
      assert.ifError(child.error);
      const output = child.stdout + child.stderr;
      assert.equal(child.status, 1, output);
      assert.match(output, new RegExp(silent + ": Hson Schema CLI did not report completion"));
    }
  });
}
