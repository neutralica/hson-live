import assert from "node:assert/strict";
import { document_portable_graft_cases } from "./fixtures/document-portable-graft-cases.mts";
import { repository_typescript_worker } from "./helpers/repository-typescript-worker.mts";
import { test } from "node:test";

await test("Portable graft agrees in Node and an actual Worker", async () => {
  let passed = 0;
  document_portable_graft_cases((name, run) => { run(); passed++; console.log(`PASS ${name}`); });
  const result = await new Promise<{ passed: number; hasDocument: boolean }>((resolve, reject) => {
    const worker = repository_typescript_worker(new URL("./fixtures/document-portable-graft.worker.mts", import.meta.url));
    worker.once("message", resolve); worker.once("error", reject);
    worker.once("exit", code => { if (code !== 0) reject(Error(`Worker exited ${code}`)); });
  });
  assert.equal(result.passed, passed); assert.equal(result.hasDocument, false);
  console.log(`Portable graft: ${passed} Node and ${result.passed} actual Worker cases passed.`);
});
