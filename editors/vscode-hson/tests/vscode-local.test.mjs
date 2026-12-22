import assert from "node:assert/strict";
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
    "package.json", "package-lock.json", "tsconfig.json", "scripts/build-generation.mjs",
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
  assert.equal((await inspect({ installedRoot: f.installRoot })).status, "current");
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
  assert.equal(scripts["vscode:status"], "npm --prefix editors/vscode-hson run vscode:status");
  assert.match(await readFile(join(editor, "scripts/vscode-local.mjs"), "utf8"), /Developer: Reload Window/);
});

await test("existing integration launchers retain isolated user-data and extension directories", async () => {
  const full = await readFile(join(editor, "tests", "integration", "run.mjs"), "utf8");
  const baseline = await readFile(join(editor, "tests", "integration", "run-baseline.mjs"), "utf8");
  for (const source of [full, baseline]) {
    assert.match(source, /--user-data-dir/); assert.match(source, /--extensions-dir/);
    assert.doesNotMatch(source, /vscode:install/);
  }
  assert.match(full, /downloadAndUnzipVSCode\(\{ version: "1\.95\.3", cachePath: vscodeCacheDir \}\)/);
});
