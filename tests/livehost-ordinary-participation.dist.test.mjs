import assert from "node:assert/strict";
import { test } from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import { hsonLiveMap } from "hson-live";
import { decode_ignition } from "../dist/api/continuation/hosted-ignition.js";
import { decode_hson_data_internal } from "../dist/api/data/hson-data.js";
import { encode_locus_client_message } from "../dist/api/locus/locus.protocol.js";
import { decode_hosted_root } from "../dist/api/livemap/livemap.hosted.js";
import { select_delivery_document } from "../dist/internal/delivery-document.js";
import { ordinary_hosted_locus } from "../dist/internal/ordinary-hosted-locus.js";
import { action_document } from "../dist/internal/action-document.js";
import { runParticipationFixture } from "./fixtures/livehost-ordinary-participation.mjs";

const write = { read: true, discloseEvents: true, execute: ["INCREMENT"] };
const count = view => view.libraries.map(library => [library.name, JSON.stringify(decode_hosted_root(library.root))]);
const operation = (requestId, name = "INCREMENT") => ({ type: "action", name, id: requestId, requestId, clientId: "client" });
const status = requestId => ({ type: "action-status", id: "status", requestId, clientId: "client" });
const failure = ({ error, code }) => error?.code ?? code;

function client(fixture) {
  function send(path, role, body, token) {
    return fetch(fixture.url + path, { signal: AbortSignal.timeout(8_000),
      headers: { "x-witness-role": role, ...(token && { "x-hson-attachment": token }),
        ...(body && { "content-type": "application/json", "x-witness-operation": body.id }) },
      ...(body && { method: "POST", body: encode_locus_client_message(body) }) });
  }
  return {
    async visit(path = "/counter", role = "writer") {
      const egress = await send(path, role);
      assert.equal(egress.status, 200);
      const html = await egress.text();
      assert.doesNotMatch(html, /PRIVATE_|stateLeft|stateRight|deckState/);
      const cut = decode_ignition(html.match(/data-hson-ignition="([^"]+)"/)?.[1]);
      return { cut, async connect() {
        const response = await send(cut.endpoint, role, { type: "session-attach", id: "attach", credential: cut.credential });
        const token = response.headers.get("x-hson-attachment");
        assert.ok(token);
        const attached = await response.json();
        assert.equal(attached.type, "session-attached");
        const raw = body => send(cut.endpoint, role, body, token);
        return { ...attached, raw, request: async body => (await raw(body)).json(), async recover() {
          const feed = await send(cut.endpoint + "/sync", role,
            { type: "recover", id: "recovery", logicalMapId: attached.logicalMapId }, token);
          assert.equal(feed.status, 200);
          const reader = feed.body.pipeThrough(new TextDecoderStream()).getReader();
          let buffer = "", snapshot;
          try {
            for (;;) {
              const { done, value } = await reader.read();
              assert.equal(done, false);
              buffer += value;
              let boundary;
              while ((boundary = buffer.indexOf("\n")) !== -1) {
                const frame = JSON.parse(buffer.slice(0, boundary));
                buffer = buffer.slice(boundary + 1);
                assert.notEqual(frame.type, "synchronization-failure", JSON.stringify(frame));
                if (frame.type === "recovery-snapshot") snapshot = frame.snapshot;
                if (frame.type === "recovery-caught-up") return snapshot;
              }
            }
          } finally { await reader.cancel(); }
        } };
      } };
    },
  };
}

async function until(probe) {
  for (let i = 0; i < 250; i++) {
    if (probe()) return;
    await delay(20);
  }
  assert.fail("expected state was not reached");
}

