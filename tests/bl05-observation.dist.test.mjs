import assert from "node:assert/strict";
import { test } from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import { browserObservations } from "../dist/api/continuation/closed/browser-observations.js";
import { make_local_actions } from "../dist/internal/local-actions.js";
import { ordered_projected_array, ordered_projected_object } from "../dist/core/ordered-projected-value.js";

await test("managed information is exact, latest current and independent of callback lifetime", async () => {
  const {registry, resolve} = make_local_actions(source => source.context);
  const calls = [], peer = [], errors = [], metrics = {};
  let observe, ready = false, held, cleaned = false, abortDuringCleanup;
  const spec = (name, initial) => ({name, initial, previous: true, source: {query: 0}});
  registry.define("OBSERVE", (ctx, args) => {
    const value = ctx.value()?.materialize();
    calls.push([value, ctx.previous()?.materialize(), args.materialize()]);
    assert.equal(ctx.publish, undefined);
    assert.equal(ctx.animate, undefined);
    if (value === "hold") {
      held = ctx;
      ctx.onCleanup(() => {
        abortDuringCleanup = ctx.signal.aborted;
        assert.throws(() => ctx.value(), /Obsolete/);
        cleaned = true;
      });
      return new Promise(() => {});
    }
    if (value === "reenter") {
      observe.information(() => "obsolete");
      observe.information(() => "latest");
      throw new Error("callback failed");
    }
  });
  registry.define("PEER", ctx => { peer.push(ctx.value()?.materialize()); });
  observe = browserObservations([spec("OBSERVE", true), spec("PEER", false)],
    {resolve, informationReady: () => ready, report: error => errors.push(error.message), metrics});
  const turn = async () => { await delay(10); };
  const sample = value => observe.information(() => value);
  try {
    sample("before-ready");
    sample("hold");
    await turn();
    assert.deepEqual(calls, []);
    ready = true;
    observe.schedule();
    await turn();
    assert.equal(calls[0][0], "hold");
    assert.equal(calls[0][2].initial, true);
    assert.deepEqual(peer, []);
    sample("transient");
    sample("hold");
    assert.throws(() => held.value(), /Obsolete/);
    await turn();
    assert.equal(calls.length, 1);
    assert.equal(cleaned && abortDuringCleanup, true);
    ready = false;
    observe.reset("connection");
    sample("withheld");
    sample("reenter");
    await turn();
    assert.equal(calls.length, 1);
    ready = true;
    observe.schedule();
    await turn();
    await turn();
    assert.deepEqual(calls.map(([value, previous]) => [value, previous]),
      [["hold", undefined], ["reenter", "hold"], ["latest", "reenter"]]);
    assert.deepEqual(peer, ["latest"]);
    // The reentrant input synchronously revoked the throwing invocation. Its
    // failure diagnostics were revoked, too. The separate synchronous fault
    // below exercises the active failure path.
    assert.deepEqual(errors, []);
    for (const value of [0, -0, undefined, null]) { sample(value); await turn(); }
    assert.deepEqual(calls.slice(-4).map(([value]) => value), [0, -0, undefined, null]);
    sample(null);
    await turn();
    assert.equal(calls.length, 7);
    sample(ordered_projected_object([["a", 1], ["b", 2]]));
    await turn();
    sample(ordered_projected_object([["b", 2], ["a", 1]]));
    await turn();
    assert.deepEqual(Object.keys(calls.at(-1)[0]), ["b", "a"]);
    let deep = 1;
    for (let i = 0; i < 255; i++) deep = ordered_projected_array([deep]);
    sample(deep);
    await turn();
    assert.equal(metrics.observationStarts, calls.length + peer.length);

    observe.reset("connection");
    sample(deep);
    observe.schedule();
    await turn();
    const starts = metrics.observationStarts;
    observe.reset("grant");
    sample("new grant");
    await turn();
    assert.equal(metrics.observationStarts, starts + 1);
    assert.deepEqual(calls.at(-1), ["new grant", undefined, {initial: true, changed: true, replaced: false}]);
    assert.equal(metrics.observationActive, 0);
  } finally { observe.reset("disposed"); }
});
