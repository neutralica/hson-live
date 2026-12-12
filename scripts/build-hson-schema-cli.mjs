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
  const pinPath = process.env.HSON_P14_SCHEMA_PINS;
  const definitionsPath = process.env.HSON_P14_SCHEMA_DEFINITIONS;
  if (pinPath !== undefined && definitionsPath !== undefined) {
    throw new Error("Select either a closed Schema pin manifest or trusted Locus definitions.");
  }
  const pins = qualify_closed_deployment_pins(definitionsPath !== undefined
    ? await pins_from_definitions(definitionsPath)
    : pinPath === undefined ? [] : JSON.parse(readFileSync(pinPath, "utf8")));
  const { outputFiles: [closed] } = await build_hosted_bootstrap("closed", pins);
  writeFileSync(closed.path, closed.contents);
  writeFileSync("dist/hosted-document-closed-pins.json", JSON.stringify({
    asset: createHash("sha256").update(closed.contents).digest("hex"), pins,
  }));
}

async function pins_from_definitions(path) {
  // This is an explicit deployment build input. Import only a trusted module
  // shared with the application. The live grant and its pins are checked again
  // by the issuer and recipient.
  const { default: definitions } = await import(pathToFileURL(resolve(path)).href);
  const { hsonLiveMap } = await import(pathToFileURL(resolve("dist/index.js")).href);
  const { schemaOffer } = await import(pathToFileURL(resolve("dist/api/locus/closed/schema-authority.js")).href);
  const locus = hsonLiveMap.locus.create(definitions);
  try {
    return Object.getOwnPropertyNames(definitions).flatMap(document => {
      const library = locus.doc(document);
      if (library === undefined) return [];
      const { wire, pin } = schemaOffer(library.schema.get());
      return wire === 0 ? [] : [{ document, ...pin }];
    });
  } finally {
    locus.dispose();
  }
}
