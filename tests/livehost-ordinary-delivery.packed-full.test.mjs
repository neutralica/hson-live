import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { appendFile, copyFile, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { packedRoot } from "../scripts/pack-validation.mjs";

const exec = promisify(execFile);
async function withInstalledConsumer(files, check) {
  const dir = await mkdtemp(join(tmpdir(), "hson-ordinary-consumer-"));
  try {
    const locked = JSON.parse(await readFile(new URL("../package-lock.json", import.meta.url)));
    const installed = locked.packages[""];
    const dependency = "file:./hson-live.tgz";
    const manifest = { name: "ordinary-consumer", private: true, type: "module", dependencies: { "hson-live": dependency } };
    const packages = { "": manifest, "node_modules/hson-live": {
      version: installed.version, resolved: dependency, dependencies: installed.dependencies, peerDependencies: installed.peerDependencies,
    } };
    // Use the producer's locked runtime dependencies and its tested TypeScript peer in the consumer.
    for (const [name, value] of Object.entries(locked.packages)) {
      if (name && (!value.dev || name === "node_modules/typescript")) {
        const { dev, ...metadata } = value;
        packages[name] = metadata;
      }
    }
    await copyFile(packedRoot, join(dir, "hson-live.tgz"));
    await writeFile(join(dir, "package.json"), JSON.stringify(manifest));
    await writeFile(join(dir, "package-lock.json"), JSON.stringify({ name: manifest.name, lockfileVersion: 3, packages }));
    await exec("npm", ["ci", "--ignore-scripts", "--no-fund", "--no-audit"], { cwd: dir, timeout: 90_000 });
    for (const file of files) await copyFile(new URL("./fixtures/" + file, import.meta.url), join(dir, file));
    const env = { ...process.env };
    delete env.NODE_OPTIONS;
    delete env.NODE_PATH;
    const run = file => exec(process.execPath, [file], { cwd: dir, env, timeout: 35_000 });
    await check(dir, run);
  } finally {
    await rm(dir, { force: true, recursive: true, maxRetries: 4, retryDelay: 100 });
  }
}

await test("Independent installed Application rejects invalid Event primaries and outcomes", async () => {
  await withInstalledConsumer(["livehost-event-diagnostics.mjs"], async (_dir, run) => {
    await run("livehost-event-diagnostics.mjs");
  });
});

await test("Independent installed Application serves ordinary Documents over HTTP", async () => {
  await withInstalledConsumer(["livehost-ordinary-app.mjs", "livehost-ordinary-control.mjs"], async (dir, runConsumer) => {
    const run = () => runConsumer("livehost-ordinary-control.mjs");
      const { stdout } = await run();
      assert.match(stdout, /Installed ordinary delivery passed/);
      const asset = stdout.match(/Matched module (\S+)/)[1];
      // Simulate another build of the same installed version in this disposable package only.
      await appendFile(join(dir, "node_modules/hson-live/dist/hosted-document-ordinary.js"),
        '\nif (typeof document === "undefined") throw new Error("Browser asset executed server-side");\n');
      await assert.rejects(run(), /Installed hosted receiver digest differs/);
      const dist = join(dir, "node_modules/hson-live/dist");
      const recordPath = join(dist, "hosted-document-generation.json");
      const record = JSON.parse(await readFile(recordPath, "utf8"));
      record.ordinary = createHash("sha256").update(await readFile(join(dist, "hosted-document-ordinary.js"))).digest("hex");
      await writeFile(recordPath, JSON.stringify(record) + "\n");
      const replacement = await run();
      assert.notEqual(replacement.stdout.match(/Matched module (\S+)/)[1], asset);
      console.log(stdout.trim());
  });
});
