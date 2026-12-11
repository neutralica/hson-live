// @hson-live-external-test
import assert from "node:assert/strict";
import {
  Hson,
  add_interaction,
  hsonLiveTree,
  enable_interactions,
  hsonLiveMap,
  type HsonSchema,
  type InteractionDescriptor,
} from "../src/index.ts";
import { continuation_runtime_for_document, runtime_for_tree, subject_for_tree } from "../src/api/livetree/runtime/livetree-runtime.ts";
import { make_livemap_from_authored_libraries_internal } from "../src/api/livemap/livemap.authored-libraries.ts";
import { install_libraries_snapshot, validate_document_path } from "../src/api/livemap/index.ts";
import { lookup_document_quad_internal } from "../src/api/livemap/livemap.document.quad.ts";
import type { DocumentQuadSubject } from "../src/api/livemap/livemap.document.quad.ts";
import type { LiveTree } from "../src/api/livetree/livetree.ts";
import { internal_livemap_aggregate_authority } from "../src/api/livemap/livemap.internal.ts";
import { set_interaction_activation_initialization_hook_for_tests } from "../src/api/interactions/interactions.ts";
import { get_node_for_el } from "../src/api/livetree/utils/node-map-helpers.ts";
import { FakeElement, FakeText, install_fake_document } from "./helpers/fake-document.mts";
import { parse_hson_exact_runtime } from "../src/internal/exact-runtime-hson-codec.ts";
import { admit_exact_runtime_livemap_libraries } from "../src/internal/exact-runtime-node-admission.ts";
import { test } from "node:test";
import { isMainThread } from "node:worker_threads";

