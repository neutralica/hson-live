import assert from "node:assert/strict";
import { once } from "node:events";
import { readFile } from "node:fs/promises";
import { connect, constants } from "node:http2";
import { Readable } from "node:stream";
import { test } from "node:test";
import { decode_ignition } from "../dist/api/continuation/hosted-ignition.js";
import { decode_hson_data_internal } from "../dist/api/data/hson-data.js";
import { decode_hosted_root } from "../dist/api/livemap/livemap.hosted.js";
import { encode_locus_client_message } from "../dist/api/locus/locus.protocol.js";
import { create_livehost_locus_registry_internal } from "../dist/api/livehost/services/livehost.authority-registry.js";
import { hsonLiveMap } from "hson-live";
import { internal_livemap_aggregate_authority } from "../dist/api/livemap/livemap.internal.js";
import { locus_retirement_internal } from "../dist/api/locus/locus.retirement.internal.js";
import { locus_map_internal } from "../dist/internal/governor-maps.js";
import { application_hosting } from "../dist/internal/application-admission.js";
import { assertRetired, runDynamicFixture, until } from "./fixtures/livehost-ordinary-dynamic.mjs";

const tls = {
  key: await readFile(new URL("./fixtures/livehost-tls/key.pem", import.meta.url)),
  cert: await readFile(new URL("./fixtures/livehost-tls/cert.pem", import.meta.url)),
};
const no = { ok: false, status: 403, code: "WITHHELD" };
const yes = { ok: true };
const capability = "x-hson-attachment";
const action = id => ({ type: "action", name: "INCREMENT", id, requestId: id, clientId: "client" });
const status = id => ({ type: "action-status", id: "status", requestId: id, clientId: "client" });
const attach = (credential, id = "attach") => ({ type: "session-attach", id, credential });
const detach = { type: "session-detach", id: "detach" };
const goodbye = { type: "session-goodbye", id: "goodbye" };
const failure = result => result.error?.code ?? result.code;
const resultValue = result => decode_hson_data_internal(result.resultData).materialize().value;
const activeSessions = instance => instance.locus.session.debug().activeSessionCount;

const htmlCut = async response => {
  assert.equal(response.status, 200);
  const html = await response.text();
  assert.doesNotMatch(html, /P13_M6_PRIVATE_COUNTER/);
  const cut = decode_ignition(html.match(/data-hson-ignition="([^"]+)"/)?.[1]);
  assert.doesNotMatch(JSON.stringify(cut.now), /P13_M6_PRIVATE_COUNTER/);
  return cut;
};

