import { capture_current_test_snapshot } from "./helpers/authority-current.mts";
import { HsonSchema as SchemaHandle } from "../src/api/schema/hson-schema.js";
import type { HsonDataValue } from "../src/index.js";
import { create_locus_fixture } from "./helpers/locus-definition-fixture.mts";
import { CssRuntimeManager } from "../src/api/livetree/managers/css-manager.ts";
import { authority_definitions_from_map_fixture } from "./helpers/locus-definition-fixture.mts";
import { test_echo_transport } from "./helpers/echo-websocket-transport.mts";
import { bind_locus_websocket } from "../src/api/locus/locus.websocket.ts";
import { bind_locus_http } from "../src/api/locus/locus.http.js";
// @hson-live-external-test
import { test_application_catalog } from "./helpers/hosted-catalog.mts";
import assert from "node:assert/strict";
import { getEventListeners } from "node:events";
import { DocumentContinuationError, Hson, activate_interactions, add_interaction, continue_document, continue_hosted_document, enable_interactions, hsonLiveMap, type HsonSchema, type InteractionDescriptor, type InteractionFailure, type InteractionLocalBehaviors, type LocalBehaviorContext, type LocusWebSocketLike } from "../src/index.ts";
import type { LocusRequestedProjection } from "../src/types/locus.projection.types.ts";
import { get_node_for_el } from "../src/api/livetree/utils/node-map-helpers.ts";
import { runtime_for_tree, runtime_owns_document, subject_for_tree } from "../src/api/livetree/runtime/livetree-runtime.ts";
import { document_binding_for_node } from "../src/api/livetree/lifecycle/document-binding-state.js";
import { prepare_hosted_document_internal as prepare_browser_hosted_document, set_hosted_startup_fault_hook_for_tests } from "../src/api/continuation/continue-hosted-document.ts";
import { prepare_explicit_hosted_document as prepare_hosted_document_internal } from "../src/api/continuation/continue-hosted-document.explicit.ts";
import { set_document_adoption_fault_hook_for_tests } from "../src/api/continuation/continuation.adopt.ts";
import { internal_livemap_aggregate_authority } from "../src/api/livemap/livemap.internal.ts";
import { make_portable_aggregate_commit } from "../src/api/livemap/livemap.hosted.ts";
import { make_locus_hosted_projection_policy, normalize_locus_effective_projection } from "../src/api/locus/locus.projection.ts";
import { FakeElement, install_fake_document } from "./helpers/fake-document.mts";
import { parse_hson_exact_runtime } from "../src/internal/exact-runtime-hson-codec.ts";
import { admit_exact_runtime_livemap_libraries } from "../src/internal/exact-runtime-node-admission.ts";
import { reconcile_client_projection_snapshot_internal } from "../src/api/livemap/livemap.libraries.ts";
import { make_livemap_from_authored_libraries_internal } from "../src/api/livemap/livemap.authored-libraries.ts";
import { lookup_document_quad_internal } from "../src/api/livemap/livemap.document.quad.ts";
import type { DocumentQuadSubject } from "../src/api/livemap/livemap.document.quad.ts";
import { create_locus_hosted_aggregate_authority_internal } from "../src/api/locus/locus.aggregate.authority.ts";
import { capture_selected_authority_projection_snapshot } from "../src/api/locus/locus.authority-projection-snapshot.ts";
import { cut_hosted_projection } from "../src/internal/document-cut.ts";
import { locus_local_initializer_digest } from "../src/api/locus/locus.local-initializer.ts";
import { echo_map_internal } from "../src/internal/governor-maps.ts";
import { validate_document_path, resolve_document_path } from "../src/api/livemap/livemap.document.path.ts";
import { create_linked_livetree_in_runtime } from "../src/api/livetree/creation/create-livetree.ts";
import { continuation_runtime_for_document } from "../src/api/livetree/runtime/livetree-runtime.ts";
import type { LiveTree } from "../src/api/livetree/livetree.ts";
import { client_projection_map } from "./helpers/client-projection.mts";
import type { LiveMapDocumentLibrary } from "../src/types/livemap.types.ts";
import { livemap_document_observation_evidence, register_livemap_document_observation_evidence, type LiveMapDocumentObservationEvidence } from "../src/api/livemap/livemap.document.capture.ts";
import { adopt_exact_existing_document } from "../src/api/continuation/continuation.adopt.ts";
import { capture_continuation_document_root } from "../src/api/continuation/continuation.common.ts";
import { reflect_existing_document_in_runtime } from "../src/api/mirror/mirror.document.ts";
import { authority_projection_as_client_composition_internal } from "../src/api/locus/locus.authority-projection-snapshot.ts";
import { test } from "node:test";
import { isMainThread } from "node:worker_threads";
import { setTimeout as delay } from "node:timers/promises";
import { node } from "./fixtures/locus-scoped-ssr-cases.mts";

