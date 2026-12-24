import {readFileSync} from "node:fs";
import {gzipSync, brotliCompressSync} from "node:zlib";
import {createRequire} from "node:module";
import {resolve} from "node:path";
const sizes = data => [data.length, gzipSync(data, {level:9}).length, brotliCompressSync(data).length];
const results = {};
for (const [name, root] of [["baseline", resolve(process.argv[2] ?? "baseline")], ["candidate", resolve(process.argv[3] ?? "candidate")]]) {
  const esbuild = createRequire(resolve(root, "editors/vscode-hson/package.json"))("esbuild");
  const sourcefile = "livemap-locus-public.mjs";
  const build = esbuild.buildSync({absWorkingDir:root, stdin:{resolveDir:root, sourcefile,
    contents:'import { locus } from "hson-live/livemap"; globalThis.locus = locus.create({ state: { json: { value: 1 }, access: "shared" } });'},
    bundle:true, splitting:true, outdir:"dependency-boundary-out", write:false, format:"esm", platform:"browser",
    target:"es2022", treeShaking:true, minify:true, legalComments:"none", metafile:true});
  const outputs = build.metafile.outputs;
  const selected = new Set();
  function visit(path) {
    if (selected.has(path)) return;
    selected.add(path);
    for (const entry of outputs[path].imports) {
      if (entry.kind !== "dynamic-import" && !entry.external && Object.hasOwn(outputs, entry.path)) visit(entry.path);
    }
  }
  visit(Object.keys(outputs).find(path => outputs[path].entryPoint?.endsWith(sourcefile)));
  const initial = Buffer.concat([...selected].flatMap(path => [build.outputFiles.find(file => file.path === resolve(root,path)).contents, Buffer.from("\n")]));
  results[name] = {esbuild:esbuild.version, locus:{sizes:sizes(initial), strictDefaultGzip:gzipSync(initial).length},
    ...Object.fromEntries(["hosted-document","hosted-document-closed","hosted-document-ordinary"].map(key =>
      [key,sizes(readFileSync(resolve(root,"dist",key + ".js")))]))};
}
console.log(JSON.stringify(results,null,2));
