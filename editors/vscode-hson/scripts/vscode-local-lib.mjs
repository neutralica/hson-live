import { spawn } from "node:child_process";
import { constants as fsConstants } from "node:fs";
import {
  access,
  copyFile,
  mkdir,
  mkdtemp,
  readFile,
  realpath,
  rename,
  rm,
  stat,
  symlink,
  writeFile,
} from "node:fs/promises";
import { delimiter, dirname, isAbsolute, join, relative, resolve } from "node:path";

import { assertInputs, GenerationError, guardDirectory, inventory, sha256, withGenerationLock } from "../../../scripts/build-generation.mjs";
import { produceDistribution, verifyDistribution } from "../../../scripts/distribution-generation.mjs";
import { bundleMaps, editorInputs, editorKind, packagePlan, pluginPath, verifyEditor } from "./editor-generation.mjs";
import { payloadDirectories, readVerifiedVsix } from "./vsix-payload.mjs";
import { uncoveredBundlePackages } from "./third-party-notices.mjs";

export { sha256 };

export const EXTENSION_ID = "terminal-gothic.hson-language";
export const CANONICAL_VSIX_NAME = "hson-language.vsix";
export const AUTHORITY_NAME = "hson-language.authority.json";
export const STABLE_MAC_CLI = "/Applications/Visual Studio Code.app/Contents/Resources/app/bin/code";

export class StageError extends Error {
  constructor(stage, message, cause) {
    super(`${stage}: ${message}`, { cause });
    this.name = "StageError";
    this.stage = stage;
  }
}

export function normalizeManifest(manifest) {
  const normalized = structuredClone(manifest);
  delete normalized.__metadata;
  return normalized;
}

export function extensionId(manifest) {
  return `${manifest.publisher}.${manifest.name}`;
}

export async function pathExists(path) {
  try {
    await access(path);
    return true;
  } catch {
    return false;
  }
}

export function runProcess(command, args, options = {}) {
  return new Promise((accept, reject) => {
    const child = spawn(command, args, {
      cwd: options.cwd,
      env: options.env,
      stdio: options.capture === false ? "inherit" : ["ignore", "pipe", "pipe"],
    });
    let stdout = "";
    let stderr = "";
    child.stdout?.on("data", chunk => { stdout += chunk; });
    child.stderr?.on("data", chunk => { stderr += chunk; });
    child.once("error", reject);
    child.once("close", code => accept({ code: code ?? 1, stdout, stderr }));
  });
}

async function requireSuccessful(stage, command, args, options = {}) {
  let result;
  try {
    result = await (options.runProcess ?? runProcess)(command, args, options);
  } catch (error) {
    throw new StageError(stage, `could not start ${command}`, error);
  }
  if (result.code !== 0) {
    const detail = (result.stderr || result.stdout).trim();
    throw new StageError(stage, detail || `${command} exited with ${result.code}`);
  }
  return result;
}

function canonicalJson(value) {
  if (Array.isArray(value)) return value.map(canonicalJson);
  if (value !== null && typeof value === "object") {
    return Object.fromEntries(Object.keys(value).sort().map(key => [key, canonicalJson(value[key])]));
  }
  return value;
}

function sameJson(left, right) {
  return JSON.stringify(canonicalJson(left)) === JSON.stringify(canonicalJson(right));
}

const defaultExtensionRoot = resolve(import.meta.dirname, "..");

async function canonicalEditorPath(extensionRoot) {
  const path = resolve(extensionRoot);
  const root = resolve(path, "../..");
  return resolve(await realpath(root), relative(root, path));
}

async function verifiedArtifact(vsixPath, expectedManifest, plan) {
  const { archive, ...artifact } = await readVerifiedVsix(vsixPath, plan);
  if (!sameJson(artifact.manifest, expectedManifest) || extensionId(artifact.manifest) !== EXTENSION_ID) {
    throw new StageError("artifact validation failure", "packaged extension manifest differs");
  }
  for (const path of bundleMaps) {
    const { sources } = JSON.parse(await archive.file(`extension/${path}`).async("string"));
    if (!Array.isArray(sources) || !sources.every(source => typeof source === "string")) {
      throw new StageError("artifact validation failure", `invalid packaged source map sources: ${path}`);
    }
    const uncovered = uncoveredBundlePackages(sources);
    if (uncovered.length > 0) {
      throw new StageError("artifact validation failure", `packaged ${path} includes packages without reviewed notices: ${uncovered.join(", ")}`);
    }
  }
  return artifact;
}