async function checkAcceptance() {
  install_fake_document();

  function native_button_page() {
    const root = new FakeElement("html"), head = new FakeElement("head"), body = new FakeElement("body"), button = new FakeElement("button");
    root.appendChild(head); root.appendChild(body); body.appendChild(button);
    return { root, head, body, button };
  }

  // Navigation during native publication must not resurrect registrations or
  // dispose a separately owned exact root that shares the native Document.
  {
    const source = '<html <head/> <body <button/>/>/>';
    const locus = hsonLiveMap.locus.create({ page: { document: source, access: "shared" } },
      { authorizeProjection: ({ requested }) => ({ libraries: requested.libraries }) });
    const binding = bind_locus_http(locus, { endpoint: "/edge" });
    const transport = hsonLiveMap.echo.transport.http({ endpoint: "http://probe.invalid/edge",
      fetch: (input, init) => binding.handle(new Request(input, init), {}) });
    const view = new EventTarget();
    const { root, body, button } = native_button_page();
    try {
      const session = await locus.session.create({ libraries: ["page"] });
      const mounted = await prepare_browser_hosted_document({
        now: session.now({ html: "page" }), credential: session.credential!, transport, root: root as unknown as Element,
      }, { view: view as unknown as Window, suspend() {} }).start();
      const otherRoot = native_button_page().root as unknown as Element;
      const independent = continue_document({ map: hsonLiveMap.create({ branch: { document: source } }), root: otherRoot });
      try {
        const runtime = runtime_for_tree(independent.tree);
        assert.equal(runtime_for_tree(mounted.tree), runtime);
        const linkedRoot = get_node_for_el(root as unknown as Element)!;
        const linkedButton = get_node_for_el(button as unknown as Element)!;
        const insertBefore = body.insertBefore;
        let navigated = false;
        body.insertBefore = function (node, reference) {
          const inserted = insertBefore.call(this, node, reference);
          body.insertBefore = insertBefore;
          navigated = true;
          view.dispatchEvent(new Event("pagehide"));
          return inserted;
        };
        await locus.stage(w => { w.doc.page.at([1]).asElement().insert(1, node("<i/>")); });
        assert.equal(navigated, true);
        for (let i = 0; i < 100 && mounted.mirror.status !== "disposed"; i++) await delay(10);
        assert.equal(mounted.mirror.status, "disposed");
        assert.equal(document_binding_for_node(linkedRoot), undefined);
        assert.equal(document_binding_for_node(linkedButton), undefined);
        assert.equal(get_node_for_el(root as unknown as Element), undefined);
        assert.equal(body.childNodes[0], button);
        assert.equal(getEventListeners(view, "pagehide").length, 0);
        assert.equal(runtime_owns_document(runtime, otherRoot.ownerDocument), true);
        assert.equal(independent.tree.dom.el(), otherRoot);
        assert.ok(independent.tree.find.byTag("button")?.quid);
      } finally { independent.dispose(); }
    } finally { transport.dispose(); binding.dispose(); locus.dispose(); install_fake_document(); }
  }

  // Scoped SSR still requires an exact native realization before attachment.
  {
    const locus = hsonLiveMap.locus.create({ "parts": { parts: { item: { document: '<b hson:part @:root/>' } }, access: "private" }, "page": { document: '<main <hson-part lib="parts" at="item"/>/>', access: "shared" } }, { authorizeProjection: ({ requested }) => ({ libraries: requested.libraries }) });
    const transport = hsonLiveMap.echo.transport.http({ endpoint: "http://guard.invalid/locus", fetch: async () => {
      throw Error("Mismatched scoped continuation must reject before connecting");
    } });
    try {
      const session = await locus.session.create({ libraries: ["page"] });
      const root = new FakeElement("main"), before = root.replaceWrites;
      await assert.rejects(continue_hosted_document({ now: session.now({ html: "page" }), credential: session.credential!,
        transport, document: "page", root: root as unknown as Element }),
        (cause) => cause instanceof DocumentContinuationError && cause.phase === "adopt");
      assert.equal(root.replaceWrites, before); assert.equal(root.childNodes.length, 0);
      assert.equal(root.listeners.size, 0);
      assert.match(session.now({ html: "page" }).html, /<main><b><\/b><\/main>/);
    } finally { transport.dispose(); locus.dispose(); }
  }

  // Receiving QUAD identities are issued by the projected LiveMap before grafting.
  for (const addressedRoot of [false, true]) {
    const map = make_livemap_from_authored_libraries_internal({ page: { document: `<html ${addressedRoot ? '@:root ' : ''}<head/> <body <button @:confirm/>/>/>` } });
    const locus = create_locus_hosted_aggregate_authority_internal({ map,
      libraries: [{ name: "page", ownership: "shared" }], defaultProjection: { libraries: ["page"] },
      authorizeProjection: ({ requested }) => ({ libraries: requested.libraries, writableDocuments: ["page"] }) });
    const { sessionId } = await locus.create_session({ libraries: ["page"] });
    const effective = locus.sessions.projection(sessionId)!;
    const now = Object.freeze({ ...cut_hosted_projection(capture_selected_authority_projection_snapshot(map, effective), "page").capture,
      format: "hson-locus-session-now", sessionBinding: locus.sessions.binding(sessionId)!,
      local: [], initializerDigest: locus_local_initializer_digest([]) });
    assert.doesNotMatch(now.html, /hson:quid/);
    await locus.stage(draft => { const page = draft.doc.must("page"); if (page.mode !== "document") throw Error("Document");
      page.attrs.set({ kind: "path", path: validate_document_path([0]) }, "title", "recovered"); });
    const pair = socketPair(), detach = bind_locus_websocket(locus, pair.server), transport = test_echo_transport(pair.client);
    const { root, body, button } = native_button_page();
    let obsolete: LiveTree | undefined, obsoleteQuid: string | undefined;
    set_document_adoption_fault_hook_for_tests(point => {
      if (point === "after-tree") {
        const node = get_node_for_el(root as unknown as Element)!;
        obsoleteQuid = node.$_meta?.quid;
        obsolete = create_linked_livetree_in_runtime(node, continuation_runtime_for_document(root.ownerDocument as unknown as Document));
      }
    });
    try {
      const continuation = await continue_hosted_document({ now, credential: locus.sessions.credential(sessionId)!,
        transport, document: "page", root: root as unknown as Element });
      const page = echo_map_internal(continuation.echo).doc.must("page"), runtime = runtime_for_tree(continuation.tree);
      set_document_adoption_fault_hook_for_tests(undefined);
      assert.equal(root.getAttribute("title"), "recovered");
      assert.equal(continuation.tree.dom.el(), root as unknown as Element);
      if (addressedRoot) {
        assert.ok(obsolete?.isDisposed);
        assert.throws(() => obsolete!.quid, /disposed/i);
        assert.equal(runtime.quidToNode.has(obsoleteQuid!), false);
        assert.equal(page.mode === "document" ? page.document.byQuid(obsoleteQuid!) : undefined, undefined);
      }
      for (const name of addressedRoot ? ["root", "confirm"] : ["confirm"]) {
        const address = lookup_document_quad_internal(page, name)!;
        assert.notEqual(address.quid, lookup_document_quad_internal(map.doc.must("page"), name)!.quid);
        if (name === "root") assert.equal(continuation.tree.find.byQuid(address.quid)!.dom.el(), root as unknown as Element);
        assert.ok(runtime.quidToNode.has(address.quid));
      }
      await locus.stage(draft => {
        const page = draft.doc.must("page"); if (page.mode !== "document") throw new Error("Expected document.");
        page.attrs.set({ kind: "path", path: validate_document_path([0, 0, 1, 0, 0]) }, "title", "hosted");
      });
      assert.equal(continuation.mirror.status, "active");
      const liveButton = body.childNodes[0];
      assert.ok(liveButton instanceof FakeElement);
      assert.equal(liveButton.getAttribute("title"), "hosted");
      continuation.dispose(); continuation.echo.dispose();
    } finally { set_document_adoption_fault_hook_for_tests(undefined); transport.dispose(); detach(); locus.dispose(); }
  }

  const ButtonSchema: HsonSchema = SchemaHandle.fromHson(`<schema "hson:schema" type "document" tag "html" content <sequence [<tag "head" content "empty">, <tag "body" content <sequence [<tag "button" content "empty">]>>]>>`);

  // Isolate repeated owner-proven recovery and transaction failure from transport.
  for (const scenario of ["none", "native", "incompatible", "late-events", "fixed-events"] as const) {
    const lateEvents = scenario === "late-events";
    const fixedEvents = scenario === "fixed-events";
    const withEvents = lateEvents || fixedEvents;
    const source = make_livemap_from_authored_libraries_internal({ page: { document: '<html @:root <head/> <body <button @:child/>/>/>' } });
    if (withEvents) enable_interactions(source);
    const requested: LocusRequestedProjection = { libraries: ["page"], systemFeatures: withEvents ? ["interactions"] : [] };
    const locus = create_locus_hosted_aggregate_authority_internal({ map: source,
      libraries: [{ name: "page", ownership: "shared" }], defaultProjection: requested,
      authorizeProjection: ({ requested }) => ({ libraries: requested.libraries, systemFeatures: requested.systemFeatures }) });
    const { sessionId } = await locus.create_session(requested), projection = locus.sessions.projection(sessionId)!;
    const capture = () => capture_selected_authority_projection_snapshot(source, projection);
    const client = client_projection_map({ authority: capture(), local: {} }), page = client.doc.must("page");
    if (page.mode !== "document") throw Error("Document");
    const { root, head, body, button: child } = native_button_page();
    const nativeWindow = new EventTarget();
    const nativeDocument = Object.assign(new EventTarget(), root.ownerDocument, { defaultView: nativeWindow });
    if (withEvents) {
      for (const element of [root, head, body, child]) Object.defineProperty(element, "ownerDocument", { value: nativeDocument });
    }
    const seen: LocalBehaviorContext[] = [], failures: InteractionFailure[] = [];
    client.actions.define("after-rebase", ctx => { seen.push(ctx); });
    let grafted = continue_document({ map: client, document: page, root: root as unknown as Element,
      interactions: lateEvents ? { onFailure: error => failures.push(error) } : undefined });
    const owner = internal_livemap_aggregate_authority(client), manager = {};
    owner.claimManagement(manager);
    const admitEvent = async (target: "document" | "window", event = "click", once = false) => {
      const hosted = await locus.stage(draft => add_interaction(draft, {
        id: `after-rebase-${target}-${event}`, subject: { library: "page", kind: "document" }, kind: "browser", key: "after-rebase",
        listener: { event, target, capture: false, once, passive: false,
          missingTarget: "throw", preventDefault: false, stopPropagation: false, stopImmediatePropagation: false },
      }));
      assert.ok(hosted);
      const commit = make_portable_aggregate_commit(hosted);
      assert.ok(commit);
      owner.replayClientHostedManaged(manager, commit, owner.clientProjection()?.revision);
    };
    let stopFixed: (() => void) | undefined;
    let documentCallback: ReturnType<typeof getEventListeners>[number] | undefined;
    try {
      if (fixedEvents) {
        await admitEvent("document");
        stopFixed = activate_interactions({ map: client, tree: grafted.tree });
        assert.equal(getEventListeners(nativeDocument, "click").length, 1);
        nativeDocument.dispatchEvent(new Event("click"));
        assert.equal(seen.length, 1);
      }
      for (let round = 0; round < (scenario === "none" || lateEvents ? 2 : 1); round++) {
        const oldTree = grafted.tree;
        const oldQuid: string = lookup_document_quad_internal(page, "root")!.quid;
        if (scenario === "incompatible") {
          const before = capture(), revision = locus.rev;
          await assert.rejects(locus.stage(draft => draft.doc.must("page").content.replace({ kind: "path", path: validate_document_path([]) }, 0, { $_tag: "aside", $_content: [] })), /complete html/);
          assert.deepEqual(capture(), before); assert.equal(locus.rev, revision);
          assert.equal(grafted.mirror.status, "active"); assert.equal(grafted.tree, oldTree);
          assert.equal(body.childNodes[0], child);
          continue;
        }
        await locus.stage(draft => {
          const document = draft.doc.must("page"); if (document.mode !== "document") throw Error("Document");
          document.attrs.set({ kind: "path", path: validate_document_path([0]) }, "title", `round-${round}`);
        });
        const nativeSet = root.setAttribute;
        if (scenario === "native") root.setAttribute = function(name, value) {
          if (name === "hson:quid") throw Error("native root rebase failure");
          nativeSet.call(this, name, value);
        };
        try { reconcile_client_projection_snapshot_internal(client, manager, authority_projection_as_client_composition_internal(capture())); }
        finally { root.setAttribute = nativeSet; }
        if (scenario === "none" || withEvents) {
          assert.equal(grafted.mirror.status, "active");
          assert.equal(grafted.tree.dom.el(), root as unknown as Element);
          assert.ok(oldTree.isDisposed); assert.throws(() => oldTree.quid, /disposed/i);
          const address: DocumentQuadSubject = lookup_document_quad_internal(page, "root")!;
          assert.notEqual(address.quid, oldQuid);
          assert.equal(root.getAttribute("hson:quid"), address.quid);
          assert.equal(root.getAttribute("title"), `round-${round}`);
          assert.equal(page.document.byQuid(oldQuid), undefined);
          assert.equal(runtime_for_tree(grafted.tree).quidToNode.has(oldQuid), false);
          const current = grafted.tree;
          if (fixedEvents) {
            nativeDocument.dispatchEvent(new Event("click"));
            await admitEvent("window");
            nativeWindow.dispatchEvent(new Event("click"));
            assert.equal(seen.length, 1, "fixed activation cannot dispatch after its captured tree retires");
            assert.equal(getEventListeners(nativeDocument, "click").length, 0);
            assert.equal(getEventListeners(nativeWindow, "click").length, 0);
            stopFixed?.(); stopFixed?.();
            assert.equal(getEventListeners(nativeDocument, "click").length + getEventListeners(nativeWindow, "click").length, 0);
            continue;
          }
          if (lateEvents && round === 0) {
            for (const [target, nativeTarget] of [["document", nativeDocument], ["window", nativeWindow]] as const) {
              await admitEvent(target);
              assert.equal(grafted.mirror.status, "active");
              assert.equal(grafted.tree, current);
              const event = new Event("click");
              nativeTarget.dispatchEvent(event);
              assert.equal(seen.length, target === "document" ? 1 : 2, `${target} dispatch after root rebase`);
              assert.deepEqual(seen.at(-1), { map: client, subjectKind: "document", subject: page, event });
              assert.equal(getEventListeners(nativeTarget, "click").length, 1);
            }
            documentCallback = getEventListeners(nativeDocument, "click")[0];
            assert.ok(documentCallback);
            await admitEvent("window", "keydown", true);
            assert.equal(getEventListeners(nativeWindow, "keydown").length, 1);
            nativeWindow.dispatchEvent(new Event("keydown"));
            assert.equal(seen.length, 3);
            assert.equal(getEventListeners(nativeWindow, "keydown").length, 0);
            continue;
          }
          if (lateEvents) {
            assert.equal(getEventListeners(nativeDocument, "click")[0], documentCallback);
            const event = new Event("click");
            nativeDocument.dispatchEvent(event);
            nativeWindow.dispatchEvent(new Event("keydown"));
            assert.equal(seen.length, 4);
            assert.deepEqual(seen.at(-1), { map: client, subjectKind: "document", subject: page, event });
            assert.deepEqual(failures, []);
            grafted.dispose(); grafted.dispose();
            assert.equal(getEventListeners(nativeDocument, "click").length, 0);
            assert.equal(getEventListeners(nativeWindow, "click").length, 0);
            assert.equal(getEventListeners(nativeWindow, "keydown").length, 0);
            nativeDocument.dispatchEvent(new Event("click"));
            nativeWindow.dispatchEvent(new Event("click"));
            assert.equal(seen.length, 4);
            continue;
          }
          grafted.dispose();
          const candidate = capture_continuation_document_root(page);
          const candidateRoot = resolve_document_path(candidate, "document", validate_document_path([0]));
          if (typeof candidateRoot !== "object" || candidateRoot === null) throw Error("Root");
          candidateRoot.$_tag = "aside";
          assert.throws(() => adopt_exact_existing_document(candidate, root as unknown as Element));
          const reused = adopt_exact_existing_document(capture_continuation_document_root(page), root as unknown as Element);
          assert.throws(() => reused.commit(() => oldTree), /disposed/i);
          reused.abort();
          grafted = continue_document({ map: client, document: page, root: root as unknown as Element });
          assert.equal(grafted.tree, current);
          assert.equal(grafted.tree.dom.el(), root as unknown as Element);
        } else {
          assert.equal(grafted.mirror.status, "failed");
          assert.equal(root.getAttribute("title"), null); assert.equal(root.getAttribute("hson:quid"), null);
          assert.equal(body.childNodes[0], child);
          assert.equal(get_node_for_el(root as unknown as Element), subject_for_tree(oldTree));
          assert.equal(page.document.byQuid(oldQuid), undefined);
          // The accepted authority state is not undone by failed DOM realization.
          assert.equal(page.document.attrs.get({ kind: "path", path: [0] }, "title"), scenario === "native" ? "round-0" : undefined);
          assert.throws(() => oldTree.attrs.set("wrong-owner", "reject"));
        }
      }
    } finally { stopFixed?.(); owner.releaseManagement(manager); grafted.dispose(); locus.dispose(); }
  }
  // Inject invalid private evidence at the existing document-observation boundary.
  // The authoritative snapshot remains accepted; Mirror must reject before native work.
  for (const invalid of ["old", "new", "library", "replay"] as const) {
    const source = make_livemap_from_authored_libraries_internal({ page: { document: '<html @:root <head/> <body <button/>/>/>' } });
    const locus = create_locus_hosted_aggregate_authority_internal({ map: source,
      libraries: [{ name: "page", ownership: "shared" }], defaultProjection: { libraries: ["page"] },
      authorizeProjection: ({ requested }) => ({ libraries: requested.libraries }) });
    const { sessionId: session } = await locus.create_session({ libraries: ["page"] }), projection = locus.sessions.projection(session)!;
    const capture = () => capture_selected_authority_projection_snapshot(source, projection);
    const client = client_projection_map({ authority: capture(), local: {} }), page = client.doc.must("page");
    if (page.mode !== "document") throw Error("Document");
    let saved: LiveMapDocumentObservationEvidence["rootRebase"];
    let round = 0;
    const watchedPage: LiveMapDocumentLibrary = {
      ...page, get rev() { return page.rev; },
      commits: { observe: listener => page.commits.observe(observation => {
        const evidence = livemap_document_observation_evidence(observation);
        if (observation.kind === "snapshot" && evidence?.rootRebase !== undefined) {
          const current = { ...evidence.rootRebase, library: watchedPage };
          let rootRebase = current;
          if (invalid === "old") rootRebase = { ...current, from: current.to };
          if (invalid === "new") rootRebase = { ...current, to: current.from };
          if (invalid === "library") rootRebase = { ...current, library: page };
          if (invalid === "replay" && round === 1) rootRebase = saved!;
          saved = current;
          register_livemap_document_observation_evidence(observation, { ...evidence, rootRebase });
        }
        listener(observation);
      }) },
    };
    const { root, body, button } = native_button_page();
    const adoption = adopt_exact_existing_document(capture_continuation_document_root(page), root as unknown as Element);
    const mirror = reflect_existing_document_in_runtime(watchedPage, adoption.tree, runtime_for_tree(adoption.tree));
    adoption.commit(() => mirror.tree);
    const owner = internal_livemap_aggregate_authority(client), manager = {};
    owner.claimManagement(manager);
    try {
      for (; round < (invalid === "replay" ? 2 : 1); round++) {
        const prior = mirror.tree, runtime = runtime_for_tree(prior), claims = new Map(runtime.quidToNode);
        const priorAttrs = root.getAttributeNames().map(name => [name, root.getAttribute(name)]);
        await locus.stage(draft => {
          const document = draft.doc.must("page"); if (document.mode !== "document") throw Error("Document");
          document.attrs.set({ kind: "path", path: validate_document_path([0]) }, "title", `invalid-${invalid}-${round}`);
        });
        reconcile_client_projection_snapshot_internal(client, manager, authority_projection_as_client_composition_internal(capture()));
        if (invalid === "replay" && round === 0) {
          assert.equal(mirror.status, "active"); assert.ok(prior.isDisposed); continue;
        }
        assert.equal(mirror.status, "failed");
        assert.match(mirror.failure!.message, /rebase|overlay|correspondence/i);
        assert.equal(mirror.tree, prior); assert.equal(prior.isDisposed, false);
        assert.equal(get_node_for_el(root as unknown as Element), subject_for_tree(prior));
        assert.deepEqual(runtime.quidToNode, claims);
        assert.deepEqual(root.getAttributeNames().map(name => [name, root.getAttribute(name)]), priorAttrs);
        assert.equal(body.childNodes[0], button);
        assert.equal(runtime.quidToNode.has(lookup_document_quad_internal(page, "root")!.quid), false);
        assert.equal(page.document.attrs.get({ kind: "path", path: [0] }, "title"), `invalid-${invalid}-${round}`);
      }
    } finally { owner.releaseManagement(manager); mirror.dispose(); locus.dispose(); }
  }
  // Local continuation must also fail closed when its authority accepted a snapshot
  // but Mirror retained the former tree after rolling back a native root transfer.
  {
    const source = make_livemap_from_authored_libraries_internal({ page: { document: '<html @:root <head/> <body <button/>/>/>' } });
    enable_interactions(source);
    add_interaction(source, { id: "failed-root-click", subject: { library: "page", path: [0] }, kind: "browser", key: "run", args: {},
      listener: { event: "click", target: "element", capture: false, once: false, passive: false,
        missingTarget: "throw", preventDefault: false, stopPropagation: false, stopImmediatePropagation: false } });
    const locus = create_locus_hosted_aggregate_authority_internal({ map: source,
      libraries: [{ name: "page", ownership: "shared" }], defaultProjection: { libraries: ["page"], systemFeatures: ["interactions"] },
      authorizeProjection: ({ requested }) => ({ libraries: requested.libraries, systemFeatures: requested.systemFeatures }) });
    const { sessionId: session } = await locus.create_session({ libraries: ["page"], systemFeatures: ["interactions"] }), projection = locus.sessions.projection(session)!;
    const capture = () => capture_selected_authority_projection_snapshot(source, projection);
    const client = client_projection_map({ authority: capture(), local: {} }), page = client.doc.must("page");
    if (page.mode !== "document") throw Error("Document");
    const { root, body, button } = native_button_page();
    let calls = 0;
    client.actions.define("run", () => { calls++; });
    const grafted = continue_document({ map: client, document: page, root: root as unknown as Element,
      interactions: {} });
    const prior = grafted.tree, oldQuid = lookup_document_quad_internal(page, "root")!.quid;
    const runtime = runtime_for_tree(prior), claims = new Map(runtime.quidToNode);
    const owner = internal_livemap_aggregate_authority(client), manager = {};
    owner.claimManagement(manager);
    try {
      root.dispatchEvent(new Event("click")); assert.equal(calls, 1);
      await locus.stage(draft => {
        const document = draft.doc.must("page"); if (document.mode !== "document") throw Error("Document");
        document.attrs.set({ kind: "path", path: validate_document_path([0]) }, "title", "accepted");
      });
      const nativeSet = root.setAttribute;
      root.setAttribute = function(name, value) {
        if (name === "hson:quid") throw Error("active interaction root-transfer fault");
        nativeSet.call(this, name, value);
      };
      try { reconcile_client_projection_snapshot_internal(client, manager, authority_projection_as_client_composition_internal(capture())); }
      finally { root.setAttribute = nativeSet; }
      assert.equal(grafted.mirror.status, "failed");
      assert.equal(grafted.tree, prior); assert.equal(prior.isDisposed, false);
      assert.equal(page.document.attrs.get({ kind: "path", path: [0] }, "title"), "accepted");
      const newQuid = lookup_document_quad_internal(page, "root")!.quid;
      assert.notEqual(newQuid, oldQuid); assert.equal(page.document.byQuid(oldQuid), undefined);
      assert.equal(runtime.quidToNode.has(newQuid), false); assert.deepEqual(runtime.quidToNode, claims);
      assert.equal(root.getAttribute("hson:quid"), null); assert.equal(root.getAttribute("title"), null);
      assert.equal(get_node_for_el(root as unknown as Element), subject_for_tree(prior));
      assert.equal(body.childNodes[0], button);
      root.dispatchEvent(new Event("click")); assert.equal(calls, 1);
      assert.throws(() => prior.attrs.set("stale-authority", "reject"));
      grafted.dispose(); grafted.dispose();
      root.dispatchEvent(new Event("click")); assert.equal(calls, 1);
    } finally { owner.releaseManagement(manager); grafted.dispose(); locus.dispose(); }
  }
  const StateSchema: HsonSchema = Hson.schema`<hson:schema:data <object <'count' <number>>>>`;

  function socketPair(observeSend?: (raw: string) => void): Readonly<{
    client: LocusWebSocketLike;
    server: LocusWebSocketLike;
    delivered: readonly Readonly<{ type?: string; completionRev?: number }>[];
  }> {
    const clientMessages = new Set<(raw: string) => void>();
    const serverMessages = new Set<(raw: string) => void>();
    const clientClose = new Set<() => void>();
    const serverClose = new Set<() => void>();
    const delivered: Readonly<{ type?: string; completionRev?: number }>[] = [];
    return Object.freeze({
      client: Object.freeze({
        send(raw: string) { observeSend?.(raw); for (const listener of [...serverMessages]) listener(raw); },
        close() { for (const listener of [...clientClose]) listener(); },
        onMessage(listener: (raw: string) => void) {
          clientMessages.add((raw) => {
            delivered.push(JSON.parse(raw) as Readonly<{ type?: string; completionRev?: number }>);
            listener(raw);
          });
          const registered = [...clientMessages].at(-1)!;
          return () => clientMessages.delete(registered);
        },
        onClose(listener: () => void) { clientClose.add(listener); return () => clientClose.delete(listener); },
      }),
      server: Object.freeze({
        send(raw: string) { for (const listener of [...clientMessages]) listener(raw); },
        close() { for (const listener of [...serverClose]) listener(); },
        onMessage(listener: (raw: string) => void) { serverMessages.add(listener); return () => serverMessages.delete(listener); },
        onClose(listener: () => void) { serverClose.add(listener); return () => serverClose.delete(listener); },
      }),
      delivered,
    });
  }

  {
    const makeMap = () => admit_exact_runtime_livemap_libraries({
      state: { json: { count: 0 }, schema: StateSchema },
      page: { document: parse_hson_exact_runtime("<html <head/> <body <button/>/>/>", { allowTopLevelDocumentText: true }), schema: ButtonSchema },
    });
    const subject = Object.freeze({ library: "page", path: [0, 0, 1, 0, 0] });
    const descriptor: InteractionDescriptor = Object.freeze({
      id: "authoritative-click",
      subject,
      kind: "locus",
      key: "save",
      payload: Hson.data.from({ exact: true }),
      listener: Object.freeze({
        event: "click", target: "element", capture: false, once: false, passive: false,
        missingTarget: "throw", preventDefault: false, stopPropagation: false, stopImmediatePropagation: false,
      }),
    });
    const authority = makeMap();
    enable_interactions(authority);
    add_interaction(authority, descriptor);
    for (const key of ["omitted", "null", "required"]) add_interaction(authority, {
      id: key, subject, kind: "locus", key, listener: descriptor.listener, ...(key === "null" ? { payload: { selection: null } } : {}),
    });
    let handled: HsonDataValue | undefined;
    const optionalInput = Hson.schema`<hson:schema:data <object <'selection' <null>>>>`;
    const inputs = new Map<string, HsonDataValue | undefined>();
    const locus = create_locus_fixture({ ...authority_definitions_from_map_fixture(authority, [...test_application_catalog(authority),
        { name: "ui", ownership: "local", initializer: { json: { value: 0 } } }]), defaultProjection: { libraries: ["page", "ui"], systemFeatures: ["interactions"] }, authorizeProjection: () => ({ libraries: ["page", "ui"], systemFeatures: ["interactions"] }),
      authorizeFixtureAction: ({ action }) => ["save", "omitted", "null", "required"].includes(action), actions: {
        save: (_context, payload) => { handled = payload; },
        omitted: {
          args: { schema: optionalInput },
          handler(_context, args) {
            assert.equal(arguments.length, 2);
            inputs.set("omitted", args);
          },
        },
        null: { args: { required: true, schema: optionalInput }, handler: (_context, args) => { inputs.set("null", args); } },
        required: { args: { required: true, schema: optionalInput }, handler: () => { assert.fail("Required action received absent input."); } },
      } });
    const complete = capture_current_test_snapshot(internal_livemap_aggregate_authority(authority));
    const requested: LocusRequestedProjection = { libraries: ["page"], systemFeatures: ["interactions"] };
    const policy = make_locus_hosted_projection_policy(complete.registry, complete.authority,
      test_application_catalog(authority), requested, () => requested);
    const effective = normalize_locus_effective_projection(policy, requested);
    if (effective instanceof Promise) throw new Error("Expected synchronous continuation projection.");
    const projected = capture_selected_authority_projection_snapshot(authority, effective);
    const session = await locus.session.create({ libraries: ["page", "ui"], systemFeatures: ["interactions"] });
    const cut = session.now();
    assert.deepEqual(cut.local.map((entry) => entry.name), ["ui"]);
    const actionFrames: { name: string; payloadData?: string }[] = [];
    const fresh = () => {
      const pair = socketPair(raw => {
        const frame = JSON.parse(raw);
        if (frame.type === "action") actionFrames.push(frame);
      });
      const detach = bind_locus_websocket(locus, pair.server);
      return { shared: { credential: session.credential!, transport: test_echo_transport(pair.client) }, detach };
    };
    let wire = fresh();
    const { root, button } = native_button_page();
    await assert.rejects(continue_hosted_document({ ...wire.shared, now: cut, document: "state", root: root as unknown as Element }),
      /unknown|document/i);
    assert.equal(get_node_for_el(root as unknown as Element), undefined);
    wire.detach(); wire = fresh();
    await assert.rejects(
      continue_hosted_document({ ...wire.shared, now: { ...cut, libs: Object.freeze({ ...projected, revision: projected.revision + 1 }) },
        root: root as unknown as Element }),
      (cause) => cause instanceof DocumentContinuationError && cause.phase === "recover",
    );
    assert.equal(get_node_for_el(root as unknown as Element), undefined);
    wire.detach(); wire = fresh();
    await assert.rejects(
      continue_hosted_document({
        ...wire.shared,
        now: cut,
        root: root as unknown as Element,
        interactions: { registerActions: null as never },
      }),
      (cause) => cause instanceof DocumentContinuationError
        && cause.phase === "interactions"
        && cause.cause instanceof TypeError
        && /registerActions must be a function/.test(cause.cause.message),
    );
    assert.equal(get_node_for_el(root as unknown as Element), undefined);
    wire.detach(); wire = fresh();
    const failures: InteractionFailure[] = [];
    const continuation = await continue_hosted_document({
      ...wire.shared,
      now: cut,
      root: root as unknown as Element,
      interactions: { onFailure: failure => { failures.push(failure); } },
    });
    assert.equal(continuation.map, continuation.echo.doc.must("page"));
    assert.equal(continuation.echo.data.must("ui").mode, "data-object");
    button.dispatchEvent(new Event("click"));
    for (let attempt = 0; attempt < 100 && (inputs.size < 2 || failures.length === 0); attempt += 1) await Promise.resolve();
    assert.equal(handled?.equals(Hson.data.from({ exact: true })), true);
    assert.equal(inputs.has("omitted"), true);
    assert.equal(inputs.get("omitted"), undefined);
    assert.equal(inputs.get("null")?.entries()?.[0]?.[1].scalar(), null);
    assert.deepEqual(actionFrames.map(frame => [frame.name, Object.hasOwn(frame, "payloadData"), frame.payloadData]), [
      ["save", true, '{\n  "exact": true\n}'], ["omitted", false, undefined], ["null", true, '{\n  "selection": null\n}'], ["required", false, undefined],
    ]);
    assert.equal(failures.length, 1);
    assert.equal(failures[0]?.phase, "locus-invocation");
    assert.equal(failures[0]?.descriptor.id, "required");
    assert.equal(Object.hasOwn(failures[0]!.descriptor, "payload"), false);
    assert.match(String(failures[0]?.cause), /requires arguments/);
    const cause = failures[0]?.cause;
    assert.ok(cause instanceof Error);
    assert.equal(Reflect.get(cause, "code"), "LOCUS_SCHEMA_INVALID_PAYLOAD");
    continuation.dispose();
    handled = undefined;
    button.dispatchEvent(new Event("click"));
    for (let attempt = 0; attempt < 5; attempt += 1) await Promise.resolve();
    assert.equal(handled, undefined);
    assert.equal(actionFrames.length, 4);
    assert.equal(continuation.echo.session.status, "attached");
    continuation.echo.dispose();
    wire.detach();
    locus.dispose();
  }

  // An admitted but altered initial document cut must reconcile through the
  // already-bound Mirror after exact DOM adoption.
  {
    const authority = admit_exact_runtime_livemap_libraries({
      page: { document: parse_hson_exact_runtime("<html <head/> <body <button/>/>/>", { allowTopLevelDocumentText: true }), schema: ButtonSchema },
    });
    enable_interactions(authority);
    add_interaction(authority, {
      id: "save-click",
      subject: { library: "page", path: [0, 0, 1, 0, 0] },
      kind: "locus",
      key: "save",
      payload: Hson.data.from({ value: 1 }),
      listener: { event: "click", target: "element", capture: false, once: false,
        passive: false, missingTarget: "throw", preventDefault: false, stopPropagation: false,
        stopImmediatePropagation: false },
    });
    const empty = admit_exact_runtime_livemap_libraries({
      page: { document: parse_hson_exact_runtime("<html <head/> <body <button/>/>/>", { allowTopLevelDocumentText: true }), schema: ButtonSchema },
    });
    enable_interactions(empty);
    const emptyLocus = create_locus_fixture({ ...authority_definitions_from_map_fixture(empty, test_application_catalog(empty)), authorizeProjection: () => ({ libraries: ["page"], systemFeatures: ["interactions"] }) });
    const emptySession = await emptyLocus.session.create({ libraries: ["page"], systemFeatures: ["interactions"] });
    const locus = create_locus_fixture({ ...authority_definitions_from_map_fixture(authority, [
      ...test_application_catalog(authority),
      { name: "ui", ownership: "local", initializer: { json: { value: 0 } } },
    ]), authorizeProjection: () => ({ libraries: ["page", "ui"], systemFeatures: ["interactions"] }) });
    const session = await locus.session.create({ libraries: ["page", "ui"], systemFeatures: ["interactions"] });
    const cut = session.now();
    assert.deepEqual(cut.local.map((entry) => entry.name), ["ui"]);
    const mixed = { ...cut, libs: { ...cut.libs, system: emptySession.now().libs.system } };
    const pair = socketPair();
    const detach = bind_locus_websocket(locus, pair.server);
    const { root, button } = native_button_page();
    const continuation = await continue_hosted_document({ now: mixed, credential: session.credential!,
      transport: test_echo_transport(pair.client), root: root as unknown as Element });
    assert.equal(continuation.echo.sync.appliedRev, locus.rev);
    const ui = continuation.echo.data.must("ui");
    if (String(ui.mode) === "document" || ui.source !== "client-local") throw new Error("Expected local data Library.");
    assert.equal(ui.snap(["value"]), 0);
    const authorityRev = locus.rev;
    ui.at(["value"]).set(12);
    assert.equal(locus.rev, authorityRev);
    assert.equal(ui.snap(["value"]), 12);
    assert.equal(continuation.map, continuation.echo.doc.must("page"));
    assert.equal(get_node_for_el(button as unknown as Element) !== undefined, true);
    assert.equal(continuation.mirror.status, "active");
    continuation.dispose(); continuation.echo.dispose(); detach(); locus.dispose(); emptyLocus.dispose();
  }

  // A future declarative marker can remain in the body through preparation and
  // disappear before the first exact DOM admission. No matcher exception is used.
  {
    const authority = hsonLiveMap.create({ page: { document: '<html <head/> <body <button/>/>/>' } });
    enable_interactions(authority);
    add_interaction(authority, {
      id: "prepared-click",
      subject: { library: "page", path: [0, 0, 1, 0, 0] },
      kind: "browser",
      key: "clicker",
      args: Hson.data.from({ selection: null }),
      listener: { event: "click", target: "element", capture: false, once: false,
        passive: false, missingTarget: "throw", preventDefault: false, stopPropagation: false,
        stopImmediatePropagation: false },
    });
    const locus = create_locus_fixture({ ...authority_definitions_from_map_fixture(authority, test_application_catalog(authority)), authorizeProjection: () => ({ libraries: ["page"], systemFeatures: ["interactions"] }) });
    const session = await locus.session.create({ libraries: ["page"], systemFeatures: ["interactions"] });
    const now = session.now({ html: "page" });
    const wire = () => {
      const pair = socketPair();
      return { detach: bind_locus_websocket(locus, pair.server), transport: test_echo_transport(pair.client) };
    };
    const fixture = () => {
      const root = new FakeElement("html");
      const head = new FakeElement("head");
      const body = new FakeElement("body");
      const button = new FakeElement("button");
      body.appendChild(button);
      root.appendChild(head);
      root.appendChild(body);
      return { root, head, body, button };
    };
    const page = fixture();
    const sentinel = new FakeElement("hson-scout");
    sentinel.setAttribute("hidden", "");
    page.body.appendChild(sentinel);
    const connection = wire();
    let clicks = 0;
    let registeredOn: InteractionLocalBehaviors | undefined;
    let localContext: LocalBehaviorContext | undefined;
    const startup: string[] = [];
    const options = { now, credential: session.credential!, transport: connection.transport,
      root: page.root as unknown as Element, interactions: {
        registerActions(actions: InteractionLocalBehaviors) {
          startup.push("register");
          page.button.dispatchEvent(new Event("click"));
          assert.equal(clicks, 0, "listeners attach after action registration");
          registeredOn = actions;
          actions.define("clicker", function (ctx, args) {
            assert.equal(arguments.length, 2);
            if (ctx.event === undefined) assert.equal(args, undefined);
            else assert.equal(args?.entries()?.[0]?.[1].scalar(), null);
            clicks += 1;
            localContext = ctx;
          });
        },
      } };

    const bodyChildren = page.body.childNodes;
    Object.defineProperty(page.body, "childNodes", { configurable: true, get() {
      throw new Error("Preparation inspected the application body.");
    } });
    const prepared = (() => {
      try { return prepare_hosted_document_internal(options); }
      finally { Object.defineProperty(page.body, "childNodes", { configurable: true, writable: true, value: bodyChildren }); }
    })();
    assert.equal(registeredOn, undefined);
    assert.equal(page.body.childNodes.at(-1), sentinel);
    assert.equal(get_node_for_el(page.root as unknown as Element), undefined);
    assert.equal(get_node_for_el(page.button as unknown as Element), undefined);
    const forbiddenTransport = Object.create(null);
    Object.defineProperty(forbiddenTransport, "operations", { get() {
      throw new Error("Duplicate claim reached Echo preparation.");
    } });
    assert.throws(() => prepare_hosted_document_internal({ ...options, transport: forbiddenTransport }),
      /already has an active document continuation/);
    await assert.rejects(continue_hosted_document({ ...options, transport: forbiddenTransport }),
      /already has an active document continuation/);
    page.body.removeChild(sentinel);
    let adoptionStarts = 0;
    set_document_adoption_fault_hook_for_tests((point) => {
      if (point === "after-first-link") adoptionStarts += 1;
    });
    set_hosted_startup_fault_hook_for_tests((point, echo) => {
      if (point === "recovered") {
        assert.equal(echo.sync.status, "caught_up");
        startup.push(point);
      }
    });
    const starting = prepared.start();
    await assert.rejects(prepared.start(), /starting state/);
    let continuation: Awaited<typeof starting>;
    try { continuation = await starting; }
    finally {
      set_document_adoption_fault_hook_for_tests(undefined);
      set_hosted_startup_fault_hook_for_tests(undefined);
    }
    assert.equal(adoptionStarts, 1);
    assert.deepEqual(startup, ["recovered", "register"]);
    assert.equal(continuation.tree.dom.el(), page.root as unknown as Element);
    assert.equal(continuation.tree.find.byTag("button")?.dom.el(), page.button as unknown as Element);
    assert.equal(continuation.tree.find.byTag("hson-scout"), undefined);
    assert.equal(get_node_for_el(sentinel as unknown as Element), undefined);
    assert.equal(continuation.mirror.status, "active");
    const event = new Event("click");
    page.button.dispatchEvent(event);
    assert.equal(clicks, 1);
    const clientMap = echo_map_internal(continuation.echo);
    assert.equal(registeredOn, clientMap.actions);
    assert.equal(localContext?.map, clientMap);
    assert.equal(localContext?.event, event);
    assert.ok(localContext && localContext.subjectKind !== "document");
    assert.equal(localContext.subject?.dom.el(), page.button);
    await assert.rejects(prepared.start(), /started state/);
    assert.throws(() => prepared.dispose(), /started state/);
    await assert.rejects(continue_hosted_document(options), /already has an active document continuation/);
    continuation.dispose();
    page.button.dispatchEvent(new Event("click"));
    assert.equal(clicks, 1);
    assert.deepEqual(await clientMap.actions.trigger("clicker"), { ok: true });
    assert.equal(clicks, 2);
    assert.equal(continuation.echo.session.status, "attached");
    continuation.echo.dispose();
    connection.transport.dispose();
    connection.detach();

    const abandonedWire = wire();
    const abandoned = prepare_hosted_document_internal({ ...options, transport: abandonedWire.transport });
    abandoned.dispose();
    abandoned.dispose();
    await assert.rejects(abandoned.start(), /disposed state/);
    abandonedWire.transport.dispose();
    abandonedWire.detach();
    const releasedWire = wire();
    const released = prepare_hosted_document_internal({ ...options, transport: releasedWire.transport });
    released.dispose();
    releasedWire.transport.dispose();
    releasedWire.detach();

    const anotherRoot = fixture();
    const firstRootWire = wire();
    const secondRootWire = wire();
    const firstRoot = prepare_hosted_document_internal({ ...options, transport: firstRootWire.transport });
    const secondRoot = prepare_hosted_document_internal({ ...options,
      root: anotherRoot.root as unknown as Element, transport: secondRootWire.transport });
    firstRoot.dispose();
    secondRoot.dispose();
    firstRootWire.transport.dispose();
    secondRootWire.transport.dispose();
    firstRootWire.detach();
    secondRootWire.detach();

    const mismatch = fixture();
    mismatch.body.removeChild(mismatch.button);
    const mismatchWire = wire();
    const mismatchOptions = { ...options, root: mismatch.root as unknown as Element, transport: mismatchWire.transport };
    const mismatched = prepare_hosted_document_internal(mismatchOptions);
    await assert.rejects(mismatched.start(),
      (cause) => cause instanceof DocumentContinuationError && cause.phase === "adopt");
    assert.equal(get_node_for_el(mismatch.root as unknown as Element), undefined);
    mismatchWire.transport.dispose();
    mismatchWire.detach();
    const retryWire = wire();
    const retry = prepare_hosted_document_internal({ ...mismatchOptions, transport: retryWire.transport });
    retry.dispose();
    retryWire.transport.dispose();
    retryWire.detach();

    const fault = fixture();
    const faultWire = wire();
    const faultPrepared = prepare_hosted_document_internal({ ...options,
      root: fault.root as unknown as Element, transport: faultWire.transport });
    set_document_adoption_fault_hook_for_tests((point) => {
      if (point === "after-first-link") throw new Error("hosted adoption fault");
    });
    try {
      await assert.rejects(faultPrepared.start(),
        (cause) => cause instanceof DocumentContinuationError && cause.phase === "adopt");
    } finally { set_document_adoption_fault_hook_for_tests(undefined); }
    assert.equal(get_node_for_el(fault.root as unknown as Element), undefined);
    assert.equal(get_node_for_el(fault.body as unknown as Element), undefined);
    faultWire.transport.dispose();
    faultWire.detach();

    for (const point of ["native", "publish"] as const) {
      const cancelled = fixture();
      const cancelledWire = wire();
      const pending = prepare_hosted_document_internal({ ...options,
        root: cancelled.root as unknown as Element, transport: cancelledWire.transport, interactions: {} });
      set_hosted_startup_fault_hook_for_tests(stage => { if (stage === point) pending.dispose(); });
      try {
        await assert.rejects(pending.start(), error => {
          const cause = error instanceof DocumentContinuationError ? error.cause : error;
          return cause instanceof Error && /startup was cancelled/.test(cause.message);
        });
      } finally { set_hosted_startup_fault_hook_for_tests(undefined); }
      assert.equal(get_node_for_el(cancelled.root as unknown as Element), undefined);
      assert.equal(cancelled.body.childNodes[0], cancelled.button);
      cancelledWire.transport.dispose();
      cancelledWire.detach();
    }

    const disconnected = fixture();
    const disconnectedWire = wire();
    const disconnectedStart = prepare_hosted_document_internal({ ...options,
      root: disconnected.root as unknown as Element, transport: disconnectedWire.transport, interactions: {} });
    const NativeMessageChannel = globalThis.MessageChannel;
    set_hosted_startup_fault_hook_for_tests((point, echo) => {
      if (point !== "publish") return;
      globalThis.MessageChannel = class extends NativeMessageChannel {
        constructor() {
          super();
          echo.disconnect();
        }
      };
    });
    try { await assert.rejects(disconnectedStart.start()); }
    finally {
      set_hosted_startup_fault_hook_for_tests(undefined);
      globalThis.MessageChannel = NativeMessageChannel;
    }
    assert.equal(get_node_for_el(disconnected.root as unknown as Element), undefined);
    disconnectedWire.transport.dispose();
    disconnectedWire.detach();

    const stuckDetach = fixture();
    const stuckWire = wire();
    let detachSubmitted = false;
    const stuckStart = prepare_hosted_document_internal({
      ...options, root: stuckDetach.root as unknown as Element, interactions: {
        registerActions() { throw new Error("Intentional startup failure"); },
      },
      transport: {
        ...stuckWire.transport,
        operations: { submit(request, operationOptions) {
          if (request.type !== "session-detach") return stuckWire.transport.operations.submit(request, operationOptions);
          detachSubmitted = true;
          return new Promise(() => {});
        } },
      },
    });
    try {
      await assert.rejects(Promise.race([
        stuckStart.start(), delay(500, "rollback timeout").then(message => { throw new Error(message); }),
      ]), error => error instanceof DocumentContinuationError && error.phase === "interactions");
      assert.equal(detachSubmitted, true);
      assert.equal(get_node_for_el(stuckDetach.root as unknown as Element), undefined);
    } finally { stuckWire.transport.dispose(); stuckWire.detach(); }

    const stale = fixture();
    const staleWire = wire();
    const staleNow = { ...now, libs: { ...now.libs, revision: now.libs.revision + 1 } };
    const stalePrepared = prepare_hosted_document_internal({ ...options, now: staleNow,
      root: stale.root as unknown as Element, transport: staleWire.transport });
    await assert.rejects(stalePrepared.start(),
      (cause) => cause instanceof DocumentContinuationError && cause.phase === "recover");
    assert.equal(get_node_for_el(stale.root as unknown as Element), undefined);
    staleWire.transport.dispose();
    staleWire.detach();
    locus.dispose();
  }

  // Strict inline authoring rejects before hosted dispatch. Accepted batches
  // project through the replica at one authority revision without CSS identity.
  {
    const authority = hsonLiveMap.create({ page: { document: '<html <head/> <body <button/>/>/>' } });
    const locus = create_locus_fixture({
      ...authority_definitions_from_map_fixture(authority, test_application_catalog(authority)),
      authorizeProjection: () => ({ libraries: ["page"], writableDocuments: ["page"] }),
    });
    const session = await locus.session.create({ libraries: ["page"] });
    const pair = socketPair();const detach = bind_locus_websocket(locus, pair.server);
    const { root, button } = native_button_page();
    const continuation = await continue_hosted_document({ now: session.now(), credential: session.credential!,
      transport: test_echo_transport(pair.client), root: root as unknown as Element });
    try {
      const tree = continuation.tree.find.must.byTag("button");
      const runtime = runtime_for_tree(tree), issued = runtime.issuedQuids.size;
      const rev = locus.rev, frames = pair.delivered.length;
      assert.throws(() => tree.style.setMany({ color: "red", width: "1px; color: blue" }), /unsafe|declaration/i);
      assert.equal(locus.rev, rev);assert.equal(pair.delivered.length, frames);
      assert.equal(button.getAttribute("style"), null);assert.equal(runtime.issuedQuids.size, issued);
      assert.throws(() => tree.style.set.color("red"), /tree.async/);
      assert.equal(locus.rev, rev);assert.equal(pair.delivered.length, frames);
      await tree.async.attrs.set("style", { color: "red !important", width: "2px" });
      assert.equal(locus.rev, rev + 1);assert.equal(continuation.map.rev, rev + 1);
      const acceptedStyle = tree.node.$_attrs?.style;
      assert.ok(acceptedStyle !== null && typeof acceptedStyle === "object");
      assert.equal(acceptedStyle.color, "red !important");
      assert.equal(button.getAttribute("style"), "color: red !important; width: 2px");
      assert.equal(runtime.issuedQuids.size, issued);assert.equal(tree.node.$_meta?.quid, undefined);
      assert.equal(continuation.mirror.status, "active");
    } finally { continuation.dispose();continuation.echo.dispose();detach();locus.dispose(); }
  }

  // Bound global capabilities retain hosted authority without subject identity demand.
  {
    const authority = hsonLiveMap.create({ page: { document: '<html <head/> <body <button/>/>/>' } });
    const locus = create_locus_fixture({
      ...authority_definitions_from_map_fixture(authority, test_application_catalog(authority)),
      authorizeProjection: () => ({ libraries: ["page"], writableDocuments: ["page"] }),
    });
    const session = await locus.session.create({ libraries: ["page"] });
    const pair = socketPair(), detach = bind_locus_websocket(locus, pair.server);
    const root = new FakeElement("html"), head = new FakeElement("head"), body = new FakeElement("body"), button = new FakeElement("button");
    root.appendChild(head); root.appendChild(body); body.appendChild(button);
    const continuation = await continue_hosted_document({ now: session.now({ html: "page" }), credential: session.credential!,
      transport: test_echo_transport(pair.client), root: root as unknown as Element });
    try {
      const tree = continuation.tree.find.must.byTag("button"), runtime = runtime_for_tree(tree);
      const issued = [...runtime.issuedQuids], rev = locus.rev, frames = pair.delivered.length;
      const css = tree.css, global = css.global, asyncGlobal = tree.async.css.global;
      assert.equal(tree.css, css); assert.equal(tree.css.global, global);
      assert.equal(css.snapshot(), "");
      assert.throws(() => global.stylesheet("button{color:red}"), /async authority/);
      await assert.rejects(Reflect.apply(asyncGlobal.stylesheet,asyncGlobal,[42]), /text/i);
      assert.equal(locus.rev, rev); assert.equal(pair.delivered.length, frames);
      assert.equal(tree.node.$_meta?.quid, undefined); assert.deepEqual([...runtime.issuedQuids], issued);
      const source = "button{color:red}";
      const completed = await asyncGlobal.stylesheet(source);
      assert.equal(completed.sync, tree);
      assert.equal(locus.rev, rev + 1); assert.equal(continuation.map.rev, rev + 1);
      assert.equal(css.snapshot(), continuation.map.css.snapshot());
      assert.match(css.snapshot(), /button\{color:red/);
      const style = head.childNodes.find(node => node instanceof FakeElement && node.tagName === "style");
      assert.ok(style instanceof FakeElement); assert.equal(Reflect.get(style, "textContent"), css.snapshot());
      assert.equal(tree.dom.el(), button as unknown as Element);
      assert.equal(tree.node.$_meta?.quid, undefined); assert.deepEqual([...runtime.issuedQuids], issued);
      await asyncGlobal.stylesheet(source);
      assert.equal(locus.rev, rev + 1);
      await asyncGlobal.stylesheet("button{color:blue}");
      assert.equal(locus.rev, rev + 2); assert.doesNotMatch(css.snapshot(), /color:red/);
      assert.equal(head.childNodes.includes(style), true);
      assert.deepEqual([...runtime.issuedQuids], issued);
      // Root façade remains global-unresolved until after disposal. Its binding
      // provenance must survive without borrowing the button's resolved handle.
      const delayed = continuation.tree.css;
      const rootBefore = continuation.tree.node;
      const activeClaims = [...runtime.quidToNode.keys()], pendingClaims = [...runtime.pendingQuidClaims.keys()];
      const pending = assert.rejects(asyncGlobal.stylesheet("button{color:purple}"), /disposed|active bound/);
      continuation.dispose();
      await pending;
      assert.equal(locus.rev, rev + 2);
      assert.deepEqual([...runtime.issuedQuids], issued);
      const replicaRev = continuation.map.rev, delivered = pair.delivered.length;
      const acceptedCss = continuation.map.css.snapshot();
      assert.equal(delayed.snapshot(), ""); // Committed HEAD: runtime-only read.
      assert.throws(() => delayed.global, /disposed/);
      assert.throws(() => delayed.global.stylesheet("button{color:red}"), /disposed/);
      assert.throws(() => delayed.global.sel("button").set.color("red"), /disposed/);
      assert.equal(CssRuntimeManager.forRuntime(runtime).renderCss(), "");
      assert.equal(continuation.map.css.snapshot(), acceptedCss);
      assert.equal(continuation.map.rev, replicaRev); assert.equal(pair.delivered.length, delivered);
      assert.deepEqual(continuation.tree.node, rootBefore);
      assert.deepEqual([...runtime.quidToNode.keys()], activeClaims);
      assert.deepEqual([...runtime.pendingQuidClaims.keys()], pendingClaims);
      assert.equal(tree.dom.el(), button as unknown as Element);
      assert.deepEqual([...runtime.issuedQuids], issued);
      assert.throws(() => global.clearAll(), /disposed/);
      await assert.rejects(asyncGlobal.stylesheet(source), /disposed|active bound/);
      assert.equal(locus.rev, rev + 2);
    } finally { continuation.dispose(); continuation.echo.dispose(); detach(); locus.dispose(); }
  }

  process.stdout.write("Hosted document continuation acceptance passed.\n");
}

if (isMainThread) await test("Hosted document continuation reconciles document and browser-facing state", checkAcceptance);
else await checkAcceptance();
