import assert from "node:assert/strict";
import { test } from "node:test";
import { setImmediate as turn } from "node:timers/promises";
import { make_locus_action_dedupe_store, qualify_locus_action_dedupe_options } from "../../../src/api/locus/locus.actions.ts";

for (const fault of ["completion clock", "expiry clock", "scheduler"]) {
  test(`completed Action waiters receive the same actual outcome during ${fault} failure`, async () => {
    let reads = 0;
    let revision = 0;
    let releases = 0;
    let injectFault = false;
    const options = qualify_locus_action_dedupe_options({
      maxTerminalRecords: 1,
      now() {
        if (injectFault) {
          reads++;
          if (fault === "completion clock" && reads === 1 || fault === "expiry clock" && reads === 2) {
            throw new Error("injected clock failure");
          }
        }
        return 120;
      },
      schedule() {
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
      assert.equal(store.debug().pendingRequestCount, 0);
      assert.ok(store.debug().retainedTerminalCount <= 1);
    } finally {
      gate.resolve();
      store.dispose();
    }
  });
}
