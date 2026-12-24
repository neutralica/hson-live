# ED10-B cumulative closure assessment

**Recommendation for the owner.** Accept ED10-B and proceed to exact certification only after explicitly amending its scope to transfer the malformed-source delimiter and editing defect below to ED10-C. On the proposed scope, LANG can extend the shared production observation boundary. The prior R5 independent review withheld clearance under the original closure contract. Its disposition remains part of the record. This assessment supplies evidence for an owner decision.

| Checkpoint | Commit |
| --- | --- |
| Integrated ED10-A (A) | `8a4b20b31fcdba6cf64100d65e0848bfd8c648ce` |
| Original ED10-B (B) | `edd80e6755fee8b273977ac532f0329b43892897` |
| Final `candidate/ED10-B-R5` (R5) | `52c35fade4d478b128569fcc36004a4f01bd4de4` |
| R5 tree | `a78b64806f0f01b49df350325c6c8ef1c85a8096` |

## Architectural scope and proposed amendment

Transfer both the inaccurate physical ownership of competing Document/Part angle pairs after recovery from a malformed header with a host substitution **and** its use for overtype and indentation to ED10-C. The transfer includes the shared projection of the ambiguous pair. ED10-C's checks should cover caret movement, whitespace mutation and preservation of usable reader-confirmed endpoints and provisional guides. The scope amendment requires owner acceptance.

- **Production recognition.** `observe_element_header` enters the same element header scanner used by admission. The Event observer supplies attachment and Data sites and the executable reader supplies arguments, branch and operator observations. The original B quoted-name, Event Data ownership and trivia-aware choice failures were addressed by using those producers before physical pairing. The retained R5 review verifies that a valid quoted slot reaches the `span` header close even if a later outer close is missing. Adding the missing outer close admits the source.
- **Shared revision.** The malformed cases use the same revision-keyed host facts, protected ranges, correspondence and layout consumed by the editor. The defect arises in that layout's physical recovery after the reader stops. The independent revision/correspondence replay retained older-revision isolation, protected-range and crossing-range rejection, and exact zero-width mapping behavior. One local Program and one root discovery where applicable survived the cumulative replay.
- **Provenance and LANG.** The affected endpoints are classified as physical. No reader claim was observed at them. R5 retains Event reader cutoffs and distinguishes reached argument and delimiter facts from provisional suffix punctuation and lexically recognized references. LANG should extend the existing production reader hooks with reached roles and explicit unknowns and leave recovery and automatic edit authority with the editor. The defect matters to consumers that treat recovered physical pairs as editing evidence and does not require a second grammar. [R3 producer handoff](../r3/LANG.md), [R5 contract](../r5/LANG.md), [independent R5 review](../r5/independent/REVIEW.md).

The triage used actual public tags with `const OPAQUE = 123`. Ordinary literal attributes use double quotes. A bare host slot in `title=${OPAQUE}` rejects with `HSON_INTERPOLATION_POSITION_INVALID` even with all closes present. `title="${OPAQUE}"` admits the slot as the text `123`. In plain Document, quoted `?{titlequery [opacity]}` and `%{foo}` are strings. In a governed Part the former is malformed maintained reference syntax, while the latter reads a declared incoming argument. `?{titlequery «opacity»}` is the supported path example. These rules preserve the separate whole-reference forms, CSS style objects, and typed declaration and connector operand grammars.

| Exact Document body or variant | Evidence on R5 |
| --- | --- |
| `<main <middle <span title=${OPAQUE} /> />` | Unsupported host slot. `span` 14→36 and `middle` 6→39 are physical. Typing at either character of the second closer moves the caret without calling the edit path. |
| `<main <middle <span title="${OPAQUE}" /> />` | Missing outer close. The inner reader reaches 38 and `middle` closes physically at 41. A third close makes it admitted. |
| `<main <middle <span title="${OPAQUE}" id=oops /> />` | Unsupported bare attribute value. The reader has no `span` close. `span` 14→46 and `middle` 6→49 are physical, with the same erroneous overtype eligibility on the second token. |
| Same original bare slot, with the final `/>` after LF and ten spaces | In Document, typing `/` replaces `[39,50)` and typing `>` replaces `[39,51)`, reducing indentation from ten spaces to two. Exact typing transaction exercised with a mock editor and snippet arguments inspected. |

