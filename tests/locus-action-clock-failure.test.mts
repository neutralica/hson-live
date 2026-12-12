import assert from "node:assert/strict";
import { test } from "node:test";
import { setImmediate as turn } from "node:timers/promises";
import { make_locus_action_dedupe_store, qualify_locus_action_dedupe_options } from "../src/api/locus/locus.actions.ts";

for (const fault of ["completion clock", "expiry clock", "unrepresentable deadline", "scheduler", "healthy"]) {
  test(`completed Action waiters receive the same actual outcome with ${fault}`, async () => {
    const delays: number[] = [];
    let reads = 0;
    let revision = 0;
    let releases = 0;
    let injectFault = false;
    const options = qualify_locus_action_dedupe_options({
      maxTerminalRecords: 1,
      ...(fault === "unrepresentable deadline" ? { terminalRetentionMs: Number.MAX_VALUE } : {}),
      now() {
        if (injectFault) {
          reads++;
          if (fault === "completion clock" && reads === 1 || fault === "expiry clock" && reads === 2) {
            throw new Error("injected clock failure");
          }
          if (fault === "unrepresentable deadline" && reads === 1) return Number.MAX_VALUE;
        }
        return 120;
      },
      schedule(delay) {
        delays.push(delay);
        if (injectFault && fault === "scheduler") throw new Error("injected schedule failure");
        return () => {};
      },
    });
    const store = make_locus_action_dedupe_store(() => revision, () => revision, options);
    const gate = Promise.withResolvers<void>();
    const request = (requestId: string) => ({
      clientId: "local",
      requestId,
      ownerPrincipalId: undefined,
      payload: undefined,
      actionName: "write",
      retry: false,
      acquireExecutionActivity: () => () => { releases++; },
      async run() {
        if (requestId === "second") await gate.promise;
        revision++;
        return { state: "succeeded" as const, seq: revision, completionRev: revision };
      },
    });
    try {
      assert.ok((await store.execute(request("seed"))).ok);
      const results: Awaited<ReturnType<typeof store.execute>>[] = [];
      void store.execute(request("second")).then(result => results.push(result));
      void store.execute({ ...request("second"), retry: true }).then(result => results.push(result));
      assert.equal(store.debug().pendingWaiterCount, 2);
      injectFault = true;
      gate.resolve();
      await turn();
      assert.deepEqual(results, [
        { ok: true, outcome: { state: "succeeded", seq: 2, completionRev: 2 }, delivery: "executed" },
        { ok: true, outcome: { state: "succeeded", seq: 2, completionRev: 2 }, delivery: "joined" },
      ]);
      assert.equal(revision, 2);
      assert.equal(releases, 2);
      assert.ok(delays.every(Number.isFinite));
      assert.equal(store.debug().pendingRequestCount, 0);
      assert.ok(store.debug().retainedTerminalCount <= 1);
      const status = store.status("local", "second", undefined);
      const retry = await store.execute({ ...request("second"), retry: true });
      if (fault === "healthy") {
        assert.deepEqual(status, { ok: true, state: "succeeded", outcome: { state: "succeeded", seq: 2, completionRev: 2 } });
        assert.ok(retry.ok && retry.delivery === "cached");
      } else {
        assert.deepEqual(status, { ok: true, state: "expired" });
        assert.ok(!retry.ok && retry.code === "LOCUS_ACTION_REQUEST_EXPIRED");
      }
      if (fault !== "healthy") {
        const seed = await store.execute({ ...request("seed"), retry: true });
        assert.ok(seed.ok && seed.delivery === "cached", "an unqualified receipt must not evict a healthy receipt");
      }
      assert.equal(revision, 2);
      assert.equal(releases, 2);
    } finally {
      gate.resolve();
      store.dispose();
    }
  });
}
