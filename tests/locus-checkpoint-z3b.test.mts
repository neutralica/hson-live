import { HOSTED_MAX_COMMIT_BYTES, encode_hosted_root } from "../src/api/livemap/livemap.hosted.ts";
import { resume_registry_locus } from "../src/api/locus/locus.registry.persistence.ts";
import { INTERACTION_RESERVED_LIBRARY_KEY } from "../src/internal/interaction-storage.ts";
import { require_livemap_library_internal } from "../src/api/livemap/livemap.libraries.js";
import { encode_checkpoint_chunks } from "../src/api/locus/locus.checkpoint-chunks.ts";
import { exact_tagged_payload, invalid_tagged_graphs } from "./helpers/tagged-codec-fixture.mts";
import { canonical_hson_graph_equal } from "../src/core/canonical-hson-equal.ts";
import { locus_map_internal } from "../src/internal/governor-maps.js";
import { resume_locus_fixture, authority_definitions_from_map_fixture, authority_definition_from_fixture_options } from "./helpers/locus-definition-fixture.mts";
import { test_echo_transport } from "./helpers/echo-websocket-transport.mts";
import { bind_locus_websocket } from "../src/api/locus/locus.websocket.ts";
import { create_recovery_test_driver } from "./helpers/replica-driver.mts";
import { client_projection_map } from "./helpers/client-projection.mts";
import assert from "node:assert/strict";
import { Hson, add_interaction, enable_interactions, hsonLiveMap, type HsonSchema, type InteractionDescriptor, type LiveMap } from "../src/index.ts";


import { validate_document_path } from "../src/api/livemap/index.ts";
import type { LocusWebSocketLike } from "../src/types/locus.types.ts";
import type { HsonNode } from "../src/core/types.ts";
import { capture_selected_authority_projection_snapshot } from "../src/api/locus/locus.authority-projection-snapshot.ts";
import { make_locus_hosted_projection_policy, normalize_locus_effective_projection } from "../src/api/locus/locus.projection.ts";
import {
  write_semantic_checkpoint,
  create_persistent_locus_hosted_aggregate_internal,
  load_persistent_locus_hosted_aggregate_internal,
  type LocusHostedAggregatePersistedManifest,
} from "../src/api/locus/locus.aggregate.persistence.ts";
import { internal_livemap_aggregate_authority } from "../src/api/livemap/livemap.internal.ts";
import { MemoryCheckpointAdapter } from "./helpers/memory-checkpoint-adapter.mts";
import { cut8_checkpoint_cases } from "./fixtures/cut8-checkpoint-cases.mts";
import { test } from "node:test";

