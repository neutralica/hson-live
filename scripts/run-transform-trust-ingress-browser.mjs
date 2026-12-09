import { once } from "node:events";
import { test } from "node:test";
import { spawn, spawnSync } from "node:child_process";
import { createServer } from "node:http";
import { copyFile, mkdir, mkdtemp, readFile, rm } from "node:fs/promises";
import { existsSync } from "node:fs";
import { join, resolve } from "node:path";
import { build } from "esbuild";
import { chromeIsolationArgs } from "./validation-host-flags.mjs";

const pilot = process.argv.includes("--pilot");
const engine = pilot ? "chrome" : process.env.HSON_TRANSFORM_TEST_BROWSER ?? "chrome";
if (engine !== "chrome" && engine !== "firefox") throw new Error("Expected chrome or firefox");
const firefox = engine === "firefox";

await test("Native " + engine + " HTML trust ingress and DedicatedWorker", async () => {
  const repositoryRoot = resolve(import.meta.dirname, "..");
  const temporaryRoot = join(repositoryRoot, "tmp");
  await mkdir(temporaryRoot, { recursive: true });
  const fixtureRoot = await mkdtemp(join(temporaryRoot, "transform-trust-ingress-"));

  function browserExecutable() {
    const candidates = firefox
      ? [process.env.HSON_FIREFOX_BIN, "/Applications/Firefox.app/Contents/MacOS/firefox", "firefox"]
      : [process.env.HSON_CHROME_BIN, "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
        "/Applications/Chromium.app/Contents/MacOS/Chromium", "google-chrome", "chromium"];
    for (const candidate of candidates) {
      if (candidate === undefined || (candidate.includes("/") && !existsSync(candidate))) continue;
      if (pilot && candidate.startsWith("/") && existsSync(candidate)) return candidate;
      if (spawnSync(candidate, ["--version"], { encoding: "utf8" }).status === 0) return candidate;
    }
    throw new Error("Transform trust-ingress acceptance requires " + engine + ".");
  }

  let server;
  let browser;
  let timeoutId;
  let completed;
  try {
    await copyFile(
      resolve(repositoryRoot, pilot ? "tests/pilot/trust.html" : "tests/browser/transform-trust-ingress.acceptance.html"),
      join(fixtureRoot, "index.html"),
    );
    const bundleOptions = { bundle: true, format: "esm", platform: "browser", metafile: true };
    const [windowBuild, workerBuild] = await Promise.all([
      build({
        ...bundleOptions,
        entryPoints: [resolve(repositoryRoot, pilot ? "tests/pilot/trust.mjs" : "tests/browser/transform-trust-ingress.entry.mjs")],
        outfile: join(fixtureRoot, "bundle.js"),
      }),
      build({
        ...bundleOptions,
        entryPoints: [resolve(repositoryRoot, pilot ? "tests/pilot/trust.mjs" : "tests/browser/transform-trust-ingress.worker.mjs")],
        outfile: join(fixtureRoot, "worker.js"), conditions: ["worker"],
      }),
    ]);
    const hasReader = (result) => Object.keys(result.metafile.inputs)
      .some((path) => /(?:^|\/)@federicocarboni\/saxe\//.test(path));
    if (hasReader(windowBuild) || !hasReader(workerBuild)) {
      throw new Error("Unexpected Window or worker XML reader condition");
    }

    const control = pilot && process.env.HSON_PILOT_CONTROL;
    let reportResult;
    const browserResult = new Promise((resolveResult) => { reportResult = resolveResult; });
    server = createServer(async (request, response) => {
      const url = new URL(request.url ?? "/", "http://127.0.0.1");
      if (url.pathname === "/__result") {
        response.writeHead(204).end();
        if (control === "silent-browser") { console.log("Ignored browser result for the negative control"); return; }
        reportResult({ status: url.searchParams.get("status"), detail: url.searchParams.get("detail") });
        return;
      }
      const script = url.pathname === "/bundle.js" || url.pathname === "/worker.js";
      let content = await readFile(join(fixtureRoot, script ? url.pathname.slice(1) : "index.html"), "utf8");
      if (!script) {
        content = content.replace("</body>", `<script>
        (() => {
          const report = () => {
            const status = document.documentElement.dataset.status;
            if (status !== "pass" && status !== "fail") return;
            fetch("/__result?status=" + encodeURIComponent(status) + "&detail=" + encodeURIComponent(document.documentElement.dataset.detail ?? ""));
          };
          new MutationObserver(report).observe(document.documentElement, { attributes: true });
          report();
        })();
      </script></body>`);
      }
      response.writeHead(200, { "content-type": script ? "text/javascript" : "text/html" });
      response.end(content);
    });
    await new Promise((resolveListen, rejectListen) => {
      server.once("error", rejectListen);
      server.listen(0, "127.0.0.1", resolveListen);
    });
    const address = server.address();
    if (address === null || typeof address === "string") throw new Error("Transform trust-ingress server has no TCP address.");
    const profile = join(fixtureRoot, "profile");
    await mkdir(profile);
    const browserArgs = firefox
      ? ["--headless", "--no-remote", "--profile", profile]
      : ["--headless=new", ...chromeIsolationArgs, "--disable-gpu", "--no-first-run", "--no-default-browser-check",
        "--user-data-dir=" + profile];
    browser = spawn(browserExecutable(), [...browserArgs, "http://127.0.0.1:" + address.port + "/"], {
      env: firefox ? { ...process.env, MOZ_DISABLE_UPDATE_PROCESSING: "1" } : process.env,
    });
    const browserClosed = once(browser, "close");
    void browserClosed.catch(() => {});
    await once(browser, "spawn");
    if (pilot) console.log("Chrome main pid", browser.pid);
    if (control === "interrupted-browser") browser.kill("SIGKILL");
    let stderr = "";
    browser.stderr.setEncoding("utf8");
    browser.stderr.on("data", (chunk) => { stderr += chunk; });
    const timed = new Promise((_, reject) => {
      timeoutId = setTimeout(() => reject(new Error("Transform trust-ingress browser acceptance timed out.\n" + stderr)), control === "silent-browser" ? 4000 : 30_000);
    });
    const exited = browserClosed.then(([code, signal]) => {
      throw Error(engine + " exited " + (signal ?? code) + " before reporting Transform trust-ingress acceptance.\n" + stderr);
    });
    const result = await Promise.race([browserResult, timed, exited]);
    if (result.status !== "pass") throw new Error(result.detail || "Transform trust-ingress browser acceptance failed.");
    if (pilot && (result.detail !== "Window and Worker" || browser.exitCode !== null || browser.signalCode !== null)) {
      throw Error("Incomplete native Window and Worker result: " + JSON.stringify(result));
    }
    process.stdout.write(`Transform trust-ingress browser acceptance passed (${result.detail}).\n`);
    completed = true;
  } finally {
    if (timeoutId !== undefined) clearTimeout(timeoutId);
    if (browser !== undefined && browser.exitCode === null && browser.signalCode === null) {
      const closed = new Promise((resolveClose) => browser.once("close", resolveClose));
      browser.kill("SIGTERM");
      await closed;
    }
    if (server !== undefined) await new Promise((resolveClose) => server.close(resolveClose));
    await rm(fixtureRoot, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
  if (pilot && completed) process.send?.({ witness: "window-and-worker", pid: browser.pid });
});
