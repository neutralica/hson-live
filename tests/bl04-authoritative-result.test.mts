import assert from "node:assert/strict";
import { test } from "node:test";
import { Hson, hsonLiveMap } from "../src/index.js";
import { create_locus_hosted_aggregate_internal } from "../src/api/locus/locus.aggregate.js";
import { make_local_actions } from "../src/internal/local-actions.js";

test("authoritative executable publication owns only the precise accepted snapshot", async () => {
  const map = hsonLiveMap.create({ output: { json: { stable: true } }, unrelated: { json: { value: 0 } } });
  const destination = { library: "output", member: "answer", create: true,
    result: { kind: "obj", fields: [[["title"], "str"]] } } as const;
  let onPrepare: (() => void) | undefined;
  let onWitness: (() => (() => void) | void) | undefined;
  let fault: unknown;
  const host = create_locus_hosted_aggregate_internal({map,
    closedGraphNeeded() { onPrepare?.(); return false; },
    beforeInstall() { return onWitness?.(); },
    onFault(cause) { fault = cause; },
  });
  const output = map.data.must("output");
  const attempt = () => host.beginResultInternal(destination);
  try {
    assert.throws(() => host.beginResultInternal({...destination, create: false}), /unavailable/i);
    assert.throws(() => host.beginResultInternal({...destination, library: "missing"}), /invalid/i);
    const first = attempt();
    assert.throws(attempt, /conflicting/i);
    await assert.rejects(host.stage(writer => writer.data.must("output").at([]).replace({})), /overlap/i);
    await assert.rejects(host.stage(writer => writer.data.must("output").at(["answer", "title"]).set("edit")), /overlap/i);
    await assert.rejects(first.publish(1, undefined), /invalid executable result/i);
    await assert.rejects(first.publish(2, {title: "skip"}), /out of order/i);

    const executor = make_local_actions(() => ({}));
    executor.registry.define("evaluate", async () => ({title: "", exact: [-0, false, null, [], {}]}));
    const returned = await executor.registry.trigger("evaluate");
    assert.ok(returned.ok && returned.result !== undefined);
    const installed = await first.publish(1, returned.result);
    assert.equal(installed.rev, 1);
    assert.deepEqual(output.snap(["answer"]), {title: "", exact: [-0, false, null, [], {}]});
    assert.equal((await first.publish(2, returned.result)).rev, 2);
    await assert.rejects(first.publish(2, {title: "duplicate"}), /out of order/i);
    await assert.rejects(first.publish(3, {}), /invalid executable result field/i);

    let nested: Promise<unknown> | undefined;
    const outer = new Proxy({title: "corrected"}, {ownKeys(target) {
      nested = first.publish(3, {title: "nested"});
      return Reflect.ownKeys(target);
    }});
    const proposal = first.publish(3, outer);
    await assert.rejects(nested!, /busy/i);
    assert.equal((await proposal).rev, 3);

    await host.stage(writer => writer.data.must("unrelated").at(["value"]).set(1));
    assert.equal(first.signal.aborted, true);
    await assert.rejects(first.publish(4, {title: "obsolete"}), /obsolete/i);
    assert.equal(output.snap(["answer", "title"]), "corrected");

    let preparationChecked = false;
    onPrepare = () => { preparationChecked = true; assert.throws(attempt, /unavailable/i); };
    await host.stage(writer => writer.data.must("output").at(["stable"]).set(false));
    onPrepare = undefined;
    assert.equal(preparationChecked, true);

    const withdrawn = attempt();
    onWitness = () => {
      withdrawn.close();
      return () => { throw new Error("release control"); };
    };
    await assert.rejects(withdrawn.publish(1, {title: "withdrawn"}), /release control/i);
    assert.equal(output.snap(["answer", "title"]), "corrected");
    assert.equal(fault, undefined);
    onWitness = undefined;

    const scalar = host.beginResultInternal({...destination, result: {kind: "data", fields: []}});
    for (const [index, value] of [null, false, 0, "", -0].entries()) {
      await scalar.publish(index + 1, value);
      assert.ok(Object.is(output.snap(["answer"]), value));
    }
    scalar.close();

    await assert.rejects(host.executeAction(writer => {
      writer.data.must("output").at(["answer"]).set(10);
      throw new Error("explicit staged mutation failed");
    }), /explicit staged mutation failed/i);
    assert.ok(Object.is(output.snap(["answer"]), -0));
  } finally { host.dispose(); }
});

test("a valid returned value still has to satisfy the destination Schema", async () => {
  const schema = Hson.schema`<hson:schema:data <object <'answer' <number>>>>`;
  const map = hsonLiveMap.create({ output: {json: {answer: 7}, schema} });
  const host = create_locus_hosted_aggregate_internal({map});
  const producer = host.beginResultInternal({
    library: "output", member: "answer", create: false, result: {kind: "data", fields: []},
  });
  try {
    await assert.rejects(producer.publish(1, "valid Data with the wrong destination shape"));
    assert.equal(map.rev, 0);
    assert.equal(map.data.must("output").snap(["answer"]), 7);
    await producer.publish(1, 0);
    assert.equal(map.rev, 1);
    assert.equal(map.data.must("output").snap(["answer"]), 0);
  } finally { host.dispose(); }
});
