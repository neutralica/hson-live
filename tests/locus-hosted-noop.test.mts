import { locus_map_internal } from "../src/internal/governor-maps.js";
import { bind_fixture_actions, invoke_fixture_action, create_locus_fixture, resume_locus_fixture, authority_definitions_from_catalog_fixture, authority_definitions_from_map_fixture, authority_definition_from_fixture_options } from "./helpers/locus-definition-fixture.mts";
import { test_echo_transport } from "./helpers/echo-websocket-transport.mts";
import { bind_locus_websocket } from "../src/api/locus/locus.websocket.ts";
import { create_recovery_test_driver } from "./helpers/replica-driver.mts";
import { client_projection_map } from "./helpers/client-projection.mts";
import assert from "node:assert/strict";
import { hsonLiveMap, validate_document_path, type LiveMap } from "../src/api/livemap/index.ts";
import { type LocusWebSocketLike } from "../src/api/locus/index.ts";

import type { LocusRegistryOptions } from "../src/types/locus.core.types.ts";
import type { LocusActionContext } from "../src/types/locus.core.types.ts";


import { create_registry_locus_internal } from "../src/api/locus/locus.registry.ts";
import { create_locus_hosted_aggregate_internal, type LocusHostedAggregateStageWriter } from "../src/api/locus/locus.aggregate.ts";
import { create_locus_hosted_aggregate_authority_internal } from "../src/api/locus/locus.aggregate.authority.ts";
import { MemoryCheckpointAdapter } from "./helpers/memory-checkpoint-adapter.mts";
import { Hson } from "../src/index.ts";
import { test } from "node:test";

