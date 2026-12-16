import assert from "node:assert/strict";
import { test } from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import { Hson, hsonLiveHost, hsonLiveMap, type HsonDataValue, type LocusActionContext } from "../src/index.ts";
import { attach_locus_semantic_transport_internal } from "../src/api/locus/locus.transport.internal.ts";
import type { LocusActionDedupeOptions } from "../src/types/locus.core.types.ts";
import { deferred } from "./helpers/deferred.mts";

async function receipts(options: LocusActionDedupeOptions, ownerPrincipalId?: string) {
  const locus = hsonLiveMap.locus.create({ state: { json: { count: 0 } } }, { actionDedupe: options });
  const entered = deferred(), release = deferred();
  let runs = 0;
  const application = hsonLiveHost.create({ name: "action-receipts", actions: {
    write: { target: "host", authority: "locus", authorize: () => true, async handler({ stage }: LocusActionContext, args?: HsonDataValue) {
      runs++;
      if (args?.entries()?.find(([key]) => key === "hold")?.[1].scalar() === true) {
        entered.resolve();
        await release.promise;
      }
      stage.data.must("state").at(["count"]).set(runs);
      return Hson.data.fromSource('{"written":"雪","zero":-0}');
    } },
    fail: { target: "host", authority: "locus", authorize: () => true, handler() { runs++; throw Error("expected failure"); } },
  } });
  application.bind(locus);
  const connections: ReturnType<typeof attach_locus_semantic_transport_internal>[] = [];
  async function connect(principalId?: string) {
    const connection = attach_locus_semantic_transport_internal(locus, { notice() {},
      ...(principalId === undefined ? {} : { connection: { principalId } }),
    });
    connections.push(connection);
    assert.equal((await connection.operations.submit({ type: "session-create", id: "open" })).type, "session-created");
    let id = 0;
    return {
      submit(requestId: string, payload?: HsonDataValue, retry?: true, name = "write") {
        return connection.operations.submit({ type: "action", id: String(++id), clientId: "端", requestId, name,
          ...(payload === undefined ? {} : { payload }), ...(retry === undefined ? {} : { retry }) });
      },
      status(requestId: string) {
        return connection.operations.submit({ type: "action-status", id: String(++id), clientId: "端", requestId });
      },
    };
  }
  const client = await connect(ownerPrincipalId);
  return {
    client, connect, locus, entered, release, runs: () => runs,
    async dispose() {
      release.resolve();
      for (const connection of connections) connection.close();
      await application.dispose();
      locus.dispose();
    },
  };
}

type Fixture = Awaited<ReturnType<typeof receipts>>;
type Reply = Awaited<ReturnType<Fixture["client"]["submit"]>>;

function expectSuccess(reply: Reply, delivery: "executed" | "joined" | "cached", completionRev: number) {
  assert.ok(reply.type === "ack");
  assert.equal(reply.delivery, delivery);
  assert.equal(reply.completionRev, completionRev);
  assert.ok(reply.result?.equals(Hson.data.fromSource('{"written":"雪","zero":-0}')));
}

function expectRejected(reply: Reply, code: string) {
  assert.ok(reply.type === "error");
  assert.equal(reply.delivery, "rejected");
  assert.equal(reply.error.code, code);
}

async function expectState(client: Fixture["client"], requestId: string, state: string) {
  const reply = await client.status(requestId);
  assert.ok(reply.type === "action-status");
  assert.equal(reply.state, state);
  return reply.outcome;
}