async function client(fixture, http2 = false) {
  const h2 = http2 ? connect(fixture.url, { ca: tls.cert, servername: "localhost" }) : undefined;
  if (h2) {
    await once(h2, "connect");
    assert.equal(h2.alpnProtocol, "h2");
  }
  function send(path, { role = "writer", token, body, signal: supplied } = {}) {
    const signal = AbortSignal.any([AbortSignal.timeout(10_000), ...(supplied ? [supplied] : [])]);
    const headers = { "x-witness-role": role, ...(token && { [capability]: token }),
      ...(body && { "content-type": "application/json", "x-witness-operation": body.id }) };
    const method = body ? "POST" : "GET";
    const raw = body && encode_locus_client_message(body);
    if (h2 === undefined) return fetch(fixture.url + path, { method, headers, body: raw, signal });
    return new Promise((resolve, reject) => {
      signal.throwIfAborted();
      const stream = h2.request({ ":path": path, ":method": method, ":authority": new URL(fixture.url).host, ...headers });
      const cancel = () => { stream.close(constants.NGHTTP2_CANCEL); reject(signal.reason); };
      signal.addEventListener("abort", cancel, { once: true });
      stream.on("close", () => signal.removeEventListener("abort", cancel));
      stream.on("error", reject);
      stream.once("response", response => {
        const fields = Object.entries(response).filter(([key]) => !key.startsWith(":"));
        resolve(new Response(Readable.toWeb(stream), { status: response[":status"], headers: fields }));
      });
      stream.end(raw);
    });
  }
  function fromCut(cut, role) {
    return { cut, async connect() {
      const response = await send(cut.endpoint, { role, body: attach(cut.credential) });
      assert.equal(response.status, 200);
      const attached = await response.json();
      assert.equal(attached.type, "session-attached", JSON.stringify(attached));
      const token = response.headers.get(capability);
      assert.ok(token);
      const raw = (body, signal) => send(cut.endpoint, { role, body, token, signal });
      return { ...attached, token, raw,
        request: async body => (await raw(body)).json(),
        async recover(logicalMapId = attached.logicalMapId) {
          const response = await send(cut.endpoint + "/sync", {
            role, token, body: { type: "recover", id: "recover", logicalMapId },
          });
          assert.equal(response.status, 200);
          const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
          let buffer = "";
          const frames = [];
          try {
            for (;;) {
              const { done, value } = await reader.read();
              assert.equal(done, false, JSON.stringify(frames));
              buffer += value;
              for (let newline = buffer.indexOf("\n"); newline >= 0; newline = buffer.indexOf("\n")) {
                const frame = JSON.parse(buffer.slice(0, newline));
                buffer = buffer.slice(newline + 1);
                assert.doesNotMatch(JSON.stringify(frame), /P13_M6_PRIVATE_COUNTER/);
                frames.push(frame);
                if (frame.type === "recovery-caught-up" || frame.type === "synchronization-failure") return frames;
              }
            }
          } finally { await reader.cancel(); }
        },
      };
    } };
  }
  return {
    send, close: () => h2?.destroy(),
    async visit(path = "/counter", role = "writer") { return fromCut(await htmlCut(await send(path, { role })), role); },
  };
}

function counterRoot(frames) {
  const snapshot = frames.find(frame => frame.type === "recovery-snapshot")?.snapshot;
  assert.deepEqual(snapshot.libraries.map(library => library.name), ["counter"]);
  return JSON.stringify(decode_hosted_root(snapshot.libraries[0].root));
}

