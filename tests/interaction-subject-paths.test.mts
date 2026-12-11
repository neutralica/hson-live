import { hsonLiveTree } from "../src/index.ts";
import { open_test_ordinary_receiver, publish_test_writes, capture_current_test_snapshot } from "./helpers/authority-current.mts";
import { HsonSchema as SchemaHandle } from "../src/api/schema/hson-schema.js";
import { assign_hson_node_quid } from "../src/core/hson-node-quid.ts";
import { retained_subject } from "./helpers/retained-livetree-subject.mts";
// @hson-live-external-test
import assert from "node:assert/strict";
import { Hson, activate_interactions, add_interaction, enable_interactions, hsonLiveMap, replace_interaction, type InteractionDescriptor, type LocalBehaviorContext } from "../src/index.ts";
import { internal_livemap_aggregate_authority } from "../src/api/livemap/livemap.internal.ts";
import { make_portable_aggregate_commit } from "../src/api/livemap/livemap.hosted.ts";
import { make_livemap_client_composition_from_portable_aggregate_internal } from "../src/api/livemap/livemap.libraries.ts";
import { resolve_document_path, validate_document_path } from "../src/api/livemap/livemap.document.path.ts";
import { project_livetree } from "../src/api/livetree/creation/project-live-tree.ts";
import { get_el_for_node } from "../src/api/livetree/utils/node-map-helpers.ts";
import { projected_value_from_hson_node } from "../src/core/projected-value-graph.ts";
import { materialize_projected_value } from "../src/core/projected-value-materialization.ts";
import { is_Node } from "../src/core/node-guards.ts";
import { install_fake_document } from "./helpers/fake-document.mts";
import { parse_hson_exact_runtime } from "../src/internal/exact-runtime-hson-codec.ts";
import { admit_exact_runtime_livemap_libraries } from "../src/internal/exact-runtime-node-admission.ts";
import { test } from "node:test";