test("terminal comparison preserves exact Action content and checks the owner before conflict", async () => {
  const fixture = await receipts({}, "alice");
  const { client } = fixture;
  const exact = Hson.data.fromSource('{"10":-0,"2":1}');
  try {
    expectSuccess(await client.submit("order", exact), "executed", 1);
    expectSuccess(await client.submit("order", Hson.data.fromSource('{"10":-0,"2":1}'), true), "cached", 1);
    for (const changed of ['{"2":1,"10":-0}', '{"10":0,"2":1}']) {
      expectRejected(await client.submit("order", Hson.data.fromSource(changed), true), "LOCUS_ACTION_REQUEST_ID_CONFLICT");
    }
    expectRejected(await client.submit("order", exact, true, "fail"), "LOCUS_ACTION_REQUEST_ID_CONFLICT");
    const intruder = await fixture.connect("different-principal");
    expectRejected(await intruder.submit("order", Hson.data.from({ changed: 1 }), true), "LOCUS_SESSION_CREDENTIAL_UNKNOWN");
    const deniedStatus = await intruder.status("order");
    assert.ok(deniedStatus.type === "session-rejected" && deniedStatus.code === "LOCUS_SESSION_CREDENTIAL_UNKNOWN");
    expectSuccess(await client.submit("omitted"), "executed", 2);
    expectRejected(await client.submit("omitted", Hson.data.from({}), true), "LOCUS_ACTION_REQUEST_ID_CONFLICT");

    const failed = await client.submit("failure", undefined, undefined, "fail");
    const cached = await client.submit("failure", undefined, true, "fail");
    assert.ok(failed.type === "error" && cached.type === "error");
    assert.equal(failed.delivery, "executed");
    assert.equal(cached.delivery, "cached");
    assert.equal(cached.error.code, "LOCUS_ACTION_FAILED");
    assert.deepEqual(cached.error, failed.error);
    assert.equal(cached.completionRev, 2);
    assert.equal(fixture.runs(), 3);
  } finally { await fixture.dispose(); }
});

function receiptBytes(fields: readonly string[]) {
  return fields.reduce((total, field) => {
    const size = Buffer.byteLength(field, "utf8");
    return total + Buffer.byteLength(`${size}:`, "ascii") + size;
  }, 0);
}

test("the byte cap is inclusive and counts framed Unicode key, owner, exact request and outcome", async () => {
  const payload = Hson.data.fromSource('{"10":-0,"2":"🌲"}');
  const outcome = JSON.stringify({ state: "succeeded", seq: 1, completionRev: 1,
    resultData: '{\n  "written": "雪",\n  "zero": -0\n}' });
  for (const principal of [undefined, "É🌲"]) {
    const expected = receiptBytes(['"1:端clé"', JSON.stringify(principal ?? null),
      '"write"|present:{\n  "10": -0,\n  "2": "🌲"\n}', outcome]);
    for (const maxTerminalBytes of [expected, expected - 1]) {
      const fixture = await receipts({ maxTerminalBytes }, principal);
      const { client, locus } = fixture;
      try {
        expectSuccess(await client.submit("clé", payload), "executed", 1);
        if (maxTerminalBytes === expected) {
          assert.equal(locus.actionRequests.debug().retainedTerminalBytes, expected);
          expectSuccess(await client.submit("clé", payload, true), "cached", 1);
        } else {
          assert.equal(locus.actionRequests.debug().retainedTerminalBytes, 0);
          await expectState(client, "clé", "expired");
          expectRejected(await client.submit("clé", payload, true), "LOCUS_ACTION_REQUEST_EXPIRED");
        }
        assert.equal(fixture.runs(), 1);
      } finally { await fixture.dispose(); }
    }
  }
});

test("an input-dominated oversized receipt delivers to all callers and leaves the retained receipt available", async () => {
  const fixture = await receipts({ maxTerminalBytes: 512 }, "owner");
  const { client, locus, entered, release } = fixture;
  const large = Hson.data.from({ hold: true, body: "雪".repeat(1024) });
  try {
    expectSuccess(await client.submit("retained"), "executed", 1);
    const charge = locus.actionRequests.debug().retainedTerminalBytes;
    assert.ok(charge > 0 && charge <= 512);
    const original = client.submit("oversized", large);
    await entered.promise;
    const joined = client.submit("oversized", large, true);
    await expectState(client, "oversized", "pending");
    assert.equal(locus.actionRequests.debug().pendingWaiterCount, 2);
    release.resolve();
    expectSuccess(await original, "executed", 2);
    expectSuccess(await joined, "joined", 2);
    assert.equal(locus.actionRequests.debug().retainedTerminalBytes, charge);
    assert.equal(locus.actionRequests.debug().retainedTerminalCount, 1);
    assert.equal(locus.actionRequests.debug().expiredRecordCount, 1);
    expectSuccess(await client.submit("retained", undefined, true), "cached", 1);
    await expectState(client, "oversized", "expired");
    expectRejected(await client.submit("oversized", large, true), "LOCUS_ACTION_REQUEST_EXPIRED");
    assert.equal(fixture.runs(), 2);
  } finally { await fixture.dispose(); }
});