await test("Checkpoint durability, activation recovery and size boundaries", async () => {
  const Data: HsonSchema = Hson.schema`<hson:schema:data <object <'value' <string>>>>`;
  const Page: HsonSchema = Hson.schema.fromHson(`<schema "hson:schema" type "document" tag "html" content <sequence [<tag "head" content "empty">, <tag "body" content <sequence [<tag "main" content <repeat <tag "item" content "empty">>>]>>]>>` as Parameters<typeof Hson.schema.fromHson>[0]);
  const Buttons: HsonSchema = Hson.schema.fromHson(`<schema "hson:schema" type "document" tag "html" content <sequence [<tag "head" content "empty">, <tag "body" content <sequence [<tag "main" content <repeat <tag "button" content "empty">>>]>>]>>` as Parameters<typeof Hson.schema.fromHson>[0]);

  function socket_pair(): { client: LocusWebSocketLike; server: LocusWebSocketLike; serverSent: string[] } {
    const toServer = new Set<(raw: string) => void>();
    const toClient = new Set<(raw: string) => void>();
    const serverSent: string[] = [];
    return {
      client: { send(raw) { for (const listener of [...toServer]) listener(raw); }, close() {},
        onMessage(listener) { toClient.add(listener); return () => { toClient.delete(listener); }; },
        onClose() { return () => {}; } },
      server: { send(raw) { serverSent.push(raw); for (const listener of [...toClient]) listener(raw); }, close() {},
        onMessage(listener) { toServer.add(listener); return () => { toServer.delete(listener); }; },
        onClose() { return () => {}; } },
      serverSent,
    };
  }
  function make_map() {
    return hsonLiveMap.fromLibraries({ public: { json: { value: "public" }, schema: Data },
      private: { json: { value: "private" }, schema: Data } });
  }
  const libraries = [{ name: "public", ownership: "shared" as const },
    { name: "private", ownership: "private" as const }];

  async function host(adapter: MemoryCheckpointAdapter, logicalMapId: string) {
    return resume_locus_fixture({ ...authority_definition_from_fixture_options({ map: make_map(), persistence: adapter, logicalMapId, libraries, defaultProjection: { libraries: ["public"] } }), authorizeProjection: () => ({ libraries: ["public"] }) });
  }

  function active(adapter: MemoryCheckpointAdapter, id: string): LocusHostedAggregatePersistedManifest {
    const checkpoint = adapter.state(id)?.checkpoint;
    assert.equal(checkpoint?.format, "hson-locus-durable-aggregate-checkpoint");
    if (checkpoint?.format !== "hson-locus-durable-aggregate-checkpoint") throw new Error("Expected a durable aggregate checkpoint.");
    return checkpoint;
  }

  async function case_(name: string, run: () => Promise<void>) {
    await run();
    process.stdout.write(`ok - ${name}\n`);
  }

  await cut8_checkpoint_cases(case_);

  await case_("checkpoint prefix compares semantic Schema identity and retains registry format", async () => {
    const adapter = new MemoryCheckpointAdapter();
    const checkpoint = internal_livemap_aggregate_authority(make_map()).captureSemanticCheckpoint();
    await write_semantic_checkpoint(checkpoint, adapter);
    const presented = { ...checkpoint, registry: { ...checkpoint.registry,
      libraries: checkpoint.registry.libraries.map(entry => ({ ...entry, schema: ` \n${entry.schema}` as typeof entry.schema })) } };
    await assert.doesNotReject(() => write_semantic_checkpoint(presented, adapter));
    await assert.rejects(() => write_semantic_checkpoint({ ...presented,
      registry: { ...presented.registry, format: "wrong" } } as never, adapter), /invalid/i);
  });

  await case_("empty application registry checkpoints the required interaction slot", async () => {
    const adapter = new MemoryCheckpointAdapter();
    const id = "z3b-empty";
    const locus = await resume_locus_fixture({ ...authority_definitions_from_map_fixture(hsonLiveMap.create(), []), persistence: adapter, logicalMapId: id });
    const manifest = active(adapter, id);
    assert.deepEqual(manifest.registry.libraries.map(entry => entry.scope), ["hson-internal"]);
    assert.deepEqual(manifest.chunks.map(entry => entry.part), ["schema", "root"]);
    locus.dispose();
    const restored = await resume_locus_fixture({ ...authority_definitions_from_map_fixture(hsonLiveMap.create(), []), persistence: adapter, logicalMapId: id });
    assert.ok(restored);
    assert.equal(restored.rev, 0);
    assert.deepEqual(locus_map_internal(restored).capture().registry.libraries.map(entry => entry.scope), ["hson-internal"]);
    restored.dispose();
  });

  await case_("restart reapplies deployment local definitions without persisting client state", async () => {
    const adapter = new MemoryCheckpointAdapter();
    const id = "z3b-local-catalog";
    const libraries = [
      { name: "public", ownership: "shared" as const },
      { name: "ui", ownership: "local" as const, initializer: { json: { value: 0 } } },
    ];
    const options = { persistence: adapter, logicalMapId: id, libraries,
      authorizeProjection: ({ requested }: { requested: { libraries: readonly string[] } }) =>
        ({ libraries: requested.libraries }) };
    const locus = await resume_locus_fixture(authority_definition_from_fixture_options({ ...options,
      map: hsonLiveMap.fromLibraries({ public: { json: { value: 1 } } }) }));
    const session = await locus.session.create({ libraries: ["public", "ui"] });
    const pair = socket_pair(); const detach = bind_locus_websocket(locus, pair.server);
    const echo = await hsonLiveMap.echo.create({ now: session.now(), credential: session.credential!, transport: test_echo_transport(pair.client) });
    const ui = echo.data.must("ui");
    if (String(ui.mode) === "document" || ui.source !== "client-local") throw new Error("Expected local data Library.");
    const authorityRev = locus.rev;
    ui.at(["value"]).set(12);
    assert.equal(locus.rev, authorityRev);
    assert.equal(adapter.appendCalls.length, 0);
    await hsonLiveMap.locus.checkpoint(locus);
    const manifest = active(adapter, id);
    assert.deepEqual(manifest.registry.libraries.filter(entry => entry.scope === undefined).map(entry => entry.name), ["public"]);
    assert.equal(JSON.stringify(adapter.state(id)).includes('value 12>'), false);
    echo.dispose(); detach(); locus.dispose();

    const restored = await resume_locus_fixture(authority_definition_from_fixture_options({ ...options,
      map: hsonLiveMap.fromLibraries({ public: { json: { value: 0 } } }) }));
    assert.throws(() => restored.data.must("ui"), /Unknown/i);
    const freshSession = await restored.session.create({ libraries: ["public", "ui"] });
    const freshPair = socket_pair(); const detachFresh = bind_locus_websocket(restored, freshPair.server);
    const fresh = await hsonLiveMap.echo.create({ now: freshSession.now(), credential: freshSession.credential!, transport: test_echo_transport(freshPair.client) });
    const freshUi = fresh.data.must("ui");
    if (String(freshUi.mode) === "document") throw new Error("Expected local data Library.");
    assert.equal(freshUi.snap(["value"]), 0);
    fresh.dispose(); detachFresh(); restored.dispose();

    const conflictAdapter = new MemoryCheckpointAdapter();
    const conflictId = "z3b-restored-local-collision";
    const oldDeployment = await resume_locus_fixture({ ...authority_definitions_from_map_fixture(hsonLiveMap.create(), []), persistence: conflictAdapter, logicalMapId: conflictId });
    await oldDeployment.admit({ "ui": { json: { value: 9 }, access: "private" } });
    await hsonLiveMap.locus.checkpoint(oldDeployment);
    oldDeployment.dispose();
    await assert.rejects(resume_locus_fixture({ ...authority_definitions_from_map_fixture(hsonLiveMap.create(), [
        { name: "ui", ownership: "local", initializer: { json: { value: 0 } } },
      ]), persistence: conflictAdapter, logicalMapId: conflictId }), /collid|catalog|authority|topology/i);
  });

  await case_("presentation-equivalent checkpoint Schema restores with exact chunk checksums", async () => {
    const adapter = new MemoryCheckpointAdapter();
    const id = "z3b-schema-presentation";
    const locus = await host(adapter, id);
    await hsonLiveMap.locus.checkpoint(locus);
    locus.dispose();
    const state = adapter.state(id)!;
    const manifest = active(adapter, id);
    const application = new Set(manifest.registry.libraries.filter(entry => entry.scope === undefined).map(entry => entry.name));
    const chunks = manifest.chunks.map(descriptor => {
      if (descriptor.part !== "schema" || !application.has(descriptor.owner)) return descriptor;
      assert.equal(descriptor.index, 0);
      const replacement = [...encode_checkpoint_chunks(manifest.checkpointId, manifest.rev,
        descriptor.owner, "schema", ` ${Data.toHson()} `)];
      assert.equal(replacement.length, 1);
      adapter.chunks.set(descriptor.id, replacement[0]!.chunk);
      return replacement[0]!.descriptor;
    });
    adapter.seed(id, { ...state, checkpoint: { ...manifest, chunks } });
    const restored = await host(adapter, id);
    assert.equal(locus_map_internal(restored).data.must("public").snap(["value"]), "public");
    restored.dispose();
  });

  await case_("checkpoint chunks exclude runtime QUID identity and restore fresh identity", async () => {
    const adapter = new MemoryCheckpointAdapter();
    const id = "z3b-quid";
    const locus = await host(adapter, id);
    const authority = internal_livemap_aggregate_authority(locus_map_internal(locus));
    const library = authority.libraries()[1];
    if (library === undefined) throw new Error("Expected private Library.");
    const quid = "0000ab123";
    authority.acquireLocalProjectedIdentity(library, [], quid);
    const owner = authority.identityEpoch().owner;
    await hsonLiveMap.locus.checkpoint(locus);
    assert.ok([...adapter.chunks.values()].every((chunk) => !chunk.payload.includes(quid)
      && !chunk.payload.includes("issuedQuids") && !chunk.payload.includes("identityEpoch")));
    locus.dispose();
    const restored = await host(adapter, id);
    const fresh = internal_livemap_aggregate_authority(locus_map_internal(restored));
    assert.notEqual(fresh.identityEpoch().owner, owner);
    assert.equal(fresh.resolveQuid(quid), undefined);
    assert.equal(restored.data.must("private").snap(["value"]), "private");
    restored.dispose();
  });

  await case_("two data and two document libraries retain system interactions and tail lineage", async () => {
    const adapter = new MemoryCheckpointAdapter();
    const map = hsonLiveMap.fromLibraries({
      dataA: { json: { value: "A0" }, schema: Data },
      dataB: { json: { value: "B0" }, schema: Data },
      pageA: { document: "<main <button id=\"one\"/> <button id=\"two\"/>/>", schema: Buttons },
      pageB: { document: "<main/>", schema: Page },
    });
    const id = "z3b-complete";
    internal_livemap_aggregate_authority(map).setInitialHostedAuthority({ logicalMapId: id, incarnationId: "z3b-complete-inc" });
    enable_interactions(map);
    const listener: InteractionDescriptor["listener"] = Object.freeze({ event: "click", target: "element",
      capture: false, once: false, passive: false, missingTarget: "ignore", preventDefault: false,
      stopPropagation: false, stopImmediatePropagation: false });
    add_interaction(map, Object.freeze({ id: "z3b-click", subject: { library: "pageA", path: [0, 0, 1, 0, 0, 0, 1] },
      listener, kind: "browser", key: "run", args: null }));
    const locus = await create_persistent_locus_hosted_aggregate_internal({ map, persistence: adapter });
    await locus.stage((draft) => {
      for (const [name, value] of [["dataA", "A1"], ["dataB", "B1"]] as const) {
        const library = draft.data.must(name);
        if (String(library.mode) === "document") throw new Error("Expected data Library.");
        library.at(["value"]).set(value);
      }
      const page = draft.doc.must("pageB");
      if (!("graph" in page)) throw new Error("Expected document Library.");
      page.graph({ domain: "graph", op: "insert-content", target: { kind: "path", path: validate_document_path([0, 0, 1, 0, 0]) },
        index: 0, content: { $_tag: "_hson_elem", $_content: [{ $_tag: "item", $_content: [] }] } });
    });
    await locus.checkpoint();
    await locus.stage((draft) => {
      const page = draft.doc.must("pageB");
      if (!("graph" in page)) throw new Error("Expected document Library.");
      page.graph({ domain: "graph", op: "replace-content", target: { kind: "path", path: validate_document_path([0, 0, 1, 0, 0, 0]) },
        index: 0, replacement: { $_tag: "item", $_attrs: { title: "continued" }, $_content: [] } });
    });
    assert.ok(JSON.stringify(adapter.state(id)?.commits).includes("lineage"));
    locus.dispose();
    const restored = await load_persistent_locus_hosted_aggregate_internal(id, { persistence: adapter });
    assert.ok(restored);
    assert.equal(restored.rev, 3);
    for (const [name, expected] of [["dataA", "A1"], ["dataB", "B1"]] as const) {
      const selectedName: string = name;
      const library: { root: () => HsonNode } = require_livemap_library_internal(restored.map, selectedName);
      assert.ok(JSON.stringify(library.root()).includes(expected));
    }
    assert.equal(restored.map.doc.must("pageA").mode, "document");
    assert.ok(JSON.stringify(restored.map.doc.must("pageB").root()).includes("continued"));
    const authority = internal_livemap_aggregate_authority(restored.map);
    const system = authority.systemState("@hson/canonical-interactions");
    assert.ok(system);
    assert.ok(JSON.stringify(authority.systemRoot(system)).includes("z3b-click"));
    restored.dispose();
  });

  await case_("preactivation failures preserve old checkpoint and complete tail", async () => {
    for (const phase of ["chunk", "manifest", "activation"] as const) {
      const id = `z3b-fail-${phase}`;
      const adapter = new MemoryCheckpointAdapter();
      const locus = await host(adapter, id);
      const old = active(adapter, id).checkpointId;
      await locus.stage((draft) => { draft.data.must("private").at(["value"]).set("R1"); });
      if (phase === "chunk") adapter.failChunk = new Error("chunk failure");
      if (phase === "manifest") adapter.failManifest = new Error("manifest failure");
      if (phase === "activation") adapter.failActivation = "before";
      await assert.rejects(hsonLiveMap.locus.checkpoint(locus));
      assert.equal(active(adapter, id).checkpointId, old);
      assert.equal(adapter.state(id)?.commits.length, 1);
      await locus.stage((draft) => { draft.data.must("private").at(["value"]).set("R2"); });
      locus.dispose();
      const restored = await host(adapter, id);
      assert.equal(restored.rev, 2);
      assert.equal(restored.data.must("private").snap(["value"]), "R2");
      restored.dispose();
    }
  });

  await case_("uncertain activation reconciles; redundant covered tail survives a pruning crash", async () => {
    const adapter = new MemoryCheckpointAdapter();
    const id = "z3b-activation";
    const locus = await host(adapter, id);
    await locus.stage((draft) => { draft.data.must("private").at(["value"]).set("R1"); });
    adapter.failActivation = "after";
    adapter.failPrune = new Error("crash before cleanup");
    await assert.rejects(hsonLiveMap.locus.checkpoint(locus));
    assert.equal(active(adapter, id).rev, 1);
    assert.equal(adapter.state(id)?.commits.length, 1);
    locus.dispose();
    const restored = await host(adapter, id);
    assert.equal(restored.rev, 1);
    assert.equal(restored.data.must("private").snap(["value"]), "R1");
    restored.dispose();
  });

  await case_("unreconcilable activation outcome closes the authority until reload", async () => {
    class UnreadableActivation extends MemoryCheckpointAdapter {
      fail = false;
      unreadable = false;
      override async activateCheckpoint(logicalMapId: string, expectedCheckpointId: string | undefined, checkpointId: string) {
        await super.activateCheckpoint(logicalMapId, expectedCheckpointId, checkpointId);
        if (this.fail) { this.fail = false; this.unreadable = true; throw new Error("uncertain activation"); }
      }
      override async load(logicalMapId: string) {
        if (this.unreadable) { this.unreadable = false; throw new Error("reconciliation unavailable"); }
        return super.load(logicalMapId);
      }
    }
    const adapter = new UnreadableActivation();
    const id = "z3b-uncertain";
    const locus = await host(adapter, id);
    await locus.stage((draft) => { draft.data.must("private").at(["value"]).set("R1"); });
    adapter.fail = true;
    await assert.rejects(hsonLiveMap.locus.checkpoint(locus), (error: unknown) =>
      typeof error === "object" && error !== null && "code" in error
        && error.code === "LOCUS_PERSISTENCE_CHECKPOINT_UNCERTAIN");
    await assert.rejects(locus.stage((draft) => { draft.data.must("private").at(["value"]).set("R2"); }), /disposed|closed/i);
    const restored = await host(adapter, id);
    assert.equal(restored.rev, 1);
    assert.equal(restored.data.must("private").snap(["value"]), "R1");
    restored.dispose();
  });

  await case_("later commits remain in tail while checkpoint chunks are blocked", async () => {
    const adapter = new MemoryCheckpointAdapter();
    const id = "z3b-concurrent";
    const locus = await host(adapter, id);
    await locus.stage((draft) => { draft.data.must("private").at(["value"]).set("R1"); });
    const paused = adapter.deferChunk();
    const checkpoint = hsonLiveMap.locus.checkpoint(locus);
    await paused.entered;
    await locus.stage((draft) => { draft.data.must("private").at(["value"]).set("R2"); });
    await locus.stage((draft) => { draft.data.must("private").at(["value"]).set("R3"); });
    paused.release();
    await checkpoint;
    assert.equal(active(adapter, id).rev, 1);
    assert.deepEqual(adapter.state(id)?.commits.map((record) => record.commit.rev), [2, 3]);
    locus.dispose();
    const restored = await host(adapter, id);
    assert.equal(restored.rev, 3);
    assert.equal(restored.data.must("private").snap(["value"]), "R3");
    restored.dispose();
  });

  await case_("resume reconstructs topology larger than one Library-add transition", async () => {
    const persistence = new MemoryCheckpointAdapter();
    const config = { persistence, logicalMapId: "large-accepted-topology" };
    const input = Hson.data.fromSource('<label "preserve" count -0>');
    const startup = {
      state: { json: { count: 0 } },
      parts: { parts: { button: {
        kind: "document", document: '<button hson:part event:run/>',
        events: { run: `<hson:event on:click local:run settings:data={${input.toHson()}} <> >` },
      } } },
    } as const;
    const names = Array.from({ length: 6 }, (_, index) => `page${index}`);
    const filler = "x".repeat(2_900_000);
    const initial = await hsonLiveMap.locus.resume(startup, config);
    const aggregate = internal_livemap_aggregate_authority;
    const systemRoot = (map: LiveMap) => {
      const engine = aggregate(map);
      return encode_hosted_root(engine.systemRoot(engine.systemState(INTERACTION_RESERVED_LIBRARY_KEY)!)).payload;
    };
    let expected: string;
    try {
      for (const [index, name] of names.entries()) {
        const content = index % 2 === 0 ? ' <hson-part lib="parts" at="button"/>' : "";
        await initial.admit({ [name]: { document: `<main "${filler}"${content}/>` } });
      }
      expected = systemRoot(locus_map_internal(initial));
      assert.equal(initial.rev, names.length);
    } finally { initial.dispose(); }
    const validTail = persistence.state(config.logicalMapId)!;
    assert.equal(validTail.commits.length, names.length);
    const additions = validTail.commits.map(record => record.commit.topology!.operation);
    const bytes = additions.map(operation => new TextEncoder().encode(operation.libraries[0]!.root.payload).byteLength);
    assert.ok(bytes.every(size => size < 4 * 1_024 * 1_024));
    assert.ok(bytes.reduce((total, size) => total + size, 0) > HOSTED_MAX_COMMIT_BYTES);
    assert.deepEqual(additions.map(operation => operation.interactionAdds !== undefined),
      [true, false, true, false, true, false]);

    const assertRecovered = (map: LiveMap, expectedRevision: number) => {
      assert.equal(map.rev, expectedRevision);
      assert.equal(systemRoot(map), expected);
      for (const name of names) assert.equal(map.doc.must(name).mode, "document");
    };
    const badTail = structuredClone(validTail);
    Reflect.set(badTail.commits[0]!.commit, "prevRev", 1);
    persistence.seed(config.logicalMapId, badTail);
    await assert.rejects(hsonLiveMap.locus.resume(startup, config), { code: "LOCUS_PERSISTED_STATE_INVALID" });
    persistence.seed(config.logicalMapId, validTail);
    const tail = await hsonLiveMap.locus.resume(startup, config);
    try { assertRecovered(locus_map_internal(tail), 6); }
    finally { tail.dispose(); }

    const supplied = hsonLiveMap.fromLibraries(startup), owner = aggregate(supplied);
    const state = supplied.data.state;
    const installed: unknown[] = [], restored: unknown[] = [], commits: number[] = [];
    const observe = (positions: unknown[]) => positions.push([
      supplied.rev, names.map(name => supplied.doc.must(name).mode), systemRoot(supplied),
    ]);
    const stopInstalled = owner.observeAuthorityPosition(() => { observe(installed); }, "installed");
    const stopRestore = owner.observeRestore(() => { observe(restored); });
    const stopCommit = owner.observe(commit => { commits.push(commit.rev); });
    const resumed = await (async () => {
      try {
        return await resume_registry_locus({ ...config, map: supplied,
          libraries: [{ name: "state", ownership: "private" }, { name: "parts", ownership: "private" }] });
      } finally { stopInstalled(); stopRestore(); stopCommit(); }
    })();
    try {
      assert.equal(supplied.data.state, state);
      const observation = [[6, names.map(() => "document"), expected]];
      assert.deepEqual(installed, observation);
      assert.deepEqual(restored, observation);
      assert.deepEqual(commits, []);
      persistence.failPrune = new Error("interrupted after manifest activation");
      await assert.rejects(hsonLiveMap.locus.checkpoint(resumed), { code: "LOCUS_PERSISTENCE_CHECKPOINT_FAILED" });
    } finally { resumed.dispose(); }
    const interrupted = persistence.state(config.logicalMapId)!;
    assert.equal(interrupted.checkpoint.rev, 6);
    assert.equal(interrupted.commits.length, 6);

    const first = interrupted.checkpoint.chunks[0]!;
    const chunk = persistence.chunks.get(first.id)!;
    persistence.chunks.set(first.id, { ...chunk, payload: chunk.payload + "x" });
    await assert.rejects(hsonLiveMap.locus.resume(startup, config), { code: "LOCUS_PERSISTED_STATE_INVALID" });
    persistence.chunks.set(first.id, chunk);
    const afterPruneFailure = await hsonLiveMap.locus.resume(startup, config);
    try {
      assertRecovered(locus_map_internal(afterPruneFailure), 6);
      await afterPruneFailure.stage(stage => stage.data.state.at(["count"]).set(1));
      await hsonLiveMap.locus.checkpoint(afterPruneFailure);
      assert.deepEqual(persistence.state(config.logicalMapId)?.commits, []);
    } finally { afterPruneFailure.dispose(); }

    const compacted = await hsonLiveMap.locus.resume(startup, config);
    try {
      assertRecovered(locus_map_internal(compacted), 7);
      assert.equal(compacted.data.state.snap(["count"]), 1);
      await compacted.admit({ later: { document: "<aside/>" } });
      assert.equal(compacted.rev, 8);
    } finally { compacted.dispose(); }
  });

  await case_("missing and corrupt chunks, bad descriptors, schema and tail gaps fail closed", async () => {
    const adapter = new MemoryCheckpointAdapter();
    const id = "z3b-integrity";
    const locus = await host(adapter, id);
    await hsonLiveMap.locus.checkpoint(locus);
    locus.dispose();
    const valid = adapter.state(id)!;
    const manifest = active(adapter, id);
    const first = manifest.chunks[0]!;
    const original = adapter.chunks.get(first.id)!;
    const expectInvalid = async () => {
      await assert.rejects(() => load_persistent_locus_hosted_aggregate_internal(id, { persistence: adapter }), /invalid/i);
    };
    adapter.chunks.delete(first.id);
    await expectInvalid();
    adapter.chunks.set(first.id, { ...original, payload: `${original.payload}x` });
    await expectInvalid();
    adapter.chunks.set(first.id, { ...original, payload: `${original.payload[0] === "x" ? "y" : "x"}${original.payload.slice(1)}` });
    await expectInvalid();
    adapter.chunks.set(first.id, original);
    const mutateManifest = async (change: (copy: any) => void) => {
      const copy = structuredClone(manifest) as any;
      change(copy);
      adapter.seed(id, { checkpoint: copy, commits: [] });
      await expectInvalid();
      adapter.seed(id, valid);
    };
    await mutateManifest((copy) => { copy.chunks.splice(1, 0, copy.chunks[0]); });
    await mutateManifest((copy) => { [copy.chunks[0], copy.chunks[1]] = [copy.chunks[1], copy.chunks[0]]; });
    await mutateManifest((copy) => { copy.chunks[0].bytes += 1; });
    await mutateManifest((copy) => { copy.chunks[0].sha256 = "0".repeat(64); });
    await mutateManifest((copy) => { copy.chunks[0].owner = "wrong"; });
    await mutateManifest((copy) => { copy.rev += 1; });
    await mutateManifest((copy) => { copy.registry.libraries[0].schemaDigest = "0".repeat(64); });
    const gap = structuredClone(valid) as any;
    gap.commits = [{ format: "hson-locus-durable-aggregate-record", logicalMapId: id,
      incarnationId: manifest.incarnationId, mapKind: "hosted-aggregate", registryDigest: manifest.registryDigest,
      commit: { format: "hson-livemap-durable-commit", authority: { logicalMapId: id,
        incarnationId: manifest.incarnationId }, registryDigest: manifest.registryDigest,
        prevRev: manifest.rev + 1, rev: manifest.rev + 2, operations: [] } }];
    adapter.seed(id, gap);
    await expectInvalid();
  });

  await case_("durable graph tails reject malformed current tagged content without historical fallback", async () => {
    const adapter = new MemoryCheckpointAdapter();
    const id = "z3b-strict-tagged-tail";
    const source = hsonLiveMap.fromLibraries({ page: { document: "<main/>", schema: Hson.schema`<hson:schema:document any>` } });
    const options = authority_definition_from_fixture_options({ map: source, persistence: adapter, logicalMapId: id,
      libraries: [{ name: "page", ownership: "shared" as const }], defaultProjection: { libraries: ["page"] } });
    const locus = await resume_locus_fixture({ ...options, authorizeProjection: () => ({ libraries: ["page"] }) });
    await hsonLiveMap.locus.checkpoint(locus);
    await locus.stage(draft => {
      const page = draft.doc.must("page");
      if (page.mode !== "document") throw new Error("Expected page.");
      page.content.insert({ kind: "path", path: validate_document_path([0,0,1,0]) }, 1, { $_tag: "span", $_content: [] });
    });
    const expected = locus.doc.must("page").root();
    const valid = adapter.state(id)!;
    assert.equal(valid.commits.length, 1);
    locus.dispose();
    for (const invalid of invalid_tagged_graphs) {
      const malformed = { ...valid, commits: valid.commits.map(record => ({ ...record,
        commit: { ...record.commit, operations: record.commit.operations.map(operation => {
          assert.ok(operation.domain !== "document");
          const representation = JSON.parse(operation.payload);
          representation.content = exact_tagged_payload(invalid.value);
          return { ...operation, payload: JSON.stringify(representation) };
        }) } })) };
      adapter.seed(id, malformed);
      await assert.rejects(() => load_persistent_locus_hosted_aggregate_internal(id, { persistence: adapter }), /invalid/i);
      assert.deepEqual(adapter.state(id), malformed);
    }
    adapter.seed(id, valid);
    const recovered = await load_persistent_locus_hosted_aggregate_internal(id, { persistence: adapter });
    assert.ok(recovered);
    assert.equal(canonical_hson_graph_equal(recovered.map.doc.must("page").root(), expected), true);
  });

  await case_("one root above 4 MiB and aggregate above 64 MiB checkpoint and restore", async () => {
    const adapter = new MemoryCheckpointAdapter();
    const count = 16;
    const names = Array.from({ length: count }, (_, index) => `private${index}`);
    const inputs: Record<string, { json: { value: string }; schema: HsonSchema } | { document: string; schema: HsonSchema }> = Object.create(null);
    inputs.public = { json: { value: "tiny" }, schema: Data };
    inputs.page = { document: "<main/>", schema: Page };
    for (const name of names) inputs[name] = { json: { value: "" }, schema: Data };
    const map = hsonLiveMap.fromLibraries(inputs);
    const libraries = [{ name: "public", ownership: "shared" as const },
      { name: "page", ownership: "shared" as const },
      ...names.map((library) => ({ name: library, ownership: "private" as const }))];
    const id = "z3b-large";
    const locus = await resume_locus_fixture({ ...authority_definition_from_fixture_options({ map, persistence: adapter, logicalMapId: id, libraries, defaultProjection: { libraries: ["public", "page"] } }), authorizeProjection: () => ({ libraries: ["public", "page"] }) });
    const authority = internal_livemap_aggregate_authority(locus_map_internal(locus));
    const policy = make_locus_hosted_projection_policy(authority.hostedRegistry(), authority.hostedPosition().authority,
      libraries, { libraries: ["public", "page"] },
      () => ({ libraries: ["public", "page"] }));
    const effective = normalize_locus_effective_projection(policy, { libraries: ["public", "page"] });
    if (effective instanceof Promise) throw new Error("Expected synchronous projection policy.");
    const initialProjection = capture_selected_authority_projection_snapshot(locus_map_internal(locus), effective);
    const clientMap = client_projection_map({ authority: initialProjection, local: {} });
    const value = "x".repeat(4 * 1024 * 1024 + 512 * 1024);
    for (const name of names) await locus.stage((draft) => {
      const library = draft.data.must(name);
      if (String(library.mode) === "document") throw new Error("Expected data Library.");
      library.at(["value"]).set(value);
    });
    assert.ok(names.length * value.length > 64 * 1024 * 1024);
    assert.throws(() => internal_livemap_aggregate_authority(locus_map_internal(locus)).captureHosted(), /bound|limit|payload/i);
    await hsonLiveMap.locus.checkpoint(locus);
    const manifest = active(adapter, id);
    assert.equal(manifest.rev, count);
    assert.ok(manifest.chunks.length > count);
    assert.ok(manifest.chunks.every((entry) => entry.bytes <= 1024 * 1024));
    assert.ok([...adapter.chunks.values()].every((entry) => !entry.payload.includes("issuedQuids")));
    locus.dispose();
    const restoredMap = hsonLiveMap.fromLibraries(inputs);
    const restored = await resume_locus_fixture({ ...authority_definition_from_fixture_options({ map: restoredMap, persistence: adapter, logicalMapId: id, libraries, defaultProjection: { libraries: ["public", "page"] } }), authorizeProjection: () => ({ libraries: ["public", "page"] }) });
    assert.equal(restored.rev, count);
    assert.notEqual(locus_map_internal(restored), restoredMap);
    for (const name of names) {
      const library = restored.data.must(name);
      if (!("snap" in library)) throw new Error("Expected data Library.");
      assert.equal(library.snap(["value"]), value);
    }
    const publicLibrary = restored.data.must("public");
    if (!("snap" in publicLibrary)) throw new Error("Expected public data Library.");
    assert.equal(publicLibrary.snap(["value"]), "tiny");
    const pair = socket_pair();
    bind_locus_websocket(restored, pair.server);
    const client = create_recovery_test_driver({ transport: test_echo_transport(pair.client), map: clientMap });
    client.connect();
    await client.session.create();
    await client.completeRecovery();
    assert.ok(pair.serverSent.some(raw => JSON.parse(raw).type === "recovery-snapshot"));
    const sessionId = client.session.sessionId;
    assert.ok(sessionId);
    const cut = restored.session.get(sessionId)!.now({ html: "page" });
    assert.ok(cut.html.length > 0);
    assert.ok(JSON.stringify(cut.libs).length < 1024 * 1024);
    assert.equal(pair.serverSent.join("\n").includes(value.slice(0, 1024)), false);
    client.dispose();
    restored.dispose();
  });

  process.stdout.write("Z3B checkpoint acceptance passed.\n");
});
