import { chmodSync, readFileSync, writeFileSync, rmSync } from "node:fs";
import { resolve } from "node:path";
import { createHash } from "node:crypto";
import ts from "typescript";

const sourcePath = resolve("scripts/hson-schema.mts");
const outputPath = resolve("dist/hson-schema.mjs");
const result = ts.transpileModule(readFileSync(sourcePath, "utf8"), {
  compilerOptions: {
    target: ts.ScriptTarget.ESNext,
    module: ts.ModuleKind.ESNext,
    sourceMap: false,
  },
  fileName: sourcePath,
});

writeFileSync(outputPath, result.outputText);
chmodSync(outputPath, 0o755);

// In an immutable release directory, write the generation last.
const args = process.argv.slice(2);
if (args.length > 1 || args.length === 1 && args[0] !== "--ordinary-only") throw new Error("Invalid hosted build argument.");
const ordinaryOnly = args[0] === "--ordinary-only";
const { build_hosted_bootstrap } = await import("./hosted-bootstrap-build.mjs");
const { COMPILER_REVISION } = await import(new URL("../dist/api/livemap/closed/canonical-profile.js", import.meta.url).href);
const { hosted_builtin_inventory, hosted_runtime_digest } = await import(new URL("../dist/api/livehost/node/livehost.node-hosted-generation.js", import.meta.url).href);
const generation = {
  format: 1, compiler: COMPILER_REVISION, runtime: hosted_runtime_digest(new URL("../dist/", import.meta.url)),
  builtins: ordinaryOnly ? [] : hosted_builtin_inventory(),
  ordinary: null, economical: null,
};
for (const profile of ordinaryOnly ? ["public", "ordinary"] : ["public", "ordinary", "closed"]) {
  const { outputFiles: [bootstrap] } = await build_hosted_bootstrap(profile);
  writeFileSync(bootstrap.path, bootstrap.contents);
  const digest = createHash("sha256").update(bootstrap.contents).digest("hex");
  if (profile === "ordinary") generation.ordinary = digest;
  if (profile === "closed") generation.economical = digest;
}
if (ordinaryOnly) rmSync("dist/hosted-document-closed.js", { force: true });
rmSync("dist/hosted-document-closed-pins.json", { force: true });
writeFileSync("dist/hosted-document-generation.json", JSON.stringify(generation) + "\n");
