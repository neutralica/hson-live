// @hson-live-external-test
import { body_root } from "./helpers/document-library.mts";
import assert from "node:assert/strict";
import { Hson, hson } from "../src/index.ts";
import { is_Node } from "../src/core/node-guards.ts";
import type { LiveTree } from "../src/api/livetree/livetree.ts";
import type { LiveMapDocumentLibrary } from "../src/types/livemap.types.ts";
import { create_test_event_emitter } from "./test-events.mjs";

export const HSON_LIVE_TEST_METADATA = Object.freeze({
  id: "livetree-livemap.attrs-convergence",
  title: "LiveTree and LiveMap attrs/flags convergence",
  category: "LiveTree",
  runtime: "node",
  tags: Object.freeze(["attributes", "flags", "document", "canonical-graph", "externally-discoverable"]),
});

const testEvents = create_test_event_emitter("livetree-livemap.attrs-convergence");
let checks = 0;
function check(name: string, run: () => void): void {

  testEvents.case_begin(name, name);
  try {
    run();
    testEvents.case_end(name, "pass");
  } catch (error) {
    const message = error instanceof Error ? error.message : "Check failed.";
    testEvents.diagnostic(name, "assertion", message.slice(0, 1_000));
    testEvents.case_end(name, "fail");
    testEvents.terminal("fail");
    throw error;
  }
  checks += 1;
  process.stdout.write(`ok ${checks} - ${name}\n`);
}

const MainSchema = Hson.schema.fromHson(`<schema "hson:schema" type "document" tag "html" content <sequence [<tag "head" content "empty">, <tag "body" content <sequence [<tag "main" content "empty">]>>]>>` as Parameters<typeof Hson.schema.fromHson>[0]);
function owners(source = `<main a="one" b="two" selected/>`): { tree: LiveTree; map: LiveMapDocumentLibrary } {
  const tree = hson.liveTree.fromHson(source);
  const map = hson.liveMap.fromLibraries({ page: { document: source, schema: MainSchema } }).doc.must("page");
  return { tree, map };
}

function assertAttrsEqual(tree: LiveTree, map: LiveMapDocumentLibrary): void {
  const ordinaryRoot = body_root(map.root());
  if (!is_Node(ordinaryRoot)) throw new Error("Expected one ordinary document root element");
  assert.deepEqual(tree.node.$_attrs, ordinaryRoot.$_attrs);
  assert.deepEqual(tree.attrs.keys(), map.at([1, 0]).asElement()!.attrs.keys());
}

check("attrs.set converges", () => {
  const { tree, map } = owners();
  tree.attrs.set("a", false);
  map.at([1, 0]).asElement()!.attrs.set("a", false);
  assertAttrsEqual(tree, map);
});

check("attrs.setMany converges as a complete-bag PATCH", () => {
  const { tree, map } = owners();
  tree.attrs.setMany({ a: "next", count: 2 });
  map.at([1, 0]).asElement()!.attrs.setMany({ a: "next", count: 2 });
  assertAttrsEqual(tree, map);
  assert.equal(tree.attrs.get("b"), "two");
  assert.equal(tree.flags.has("selected"), true);
});

check("attrs.drop removes flag-form values under both owners", () => {
  const { tree, map } = owners();
  tree.attrs.drop("selected");
  map.at([1, 0]).asElement()!.attrs.drop("selected");
  assertAttrsEqual(tree, map);
});

check("attrs.dropMany converges atomically", () => {
  const { tree, map } = owners();
  tree.attrs.dropMany(["a", "selected", "missing", "a"]);
  map.at([1, 0]).asElement()!.attrs.dropMany(["a", "selected", "missing", "a"]);
  assertAttrsEqual(tree, map);
});

check("attrs.replace converges as exact complete-bag replacement", () => {
  const { tree, map } = owners();
  tree.attrs.replace({ only: null, style: { color: "red" } });
  map.at([1, 0]).asElement()!.attrs.replace({ only: null, style: { color: "red" } });
  assertAttrsEqual(tree, map);
});

check("attrs.clear converges on canonical absence", () => {
  const { tree, map } = owners();
  tree.attrs.clear();
  map.at([1, 0]).asElement()!.attrs.clear();
  assertAttrsEqual(tree, map);
  assert.equal(tree.node.$_attrs, undefined);
});

check("flags.set converges and overwrites ordinary values", () => {
  const { tree, map } = owners(`<main selected="other"/>`);
  tree.flags.set("selected", "active", "selected");
  map.at([1, 0]).asElement()!.flags.set("selected", "active", "selected");
  assertAttrsEqual(tree, map);
  assert.equal(tree.flags.has("selected"), map.at([1, 0]).asElement()!.flags.has("selected"));
});

check("flags.clear converges and preserves nonflag values", () => {
  const { tree, map } = owners(`<main selected ordinary="value"/>`);
  tree.flags.clear("selected", "ordinary", "missing");
  map.at([1, 0]).asElement()!.flags.clear("selected", "ordinary", "missing");
  assertAttrsEqual(tree, map);
  assert.equal(tree.attrs.get("ordinary"), "value");
});

check("same-name attrs and flags have identical reconstructed semantics", () => {
  const { tree, map } = owners(`<main/>`);
  tree.attrs.set("selected", "selected");
  map.at([1, 0]).asElement()!.flags.set("selected");
  assertAttrsEqual(tree, map);
  const ordinaryRoot = body_root(map.root());
  if (!is_Node(ordinaryRoot)) throw new Error("Expected one ordinary document root element");
  const reconstructed = hson.liveTree.fromNode(structuredClone(ordinaryRoot));
  assert.equal(reconstructed.flags.has("selected"), true);
  assert.equal(reconstructed.attrs.get("selected"), "selected");
});

process.stdout.write(`# ${checks} LiveTree/LiveMap attrs and flags convergence checks passed\n`);
testEvents.terminal("pass");
