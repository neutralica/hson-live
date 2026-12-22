import { randomUUID } from "node:crypto";
import { spawn } from "node:child_process";
import { lstat, readFile, readdir, realpath, rm } from "node:fs/promises";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import {
  assertInputs, assertInventory, coveredDigests, distributionKind as kind, GenerationError, guardDirectory, inventory, isWithin, nodeToolchain,
  readGeneration, withGenerationLock, writeGeneration,
} from "./build-generation.mjs";

const sourcePaths = [
  "src", "package.json", "package-lock.json", "tsconfig.json",
  "scripts/build-generation.mjs", "scripts/operation-lock.mjs", "scripts/distribution-generation.mjs", "scripts/hson-schema.mts",
  "scripts/build-hson-schema-cli.mjs", "scripts/hosted-bootstrap-build.mjs", "scripts/closed-schema-images.mjs",
];

export async function rootInputs(root) {
  const paths = [...sourcePaths];
  const optionalSource = "_archive/strip-vsns.new.ts";
  if (await lstat(join(root, optionalSource)).catch(error => {
    if (error.code !== "ENOENT") throw error;
  })) paths.push(optionalSource);
  return {
    source: await inventory(root, paths),
    dependencies: await inventory(root, ["node_modules"], { dependencies: true }),
    toolchain: await nodeToolchain(root),
  };
}

export async function verifyDistribution(root, requiredId) {
  const record = await readGeneration(root, kind);
  if (requiredId !== undefined && record.id !== requiredId) {
    throw new GenerationError("stale upstream distribution", "editor outputs require another root generation");
  }
  await guardDirectory(root, join(root, "dist"));
  assertInputs(record.inputs, await rootInputs(root), kind);
  assertInventory(record.outputs, await inventory(root, ["dist"]), kind);
  return record;
}

async function execute(root, ...args) {
  await new Promise((accept, reject) => {
    const child = spawn(process.execPath, args, { cwd: root, stdio: "inherit" });
    child.once("error", reject);
    child.once("close", (code, signal) => code === 0 ? accept() :
      reject(new GenerationError("incomplete generation", `${args.join(" ")} ended with ${signal ?? code}`)));
  });
}

async function guardCompilerState(root, directory, inPlace = false) {
  await guardDirectory(root, directory);
  const names = await readdir(directory, { withFileTypes: true }).catch(error => {
    if (error.code !== "ENOENT") throw error;
    return [];
  });
  for (const entry of names) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) await guardCompilerState(root, path, inPlace);
    else if (!entry.isFile() || (inPlace && (await lstat(path)).nlink > 1)) throw new GenerationError("unsafe build destination", path);
  }
}

async function guardCompilerConfig(root, dist) {
  const { default: ts } = await import("typescript");
  const project = join(root, "tsconfig.json");
  const read = ts.readConfigFile(project, ts.sys.readFile);
  if (read.error) throw new GenerationError("changed source inputs", ts.flattenDiagnosticMessageText(read.error.messageText, "\n"));
  const { options } = ts.convertCompilerOptionsFromJson(read.config.compilerOptions, root, project);
  if (read.config.extends || read.config.references || !options.outDir || resolve(options.outDir) !== dist ||
      options.outFile || (options.declarationDir && !isWithin(dist, options.declarationDir))) {
    throw new GenerationError("unsafe build destination", "the library compiler must emit runtime and declarations beneath its own dist");
  }
}

async function verifyCompilerInputs(root, inputs) {
  const compilerState = join(root, ".hson", "compiler-input", "tsconfig.json", "manifest.json");
  const { observations, publication } = JSON.parse(await readFile(compilerState, "utf8"));
  const covered = coveredDigests(root, inputs.source, inputs.dependencies);
  for (const [key, digest] of observations) {
    if (!key.startsWith("text:") || typeof digest !== "string") continue;
    const path = key.slice("text:".length);
    if (!covered.has(path)) throw new GenerationError("unrecorded build input", path);
    if (covered.get(path) !== digest) throw new GenerationError("changed source or dependency inputs", path);
  }
  return publication;
}

// Called only while the checkout generation lock is held.
export async function produceDistribution(root, mode) {
  const dist = join(root, "dist");
  const schemas = ["--import=tsx", "scripts/hson-schema.mts"];
  await guardDirectory(root, dist);
  if (mode !== "clean") await guardCompilerConfig(root, dist);
  if (mode === "build") await guardCompilerState(root, join(root, ".hson", "compiler-input", "tsconfig.json"));
  if (mode === "schema-build") await guardCompilerState(root, dist, true);
  // The compiler and bootstrap use the canonical dist path. Invalidate the
  // old record before the first write and certify only after all stages.
  const inputs = mode === "build" ? await rootInputs(root) : undefined;
  await writeGeneration(root, kind, { status: "incomplete" });
  if (mode !== "schema-build") await rm(dist, { recursive: true, force: true });
  if (mode === "clean") return;
  if (mode === "schema-build") {
    await execute(root, ...schemas, "build", "--project", "tsconfig.json");
    return;
  }
  await execute(root, ...schemas, "generate", "--project", "tsconfig.json");
  const publication = await verifyCompilerInputs(root, inputs);
  await execute(root, ...schemas, "build", "--project", "tsconfig.json");
  if (publication !== await verifyCompilerInputs(root, inputs)) {
    throw new GenerationError("changed source or dependency inputs", "compiler publication changed during root emission");
  }
  const { buildSchemaCli } = await import("./build-hson-schema-cli.mjs");
  await buildSchemaCli({ expectedSource: inputs.source["scripts/hson-schema.mts"][0] });
  await execute(root, ...schemas, "generate", "--project", "tsconfig.json");
  await verifyCompilerInputs(root, inputs);
  const outputs = await inventory(root, ["dist"]);
  assertInputs(inputs, await rootInputs(root), kind);
  await writeGeneration(root, kind, { status: "complete", id: randomUUID(), inputs, outputs });
}

const invoked = process.argv[1] && await realpath(process.argv[1]).catch(() => undefined);
if (invoked && pathToFileURL(invoked).href === import.meta.url) {
  const mode = process.argv[2];
  if (!["build", "clean", "schema-build"].includes(mode)) throw new Error("Expected build, clean, or schema-build");
  await withGenerationLock(resolve(import.meta.dirname, ".."), mode, root => produceDistribution(root, mode));
}