await test("HTTP/1 coalesces deliberate sharing and preserves separate recipient and instance claims", { timeout: 20_000 }, async () => {
  const entered = Promise.withResolvers(), release = Promise.withResolvers();
  const fixture = await runDynamicFixture({ beforeCreate(key) {
    if (key === "shared") { entered.resolve(); return release.promise; }
  } });
  const wire = await client(fixture);
  try {
    fixture.authorize(request => request.url.searchParams.has("denied") ? no : yes);
    assert.equal((await wire.send("/counter?denied")).status, 403);
    assert.equal((await wire.send("/counter?declined")).status, 403);
    assert.equal(fixture.registry.diagnostics().entryCount, 0);
    fixture.authorize(undefined);
    assert.equal((await wire.send("/fault?mode=foreign")).status, 403);
    await until(() => fixture.disposals.length === 1);
    assertRetired(fixture.created[0]);
    assert.equal(fixture.deckLocus.activity.snapshot().state, "idle");
    assert.equal((await wire.send("/fault?mode=borrow-fixed")).status, 500);
    assert.equal(fixture.deckLocus.activity.snapshot().state, "idle");
    assert.equal(fixture.disposals.length, 1);

    const a = wire.visit("/shared"), b = wire.visit("/shared", "observer");
    await entered.promise;
    await until(() => fixture.registry.diagnostics().acquisitionCount === 2, "both requests in shared loading");
    assert.equal(fixture.registry.diagnostics().loadingCount, 1);
    const peerVisit = await wire.visit();
    const peer = await peerVisit.connect();
    const peerInstance = fixture.created.at(-1);
    assert.equal((await peer.request(action("same"))).type, "ack");
    release.resolve();
    const [leftVisit, rightVisit] = await Promise.all([a, b]);
    const shared = fixture.created.at(-1);
    assert.equal(shared.key, "shared");
    assert.equal(fixture.created.filter(x => x.key === "shared").length, 1);
    assert.equal(fixture.registry.diagnostics().acquisitionCount, 0);
    assert.equal(shared.locus.activity.snapshot().retainedSessionCount, 2);
    assert.ok(fixture.grants.some(grant => grant.acquisitions > 0));
    assert.equal(fixture.events.filter(event => event.key === "shared" && event.type === "became-idle").length, 0);

    const left = await leftVisit.connect(), right = await rightVisit.connect();
    assert.equal(left.incarnationId, right.incarnationId);
    assert.notEqual(left.sessionId, right.sessionId);
    assert.notEqual(left.incarnationId, peer.incarnationId);
    assert.equal(left.logicalMapId, peer.logicalMapId);
    const good = await left.request(action("same"));
    assert.equal(resultValue(good), 1);
    const forged = await left.request({ ...action("forged"), payload: { instance: peer.incarnationId } });
    assert.equal(failure(forged), "LOCUS_SCHEMA_INVALID_PAYLOAD");
    assert.equal(failure(await right.request(action("observer"))), "LOCUS_ACTION_FORBIDDEN");
    assert.equal((await right.request(status("same"))).state, "unknown");
    assert.match(counterRoot(await right.recover()), /"1"/);
    assert.deepEqual([fixture.value(shared.locus), fixture.value(peerInstance.locus)], [1, 1]);
    assert.equal((await wire.send(leftVisit.cut.endpoint, { role: "observer", body: attach(leftVisit.cut.credential) })).status, 403);
    assert.equal((await wire.send(peerVisit.cut.endpoint, { token: left.token, body: status("same") })).status, 403);
    assert.equal((await wire.send(peerVisit.cut.endpoint, { body: attach(leftVisit.cut.credential) })).status, 403);
    const otherVisit = await wire.visit("/other");
    assert.equal((await wire.send(otherVisit.cut.endpoint, { body: attach(leftVisit.cut.credential) })).status, 403);
    assert.equal((await (await otherVisit.connect()).request(goodbye)).type, "session-ended");

    assert.equal((await left.request(detach)).type, "session-detached");
    const staleExpiry = shared.timers.at(-1);
    assert.equal(staleExpiry.delayMs, 250);
    assert.equal(shared.locus.session.debug().disconnectedSessionCount, 1);
    fixture.authorize(request => request.url.pathname === "/shared" ? no : yes);
    assert.equal((await wire.send(leftVisit.cut.endpoint, { body: attach(leftVisit.cut.credential) })).status, 403);
    fixture.authorize(undefined);
    const same = await leftVisit.connect();
    assert.equal(same.sessionId, left.sessionId);
    assert.equal(same.incarnationId, shared.locus.incarnationId);
    assert.equal(same.epoch, left.epoch + 1);
    assert.equal(staleExpiry.cancelled, true);
    staleExpiry.invoke();
    assert.equal((await left.raw(action("obsolete"))).status, 403);
    assert.equal(resultValue(await same.request(action("resumed"))), 2);

    assert.equal((await right.request(goodbye)).type, "session-ended");
    assert.equal(shared.locus.activity.snapshot().retainedSessionCount, 1);
    assert.equal(fixture.registry.has("shared"), true);
    assert.equal((await same.request(detach)).type, "session-detached");
    const authorization = Promise.withResolvers(), releaseAuthorization = Promise.withResolvers();
    fixture.authorize(request => {
      if (request.url.pathname === "/shared" && request.headers.get("x-witness-operation") === "expiry-race") {
        authorization.resolve();
        return releaseAuthorization.promise;
      }
      return yes;
    });
    const lateAttach = wire.send(leftVisit.cut.endpoint, { body: attach(leftVisit.cut.credential, "expiry-race") });
    try {
      await authorization.promise;
      shared.timers.at(-1).invoke();
      await until(() => !fixture.registry.has("shared"));
      assertRetired(shared);
    } finally { releaseAuthorization.resolve(yes); fixture.authorize(undefined); }
    assert.equal(failure(await (await lateAttach).json()), "LOCUS_SESSION_ALREADY_GONE");

    const recreatedVisit = await wire.visit("/shared");
    const recreated = await recreatedVisit.connect();
    assert.notEqual(recreated.incarnationId, same.incarnationId);
    assert.notEqual(recreatedVisit.cut.credential, leftVisit.cut.credential);
    assert.equal((await recreated.request(status("same"))).state, "unknown");
    assert.match(counterRoot(await recreated.recover()), /"0"/);
    const gone = await wire.send(leftVisit.cut.endpoint, { body: attach(leftVisit.cut.credential) });
    assert.equal(failure(await gone.json()), "LOCUS_SESSION_ALREADY_GONE");
    assert.equal((await wire.send(leftVisit.cut.endpoint, { role: "observer", body: attach(leftVisit.cut.credential) })).status, 403);
    assert.equal((await same.raw(status("same"))).status, 403);
    staleExpiry.invoke();
    assert.equal(fixture.registry.diagnostics().entryCount, 2);
    assert.equal(fixture.value(peerInstance.locus), 1);
    assert.equal((await recreated.request(goodbye)).type, "session-ended");
    assert.equal((await peer.request(goodbye)).type, "session-ended");
    await until(() => fixture.registry.diagnostics().entryCount === 0);
    assert.equal(fixture.disposals.length, 4);
  } finally { release.resolve(); wire.close(); await fixture.dispose(); }
});

