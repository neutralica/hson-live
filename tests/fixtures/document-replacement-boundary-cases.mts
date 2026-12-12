import { hsonLiveTree } from "../../src/index.ts";
import assert from "node:assert/strict";
import { Hson, hsonLiveMap, hsonTransform } from "../../src/index.ts";
import type { LiveMapGraphReplaceContentOp } from "../../src/types/livemap.types.ts";
import { internal_livemap_aggregate_authority } from "../../src/api/livemap/livemap.internal.ts";
import { lookup_document_quad_internal } from "../../src/api/livemap/livemap.document.quad.ts";
import { assign_hson_node_quid, read_hson_node_quid } from "../../src/core/hson-node-quid.ts";
import { validate_document_path } from "../../src/api/livemap/livemap.document.path.ts";
import { prepare_document_graph_operation } from "../../src/api/livemap/livemap.document.mutation.ts";
import type { DocumentGraphReplaceContentOp } from "../../src/api/livemap/livemap.document.lineage.ts";
import { resolve_locus_document_action } from "../../src/api/locus/locus.document-actions.ts";
import { encode_locus_portable_graph_content } from "../../src/api/locus/locus.graph-content-codec.ts";
import type { LocusDocumentActionPayloads } from "../../src/types/locus.protocol.types.ts";
import { is_Node } from "../../src/core/node-guards.ts";
import { event_attachment_position } from "../../src/core/authored-event-names.ts";
import { part_literal_sigils } from "../../src/internal/part-scalar-source.ts";
import { admit_authored_livemap_document, own_livemap_document_occurrences } from "../../src/api/livemap/livemap.node-admission.ts";
import { parse_authored_document_library } from "../../src/api/livemap/livemap.document.quad-authoring.ts";
import type { HsonNode } from "../../src/core/types.ts";
import { FakeElement, install_fake_document } from "../helpers/fake-document.mts";
// @ts-expect-error Caller-authored lineage has no public exported type.
import type { LiveMapReplacementLineage } from "../../src/api/livemap/index.ts";

const fixture = () => hsonLiveMap.create({ page: { document: '<main <button @:keep/>/>', schema: Hson.schema.fromHson(`<schema "hson:schema" type "document" tag "html" content <sequence [<tag "head" content "empty">, <tag "body" content <sequence [<tag "main" content <repeat <tag "button" content "empty">>>]>>]>>` as Parameters<typeof Hson.schema.fromHson>[0]) }, state: { json: { n: 0 } } });
const target = { kind: "path" as const, path: validate_document_path([0, 0, 1, 0, 0, 0]) };
const replacement = (): HsonNode => ({ $_tag: "button", $_content: [] });
const obsolete = [{ source: [], destination: [] }];

function public_types(): void {
  const map = fixture(), page = map.doc.must("page");
  // @ts-expect-error No fourth argument, including an explicitly undefined one.
  page.document.content.replace(target, 0, replacement(), undefined);
  const op: LiveMapGraphReplaceContentOp = { domain: "graph", op: "replace-content", target, index: 0, replacement: replacement(),
    // @ts-expect-error Public graph instructions cannot author correspondence.
    lineage: obsolete };
  map.batch(draft => draft.doc.must("page").graph({ domain: "graph", op: "replace-content", target, index: 0, replacement: replacement(),
    // @ts-expect-error The batch graph entrypoint has no lineage property.
    lineage: obsolete }));
  const action: LocusDocumentActionPayloads["document.content.replace"] = { target, index: 0, replacement: replacement(),
    // @ts-expect-error Hosted actions cannot author correspondence.
    lineage: obsolete };
  void action;
  // @ts-expect-error Public commit declarations do not expose private correspondence.
  void op.lineage;
}
void public_types;

function node_at(root: HsonNode, ...path: number[]): HsonNode {
  let node = root;
  for (const index of path) {
    const next = node.$_content[index];
    assert.ok(is_Node(next));
    node = next;
  }
  return node;
}

function alias_second_child(node: HsonNode): HsonNode {
  const carrier = node_at(node, 0), first = node_at(carrier, 0), second = node_at(carrier, 1);
  assert.notEqual(first, second);
  assert.deepEqual(first, second);
  carrier.$_content[1] = first;
  return first;
}

