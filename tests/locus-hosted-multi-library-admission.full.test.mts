import assert from "node:assert/strict";
import { Hson, hsonLiveHost, hsonLiveMap } from "../src/index.ts";
import type { LiveHostGovernedActionDefinition } from "../src/types/livehost.types.ts";
import type { Locus, LocusClientActionMessage, LocusConnectionContext } from "../src/types/locus.types.ts";
import { attach_locus_semantic_transport_internal } from "../src/api/locus/locus.transport.internal.ts";
import { create_test_event_emitter } from "./test-events.mjs";

const ValueSchema = Hson.schema`<hson:schema:data <object <'value' <number int min="0">>>>`;
const events = create_test_event_emitter("locus.aggregate-admission", undefined, import.meta.url);
let checks = 0;

async function check(name: string, run: () => Promise<void>): Promise<void> {
  events.case_begin(name, name);
  try { await run(); events.case_end(name, "pass"); }
  catch (error) { events.case_end(name, "fail"); events.terminal("fail"); throw error; }
  process.stdout.write(`ok ${++checks} - ${name}\n`);
}

function authority() {
  return hsonLiveMap.locus.create({
    state: { json: { value: 0 }, schema: ValueSchema },
    other: { json: { value: 0 }, schema: ValueSchema },
  });
}

function connect(locus: Locus, connection: LocusConnectionContext = { principalId: "alice" }) {
  return attach_locus_semantic_transport_internal(locus, { notice: () => {}, connection });
}

function message(id: string, name: string, value: number): LocusClientActionMessage {
  return { type: "action", id, clientId: "alice-client", requestId: `${id}-request`, attemptId: `${id}-attempt`, name, payload: { value } };
}

await check("application admission keeps one atomic commit, exact policy context and a reconnect-safe receipt", async () => {
  const locus = authority();
  const context = { principalId: "alice", attachment: { role: "editor" } };
  let executions = 0;
  const policyEpochs: number[] = [];
  const cross: LiveHostGovernedActionDefinition<undefined, true> = {
    target: "host", authority: "locus",
    args: { required: true },
    authorize(authorization, payload) {
      assert.equal(authorization.action, "cross");
      assert.equal(authorization.logicalMapId, locus.logicalMapId);
      assert.equal(authorization.incarnationId, locus.incarnationId);
      assert.equal(authorization.session.resumable, true);
      assert.deepEqual(authorization.connection, context);
      assert.equal(payload.entries()?.[0]?.[1].scalar(), 7);
      policyEpochs.push(authorization.session.epoch);
      return true;
    },
    async handler({ stage }, payload) {
      executions++;
      assert.equal(payload.entries()?.[0]?.[1].scalar(), 7);
      stage.data.must("state").at(["value"]).set(7);
      await Promise.resolve();
      stage.data.must("other").at(["value"]).set(7);
      return { accepted: true };
    },
  };
  const app = hsonLiveHost.create({ name: "admission", actions: { cross } });
  app.bind(locus);
  const first = connect(locus, context), second = connect(locus, context);
  const request = message("cross", "cross", 7);
  try {
    const session = await first.operations.submit({ type: "session-create", id: "create" });
    assert.equal(session.type, "session-created");
    const outcome = await first.operations.submit(request);
    assert.ok(outcome.type === "ack");
    assert.deepEqual([outcome.delivery, outcome.completionRev, outcome.seq], ["executed", 1, 1]);
    assert.deepEqual([locus.data.must("state").snap(["value"]), locus.data.must("other").snap(["value"])], [7, 7]);
    first.close();

    const attached = await second.operations.submit({ type: "session-attach", id: "attach", credential: session.credential });
    assert.equal(attached.type, "session-attached");
    if (request.type !== "action") throw new Error("Expected Action request.");
    const cached = await second.operations.submit({ ...request, id: "retry", attemptId: "retry-attempt", retry: true });
    assert.ok(cached.type === "ack");
    assert.deepEqual([cached.delivery, cached.completionRev, executions], ["cached", 1, 1]);
    assert.deepEqual(policyEpochs, [1, 1, 2]);

    await app.dispose();
    const status = await second.operations.submit({ type: "action-status", id: "status", clientId: request.clientId!, requestId: request.requestId! });
    assert.ok(status.type === "action-status");
    assert.equal(status.state, "succeeded");
    assert.equal(status.outcome?.completionRev, 1);
  } finally { first.close(); second.close(); await app.dispose(); locus.dispose(); }
});

