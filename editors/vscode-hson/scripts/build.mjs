import { randomUUID } from "node:crypto";
import { mkdir, mkdtemp, readFile, realpath, rename, rm, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { basename, dirname, extname, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { isDeepStrictEqual } from "node:util";

import { generateThemes } from "./generate-themes.mjs";
import { readThirdPartyNotices, THIRD_PARTY_NOTICE_PATH } from "./third-party-notices.mjs";

const { assertInputs, coveredDigests, GenerationError, sha256, withGenerationLock, writeGeneration } = await import("../../../scripts/build-generation.mjs");
const { verifyDistribution } = await import("../../../scripts/distribution-generation.mjs");
const {
  assertEditorMembership, editorDestinations, editorInputs, editorKind, editorOutputs,
  executablePaths, generationBanner, gitIdentity, libraryFiles,
} = await import("./editor-generation.mjs");

// Called only while the checkout generation lock is held.
export async function buildEditor(root, extensionRoot, checkedInputs) {
  await generateThemes({ check: true });
  const destinations = await editorDestinations(root, extensionRoot);
  const distribution = await verifyDistribution(root);
  const inputs = checkedInputs ?? await editorInputs(extensionRoot);
  const libs = await libraryFiles(extensionRoot);
  const git = await gitIdentity(root);
  const id = randomUUID();
  const banner = generationBanner(id);
  const bundledNotice = "/*! Bundled by HSON. See dist/THIRD-PARTY-NOTICES.txt in this extension. */";
  const { build, stop } = await import("esbuild");
  const { default: ts } = await import("typescript");
  const configs = ["tsconfig.json", "src/tsserver-plugin/tsconfig.json"];
  for (const config of configs) {
    const { config: data, error } = ts.readConfigFile(join(extensionRoot, config), ts.sys.readFile);
    if (error || data.extends) throw new GenerationError("unrecorded build input", `editor bundle requires a self-contained ${config}`);
  }
  const covered = new Map([
    ...coveredDigests(root, distribution.inputs.source, distribution.inputs.dependencies, distribution.outputs),
    ...coveredDigests(extensionRoot, inputs.source, inputs.dependencies),
  ]);
  async function readChecked(path) {
    const digest = covered.get(resolve(path));
    if (!digest) throw new GenerationError("unrecorded build input", path);
    const contents = await readFile(path);
    if (sha256(contents) !== digest) throw new GenerationError("changed source or dependency inputs", path);
    return contents;
  }
  const notices = await readThirdPartyNotices(extensionRoot, async path => (await readChecked(path)).toString("utf8"));
  const verifiedLoader = {
    name: "hson-verified-inputs",
    setup(builder) {
      builder.onLoad({ filter: /\.(?:[cm]?[jt]s|[jt]sx|json|css)$/, namespace: "file" }, async ({ path }) => {
        const contents = await readChecked(path);
        const extension = extname(path).slice(1);
        const loader = extension.length === 3 && /^[cm][jt]s$/.test(extension) ? extension.slice(1) : extension;
        return { contents, loader, resolveDir: dirname(path) };
      });
    },
  };
  const temporary = await mkdtemp(join(extensionRoot, ".hson-editor-"));
  try {
    const staging = { dist: join(temporary, "dist"), plugin: join(temporary, "plugin") };
    await mkdir(staging.dist);
    await mkdir(join(staging.plugin, "dist"), { recursive: true });
    const common = {
      absWorkingDir: extensionRoot,
      bundle: true,
      write: false,
      metafile: true,
      plugins: [verifiedLoader],
      tsconfig: configs[0],
      format: "cjs",
      platform: "node",
      sourcemap: true,
      sourcesContent: true,
      legalComments: "inline",
      logLevel: "info",
    };
    const jobs = [
      {
        entryPoints: ["src/extension.ts"], target: "node20", external: ["vscode"],
        define: { "import.meta.url": "__hson_bundle_url" },
        banner: { js: `${banner}\n${bundledNotice}\nconst __hson_bundle_url = require("node:url").pathToFileURL(__filename).href;` },
      },
      { entryPoints: ["src/local-host-runner.ts"], target: "node22", banner: { js: banner } },
      {
        entryPoints: ["src/tsserver-plugin/tsserver-plugin.ts"], target: "node20", tsconfig: configs[1],
        banner: { js: `${banner}\n${bundledNotice}` },
      },
    ];
    for (const [index, job] of jobs.entries()) {
      const { outputFiles, metafile } = await build({ ...common, ...job, outfile: executablePaths[index] });
      for (const name of Object.keys(metafile.inputs)) {
        const path = resolve(extensionRoot, name);
        if (!covered.has(path)) throw new GenerationError("unrecorded build input", name);
      }
      const directory = index === 2 ? join(staging.plugin, "dist") : staging.dist;
      for (const file of outputFiles) await writeFile(join(directory, basename(file.path)), file.contents, { flag: "wx" });
    }
    await stop();
    await writeFile(join(staging.plugin, "package.json"), await readChecked(join(destinations.sourcePlugin, "package.json")));
    const require = createRequire(import.meta.url);
    const wasm = require.resolve("vscode-oniguruma/release/onig.wasm");
    await writeFile(join(staging.dist, "onig.wasm"), await readChecked(wasm));
    // TypeScript looks for its standard declarations beside the compiler bundle.
    for (const [name, path] of libs) await writeFile(join(staging.dist, name), await readChecked(path));
    await writeFile(join(temporary, THIRD_PARTY_NOTICE_PATH), notices);
    const outputs = await editorOutputs(temporary, staging);
    assertEditorMembership(outputs, libs);
    assertInputs(inputs, await editorInputs(extensionRoot), editorKind);
    await verifyDistribution(root, distribution.id);
    if (!isDeepStrictEqual(destinations, await editorDestinations(root, extensionRoot))) {
      throw new GenerationError("unsafe build destination", "editor destinations changed during production");
    }

    // Staged failures preserve the previous outputs. Once replacement starts,
    // the single editor record stays incomplete until all three outputs agree.
    await writeGeneration(root, editorKind, { status: "incomplete" });
    await rm(destinations.dist, { recursive: true, force: true });
    await rename(staging.dist, destinations.dist);
    await rm(join(destinations.plugin, "dist"), { recursive: true, force: true });
    await rename(join(staging.plugin, "dist"), join(destinations.plugin, "dist"));
    if (destinations.plugin !== destinations.sourcePlugin) {
      await rename(join(staging.plugin, "package.json"), join(destinations.plugin, "package.json"));
    }
    await writeGeneration(root, editorKind, { status: "complete", id, upstream: distribution.id, git, inputs, outputs });
  } finally {
    await stop();
    await rm(temporary, { recursive: true, force: true });
  }
}

const invoked = process.argv[1] && await realpath(process.argv[1]).catch(() => undefined);
if (invoked && pathToFileURL(invoked).href === import.meta.url) {
  await withGenerationLock(resolve(import.meta.dirname, "../../.."), "editor build", root => buildEditor(root, join(root, "editors/vscode-hson")));
}