test("count and aggregate byte pressure expire oldest completions, and displaced tombstones allow only new work", async () => {
  for (const limit of [{ maxTerminalRecords: 1 }, { maxTerminalBytes: 200 }]) {
    const fixture = await receipts({ ...limit, maxExpiredTombstones: 1 });
    const { client, locus } = fixture;
    try {
      expectSuccess(await client.submit("one"), "executed", 1);
      const charge = locus.actionRequests.debug().retainedTerminalBytes;
      if (limit.maxTerminalBytes !== undefined) assert.ok(charge < limit.maxTerminalBytes && 2 * charge > limit.maxTerminalBytes);
      expectSuccess(await client.submit("two"), "executed", 2);
      await expectState(client, "one", "expired");
      expectRejected(await client.submit("one", undefined, true), "LOCUS_ACTION_REQUEST_EXPIRED");
      expectSuccess(await client.submit("two", undefined, true), "cached", 2);
      expectSuccess(await client.submit("new"), "executed", 3);
      assert.equal(locus.actionRequests.debug().retainedTerminalBytes, charge);
      assert.equal(locus.actionRequests.debug().expiredTombstoneCount, 1);
      await expectState(client, "two", "expired");
      await expectState(client, "one", "unknown");
      expectRejected(await client.submit("one", undefined, true), "LOCUS_ACTION_REQUEST_UNKNOWN");
      assert.equal(fixture.runs(), 3);
      expectSuccess(await client.submit("one"), "executed", 4);
    } finally { await fixture.dispose(); }
  }
});

for (const cancellation of ["normal", "throwing", "reentrant"] as const) {
  test(`multi-receipt eviction establishes its bounds before ${cancellation} cancellation`, async () => {
    const maxTerminalBytes = 650;
    const cancelled: number[] = [];
    const observed: [number, number, number][] = [];
    const timers: (() => void)[] = [];
    let onCancel = (_timer: number) => {};
    const fixture = await receipts({
      maxTerminalBytes, maxExpiredTombstones: 2, now: () => 0,
      schedule(_delay, callback) {
        const timer = timers.push(callback) - 1;
        return () => { cancelled.push(timer); onCancel(timer); };
      },
    });
    const { client, locus } = fixture;
    try {
      for (const [index, request] of ["one", "two", "six"].entries()) {
        expectSuccess(await client.submit(request), "executed", index + 1);
      }
      const seeded = locus.actionRequests.debug();
      assert.equal(seeded.retainedTerminalCount, 3);
      onCancel = timer => {
        if (cancellation === "reentrant") {
          if (timer === 0) timers[1]!();
          const state = locus.actionRequests.debug();
          observed.push([state.retainedTerminalCount, state.retainedTerminalBytes, state.expiredTombstoneCount]);
        }
        if (cancellation === "throwing" && timer === 0) throw new Error("first cancellation failed");
      };
      const seedCharge = seeded.retainedTerminalBytes / 3;
      const padding = Math.floor(maxTerminalBytes - 1.5 * seedCharge);
      const payload = Hson.data.from({ padding: "x".repeat(padding) });
      expectSuccess(await client.submit("new", payload), "executed", 4);
      const retained = locus.actionRequests.debug();
      assert.ok(retained.retainedTerminalBytes <= maxTerminalBytes);
      assert.ok(retained.retainedTerminalBytes + seedCharge > maxTerminalBytes);
      assert.equal(retained.retainedTerminalCount, 1);
      if (cancellation === "reentrant") {
        assert.deepEqual(observed, Array.from({ length: 3 }, () => [1, retained.retainedTerminalBytes, 2]));
      }
      assert.deepEqual(cancelled, [0, 1, 2]);
      assert.equal(timers.length, 4);
      await expectState(client, "one", "unknown");
      expectRejected(await client.submit("one", undefined, true), "LOCUS_ACTION_REQUEST_UNKNOWN");
      for (const request of ["two", "six"]) {
        await expectState(client, request, "expired");
        expectRejected(await client.submit(request, undefined, true), "LOCUS_ACTION_REQUEST_EXPIRED");
      }
      expectSuccess(await client.submit("new", payload, true), "cached", 4);
      assert.equal(fixture.runs(), 4);
    } finally { await fixture.dispose(); }
  });
}

