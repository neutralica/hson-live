import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join, relative, resolve } from "node:path";
import { gzipSync } from "node:zlib";

const [kind, consumerPath, sourcePath, workerOutput] = process.argv.slice(2);
assert.ok(kind === "baseline" || kind === "candidate");
const consumer = resolve(consumerPath);
const repository = resolve(sourcePath);
const installed = resolve(consumer, "node_modules/hson-live");
const require = createRequire(resolve(consumer, "package.json"));
const { build, stop, version } = require("esbuild");
const ts = require("typescript");

const parserFamily = /(?:^|\/)node_modules\/(?:htmlparser2|domhandler|domelementtype|domutils|dom-serializer|entities)(?:\/|$)/;
const reader = /(?:^|\/)node_modules\/@federicocarboni\/saxe(?:\/|$)/;
const retiredSpecifier = /^(?:htmlparser2|domhandler|domelementtype|domutils|dom-serializer|entities)(?:\/|$)/;
const headlessAdapter = /\/(?:decode-html-headless|html-source\.headless)\.js$/;
const matches = (paths, rule) => paths.filter(path => rule.test(path));
const packageName = name => name === "." ? "hson-live" : "hson-live/" + name.slice(2);

const { exports: exportMap } = JSON.parse(readFileSync(resolve(installed, "package.json")));
const exclusions = ["./locus/node", "./livehost/node"];
const publicExports = Object.keys(exportMap).filter(name => !exclusions.includes(name));
assert.deepEqual(Object.keys(exportMap).filter(name => exclusions.includes(name)).sort(), exclusions.sort());
assert.equal(publicExports.length, 18, "review browser entrypoint classification if the export map changes");

const transformAuthor = 'import { hsonTransform } from "hson-live/transform"; export function run(html) { return [hsonTransform.fromTrustedHtml(html).toNode(), hsonTransform.fromUntrustedHtml(html).toNode()]; }';
const treeAuthor = 'import { hsonLiveTree } from "hson-live/livetree"; export const run = (html, svg) => [hsonLiveTree.fromTrustedHtml(html), hsonLiveTree.fromUntrustedHtml(html), hsonLiveTree.create.svg(svg)];';

const settings = {
  absWorkingDir: consumer,
  outdir: "transient-output",
  platform: "browser",
  target: "es2022",
  format: "esm",
  bundle: true,
  splitting: true,
  minify: true,
  treeShaking: true,
  legalComments: "none",
  metafile: true,
  write: false,
  preserveSymlinks: true,
};

function path_counts(paths) {
  return {
    family: matches(paths, parserFamily),
    reader: matches(paths, reader),
    headlessAdapter: matches(paths, headlessAdapter),
  };
}

function contributions(output) {
  return Object.entries(output.inputs).filter(([, input]) => input.bytesInOutput > 0);
}

function inspected_inputs(metafile) {
  const inputs = Object.keys(metafile.inputs);
  return {
    resolved: inputs.length,
    ...path_counts(inputs),
    contributionFiles: Object.fromEntries(Object.entries(metafile.outputs).map(([path, output]) => [
      path, Object.fromEntries(contributions(output)
        .filter(([name]) => parserFamily.test(name) || reader.test(name) || headlessAdapter.test(name))
        .map(([name, input]) => [name, input.bytesInOutput])),
    ])),
  };
}

function measure_output(result, entryPoint) {
  const outputs = result.metafile.outputs;
  const entryPath = Object.keys(outputs).find(path => outputs[path].entryPoint === entryPoint);
  assert.ok(entryPath, entryPoint);
  const byPath = new Map(result.outputFiles.map(file => [file.path, file.contents]));
  function measure_closure(dynamic) {
    const visited = new Set();
    const inputs = new Set();
    let minified = 0;
    let gzip = 0;
    let familyMinifiedBytes = 0;
    let readerMinifiedBytes = 0;
    function visit(path) {
      if (visited.has(path)) return;
      visited.add(path);
      const bytes = byPath.get(resolve(consumer, path));
      assert.ok(bytes, path);
      minified += bytes.length;
      gzip += gzipSync(bytes, { level: 9 }).length;
      for (const [input, { bytesInOutput }] of contributions(outputs[path])) {
        inputs.add(input);
        if (parserFamily.test(input)) familyMinifiedBytes += bytesInOutput;
        if (reader.test(input)) readerMinifiedBytes += bytesInOutput;
      }
      for (const edge of outputs[path].imports) {
        if (!edge.external && (dynamic || edge.kind !== "dynamic-import")) visit(edge.path);
      }
    }
    visit(entryPath);
    return { minified, gzip, outputs: [...visited], positiveInputs: inputs.size,
      ...path_counts([...inputs]), familyMinifiedBytes, readerMinifiedBytes };
  }
  const initial = measure_closure(false);
  const reachable = measure_closure(true);
  return { initial, reachable, inputs: inspected_inputs(result.metafile) };
}

