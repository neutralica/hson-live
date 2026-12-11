import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { build } from "esbuild";
import { chromeIsolationArgs } from "../../scripts/validation-host-flags.mjs";

export async function runChromeProbe(source) {
  const chrome = process.env.HSON_CHROME_BIN ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
  const version = spawnSync(chrome, ["--version"], { encoding: "utf8" });
  assert.ifError(version.error);
  assert.equal(version.status, 0, version.stderr);
  const work = await mkdtemp(join(tmpdir(), "hson-p14-probe-"));
  try {
    const bundle = await build({
      stdin: { contents: source, resolveDir: fileURLToPath(new URL("../../", import.meta.url)) },
      alias: { "#hson-html-source": "./src/api/transform/parsers/html-source.window.ts" },
      bundle: true, platform: "browser", write: false,
    });
    const page = join(work, "index.html");
    await writeFile(page, '<!doctype html><meta charset="utf-8"><pre></pre><script src="probe.js"></script>');
    await writeFile(join(work, "probe.js"), bundle.outputFiles[0].text);
    const result = spawnSync(chrome, [
      "--headless=new", ...chromeIsolationArgs, "--disable-gpu", "--no-first-run",
      `--user-data-dir=${join(work, "profile")}`, "--virtual-time-budget=5000", "--dump-dom", pathToFileURL(page).href,
    ], { encoding: "utf8", timeout: 20_000 });
    assert.ifError(result.error);
    assert.equal(result.status, 0, result.stderr);
    const record = result.stdout.match(/<pre>(.*?)<\/pre>/s);
    assert.ok(record?.[1], "Chrome did not report a result.");
    const observed = JSON.parse(record[1]);
    console.log(version.stdout.trim());
    console.log(JSON.stringify(observed, null, 2));
    assert.equal(observed.error, undefined);
    return observed;
  } finally {
    await rm(work, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
}
