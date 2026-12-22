#!/usr/bin/env node
import { execFile } from "node:child_process";
import { lstat, readFile, realpath, stat } from "node:fs/promises";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

import { isWithin, withGenerationLock } from "../../../scripts/build-generation.mjs";
import { verifyDistribution } from "../../../scripts/distribution-generation.mjs";


const extensionRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const repositoryRoot = resolve(extensionRoot, "../..");

function sourceLabel(authority) {
  if (!authority) return "unverified";
  const short = authority.source.commit === "unknown" ? "unknown" : authority.source.commit.slice(0, 12);
  return `${short}${authority.source.dirty ? "-dirty" : ""}`;
}

function printStatus(result) {
  const { packageState } = result;
  const generation = state => state?.id ?? (state?.reason ? `invalid or unavailable (${state.reason})` : "unknown");
  process.stdout.write([
    "Hson VS Code extension",
    "",
    `VS Code:               ${result.cli ? `${result.cli.channel} ${result.cli.version}` : "unavailable"}`,
    `CLI:                   ${result.cli?.path ?? "unavailable"}`,
    `Root distribution:     ${generation(packageState.distribution)}`,
    `Generated editor:      ${generation(packageState.editor)}`,
    `VSIX:                  ${relative(repositoryRoot, packageState.vsixPath)}`,
    `Packaged editor:       ${packageState.authority?.generation.editor ?? `${packageState.state} (${packageState.reason})`}`,
    `SHA-256:               ${packageState.artifact?.vsixSha256 ?? "unavailable"}`,
    `Source:                ${sourceLabel(packageState.authority)}`,
    `Installed version:     ${result.installedVersion ?? (result.status === "absent" ? "absent" : "unknown")}`,
    `Installed location:    ${result.installedRoot ?? "unavailable"}`,
    `Installed generation:  ${result.buildMatch ? packageState.authority.generation.editor : "unknown"}`,
    `Loaded editor/SDK:      unknown`,
    `Installed status:      ${result.status === "current" ? "payload matches verified VSIX" : result.status}`,
    ...(result.reason ? [`Reason:                ${result.reason}`] : []),
    "",
  ].join("\n"));
}

async function printConsumer(directory) {
  const consumer = await realpath(resolve(process.env.INIT_CWD ?? process.cwd(), directory));
  const manifest = JSON.parse(await readFile(join(consumer, "package.json"), "utf8"));
  const declared = manifest.dependencies?.["hson-live"] ?? manifest.devDependencies?.["hson-live"] ??
    manifest.optionalDependencies?.["hson-live"] ?? manifest.peerDependencies?.["hson-live"];
  const slot = join(consumer, "node_modules", "hson-live");
  const slotInfo = await lstat(slot).catch(error => {
    if (error.code !== "ENOENT") throw error;
  });
  process.stdout.write([
    `Consumer:            ${consumer}`,
    `Declared dependency: ${declared ?? "undeclared"}`,
    `Local package slot:  ${slotInfo?.isSymbolicLink() ? `link to ${await realpath(slot).catch(() => "unavailable target")}` :
      slotInfo ? "present on disk" : "absent"}`, "",
  ].join("\n"));
  let entry;
  try {
    const { stdout } = await promisify(execFile)(process.execPath, [
      "--input-type=module", "--eval", 'console.log(import.meta.resolve("hson-live"))',
    ], { cwd: consumer });
    entry = fileURLToPath(stdout.trim());
  } catch {
    throw new Error("Node ESM could not resolve hson-live from this directory. Check the declared dependency and its installed target.");
  }
  process.stdout.write(`Node ESM entry:      ${entry}\n`);
  if (!(await stat(entry).catch(error => {
    if (error.code !== "ENOENT") throw error;
  }))?.isFile()) throw new Error("The resolved entry is missing. Check the linked checkout's build or the pinned package payload.");
  const canonicalEntry = await realpath(entry);
  const root = await realpath(repositoryRoot);
  if (!isWithin(join(root, "dist"), canonicalEntry)) {
    process.stdout.write("Root generation:     outside this checkout's dist (unverified here). Check that the resolved path matches the intended dependency.\n");
    return;
  }
  const record = await withGenerationLock(root, "consumer generation verification", async () => {
    try { return await verifyDistribution(root); }
    catch (error) { throw new Error(`${error.message}. Run npm run build in ${root} once the reported issue is resolved.`); }
  });
  if (!Object.hasOwn(record.outputs, relative(root, canonicalEntry).replaceAll("\\", "/"))) {
    throw new Error("Resolved entry is outside the verified distribution inventory.");
  }
  process.stdout.write(`Root generation:     ${record.id} (verified)\n`);
}

async function main(command, ...args) {
  if (command === "status" && args.length === 2 && args[0] === "--consumer") return printConsumer(args[1]);
  const {
    EXTENSION_ID, displayPath, discoverVsCodeCli, inspectStatus, installCurrentSource, listPayload,
    packageBuiltExtension, packageCurrentSource,
  } = await import("./vscode-local-lib.mjs");
  if (command === "status") {
    if (args.length !== 0) throw new Error("usage: vscode:status [--consumer <application directory>]");
    printStatus(await inspectStatus({ extensionRoot }));
    return;
  }
  if (command === "package-list") {
    process.stdout.write((await listPayload(extensionRoot)).join("\n") + "\n");
    return;
  }
  if (command === "package" || command === "package-built") {
    const packageExtension = command === "package" ? packageCurrentSource : packageBuiltExtension;
    const result = await packageExtension({ extensionRoot, repositoryRoot });
    process.stdout.write([
      "Hson VS Code extension packaged",
      "",
      `Extension: ${EXTENSION_ID}`,
      `Version:   ${result.manifest.version}`,
      `VSIX:      ${displayPath(result.canonicalVsix, repositoryRoot)}`,
      `SHA-256:   ${result.artifact.vsixSha256}`,
      `Source:    ${sourceLabel(result.authority)}`,
      "",
    ].join("\n"));
    return;
  }

  const cli = await discoverVsCodeCli();
  process.stdout.write(`Selected VS Code CLI: ${cli.path}\n`);
  if (command === "install") {
    const result = await installCurrentSource({ extensionRoot, repositoryRoot, cli });
    process.stdout.write([
      "Hson VS Code extension installation",
      "",
      `Extension: ${EXTENSION_ID}`,
      `Version:   ${result.manifest.version}`,
      `Installed: ${result.buildMatch ? `verified editor generation ${result.authority.generation.editor}` : "version confirmed, generation unknown"}`,
      "Loaded:    unknown",
      `VSIX:      ${displayPath(result.canonicalVsix, repositoryRoot)}`,
      `SHA-256:   ${result.artifact.vsixSha256}`,
      "",
      "Reload VS Code:",
      "  Developer: Reload Window",
      "",
    ].join("\n"));
    return;
  }
  throw new Error("usage: vscode-local.mjs package|package-built|package-list|install|status");
}

main(...process.argv.slice(2)).catch(error => {
  process.stderr.write(`Hson VS Code: ${error.stage ? error.message : `tooling failure: ${error.message}`}\n`);
  process.exitCode = 1;
});
