import { create_test_event_emitter } from "./test-events.mjs";
import assert from "node:assert/strict";
import { parse_hson_exact_runtime } from "../src/internal/exact-runtime-hson-codec.ts";
import { admit_exact_runtime_livemap_libraries } from "../src/internal/exact-runtime-node-admission.ts";
import { Hson } from "../src/hson-authoring.ts";
import { create as createLocus, resume as resumeLocus, checkpoint as checkpointLocus } from "../src/api/locus/locus.public.ts";
import { create_echo } from "../src/api/echo/echo.ts";
import { create_echo_websocket_transport } from "../src/api/echo/echo.websocket.ts";
import { create_echo_http_transport } from "../src/api/echo/echo.http.ts";
import { hson, hsonLiveHost, hsonLiveMap, hsonMirror, hsonLiveTree, hsonTransform } from "../src/hson.ts";
import * as mirror from "../src/api/mirror/index.ts";
import { read_transform_error_details } from "../src/core/errors.ts";
import type { HsonNode, Primitive } from "../src/core/types.ts";

export const HSON_LIVE_TEST_METADATA = Object.freeze({
  id: "core.public-boundaries",
  title: "Public package boundaries",
  category: "Core",
  runtime: "node",
  tags: Object.freeze(["public-api", "LiveMap", "LiveTree", "Transform"]),
});

const testEvents = create_test_event_emitter("core.public-boundaries");
let checks = 0;

