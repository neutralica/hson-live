// Adapt the pinned historical witnesses inside a disposable candidate export.
import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";

function edit(path, replacements) {
  let text = readFileSync(path, "utf8");
  for (const [from, to] of replacements) {
    assert.equal(text.split(from).length, 2, from);
    text = text.replace(from, () => to);
  }
  writeFileSync(path, text);
}

edit("project-records/hson-p14-m7b/promotion.mjs", [
  ["assert.equal(scripts.length, 2);", "assert.equal(scripts.length, 1);"],
]);

edit("project-records/hson-p14-m7c/deployments.mjs", [
  ['  const built = await build_hosted_bootstrap("closed", pins);', `  const installed = JSON.parse(await readFile("dist/hosted-document-closed-pins.json", "utf8"));
  const expected = process.argv[2] === "generated" ? [pins[1], pins[2]] : pins;
  assert.deepEqual(installed.pins, expected);
  assert.equal(installed.asset, ledger.canonical.sha256);
  const built = await build_hosted_bootstrap("closed", expected);`],
  ["schema-authority|compatibility-decoder|", "schema-authority|assemble-hson-tokens|"],
  ['  async function scripts(c, expected) {', `  assert(included.includes("dist/api/continuation/closed/compatibility-decoder.js"));
  assert(included.includes("dist/api/livemap/livemap.document.exact-text.js"));
  async function scripts(c, expected) {`],
  ['promotes ? ["canonical", "compatibility"] : [isMatched ? "canonical" : "control"]',
    '[isMatched ? "canonical" : "control"]'],
  ['{ pins, matchedCompiledAuthoringModules: 0, results }', '{ pins: installed.pins, matchedCompiledAuthoringModules: 0, results }'],
]);

edit("project-records/hson-p14-m7b/assets.mjs", [
  ['control: "ordinary", canonical: "closed", compatibility: "compatibility",',
    'control: "ordinary", canonical: "closed",'],
]);