The Part rows add ` hson:part` to `main` and reproduce the same results. Coordinates are zero-based UTF-16 offsets in the template body. [Witness source and exact edit plans](recovery-triage.ts), [replay output](recovery-triage.jsonl). The original unchanged-text plan updates selections before any snippet or transaction operation in `extension.ts:158–165`. The line-leading plan calls the snippet path and edits whitespace. Graphical editor behavior was outside this assessment.

## Matched artifact economy

Exact source archives, identical root and editor lockfiles and dependency copies, Darwin arm64, Node 22.20.0, npm 11.7.0, esbuild 0.25.9, vsce 3.6.2. Root and editor builds ran through their tracked scripts. The full runtime row is the stock public hosted profile. The ordinary profile is included because it also carries the tokenizer. The configured linked row uses the same existing RC02-G2 application and `FOCUS` handler on all three revisions, with two verified browser bindings and four host descriptors, and no browser or network timing. Gzip is Node zlib level 9. Archive rows use the actual npm and VSIX packagers.

| Artifact and encoding | A bytes | B bytes | R5 bytes | A→B | B→R5 | A→R5 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Economical receiver, raw | 318,135 | 318,135 | 318,135 | 0 (0%) | 0 (0%) | 0 (0%) |
| Economical receiver, gzip | 100,481 | 100,481 | 100,481 | 0 (0%) | 0 (0%) | 0 (0%) |
| Full public browser runtime, raw | 1,154,861 | 1,154,464 | 1,161,185 | -397 (-0.034%) | +6,721 (+0.582%) | +6,324 (+0.548%) |
| Full public browser runtime, gzip | 348,001 | 347,850 | 349,620 | -151 (-0.043%) | +1,770 (+0.509%) | +1,619 (+0.465%) |
| Ordinary hosted runtime, raw | 817,447 | 817,050 | 823,768 | -397 (-0.049%) | +6,718 (+0.822%) | +6,321 (+0.773%) |
| Ordinary hosted runtime, gzip | 244,085 | 243,948 | 245,621 | -137 (-0.056%) | +1,673 (+0.686%) | +1,536 (+0.629%) |
| Linked application, raw | 396,530 | 396,530 | 396,530 | 0 (0%) | 0 (0%) | 0 (0%) |
| Linked application, gzip | 126,790 | 126,794 | 126,791 | +4 (+0.003%) | -3 (-0.002%) | +1 (+0.001%) |
| Library npm archive | 4,615,716 | 4,614,417 | 4,627,854 | -1,299 (-0.028%) | +13,437 (+0.291%) | +12,138 (+0.263%) |
| Library unpacked package | 22,110,281 | 22,104,694 | 22,169,430 | -5,587 (-0.025%) | +64,736 (+0.293%) | +59,149 (+0.268%) |
| Library unpacked `dist` | 15,471,174 | 15,467,099 | 15,514,978 | -4,075 (-0.026%) | +47,879 (+0.310%) | +43,804 (+0.283%) |
| VSIX archive | 21,589,762 | 21,628,218 | 21,655,016 | +38,456 (+0.178%) | +26,798 (+0.124%) | +65,254 (+0.302%) |
| VSIX unpacked | 118,621,450 | 118,788,130 | 118,912,116 | +166,680 (+0.141%) | +123,986 (+0.104%) | +290,666 (+0.245%) |
| Editor executable, raw | 24,435,868 | 24,455,400 | 24,478,562 | +19,532 (+0.080%) | +23,162 (+0.095%) | +42,694 (+0.175%) |
| Editor executable, gzip | 4,170,606 | 4,175,691 | 4,180,412 | +5,085 (+0.122%) | +4,721 (+0.113%) | +9,806 (+0.235%) |
| TypeScript plugin executable, raw | 21,315,228 | 21,353,481 | 21,372,560 | +38,253 (+0.179%) | +19,079 (+0.089%) | +57,332 (+0.269%) |
| TypeScript plugin executable, gzip | 3,529,664 | 3,538,458 | 3,542,232 | +8,794 (+0.249%) | +3,774 (+0.107%) | +12,568 (+0.356%) |

