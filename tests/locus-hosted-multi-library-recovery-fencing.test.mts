import { capture_current_test_snapshot } from "./helpers/authority-current.mts";
import { locus_local_initializer_digest } from "../src/api/locus/locus.local-initializer.ts";
import { test_echo_transport } from "./helpers/echo-websocket-transport.mts";
import { bind_locus_websocket } from "../src/api/locus/locus.websocket.ts";
import { client_projection_map } from "./helpers/client-projection.mts";
import { test_application_catalog } from "./helpers/hosted-catalog.mts";
import assert from "node:assert/strict";
import { Hson, hsonLiveMap, type HsonSchema } from "../src/index.ts";
import { create_echo_aggregate_client_internal } from "../src/api/echo/echo.aggregate-replica.ts";
import { LOCUS_HOSTED_AGGREGATE_SOCKET_FORMAT } from "../src/api/locus/locus.aggregate.protocol.ts";
import { create_locus_hosted_aggregate_authority_internal } from "../src/api/locus/locus.aggregate.authority.ts";
import { internal_livemap_aggregate_authority } from "../src/api/livemap/livemap.internal.ts";
import { capture_selected_authority_projection_snapshot } from "../src/api/locus/locus.authority-projection-snapshot.ts";
import { make_locus_hosted_projection_policy, normalize_locus_effective_projection } from "../src/api/locus/locus.projection.ts";
import type { LocusHostedAggregateDataStage, LocusHostedAggregateStageWriter } from "../src/api/locus/locus.aggregate.ts";
import type { LocusWebSocketLike } from "../src/types/locus.types.ts";
import { create_test_event_emitter } from "./test-events.mjs";

const StateSchema: HsonSchema = Hson.schema`<hson:schema:data <object <'value' <number int min="0">>>>`;


const testEvents = create_test_event_emitter("locus.aggregate-recovery-fencing", undefined, import.meta.url);
let checks = 0;

async function check(name: string, run: () => void | Promise<void>): Promise<void> {
  testEvents.case_begin(name, name);
  try {
    await run();
    testEvents.case_end(name, "pass");
  } catch (error) {
    const message = error instanceof Error ? error.message : "Check failed.";
    testEvents.diagnostic(name, "assertion", message.slice(0, 1_000));
    testEvents.case_end(name, "fail");
    testEvents.terminal("fail");
    throw error;
  }
  checks += 1;
  process.stdout.write(`ok ${checks} - ${name}\n`);
}

function deferred(): Readonly<{ promise: Promise<void>; resolve: () => void }> {
  let resolve = (): void => {};
  const promise = new Promise<void>((done) => { resolve = done; });
  return Object.freeze({ promise, resolve });
}

function socket_pair(): Readonly<{
  client: LocusWebSocketLike;
  server: LocusWebSocketLike;
  sentRequest: (type: string, previousId?: unknown) => Promise<Record<string, unknown>>;
  serverSent: Record<string, unknown>[];
  deliverToClient: (message: Record<string, unknown>) => void;
  disconnect: () => void;
}> {
  const clientMessages = new Set<(raw: string) => void>();
  const serverMessages = new Set<(raw: string) => void>();
  const clientCloses = new Set<(code?: number, reason?: string) => void>();
  const serverCloses = new Set<(code?: number, reason?: string) => void>();
  const clientSent: Record<string, unknown>[] = [];
  const clientSends = new Set<(request: Record<string, unknown>) => void>();
  function sentRequest(type: string, previousId?: unknown): Promise<Record<string, unknown>> {
    const matches = (request: Record<string, unknown>) => request.type === type && request.id !== previousId;
    const sent = clientSent.findLast(matches);
    if (sent !== undefined) return Promise.resolve(sent);
    return new Promise((resolve, reject) => {
      const deadline = setTimeout(() => {
        clientSends.delete(observe);
        reject(new Error(`Expected ${type} request.`));
      }, 5_000);
      const observe = (request: Record<string, unknown>): void => {
        if (!matches(request)) return;
        clearTimeout(deadline);
        clientSends.delete(observe);
        resolve(request);
      };
      clientSends.add(observe);
    });
  }
  const serverSent: Record<string, unknown>[] = [];
  let closed = false;
  const disconnect = (code?: number, reason?: string): void => {
    if (closed) return;
    closed = true;
    for (const listener of [...clientCloses]) listener(code, reason);
    for (const listener of [...serverCloses]) listener(code, reason);
  };
  return Object.freeze({
    client: Object.freeze({
      send(raw: string) {
        const request = JSON.parse(raw) as Record<string, unknown>;
        clientSent.push(request);
        for (const observe of clientSends) observe(request);
        for (const listener of [...serverMessages]) listener(raw);
      },
      close: disconnect,
      onMessage(listener: (raw: string) => void) { clientMessages.add(listener); return () => clientMessages.delete(listener); },
      onClose(listener: (code?: number, reason?: string) => void) { clientCloses.add(listener); return () => clientCloses.delete(listener); },
    }),
    server: Object.freeze({
      send(raw: string) {
        serverSent.push(JSON.parse(raw) as Record<string, unknown>);
        for (const listener of [...clientMessages]) listener(raw);
      },
      close: disconnect,
      onMessage(listener: (raw: string) => void) { serverMessages.add(listener); return () => serverMessages.delete(listener); },
      onClose(listener: (code?: number, reason?: string) => void) { serverCloses.add(listener); return () => serverCloses.delete(listener); },
    }),
    sentRequest,
    serverSent,
    deliverToClient(message: Record<string, unknown>) {
      const raw = JSON.stringify(message);
      for (const listener of [...clientMessages]) listener(raw);
    },
    disconnect,
  });
}

