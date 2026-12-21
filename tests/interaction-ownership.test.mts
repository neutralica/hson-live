import { hsonLiveTree } from "../src/index.ts";
import { publish_test_stage, capture_current_test_snapshot } from "./helpers/authority-current.mts";
import { HsonSchema as SchemaHandle } from "../src/api/schema/hson-schema.js";
import { create_locus_fixture } from "./helpers/locus-definition-fixture.mts";
import { echo_map_internal } from "../src/internal/governor-maps.js";
import { authority_definitions_from_map_fixture, authority_definition_from_fixture_options } from "./helpers/locus-definition-fixture.mts";
import { test_echo_transport } from "./helpers/echo-websocket-transport.mts";
import { bind_locus_websocket } from "../src/api/locus/locus.websocket.ts";
import assert from "node:assert/strict";
import { Hson, activate_interactions, add_interaction, enable_interactions, hsonLiveMap, replace_interaction, type HsonSchema, type InteractionDescriptor, type InteractionListener, type LiveMap } from "../src/index.ts";
import { compose_client_portable_aggregate_internal } from "./helpers/client-projection.mts";
import { create_echo_aggregate_replica_capability_internal } from "../src/api/echo/echo.aggregate-replica.lifecycle.ts";
import { internal_livemap_aggregate_authority } from "../src/api/livemap/livemap.internal.ts";
import { make_portable_aggregate_commit } from "../src/api/livemap/livemap.hosted.ts";

import { local_initializers } from "./helpers/client-projection.mts";
import { install_fake_document } from "./helpers/fake-document.mts";
import { projected_value_from_hson_node } from "../src/core/projected-value-graph.ts";
import { is_ordered_projected_object } from "../src/core/ordered-projected-value.ts";
import { materialize_projected_value } from "../src/core/projected-value-materialization.ts";
import { parse_hson_exact_runtime } from "../src/internal/exact-runtime-hson-codec.ts";
import { is_Node } from "../src/core/node-guards.ts";
import { authority_projection_as_client_composition_internal, capture_selected_authority_projection_snapshot } from "../src/api/locus/locus.authority-projection-snapshot.ts";
import { make_locus_hosted_projection_policy, normalize_locus_effective_projection } from "../src/api/locus/locus.projection.ts";
import { test_public_projection } from "./helpers/hosted-catalog.mts";
import { install_test_client_local_initializers as install_client_local_initializers_internal } from "./helpers/client-projection.mts";
import { create_recovery_test_driver } from "./helpers/replica-driver.mts";
import type { LocusWebSocketLike } from "../src/types/locus.types.ts";
import { test } from "node:test";