async function checkAcceptance() {
  install_fake_document();

  const EmptyPageSchema: HsonSchema = Hson.schema.fromHson(`<schema "hson:schema" type "document" tag "html" content <sequence [<tag "head" content "empty">, <tag "body" content <sequence [<tag "main" content "empty">]>>]>>` as Parameters<typeof Hson.schema.fromHson>[0]);
  const ButtonPageSchema: HsonSchema = Hson.schema.fromHson(`<schema "hson:schema" type "document" tag "html" content <sequence [<tag "head" content "empty">, <tag "body" content <sequence [<tag "main" content <sequence [<tag "button" content "empty">]>>]>>]>>` as Parameters<typeof Hson.schema.fromHson>[0]);
  const ParagraphPageSchema: HsonSchema = Hson.schema.fromHson(`<schema "hson:schema" type "document" tag "html" content <sequence [<tag "head" content "empty">, <tag "body" content <sequence [<tag "main" content <sequence [<tag "p" content "string">]>>]>>]>>` as Parameters<typeof Hson.schema.fromHson>[0]);
  const path = (...parts: number[]) => Object.freeze({ kind: "path" as const, path: Object.freeze([0, 0, 1, 0, 0, ...parts]) });

  function documentMap(source: string) {
    return admit_exact_runtime_livemap_libraries({
      page: { document: parse_hson_exact_runtime(`<html <head/> <body ${source}/>/>`, { allowTopLevelDocumentText: true }), schema: ParagraphPageSchema },
    });
  }

  function fullPage(main: FakeElement): FakeElement {
    if (main.parentNode?.parentNode instanceof FakeElement && main.parentNode.parentNode.localName === "html") return main.parentNode.parentNode;
    const html = new FakeElement("html"), head = new FakeElement("head"), body = new FakeElement("body");
    body.appendChild(main); html.appendChild(head); html.appendChild(body);
    return html;
  }

  function mainFixture(): Readonly<{ root: FakeElement; child: FakeElement; text: FakeText }> {
    const root = new FakeElement("main");
    const child = new FakeElement("p");
    const text = new FakeText("hello");
    child.appendChild(text);
    root.appendChild(child);
    return { root: fullPage(root), child, text };
  }

  const source = '<main <p "hello"/>/>';

  {
    const map = documentMap(source);
    const fixture = mainFixture();
    const before = structuredClone(map.doc.must("page").root());
    const continuation = hsonLiveTree.attach(map.doc.must("page"), { adopt: fixture.root as unknown as Element });
    assert.equal(continuation.dom.el(), fixture.root as unknown as Element);
    assert.equal(continuation.find.byTag("p")?.dom.el(), fixture.child as unknown as Element);
    assert.equal(fixture.child.childNodes[0], fixture.text);
    assert.deepEqual(map.doc.must("page").root(), before);
    assert.equal(map.rev, 0);
    assert.equal(fixture.root.getAttribute("hson:quid"), null);
    assert.equal(fixture.child.getAttribute("hson:quid"), null);
    map.doc.must("page").document.attrs.set(path(0, 0), "title", "continued");
    assert.equal(fixture.child.getAttribute("title"), "continued");
    continuation.disposeAttachment();
    map.doc.must("page").document.attrs.set(path(0, 0), "title", "detached");
    assert.equal(fixture.child.getAttribute("title"), "continued");
    assert.ok(continuation.isDisposed);
    fixture.child.setAttribute("title", "detached");
    const continuationRoot = fixture.root as unknown as Element;
    const rebound = hsonLiveTree.attach(map.doc.must("page"), { adopt: continuationRoot });
    assert.notEqual(rebound, continuation);
    assert.equal(rebound.dom.el(), continuationRoot);
    rebound.disposeAttachment();
  }

  function cssFixture() {
    const root = new FakeElement("html"), head = new FakeElement("head"), body = new FakeElement("body"), child = new FakeElement("button");
    root.appendChild(head); root.appendChild(body); body.appendChild(child);
    return { root, child };
  }

  // An unresolved document-global capability must retain its authority on disposal.
  {
    const map = hsonLiveMap.create({ page: { document: '<html <head/> <body <button/>/>/>' } });
    const fixture = cssFixture();
    const continuation = hsonLiveTree.attach(map.doc.must("page"), { adopt: fixture.root as unknown as Element });
    await Promise.resolve(); // Complete adoption activation before headless snapshots.
    const tree = continuation.find.must.byTag("button"), css = tree.css;
    const resolved = continuation.css.global;
    resolved.sel("button").set.color("green");
    const rule = resolved.sel("button");
    const runtime = runtime_for_tree(tree), issued = [...runtime.issuedQuids];
    const documentCss = map.doc.must("page").css.snapshot(), rev = map.rev;
    let commits = 0;
    const stop = map.commits.observe(() => { commits++; });
    continuation.disposeAttachment();
    assert.throws(() => css.global, /disposed|unavailable/);
    assert.throws(() => resolved.clearAll(), /disposed|unavailable/);
    assert.throws(() => rule.set.color("red"), /disposed|unavailable/);
    assert.equal(map.doc.must("page").css.snapshot(), documentCss);
    assert.equal(map.rev, rev);
    assert.equal(commits, 0);
    assert.deepEqual([...runtime.issuedQuids], issued);
    assert.equal(tree.isDisposed, true);
    assert.equal(fixture.root.childNodes[1]?.childNodes[0], fixture.child);
    stop();
  }

  {
    const map = documentMap(source), fixture = mainFixture(), page = map.doc.must("page");
    const root = fixture.root as unknown as Element;
    const first = hsonLiveTree.attach(page, { adopt: root });
    const css = first.css;
    assert.throws(() => hsonLiveTree.attach(page, { adopt: root }), /active|owned|overlap/i);
    first.disposeAttachment();
    const second = hsonLiveTree.attach(page, { adopt: root });
    assert.equal(first.isDisposed, true);
    assert.equal(second.dom.el(), root);
    assert.deepEqual(second.css.global.list(), []);
    assert.throws(() => css.global.clearAll(), /disposed|unavailable/);
    second.disposeAttachment();
  }

  {
    const map = documentMap(source);
    const fixture = mainFixture();
    const page = map.doc.must("page");
    const options = { adopt: fixture.root as unknown as Element, interactions: {} };
    const failure = new Error("interaction activation initialization failed");
    set_interaction_activation_initialization_hook_for_tests(() => { throw failure; });
    try {
      assert.throws(
        () => hsonLiveTree.attach(page, options),
        (cause) => cause === failure,
      );
    } finally {
      set_interaction_activation_initialization_hook_for_tests(undefined);
    }
    assert.equal(get_node_for_el(fixture.root as unknown as Element), undefined);
    const retry = hsonLiveTree.attach(page, options);
    retry.disposeAttachment();
  }

  {
    const many = hsonLiveMap.create({
      page: { document: `<main/>`, schema: EmptyPageSchema },
      modal: { document: `<main/>`, schema: EmptyPageSchema },
    });
    const modalRoot = fullPage(new FakeElement("main")) as unknown as Element;
    const selected = hsonLiveTree.attach(many.doc.must("modal"), { adopt: modalRoot });
    many.doc.must("page").at([1, 0]).asElement()!.attrs.set("title", "independent");
    assert.equal(selected.find.must.byTag("main").attrs.get("title"), undefined);
    many.doc.must("modal").at([1, 0]).asElement()!.attrs.set("title", "selected");
    assert.equal(selected.find.must.byTag("main").attrs.get("title"), "selected");
    selected.disposeAttachment();
  }

  {
    const quid = "000003100";
    const map = admit_exact_runtime_livemap_libraries({ page: { document: parse_hson_exact_runtime(`<html <head/> <body <main <button @${quid}/>/>/>/>`, { allowTopLevelDocumentText: true }), schema: ButtonPageSchema } });
    enable_interactions(map);
    const descriptor: InteractionDescriptor = Object.freeze({
      id: "local-click",
      subject: Object.freeze({ library: "page", path: [0,0,1,0,0,0,0] }),
      kind: "browser",
      key: "click",
      args: Hson.data.from({ exact: true }),
      listener: Object.freeze({
        event: "click", target: "element", capture: false, once: false, passive: false,
        missingTarget: "throw", preventDefault: false, stopPropagation: false, stopImmediatePropagation: false,
      }),
    });
    add_interaction(map, descriptor);
    const root = new FakeElement("main");
    const button = new FakeElement("button");
    root.appendChild(button);
    let calls = 0;
    map.actions.define("click", () => { calls += 1; });
    const continuation = hsonLiveTree.attach(map.doc.must("page"), {
      adopt: fullPage(root) as unknown as Element,
      interactions: {},
    });
    button.dispatchEvent(new Event("click"));
    assert.equal(calls, 1);
    continuation.disposeAttachment();
    button.dispatchEvent(new Event("click"));
    assert.equal(calls, 1);
  }

  // Authored addresses issue identities into the Library overlay, not its portable root.
  // The same cases run in an actual Worker through document-continuation.worker.mts.
  for (const restored of [false, true]) {
    const server = make_livemap_from_authored_libraries_internal({ page: { document: restored
      ? '<main @:root <button @:confirm/> <aside @:other/> <span/>/>'
      : '<main <button @:confirm/> <aside/> <span/>/>' } });
    const map = restored ? install_libraries_snapshot(server.capture()).map : server;
    const page = map.doc.must("page");
    if (page.mode !== "document") throw new Error("Expected document Library.");
    const before = map.capture(), aggregate = internal_livemap_aggregate_authority(map);
    const ledger = aggregate.identityEpoch().issued();
    const names = restored ? ["root", "confirm", "other"] : ["confirm"];
    const root = new FakeElement("main"), button = new FakeElement("button"), aside = new FakeElement("aside"), span = new FakeElement("span");
    root.appendChild(button); root.appendChild(aside); root.appendChild(span);
    const html = page.render();
    assert.doesNotMatch(html, /hson:quid/);
    const continuation = hsonLiveTree.attach(page, { adopt: fullPage(root) as unknown as Element });
    const runtime = runtime_for_tree(continuation);
    const issued = aggregate.identityEpoch().issued();
    assert.equal(continuation.dom.el(), fullPage(root) as unknown as Element);
    for (const name of names) {
      const address: DocumentQuadSubject = lookup_document_quad_internal(page, name)!;
      const tree: LiveTree = continuation.find.byQuid(address.quid)!;
      const element = name === "root" ? root : name === "confirm" ? button : aside;
      assert.equal(tree.dom.el(), element as unknown as Element);
      assert.equal(tree.quid, address.quid);
      assert.equal(element.getAttribute("hson:quid"), address.quid);
      assert.equal(runtime.quidToNode.get(address.quid), subject_for_tree(tree));
      assert.equal(runtime.nodeToQuid.get(subject_for_tree(tree)), address.quid);
      assert.ok(ledger.has(address.quid) && issued.has(address.quid));
      if (restored) assert.notEqual(address.quid, lookup_document_quad_internal(server.doc.must("page"), name)!.quid);
    }
    assert.equal(continuation.find.must.byTag("span").node.$_meta?.quid, undefined);
    assert.equal(aggregate.identityEpoch().issued().size, ledger.size);
    assert.deepEqual(map.capture(), before);
    const quid = lookup_document_quad_internal(page, "confirm")!.quid;
    page.at([1,0]).asElement()!.move(0, 1);
    assert.equal(continuation.realization!.status, "active", continuation.realization!.failure?.message);
    assert.equal(root.childNodes[1], button);
    assert.deepEqual(lookup_document_quad_internal(page, "confirm")!.path, [0,0,1,0,0,0,1]);
    page.document.attrs.set(path(0, 1), "title", "continued");
    assert.equal(lookup_document_quad_internal(page, "confirm")!.quid, quid);
    assert.equal(continuation.find.byQuid(quid)!.dom.el(), button as unknown as Element);
    continuation.disposeAttachment();
    const rebound = hsonLiveTree.attach(page, { adopt: fullPage(root) as unknown as Element });
    assert.notEqual(rebound, continuation);
    assert.equal(continuation.isDisposed, true);
    assert.equal(rebound.find.byQuid(quid)!.dom.el(), button as unknown as Element);
    rebound.disposeAttachment();
  }

  // Failed adoption must leave the existing Library claims intact and allow a retry.
  for (const failure of ["foreign-quid", "matching-quid", "malformed-quid", "wrong-attribute", "identity-write", "reentrant-commit"] as const) {
    const map = make_livemap_from_authored_libraries_internal({ page: { document: '<main <button @:confirm/>/>' } });
    const page = map.doc.must("page"), root = new FakeElement("main"), button = new FakeElement("button");
    if (page.mode !== "document") throw new Error("Expected document Library.");
    root.appendChild(button);
    const aggregate = internal_livemap_aggregate_authority(map), before = map.capture(), ledger = aggregate.identityEpoch().issued();
    const runtime = continuation_runtime_for_document(root.ownerDocument as unknown as Document);
    const issued = [...runtime.issuedQuids], claims = [...runtime.quidToNode];
    const canonicalQuid = lookup_document_quad_internal(page, "confirm")!.quid;
    if (failure === "foreign-quid") button.setAttribute("hson:quid", "000000001");
    if (failure === "matching-quid") button.setAttribute("hson:quid", lookup_document_quad_internal(page, "confirm")!.quid);
    if (failure === "malformed-quid") button.setAttribute("hson:quid", "malformed");
    if (failure === "wrong-attribute") button.setAttribute("title", "unexpected");
    const html = fullPage(root);
    const write = button.setAttribute;
    if (failure === "identity-write" || failure === "reentrant-commit") {
      button.setAttribute = function(name, value) {
        write.call(this, name, value);
        if (name !== "hson:quid") return;
        if (failure === "identity-write") throw new Error("native identity write threw after applying");
        page.at([1, 0, 0]).asElement()!.attrs.set("data-race", "accepted");
      };
    }
    try {
      assert.throws(() => hsonLiveTree.attach(page, { adopt: html as unknown as Element }));
    } finally { button.setAttribute = write; }
    assert.equal(get_node_for_el(html as unknown as Element), undefined);
    assert.equal(get_node_for_el(root as unknown as Element), undefined);
    assert.equal(get_node_for_el(button as unknown as Element), undefined);
    assert.equal(aggregate.identityEpoch().issued().size, ledger.size);
    assert.deepEqual([...runtime.issuedQuids], issued);
    assert.deepEqual([...runtime.quidToNode], claims);
    assert.ok(ledger.has(canonicalQuid) && aggregate.identityEpoch().issued().has(canonicalQuid));
    if (failure === "identity-write" || failure === "reentrant-commit") {
      assert.equal(button.getAttribute("hson:quid"), null);
    }
    if (failure === "reentrant-commit") {
      assert.equal(map.rev, before.revision + 1);
      assert.equal(button.getAttribute("data-race"), null);
      button.setAttribute("data-race", "accepted");
    } else assert.deepEqual(map.capture(), before);
    button.removeAttribute("hson:quid"); button.removeAttribute("title");
    const retry = hsonLiveTree.attach(page, { adopt: fullPage(root) as unknown as Element });
    assert.equal(retry.find.byQuid(lookup_document_quad_internal(page, "confirm")!.quid)!.dom.el(), button as unknown as Element);
    retry.disposeAttachment();
  }

  process.stdout.write("Direct Document attachment acceptance passed.\n");
}

if (isMainThread) await test("Direct Document attachment preserves selection, identity and DOM behavior", checkAcceptance);
else await checkAcceptance();
