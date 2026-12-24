import assert from "node:assert/strict";
import {readFileSync, writeFileSync} from "node:fs";

const parse = (file, prefix) => readFileSync(file, "utf8").split("\n").flatMap(line => {
  const at = line.indexOf(prefix + " ");
  return at < 0 ? [] : [JSON.parse(line.slice(at + prefix.length + 1))];
});
const deck = parse("matched.log", "ECO02_BROWSER");
const visitor = parse("visitor.log", "ECO04_VISITOR");
const mean = values => values.reduce((sum, value) => sum + value, 0) / values.length;
const p95 = values => [...values].sort((a, b) => a - b)[Math.ceil(values.length * .95) - 1];
const rounded = value => value !== undefined ? Math.round(value * 1000) / 1000 : null;
const avg = (rows, select) => rounded(mean(rows.map(select).filter(Number.isFinite)));
const kinds = ["changing", "equal", "blocked"];
const witnesses = ["deck", "deck-instrument", "0", "192", "500", "1000", "visitor"];
const results = {};
for (const witness of witnesses) {
  const matched = [...deck, ...visitor].filter(row => row.witness === witness);
  if (witness === "visitor" && !visitor.length) continue;
  assert.equal(matched.length, witness === "visitor" ? 2 : 4, witness);
  const digests = matched.map(({partsDigest}) => partsDigest);
  assert(digests.every(digest => digest === digests[0]), witness);
  const summary = results[witness] = {};
  for (const kind of kinds) {
    if (witness === "visitor" && kind === "blocked") continue;
    const siblings = matched.map(row => row.results.find(result => result.kind === kind));
    const effects = row => [row.n, row.native, row.counters.graphOperations, row.counters.nativeAllocations,
      row.counters.nativeCharacterWrites, row.counters.nativeAttributeWrites, row.counters.nativePlacements,
      row.counters.listenerAdds, row.counters.listenerRemoves, row.counters.nativeQualifications, row.output];
    for (const sibling of siblings) assert.deepEqual(effects(sibling), effects(siblings[0]), witness + " " + kind);
    summary[kind] = {};
    for (const arm of ["baseline", "candidate"]) {
      const samples = matched.filter(row => row.arm === arm).map(row => row.results.find(row => row.kind === kind));
      const time = samples.flatMap(row => row.samples);
      const perOperation = key => avg(samples, row => row.counters[key] / row.n);
      const heap = samples.map(row => row.heap);
      const warmup = kind === "blocked" ? 1 : 12;
      summary[kind][arm] = {
        n: time.length, meanMs: rounded(mean(time)), p95Ms: rounded(p95(time)),
        throughMicrotasksMs: rounded(mean(samples.flatMap(row => row.settledSamples))),
        planMs: perOperation("nativePlanningMs"), qualifyMs: perOperation("nativeQualificationMs"),
        qualifications: perOperation("nativeQualifications"),
        passes: arm === "candidate" ? perOperation("nativeVerificationPasses") : null,
        planningPasses: arm === "candidate" ? perOperation("nativePlanningPasses") : null,
        applicationVisits: arm === "candidate" ? perOperation("nativeApplicationVisits") : null,
        actualResourceReconciliations: arm === "candidate" ? perOperation("nativeResourceReconciliations") : null,
        allocationMB: avg(samples, row => row.allocation / (row.n + warmup) / 1e6),
        heapAfterBytes: Math.round(mean(heap.map(([, after]) => after))),
        heapDeltaBytes: Math.round(mean(heap.map(([before, after]) => after - before))),
        gc: Object.fromEntries(["minor", "major", "ms"].map(key =>
          [key, avg(samples, row => 100 * row.gc[key] / (row.n + warmup))])),
        effects: effects(samples[0]),
      };
    }
  }
}
writeFileSync("measurements.json", JSON.stringify({results, deck, visitor}, null, 2) + "\n");
for (const [witness, kinds] of Object.entries(results)) {
  for (const [kind, {baseline: b, candidate: c}] of Object.entries(kinds)) {
    console.log(witness, kind, `${b.meanMs} → ${c.meanMs}`, `${b.p95Ms} → ${c.p95Ms}`, `${b.planMs} → ${c.planMs}`,
      `${b.allocationMB} → ${c.allocationMB}`, c.passes, c.qualifications, c.actualResourceReconciliations);
  }
}
