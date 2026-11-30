import assert from "node:assert/strict";
import { Hson, hsonLiveMap } from "../src/index.ts";
import { create_echo_aggregate_replica_capability_internal } from "../src/api/echo/echo.aggregate-replica.lifecycle.ts";
import { test } from "node:test";

await test("Echo admits the active registry capability and rejects invalid capabilities", async () => {
  const StateSchema = Hson.schema`<hson:schema:data <object <'value' <number>>>>`;
  const registry = () => hsonLiveMap.fromLibraries({ state: { json: { value: 0 }, schema: StateSchema } });

  {
    const map = registry();
    const replica = create_echo_aggregate_replica_capability_internal(map);
    assert.throws(() => map.data.must("state").at(["value"]).set(1), /managed|reserved|controlled/i);
    replica.markFailed(new Error("recoverable"));
    assert.equal(replica.ready, false);
    replica.markReady();
    assert.equal(replica.ready, true);
    replica.dispose();
    replica.dispose();
    assert.equal(replica.ready, false);
    assert.doesNotThrow(() => map.data.must("state").at(["value"]).set(2));
  }

  process.stdout.write("Echo registry capability acceptance passed.\n");
});
