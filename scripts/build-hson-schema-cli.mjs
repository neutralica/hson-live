import { chmodSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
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

// Publish the standard browser entry through the existing distribution writer.
const { build_hosted_bootstrap } = await import("./hosted-bootstrap-build.mjs");
for (const profile of ["public", "ordinary"]) {
  const { outputFiles: [bootstrap] } = await build_hosted_bootstrap(profile);
  writeFileSync(bootstrap.path, bootstrap.text);
}
if (process.env.HSON_P14_M7_CANDIDATE === "1") {
  const { qualify_closed_deployment_pins } = await import(pathToFileURL(resolve("dist/api/locus/closed/deployment-pins.js")).href);
  const { createHash } = await import("node:crypto");
  const source = process.env.HSON_P14_SCHEMA_PINS;
  const pins = qualify_closed_deployment_pins(source === undefined ? [] : JSON.parse(readFileSync(source, "utf8")));
  const { outputFiles: [closed] } = await build_hosted_bootstrap("closed", pins);
  const { outputFiles: [compatibility] } = await build_hosted_bootstrap("compatibility");
  writeFileSync(closed.path, closed.contents);
  writeFileSync(compatibility.path, compatibility.contents);
  writeFileSync("dist/hosted-document-closed-pins.json", JSON.stringify({
    asset: createHash("sha256").update(closed.contents).digest("hex"), pins,
  }));
}
