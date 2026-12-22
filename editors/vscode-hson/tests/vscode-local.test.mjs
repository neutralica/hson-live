import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmod, lstat, mkdir, mkdtemp, readFile, realpath, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { test } from "node:test";
import JSZip from "jszip";

import { inventory, sha256, withGenerationLock, writeGeneration } from "../../../scripts/build-generation.mjs";
import { rootInputs } from "../../../scripts/distribution-generation.mjs";
import { editorDestinations, editorInputs, editorKind, editorOutputs, payloadSources } from "../scripts/editor-generation.mjs";
import {
  AUTHORITY_NAME, CANONICAL_VSIX_NAME, EXTENSION_ID, compareInstalledPayload,
  discoverVsCodeCli, inspectPackageAuthority, inspectStatus, installCurrentSource,
  packageBuiltExtension, packageCurrentSource, validateVsix,
} from "../scripts/vscode-local-lib.mjs";

const editor = resolve(import.meta.dirname, "..");
const repository = resolve(editor, "../..");
const cli = { path: "/fake/code with spaces", version: "1.134.0", channel: "Stable" };
const plugin = "node_modules/hson-schema-typescript-plugin";

async function write(root, path, bytes) {
  const destination = join(root, path);
  await mkdir(dirname(destination), { recursive: true });
  await writeFile(destination, bytes);
}

async function fixture(t) {
  const root = await realpath(await mkdtemp(join(tmpdir(), "hson-local tooling ")));
  t.after(() => rm(root, { recursive: true, force: true }));
  const extensionRoot = join(root, "editors", "vscode-hson");
  const manifest = JSON.parse(await readFile(join(editor, "package.json")));
  for (const path of payloadSources(manifest)) await write(extensionRoot, path, await readFile(join(editor, path)));
  const built = {
    "dist/extension.js": "module.exports = 1;",
    "dist/local-host-runner.cjs": "module.exports = 2;",
    "dist/THIRD-PARTY-NOTICES.txt": "fixture notices",
    "dist/onig.wasm": "fixture wasm",
    "dist/lib.d.ts": "fixture TypeScript standard library",
    "typescript-plugin/dist/index.cjs": "module.exports = function fixture() {};",
  };
  for (const path of ["dist/extension.js", "dist/local-host-runner.cjs", "typescript-plugin/dist/index.cjs"]) {
    built[path + ".map"] = JSON.stringify({ version: 3, sources: ["../src/extension.ts"], mappings: "" });
  }
  for (const [path, contents] of Object.entries(built)) await write(extensionRoot, path, contents);
  for (const path of [
    ".vscodeignore", "package-lock.json", "tsconfig.json", "typescript-plugin/package.json",
    "scripts/build.mjs", "scripts/editor-generation.mjs", "scripts/generate-themes.mjs",
    "scripts/appearance-catalog.mjs", "scripts/third-party-notices.mjs",
    "scripts/vscode-local-lib.mjs", "scripts/vsix-payload.mjs",
    "src/extension.ts", "src/local-host-runner.ts", "src/appearance.ts", "src/appearance-bindings.ts",
    "src/tsserver-plugin/tsserver-plugin.ts", "src/tsserver-plugin/native-semantic-tokens.ts",
  ]) await write(extensionRoot, path, await readFile(join(editor, path)));
  await write(extensionRoot, "node_modules/typescript/package.json", '{"main":"index.js"}\n');
  await write(extensionRoot, "node_modules/typescript/index.js", "");
  await write(extensionRoot, "node_modules/typescript/lib.d.ts", built["dist/lib.d.ts"]);
  await symlink("../typescript-plugin", join(extensionRoot, plugin), "junction");
  for (const path of [
    "package.json", "package-lock.json", "tsconfig.json", "scripts/build-generation.mjs", "scripts/operation-lock.mjs",
    "scripts/distribution-generation.mjs", "scripts/hson-schema.mts", "scripts/build-hson-schema-cli.mjs",
    "scripts/hosted-bootstrap-build.mjs", "scripts/closed-schema-images.mjs",
  ]) await write(root, path, await readFile(join(repository, path)));
  await write(root, "src/index.ts", "export const witness = 1;\n");
  await write(root, "dist/index.js", "export const witness = 1;\n");
  await mkdir(join(root, "node_modules"));

  const sealEditor = () => withGenerationLock(root, "fixture editor generation", async actualRoot => {
    const destinations = await editorDestinations(actualRoot, extensionRoot);
    await writeGeneration(actualRoot, editorKind, {
      id: "fixture-editor", upstream: "fixture-root", status: "complete",
      git: { commit: "abcdef1234567890", dirty: false },
      inputs: await editorInputs(extensionRoot),
      outputs: await editorOutputs(extensionRoot, destinations),
    });
  });
  // Fixture records exercise the packaging and installer adapters with small
  // executables. Build-stage acceptance uses the real npm production routes.
  await withGenerationLock(root, "fixture root generation", async actualRoot => {
    await writeGeneration(actualRoot, "root distribution", {
      id: "fixture-root", status: "complete", inputs: await rootInputs(actualRoot),
      outputs: await inventory(actualRoot, ["dist"]),
    });
  });
  await sealEditor();

  const archive = join(extensionRoot, CANONICAL_VSIX_NAME);
  const installRoot = join(root, "extracted payload");
  const makeArchive = async (path, staging, change) => {
    const zip = new JSZip();
    zip.file("[Content_Types].xml", "fixture container");
    zip.file("extension.vsixmanifest", "fixture manifest");
    const paths = (await readFile(join(staging, ".vscodeignore"), "utf8")).split("\n")
      .filter(line => line.startsWith("!")).map(line => line.slice(1));
    for (const name of paths) {
      let bytes = await readFile(join(staging, name));
      let member = name;
      if (name === "LICENSE") member = "LICENSE.txt";
      if (name === "README.md") {
        member = "readme.md";
        const link = "../../docs/contracts/hson-schema-compiler-project-phase-4.md";
        bytes = bytes.toString().replace(link, "https://github.com/neutralica/hson-live/blob/HEAD/" + link);
      }
      zip.file("extension/" + member, bytes);
    }
    change?.(zip);
    await writeFile(path, await zip.generateAsync({ type: "nodebuffer" }));
  };
  const options = {
    extensionRoot, runCheck: async () => {}, runBuild: async () => {},
    runWorktreeValidation: async () => {}, runPackager: makeArchive,
  };
  return { root, extensionRoot, manifest, archive, installRoot, makeArchive, options, sealEditor };
}

