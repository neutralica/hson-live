import { capture_current_test_snapshot } from "./helpers/authority-current.mts";
import { locus_map_internal } from "../src/internal/governor-maps.js";
import { invoke_fixture_action, create_locus_fixture, authority_definition_from_fixture_options } from "./helpers/locus-definition-fixture.mts";
import { test_echo_transport } from "./helpers/echo-websocket-transport.mts";
import { bind_locus_websocket } from "../src/api/locus/locus.websocket.ts";
import { create_recovery_test_driver } from "./helpers/replica-driver.mts";
import { client_projection_map } from "./helpers/client-projection.mts";
import { test_public_projection } from "./helpers/hosted-catalog.mts";
import assert from "node:assert/strict";
import { Hson, HsonDataValue, hsonLiveHost, hsonLiveMap, type HsonSchema, type LiveMap } from "../src/index.ts";
import { internal_livemap_aggregate_authority } from "../src/api/livemap/livemap.internal.ts";
import { capture_selected_authority_projection_snapshot } from "../src/api/locus/locus.authority-projection-snapshot.ts";
import { make_locus_hosted_projection_policy, normalize_locus_effective_projection } from "../src/api/locus/locus.projection.ts";
import type { LocusProjectionAuthorizer, LocusWebSocketLike } from "../src/types/locus.types.ts";
import { install_fake_document } from "./helpers/fake-document.mts";
import { create_test_event_emitter } from "./test-events.mjs";

const StateSchema: HsonSchema = Hson.schema`<hson:schema:data <object <'value' <number int min=0>>>>`;
const OtherSchema: HsonSchema = Hson.schema`<hson:schema:data <object <'value' <number int min=0>>>>`;
const PageSchema: HsonSchema = Hson.schema.fromHson(`<schema "hson:schema" type "document" tag "html" content <sequence [<tag "head" content "empty">, <tag "body" content <sequence [<tag "main" content "empty">]>>]>>` as Parameters<typeof Hson.schema.fromHson>[0]);


const testEvents = create_test_event_emitter("locus.aggregate-action-pipeline", undefined, import.meta.url);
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

function make_map() {
  return hsonLiveMap.create({
    state: { json: { value: 0 }, schema: StateSchema },
    other: { json: { value: 0 }, schema: OtherSchema },
    page: { document: "<main/>", schema: PageSchema },
  });
}

function make_projected_map(source: LiveMap): LiveMap {
  const complete = capture_current_test_snapshot(internal_livemap_aggregate_authority(source));
  const configured = test_public_projection(source);
  const policy = make_locus_hosted_projection_policy(complete.registry, complete.authority,
    configured.libraries, configured.defaultProjection, configured.authorizeProjection);
  const effective = normalize_locus_effective_projection(policy, configured.defaultProjection);
  if (effective instanceof Promise) throw new Error("Expected synchronous test projection.");
  return client_projection_map({ authority: capture_selected_authority_projection_snapshot(source, effective), local: {} });
}

async function activate_echo(echo: Readonly<{
  connect: () => unknown;
  session: Readonly<{ credential: string | undefined; create: () => Promise<unknown>; reattach: () => Promise<unknown> }>;
  completeRecovery: () => Promise<unknown>;
}>): Promise<void> {
  echo.connect();
  if (echo.session.credential === undefined) await echo.session.create();
  else await echo.session.reattach();
  await echo.completeRecovery();
}

function wait_for_revision(map: ReturnType<typeof make_map>, revision: number): Promise<void> {
  if (map.rev >= revision) return Promise.resolve();
  return new Promise((resolve) => {
    const stop = map.commits.observe(() => {
      if (map.rev < revision) return;
      stop();
      resolve();
    });
  });
}