await test("Hosted no-ops preserve state and validate only the final affected Schema candidate", async () => {
  // Same in-memory socket pattern as the public capture/recovery acceptance suite.
  function socket_pair() {
    const toServer = new Set<(raw: string) => void>();
    const toClient = new Set<(raw: string) => void>();
    const sent: Record<string, unknown>[] = [];
    const client: LocusWebSocketLike = {
      send(raw) { for (const listener of [...toServer]) listener(raw); }, close() {},
      onMessage(listener) { toClient.add(listener); return () => { toClient.delete(listener); }; },
      onClose() { return () => {}; },
    };
    const server: LocusWebSocketLike = {
      send(raw) { sent.push(JSON.parse(raw)); for (const listener of [...toClient]) listener(raw); }, close() {},
      onMessage(listener) { toServer.add(listener); return () => { toServer.delete(listener); }; },
      onClose() { return () => {}; },
    };
    return { client, server, sent, listeners: () => toServer.size + toClient.size,
      messages: (type: string) => sent.filter(message => message.type === type) };
  }

  function make_map() {
    return hsonLiveMap.fromLibraries({
      game: { json: { ready: true } },
      private: { json: { ready: true } },
      page: { document: "<main/>" },
    });
  }

  function data_draft(draft: LocusHostedAggregateStageWriter, name: string) {
    const library = draft.data.must(name);
    if (String(library.mode) === "document") throw new Error("Expected data Library draft.");
    return library;
  }

  function data(map: LiveMap, name: string) {
    const library = map.data.must(name);
    if (String(library.mode) === "document") throw new Error("Expected data Library.");
    return library;
  }

  function options(map: ReturnType<typeof make_map>): LocusRegistryOptions<typeof map> {
    return { map,
      libraries: [{ name: "game", ownership: "shared" },
        { name: "private", ownership: "private" }, { name: "page", ownership: "shared" }],
      defaultProjection: { libraries: ["game"] }, authorizeProjection: () => ({ libraries: ["game", "page"] }),
    };
  }

  // Only reconcile uses an internal history-budget hook. Mutation, session
  // creation, capture, client composition, action completion, and recovery are public.
  for (const strategy of ["replay", "reconcile"] as const) {
    let map = make_map();
    const locus = strategy === "replay" ? create_locus_fixture(authority_definition_from_fixture_options(options(map)))
      : create_registry_locus_internal(options(map), { maxHistoryBytes: 1 }).locus;
    bind_fixture_actions(locus, {
      authorizeFixtureAction: ({ action }) => action === "noop",
      actions: { noop: async ({ stage }) => {
        await Promise.resolve();
        data_draft(stage, "game").at(["ready"]).set(true);
      } },
    });
    if (strategy === "replay") map = locus_map_internal(locus);
    const pair = socket_pair();
    const endpoint = hsonLiveMap.echo.create({ transport: test_echo_transport(pair.client) });
    let detach = () => {};
    let commits = 0;
    let feeds = 0;
    const stopCommits = map.commits.observe(() => { commits += 1; });
    const stopFeed = map.data.must("game").at([]).feed(() => { feeds += 1; });
    const noop = () => locus.stage(draft => data_draft(draft, "game").at(["ready"]).set(true));
    try {
      const initial = map.capture();
      assert.equal(await noop(), undefined);
      assert.deepEqual(map.capture(), initial);
      assert.deepEqual([map.rev, locus.rev, commits, feeds], [0, 0, 0, 0]);

      detach = bind_locus_websocket(locus, pair.server);
      endpoint.connect();
      await endpoint.session.create();
      const sessionId = endpoint.session.sessionId;
      const credential = endpoint.session.credential;
      assert.ok(sessionId && credential);
      const snapshot = locus.session.get(sessionId)!.now().libs;
      const attachedSent = pair.sent.length;
      await noop(); // Regression: identical operation and authority state across attachment.
      await locus.stage(draft => data_draft(draft, "game").at([]).replace({ ready: true }));
      await locus.stage(draft => draft.doc.must("page").attrs.drop({ kind: "path", path: validate_document_path([0]) }, "missing"));
      await locus.stage(draft => data_draft(draft, "private").at(["ready"]).set(true));
      assert.deepEqual(map.capture(), initial);
      assert.deepEqual(locus.session.get(sessionId)!.now().libs, snapshot);
      assert.deepEqual([map.rev, locus.rev, commits, feeds, pair.sent.length], [0, 0, 0, 0, attachedSent]);

      const client = client_projection_map({ authority: snapshot, local: {} });
      endpoint.dispose(); detach();
      detach = bind_locus_websocket(locus, pair.server);
      const echo = create_recovery_test_driver({ transport: test_echo_transport(pair.client), map: client, session: { credential } });
      try {
        echo.connect(); await echo.session.reattach();
        assert.equal((await echo.completeRecovery()).strategy, "current");
        const before = echo.sync.debug();
        const sent = pair.sent.length;
        await noop();
        assert.deepEqual(echo.sync.debug(), before);
        assert.equal(client.rev, 0);
        assert.equal(pair.sent.length, sent);
        assert.deepEqual(await locus.session.get(sessionId)!.update({ libraries: ["game"] }), {
          changed: false, sequence: 0, digest: snapshot.projectionDigest, authorityRev: 0,
        });
        const action = await echo.action("noop");
        assert.equal(action.type, "ack");
        assert.equal(action.completionRev, 0);
        assert.equal(action.seq, 1, "action sequencing is independent of authority revision");
        assert.equal(pair.sent.length, sent + 1, "only the action acknowledgement is sent");
        assert.deepEqual([map.rev, locus.rev, commits, feeds, echo.sync.appliedRev], [0, 0, 0, 0, 0]);

        await locus.stage(draft => data_draft(draft, "game").at(["ready"]).set(false));
        assert.deepEqual([map.rev, locus.rev, commits, feeds, echo.sync.appliedRev], [1, 1, 1, 1, 1]);
        assert.equal(data(client, "game").snap(["ready"]), false);
        assert.equal(pair.messages("commit").length, 1);
        assert.equal(pair.messages("commit")[0]?.projectionSequence, 0);

        const privateNoopSent = pair.sent.length;
        await locus.stage(draft => data_draft(draft, "private").at(["ready"]).set(true));
        assert.equal(pair.sent.length, privateNoopSent);
        await locus.stage(draft => data_draft(draft, "private").at(["ready"]).set(false));
        assert.deepEqual([map.rev, locus.rev, commits, feeds, echo.sync.appliedRev], [2, 2, 2, 1, 2]);
        assert.equal(pair.messages("progress").length, 1);
        assert.equal(pair.messages("progress")[0]?.projectionSequence, 0);
        assert.equal(data(client, "game").snap(["ready"]), false);

        echo.disconnect(); detach();
        const retained = locus.session.get(sessionId)!.now().libs;
        const offlineSent = pair.sent.length;
        await locus.stage(draft => data_draft(draft, "game").at(["ready"]).set(false));
        assert.deepEqual(locus.session.get(sessionId)!.now().libs, retained);
        assert.equal(pair.sent.length, offlineSent);
        await locus.stage(draft => data_draft(draft, "game").at(["ready"]).set(true));
        assert.equal(locus.rev, 3);
        assert.equal(echo.sync.appliedRev, 2);
        detach = bind_locus_websocket(locus, pair.server);
        echo.connect(); await echo.awaitReconnect();
        assert.equal(echo.sync.strategy, strategy);
        assert.equal(echo.sync.appliedRev, 3);
        assert.equal(data(client, "game").snap(["ready"]), true);
        assert.equal(pair.messages("recovery-commit").length, strategy === "replay" ? 1 : 0);
        assert.equal(pair.messages("recovery-snapshot").length, strategy === "reconcile" ? 1 : 0);
        assert.deepEqual([commits, feeds], [3, 2]);

        const empty = await locus.session.get(sessionId)!.update({ libraries: [] });
        assert.equal(empty.sequence, 1);
        const emptySnapshot = locus.session.get(sessionId)!.now().libs;
        const emptySent = pair.sent.length;
        await noop();
        assert.equal(pair.sent.length, emptySent);
        assert.deepEqual(locus.session.get(sessionId)!.now().libs, emptySnapshot);
        assert.equal(echo.sync.appliedRev, 3);
        assert.deepEqual(await locus.session.get(sessionId)!.update({ libraries: [] }), {
          changed: false, sequence: 1, digest: empty.digest, authorityRev: 3,
        });
      } finally { echo.dispose(); }
    } finally {
      stopCommits(); stopFeed(); endpoint.dispose(); detach(); locus.dispose();
      assert.equal(pair.listeners(), 0);
    }
    console.log(`ok - public no-op silence, second operator, action, private progress, empty projection, and ${strategy}`);
  }

  // Existing internal authority hooks expose acceptance gates and commit listeners.
  {
    const map = make_map();
    const calls: string[] = [];
    const authority = create_locus_hosted_aggregate_internal({ map,
      prepareGate: () => { calls.push("prepare"); },
      beforeAccept: () => { calls.push("before"); return {
        install: () => { calls.push("install"); }, release: () => { calls.push("release"); },
      }; },
      gate: () => { calls.push("gate"); },
    });
    const stop = authority.on_commit(() => { calls.push("commit"); });
    try {
      const set = (value: boolean) => authority.stage(draft => {
        const game = draft.data.must("game");
        if (String(game.mode) === "document") throw new Error("Expected data Library.");
        game.at(["ready"]).set(value);
      });
      const unchanged = await set(true);
      assert.ok(unchanged);
      assert.deepEqual([unchanged.changed, unchanged.prevRev, unchanged.rev, unchanged.operations,
        unchanged.replay.operations], [false, 0, 0, [], []]);
      assert.deepEqual(calls, []);
      await set(false);
      assert.deepEqual(calls, ["prepare", "before", "gate", "install", "commit", "release"]);
      calls.length = 0;
      await set(false);
      assert.deepEqual(calls, []);
      await set(true);
      assert.equal(map.rev, 2, "no-op acceptance leaves no outstanding reservation");
    } finally { stop(); authority.dispose(); }
    console.log("ok - unchanged hosted results bypass gates and internal commit notifications");
  }

  // Inspect retained history with the existing socket authority debug surface.
  // Recovery without session-create establishes a non-resumable projected session.
  {
    const map = make_map();
    const host = create_locus_hosted_aggregate_authority_internal(options(map));
    const pair = socket_pair();
    const detach = bind_locus_websocket(host, pair.server);
    try {
      pair.client.send(JSON.stringify({ type: "recover", id: "ephemeral", logicalMapId: host.logicalMapId }));
      await new Promise<void>(resolve => setImmediate(resolve));
      assert.equal(pair.messages("recovery-caught-up").length, 1);
      assert.equal(host.sessions.debug().sessions[0]?.resumable, false);
      const history = host.debug();
      const sent = pair.sent.length;
      const set = (value: boolean) => host.stage(draft => {
        const game = draft.data.must("game");
        if (String(game.mode) === "document") throw new Error("Expected data Library.");
        game.at(["ready"]).set(value);
      });
      await set(true);
      assert.deepEqual(host.debug(), history);
      assert.equal(pair.sent.length, sent);
      await set(false);
      assert.equal(host.debug().retainedCommits, 1);
      assert.equal(pair.messages("commit").length, 1);
      const afterReal = host.debug();
      await set(false);
      assert.deepEqual(host.debug(), afterReal);
      assert.equal(pair.messages("commit").length, 1);
    } finally { detach(); host.dispose(); assert.equal(pair.listeners(), 0); }
    console.log("ok - non-resumable projected no-ops retain no history or wire events");
  }

  {
    const persistence = new MemoryCheckpointAdapter();
    const map = make_map();
    const locus = await resume_locus_fixture(authority_definition_from_fixture_options({ ...options(map),
      logicalMapId: "hosted-noop-checkpoint", persistence }));
    const pair = socket_pair();
    const detach = bind_locus_websocket(locus, pair.server);
    const echo = hsonLiveMap.echo.create({ transport: test_echo_transport(pair.client) });
    try {
      const state = persistence.state(locus.logicalMapId);
      assert.ok(state);
      const checkpoints = persistence.checkpointCalls.length;
      await locus.stage(draft => data_draft(draft, "game").at(["ready"]).set(true));
      echo.connect(); await echo.session.create();
      await locus.stage(draft => data_draft(draft, "game").at(["ready"]).set(true));
      assert.equal(persistence.appendCalls.length, 0);
      assert.equal(persistence.checkpointCalls.length, checkpoints);
      assert.deepEqual(persistence.state(locus.logicalMapId), state);
      await locus.stage(draft => data_draft(draft, "game").at(["ready"]).set(false));
      assert.equal(persistence.appendCalls.length, 1);
      const after = persistence.state(locus.logicalMapId);
      assert.ok(after);
      assert.equal(after.commits.length, 1);
      assert.equal(after.commits[0]?.commit.rev, 1);
      assert.deepEqual(after.checkpoint, state.checkpoint);
      await locus.stage(draft => data_draft(draft, "game").at(["ready"]).set(false));
      assert.deepEqual(persistence.state(locus.logicalMapId), after);
      assert.equal(persistence.appendCalls.length, 1);
    } finally { echo.dispose(); detach(); locus.dispose(); assert.equal(pair.listeners(), 0); }
    console.log("ok - public persistent no-ops leave checkpoint and durable tail unchanged");
  }

  {
    let map = make_map();
    const locus = create_locus_fixture(authority_definition_from_fixture_options(options(map)));
    map = locus_map_internal(locus);
    let escaped: { set(value: boolean): void } | undefined;
    try {
      assert.throws(() => map.batch(() => {}), /managed|Locus authority/i);
      await locus.data.must("game").at(["ready"]).set(true);
      assert.equal(locus.rev, 0);
      await locus.data.must("game").at(["ready"]).set(false);
      assert.equal(locus.rev, 1);
      await locus.stage(stage => {
        escaped = stage.data.must("game").at(["ready"]);
        stage.data.must("game").at(["ready"]).set(true);
        stage.data.must("private").at(["ready"]).set(false);
        assert.equal(locus.rev, 1);
        assert.equal(locus.data.must("game").at(["ready"]).snap(), false);
      });
      assert.equal(locus.rev, 2);
      assert.equal(map.data.must("game").at(["ready"]).snap(), true);
      assert.equal(map.data.must("private").at(["ready"]).snap(), false);
      assert.throws(() => escaped?.set(false), /expired/i);
      await assert.rejects(locus.stage((async () => {}) as never), /synchronous/i);
      assert.equal(locus.rev, 2);
      let asyncHandle: { set(value: boolean): void } | undefined;
      await assert.rejects(locus.stage(((stage: Parameters<Parameters<typeof locus.stage>[0]>[0]) => {
        asyncHandle = stage.data.must("game").at(["ready"]);
        return Promise.resolve();
      }) as never), /synchronous/i);
      assert.throws(() => asyncHandle?.set(false), /expired/i);
      assert.equal(locus.rev, 2);
      let failedHandle: { set(value: boolean): void } | undefined;
      await assert.rejects(locus.stage(stage => {
        failedHandle = stage.data.must("game").at(["ready"]);
        throw new Error("stage callback failed");
      }), /stage callback failed/);
      assert.throws(() => failedHandle?.set(false), /expired/i);
      assert.equal(locus.rev, 2);
      let nested: Promise<void> | undefined;
      await locus.stage(stage => {
        stage.data.must("game").at(["ready"]).set(false);
        nested = locus.data.must("game").at(["ready"]).set(true);
      });
      if (nested === undefined) throw new Error("Nested stage was not attempted.");
      await assert.rejects(nested, /active stage/i);
      assert.equal(locus.rev, 3);
      let nestedGrouped: Promise<void> | undefined;
      await locus.stage(() => { nestedGrouped = locus.stage(() => {}); });
      if (nestedGrouped === undefined) throw new Error("Nested grouped stage was not attempted.");
      await assert.rejects(nestedGrouped, /active stage/i);
      assert.equal(locus.rev, 3);
      let nestedAddition: Promise<unknown> | undefined;
      await locus.stage(() => {
        nestedAddition = locus.admit({ "later": { json: { value: 1 }, access: "shared" } });
      });
      if (nestedAddition === undefined) throw new Error("Nested library addition was not attempted.");
      await assert.rejects(nestedAddition, /active stage/i);
      assert.equal(locus.rev, 3);
      assert.throws(() => locus.data.must("later"), /Unknown/);
      await locus.admit({ "later": { json: { value: 1 }, access: "shared" } });
      assert.equal(locus.rev, 4);
      assert.equal(locus.data.must("later").mode, "data-object");
    } finally { locus.dispose(); }
    console.log("ok - callable stage direct/grouped, managed map fence, expiry, and reentrancy");
  }

  {
    const locus = hsonLiveMap.locus.create({ page: { document: "<main/>", access: "shared" } });
    bind_fixture_actions(locus, { actions: { tamper: async (ctx) => {
        const command: Record<string, unknown> = { domain: "graph", op: "set-attr",
          target: { kind: "path", path: validate_document_path([0]) }, name: "data-action", value: "captured" };
        ctx.stage.doc.must("page").graph(command as never);
        await Promise.resolve();
        delete command.name;
        delete command.value;
        command.op = "ensure-quid";
        command.quid = "012345678";
      } } });
    const target = { kind: "path", path: validate_document_path([0]) } as const;
    const grouped: Record<string, unknown> = { domain: "graph", op: "set-attr", target,
      name: "title", value: "grouped" };
    await locus.stage(stage => {
      stage.doc.must("page").graph(grouped as never);
      delete grouped.name;
      delete grouped.value;
      grouped.op = "ensure-quid";
      grouped.quid = "012345678";
    });
    assert.equal(locus.doc.must("page").document.attrs.get(target, "title"), "grouped");
    const action = await invoke_fixture_action(locus, "tamper");
    assert.equal(action.state, "succeeded");
    assert.equal(locus.doc.must("page").document.attrs.get(target, "data-action"), "captured");
    assert.equal(JSON.stringify(locus.doc.must("page").root()).includes("012345678"), false);
    const rev = locus.rev;
    await assert.rejects(locus.stage(stage => {
      stage.doc.must("page").graph({ domain: "graph", op: "ensure-quid", target, quid: "012345678" } as never);
    }), /generated identity/i);
    assert.equal(locus.rev, rev);
    locus.dispose();
    console.log("ok - grouped and async-action graph commands are detached from caller mutation");
  }

  {
    const persistence = new MemoryCheckpointAdapter();
    let map = make_map();
    const locus = await resume_locus_fixture(authority_definition_from_fixture_options({ ...options(map),
      logicalMapId: "hosted-noop-durable-stage", persistence }));
    map = locus_map_internal(locus);
    try {
      await locus.data.must("game").at(["ready"]).set(false);
      assert.equal(persistence.appendCalls.length, 1);
      persistence.failAppend = new Error("injected durable failure");
      await assert.rejects(locus.stage(stage => {
        stage.data.must("game").at(["ready"]).set(true);
        stage.data.must("private").at(["ready"]).set(false);
      }), /durably append/);
      assert.equal(locus.rev, 1);
      assert.equal(map.data.must("game").at(["ready"]).snap(), false);
      assert.equal(map.data.must("private").at(["ready"]).snap(), true);
      persistence.failAppend = new Error("injected direct failure");
      await assert.rejects(locus.data.must("game").at(["ready"]).set(true), /durably append/);
      assert.equal(locus.rev, 1);
      assert.equal(map.data.must("game").at(["ready"]).snap(), false);
    } finally { locus.dispose(); }
    console.log("ok - direct and grouped stage share the durable append gate");
  }

  {
    let map = make_map();
    const locus = create_locus_fixture({ ...authority_definition_from_fixture_options({ ...options(map) }), actions: {
      afterAwait: async (ctx: LocusActionContext<typeof map>) => {
        const input = await Promise.resolve(false);
        ctx.stage.data.must("game").at(["ready"]).set(input);
        ctx.stage.data.must("private").at(["ready"]).set(input);
      },
    } });
    map = locus_map_internal(locus);
    try {
      const outcome = await invoke_fixture_action(locus, "afterAwait");
      assert.equal(outcome.state, "succeeded");
      assert.equal(locus.rev, 1);
      assert.equal(map.data.must("game").at(["ready"]).snap(), false);
      assert.equal(map.data.must("private").at(["ready"]).snap(), false);
    } finally { locus.dispose(); }
    console.log("ok - async action stages synchronously after external work");
  }

  {
    const schema = Hson.schema`<hson:schema:data <object <'count' <number>>>>`;
    let map = hsonLiveMap.fromLibraries({ state: { json: { count: 0 }, schema } });
    const locus = create_locus_fixture({ ...authority_definitions_from_map_fixture(map, [{ name: "state", ownership: "shared" }]) });
    map = locus_map_internal(locus);
    try {
      await locus.stage(stage => {
        stage.data.must("state").at(["count"]).set("temporary" as never);
        stage.data.must("state").at(["count"]).set(1);
      });
      assert.equal(locus.rev, 1);
      await assert.rejects(locus.stage(stage => {
        stage.data.must("state").at(["count"]).set("invalid" as never);
      }));
      assert.equal(locus.rev, 1);
      assert.equal(map.data.must("state").at(["count"]).snap(), 1);
    } finally { locus.dispose(); }
    console.log("ok - stage validates only the final affected Schema candidate");
  }
});
