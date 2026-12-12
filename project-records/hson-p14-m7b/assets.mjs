import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { brotliCompressSync, constants, gzipSync } from "node:zlib";

const result = {};
for (const [name, file] of Object.entries({
  control: "ordinary", canonical: "closed", compatibility: "compatibility",
})) {
  const bytes = await readFile("dist/hosted-document-" + file + ".js");
  result[name] = { raw: bytes.length, gzip: gzipSync(bytes, { level: 9 }).length,
    brotli: brotliCompressSync(bytes, { params: { [constants.BROTLI_PARAM_QUALITY]: 11 } }).length,
    sha256: createHash("sha256").update(bytes).digest("hex") };
}
await writeFile(process.argv[2], JSON.stringify(result, null, 2) + "\n");
