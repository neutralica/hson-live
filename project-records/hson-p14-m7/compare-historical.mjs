import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";

const [folder, result] = process.argv.slice(2);
const names = ["reproduce-event-after-reentrant-quid", "reproduce-mixed-native-reentry",
  "reproduce-once-readmission-during-reentry", "reproduce-document-once"];
const comparisons = [];
for (const name of names) {
  function normalize(_key, value) {
    return typeof value === "string" ? value.replaceAll(/\[hson\\:style="[a-f0-9]{32}-[a-z0-9]{9}"\]/gu,
      '[hson\\:style="<runtime-identity>"]') : value;
  }
  const read = async profile => {
    const log = await readFile(`${folder}/${name}-${profile}.json`, "utf8");
    return log.replace(/^Google Chrome [0-9.]+\r?$/gmu, "").trim().split(/\n(?=\{)/u).map(report => JSON.parse(report, normalize));
  };
  const m4a = await read("m4a");
  const m7 = await read("m7");
  assert.deepEqual(m7, m4a, name);
  comparisons.push({ name, sameObservations: true, observations: m7 });
}
await writeFile(result, JSON.stringify(comparisons, null, 2) + "\n");