The economical receiver is byte-identical. The linked application has the same raw length on all three builds, and its hash agrees after normalizing the receiver-generation and linked-plan identifiers. Compression of those identifiers accounts for the single-digit gzip deltas. The authority-only fixture marker stays absent. These are JS bundle sizes, with no HTML or layout payload included.

The public bundle's +6,324 raw bytes are explained by the tokenizer's +6,351-byte esbuild contribution and −27 bytes net across other contributions and bundle overhead. The ordinary profile has the same pattern (+6,345 bytes in the tokenizer for +6,321 overall). `observeElementHeader`, `observeInlineEvent` and the Event attachment observation branch (`lastDataClose`, `attachmentClose`) survive in both emitted bundles. The scanner class retains these methods and observation branches alongside reachable production methods. The closed and tested linked bundles contain no tokenizer contribution. No VS Code revision/cache, delimiter projection, overtype or competing-frame recovery modules enter any measured browser bundle. The measured increase in the broad profiles is small and attributable. Some observation code appears unnecessary for a browser receiver that never uses editor-prefix evidence. No safe removal or byte saving has been established.

The unpacked npm increase of 59,149 bytes includes 26,948 executable bytes (14,303 compiled modules and 12,645 stock browser assets), 15,345 published source bytes, 15,092 map bytes and 1,764 declaration bytes. Included dist test support, tooling, documentation and metadata sizes are stable. The npm archive compresses the whole tar stream, so the record attributes raw member bytes and gives the measured archive total. The VSIX delta of 65,254 bytes decomposes exactly into 22,316 compressed executable bytes and 42,938 compressed source-map bytes. Unpacked changes are 100,026 and 190,640 bytes respectively. TypeScript standard declarations, themes, syntax assets, notices, local-host executable and ZIP overhead are stable. The absolute member totals, hashes and changed browser input bytes are in [the artifact ledger](artifacts.json).

## Cumulative source mass

Git endpoint diffs, added / removed / net lines. Tests are reported separately. Rows use the actual endpoint diff for each phase, so added and removed counts need not sum across phases.

| Source | A→B | B→R5 | A→R5 |
| --- | ---: | ---: | ---: |
| Runtime and production readers | 1 / 29 / −28 | 377 / 74 / +303 | 378 / 103 / +275 |
| Shared internal language infrastructure | 5 / 5 / 0 | 43 / 1 / +42 | 48 / 6 / +42 |
| Editor implementation | 1,184 / 698 / +486 | 435 / 271 / +164 | 1,390 / 740 / +650 |
| **Production subtotal** | **1,190 / 732 / +458** | **855 / 346 / +509** | **1,816 / 849 / +967** |
| Tests and qualification infrastructure | 209 / 0 / +209 | 570 / 1 / +569 | 778 / 0 / +778 |
| **All tracked source** | **1,399 / 732 / +667** | **1,425 / 347 / +1,078** | **2,594 / 849 / +1,745** |

