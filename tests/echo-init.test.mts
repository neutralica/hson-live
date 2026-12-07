import { HsonSchema as SchemaHandle } from "../src/api/schema/hson-schema.js";
import { create_locus_fixture } from "./helpers/locus-definition-fixture.mts";
import { sha256_sync } from "../src/core/sha256-sync.ts";
import { echo_map_internal } from "../src/internal/governor-maps.js";
import { locus_map_internal } from "../src/internal/governor-maps.js";
import { authority_definitions_from_catalog_fixture, authority_definitions_from_map_fixture, authority_definition_from_fixture_options } from "./helpers/locus-definition-fixture.mts";
import { test_echo_transport } from "./helpers/echo-websocket-transport.mts";
import { bind_locus_websocket } from "../src/api/locus/locus.websocket.ts";
import assert from "node:assert/strict";
import { Hson, add_interaction, decode_ssr_bootstrap, enable_interactions, encode_ssr_bootstrap, hsonLiveMap, type InteractionDescriptor, type Locus, type LocusWebSocketLike } from "../src/index.ts";
import type { LocusRegistryOptions } from "../src/types/locus.core.types.ts";
import { create_registry_locus_internal } from "../src/api/locus/locus.registry.ts";
import { encode_hosted_root } from "../src/api/livemap/livemap.hosted.ts";
import { parse_hson_exact_runtime } from "../src/internal/exact-runtime-hson-codec.ts";
import { admit_locus_session_now, install_client_local_initializers_internal, locus_local_initializer_digest, make_locus_application_catalog } from "../src/api/locus/locus.local-initializer.ts";
import { prepare_echo_replica_internal } from "../src/api/echo/echo.receiving-replica.ts";
import type { EchoAttachmentEvent, EchoCancellationSignal, EchoFiniteOperationRequest, EchoReplicaTransport,
  EchoSynchronizationObserver, EchoSynchronizationRequest } from "../src/types/echo.transport.types.ts";
import { test } from "node:test";

