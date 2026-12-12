import assert from "node:assert/strict";
import { test } from "node:test";
import { Hson, hsonLiveMap, hsonTransform } from "../src/index.ts";
import { is_Node } from "../src/core/node-guards.ts";
import type { HsonNode } from "../src/core/types.ts";
import { decode_hosted_root, encode_hosted_root, HOSTED_ROOT_FORMAT } from "../src/api/livemap/livemap.hosted.ts";
import { admit_authority_projection_snapshot } from "../src/api/locus/locus.authority-projection-snapshot.ts";
import { ViewStateSnapshotCodecError } from "../src/api/livemap/livemap.document.view-state-codec.error.ts";
import * as codec from "../src/api/livemap/livemap.document.view-state-codec.ts";
import { parse_hson_exact_runtime } from "../src/internal/exact-runtime-hson-codec.ts";
import { exact_tagged_payload, tagged_node } from "./helpers/tagged-codec-fixture.mts";

function find(root: HsonNode, tag: string): HsonNode | undefined {
  if (root.$_tag === tag) return root;
  for (const child of root.$_content) {
    if (!is_Node(child)) continue;
    const found = find(child, tag);
    if (found !== undefined) return found;
  }
}

function require_node(root: HsonNode, tag: string): HsonNode {
  const found = find(root, tag);
  assert.ok(found, "Missing codec test node " + tag);
  return found;
}

test("a current authority projection retains exact ordered Document values", async () => {
  const locus = hsonLiveMap.locus.create({
    page: {
      document: Hson.document`<html <head/> <body <p data-zero="0" data-false="false" data-null="null" data-empty="" style=<width <value -0 unit "px">> "first é"/> <aside "second"/>/>/>`,
      access: "shared",
    },
    empty: { document: Hson.document`<html <head/> <body/>/>`, access: "shared" },
  }, { authorizeProjection: ({ requested }) => requested });
  try {
    await locus.stage(writer => writer.doc.must("page").at([1, 0]).asElement().attrs.setMany({
      tonal: false, count: -0, missing: null, lexical: "0",
    }));
    const session = await locus.session.create({ libraries: ["page", "empty"] });
    const snapshot = session.now().libs;
    assert.equal(snapshot.revision, 1);
    assert.deepEqual(admit_authority_projection_snapshot(structuredClone(snapshot)), snapshot);

    const page = snapshot.libraries.find(entry => entry.name === "page");
    const empty = snapshot.libraries.find(entry => entry.name === "empty");
    assert.ok(page && empty);
    assert.equal(page.root.format, HOSTED_ROOT_FORMAT);
    const root = decode_hosted_root(page.root);
    assert.deepEqual(root, locus.doc.must("page").root());
    const paragraph = require_node(root, "p");
    const body = require_node(root, "body");
    assert.equal(body.$_content.length, 1);
    const content = body.$_content[0];
    assert(is_Node(content) && content.$_tag === "_hson_elem");
    assert.deepEqual(content.$_content.map(value => is_Node(value) ? value.$_tag : value), ["p", "aside"]);
    assert.deepEqual(paragraph.$_attrs, {
      count: -0, "data-empty": "", "data-false": "false", "data-null": "null", "data-zero": "0",
      lexical: "0", missing: null, style: { width: { value: -0, unit: "px" } }, tonal: false,
    });
    assert(Object.is(paragraph.$_attrs?.count, -0));
    assert.equal(require_node(root, "_hson_str").$_content[0], "first é");
    assert.deepEqual(require_node(decode_hosted_root(empty.root), "body").$_content, []);
    assert.equal(Object.hasOwn(require_node(root, "aside"), "$_attrs"), false);

    // Exact transport can carry a runtime graph in trusted local use. Portable
    // snapshot admission independently refuses every generated identity claim.
    const graphWithQuid = parse_hson_exact_runtime('<html <head/> <body <p @000000001/>/>/>');
    const invalidRoots = [encode_hosted_root(graphWithQuid), encode_hosted_root(hsonTransform.fromJson({ data: 1 }).toNode())];
    for (const invalid of invalidRoots) {
      const forged = { ...snapshot, libraries: snapshot.libraries.map(entry => entry === page ? { ...entry, root: invalid } : entry) };
      assert.throws(() => admit_authority_projection_snapshot(forged), /malformed/i);
    }
  } finally {
    locus.dispose();
  }
});