async function extractInstalled(archive, installedRoot) {
  const zip = await JSZip.loadAsync(await readFile(archive));
  for (const [name, entry] of Object.entries(zip.files)) {
    if (entry.dir || !name.startsWith("extension/")) continue;
    const path = name.slice("extension/".length);
    let bytes = await entry.async("nodebuffer");
    if (path === "package.json") {
      const manifest = JSON.parse(bytes);
      manifest.__metadata = { installedTimestamp: 123, size: 456 };
      bytes = JSON.stringify(manifest);
    }
    await write(installedRoot, path, bytes);
  }
  await write(installedRoot, ".vsixmanifest", await zip.file("extension.vsixmanifest").async("nodebuffer"));
}

function fakeCli({ install, installedRoot, queryCode = 0, list = `${EXTENSION_ID}@0.1.6\n` } = {}) {
  return async (command, args) => {
    assert.equal(command, cli.path);
    if (args[0] === "--install-extension") await install?.(args);
    if (args[0] === "--list-extensions") return { code: queryCode, stdout: list, stderr: "query broke" };
    if (args[0] === "--locate-extension") return { code: installedRoot ? 0 : 1, stdout: installedRoot, stderr: "" };
    return { code: 0, stdout: "", stderr: "" };
  };
}

await test("VSIX production evidence and closed archive membership", async t => {
  const f = await fixture(t);
  const good = await packageCurrentSource(f.options);
  assert.equal(good.artifact.vsixSha256, sha256(await readFile(f.archive)));
  assert.equal(good.authority.generation.editor, "fixture-editor");
  assert.equal((await inspectPackageAuthority(f.extensionRoot)).state, "valid");
  const previous = await readFile(f.archive);
  const authority = await readFile(join(f.extensionRoot, AUTHORITY_NAME));

  for (const [change, reason] of [
    [zip => zip.file("extension/deep/history/hson-language.authority.json", "{}", { createFolders: false }), /unexpected artifact member.*deep\/history/],
    [zip => zip.remove(`extension/${plugin}/dist/index.cjs`), /missing artifact member.*index.cjs/],
    [zip => zip.remove("extension/dist/local-host-runner.cjs.map"), /missing artifact member.*local-host-runner.cjs.map/],
    [zip => zip.file("extension/dist/extension.js", "changed"), /modified artifact bytes.*extension.js/],
    [zip => zip.file("extension/dist/THIRD-PARTY-NOTICES.txt", "changed"), /modified artifact bytes.*NOTICES/],
    [zip => zip.file("extension/package.json", JSON.stringify({ ...f.manifest, contributes: {} })), /modified artifact bytes.*package.json/],
  ]) {
    await assert.rejects(packageBuiltExtension({
      ...f.options,
      runPackager: (path, staging) => f.makeArchive(path, staging, change),
    }), reason);
    assert.deepEqual(await readFile(f.archive), previous);
    assert.deepEqual(await readFile(join(f.extensionRoot, AUTHORITY_NAME)), authority);
  }

  const malformed = join(f.root, "malformed.vsix");
  await writeFile(malformed, "not a ZIP");
  await assert.rejects(validateVsix(malformed, f.manifest, f.extensionRoot), /malformed or unreadable VSIX/);
  await assert.rejects(packageBuiltExtension({
    ...f.options, runPackager: async () => { throw new Error("fixture packager stopped"); },
  }), /fixture packager stopped/);
  assert.deepEqual(await readFile(f.archive), previous);
});

