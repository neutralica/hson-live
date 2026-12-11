# P13 fourth-wave combined qualification

The combined branch is `codex/hson-p13-wave4-combined`. Its custody starts at the integrated third wave. The exact ordinary certificate and the current branch tip identify the delivery endpoint. The reviewed production endpoint is `41ff0726775291d496d72c37d70b69c7108cae0a`, tree `4b708779eee30ffa7f58098651280900c5eac566`. The supplemental test endpoint is `d96796122da106eee669e2c320af3d1b75364622`, tree `a141cc190c42f8aea84c8318d5bad8dd31f9f801`.

| Input | Commit | Tree | Verified ordinary receipt |
| --- | --- | --- | --- |
| Integrated main | `e7560b97b06487ba38b24b80b9a1121b3e0540e0` | `7ab9248e63da7ab2bba4774abc6e0386375355ef` | Baseline |
| M4 | `2aff4fdff7a1c422315a3058c6b842726dcbfdbc` | `b87c5d107538c0ad7a0b3bc74935581b3cdbbd4f` | `MlwoJK` |
| M6 | `fc0275baa55ebb1b9623e84a60d6b8fb81582993` | `30a5a7acae0b6a31e5fe56d8e6357f6048cd0f21` | `I7ZYLZ` |
| M7-B | `974f804870f136e18b7e3d9537f9587d5a640975` | `ead760e7050e81dbe258b3857e4d379562a2c252` | `n5jXfU` |

The candidate worktrees had clean tracked state and each input receipt verified against its exact branch and commit. The original candidates and their records retain their original custody. [M4 retirement](../hson-p13-m4/RETIREMENT.md), [M6 qualification and review](../hson-p13-m6/QUALIFICATION.md), [M7-B qualification and review](../hson-p13-m7b/QUALIFICATION.md)

## Reconciliation and independent review

- M4 is an ancestor of the combined branch. M6 was replayed as `785e486e` with the stable patch ID `45e346c1eb333d26227775cec3f3800fd696df9d` on both endpoints. There was no M4 and M6 source overlap.
- M7-B was replayed as `599d68cd345ce44137c5df78631889aa85009dab`. Fourteen of its sixteen changed paths retained identical changed lines after normalizing unified diff coordinates. The two reconciled files were `continue-hosted-document.ts` and `locus.aggregate.authority.ts`. The M4 overlap reached the native-placement witness, continuation, and LiveMap internals. M6 and M7-B both touched authority and Session custody. The combined Session establishment checks the original issuing entry and requested binding across awaits. Native withdrawal captures one exact owner, preserves M4 attachment custody, and makes one qualified automatic retry after M7-B retirement.
- The independent reviewer reproduced ordinary registry shutdown revoking an already admitted Action and a separate microtask gap after the work-drain observer. The repairs fence new acquisition, retain admitted Action and mutation holds through terminal recording, and check zero outstanding work and dispose in the same JavaScript turn. A real HTTP witness checks a held running turn, an obsolete queued turn, an independent peer, replacement instance receipt isolation, and the shutdown cutoff. Independent adversarial probes separately checked one microtask before the cutoff and two after it.
- The same review accepted exact production `41ff0726` after the drain corrections, native root custody checks through withdrawal, and the qualified fresh recovery path. The production diff was whitespace-clean and had no Mirror implementation or package exports. The supplemental migration used real staged/standalone ownership and direct attachment. The historical inventory below records remaining test migration and separate distribution baseline issues.

## Shared authority and binding custody

| Witness | Observed qualification |
| --- | --- |
| LiveHost ordinary independent counter journeys | Requests select independent issuing authorities. Full visits obtain new state. Recovery within grace keeps the same Session and exact issuer. Closing and releasing one recipient leaves its peer usable. |
| Held Action, queued Action, and binding retirement on a finite ordinary issuer | A retirement queued behind the admitted running turn fails while the applicable binding claim is held. Session termination and lost egress leave admitted work held until terminal recording. Registry eviction remains busy. The authorized executing turn completes. The obsolete queued turn fails and cannot earn execution on replacement material. Both terminal receipts appear at the original issuer. A replacement instance starts fresh and the peer still renders its own value. |
| Ordinary host and application close | Shutdown drains qualified work through terminal receipts. A turn issued beyond the exact zero-hold cutoff is rejected during selection. The pinned co-resident maintained Deck can accept admitted work during drain. |
| Unit and real Chrome canonical retirement | Candidate dependency closure blocks invalid retirement. Exact Library and Query lifetime, same-name readmission, stale participation, recipient-specific CSS/Event withdrawal, local ownership, pinned maintenance and authorized release retry were exercised. |
| Registry and recovery | The exact entry, incarnation, and eviction generations fence stale timers and reattachment. Request-to-Session handoff retains residency across establishment. HTTP completion and HTTP/2 coverage separately qualify delivery. |

## Native and ordinary hosted qualification

The shipped ordinary bootstrap runs directly against the accepted Document. Fresh, mounted and SSR-adopted LiveTrees share one class. The issued attachment owner alone exposes disposal authority. Descendants and aliases retain qualified subject access. Replacement expires obsolete subjects and `currentRoot()` resolves the new current subject through the owner. Native realization can fail at a different position from accepted semantics. The continuing explicit SSR path returns `{ tree, echo }`.

The focused authority, retirement and HTTP run passed 19 top-level tests. Chrome placement exercised exact correspondence, same-path replacement, sparse handles, wrong realm, compensation, reentrant publication, recovery, joint CSS and Events failure, and read withdrawal with release retry. The receiving counter observed 18 canonical nodes, 10 native nodes with 10 exact correspondences, and one sparse identity. On forced failure it observed realized revision 1 and receiver revision 2 while the DOM still read `1`. Standalone clone, graft, native placement and exact-subject bulk resource teardown passed in the affected scope. The portable native SSR runner passed all 21 JavaScript adoption cases and the JavaScript-disabled CSS cases.

## Extended command and deadline

`npm run check:extended` completed all required commands in the controlled run. Total elapsed time was 280.44 seconds. The deadline remains 240 seconds per child command. The 16-file library and compiler-watch command took 149.585 seconds, and its compiler-watch fixture reported all 30 outcomes and a completed watcher. In an earlier monitored run, the same command took 159.735 seconds. That earlier bundled run exited later on a newly added native identity assertion. The assertion was corrected to account for an independent hosted peer already in the same runtime. It was not a timeout.

The controlled serial samples showed active TypeScript compiler processes and successful process teardown. The candidate fits the per-command deadline twice. The timed M6 and M7-B attempts lack corresponding process profiles, so the historic cause remains undetermined. The evidence does not identify a permanent watch lifecycle fault or a workload that necessarily exceeds its budget. Scheduling or competing workload can be investigated if the original failure recurs. No deadline, witness or completion check changed.

[Historical disposition and outstanding cases](RETIREMENT.md), [cumulative LOC census](../hson-p13-wave3-combined/CENSUS.md), [raw matched transfer](TRANSFER.json)

Independent follow-up review covered the exact supplemental test diff. It found a mismatched fake DOM parent assignment and two opportunities to make the native assertion precise. The correction uses native null parentage, names the H3 state-only witness for its canonical guarantee, and asserts exact Element identity across the H5 Data-only Action and a native attribute after a governed edit. The production review and shipped asset apply unchanged.