test("terminal age starts at completion and ends at the deadline even if timer delivery is delayed", async () => {
  let now = 10;
  const timers = new Map<() => void, number>();
  const fixture = await receipts({ terminalRetentionMs: 100, now: () => now, schedule(delay, callback) {
    timers.set(callback, now + delay);
    return () => { timers.delete(callback); };
  } });
  const { client, locus, entered, release } = fixture;
  try {
    const pending = client.submit("pending", Hson.data.from({ hold: true }));
    await entered.promise;
    now = 500;
    await expectState(client, "pending", "pending");
    assert.equal(timers.size, 0);
    release.resolve();
    expectSuccess(await pending, "executed", 1);
    expectSuccess(await client.submit("status"), "executed", 2);
    expectSuccess(await client.submit("timer"), "executed", 3);
    assert.deepEqual([...timers.values()], [600, 600, 600]);
    now = 550;
    const early = timers.keys().next().value;
    assert.ok(early);
    timers.delete(early);
    early();
    assert.deepEqual([...timers.values()], [600, 600, 600]);
    const delayed = [...timers.keys()];
    now = 599;
    expectSuccess(await client.submit("pending", Hson.data.from({ hold: true }), true), "cached", 1);
    assert.equal(locus.actionRequests.debug().oldestRetainedTerminalCompletedAt, 500);
    now = 600;
    expectRejected(await client.submit("pending", Hson.data.from({ hold: true }), true), "LOCUS_ACTION_REQUEST_EXPIRED");
    await expectState(client, "status", "expired");
    assert.equal(timers.size, 1);
    for (const fire of delayed) fire();
    await expectState(client, "timer", "expired");
    const result = locus.actionRequests.debug();
    assert.equal(result.retainedTerminalBytes, 0);
    assert.equal(result.expiredRecordCount, 3);
    assert.equal(timers.size, 0);
    assert.equal(fixture.runs(), 3);
  } finally { await fixture.dispose(); }
});

test("the default elapsed retention still expires receipts after a wall-clock correction", async t => {
  let wall = Date.now();
  t.mock.method(Date, "now", () => wall);
  const fixture = await receipts({ terminalRetentionMs: 75 });
  const { client } = fixture;
  try {
    expectSuccess(await client.submit("clock"), "executed", 1);
    wall -= 60_000;
    await delay(120);
    await expectState(client, "clock", "expired");
    expectRejected(await client.submit("clock", undefined, true), "LOCUS_ACTION_REQUEST_EXPIRED");
    assert.equal(fixture.runs(), 1);
  } finally { await fixture.dispose(); }
});

test("disposing from an expiry cancellation leaves no terminal or bytes behind", async () => {
  let now = 0;
  let onCancel = () => {};
  const fixture = await receipts({ terminalRetentionMs: 100, now: () => now, schedule: () => () => onCancel() });
  const { client, locus } = fixture;
  try {
    expectSuccess(await client.submit("first"), "executed", 1);
    onCancel = () => locus.actionRequests.dispose();
    now = 100;
    expectSuccess(await client.submit("later"), "executed", 2);
    await expectState(client, "later", "unknown");
    const result = locus.actionRequests.debug();
    assert.equal(result.disposed, true);
    assert.equal(result.pendingRequestCount, 0);
    assert.equal(result.retainedTerminalCount, 0);
    assert.equal(result.retainedTerminalBytes, 0);
    assert.equal(result.expiredTombstoneCount, 0);
    assert.equal(fixture.runs(), 2);
  } finally { await fixture.dispose(); }
});
