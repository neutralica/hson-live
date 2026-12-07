// Run with: node bundles.mjs <installed-consumer-directory> <source-tree> [installed workload names...]
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { gzipSync } from "node:zlib";

const consumer = resolve(process.argv[2]);
const repository = resolve(process.argv[3]);
const require = createRequire(resolve(consumer, "package.json"));
const { build, version } = require("esbuild");
const requestedWorkloads = process.argv.slice(4);

const installed = {
  data: `import { hsonLiveMap } from "hson-live/livemap/data";
export function run(defs, value, listener, more) {
  const map = hsonLiveMap.create(defs);
  const state = map.data.must("state");
  const count = state.at(["count"]);
  const stop = count.watch(listener);
  count.set(value);
  map.admit(more);
  return [state.snap(), stop];
}`,
  dataLifecycle: `import { hsonLiveMap } from "hson-live/livemap/data";
export function run(defs, value, listener, more, writes, incoming) {
  const map = hsonLiveMap.create(defs);
  const state = map.data.must("state");
  const count = state.at(["count"]);
  const stop = count.watch(listener);
  count.set(value);
  map.admit(more);
  map.batch(writes);
  const snapshot = map.capture();
  map.restore(incoming ?? snapshot);
  return [state.snap(), snapshot, stop];
}`,
  editable: `import { hsonLiveMap } from "hson-live/livemap/data";
import { documentAuthoring } from "hson-live/livemap/authoring";
export function run(defs, path, value) {
  const doc = hsonLiveMap.create(defs, documentAuthoring).doc.must("page");
  doc.at(path).asElement().attrs.set("title", value);
  return doc.snap();
}`,
  assembled: `import { make_livemap_client_composition_from_portable_aggregate_internal } from "./node_modules/hson-live/dist/api/livemap/livemap.libraries.js";
export const run = (snapshot, scoped) => make_livemap_client_composition_from_portable_aggregate_internal(snapshot, scoped);`,
  hosted: 'import { continue_hosted_document } from "hson-live"; export const run = (now, credential, transport, root) => continue_hosted_document({ now, credential, transport, root, interactions: {} });',
  initialComposition: `import { compose_client_projection_internal } from "./node_modules/hson-live/dist/api/echo/echo.projection.js";
export const run = now => compose_client_projection_internal(now.libs, [], true);`,
  finite: 'import { echo } from "hson-live/livemap"; export const run = transport => echo.create({ transport });',
};

// The baseline encodes in the class module. Later cuts use the state owner directly.
const stateOwnsEncoder = readFileSync(resolve(repository, "src/api/data/hson-data-state.ts"), "utf8")
  .includes("export function encode_hson_data_internal(");
const source = {
  actionContract: 'export { capture_action_args, action_args_error } from "./src/internal/action-args.ts";',
  librarySelectors: 'export { make_family_selectors } from "./src/internal/library-selectors.ts";',
  encodeExactData: `export { encode_hson_data_internal } from "./src/api/data/${stateOwnsEncoder ? "hson-data-state" : "hson-data"}.ts";`,
  extractEvent: 'export { extract_event_arguments } from "./src/internal/event-argument-plan.ts";',
  activation: 'export { activate_document_interactions_internal } from "./src/api/interactions/interactions.ts";',
};

const selectors = {
  hosted: ["/continue-hosted-document.js", "/echo.registry.js"],
};

async function measure(root, contents, activation = []) {
  const { metafile, outputFiles } = await build({
    absWorkingDir: root, outdir: "transient-output",
    stdin: { contents, sourcefile: "consumer.js", resolveDir: root },
    platform: "browser", target: "es2022", format: "esm", bundle: true,
    splitting: true, minify: true, treeShaking: true, legalComments: "none",
    metafile: true, write: false, preserveSymlinks: true,
  });
  const outputs = metafile.outputs;
  const entry = Object.keys(outputs).find(path => outputs[path].entryPoint === "consumer.js");
  assert.ok(entry);
  const byPath = new Map(outputFiles.map(file => [file.path, file.contents]));
  const dynamicRoots = activation.map(suffix => {
    const matches = Object.keys(outputs).filter(path => outputs[path].entryPoint?.endsWith(suffix));
    assert.equal(matches.length, 1, suffix);
    return matches[0];
  });

  function closure(roots, dynamic) {
    const selected = new Set();
    function visit(path) {
      if (selected.has(path)) return;
      selected.add(path);
      for (const edge of outputs[path].imports) {
        if (!edge.external && (dynamic || edge.kind !== "dynamic-import")) visit(edge.path);
      }
    }
    roots.forEach(visit);
    const contributions = new Map();
    let minified = 0;
    let gzip = 0;
    for (const path of selected) {
      const bytes = byPath.get(resolve(root, path));
      minified += bytes.length;
      gzip += gzipSync(bytes, { level: 9 }).length;
      for (const [input, { bytesInOutput }] of Object.entries(outputs[path].inputs)) {
        if (bytesInOutput > 0) contributions.set(input, (contributions.get(input) ?? 0) + bytesInOutput);
      }
    }
    return { minified, gzip, outputs: selected.size, positiveInputs: contributions.size,
      selectedContributions: Object.fromEntries([...contributions].filter(([path]) =>
        /(?:css-tree\/|tokenize-hson|hson-schema\/(?:compiler|compiled-handle|portable-definition|authored\/compile-source)|hson-data|exact-data-codec|part-definition|authored-events|livemap\.document\.(?:authoring|composition))\b/.test(path))) };
  }

  return { resolvedInputs: Object.keys(metafile.inputs).length, initial: closure([entry], false), active: closure([entry, ...dynamicRoots], false), reachable: closure([entry], true) };
}

const report = { node: process.version, esbuild: version, zlib: process.versions.zlib, installed: {}, source: {} };
for (const name of requestedWorkloads.length === 0 ? Object.keys(installed) : requestedWorkloads) {
  assert.ok(Object.hasOwn(installed, name), name);
  report.installed[name] = await measure(consumer, installed[name], selectors[name]);
}
for (const [name, expression] of Object.entries(source)) {
  report.source[name] = await measure(repository, expression);
}
console.log(JSON.stringify(report, null, 2));