test("the active exact root codec is deterministic, detached, and distinguishes order and type", () => {
  const map = hsonLiveMap.create({ page: {
    document: Hson.document`<main <p z="last" a="first" style=<zIndex 1 color "red">/> <aside/>/>`,
  } });
  const root = map.doc.must("page").root();
  const paragraph = require_node(root, "p");
  const before = structuredClone(root);
  const attrs = paragraph.$_attrs;
  assert.ok(attrs);
  Object.defineProperty(attrs, "__proto__", { value: "inert attribute", enumerable: true, writable: true, configurable: true });
  const withDataKey = structuredClone(root);
  const attrOrder = Object.keys(attrs);
  const encoded = encode_hosted_root(root);
  assert.deepEqual(root, withDataKey);
  assert.deepEqual(Object.keys(attrs), attrOrder);
  const decoded = decode_hosted_root(encoded);
  assert.deepEqual(decoded, withDataKey);
  assert.notEqual(decoded, root);
  const restoredAttrs = require_node(decoded, "p").$_attrs;
  assert.ok(restoredAttrs);
  assert.equal(Object.getPrototypeOf(restoredAttrs), Object.prototype);
  assert.equal(Object.getOwnPropertyDescriptor(restoredAttrs, "__proto__")?.value, "inert attribute");

  const equivalent = structuredClone(root);
  require_node(equivalent, "p").$_attrs = Object.fromEntries(Object.entries(attrs).reverse());
  assert.deepEqual(encode_hosted_root(equivalent), encoded);
  const reordered = structuredClone(before);
  const mainContent = require_node(reordered, "main").$_content[0];
  assert(is_Node(mainContent));
  mainContent.$_content.reverse();
  assert.notEqual(encode_hosted_root(reordered).payload, encode_hosted_root(before).payload);
  const changed = structuredClone(root);
  require_node(changed, "p").$_attrs = { ...attrs, a: 1 };
  const numeric = encode_hosted_root(changed);
  require_node(changed, "p").$_attrs = { ...attrs, a: "1" };
  assert.notEqual(encode_hosted_root(changed).payload, numeric.payload);
});

test("the active root codec keeps canonical input, byte, and payload-safe refusal gates", () => {
  const source = parse_hson_exact_runtime('<html <head/> <body <p "é"/>/>/>');
  const exact = encode_hosted_root(source);
  const bytes = Buffer.byteLength(exact.payload);
  assert(bytes > exact.payload.length);
  assert.deepEqual(decode_hosted_root(exact, bytes), source);
  for (const run of [() => encode_hosted_root(source, bytes - 1), () => decode_hosted_root(exact, bytes - 1)]) {
    assert.throws(run, (cause: unknown) => cause instanceof ViewStateSnapshotCodecError
      && cause.code === "VIEW_STATE_SNAPSHOT_PAYLOAD_TOO_LARGE");
  }
  for (const malformed of [
    { ...exact, extra: true },
    { format: "view-state", payload: exact.payload },
    { ...exact, payload: exact.payload + " " },
    { ...exact, payload: exact_tagged_payload({ type: "number", value: 0 }) },
    { ...exact, payload: exact_tagged_payload({
      type: "node", tag: "p", content: [], attrs: { presence: "present", entries: [] },
      meta: { presence: "absent" },
    }) },
    { ...exact, payload: exact_tagged_payload(tagged_node("p", [], { presence: "present", entries: [] })) },
    { ...exact, payload: exact_tagged_payload(tagged_node("p", [], { presence: "present",
      entries: [{ key: "bad-private-meta", value: { type: "string", value: "private-value" } }],
    })) },
    { ...exact, payload: 'private-value <' },
  ]) {
    assert.throws(() => decode_hosted_root(malformed), (cause: unknown) =>
      cause instanceof Error && !cause.message.includes("private-value"));
  }
  assert.equal(Object.hasOwn(codec, "encode_view_state_snapshot"), false);
  assert.equal(Object.hasOwn(codec, "decode_view_state_snapshot"), false);
});
