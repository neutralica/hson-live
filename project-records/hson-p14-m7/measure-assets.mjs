import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { brotliCompressSync, constants, gzipSync } from "node:zlib";
import { build_hosted_bootstrap } from "../../scripts/hosted-bootstrap-build.mjs";

const assets = {};
for (const [mode, profile] of [["control", "ordinary"], ["canonical", "closed"]]) {
  if (process.argv[2] !== undefined && process.argv[2] !== mode) continue;
  const bytes = await readFile(`dist/hosted-document-${profile}.js`);
  const { metafile, outputFiles } = await build_hosted_bootstrap(profile);
  if (!bytes.equals(outputFiles[0].contents)) throw new Error("Built and installed assets differ.");
  const [result] = Object.values(metafile.outputs);
  assets[mode] = {
    sha256: createHash("sha256").update(bytes).digest("hex"),
    raw: bytes.length,
    gzip: gzipSync(bytes, { level: 9 }).length,
    brotli: brotliCompressSync(bytes, { params: { [constants.BROTLI_PARAM_QUALITY]: 11 } }).length,
    externalImports: result.imports.length,
    modules: Object.fromEntries(Object.entries(result.inputs)
      .filter(([, entry]) => entry.bytesInOutput > 0).map(([file, entry]) => [file, entry.bytesInOutput])),
  };
}
await writeFile("project-records/hson-p14-m7/evidence/assets.json", JSON.stringify(assets, null, 2) + "\n");
console.log(Object.fromEntries(Object.entries(assets).map(([mode, {modules, ...sizes}]) => [mode, sizes])));