await test("one Application Action selects two exact counters for two visits by the same principal", async () => {
  const fixture = await runParticipationFixture();
  try {
    const { visit } = client(fixture);
    const left = await visit(), right = await visit();
    assert.notEqual(left.cut.credential, right.cut.credential);
    assert.deepEqual(count(left.cut.now.libs).map(([name]) => name), ["counterLeft"]);
    assert.deepEqual(count(right.cut.now.libs).map(([name]) => name), ["counterRight"]);
    const a = await left.connect(), b = await right.connect();
    assert.notEqual(a.sessionId, b.sessionId);
    assert.equal(a.incarnationId, b.incarnationId);
    const bad = await a.request({ ...operation("forged"), payload: { library: "stateRight", instance: "counterRight" } });
    assert.equal(failure(bad), "LOCUS_SCHEMA_INVALID_PAYLOAD");
    assert.deepEqual(fixture.decisions, []);
    assert.deepEqual(fixture.values(), [10, 70]);

    const action = operation("same-request");
    for (const [tab, value] of [[a, 11], [b, 71]]) {
      const outcome = await tab.request(action);
      assert.equal(outcome.type, "ack", JSON.stringify(outcome));
      assert.equal(outcome.delivery, "executed");
      assert.equal(decode_hson_data_internal(outcome.resultData).materialize().value, value);
    }
    assert.equal((await a.request(action)).delivery, "cached");
    const secondStatus = await b.request(status(action.requestId));
    assert.equal(decode_hson_data_internal(secondStatus.outcome.resultData).materialize().value, 71);
    assert.deepEqual(fixture.values(), [11, 71]);
    assert.deepEqual(fixture.runs, ["counterLeft", "counterRight"]);
    assert.ok(fixture.contexts.every(ctx => action_document(ctx) === undefined));

    const observer = await (await visit("/shared", "observer")).connect();
    assert.equal(failure(await observer.request(operation("read-only"))), "LOCUS_ACTION_FORBIDDEN");
    assert.match(count(await observer.recover())[0][1], /11/);
    assert.equal((await observer.request(status(action.requestId))).state, "unknown");

    const audience = await (await visit("/deck", "audience")).connect();
    const presenter = await (await visit("/deck", "presenter")).connect();
    assert.equal(failure(await audience.request(operation("not-presenter", "NEXT_SLIDE"))), "LOCUS_ACTION_FORBIDDEN");
    assert.equal((await presenter.request(operation("next", "NEXT_SLIDE"))).type, "ack");
    assert.match(count(await audience.recover())[0][1], /Hson/);

    assert.equal(await fixture.app.actions.invoke("APP"), fixture.app.name);
    assert.equal((await fixture.app.actions.invokeOn(fixture.locus, "LOCUS")).state, "succeeded");
    assert.equal((await fixture.invokeOnDocument(fixture.documents.get("counterRight"), "INCREMENT")).state, "succeeded");
    assert.equal((await fixture.invokeOnDocument(fixture.documents.get("page"), "NEXT_SLIDE")).state, "succeeded");
    assert.deepEqual(fixture.values(), [11, 73]);
    assert.equal(fixture.locus.data.deckState.snap(["currentSlide"]), 2);
  } finally { await fixture.dispose(); }
});

for (const stage of ["admission", "queue head"]) {
  await test("attachment supersession during awaited " + stage + " uses current retained policy", async () => {
    const entered = Promise.withResolvers(), release = Promise.withResolvers();
    const gateAttempt = stage === "admission" ? 1 : 2;
    let calls = 0;
    const fixture = await runParticipationFixture({ async authorizeIncrement() {
      if (++calls === gateAttempt) { entered.resolve(); await release.promise; }
      return true;
    } });
    let pending;
    try {
      const visit = await client(fixture).visit();
      const first = await visit.connect();
      await first.recover();
      const action = operation("superseded");
      pending = first.raw(action);
      await Promise.race([entered.promise, pending.then(() => assert.fail("Action settled before required gate"))]);
      fixture.recipients.set("writer", { read: true, discloseEvents: true });
      const current = await visit.connect();
      assert.equal(current.sessionId, first.sessionId);
      assert.ok(current.epoch > first.epoch);
      await current.recover();
      release.resolve();
      assert.equal((await pending).status, 503);
      await fixture.locus.stage(() => {});
      assert.equal((await current.request(status(action.requestId))).state, gateAttempt === 1 ? "unknown" : "failed");
      assert.equal(failure(await current.request(operation("current-denied"))), "LOCUS_ACTION_FORBIDDEN");
      assert.deepEqual(fixture.runs, []);
      fixture.recipients.set("writer", write);
      assert.equal((await current.request({ type: "session-detach", id: "detach" })).type, "session-detached");
      const resumed = await visit.connect();
      assert.equal(resumed.sessionId, first.sessionId);
      await resumed.recover();
      assert.equal((await resumed.request(operation("current-allowed"))).type, "ack");
      assert.deepEqual(fixture.runs, ["counterLeft"]);
      assert.deepEqual(fixture.values(), [11, 70]);
    } finally { release.resolve(); await pending; await fixture.dispose(); }
  });
}

