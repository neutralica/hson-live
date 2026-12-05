import assert from "node:assert/strict";
import { test } from "node:test";
import { qualified_document_cases } from "./fixtures/livemap-qualified-document-cases.mts";
import { repository_typescript_worker } from "./helpers/repository-typescript-worker.mts";

const names: string[] = [];
qualified_document_cases((name, run) => { names.push(name); void test(name, run); });
await test("qualified Document installation and atomic companions in a Worker", async () => {
  const worker = repository_typescript_worker(new URL("./fixtures/livemap-qualified-document.worker.mts", import.meta.url));
  try {
    const passed = await new Promise((resolve, reject) => {
      worker.once("message", resolve);
      worker.once("error", reject);
      worker.once("exit", code => reject(new Error(`Document Worker exited before reporting its results (${code}).`)));
    });
    assert.deepEqual(passed, names);
  } finally { await worker.terminate(); }
});