await test("Interaction subject paths and listener placement validation", async () => {
  install_fake_document();

  const ButtonSchema = SchemaHandle.fromHson(`<schema "hson:schema" type "document" tag "html" content <sequence [<tag "head" content "empty">, <tag "body" content <sequence [<tag "main" content <repeat <tag "button" content "empty">>>]>>]>>`);
  const NestedSchema = SchemaHandle.fromHson(`<schema "hson:schema" type "document" tag "html" content <sequence [<tag "head" content "empty">, <tag "body" content <sequence [<tag "main" content <repeat <tag "section" content <repeat <tag "button" content "empty">>>>>]>>]>>`);
  const listener = Object.freeze({
    event: "click", target: "element" as const, capture: false, once: false, passive: false,
    missingTarget: "ignore" as const, preventDefault: false, stopPropagation: false, stopImmediatePropagation: false,
  });
  const subject = (path: readonly number[]) => Object.freeze({ library: "page", path });
  const descriptor = (id: string, path: readonly number[]): InteractionDescriptor =>
    Object.freeze({ id, subject: subject(path), listener, kind: "browser", key: "run", args: {} });
  const button = () => {
    const root = parse_hson_exact_runtime("<button/>", { allowTopLevelDocumentText: true });
    const bucket = root.$_content[0];
    const node = typeof bucket === "object" && bucket !== null && "$_content" in bucket ? bucket.$_content[0] : undefined;
    if (typeof node !== "object" || node === null) throw new Error("Expected button node.");
    return node;
  };
  function paths(map: ReturnType<typeof hsonLiveMap.create>): Record<string, readonly number[]> {
    const authority = internal_livemap_aggregate_authority(map);
    const system = authority.systemState("@hson/canonical-interactions");
    if (system === undefined) throw new Error("Missing interaction state.");
    const value = materialize_projected_value(projected_value_from_hson_node(authority.systemRoot(system)));
    if (typeof value !== "object" || value === null || Array.isArray(value)) throw new Error("Invalid interaction state.");
    const descriptors = value.descriptors;
    if (!Array.isArray(descriptors)) throw new Error("Invalid descriptors.");
    return Object.fromEntries(descriptors.map((entry) => {
      if (typeof entry !== "object" || entry === null || Array.isArray(entry)
        || typeof entry.id !== "string"
        || typeof entry.subject !== "object" || entry.subject === null || Array.isArray(entry.subject)
        || !Array.isArray(entry.subject.path)
        || !entry.subject.path.every((part) => typeof part === "number")) throw new Error("Invalid interaction descriptor.");
      return [entry.id, entry.subject.path];
    }));
  }

  {
    const map = admit_exact_runtime_livemap_libraries({
      page: { document: parse_hson_exact_runtime("<html <head/> <body <main <button @000007101/> <button @000007102/>/>/>/>", { allowTopLevelDocumentText: true }), schema: ButtonSchema },
    });
    enable_interactions(map);
    add_interaction(map, descriptor("a", [0, 0, 1, 0, 0, 0, 1]));
    add_interaction(map, descriptor("b", [0, 0, 1, 0, 0, 0, 1]));
    const authority = internal_livemap_aggregate_authority(map);
    const library = authority.libraries()[0]!;
    const reflection = hsonLiveTree.attach(map.doc.must("page"));
    project_livetree(retained_subject(reflection.currentRoot()!));
    const localSubject = reflection.currentRoot()!.find.must.byQuid("000007102");
    const localNode = retained_subject(localSubject);
    const localElement = get_el_for_node(localNode);
    if (localElement === undefined) throw new Error("Expected local subject element.");
    map.actions.define("run", () => undefined);
    const dispose = activate_interactions({ map, tree: reflection.currentRoot()! });
    assert.equal((localElement as unknown as { listeners: Map<string, Set<unknown>> }).listeners.get("click")?.size, 2);
    const revision = map.rev;
    const seen: Record<string, readonly number[]>[] = [];
    const stop = authority.observe(() => seen.push(paths(map)));
    map.doc.must("page").document.content.insert({ kind: "path", path: [0, 0, 1, 0, 0, 0] }, 0, button());
    assert.equal(map.rev, revision + 1);
    assert.deepEqual(paths(map), { a: [0, 0, 1, 0, 0, 0, 2], b: [0, 0, 1, 0, 0, 0, 2] });
    assert.deepEqual(seen, [{ a: [0, 0, 1, 0, 0, 0, 2], b: [0, 0, 1, 0, 0, 0, 2] }]);
    assert.deepEqual(authority.documentOverlay(library).pathForQuid("000007102"), [0, 0, 1, 0, 0, 0, 2]);
    assert.equal(retained_subject(reflection.currentRoot()!.find.must.byQuid("000007102")), localNode);
    assert.equal((localElement as unknown as { listeners: Map<string, Set<unknown>> }).listeners.get("click")?.size, 2);
    map.doc.must("page").document.content.move({ kind: "path", path: [0, 0, 1, 0, 0, 0] }, 2, 0);
    assert.deepEqual(paths(map), { a: [0, 0, 1, 0, 0, 0, 0], b: [0, 0, 1, 0, 0, 0, 0] });
    assert.deepEqual(authority.documentOverlay(library).pathForQuid("000007102"), [0, 0, 1, 0, 0, 0, 0]);
    assert.equal(retained_subject(reflection.currentRoot()!.find.must.byQuid("000007102")), localNode);
    const beforeFailure = JSON.stringify(paths(map));
    const beforeRev = map.rev;
    assert.throws(() => map.doc.must("page").document.content.insert({ kind: "path", path: [0, 0, 1, 0, 0, 0] }, 99, button()));
    assert.equal(map.rev, beforeRev);
    assert.equal(JSON.stringify(paths(map)), beforeFailure);
    map.doc.must("page").document.content.remove({ kind: "path", path: [0, 0, 1, 0, 0, 0] }, 0);
    assert.deepEqual(paths(map), {});
    assert.equal((localElement as unknown as { listeners: Map<string, Set<unknown>> }).listeners.has("click"), false);
    map.doc.must("page").document.content.insert({ kind: "path", path: [0, 0, 1, 0, 0, 0] }, 0, button());
    assert.deepEqual(paths(map), {});
    stop();
    dispose(); reflection.disposeAttachment();
  }

  {
    const map = admit_exact_runtime_livemap_libraries({
      state: { json: { count: 0 } },
      page: { document: parse_hson_exact_runtime("<html <head/> <body <main <button @000007111/> <button @000007112/>/>/>/>", { allowTopLevelDocumentText: true }), schema: ButtonSchema },
    });
    const main = { kind: "path" as const, path: [0, 0, 1, 0, 0, 0] };
    const pending = { ...descriptor("retarget", [...main.path, 0]), listener: { ...listener, once: true } };
    add_interaction(map, pending);
    const page = map.doc.must("page");
    const reflection = hsonLiveTree.attach(page);
    project_livetree(retained_subject(reflection.currentRoot()!));
    const a = reflection.currentRoot()!.find.must.byQuid("000007111");
    const b = reflection.currentRoot()!.find.must.byQuid("000007112");
    const aNode = retained_subject(a);
    const aElement = a.dom.must.el();
    const bElement = b.dom.must.el();
    const calls: LocalBehaviorContext[] = [];
    const phases: string[] = [];
    const dispose = activate_interactions({ map, tree: reflection.currentRoot()!, onFailure: failure => phases.push(failure.phase) });
    try {
      assert.deepEqual(phases, ["browser-capability-resolution"]);
      map.actions.define("run", ctx => { calls.push(ctx); });
      aElement.dispatchEvent(new Event("click"));
      map.data.must("state").at(["count"]).set(1);
      aElement.dispatchEvent(new Event("click"));
      assert.equal(calls.length, 0, "registration and an unrelated commit leave the relationship unresolved");

      page.document.content.move(main, 0, 1);
      assert.deepEqual(paths(map), { retarget: [...main.path, 1] });
      assert.equal(retained_subject(reflection.currentRoot()!.find.must.byQuid("000007111")), aNode);
      aElement.dispatchEvent(new Event("click"));
      bElement.dispatchEvent(new Event("click"));
      assert.equal(calls.length, 0, "moving the exact subject does not retry resolution");

      // B now occupies the original path. Only the subject of the current Descriptor changes.
      replace_interaction(map, pending);
      const event = new Event("click");
      aElement.dispatchEvent(new Event("click"));
      bElement.dispatchEvent(event);
      bElement.dispatchEvent(new Event("click"));
      assert.equal(calls.length, 1, "the retarget resolves the existing definition and observes once");
      assert.equal(calls[0]?.event, event);
      const context = calls[0];
      assert.ok(context && context.subjectKind !== "document");
      const subject = context.subject;
      assert.ok(subject);
      assert.equal(retained_subject(subject), retained_subject(b));
      assert.equal(subject.dom.must.el(), bElement);
    } finally { dispose(); reflection.disposeAttachment(); }
  }

  {
    const map = admit_exact_runtime_livemap_libraries({
      page: { document: parse_hson_exact_runtime("<html <head/> <body <main <button @000007201/>/>/>/>", { allowTopLevelDocumentText: true }), schema: ButtonSchema },
    });
    enable_interactions(map);
    const authority = internal_livemap_aggregate_authority(map);
    const system = authority.systemState("@hson/canonical-interactions");
    if (system === undefined) throw new Error("Missing interaction system.");
    const beforeSchemaFailure = map.rev;
    assert.throws(() => authority.commit([{
      target: authority.systemTarget(system, ["descriptors"]),
      kind: "replace",
      value: [{ id: "legacy", subjectQuid: "000007201", listener, kind: "browser", key: "run", args: null }],
    }]), /subject|Schema/i);
    assert.throws(() => authority.commit([{
      target: authority.systemTarget(system, ["descriptors"]),
      kind: "replace",
      value: [{
        id: "hybrid", subject: { library: "page", path: [0, 0, 1, 0, 0, 0, 0] },
        subjectQuid: "000007201", listener, kind: "browser", key: "run", args: null,
      }],
    }]), /Schema/i);
    assert.equal(map.rev, beforeSchemaFailure);
    add_interaction(map, descriptor("replace", [0, 0, 1, 0, 0, 0, 0]));
    const before = map.rev;
    map.doc.must("page").document.content.replace({ kind: "path", path: [0, 0, 1, 0, 0, 0] }, 0, button());
    assert.equal(map.rev, before + 1);
    assert.deepEqual(paths(map), {});
  }

  {
    const authorityMap = admit_exact_runtime_livemap_libraries({
      page: { document: parse_hson_exact_runtime("<html <head/> <body <main <button @000007401/> <button @000007402/>/>/>/>", { allowTopLevelDocumentText: true }), schema: ButtonSchema },
    });
    enable_interactions(authorityMap);
    add_interaction(authorityMap, descriptor("recovered", [0, 0, 1, 0, 0, 0, 1]));
    const authority = internal_livemap_aggregate_authority(authorityMap);
    const replica = make_livemap_client_composition_from_portable_aggregate_internal(capture_current_test_snapshot(authority));
    assert.deepEqual(paths(replica), { recovered: [0, 0, 1, 0, 0, 0, 1] });
    const hosted = publish_test_writes(authority, [{
      target: authority.target(authority.libraries()[0]!, [0, 0, 1, 0, 0, 0]),
      kind: "graph",
      operation: Object.freeze({
        domain: "graph", op: "move-content",
        target: Object.freeze({ kind: "path", path: validate_document_path([0, 0, 1, 0, 0, 0]) }),
        from: 1, to: 0,
      }),
    }]).hosted;
    if (hosted === undefined) throw new Error("Expected hosted interaction transition.");
    const portable = make_portable_aggregate_commit(hosted);
    if (portable === undefined) throw new Error("Expected portable interaction transition.");
    const receiving = open_test_ordinary_receiver(replica);
    try { receiving.replay(portable); } finally { receiving.dispose(); }
    assert.deepEqual(paths(replica), { recovered: [0, 0, 1, 0, 0, 0, 0] });
    assert.equal(internal_livemap_aggregate_authority(replica).clientProjection()?.revision, authorityMap.rev);
  }

  {
    const map = admit_exact_runtime_livemap_libraries({
      page: { document: parse_hson_exact_runtime("<html <head/> <body <main <button @000007501/>/>/>/>", { allowTopLevelDocumentText: true }), schema: ButtonSchema },
    });
    enable_interactions(map);
    add_interaction(map, descriptor("unresolved", [0, 0, 1, 0, 0, 0, 1]));
    assert.deepEqual(paths(map), { unresolved: [0, 0, 1, 0, 0, 0, 1] });
    map.doc.must("page").document.content.insert({ kind: "path", path: [0, 0, 1, 0, 0, 0] }, 1, button());
    assert.deepEqual(paths(map), { unresolved: [0, 0, 1, 0, 0, 0, 1] });
    const reflection = hsonLiveTree.attach(map.doc.must("page"));
    project_livetree(retained_subject(reflection.currentRoot()!));
    let calls = 0;
    map.actions.define("run", () => { calls += 1; });
    const dispose = activate_interactions({ map, tree: reflection.currentRoot()! });
    const node = resolve_document_path(retained_subject(reflection.currentRoot()!), "document", validate_document_path([0, 0, 1, 0, 0, 0, 1]));
    assert.equal(is_Node(node), true);
    if (!is_Node(node)) throw new Error("Expected realized subject.");
    get_el_for_node(node)?.dispatchEvent(new Event("click"));
    assert.equal(calls, 1);
    map.doc.must("page").document.content.move({ kind: "path", path: [0, 0, 1, 0, 0, 0] }, 1, 0);
    assert.deepEqual(paths(map), { unresolved: [0, 0, 1, 0, 0, 0, 0] });
    get_el_for_node(node)?.dispatchEvent(new Event("click"));
    assert.equal(calls, 2);
    map.doc.must("page").document.content.remove({ kind: "path", path: [0, 0, 1, 0, 0, 0] }, 0);
    assert.deepEqual(paths(map), {});
    dispose(); reflection.disposeAttachment();
  }

  {
    const map = admit_exact_runtime_livemap_libraries({
      page: { document: parse_hson_exact_runtime("<html <head/> <body <main <section <button @000007301/>/> <section <button @000007302/>/>/>/>/>", { allowTopLevelDocumentText: true }), schema: NestedSchema },
    });
    enable_interactions(map);
    add_interaction(map, descriptor("descendant", [0, 0, 1, 0, 0, 0, 1, 0, 0]));
    const authority = internal_livemap_aggregate_authority(map);
    const before = map.rev;
    map.doc.must("page").document.content.move({ kind: "path", path: [0, 0, 1, 0, 0, 0] }, 1, 0);
    assert.equal(map.rev, before + 1);
    assert.deepEqual(paths(map), { descendant: [0, 0, 1, 0, 0, 0, 0, 0, 0] });
    assert.deepEqual(authority.documentOverlay(authority.libraries()[0]!).pathForQuid("000007302"), [0, 0, 1, 0, 0, 0, 0, 0, 0]);
  }

  {
    const map = admit_exact_runtime_livemap_libraries({
      page: { document: parse_hson_exact_runtime("<html <head/> <body <main <section <button/> <button/>/>/>/>/>", { allowTopLevelDocumentText: true }), schema: NestedSchema },
    });
    enable_interactions(map);
    add_interaction(map, descriptor("survivor", [0, 0, 1, 0, 0, 0, 0, 0, 0]));
    add_interaction(map, descriptor("terminated", [0, 0, 1, 0, 0, 0, 0, 0, 1]));
    const replacementRoot = parse_hson_exact_runtime("<section <button/> <button/> <button/>/>", { allowTopLevelDocumentText: true });
    const replacementBucket = replacementRoot.$_content[0];
    const replacement = typeof replacementBucket === "object" && replacementBucket !== null && "$_content" in replacementBucket ? replacementBucket.$_content[0] : undefined;
    if (!is_Node(replacement)) throw new Error("Expected replacement section.");
    const authority = internal_livemap_aggregate_authority(map), id = authority.libraries()[0]!;
    const quid = "000007303";
    authority.acquireLocalDocumentIdentity(id, validate_document_path([0, 0, 1, 0, 0, 0, 0, 0, 0]), quid);
    const surviving = replacement.$_content[0];
    if (!is_Node(surviving) || !is_Node(surviving.$_content[2])) throw Error("Missing surviving button.");
    assign_hson_node_quid(surviving.$_content[2], quid);
    authority.commit([{
      target: authority.target(id, [0, 0, 1, 0, 0, 0]),
      kind: "graph",
      operation: Object.freeze({
        domain: "graph", op: "replace-content",
        target: Object.freeze({ kind: "path", path: validate_document_path([0, 0, 1, 0, 0, 0]) }),
        index: 0, replacement,
      }),
    }]);
    assert.deepEqual(paths(map), { survivor: [0, 0, 1, 0, 0, 0, 0, 0, 2] });
  }

  process.stdout.write("interaction subject path lifecycle passed\n");

  // Document ownership is independent of the element graph and survives portable restore.
  {
    const map = hsonLiveMap.create({ page: { document: "<main/>" }, state: { json: {} } });
    const documentEvent: InteractionDescriptor = {
      id: "document", subject: { library: "page", kind: "document" }, kind: "browser", key: "run",
      listener: { ...listener, target: "document" },
    };
    add_interaction(map, documentEvent);
    const before = map.capture();
    const authority = internal_livemap_aggregate_authority(map);
    const system = authority.systemState("@hson/canonical-interactions")!;
    const canonical = () => materialize_projected_value(projected_value_from_hson_node(authority.systemRoot(system)));
    const intent = canonical();
    map.doc.must("page").at([1, 0]).asElement()!.replace({ $_tag: "article", $_content: [] });
    assert.deepEqual(canonical(), intent);
    map.restore(before);
    assert.deepEqual(canonical(), intent);
    const replica = make_livemap_client_composition_from_portable_aggregate_internal(capture_current_test_snapshot(authority));
    const replicaAuthority = internal_livemap_aggregate_authority(replica);
    assert.deepEqual(materialize_projected_value(projected_value_from_hson_node(
      replicaAuthority.systemRoot(replicaAuthority.systemState("@hson/canonical-interactions")!))), intent);
    for (const subject of [
      { library: "page" }, { library: "page", kind: "element" },
      { library: "page", kind: "document", path: [] },
      { library: "page", kind: "document", extra: true },
      { library: "missing", kind: "document" }, { library: "state", kind: "document" },
    ]) {
      assert.throws(() => Reflect.apply(add_interaction, undefined, [map, { ...documentEvent, id: "invalid", subject }]), /subject|document Library/i);
    }
    assert.throws(() => add_interaction(map, { ...documentEvent, id: "element-placement", listener }), /element listener placement/);
    assert.deepEqual(canonical(), intent);
    // Retained-state admission applies the same target restriction, beyond Schema shape.
    assert.throws(() => authority.commit([{
      target: authority.systemTarget(system, ["descriptors"]), kind: "replace",
      value: [{ ...documentEvent, listener }],
    }]), /element listener placement/);
  }
});