for (const loss of ["withdrawal", "revocation"]) {
  await test("an executing turn drains while " + loss + " fences queued work and settlement", async () => {
    const entered = Promise.withResolvers(), release = Promise.withResolvers();
    const fixture = await runParticipationFixture({ async beforeIncrement() { entered.resolve(); await release.promise; } });
    const pending = [];
    try {
      const visit = await client(fixture).visit();
      const writer = await visit.connect();
      await writer.recover();
      pending.push(writer.raw(operation("executing")));
      await Promise.race([entered.promise, pending[0].then(() => assert.fail("handler did not start"))]);
      pending.push(writer.raw(operation("queued")));
      await until(() => fixture.locus.actionRequests.debug().pendingRequestCount === 2);
      assert.equal(fixture.locus.activity.snapshot().actionCount, 2);
      if (loss === "withdrawal") {
        fixture.recipients.set("writer", { read: false });
        assert.deepEqual(count(await writer.recover()), []);
        fixture.recipients.set("writer", write);
        assert.deepEqual(count(await writer.recover()), []);
        assert.equal(failure(await writer.request(operation("obsolete"))), "LOCUS_ACTION_FORBIDDEN");
      } else {
        assert.equal(fixture.locus.session.get(writer.sessionId).revoke(), true);
        assert.equal(fixture.locus.activity.snapshot().retainedSessionCount, 0);
      }
      assert.equal(fixture.locus.activity.snapshot().actionCount, 2);
      release.resolve();
      const replies = await Promise.all(pending);
      if (loss === "withdrawal") {
        for (const response of replies) {
          const rejected = await response.json();
          assert.equal(rejected.type, "session-rejected");
          assert.equal(failure(rejected), "LOCUS_SESSION_ATTACHMENT_FENCED");
          assert.equal(rejected.outcome, undefined);
        }
        assert.equal(failure(await writer.request(status("executing"))), "LOCUS_SESSION_ATTACHMENT_FENCED");
      } else assert.deepEqual(replies.map(response => response.status), [503, 503]);
      await fixture.locus.stage(() => {});
      assert.deepEqual(fixture.runs, ["counterLeft"]);
      assert.deepEqual(fixture.values(), [11, 70]);
      assert.equal(fixture.locus.actionRequests.debug().retainedTerminalCount, 2);
      assert.equal(fixture.locus.activity.snapshot().actionCount, 0);
    } finally { release.resolve(); await Promise.allSettled(pending); await fixture.dispose(); }
  });
}