function make_map() {
  return hsonLiveMap.create({ state: { json: { value: 0 }, schema: StateSchema } });
}

function make_projected_map() {
  const source = make_map();
  const complete = capture_current_test_snapshot(internal_livemap_aggregate_authority(source));
  const requested = { libraries: ["state"] };
  const policy = make_locus_hosted_projection_policy(complete.registry, complete.authority,
    test_application_catalog(source), requested, () => requested);
  const effective = normalize_locus_effective_projection(policy, requested);
  if (effective instanceof Promise) throw new Error("Expected synchronous test projection.");
  const snapshot = capture_selected_authority_projection_snapshot(source, effective);
  return { map: client_projection_map({ authority: snapshot, local: {} }),
    projectionDigest: snapshot.projectionDigest, snapshot };
}

function state(draft: LocusHostedAggregateStageWriter): LocusHostedAggregateDataStage {
  const selected = draft.data.must("state");
  if (String(selected.mode) === "document") throw new Error("Expected state data library.");
  return selected;
}

function connect_endpoint(
  server: ReturnType<typeof create_locus_hosted_aggregate_authority_internal>,
  credential?: string,
) {
  const pair = socket_pair();
  bind_locus_websocket(server, pair.server);
  const client = create_echo_aggregate_client_internal({
    transport: test_echo_transport(pair.client),
    logicalMapId: server.logicalMapId,
    ...(credential === undefined ? {} : { session: { credential } }),
  });
  client.attachTransport();
  return Object.freeze({ pair, client });
}

async function attach_replacement(
  server: ReturnType<typeof create_locus_hosted_aggregate_authority_internal>,
  credential: string,
) {
  const replacement = connect_endpoint(server, credential);
  await replacement.client.session.reattach();
  return replacement;
}

function types(messages: readonly Record<string, unknown>[]): unknown[] {
  return messages.map((message) => message.type);
}

await check("replacement after the recovery cut stops plan and body delivery and permits fresh recovery", async () => {
  const entered = deferred();
  const release = deferred();
  let hold = true;
  const server = create_locus_hosted_aggregate_authority_internal({
    libraries: test_application_catalog(make_map()),
    map: make_map(),
    internal: {
      afterRecoveryCut: async () => {
        if (!hold) return;
        hold = false;
        entered.resolve();
        await release.promise;
      },
    },
  });
  const first = connect_endpoint(server);
  const interrupted = first.client.connect();
  await entered.promise;
  const credential = first.client.session.credential;
  assert.ok(credential);
  const replacement = await attach_replacement(server, credential);
  await assert.rejects(interrupted, /fenced/i);
  release.resolve();
  assert.equal((await replacement.client.connect()).revision, 0);
  assert.equal(types(first.pair.serverSent).includes("recovery-plan"), false);
  assert.equal(types(first.pair.serverSent).includes("recovery-caught-up"), false);
  assert.equal(first.client.map, undefined);
  first.client.dispose();
  replacement.client.dispose();
  server.dispose();
});

