# LANG-F1 bounded closure remediation

Formal closure remains pending. This candidate is for owner review before exact certification and integration.

| Identity | Object |
| --- | --- |
| Integrated baseline | `ac206d35df4d4880a53c099991c1ff952d447890` |
| Baseline tree | `607c87a68c657caca34f541447f6907a62f4f5bf` |
| Prior closure records | `138400fa9cddf06ee5c152a471049aa97c791bdb` |
| Production and fixture candidate | `ab58916af00cea8384004dfd996c453abc40d3f5` |
| Reviewed production tree | `1e0ff4ea66c48f6900e1989b5d5145f5c3478ea9` |
| Final fixture successor | `d40c3570327454c5a72b9b8b6587a96f19ba0174` |
| Final fixture successor tree | `684ba842eb06fe82887b548ae772333df3f9cb82` |

## Adopted contract and changes

LANG05 intentionally changed `Hson.event` and `Hson.query` from substitution-free signatures to accepting a whole declaration slot. TypeScript checks the possible value parameter. The contextual Hson reader checks its position and receiving declaration. The former TypeScript negative directive at a partial Event slot expected the retired signature. The fixture now checks the positive branded whole Event result and retains the independent Hson diagnostic assertion for the partial slot.

Editor diagnostics now consult the same whole-slot framing check as runtime admission. It bounds slots using the existing Hson trivia reader and reports lexical errors at the affected literal, including a suffix after the value boundary. Both reject partial and multiple slots, a slot inside line-comment trivia and malformed escapes. The runtime validates the supplied declaration in its receiving family. Host values remain opaque during editor positioning checks. The production patch adds 23 and removes 9 lines in `src`, and adds 23 and removes 6 in editor source. The production patch shares the existing admission framing and applies it in editor diagnostics.

Supplemental type harnesses had passed the new private authored `CssMap` result directly to a composition helper typed for portable `DocumentCssRecord`. The affected fixtures explicitly assert their source is unstyled before passing its root and Event evidence to composition. The editor fixtures now use the first-class Part head and locate the same protected ranges, native suffix, scope and source ownership using that spelling. The quoted native suffix fixture retains its quote checks. The tagged Schema fixture tests the declaration reader's rejection of a misplaced substitution and still checks incomplete raw and cooked segment rejection. The supplemental pointer and hosted fixtures use braced Data so they exercise the intended optional member over structured input.

Independent review cleared exact `ab58916af00cea8384004dfd996c453abc40d3f5`. The reviewed production diff SHA-256 is `2a49775f9dde3bba7a7714f16efe6ec8213a7dde008787825964c5f3234a1789`. Ten paired runtime/editor controls and a wrong-family runtime control verified whole slots, CRLF, comments, malformed slot placement, lexical error ranges and cooked-escape precedence. The reviewer reran all six tracked LANG05 tests and independently cleared the single-file successor, including its 22 Node and 22 Worker groups. The review found suffix positions initially mapped to the prefix and checked the corrected literal-specific mapping. Final review includes the required diagnostic `related` metadata.

The supplemental optional-Part runtime replay found additional LANG06 migration residue after the type repair. The successor uses braced Data for the empty object and the invalid null-descendant control, checks the adopted string-literal initializer through render, and retains a negative receiving-declaration check using an illegal field path on an incoming argument. The test-only successor changes just `tests/part-optional-parameters.full.test.mts`. It leaves the independently reviewed production diff and the ordinary and extended witness inputs intact. The two candidate trees and their execution lanes are kept explicit in the terminal record.

The inherited runtime failures and paired evidence stay in [LANG-F qualification](../LANG-F/QUALIFICATION.md#maintained-occurrence-continuity-on-supported-paths) and the [ledger](../qualification/ledger.json). The original LANG-F report and raw-graph disposition are preserved.

## Qualification and ledger

- The official extended run at `ab58916a` passed build, editor build, editor test bundle build and all eight TypeScript entrypoint projects. The library stage had 23/25 passing files, including compiler watch. The two failures reproduce the historical lost lifetime and missing move operation. The gate stopped there with exit 1.
- The 19 unreached extended stages and a supplemental native SSR subject stage ran separately using the repository process supervisor and native positive terminals. Nineteen passed. Native occurrence Data reproduced `display continuity iterated`. Extended qualification remains open. No inherited occurrence behavior was changed.
- The complete canonical native Event script passed. The tagged-template suite passed 37 native results. The broader focused batch at `ab58916a` exposed the remaining optional-Part fixture migration, which passed 22 Node and 22 Worker groups on the fixture successor. The editor source lane passed nine files, built editor passed twelve files including 121 structural editing and 29 source revision checks in their respective lanes, and Local App passed both files. The isolated compiler Project archive passed 28 declared checks on TypeScript 5.9.3.
- The 13 production dependency boundary checks passed. Endpoint Echo remained **89,977 B default gzip** against the strict **90,000 B** bound, leaving a 23 B difference. Strict Locus remained **362,132 B** against 368,640 B. Stock closed hosted remained **102,929 B gzip-9**. Ordinary and public hosted remained **259,531 B** and **367,480 B gzip-9**. Both SSR memory suites passed. Recorded growth was 65.14 MiB at 6,290,754 encoded bytes against 190 MiB and 451.19 MiB at 62,915,858 bytes against 725 MiB.

[Terminals](terminals.json) binds observations to the production and fixture cuts. The wholly inherited LANG-F record stays intact, including its failed baseline and owner-approved portable representation disposition. Later positive observations are linked in the reconciled ledger.

The final fixture successor passed the ordinary `npm run check` gate on the quiet retry, including construction/interchange, downstream types, authority/recovery, native LiveHost, Window/Worker trust ingress, stock tsserver and the Restricted Mode adapter. Its initial ordinary run stopped at the previously recorded Darwin `kill EPERM` process-group cleanup condition after the adapter fixture build itself passed. The fixture successor also passed the supplemental Schema fixture build, TypeScript check and focused optional-Part replay.

The 435 historical rows remain byte-pinned. The ledger moves from 99 closed, 25 open and six deferred obligations to **104 closed, 20 open and six deferred**. Five findings have positive successor evidence. The extended gate and occurrence continuity remain open. The ledger validator and seven controls passed. Exact certification and integration stay reserved for owner action.
