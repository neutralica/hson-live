import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";

export const historicalWorksheet = Object.freeze({
  archivePath: "docs/contracts/authored-hson-review/evidence/worksheet-3b63e69a.md",
  sourcePath: "docs/contracts/authored-hson-review/01-authored-source-verdicts.md",
  commit: "3b63e69ae06414e14371ea54f30aaf9cd9c86f6c",
  gitBlob: "591059232ff9436d8f3a1e5a03b5db5d0afc8e55",
  sha256: "df17f7de1e9452754b9ab1ddc4d80fdfc82c473f1323ce91a72f9a46ec79db7c",
  authoredBlocks: 269,
  familyGroups: 9,
});

type WorksheetIdentity = { [Key in keyof typeof historicalWorksheet]: string | number };

export function readHistoricalWorksheet(
  input = new URL("../../" + historicalWorksheet.archivePath, import.meta.url),
  identity: WorksheetIdentity = historicalWorksheet,
): string {
  for (const key of Object.keys(historicalWorksheet) as (keyof WorksheetIdentity)[]) {
    if (identity[key] !== historicalWorksheet[key]) throw new Error(`Incorrect historical worksheet identity: ${key}`);
  }
  const bytes = readFileSync(input);
  const hash = createHash("sha256").update(bytes).digest("hex");
  if (hash !== historicalWorksheet.sha256) throw new Error(`Historical worksheet SHA-256 mismatch: ${hash}`);
  return bytes.toString("utf8");
}
