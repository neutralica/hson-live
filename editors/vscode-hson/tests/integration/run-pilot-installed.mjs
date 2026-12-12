import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { glob, mkdir, mkdtemp, readFile, readdir, realpath, rm, symlink, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { createServer } from "node:net";
import { build } from "esbuild";
import { resolveCliArgsFromVSCodeExecutablePath } from "@vscode/test-electron";
import { compareInstalledPayload, EXTENSION_ID, sha256, validateVsix } from "../../scripts/vscode-local-lib.mjs";
import { monitor_appearance_ui } from "./appearance-driver.mjs";
import { binding_color_port, monitor_binding_colors } from "./binding-colors.mjs";
import { vscodeCliIsolationArgs, vscodeIsolationArgs } from "../../../../scripts/validation-host-flags.mjs";
import { runChild } from "../../../../scripts/validation-job.mjs";

const [input, mode] = process.argv.slice(2);
if (!input || !["--inspect", "--reserved"].includes(mode) || process.argv.length !== 4) {
  throw Error("Usage: node editors/vscode-hson/tests/integration/run-pilot-installed.mjs <archive.vsix> --inspect|--reserved");
}
const archive = resolve(input);
const extension = resolve(import.meta.dirname, "../..");
const project = resolve(extension, "../..");
const manifest = JSON.parse(await readFile(join(extension, "package.json"), "utf8"));
const { payloadHashes, vsixSha256 } = await validateVsix(archive, manifest);
const plugin = manifest.contributes.typescriptServerPlugins[0].name;
const libs = [];
for await (const file of glob("lib*.d.ts", { cwd: join(extension, "node_modules/typescript/lib") })) libs.push(file);
assert.ok(libs.length > 0);
const copied = Object.keys(payloadHashes).filter(path => /^dist\/lib.*\.d\.ts$/.test(path)).sort();
assert.deepEqual(copied, libs.map(path => "dist/" + path).sort());
for (const [path, expected] of [
  ...libs.map(name => ["dist/" + name, "node_modules/typescript/lib/" + name]),
  ["dist/onig.wasm", "node_modules/vscode-oniguruma/release/onig.wasm"],
  ["dist/extension.js", "dist/extension.js"],
  [`node_modules/${plugin}/dist/index.cjs`, `node_modules/${plugin}/dist/index.cjs`],
  ["dist/local-host-runner.cjs", "dist/local-host-runner.cjs"],
]) {
  assert.equal(payloadHashes[path], sha256(await readFile(join(extension, expected))), "VSIX member " + path);
}
const result = { scope: mode === "--inspect" ? "m07-vsix-archive-v1" : "m07-vsix-installed-v1", sha256: vsixSha256, version: manifest.version, mode,
  assets: Object.keys(payloadHashes).length, standardLibraries: libs.length, profiles: [] };
if (mode === "--inspect") {
  console.log(JSON.stringify({ ...result, status: "passed" }));
} else {
  const consoleState = spawnSync("/usr/sbin/ioreg", ["-n", "Root", "-d1"], { encoding: "utf8" });
  assert.equal(consoleState.status, 0);
  assert.match(consoleState.stdout, /"kCGSSessionOnConsoleKey"=Yes/);
  assert.doesNotMatch(consoleState.stdout, /"CGSSessionScreenIsLocked"=Yes/);
  const executable = "/Applications/Visual Studio Code.app/Contents/MacOS/Code";
  const [cli, ...cliArgs] = resolveCliArgsFromVSCodeExecutablePath(executable);
  const temp = await realpath(await mkdtemp("/tmp/hson-m07-vsix-"));
  let stop, signal;
  const handlers = ["SIGINT", "SIGTERM"].map(name => {
    const handle = () => { signal ??= name; stop?.(); };
    process.on(name, handle);
    return [name, handle];
  });
  const launch = async (label, command, args, env = process.env) => {
    assert.ok(!signal);
    const outcome = await runChild(command, args, { cwd: temp, log: "inherit", env, timeout: 90_000,
      supervise(callback) { stop = callback; if (signal) stop?.(); } });
    assert.deepEqual([outcome.code, outcome.signal, outcome.leftover, outcome.cleanupError, signal],
      [0, null, false, undefined, undefined], label + " failed or left child processes: " + JSON.stringify(outcome));
    return outcome.processId;
  };
  try {
    const runner = join(temp, "driver.cjs");
    const driver = join(temp, "driver");
    await mkdir(driver);
    await writeFile(join(driver, "package.json"), JSON.stringify({
      name: "m07-vsix-driver", publisher: "hson-tests", version: "0.0.0", engines: { vscode: "^1.95.0" },
    }));
    await build({ entryPoints: [join(import.meta.dirname, "pilot-installed.ts")], outfile: runner,
      bundle: true, platform: "node", format: "cjs", external: ["vscode"] });
    for (const profile of ["trusted", "restricted"]) {
      const restricted = profile === "restricted";
      const base = join(temp, profile), user = join(base, "user"), extensions = join(base, "ext");
      const workspace = join(base, "work"), receipt = join(base, "result.json");
      for (const directory of [join(user, "User"), extensions, join(workspace, ".vscode"), join(workspace, "node_modules")]) {
        await mkdir(directory, { recursive: true });
      }
      await writeFile(join(user, "User/settings.json"), JSON.stringify({
        "workbench.colorTheme": "Hson House Dark", "editor.wordWrap": "off",
        "workbench.startupEditor": "none", "chat.disableAIFeatures": true, "update.mode": "none",
        "security.workspace.trust.startupPrompt": "never", "editor.suggestOnTriggerCharacters": false,
        "editor.wordBasedSuggestions": "off",
      }));
      const args = [`--user-data-dir=${user}`, `--extensions-dir=${extensions}`];
      assert.equal(sha256(await readFile(archive)), vsixSha256, "VSIX changed before installation");
      const installerPid = await launch(profile + " install", cli, [...cliArgs, ...vscodeCliIsolationArgs,
        ...args, "--install-extension", archive, "--force"]);
      const installed = (await readdir(extensions)).filter(path => path.startsWith(EXTENSION_ID + "-"));
      assert.equal(installed.length, 1);
      const installedPath = join(extensions, installed[0]);
      assert.deepEqual(await compareInstalledPayload(installedPath, archive, manifest), { match: true, mismatches: [] });
      await symlink(project, join(workspace, "node_modules/hson-live"), "dir");
      await writeFile(join(workspace, "package.json"), '{"type":"module"}');
      await writeFile(join(workspace, "tsconfig.json"), '{"compilerOptions":{"strict":true,"module":"NodeNext"},"include":["authoring.ts"]}');
      await writeFile(join(workspace, "authoring.ts"), 'import { hsonTransform } from "hson-live/transform";\nhsonTransform.fromHson("\\x2b1").toNode();\n');
      await writeFile(join(workspace, "marker.mjs"), 'import { writeFileSync } from "node:fs"; writeFileSync("workspace-executed", "ran");');
      const appPort = await binding_color_port();
      await writeFile(join(workspace, "node-wrapper"), `#!/bin/sh\nprintf used > node-executed\nexec '${process.execPath}' "$@"\n`, {mode: 0o700});
      await writeFile(join(workspace, "app.mjs"), `
        import { writeFileSync } from "node:fs";
        import { hsonLiveHost, hsonLiveMap } from "hson-live";
        writeFileSync("application-imported", "yes");
        export const application = () => {
          writeFileSync("factory-executed", "yes");
          const locus = hsonLiveMap.locus.create({ page: {
            document: '<html <head/> <body <h1 "ED01 hosted page"/>/>/>', access: "shared",
          } }, { authorizeProjection: ({requested}) => requested });
          const app = hsonLiveHost.create({name: "ed01-vsix"});
          app.bind(locus);
          app.GET("/", locus.doc.must("page"));
          return app;
        };
      `);
      await writeFile(join(workspace, ".vscode/settings.json"), JSON.stringify({
        "hson.localHost.entry": "app.mjs", "hson.localHost.nodeExecutable": join(workspace, "node-wrapper"),
        "hson.localHost.port": appPort, "hson.localHost.buildCommand": `"${process.execPath}" marker.mjs`,
      }));
      const listener = createServer();
      await new Promise((accept, reject) => { listener.once("error", reject); listener.listen(0, "127.0.0.1", accept); });
      const { port } = listener.address();
      await new Promise(done => listener.close(done));
      const monitor = restricted ? undefined : monitor_appearance_ui(workspace, port);
      const colors = restricted ? undefined : monitor_binding_colors(workspace, port);
      try {
        const workbenchPid = await launch(profile + " workbench", executable, [
          ...vscodeIsolationArgs, ...args, workspace, "--skip-welcome", "--skip-release-notes", "--disable-updates",
          `--extensionDevelopmentPath=${driver}`, `--extensionTestsPath=${runner}`,
          ...(restricted ? [] : ["--disable-workspace-trust", `--remote-debugging-port=${port}`]),
        ], { ...process.env, HSON_PILOT_RESULT: receipt, HSON_PILOT_WORKSPACE: workspace,
          HSON_PILOT_RESTRICTED: restricted ? "1" : "0", HSON_PILOT_INSTALLED: installedPath, HSON_PILOT_VERSION: manifest.version, HSON_PILOT_APP_PORT: String(appPort) });
        const evidence = JSON.parse(await readFile(receipt, "utf8"));
        assert.deepEqual(evidence, { workspace, restricted, path: installedPath, version: manifest.version,
          diagnostic: join(workspace, "authoring.ts"), mixedScratchpad: true, ...(restricted ? { blocked: true, processWitnesses: "absent" } : { corrected: true, accepted: true, undo: true, hostedRequest: true, lastGoodAfterFailedBuild: true }) });
        result.profiles.push({ profile, installerPid, workbenchPid, evidence });
        if (colors) result.profiles.at(-1).paints = JSON.parse(await readFile(join(workspace, "binding-color-report.json"), "utf8"));
      } finally {
        monitor?.stop(); colors?.stop();
        await Promise.all([monitor?.done, colors?.done]);
      }
    }
    assert.equal(sha256(await readFile(archive)), vsixSha256, "VSIX changed during qualification");
  } finally {
    await rm(temp, { recursive: true, force: true, maxRetries: 5 });
    for (const [name, handle] of handlers) process.removeListener(name, handle);
  }
  console.log(JSON.stringify({ ...result, status: "passed", profilesRemoved: true }));
}
