import { create_locus_fixture, authority_definitions_from_catalog_fixture, authority_definitions_from_map_fixture } from "./helpers/locus-definition-fixture.mts";
import assert from "node:assert/strict";
import { Hson, hsonLiveMap, bind_locus_http, bind_locus_websocket } from "../src/index.ts";
import WebSocket from "ws";
import { start_node_application_host } from "../src/api/livehost/node/livehost.node-application-host.ts";
import type { LiveHostApplication } from "../src/types/livehost.types.ts";
import { create_test_event_emitter } from "./test-events.mjs";

const events = create_test_event_emitter("echo.http", undefined, import.meta.url);
events.case_begin("http1", "HTTP/1 finite operations and continuing synchronization");

const map = hsonLiveMap.create({ state: { json: { value: 0 } }, hidden: { json: 0 } });
let heldAction: Promise<void> | undefined;
let executions = 0;
const authorizationInputs: unknown[] = [];
const locus = create_locus_fixture({ ...authority_definitions_from_map_fixture(map, [{ name: "state", ownership: "shared" },
  { name: "hidden", ownership: "private" },
  { name: "ui", ownership: "local", initializer: { json: { value: 0 } } }]), defaultProjection: { libraries: ["state", "ui"] },
  authorizeProjection: ({ requested, connection }) => {
    authorizationInputs.push(connection?.attachment);
    return { libraries: connection?.attachment === "restricted" ? [] : requested.libraries };
  },
  authorizeFixtureAction: ({ action }) => action === "echo", actions: { echo: async (_context, payload) => {
    executions++;
    await heldAction;
    return payload;
  } } });
