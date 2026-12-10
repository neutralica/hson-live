import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";

const source = /\.(?:[cm]?[jt]s|[jt]sx)$/u;
const text = /\.(?:adoc|css|csv|html?|hson|ini|jsonc?|md|rst|svg|toml|txt|xml|ya?ml)$/u;
const documentation = /\.(?:adoc|md|rst|txt)$/u;
const generated = /(?:^|\/)(?:\.hson|\.test-dist|coverage|dist|node_modules|out|tmp)(?:\/|$)|\.generated\./u;
const namedSubsystems = new Map([
  ["livemap", "LiveMap"],
  ["livetree", "LiveTree"],
  ["mirror", "Mirror"],
  ["echo", "Echo"],
  ["locus", "Locus"],
  ["livehost", "LiveHost"],
  ["continuation", "Hosted continuation"],
]);
const production = [...namedSubsystems.values(), "Shared native realization", "Other shared production"];
const categories = [...production, "Tests", "Tooling", "Editor", "Documentation", "Project records", "Configuration"];

function classify(path) {
  if (generated.test(path)) return;
  const sourceFile = source.test(path);
  if (path.startsWith("project-records/")) {
    if (sourceFile || text.test(path)) return "Project records";
    return;
  }
  if (documentation.test(path)) return "Documentation";
  if (path.startsWith("tests/") || path.startsWith("src/_tests/") || /\.test\.|\.spec\.|^editors\/[^/]+\/tests\//u.test(path)) {
    if (sourceFile || text.test(path)) return "Tests";
    return;
  }
  if (/^(?:\.githooks\/|scripts\/|benchmarks\/|editors\/[^/]+\/scripts\/)/u.test(path)) {
    if (sourceFile || text.test(path) || path === ".githooks/pre-push") return "Tooling";
    return;
  }
  if (path.startsWith("editors/")) {
    if (sourceFile || text.test(path)) return "Editor";
    return;
  }
  if (path.startsWith("src/") && sourceFile) {
    if (path.startsWith("src/internal/browser-realization/")) return "Shared native realization";
    return namedSubsystems.get(/^src\/api\/([^/]+)\//u.exec(path)?.[1]) ?? "Other shared production";
  }
  if (text.test(path) || /^(?:\.gitignore|\.sccconfig)$/u.test(path)) return "Configuration";
}

const git = (args, input) => execFileSync("git", args, { input, maxBuffer: 64 * 1024 * 1024 });
const strings = (args) => git(args).toString("utf8").split("\0").filter(Boolean);
const snapshots = process.argv.slice(2).map(ref => {
  const commit = git(["rev-parse", "--verify", "--end-of-options", ref + "^{commit}"]).toString().trim();
  const tree = git(["rev-parse", commit + "^{tree}"]).toString().trim();
  const files = new Map();
  for (const record of strings(["ls-tree", "-r", "-z", commit])) {
    const tab = record.indexOf("\t");
    const [mode, type, oid] = record.slice(0, tab).split(" ");
    const path = record.slice(tab + 1);
    if (type !== "blob" || !mode.startsWith("100") || !classify(path)) continue;
    files.set(path, oid);
  }
  return { ref, commit, tree, files };
});

assert.ok(snapshots.length, "Usage: node scripts/p13-census.mjs <revision> [<revision> ...]");
const oids = new Set(snapshots.flatMap(snapshot => [...snapshot.files.values()]));
const allBlobs = git(["cat-file", "--batch"], [...oids].join("\n") + "\n");
const lineCounts = new Map();
let offset = 0;
for (const oid of oids) {
  const newline = allBlobs.indexOf(10, offset);
  const [found, type, size] = allBlobs.toString("utf8", offset, newline).split(" ");
  assert.equal(found, oid);
  assert.equal(type, "blob");
  const start = newline + 1;
  const end = start + Number(size);
  let lines = Number(end > start && allBlobs[end - 1] !== 10);
  for (let index = allBlobs.indexOf(10, start); index < end; index = allBlobs.indexOf(10, index + 1)) lines++;
  assert.equal(allBlobs[end], 10);
  lineCounts.set(oid, lines);
  offset = end + 1;
}
assert.equal(offset, allBlobs.length);

const totals = (groups, fields) => Object.fromEntries(fields.map(field => [
  field, groups.reduce((sum, group) => sum + group[field], 0),
]));
const initialize = fields => Object.fromEntries(categories.map(category => [
  category, Object.fromEntries(fields.map(field => [field, 0])),
]));
const productionTotals = (metrics, fields) => totals(production.map(category => metrics[category]), fields);
const snapshotFields = ["files", "lines"];
for (const snapshot of snapshots) {
  const metrics = initialize(snapshotFields);
  for (const [path, oid] of snapshot.files) {
    const group = metrics[classify(path)];
    group.files++;
    group.lines += lineCounts.get(oid);
  }
  snapshot.metrics = { Production: productionTotals(metrics, snapshotFields), ...metrics };
}

function compare(before, after) {
  const fields = ["added", "deleted", "net", "filesAdded", "filesDeleted"];
  const metrics = initialize(fields);
  for (const record of strings(["diff", "--no-renames", "--no-ext-diff", "--no-textconv", "--diff-algorithm=myers",
    "--numstat", "-z", before.commit, after.commit, "--"])) {
    const first = record.indexOf("\t");
    const second = record.indexOf("\t", first + 1);
    const path = record.slice(second + 1);
    const category = classify(path);
    if (!category) continue;
    const added = Number(record.slice(0, first));
    const deleted = Number(record.slice(first + 1, second));
    assert.ok(Number.isInteger(added) && Number.isInteger(deleted), "Non-text census input " + path);
    const group = metrics[category];
    group.added += added;
    group.deleted += deleted;
    group.net += added - deleted;
    group.filesAdded += Number(!before.files.has(path) && after.files.has(path));
    group.filesDeleted += Number(before.files.has(path) && !after.files.has(path));
  }
  for (const [category, group] of Object.entries(metrics)) {
    const left = before.metrics[category];
    const right = after.metrics[category];
    assert.equal(group.net, right.lines - left.lines, "Line inventory mismatch for " + category);
    assert.equal(group.filesAdded - group.filesDeleted, right.files - left.files, "File inventory mismatch for " + category);
  }
  return { from: before.ref, to: after.ref, metrics: { Production: productionTotals(metrics, fields), ...metrics } };
}

const comparisons = [];
for (const [index, before] of snapshots.entries()) {
  for (const after of snapshots.slice(index + 1)) comparisons.push(compare(before, after));
}
console.log(JSON.stringify({
  snapshots: snapshots.map(({ ref, commit, tree, metrics }) => ({ ref, commit, tree, metrics })),
  comparisons,
}, null, 2));
