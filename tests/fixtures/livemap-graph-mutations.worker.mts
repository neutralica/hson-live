import assert from "node:assert/strict";
import { parentPort } from "node:worker_threads";
import { livemap_graph_mutation_cases } from "./livemap-graph-mutations-cases.mts";

assert.equal(typeof document, "undefined"); assert.equal(typeof window, "undefined");
const passed: string[] = [];
await livemap_graph_mutation_cases(async (name, run) => { await run(); passed.push(name); });
parentPort?.postMessage(passed);
