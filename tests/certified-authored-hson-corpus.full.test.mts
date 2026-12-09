// @hson-live-external-test
import assert from "node:assert/strict";
import { create_test_event_emitter } from "./test-events.mjs";
import {
  corpusCounts,
  materializedCorpusCases,
} from "./certified-corpus/corpus-manifest.mts";
import {
  runAcceptedCorpusCases,
  runRejectedCorpusCases,
} from "./certified-corpus/corpus-runner.mts";
import { runCorpusIntegrityChecks } from "./certified-corpus/corpus-integrity.mts";

const testEvents = create_test_event_emitter("transform.certified-authored-hson-corpus", undefined, import.meta.url);
let checks = 0;
let acceptedAssertions = 0;
let rejectedAssertions = 0;
let integrityAssertions = 0;

async function check(name: string, run: () => void | Promise<void>): Promise<void> {

  testEvents.case_begin(name, name);
  try {
    await run();
    testEvents.case_end(name, "pass");
  } catch (error) {
    const message = error instanceof Error ? error.message : "Check failed.";
    testEvents.diagnostic(name, "assertion", message.slice(0, 1_000));
    testEvents.case_end(name, "fail");
    testEvents.terminal("fail");
    throw error;
  }
  checks += 1;
  process.stdout.write(`ok ${checks} - ${name}\n`);
}

await check("materialized descriptor summary is derived from the source of truth", () => {
  assert.equal(corpusCounts.totalConcreteDescriptors, materializedCorpusCases.length);
});

await check("all accepted corpus cases satisfy their exact authored expectations", () => {
  const result = runAcceptedCorpusCases();
  acceptedAssertions = result.acceptedAssertions;
});

await check("all rejected corpus cases satisfy exact repeated structured evidence", () => {
  const result = runRejectedCorpusCases();
  rejectedAssertions = result.rejectedAssertions;
});

await check("descriptor integrity and review rendering are deterministic", () => {
  integrityAssertions = runCorpusIntegrityChecks();
});

process.stdout.write(`# ${checks} certified authored-Hson corpus checks passed\n`);
process.stdout.write(`# descriptors ${JSON.stringify(corpusCounts)}\n`);
process.stdout.write(`# observed assertions ${JSON.stringify({ acceptedAssertions, rejectedAssertions, integrityAssertions, totalAssertions: acceptedAssertions + rejectedAssertions + integrityAssertions })}\n`);
testEvents.terminal("pass");
