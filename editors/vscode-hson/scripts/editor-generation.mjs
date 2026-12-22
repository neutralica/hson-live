import { execFile } from "node:child_process";
import { lstat, readFile, readdir, realpath } from "node:fs/promises";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { promisify } from "node:util";

import {
  assertInputs, assertInventory, GenerationError, guardDirectory, inventory, isWithin, nodeToolchain,
  readGeneration, sha256,
} from "../../../scripts/build-generation.mjs";
import { verifyDistribution } from "../../../scripts/distribution-generation.mjs";

export const editorKind = "VS Code artifacts";
export const pluginName = "hson-schema-typescript-plugin";
export const pluginPath = `node_modules/${pluginName}`;
export const executablePaths = ["dist/extension.js", "dist/local-host-runner.cjs", `${pluginPath}/dist/index.cjs`];
export const generationBanner = id => `/* HSON build generation ${id} */`;
export const bundleMaps = executablePaths.map(path => path + ".map");

const extensionFiles = [
  "LICENSE", "README.md", "package.json", "language-configuration.json", "palettes/house.json",
  "images/hson-icon.png", "images/hson-final-dark.png", "images/hson-final-light.png",
  "syntaxes/hson.tmLanguage.json", "syntaxes/markdown-hson-codeblock.tmLanguage.json",
  "syntaxes/typescript-hson-event.tmLanguage.json", "syntaxes/typescriptreact-hson-event.tmLanguage.json",
  "themes/hson-house-dark-color-theme.json", "themes/hson-house-light-color-theme.json", "tsconfig.plugin.json",
];
const pluginFiles = ["package.json", "dist/index.cjs", "dist/index.cjs.map"];

export async function editorDestinations(repositoryRoot, extensionRoot) {
  await guardDirectory(repositoryRoot, extensionRoot);
  const dist = join(extensionRoot, "dist");
  await guardDirectory(repositoryRoot, dist);
  const sourcePlugin = join(extensionRoot, "typescript-plugin");
  await guardDirectory(repositoryRoot, sourcePlugin);
  const dependency = join(extensionRoot, pluginPath);
  const plugin = await realpath(dependency).catch(error => {
    throw new GenerationError("unsafe build destination", `${dependency}: ${error.message}`);
  });
  const nodeModules = join(extensionRoot, "node_modules");
  const resolvedModules = await realpath(nodeModules);
  if (!isWithin(extensionRoot, resolvedModules) ||
      (plugin !== sourcePlugin && plugin !== join(resolvedModules, pluginName))) {
    throw new GenerationError("unsafe build destination", `${dependency} resolves to ${plugin}; install the editor lockfile in this checkout`);
  }
  await guardDirectory(repositoryRoot, join(plugin, "dist"));
  return { dist, plugin, sourcePlugin };
}

export async function editorInputs(extensionRoot) {
  return {
    source: await inventory(extensionRoot, [
      ...extensionFiles, "src", "package-lock.json", "tsconfig.json", "typescript-plugin/package.json",
      "scripts/build.mjs", "scripts/editor-generation.mjs", "scripts/generate-themes.mjs",
      "scripts/appearance-catalog.mjs", "scripts/third-party-notices.mjs",
      "scripts/vscode-local-lib.mjs", "scripts/vsix-payload.mjs", ".vscodeignore",
    ]),
    dependencies: await inventory(extensionRoot, ["node_modules"], { dependencies: true, omit: [join("node_modules", pluginName)] }),
    toolchain: await nodeToolchain(extensionRoot),
  };
}

export async function libraryFiles(extensionRoot) {
  const require = createRequire(join(extensionRoot, "package.json"));
  const lib = dirname(require.resolve("typescript"));
  const names = (await readdir(lib)).filter(name => /^lib(?:\..+)?\.d\.ts$/.test(name)).sort();
  if (!names.includes("lib.d.ts")) throw new GenerationError("missing artifact member or build input", join(lib, "lib.d.ts"));
  return names.map(name => [name, join(lib, name)]);
}

export async function editorOutputs(extensionRoot, { plugin }) {
  const distribution = await inventory(extensionRoot, ["dist"]);
  const pluginEntry = await inventory(plugin, ["dist", "package.json"]);
  return {
    ...distribution,
    ...Object.fromEntries(Object.entries(pluginEntry).map(([path, digest]) => [`${pluginPath}/${path}`, digest])),
  };
}