function check(name: string, fn: () => void): void {

  testEvents.case_begin(name, name);
  try {
    fn();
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

check("canonical facade runtime identities remain stable", () => {
  assert.equal(hson.transform, hsonTransform);
  assert.equal(hson.liveMap.locus, hsonLiveMap.locus);
  assert.equal(hson.liveMap.echo, hsonLiveMap.echo);
  assert.equal(hsonLiveMap.locus.create, createLocus);
  assert.equal(hsonLiveMap.locus.resume, resumeLocus);
  assert.equal(hsonLiveMap.locus.checkpoint, checkpointLocus);
  assert.equal(hsonLiveMap.echo.create, create_echo);
  assert.equal(hsonLiveMap.echo.transport.websocket, create_echo_websocket_transport);
  assert.equal(hsonLiveMap.echo.transport.http, create_echo_http_transport);
  assert.equal(hson.liveHost, hsonLiveHost);
  assert.equal("locus" in hson, false);
  assert.equal("echo" in hson, false);
  assert.equal("client" in hsonLiveMap.locus, false);
  assert.equal(Object.isFrozen(hsonLiveMap.locus), true);
  assert.equal(Object.isFrozen(hsonLiveMap.echo), true);
  assert.equal(Object.isFrozen(hsonLiveHost), true);
  assert.deepEqual(Object.keys(hsonLiveHost), ["create"]);
  assert.equal(hson.liveTree, hsonLiveTree);
  assert.equal(Object.isFrozen(hsonLiveTree), true);
  assert.equal(Object.isFrozen(hson.liveTree), true);
  assert.equal(hson.mirror, hsonMirror);
  assert.equal(typeof hsonMirror, "function");
  assert.equal(hsonMirror, mirror.hsonMirror);
  assert.equal(Object.isFrozen(hsonMirror), true);
  assert.equal("collection" in hsonMirror, false);
  assert.equal("collection" in hson.mirror, false);
  assert.deepEqual(Object.keys(mirror).filter((name) => /CollectionMirror|COLLECTION_MIRROR_|^reflect_collection$/.test(name)), []);
  assert.equal(typeof mirror.reflect_document, "function");
  assert.equal(typeof mirror.DocumentMirrorError, "function");
  const removedReflectAlias = ["live", "Project"].join("");
  assert.equal(removedReflectAlias in hson, false);

  assert.equal(hson.fromHson, hsonTransform.fromHson);
  assert.equal(hson.fromJson, hsonTransform.fromJson);
  assert.equal(hson.fromNode, hsonTransform.fromNode);

  assert.equal(hson.liveMap, hsonLiveMap);
  assert.equal(Object.isFrozen(hsonLiveMap), true);
  assert.equal(Object.isFrozen(hson.liveMap), true);
  assert.equal("fromTrustedHtml" in hson.liveMap, false);
  assert.equal("fromUntrustedHtml" in hson.liveMap, false);
  assert.equal("schema" in hson.liveMap, false);
  assert.equal("schema" in hsonLiveMap, false);
});

check("public construction facade capability tables reject mutation", () => {
  const mapKeys = Object.keys(hsonLiveMap);
  const treeKeys = Object.keys(hsonLiveTree);

  assert.equal(Reflect.set(hsonLiveMap, "replacement", null), false);
  assert.equal(Reflect.deleteProperty(hsonLiveMap, "fromLibraries"), false);
  assert.equal(Reflect.defineProperty(hsonLiveMap, "fromLibraries", { value: null }), false);
  assert.deepEqual(Object.keys(hsonLiveMap), mapKeys);

  assert.equal(Reflect.set(hsonLiveTree, "replacement", null), false);
  assert.equal(Reflect.deleteProperty(hsonLiveTree, "fromJson"), false);
  assert.equal(Reflect.defineProperty(hsonLiveTree, "fromJson", { value: null }), false);
  assert.deepEqual(Object.keys(hsonLiveTree), treeKeys);
});

function is_node(value: HsonNode | Primitive): value is HsonNode {
  return typeof value === "object" && value !== null && "$_tag" in value;
}

function assert_detached_graph(copy: HsonNode, owned: HsonNode): void {
  assert.notEqual(copy, owned);
  assert.notEqual(copy.$_content, owned.$_content);
  assert.deepEqual(copy, owned);

  if (copy.$_attrs !== undefined && owned.$_attrs !== undefined) {
    assert.notEqual(copy.$_attrs, owned.$_attrs);
  }
  if (copy.$_meta !== undefined && owned.$_meta !== undefined) {
    assert.notEqual(copy.$_meta, owned.$_meta);
  }

  for (let index = 0; index < copy.$_content.length; index += 1) {
    const copyChild = copy.$_content[index];
    const ownedChild = owned.$_content[index];
    if (copyChild !== undefined && ownedChild !== undefined && is_node(copyChild) && is_node(ownedChild)) {
      assert_detached_graph(copyChild, ownedChild);
    }
  }
}

function find_node(root: HsonNode, tag: string): HsonNode | undefined {
  if (root.$_tag === tag) return root;
  for (const child of root.$_content) {
    if (!is_node(child)) continue;
    const found = find_node(child, tag);
    if (found !== undefined) return found;
  }
  return undefined;
}

function replace_first_primitive(root: HsonNode, value: Primitive): boolean {
  for (let index = 0; index < root.$_content.length; index += 1) {
    const child = root.$_content[index];
    if (is_node(child)) {
      if (replace_first_primitive(child, value)) return true;
      continue;
    }
    root.$_content[index] = value;
    return true;
  }
  return false;
}

check("JSON value and HTML serialization finalizers expose no parse method", () => {
  const node = hson.fromJson({ a: 1, nested: [true, null] }).toNode();
  const source = hson.fromJson({ a: 1, nested: [true, null] });
  assert.throws(() => hson.fromNode(node));
  const json = source.toJson();
  const html = source.toHtml();

  assert.equal("value" in json, true);
  assert.equal("parse" in json, false);
  assert.deepEqual(json.value(), { a: 1, nested: [true, null] });
  const detachedValue = json.value() as { a: number; nested: Array<boolean | null> };
  detachedValue.a = 9;
  detachedValue.nested.push(false);
  assert.deepEqual(json.value(), { a: 1, nested: [true, null] });
  assert.deepEqual(JSON.parse(json.serialize()), { a: 1, nested: [true, null] });
  assert.equal("parse" in html, false);
});

check("LiveTree exposes attrs and flags without obsolete aliases", () => {
  assert.throws(
    () => hson.liveTree.fromJson({}),
    (error: unknown) => {
      const details = read_transform_error_details(error);
      assert.equal(details?.code, "HSON_CANONICAL_INVARIANT_VIOLATION");
      assert.equal(details?.operation, "LiveTree.fromJson");
      assert.equal(details?.stage, "source-admission");
      return true;
    },
  );
  const tree = hson.liveTree.fromHson("<main/>");
  tree.attrs.set("title", "Save");
  tree.flags.set("disabled");
  assert.equal(tree.attrs.get("title"), "Save");
  assert.equal(tree.flags.has("disabled"), true);
  for (const name of ["get", "has", "keys", "set", "setMany", "drop", "dropMany", "clear", "replace"]) {
    assert.equal(typeof Reflect.get(tree.attrs, name), "function");
  }
  assert.equal(typeof tree.attrs.must.get, "function");
  assert.equal(tree.attrs, tree.attrs);
  assert.equal(tree.attrs.must, tree.attrs.must);
  assert.equal(Object.isFrozen(tree.attrs.must), true);
  assert.equal("attr" in tree, false);
  assert.equal("flag" in tree, false);
  for (const name of ["remove", "delete", "unset", "getMany", "entries", "values", "all", "read"]) {
    assert.equal(name in tree.attrs, false);
  }
  assert.equal("has" in tree.attrs.must, false);
});

check("LiveMap exposes only detached canonical root copies", () => {
  const node = parse_hson_exact_runtime(
    `<html <head/> <body <button id="primary" data-user="kept" @000000001 "hello"/>/>/>`,
    { allowTopLevelDocumentText: true },
  );
  const map = admit_exact_runtime_livemap_libraries({ page: { document: node, schema: Hson.schema.fromHson(`<schema "hson:schema" type "document" tag "html" content <sequence [<tag "head" content "empty">, <tag "body" content <sequence [<tag "button" attrs <props <id "string" data-user "string">> content "string">]>>]>>` as Parameters<typeof Hson.schema.fromHson>[0]) } });
  const page = map.doc.must("page");

  assert.equal("node" in map, false);
  assert.equal("debug" in map, false);

  const owned = page.root();
  const copy = page.root();
  const before = map.capture();
  const beforeRev = map.rev;
  assert_detached_graph(copy, owned);

  const copiedButton = find_node(copy, "button");
  assert.ok(copiedButton);
  assert.equal(copiedButton.$_meta?.["quid"], "000000001");
  copiedButton.$_attrs = { ...copiedButton.$_attrs, id: "mutated" };
  copiedButton.$_meta = { ...copiedButton.$_meta, quid: "000000002" };
  assert.equal(replace_first_primitive(copiedButton, "changed"), true);
  copy.$_content.push({ $_tag: "detached", $_content: [] });

  assert.deepEqual(map.capture(), before);
  assert.equal(map.rev, beforeRev);
  assert.deepEqual(page.root(), owned);
});

check("detached public observations cannot mutate canonical ownership", () => {
  const map = hson.liveMap.fromLibraries({ state: { json: { a: { b: 1 } }, schema: Hson.schema`<hson:schema:data <object <'a' <object <'b' <number>>>>>>` } });
  const state = map.data.must("state");
  const baseline = state.snap();
  const beforeRev = map.rev;
  const root = state.root();
  assert.equal(replace_first_primitive(root, 2), true);
  const snapshot = state.snap() as { a: { b: number } };
  snapshot.a.b = 3;

  assert.deepEqual(state.snap(), baseline);
  assert.equal(map.rev, beforeRev);
  assert.equal("debug" in map, false);
});

check("document operations stay on the named library while restore stays on the registry", () => {
  const map = admit_exact_runtime_livemap_libraries({ page: { document: parse_hson_exact_runtime(`<html <head/> <body <main @000000003/>/>/>`, { allowTopLevelDocumentText: true }), schema: Hson.schema.fromHson(`<schema "hson:schema" type "document" tag "html" content <sequence [<tag "head" content "empty">, <tag "body" content <sequence [<tag "main" content "empty">]>>]>>` as Parameters<typeof Hson.schema.fromHson>[0]) } });
  const page = map.doc.must("page");
  assert.equal(page.mode, "document");
  assert.equal(typeof map.restore, "function");
  assert.equal("install" in page, false);
  assert.equal("install" in map, false);
  assert.equal(typeof page.document.attrs.get, "function");
  assert.equal(typeof page.document.attrs.set, "function");
  assert.equal(typeof page.document.attrs.must.get, "function");
  assert.equal(Object.isFrozen(page.document.attrs.must), true);
  assert.equal(typeof page.document.content.insert, "function");
  assert.equal(typeof page.document.content.move, "function");
  const data = hson.liveMap.fromLibraries({ state: { json: { value: 1 }, schema: Hson.schema`<hson:schema:data <object <'value' <number>>>>` } }).data.must("state");
  assert.equal("attrs" in data.at([]), false);
});

process.stdout.write(`# ${checks} public boundary checks passed\n`);
testEvents.terminal("pass");
