// @hson-live-external-test
import assert from "node:assert/strict";
import { create_test_event_emitter } from "./test-events.mjs";
import { element, path } from "./helpers/mirror-unit6.mts";
import { Hson, hsonLiveMap } from "../src/index.ts";

const testEvents = create_test_event_emitter("livemap.observer-publication", undefined, import.meta.url);
const observerReports: unknown[] = [];
const reportingGlobal = globalThis as typeof globalThis & { reportError?: (error: unknown) => void };
const originalReportError = reportingGlobal.reportError;
reportingGlobal.reportError = error => { observerReports.push(error); };
process.once("exit", () => {
  if (originalReportError === undefined) Reflect.deleteProperty(reportingGlobal, "reportError");
  else reportingGlobal.reportError = originalReportError;
});
let checks = 0;
function check(name: string, run: () => void): void {

  testEvents.case_begin(name, name);
  try {
    run();
    testEvents.case_end(name, "pass");
  } catch (error) {
    const message = error instanceof Error ? error.message : "Check failed.";
    testEvents.diagnostic(name, "assertion", message.slice(0, 1_000));
    testEvents.case_end(name, "fail");
    testEvents.terminal("fail");
    throw error;
  }
  checks += 1;
  process.stdout.write(`ok ${checks} - ${name}\n`);
}

check("a watch added during dispatch reads once immediately and observes later commits", () => {
  const map = element(`<main/>`);
  const seen: string[] = [];
  let added = false;
  map.at([]).watch(() => {
    seen.push("first");
    if (map.rev > 0 && !added) {
      added = true;
      map.at([]).watch(() => seen.push("late"));
    }
  });
  assert.deepEqual(seen, ["first"]);
  map.document.attrs.set(path(), "one", true);
  assert.deepEqual(seen, ["first", "first", "late"]);
  map.document.attrs.set(path(), "two", true);
  assert.deepEqual(seen, ["first", "first", "late", "first", "late"]);
});

check("an observer added during observer dispatch starts with the next commit", () => {
  const map = element(`<main/>`);
  const seen: string[] = [];
  let added = false;
  map.commits.observe(() => {
    seen.push("first");
    if (!added) {
      added = true;
      map.commits.observe(() => seen.push("late"));
    }
  });
  map.document.attrs.set(path(), "one", true);
  assert.deepEqual(seen, ["first"]);
  map.document.attrs.set(path(), "two", true);
  assert.deepEqual(seen, ["first", "first", "late"]);
});

check("multiple throwing watches all execute without escaping acceptance", () => {
  const map = element(`<main/>`);
  const order: string[] = [];
  map.at([]).watch(() => { if (map.rev) { order.push("watch-1"); throw new Error("first watch"); } });
  map.at([]).watch(() => { if (map.rev) { order.push("watch-2"); throw new Error("second watch"); } });
  map.commits.observe(() => order.push("observer"));
  assert.equal(map.document.attrs.set(path(), "title", "next").changed, true);
  assert.deepEqual(order, ["watch-1", "watch-2", "observer"]);
});

check("multiple ordinary observer failures are isolated from the caller", () => {
  const map = element(`<main/>`);
  const order: string[] = [];
  map.commits.observe(() => { order.push("observer-1"); throw new Error("first observer"); });
  map.commits.observe(() => { order.push("observer-2"); throw new Error("second observer"); });
  assert.equal(map.document.attrs.set(path(), "title", "next").changed, true);
  assert.deepEqual(order, ["observer-1", "observer-2"]);
  assert.equal(map.rev, 1);
});

check("watch and observer failures remain isolated after acceptance", () => {
  const map = element(`<main/>`);
  map.at([]).watch(() => { if (map.rev) throw new Error("watch failure"); });
  map.commits.observe(() => { throw new Error("observer failure"); });
  assert.equal(map.document.attrs.set(path(), "title", "next").changed, true);
  assert.equal(map.rev, 1);
});

check("data maps deliver watches before ordinary commit observers", () => {
  const map = hsonLiveMap.create({ state: { json: { value: 0 }, schema: Hson.schema`<hson:schema:data <object <'value' <number>>>>` } });
  const state = map.data.must("state");
  const order: string[] = [];
  state.at(["value"]).watch((value) => order.push(`watch:${String(value)}:${map.rev}`));
  map.commits.observe(() => order.push(`observer:${map.rev}`));
  state.at(["value"]).set(1);
  assert.deepEqual(order, ["watch:0:0", "watch:1:1", "observer:1"]);
});

assert.equal(checks, 6);
assert.equal(observerReports.length, 6);
process.stdout.write(`1..${checks}\n`);
testEvents.terminal("pass");