export function assertEditorMembership(outputs, libs) {
  const expected = [
    ...executablePaths.slice(0, 2), ...bundleMaps.slice(0, 2),
    "dist/onig.wasm", "dist/THIRD-PARTY-NOTICES.txt",
    ...libs.map(([name]) => `dist/${name}`),
    ...pluginFiles.map(name => `${pluginPath}/${name}`),
  ];
  assertInventory(Object.fromEntries(expected.map(name => [name, true])),
    Object.fromEntries(Object.keys(outputs).map(name => [name, true])), editorKind);
}

export async function verifyEditor(repositoryRoot, extensionRoot, distribution) {
  const record = await readGeneration(repositoryRoot, editorKind);
  if (typeof record.upstream !== "string" || !record.upstream) {
    throw new GenerationError("incomplete generation", "editor record is missing its root distribution generation");
  }
  const destinations = await editorDestinations(repositoryRoot, extensionRoot);
  if (!distribution) distribution = await verifyDistribution(repositoryRoot, record.upstream);
  if (distribution.id !== record.upstream) {
    throw new GenerationError("stale upstream distribution", "rebuild the editor against the current root generation");
  }
  assertInputs(record.inputs, await editorInputs(extensionRoot), editorKind);
  const outputs = await editorOutputs(extensionRoot, destinations);
  assertEditorMembership(record.outputs, await libraryFiles(extensionRoot));
  for (const name of executablePaths) {
    if (!outputs[name] || outputs[name][0] === record.outputs[name][0]) continue;
    const path = name.startsWith(pluginPath + "/") ? join(destinations.plugin, name.slice(pluginPath.length + 1)) : join(extensionRoot, name);
    const head = (await readFile(path, "utf8")).slice(0, 300);
    const generation = /\/\* HSON build generation ([\da-f-]+) \*\//.exec(head)?.[1];
    if (generation && generation !== record.id) throw new GenerationError("mixed-generation output", name);
  }
  assertInventory(record.outputs, outputs, editorKind);
  return { record, destinations };
}

export function payloadSources(manifest) {
  const paths = [manifest.main, manifest.icon, ...manifest.contributes.languages.map(x => x.configuration),
    ...manifest.contributes.grammars.map(x => x.path), ...manifest.contributes.themes.map(x => x.path)]
    .filter(Boolean).map(path => path.replace(/^\.\//, ""));
  for (const path of paths) {
    if (path !== executablePaths[0] && !extensionFiles.includes(path)) {
      throw new GenerationError("unexpected artifact member", `manifest references ${path}`);
    }
  }
  if (manifest.contributes.typescriptServerPlugins?.length !== 1 ||
      manifest.contributes.typescriptServerPlugins[0].name !== pluginName) {
    throw new GenerationError("unexpected artifact member", "manifest must declare the packaged TypeScript plugin");
  }
  return extensionFiles;
}

export async function gitIdentity(root) {
  try {
    const git = promisify(execFile);
    const [head, status] = await Promise.all([
      git("git", ["rev-parse", "HEAD"], { cwd: root }),
      git("git", ["status", "--porcelain", "--untracked-files=normal"], { cwd: root }),
    ]);
    return { commit: head.stdout.trim(), dirty: status.stdout.trim().length > 0 };
  } catch {
    return { commit: "unknown", dirty: null };
  }
}

export async function packagePlan(extensionRoot, manifest, { record, destinations }) {
  const plan = new Map();
  for (const path of payloadSources(manifest)) {
    const source = join(extensionRoot, path);
    const target = path === "README.md" ? "readme.md" : path === "LICENSE" ? "LICENSE.txt" : path;
    let digest = record.inputs.source[path][0];
    if (path === "README.md") {
      const bytes = await readFile(source);
      if (sha256(bytes) !== digest) throw new GenerationError("changed source inputs", path);
      // The locked VSCE rewrites this relative link using the manifest's repository.
      const link = "../../docs/contracts/hson-schema-compiler-project-phase-4.md";
      const repository = manifest.repository.url.replace(/\.git$/, "");
      digest = sha256(bytes.toString("utf8").replace(`](${link})`, `](${repository}/blob/HEAD/${link})`));
    }
    plan.set(target, { source, path, digest });
  }
  for (const [path, [digest]] of Object.entries(record.outputs)) {
    const source = path.startsWith(pluginPath + "/")
      ? join(destinations.plugin, path.slice(pluginPath.length + 1)) : join(extensionRoot, path);
    plan.set(path, { source, path, digest });
  }
  return plan;
}