await check("replacement immediately before caught-up prevents completion and stale body cannot advance the replica", async () => {
  const entered = deferred();
  const release = deferred();
  let hold = true;
  const server = create_locus_hosted_aggregate_authority_internal({
    libraries: test_application_catalog(make_map()),
    map: make_map(),
    internal: {
      beforeRecoveryCaughtUp: async () => {
        if (!hold) return;
        hold = false;
        entered.resolve();
        await release.promise;
      },
    },
  });
  const first = connect_endpoint(server);
  const interrupted = first.client.connect();
  await entered.promise;
  await new Promise<void>(resolve => setImmediate(resolve));
  const revisionAtFence = first.client.lastAppliedRev;
  const credential = first.client.session.credential;
  assert.ok(credential);
  const replacement = await attach_replacement(server, credential);
  await assert.rejects(interrupted, /fenced/i);
  release.resolve();
  await replacement.client.connect();
  assert.equal(types(first.pair.serverSent).includes("recovery-caught-up"), false);
  assert.equal(first.client.lastAppliedRev, revisionAtFence);
  assert.equal(first.client.diagnostics().status, "idle");
  first.client.dispose();
  replacement.client.dispose();
  server.dispose();
});

await check("replacement after caught-up suppresses queued live drain", async () => {
  const entered = deferred();
  const release = deferred();
  let caughtUpCount = 0;
  const server = create_locus_hosted_aggregate_authority_internal({
    libraries: test_application_catalog(make_map()),
    map: make_map(),
    internal: {
      afterRecoveryCaughtUp: async () => {
        caughtUpCount += 1;
        if (caughtUpCount !== 1) return;
        entered.resolve();
        await release.promise;
      },
    },
  });
  const first = connect_endpoint(server);
  const caughtUp = first.client.connect();
  await entered.promise;
  await caughtUp;
  const credential = first.client.session.credential;
  assert.ok(credential);
  await server.stage((draft) => state(draft).at(["value"]).set(1));
  assert.equal(server.rev, 1);
  const replacement = await attach_replacement(server, credential);
  release.resolve();
  assert.equal((await replacement.client.connect()).revision, 1);
  assert.equal(types(first.pair.serverSent).filter((type) => type === "commit").length, 0);
  assert.equal(first.client.lastAppliedRev, 0);
  first.client.dispose();
  replacement.client.dispose();
  server.dispose();
});

await check("stale recovery identity cannot settle a replacement recovery on the same client", async () => {
  const pair = socket_pair();
  const projected = make_projected_map();
  const mirror = projected.map;
  const client = create_echo_aggregate_client_internal({ transport: test_echo_transport(pair.client), map: mirror });
  client.attachTransport();
  const created = client.session.create();
  const createRequest = await pair.sentRequest("session-create");
  pair.deliverToClient({
    type: "session-created",
    format: LOCUS_HOSTED_AGGREGATE_SOCKET_FORMAT,
    id: createRequest.id,
    sessionId: "session-a",
    credential: "aggregate-recovery-credential",
    epoch: 1,
    logicalMapId: client.logicalMapId,
    incarnationId: client.incarnationId,
  });
  await created;
  const recoveryA = client.connect();
  const requestA = await pair.sentRequest("recover");
  pair.deliverToClient({
    type: "session-fenced",
    format: LOCUS_HOSTED_AGGREGATE_SOCKET_FORMAT,
    sessionId: "session-a",
    epoch: 1,
    code: "LOCUS_SESSION_ATTACHMENT_FENCED",
  });
  await assert.rejects(recoveryA, /fenced/i);

  const attached = client.session.reattach();
  const attachRequest = await pair.sentRequest("session-attach");
  pair.deliverToClient({
    type: "session-attached",
    format: LOCUS_HOSTED_AGGREGATE_SOCKET_FORMAT,
    id: attachRequest.id,
    sessionId: "session-a",
    epoch: 2,
    logicalMapId: client.logicalMapId,
    incarnationId: client.incarnationId,
  });
  await attached;
  let replacementSettled = false;
  const recoveryB = client.connect().finally(() => { replacementSettled = true; });
  const requestB = await pair.sentRequest("recover", requestA.id);
  assert.notEqual(requestA.id, requestB.id);
  pair.deliverToClient({
    type: "recovery-caught-up",
    format: LOCUS_HOSTED_AGGREGATE_SOCKET_FORMAT,
    id: requestA.id,
    logicalMapId: client.logicalMapId,
    incarnationId: client.incarnationId,
    registryDigest: client.registryDigest,
    projectionDigest: projected.projectionDigest,
    throughRev: 0,
  });
  await Promise.resolve();
  assert.equal(replacementSettled, false);
  pair.deliverToClient({
    type: "recovery-plan",
    format: LOCUS_HOSTED_AGGREGATE_SOCKET_FORMAT,
    id: requestB.id,
    logicalMapId: client.logicalMapId,
    incarnationId: client.incarnationId,
    registryDigest: client.registryDigest,
    projectionDigest: projected.projectionDigest,
    cutSessionBinding: "1".repeat(32),
    initializerDigest: locus_local_initializer_digest([]),
    headRev: 0,
    outcome: "reconcile",
    reason: "no_usable_revision",
  });
  pair.deliverToClient({ type: "recovery-snapshot", format: LOCUS_HOSTED_AGGREGATE_SOCKET_FORMAT,
    id: requestB.id, snapshot: projected.snapshot, local: [] });
  pair.deliverToClient({
    type: "recovery-caught-up",
    format: LOCUS_HOSTED_AGGREGATE_SOCKET_FORMAT,
    id: requestB.id,
    logicalMapId: client.logicalMapId,
    incarnationId: client.incarnationId,
    registryDigest: client.registryDigest,
    projectionDigest: projected.projectionDigest,
    throughRev: 0,
  });
  assert.equal((await recoveryB).revision, 0);
  client.dispose();
});