await test("toolkit update holds the generation lock through checks and preserves the verified pair on failure", async t => {
  const f = await fixture(t);
  const good = await packageBuiltExtension(f.options);
  await assert.rejects(packageCurrentSource({
    ...f.options,
    runCheck: async () => {
      await assert.rejects(packageBuiltExtension(f.options), /lock contention|uncertain lock ownership/);
      throw new Error("fixture source check failed");
    },
    runBuild: async () => assert.fail("editor build started after a failed source check"),
  }), /fixture source check failed/);
  const source = join(f.extensionRoot, "src/extension.ts");
  const original = await readFile(source);
  await assert.rejects(packageCurrentSource({
    ...f.options,
    runCheck: () => writeFile(source, "changed during source check"),
    runBuild: async () => assert.fail("editor build started with unchecked source"),
  }), /changed source inputs.*src\/extension.ts/);
  await writeFile(source, original);
  const state = await inspectPackageAuthority(f.extensionRoot);
  assert.equal(state.state, "valid");
  assert.equal(state.artifact.vsixSha256, good.artifact.vsixSha256);
});

await test("packaging refuses changed inputs and modified or absent artifacts", async t => {
  const f = await fixture(t);
  await packageBuiltExtension(f.options);
  for (const path of [
    "src/local-host-runner.ts", "src/appearance.ts", "src/appearance-bindings.ts", "scripts/appearance-catalog.mjs",
    "src/tsserver-plugin/tsserver-plugin.ts", "src/tsserver-plugin/native-semantic-tokens.ts", "scripts/generate-themes.mjs",
    "themes/hson-house-dark-color-theme.json", "themes/hson-house-light-color-theme.json", "palettes/house.json", "images/hson-icon.png",
  ]) {
    const file = join(f.extensionRoot, path);
    const bytes = await readFile(file);
    await writeFile(file, "changed");
    assert.match((await inspectPackageAuthority(f.extensionRoot)).reason, /changed source inputs/, path);
    await writeFile(file, bytes);
  }
  await write(f.extensionRoot, "dist/local-host-runner.cjs", "changed");
  await assert.rejects(packageBuiltExtension(f.options), /modified artifact bytes.*local-host-runner/);
  await rm(join(f.extensionRoot, "dist/local-host-runner.cjs"));
  await assert.rejects(packageBuiltExtension(f.options), /missing artifact member.*local-host-runner/);
});

