# LANG02-A handoff

The isolated candidate is `candidate/LANG02-A` at `81590d6ecc242e9e39f012589962ce40f5047923`, tree `26f01718047e3af0ae45c12586b5335683a8a242`. Sol independently cleared this identity. [Independent review record](REVIEW.md)

Integrated `main` at entry and handoff was `748b6e151352eb411afb9d60fea5bd45a9a318b0`, tree `cf4a94e3dbf341e0fd7696b6a2e410c624cff7a0`. The implementation used the original LANG cross-family investigation, the LANG00-A implementation and remediation records, and the ED10-B R5 producer handoff and closure assessment. The owner files in the primary checkout were verified against their entry digests and Git status.

## Language and producer behavior

- Eligible Schema numeric headers, Event sends and locals, Event timing and Part connector scalar sends now accept bare non-string literals. The shared Hson scalar recognizer preserves finite values, signed zero and exact Boolean spelling. Timing retains its decimal whole-millisecond grammar and range from 1 through 2,147,483,647. Schema retains its existing numeric and length constraints. Query and Part initializers retain their established operand capabilities.
- Quoted `str` operands use one interpolation contract for a single reference and for references mixed with text. Bare whole references retain the value type. Composition scalars can be rendered as text in established presentation contexts. Native Event capture and Event occurrence locals require bare whole references. Literal sigil escaping, ordinary quoted Data strings and native attribute strings retain their roles.
- Typed Boolean sends use bare `true` and `false`. Explicit Data construction retains its braces and distinguishes null, false and omitted fields. Part writes and authored serialization preserve signed zero, string interiors, order and bare forwarding evidence. Readers reject retired source spellings during normal admission. The cutover does not migrate persisted source.
- Authoritative Event, Schema and Part observations supply scalar spans to editor consumers. Missing or rejected operands retain bounded recovery evidence without granting terminator or structured operand authority. Editor completion and Part assignment snippets emit bare scalar forms. Existing ED10-C recovery remains deferred.

## Qualification

| Check | Result |
| --- | --- |
| Ordinary `npm run check` using copied locked dependencies | Passed on the exact final candidate and the integrated baseline. |
| Focused language, Schema, Event ordering, Query, Worker and active corpus suites | 94 passed, 2 matched baseline failures across 96 tests. |
| Scoped composition, scope effects, source ownership, structured CSS and QUAD suites | All six suites passed on both cuts, including 35 Node and 35 Worker QUAD groups. |
| Part optional inputs and generated connectors | 22 Node and 22 Worker groups passed. |
| Part source completion | Passed, including forwarding and caller provenance, on the initial review cut. The production successor repaired serialization of the same bare forwarding forms. |
| Distribution editor and structural editing | 217 passed, 17 failed across 234 tests. All failing names also failed on baseline, which had 213 passed and 20 failed across 233. The three obsolete or recovered Boolean witnesses now pass under the new contract. |
| Native Chrome canonical interactions with Programme B | Passed on the final fixtures, including ordering, throttle/debounce, exact signed zero, positional values, registration lifetime and optionality. |
| Maintained graphics in headless Chrome | 9 passed on the production-identical remediation cut, including HTML/SVG attributes, CSS custom properties, rollback and continuing occurrences. |
| Dedicated editor Part diagnostic suite | Reached the same inherited failure on obsolete hash-reference wording and range. The migrated scalar, typed reference and position checks passed before that point. |

The two inherited Schema failures are the governed definition named `A B` and the unchanged interaction Schema digest pin (expected `743ee40c…`, observed `17584787…` on both cuts). The editor failures include older Event fixture expectations and the mixed Scratchpad recovery case. No historical identity pin was relaxed. The active authored corpus passed. Historical worksheet validation and the deferred graphical workbench programme are outside these focused and ordinary runs.

The qualification read Deck's actual `pointer`, `livePreview`, `colorMixer` and `graphics` templates from `src/markup/parts2.ts` and compared the admitted Part documents, Event names and rendered markup on both cuts. Only the throttle and debounce spellings in disposable strings were migrated. All four rendered the same markup. The color mixer retained `rgb(128, 128, 128)` and the native `min="0"` attribute. Deck specimen SHA-1 at entry and handoff is `86c41484ec92f71f853869e228707c85342688a4`.

## Economy

Matched builds used Darwin arm64, Node 22.20.0 and npm 11.7.0. Bundle figures are file bytes. Gzip uses level 9. The economical closed receiver was byte-identical.

| Artifact | Baseline raw | Candidate raw | Baseline gzip | Candidate gzip |
| --- | ---: | ---: | ---: | ---: |
| Closed receiver | 318,135 | 318,135 | 100,541 | 100,541 |
| Ordinary hosted receiver | 835,750 | 837,908 | 249,812 | 250,297 |
| Full hosted receiver | 1,174,462 | 1,176,561 | 354,111 | 354,693 |
| VS Code extension JavaScript | 24,516,609 | 24,522,106 | 4,188,316 | 4,189,314 |
| TypeScript plugin JavaScript | 21,407,214 | 21,412,032 | 3,550,105 | 3,550,874 |

Matched `npm pack --ignore-scripts` archives contained 3,383 members each. Archive bytes grew from 4,657,683 to 4,661,310. Unpacked bytes grew from 22,299,812 to 22,321,159, of which `dist` accounted for 15,612,224 and 15,628,177 bytes respectively. The archives were used only for measurement.

The matched reader workload covers Schema, Event, a Part connector, an executable Query and Deck's actual color mixer. Each timed sample runs 200 repetitions of five public reads and three reader observations in the same Node process with alternating order, after warming both cuts. The combined input shrank from 1,295 to 1,279 UTF-16 units. Median sample time moved from 194.78 ms to 214.08 ms and from 174.65 ms to 190.98 ms on repeat, an increase of about 9–10%. The workload includes tagged admission and serialization, so it measures a representative combined path. The timings are local samples and do not isolate lexer cost. [Raw samples](measurements.json) · [Replay script](measure.mjs)

## Custody and remaining gates

The implementation and reports are retained on separate local refs. The candidate has stop-before-certification status. The next gate, if separately authorized, is exact certification and then integration. There was no installation, publication, remote update or foreground workbench interaction. Disposable worktrees, copies, builds, archives, browser profiles and logs were removed. The original `agents.md`, release notes and untracked Events reference were preserved.
