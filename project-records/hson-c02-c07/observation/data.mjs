import assert from "node:assert/strict";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

const root = process.argv[2] ?? process.cwd();
const dist = (path) => import(pathToFileURL(join(root, "dist", path)).href);
const { hsonLiveMap } = await dist("index.js");
const { internal_livemap_aggregate_authority } = await dist("api/livemap/livemap.internal.js");

const definitions = () => ({
  model: { json: { n: 0, spare: 0, box: { n: 1 }, list: ["A", "B"] } },
  peer: { json: { n: 0 } },
});

function sample(owner) {
  const state = owner.data.must("model");
  const picked = state.at(["n"]);
  const box = state.at(["box", "n"]);
  const missing = state.at(["absent"]);
  const first = state.at(["list", 0]);
  const observations = [];
  const stops = [];
  for (const [key, handle] of Object.entries({ picked, box, missing, first })) {
    stops.push(handle.watch((...args) => observations.push({
      watcher: key, args, read: handle.snap(), rev: owner.rev,
    })));
    if (typeof handle.feed === "function") stops.push(handle.feed((...args) => {
      const [event] = args;
      observations.push({
        feed: key, argCount: args.length, keys: Object.keys(event), value: event.value,
        read: handle.snap(), rev: owner.rev, feedRev: event.commit.rev,
        path: event.path, first: event.op, operations: event.ops,
        commitOperations: event.commit.operations,
      });
    }));
  }
  function result(step, more = {}) {
    return { step, rev: owner.rev, current: picked.snap(), notifications: observations.splice(0), ...more };
  }
  function dispose() { for (const stop of stops) { stop(); stop(); } }
  return { state, picked, missing, first, result, dispose };
}

function local() {
  const map = hsonLiveMap.create(definitions());
  const initial = structuredClone(map.capture());
  const { state, picked, missing, first, result, dispose } = sample(map);
  const records = [result("subscribe", {
    feed: typeof picked.feed, first: first.snap(), absent: missing.snap(),
  })];
  const transact = (a, b) => map.batch(writer => {
    const path = writer.data.must("model").at(["n"]);
    path.set(a);
    path.set(b);
    writer.data.must("peer").at(["n"]).set(a);
  });
  picked.set(0); records.push(result("equal"));
  state.at(["spare"]).set(1); records.push(result("unrelated"));
  const committed = transact(1, 2);
  records.push(result("two writes", { operationCount: committed.operations.length }));
  const netZero = transact(3, 2);
  records.push(result("net-zero", { operationCount: netZero.operations.length }));
  assert.throws(() => map.batch(writer => {
    writer.data.must("model").at(["n"]).set(99);
    writer.data.must("model").at(["spare"]).set(NaN);
  }));
  records.push(result("rejected batch"));
  state.at(["box"]).set({ n: 1, sibling: true });
  records.push(result("merge ancestor, equal selected value"));
  state.at(["box"]).replace({ n: 1, sibling: false });
  records.push(result("replace ancestor, equal selected value"));
  state.at(["box"]).replace({ n: 7 });
  records.push(result("replace ancestor, changed selected value"));
  state.at(["list"]).asArray().array.move(0, 1);
  records.push(result("move", { first: first.snap(), coordinate: first.path() }));
  state.at([]).asObject().object.setKey("absent", 4); records.push(result("make present"));
  missing.delete(); records.push(result("make absent"));
  map.restore(initial); records.push(result("restore changed and missing"));
  map.restore(initial); records.push(result("restore equal and missing"));
  dispose();
  picked.set(8); records.push(result("after double dispose"));
  return records;
}