await test("matching installed payload allows installer metadata and rejects other changes", async t => {
  const f = await fixture(t);
  await packageBuiltExtension(f.options);
  await extractInstalled(f.archive, f.installRoot);
  const compare = () => compareInstalledPayload(f.installRoot, f.archive, f.manifest, f.extensionRoot);
  assert.deepEqual(await compare(), { match: true, mismatches: [] });
  const manifestPath = join(f.installRoot, ".vsixmanifest");
  const manifestBytes = await readFile(manifestPath);
  await writeFile(manifestPath, Buffer.concat([manifestBytes, Buffer.from("\n")]));
  assert.deepEqual(await compare(), { match: false, mismatches: ["modified artifact bytes: .vsixmanifest"] });
  await rm(manifestPath);
  assert.deepEqual(await compare(), { match: true, mismatches: [] });

  const nested = "dist/.vsixmanifest";
  await write(f.installRoot, nested, manifestBytes);
  const nestedMismatch = { match: false, mismatches: [`unexpected artifact member: ${nested}`] };
  assert.deepEqual(await compare(), nestedMismatch);
  await writeFile(manifestPath, manifestBytes);
  assert.deepEqual(await compare(), nestedMismatch);
  await rm(join(f.installRoot, nested));

  await rm(manifestPath);
  const target = join(f.root, "matching manifest");
  await writeFile(target, manifestBytes);
  await symlink(target, manifestPath);
  const linked = await compare();
  assert.equal(linked.match, false);
  assert.match(linked.mismatches[0], /unexpected artifact member or build input.*\.vsixmanifest$/);
  await rm(manifestPath);
  await mkdir(manifestPath);
  assert.deepEqual(await compare(), { match: false, mismatches: ["modified artifact bytes: .vsixmanifest"] });
  await rm(manifestPath, { recursive: true });
  await writeFile(manifestPath, manifestBytes);

  const installedPackage = join(f.installRoot, "package.json");
  const packageBytes = await readFile(installedPackage);
  await writeFile(installedPackage, JSON.stringify({ ...JSON.parse(packageBytes), version: "9.0.0" }));
  assert.deepEqual(await compare(), { match: false, mismatches: ["modified artifact bytes: package.json"] });
  await writeFile(installedPackage, packageBytes);
  const extra = "deep/history/hson-language.authority.json";
  await write(f.installRoot, extra, "{}");
  assert.ok((await compare()).mismatches.includes(`unexpected artifact member: ${extra}`));
  await rm(join(f.installRoot, "deep"), { recursive: true });
  await write(f.installRoot, "dist/extension.js", "changed");
  await rm(join(f.installRoot, "dist/local-host-runner.cjs"));
  const comparison = await compare();
  assert.equal(comparison.match, false);
  assert.ok(comparison.mismatches.includes("modified artifact bytes: dist/extension.js"));
  assert.ok(comparison.mismatches.includes("missing artifact member: dist/local-host-runner.cjs"));
});

await test("toolkit status distinguishes verified match, stale bytes and CLI evidence", async t => {
  const f = await fixture(t);
  await packageBuiltExtension(f.options);
  await extractInstalled(f.archive, f.installRoot);
  const inspect = options => inspectStatus({ ...f.options, cli, runProcess: fakeCli(options) });
  const match = await inspect({ installedRoot: f.installRoot });
  assert.equal(match.status, "current");
  assert.equal(match.packageState.distribution.id, "fixture-root");
  assert.equal(match.packageState.editor.id, "fixture-editor");
  assert.equal(match.packageState.authority.generation.editor, "fixture-editor");
  const noCli = await inspectStatus({ extensionRoot: f.extensionRoot, env: { HSON_VSCODE_CLI: "/missing/code" } });
  assert.equal(noCli.status, "unknown");
  assert.equal(noCli.packageState.state, "valid");
  assert.equal(noCli.packageState.editor.id, "fixture-editor");
  assert.equal((await inspect()).status, "version-match");
  assert.equal((await inspect({ list: "other.extension@1.0.0\n" })).status, "absent");
  assert.equal((await inspect({ queryCode: 2 })).status, "unknown");
  await write(f.installRoot, "dist/extension.js", "changed");
  assert.match((await inspect({ installedRoot: f.installRoot })).reason, /modified artifact bytes/);
});

await test("installer receives privately staged bytes verified against fresh canonical output", async t => {
  const f = await fixture(t);
  let installedPath;
  const install = async args => {
    assert.equal(args[2], "--force");
    installedPath = args[1];
    assert.equal(basename(installedPath), basename(f.archive));
    assert.notEqual(installedPath, f.archive);
    assert.deepEqual(await readFile(installedPath), await readFile(f.archive));
  };
  const execute = async options => installCurrentSource({ ...f.options, cli, runProcess: fakeCli(options) });
  assert.equal((await execute({ install })).status, "version-match");
  await assert.rejects(lstat(installedPath), { code: "ENOENT" });
  assert.equal((await execute({
    installedRoot: f.installRoot,
    install: async args => {
      await install(args);
      await extractInstalled(args[1], f.installRoot);
    },
  })).status, "current");
  await assert.rejects(execute({ list: "" }), /installed extension absent afterward/);
  await assert.rejects(execute({ list: `${EXTENSION_ID}@0.1.0\n` }), /installed version mismatch/);
  await assert.rejects(installCurrentSource({
    ...f.options, cli, runProcess: fakeCli({ install: () => assert.fail("installer start before packaging succeeded") }),
    runPackager: async () => { throw new Error("fixture packager stopped"); },
  }), /fixture packager stopped/);
});

