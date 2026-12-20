import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

const baselineDigest = "3901f4cc484458651ffef506f27af73227fad6cd6983e3fdf766eb7361b0360a";
const seedDigest = "7d6ba6f34ca33a324577ffb4311003285c1e5a87711ddc4e0f602b1734340c0e";
const extendedPlans = new Map([
  ["QUAL01-I.extended-concurrent", "extended-concurrent-"],
  ["QUAL01-I.extended-lower-load", "extended-lower-load-"],
]);
const inheritedCuts = {
  I: ["e8d9c906386e8d7a1960017eb6b0d17b60b08605", "b872c06ecc30f4ee218f34bbabfc6d9a518ae8c9"],
  A: ["7e6e3e629829d53fa1fbe16a5967728cbb694a7c", "c6b199c26185836eb047f00ddc0ade4b9f4d0cc3"],
  "B-review": ["d75be53b8c7f60629da5293d57e56d9600c3a135", "fd588d8ebf055df936f8a9bbb53f901cb12830bc"],
  B: ["9fdf40d189f78fa51f391157fc851ceed976d84f", "4e4a644ca35827bbaba650f1c9a7533b925a6c50"],
};
const historicalStates = new Map([
  ["passed", "passed"], ["failed", "failed"], ["not-run", "not-run"], ["blocked", "blocked"],
  ["blocked (investigation setup)", "blocked"], ["incomplete (loader)", "blocked"],
  ["incomplete (timeout)", "failed"], ["incomplete (family)", "not-run"],
]);
const resultStates = new Set([
  "passed", "failed", "skipped", "not-run", "blocked", "deferred", "accepted historical discrepancy",
]);
const evidenceKinds = new Set([
  "witness", "ordinary gate", "ordinary receipt", "extended gate", "reviewed disposition", "accounting",
]);
// Recognize the repository's ordinary entry points even with npm aliases and
// trailing arguments. The evidence kind independently constrains gate scope.
const ordinaryCommand = /\b(?:npm\s+(?:(?:run|run-script)\s+)?check(?::certify)?(?=$|[\s;&])|scripts\/certify\.mjs(?=$|[\s;&]))/;
const scopes = new Set([
  "ordinary", "historical", "source", "runtime", "supplemental", "editor-headless",
  "extended", "graphical", "archive-extracted", "archive-inspection", "installed-npm",
  "installed-vsix", "tooling", "resource", "programme",
]);

function initialObligationIds() {
  const bytes = readFileSync(new URL("./qual01-c-obligation-ids.txt", import.meta.url));
  assert.equal(createHash("sha256").update(bytes).digest("hex"), seedDigest, "QUAL01-C obligation seed identity");
  return bytes.toString("utf8").trimEnd().split("\n");
}

export function loadLedger() {
  const bytes = readFileSync(new URL("./qual01-i-results.tsv", import.meta.url));
  assert.equal(createHash("sha256").update(bytes).digest("hex"), baselineDigest, "QUAL01-I inventory identity");
  const [header, ...lines] = bytes.toString("utf8").trimEnd().split("\n");
  assert.equal(header, "id\tscope\tresult\tseconds\treproduction command\tevidence");
  const historical = lines.map(line => {
    const [id, scope, originalResult, seconds, command, evidence, ...rest] = line.split("\t");
    assert(!rest.length && id && scope && command !== undefined && evidence !== undefined, "Malformed historical row");
    assert(historicalStates.has(originalResult), `Unknown historical result for ${id}`);
    return { id, scope, originalResult, result: historicalStates.get(originalResult), seconds, command, evidence };
  });
  assert.equal(historical.length, 435, "QUAL01-I inventory size");
  return { historical, data: JSON.parse(readFileSync(new URL("./ledger.json", import.meta.url), "utf8")) };
}

function uniqueIndex(records, label) {
  const index = new Map();
  for (const record of records) {
    assert(typeof record.id === "string" && record.id !== "", `Missing ${label} ID`);
    assert(!index.has(record.id), `Duplicate ${label} ID: ${record.id}`);
    index.set(record.id, record);
  }
  return index;
}

function requireText(value, field, id) {
  assert(typeof value === "string" && value.trim(), `Missing ${field} for ${id}`);
}