await test("retiring an issuer cannot transfer its Document association to a same-name binding", async () => {
  const fixture = await runParticipationFixture();
  const replacement = hsonLiveMap.locus.create({ counterLeft: { access: "shared", document: "<p/>" } },
    { authorizeProjection: () => ({ libraries: ["counterLeft"] }) });
  try {
    const retired = select_delivery_document(fixture.documents.get("counterLeft"));
    const current = select_delivery_document(replacement.doc.must("counterLeft"));
    const visit = await client(fixture).visit();
    const writer = await visit.connect();
    fixture.locus.dispose();
    assert.equal((await writer.raw(operation("retired"))).status, 403);

    const requested = { libraries: ["counterLeft"] };
    const make = selected => ordinary_hosted_locus(replacement).create({
      selected, requested, deliveryScope: {}, applicationIdentity: {}, signal: new AbortController().signal,
    });
    await assert.rejects(make(retired), { code: "LOCUS_PROJECTION_UNAVAILABLE" });
    // Hold the new issuer and the old exact binding under the identical name.
    await assert.rejects(make({ ...current, binding: retired.binding }), { code: "LOCUS_PROJECTION_UNAVAILABLE" });
    assert.equal(replacement.session.debug().activeSessionCount, 0);
    const established = await make(current);
    assert.equal(established.session.now().libs.libraries[0].name, "counterLeft");
    established.release();
  } finally { replacement.dispose(); await fixture.dispose(); }
});

await test("pending reattachment qualification cannot disclose the previous epoch's receipt", async () => {
  const fixture = await runParticipationFixture();
  const entered = Promise.withResolvers(), release = Promise.withResolvers();
  try {
    const visit = await client(fixture).visit();
    const first = await visit.connect();
    await first.recover();
    const action = operation("previous-epoch");
    assert.equal((await first.request(action)).type, "ack");
    fixture.recipients.set("writer", { read: false });
    fixture.onCounterDecision(async () => { entered.resolve(); await release.promise; });
    const resumed = await visit.connect();
    assert.equal(first.sessionId, resumed.sessionId);
    await entered.promise;
    const pending = await resumed.request(status(action.requestId));
    assert.equal(failure(pending), "LOCUS_SESSION_ATTACHMENT_FENCED");
    assert.equal(pending.outcome, undefined);
    release.resolve();
    assert.deepEqual(count(await resumed.recover()), []);
    assert.equal(failure(await resumed.request(status(action.requestId))), "LOCUS_SESSION_ATTACHMENT_FENCED");
  } finally { release.resolve(); await fixture.dispose(); }
});

await test("an authorized turn settles internally after outer HTTP route access ends", async () => {
  const entered = Promise.withResolvers(), release = Promise.withResolvers();
  const fixture = await runParticipationFixture({ async beforeIncrement() { entered.resolve(); await release.promise; } });
  let pending;
  try {
    const writer = await (await client(fixture).visit()).connect();
    await writer.recover();
    pending = writer.raw(operation("in-flight"));
    await Promise.race([entered.promise, pending.then(() => assert.fail("handler did not start"))]);
    fixture.onRouteAuthorization(() => ({ ok: false, status: 403, code: "WITNESS_DENIED" }));
    release.resolve();
    const withheld = await pending;
    assert.equal(withheld.status, 403);
    assert.equal(await withheld.text(), "");
    assert.deepEqual(fixture.values(), [11, 70]);
    fixture.onRouteAuthorization(undefined);
    const settled = await writer.request(status("in-flight"));
    assert.equal(settled.state, "succeeded");
    assert.equal(decode_hson_data_internal(settled.outcome.resultData).materialize().value, 11);
  } finally { release.resolve(); await Promise.allSettled([pending]); await fixture.dispose(); }
});

await test("ordinary HTTP egress rechecks participation after awaiting the route decision", async () => {
  const fixture = await runParticipationFixture();
  const entered = Promise.withResolvers(), release = Promise.withResolvers();
  let pending;
  try {
    const writer = await (await client(fixture).visit()).connect();
    await writer.recover();
    let authorizations = 0;
    fixture.onRouteAuthorization(async context => {
      if (context.headers.get("x-witness-operation") === "at-egress" && ++authorizations === 2) { entered.resolve(); await release.promise; }
      return { ok: true };
    });
    pending = writer.raw(operation("at-egress"));
    await Promise.race([entered.promise, pending.then(() => assert.fail("settlement did not wait for route authorization"))]);
    assert.deepEqual(fixture.values(), [11, 70]);
    fixture.recipients.set("writer", { read: false });
    assert.deepEqual(count(await writer.recover()), []);
    release.resolve();
    const withheld = await (await pending).json();
    assert.equal(failure(withheld), "LOCUS_SESSION_ATTACHMENT_FENCED", JSON.stringify(withheld));
    assert.equal(withheld.resultData, undefined);
  } finally { release.resolve(); await Promise.allSettled([pending]); await fixture.dispose(); }
});