await test("CLI and root script entry points retain their supported behavior", async t => {
  const dir = await mkdtemp(join(tmpdir(), "hson-code "));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const explicit = join(dir, "code override");
  const path = join(dir, "code");
  const stable = join(dir, "stable code");
  for (const command of [explicit, path, stable]) {
    await writeFile(command, "#!/bin/sh\nprintf '1.134.0\\n'\n");
    await chmod(command, 0o755);
  }
  assert.equal((await discoverVsCodeCli({ env: { HSON_VSCODE_CLI: explicit, PATH: dir }, stablePath: stable })).path, explicit);
  assert.equal((await discoverVsCodeCli({ env: { PATH: dir }, stablePath: stable })).path, path);
  assert.equal((await discoverVsCodeCli({ env: { PATH: "" }, stablePath: stable })).path, stable);
  await assert.rejects(discoverVsCodeCli({ env: { HSON_VSCODE_CLI: "/missing/code", PATH: dir }, stablePath: stable }), /invalid explicit CLI/);
  await assert.rejects(discoverVsCodeCli({ env: { PATH: "" }, stablePath: "/missing/code" }), /CLI not found/);
  const { scripts } = JSON.parse(await readFile(join(repository, "package.json")));
  assert.equal(scripts["toolkit:update"], "npm run vscode:install");
  assert.equal(scripts["vscode:package"], "npm --prefix editors/vscode-hson run package:vsix");
  assert.equal(scripts["vscode:install"], "npm --prefix editors/vscode-hson run vscode:install");
  assert.equal(scripts["vscode:status"], "npm --prefix editors/vscode-hson run vscode:status --");
  assert.match(await readFile(join(editor, "scripts/vscode-local.mjs"), "utf8"), /Developer: Reload Window/);
  await write(dir, "relative-consumer/package.json", JSON.stringify({ dependencies: { "hson-live": "file:../pinned" } }));
  await write(dir, "relative-consumer/node_modules/hson-live/package.json", JSON.stringify({ exports: "./index.mjs" }));
  await write(dir, "relative-consumer/node_modules/hson-live/index.mjs", "export {};\n");
  const status = spawnSync(process.execPath, [join(editor, "scripts/vscode-local.mjs"), "status", "--consumer", "relative-consumer"], {
    cwd: editor, env: { ...process.env, INIT_CWD: dir }, encoding: "utf8",
  });
  assert.equal(status.status, 0, status.stderr);
  assert.match(status.stdout, /Declared dependency:\s+file:\.\.\/pinned/);
  assert.match(status.stdout, /relative-consumer\/node_modules\/hson-live\/index\.mjs/);
});

