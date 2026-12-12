import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { copyFile, lstat, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const [input, cache] = process.argv.slice(2);
if (!input || process.argv.length > 4) throw Error("Usage: node scripts/pilot/npm.mjs <archive.tgz> [offline-cache]");
const archive = resolve(input);
const hash = bytes => createHash("sha256").update(bytes).digest("hex");
const digest = async file => hash(await readFile(file));
const sha256 = await digest(archive);
const project = resolve(import.meta.dirname, "../..");

function run(executable, args, { cwd = project, env = process.env, buffer = false } = {}) {
  return execFileSync(executable, args, { cwd, env, timeout: 120_000, maxBuffer: 6_000_000,
    stdio: buffer ? ["ignore", "pipe", "inherit"] : "inherit" });
}

const member = path => run("tar", ["-xOf", archive, "package/" + path], { buffer: true });
const files = run("tar", ["-tzf", archive], { buffer: true }).toString().trim().split("\n");
const manifest = JSON.parse(member("package.json"));
const lock = JSON.parse(await readFile(join(project, "package-lock.json")));
assert.equal(manifest.name, "hson-live");
assert.equal(manifest.version, lock.packages[""].version);
assert.deepEqual(manifest.dependencies, lock.packages[""].dependencies, "packed npm direct dependencies");
assert.deepEqual(manifest.peerDependencies, lock.packages[""].peerDependencies, "packed npm peers");
assert.equal(new Set(files).size, files.length, "duplicate tar members");
for (const path of files) {
  assert.match(path, /^package\//);
  assert.ok(!path.split("/").includes("..") && !path.split("/").includes("node_modules"), path);
}
for (const path of ["LICENSE", "licenses/federicocarboni-saxe.txt"]) {
  assert.ok(files.includes("package/" + path), "missing required npm notice " + path);
}
assert.deepEqual(member("LICENSE"), await readFile(join(project, "LICENSE")));
assert.deepEqual(member("licenses/federicocarboni-saxe.txt"),
  await readFile(join(project, "node_modules/@federicocarboni/saxe/LICENSE")));
const publicAsset = "dist/hosted-document.js";
const ordinaryAsset = "dist/hosted-document-ordinary.js";
const packed = member(publicAsset);
const ordinary = member(ordinaryAsset);
assert.equal(hash(packed), await digest(join(project, publicAsset)), "shipped public bootstrap differs from reviewed build");
assert.equal(hash(ordinary), await digest(join(project, ordinaryAsset)), "shipped ordinary bootstrap differs from reviewed build");

const directory = await mkdtemp(join(tmpdir(), "hson-m07-npm-"));
let result;
try {
  const dependency = "file:./hson-live.tgz";
  const consumer = { name: "pilot-consumer", type: "module", private: true,
    dependencies: { "hson-live": dependency } };
  const packages = { "": consumer, "node_modules/hson-live": {
    version: manifest.version, resolved: dependency, dependencies: manifest.dependencies,
    peerDependencies: manifest.peerDependencies, bin: manifest.bin,
    integrity: "sha512-" + createHash("sha512").update(await readFile(archive)).digest("base64"),
  } };
  for (const [name, metadata] of Object.entries(lock.packages)) {
    if (name && (!metadata.dev || name === "node_modules/typescript")) {
      const { dev, ...entry } = metadata;
      packages[name] = entry;
    }
  }
  await copyFile(archive, join(directory, "hson-live.tgz"));
  await writeFile(join(directory, "package.json"), JSON.stringify(consumer));
  await writeFile(join(directory, "package-lock.json"), JSON.stringify({ name: consumer.name, lockfileVersion: 3, packages }));
  const env = { ...process.env };
  delete env.NODE_PATH;
  delete env.NODE_OPTIONS;
  // This installed witness runs the ordinary delivery profile.
  delete env.HSON_P14_M7_CANDIDATE;
  delete env.HSON_P14_SCHEMA_IMAGES;
  delete env.npm_config_local_prefix;
  env.npm_config_userconfig = join(directory, "user.npmrc");
  env.npm_config_globalconfig = join(directory, "global.npmrc");
  if (cache) env.npm_config_cache = resolve(cache);
  const options = { cwd: directory, env };
  run("npm", ["ci", "--ignore-scripts", "--no-audit", "--no-fund", "--install-strategy=nested", ...(cache ? ["--offline"] : [])], options);
  const installed = join(directory, "node_modules/hson-live");
  assert.ok((await lstat(installed)).isDirectory(), "consumer must use an installed package");
  assert.equal(await digest(join(installed, publicAsset)), hash(packed), "installed public bootstrap differs from archive");
  assert.equal(await digest(join(installed, ordinaryAsset)), hash(ordinary), "installed ordinary bootstrap differs from archive");
  await copyFile(join(project, "tests/pilot/public.mjs"), join(directory, "public.mjs"));
  for (const file of ["consumer.ts", "tsconfig.json", "npm-installed.mjs"]) {
    await copyFile(join(project, "tests/pilot", file), join(directory, file));
  }
  for (const command of ["generate", "check"]) {
    run(process.execPath, ["node_modules/hson-live/dist/hson-schema.mjs", command, "--project", "tsconfig.json"], options);
  }
  // The installed-side module uses the package's own dependencies and browser
  // entry. The producer owns the unrelated CDP driver and Chrome profile.
  const { qualifyInstalledBrowser } = await import("../../tests/pilot/npm-browser.mjs");
  const browser = await qualifyInstalledBrowser(directory, env, { ordinary, publicBootstrap: packed });
  assert.equal(await digest(archive), sha256, "archive changed during npm qualification");
  result = { scope: "m07-npm-v1", status: "passed", sha256, bytes: (await lstat(archive)).size,
    moduleSha256: hash(packed), ordinaryModuleSha256: hash(ordinary), files: files.length, browser };
} finally {
  await rm(directory, { recursive: true, force: true, maxRetries: 4 });
}
console.log(JSON.stringify({ ...result, consumerRemoved: true }));
