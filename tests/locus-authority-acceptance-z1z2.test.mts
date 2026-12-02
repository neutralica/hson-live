import { bind_locus_websocket } from "../src/api/locus/locus.websocket.ts";
import assert from "node:assert/strict";
import { Hson, hsonLiveMap, type HsonSchema } from "../src/index.ts";
import { create_locus_hosted_aggregate_authority_internal } from "../src/api/locus/locus.aggregate.authority.ts";
import { create_locus_hosted_aggregate_internal, type LocusHostedAggregateStageWriter } from "../src/api/locus/locus.aggregate.ts";
import { internal_livemap_aggregate_authority } from "../src/api/livemap/livemap.internal.ts";
import { encode_locus_client_message } from "../src/api/locus/locus.protocol.ts";
import type { LocusWebSocketLike } from "../src/types/locus.types.ts";
import { LocusSynchronizationInvalidation } from "../src/api/locus/locus.transport.internal.ts";
import type { LocusOrderedSynchronizationOutput } from "../src/api/locus/locus.transport.internal.ts";
import type { LocusHostedAggregateRecoveryCursor } from "../src/api/locus/locus.aggregate.transport.internal.ts";
import { test } from "node:test";

await test("Locus authority installs commands independently of current-cut recipients", async () => {
  const schema: HsonSchema = Hson.schema`<hson:schema:data <object <'value' <string>>>>`;
  function make_map() {
    return hsonLiveMap.fromLibraries({
      A: { json: { value: "A0" }, schema },
      B: { json: { value: "B0" }, schema },
    });
  }
  const libraries = [
    { name: "A", ownership: "shared" as const },
    { name: "B", ownership: "shared" as const },
  ];
  function set_value(draft: LocusHostedAggregateStageWriter, name: "A" | "B", value: string) {
    const library = draft.data.must(name);
    if (String(library.mode) === "document") throw new Error("Expected data Library.");
    library.at(["value"]).set(value);
  }
  function deferred() {
    let resolve!: () => void;
    const promise = new Promise<void>((done) => { resolve = done; });
    return { promise, resolve };
  }
  function pair() {
    const toServer = new Set<(raw: string) => void>();
    const toClient = new Set<(raw: string) => void>();
    const received: Record<string, unknown>[] = [];
    const client: LocusWebSocketLike = {
      send(raw) { for (const listener of toServer) listener(raw); }, close() {},
      onMessage(listener) { toClient.add(listener); return () => { toClient.delete(listener); }; },
      onClose() { return () => {}; },
    };
    const socket: LocusWebSocketLike = {
      send(raw) { received.push(JSON.parse(raw)); for (const listener of toClient) listener(raw); }, close() {},
      onMessage(listener) { toServer.add(listener); return () => { toServer.delete(listener); }; },
      onClose() { return () => {}; },
    };
    return { client, socket, received };
  }
  async function settle() { await new Promise<void>((resolve) => setTimeout(resolve, 0)); }
  function messages(connection: ReturnType<typeof pair>, type: string) {
    return connection.received.filter((message) => message.type === type);
  }
  async function session(server: { logicalMapId: string }, selected: "A" | "B", recover = true) {
    const connection = pair();
    const close = bind_locus_websocket(server, connection.socket);
    connection.client.send(encode_locus_client_message({ type: "session-create", id: `create-${selected}`, projection: { libraries: [selected] } }));
    await settle();
    const created = messages(connection, "session-created")[0];
    assert.ok(created);
    if (recover) {
      connection.client.send(JSON.stringify({ type: "recover", id: `recover-${selected}`, logicalMapId: server.logicalMapId }));
      await settle();
      assert.equal(messages(connection, "recovery-caught-up").length, 1);
    }
    return { ...connection, close, credential: created.credential };
  }

  // A representation too large for one feed leaves the authority and
  // another recipient's ordered feed intact.
  {
    const map = make_map();
    const host = create_locus_hosted_aggregate_authority_internal({ map, libraries,
      defaultProjection: { libraries: ["A"] }, authorizeProjection: ({ requested }) => requested });
    let installed = 0;
    internal_livemap_aggregate_authority(map).observe(() => { installed += 1; });
    const a = await session(host, "A");
    const b = await session(host, "B");
    const huge = "X".repeat(4_500_000);
    await host.stage((draft) => {
      draft.data.must("A").at(["value"]).set(huge);
      draft.data.must("B").at(["value"]).set("B-small");
    });
    assert.deepEqual([map.rev, installed], [1, 1]);
    assert.equal(messages(a, "commit").length, 0);
    assert.equal(messages(b, "commit").length, 1);
    await host.stage((draft) => draft.data.must("A").at(["value"]).set("A-small"));
    assert.deepEqual([map.rev, installed], [2, 2]);
    assert.equal(messages(a, "commit").length, 0);
    assert.equal(messages(b, "progress").length, 1);
    assert.equal(map.data.must("A").snap(["value"]), "A-small");
    assert.equal(map.data.must("B").snap(["value"]), "B-small");
    host.dispose();
  }

  // A disconnected credential carries no publication obligation. The new
  // feed gets a fresh snapshot even when the missed effect exceeded its live bound.
  {
    const map = make_map();
    const server = create_locus_hosted_aggregate_authority_internal({ map, libraries,
      authorizeProjection: ({ requested }) => requested, maxWireBytes: 30_000 });
    const disconnected = await session(server, "A");
    disconnected.close();
    assert.equal(server.sessions.debug().disconnectedSessionCount, 1);
    await server.stage((draft) => set_value(draft, "A", "X".repeat(40_000)));
    assert.equal(server.rev, 1);
    const attached = pair();
    bind_locus_websocket(server, attached.socket);
    attached.client.send(encode_locus_client_message({ type: "session-attach", id: "reattach-A", credential: disconnected.credential }));
    await settle();
    assert.equal(messages(attached, "session-attached").length, 1);
    attached.client.send(JSON.stringify({ type: "recover", id: "recovery-A", logicalMapId: server.logicalMapId }));
    await settle();
    assert.equal(messages(attached, "recovery-caught-up").length, 1);
    assert.equal((messages(attached, "recovery-snapshot")[0]?.snapshot as { revision: number })?.revision, 1);
    assert.equal(messages(attached, "commit").length, 0);
    await server.stage((draft) => set_value(draft, "B", "B-small"));
    assert.equal(server.rev, 2);
    assert.equal(messages(attached, "progress").length, 1);
    server.dispose();
  }

  // A revoked session has no graph publication entitlement.
  {
    const map = make_map();
    const server = create_locus_hosted_aggregate_authority_internal({ map, libraries,
      authorizeProjection: ({ requested }) => requested, maxWireBytes: 30_000 });
    const revoked = await session(server, "A");
    const sessionId = messages(revoked, "session-created")[0]?.sessionId;
    if (typeof sessionId !== "string") throw new Error("Expected session ID.");
    assert.equal(server.sessions.revoke(sessionId), true);
    await server.stage((draft) => set_value(draft, "A", "X".repeat(40_000)));
    assert.equal(server.rev, 1);
    server.dispose();
  }

  // The recovery ID bound is enforced at ingress, including a direct recovery
  // request that would otherwise exceed the synchronization envelope bound.
  {
    const map = make_map();
    const server = create_locus_hosted_aggregate_authority_internal({ map, libraries,
      authorizeProjection: ({ requested }) => requested });
    const connection = await session(server, "A", false);
    connection.client.send(JSON.stringify({ type: "recover", id: "r".repeat(1_025), logicalMapId: server.logicalMapId }));
    await settle();
    assert.equal(messages(connection, "recovery-caught-up").length, 0);
    assert.equal(messages(connection, "error").some((message) => message.code === "LOCUS_PROTOCOL_INVALID"), true);
    server.dispose();
  }

  // A held transfer is invalidated if its successor cannot fit. Its replacement
  // installs the already accepted revision without any disconnected operations.
  {
    const map = make_map();
    const held = deferred();
    const entered = deferred();
    let hold = true;
    const server = create_locus_hosted_aggregate_authority_internal({ map, libraries,
      authorizeProjection: ({ requested }) => requested, maxWireBytes: 30_000,
      internal: { afterRecoveryCut: async () => { if (hold) { entered.resolve(); await held.promise; } } } });
    const attachment = server.attach(() => {});
    await attachment.operations.submit({ type: "session-create", id: "create-A", projection: { libraries: ["A"] } });
    const first: LocusOrderedSynchronizationOutput[] = [];
    let invalidation: unknown;
    attachment.synchronization.open({ type: "recover", id: "recover-A", logicalMapId: server.logicalMapId },
      output => { first.push(output); }, cause => { invalidation = cause; });
    await entered.promise;
    await server.stage((draft) => set_value(draft, "A", "X".repeat(40_000)));
    assert.equal(server.rev, 1);
    assert.ok(invalidation instanceof LocusSynchronizationInvalidation);
    assert.equal(invalidation.code, "LOCUS_SYNC_FEED_OVERFLOW");
    hold = false;
    held.resolve();
    const second: LocusOrderedSynchronizationOutput[] = [];
    attachment.synchronization.open({ type: "recover", id: "fresh-A", logicalMapId: server.logicalMapId },
      output => { second.push(output); });
    await settle();
    assert.deepEqual(first, []);
    assert.deepEqual(second.map(output => output.type), ["recovery-plan", "recovery-snapshot", "recovery-caught-up"]);
    assert.equal(second.find(output => output.type === "recovery-snapshot")?.snapshot.revision, 1);
    await server.stage((draft) => set_value(draft, "B", "B-small"));
    assert.equal(server.rev, 2);
    assert.equal(second.find(output => output.type === "progress")?.progress.rev, 2);
    attachment.close();
    server.dispose();
  }

  // One decision qualifies create/attach and first feed. Reopening an attached
  // feed qualifies current policy once. Equal revision alone cannot confirm.
  {
    const map = make_map();
    let allowed = "A";
    let decisions = 0;
    const server = create_locus_hosted_aggregate_authority_internal({ map, libraries,
      authorizeProjection: () => { decisions += 1; return { libraries: [allowed] }; } });
    const first = server.attach(() => {});
    const created = await first.operations.submit({ type: "session-create", id: "create",
      projection: { libraries: ["A", "B"] } });
    assert.equal(created.type, "session-created");
    if (created.type !== "session-created") throw new Error("Expected session.");
    const open = async (attachment: typeof first, id: string, cursor?: LocusHostedAggregateRecoveryCursor) => {
      const outputs: LocusOrderedSynchronizationOutput[] = [];
      attachment.synchronization.open({ type: "recover", id, logicalMapId: server.logicalMapId,
        ...(cursor === undefined ? {} : { cursor }) }, output => { outputs.push(output); });
      await settle();
      return outputs;
    };
    const initial = await open(first, "first");
    assert.equal(decisions, 1);
    const plan = initial.find(output => output.type === "recovery-plan");
    if (plan === undefined) throw new Error("Expected current-cut plan.");
    const cursor = { incarnationId: plan.incarnationId, registryDigest: plan.registryDigest,
      projectionDigest: plan.projectionDigest, projectionSequence: plan.projectionSequence ?? 0,
      lastAppliedRev: plan.headRev, cutSessionBinding: plan.cutSessionBinding };
    const equal = await open(first, "equal", cursor);
    assert.equal(decisions, 2);
    assert.equal(equal[0]?.type === "recovery-plan" && equal[0].outcome, "current");
    assert.equal(equal.some(output => output.type === "recovery-snapshot"), false);
    const unqualified = await open(first, "unqualified", { ...cursor, cutSessionBinding: "0".repeat(32) });
    assert.equal(decisions, 3);
    assert.equal(unqualified[0]?.type === "recovery-plan" && unqualified[0].outcome, "reconcile");
    allowed = "B";
    const next = server.attach(() => {});
    assert.equal((await next.operations.submit({ type: "session-attach", id: "attach", credential: created.credential })).type, "session-attached");
    assert.equal(decisions, 4);
    const replacement = await open(next, "new-grant", cursor);
    assert.equal(decisions, 4);
    assert.equal(replacement[0]?.type === "recovery-plan" && replacement[0].outcome, "reconcile");
    assert.deepEqual(replacement.find(output => output.type === "recovery-snapshot")?.snapshot.libraries.map(library => library.name), ["B"]);
    assert.deepEqual(await open(first, "stale", cursor), []);
    await server.stage(draft => set_value(draft, "A", "A1"));
    await server.stage(draft => set_value(draft, "B", "B1"));
    assert.deepEqual(replacement.slice(-2).map(output => output.type), ["progress", "commit"]);
    assert.equal(decisions, 4);
    first.close();
    next.close();
    server.dispose();
  }

  // Request metadata for a feed is current authorization evidence. A changed
  // HTTP context bypasses the first-feed ticket and retains its own scope.
  {
    const map = make_map();
    const contexts: unknown[] = [];
    const server = create_locus_hosted_aggregate_authority_internal({ map, libraries,
      defaultProjection: { libraries: ["A", "B"] },
      authorizeProjection: ({ connection }) => {
        contexts.push(connection?.attachment);
        return { libraries: [connection?.attachment === "old" ? "A" : "B"] };
      } });
    const attachment = server.attach(() => {}, { principalId: "reader", attachment: "old" });
    await attachment.operations.submit({ type: "session-create", id: "context-create" });
    const outputs: LocusOrderedSynchronizationOutput[] = [];
    attachment.synchronization.open({ type: "recover", id: "context-feed", logicalMapId: server.logicalMapId },
      output => { outputs.push(output); }, undefined, { principalId: "reader", attachment: "new" });
    await settle();
    assert.deepEqual(contexts, ["old", "new"]);
    assert.deepEqual(outputs.find(output => output.type === "recovery-snapshot")?.snapshot.libraries.map(library => library.name), ["B"]);
    attachment.close();
    server.dispose();
  }

  // A caller awaiting a finite operation settles when the authority is disposed.
  {
    const entered = deferred(), release = deferred();
    const server = create_locus_hosted_aggregate_authority_internal({ map: make_map(), libraries,
      defaultProjection: { libraries: ["A"] }, authorizeProjection: async ({ requested }) => {
        entered.resolve();
        await release.promise;
        return requested;
      } });
    const attachment = server.attach(() => {});
    const pending = attachment.operations.submit({ type: "session-create", id: "terminal" });
    await entered.promise;
    server.dispose();
    await assert.rejects(pending, /closed/i);
    release.resolve();
  }

  // Synchronous activity observers can displace a feed while it opens.
  // A displaced opening releases its activity and sends no graph frames.
  {
    let activity = 0;
    let close = () => {};
    const server = create_locus_hosted_aggregate_authority_internal({ map: make_map(), libraries,
      internal: { acquireRecoveryActivity() {
        activity += 1;
        close();
        return () => { activity -= 1; };
      } } });
    const attachment = server.attach(() => {});
    close = attachment.close;
    await attachment.operations.submit({ type: "session-create", id: "create-interrupted" });
    const outputs: LocusOrderedSynchronizationOutput[] = [];
    attachment.synchronization.open({ type: "recover", id: "interrupted", logicalMapId: server.logicalMapId },
      output => { outputs.push(output); });
    await settle();
    assert.equal(activity, 0);
    assert.equal(server.debug().connections, 0);
    assert.deepEqual(outputs, []);
    server.dispose();
  }

  // A feed opened from an installation observer already includes that
  // installed revision in its cut. Its first successor must be the next turn.
  {
    const map = make_map();
    const server = create_locus_hosted_aggregate_authority_internal({ map, libraries,
      defaultProjection: { libraries: ["A"] }, authorizeProjection: ({ requested }) => requested });
    const attachment = server.attach(() => {});
    await attachment.operations.submit({ type: "session-create", id: "create" });
    const outputs: LocusOrderedSynchronizationOutput[] = [];
    const stop = map.commits.observe(() => {
      stop();
      attachment.synchronization.open({ type: "recover", id: "reentrant", logicalMapId: server.logicalMapId },
        output => { outputs.push(output); });
    });
    await server.stage(draft => set_value(draft, "A", "A1"));
    await server.stage(draft => set_value(draft, "A", "A2"));
    await settle();
    assert.equal(outputs.find(output => output.type === "recovery-snapshot")?.snapshot.revision, 1);
    assert.deepEqual(outputs.flatMap(output => output.type === "commit" ? [output.commit.commit.rev] : []), [2]);
    attachment.close();
    server.dispose();
  }

  // A failed preparation leaves the installed state and management reservation usable.
  {
    const map = make_map();
    const engine = internal_livemap_aggregate_authority(map);
    let fail = true;
    const host = create_locus_hosted_aggregate_internal({ map, beforeInstall(transition) {
      const library = engine.libraries()[0]!;
      assert.throws(() => engine.acquireLocalProjectedIdentity(library, [], "00004b001"), /reserved/i);
      assert.doesNotThrow(() => engine.preparedSystemRoot(transition));
      if (fail) throw new Error("injected publication preparation failure");
    } });
    await assert.rejects(host.stage(draft => set_value(draft, "A", "A1")), /preparation failure/i);
    assert.equal(map.rev, 0);
    assert.equal(map.data.must("A").snap(["value"]), "A0");
    fail = false;
    await host.stage(draft => set_value(draft, "A", "A2"));
    assert.equal(map.rev, 1);
    assert.equal(map.data.must("A").snap(["value"]), "A2");
    engine.acquireLocalProjectedIdentity(engine.libraries()[0]!, [], "00004b001");
    assert.deepEqual(engine.resolveQuid("00004b001")?.path, []);
    host.dispose();
  }

  // Fault in mandatory topology bookkeeping after installation fences publication
  // and leaves the map's management claim in place.
  {
    const map = make_map();
    let fault: unknown;
    let published = 0;
    const host = create_locus_hosted_aggregate_internal({ map, onFault: cause => { fault = cause; } });
    host.on_commit(() => { published += 1; });
    const failure = new Error("injected postinstall fault");
    await assert.rejects(host.add_libraries_internal({ added: { json: { count: 1 } } },
      () => { throw failure; }), error => error === failure);
    assert.equal(fault, failure);
    assert.equal(map.rev, 1);
    assert.equal(published, 0);
    assert.equal(map.data.must("added").snap(["count"]), 1);
    await assert.rejects(host.stage(draft => set_value(draft, "A", "A2")), /faulted/i);
    host.dispose();
    assert.throws(() => map.data.must("A").at(["value"]).set("standalone"), /managed|Locus/i);
  }

  process.stdout.write("Z1/Z2 authority acceptance and current-cut delivery passed.\n");
});
