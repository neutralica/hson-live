import assert from "node:assert/strict";
import { test } from "node:test";
import { repository_typescript_worker } from "./helpers/repository-typescript-worker.mts";

await test("Direct and explicit hosted Document attachment in an actual Worker", async () => {
  const worker = repository_typescript_worker(new URL("./fixtures/document-continuation.worker.mts", import.meta.url));
  try {
    const result = await new Promise((resolve, reject) => {
      worker.once("message", resolve);
      worker.once("error", reject);
      worker.once("exit", code => reject(new Error(`Document attachment Worker exited before completion (${code}).`)));
    });
    assert.deepEqual(result, { completed: true });
  } finally { await worker.terminate(); }
});