await test("Echo admits and transports initial state, preserving ownership and CSS", async () => {
  function socket_pair() {
    const toServer = new Set<(raw: string) => void>();
    const toClient = new Set<(raw: string) => void>();
    const closeClient = new Set<(code?: number, reason?: string) => void>();
    const closeServer = new Set<() => void>();
    let reopen: (() => void) | undefined;
    const held: string[] = [];
    let holdCaughtUp = false;
    let actionFrames = 0;
    let snapshotFrames = 0;
    const client = {
      send(raw: string) {
        if (JSON.parse(raw).type === "action") actionFrames++;
        for (const listener of [...toServer]) listener(raw);
      },
      close() { for (const listener of [...closeServer]) listener(); },
      onMessage(listener: (raw: string) => void) { toClient.add(listener); return () => { toClient.delete(listener); }; },
      onClose(listener: (code?: number, reason?: string) => void) {
        closeClient.add(listener); return () => { closeClient.delete(listener); };
      },
    };
    const server: LocusWebSocketLike = {
      send(raw) {
        const type = JSON.parse(raw).type;
        if (type === "recovery-snapshot") snapshotFrames++;
        if (holdCaughtUp && type === "recovery-caught-up") { held.push(raw); return; }
        for (const listener of [...toClient]) listener(raw);
      },
      close(code, reason) {
        for (const listener of [...closeServer]) listener();
        for (const listener of [...closeClient]) listener(code, reason);
        if (reason === "LOCUS_SYNC_GRANT_CHANGED" || reason === "LOCUS_SYNC_FEED_REPLACED") reopen?.();
      },
      onMessage(listener) { toServer.add(listener); return () => { toServer.delete(listener); }; },
      onClose(listener) { closeServer.add(listener); return () => { closeServer.delete(listener); }; },
    };
    const bind = (locus: Parameters<typeof bind_locus_websocket>[0],
      context?: Parameters<typeof bind_locus_websocket>[2]): (() => void) => {
      let detach = bind_locus_websocket(locus, server, context);
      const bindSuccessor = () => { detach = bind_locus_websocket(locus, server, context); };
      reopen = bindSuccessor;
      return () => {
        if (reopen === bindSuccessor) reopen = undefined;
        detach();
      };
    };
    return { client, bind, clientListenerCount: () => toClient.size,
      actionFrames: () => actionFrames,
      snapshotFrames: () => snapshotFrames,
      holdCaughtUp: () => { holdCaughtUp = true; },
      releaseCaughtUp: () => {
        holdCaughtUp = false;
        for (const raw of held.splice(0)) for (const listener of [...toClient]) listener(raw);
      } };
  }

  async function until(predicate: () => boolean): Promise<void> {
    for (let attempt = 0; attempt < 100; attempt++) {
      if (predicate()) return;
      await new Promise((resolve) => setTimeout(resolve, 1));
    }
    assert.fail("Expected asynchronous replica lifecycle transition.");
  }

  for (const advance of [false, true]) {
    const map = hsonLiveMap.create({ state: { json: { value: 0 } } });
    const options: LocusRegistryOptions<typeof map> = {
      map,
      libraries: [{ name: "state", ownership: "shared" as const }],
      defaultProjection: { libraries: ["state"] },
      authorizeProjection: () => ({ libraries: ["state"] }),
    };
    const locus = create_locus_fixture(authority_definition_from_fixture_options(options));
    const session = await locus.session.create({ libraries: ["state"] });
    const cut = session.now();
    if (advance) await locus.stage((draft) => {
      const state = draft.data.must("state");

      state.at(["value"]).set(1);
    });
    const pair = socket_pair();
    let detach = pair.bind(locus);
    if (!advance) {
      await assert.rejects(hsonLiveMap.echo.create({ now: { ...cut, libs: { ...cut.libs, projectionDigest: "0".repeat(64) } },
        credential: session.credential!, transport: test_echo_transport(pair.client) }), /digest|projection/i);
      assert.equal(pair.clientListenerCount(), 0, "invalid cut does not install transport listeners");
      const ahead = socket_pair();
      const detachAhead = ahead.bind(locus);
      await assert.rejects(hsonLiveMap.echo.create({ now: { ...cut, libs: { ...cut.libs, revision: cut.libs.revision + 1 } },
        credential: session.credential!, transport: test_echo_transport(ahead.client) }), /ahead|synchronization/i);
      assert.equal(ahead.clientListenerCount(), 0, "failed synchronization releases transport listeners");
      detachAhead(); // The deterministic fixture has no physical close notification.
      const retained = locus.session.debug().sessions[0]!;
      assert.equal(retained.state, "disconnected", "failed establishment detaches the authority session");
      assert.equal(retained.transportAttached, false);
      assert.equal(retained.resumable, true);
      assert.ok(retained.expiresAt);
    }
    const echo = await hsonLiveMap.echo.create({ now: cut, credential: session.credential!, transport: test_echo_transport(pair.client) });
    assert.equal(echo.session.status, "attached");
    assert.equal(echo.sync.status, "caught_up");
    assert.equal(pair.snapshotFrames(), advance ? 1 : 0);
    assert.equal(echo.sync.appliedRev, locus.rev);
    assert.equal(echo.session.credential, session.credential);
    const state = echo.data.must("state");
    if (String(state.mode) === "document") throw new Error("Expected a data library.");
    assert.equal(state.snap(["value"]), advance ? 1 : 0);
    assert.equal("set" in state.at(["value"]), false, "projected data has no direct setter");
    echo.dispose();
    assert.equal(echo.session.credential, undefined);
    assert.equal(echo.sync.status, "disposed");
    assert.equal(echo.sync.debug().status, "disposed");
    assert.equal(pair.clientListenerCount(), 0);
    detach(); locus.dispose();
  }

  {
    const map = hsonLiveMap.create({ state: { json: { value: 0 } } });
    const locus = create_locus_fixture({ ...authority_definitions_from_map_fixture(map, [{ name: "state", ownership: "shared" }]), defaultProjection: { libraries: ["state"] }, authorizeProjection: () => ({ libraries: ["state"] }) });
    const session = await locus.session.create({ libraries: ["state"] });
    const pair = socket_pair();
    const detach = pair.bind(locus);
    const transport = test_echo_transport(pair.client);
    const echo = await hsonLiveMap.echo.create({ now: session.now(), credential: session.credential!, transport });
    assert.equal(echo.sync.status, "caught_up");
    transport.dispose();
    assert.notEqual(echo.sync.status, "caught_up", "terminal transport disposal invalidates replica readiness");
    assert.notEqual(echo.session.status, "attached", "terminal transport disposal invalidates attachment observation");
    await assert.rejects(echo.action("unavailable"), /disconnect|unavailable/i);
    echo.dispose(); detach(); locus.dispose();
  }

  {
    const map = hsonLiveMap.create({ state: { json: { value: 0 } } });
    const locus = create_locus_fixture({ ...authority_definitions_from_map_fixture(map, [{ name: "state", ownership: "shared" }]), defaultProjection: { libraries: ["state"] }, authorizeProjection: () => ({ libraries: ["state"] }) });
    const session = await locus.session.create({ libraries: ["state"] });
    let opening = false;
    let openingAborted = false;
    const transport: EchoReplicaTransport = Object.freeze({
      operations: Object.freeze({ async submit(request: EchoFiniteOperationRequest) {
        if (request.type !== "session-attach") throw new Error("Unexpected finite request.");
        return Object.freeze({ kind: "response" as const, outcome: Object.freeze({ type: "session-attached" as const,
          id: request.id, sessionId: "pending-open-session", epoch: 1,
          logicalMapId: locus.logicalMapId, incarnationId: locus.incarnationId }) });
      } }),
      attachment: Object.freeze({ observe(listener: (event: EchoAttachmentEvent) => void) { listener({ kind: "available" }); return () => {}; } }),
      synchronization: Object.freeze({ open(_request: EchoSynchronizationRequest, _observer: EchoSynchronizationObserver,
        options?: Readonly<{ signal?: EchoCancellationSignal }>) {
        opening = true;
        return new Promise<never>((_resolve, reject) => {
          options?.signal?.addEventListener("abort", () => { openingAborted = true; reject(new Error("Opening aborted.")); }, { once: true });
        });
      } }),
    });
    const prepared = prepare_echo_replica_internal({ now: session.now(), credential: session.credential!, transport });
    await prepared.attach();
    const completing = prepared.complete();
    void completing.catch(() => {});
    await until(() => opening);
    prepared.echo.dispose();
    assert.equal(openingAborted, true, "Echo disposal aborts a pending synchronization open");
    await assert.rejects(completing);
    locus.dispose();
  }

  // Content equality does not establish the retained session that produced now().
  {
    const LocalSchema = Hson.schema`<hson:schema:data <object <'value' <number>>>>`;
    const map = hsonLiveMap.create({ state: { json: { value: 0 } } });
    const locus = create_registry_locus_internal({ map, libraries: [
      { name: "state", ownership: "shared" },
      { name: "ui", ownership: "local", initializer: { json: { value: 0 }, schema: LocalSchema } },
    ], authorizeProjection: ({ requested }) => ({ libraries: requested.libraries }) }).locus;
    const a = await locus.session.create({ libraries: ["state", "ui"] });
    const b = await locus.session.create({ libraries: ["state", "ui"] });
    assert.deepEqual(a.now().libs, b.now().libs);
    assert.deepEqual(a.now().local, b.now().local);
    assert.equal(a.now().initializerDigest, b.now().initializerDigest);
    assert.notEqual(a.now().sessionBinding, b.now().sessionBinding);
    assert.notEqual(a.now().sessionBinding, a.credential);
    const bindingA = a.now().sessionBinding;
    const mixedPair = socket_pair(); const detachMixed = mixedPair.bind(locus);
    await assert.rejects(hsonLiveMap.echo.create({ now: a.now(), credential: b.credential!, transport: test_echo_transport(mixedPair.client) }),
      /binding|session/i);
    detachMixed();
    const c = await locus.session.create({ libraries: ["state"] });
    const differentPair = socket_pair(); const detachDifferent = differentPair.bind(locus);
    await assert.rejects(hsonLiveMap.echo.create({ now: a.now(), credential: c.credential!, transport: test_echo_transport(differentPair.client) }),
      /binding|session|initializer|projection/i);
    detachDifferent();
    const validPair = socket_pair(); let detachValid = validPair.bind(locus);
    const valid = await hsonLiveMap.echo.create({ now: a.now(), credential: a.credential!, transport: test_echo_transport(validPair.client) });
    assert.equal(valid.sync.status, "caught_up");
    const secondPair = socket_pair(); let detachSecond = secondPair.bind(locus);
    const second = await hsonLiveMap.echo.create({ now: b.now(), credential: b.credential!, transport: test_echo_transport(secondPair.client) });
    const localA = valid.data.must("ui"); const localB = second.data.must("ui");
    if (String(localA.mode) === "document" || String(localB.mode) === "document"
      || localA.source !== "client-local" || localB.source !== "client-local") throw new Error("Expected local data Libraries.");
    const beforeLocal = locus.rev;
    const heldDraft = localA.at(["value"]);
    heldDraft.set(12);
    localB.at(["value"]).set(20);
    assert.equal(localA.snap(["value"]), 12);
    assert.equal(localB.snap(["value"]), 20);
    assert.equal(locus.rev, beforeLocal);
    assert.equal(a.now().local[0]!.root.payload.includes("value 0>"), true);
    valid.disconnect(); second.disconnect();
    detachValid(); detachSecond();
    await locus.stage((draft) => {
      const state = draft.data.must("state");
      state.at(["value"]).set(1);
    });
    detachValid = validPair.bind(locus);
    detachSecond = secondPair.bind(locus);
    valid.connect(); second.connect();
    await until(() => valid.sync.status === "caught_up" && second.sync.status === "caught_up");
    assert.equal(validPair.snapshotFrames(), 1);
    assert.equal(secondPair.snapshotFrames(), 1);
    assert.equal(localA.snap(["value"]), 12);
    assert.equal(heldDraft.snap(), 12);
    assert.throws(() => heldDraft.set("invalid"));
    heldDraft.set(13);
    assert.equal(localA.snap(["value"]), 13);
    assert.equal(localB.snap(["value"]), 20);
    assert.equal(a.now().sessionBinding, bindingA, "reattachment retains logical session provenance");
    assert.equal(a.now().local[0]!.root.payload.includes("value 0>"), true);
    valid.dispose(); second.dispose(); detachValid(); detachSecond(); locus.dispose();
  }

  // Ordinary hosted startup and later authorized cuts accept only local Data seeds.
  {
    const Draft = Hson.schema`<hson:schema:data <object <'value' <number>>>>`;
    const locus = hsonLiveMap.locus.create({
      page: { document: '<main title="before"/>', access: "shared" },
      withdrawn: { document: "<article/>", access: "shared" },
    }, {
      local: [
        { name: "draft", initializer: { json: { value: 0 }, schema: Draft } },
        { name: "panel", initializer: { document: "<aside/>", stylesheet: "aside{color:red}" } },
        { name: "templates", initializer: { parts: { card: { kind: "document", document: "<aside hson:part/>" } } } },
      ],
      authorizeProjection: ({ requested }) => ({ libraries: requested.libraries }),
    });
    try {
      for (const seed of ["panel", "templates"]) {
        const session = await locus.session.create({ libraries: ["page", seed] });
        const pair = socket_pair(), transport = test_echo_transport(pair.client);
        assert.throws(() => prepare_echo_replica_internal({ now: session.now(), credential: session.credential!, transport }),
          /require local Data seeds/);
        assert.equal(pair.clientListenerCount(), 0, "Unsupported seed rejects before transport ownership");
        session.revoke();
      }

      for (const change of ["connected", "same-scope", "contracted"] as const) {
        const reconnect = change !== "connected";
        const libraries = change === "contracted" ? ["page", "draft", "withdrawn"] : ["page", "draft"];
        const session = await locus.session.create({ libraries });
        const pair = socket_pair();
        let detach = pair.bind(locus);
        const prepared = prepare_echo_replica_internal({
          now: session.now(), credential: session.credential!, transport: test_echo_transport(pair.client),
        });
        const { echo, map } = prepared;
        try {
          await prepared.attach();
          await prepared.complete();
          const draft = map.data.must("draft").at(["value"]);
          draft.set(23);
          const before = map.capture();
          const previousAuthorityRevision = echo.sync.appliedRev;
          if (reconnect) {
            echo.disconnect();
            detach();
            await locus.stage(writer => writer.doc.must("page").at([]).asElement().attrs.set("title", "unreceived"));
          }
          await session.update({ libraries: ["page", "draft", reconnect ? "templates" : "panel"] });
          if (reconnect) {
            detach = pair.bind(locus);
            echo.connect();
            await assert.rejects(echo.session.reattach(), /require local Data seeds/);
            assert.equal(pair.snapshotFrames(), 1, "An unsupported seed can arrive in a recovery snapshot");
          }
          await until(() => echo.sync.failure?.message.includes("require local Data seeds") === true);
          if (change === "same-scope") {
            assert.deepEqual(map.capture(), before, "The rejected snapshot does not partially replace the installed cut");
          } else {
            assert.throws(() => map.doc.must("page"), /unknown/i,
              "Failed recovery after grant invalidation retires the previous authority projection");
            assert.throws(() => map.doc.must("withdrawn"), /unknown/i);
            assert.deepEqual(map.capture().libraries,
              before.libraries.filter(library => library.name !== "page" && library.name !== "withdrawn"));
          }
          assert.equal(echo.sync.appliedRev, previousAuthorityRevision);
          assert.equal(draft.snap(), 23);
        } finally { echo.dispose(); detach(); session.revoke(); }
      }
    } finally { locus.dispose(); }
  }

  // A shared Part grant is valid for explicit Echo. Ordinary delivery only receives assembled content.
  {
    const Markup = "<aside hson:part/>";
    const Draft = Hson.schema`<hson:schema:data <object <'value' <number>>>>`;
    const locus = hsonLiveMap.locus.create({
      page: { document: "<main/>", access: "shared" },
      catalog: { parts: { row: { kind: "document", document: Markup } }, access: "shared" },
      literal: { json: { value: Markup }, access: "shared" },
      withdrawn: { document: "<article/>", access: "shared" },
    }, {
      local: [{ name: "draft", initializer: { json: { value: 0 }, schema: Draft } }],
      authorizeProjection: ({ requested }) => ({ libraries: requested.libraries }),
    });
    const unsupported = /Governed Part projections require Echo.create/;
    try {
      const initial = await locus.session.create({ libraries: ["page", "catalog"] });
      const first = socket_pair();
      const firstTransport = test_echo_transport(first.client);
      assert.throws(() => prepare_echo_replica_internal({
        now: initial.now(), credential: initial.credential!, transport: firstTransport,
      }), unsupported);
      assert.equal(first.clientListenerCount(), 0);
      const detachFirst = first.bind(locus);
      try {
        const full = await hsonLiveMap.echo.create({ now: initial.now(), credential: initial.credential!, transport: firstTransport });
        try { assert.equal(full.parts.must("catalog").snap(["row", "document"]), Markup); }
        finally { full.dispose(); }
      } finally { detachFirst(); initial.revoke(); }

      for (const reconnect of [false, true]) {
        const initialLibraries = ["page", "literal", "draft", ...(reconnect ? ["withdrawn"] : [])];
        const session = await locus.session.create({ libraries: initialLibraries });
        const pair = socket_pair();
        let detach = pair.bind(locus);
        const prepared = prepare_echo_replica_internal({
          now: session.now(), credential: session.credential!, transport: test_echo_transport(pair.client),
        });
        const { echo, map } = prepared;
        try {
          await prepared.attach();
          await prepared.complete();
          assert.equal(map.data.must("literal").snap(["value"]), Markup);
          const draft = map.data.must("draft").at(["value"]);
          draft.set(23);
          const before = map.capture();
          const rev = echo.sync.appliedRev;
          if (reconnect) {
            echo.disconnect();
            detach();
          }
          await session.update({ libraries: ["page", "literal", "draft", "catalog"] });
          if (reconnect) {
            detach = pair.bind(locus);
            echo.connect();
            await assert.rejects(echo.session.reattach(), unsupported);
            assert.equal(pair.snapshotFrames(), 1);
          }
          await until(() => unsupported.test(echo.sync.failure?.message ?? ""));
          assert.throws(() => map.parts.must("catalog"), /unknown/i);
          assert.equal(echo.sync.appliedRev, rev);
          assert.equal(draft.snap(), 23);
          assert.equal(map.data.must("draft").schema.get().toHson(), Draft.toHson());
          assert.throws(() => draft.set("invalid"));
          if (reconnect) {
            assert.throws(() => map.doc.must("withdrawn"), /unknown/i);
            assert.throws(() => map.doc.must("page"), /unknown/i);
            assert.throws(() => map.data.must("literal"), /unknown/i);
          } else {
            assert.deepEqual(map.capture(), before, "Rejected expansion cannot change the current cut");
          }
        } finally { echo.dispose(); detach(); session.revoke(); }
      }
    } finally { locus.dispose(); }
  }

  // A transferred root is only structurally admitted. Equal revision and scope
  // cannot establish that its contents were the authority's contents.
  {
    const map = hsonLiveMap.create({ state: { json: { value: 0 } } });
    const locus = create_locus_fixture({ ...authority_definitions_from_map_fixture(map, [{ name: "state", ownership: "shared" }]), authorizeProjection: () => ({ libraries: ["state"] }) });
    const session = await locus.session.create({ libraries: ["state"] });
    const cut = session.now();
    const forged = { ...cut, libs: { ...cut.libs, libraries: cut.libs.libraries.map((entry) => ({
      ...entry, root: { ...entry.root, payload: entry.root.payload.replace('value 0>', 'value 99>') },
    })) } };
    assert.notEqual(forged.libs.libraries[0]!.root.payload, cut.libs.libraries[0]!.root.payload);
    const pair = socket_pair(); const detach = pair.bind(locus);
    const echo = await hsonLiveMap.echo.create({ now: forged, credential: session.credential!, transport: test_echo_transport(pair.client) });
    assert.equal(pair.snapshotFrames(), 1);
    const state = echo.data.must("state");
    if (String(state.mode) === "document") throw new Error("Expected data.");
    assert.equal(state.snap(["value"]), 0);
    echo.dispose(); detach(); locus.dispose();
  }

  // A valid CSS value is also mutable projected state, even with an unchanged contract.
  {
    const map = hsonLiveMap.create({ page: { document: "<main/>" } });
    map.doc.must("page").css.sel("main").set.color("red");
    const locus = create_locus_fixture({ ...authority_definitions_from_map_fixture(map, [{ name: "page", ownership: "shared" }]),
      authorizeProjection: () => ({ libraries: ["page"], writableDocuments: ["page"] }) });
    const session = await locus.session.create({ libraries: ["page"] });
    const cut = session.now();
    const forged = { ...cut, libs: { ...cut.libs, libraries: cut.libs.libraries.map((entry) => entry.css === undefined
      ? entry : { ...entry, css: { ...entry.css, entries: entry.css.entries.map(rule => rule.kind === "rule" ? {
        ...rule, declarations: rule.declarations.map(([name, value]): readonly [string, string] =>
          [name, value === "red" ? "blue" : value]),
      } : rule) } }) } };
    const pair = socket_pair(); const detach = pair.bind(locus);
    const echo = await hsonLiveMap.echo.create({ now: forged, credential: session.credential!, transport: test_echo_transport(pair.client) });
    assert.equal(pair.snapshotFrames(), 1);
    const projectedPage = echo.doc.must("page");
    if (projectedPage.mode !== "document" || projectedPage.source !== "authority-projected")
      throw new Error("Expected projected document.");
    assert.equal(projectedPage.css.snapshot(), map.doc.must("page").css.snapshot());
    const beforeHostedCss = echo.rev;
    await projectedPage.css.stylesheet("main { color: blue; }");
    assert.match(projectedPage.css.snapshot(), /blue/);
    assert.equal(echo.rev, beforeHostedCss + 1);
    assert.equal(echo.sync.appliedRev, locus.rev);
    await projectedPage.css({ domain: "css", kind: "clear-all" });
    assert.equal(projectedPage.css.snapshot(), "");
    await projectedPage.at([1, 0]).asElement()!.attrs.set("title", "governed");
    assert.equal(projectedPage.at([1, 0]).asElement()!.attrs.get("title"), "governed");
    await projectedPage.at([1, 0]).asElement()!.insert(0, { $_tag: "p", $_content: [] });
    await projectedPage.at([1, 0, 0]).replace({ $_tag: "p", $_attrs: { title: "replaced" }, $_content: [] });
    assert.equal(projectedPage.at([1, 0, 0]).asElement()!.attrs.get("title"), "replaced");
    await projectedPage.at([1, 0, 0]).delete();
    echo.dispose(); detach(); locus.dispose();
  }

  // Authorized interaction state is part of content convergence, not the scope digest.
  {
    const map = hsonLiveMap.create({ page: { document: "<main <button/>/>" } });
    enable_interactions(map);
    const emptyMap = hsonLiveMap.create({ page: { document: "<main <button/>/>" } });
    enable_interactions(emptyMap);
    const emptyLocus = create_locus_fixture({ ...authority_definitions_from_map_fixture(emptyMap, [{ name: "page", ownership: "shared" }]), authorizeProjection: () => ({ libraries: ["page"], systemFeatures: ["interactions"] }) });
    const emptySession = await emptyLocus.session.create({ libraries: ["page"], systemFeatures: ["interactions"] });
    const emptySystem = emptySession.now().libs.system;
    const descriptor: InteractionDescriptor = Object.freeze({
      id: "save-click",
      subject: Object.freeze({ library: "page", path: [0, 0, 1, 0, 0, 0, 0] }),
      kind: "locus",
      key: "save",
      payload: Hson.data.from({ value: 1 }),
      listener: Object.freeze({ event: "click", target: "element", capture: false, once: false,
        passive: false, missingTarget: "throw", preventDefault: false, stopPropagation: false,
        stopImmediatePropagation: false }),
    });
    add_interaction(map, descriptor);
    const locus = create_locus_fixture({ ...authority_definitions_from_map_fixture(map, [{ name: "page", ownership: "shared" }]), authorizeProjection: () => ({ libraries: ["page"], systemFeatures: ["interactions"] }) });
    const session = await locus.session.create({ libraries: ["page"], systemFeatures: ["interactions"] });
    const current = session.now();
    assert.notDeepEqual(current.libs.system, emptySystem);
    const mixed = { ...current, libs: { ...current.libs, system: emptySystem } };
    const pair = socket_pair(); const detach = pair.bind(locus);
    const echo = await hsonLiveMap.echo.create({ now: mixed, credential: session.credential!, transport: test_echo_transport(pair.client) });
    assert.equal(pair.snapshotFrames(), 1);
    assert.equal(echo.sync.status, "caught_up");
    echo.dispose(); detach(); locus.dispose(); emptyLocus.dispose();
  }

  // A reconnect can confirm the installed cut or must replace it at the
  // present position. Recovery is automatic and Actions wait for the cut.
  for (const mutate of [false, true]) {
    const map = hsonLiveMap.create({ state: { json: { value: 0 } } });
    const options: LocusRegistryOptions<typeof map> = { map, libraries: [{ name: "state", ownership: "shared" }],
      authorizeProjection: () => ({ libraries: ["state"] }) };
    const locus = create_locus_fixture(authority_definition_from_fixture_options(options));
    const session = await locus.session.create({ libraries: ["state"] });
    const pair = socket_pair(); let detach = pair.bind(locus);
    const echo = await hsonLiveMap.echo.create({ now: session.now(), credential: session.credential!, transport: test_echo_transport(pair.client) });
    echo.disconnect();
    detach();
    assert.equal(locus.session.debug().sessions[0]!.state, "disconnected");
    assert.equal(locus.session.debug().sessions[0]!.transportAttached, false);
    if (mutate) await locus.stage((draft) => {
      const state = draft.data.must("state");
      state.at(["value"]).set(1);
    });
    pair.holdCaughtUp();
    detach = pair.bind(locus);
    echo.connect(); echo.connect();
    await until(() => echo.session.status === "attached");
    assert.equal(echo.sync.status, "syncing");
    const sent = pair.actionFrames();
    await assert.rejects(echo.action("any" as never), /disconnect/i);
    assert.equal(pair.actionFrames(), sent, "action must not send before synchronization completes");
    pair.releaseCaughtUp();
    await until(() => echo.sync.status === "caught_up");
    assert.equal(pair.snapshotFrames(), mutate ? 1 : 0);
    assert.equal(locus.session.debug().reattachmentCount, 2, "one initial attach and one reconnect attach");
    echo.dispose(); detach(); locus.dispose();
  }

  for (const outcome of ["disposed", "rejected"] as const) {
    const map = hsonLiveMap.create({ state: { json: { value: 0 } } });
    const locus = create_locus_fixture({ ...authority_definitions_from_map_fixture(map, [{ name: "state", ownership: "shared" }]), authorizeProjection: () => ({ libraries: ["state"] }) });
    const session = await locus.session.create({ libraries: ["state"] });
    const pair = socket_pair(); let detach = pair.bind(locus);
    const echo = await hsonLiveMap.echo.create({ now: session.now(), credential: session.credential!, transport: test_echo_transport(pair.client) });
    echo.disconnect();
    detach();
    if (outcome === "rejected") {
      session.revoke();
      detach = pair.bind(locus);
      echo.connect();
      await until(() => echo.sync.status === "failed");
      assert.ok(echo.sync.failure);
      assert.equal(echo.sync.debug().status, "failed");
    } else {
      pair.holdCaughtUp();
      detach = pair.bind(locus);
      echo.connect();
      await until(() => echo.sync.status === "syncing");
      echo.dispose();
      pair.releaseCaughtUp();
      assert.equal(echo.sync.status, "disposed");
      assert.equal(echo.sync.debug().status, "disposed");
      assert.equal(echo.session.credential, undefined);
    }
    echo.dispose(); detach(); locus.dispose();
  }

  // Both transport listener installations roll back atomically.
  for (const stage of ["message", "close"] as const) {
    const map = hsonLiveMap.create({ state: { json: { value: 0 } } });
    const locus = create_locus_fixture({ ...authority_definitions_from_map_fixture(map, [{ name: "state", ownership: "shared" }]), authorizeProjection: () => ({ libraries: ["state"] }) });
    const session = await locus.session.create({ libraries: ["state"] });
    const beforeAttachment = locus.session.debug().sessions[0]!;
    const pair = socket_pair(); const detach = pair.bind(locus);
    let fail = true;
    const socket: LocusWebSocketLike = {
      ...pair.client,
      onMessage(listener) {
        if (fail && stage === "message") throw new Error("message listener installation failed");
        return pair.client.onMessage(listener);
      },
      onClose(listener) {
        if (fail && stage === "close") throw new Error("close listener installation failed");
        return pair.client.onClose(listener);
      },
    };
    await assert.rejects(hsonLiveMap.echo.create({ now: session.now(), credential: session.credential!, transport: test_echo_transport(socket) }), /not submitted/);
    assert.equal(pair.clientListenerCount(), 0);
    assert.equal(locus.session.debug().sessions[0]!.activeConnectionEpoch, beforeAttachment.activeConnectionEpoch);
    fail = false;
    const echo = await hsonLiveMap.echo.create({ now: session.now(), credential: session.credential!, transport: test_echo_transport(socket) });
    assert.equal(echo.sync.status, "caught_up");
    echo.dispose(); detach(); locus.dispose();
  }

  {
    const map = hsonLiveMap.create({ state: { json: { value: 0 } } });
    const locus = create_locus_fixture({ ...authority_definitions_from_map_fixture(map, [{ name: "state", ownership: "shared" }]), authorizeProjection: () => ({ libraries: ["state"] }) });
    const session = await locus.session.create({ libraries: ["state"] });
    const pair = socket_pair();
    const detach = pair.bind(locus);
    await assert.rejects(hsonLiveMap.echo.create({ now: session.now(), credential: "invalid-credential", transport: test_echo_transport(pair.client) }));
    assert.equal(pair.clientListenerCount(), 0, "failed attachment releases transport listeners");
    const empty = await locus.session.create({ libraries: [] });
    assert.deepEqual(empty.now().libs.libraries, []);
    await assert.rejects(hsonLiveMap.echo.create({ now: empty.now(), credential: empty.credential!, transport: test_echo_transport(pair.client) }), /no LiveMap|application libraries/i);
    assert.equal(pair.clientListenerCount(), 0, "action-only cut does not create a replica endpoint");
    detach(); locus.dispose();
  }

  {
    const map = hsonLiveMap.create({ state: { json: { value: 0 } } });
    const locus = create_locus_fixture({ ...authority_definitions_from_map_fixture(map, [{ name: "state", ownership: "shared" }]), authorizeProjection: () => ({ libraries: ["state"] }) });
    const session = await locus.session.create({ libraries: ["state"] }, { connection: { principalId: "alice" } });
    const pair = socket_pair();
    const detach = pair.bind(locus, { principalId: "mallory" });
    await assert.rejects(hsonLiveMap.echo.create({ now: session.now(), credential: session.credential!, transport: test_echo_transport(pair.client) }));
    assert.equal(pair.clientListenerCount(), 0, "principal rejection releases transport listeners");
    detach(); locus.dispose();
  }

  {
    const map = hsonLiveMap.create({ page: { document: "<main/>" } });
    const locus = create_locus_fixture({ ...authority_definitions_from_map_fixture(map, [{ name: "page", ownership: "shared" }]), authorizeProjection: () => ({ libraries: ["page"] }) });
    const session = await locus.session.create({ libraries: ["page"] });
    const cut = session.now();
    const quidRoot = encode_hosted_root(parse_hson_exact_runtime("<main @000000001/>", { allowTopLevelDocumentText: true }));
    const forged = { ...cut, libs: { ...cut.libs, libraries: cut.libs.libraries.map((entry) => ({ ...entry, root: quidRoot })) } };
    const pair = socket_pair();
    await assert.rejects(hsonLiveMap.echo.create({ now: forged, credential: session.credential!, transport: test_echo_transport(pair.client) }), /malformed/i);
    assert.equal(pair.clientListenerCount(), 0);
    locus.dispose();
  }

  // Local definitions are session-authorized initializers. Missing instances are
  // installed once; existing client-owned state survives scope and sync changes.
  {
    const StateSchema = Hson.schema`<hson:schema:data <object <'value' <number>>>>`;
    const LocalSchema = Hson.schema`<hson:schema:data <object <'value' <number>>>>`;
    const PanelSchema = SchemaHandle.fromHson(`<schema "hson:schema" type "document" tag "html" content <sequence [<tag "head" content "empty">, <tag "body" content <sequence [<tag "aside" content "empty">]>>]>>`);
    const cssSource = hsonLiveMap.create({ panel: { document: "<aside/>", schema: PanelSchema } });
    cssSource.doc.must("panel").css.sel("aside").set.color("red");
    const validCss = cssSource.capture().libraries[0]!.css!;
    const localDocument = (css: typeof validCss) => make_locus_application_catalog(hsonLiveMap.create(), [
      { name: "panel", ownership: "local", initializer: { document: "<aside/>", schema: PanelSchema }, css },
    ]);
    assert.doesNotThrow(() => localDocument(validCss));
    const callerCss = structuredClone(validCss);
    const detachedCatalog = localDocument(callerCss);
    (callerCss.entries.filter(entry => entry.kind === "rule")[0]!.declarations[0] as unknown as string[])[1] = "blue";
    assert.match(JSON.stringify(detachedCatalog.local.get("panel")!.css), /red/);
    assert.throws(() => cssSource.doc.must("panel").css.sel("aside").set.color("red; color: blue"),
      /CSS|selector|declaration|syntax/i);
    const malformedSelector = structuredClone(validCss);
    (malformedSelector.entries.filter(entry => entry.kind === "rule")[0] as { selector: string }).selector = ":not(";
    assert.throws(() => localDocument(malformedSelector), /selector|CSS|syntax/i,
      "local initializer admission rejects malformed structured selectors");
    const injectedDeclaration = structuredClone(validCss);
    (injectedDeclaration.entries.filter(entry => entry.kind === "rule")[0]!.declarations[0] as unknown as string[])[1] = "red; color: blue";
    assert.throws(() => localDocument(injectedDeclaration), /declaration|CSS|syntax/i,
      "local initializer admission rejects declaration structure inside a value");
    const unsafeRawText = structuredClone(validCss);
    (unsafeRawText.entries.filter(entry => entry.kind === "rule")[0]!.declarations[0] as unknown as string[])[1] = "\"</style>\"";
    // TODO (HIGH PRIORITY — CSS HTML RAWTEXT safety): Reconsider structured CSS
    // declaration values containing `</style>` and related HTML style-end
    // sequences. Decide whether admission must reject them, or whether the
    // serialization boundary can safely preserve them. Current structured CSS
    // admission assumes trusted application-authored input. Do not interpret this
    // temporary test exclusion as approval for untrusted CSS.
    // assert.throws(() => localDocument(unsafeRawText), /RAWTEXT|style|CSS/i);
    const authority = hsonLiveMap.create({ state: { json: { value: 0 }, schema: StateSchema } });
    const options: LocusRegistryOptions<typeof authority> = {
      map: authority,
      libraries: [
        { name: "state", ownership: "shared" },
        { name: "ui", ownership: "local", initializer: { json: { value: 0 } } },
        { name: "panel", ownership: "local", initializer: { document: "<aside/>", schema: PanelSchema },
          css: cssSource.capture().libraries[0]!.css },
      ],
      authorizeProjection: ({ requested }) => ({ libraries: requested.libraries, writableDocuments: ["panel"] }),
    };
    const locus = create_registry_locus_internal(options).locus;
    const immutableA = await locus.session.create({ libraries: ["panel", "ui"] });
    const immutableB = await locus.session.create({ libraries: ["panel", "ui"] });
    const first = immutableA.now();
    const originalLocal = structuredClone(immutableB.now().local);
    const originalDigest = immutableB.now().initializerDigest;
    const mutateReachable = (value: unknown): void => {
      if (typeof value !== "object" || value === null) return;
      for (const child of Object.values(value)) mutateReachable(child);
      try { (value as Record<string, unknown>).tampered = true; } catch { /* frozen value */ }
      if (Array.isArray(value)) try { value.push("tampered"); } catch { /* frozen array */ }
    };
    mutateReachable(first.local);
    assert.deepEqual(immutableB.now().local, originalLocal);
    assert.equal(immutableB.now().initializerDigest, originalDigest);
    assert.doesNotThrow(() => admit_locus_session_now(immutableB.now()));
    const cssRule = first.local.find((entry) => entry.name === "panel")!.css!.entries.filter(entry => entry.kind === "rule")[0]!;
    assert.throws(() => { (cssRule.declarations[0] as unknown as string[])[1] = "green"; }, TypeError);
    assert.match(JSON.stringify(immutableB.now().local), /red/);
    assert.throws(() => locus.data.must("ui"), /unknown/i, "local definitions never enter locus_map_internal(locus)");
    // @ts-expect-error Exercise the same collision at runtime.
    assert.throws(() => hsonLiveMap.locus.create({ "state": { json: { value: 0 }, schema: StateSchema, access: "shared" } }, { local: [{ name: "state", initializer: { json: { value: 9 }, schema: StateSchema } }] }), /duplicate/i, "authority and local names cannot collide");
    assert.throws(() => hsonLiveMap.locus.create({ "state": { json: { value: 0 }, schema: StateSchema, access: "shared" } }, { local: [{ name: "tainted", initializer: {
        document: parse_hson_exact_runtime("<aside @000000321/>", { allowTopLevelDocumentText: true }), schema: PanelSchema,
      } },
    ] }), /QUID|portable|identity|malformed/i);

    const session = await locus.session.create({ libraries: ["state"] });
    assert.deepEqual(session.now().local, []);
    const pair = socket_pair();
    let detach = pair.bind(locus);
    const echo = await hsonLiveMap.echo.create({ now: session.now(), credential: session.credential!, transport: test_echo_transport(pair.client) });
    assert.throws(() => echo.data.must("ui"), /unknown/i);
    const beforeTopologyRev = echo.rev;
    const beforeTopologyRegistry = echo_map_internal(echo).capture().registryDigest;
    const beforeAuthorityCursor = echo.sync.appliedRev;
    let topologyCommits = 0;
    const stopTopologyCommits = echo.commits.observe(() => { topologyCommits += 1; });
    assert.throws(() => echo_map_internal(echo).admit({ ui: { json: { value: 99 } } }), /managed|authority|controlled/i);
    assert.throws(() => echo_map_internal(echo).admit({ extraPage: { document: "<main/>" } }), /managed|authority|controlled/i);
    const replaySource = hsonLiveMap.create();
    const topologyCommit = replaySource.admit({ replayedLocal: { json: { value: 99 } } }).commit;
    assert.throws(() => echo_map_internal(echo).replay(topologyCommit), /managed|authority|controlled/i);
    stopTopologyCommits();
    assert.equal(echo.rev, beforeTopologyRev);
    assert.equal(echo_map_internal(echo).capture().registryDigest, beforeTopologyRegistry);
    assert.equal(echo.sync.appliedRev, beforeAuthorityCursor);
    assert.equal(topologyCommits, 0);
    assert.throws(() => echo.doc.must("extraPage"), /unknown/i);
    assert.throws(() => echo.data.must("replayedLocal"), /unknown/i);

    await session.update({ libraries: ["state", "ui", "panel"] });
    await until(() => {
      try { return echo.data.must("ui").mode === "data-object" && echo.doc.must("panel").mode === "document"; }
      catch { return false; }
    });
    const ui = echo.data.must("ui");
    const panel = echo.doc.must("panel");
    assert.equal(echo.sync.status, "caught_up", "a later authorized initializer grant remains healthy");
    if (String(ui.mode) === "document" || panel.mode !== "document"
      || ui.source !== "client-local" || panel.source !== "client-local") throw new Error("Local initializer mode mismatch.");
    assert.equal(ui.snap(["value"]), 0);
    assert.match(JSON.stringify(panel.css.snapshot()), /red/);
    assert.deepEqual(session.now().libs.writableDocuments, [], "local documents cannot acquire server write authority");
    const authorityRevBeforeLocal = locus.rev;
    ui.at(["value"]).set(12);
    panel.css.stylesheet("aside { color: blue; }");
    assert.equal(locus.rev, authorityRevBeforeLocal, "local mutation never enters authority history");
    const localSchema = ui.schema.get();
    assert.throws(() => ui.schema.use(LocalSchema as never), /immutable after admission/);
    assert.equal(ui.schema.get(), localSchema);
    assert.doesNotThrow(() => ui.schema.use(localSchema as never));
    ui.at(["value"]).set(13);
    ui.at(["value"]).set(12);
    const projectedState = echo.data.must("state");
    assert.equal(projectedState.source, "authority-projected");
    assert.equal("use" in projectedState.schema, false);
    if (String(projectedState.mode) !== "document") assert.equal(projectedState.at([]).at(["value"]).snap(), 0);

    await session.update({ libraries: ["state"] });
    assert.equal(ui.snap(["value"]), 12, "scope removal is non-destructive");
    await session.update({ libraries: ["state", "ui", "panel"] });
    assert.equal(echo.data.must("ui"), ui);
    assert.equal(ui.snap(["value"]), 12, "remove/re-add does not reapply the seed");
    assert.equal(ui.schema.get(), localSchema, "re-add preserves the admitted local Schema binding");

    const priorSnapshots = pair.snapshotFrames();
    echo.disconnect();
    detach();
    await locus.stage((draft) => {
      const state = draft.data.must("state");
      state.at(["value"]).set(1);
    });
    detach = pair.bind(locus);
    echo.connect();
    await until(() => echo.sync.status === "caught_up");
    assert.equal(pair.snapshotFrames(), priorSnapshots + 1);
    assert.equal(ui.snap(["value"]), 12);
    assert.match(JSON.stringify(panel.css.snapshot()), /blue/);
    const cssReplayRev = echo.rev;
    const cssReplay = echo_map_internal(echo).replay({ kind: "map", changed: true, prevRev: cssReplayRev, rev: cssReplayRev + 1,
      operations: [{ library: "panel", operation: { domain: "css", kind: "replace", stylesheet: validCss } }] });
    assert.equal(cssReplay.changed, true, "public replay of local CSS remains available");
    assert.match(JSON.stringify(panel.css.snapshot()), /red/);

    const changedSeed = make_locus_application_catalog(hsonLiveMap.create(), [
      { name: "ui", ownership: "local", initializer: { json: { value: 5 } } },
    ]).local.get("ui")!;
    install_client_local_initializers_internal(echo_map_internal(echo), [changedSeed]);
    assert.equal(ui.snap(["value"]), 12, "a changed compatible seed never overwrites existing local state");
    const incompatibleSeed = make_locus_application_catalog(hsonLiveMap.create(), [
      { name: "ui", ownership: "local", initializer: { json: { value: 5 }, schema: LocalSchema } },
    ]).local.get("ui")!;
    assert.throws(() => install_client_local_initializers_internal(echo_map_internal(echo), [incompatibleSeed]), /incompatible/i);

    const unauthorized = await locus.session.create({ libraries: ["state"] });
    assert.deepEqual(unauthorized.now().local, []);

    const freshSession = await locus.session.create({ libraries: ["state", "ui", "panel"] });
    const carried = decode_ssr_bootstrap(encode_ssr_bootstrap(freshSession.now()));
    assert.equal(carried.kind, "hosted-projection");
    if (carried.kind !== "hosted-projection") throw new Error("Expected hosted current-state carrier.");
    assert.deepEqual(carried.bootstrap.local.map(({ name }) => name), ["panel", "ui"]);
    const freshPair = socket_pair();
    const detachFresh = freshPair.bind(locus);
    const fresh = await hsonLiveMap.echo.create({ now: freshSession.now(), credential: freshSession.credential!, transport: test_echo_transport(freshPair.client) });
    const freshUi = fresh.data.must("ui");
    if (String(freshUi.mode) === "document" || freshUi.source !== "client-local") throw new Error("Expected fresh local data Library.");
    assert.equal(freshUi.snap(["value"]), 0);
    const freshPanel = fresh.doc.must("panel");
    if (freshPanel.mode !== "document") throw new Error("Expected fresh local document.");
    assert.match(JSON.stringify(freshPanel.css.snapshot()), /red/);
    fresh.dispose(); detachFresh();

    const authorized = await locus.session.create({ libraries: ["state", "ui"] });
    const authentic = authorized.now();
    const altered = make_locus_application_catalog(hsonLiveMap.create(), [
      { name: "ui", ownership: "local", initializer: { json: { value: 99 } } },
    ]).local.get("ui")!;
    const tampered = Object.freeze({ ...authentic, local: Object.freeze([altered]),
      initializerDigest: locus_local_initializer_digest([altered]) });
    const tamperPair = socket_pair();
    const detachTamper = tamperPair.bind(locus);
    const repaired = await hsonLiveMap.echo.create({ now: tampered,
      credential: authorized.credential!, transport: test_echo_transport(tamperPair.client) });
    assert.equal(tamperPair.snapshotFrames(), 1);
    const repairedLocal = repaired.data.must("ui");
    if (repairedLocal.source !== "client-local" || String(repairedLocal.mode) === "document") throw new Error("Expected local data.");
    assert.equal(repairedLocal.snap(["value"]), 0, "only the authorized initializer can seed local state");
    repaired.dispose();

    const stale = await locus.session.create({ libraries: ["state", "ui"] });
    const staleNow = stale.now();
    await stale.update({ libraries: ["state"] });
    const stalePair = socket_pair();
    const detachStale = stalePair.bind(locus);
    const current = await hsonLiveMap.echo.create({ now: staleNow, credential: stale.credential!, transport: test_echo_transport(stalePair.client) });
    assert.equal(stalePair.snapshotFrames(), 1);
    assert.throws(() => current.data.must("ui"), /unknown/i, "a superseded initializer never becomes local state");
    current.dispose(); detachStale();

    echo.dispose(); detachTamper(); detach(); locus.dispose();
  }

  // The composed clock and processed-authority cursor intentionally diverge.
  {
    const map = hsonLiveMap.create({
      visible: { json: { value: 0 } }, hidden: { json: { value: 0 } },
    });
    const locus = create_registry_locus_internal({
      map,
      libraries: [
        { name: "visible", ownership: "shared" },
        { name: "hidden", ownership: "private" },
        { name: "local", ownership: "local", initializer: { json: { value: 0 } } },
      ],
      authorizeProjection: ({ requested }) => ({ libraries: requested.libraries }),
    }).locus;
    const session = await locus.session.create({ libraries: ["visible"] });
    const pair = socket_pair();
    let detach = pair.bind(locus);
    const echo = await hsonLiveMap.echo.create({ now: session.now(), credential: session.credential!, transport: test_echo_transport(pair.client) });
    assert.equal("map" in echo, false);
    assert.equal(echo.sync.appliedRev, locus.rev);
    // Echo's composed registry always binds the internal interaction store;
    // this is not an authority projection of that store or its descriptors.
    assert.deepEqual(echo.cut().libs.libraries.map((entry) => entry.name), ["visible", "@hson/canonical-interactions"]);
    const composedCommits: number[] = [];
    const stopComposedCommits = echo.commits.observe((commit) => composedCommits.push(commit.rev));

    const initialRev = echo.rev;
    await locus.data.must("hidden").at(["value"]).set(1);
    await until(() => echo.sync.appliedRev === locus.rev);
    assert.equal(echo.rev, initialRev, "private progress has no composed-state commit");
    assert.deepEqual(composedCommits, []);

    await locus.data.must("visible").at(["value"]).set(1);
    await until(() => echo.sync.appliedRev === locus.rev);
    assert.equal(echo.rev, initialRev + 1, "visible authority commit changes composed state");
    assert.deepEqual(composedCommits, [echo.rev]);

    const beforeGrantRev = echo.rev;
    const beforeGrantApplied = echo.sync.appliedRev;
    const beforeGrantAuthority = locus.rev;
    await session.update({ libraries: ["visible", "local"] });
    await until(() => { try { return echo.data.must("local").source === "client-local"; } catch { return false; } });
    assert.equal(echo.rev, beforeGrantRev + 1, "late initializer installs client-local topology");
    assert.equal(echo.sync.appliedRev, beforeGrantApplied);
    assert.equal(locus.rev, beforeGrantAuthority);
    assert.deepEqual(echo.cut().libs.libraries.map((entry) => entry.name), ["visible", "local", "@hson/canonical-interactions"]);

    const local = echo.data.must("local");
    if (local.source !== "client-local" || String(local.mode) === "document") throw new Error("Expected local data handle.");
    const beforeLocalRev = echo.rev;
    local.at(["value"]).set(2);
    assert.equal(echo.rev, beforeLocalRev + 1);
    assert.equal(echo.sync.appliedRev, beforeGrantApplied);

    const beforeSnapshotCount = pair.snapshotFrames();
    echo.disconnect(); detach();
    const beforeSnapshotRev = echo.rev;
    await locus.data.must("hidden").at(["value"]).set(2);
    detach = pair.bind(locus);
    echo.connect();
    await echo.session.reattach();
    assert.equal(pair.snapshotFrames(), beforeSnapshotCount + 1);
    assert.equal(echo.sync.appliedRev, locus.rev, "snapshot installs recovered authority position");
    assert.equal(echo.rev, beforeSnapshotRev, "unchanged composed state keeps its revision");
    assert.equal(local.at(["value"]).snap(), 2);
    assert.equal(composedCommits.at(-1), echo.rev);
    const oldVisible = echo.data.must("visible");
    await session.update({ libraries: ["local"] });
    await until(() => { try { echo.data.must("visible"); return false; } catch { return true; } });
    await session.update({ libraries: ["visible", "local"] });
    await until(() => { try { return echo.data.must("visible").source === "authority-projected"; } catch { return false; } });
    assert.notEqual(echo.data.must("visible"), oldVisible, "regranted projected library gets a fresh governed handle");
    assert.equal(echo.data.must("local"), local, "client-local handle retains identity across grant changes");
    stopComposedCommits();
    echo.dispose(); detach(); locus.dispose();
  }

  console.log("Echo initialization and current-cut confirmation and replacement, local ownership, admission, QUID fencing, and failure cleanup passed.");

  // Submission capture precedes the lazy replica import, including nested evidence.
  for (const revoke of [false, true]) {
    const locus = hsonLiveMap.locus.create({ state: { json: 0, access: "shared" } }, {
      local: [{ name: "ui", initializer: { document: '<main @:target "Original"/>', stylesheet: { "@:target": { color: "red" } } } }],
      authorizeProjection: ({ requested }) => ({ libraries: requested.libraries }),
    });
    const session = await locus.session.create({ libraries: ["state", "ui"] });
    const pair = socket_pair(), detach = pair.bind(locus);
    const caller = JSON.parse(JSON.stringify(session.now()));
    const proxy = Proxy.revocable(caller, {});
    try {
      const pending = hsonLiveMap.echo.create({ now: revoke ? proxy.proxy : caller, credential: session.credential!, transport: test_echo_transport(pair.client) });
      caller.local[0].quads[0].path[0] = 999;
      caller.local[0].css.entries[0].declarations[0][1] = "blue";
      caller.local[0].fingerprint = "tampered";
      proxy.revoke();
      const echo = await pending;
      try {
        assert.match(echo.doc.must("ui").css.snapshot(), /red/);
        assert.doesNotMatch(echo.doc.must("ui").css.snapshot(), /blue/);
        assert.match(echo_map_internal(echo).doc.must("ui").render(), /hson:quad="target"/);
      } finally { echo.dispose(); }
    } finally { detach(); locus.dispose(); }
  }
  {
    const locus = hsonLiveMap.locus.create({ state: { json: 0, access: "shared" } }, { authorizeProjection: () => ({ libraries: ["state"] }) });
    const session = await locus.session.create({ libraries: ["state"] });
    const pair = socket_pair(), transport = test_echo_transport(pair.client);
    const invalid = JSON.parse(JSON.stringify(session.now())); invalid.local = [{ name: "missing-evidence" }];
    let pending: Promise<unknown> | undefined;
    assert.doesNotThrow(() => { pending = hsonLiveMap.echo.create({ now: invalid, credential: session.credential!, transport }); });
    await assert.rejects(pending!);
    assert.equal(pair.clientListenerCount(), 0);
    const detach = pair.bind(locus);
    try { const echo = await hsonLiveMap.echo.create({ now: session.now(), credential: session.credential!, transport }); echo.dispose(); }
    finally { detach(); locus.dispose(); }
  }
  console.log("Echo submission captures nested correspondence/CSS and revocable input before returning its promise; invalid admission rejects asynchronously without retaining transport ownership.");

  // Scoped portable evidence must also be owned before asynchronous attachment.
  {
    const { scoped_portable_fixture_capture } = await import("./fixtures/livemap-scoped-portable-cases.mts");
    const { ANY_DOCUMENT, hson_schema_digest } = await import("../src/api/schema/hson-schema.ts");
    const { locus_local_initializer_digest } = await import("../src/api/locus/locus.local-initializer.ts");
    const capture = scoped_portable_fixture_capture();
    const scopes = { ...capture.scopes, document: capture.scopes.document.filter(binding => binding.name !== "mainAlias") };
    const base = { name: "scoped", mode: "document", schema: ANY_DOCUMENT.toHson(), schemaDigest: hson_schema_digest(ANY_DOCUMENT), rootCodec: "hson-exact-value", root: encode_hosted_root(capture.root), quads: [], scopes, css: capture.css };
    const { schema: _schema, ...contract } = base;
    const local = [{ ...base, fingerprint: sha256_sync(JSON.stringify({ format: "hson-local-initializer", ...contract })) }];
    const locus = hsonLiveMap.locus.create({ state: { json: 0, access: "shared" } }, { authorizeProjection: () => ({ libraries: ["state"] }) });
    const session = await locus.session.create({ libraries: ["state"] });
    const now = JSON.parse(JSON.stringify({ ...session.now(), local, initializerDigest: locus_local_initializer_digest(local as never) }));
    const pair = socket_pair(), original = test_echo_transport(pair.client);
    let submitted = false;
    const transport = { ...original, operations: { ...original.operations, async submit() { submitted = true; throw Error("scoped-capture-reached-attachment"); } } };
    const pending = hsonLiveMap.echo.create({ now, credential: session.credential!, transport });
    now.local[0].scopes.occurrences[0].bindings[0].path = [999];
    now.local[0].css.entries.length = 0;
    await assert.rejects(pending);
    assert.equal(submitted, true, "original scoped graph/CSS was admitted before execution reached transport");
    locus.dispose();
  }
});
