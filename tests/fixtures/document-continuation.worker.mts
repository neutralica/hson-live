import { parentPort } from "node:worker_threads";

await import("../document-continuation.full.test.mts");
await import("../hosted-document-continuation.test.mts");
parentPort?.postMessage({ completed: true });