await test("Interaction ownership survives graph edits, replay and local element replacement", async () => {
  install_fake_document();

  function socket_pair(): Readonly<{ client: LocusWebSocketLike; server: LocusWebSocketLike }> {
    const toClient = new Set<(raw: string) => void>();
    const toServer = new Set<(raw: string) => void>();
    const client = Object.freeze({
      send: (raw: string) => { for (const listener of [...toServer]) listener(raw); },
      close: () => undefined,
      onMessage: (listener: (raw: string) => void) => { toClient.add(listener); return () => toClient.delete(listener); },
      onClose: (_listener: () => void) => () => undefined,
    });
    const server = Object.freeze({
      send: (raw: string) => { for (const listener of [...toClient]) listener(raw); },
      close: () => undefined,
      onMessage: (listener: (raw: string) => void) => { toServer.add(listener); return () => toServer.delete(listener); },
      onClose: (_listener: () => void) => () => undefined,
    });
    return Object.freeze({ client, server });
  }

  async function until(predicate: () => boolean): Promise<void> {
    for (let attempt = 0; attempt < 100; attempt += 1) {
      if (predicate()) return;
      await new Promise((resolve) => setTimeout(resolve, 1));
    }
    assert.fail("Expected asynchronous Echo synchronization.");
  }

  const PageSchema: HsonSchema = SchemaHandle.fromHson(`<schema "hson:schema" type "document" tag "html" content <sequence [<tag "head" content "empty">, <tag "body" content <sequence [<tag "main" content <sequence [<tag "button" content "empty">]>>]>>]>>`);
  const PanelSchema: HsonSchema = SchemaHandle.fromHson(`<schema "hson:schema" type "document" tag "html" content <sequence [<tag "head" content "empty">, <tag "body" content <sequence [<tag "aside" content <repeat <tag "button" content "empty">>>]>>]>>`);
  const listener: InteractionListener = Object.freeze({ event: "click", target: "element", capture: false,
    once: false, passive: false, missingTarget: "throw", preventDefault: false,
    stopPropagation: false, stopImmediatePropagation: false });

  function descriptor(id: string, library: "page" | "panel", key = "run", once = false): InteractionDescriptor {
    return Object.freeze({ id, subject: Object.freeze({ library, path: [0, 0, 1, 0, 0, 0, 0] }), listener: Object.freeze({ ...listener, once }),
      kind: "browser", key, args: {} });
  }

  function locus_descriptor(id: string, library: "page" | "panel", key = "save"): InteractionDescriptor {
    return Object.freeze({ id, subject: Object.freeze({ library, path: [0, 0, 1, 0, 0, 0, 0] }), listener,
      kind: "locus", key, payload: null });
  }

  function setup(sharedFeature: boolean, panelRoot = "<aside <button/>/>", sharedInitial = false, sharedOnce = false) {
    const authority = hsonLiveMap.create({ page: { document: "<main <button/>/>", schema: PageSchema } });
    if (sharedInitial) add_interaction(authority, descriptor("shared", "page", "shared"));
    if (sharedOnce) add_interaction(authority, descriptor("shared-once", "page", "shared-once", true));
    const snapshot = projected_snapshot(authority, sharedFeature);
    const client = compose_client_portable_aggregate_internal(snapshot,
      local_initializers({ panel: { document: panelRoot, schema: PanelSchema } }));
    const replica = create_echo_aggregate_replica_capability_internal(client);
    return { authority, client, replica };
  }

  function mirror_document(map: LiveMap, name: string) {
    const library = map.doc.must(name);
    if (library.mode !== "document") throw new Error(`Expected document Library ${JSON.stringify(name)}.`);
    return hsonLiveTree.attach(library);
  }

  function paths(map: ReturnType<typeof setup>["client"]): Record<string, readonly number[]> {
    const aggregate = internal_livemap_aggregate_authority(map);
    const system = aggregate.systemState("@hson/canonical-interactions");
    if (system === undefined) return {};
    const state = materialize_projected_value(projected_value_from_hson_node(aggregate.systemRoot(system)));
    if (typeof state !== "object" || state === null || Array.isArray(state) || !Array.isArray(state.descriptors)) {
      throw new Error("Malformed interaction state.");
    }
    return Object.fromEntries(state.descriptors.map((entry) => {
      if (typeof entry !== "object" || entry === null || Array.isArray(entry)
        || typeof entry.id !== "string" || typeof entry.subject !== "object" || entry.subject === null
        || Array.isArray(entry.subject) || !Array.isArray(entry.subject.path)) throw new Error("Malformed descriptor.");
      return [entry.id, entry.subject.path.map((part) => {
        if (typeof part !== "number") throw new Error("Malformed descriptor path.");
        return part;
      })];
    }));
  }

  function projected_snapshot(authority: ReturnType<typeof setup>["authority"], withFeature: boolean,
    libraries: readonly string[] = ["page"]) {
    const captured = capture_current_test_snapshot(internal_livemap_aggregate_authority(authority));
    const configured = test_public_projection(authority);
    const policy = make_locus_hosted_projection_policy(captured.registry, captured.authority,
      configured.libraries, configured.defaultProjection, configured.authorizeProjection);
    const effective = normalize_locus_effective_projection(policy,
      { libraries, systemFeatures: withFeature ? ["interactions"] : [] });
    if (effective instanceof Promise) throw new Error("Expected synchronous test projection.");
    return authority_projection_as_client_composition_internal(capture_selected_authority_projection_snapshot(authority, effective));
  }

  function ids(map: ReturnType<typeof setup>["client"]): string[] {
    const aggregate = internal_livemap_aggregate_authority(map);
    const system = aggregate.systemState("@hson/canonical-interactions");
    assert.ok(system);
    const root = projected_value_from_hson_node(aggregate.systemRoot(system));
    if (!is_ordered_projected_object(root)) throw new Error("Malformed interaction root.");
    const descriptors = root.entries.find(([name]) => name === "descriptors")?.[1];
    if (!Array.isArray(descriptors)) throw new Error("Malformed interaction descriptors.");
    return descriptors.map((entry) => {
      if (!is_ordered_projected_object(entry)) throw new Error("Malformed descriptor.");
      const id = entry.entries.find(([name]) => name === "id")?.[1];
      if (typeof id !== "string") throw new Error("Malformed descriptor ID.");
      return id;
    });
  }

  for (const sharedFeature of [true, false]) {
    const { authority, client, replica } = setup(sharedFeature);
    const beforeCursor = replica.clientProjection()?.revision;
    const beforeDigest = replica.clientProjection()?.registry.digest;
    const beforeRev = client.rev;
    add_interaction(client, descriptor("local", "panel"));
    assert.deepEqual(ids(client), ["local"]);
    assert.equal(client.rev, beforeRev + 1);
    assert.equal(replica.clientProjection()?.revision, beforeCursor);
    assert.equal(replica.clientProjection()?.registry.digest, beforeDigest);
    assert.equal(authority.rev, 0);
    const beforeRejected = client.rev;
    assert.throws(() => add_interaction(client, descriptor("shared", "page")), /authority/i);
    assert.equal(client.rev, beforeRejected);
    assert.deepEqual(ids(client), ["local"]);
    const reflection = mirror_document(client, "panel");
    const subject = reflection.currentRoot()!.find.must.byTag("button");
    const target = subject.dom.must.el();
    let calls = 0;
    client.actions.define("run", () => { calls += 1; });
    const dispose = activate_interactions({ map: client, tree: reflection.currentRoot()!, document: "panel" });
    target.dispatchEvent(new Event("click"));
    assert.equal(calls, 1);
    dispose(); reflection.disposeAttachment(); replica.dispose();
    process.stdout.write(`ok - local authoring with shared feature ${sharedFeature ? "present" : "absent"}\n`);
  }

  {
    const { authority, client, replica } = setup(true, "<aside <button/>/>", true, true);
    add_interaction(client, descriptor("local", "panel", "local", true));
    const pageMirror = mirror_document(client, "page");
    const panelMirror = mirror_document(client, "panel");
    const pageTarget = pageMirror.currentRoot()!.find.must.byTag("button").dom.must.el();
    const panelTarget = panelMirror.currentRoot()!.find.must.byTag("button").dom.must.el();
    const calls: string[] = [];
    for (const name of ["shared", "shared-once", "next", "local"]) client.actions.define(name, () => { calls.push(name); });
    const disposePage = activate_interactions({ map: client, tree: pageMirror.currentRoot()!, document: "page" });
    const disposePanel = activate_interactions({ map: client, tree: panelMirror.currentRoot()!, document: "panel" });
    pageTarget.dispatchEvent(new Event("click"));
    panelTarget.dispatchEvent(new Event("click"));
    assert.deepEqual(calls, ["shared", "shared-once", "local"]);
    const cursor = replica.clientProjection()?.revision;
    const { hosted: commit } = publish_test_stage(authority, writer => add_interaction(writer, descriptor("shared-next", "page", "next")));
    if (commit === undefined) throw new Error("Missing authority interaction commit.");
    const portable = make_portable_aggregate_commit(commit);
    if (portable === undefined || cursor === undefined) throw new Error("Missing portable interaction commit.");
    let earlyNotifications = 0;
    const stopEarlyObserver = internal_livemap_aggregate_authority(client).observe(() => {
      earlyNotifications += 1;
      pageTarget.dispatchEvent(new Event("click"));
    });
    try { replica.replayHosted(portable, cursor); } finally { stopEarlyObserver(); }
    assert.equal(earlyNotifications, 1);
    assert.deepEqual(calls, ["shared", "shared-once", "local"]);
    assert.equal(pageMirror.realization?.status, "active");
    assert.equal(pageMirror.currentRoot()!.find.must.byTag("button").dom.must.el(), pageTarget);
    assert.deepEqual(ids(client), ["shared", "shared-once", "shared-next", "local"]);
    assert.equal(replica.clientProjection()?.revision, cursor + 1);
    pageTarget.dispatchEvent(new Event("click"));
    panelTarget.dispatchEvent(new Event("click"));
    assert.deepEqual(calls, ["shared", "shared-once", "local", "shared", "next"]);
    disposePanel(); disposePage(); panelMirror.disposeAttachment(); pageMirror.disposeAttachment(); replica.dispose();
    process.stdout.write("ok - shared replay merges S prime with retained L and preserves local once\n");
  }

  {
    const { authority, client, replica } = setup(true, "<aside <button/>/>", true);
    add_interaction(client, descriptor("collision", "panel"));
    assert.throws(() => add_interaction(client, descriptor("shared", "panel")), /already exists|duplicat/i);
    const beforeRev = client.rev;
    const beforeCursor = replica.clientProjection()?.revision;
    const { hosted: commit } = publish_test_stage(authority, writer => add_interaction(writer, descriptor("collision", "page")));
    if (commit === undefined || beforeCursor === undefined) throw new Error("Missing authority collision commit.");
    const portable = make_portable_aggregate_commit(commit);
    if (portable === undefined) throw new Error("Missing portable collision commit.");
    assert.throws(() => replica.replayHosted(portable, beforeCursor), /duplicat|already exists/i);
    assert.equal(client.rev, beforeRev);
    assert.equal(replica.clientProjection()?.revision, beforeCursor);
    assert.deepEqual(ids(client), ["shared", "collision"]);
    const incoming = capture_current_test_snapshot(internal_livemap_aggregate_authority(authority));
    assert.throws(() => replica.restoreHosted(incoming), /duplicat|already exists/i);
    assert.equal(client.rev, beforeRev);
    assert.equal(replica.clientProjection()?.revision, beforeCursor);
    assert.deepEqual(ids(client), ["shared", "collision"]);
    replica.dispose();
    process.stdout.write("ok - shared/local ID collisions reject replay and reconcile atomically\n");
  }

  {
    const { authority, client, replica } = setup(true, "<aside <button/>/>", true);
    add_interaction(client, descriptor("local", "panel", "local", true));
    const panel = client.doc.must("panel");
    if (panel.mode !== "document") throw new Error("Expected panel document.");
    panel.document.attrs.set({ kind: "path", path: [0] }, "title", "retained");
    panel.css.sel("aside").set.color("red");
    const css = panel.css.snapshot();
    const pageMirror = mirror_document(client, "page");
    const panelMirror = mirror_document(client, "panel");
    const pageTarget = pageMirror.currentRoot()!.find.must.byTag("button").dom.must.el();
    const panelTarget = panelMirror.currentRoot()!.find.must.byTag("button").dom.must.el();
    const calls: string[] = [];
    for (const name of ["shared", "next", "local"]) client.actions.define(name, () => { calls.push(name); });
    const disposePage = activate_interactions({ map: client, tree: pageMirror.currentRoot()!, document: "page" });
    const disposePanel = activate_interactions({ map: client, tree: panelMirror.currentRoot()!, document: "panel" });
    panelTarget.dispatchEvent(new Event("click"));
    assert.deepEqual(calls, ["local"]);
    replace_interaction(authority, descriptor("shared", "page", "next"));
    const incoming = capture_current_test_snapshot(internal_livemap_aggregate_authority(authority));
    replica.restoreHosted(incoming);
    assert.deepEqual(ids(client), ["shared", "local"]);
    assert.equal(client.doc.must("panel"), panel);
    assert.equal(panel.document.attrs.get({ kind: "path", path: [0] }, "title"), "retained");
    assert.equal(panel.css.snapshot(), css);
    pageTarget.dispatchEvent(new Event("click"));
    panelTarget.dispatchEvent(new Event("click"));
    assert.deepEqual(calls, ["local"]);
    const freshRoot = pageMirror.currentRoot()!;
    const freshTarget = freshRoot.find.must.byTag("button").dom.must.el();
    assert.notEqual(freshTarget, pageTarget);
    disposePage();
    const disposeFresh = activate_interactions({ map: client, tree: freshRoot, document: "page" });
    freshTarget.dispatchEvent(new Event("click"));
    assert.deepEqual(calls, ["local", "next"]);
    disposePanel(); disposeFresh(); panelMirror.disposeAttachment(); pageMirror.disposeAttachment(); replica.dispose();
    process.stdout.write("ok - reconcile replaces S and retains L, local CSS, identity and once\n");
  }

  {
    const { authority, client, replica } = setup(true, "<aside <button/>/>", true);
    add_interaction(client, descriptor("local", "panel", "local", true));
    add_interaction(client, descriptor("local-next", "panel", "local-next", true));
    const pageMirror = mirror_document(client, "page");
    const panelMirror = mirror_document(client, "panel");
    const pageTarget = pageMirror.currentRoot()!.find.must.byTag("button").dom.must.el();
    const panelTarget = panelMirror.currentRoot()!.find.must.byTag("button").dom.must.el();
    const calls: string[] = [];
    for (const name of ["shared", "next", "local", "local-next"]) client.actions.define(name, () => { calls.push(name); });
    const disposePage = activate_interactions({ map: client, tree: pageMirror.currentRoot()!, document: "page" });
    const disposePanel = activate_interactions({ map: client, tree: panelMirror.currentRoot()!, document: "panel" });
    pageTarget.dispatchEvent(new Event("click"));
    panelTarget.dispatchEvent(new Event("click"));
    assert.deepEqual(calls, ["shared", "local", "local-next"]);
    replica.restoreHosted(await projected_snapshot(authority, false));
    assert.deepEqual(ids(client), ["local", "local-next"]);
    assert.equal(replica.clientProjection()?.registry.libraries.some((entry) => entry.scope === "hson-internal"), false);
    assert.equal(capture_current_test_snapshot(internal_livemap_aggregate_authority(client)).registry.libraries
      .some((entry) => entry.scope === "hson-internal"), true);
    pageTarget.dispatchEvent(new Event("click"));
    panelTarget.dispatchEvent(new Event("click"));
    assert.deepEqual(calls, ["shared", "local", "local-next"]);
    replace_interaction(authority, descriptor("shared", "page", "next"));
    replica.restoreHosted(await projected_snapshot(authority, true));
    assert.deepEqual(ids(client), ["shared", "local", "local-next"]);
    assert.equal(replica.clientProjection()?.registry.libraries.some((entry) => entry.scope === "hson-internal"), true);
    pageTarget.dispatchEvent(new Event("click"));
    panelTarget.dispatchEvent(new Event("click"));
    assert.deepEqual(calls, ["shared", "local", "local-next"]);
    const freshRoot = pageMirror.currentRoot()!;
    const freshTarget = freshRoot.find.must.byTag("button").dom.must.el();
    assert.notEqual(freshTarget, pageTarget);
    disposePage();
    const disposeFresh = activate_interactions({ map: client, tree: freshRoot, document: "page" });
    freshTarget.dispatchEvent(new Event("click"));
    assert.deepEqual(calls, ["shared", "local", "local-next", "next"]);
    disposePanel(); disposeFresh(); panelMirror.disposeAttachment(); pageMirror.disposeAttachment(); replica.dispose();
    process.stdout.write("ok - feature revocation and regrant retain local capability and listeners\n");
  }

  {
    const { authority, client, replica } = setup(true, "<aside <button/>/>", true);
    add_interaction(client, descriptor("local", "panel", "local"));
    const pageMirror = mirror_document(client, "page");
    const panel = client.doc.must("panel");
    const panelMirror = mirror_document(client, "panel");
    const pageTarget = pageMirror.currentRoot()!.find.must.byTag("button").dom.must.el();
    const panelTarget = panelMirror.currentRoot()!.find.must.byTag("button").dom.must.el();
    let shared = 0, localCalls = 0;
    client.actions.define("shared", () => { shared += 1; });
    client.actions.define("local", () => { localCalls += 1; });
    const disposePage = activate_interactions({ map: client, tree: pageMirror.currentRoot()!, document: "page" });
    const disposePanel = activate_interactions({ map: client, tree: panelMirror.currentRoot()!, document: "panel" });
    pageTarget.dispatchEvent(new Event("click"));
    panelTarget.dispatchEvent(new Event("click"));
    replica.restoreHosted(await projected_snapshot(authority, false, []));
    assert.deepEqual(ids(client), ["local"]);
    assert.equal(client.doc.must("panel"), panel);
    pageTarget.dispatchEvent(new Event("click"));
    panelTarget.dispatchEvent(new Event("click"));
    assert.deepEqual([shared, localCalls], [1, 2]);
    disposePanel(); disposePage(); panelMirror.disposeAttachment(); pageMirror.disposeAttachment(); replica.dispose();
    process.stdout.write("ok - shared scope removal retires shared listener but retains local descriptor\n");
  }

  {
    const authority = hsonLiveMap.create({ page: { document: "<main <button/>/>", schema: PageSchema } });
    const initial = projected_snapshot(authority, false);
    const client = compose_client_portable_aggregate_internal(initial, []);
    const replica = create_echo_aggregate_replica_capability_internal(client);
    assert.deepEqual(ids(client), []);
    const local = local_initializers({ panel: { document: "<aside <button/>/>", schema: PanelSchema } });
    install_client_local_initializers_internal(client, local);
    const panel = client.doc.must("panel");
    const cursor = replica.clientProjection()?.revision;
    const digest = replica.clientProjection()?.registry.digest;
    const beforeRejected = client.rev;
    assert.throws(() => add_interaction(client, descriptor("wrong-owner", "page")), /authority/i);
    assert.equal(client.rev, beforeRejected);
    assert.deepEqual(ids(client), []);
    add_interaction(client, descriptor("late-local", "panel"));
    assert.deepEqual(ids(client), ["late-local"]);
    assert.equal(replica.clientProjection()?.revision, cursor);
    assert.equal(replica.clientProjection()?.registry.digest, digest);
    const reflection = mirror_document(client, "panel");
    const target = reflection.currentRoot()!.find.must.byTag("button").dom.must.el();
    let calls = 0;
    client.actions.define("run", () => { calls += 1; });
    const dispose = activate_interactions({ map: client, tree: reflection.currentRoot()!, document: "panel" });
    target.dispatchEvent(new Event("click"));
    // A local initializer leaving scope does not remove its already installed Library.
    replica.restoreHosted(initial);
    install_client_local_initializers_internal(client, local);
    assert.equal(client.doc.must("panel"), panel);
    assert.deepEqual(ids(client), ["late-local"]);
    target.dispatchEvent(new Event("click"));
    assert.equal(calls, 2);
    dispose(); reflection.disposeAttachment(); replica.dispose();
    process.stdout.write("ok - late local initializer and repeated scope admission retain descriptor/listener\n");
  }

  {
    const authority = hsonLiveMap.create({ page: { document: "<main <button/>/>", schema: PageSchema } });
    const initial = projected_snapshot(authority, false);
    const client = compose_client_portable_aggregate_internal(initial, []);
    const replica = create_echo_aggregate_replica_capability_internal(client);
    install_client_local_initializers_internal(client,
      local_initializers({ panel: { document: "<aside <button/>/>", schema: PanelSchema } }));
    assert.deepEqual(ids(client), []);
    replica.restoreHosted(initial);
    assert.deepEqual(ids(client), []);
    assert.equal(replica.clientProjection()?.registry.libraries.some((entry) => entry.scope === "hson-internal"), false);
    assert.deepEqual(ids(client), []);
    replica.dispose();
    process.stdout.write("ok - reconcile after late local document retains local-only system topology\n");
  }

  {
    const authority = hsonLiveMap.create({ page: { document: "<main <button/>/>", schema: PageSchema } });
    enable_interactions(authority);
    add_interaction(authority, descriptor("shared-browser", "page", "shared-browser"));
    add_interaction(authority, locus_descriptor("shared-locus", "page"));
    const snapshot = capture_current_test_snapshot(internal_livemap_aggregate_authority(authority));
    const client = compose_client_portable_aggregate_internal(snapshot,
      local_initializers({ panel: { document: "<aside <button/>/>", schema: PanelSchema } }));
    const replica = create_echo_aggregate_replica_capability_internal(client);
    add_interaction(client, descriptor("local-browser", "panel", "local-browser"));
    add_interaction(client, locus_descriptor("local-locus", "panel"));
    const pageMirror = mirror_document(client, "page");
    const panelMirror = mirror_document(client, "panel");
    const pageTarget = pageMirror.currentRoot()!.find.must.byTag("button").dom.must.el();
    const panelTarget = panelMirror.currentRoot()!.find.must.byTag("button").dom.must.el();
    const calls: string[] = [];
    for (const name of ["shared-browser", "local-browser"]) client.actions.define(name, () => { calls.push(name); });
    const dispatch = async (key: string) => { calls.push(key); };
    const disposePage = activate_interactions({ map: client, tree: pageMirror.currentRoot()!, document: "page", dispatch });
    const disposePanel = activate_interactions({ map: client, tree: panelMirror.currentRoot()!, document: "panel", dispatch });
    pageTarget.dispatchEvent(new Event("click"));
    panelTarget.dispatchEvent(new Event("click"));
    assert.deepEqual(calls, ["shared-browser", "save", "local-browser", "save"]);
    replica.dispose();
    let executed = 0;
    const authorityIdentity = internal_livemap_aggregate_authority(authority).hostedPosition().authority;
    const locus = create_locus_fixture({ ...authority_definition_from_fixture_options({ map: authority, ...test_public_projection(authority) }),
      ...authorityIdentity, authorizeFixtureAction: () => false, actions: { save: () => { executed += 1; } } });
    const pair = socket_pair();
    bind_locus_websocket(locus, pair.server);
    const echo = create_recovery_test_driver({ transport: test_echo_transport(pair.client), map: client });
    echo.connect();
    await echo.session.create();
    await echo.completeRecovery();
    const denied = await echo.action("save");
    assert.equal(denied.type, "error");
    assert.equal(executed, 0);
    echo.dispose(); locus.dispose(); disposePanel(); disposePage(); panelMirror.disposeAttachment(); pageMirror.disposeAttachment();
    process.stdout.write("ok - all ownership/kind combinations dispatch and Locus authorization is independent\n");
  }

  {
    const authority = hsonLiveMap.create({ page: { document: "<main <button/>/>", schema: PageSchema } });
    const locus = create_locus_fixture({ ...authority_definitions_from_map_fixture(authority, [
        { name: "page", ownership: "shared" },
        { name: "panel", ownership: "local", initializer: { document: "<aside <button/>/>", schema: PanelSchema } },
      ]), authorizeProjection: ({ requested }) => ({ libraries: requested.libraries, writableDocuments: [] }) });
    const session = await locus.session.create({ libraries: ["page", "panel"] });
    const pair = socket_pair();
    let detach = bind_locus_websocket(locus, pair.server);
    const echo = await hsonLiveMap.echo.create({ now: session.now(), credential: session.credential!, transport: test_echo_transport(pair.client) });
    const beforeCursor = echo.sync.appliedRev;
    const beforeLocusRev = locus.rev;
    const beforeDigest = internal_livemap_aggregate_authority(echo_map_internal(echo)).clientProjection()?.registry.digest;
    add_interaction(echo_map_internal(echo), descriptor("local-only", "panel"));
    assert.deepEqual(ids(echo_map_internal(echo)), ["local-only"]);
    assert.equal(locus.rev, beforeLocusRev);
    assert.equal(echo.sync.appliedRev, beforeCursor);
    assert.equal(internal_livemap_aggregate_authority(echo_map_internal(echo)).clientProjection()?.registry.digest, beforeDigest);
    assert.deepEqual(ids(authority), []);
    const panel = echo.doc.must("panel");
    const reflection = mirror_document(echo_map_internal(echo), "panel");
    const target = reflection.currentRoot()!.find.must.byTag("button").dom.must.el();
    let calls = 0;
    const map = echo_map_internal(echo);
    map.actions.define("run", () => { calls += 1; });
    const dispose = activate_interactions({ map, tree: reflection.currentRoot()!, document: "panel" });
    target.dispatchEvent(new Event("click"));
    echo.disconnect();
    detach();
    await session.update({ libraries: ["page"] });
    await session.update({ libraries: ["page", "panel"] });
    assert.equal(echo.doc.must("panel"), panel);
    assert.deepEqual(ids(echo_map_internal(echo)), ["local-only"]);
    target.dispatchEvent(new Event("click"));
    assert.equal(calls, 2);
    detach = bind_locus_websocket(locus, pair.server);
    echo.connect();
    await until(() => echo.sync.status === "caught_up");
    assert.equal(echo.sync.appliedRev, beforeCursor);
    assert.equal(echo.doc.must("panel"), panel);
    assert.deepEqual(ids(echo_map_internal(echo)), ["local-only"]);
    target.dispatchEvent(new Event("click"));
    assert.equal(calls, 3);
    dispose(); reflection.disposeAttachment(); echo.dispose(); detach(); locus.dispose();
    process.stdout.write("ok - local interactions survive a changed grant at the same authority revision\n");
  }

  {
    const { client, replica } = setup(false, "<aside <button id=\"one\"/> <button id=\"two\"/>/>");
    add_interaction(client, descriptor("moving", "panel"));
    const panel = client.doc.must("panel");
    if (panel.mode !== "document") throw new Error("Expected panel document.");
    const revision = client.rev;
    const seen: Record<string, readonly number[]>[] = [];
    const stop = internal_livemap_aggregate_authority(client).observe(() => seen.push(paths(client)));
    panel.document.content.move({ kind: "path", path: [0, 0, 1, 0, 0, 0] }, 0, 1);
    assert.equal(client.rev, revision + 1);
    assert.deepEqual(paths(client), { moving: [0, 0, 1, 0, 0, 0, 1] });
    assert.deepEqual(seen, [{ moving: [0, 0, 1, 0, 0, 0, 1] }]);
    panel.document.content.remove({ kind: "path", path: [0, 0, 1, 0, 0, 0] }, 1);
    assert.deepEqual(paths(client), {});
    stop(); replica.dispose();
    process.stdout.write("ok - local path move and removal are atomic\n");
  }

  {
    const { client, replica } = setup(false);
    add_interaction(client, descriptor("replaced", "panel"));
    const panel = client.doc.must("panel");
    if (panel.mode !== "document") throw new Error("Expected panel document.");
    const parsed = parse_hson_exact_runtime("<button id=\"replacement\"/>", { allowTopLevelDocumentText: true });
    const bucket = parsed.$_content[0];
    const replacement = is_Node(bucket) ? bucket.$_content[0] : undefined;
    if (!is_Node(replacement)) throw new Error("Expected replacement button.");
    const before = client.rev;
    panel.document.content.replace({ kind: "path", path: [0, 0, 1, 0, 0, 0] }, 0, replacement);
    assert.equal(client.rev, before + 1);
    assert.deepEqual(paths(client), {});
    replica.dispose();
    process.stdout.write("ok - local graph replacement retires established descriptor\n");
  }

  {
    const { client, replica } = setup(false);
    add_interaction(client, descriptor("root-replaced", "panel"));
    const panel = client.doc.must("panel");
    if (panel.mode !== "document") throw new Error("Expected panel document.");
    const parsed = parse_hson_exact_runtime("<aside <button id=\"replacement\"/>/>", { allowTopLevelDocumentText: true });
    const bucket = parsed.$_content[0];
    const replacement = is_Node(bucket) ? bucket.$_content[0] : undefined;
    if (!is_Node(replacement)) throw new Error("Expected replacement root element.");
    const beforeRev = client.rev;
    const beforeCursor = replica.clientProjection()?.revision;
    panel.document.content.replace({ kind: "path", path: [0, 0, 1, 0] }, 0, replacement);
    assert.equal(client.rev, beforeRev + 1);
    assert.equal(replica.clientProjection()?.revision, beforeCursor);
    assert.deepEqual(paths(client), {});
    replica.dispose();
    process.stdout.write("ok - local authored body element replacement retires descriptor atomically\n");
  }
});
