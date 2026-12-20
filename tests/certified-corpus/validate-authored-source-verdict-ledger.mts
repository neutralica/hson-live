import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { materializedCorpusCases } from "./corpus-manifest.mts";
import { corpusAmendments } from "./authored-corpus-amendments.mts";
import { historicalWorksheet, readHistoricalWorksheet } from "./historical-authored-worksheet.mts";
import {
  RECONCILIATION_REPORT_PATH,
  VERDICT_LEDGER_PATH,
  processCurrentWorksheet,
  processWorksheet,
  renderLedger,
  renderReconciliation,
} from "./authored-source-verdict-processing.mts";
import {
  AMENDMENT_ONLY_ACTIVE_CASES,
  activeCaseIdForHistorical,
} from "./authored-name-delimiter-amendment.mts";

let checkNumber = 0;
function check(name: string, body: () => void): void {
  body();
  checkNumber += 1;
  console.log(`ok ${checkNumber} - ${name}`);
}

const worksheet = readHistoricalWorksheet();
const currentWorksheet = readFileSync(historicalWorksheet.sourcePath);
const processed = processCurrentWorksheet();
const committedLedger = readFileSync(VERDICT_LEDGER_PATH, "utf8");
const committedReport = readFileSync(RECONCILIATION_REPORT_PATH, "utf8");
const ledger = JSON.parse(committedLedger) as Record<string, unknown>;