async function governed() {
  const locus = hsonLiveMap.locus.create(definitions());
  let restored;
  try {
    const { picked, missing, result, dispose } = sample(locus);
    const records = [result("subscribe", { feed: typeof picked.feed })];
    const transact = (a, b) => locus.stage(writer => {
      const path = writer.data.must("model").at(["n"]);
      path.set(a);
      path.set(b);
      writer.data.must("peer").at(["n"]).set(a);
    });
    await picked.set(0); records.push(result("equal"));
    await locus.data.must("model").at(["spare"]).set(1); records.push(result("unrelated"));
    const pending = transact(1, 2);
    records.push(result("right after calling stage"));
    await pending;
    records.push(result("two writes"));
    await transact(3, 2); records.push(result("net-zero"));
    await assert.rejects(locus.stage(writer => {
      writer.data.must("model").at(["n"]).set(99);
      writer.data.must("model").at(["spare"]).set(NaN);
    }));
    records.push(result("rejected batch"));
    const state = locus.data.must("model");
    await state.at(["box"]).set({ n: 1, sibling: true });
    records.push(result("merge ancestor, equal selected value"));
    await state.at(["box"]).replace({ n: 1, sibling: false });
    records.push(result("replace ancestor, equal selected value"));
    await state.at(["box"]).replace({ n: 7 });
    records.push(result("replace ancestor, changed selected value"));
    await state.at(["list"]).asArray().array.move(0, 1);
    records.push(result("move", { first: state.at(["list", 0]).snap() }));
    await state.at([]).asObject().object.setKey("absent", 4); records.push(result("make present"));
    await missing.delete(); records.push(result("make absent"));
    const cut = locus.cut({ data: ["model", "peer"] });
    restored = hsonLiveMap.locus.create(definitions(), { restore: cut });
    const newPicked = restored.data.must("model").at(["n"]);
    const restoredSeen = [];
    const oldSeen = [];
    const stopOld = picked.watch(value => oldSeen.push(value));
    const stopNew = newPicked.watch(value => restoredSeen.push(value));
    await newPicked.set(42);
    records.push(result("fresh governed restore", {
      restoredSeen, oldSeen, oldSnapshot: picked.snap(), restoredSnapshot: newPicked.snap(),
    }));
    stopOld();
    stopNew();
    dispose();
    await picked.set(8); records.push(result("after double dispose"));
    return records;
  } finally { restored?.dispose(); locus.dispose(); }
}

async function reentry(owner, asyncOwner, reports) {
  const n = owner.data.must("model").at(["n"]);
  const read = owner.data.must("model").at(["box"]);
  const traces = [];
  const pending = [];
  const stops = [];
  let stopDuring;
  stops.push(n.watch(value => {
    if (value !== 1) return;
    traces.push(["first watch", value, n.snap(), n.rev]);
    const nested = n.set(2);
    if (asyncOwner) pending.push(nested);
    traces.push(["after reentrant call", n.snap(), n.rev]);
    stopDuring();
    stops.push(n.watch(next => traces.push(["subscribed during delivery", next, n.snap(), n.rev])));
    throw Error("watch deliberately threw");
  }));
  stopDuring = n.watch(value => traces.push(["disposed during delivery", value, n.snap(), n.rev]));
  stops.push(n.watch(value => traces.push(["last watch", value, n.snap(), n.rev])));
  if (typeof n.feed === "function") {
    stops.push(n.feed(() => { throw Error("feed deliberately threw"); }));
    stops.push(n.feed(e => traces.push(["feed", e.commit.rev, e.value, n.snap(), n.rev])));
  }
  stops.push(owner.commits.observe(e => traces.push(["commit", e.rev ?? e.commit?.rev, n.snap(), n.rev])));
  stops.push(read.watch(value => { value.n = 999; }));
  stops.push(read.watch(value => traces.push(["detached sibling watch", value.n, read.snap().n])));
  if (typeof read.feed === "function") {
    stops.push(read.feed(e => { e.value.n = 777; }));
    stops.push(read.feed(e => traces.push(["detached sibling feed", e.value.n, read.snap().n])));
  }
  traces.push(["before"]);
  const call = n.set(1);
  traces.push(["after initiating call"]);
  await call;
  await Promise.all(pending);
  traces.push(["after settling"]);
  await read.at(["n"]).set(5);
  for (const stop of [...stops, stopDuring]) stop();
  return { traces, reports: reports.splice(0) };
}

