import { parentPort } from "node:worker_threads";
import { qualified_document_cases } from "./livemap-qualified-document-cases.mts";

const passed: string[] = [];
qualified_document_cases((name, run) => { run(); passed.push(name); });
parentPort?.postMessage(passed);
