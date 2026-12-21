import assert from "node:assert/strict";
import test from "node:test";
import { loadLedger, validateLedger } from "./validate.mjs";

function obligation(data, id) {
  return data.obligations.find(item => item.id === id);
}

function evidence(data, id) {
  return data.evidence.find(item => item.id === id);
}

test("all inherited attempts and every nonpassing result are accounted for", () => {
  const ledger = loadLedger();
  const { historical, inherited, resolved } = validateLedger(ledger);
  assert.equal(historical.length, 435);
  assert(historical.filter(row => row.result !== "passed").every(row => inherited.has(row.id)));
  const optional = resolved.find(item => item.id === "runtime.optional-forwarding");
  assert.equal(optional.disposition, "closed");
  assert.equal(optional.affirmative.result, "passed");
  assert.equal(evidence(ledger.data, "C.optional-forwarding").result, "failed");
  const echo = obligation(ledger.data, "timing.echo-reconciliation");
  ledger.data.obligations = ledger.data.obligations.filter(item => item.id !== echo.id);
  ledger.data.evidence = ledger.data.evidence.filter(item => !echo.executions.includes(item.id));
  assert.throws(() => validateLedger(ledger), /Unaccounted QUAL01-I result.*echo-scoped-reconciliation/);
});

test("standalone established obligations cannot silently disappear with their evidence", () => {
  for (const id of ["graphical.workbench", "programme.ed10-f"]) {
    const ledger = loadLedger();
    const item = obligation(ledger.data, id);
    assert.equal(item.qual01iRows.length, 0);
    ledger.data.obligations = ledger.data.obligations.filter(row => row.id !== id);
    ledger.data.evidence = ledger.data.evidence.filter(row => !item.executions.includes(row.id));
    assert.throws(() => validateLedger(ledger), new RegExp(`Missing established obligation: ${id}`));
  }
});

test("missing, duplicated and incorrectly scoped evidence cannot clear obligations", () => {
  const ledger = loadLedger();
  const strict = obligation(ledger.data, "types.strict.flat");
  strict.executions.push("missing");
  assert.throws(() => validateLedger(ledger), /Inapplicable successor evidence missing/);
  strict.executions.pop();
  ledger.data.evidence.push(evidence(ledger.data, "A.types.strict.flat"));
  assert.throws(() => validateLedger(ledger), /Duplicate successor evidence ID/);
  ledger.data.evidence.pop();

  const receipt = evidence(ledger.data, "I.ordinary-receipt");
  receipt.covers.push(strict.id);
  strict.executions = [receipt.id];
  assert.throws(() => validateLedger(ledger), /Inapplicable successor evidence I.ordinary-receipt/);
  receipt.scope = "source";
  assert.throws(() => validateLedger(ledger), /Ordinary gate or receipt scope/);
  const misidentified = loadLedger();
  misidentified.data.cuts[1].tree = "0".repeat(40);
  assert.throws(() => validateLedger(misidentified), /Incorrect inherited cut identity: A/);
});

test("ordinary command variants cannot substitute for full extended execution", () => {
  const ledger = loadLedger();
  const extended = obligation(ledger.data, "extended.gate");
  const latest = evidence(ledger.data, extended.executions.at(-1));
  latest.kind = "witness";
  latest.result = "passed";
  extended.disposition = "closed";
  for (const command of [
    "npm run check --", "npm run-script check", "npm run check:certify -- <sha>",
    "node scripts/certify.mjs --working-tree",
  ]) {
    latest.command = command;
    assert.throws(() => validateLedger(ledger), /Ordinary gate or receipt scope/);
  }
  latest.command = "npm run check:extended";
  assert.throws(() => validateLedger(ledger), /Missing extended gate execution/);
});

test("fail-fast keeps all unreached stages unexecuted despite other positive evidence", () => {
  const ledger = loadLedger();
  const stages = ledger.data.failFastPlans[1].stages;
  const tail = ledger.historical.find(row => row.id === "extended-lower-load-15");
  assert.equal(tail.result, "not-run");
  assert.doesNotThrow(() => validateLedger(ledger));
  tail.result = "passed";
  assert.throws(() => validateLedger(ledger), /Fail-fast tail incorrectly executed/);
  tail.result = "not-run";
  stages.pop();
  assert.throws(() => validateLedger(ledger), /Unaccounted fail-fast stage/);
  for (const plan of ledger.data.failFastPlans) {
    plan.prefix = "unrelated-";
    plan.stages = [];
  }
  assert.throws(() => validateLedger(ledger), /Incorrect fail-fast plan prefix/);
});

test("later accounting and affirmative evidence are distinct", () => {
  const ledger = loadLedger();
  const strict = obligation(ledger.data, "types.strict.flat");
  const last = evidence(ledger.data, strict.executions.at(-1));
  const scheduled = { ...last, id: "unreached", kind: "accounting", result: "not-run" };
  strict.executions.push(scheduled.id);
  strict.dependency = "Scheduled lane did not reach this witness";
  ledger.data.evidence.push(scheduled);
  const item = validateLedger(ledger).resolved.find(row => row.id === strict.id);
  assert.equal(item.latest.result, "not-run");
  assert.equal(item.latestExecution.id, last.id);
  assert.equal(item.affirmative.id, last.id);
  for (const result of ["passed", "failed"]) {
    scheduled.result = result;
    assert.throws(() => validateLedger(ledger), /Missing execution evidence/);
  }
});

test("failure closure requires positive successor evidence or an explicit contract review", () => {
  const ledger = loadLedger();
  const optional = obligation(ledger.data, "runtime.optional-forwarding");
  const positives = optional.executions.filter(id => evidence(ledger.data, id).result === "passed");
  assert.ok(positives.length > 0);
  for (const id of positives) {
    const witness = evidence(ledger.data, id);
    witness.covers = witness.covers.filter(item => item !== optional.id);
  }
  optional.executions = optional.executions.filter(id => !positives.includes(id));
  ledger.data.evidence = ledger.data.evidence.filter(item => item.covers.length > 0);
  optional.disposition = "closed";
  assert.throws(() => validateLedger(ledger), /Closure lacks positive successor evidence/);
  const witness = evidence(ledger.data, optional.executions.at(-1));
  const review = { ...witness, id: "review", kind: "reviewed disposition", result: "accepted historical discrepancy" };
  ledger.data.evidence.push(review);
  optional.executions.push(review.id);
  assert.throws(() => validateLedger(ledger), /Missing contract review/);
  review.review = "Synthetic test-only reviewed disposition";
  const item = validateLedger(ledger).resolved.find(row => row.id === optional.id);
  assert.equal(item.latestExecution.result, "failed");
  assert.equal(item.closureEvidence.id, review.id);
  assert.equal(item.affirmative, undefined);
  const retry = evidence(ledger.data, "I.timing.recovered-schema-document-depth");
  delete retry.positiveRow;
  assert.throws(() => validateLedger(ledger), /requires a matching positive retry/);
});
