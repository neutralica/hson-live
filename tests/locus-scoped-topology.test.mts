import assert from "node:assert/strict";
import { topology_cases } from "./fixtures/locus-scoped-topology-cases.mts";
import { repository_typescript_worker } from "./helpers/repository-typescript-worker.mts";
import { create_test_event_emitter } from "./test-events.mjs";

const events = create_test_event_emitter("locus.scoped-topology", undefined, import.meta.url);
let count = 0;
await topology_cases(async (name, run) => {
  events.case_begin(name, name);
  try { await run(); count++; events.case_end(name, "pass"); console.log(`ok - ${name}`); }
  catch (error) { events.diagnostic(name, "assertion", String(error)); events.case_end(name, "fail"); events.terminal("fail"); throw error; }
});
const entry = new URL("./fixtures/locus-scoped-topology.worker.mts", import.meta.url);
const worker = repository_typescript_worker(entry);
try {
  const result = await new Promise((resolve, reject) => { worker.once("message", resolve); worker.once("error", reject); worker.once("exit", code => reject(Error(`Worker exited ${code}`))); });
  assert.equal(result, count);
} finally { await worker.terminate(); }
events.terminal("pass"); console.log(`Scoped topology passed (${count} Node and ${count} Worker groups).`);