async function verifiedPlan(root, extensionRoot, generated) {
  const generation = generated ?? await verifyEditor(root, extensionRoot);
  const manifest = JSON.parse(await readFile(join(extensionRoot, "package.json"), "utf8"));
  const plan = await packagePlan(extensionRoot, manifest, generation);
  return { ...generation, manifest, plan };
}

export async function validateVsix(vsixPath, expectedManifest, extensionRoot = defaultExtensionRoot) {
  extensionRoot = await canonicalEditorPath(extensionRoot);
  return await withGenerationLock(resolve(extensionRoot, "../.."), "VSIX verification", async root => {
    const { manifest, plan } = await verifiedPlan(root, extensionRoot);
    if (!sameJson(manifest, expectedManifest)) throw new GenerationError("changed source inputs", "extension manifest");
    return verifiedArtifact(vsixPath, manifest, plan);
  });
}

export async function listPayload(extensionRoot) {
  extensionRoot = await canonicalEditorPath(extensionRoot);
  return await withGenerationLock(resolve(extensionRoot, "../.."), "VSIX inventory", async root => {
    const { plan } = await verifiedPlan(root, extensionRoot);
    return [...plan.keys()].sort();
  });
}

export async function packageCurrentSource(options) {
  const extensionRoot = await canonicalEditorPath(options.extensionRoot);
  const runner = options.runProcess ?? runProcess;
  return withGenerationLock(resolve(extensionRoot, "../.."), "toolkit update", async root => {
    try {
      await verifyDistribution(root);
    } catch (error) {
      if (!(error instanceof GenerationError) || error.stage === "unsafe build destination") throw error;
      process.stderr.write(`Rebuilding root distribution (${error.message}).\n`);
      const previousDirectory = process.cwd();
      try {
        process.chdir(root);
        await produceDistribution(root, "build");
      } finally {
        process.chdir(previousDirectory);
      }
    }
    const checkedInputs = await editorInputs(extensionRoot);
    if (options.runCheck) await options.runCheck();
    else await requireSuccessful("extension check failure", "npm", ["run", "check:source"], { cwd: extensionRoot, capture: false, runProcess: runner });

    assertInputs(checkedInputs, await editorInputs(extensionRoot), editorKind);
    if (options.runBuild) await options.runBuild();
    else {
      const { buildEditor } = await import("./build.mjs");
      await buildEditor(root, extensionRoot, checkedInputs);
    }
    return packageVerifiedEditor(root, extensionRoot, options);
  });
}

export async function packageBuiltExtension(options) {
  const extensionRoot = await canonicalEditorPath(options.extensionRoot);
  return withGenerationLock(resolve(extensionRoot, "../.."), "VSIX packaging", root =>
    packageVerifiedEditor(root, extensionRoot, options));
}

async function packageVerifiedEditor(root, extensionRoot, options) {
  const canonicalVsix = join(extensionRoot, CANONICAL_VSIX_NAME);
  const canonicalAuthority = join(extensionRoot, AUTHORITY_NAME);
  const runner = options.runProcess ?? runProcess;
  const { record, manifest, plan } = await verifiedPlan(root, extensionRoot);
  if (options.runWorktreeValidation) await options.runWorktreeValidation();
  else await requireSuccessful("artifact validation failure", "npm", ["run", "validate:artifact"], { cwd: extensionRoot, capture: false, runProcess: runner });

  const temporary = await mkdtemp(join(extensionRoot, ".hson-vsix-"));
  try {
    const staging = join(temporary, "extension");
    const temporaryVsix = join(temporary, CANONICAL_VSIX_NAME);
    const temporaryAuthority = join(temporary, AUTHORITY_NAME);
    for (const { source, path } of plan.values()) {
      const stagedPath = path.startsWith(pluginPath + "/") ? "typescript-plugin" + path.slice(pluginPath.length) : path;
      const destination = join(staging, stagedPath);
      await mkdir(dirname(destination), { recursive: true });
      await copyFile(source, destination);
    }
    await mkdir(join(staging, "node_modules"));
    await symlink("../typescript-plugin", join(staging, pluginPath), "junction");
    await writeFile(join(staging, ".vscodeignore"), "**\n" + [...plan.values()].map(({ path }) => `!${path}\n`).join(""));
    if (options.runPackager) await options.runPackager(temporaryVsix, staging);
    else {
      const vsce = join(extensionRoot, "node_modules", ".bin", "vsce");
      await requireSuccessful("packaging failure", vsce, ["package", "--no-yarn", "--follow-symlinks", "--out", temporaryVsix], {
        cwd: staging,
        capture: false,
        runProcess: runner,
      });
    }
    if (!await pathExists(temporaryVsix)) throw new StageError("packaging failure", "packager did not create the requested temporary VSIX");

    const artifact = await verifiedArtifact(temporaryVsix, manifest, plan);
    const current = await verifyEditor(root, extensionRoot);
    if (current.record.id !== record.id) {
      throw new GenerationError("mixed-generation output", "editor generation changed during VSIX packaging");
    }
    const authority = {
      format: 2,
      extension: { id: EXTENSION_ID, version: manifest.version },
      source: { ...record.git, inputSha256: sha256(JSON.stringify(record.inputs)), inputCount: Object.keys(record.inputs.source).length },
      generation: { editor: record.id, distribution: record.upstream },
      package: { file: CANONICAL_VSIX_NAME, sha256: artifact.vsixSha256, payloadSha256: artifact.payloadHashes },
      packagedAt: new Date().toISOString(),
    };
    await writeFile(temporaryAuthority, `${JSON.stringify(authority, null, 2)}\n`, { mode: 0o600 });

    // Both canonical objects are replaced under the producer lock. If the
    // pair is torn, archive and payload hashes make the old authority invalid.
    await rename(temporaryVsix, canonicalVsix);
    await rename(temporaryAuthority, canonicalAuthority);
    return { artifact, authority, canonicalVsix, canonicalAuthority, manifest };
  } finally {
    await rm(temporary, { recursive: true, force: true });
  }
}

