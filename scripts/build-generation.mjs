import { createHash, randomUUID } from "node:crypto";
import { createReadStream } from "node:fs";
import { lstat, mkdir, readFile, readdir, realpath, rename, rm, stat, writeFile } from "node:fs/promises";
import { isAbsolute, join, relative, resolve, sep } from "node:path";
import { isDeepStrictEqual } from "node:util";

const stateDirectory = ".hson-build";
export const distributionKind = "root distribution";

export class GenerationError extends Error {
  constructor(kind, detail) {
    super(`${kind}: ${detail}`);
    this.stage = kind;
  }
}

export function sha256(bytes) {
  return createHash("sha256").update(bytes).digest("hex");
}

async function fileDigest(path, info) {
  const hash = createHash("sha256");
  if (info.size < 2 * 1024 * 1024) return sha256(await readFile(path));
  for await (const chunk of createReadStream(path)) hash.update(chunk);
  return hash.digest("hex");
}

async function optionalStat(path) {
  try { return await lstat(path); }
  catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
}

export function isWithin(root, path) {
  const local = relative(root, path);
  return local !== ".." && !local.startsWith(`..${sep}`) && !isAbsolute(local);
}

// A writable directory may be absent, but every existing component must
// be a real directory. Resolve intentional links before using this guard.
export async function guardDirectory(root, path) {
  if (!isWithin(root, path)) throw new GenerationError("unsafe build destination", path);
  let current = root;
  for (const segment of relative(root, path).split(sep).filter(Boolean)) {
    current = join(current, segment);
    const info = await optionalStat(current);
    if (!info) return;
    if (!info.isDirectory()) throw new GenerationError("unsafe build destination", current);
  }
}

export async function withGenerationLock(repositoryRoot, operation, action) {
  const root = await realpath(repositoryRoot);
  const state = join(root, stateDirectory);
  await guardDirectory(root, state);
  await mkdir(state, { recursive: true, mode: 0o700 });
  const active = join(state, "active");
  try { await mkdir(active, { mode: 0o700 }); }
  catch (error) {
    if (error.code !== "EEXIST") throw error;
    const owner = await readFile(join(active, "owner.json"), "utf8").then(JSON.parse).catch(() => undefined);
    if (Number.isSafeInteger(owner?.pid) && owner.pid > 0) {
      try { process.kill(owner.pid, 0); }
      catch (error) {
        if (error.code === "ESRCH") {
          throw new GenerationError("incomplete generation", `${owner.operation} owner exited. Confirm its writers have stopped before removing ${active}`);
        }
      }
    }
    throw new GenerationError("generation contention", `${owner?.operation ?? "another operation"} holds ${active}`);
  }
  try {
    await writeFile(join(active, "owner.json"), JSON.stringify({ pid: process.pid, operation }), { flag: "wx" });
    return await action(root);
  } finally {
    await rm(active, { recursive: true });
  }
}

export async function inventory(root, paths, { dependencies = false, omit = [], includeDirectories = false } = {}) {
  const files = [];
  const excluded = new Set(omit);
  async function visit(path, ancestors) {
    if (excluded.has(path)) return;
    const absolute = join(root, path);
    let info = await optionalStat(absolute);
    if (!info) throw new GenerationError("missing artifact member or build input", absolute);
    if (info.isSymbolicLink() && dependencies) {
      const target = await realpath(absolute);
      files.push([path.split(sep).join("/") + "@", target]);
      info = await stat(target);
    }
    if (info.isDirectory()) {
      if (includeDirectories && path !== ".") files.push([path.split(sep).join("/"), "directory"]);
      const resolved = dependencies ? await realpath(absolute) : absolute;
      if (ancestors.includes(resolved)) throw new GenerationError("cyclic build dependency", absolute);
      for (const name of (await readdir(absolute)).sort()) {
        await visit(join(path, name), [...ancestors, resolved]);
      }
    } else if (info.isFile()) {
      files.push([path.split(sep).join("/"), await fileDigest(absolute, info), info.mode & 0o111]);
    } else {
      throw new GenerationError("unexpected artifact member or build input", absolute);
    }
  }
  for (const path of [...paths].sort()) await visit(path, []);
  return Object.fromEntries(files.map(([path, hash, mode]) => [path, mode === undefined ? hash : [hash, mode]]));
}