function socket_pair(): Readonly<{
  client: LocusWebSocketLike;
  server: LocusWebSocketLike;
  received: readonly Readonly<{ type?: string; requestId?: string }>[];
  dropNextActionResult: () => void;
  disconnect: () => void;
}> {
  const clientMessages = new Set<(raw: string) => void>();
  const serverMessages = new Set<(raw: string) => void>();
  const clientCloses = new Set<(code?: number, reason?: string) => void>();
  const serverCloses = new Set<(code?: number, reason?: string) => void>();
  let dropActionResult = false;
  let closed = false;
  const received: Readonly<{ type?: string; requestId?: string }>[] = [];
  const disconnect = (code?: number, reason?: string): void => {
    if (closed) return;
    closed = true;
    for (const listener of [...clientCloses]) listener(code, reason);
    for (const listener of [...serverCloses]) listener(code, reason);
  };
  const client = Object.freeze({
    send(raw: string) { for (const listener of [...serverMessages]) listener(raw); },
    close: disconnect,
    onMessage(listener: (raw: string) => void) { clientMessages.add(listener); return () => clientMessages.delete(listener); },
    onClose(listener: (code?: number, reason?: string) => void) { clientCloses.add(listener); return () => clientCloses.delete(listener); },
  });
  const server = Object.freeze({
    send(raw: string) {
      const message = JSON.parse(raw) as { type?: string; requestId?: string };
      if (dropActionResult && (message.type === "ack" || message.type === "error") && message.requestId !== undefined) {
        dropActionResult = false;
        return;
      }
      received.push(message);
      for (const listener of [...clientMessages]) listener(raw);
    },
    close: disconnect,
    onMessage(listener: (raw: string) => void) { serverMessages.add(listener); return () => serverMessages.delete(listener); },
    onClose(listener: (code?: number, reason?: string) => void) { serverCloses.add(listener); return () => serverCloses.delete(listener); },
  });
  return Object.freeze({ client, server, received, dropNextActionResult: () => { dropActionResult = true; }, disconnect });
}

function deferred() {
  let resolve: () => void = () => {};
  const promise = new Promise<void>((done) => { resolve = done; });
  return Object.freeze({ promise, resolve });
}

install_fake_document();

await check("aggregate application handlers receive session origin externally and direct origin for trusted dispatch", async () => {
  const origins: unknown[] = [];
  const locus = create_locus_fixture({ ...authority_definition_from_fixture_options({ ...test_public_projection(make_map()), map: make_map() }),
    authorizeFixtureAction: ({ action }) => action === "probe", actions: {
      probe(context) { origins.push(context.origin); },
    } });
  const pair = socket_pair();
  bind_locus_websocket(locus, pair.server);
  const echo = create_recovery_test_driver({ transport: test_echo_transport(pair.client), map: make_projected_map(locus_map_internal(locus)) });
  await activate_echo(echo);
  const external = await echo.action("probe");
  assert.equal(external.type, "ack");
  assert.deepEqual(origins[0], {
    kind: "session",
    sessionId: echo.session.sessionId,
    epoch: echo.session.epoch,
    resumable: true,
  });
  const trusted = await invoke_fixture_action(locus, "probe");
  assert.equal(trusted.state, "succeeded");
  assert.deepEqual(origins[1], { kind: "direct" });
  echo.dispose();
  locus.dispose();
});

await check("independent aggregate endpoints use reload-safe client and request identities at equal time", async () => {
  const originalDateNow = Date.now;
  const hadOwnRandomUuid = Object.hasOwn(globalThis.crypto, "randomUUID");
  const originalRandomUuid = globalThis.crypto.randomUUID;
  let nextUuid = 0;
  Date.now = () => 1_700_000_000_000;
  Object.defineProperty(globalThis.crypto, "randomUUID", {
    configurable: true,
    value: () => {
      nextUuid += 1;
      return `00000000-0000-4000-8000-${nextUuid.toString().padStart(12, "0")}`;
    },
  });

  const firstPair = socket_pair();
  const secondPair = socket_pair();
  const explicitPair = socket_pair();
  const first = hsonLiveMap.echo.create({ transport: test_echo_transport(firstPair.client) });
  const second = hsonLiveMap.echo.create({ transport: test_echo_transport(secondPair.client) });
  const explicit = hsonLiveMap.echo.create({
    transport: test_echo_transport(explicitPair.client),
    clientId: "caller-owned-client-id",
  });
  try {
    assert.notEqual(first.clientId, second.clientId);
    assert.equal(explicit.clientId, "caller-owned-client-id");
    const firstAction = first.action("identity-probe", { value: 1 });
    const secondAction = second.action("identity-probe", { value: 1 });
    void firstAction.catch(() => {});
    void secondAction.catch(() => {});
    assert.notEqual(firstAction.request.requestId, secondAction.request.requestId);
  } finally {
    first.dispose();
    second.dispose();
    explicit.dispose();
    Date.now = originalDateNow;
    if (hadOwnRandomUuid) {
      Object.defineProperty(globalThis.crypto, "randomUUID", { configurable: true, value: originalRandomUuid });
    } else {
      delete (globalThis.crypto as { randomUUID?: () => string }).randomUUID;
    }
  }
});

