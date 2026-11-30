import assert from "node:assert/strict";
import { parentPort } from "node:worker_threads";
import { livemap_setter_exact_order_cases } from "./livemap-setter-exact-order-cases.mts";

assert.equal(typeof document, "undefined"); assert.equal(typeof window, "undefined");
const passed: string[] = [];
await livemap_setter_exact_order_cases(async (name, run) => { await run(); passed.push(name); });
parentPort?.postMessage(passed);