await test("ordinary settlement checks live read policy independently of recovery", async () => {
  const entered = Promise.withResolvers(), release = Promise.withResolvers();
  const fixture = await runParticipationFixture({ async beforeIncrement() { entered.resolve(); await release.promise; } });
  let pending;
  try {
    const writer = await (await client(fixture).visit()).connect();
    await writer.recover();
    pending = writer.request(operation("live-read"));
    await Promise.race([entered.promise, pending.then(() => assert.fail("handler did not start"))]);
    fixture.recipients.set("writer", { read: false });
    release.resolve();
    const withheld = await pending;
    assert.equal(failure(withheld), "LOCUS_SESSION_ATTACHMENT_FENCED");
    assert.equal(withheld.resultData, undefined);
    const statusWithheld = await writer.request(status("live-read"));
    assert.equal(failure(statusWithheld), "LOCUS_SESSION_ATTACHMENT_FENCED");
    assert.equal(statusWithheld.outcome, undefined);
    assert.deepEqual(fixture.values(), [11, 70]);
    fixture.recipients.set("writer", write);
    assert.equal((await writer.request(status("live-read"))).state, "succeeded");
  } finally { release.resolve(); await Promise.allSettled([pending]); await fixture.dispose(); }
});

await test("withdrawal also withholds an executing failure without a stable request ID", async () => {
  const entered = Promise.withResolvers(), release = Promise.withResolvers();
  const fixture = await runParticipationFixture({ async beforeIncrement() {
    entered.resolve();
    await release.promise;
    throw new Error("PRIVATE_FAILED_HANDLER");
  } });
  let pending;
  try {
    const writer = await (await client(fixture).visit()).connect();
    await writer.recover();
    pending = writer.request({ type: "action", id: "unstable", name: "INCREMENT" });
    await Promise.race([entered.promise, pending.then(() => assert.fail("handler did not start"))]);
    fixture.recipients.set("writer", { read: false });
    assert.deepEqual(count(await writer.recover()), []);
    release.resolve();
    const withheld = await pending;
    assert.equal(failure(withheld), "LOCUS_SESSION_ATTACHMENT_FENCED");
    assert.equal(withheld.completionRev, undefined);
    assert.deepEqual(fixture.runs, ["counterLeft"]);
    assert.deepEqual(fixture.values(), [10, 70]);
  } finally { release.resolve(); await Promise.allSettled([pending]); await fixture.dispose(); }
});

await test("ordinary egress reauthorizes the route after awaited read policy", async () => {
  const fixture = await runParticipationFixture();
  const entered = Promise.withResolvers(), release = Promise.withResolvers();
  let pending;
  try {
    const writer = await (await client(fixture).visit()).connect();
    await writer.recover();
    fixture.onCounterDecision(async () => {
      if (fixture.values()[0] === 11) { entered.resolve(); await release.promise; }
    });
    pending = writer.raw(operation("awaiting-read"));
    await Promise.race([entered.promise, pending.then(() => assert.fail("settlement did not wait for read policy"))]);
    fixture.onRouteAuthorization(() => ({ ok: false, status: 403, code: "WITNESS_DENIED" }));
    release.resolve();
    const withheld = await pending;
    assert.equal(withheld.status, 403);
    assert.equal(await withheld.text(), "");
    assert.deepEqual(fixture.values(), [11, 70]);
  } finally { release.resolve(); await Promise.allSettled([pending]); await fixture.dispose(); }
});