function executableCandidates(name, pathValue) {
  if (isAbsolute(name) || name.includes("/")) return [resolve(name)];
  return String(pathValue ?? "").split(delimiter).filter(Boolean).map(folder => join(folder, name));
}

async function resolveExecutable(name, pathValue) {
  for (const candidate of executableCandidates(name, pathValue)) {
    try {
      await access(candidate, fsConstants.X_OK);
      return candidate;
    } catch {}
  }
  return undefined;
}

async function validateCli(path, runner) {
  const result = await runner(path, ["--version"], {});
  if (result.code !== 0) return undefined;
  const version = result.stdout.split(/\r?\n/).map(line => line.trim()).find(line => /^\d+\.\d+\.\d+/.test(line));
  return version ? { path, version, channel: "Stable" } : undefined;
}

export async function discoverVsCodeCli(options = {}) {
  const env = options.env ?? process.env;
  const runner = options.runProcess ?? runProcess;
  if (env.HSON_VSCODE_CLI !== undefined && env.HSON_VSCODE_CLI !== "") {
    const explicit = await resolveExecutable(env.HSON_VSCODE_CLI, env.PATH);
    if (!explicit) throw new StageError("invalid explicit CLI", `HSON_VSCODE_CLI is not executable: ${env.HSON_VSCODE_CLI}`);
    const validated = await validateCli(explicit, runner);
    if (!validated) throw new StageError("invalid explicit CLI", `HSON_VSCODE_CLI did not report a VS Code version: ${explicit}`);
    return { ...validated, source: "HSON_VSCODE_CLI" };
  }

  const fromPath = await resolveExecutable("code", env.PATH);
  if (fromPath) {
    const validated = await validateCli(fromPath, runner);
    if (validated) return { ...validated, source: "PATH" };
  }

  const stablePath = options.stablePath ?? STABLE_MAC_CLI;
  if (await pathExists(stablePath)) {
    const validated = await validateCli(stablePath, runner);
    if (validated) return { ...validated, source: "Stable fallback" };
  }
  throw new StageError("CLI not found", "set HSON_VSCODE_CLI or install the Stable VS Code 'code' command");
}

export function parseInstalledExtensions(output) {
  const installed = new Map();
  for (const line of output.split(/\r?\n/)) {
    const match = line.trim().match(/^([^@\s]+)@([^\s]+)$/);
    if (match) installed.set(match[1].toLowerCase(), match[2]);
  }
  return installed;
}

export async function queryInstalledExtension(cli, options = {}) {
  const runner = options.runProcess ?? runProcess;
  const result = await runner(cli.path, ["--list-extensions", "--show-versions"], {});
  if (result.code !== 0) {
    throw new StageError("installed extension query failure", (result.stderr || result.stdout).trim() || `CLI exited with ${result.code}`);
  }
  return parseInstalledExtensions(result.stdout).get(EXTENSION_ID.toLowerCase());
}