export function document_replacement_boundary_cases(check: (name: string, run: () => void) => void): void {
  install_fake_document();
  check("fresh Document construction and insertion split exact shared element occurrences", () => {
    const authored = hsonTransform.fromHson('<main <section <p title="same"/> <p title="same"/>/>/>').toNode();
    const section = node_at(authored, 0, 0, 0), shared = alias_second_child(section);
    const genericCopy = hsonTransform.fromNode(authored).toNode();
    assert.equal(node_at(genericCopy, 0, 0, 0, 0, 0), node_at(genericCopy, 0, 0, 0, 0, 1));
    const map = hsonLiveMap.create({ page: { document: authored } });
    const page = map.doc.must("page"), authority = internal_livemap_aggregate_authority(map), id = authority.libraries()[0]!;
    const main = () => node_at(authority.root(id), 0, 0, 1, 0, 0, 0);
    const children = node_at(main(), 0, 0).$_content;
    assert.notEqual(children[0], children[1]);
    assert.notEqual(children[0], shared);
    assert.equal(page.render().match(/<p title="same">/g)?.length, 2);

    page.at([1, 0]).asElement()!.insert(1, section);
    const added = node_at(main(), 1, 0).$_content;
    assert.notEqual(added[0], added[1]);
    assert.equal(node_at(main(), 0, 0).$_content, children);
    assert.equal(page.render().match(/<p title="same">/g)?.length, 4);
    assert.equal(node_at(section, 0, 0), shared);
    assert.equal(node_at(section, 0, 1), shared);
  });
  check("occurrence materialization retains trusted Event and escaped Part source evidence", () => {
    const parsed = parse_authored_document_library(String.raw`<main hson:part
      <button event:save title:str="\u005e{note}"/> <button event:save title:str="\u005e{note}"/>/>`).root;
    const main = node_at(parsed, 0);
    const original = alias_second_child(main);
    const attachment = event_attachment_position(original, "event:save");
    assert.ok(attachment);
    const captured = admit_authored_livemap_document(parsed, "shared authored evidence");
    const owned = own_livemap_document_occurrences(captured);
    const first = node_at(owned, 0, 0, 0), second = node_at(owned, 0, 0, 1);
    assert.notEqual(first, second);
    for (const node of [first, second]) {
      assert.deepEqual(event_attachment_position(node, "event:save"), attachment);
      assert.deepEqual(part_literal_sigils(node.$_attrs, "title:str"), new Set([0]));
    }
  });
  check("private replacement lineage keys only the selected incoming occurrence", () => {
    const map = hsonLiveMap.create({ page: { document: "<main <section <p @:keep/> <p/>/>/>" } });
    const page = map.doc.must("page"), authority = internal_livemap_aggregate_authority(map), id = authority.libraries()[0]!;
    const old = lookup_document_quad_internal(page, "keep");
    assert.ok(old);
    const replacement = node_at(hsonTransform.fromHson("<section <p/> <p/>/>").toNode(), 0);
    const shared = alias_second_child(replacement);
    const relative = validate_document_path([0, 0]);
    const prepared = prepare_document_graph_operation(authority.root(id), "document", {
      domain: "graph", op: "replace-content", target, index: 0, replacement,
      lineage: [{ source: relative, destination: relative }],
    }, authority.documentOverlay(id));
    assert.ok(prepared.operation.op === "replace-content" && is_Node(prepared.operation.replacement));
    assert.equal(read_hson_node_quid(node_at(prepared.operation.replacement, 0, 0)), old.quid);
    assert.equal(read_hson_node_quid(node_at(prepared.operation.replacement, 0, 1)), undefined);
    assert.equal(prepared.overlay.quidAtPath(old.path), old.quid);
    assert.equal(read_hson_node_quid(shared), undefined);
    assert.equal(map.rev, 0);
  });
  for (const staged of [false, true]) check(`${staged ? "staged" : "direct"} equal replacement retires the displaced identity and QUAD`, () => {
    const map = fixture(), page = map.doc.must("page"), old = page.q("keep")!;
    const quid = lookup_document_quad_internal(page, "keep")!.quid, before = page.root();
    if (staged) map.batch(draft => draft.doc.must("page").graph({ domain: "graph", op: "replace-content", target, index: 0, replacement: replacement() }));
    else page.document.content.replace(target, 0, replacement());
    assert.deepEqual(page.root(), before); assert.equal(old.active, false);
    assert.equal(page.q("keep"), undefined); assert.equal(page.document.byQuid(quid), undefined);
    assert.ok(internal_livemap_aggregate_authority(map).identityEpoch().issued().has(quid));
    assert.equal(map.rev, 1);
  });
  check("obsolete positional arguments reject before mutation, including undefined and empty lineage", () => {
    const map = fixture(), page = map.doc.must("page"), before = map.capture();
    let commits = 0; map.commits.observe(() => commits++);
    for (const value of [undefined, [], obsolete]) {
      assert.throws(() => Reflect.apply(page.document.content.replace, undefined, [target, 0, replacement(), value]), /lineage.*unsupported/);
      assert.deepEqual(map.capture(), before); assert.equal(page.q("keep")!.active, true);
      assert.throws(() => map.batch(draft => {
        draft.data.must("state").at(["n"]).set(1);
        Reflect.apply(draft.doc.must("page").content.replace, undefined, [target, 0, replacement(), value]);
      }), /lineage.*unsupported/);
      assert.deepEqual(map.capture(), before);
    }
    assert.equal(commits, 0);
  });
  check("obsolete graph fields reject atomically after earlier staged writes", () => {
    const map = fixture(), before = map.capture();
    for (const lineage of [undefined, [], obsolete]) {
      const operation = { domain: "graph" as const, op: "replace-content" as const, target, index: 0, replacement: replacement(), lineage };
      assert.throws(() => map.batch(draft => { draft.data.must("state").at(["n"]).set(1); draft.doc.must("page").graph(operation); }), /field|storage/i);
      assert.deepEqual(map.capture(), before);
    }
    const hidden = Object.defineProperty({ domain: "graph" as const, op: "replace-content" as const, target, index: 0, replacement: replacement() }, "lineage", { value: obsolete });
    assert.throws(() => map.batch(draft => draft.doc.must("page").graph(hidden)));
    assert.deepEqual(map.capture(), before);
  });
  check("Locus replacement actions reject client-authored correspondence", () => {
    const map = fixture(), page = map.doc.must("page"), before = map.capture();
    const payload = { target: { kind: "path", path: [...target.path] }, index: 0, replacement: encode_locus_portable_graph_content(replacement()) };
    for (const lineage of [[], obsolete]) {
      assert.equal(resolve_locus_document_action(page, "document.content.replace", { ...payload, lineage }).kind, "invalid");
      assert.deepEqual(map.capture(), before);
    }
    assert.equal(resolve_locus_document_action(page, "document.content.replace", payload).kind, "ready");
  });
  check("internal exact evidence automatically preserves sparse identity, native Element and listeners", () => {
    const map = fixture(), page = map.doc.must("page"), old = page.q("keep")!;
    const authority = internal_livemap_aggregate_authority(map), id = authority.libraries()[0]!;
    const quid = lookup_document_quad_internal(page, "keep")!.quid;
    const binding = hsonLiveTree.attach(page);
    const tree = binding.find.must.byQuid(quid), native = tree.dom.must.el();
    assert.ok(native instanceof FakeElement);
    let calls = 0, clicks = 0;
    tree.events.on("probe", () => calls++);
    tree.listen.onClick(() => clicks++);
    const next = replacement(); next.$_attrs = { title: "exact" }; assign_hson_node_quid(next, quid);
    const accepted = authority.commit([{ target: authority.target(id, target.path), kind: "graph", operation: {
      domain: "graph", op: "replace-content", target, index: 0, replacement: next,
    } }]);
    const operation = accepted.operations[0]?.operation;
    assert.ok(operation && "op" in operation && operation.op === "replace-content");
    const internal: DocumentGraphReplaceContentOp = operation;
    assert.deepEqual(internal.lineage, [{ source: [], destination: [] }]);
    assert.equal(old.active, true); assert.equal(old.attrs.get("title"), "exact");
    assert.equal(tree.quid, quid);
    assert.equal(tree.dom.must.el(), native);
    assert.equal(binding.currentRoot()!.find.must.byQuid(quid).dom.must.el(), native);
    assert.equal(native.getAttribute("title"), "exact");
    native.dispatchEvent(new Event("click"));
    tree.events.emit("probe");
    assert.equal(calls, 1);
    assert.equal(clicks, 1);
    assert.equal(binding.realization!.status, "active");
    page.document.content.replace(target, 0, replacement());
    assert.equal(old.active, false);
    assert.equal(binding.currentRoot()!.find.byQuid(quid), undefined);
    assert.notEqual(binding.currentRoot()!.find.must.byTag("button").dom.must.el(), native);
    assert.equal(tree.isDisposed, true);
    native.dispatchEvent(new Event("click"));
    assert.equal(clicks, 1);
    assert.equal(native.listeners.has("click"), false);
    assert.throws(() => tree.events.emit("probe"), /subject is unavailable/i);
    binding.disposeAttachment();
  });
  check("invalid internal correspondence fails without changing graph or overlay", () => {
    const map = fixture(), page = map.doc.must("page"), authority = internal_livemap_aggregate_authority(map), id = authority.libraries()[0]!;
    const before = map.capture(), root = authority.root(id), overlay = authority.documentOverlay(id);
    assert.throws(() => prepare_document_graph_operation(root, "document", { domain: "graph", op: "replace-content", target, index: 0,
      replacement: replacement(), lineage: [{ source: [99], destination: [] }] }, overlay));
    assert.deepEqual(map.capture(), before); assert.equal(authority.documentOverlay(id), overlay); assert.equal(page.q("keep")!.active, true);
  });
}