function retirement() {
  const map = hsonLiveMap.create(definitions());
  const engine = internal_livemap_aggregate_authority(map);
  const original = map.data.must("model").at(["n"]);
  const old = [];
  const stopWatch = original.watch(v => old.push(v));
  const stopFeed = original.feed(e => old.push(e.value));
  const binding = engine.libraryBindings().find(b => b.name === "model");
  engine.accept(engine.prepareRetirement({ libraries: [binding], queries: [] }));
  assert.throws(() => original.snap(), /another map authority/);
  assert.throws(() => original.watch(() => {}));
  assert.throws(() => original.feed(() => {}));
  map.admit({ model: definitions().model });
  const fresh = map.data.must("model").at(["n"]);
  const seen = [];
  const stopNew = fresh.watch(v => seen.push(v));
  fresh.set(4);
  for (const stop of [stopWatch, stopFeed, stopNew]) { stop(); stop(); }
  return { old, fresh: seen, sameHandle: original === fresh };
}
function verify(localRows, governedRows, localReentry, governedReentry, retired) {
  const local = Object.fromEntries(localRows.map(row => [row.step, row]));
  const governed = Object.fromEntries(governedRows.map(row => [row.step, row]));
  for (const rows of [local, governed]) {
    for (const step of ["subscribe", "equal", "unrelated", "rejected batch",
      "merge ancestor, equal selected value", "after double dispose"]) {
      assert.deepEqual(rows[step].notifications, [], step);
    }
    for (const [step, value] of [["two writes", 2], ["net-zero", 2],
      ["replace ancestor, equal selected value", 1], ["replace ancestor, changed selected value", 7],
      ["move", "B"], ["make present", 4], ["make absent", undefined]]) {
      assert.deepEqual(rows[step].notifications.filter(row => "watcher" in row).map(row => row.args), [[value]], step);
    }
  }
  assert.equal(local.subscribe.feed, "function");
  assert.equal(governed.subscribe.feed, "undefined");
  assert.deepEqual(governed["right after calling stage"].notifications, []);
  const [batch] = local["two writes"].notifications.filter(row => "feed" in row);
  assert.equal(batch.argCount, 1);
  assert.deepEqual(batch.keys.sort(), ["commit", "op", "ops", "path", "value"]);
  assert.deepEqual(batch.path, ["n"]);
  assert.deepEqual(batch.operations.map(op => [op.prev, op.next]), [[0, 1], [1, 2]]);
  assert.deepEqual(batch.first, batch.operations[0]);
  assert.equal(batch.commitOperations.length, 3);
  const [zero] = local["net-zero"].notifications.filter(row => "feed" in row);
  assert.deepEqual(zero.operations.map(op => [op.prev, op.next]), [[2, 3], [3, 2]]);
  for (const step of ["restore changed and missing", "restore equal and missing"]) {
    assert.deepEqual(local[step].notifications.map(row => [row.watcher, row.args[0]]),
      [["picked", 0], ["box", 1], ["missing", undefined], ["first", "A"]]);
  }
  assert.deepEqual(governed["fresh governed restore"].oldSeen, []);
  assert.deepEqual(governed["fresh governed restore"].restoredSeen, [42]);
  assert.deepEqual(localReentry.traces.filter(([kind]) => kind === "feed"),
    [["feed", 1, 2, 2, 2], ["feed", 2, 2, 2, 2]]);
  assert.deepEqual(localReentry.traces.find(([kind]) => kind === "after reentrant call"),
    ["after reentrant call", 2, 2]);
  assert.deepEqual(governedReentry.traces.find(([kind]) => kind === "after reentrant call"),
    ["after reentrant call", 1, 1]);
  assert.deepEqual(localReentry.reports, ["watch deliberately threw", "feed deliberately threw", "feed deliberately threw"]);
  assert.deepEqual(governedReentry.reports, ["watch deliberately threw"]);
  assert.deepEqual(localReentry.traces.find(([kind]) => kind === "detached sibling feed"),
    ["detached sibling feed", 5, 5]);
  for (const { traces } of [localReentry, governedReentry]) {
    assert.equal(traces.filter(([kind]) => kind === "disposed during delivery").length, 1);
    assert.deepEqual(traces.find(([kind]) => kind === "detached sibling watch"),
      ["detached sibling watch", 5, 5]);
  }
  assert.deepEqual(retired, { old: [], fresh: [4], sameHandle: false });
}

const reports = [];
const originalReporter = Object.getOwnPropertyDescriptor(globalThis, "reportError");
Object.defineProperty(globalThis, "reportError", { configurable: true, value: (error) => reports.push(error.cause?.message ?? error.message) });
let locus;
try {
  const localRows = local();
  const governedRows = await governed();
  const localReentry = await reentry(hsonLiveMap.create(definitions()), false, reports);
  locus = hsonLiveMap.locus.create(definitions());
  const governedReentry = await reentry(locus, true, reports);
  const retired = retirement();
  verify(localRows, governedRows, localReentry, governedReentry, retired);
  console.log(JSON.stringify({
    local: localRows, governed: governedRows, localReentry, governedReentry, retired,
  }, (_key, value) => value === undefined ? "<undefined>" : value, 2));
} finally {
  locus?.dispose();
  if (originalReporter) Object.defineProperty(globalThis, "reportError", originalReporter);
  else Reflect.deleteProperty(globalThis, "reportError");
}
