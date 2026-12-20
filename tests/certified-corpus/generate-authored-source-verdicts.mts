import { readHistoricalWorksheet } from "./historical-authored-worksheet.mts";

readHistoricalWorksheet();
throw new Error(
  "The completed worksheet is immutable historical provenance and cannot be regenerated. "
  + "Regenerate current artifacts with generate-authored-source-verdict-ledger.mts --apply-amendment.",
);