function validatePlan(plan, baseline) {
  const { id, stages } = plan;
  const prefix = extendedPlans.get(id);
  assert.equal(plan.prefix, prefix, `Incorrect fail-fast plan prefix: ${id}`);
  const scheduled = [...baseline.values()].filter(row => row.id.startsWith(prefix));
  assert.equal(scheduled.length, 22, `Missing original fail-fast schedule in ${prefix}`);
  assert.equal(stages.length, scheduled.length, `Unaccounted fail-fast stage in ${prefix}`);
  let stopped = false;
  for (const [index, stageId] of stages.entries()) {
    const stage = scheduled[index];
    assert.equal(stageId, stage.id, `Missing or reordered fail-fast stage in ${prefix}`);
    assert.equal(stage.id, prefix + String(index + 1).padStart(2, "0"));
    if (stopped) {
      assert.equal(stage.result, "not-run", `Fail-fast tail incorrectly executed: ${stage.id}`);
    } else {
      assert(["passed", "failed"].includes(stage.result), `Unexpected unreached stage: ${stage.id}`);
      stopped = stage.result === "failed";
    }
  }
}

export function validateLedger({ historical, data }) {
  assert.equal(data.version, 1);
  assert.equal(historical.length, 435, "Missing initial qualification evidence");
  const baseline = uniqueIndex(historical, "historical evidence");
  const cuts = uniqueIndex(data.cuts, "cut");
  const evidence = uniqueIndex(data.evidence, "successor evidence");
  const obligations = uniqueIndex(data.obligations, "obligation");
  const plans = uniqueIndex(data.failFastPlans, "fail-fast plan");
  assert.deepEqual([...plans.keys()], [...extendedPlans.keys()]);
  for (const plan of plans.values()) validatePlan(plan, baseline);
  const inherited = new Set();
  const used = new Set();
  const resolved = [];
  const order = [...cuts.keys()];

  assert.deepEqual(order.slice(0, Object.keys(inheritedCuts).length), Object.keys(inheritedCuts));
  for (const [id, identity] of Object.entries(inheritedCuts)) {
    const cut = cuts.get(id);
    assert.deepEqual([cut.commit, cut.tree], identity, `Incorrect inherited cut identity: ${id}`);
  }
  for (const cut of cuts.values()) {
    assert.match(cut.commit, /^[0-9a-f]{40}$/);
    assert.match(cut.tree, /^[0-9a-f]{40}$/);
  }

  for (const witness of evidence.values()) {
    const { id, cut, scope, kind, result, command, reference, covers, detail } = witness;
    assert(cuts.has(cut) && scopes.has(scope) && evidenceKinds.has(kind) && resultStates.has(result),
      `Unknown cut, scope, kind or result in ${id}`);
    for (const [field, value] of Object.entries({ command, reference, detail })) requireText(value, field, id);
    assert(Array.isArray(covers) && covers.length && new Set(covers).size === covers.length, `Invalid coverage in ${id}`);
    for (const obligationId of covers) assert(obligations.has(obligationId), `Unknown covered obligation: ${obligationId}`);
    if (kind === "ordinary receipt" || kind === "ordinary gate" || ordinaryCommand.test(command)) {
      assert.equal(scope, "ordinary", `Ordinary gate or receipt scope in ${id}`);
    }
    if (result === "passed" && scope === "ordinary") {
      assert(["ordinary gate", "ordinary receipt"].includes(kind), `Missing ordinary evidence kind in ${id}`);
    }
    if (kind === "extended gate" || (result === "passed" && scope === "extended")) {
      assert(kind === "extended gate" && scope === "extended" && command === "npm run check:extended",
        `Missing extended gate execution in ${id}`);
    }
    if (witness.archiveSha256 !== undefined) assert.match(witness.archiveSha256, /^[0-9a-f]{64}$/);
    if (kind === "accounting") {
      assert(["not-run", "blocked", "skipped", "deferred"].includes(result), `Missing execution evidence in ${id}`);
    } else if (kind !== "reviewed disposition") {
      assert(["passed", "failed"].includes(result), `Invalid execution result in ${id}`);
    }
    if (kind === "reviewed disposition" || result === "accepted historical discrepancy") {
      assert(kind === "reviewed disposition" && result === "accepted historical discrepancy", `Invalid disposition in ${id}`);
      requireText(witness.review, "contract review", id);
    }
  }

  for (const item of obligations.values()) {
    const { id, description, contract, owner, severity, scope, first, qual01iRows, executions, disposition, rationale, dependency, classification } = item;
    for (const [field, value] of Object.entries({ description, contract, owner, rationale })) requireText(value, field, id);
    assert(scopes.has(scope) && ["high", "medium", "low"].includes(severity), `Unknown scope or severity for ${id}`);
    assert(["open", "closed", "deferred"].includes(disposition), `Unknown disposition for ${id}`);
    assert(["witness", "supported defect", "pending adjudication", "qualification", "future capability", "economy"].includes(classification),
      `Unknown classification for ${id}`);
    assert(Array.isArray(qual01iRows) && new Set(qual01iRows).size === qual01iRows.length, `Duplicate initial rows for ${id}`);
    assert(cuts.has(first.cut), `Unknown initial cut for ${id}`);
    requireText(first.reference, "first evidence reference", id);
    for (const rowId of qual01iRows) {
      assert(baseline.has(rowId), `Unknown historical row ${rowId} for ${id}`);
      inherited.add(rowId);
    }
    assert(Array.isArray(executions) && executions.length && new Set(executions).size === executions.length,
      `Missing or repeated execution for ${id}`);

    let latest;
    let latestExecution;
    let affirmative;
    let closureEvidence;
    let previous = order.indexOf(first.cut);
    for (const evidenceId of executions) {
      const witness = evidence.get(evidenceId);
      assert(witness && witness.scope === scope && witness.covers.includes(id),
        `Inapplicable successor evidence ${evidenceId} for ${id}`);
      assert(order.indexOf(witness.cut) >= previous, `Out-of-order evidence for ${id}`);
      previous = order.indexOf(witness.cut);
      used.add(`${evidenceId}/${id}`);
      latest = witness;
      if (witness.kind === "reviewed disposition") {
        closureEvidence = witness;
      } else if (witness.kind !== "accounting") {
        latestExecution = witness;
        closureEvidence = witness;
      }
      if (witness.result === "passed") affirmative = witness;
    }
    if (["blocked", "skipped", "not-run", "deferred"].includes(latest.result)) requireText(dependency, "dependency", id);
    if (disposition === "closed") {
      assert(["passed", "accepted historical discrepancy"].includes(closureEvidence?.result),
        `Closure lacks positive successor evidence or reviewed disposition: ${id}`);
      if (closureEvidence.cut === "I" && closureEvidence.result === "passed"
          && qual01iRows.some(rowId => baseline.get(rowId).result === "failed")) {
        const retry = baseline.get(closureEvidence.positiveRow);
        assert(retry?.result === "passed" && qual01iRows.includes(retry.id) && retry.command === closureEvidence.command
          && qual01iRows.some(rowId => baseline.get(rowId).originalResult === "incomplete (timeout)"
            && baseline.get(rowId).command === retry.command),
        `Same-cut timeout closure requires a matching positive retry: ${id}`);
      }
    }
    if (disposition === "deferred") assert.equal(latest.result, "deferred", `Unrecorded deferral: ${id}`);
    resolved.push({ id, latest, latestExecution, affirmative, closureEvidence, disposition });
  }
  for (const witness of evidence.values()) {
    for (const id of witness.covers) assert(used.has(`${witness.id}/${id}`), `Unrecorded evidence ${witness.id} for ${id}`);
  }
  for (const row of historical) {
    if (row.result !== "passed") assert(inherited.has(row.id), `Unaccounted QUAL01-I result: ${row.id}`);
  }
  for (const id of initialObligationIds()) {
    assert(obligations.has(id), `Missing established obligation: ${id}`);
  }
  return { historical, inherited, resolved };
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const { historical, inherited, resolved } = validateLedger(loadLedger());
  const count = (items, state) => Object.fromEntries([...resultStates]
    .map(key => [key, items.filter(item => state(item) === key).length]));
  console.log(JSON.stringify({
    historicalRows: historical.length,
    historicalStates: count(historical, row => row.result),
    explicitlyCrossReferencedRows: inherited.size,
    historicalRowsWithoutOverlay: historical.length - inherited.size,
    obligations: resolved.length,
    latestStates: count(resolved, row => row.latest.result),
    affirmative: resolved.filter(row => row.affirmative).length,
    dispositions: Object.fromEntries(["closed", "open", "deferred"].map(state =>
      [state, resolved.filter(row => row.disposition === state).length])),
  }, null, 2));
}
