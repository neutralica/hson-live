import assert from "node:assert/strict";
import { writeFile } from "node:fs/promises";
import { performance } from "node:perf_hooks";
import { hsonTransform } from "../../src/index.ts";
import { normalize_document_root } from "../../src/api/livemap/livemap.document.ts";
import { STR_TAG } from "../../src/core/constants.ts";
import { is_Node } from "../../src/core/node-guards.ts";
import { canonical_hson_graph_equal } from "../../src/core/canonical-hson-equal.ts";
import { find_document_node_path } from "../../src/api/livemap/livemap.document.path.ts";
import { qualify_livemap_document, seal_livemap_graph } from "../../src/api/livemap/livemap.node-admission.ts";
import { prepareSharedGraph } from "../../src/api/livemap/closed/shared-graph.js";
import { encode_exact_hson_value, encode_qualified_document_fingerprint_graph } from "../../src/api/livemap/livemap.document.view-state-codec.ts";

const source = '<html <head/> <body <main ' + '<span "value"/>'.repeat(600) + '/>/>/>';
const fresh = () => normalize_document_root(hsonTransform.fromHson(source).toNode());
const findText = node => node.$_tag === STR_TAG ? node : node.$_content.filter(is_Node).map(findText).find(Boolean);
const detached = fresh(), sealed = fresh();
qualify_livemap_document(detached, "graph performance control");
qualify_livemap_document(seal_livemap_graph(sealed), "graph performance case");
const target = { kind: "path", path: find_document_node_path(detached, "document", findText(detached)) };
const op = { domain: "graph", op: "replace-content", target, index: 0, replacement: "changed" };
const plan = input => prepareSharedGraph(input, op, { graphOperations: 0 }).root;
assert(canonical_hson_graph_equal(plan(detached), plan(sealed)));
assert.equal(encode_exact_hson_value(detached), encode_qualified_document_fingerprint_graph(sealed));

const repetitions = 20;
function sample(fn) {
  fn();
  const now = performance.now();
  for (let i = 0; i < repetitions; i++) fn();
  return (performance.now() - now) / repetitions;
}
const work = Array.from({ length: 5 }, (_, i) => {
  const tests = [["detachedPlan", () => plan(detached)], ["sealedPlan", () => plan(sealed)],
    ["exactFingerprint", () => encode_exact_hson_value(detached)], ["qualifiedFingerprint", () => encode_qualified_document_fingerprint_graph(sealed)]];
  return Object.fromEntries((i % 2 ? tests.reverse() : tests).map(([name, fn]) => [name, sample(fn)]));
});
await writeFile(process.argv[2] ?? "graph-work.json", JSON.stringify({ nodesAcrossMain: 600, repetitions, work }, null, 2) + "\n");