async function measure(contents, options = {}) {
  const result = await build({ ...settings, ...options,
    stdin: { contents, sourcefile: "consumer.js", resolveDir: consumer },
  });
  const metrics = measure_output(result, "consumer.js");
  assert.equal(metrics.reachable.outputs.length, result.outputFiles.length);
  return metrics;
}

function assert_window_closure(label, inputs) {
  assert.deepEqual(inputs.reader, [], label + " resolved the headless XML reader");
  assert.deepEqual(inputs.headlessAdapter, [], label + " resolved the headless source decoder");
  if (kind === "candidate") assert.deepEqual(inputs.family, [], label + " resolved the retired parser family");
}

function closure_summary(metrics) {
  return {
    initialGzip: metrics.initial.gzip,
    reachableGzip: metrics.reachable.gzip,
    initialOutputs: metrics.initial.outputs.length,
    reachableOutputs: metrics.reachable.outputs.length,
    resolvedInputs: metrics.inputs.resolved,
    resolvedFamilyInputs: metrics.inputs.family.length,
    resolvedReaderInputs: metrics.inputs.reader.length,
    resolvedHeadlessAdapters: metrics.inputs.headlessAdapter.length,
  };
}

console.error("Measuring 18 installed browser export closures");
const browserExports = {};
{
  const directory = join(consumer, "export-witnesses");
  mkdirSync(directory);
  const entryPoints = Object.fromEntries(publicExports.map((name, index) => {
    const input = join(directory, "api-" + index + ".js");
    writeFileSync(input, "export * from " + JSON.stringify(packageName(name)) + ";");
    return [name, relative(consumer, input)];
  }));
  const buildResult = await build({ ...settings, entryPoints: Object.values(entryPoints) });
  const allReachableOutputs = new Set();
  for (const [name, entryPoint] of Object.entries(entryPoints)) {
    const metrics = measure_output(buildResult, entryPoint);
    assert_window_closure(name, metrics.inputs);
    metrics.reachable.outputs.forEach(path => allReachableOutputs.add(path));
    const { resolvedInputs, resolvedFamilyInputs, resolvedReaderInputs, resolvedHeadlessAdapters, ...sizes } =
      closure_summary(metrics);
    browserExports[name] = { ...sizes, positiveInputs: metrics.reachable.positiveInputs,
      positiveFamilyInputs: metrics.reachable.family.length, positiveReaderInputs: metrics.reachable.reader.length };
  }
  assert.equal(allReachableOutputs.size, buildResult.outputFiles.length);
}
stop();

console.error("Measuring Node-only exports and the combined Window closure");
const nodeServerExports = {};
for (const name of exclusions) {
  const metrics = await measure("export * from " + JSON.stringify(packageName(name)) + ";",
    { platform: "node", target: "node22" });
  if (kind === "candidate") assert.deepEqual(metrics.inputs.family, [], name + " resolved the retired parser family");
  nodeServerExports[name] = closure_summary(metrics);
}
const combinedBrowserExports = await measure(publicExports.map((name, index) =>
  "export * as api" + index + " from " + JSON.stringify(packageName(name)) + ";").join("\n"));
assert_window_closure("combined browser exports", combinedBrowserExports.inputs);
stop();

console.error("Measuring direct authoring and headless workloads");

const deliberate = {
  transformAuthor: await measure(transformAuthor),
  treeAuthor: await measure(treeAuthor),
};
for (const [name, metrics] of Object.entries(deliberate)) assert_window_closure(name, metrics.inputs);

const headless = {
  node: await measure(transformAuthor, { platform: "node", target: "node22" }),
  browserWorker: await measure(transformAuthor, { conditions: ["worker"] }),
};
for (const [name, metrics] of Object.entries(headless)) {
  if (kind === "candidate") {
    assert.deepEqual(metrics.inputs.family, [], name + " resolved a retired package");
    assert.ok(metrics.reachable.reader.length, name + " must retain the XML reader");
    assert.ok(metrics.reachable.readerMinifiedBytes > 0, name + " reader contributes no bytes");
    assert.ok(metrics.reachable.headlessAdapter.length, name + " must retain its source decoder");
  } else {
    assert.ok(metrics.reachable.family.length, name + " baseline control missed htmlparser2");
    assert.deepEqual(metrics.inputs.reader, [], name);
  }
}
if (kind === "baseline") {
  assert.ok(combinedBrowserExports.reachable.family.length, "combined baseline control missed htmlparser2");
  assert.ok(deliberate.transformAuthor.reachable.family.length, "Transform baseline control missed htmlparser2");
  assert.ok(deliberate.treeAuthor.reachable.family.length, "LiveTree baseline control missed htmlparser2");
}