- Original consolidation created the revision and structure owners (+208 and +533 lines), moved and simplified the existing keyboard walk, removed the separate depth bracket stack and raw-region caches, removed inline Event rediscovery and the synthetic maintained-highlighting walk, and replaced consumer-specific host discovery. Structural editing itself is a net −221 lines cumulatively. The former completed-element binding call path went away.
- R1–R5 added a net 303 lines in the production tokenizer and 42 in Event source guidance, accounting for most of the +509 production lines in that phase. R1 replaced the late header/operand approach, removed the completion-local literal/slot/mapping reconstruction and skipped depth traversal of child layouts with no pairs. R2 tightened recovered Part, maintained choice and Event operand cases. R3 established production header, application and Event observations early enough to assign roles. R4 and R5 supplied explicit occupancy and recovery provenance, differentiated usable editing evidence from guides and narrowed ambiguous post-slot recovery. The shared files end at 215 revision lines and 679 structure lines. Regression coverage grew by 778 lines.
- Remaining overlap includes physical mixed-root framing, a fallback header pass for malformed mixed fragments, strict family admission, and subsequent semantic validation and binding reads. The retained counters still show 800 mixed authored Document tokenizations for 200 Parts on R5. Separate cursor, project, exact admission and lexical presentation responsibilities remain warranted. The source-only `completed_hson_element_ranges` helper is now called only by tokenizer tests, a bounded candidate for later review. Native ownership/cache guards and complete-source editing preflights still have separate contracts. No evidence here establishes their redundancy. [Per-file line ledger](source-mass.tsv).

## Computational economy

Fresh replays used the retained sequence, two sequential orders (A/B/R5 and R5/B/A), three warmups and nine timed revisions per cell. The ranges are the two sequence medians, not confidence bounds.

| Revised document | A ms | B ms | R5 ms |
| --- | ---: | ---: | ---: |
| 75 mixed Parts | 46.06–46.43 | 44.19–44.39 | 43.90–43.97 |
| 75 tagged Parts | 59.17–59.23 | 41.80–42.19 | 42.17–42.58 |
| 200 mixed Parts | 125.03–126.27 | 180.44–181.49 | 182.68–199.73 |
| 200 tagged Parts | 141.50–142.96 | 127.19–127.65 | 128.49–145.92 |

| Work at 200 Parts, unless specified | A | B | R5 |
| --- | ---: | ---: | ---: |
| Tagged template discoveries | 3 | 1 | 1 |
| Static calls discovery, tagged | 2 | 1 | 1 |
| Local Program construction wrapper entries, tagged | 405 | 1 | 1 |
| Inline Event rediscovery, tagged | 400 | 0 | 0 |
| Mixed-root discovery | 2 | 1 | 1 |
| New revision objects on each mixed/tagged edit | — | 1 | 1 |
| Late Event checkpoint calls, mixed and tagged | 0 / 200 | 200 / 200 | 0 / 0 |
| Full authored Document tokenizations, mixed / tagged | 1,200 / 800 | 1,000 / 600 | 800 / 400 |
| Old full header collector → production header observation, each host | — | 200 old | 200 production |
| New parsing or tokenization on palette-only source lookup | 0 | 0 | 0 |

Palette-only rendering and VS Code scheduling were outside the timing, and B/R5 count a revision lookup at the unchanged source. Original B and R5 had byte-identical construct-position and depth fingerprints in this sequence. At 200 mixed Parts, A→B/R5 gained 200 declarations and 200 navigable references, 600 Event selector spans, and 9,801→11,401 total spans. The tagged case keeps 200 declarations/references and 600 Event selector spans while total spans rise 10,000→11,400. A→R5 whole-sequence timing compares useful but different coverage. B→R5 profiles show a near-parity replay and a slower replay at 200. The available samples do not justify a stable timing penalty or a speedup across all workloads. Existing retained A→B and B→R1 timing and independently measured cold/prewarmed Appearance explain some of the aggregate mixed increase without pricing each repeated semantic read. [Original counts](../WORK-COUNTS.json), [independent original replay](../independent/REVIEW.md), [R1 timing](../r1/VERIFICATION.md).

