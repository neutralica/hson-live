import { historicalWorksheet, readHistoricalWorksheet } from "./historical-authored-worksheet.mts";

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

const document = readHistoricalWorksheet();

const markers = Array.from(document.matchAll(/^<!-- authored-case:([^>\n]+) -->$/gm));
assert(markers.length === historicalWorksheet.authoredBlocks, "Historical case marker count changed.");
const ids = markers.map((match) => match[1]);
assert(new Set(ids).size === ids.length, "Historical worksheet contains a duplicate case marker.");

const familyStarts = Array.from(document.matchAll(/^<!-- family:start ([^>\n]+) -->$/gm));
const familyEnds = Array.from(document.matchAll(/^<!-- family:end ([^>\n]+) -->$/gm));
assert(familyStarts.length === historicalWorksheet.familyGroups, "Historical family count changed.");
assert(familyStarts.map((match) => match[1]).join("\n") === familyEnds.map((match) => match[1]).join("\n"),
  "Historical worksheet family marker ordering changed.");

const verdictFields = Array.from(document.matchAll(
  /^\*\*(Verdict|Override) — V \/ I \/ \?:\*\*\s*`([^`]*)`\s*$/gm,
));
assert(verdictFields.length === markers.length, "Each historical authored case must have one verdict field.");
assert(verdictFields.every((match) => ["", "V", "I", "?"].includes(match[2].trim())),
  "Historical worksheet contains an unsupported verdict spelling.");

console.log(JSON.stringify({
  artifact: historicalWorksheet,
  authoredBlocks: markers.length,
  familyGroups: familyStarts.length,
  immutableSha256: historicalWorksheet.sha256,
}));