stop();
console.error("Verifying the published Scout asset pair");
// esbuild captures its default working directory when its module is loaded.
// Run the unchanged asset builder in a process whose initial directory is
// the exact export, independent of the measurement checkout.
const assetProbe = spawnSync(process.execPath, ["--input-type=module", "-e", `
  import assert from "node:assert/strict";
  import { createHash } from "node:crypto";
  import { readFileSync } from "node:fs";
  import { resolve } from "node:path";
  import { gzipSync } from "node:zlib";
  import { build_scout_browser } from "./scripts/scout-browser-build.mjs";
  const installed = process.argv[1];
  const assets = {};
  for (const [name, result] of Object.entries(await build_scout_browser())) {
    const filename = name === "bootstrap" ? "scout-auto.js" : "scout-hosted.js";
    const packed = readFileSync(resolve(installed, "dist", filename));
    assert.ok(packed.equals(Buffer.from(result.outputFiles[0].contents)), filename + " differs from builder");
    assert.ok(packed.equals(readFileSync(resolve("dist", filename))), filename + " differs from served bytes");
    assets[name] = { raw: packed.length, gzip: gzipSync(packed, { level: 9 }).length,
      sha256: createHash("sha256").update(packed).digest("hex"), metafile: result.metafile };
  }
  console.log(JSON.stringify(assets));
`, installed], { cwd: repository, encoding: "utf8", maxBuffer: 8 * 1024 * 1024 });
assert.equal(assetProbe.status, 0, assetProbe.stderr || assetProbe.error?.message);
const scout = {};
for (const [name, { metafile, ...asset }] of Object.entries(JSON.parse(assetProbe.stdout))) {
  const inputs = inspected_inputs(metafile);
  assert_window_closure("Scout " + name, inputs);
  scout[name] = { ...asset, inputs };
}
assert.deepEqual(scout.bootstrap.inputs.family, [], "baseline Scout bootstrap already excludes parser");
if (kind === "baseline") assert.ok(scout.runtime.inputs.family.length, "Scout companion baseline control missed htmlparser2");

const { packages: lockedPackages } = JSON.parse(readFileSync(resolve(repository, "package-lock.json")));
const direct = lockedPackages[""].dependencies;
const productionPackages = Object.fromEntries(Object.entries(lockedPackages)
  .filter(([path, entry]) => path && !entry.dev).map(([path, entry]) => [path, entry.version]));
if (kind === "candidate") {
  assert.deepEqual(matches(Object.keys(productionPackages), parserFamily), []);
  assert.equal(direct["@federicocarboni/saxe"], "0.8.0");
} else {
  assert.equal(direct.htmlparser2, "^10.0.0");
}

stop();
console.error("Checking packed source and distribution imports");
const packedFiles = readdirSync(installed, { recursive: true }).filter(
  path => /^(?:dist|scripts|src)\//.test(path) && /\.[cm]?[tj]s$/.test(path));
const retiredImports = [];
for (const filename of packedFiles) {
  const contents = readFileSync(resolve(installed, filename), "utf8");
  // Skip parsing files that do not mention a package-family name.
  if (!/htmlparser2|domhandler|domelementtype|domutils|dom-serializer|entities/.test(contents)) continue;
  for (const { fileName: specifier } of ts.preProcessFile(contents, true, true).importedFiles) {
    if (retiredSpecifier.test(specifier)) retiredImports.push({ filename, specifier });
  }
}
if (kind === "candidate") assert.deepEqual(retiredImports, [], "packed source or distribution imports a retired package");
else assert.ok(retiredImports.length > 0, "packed baseline import control missed htmlparser2");

const { outputFiles } = await build({ ...settings, splitting: false, conditions: ["worker"],
  stdin: { contents: transformAuthor.replace("export function run", "function run") + '\n' + `
    const safe = hsonTransform.fromUntrustedHtml("<article id=safe><script>removed()</script><p>ready</p></article>").toHtml().serialize();
    let malformedRejected = false;
    try { run("<a><b></a>"); } catch { malformedRejected = true; }
    self.postMessage({ domParser: typeof DOMParser, window: typeof window, workerScope: typeof WorkerGlobalScope,
      trustedAndUntrusted: run("<p>ready</p>"), safe, malformedRejected });`,
    sourcefile: "worker-witness.js", resolveDir: consumer },
});
assert.equal(outputFiles.length, 1);
writeFileSync(workerOutput, outputFiles[0].contents);
stop();

console.log(JSON.stringify({ kind, node: process.version, esbuild: version, zlib: process.versions.zlib,
  settings: { target: settings.target, minified: settings.minify, gzipLevel: 9, workerConditions: ["worker"] },
  direct, productionPackages, packedSourceCheck: { checkedFiles: packedFiles.length, retiredImports },
  deliberate, headless, browserExports, nodeServerExports, combinedBrowserExports, scout }, null, 2));
