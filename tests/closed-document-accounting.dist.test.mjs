import assert from "node:assert/strict";
import test from "node:test";
import { hsonLiveMap } from "../dist/index.js";
import {
  acceptPackedDocument, createDocumentMetrics, prepareDecodedDocument, preparePackedDocument, packTerm,
} from "../dist/api/livemap/closed/semantic-document.js";
import { packOperation } from "../dist/api/livemap/closed/document-term.js";
import { exact_scalar_atom_bytes } from "../dist/api/livemap/livemap.document.exact-text.js";
import { scalarExactByteDelta } from "../dist/api/livemap/closed/document-charge.js";
import { encode_closed_exact_hson_value } from "../dist/api/livemap/livemap.document.view-state-codec.js";

const source = '<main <output "old"/> <svg <rect width="10"/>/> <p "passive"/>/>';
const makeRoot = (document = source) => hsonLiveMap.create({ page: { document } }).doc.must("page").root();
const exact = (root, options) => Buffer.byteLength(encode_closed_exact_hson_value(root, options));
const find = (node, tag, path = []) => {
  if (node?.$_tag === tag) return path;
  for (const [index, child] of (node?.$_content ?? []).entries()) {
    const found = find(child, tag, [...path, index]);
    if (found) return found;
  }
};
const resolve = (root, path) => path.reduce((node, index) => node.$_content[index], root);
const target = path => ({ kind: "path", path });
const editText = (path, replacement) => ({
  domain: "graph", op: "replace-content", target: target(path), index: 0, replacement,
});
const setAttr = (path, name, value) => ({
  domain: "graph", op: "set-attr", target: target(path), name, value,
});
const scope = (op, effect = {}) => ({ type: "scoped", op, effect: { created: [], added: [], styles: [], ...effect } });
const flat = (...operations) => ({ type: "flat", operations });
const plain = op => ({ type: "plain", op });
const emptyScopes = { document: [], occurrences: [], subjects: [] };
function accept(root = makeRoot(), { scopes, validate, decodeValue } = {}) {
  return acceptPackedDocument({ term: packTerm(root), scopes }, validate, { decodeValue });
}
function prepare(state, records, options = {}) {
  const metrics = createDocumentMetrics();
  const prepared = prepareDecodedDocument(state, records, { metrics, finalRootBudget: true, ...options });
  return { ...prepared, metrics };
}
function shadow({ steps, metrics }, expectedFull = 0) {
  let count = 0;
  for (const step of steps) {
    const delta = scalarExactByteDelta(step);
    if (delta === undefined) continue;
    count++;
    assert.equal(exact(step.root), exact(step.predecessor) + delta);
  }
  assert.equal(metrics.incrementalRootAccounting, count);
  assert.equal(metrics.fullRootAccounting, expectedFull);
}

test("exact scalar accounting shadows UTF-8, escapes and numeric semantics for flat and scoped writes", () => {
  const texts = ["界🫠", "", 'a"\\b\n\t\r', "\u2028\u2029",
    "e\u0301", "a", "long".repeat(65_536), "end"];
  for (const scoped of [false, true]) {
    let checks = 0;
    let state = accept(makeRoot(), { scopes: scoped ? emptyScopes : undefined, validate: () => checks++ });
    const output = find(state.root, "output");
    const text = [...output, 0, 0];
    const rect = find(state.root, "rect");
    const passive = resolve(state.root, find(state.root, "p"));
    const record = op => scoped ? scope(op) : flat(op);
    for (const value of texts) {
      const before = state;
      const result = prepare(state, [record(editText(text, value))]);
      shadow(result);
      state = result.state;
      assert.equal(resolve(state.root, text).$_content[0], value);
      assert.equal(resolve(state.root, find(before.root, "p")), passive);
      assert.equal(state.identityEpoch, before.identityEpoch);
      assert.equal(result.metrics.completeChecks, 1);
      assert.equal(result.metrics.schemaChecks, 1);
      assert.equal(result.metrics.resourceReconciliations, Number(scoped));
      assert(Object.isFrozen(before.root) && Object.isFrozen(before.root.$_content));
    }
    for (const [lane, values] of [["width", ["20", 0, -0, Number.MIN_VALUE, -3.5, 1e21, "12.7"]],
      ["style", ["--ink:red", "--ink:\"藍\";color:blue", "--ink:"]]]) {
      for (const value of values) {
        const before = state;
        const result = prepare(state, [record(setAttr(rect, lane, value))]);
        const prior = resolve(before.root, rect).$_attrs?.[lane];
        shadow(result, Number(prior === undefined || typeof prior !== typeof value));
        state = result.state;
        assert(Object.is(resolve(state.root, rect).$_attrs[lane], value));
      }
    }
    for (const invalid of ["\u0000", "\ud800"]) {
      assert.equal(exact(invalid) - exact(""), exact_scalar_atom_bytes(invalid) - exact_scalar_atom_bytes(""));
      assert.throws(() => prepare(state, [record(editText(text, invalid))]));
      assert.equal(resolve(state.root, text).$_content[0], "end");
    }
    assert.equal(checks, 1 + texts.length + 10);
  }
});