await check("aggregate retry request payloads detach nested records and arrays from caller mutation", async () => {
  const locus = create_locus_fixture({ ...authority_definition_from_fixture_options({ ...test_public_projection(make_map()), map: make_map() }),
    authorizeFixtureAction: ({ action }) => action === "stable", actions: {
      stable: (_context, payload) => payload,
    } });
  const pair = socket_pair();
  bind_locus_websocket(locus, pair.server);
  const echo = create_recovery_test_driver({ transport: test_echo_transport(pair.client), map: make_projected_map(locus_map_internal(locus)) });
  await activate_echo(echo);

  const payload = {
    nested: { value: 1 },
    rows: [[1, 2], { label: "original" }],
  };
  const initial = echo.action("stable", payload);
  const retained = initial.request.payload;
  assert.equal(typeof retained, "object");
  const retainedView = Hson.data.from(retained!).materialize() as typeof payload;
  assert.notEqual(retained, payload);
  assert.notEqual(retainedView.nested, payload.nested);
  assert.notEqual(retainedView.rows, payload.rows);
  assert.notEqual(retainedView.rows[0], payload.rows[0]);
  assert.equal(Object.isFrozen(retained), true);
  assert.equal((await initial).type, "ack");

  const unchangedRetry = await echo.retryAction(initial.request);
  assert.equal(unchangedRetry.type, "ack");
  if (unchangedRetry.type === "ack") assert.equal(unchangedRetry.delivery, "cached");

  payload.nested.value = 2;
  const firstRow = payload.rows[0];
  if (Array.isArray(firstRow)) firstRow.push(3);
  const row = payload.rows[1];
  if (!Array.isArray(row)) row.label = "caller-mutated";

  const retry = echo.retryAction(initial.request);
  const retryPayload = retry.request.payload;
  assert.equal(typeof retryPayload, "object");
  assert.deepEqual(Hson.data.from(retryPayload!).materialize(), {
    nested: { value: 1 },
    rows: [[1, 2], { label: "original" }],
  });
  assert.equal(retryPayload, retained);
  const result = await retry;
  assert.equal(result.type, "ack");
  if (result.type === "ack") assert.equal(result.delivery, "cached");

  echo.dispose();
  locus.dispose();
});

await check("a read-only Session cannot submit a built-in write while a writable Session can", async () => {
  const authority = make_map();
  const config = test_public_projection(authority);
  const locus = create_locus_fixture({
    ...authority_definition_from_fixture_options({ ...config, map: authority }),
    authorizeProjection: ({ connection }) => ({
      ...config.authorizeProjection(),
      writableDocuments: connection?.principalId === "editor" ? ["page"] : [],
    }),
  });
  const viewerPair = socket_pair();
  bind_locus_websocket(locus, viewerPair.server, { principalId: "viewer" });
  const viewer = hsonLiveMap.echo.create({ transport: test_echo_transport(viewerPair.client) });
  const editorPair = socket_pair();
  bind_locus_websocket(locus, editorPair.server, { principalId: "editor" });
  const echoMap = make_projected_map(locus_map_internal(locus));
  const editor = create_recovery_test_driver({ transport: test_echo_transport(editorPair.client), map: echoMap });
  const target = { kind: "path" as const, path: [0] };
  try {
    viewer.connect();
    await viewer.session.create();
    const denied = await viewer.action("document.attrs.set", {
      library: "page", target, name: "blocked", value: "no",
    });
    assert.ok(denied.type === "error" && denied.error.code === "LOCUS_ACTION_FORBIDDEN");
    assert.equal(denied.delivery, "rejected");
    assert.equal(locus.rev, 0);
    assert.equal(locus.doc.must("page").document.attrs.get(target, "blocked"), undefined);
    await activate_echo(editor);
    const accepted = await editor.action("document.attrs.set", {
      library: "page", target, name: "title", value: "accepted",
    });
    assert.equal(accepted.type, "ack");
    assert.equal(locus.rev, 1);
    assert.equal(echoMap.rev, 1);
    assert.equal(echoMap.doc.must("page").document.attrs.get(target, "title"), "accepted");
  } finally {
    viewer.dispose();
    editor.dispose();
    locus.dispose();
  }
});

await check("application Data Schema validation precedes authorization and mutation", async () => {
  const authority = make_map();
  let authorizations = 0;
  const locus = create_locus_fixture({
    ...authority_definition_from_fixture_options({ ...test_public_projection(authority), map: authority,
      authorizeFixtureAction() { authorizations += 1; return true; } }),
    actions: {
      validated: {
        args: { schema: StateSchema, required: true },
        handler(context, payload) {
          const value = payload?.materialize() as { value: number };
          context.stage.data.must("state").at(["value"]).set(value.value);
        },
      },
    },
  });
  const pair = socket_pair();
  bind_locus_websocket(locus, pair.server);
  const echo = create_recovery_test_driver({ transport: test_echo_transport(pair.client), map: make_projected_map(locus_map_internal(locus)) });
  await activate_echo(echo);
  const invalid = await echo.action("validated", { value: "wrong" } as never);
  assert.equal(invalid.type, "error");
  if (invalid.type === "error") assert.equal(invalid.error.code, "LOCUS_SCHEMA_INVALID_PAYLOAD");
  assert.equal(authorizations, 0);
  assert.equal(locus.rev, 0);
  const accepted = await echo.action("validated", { value: 3 });
  assert.equal(accepted.type, "ack");
  assert.equal(authorizations, 2, "authorize at admission and again on execution");
  assert.equal(locus.data.must("state").snap(["value"]), 3);
  echo.dispose();
  locus.dispose();
});