export async function locateInstalledExtension(cli, options = {}) {
  const runner = options.runProcess ?? runProcess;
  const result = await runner(cli.path, ["--locate-extension", EXTENSION_ID], {});
  if (result.code !== 0) return undefined;
  const candidates = result.stdout.split(/\r?\n/).map(line => line.trim()).filter(Boolean).reverse();
  for (const candidate of candidates) {
    if (isAbsolute(candidate) && await pathExists(candidate) && (await stat(candidate)).isDirectory()) return candidate;
  }
  return undefined;
}

async function comparePayload(installedRoot, artifact) {
  const mismatches = [];
  const expected = {
    ...artifact.payloadHashes,
    ...Object.fromEntries([...payloadDirectories(Object.keys(artifact.payloadHashes))].map(dir => [dir, "directory"])),
  };
  let installed;
  try {
    const files = await inventory(installedRoot, ["."], { includeDirectories: true });
    installed = Object.fromEntries(Object.entries(files).map(([path, value]) => [path, Array.isArray(value) ? value[0] : value]));
  } catch (error) {
    return { match: false, mismatches: [error.message] };
  }
  // Some installers copy the archive's container manifest into the payload root.
  if (Object.hasOwn(installed, ".vsixmanifest")) expected[".vsixmanifest"] = artifact.vsixManifestSha256;
  for (const path of Object.keys(expected)) {
    if (!Object.hasOwn(installed, path)) mismatches.push(`missing artifact member: ${path}`);
  }
  for (const [path, digest] of Object.entries(installed)) {
    if (!Object.hasOwn(expected, path)) mismatches.push(`unexpected artifact member: ${path}`);
    else if (expected[path] !== digest) {
      if (path === "package.json") {
        try {
          const manifest = JSON.parse(await readFile(resolve(installedRoot, path), "utf8"));
          if (Object.hasOwn(manifest, "__metadata") && sameJson(normalizeManifest(manifest), artifact.manifest)) continue;
        } catch {}
      }
      mismatches.push(`modified artifact bytes: ${path}`);
    }
  }
  return { match: mismatches.length === 0, mismatches };
}

export async function compareInstalledPayload(installedRoot, vsixPath, expectedManifest, extensionRoot = defaultExtensionRoot) {
  return comparePayload(installedRoot, await validateVsix(vsixPath, expectedManifest, extensionRoot));
}

export async function inspectPackageAuthority(extensionRoot, { includeGenerated = false } = {}) {
  extensionRoot = await canonicalEditorPath(extensionRoot);
  const manifest = JSON.parse(await readFile(join(extensionRoot, "package.json"), "utf8"));
  const vsixPath = join(extensionRoot, CANONICAL_VSIX_NAME);
  const authorityPath = join(extensionRoot, AUTHORITY_NAME);
  const base = { manifest, vsixPath };
  try {
    return await withGenerationLock(resolve(extensionRoot, "../.."), "VSIX authority verification", async root => {
      let generated;
      if (includeGenerated) {
        try {
          const distribution = await verifyDistribution(root);
          base.distribution = { id: distribution.id };
          generated = await verifyEditor(root, extensionRoot, distribution);
          base.editor = { id: generated.record.id };
        } catch (error) {
          if (base.distribution) base.editor = { reason: error.message };
          else base.distribution = { reason: error.message };
        }
      }
      if (!await pathExists(vsixPath)) return { ...base, state: "missing", reason: "canonical VSIX is absent" };
      if (!await pathExists(authorityPath)) return { ...base, state: "unverified", reason: "missing provenance: canonical VSIX authority" };
      if (includeGenerated && !generated) throw new Error(base.editor?.reason ?? base.distribution.reason);

      const { record, plan } = await verifiedPlan(root, extensionRoot, generated);
      let authority;
      try { authority = JSON.parse(await readFile(authorityPath, "utf8")); }
      catch { throw new GenerationError("incomplete generation", "VSIX authority is unreadable"); }
      if (authority.format !== 2 || authority.extension?.id !== EXTENSION_ID ||
          authority.extension?.version !== manifest.version ||
          authority.generation?.editor !== record.id || authority.generation?.distribution !== record.upstream ||
          authority.source?.commit !== record.git?.commit || authority.source?.dirty !== record.git?.dirty ||
          authority.source?.inputSha256 !== sha256(JSON.stringify(record.inputs))) {
        throw new GenerationError("mixed-generation output", "VSIX authority does not belong to the current build");
      }
      const artifact = await verifiedArtifact(vsixPath, manifest, plan);
      if (authority.package?.file !== CANONICAL_VSIX_NAME || authority.package.sha256 !== artifact.vsixSha256 ||
          !sameJson(authority.package.payloadSha256, artifact.payloadHashes)) {
        throw new GenerationError("modified artifact bytes", "canonical VSIX differs from its authority");
      }
      return { ...base, state: "valid", artifact, authority };
    });
  } catch (error) {
    return { ...base, state: "stale", reason: error.message };
  }
}

