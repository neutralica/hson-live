import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { gzipSync } from "node:zlib";

const root = process.cwd();
const local = path => import(pathToFileURL(resolve(root, path)));
const { build_hosted_bootstrap } = await local("scripts/hosted-bootstrap-build.mjs");
const { load_installed_hosted_generation } = await local("dist/api/livehost/node/livehost.node-hosted-generation.js");
const { browserLocalBinding } = await local("dist/api/livemap/closed/browser-local-binding.js");
const { fromEventCarrier } = await local("dist/api/livemap/closed/events-core.js");
const { internal_livemap_aggregate_authority } = await local("dist/api/livemap/livemap.internal.js");
const { locus_map_internal } = await local("dist/internal/governor-maps.js");
const { projected_value_from_hson_node } = await local("dist/core/projected-value-graph.js");
const { interaction_descriptors_from_root } = await local("dist/internal/interaction-partitions.js");
const digest = bytes => createHash("sha256").update(bytes).digest("hex");
const size = bytes => ({ raw: bytes.length, gzip: gzipSync(bytes, {level: 9}).length, sha256: digest(bytes) });
const generation = load_installed_hosted_generation();
const fixture = "tests/fixtures/rc02-g2-application.mjs";
const handler = "tests/fixtures/rc02-g2-executable.mjs";
const app = await local(fixture);
let plan;
try {
  const aggregate = internal_livemap_aggregate_authority(locus_map_internal(app.locus));
  const nodes = new Map();
  function visit(node, path = []) {
    const id = node?.$_attrs?.id;
    if (id !== undefined) nodes.set(id, {path, tag: node.$_tag, id});
    node?.$_content?.forEach((child, index) => visit(child, [...path, index]));
  }
  visit(app.locus.doc.must("page").root());
  const descriptors = interaction_descriptors_from_root(
    projected_value_from_hson_node(aggregate.systemRoot(aggregate.interactionSystem()))).map(fromEventCarrier);
  const focus = descriptors.filter(spec => spec.kind === "browser" && spec.key === "FOCUS");
  assert.deepEqual(focus.map(spec => spec.subject.path), ["slot-0", "slot-1"].map(id => nodes.get(id).path));
  assert.equal(descriptors.filter(spec => spec.kind === "locus" && spec.key === "OPEN").length, 4);
  plan = {abi: 1, receiver: generation.id, application: digest(await readFile(fixture)),
    route: "/linked", document: "page", collection: {...nodes.get("preview"), member: []},
    outputs: [{...nodes.get("selection"), kind: "index"}],
    definitions: [{name: "FOCUS", version: "v1", capabilities: ["focus"], bindings: focus.map(browserLocalBinding)}]};
} finally { await app.application.dispose(); }

const result = {fixture: {source: digest(await readFile(fixture)), handler: digest(await readFile(handler)),
  plan, normalizedPlanDigest: digest(JSON.stringify({...plan, receiver: ""}))}, bundles: {}, executable: {}};
const symbols = ["observeElementHeader", "observeInlineEvent", "observe_element_header", "lastDataClose",
  "attachmentClose", "dataOperandSites", "interruptOpenFrames", "scan_source_structure", "competingCloses",
  "editorRejectedSlot", "scanAuthoredHeaderReference", "source_revision", "StructuralInputOwnership"];
for (const [profile, file] of [["closed","hosted-document-closed.js"], ["public","hosted-document.js"],
  ["ordinary","hosted-document-ordinary.js"], ["browser-local",undefined]]) {
  const asset = await build_hosted_bootstrap(profile, file ? undefined :
    {plan: JSON.stringify(plan) + "\n", entry: resolve(handler)});
  const bytes = asset.outputFiles[0].contents;
  const planDigest = digest(JSON.stringify(plan) + "\n");
  const normalizedSha256 = file ? undefined : digest(Buffer.from(bytes).toString().replaceAll(planDigest, "0".repeat(64))
    .replaceAll(generation.id, "1".repeat(generation.id.length)));
  if (file) assert.deepEqual(Buffer.from(bytes), await readFile("dist/" + file));
  else assert.doesNotMatch(Buffer.from(bytes).toString(), /authority-only-slot-label/);
  const inputs = Object.fromEntries(Object.entries(Object.values(asset.metafile.outputs)[0].inputs)
    .filter(([, input]) => input.bytesInOutput).map(([path, input]) => [path, input.bytesInOutput]));
  result.bundles[profile] = {...size(bytes), normalizedSha256, inputs, symbols: symbols.filter(symbol => Buffer.from(bytes).includes(symbol))};
}
for (const file of ["dist/extension.js", "dist/local-host-runner.cjs",
  "node_modules/hson-schema-typescript-plugin/dist/index.cjs"]) {
  const path = "editors/vscode-hson/" + file;
  result.executable[file] = {...size(await readFile(path)), map: size(await readFile(path + ".map"))};
}
console.log(JSON.stringify(result, null, 2));