await check("resumable session reattachment retains one projected aggregate authority domain", async () => {
  const authority = make_map();
  let sessionNumber = 0;
  const locus = create_locus_fixture({ ...authority_definition_from_fixture_options({ ...test_public_projection(authority), map: authority, sessionId: () => `aggregate-session-${++sessionNumber}`, sessions: { graceMs: 10_000, credential: () => "aggregate-session-credential-0001" } }),
    authorizeFixtureAction: ({ action }) => action === "state-set", actions: {
      "state-set": async (context, payload) => {
        const value = (payload === undefined ? undefined : (payload).materialize()) as { value: number };
        await (() => { const draft = context.stage; draft.data.must("state").at(["value"]).set(value.value); })();
      },
    } });
  const firstPair = socket_pair();
  bind_locus_websocket(locus, firstPair.server, { principalId: "principal-a" });
  const first = create_recovery_test_driver({ transport: test_echo_transport(firstPair.client), map: make_projected_map(locus_map_internal(locus)), clientId: "stable-aggregate-client" });
  await activate_echo(first);
  const credential = first.session.credential;
  const sessionId = first.session.sessionId;
  assert.ok(credential);
  await first.action("state-set", { value: 1 });
  firstPair.disconnect();
  first.dispose();

  const secondPair = socket_pair();
  bind_locus_websocket(locus, secondPair.server, { principalId: "principal-a" });
  const second = create_recovery_test_driver({
    transport: test_echo_transport(secondPair.client),
    map: make_projected_map(locus_map_internal(locus)),
    clientId: "stable-aggregate-client",
    session: { credential },
  });
  await activate_echo(second);
  assert.equal(second.session.sessionId, sessionId);
  assert.equal(second.session.epoch, 2);
  assert.equal(second.session.logicalMapId, locus.logicalMapId);
  assert.equal(second.session.incarnationId, locus.incarnationId);
  assert.equal(second.session.debug().reattachCount, 1);
  await second.action("state-set", { value: 2 });
  assert.equal(locus.data.must("state").snap(["value"]), 2);
  assert.equal(locus.rev, 2);
  second.dispose();
  locus.dispose();
});

await check("retry, dedupe conflict, and action status use the hosted request contract", async () => {
  const authority = make_map();
  let executions = 0;
  const locus = create_locus_fixture({ ...authority_definition_from_fixture_options({ ...test_public_projection(authority), map: authority, sessions: { graceMs: 10_000, credential: () => "aggregate-dedupe-credential-01" } }),
    authorizeFixtureAction: ({ action }) => action === "state-set", actions: {
      "state-set": async (context, payload) => {
        const value = (payload === undefined ? undefined : (payload).materialize()) as { value: number };
        executions += 1;
        await (() => { const draft = context.stage; draft.data.must("state").at(["value"]).set(value.value); })();
      },
    } });
  const firstPair = socket_pair();
  bind_locus_websocket(locus, firstPair.server);
  const first = create_recovery_test_driver({ transport: test_echo_transport(firstPair.client), map: make_projected_map(locus_map_internal(locus)), clientId: "dedupe-client" });
  await activate_echo(first);
  const credential = first.session.credential;
  firstPair.dropNextActionResult();
  const pending = first.action("state-set", { value: 7 });
  await wait_for_revision(locus_map_internal(locus), 1);
  firstPair.disconnect();
  await assert.rejects(pending, /closed|interrupted/i);
  const stable = pending.request;
  first.dispose();
  assert.equal(locus.rev, 1);
  assert.equal(executions, 1);

  const secondPair = socket_pair();
  bind_locus_websocket(locus, secondPair.server);
  const second = create_recovery_test_driver({ transport: test_echo_transport(secondPair.client), map: make_projected_map(locus_map_internal(locus)), clientId: "dedupe-client", session: { credential } });
  await activate_echo(second);
  const retried = await second.retryAction(stable);
  assert.equal(retried.type, "ack");
  if (retried.type === "ack") assert.equal(retried.delivery, "cached");
  assert.equal(locus.rev, 1);
  assert.equal(executions, 1);
  const status = await second.actionStatus(stable.requestId);
  assert.equal(status.state, "succeeded");
  assert.equal(status.outcome?.completionRev, 1);
  const conflict = await second.retryAction(Object.freeze({ requestId: stable.requestId, name: "state-set", payload: { value: 8 } }));
  assert.equal(conflict.type, "error");
  if (conflict.type === "error") assert.equal(conflict.error.code, "LOCUS_ACTION_REQUEST_ID_CONFLICT");
  assert.equal(locus.rev, 1);
  second.dispose();
  locus.dispose();
});