test("budget enforcement and rollback match full encoding at an exact byte boundary", () => {
  for (const scoped of [false, true]) {
    const state = accept(makeRoot(), { scopes: scoped ? emptyScopes : undefined, validate(root) {
      const path = [...find(root, "output"), 0, 0];
      assert.notEqual(resolve(root, path).$_content[0], "schema refused");
    } });
    const path = [...find(state.root, "output"), 0, 0];
    const record = op => scoped ? scope(op) : flat(op);
    const replacement = '🎺"\\'.repeat(1000), op = editText(path, replacement);
    const charged = prepare(state, [record(op)]);
    shadow(charged);
    const cap = exact(charged.state.root);
    shadow(prepare(state, [record(op)], { exactBudget: cap }));
    assert.throws(() => exact(charged.state.root, { maxPayloadBytes: cap - 1 }), { code: "VIEW_STATE_SNAPSHOT_PAYLOAD_TOO_LARGE" });
    assert.throws(() => prepare(state, [record(op)], { exactBudget: cap - 1 }), { code: "VIEW_STATE_SNAPSHOT_PAYLOAD_TOO_LARGE" });
    assert.throws(() => prepare(charged.state, [record(editText(path, "a"))], { exactBudget: cap - 1 }),
      /predecessor exact root budget/);
    assert.throws(() => prepare(state, [record(editText(path, "schema refused"))]), /schema refused/);
    assert.throws(() => prepare(state, [record(editText(path, false))]), /replacement is invalid/);
    assert.throws(() => prepare(state, [record(editText([...path, 0], "bad edge"))]));
    const invalid = setAttr(find(state.root, "rect"), "width", Number.NaN);
    assert.throws(() => prepare(state, scoped ? [scope(op), scope(invalid)] : [flat(op, invalid)]));
    assert.equal(resolve(state.root, path).$_content[0], "old");
    const short = editText(path, "short");
    const shortCap = exact(prepare(state, [record(short)]).state.root);
    const multiple = prepare(state, scoped ? [scope(op), scope(short)] : [flat(op, short)], { exactBudget: shortCap });
    shadow(multiple);
    assert.equal(resolve(multiple.state.root, path).$_content[0], "short");
    assert.notEqual(multiple.state, charged.state);
  }
});