for (const protocol of ["HTTP/1", "HTTP/2"]) {
  await test(protocol + " bounds canceled loading, canceled establishment, failed delivery and unclaimed egress", { timeout: 25_000 }, async () => {
    const creation = Promise.withResolvers(), resolveCreation = Promise.withResolvers();
    const reading = Promise.withResolvers(), resolveRead = Promise.withResolvers();
    let holdReads = false;
    const fixture = await runDynamicFixture({
      http2: protocol === "HTTP/2" ? tls : undefined, maxLoci: 1,
      beforeCreate(key) { if (key === "shared") { creation.resolve(); return resolveCreation.promise; } },
      beforeRead(id) { if (holdReads && id === "writer") { reading.resolve(); return resolveRead.promise; } },
    });
    const wire = await client(fixture, protocol === "HTTP/2");
    const loading = new AbortController(), establishing = new AbortController();
    try {
      const first = wire.send("/shared", { signal: loading.signal });
      await creation.promise;
      const survivor = wire.visit("/shared", "observer");
      await until(() => fixture.registry.diagnostics().acquisitionCount === 2);
      loading.abort();
      await assert.rejects(first, { name: "AbortError" });
      await until(() => fixture.registry.diagnostics().acquisitionCount === 1, "canceled loading waiter was removed");
      assert.equal((await wire.send("/counter")).status, 503);
      assert.equal(fixture.registry.diagnostics().entryCount, 1);
      resolveCreation.resolve();
      const retained = await survivor;
      const shared = fixture.created.at(-1);
      assert.equal(activeSessions(shared), 1);
      assert.equal(fixture.created.length, 1);
      const observer = await retained.connect();
      assert.match(counterRoot(await observer.recover()), /"0"/);
      assert.equal((await observer.request(goodbye)).type, "session-ended");
      await until(() => fixture.registry.diagnostics().entryCount === 0);

      holdReads = true;
      const second = wire.send("/counter", { signal: establishing.signal });
      await reading.promise;
      const canceled = fixture.created.at(-1);
      assert.equal(canceled.locus.activity.snapshot().mutationCount, 1);
      establishing.abort();
      await assert.rejects(second, { name: "AbortError" });
      await until(() => fixture.registry.diagnostics().entryCount === 0, "canceled projection removed the authority");
      assertRetired(canceled);
      resolveRead.resolve();
      holdReads = false;

      assert.equal((await wire.send("/fault?mode=factory-failure")).status, 500);
      assert.equal(fixture.registry.diagnostics().entryCount, 0);
      assert.equal((await wire.send("/counter", { role: "denied" })).status, 403);
      const denied = fixture.created.at(-1);
      await until(() => fixture.registry.diagnostics().entryCount === 0);
      assertRetired(denied);

      assert.equal((await wire.send("/fault?mode=bad-base")).status, 500);
      const badBase = fixture.created.at(-1);
      await until(() => fixture.registry.diagnostics().entryCount === 0);
      assert.equal(badBase.timers.length, 1, "first egress began before failing");
      assert.equal(badBase.timers[0].cancelled, true);
      assertRetired(badBase);

      const unclaimed = await wire.visit();
      const waiting = fixture.created.at(-1);
      assert.equal(activeSessions(waiting), 1);
      assert.equal(waiting.timers[0].delayMs, 30_000);
      waiting.timers[0].invoke();
      await until(() => fixture.registry.diagnostics().entryCount === 0);
      assertRetired(waiting);
      const gone = await wire.send(unclaimed.cut.endpoint, { body: attach(unclaimed.cut.credential) });
      assert.equal(failure(await gone.json()), "LOCUS_SESSION_ALREADY_GONE");

      const visit = await wire.visit();
      const next = await visit.connect();
      await next.recover();
      assert.equal(resultValue(await next.request(action("next"))), 1);
      assert.equal((await next.request(goodbye)).type, "session-ended");
      await until(() => fixture.registry.diagnostics().entryCount === 0);
      assert.equal(fixture.disposals.length, fixture.created.length);
    } finally {
      loading.abort(); establishing.abort(); resolveCreation.resolve(); resolveRead.resolve();
      wire.close(); await fixture.dispose();
    }
  });
}