await check("finite receipt settlement remains available during retained graph authorization", async () => {
  const map = make_map();
  const enteredGraphPolicy = deferred();
  const releaseGraphPolicy = deferred();
  let holdGraph = false;
  let executions = 0;
  const authorizeProjection: LocusProjectionAuthorizer = async ({ requested }) => {
    if (holdGraph) {
      enteredGraphPolicy.resolve();
      await releaseGraphPolicy.promise;
      return { libraries: requested.libraries, writableDocuments: [] };
    }
    return { libraries: requested.libraries, writableDocuments: ["page"] };
  };
  const locus = create_locus_fixture({
    ...authority_definition_from_fixture_options({ ...test_public_projection(map), map,
      defaultProjection: { libraries: ["page"] }, authorizeProjection }),
    authorizeFixtureAction: ({ action }) => action === "probe",
    actions: { probe() { executions++; return Hson.data.from("retained"); } },
  });
  const firstPair = socket_pair();
  const stopFirst = bind_locus_websocket(locus, firstPair.server, { principalId: "reader" });
  const first = hsonLiveMap.echo.create({ transport: test_echo_transport(firstPair.client), clientId: "held-graph-receipt" });
  const secondPair = socket_pair();
  let stopSecond: (() => void) | undefined;
  let second: { dispose(): void } | undefined;
  try {
    first.connect();
    await first.session.create();
    const credential = first.session.credential;
    assert.ok(credential);
    const invocation = first.action("probe");
    assert.equal((await invocation).type, "ack");
    firstPair.disconnect();
    holdGraph = true;
    stopSecond = bind_locus_websocket(locus, secondPair.server, { principalId: "reader" });
    const endpoint = hsonLiveMap.echo.create({
      transport: test_echo_transport(secondPair.client), clientId: first.clientId, session: { credential },
    });
    second = endpoint;
    endpoint.connect();
    const attaching = endpoint.session.reattach();
    await enteredGraphPolicy.promise;
    const attachment = await attaching;
    assert.throws(() => locus.session.get(attachment.sessionId)!.now(), /unavailable/i);

    const document = endpoint.action("document.attrs.set", {
      library: "page", target: { kind: "path", path: [0] }, name: "title", value: "must not execute",
    });
    let documentSettled = false;
    void document.then(() => { documentSettled = true; }, () => { documentSettled = true; });
    const status = await endpoint.actionStatus(invocation.request.requestId);
    assert.equal(status.state, "succeeded");
    const cached = await endpoint.retryAction(invocation.request);
    assert.equal(cached.type === "ack" && cached.delivery, "cached");
    assert.equal(executions, 1);
    assert.equal(documentSettled, false);
    assert.equal(locus.rev, 0);
    assert.equal(secondPair.received.some(frame => frame.type === "recovery-plan"), false);

    releaseGraphPolicy.resolve();
    const denied = await document;
    assert.equal(denied.type === "error" && denied.error.code, "LOCUS_ACTION_FORBIDDEN");
    assert.equal(locus.rev, 0);
  } finally {
    releaseGraphPolicy.resolve();
    second?.dispose();
    stopSecond?.();
    first.dispose();
    stopFirst();
    locus.dispose();
  }
});

