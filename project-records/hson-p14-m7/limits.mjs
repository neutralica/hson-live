import assert from "node:assert/strict";
import { writeFile } from "node:fs/promises";
import { hsonTransform } from "../../src/index.ts";
import { normalize_document_root } from "../../src/api/livemap/livemap.document.ts";
import { encode_exact_hson_value } from "../../src/api/livemap/livemap.document.view-state-codec.ts";
import { packTerm, unpackTerm } from "../../src/api/livemap/closed/document-term.js";
import { parseFrame } from "../../src/api/livemap/closed/interchange.js";

const accepted = fn => {
  try { return { accepted: true, bytes: Buffer.byteLength(JSON.stringify(fn())) }; }
  catch (error) { return { accepted: false, code: error.code ?? error.message }; }
};
const comparisons = [];
for (const levels of [48, 120, 124, 125, 126, 127, 128]) {
  let root;
  try {
    root = normalize_document_root(hsonTransform.fromHson("<html <head/> <body " + "<div ".repeat(levels) + '"leaf"'
      + "/>".repeat(levels + 2)).toNode());
  } catch (error) {
    comparisons.push({ levels, rejectedByTransform: error.code ?? error.message });
    continue;
  }
  comparisons.push({ levels, legacy: accepted(() => encode_exact_hson_value(root)),
    compact: accepted(() => unpackTerm(packTerm(root))) });
}
for (const length of [1_000, 2_200_000, 4_194_304]) {
  let root;
  try {
    root = normalize_document_root(hsonTransform.fromHson('<html <head/> <body <main "' + "x".repeat(length) + '"/>/>/>').toNode());
  } catch (error) {
    comparisons.push({ length, rejectedByTransform: error.code ?? error.message });
    continue;
  }
  comparisons.push({ length, legacy: accepted(() => encode_exact_hson_value(root)),
    compactEnvelope: accepted(() => parseFrame(JSON.stringify(packTerm(root)), 16 * 1024 * 1024)) });
}
const edge = JSON.stringify(["😀"]);
assert.throws(() => parseFrame(edge, Buffer.byteLength(edge) - 1), /byte budget/);
assert.deepEqual(parseFrame(edge, Buffer.byteLength(edge)), ["😀"]);
assert.throws(() => parseFrame("[0,0.0]", 64), /noncanonical JSON/);
assert.throws(() => parseFrame("[[[-0]]]", 64), /noncanonical JSON/);
await writeFile(process.argv[2] ?? "limits.json", JSON.stringify({ comparisons, utf8Edge:Buffer.byteLength(edge) }, null, 2) + "\n");
