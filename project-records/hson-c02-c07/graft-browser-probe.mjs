import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { once } from "node:events";
import { createServer } from "node:http";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import { withChrome } from "../../scripts/pilot/chrome.mjs";

const root = fileURLToPath(new URL("../../", import.meta.url));
const fixture = "tests/fixtures/cut5-graft-reentrancy-cases.mts";
const pin = "df5a48a15fac45677819ef6aaae5fd89e2b80610";
const nativeFiles = [
  "src/api/livetree/creation/graft.ts",
  "src/api/livetree/lifecycle/mutation-dom.ts",
  "src/api/livetree/lifecycle/public-lifecycle.ts",
  "src/api/livetree/lifecycle/runtime-detach.ts",
  "src/api/livetree/methods/appends.ts",
];
const mode = process.argv[2] ?? "current";
const compileOnly = process.argv[3] === "--compile-only";
assert.ok(["current", "inherited", "pinned-native"].includes(mode), "unknown comparison mode");
const controls = mode === "current" ? [] : [fixture, ...(mode === "pinned-native" ? nativeFiles : [])];
const overrides = new Map(controls.map(path => [
  resolve(root, path),
  execFileSync("git", ["show", pin + ":" + path], { cwd: root, encoding: "utf8" }),
]));
const bundle = await build({
  stdin: {
    resolveDir: root,
    contents: `
      import { cut5_graft_reentrancy_browser_cases } from "./${fixture}";
      const failures = [];
      try {
        const { cases } = await cut5_graft_reentrancy_browser_cases(async (name, run) => {
          try { await run(); } catch (cause) { failures.push([name, cause?.message ?? String(cause)]); }
        });
        globalThis.graftResult = { completed: cases, failures };
      } catch (cause) {
        globalThis.graftResult = { fatal: String(cause) };
      }
    `,
  },
  bundle: true,
  format: "esm",
  platform: "browser",
  write: false,
  plugins: [{
    name: "inherited-graft-comparison",
    setup(builder) {
      builder.onLoad({ filter: /\.m?ts$/ }, args => {
        const contents = overrides.get(args.path);
        return contents === undefined ? undefined : { contents, loader: "ts" };
      });
    },
  }],
});
if (compileOnly) {
  console.log(JSON.stringify({ mode, bundleBytes: bundle.outputFiles[0].contents.length }));
} else {
  const server = createServer((request, response) => {
    if (request.url === "/graft.js") {
      response.setHeader("Content-Type", "text/javascript");
      response.end(bundle.outputFiles[0].contents);
    } else {
      response.setHeader("Content-Type", "text/html");
      response.end('<!doctype html><html><body><script type="module" src="/graft.js"></script></body></html>');
    }
  }).listen(0, "127.0.0.1");
  await once(server, "listening");
  try {
    let result;
    const { version } = await withChrome(async ({ command, evaluate, until }) => {
      await command("Page.navigate", { url: "http://127.0.0.1:" + server.address().port });
      await until("Boolean(globalThis.graftResult)", "graft cases did not complete");
      result = await evaluate("globalThis.graftResult");
    });
    console.log(JSON.stringify({ mode, version, ...result }, null, 2));
    assert.equal(result.fatal, undefined);
    assert.equal(result.completed, mode === "current" ? 47 : 114);
    if (mode === "current") assert.deepEqual(result.failures, []);
  } finally {
    await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  }
}