test("fresh cuts, uncharged versions and structural changes use complete accounting", () => {
  const raw = makeRoot();
  const rawText = [...find(raw, "output"), 0, 0];
  const offered = structuredClone(raw);
  Object.freeze(offered);
  const state = accept(raw, { decodeValue: () => offered });
  resolve(offered, rawText).$_content[0] = "external";
  assert.equal(resolve(state.root, rawText).$_content[0], "old");
  assert.throws(() => prepare({ ...state }, [flat(editText(rawText, "forged"))]), /unaccepted Document predecessor/);
  assert.throws(() => Object.assign(state, { root: offered }), TypeError);
  assert.throws(() => prepare(state, [flat(editText(rawText, "observer"))], {
    checkAfter(candidate) { candidate.root = offered; },
  }), TypeError);
  assert.equal(resolve(state.root, rawText).$_content[0], "old");
  const invalid = structuredClone(raw);
  resolve(invalid, rawText).$_content.push("surplus");
  assert.throws(() => accept(raw, { decodeValue: () => invalid }));
  const wire = packOperation(editText(rawText, "packed"));
  const packedMetrics = createDocumentMetrics();
  const packed = preparePackedDocument(state, [["f", [wire]]], { metrics: packedMetrics });
  shadow({ ...packed, metrics: packedMetrics });
  assert.equal(resolve(packed.state.root, rawText).$_content[0], "packed");
  const uncharged = prepare(state, [plain(editText(rawText, "plain"))], { finalRootBudget: false });
  assert.equal(uncharged.metrics.incrementalRootAccounting, 0);
  const charged = prepare(uncharged.state, [flat(editText(rawText, "charged"))]);
  shadow(charged, 1);
  const equal = prepare(charged.state, [plain(editText(rawText, "charged"))], { finalRootBudget: false });
  assert.equal(equal.state, charged.state);
  assert.equal(equal.metrics.fullRootAccounting + equal.metrics.incrementalRootAccounting, 0);
  const structuredStyle = setAttr(find(charged.state.root, "rect"), "style", { "--ink": { value: -0, unit: "px" } });
  const structured = prepare(charged.state, [flat(structuredStyle)]);
  shadow(structured, 1);
  assert(Object.is(resolve(structured.state.root, structuredStyle.target.path).$_attrs.style["--ink"].value, -0));
  const newRoot = structuredClone(raw);
  Object.freeze(newRoot);
  const oldEpoch = state.identityEpoch;
  const scoped = accept(raw, { scopes: emptyScopes });
  const cut = prepare(scoped, [scope({ domain: "graph", op: "replace-root", mode: "document", root: newRoot })]);
  shadow(cut, 1);
  resolve(newRoot, rawText).$_content[0] = "late write";
  assert.equal(resolve(cut.state.root, rawText).$_content[0], "old");
  assert.notEqual(accept(raw).identityEpoch, oldEpoch);
  shadow(prepare(cut.state, [scope(editText(rawText, "after replacement"))]));
});

test("identical replacement bytes do not carry occurrence lifetime or predecessor authority", () => {
  const root = makeRoot();
  const output = find(root, "output");
  const path = [...output, 0, 0];
  const occurrence = { root: output, parent: null, bindings: [] };
  const scopes = { ...emptyScopes, occurrences: [occurrence] };
  const old = accept(root, { scopes });
  const name = JSON.stringify(output);
  const retired = prepare(old, [scope({
    domain: "graph", op: "replace-content", target: target(output.slice(0, -1)),
    index: output.at(-1), replacement: resolve(root, output),
  }, { retired: [occurrence], created: [occurrence] })]);
  shadow(retired, 1);
  assert.equal(exact(old.root), exact(retired.state.root));
  assert.notEqual(old.occurrenceLives.get(name), retired.state.occurrenceLives.get(name));
  const competing = prepare(old, [scope(editText(path, "competing"))]);
  const winner = prepare(retired.state, [scope(editText(path, "winner"))]);
  shadow(competing);
  shadow(winner);
  assert.equal(winner.state.occurrenceLives.get(name), retired.state.occurrenceLives.get(name));
  assert.equal(competing.state.occurrenceLives.get(name), old.occurrenceLives.get(name));
  assert.equal(resolve(old.root, path).$_content[0], "old");
});

test("same-slot edits preserve codec depth and occurrence-count boundaries", () => {
  const root = makeRoot();
  const state = accept(root);
  const path = [...find(root, "output"), 0, 0];
  const successor = prepare(state, [flat(editText(path, "longer 界"))]);
  shadow(successor);
  let nodes = 0, depth = 0;
  function visit(node, at) {
    depth = Math.max(depth, at);
    if (!node?.$_tag) return;
    nodes++;
    if (node.$_attrs) depth = Math.max(depth, at + 3);
    for (const child of node.$_content) visit(child, at + 1);
  }
  visit(root, 1);
  for (const value of [root, successor.state.root]) {
    assert.equal(exact(value, { maxNodes: nodes, maxDepth: depth }), exact(value));
    assert.throws(() => exact(value, { maxNodes: nodes - 1 }), { code: "VIEW_STATE_SNAPSHOT_NODE_LIMIT" });
    assert.throws(() => exact(value, { maxDepth: depth - 1 }), { code: "VIEW_STATE_SNAPSHOT_DEPTH_LIMIT" });
  }
});
