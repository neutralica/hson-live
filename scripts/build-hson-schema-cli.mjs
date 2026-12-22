import { randomUUID } from "node:crypto";
import { chmodSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { realpath } from "node:fs/promises";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { stop } from "esbuild";
import ts from "typescript";
import {
  distributionKind, GenerationError, guardDirectory, sha256, withGenerationLock, writeGeneration,
} from "./build-generation.mjs";

function replaceFile(path, contents, executable = false) {
  const staging = path + "." + randomUUID();
  try {
    writeFileSync(staging, contents, { flag: "wx" });
    if (executable) chmodSync(staging, 0o755);
    renameSync(staging, path);
  } finally {
    rmSync(staging, { force: true });
  }
}

export async function buildSchemaCli({ ordinaryOnly = false, expectedSource } = {}) {
  const root = resolve(import.meta.dirname, "..");
  const dist = join(root, "dist");
  await guardDirectory(root, dist);
  const sourcePath = join(root, "scripts/hson-schema.mts");
  const source = readFileSync(sourcePath);
  if (expectedSource !== undefined && sha256(source) !== expectedSource) {
    throw new GenerationError("changed source inputs", sourcePath);
  }
  const result = ts.transpileModule(source.toString("utf8"), {
    compilerOptions: {
      target: ts.ScriptTarget.ESNext,
      module: ts.ModuleKind.ESNext,
      sourceMap: false,
    },
    fileName: sourcePath,
  });
  replaceFile(join(dist, "hson-schema.mjs"), result.outputText, true);

  // In an immutable release directory, write the hosted generation last.
  const { build_hosted_bootstrap } = await import("./hosted-bootstrap-build.mjs");
  const { COMPILER_REVISION } = await import(new URL("../dist/api/livemap/closed/canonical-profile.js", import.meta.url));
  const { hosted_builtin_inventory, hosted_runtime_digest } = await import(new URL("../dist/api/livehost/node/livehost.node-hosted-generation.js", import.meta.url));
  const generation = {
    format: 1, compiler: COMPILER_REVISION, runtime: hosted_runtime_digest(new URL("../dist/", import.meta.url)),
    builtins: ordinaryOnly ? [] : hosted_builtin_inventory(),
    ordinary: null, economical: null,
  };
  try {
    for (const profile of ordinaryOnly ? ["public", "ordinary"] : ["public", "ordinary", "closed"]) {
      const { outputFiles: [bootstrap] } = await build_hosted_bootstrap(profile);
      replaceFile(bootstrap.path, bootstrap.contents);
      const digest = sha256(bootstrap.contents);
      if (profile === "ordinary") generation.ordinary = digest;
      if (profile === "closed") generation.economical = digest;
    }
  } finally {
    await stop();
  }
  if (ordinaryOnly) rmSync(join(dist, "hosted-document-closed.js"), { force: true });
  rmSync(join(dist, "hosted-document-closed-pins.json"), { force: true });
  replaceFile(join(dist, "hosted-document-generation.json"), JSON.stringify(generation) + "\n");
}

const invoked = process.argv[1] && await realpath(process.argv[1]).catch(() => undefined);
if (invoked && pathToFileURL(invoked).href === import.meta.url) {
  const args = process.argv.slice(2);
  if (args.length > 1 || args.length === 1 && args[0] !== "--ordinary-only") throw new Error("Invalid hosted build argument.");
  await withGenerationLock(resolve(import.meta.dirname, ".."), "Schema CLI and bootstrap rebuild", async root => {
    await guardDirectory(root, join(root, "dist"));
    await writeGeneration(root, distributionKind, { status: "incomplete" });
    await buildSchemaCli({ ordinaryOnly: args.length === 1 });
  });
}