await check("aggregate retained action lineage enforces exact principal continuity", async () => {
  const authority = make_map();
  let executions = 0;
  const locus = create_locus_fixture({ ...authority_definition_from_fixture_options({ ...test_public_projection(authority), map: authority }),
    authorizeFixtureAction: ({ action }) => action === "owned", actions: {
      owned() {
        executions += 1;
        return { owner: "alice" };
      },
    } });
  const alicePair = socket_pair();
  bind_locus_websocket(locus, alicePair.server, { principalId: "alice" });
  const alice = create_recovery_test_driver({
    transport: test_echo_transport(alicePair.client),
    map: make_projected_map(locus_map_internal(locus)),
    clientId: "aggregate-owned-client",
  });
  await activate_echo(alice);
  const first = alice.action("owned");
  await first;

  const nextAlicePair = socket_pair();
  bind_locus_websocket(locus, nextAlicePair.server, { principalId: "alice" });
  const nextAlice = create_recovery_test_driver({
    transport: test_echo_transport(nextAlicePair.client),
    map: make_projected_map(locus_map_internal(locus)),
    clientId: "aggregate-owned-client",
  });
  await activate_echo(nextAlice);
  assert.equal((await nextAlice.actionStatus(first.request.requestId)).state, "succeeded");
  assert.equal((await nextAlice.retryAction(first.request)).delivery, "cached");

  const bobPair = socket_pair();
  bind_locus_websocket(locus, bobPair.server, { principalId: "bob" });
  const bob = create_recovery_test_driver({
    transport: test_echo_transport(bobPair.client),
    map: make_projected_map(locus_map_internal(locus)),
    clientId: "aggregate-owned-client",
  });
  await activate_echo(bob);
  await assert.rejects(bob.actionStatus(first.request.requestId), /session access is unavailable/i);
  const denied = await bob.retryAction(first.request);
  assert.equal(denied.type, "error");
  if (denied.type === "error") assert.equal(denied.error.code, "LOCUS_SESSION_CREDENTIAL_UNKNOWN");
  assert.equal(executions, 1);

  alice.dispose();
  nextAlice.dispose();
  bob.dispose();
  locus.dispose();
});

await check("built-ins and single- or cross-library application actions share one FIFO and revision stream", async () => {
  const authority = make_map();
  const order: string[] = [];
  const locus = create_locus_fixture({ ...authority_definition_from_fixture_options({ ...test_public_projection(authority), map: authority }),
    authorizeFixtureAction: ({ action }) => ["state-only", "cross-library"].includes(action), actions: {
      "state-only": async (context) => {
        order.push("state");
        await (() => { const draft = context.stage; draft.data.must("state").at(["value"]).set(1); })();
      },
      "cross-library": async (context) => {
        order.push("cross");
        await (() => { const draft = context.stage; draft.data.must("state").at(["value"]).set(2);
draft.data.must("other").at(["value"]).set(2); })();
      },
    } });
  const pair = socket_pair();
  bind_locus_websocket(locus, pair.server);
  const echo = create_recovery_test_driver({ transport: test_echo_transport(pair.client), map: make_projected_map(locus_map_internal(locus)) });
  await activate_echo(echo);
  const revisions: number[] = [];
  const libraries: string[][] = [];
  const stop = locus.commits.observe((commit) => {
    revisions.push(commit.rev);
    libraries.push(commit.operations.map((operation) => operation.library));
  });
  const first = echo.action("state-only");
  const second = echo.action("document.attrs.set", { library: "page", target: { kind: "path", path: [0] }, name: "title", value: "fifo" });
  const third = echo.action("cross-library");
  const results = await Promise.all([first, second, third]);
  assert.deepEqual(results.map((result) => result.type), ["ack", "ack", "ack"]);
  assert.deepEqual(order, ["state", "cross"]);
  assert.deepEqual(revisions, [1, 2, 3]);
  assert.deepEqual(libraries, [["state"], ["page"], ["state", "other"]]);
  assert.equal(locus.rev, 3);
  assert.equal(echo.map.rev, 3);
  stop();
  echo.dispose();
  locus.dispose();
});

await check("replacement during authorization cannot cross aggregate admission", async () => {
  const authorizationEntered = deferred();
  const authorizationRelease = deferred();
  let executions = 0;
  const locus = create_locus_fixture({ ...authority_definition_from_fixture_options({ ...test_public_projection(make_map()), map: make_map(), sessions: { graceMs: 10_000, credential: () => "aggregate-auth-fence-credential" } }), authorizeFixtureAction: async () => {
      authorizationEntered.resolve();
      await authorizationRelease.promise;
      return true;
    }, actions: { held: () => { executions += 1; } } });
  const firstPair = socket_pair();
  bind_locus_websocket(locus, firstPair.server, { principalId: "alice" });
  const first = create_recovery_test_driver({ transport: test_echo_transport(firstPair.client), map: make_projected_map(locus_map_internal(locus)), clientId: "auth-fence-client" });
  await activate_echo(first);
  const credential = first.session.credential;
  assert.ok(credential);
  const pending = first.action("held");
  void pending.catch(() => {});
  await authorizationEntered.promise;

  const secondPair = socket_pair();
  bind_locus_websocket(locus, secondPair.server, { principalId: "alice" });
  const second = create_recovery_test_driver({
    transport: test_echo_transport(secondPair.client),
    map: make_projected_map(locus_map_internal(locus)),
    clientId: "auth-fence-client",
    session: { credential },
  });
  await activate_echo(second);
  assert.equal(second.session.epoch, 2);
  authorizationRelease.resolve();
  await assert.rejects(pending, /fenced/i);
  await Promise.resolve();
  assert.equal(executions, 0);
  assert.equal(locus.rev, 0);
  assert.equal(locus.actionRequests.debug().pendingRequestCount, 0);
  assert.equal(locus.actionRequests.debug().retainedTerminalCount, 0);
  assert.equal(firstPair.received.some((message) => (message.type === "ack" || message.type === "error") && message.requestId === pending.request.requestId), false);
  first.dispose();
  second.dispose();
  locus.dispose();
});