await test("binding retirement and finite eviction respect work through receipt recording", { timeout: 20_000 }, async () => {
  const entered = Promise.withResolvers(), release = Promise.withResolvers();
  const fixture = await runDynamicFixture({ async beforeIncrement() { entered.resolve(); await release.promise; } });
  const wire = await client(fixture);
  const cancel = new AbortController();
  const replies = [];
  try {
    const visit = await wire.visit("/shared");
    const writer = await visit.connect();
    const instance = fixture.created.at(-1);
    const peerVisit = await wire.visit();
    const peer = fixture.created.at(-1);
    await peer.locus.stage(stage => stage.data.state.at(["value"]).set(7));
    assert.match(counterRoot(await (await peerVisit.connect()).recover()), /"7"/);
    await writer.recover();
    replies.push(writer.raw(action("executing"), cancel.signal).catch(error => error));
    await entered.promise;
    const aggregate = internal_livemap_aggregate_authority(locus_map_internal(instance.locus));
    const binding = aggregate.libraryBindings().find(entry => entry.name === "counter");
    assert.ok(binding);
    const retirement = assert.rejects(locus_retirement_internal(instance.locus).retire({ libraries: [binding], queries: [] }),
      /retirement is blocked by retained material or admitted work/);
    replies.push(retirement);
    const queued = writer.raw(action("queued"));
    replies.push(queued);
    await until(() => instance.locus.actionRequests.debug().pendingRequestCount === 2);
    cancel.abort();
    assert.equal((await replies[0]).name, "AbortError");
    assert.equal((await writer.request(detach)).type, "session-detached");
    instance.timers.at(-1).invoke();
    assert.equal(activeSessions(instance), 0);
    assert.equal(instance.locus.activity.snapshot().connectionCount, 0);
    assert.equal(instance.locus.activity.snapshot().actionCount, 2);
    assert.equal(fixture.registry.has("shared"), true);
    assert.equal((await fixture.registry.evict("shared")).status, "busy");
    assert.equal((await writer.raw(action("obsolete"))).status, 403);
    release.resolve();
    await retirement;
    assert.equal((await queued).status, 503);
    await until(() => fixture.disposals.length === 1);
    const [disposed] = fixture.disposals;
    assert.equal(disposed.locus, instance.locus);
    assert.equal(disposed.value, 1);
    assert.equal(disposed.activity.blockerCount, 0);
    assert.equal(disposed.receipts.retainedTerminalCount, 2);
    assert.equal(disposed.receipts.pendingRequestCount, 0);
    assert.equal(fixture.runs.length, 1);
    assertRetired(instance);
    assert.equal(fixture.value(peer.locus), 7);
    assert.equal(fixture.registry.diagnostics().entryCount, 1);
    const replacement = await (await wire.visit("/shared")).connect();
    assert.equal((await replacement.request(status("executing"))).state, "unknown");
    assert.match(counterRoot(await replacement.recover()), /"0"/);
  } finally { cancel.abort(); release.resolve(); await Promise.allSettled(replies); wire.close(); await fixture.dispose(); }
});