export async function inspectStatus(options) {
  const packageState = await inspectPackageAuthority(options.extensionRoot, { includeGenerated: true });
  let cli;
  try {
    cli = options.cli ?? await discoverVsCodeCli(options);
  } catch (error) {
    return { status: "unknown", buildMatch: false, packageState, reason: error.message };
  }
  let installedVersion;
  try {
    installedVersion = await queryInstalledExtension(cli, options);
  } catch (error) {
    return { status: "unknown", buildMatch: false, cli, packageState, reason: error.message };
  }
  if (!installedVersion) {
    return { status: "absent", buildMatch: false, cli, packageState, reason: `${EXTENSION_ID} is not installed` };
  }
  let installedRoot;
  let locationError;
  try { installedRoot = await locateInstalledExtension(cli, options); }
  catch (error) { locationError = error.message; }
  if (installedVersion !== packageState.manifest.version) {
    return { status: "stale", buildMatch: false, cli, packageState, installedVersion, installedRoot, reason: `installed version ${installedVersion} differs from ${packageState.manifest.version}` };
  }
  if (packageState.state === "stale") {
    return { status: "stale", buildMatch: false, cli, packageState, installedVersion, installedRoot, reason: packageState.reason };
  }

  if (!installedRoot || packageState.state !== "valid") {
    return {
      status: "version-match",
      buildMatch: false,
      cli,
      packageState,
      installedVersion,
      installedRoot,
      reason: !installedRoot ? locationError ?? "installed payload location is unavailable" : packageState.reason,
    };
  }
  let comparison;
  try {
    comparison = await comparePayload(installedRoot, packageState.artifact);
  } catch (error) {
    return { status: "unknown", buildMatch: false, cli, packageState, installedVersion, installedRoot, reason: error.message };
  }
  if (!comparison.match) {
    return { status: "stale", buildMatch: false, cli, packageState, installedVersion, installedRoot, comparison, reason: comparison.mismatches[0] };
  }
  return { status: "current", buildMatch: true, cli, packageState, installedVersion, installedRoot, comparison };
}

export async function installCurrentSource(options) {
  const cli = options.cli ?? await discoverVsCodeCli(options);
  const packaged = await packageCurrentSource(options);
  const extensionRoot = await canonicalEditorPath(options.extensionRoot);
  const runner = options.runProcess ?? runProcess;
  await withGenerationLock(resolve(extensionRoot, "../.."), "VSIX install preflight", async root => {
    await guardDirectory(root, extensionRoot);
    const temporary = await mkdtemp(join(extensionRoot, ".hson-vsix-"));
    try {
      const installPath = join(temporary, CANONICAL_VSIX_NAME);
      await copyFile(packaged.canonicalVsix, installPath);
      if (sha256(await readFile(installPath)) !== packaged.artifact.vsixSha256) {
        throw new StageError("artifact validation failure", "canonical VSIX changed between packaging and installation");
      }
      const installResult = await runner(cli.path, ["--install-extension", installPath, "--force"], {});
      if (installResult.code !== 0) {
        throw new StageError("install failure", (installResult.stderr || installResult.stdout).trim() || `CLI exited with ${installResult.code}`);
      }
    } finally {
      await rm(temporary, { recursive: true, force: true });
    }
  });
  const installedVersion = await queryInstalledExtension(cli, options);
  if (!installedVersion) throw new StageError("installed extension absent afterward", `${EXTENSION_ID} was not listed after installation`);
  if (installedVersion !== packaged.manifest.version) {
    throw new StageError("installed version mismatch", `expected ${packaged.manifest.version}, found ${installedVersion}`);
  }

  const installedRoot = await locateInstalledExtension(cli, options);
  if (!installedRoot) return { ...packaged, cli, installedVersion, status: "version-match", buildMatch: false };
  const comparison = await comparePayload(installedRoot, packaged.artifact);
  if (!comparison.match) {
    throw new StageError("payload verification failure", comparison.mismatches[0]);
  }
  return { ...packaged, cli, installedVersion, installedRoot, comparison, status: "current", buildMatch: true };
}

export function displayPath(path, repositoryRoot) {
  const local = relative(repositoryRoot, path);
  return local && !local.startsWith("..") ? local : path;
}
