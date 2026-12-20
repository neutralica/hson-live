import type { AmendmentVerdict } from "./authored-name-delimiter-amendment.mts";

type CurrentCase = { activeCaseId: string; source: string; verdict: AmendmentVerdict; implementation: string };

export type CorpusAmendment = CurrentCase & (
  | { kind: "replacement" | "verdict-change"; historicalCaseId: string; historicalSource: string }
  | { kind: "addition"; witnessIntroduction: string }
);

export const corpusAmendmentPath = "docs/contracts/authored-hson-review/07-root-quid-and-string-amendments.md";

const quotedWhitespace = "2e38a66174ab8b2524ee38e386c5c0095a604bc5";
const quotedWhitespaceCorpus = "bb42468564fce77d9c8a004d8874f8cea3a53a14";

export const corpusAmendments: readonly CorpusAmendment[] = [
  {
    kind: "replacement",
    historicalCaseId: "hson.accept.basis.root.element-fragment",
    historicalSource: "<a/><b/>",
    activeCaseId: "hson.accept.basis.root.element-sequence",
    source: "<a/><b/>",
    verdict: "valid",
    implementation: "9576353fd4a1b7b63dbc09195da3986e0ff7634c",
  },
  {
    kind: "verdict-change",
    historicalCaseId: "hson.accept.literal.element.quid",
    historicalSource: "<main @0000000000000001/>",
    activeCaseId: "hson.reject.literal.element.runtime-quid",
    source: "<main @000000001/>",
    verdict: "invalid",
    implementation: "b64f3a166e6dfeadeefe95ff8b137f49615a2ce7",
  },
  {
    kind: "addition",
    activeCaseId: "hson.accept.family.quoted-string.raw-carriage-return",
    source: '"a\rb"',
    verdict: "valid",
    implementation: quotedWhitespace,
    witnessIntroduction: quotedWhitespaceCorpus,
  },
  {
    kind: "addition",
    activeCaseId: "hson.accept.family.quoted-string.raw-line-feed",
    source: '"a\nb"',
    verdict: "valid",
    implementation: quotedWhitespace,
    witnessIntroduction: quotedWhitespaceCorpus,
  },
  {
    kind: "addition",
    activeCaseId: "hson.accept.family.quoted-string.raw-tab",
    source: '"\t"',
    verdict: "valid",
    implementation: quotedWhitespace,
    witnessIntroduction: quotedWhitespaceCorpus,
  },
];