await check("pre-admission denial reserves no receipt; turn-entry denial is terminal and leaves the queue usable", async () => {
  const locus = authority();
  const entered = Promise.withResolvers<void>(), release = Promise.withResolvers<void>();
  let permit = true;
  let blockedCalls = 0;
  const held: LiveHostGovernedActionDefinition = {
    target: "host", authority: "locus", authorize: () => true,
    async handler({ stage }) {
      entered.resolve();
      await release.promise;
      stage.data.must("state").at(["value"]).set(1);
    },
  };
  const blocked: LiveHostGovernedActionDefinition = {
    target: "host", authority: "locus", authorize: () => permit,
    handler({ stage }) { blockedCalls++; stage.data.must("state").at(["value"]).set(2); },
  };
  const app = hsonLiveHost.create({ name: "queued-policy", actions: { held, blocked } });
  app.bind(locus);
  const attachment = connect(locus);
  try {
    assert.equal((await attachment.operations.submit({ type: "session-create", id: "create" })).type, "session-created");
    permit = false;
    const denied = await attachment.operations.submit(message("denied", "blocked", 0));
    assert.ok(denied.type === "error");
    assert.deepEqual([denied.delivery, denied.error.code, locus.actionRequests.debug().retainedTerminalCount],
      ["rejected", "LOCUS_ACTION_FORBIDDEN", 0]);
    permit = true;

    const first = attachment.operations.submit(message("held", "held", 0));
    await entered.promise;
    const second = attachment.operations.submit(message("queued", "blocked", 0));
    assert.equal(locus.actionRequests.debug().pendingRequestCount, 2);
    permit = false;
    release.resolve();
    const [committed, rejected] = await Promise.all([first, second]);
    assert.ok(committed.type === "ack" && committed.completionRev === 1);
    assert.ok(rejected.type === "error");
    assert.deepEqual([rejected.delivery, rejected.error.code, rejected.completionRev, blockedCalls],
      ["executed", "LOCUS_ACTION_FORBIDDEN", 1, 0]);
    const status = await attachment.operations.submit({
      type: "action-status", id: "status", clientId: "alice-client", requestId: "queued-request",
    });
    assert.ok(status.type === "action-status" && status.outcome?.state === "failed");
    assert.equal(status.outcome.error.code, "LOCUS_ACTION_FORBIDDEN");

    permit = true;
    const third = await attachment.operations.submit(message("after", "blocked", 0));
    assert.ok(third.type === "ack" && third.completionRev === 2);
    assert.equal(locus.data.must("state").snap(["value"]), 2);
    assert.equal(blockedCalls, 1);
  } finally { release.resolve(); attachment.close(); await app.dispose(); locus.dispose(); }
});

await check("revocation during the awaited turn policy fences its handler but retains a failed receipt", async () => {
  const locus = authority();
  const policyEntered = Promise.withResolvers<void>(), policyRelease = Promise.withResolvers<void>();
  let checks = 0, executions = 0;
  const held: LiveHostGovernedActionDefinition = {
    target: "host", authority: "locus",
    async authorize() {
      if (++checks === 2) { policyEntered.resolve(); await policyRelease.promise; }
      return true;
    },
    handler() { executions++; },
  };
  const app = hsonLiveHost.create({ name: "revoked-policy", actions: { held } });
  app.bind(locus);
  const invalid = connect(locus), recovery = connect(locus);
  try {
    const session = await locus.session.create({ libraries: [] }, { connection: { principalId: "alice" } });
    assert.equal((await invalid.operations.submit({ type: "session-attach", id: "attach", credential: session.credential })).type, "session-attached");
    const finite = invalid.operations.submit(message("revoked", "held", 0));
    void finite.catch(() => {});
    await policyEntered.promise;
    assert.equal(session.revoke(), true);
    await assert.rejects(finite, /fenced/);
    const closing = app.dispose();
    policyRelease.resolve();
    await closing;
    assert.deepEqual([executions, locus.rev, locus.actionRequests.debug().retainedTerminalCount], [0, 0, 1]);
    await recovery.operations.submit({ type: "session-create", id: "create" });
    const status = await recovery.operations.submit({
      type: "action-status", id: "status", clientId: "alice-client", requestId: "revoked-request",
    });
    assert.ok(status.type === "action-status" && status.outcome?.state === "failed");
    assert.equal(status.outcome.error.code, "LOCUS_SESSION_ATTACHMENT_FENCED");
  } finally { policyRelease.resolve(); invalid.close(); recovery.close(); await app.dispose(); locus.dispose(); }
});