await test("ordinary registry shutdown drains exact admitted work before disposing the issuer", { timeout: 20_000 }, async () => {
  const entered = Promise.withResolvers(), release = Promise.withResolvers();
  const fixture = await runDynamicFixture({ async beforeIncrement() { entered.resolve(); await release.promise; } });
  const wire = await client(fixture);
  let pending;
  try {
    const writer = await (await wire.visit("/shared")).connect();
    const instance = fixture.created.at(-1);
    await writer.recover();
    pending = writer.raw(action("shutdown"));
    await entered.promise;
    const disposing = fixture.registry.dispose();
    await until(() => fixture.registry.diagnostics().state === "disposing");
    assert.equal(instance.locus.activity.snapshot().actionCount, 1);
    assert.equal(fixture.disposals.length, 0);
    assert.notEqual((await fixture.registry.acquire("late")).ok, true);
    assert.equal((await writer.raw(action("obsolete"))).status, 403);

    release.resolve();
    await pending;
    await disposing;
    assert.equal(fixture.disposals.length, 1);
    const [disposed] = fixture.disposals;
    assert.equal(disposed.locus, instance.locus);
    assert.equal(disposed.value, 1);
    assert.equal(disposed.receipts.retainedTerminalCount, 1);
    assert.equal(disposed.activity.actionCount, 0);
    assertRetired(instance);
    await fixture.advanceDeck();
    assert.equal(fixture.deckLocus.data.deckState.snap(["currentSlide"]), 1);
  } finally {
    release.resolve();
    await Promise.allSettled([pending]);
    wire.close();
    await fixture.dispose();
  }
});

await test("shutdown rechecks action custody in the same turn before disposal", { timeout: 20_000 }, async () => {
  const entered = Promise.withResolvers(), release = Promise.withResolvers(), late = Promise.withResolvers();
  let first, firstTurn = true;
  const fixture = await runDynamicFixture({
    async beforeIncrement() {
      if (!firstTurn) return;
      firstTurn = false;
      entered.resolve();
      await release.promise;
    },
    beforeDispose(locus) {
      first = application_hosting(fixture.app).invokeOnDocument(locus.doc.must("counter"), "INCREMENT");
    },
  });
  const wire = await client(fixture);
  let stop, closing;
  try {
    await wire.visit("/shared");
    const { locus } = fixture.created.at(-1);
    const page = locus.doc.must("counter");
    let armed = false;
    stop = locus.activity.onChange(snapshot => {
      if (!armed || snapshot.actionCount !== 0 || snapshot.state === "disposed") return;
      armed = false;
      queueMicrotask(() => queueMicrotask(() => late.resolve(
        application_hosting(fixture.app).invokeOnDocument(page, "INCREMENT"))));
    });
    const lateRejected = assert.rejects(late.promise, /disposed Locus authority/i);
    closing = fixture.registry.dispose();
    await entered.promise;
    armed = true;
    release.resolve();
    assert.equal((await first).state, "succeeded");
    await lateRejected;
    await closing;
    assert.equal(locus.activity.snapshot().state, "disposed");
    assert.equal(fixture.runs.length, 1);
  } finally {
    release.resolve();
    stop?.();
    await Promise.allSettled([first, closing]);
    wire.close();
    await fixture.dispose();
  }
});