check("historical worksheet remains bound to its original SHA-256", () => {
  assert.equal(processed.worksheetSha256, historicalWorksheet.sha256);
  const mutated = worksheet.replace(/(\*\*Verdict — V \/ I \/ \?:\*\*\s*`)[VI? ]+`/, "$1valid`");
  assert.throws(() => processWorksheet(mutated), /SHA-256 mismatch/);
});

check("amendment-aware inventory maps historical rows to unique active cases", () => {
  assert.equal(new Set(processed.cases.map((entry) => entry.caseId)).size, processed.cases.length);
  assert.equal(processed.cases.length, 276);
  assert.equal(processed.caseIdMigrations.length, 269);
  assert.equal(processed.families.length, 9);
});

check("historical and active quoted-name IDs map exactly", () => {
  for (const migration of processed.caseIdMigrations) {
    const amended = corpusAmendments.find(entry =>
      entry.kind !== "addition" && entry.historicalCaseId === migration.historicalCaseId);
    assert.equal(migration.activeCaseId, amended?.activeCaseId ?? activeCaseIdForHistorical(migration.historicalCaseId));
  }
  assert(processed.caseIdMigrations.some((entry) =>
    entry.historicalCaseId.endsWith("escaped-backtick")
    && entry.activeCaseId.endsWith("escaped-apostrophe")));
});

check("amendment-only cases have explicit amendment verdicts", () => {
  for (const [id, expected] of Object.entries(AMENDMENT_ONLY_ACTIVE_CASES)) {
    const entry = processed.cases.find((candidate) => candidate.caseId === id);
    assert.equal(entry?.humanVerdict, expected);
    assert.equal(entry?.verdictSource, "amendment");
    assert.equal(entry?.historicalCaseId, undefined);
  }
});

check("family inheritance and row overrides preserve historical semantics", () => {
  assert(processed.cases.filter((entry) => entry.historicalVerdictSource === "family")
    .every((entry) => entry.historicalFamilyId !== undefined));
});

check("reviewer notes remain associated through ID migration", () => {
  assert.match(processed.cases.find((entry) => entry.caseId === "hson.accept.literal.primitive.false")?.note ?? "", /_hson_obj/);
  assert.match(processed.cases.find((entry) => entry.caseId === "hson.reject.literal.element.malformed-closer")?.note ?? "", /space/i);
});

check("ledger contains deterministic current records and full provenance mapping", () => {
  const ledgerCases = ledger.cases as Array<Record<string, unknown>>;
  const migrations = ledger.caseIdMigrations as Array<Record<string, unknown>>;
  assert.equal(ledger.artifactKind, "authored-hson-source-verdict-ledger");
  assert.deepEqual(ledgerCases.map((entry) => entry.caseId), processed.cases.map((entry) => entry.caseId));
  assert.deepEqual(migrations, processed.caseIdMigrations);
  assert.equal(committedLedger, renderLedger(processed));
});

check("proposal agreement inventory reconciles exactly", () => {
  assert.equal(processed.summary.proposalAgreements + processed.summary.proposalDisagreements
    + processed.summary.humanUncertain + processed.summary.unreviewed, processed.cases.length);
});

check("current reconciliation report is deterministic and amendment-aware", () => {
  assert.equal(committedReport, renderReconciliation(processed));
  assert.match(committedReport, /Quoted-name amendment SHA-256/);
  assert.match(committedReport, /legacy-backtick-name/);
});

check("derived processing never overwrites the historical worksheet", () => {
  assert.equal(readHistoricalWorksheet(), worksheet);
  assert(readFileSync(historicalWorksheet.sourcePath).equals(currentWorksheet));
});

check("missing, altered, substituted and misidentified historical inputs fail", () => {
  const directory = mkdtempSync(join(tmpdir(), "hson-historical-input-"));
  const file = pathToFileURL(join(directory, "worksheet.md"));
  try {
    assert.throws(() => readHistoricalWorksheet(file), { code: "ENOENT" });
    writeFileSync(file, currentWorksheet);
    assert.throws(() => readHistoricalWorksheet(file), /SHA-256 mismatch/);
    writeFileSync(file, worksheet + "\n");
    assert.throws(() => readHistoricalWorksheet(file), /SHA-256 mismatch/);
    writeFileSync(file, worksheet);
    assert.throws(() => readHistoricalWorksheet(file, { ...historicalWorksheet, commit: "0".repeat(40) }),
      /Incorrect historical worksheet identity: commit/);
  } finally {
    rmSync(directory, { recursive: true });
  }
});

check("historical QUID approval and new amendment verdicts remain distinguishable", () => {
  const replacement = processed.cases.find(entry => entry.caseId === "hson.reject.literal.element.runtime-quid");
  assert.equal(replacement?.historicalCaseId, "hson.accept.literal.element.quid");
  assert.equal(replacement?.historicalVerdict, "valid");
  assert.equal(replacement?.humanVerdict, "invalid");
  for (const amendment of corpusAmendments.filter(entry => entry.kind === "addition")) {
    const entry = processed.cases.find(entry => entry.caseId === amendment.activeCaseId);
    assert.equal(entry?.verdictSource, "amendment");
    assert.equal(entry?.historicalCaseId, undefined);
    assert.equal(entry?.historicalVerdict, undefined);
    assert.equal(entry?.humanVerdict, "valid");
  }
});

check("missing, duplicate, unaccounted and incorrectly amended cases fail", () => {
  const [replacement, ...rest] = corpusAmendments;
  assert(replacement.kind === "replacement");
  assert.throws(() => processWorksheet(worksheet, undefined, rest), /Missing: .*element-fragment.*Unaccounted: .*element-sequence/);
  assert.throws(() => processWorksheet(worksheet, undefined, [...corpusAmendments, replacement]), /Duplicate amendment destination/);
  assert.throws(() => processWorksheet(worksheet, undefined, [{ ...replacement, verdict: "invalid" }, ...rest]), /active source and verdict/);
  assert.throws(() => processWorksheet(worksheet, undefined, [{ ...replacement, historicalSource: "<other/>" }, ...rest]), /historical source/);
  assert.throws(() => processWorksheet(worksheet, undefined, [{ ...replacement, kind: "verdict-change" }, ...rest]), /historical source and verdict change/);
  const mappedCorpus = materializedCorpusCases.flatMap(entry =>
    entry.ingress === "hson" && entry.disposition !== "reference" && entry.source !== undefined
      ? [{ ...entry, source: entry.source }] : []);
  assert.throws(() => processWorksheet(worksheet, [...mappedCorpus, mappedCorpus[0]]), /Duplicate active authored descriptor/);
  assert.throws(() => processWorksheet(worksheet, [...mappedCorpus, { ...mappedCorpus[0], id: "unaccounted" }]), /Unaccounted: unaccounted/);
  assert.throws(() => processWorksheet(worksheet, mappedCorpus.slice(1)), /Missing:/);
});

console.log(`# ${checkNumber} authored-source verdict processing checks passed`);