for (const revoke of [false, true]) {
  await check(revoke ? "an issued Session can revoke its detached implicit queued Action"
    : "closing an implicit socket attachment preserves its admitted authority turn", async () => {
    const locus = authority();
    const entered = Promise.withResolvers<void>(), release = Promise.withResolvers<void>();
    const hold: LiveHostGovernedActionDefinition = {
      target: "host", authority: "locus",
      async handler() { entered.resolve(); await release.promise; },
    };
    const write: LiveHostGovernedActionDefinition = {
      target: "host", authority: "locus",
      authorize: ({ session }) => session.resumable === false,
      handler({ stage }) { stage.data.must("state").at(["value"]).set(9); },
    };
    const app = hsonLiveHost.create({ name: "implicit-detach", actions: { hold, write } });
    app.bind(locus);
    const implicit = connect(locus), recovery = connect(locus);
    try {
      const active = app.actions.invokeOn(locus, "hold");
      await entered.promise;
      const pending = implicit.operations.submit(message("detached", "write", 0));
      void pending.catch(() => {});
      assert.equal(locus.actionRequests.debug().pendingRequestCount, 1);
      const sessionId = implicit.binding.sessionId;
      assert.ok(sessionId);
      const session = locus.session.get(sessionId);
      assert.ok(session);
      implicit.close();
      await assert.rejects(pending, /closed/);
      assert.equal(locus.session.get(sessionId), undefined);
      assert.throws(() => session.now(), /projection is unavailable/);
      if (revoke) {
        assert.equal(session.revoke(), true);
        assert.equal(session.revoke(), false);
      }
      const closing = app.dispose();
      release.resolve();
      await Promise.all([closing, active]);
      assert.equal(session.revoke(), false);
      assert.equal(locus.data.must("state").snap(["value"]), revoke ? 0 : 9);
      await recovery.operations.submit({ type: "session-create", id: "create" });
      const status = await recovery.operations.submit({
        type: "action-status", id: "status", clientId: "alice-client", requestId: "detached-request",
      });
      assert.ok(status.type === "action-status");
      if (revoke) {
        assert.ok(status.outcome?.state === "failed");
        assert.equal(status.outcome.error.code, "LOCUS_SESSION_ATTACHMENT_FENCED");
        assert.equal(status.outcome.completionRev, 0);
      } else {
        assert.ok(status.outcome?.state === "succeeded");
        assert.equal(status.outcome.completionRev, 1);
      }
    } finally { release.resolve(); implicit.close(); recovery.close(); await app.dispose(); locus.dispose(); }
  });
}

for (const replaceWhile of ["queued", "awaiting-policy"] as const) {
  await check(`reattach while ${replaceWhile} applies the latest authentication even after another detach`, async () => {
    const locus = authority();
    const entered = Promise.withResolvers<void>(), release = Promise.withResolvers<void>();
    const policyFacts: Array<readonly [number, unknown]> = [];
    let writes = 0;
    const hold: LiveHostGovernedActionDefinition = {
      target: "host", authority: "locus",
      async handler() { entered.resolve(); await release.promise; },
    };
    const write: LiveHostGovernedActionDefinition = {
      target: "host", authority: "locus",
      authorize({ session, connection }) {
        assert.equal(connection?.principalId, "alice");
        const role = connection?.attachment;
        policyFacts.push([session.epoch, role]);
        if (replaceWhile === "awaiting-policy" && policyFacts.length === 2) {
          entered.resolve();
          return release.promise.then(() => role === "editor");
        }
        return role === "editor";
      },
      handler({ stage }) { writes++; stage.data.must("state").at(["value"]).set(9); },
    };
    const app = hsonLiveHost.create({ name: "reattachment-policy", actions: { hold, write } });
    app.bind(locus);
    const original = connect(locus, { principalId: "alice", attachment: "editor" });
    const replacement = connect(locus, { principalId: "alice", attachment: "viewer" });
    const recovery = connect(locus);
    try {
      const session = await original.operations.submit({ type: "session-create", id: "create" });
      assert.ok(session.type === "session-created");
      const active = replaceWhile === "queued" ? app.actions.invokeOn(locus, "hold") : undefined;
      if (active !== undefined) await entered.promise;
      const pending = original.operations.submit(message("reattached", "write", 0));
      void pending.catch(() => {});
      if (replaceWhile === "awaiting-policy") await entered.promise;
      assert.equal(locus.actionRequests.debug().pendingRequestCount, 1);
      const attached = await replacement.operations.submit({ type: "session-attach", id: "attach", credential: session.credential });
      assert.ok(attached.type === "session-attached" && attached.epoch === 2);
      await assert.rejects(pending, /fenced/);
      replacement.close();
      const closing = app.dispose();
      release.resolve();
      await Promise.all([active, closing]);

      const expected: Array<readonly [number, string]> = [[1, "editor"]];
      if (replaceWhile === "awaiting-policy") expected.push([1, "editor"]);
      expected.push([2, "viewer"]);
      assert.deepEqual(policyFacts, expected);
      assert.deepEqual([writes, locus.rev], [0, 0]);
      await recovery.operations.submit({ type: "session-create", id: "recovery" });
      const status = await recovery.operations.submit({
        type: "action-status", id: "status", clientId: "alice-client", requestId: "reattached-request",
      });
      assert.ok(status.type === "action-status" && status.outcome?.state === "failed");
      assert.equal(status.outcome.error.code, "LOCUS_ACTION_FORBIDDEN");
    } finally { release.resolve(); original.close(); replacement.close(); recovery.close(); await app.dispose(); locus.dispose(); }
  });
}

process.stdout.write(`1..${checks}\n`);
events.terminal("pass");