await test("the baseline launcher starts Trusted and Restricted workbenches with private state", async t => {
  const root = await realpath(await mkdtemp(join(tmpdir(), "hson-workbench-")));
  t.after(() => rm(root, { recursive: true, force: true }));
  const app = join(root, "Fixture.app");
  const executable = join(app, "Contents/MacOS/Code");
  const product = "Fixture.app/Contents/Resources/app/product.json";
  const pin = { version: "1.148.0", commit: "661626d0e72f97806550790a98fb87116c9db825", applicationName: "code" };
  const capture = join(root, "invocations.jsonl");
  const driver = join(root, "driver.mjs");
  const preload = join(root, "preload.mjs");

  // Replace the host signing service for this inert executable only. The
  // real entry point, path setup, spawn, and cleanup still run.
  await writeFile(preload, `
    import assert from "node:assert/strict";
    import cp from "node:child_process";
    import { syncBuiltinESMExports } from "node:module";
    Object.defineProperty(process, "platform", { value: "darwin" });
    Object.defineProperty(process, "arch", { value: "arm64" });
    const spawn = cp.spawnSync;
    cp.spawnSync = (file, args, options) => {
      if (file !== "/usr/bin/codesign") return spawn(file, args, options);
      assert.equal(args.at(-1), ${JSON.stringify(app)});
      return { status: 0, stderr: "Authority=Developer ID Application: Microsoft Corporation (UBF8T346G9)\\n" };
    };
    syncBuiltinESMExports();
    process.env.NODE_OPTIONS = "--require=/fixture-must-not-inherit";
    process.env.VSCODE_PORTABLE = "/fixture-must-not-inherit";
    process.env.ELECTRON_RUN_AS_NODE = "1";
  `);
  await writeFile(driver, `
    import { appendFileSync, writeFileSync } from "node:fs";
    const args = process.argv.slice(2);
    const env = process.env;
    appendFileSync(env.HSON_FIXTURE_CAPTURE, JSON.stringify({
      args, cwd: process.cwd(), temp: env.TMPDIR, mode: env.HSON_WORKBENCH_MODE,
      leaked: ["NODE_OPTIONS", "VSCODE_PORTABLE", "ELECTRON_RUN_AS_NODE"].filter(name => name in env),
    }) + "\\n");
    const prefix = "--extensionDevelopmentPath=";
    writeFileSync(env.HSON_VSCODE_TEST_RESULT, JSON.stringify({
      mode: "baseline", version: "1.0.0", vscode: "1.148.0",
      trusted: args.includes("--disable-workspace-trust"),
      extension: args.find(arg => arg.startsWith(prefix)).slice(prefix.length),
    }));
  `);
  await write(root, product, JSON.stringify(pin));
  await write(root, "Fixture.app/Contents/MacOS/Code", '#!/bin/sh\nexec "$HSON_FIXTURE_NODE" "$HSON_FIXTURE_DRIVER" "$@"\n');
  await chmod(executable, 0o700);

  const environment = Object.fromEntries(Object.entries(process.env).filter(([name]) =>
    !/^(?:HSON_|VSCODE_|ELECTRON_|DYLD_|NODE_PATH$|NODE_OPTIONS$)/.test(name)));
  const invoke = (entry = [join(editor, "tests/integration/run-baseline.mjs")]) => {
    const result = spawnSync(process.execPath, ["--import", preload, ...entry], {
      cwd: root, timeout: 15_000, encoding: "utf8",
      env: { ...environment, HSON_VSCODE_EXECUTABLE: executable, HSON_VSCODE_TEST_ROOT: root,
        HSON_BASELINE_TESTS_PATH: driver, HSON_FIXTURE_NODE: process.execPath, HSON_FIXTURE_DRIVER: driver,
        HSON_FIXTURE_CAPTURE: capture },
    });
    assert.ifError(result.error);
    return result;
  };
  const launched = invoke();
  assert.equal(launched.status, 0, launched.stdout + launched.stderr);
  const recorded = await readFile(capture, "utf8");
  const launches = recorded.trim().split("\n").map(JSON.parse);
  assert.equal(launches.length, 2);
  for (const [index, { args, cwd, temp, mode, leaked }] of launches.entries()) {
    assert.equal(temp, cwd);
    assert.equal(mode, "hidden");
    assert.deepEqual(leaked, []);
    assert.equal(args.includes("--disable-workspace-trust"), index === 0);
    for (const flag of ["--hidden-window", "--skip-add-to-recently-opened", "--use-inmemory-secretstorage", "--use-mock-keychain"]) {
      assert.ok(args.includes(flag), flag);
    }
    const profile = join(cwd, index === 0 ? "user" : "restricted-user");
    for (const [flag, path] of Object.entries({
      "user-data-dir": profile, "extensions-dir": join(cwd, "extensions"),
      "shared-data-dir": join(profile, "shared"), "extensions-download-dir": join(profile, "downloads"),
      "agents-user-data-dir": join(profile, "agents-user"), "agents-extensions-dir": join(profile, "agents-extensions"),
      "agent-plugins-dir": join(profile, "agents-plugins"),
    })) {
      assert.deepEqual(args.filter(arg => arg.startsWith("--" + flag + "=")), [`--${flag}=${path}`]);
    }
    assert.ok(args.includes(`--extensionTestsPath=${driver}`));
    await assert.rejects(lstat(cwd), { code: "ENOENT" });
  }
  assert.equal(launches[0].cwd, launches[1].cwd);

  await write(root, product, JSON.stringify({ ...pin, commit: "0".repeat(40) }));
  const wrong = invoke();
  assert.equal(wrong.status, 1);
  assert.match(wrong.stdout + wrong.stderr, /wrong workbench identity/);
  await write(root, product, JSON.stringify(pin));

  const portable = join(root, "code-portable-data");
  await mkdir(portable);
  const hijacked = invoke();
  assert.equal(hijacked.status, 1);
  assert.match(hijacked.stdout + hijacked.stderr, /workbench isolation prerequisites failed.*Portable Mode/);
  assert.equal(await readFile(capture, "utf8"), recorded, "rejected invocations never started the executable");
});
