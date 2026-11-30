import assert from "node:assert/strict";
import { parentPort } from "node:worker_threads";
import { data_source_consumer_cases } from "./data-source-consumers-cases.mts";

assert.equal(typeof document, "undefined"); assert.equal(typeof window, "undefined");
const passed: string[] = [];
await data_source_consumer_cases(async (name, run) => { await run(); passed.push(name); });
parentPort?.postMessage(passed);
