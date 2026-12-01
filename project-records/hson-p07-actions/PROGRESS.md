# P07 Application Actions progress

| Field | Readiness checkpoint |
| --- | --- |
| Status | Application catalog and authority cutover implemented and independently reviewed. The isolated Deck journey passed against the candidate package. The accepted checkpoint is subject to the exact-commit certificate in the Git common directory. |
| Branch | `codex/hson-p07-actions` |
| Managed worktree | `/Users/philliphanson/.codex/worktrees/hson-p07-actions/hson-live` |
| Starting commit | `96f25fc8e20a8f8570b4d701ceab4a9bcaaaa64f` |
| Starting tree | `0a615a4311c57ef795478d08605c487cdc18217f` |
| Integrated source | Clean local `main` on the same commit at readiness inspection. The recorded `origin/main` tracking ref was `2f53ef14faa91be2ac092b1f58739aacd653f13d`. |
| Current records | `PLAN.md`, `PROGRESS.md` and `EVIDENCE.md` in the managed branch's project record directory. |

## Reconciliation

- P02 and P03 have their intended correctness controls on the integrated tree. The completed bounded P04 package and live-browser evidence uses the exact baseline archive. P06-B and the selected dependency maintenance landed. P06-A retains `htmlparser2` 10.0.0 because the v11 candidate changes ingress behavior. P06-C/D were declined. These dispositions supply the P07 source baseline without reopening those projects.
- The P07 authority, local/browser Action, LiveHost, Echo, continuation and Scout implementation paths are unchanged from the preparation pin. The combined changes affect Schema/Part and SSR evidence, packaging and tests. Keep the existing behavioral and migration findings, with baselines and host/package evidence updated as recorded.
- No demonstrated integration blocker remains at this source pin. The owner resolved D1–D7 and approved implementation. The native host controls and any concrete escalation under D3 remain operational gates. Scoped sandbox access is needed for shared Git writes and native loopback. A separate graphical reservation and unlocked console are needed when live validation starts.

## Implementation checkpoints

- Native Chrome and strict installed VS Code controls passed before production edits. The supported-consumer audit found no writable-Document restriction requiring the old mixed policy. Deck's projection grants no remote Document writes.
- The Application now captures the catalog and exact per-invocation arguments. The Locus FIFO handles governed reads, execution and writes. Focused runtime and package checks cover the cutover, Session eligibility, surviving standalone Loci and the unchanged local Action surfaces.
- Independent runtime review approved the cumulative repair candidate after 115 native results across six focused suites. The repairs cover inherited policy capture, detached implicit Session revocation, reattachment during asynchronous policy, and opaque handler failures. The migrated witnesses cover Event disclosure with a writable-Document grant and atomic checkpoint recovery. Strict source, entrypoint and fixture type checks passed along with the packed declaration and public surface controls.
- The first exact check exposed an ES2022 editor type error in Application shutdown tracking. The focused repair uses the same standard Promise construction as LiveHost's authority registry. Both editor TypeScript projects and the packed declaration and Application tests passed on the repaired source. Independent re-review also verified disposal with the newer Promise helper disabled.
- The first exact check also reproduced a TypeScript overload diagnostic crash when malformed inherited config sent the packed Schema watcher into fallback source discovery. The CLI now reports the invalid config and withdraws proof before semantic analysis. All 29 watcher controls passed after repair, including config-only recovery. Independent review verified that valid configuration keeps its existing analysis.
- The first exact checkout ran all 72 phases with 69 passing. The third repair updated the native Event witness for two policy checks per executed Action, one for a cached retry, and zero for invalid arguments. The complete installed Chrome fixture passed after independent review. Deck passed against the corrected package recorded in [EVIDENCE.md](EVIDENCE.md#isolated-deck-browser-acceptance).
- The reviewed production diff across 27 `src` files has 765 additions and 784 deletions, a net reduction of 19 lines. The 55-line governed context module consists chiefly of moved read and stage facade behavior. The deleted paths include the Locus executable registry, startup and recovery Action configuration, registration and trigger, the standalone custom dispatcher, and an unused ephemeral admission route. The trusted `locus.dispatchAction` surface is restricted to built-in Document operations.

## Execution workflow

Read [PLAN.md](PLAN.md) and [EVIDENCE.md](EVIDENCE.md), reconcile the branch and owner decision table, and check for active builds or graphical validation before starting. Keep the owner checkout, Deck linkage and other worktrees untouched. Use fresh branch-owned outputs and the existing exact-commit validator. Report the accepted commit, receipt and cleanup at each authorized checkpoint.