await check("physical disconnect settles active recovery and a fresh endpoint can recover", async () => {
  const entered = deferred();
  const release = deferred();
  let hold = true;
  const server = create_locus_hosted_aggregate_authority_internal({
    libraries: test_application_catalog(make_map()),
    map: make_map(),
    internal: {
      afterRecoveryCut: async () => {
        if (!hold) return;
        hold = false;
        entered.resolve();
        await release.promise;
      },
    },
  });
  const first = connect_endpoint(server);
  const interrupted = first.client.connect();
  await entered.promise;
  first.pair.disconnect();
  await assert.rejects(interrupted, /disconnect|interrupt/i);
  release.resolve();
  const replacement = connect_endpoint(server);
  assert.equal((await replacement.client.connect()).revision, 0);
  first.client.dispose();
  replacement.client.dispose();
  server.dispose();
});

await check("replica synchronization failure leaves the attached endpoint usable for unrelated actions", async () => {
  const pair = socket_pair();
  const projected = make_projected_map();
  const client = create_echo_aggregate_client_internal({
    transport: test_echo_transport(pair.client),
    map: projected.map,
  });
  const connecting = client.connect();
  const create = await pair.sentRequest("session-create");
  pair.deliverToClient({
    type: "session-created",
    format: LOCUS_HOSTED_AGGREGATE_SOCKET_FORMAT,
    id: create.id,
    sessionId: "healthy-endpoint-session",
    credential: "healthy-endpoint-credential",
    epoch: 1,
    logicalMapId: client.logicalMapId,
    incarnationId: client.incarnationId,
  });
  const recover = await pair.sentRequest("recover");
  pair.deliverToClient({
    type: "error",
    format: LOCUS_HOSTED_AGGREGATE_SOCKET_FORMAT,
    id: recover.id,
    code: "LOCUS_SYNC_CUT_TOO_LARGE",
    message: "The current authorized cut exceeds the transfer limit.",
  });
  await assert.rejects(connecting, /transfer limit/i);
  assert.equal(client.diagnostics().status, "failed");
  assert.equal(client.session.status, "attached");

  const action = client.action("endpoint-probe");
  const request = await pair.sentRequest("action");
  assert.equal(typeof request.id, "string");
  assert.equal(typeof request.requestId, "string");
  assert.equal(typeof request.attemptId, "string");
  pair.deliverToClient({
    type: "ack",
    format: LOCUS_HOSTED_AGGREGATE_SOCKET_FORMAT,
    id: request.id,
    requestId: request.requestId,
    attemptId: request.attemptId,
    ok: true,
    seq: 0,
  });
  assert.equal((await action).type, "ack");
  assert.equal(client.diagnostics().status, "failed");
  client.dispose();
});

testEvents.terminal("pass");
process.stdout.write(`Hosted multi-library recovery fencing acceptance checks passed (${checks}).\n`);