await test("the registry rereads activity during reentrant idle notification", async () => {
  const entered = Promise.withResolvers();
  const locus = hsonLiveMap.locus.create({ state: { access: "private", json: { value: 0 } } });
  let stage;
  const stop = locus.activity.onChange(snapshot => {
    if (snapshot.state === "idle" && stage === undefined) {
      stage = locus.stage(() => { entered.resolve(); });
    }
  });
  const registry = create_livehost_locus_registry_internal({ maxLoci: 1, idleMs: 0, automaticSweep: false,
    create: () => locus }, { retireOnRelease: true });
  try {
    const claim = await registry.acquire("race");
    assert.equal(claim.ok, true);
    // Acquire an actual Session so the following idle notification can reenter activity observers.
    const session = await locus.session.create({ libraries: [] });
    claim.value.release();
    assert.equal(session.revoke(), true);
    await entered.promise;
    await stage;
    await until(() => !registry.has("race"));
    assert.equal(locus.activity.snapshot().state, "disposed");
  } finally { stop(); await registry.dispose(); }
});

await test("a sweep cannot evict a replacement from an obsolete idle candidate", async () => {
  let now = 0;
  const disposing = Promise.withResolvers(), release = Promise.withResolvers();
  const keys = new WeakMap();
  const registry = create_livehost_locus_registry_internal({
    maxLoci: 2, idleMs: 10, automaticSweep: false,
    create(key) {
      const locus = hsonLiveMap.locus.create({});
      keys.set(locus, key);
      return locus;
    },
    async dispose(locus) {
      if (keys.get(locus) === "first") { disposing.resolve(); await release.promise; }
      locus.dispose();
    },
  }, { now: () => now });
  try {
    for (const key of ["first", "second"]) {
      const result = await registry.acquire(key);
      assert.equal(result.ok, true);
      result.value.release();
    }
    now = 10;
    const sweep = registry.sweep();
    await disposing.promise;
    assert.equal((await registry.evict("second")).status, "evicted");
    const replacement = await registry.acquire("second");
    assert.equal(replacement.ok, true);
    replacement.value.release();
    release.resolve();
    assert.equal(await sweep, 1);
    assert.equal(registry.has("second"), true);
    assert.equal(replacement.value.locus.activity.snapshot().state, "idle");
  } finally { release.resolve(); await registry.dispose(); }
});

await test("Application shutdown stops new visits while admitted counter work drains", { timeout: 20_000 }, async () => {
  const entered = Promise.withResolvers(), release = Promise.withResolvers();
  const fixture = await runDynamicFixture({ async beforeIncrement() { entered.resolve(); await release.promise; } });
  const wire = await client(fixture);
  let shutdown, pending;
  try {
    const writer = await (await wire.visit()).connect();
    const [instance] = fixture.created;
    await writer.recover();
    pending = writer.raw(action("shutdown"));
    await entered.promise;
    shutdown = fixture.app.dispose();
    assert.equal((await wire.send("/counter")).ok, false);
    assert.equal(instance.locus.activity.snapshot().actionCount, 1);
    assert.equal(fixture.registry.diagnostics().entryCount, 1);
    assert.equal(fixture.created.length, 1);
    release.resolve();
    await shutdown;
    assert.equal((await pending).ok, false);
    assert.equal(fixture.registry.diagnostics().state, "disposed");
    assert.deepEqual(fixture.disposals.map(({ value, receipts }) => [value, receipts.retainedTerminalCount]), [[1, 1]]);
    assertRetired(instance);
  } finally {
    release.resolve();
    await Promise.allSettled([shutdown, pending]);
    wire.close();
    await fixture.dispose();
  }
});
