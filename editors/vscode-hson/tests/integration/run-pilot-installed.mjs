import assert from "node:assert/strict";
import { glob, mkdir, mkdtemp, readFile, readdir, realpath, rm, symlink, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { build } from "esbuild";
import { compareInstalledPayload, EXTENSION_ID, sha256, validateVsix } from "../../scripts/vscode-local-lib.mjs";
import { fixtureLoopbackPort } from "./binding-colors.mjs";
import { installEditorVsix, runEditorWorkbench, withEditorRun } from "./workbench.mjs";

const [input, mode] = process.argv.slice(2);
if (!input || !["--inspect", "--installed"].includes(mode) || process.argv.length !== 4) {
  throw Error("Usage: node editors/vscode-hson/tests/integration/run-pilot-installed.mjs <archive.vsix> --inspect|--installed");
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
} else await withEditorRun(async () => {
  const temp = await realpath(await mkdtemp("/tmp/hson-m07-vsix-"));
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
        "editor.wordBasedSuggestions": "off", "editor.acceptSuggestionOnEnter": "on", "editor.quickSuggestions": false,
      }));
      assert.equal(sha256(await readFile(archive)), vsixSha256, "VSIX changed before installation");
      const installerPid = await installEditorVsix({ root: temp, user, extensions, archive });
      const installed = (await readdir(extensions)).filter(path => path.startsWith(EXTENSION_ID + "-"));
      assert.equal(installed.length, 1);
      const installedPath = join(extensions, installed[0]);
      assert.deepEqual(await compareInstalledPayload(installedPath, archive, manifest), { match: true, mismatches: [] });
      await symlink(project, join(workspace, "node_modules/hson-live"), "dir");
      await writeFile(join(workspace, "package.json"), '{"type":"module"}');
      await writeFile(join(workspace, "tsconfig.json"), '{"compilerOptions":{"strict":true,"module":"NodeNext"},"include":["authoring.ts"]}');
      await writeFile(join(workspace, "authoring.ts"), 'import { hsonTransform } from "hson-live/transform";\nhsonTransform.fromHson("\\x2b1").toNode();\n');
      await writeFile(join(workspace, "marker.mjs"), 'import { writeFileSync } from "node:fs"; writeFileSync("workspace-executed", "ran");');
      const appPort = await fixtureLoopbackPort();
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
      const workbenchPid = await runEditorWorkbench({
        root: temp, workspace, user, extensions, development: driver, tests: runner,
        trusted: !restricted, ui: true, colors: !restricted, timeout: 90000,
        env: { HSON_PILOT_RESULT: receipt, HSON_PILOT_WORKSPACE: workspace, HSON_PILOT_RESTRICTED: restricted ? "1" : "0",
          HSON_PILOT_INSTALLED: installedPath, HSON_PILOT_VERSION: manifest.version, HSON_PILOT_APP_PORT: String(appPort) },
      });
      const evidence = JSON.parse(await readFile(receipt, "utf8"));
      assert.deepEqual(evidence, { workspace, restricted, path: installedPath, version: manifest.version,
          diagnostic: join(workspace, "authoring.ts"), mixedScratchpad: true, ...(restricted ? { blocked: true, processWitnesses: "absent", accepted: true, undo: true, redo: true } : { corrected: true, accepted: true, undo: true, redo: true, hostedRequest: true, lastGoodAfterFailedBuild: true }) });
      result.profiles.push({ profile, installerPid, workbenchPid, evidence });
      if (!restricted) result.profiles.at(-1).paints = JSON.parse(await readFile(join(workspace, "binding-color-report.json"), "utf8"));
    }
    assert.equal(sha256(await readFile(archive)), vsixSha256, "VSIX changed during qualification");
  } finally {
    await rm(temp, { recursive: true, force: true, maxRetries: 5 });
  }
  console.log(JSON.stringify({ ...result, status: "passed", profilesRemoved: true }));
});
