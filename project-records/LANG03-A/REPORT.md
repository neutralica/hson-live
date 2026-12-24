# LANG03-A shared predicate grammar

20 December 2026

Sol independently cleared the successor below. The ordinary working-tree gate passed on its exact checkout. The handoff stops before exact certification and integration.

| Object | Identity |
| --- | --- |
| Integrated `main` | `81590d6ecc242e9e39f012589962ce40f5047923` |
| Integrated tree | `26f01718047e3af0ae45c12586b5335683a8a242` |
| Candidate branch | `candidate/LANG03-A` |
| Cleared commit | `a48b6f9faddb5851220e000e83a003491d54a1de` |
| Cleared tree | `45aa13aef3f2c6d175a1565881c7a834abd8d614` |
| First reviewed candidate | `5535d03a9618c77fcb62937cbc264033b3d6eaf7` |
| First reviewed tree | `0041b9b48b7d42e50843667c455c8fdfc15851f1` |

The starting contracts were the cross-family investigation §6, the LANG00-A and LANG02-A delivery records, Programme B's authored occurrence order, and the ED10-B producer and recovery handoff.

## Grammar, evaluation and source evidence

Both predicates take two explicit lexical references or scalar literals around `IS` inside braces. The reader reuses the governed name, path and scalar scanners. It recognizes exact quoted keys, numeric array indices, finite numbers, double-quoted strings, Booleans and null. It preserves signed zero and literal string interiors, including text resembling a reference. Containers fail scalar qualification. Present scalars of different kinds compare unequal.

- Query keeps the first qualifying candidate in authored array order. Iterator aliases shadow header locals only in the candidate expression. Header locals and member paths use the pending candidate's accepted Data relationships in LiveMap, the economical maintained program and the ordinary hosted Query continuation. A required missing value, an incompatible path or a container fails the candidate. Qualified optional references remain outside the Query predicate's required-value contract. A pick with zero matches retains the existing rejection and rollback behavior. A direct index comparison still supports indexed source evidence.
- Event applies each `when` at its authored position. Both references undergo the same lexical and native qualification. Operation-specific native reads still require a captured local. Qualified optional absence stops the suffix. An incompatible receiver or a required missing value remains a failure. A guard can read two captured locals after debounce. Earlier native controls, publication and application remain effective, and the final outgoing field still determines when a packet publishes. Legacy portable Event rows for reference-to-literal guards retain their meaning. The additional canonical two-lookup row qualifies each lookup before listener materialization.
- The former Query two-name reader, Event's separate asymmetric predicate scanner and the rich Query's duplicate pick loop were removed. Existing authored source is migrated by spelling former names explicitly. A pair of bare Boolean or null keywords which both resolve to former lexical bindings receives a migration diagnostic. This prevents the one overlapping old spelling from silently changing meaning. `^{true}` remains distinct from `true`.
- The production readers emit predicate ownership, operand sides, scalar and reference evidence, exact root and path segments, operator and delimiter roles, and empty or occupied slots. Tagged and mixed editor paths use those observations for highlighting, completion, definition navigation and structure. Formatters respect the observed boundaries. A malformed delimiter produces an occupied point without edit authority. Protected host substitutions keep their cutoff. Both findings in the first Sol review were repaired and cleared by the focused re-review. [First review](REVIEW-5535d03a.md) · [Successor clearance](REVIEW-a48b6f9f.md)

## Application specimens

The disposable Deck replay extracted `activeSlide` and its dependent `activeId` from `src/app-old.ts`, along with the actual slide data and DeckSchema. The legacy baseline and migrated candidate each admitted 18 slides, selected `title` at index 0 and `intro` at index 1, then rejected `-0` and kept `intro` installed at revision one.

```hson
<hson:query
  data:slides=?{deckData «slides»}
  num:current=?{deckState «currentSlide»}
  <pick for::ix=^{slides} where={^{ix} IS ^{current}}>
>
```

The cocktailCanon replay read all 383 records from `src/data/all-recipes.data.hson`. RID selection followed `200001` to `200002`, and a missing RID rolled back. The category literal selected the first `prep` record, RID `200000`.

```hson
<hson:query
  arr:rows=?{recipes}
  str:wanted=?{selection «RID»}
  <pick for:r=^{rows} where={^{r.RID} IS ^{wanted}}>
>
```

`<pick for:r=^{rows} where={^{r.category} IS "prep"}>` uses the same array local. The sibling application sources matched their disposable input copies byte for byte at handoff.

## Qualification