async function waitFor(condition: () => boolean, description: string): Promise<void> {
  for (let turn = 0; turn < 100 && !condition(); turn++) await new Promise((resolve) => setTimeout(resolve, 10));
  assert.ok(condition(), description);
}
const binding = bind_locus_http(locus, { endpoint: "/_hson" });
const application: LiveHostApplication = {
  name: "echo-http",
  requests: ["/_hson", "/_hson/sync"].map((path) => ({ method: "POST", path,
    handle: (request, context) => binding.handle(request, { principalId: context.principal.id,
      attachment: request.headers.get("x-fixture-view") ?? undefined }) })),
  connections: [{ path: "/ws", accept(_request, connection, context) {
    bind_locus_websocket(locus, {
      send: (message) => connection.send(message),
      close: (code, reason) => connection.close(code, reason),
      onMessage: (listener) => connection.onMessage((message) => {
        if (typeof message === "string") listener(message);
      }),
      onClose: (listener) => connection.onClose(listener),
    }, { principalId: context.principal.id });
  } }],
  dispose() { binding.dispose(); },
};
const host = await start_node_application_host({ port: 0, applications: [application] });
const endpoint = `${host.httpUrl}/_hson`;
const transport = hsonLiveMap.echo.transport.http({ endpoint });
try {
  const echo = hsonLiveMap.echo.create({ transport });
  echo.connect();
  const created = await echo.session.create();
  assert.equal(created.epoch, 1);
  assert.equal(typeof echo.session.credential, "string");
  const action = echo.action("echo", Hson.data.from({ value: 7 }));
  const result = await action;
  assert.equal(result.type, "ack");
  assert.equal((await echo.actionStatus(action.request.requestId)).state, "succeeded");
  assert.equal((await echo.retryAction(action.request)).type, "ack");
  {
    let release!: () => void;
    heldAction = new Promise<void>((resolve) => { release = resolve; });
    const original = echo.action("echo", Hson.data.from({ value: 8 }));
    const before = locus.actionRequests.debug().joinedPendingDuplicateCount;
    await waitFor(() => locus.actionRequests.debug().pendingRequestCount === 1, "Endpoint-only Action is pending");
    const retry = echo.retryAction(original.request);
    // Set rejection observers before testing that the duplicate reached the authority.
    const outcomes = Promise.allSettled([original, retry]);
    try {
      await waitFor(() => locus.actionRequests.debug().joinedPendingDuplicateCount === before + 1,
        "Same-attachment endpoint-only retry joins the pending invocation");
      assert.equal((await echo.actionStatus(original.request.requestId)).state, "pending");
    } finally {
      release();
      heldAction = undefined;
    }
    for (const outcome of await outcomes) {
      assert.equal(outcome.status, "fulfilled");
      assert.equal(outcome.value.type, "ack");
    }
    assert.equal(executions, 2);
  }
  const response = await transport.operations.submit({ type: "action-status", id: "status", clientId: "client", requestId: "request" });
  assert.equal(response.kind, "response");
  const messages: string[] = [];
  const ends: string[] = [];
  const sync = await transport.synchronization.open({ type: "recover", id: "sync", logicalMapId: locus.logicalMapId }, {
    onOutput(output) { messages.push(output.type); },
    onEnd(end) { ends.push(end.kind); },
  });
  for (let i = 0; i < 100 && !messages.includes("recovery-caught-up"); i++) await new Promise((resolve) => setTimeout(resolve, 10));
  assert.equal(messages.includes("recovery-caught-up"), true);
  sync.cancel();
  assert.deepEqual(ends, ["cancelled"]);
  const status = await transport.operations.submit({ type: "action-status", id: "status-two", clientId: "client", requestId: "request" });
  assert.equal(status.kind, "response");
  echo.dispose();

  // The borrowed transport can be retried immediately after continuation
  // rolls back, under either ordering at the HTTP authority.
  for (const order of ["detach first", "attach first", "cancel retry"] as const) {
    const session = await locus.session.create({ libraries: ["state"] },
      { connection: { principalId: "development-anonymous" } });
    const detachSent = Promise.withResolvers<void>(), allowDetach = Promise.withResolvers<void>();
    const detachArrived = Promise.withResolvers<void>(), releaseDetach = Promise.withResolvers<void>();
    const reattachArrived = Promise.withResolvers<void>(), releaseReattach = Promise.withResolvers<void>();
    const signal = new AbortController();
    const transport = hsonLiveMap.echo.transport.http({ endpoint, fetch: async (input, init) => {
      const request = typeof init?.body === "string" ? JSON.parse(init.body) : undefined;
      if (request?.id === "detach-in-flight") {
        detachSent.resolve();
        if (order === "attach first") await allowDetach.promise;
      }
      const wireRequest = order === "cancel retry" && request?.id === "attach-in-flight"
        ? { ...init, signal: undefined } : init;
      const response = await fetch(input, wireRequest);
      if (request?.id === "detach-in-flight") {
        detachArrived.resolve();
        await releaseDetach.promise;
      }
      if (request?.id === "attach-in-flight") {
        reattachArrived.resolve();
        await releaseReattach.promise;
      }
      return response;
    } });
    try {
      const attached = await transport.operations.submit({
        type: "session-attach", id: "attach-first", credential: session.credential!,
      });
      assert.equal(attached.kind === "response" && attached.outcome.type, "session-attached");
      const detaching = transport.operations.submit({ type: "session-detach", id: "detach-in-flight" });
      await (order === "attach first" ? detachSent.promise : detachArrived.promise);
      const reattaching = transport.operations.submit({
        type: "session-attach", id: "attach-in-flight", credential: session.credential!,
      }, { signal: signal.signal });
      await reattachArrived.promise;
      allowDetach.resolve();
      await detachArrived.promise;
      releaseDetach.resolve();
      const detached = await detaching;
      assert.equal(detached.kind === "response" ? detached.outcome.type : detached.kind,
        order === "attach first" ? "uncertain" : "session-detached");
      if (order === "cancel retry") signal.abort();
      releaseReattach.resolve();
      const reattached = await reattaching;
      assert.equal(reattached.kind === "response" ? reattached.outcome.type : reattached.kind,
        order === "cancel retry" ? "uncertain" : "session-attached");
      const ready = await transport.operations.submit({ type: "action-status", id: "after-attach",
        clientId: "client", requestId: "request" });
      assert.equal(ready.kind, order === "cancel retry" ? "not-submitted" : "response");
    } finally { allowDetach.resolve(); releaseDetach.resolve(); releaseReattach.resolve(); transport.dispose(); session.revoke(); }
  }

  const retained = await locus.session.create({ libraries: ["state", "ui"] },
    { connection: { principalId: "development-anonymous" } });
  let interruptSync: (() => void) | undefined;
  let syncOpens = 0;
  const feedRecords: string[][] = [];
  let pauseNextRecovery = false;
  let resumeRecovery: (() => void) | undefined;
  const releaseRecovery = () => {
    const release = resumeRecovery;
    resumeRecovery = undefined;
    release?.();
  };
  const interruptedFetch: typeof fetch = async (input, init) => {
    const recovering = String(input).endsWith("/sync") && typeof init?.body === "string"
      && JSON.parse(init.body).type === "recover";
    if (recovering && pauseNextRecovery) {
      pauseNextRecovery = false;
      await new Promise<void>((resolve) => { resumeRecovery = resolve; });
    }
    const response = await fetch(input, init);
    if (!recovering || response.body === null || response.status !== 200) return response;
    syncOpens += 1;
    const records: string[] = [];
    feedRecords.push(records);
    const decoder = new TextDecoder();
    let incomplete = "";
    const source = response.body.getReader();
    let target: ReadableStreamDefaultController<Uint8Array> | undefined;
    let interrupted = false;
    const stream = new ReadableStream<Uint8Array>({
      start(controller) { target = controller; },
      async pull(controller) {
        if (interrupted) return;
        try {
          const next = await source.read();
          if (interrupted) return;
          if (next.done) controller.close();
          else {
            const lines = (incomplete + decoder.decode(next.value, { stream: true })).split("\n");
            incomplete = lines.pop() ?? "";
            for (const line of lines) records.push(JSON.parse(line).type);
            controller.enqueue(next.value);
          }
        } catch (cause) { if (!interrupted) controller.error(cause); }
      },
      cancel() { interrupted = true; void source.cancel(); },
    });
    interruptSync = () => {
      interrupted = true;
      target?.error(new Error("Test stream interruption."));
      void source.cancel();
    };
    return new Response(stream, { status: response.status, headers: response.headers });
  };
  const replicaTransport = hsonLiveMap.echo.transport.http({ endpoint, fetch: interruptedFetch });
  let closeReplica = () => {};
  try {
    const replica = await hsonLiveMap.echo.create({ now: retained.now(), credential: retained.credential!, transport: replicaTransport });
    closeReplica = () => replica.dispose();
    assert.equal(replica.session.status, "attached");
    assert.equal(replica.sync.status, "caught_up");
    assert.deepEqual(feedRecords[0], ["ready", "recovery-plan", "recovery-caught-up"]);
    {
      let release!: () => void;
      heldAction = new Promise<void>((resolve) => { release = resolve; });
      const original = replica.action("echo", Hson.data.from({ value: 9 }));
      const before = locus.actionRequests.debug().joinedPendingDuplicateCount;
      await waitFor(() => locus.actionRequests.debug().pendingRequestCount === 1, "Managed Action is pending");
      const outcomes = Promise.allSettled([original, replica.retryAction(original.request)]);
      try {
        await waitFor(() => locus.actionRequests.debug().joinedPendingDuplicateCount === before + 1,
          "Same-attachment managed retry joins the pending invocation");
      } finally {
        release();
        heldAction = undefined;
      }
      for (const outcome of await outcomes) {
        assert.equal(outcome.status, "fulfilled");
        assert.equal(outcome.value.type, "ack");
      }
      assert.equal(executions, 3);
    }
    const ui = replica.data.must("ui");
    if (String(ui.mode) === "document" || ui.source !== "client-local") throw new Error("Expected local data library.");
    ui.at(["value"]).set(23);
    await locus.stage((draft) => {
      const state = draft.data.must("state");

      state.at(["value"]).set(1);
    });
    for (let i = 0; i < 100 && replica.sync.appliedRev !== locus.rev; i++) {
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
    assert.equal(replica.sync.appliedRev, locus.rev);
    await locus.stage((draft) => { draft.data.must("hidden").at([]).set(1); });
    await waitFor(() => replica.sync.appliedRev === locus.rev, "Invisible changes advance the receiving frontier");
    assert.deepEqual(feedRecords[0]?.slice(3), ["commit", "progress"]);
    assert.equal(replica.data("hidden"), undefined);
    const attachmentEpoch = replica.session.epoch;
    pauseNextRecovery = true;
    interruptSync?.();
    for (let i = 0; i < 100 && resumeRecovery === undefined; i++) await new Promise((resolve) => setTimeout(resolve, 10));
    assert.ok(resumeRecovery, "replacement recovery waits before admission");
    await locus.stage((draft) => { draft.data.must("state").at(["value"]).set(99); });
    await locus.stage((draft) => {
      const state = draft.data.must("state");

      state.at(["value"]).set(2);
    });
    releaseRecovery();
    for (let i = 0; i < 100 && (syncOpens < 2 || replica.sync.status !== "caught_up"
      || replica.sync.appliedRev !== locus.rev); i++) {
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
    assert.deepEqual(feedRecords[1], ["ready", "recovery-plan", "recovery-snapshot", "recovery-caught-up"]);
    assert.equal(replica.data.must("state").snap(["value"]), 2);
    assert.equal(replica.sync.appliedRev, locus.rev);
    pauseNextRecovery = true;
    interruptSync?.();
    for (let i = 0; i < 100 && resumeRecovery === undefined; i++) await new Promise((resolve) => setTimeout(resolve, 10));
    assert.ok(resumeRecovery, "scope update begins while HTTP recovery is opening");
    const scopeUpdate = retained.update({ libraries: ["state"] });
    releaseRecovery();
    await scopeUpdate;
    for (let i = 0; i < 100 && (syncOpens < 3 || replica.sync.status !== "caught_up"); i++) {
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
    assert.equal(replica.sync.status, "caught_up");
    assert.equal(ui.snap(["value"]), 23, "scope contraction preserves local state");
    await retained.update({ libraries: ["state", "ui"] });
    assert.ok(syncOpens >= 2, "stream interruption opens replacement recovery");
    assert.equal(replica.session.epoch, attachmentEpoch, "same-epoch recovery preserves logical attachment");
    assert.equal(replica.sync.status, "caught_up");
    assert.equal(ui.snap(["value"]), 23, "HTTP recovery preserves evolved local state");
    const afterStreamLoss = await replicaTransport.operations.submit({ type: "action-status", id: "after-loss",
      clientId: "client", requestId: "request" });
    assert.equal(afterStreamLoss.kind, "response");
  } finally { releaseRecovery(); closeReplica(); replicaTransport.dispose(); }

  const reconcileSession = await locus.session.create({ libraries: ["state", "ui"] },
    { connection: { principalId: "development-anonymous" } });
  const cut = reconcileSession.now();
  const forgedCut = { ...cut, libs: { ...cut.libs, libraries: cut.libs.libraries.map((library) => library.name === "state"
    ? { ...library, root: { ...library.root, payload: library.root.payload.replace("value 2>", "value 99>") } }
    : library) } };
  assert.notEqual(forgedCut.libs.libraries[0]?.root.payload, cut.libs.libraries[0]?.root.payload);
  const reconcileTransport = hsonLiveMap.echo.transport.http({ endpoint });
  try {
    const reconciled = await hsonLiveMap.echo.create({ now: forgedCut, credential: reconcileSession.credential!,
      transport: reconcileTransport });
    assert.equal(reconciled.sync.status, "caught_up");
    assert.equal(reconciled.data.must("state").snap(["value"]), 2);
    reconciled.dispose();
  } finally { reconcileTransport.dispose(); }

  const json = { "content-type": "application/json" };
  assert.equal((await binding.handle(new Request(endpoint, { method: "GET" }),
    { principalId: "development-anonymous" })).status, 405);
  assert.equal((await binding.handle(new Request(`${endpoint}?unexpected=1`, { method: "POST",
    headers: json, body: '{"type":"session-create","id":"query"}' }),
  { principalId: "development-anonymous" })).status, 404);
  assert.equal((await binding.handle(new Request(endpoint, { method: "POST", headers: json,
    body: '{"type":"session-create","id":"extra","unexpected":true}' }),
  { principalId: "development-anonymous" })).status, 400);
  const raw = async (value: unknown, token?: string, suffix = "", view?: string) => fetch(`${endpoint}${suffix}`, {
    method: "POST", headers: { ...json, ...(token === undefined ? {} : { "x-hson-attachment": token }),
      ...(view === undefined ? {} : { "x-fixture-view": view }) },
    body: JSON.stringify(value),
  });
  const rejectedAttach = await raw({ type: "session-attach", id: "wrong-credential", credential: "0".repeat(64) });
  assert.equal(rejectedAttach.status, 200);
  assert.equal((await rejectedAttach.json() as { type: string }).type, "session-rejected");
  const createdRaw = await raw({ type: "session-create", id: "raw-create" }, undefined, "", "regular");
  assert.equal(createdRaw.status, 200);
  const capabilityA = createdRaw.headers.get("x-hson-attachment")!;
  assert.match(capabilityA, /^[a-f0-9]{64}$/u);
  const retainedRaw = await createdRaw.json() as { sessionId: string; credential: string; epoch: number };
  const readCut = async (id: string, view: string): Promise<string> => {
    const stream = await raw({ type: "recover", id, logicalMapId: locus.logicalMapId }, capabilityA, "/sync", view);
    assert.equal(stream.status, 200);
    const reader = stream.body!.getReader();
    const decoder = new TextDecoder();
    let text = "";
    try {
      while (!text.includes('"type":"recovery-caught-up"')) {
        const next = await reader.read();
        if (next.done) throw new Error("HTTP graph feed terminated before establishing the cut.");
        text += decoder.decode(next.value, { stream: true });
      }
      return text;
    } finally { await reader.cancel(); }
  };
  const beforeContextChange = authorizationInputs.length;
  const initialRawCut = await readCut("raw-first-feed", "regular");
  assert.match(initialRawCut, /"name":"state"/);
  const restrictedRawCut = await readCut("raw-renewed-feed", "restricted");
  assert.doesNotMatch(restrictedRawCut, /"name":"state"/);
  assert.deepEqual(authorizationInputs.slice(beforeContextChange), ["restricted"]);
  const statusRequest = { type: "action-status", id: "raw-status", clientId: "raw-client", requestId: "raw-request" };
  assert.equal((await raw(statusRequest, capabilityA)).status, 200);
  assert.equal((await raw(statusRequest, "0".repeat(64))).status, 403);
  assert.equal((await binding.handle(new Request(endpoint, { method: "POST", headers: { ...json,
    "x-hson-attachment": capabilityA }, body: JSON.stringify(statusRequest) }), { principalId: "other" })).status, 403);
  const pendingOld = new Request(endpoint, { method: "POST", headers: { ...json,
    "x-hson-attachment": capabilityA }, body: JSON.stringify(statusRequest) });
  const attachedRaw = await raw({ type: "session-attach", id: "raw-attach", credential: retainedRaw.credential });
  assert.equal(attachedRaw.status, 200);
  const capabilityB = attachedRaw.headers.get("x-hson-attachment")!;
  const attachmentOutcome = await attachedRaw.json() as { epoch: number };
  assert.equal(attachmentOutcome.epoch, retainedRaw.epoch + 1);
  assert.notEqual(capabilityB, capabilityA);
  assert.equal((await binding.handle(pendingOld, { principalId: "development-anonymous" })).status, 403);
  assert.equal((await raw({ type: "recover", id: "stale", logicalMapId: locus.logicalMapId }, capabilityA, "/sync")).status, 403);
  assert.equal((await raw(statusRequest, capabilityB)).status, 200);
  const detached = await raw({ type: "session-detach", id: "raw-detach" }, capabilityB);
  assert.equal(detached.status, 200);
  assert.equal((await raw(statusRequest, capabilityB)).status, 403);
  const again = await raw({ type: "session-attach", id: "raw-again", credential: retainedRaw.credential });
  const capabilityC = again.headers.get("x-hson-attachment")!;
  assert.equal(again.status, 200);
  assert.equal((await raw({ type: "session-goodbye", id: "raw-goodbye" }, capabilityC)).status, 200);
  assert.equal((await raw(statusRequest, capabilityC)).status, 403);
  const revokedRaw = await raw({ type: "session-create", id: "raw-revoke" });
  const revokedCapability = revokedRaw.headers.get("x-hson-attachment")!;
  const revokedSession = await revokedRaw.json() as { sessionId: string };
  assert.equal(locus.session.get(revokedSession.sessionId)?.revoke(), true);
  assert.equal((await raw(statusRequest, revokedCapability)).status, 403);

  const credentialRaw = await raw({ type: "session-create", id: "credential-session" });
  const credentialSession = await credentialRaw.json() as { sessionId: string; credential: string };
  const cutRaw = await raw({ type: "session-create", id: "cut-session" });
  const cutCapability = cutRaw.headers.get("x-hson-attachment")!;
  const cutSession = await cutRaw.json() as { sessionId: string };
  const mixedTransport = hsonLiveMap.echo.transport.http({ endpoint });
  try {
    await assert.rejects(hsonLiveMap.echo.create({ now: locus.session.get(cutSession.sessionId)!.now(),
      credential: credentialSession.credential, transport: mixedTransport }));
  } finally { mixedTransport.dispose(); }
  assert.equal((await raw({ type: "session-goodbye", id: "cut-goodbye" }, cutCapability)).status, 200);
  assert.equal(locus.session.get(credentialSession.sessionId)?.revoke(), true);

  const otherMap = hsonLiveMap.create({ other: { json: 0 } });
  const otherLocus = create_locus_fixture({ ...authority_definitions_from_map_fixture(otherMap, [{ name: "other", ownership: "shared" }]) });
  const otherBinding = bind_locus_http(otherLocus, { endpoint: "/_hson" });
  try {
    const wrongAuthority = await otherBinding.handle(new Request(endpoint, { method: "POST",
      headers: { ...json, "x-hson-attachment": capabilityA }, body: JSON.stringify(statusRequest) }),
    { principalId: "development-anonymous" });
    assert.equal(wrongAuthority.status, 403);
    const otherCreated = await otherBinding.handle(new Request(endpoint, { method: "POST", headers: json,
      body: JSON.stringify({ type: "session-create", id: "other-create" }) }),
    { principalId: "development-anonymous" });
    const otherToken = otherCreated.headers.get("x-hson-attachment")!;
    otherLocus.dispose();
    assert.equal((await otherBinding.handle(new Request(endpoint, { method: "POST", headers: { ...json,
      "x-hson-attachment": otherToken }, body: JSON.stringify(statusRequest) }),
    { principalId: "development-anonymous" })).status, 403);
  } finally { otherBinding.dispose(); otherLocus.dispose(); }

  const websocketTransport = hsonLiveMap.echo.transport.websocket({ url: `${host.url}/ws`, WebSocketConstructor: WebSocket });
  const websocketEcho = hsonLiveMap.echo.create({ transport: websocketTransport });
  websocketEcho.connect();
  const websocketSession = await websocketEcho.session.create();
  const websocketCredential = websocketEcho.session.credential!;
  const websocketCut = locus.session.get(websocketSession.sessionId)!.now();
  websocketTransport.dispose();
  websocketEcho.dispose();
  const switchedTransport = hsonLiveMap.echo.transport.http({ endpoint });
  try {
    const switched = await hsonLiveMap.echo.create({ now: websocketCut, credential: websocketCredential,
      transport: switchedTransport });
    assert.equal(switched.session.sessionId, websocketSession.sessionId);
    assert.equal(switched.session.epoch, websocketSession.epoch + 1);
    assert.equal(switched.sync.status, "caught_up");
    switched.dispose();
  } finally { switchedTransport.dispose(); }

  const socketSession = await locus.session.create({ libraries: ["state", "ui"] },
    { connection: { principalId: "development-anonymous" } });
  let physical: WebSocket | undefined;
  class InterruptibleSocket extends WebSocket {
    constructor(url: string) { super(url); physical = this; }
  }
  const replacementSocket = hsonLiveMap.echo.transport.websocket({ url: `${host.url}/ws`,
    WebSocketConstructor: InterruptibleSocket });
  try {
    const replica = await hsonLiveMap.echo.create({ now: socketSession.now(),
      credential: socketSession.credential!, transport: replacementSocket });
    try {
      const epoch = replica.session.epoch!;
      const oldSocket = physical!;
      const local = replica.data.must("ui");
      if (local.source !== "client-local") throw new Error("Expected the independent local Library.");
      const heldPath = local.at(["value"]);
      heldPath.set(31);
      oldSocket.terminate();
      await waitFor(() => replica.sync.status !== "caught_up", "Physical WebSocket loss interrupts the graph feed");
      await locus.stage((draft) => { draft.data.must("state").at(["value"]).set(101); });
      await locus.stage((draft) => { draft.data.must("state").at(["value"]).set(102); });
      await waitFor(() => replica.sync.status === "caught_up" && replica.sync.appliedRev === locus.rev,
        "A fresh WebSocket catches up to the installed authority");
      assert.notEqual(physical, oldSocket);
      assert.ok(replica.session.epoch! > epoch);
      assert.equal(replica.data.must("state").snap(["value"]), 102);
      assert.equal(heldPath.snap(), 31);
      assert.equal(socketSession.revoke(), true);
      await waitFor(() => replica.session.status === "ended", "WebSocket reports terminal revocation");
      assert.equal(replica.data("state"), undefined);
      assert.equal(heldPath.snap(), 31);
    } finally { replica.dispose(); }
  } finally { replacementSocket.dispose(); }

  let controlOpened = false;
  const fenceTransport = hsonLiveMap.echo.transport.http({ endpoint, fetch: async (input, init) => {
    const response = await fetch(input, init);
    if (String(input).endsWith("/sync") && init?.body === '{"type":"observe"}' && response.status === 200) {
      controlOpened = true;
    }
    return response;
  } });
  const fenceEcho = hsonLiveMap.echo.create({ transport: fenceTransport });
  const notices: string[] = [];
  const stopNotice = fenceTransport.attachment.observe((event) => notices.push(event.kind));
  try {
    fenceEcho.connect();
    const attached = await fenceEcho.session.create();
    await waitFor(() => controlOpened, "The old attachment has an open control stream before takeover");
    const takenOver = await raw({ type: "session-attach", id: "control-takeover", credential: fenceEcho.session.credential });
    assert.equal((await takenOver.json() as { type: string }).type, "session-attached");
    await waitFor(() => notices.includes("fenced"), "Endpoint-only HTTP control stream observes attachment takeover");
    assert.equal(locus.session.get(attached.sessionId)?.revoke(), true);
  } finally { stopNotice(); fenceEcho.dispose(); fenceTransport.dispose(); }
  const shutdownRaw = await raw({ type: "session-create", id: "shutdown-session" });
  const shutdownCapability = shutdownRaw.headers.get("x-hson-attachment")!;
  binding.dispose();
  assert.equal((await raw(statusRequest, shutdownCapability)).status, 503);
} finally {
  transport.dispose();
  await host.dispose();
  locus.dispose();
}
events.case_end("http1", "pass");
events.terminal("pass");