await check("replacement after admission retains the outcome but fences late delivery", async () => {
  const handlerEntered = deferred();
  const handlerRelease = deferred();
  const authority = make_map();
  const locus = create_locus_fixture({ ...authority_definition_from_fixture_options({ ...test_public_projection(authority), map: authority, sessions: { graceMs: 10_000, credential: () => "aggregate-post-admit-credential" } }),
    authorizeFixtureAction: ({ action }) => action === "held", actions: {
      held: async (context) => {
        handlerEntered.resolve();
        await handlerRelease.promise;
        await (() => { const draft = context.stage; draft.data.must("state").at(["value"]).set(9); })();
      },
    } });
  const firstPair = socket_pair();
  bind_locus_websocket(locus, firstPair.server, { principalId: "alice" });
  const first = create_recovery_test_driver({ transport: test_echo_transport(firstPair.client), map: make_projected_map(locus_map_internal(locus)), clientId: "post-admit-client" });
  await activate_echo(first);
  const credential = first.session.credential;
  assert.ok(credential);
  const pending = first.action("held");
  void pending.catch(() => {});
  await handlerEntered.promise;
  assert.equal(locus.activity.snapshot().actionCount, 1);

  const secondPair = socket_pair();
  bind_locus_websocket(locus, secondPair.server, { principalId: "alice" });
  const second = create_recovery_test_driver({
    transport: test_echo_transport(secondPair.client),
    map: make_projected_map(locus_map_internal(locus)),
    clientId: "post-admit-client",
    session: { credential },
  });
  await activate_echo(second);
  handlerRelease.resolve();
  await assert.rejects(pending, /fenced/i);
  const recovered = await second.retryAction(pending.request);
  assert.equal(recovered.type, "ack");
  if (recovered.type === "ack") assert.ok(recovered.delivery === "joined" || recovered.delivery === "cached");
  assert.equal(locus.rev, 1);
  assert.equal(locus.data.must("state").snap(["value"]), 9);
  assert.equal(recovered.completionRev, 1);
  assert.equal((await second.actionStatus(pending.request.requestId)).state, "succeeded");
  assert.equal(locus.activity.snapshot().actionCount, 0);
  assert.equal(firstPair.received.some((message) => (message.type === "ack" || message.type === "error") && message.requestId === pending.request.requestId), false);
  first.dispose();
  second.dispose();
  locus.dispose();
});

await check("disconnect after admission cannot evict or cancel aggregate authority work", async () => {
  const handlerEntered = deferred();
  const handlerRelease = deferred();
  const authority = make_map();
  const locus = create_locus_fixture({ ...authority_definition_from_fixture_options({ ...test_public_projection(authority), map: authority, sessions: { graceMs: 10_000, credential: () => "aggregate-disconnect-credential" } }),
    authorizeFixtureAction: ({ action }) => action === "held", actions: {
      held: async (context) => {
        handlerEntered.resolve();
        await handlerRelease.promise;
        await (() => { const draft = context.stage; draft.data.must("state").at(["value"]).set(11); })();
      },
    } });
  const firstPair = socket_pair();
  bind_locus_websocket(locus, firstPair.server, { principalId: "alice" });
  const first = create_recovery_test_driver({ transport: test_echo_transport(firstPair.client), map: make_projected_map(locus_map_internal(locus)), clientId: "disconnect-client" });
  await activate_echo(first);
  const credential = first.session.credential;
  assert.ok(credential);
  const pending = first.action("held");
  await handlerEntered.promise;
  firstPair.disconnect();
  await assert.rejects(pending, /closed|interrupted/i);
  assert.equal(locus.activity.snapshot().connectionCount, 0);
  assert.equal(locus.activity.snapshot().actionCount, 1);
  handlerRelease.resolve();

  const secondPair = socket_pair();
  bind_locus_websocket(locus, secondPair.server, { principalId: "alice" });
  const second = create_recovery_test_driver({
    transport: test_echo_transport(secondPair.client),
    map: make_projected_map(locus_map_internal(locus)),
    clientId: "disconnect-client",
    session: { credential },
  });
  await activate_echo(second);
  const recovered = await second.retryAction(pending.request);
  assert.equal(recovered.type, "ack");
  assert.equal(recovered.completionRev, 1);
  assert.equal(locus.data.must("state").snap(["value"]), 11);
  assert.equal(locus.activity.snapshot().actionCount, 0);
  first.dispose();
  second.dispose();
  locus.dispose();
});