| Check | Result |
| --- | --- |
| Cleared commit ordinary gate | Exit 0. Preparation, construction and interchange, downstream types, authority and recovery, native LiveHost, Window and Worker, stock tsserver, and restricted adapter completed. |
| Cleared commit targeted reader, Query and Event tests | 65 passed. Includes LANG00-A, LANG02-A, both predicate readers, signed zero, portable Event plans, optional absence, incompatible receivers, host slots and the repaired source checkpoints. |
| First cut broader source qualification | 189 passed with two matched Schema failures. The baseline ran the original suites with 169 passes and the same two failures. The added coverage and graphics source suites account for the scope difference. |
| Native Chrome Programme B | Passed on the first cut and the cleared successor. Exercised reference-to-reference guards, earlier and later publication, interleaved controls and application, signed zero, debounce capture, and occurrence continuity. |
| Ordinary hosted participation and Part execution | 14 passed on the first cut. |
| Economical hosted release and graphics | 12 passed on the first cut. Includes three economical release scenarios and nine maintained graphics cases with continuing native elements, CSS and occurrence custody. The separate BL04 one-shot timeout reproduced on both baseline and candidate. |
| Editor built, distribution and structural suites | The new definition navigation and migrated Query highlighting cases passed. The built ED01 suite's missing `"0"` assertion matched baseline. Distribution runtime had 88 passes and the same 16 failures on each cut. The distribution local-host test passed. Structural editing had 101 passes and one matching Scratchpad failure. |
| Deferred ED10-C recovery | All 12 retained witness rows matched the exact baseline byte for byte on both cuts. |

The two inherited Schema failures are the governed definition named `A B` and the reserved interaction Schema digest pin (`743ee40c…` expected, `17584787…` observed). The supplemental `npm run check:tests` fails on the same TypeScript syntax errors in `tests/fixtures/authored-event-cases.mts` on both cuts. The BL04 timeout is at the assertion named “one-shot result accepted” and reproduced in matched isolated reruns. The historical identity pin and failing assertions remain in the tests.

## ECO measurements

Matched Darwin arm64 builds used Node 22.20.0 and the repository lockfiles. Gzip uses zlib level 9. Archive sizes came from `npm pack --offline --ignore-scripts`.

| Artifact | LANG02-A raw bytes | LANG03-A raw bytes | LANG02-A gzip bytes | LANG03-A gzip bytes |
| --- | ---: | ---: | ---: | ---: |
| Stock closed receiver | 318,135 | 318,450 | 100,541 | 100,647 |
| Ordinary hosted receiver | 837,908 | 839,025 | 250,297 | 250,669 |
| Full hosted receiver | 1,176,561 | 1,179,436 | 354,693 | 355,640 |
| Editor executable | 24,522,174 | 24,541,174 | 4,189,350 | 4,193,369 |
| TypeScript plugin executable | 21,412,066 | 21,424,769 | 3,550,878 | 3,553,925 |
| npm archive | 4,661,310 | 4,674,154 | | |
| npm unpacked | 22,321,159 | 22,383,628 | | |
| npm unpacked dist | 15,628,177 | 15,672,888 | | |

The closed receiver gained 106 gzip bytes. Its residual Query evaluator now handles member paths and exact literals without the authored source reader. The ordinary profile gained 372 gzip bytes and the full profile gained 947. The npm archive gained 12,844 bytes and ten members.

One sample performs 1,000 paired public admissions and editor observations of Deck's index Query and an existing native Event guard. Seven samples per cut alternate execution order after warmup in one process. Median time moved from 22.82 ms to 25.47 ms. Instrumented tokenizer `consume` calls moved from 479,000 to 491,000 per sample. The Query acquired six source units and is scanned twice per iteration. Both cuts emitted 21,000 Query spans and 21,000 Event spans. The counter measures tokenizer consumption. It excludes other direct string inspections, and the timings include admission and observation. These are local reader measurements for ECO. [Samples and sizes](measurements.json) · [Tokenizer counts](reader-counts.json) · [Replay](measure-and-exercise.mjs)

## Handoff

Exact certification and integration remain separate gates. LANG04-A remains queued. LANG01 Schema refinement awaits owner design decisions. Graphical VS Code qualification remains on its existing schedule. The owner drafts `docs/release-notes/current.md` and `docs/hson-events-reference.md` still contain the former bare Query specimen and asymmetric Event wording, respectively.

The foreground checkout still reports the same modified `agents.md`, modified current release notes and untracked Events reference at the confirmed integrated commit. The candidate and records refs retain the deliverables. Builds, archives, copied dependencies, disposable checkouts, browser profiles and intermediate logs are removed at handoff.
