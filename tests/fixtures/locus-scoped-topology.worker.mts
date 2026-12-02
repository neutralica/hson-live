import { parentPort } from "node:worker_threads";
import { topology_cases } from "./locus-scoped-topology-cases.mts";

let count = 0;
await topology_cases(async (_name, run) => { await run(); count++; });
parentPort!.postMessage(count);