await check("action membership rejects inherited and unknown keys before execution or authorization", async () => {
  const authorized: string[] = [];
  let executions = 0;
  const map = make_map();
  const locus = create_locus_fixture({
    ...authority_definition_from_fixture_options({ ...test_public_projection(map), map }),
    authorizeFixtureAction: ({ action }) => { authorized.push(action); return true; },
    actions: { valid: (context) => {
      executions++;
      context.stage.data.must("state").at(["value"]).set(executions);
      return Hson.data.from(-0);
    } },
  });
  const pair = socket_pair();
  bind_locus_websocket(locus, pair.server);
  const echo = create_recovery_test_driver({ transport: test_echo_transport(pair.client), map: make_projected_map(locus_map_internal(locus)) });
  try {
    await activate_echo(echo);
    const before = JSON.stringify(locus_map_internal(locus).capture());
    for (const name of ["toString", "constructor", "valueOf", "__proto__", "unknown-action"]) {
      await assert.rejects(invoke_fixture_action(locus, name), /Unknown Locus Action/, name);
      const external = await echo.action(name);
      assert.ok(external.type === "error" && external.error.code === "LOCUS_UNKNOWN_ACTION", name);
      assert.equal(JSON.stringify(locus_map_internal(locus).capture()), before);
      assert.equal(executions, 0);
      assert.deepEqual(authorized, []);
    }
    const direct = await invoke_fixture_action(locus, "valid");
    assert.ok(direct.state === "succeeded" && Object.is(direct.result?.materialize(), -0));
    const remote = await echo.action("valid");
    assert.ok(remote.type === "ack" && Object.is(remote.result?.materialize(), -0));
    assert.equal(executions, 2);
    assert.equal(locus.data.must("state").snap(["value"]), 2);
    assert.deepEqual(authorized, ["valid", "valid"]);
  } finally { echo.dispose(); locus.dispose(); }
});

await check("own prototype-like and governed non-built-in document names remain Application Actions", async () => {
  assert.throws(() => hsonLiveHost.create({name: "invalid-name", actions: {
    "document.custom": {target: "host", authority: "locus", handler: () => Hson.data.from(true)},
  }}), {message: 'Invalid or reserved Application Action name "document.custom".'});
  for (const name of ["toString", "constructor", "valueOf", "__proto__", "document-custom"]) {
    const locus = hsonLiveMap.locus.create({});
    const app = hsonLiveHost.create({ name: "exact-name", actions: {
      [name]: { target: "host", authority: "locus", handler: () => Hson.data.from(name) },
    } });
    app.bind(locus);
    try {
      const result = await app.actions.invokeOn(locus, name);
      assert.ok(result.state === "succeeded" && result.result?.materialize() === name);
    } finally { await app.dispose(); locus.dispose(); }
  }
});

await check("Application catalog admission ignores inherited entries and rejects non-executable own handlers", async () => {
  let inheritedCalls = 0;
  const actions = { valid: { target: "host" as const, authority: "locus" as const, handler: () => 7 } };
  Object.setPrototypeOf(actions, { inherited: { target: "host", authority: "locus", handler: () => { inheritedCalls++; } } });
  const app = hsonLiveHost.create({ name: "catalog", actions });
  const locus = hsonLiveMap.locus.create({});
  app.bind(locus);
  try {
    // @ts-expect-error Exercise runtime lookup for a name missing from the typed catalog.
    await assert.rejects(app.actions.invokeOn(locus, "inherited"), /Unknown Locus Action/);
    assert.equal(inheritedCalls, 0);
    const result = await app.actions.invokeOn(locus, "valid");
    assert.ok(result.state === "succeeded" && result.result?.materialize() === 7);
  } finally { await app.dispose(); locus.dispose(); }
  Reflect.set(actions, "invalid", 42);
  assert.throws(() => hsonLiveHost.create({ name: "invalid-catalog", actions }), /executable handler/);
});

await check("actual built-in Document action collisions reject Application registration", () => {
  for (const name of ["document.css", "document.attrs.set", "document.attrs.drop", "document.attrs.setMany",
    "document.attrs.dropMany", "document.attrs.clear", "document.attrs.replace", "document.content.replace",
    "document.content.insert", "document.content.remove", "document.content.move"]) {
    assert.throws(() => hsonLiveHost.create({ name: "reserved-name", actions: {
      [name]: { target: "host", authority: "locus", handler: () => undefined },
    } }), /reserved/i, name);
  }
});

process.stdout.write(`1..${checks}\n`);
testEvents.terminal("pass");