Depth was measured after evidence construction. At 200/400/800/1,600 attachments, original B used 202/402/802/1,602 layout calls and 80,200/320,400/1,280,800/5,121,600 child-frame visits. R5 used two layout calls, zero child visits, and the same 601/1,201/2,401/4,801 pair visits and output fingerprints. The retained B→R1 medians were 18.736/72.270/286.015/1,145.791 ms → 0.055/0.041/0.076/0.153 ms under that matched projection workload. Exact R5 also reproduced the retained shared completion and transaction outputs byte for byte. The completion equivalence includes escape/astral/CRLF mapping, one-literal edit correspondence and rejection across protected boundaries. No separate completion latency gain is claimed. [Depth replay](depth-r5.jsonl), [completion replay](completion-r5.jsonl), [transaction replay](transactions-r5.jsonl).

## Owner decision

ED10-B consolidated host discovery, revision correspondence and editor consumers, and established the production observation seams required by LANG. It costs +967 net production lines and +778 net test lines. It preserves the economical receiver and the tested linked application runtime, with +1,619 gzip bytes on the full public profile. Editor and plugin executable raw growth totals 100,026 bytes, and the VSIX grows 65,254 bytes, mostly maps. The identifiable candidate for avoiding browser growth is observation-only retention in broad parser-bearing profiles. The mixed workload still deserves separate timing and repeat-read attention if its latency becomes a priority. Neither point calls for a new ED10-B implementation increment on this evidence.

With the named ED10-C transfer explicitly accepted, the exact candidate is suitable for owner acceptance and subsequent certification on the amended scope. The retained 168 focused tests, 67 zero-Schema controls, both stock TypeScript SDK 32/32 passes, and unchanged qualification debt remain the prior verification evidence. The historical distribution 85/19 result, governed Library-name tokenizer failure and earlier SDK intermittent retain their recorded dispositions. Certification itself is a subsequent step.

## Reproduction and custody

From each exact archive, copy dependencies from the same lockfile-matched source and build with `npm run build` and `npm run build:editor`. Use a temporary npm cache for archive measurement. The foreground npm cache was write-restricted and the retry succeeded with per-checkpoint caches. With `record` set to the absolute closure record directory and `out` set to an existing temporary output directory for that checkpoint, run from the archive root:

```sh
node "$record/measure-artifacts.mjs" > "$out/browser.json"
npm --cache "$out/npm-cache" pack --offline --ignore-scripts --json --pack-destination "$out" > "$out/npm-pack.json"
(
  cd editors/vscode-hson
  npm_config_cache="$out/npm-cache" node_modules/.bin/vsce package --no-yarn --follow-symlinks --out "$out/editor.vsix"
)
```

Use output subdirectories `a`, `b` and `r5` and pass their parent to `python3 "$record/summarize-artifacts.py"`. The browser measurement asserts that each rebuilt stock profile has the same bytes as its exact build artifact. The normalized linked asset check replaces only the configured plan hash and receiver-generation id. There is no archive upload, installation or publishing step.

Use `prepare-sequence.py` with the absolute ED10-B record parent and an empty temporary output directory. Run the generated `measure.mjs` there with the built editor path and `count`. Run the original [measure.mjs](../measure.mjs) with the built editor path and `time` in opposite checkpoint orders for timing. The emitted counter and timing rows are retained alongside this report. The R3 depth, completion and transaction records document their replay entry points.

To replay the triage, copy `recovery-triage.ts` to `.review/` in the built R5 editor directory and run:

```sh
node_modules/.bin/esbuild .review/recovery-triage.ts --bundle --platform=node --format=cjs \
  --external:typescript --external:../../../dist/index.js \
  --alias:#hson-html-source=../../src/api/transform/parsers/html-source.headless.ts \
  --outfile=.review/recovery-triage.cjs
node .review/recovery-triage.cjs
```

The record is retained separately from the exact production branch. Temporary builds, dependency copies, logs, package archives and cache directories are disposable.