// Coverage follows the links observed during the dependency inventory as
// well as their lexical names, so a compiler may report either spelling.
export function coveredDigests(root, ...inventories) {
  const digests = new Map();
  for (const files of inventories) {
    const links = Object.entries(files).filter(([, value]) => typeof value === "string")
      .map(([name, target]) => [name.slice(0, -1), target])
      .sort(([a], [b]) => b.length - a.length);
    for (const [path, value] of Object.entries(files)) {
      if (!Array.isArray(value)) continue;
      digests.set(resolve(root, path), value[0]);
      const link = links.find(([name]) => path === name || path.startsWith(name + "/"));
      if (link) digests.set(resolve(link[1], path.slice(link[0].length).replace(/^\//, "")), value[0]);
    }
  }
  return digests;
}

export function assertInventory(expected, actual, label, modified = "modified artifact bytes") {
  for (const name of Object.keys(expected)) {
    if (!Object.hasOwn(actual, name)) throw new GenerationError("missing artifact member", `${label}/${name}`);
  }
  for (const name of Object.keys(actual)) {
    if (!Object.hasOwn(expected, name)) throw new GenerationError("unexpected artifact member", `${label}/${name}`);
    if (!isDeepStrictEqual(actual[name], expected[name])) throw new GenerationError(modified, `${label}/${name}`);
  }
}

export function assertInputs(expected, actual, label) {
  for (const key of ["source", "dependencies", "toolchain"]) {
    const before = expected[key], after = actual[key];
    if (!isDeepStrictEqual(before, after)) {
      const different = [...new Set([...Object.keys(before), ...Object.keys(after)])]
        .find(name => !isDeepStrictEqual(before[name], after[name]));
      const diagnostic = key === "source" ? "changed source inputs" : `changed build ${key}`;
      throw new GenerationError(diagnostic, `${label}: ${different}`);
    }
  }
}

const nodeTool = fileDigest(process.execPath, await stat(process.execPath));

export async function nodeToolchain(root) {
  const override = process.env.ESBUILD_BINARY_PATH;
  return {
    node: [process.versions, process.platform, process.arch, await nodeTool],
    NODE_OPTIONS: process.env.NODE_OPTIONS ?? "",
    NODE_PATH: process.env.NODE_PATH ?? "",
    ESBUILD_BINARY_PATH: override ? [override, await fileDigest(resolve(root, override), await stat(resolve(root, override)))] : null,
    ESBUILD_WORKER_THREADS: process.env.ESBUILD_WORKER_THREADS ?? "",
  };
}

function recordPath(root, kind) {
  return join(root, stateDirectory, `${kind}.json`);
}

export async function writeGeneration(root, kind, record) {
  const destination = recordPath(root, kind);
  const temporary = destination + "." + randomUUID();
  try {
    await writeFile(temporary, JSON.stringify({ format: 1, kind, ...record }) + "\n", { flag: "wx", mode: 0o600 });
    await rename(temporary, destination);
  } finally {
    await rm(temporary, { force: true });
  }
}

export async function readGeneration(root, kind) {
  let record;
  try {
    const path = recordPath(root, kind);
    if (!(await lstat(path)).isFile()) throw new Error("not a regular file");
    record = JSON.parse(await readFile(path, "utf8"));
  } catch (error) {
    if (error.code === "ENOENT") throw new GenerationError("missing provenance", kind);
    throw new GenerationError("incomplete generation", `${kind} record is unreadable`);
  }
  if (record?.format !== 1 || record.kind !== kind || record.status !== "complete" ||
      !record.inputs?.source || !record.inputs?.dependencies || !record.inputs?.toolchain ||
      !record.outputs || typeof record.id !== "string") {
    throw new GenerationError("incomplete generation", kind);
  }
  return record;
}
