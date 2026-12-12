# Bootstrap evidence · 12 December 2026

[Plan](PLAN.md) · [Decisions](DECISIONS.md) · [Progress](PROGRESS.md) · [Input checksums](INPUTS.sha256) · [Register](FINDINGS.tsv)

## Source and certification

| Check | Observed at bootstrap |
| --- | --- |
| Primary checkout and shared Git directory | `/Users/philliphanson/Documents/Design/web/hson/hson-live` and its `.git` |
| Managed checkout | `/Users/philliphanson/.codex/worktrees/hson-c02-c07/hson-live` on `codex/hson-c02-c07`. Git linked branch at the explicit SHA, Codex attachment returned `attached`. |
| Main and all four HEADs | `df5a48a15fac45677819ef6aaae5fd89e2b80610` |
| Tree | `3ce1e1a02d9cd2653cb554a732cf8d6cf7733dc8` |
| Sole parent and tree | `f2cf3191cf21bdf0ad6dfb329dda55c5463c691e` and `7f7e819f7980c2cdfa55e2927bc48fcde488cdfe` |
| Integration | P14-M8B guarded one-commit fast-forward to local main. Reflog and integration record agree at 2026-12-12 05:47:40 UTC. Local tracking ref `91d7b62befdbcb7255e1fba1c7cdf65ee1d8af51` is 70 commits behind. No fetch. |
| Root lock SHA-256 | `70c6a2dabdfe24e5ff509187cbe6bbcf17c4717d456cfc5fe0cc83f35950b45d` |
| Editor lock SHA-256 | `a75fe0baa3602bd5494351de786e7b5a42a5acff1b008d969773c38dab75936c` |

Compared `git --no-optional-locks --no-replace-objects` tree and index listings (`ls-tree -rz` and `ls-files -v --stage -z`) with raw regular-file Git blob hashes and executable modes for all 1,893 paths in **each** checkout. All matched. Main had 80 pre-existing untracked research files. The new checkout had zero untracked files at creation. Both retained investigation directories are local, uncommitted evidence.

In the Git common directory, `integration-reports/<main-sha>/latest` selects `attempt-CGIKb4`. Scope `hson-integration-v1` passed offline with Node 22.20.0 and npm 11.7.0 on Darwin arm64. Six preparation entries plus public 2, state 1, web 2 and editor 2 each passed with exit zero and cleanup. Checked, checkout removed, named scratch checkout absent. All hashes below matched the integration and investigation records. The three M8B manifest entries also verified in primary.

| Evidence | SHA-256 |
| --- | --- |
| `receipt.json` | `839d818b52468a6046af5e12efba92157c7a2863dd6d8efdec8d0511c58afb73` |
| `run.log` | `ee82b5f4bfdb7ee3e43b0045559854f095010226442dee6de73f3938cdebaa71` |
| `local-integration.json` | `ff9f0d636a6eebb748a5ecfa03b54548dd1ccfe5560bb9693be30df76fa3ae3a` |
| M8B review | `d00c2d4183520ff00ee13c5457c50f3aa20ac6abd91b98ec338ba71757e0d358` |
| M8B manifest | `124f9ea85654318dc26724be6dbd405b5533512ffcbd2732fec17f0583588081` |

```sh
npm run check:certify -- --verify-promotion refs/heads/main df5a48a15fac45677819ef6aaae5fd89e2b80610
```

The first restricted invocation printed `Ineligible for promotion` and exited 1. The verifier creates a transient attempt lock under the shared Git directory and converts exceptions to ineligibility. The same invocation with access for the lock printed **Eligible for promotion** and exited 0. Latest pointer unchanged, no active lock left, no recertification or ref update by the verifier. This verifies only the integrated baseline.

## Recovered sources in place

Paths in [FINDINGS.tsv](FINDINGS.tsv) use the following roots. Each source line refers to the frozen report, including its own evidence and qualification limits.

| Prefix | Root relative to `~/.codex/worktrees/` | Verified contents |
| --- | --- | --- |
| R02 | [hson-r02/hson-live/project-records/hson-r02](/Users/philliphanson/.codex/worktrees/hson-r02/hson-live/project-records/hson-r02/REPORT.md) | 28 files, 194,821 bytes. Branch `codex/hson-r02`. Report, chronology, decisions, plan, progress, evidence, reproduction guide, RUNS, technical assessments, two challenge directories, direct and independent witnesses, native results. |
| C01 | [hson-c01/hson-live/project-records/hson-c01](/Users/philliphanson/.codex/worktrees/hson-c01/hson-live/project-records/hson-c01/REPORT.md) | 46 files, 316,724 bytes. Detached. Report, six ledgers, native and P14 challenges, sources and historical manifest, plan, decisions, evidence, progress and all authority, deck, distribution and native files. |

```sh
cd "$HOME/.codex/worktrees"
shasum -a 256 -c hson-c02-c07/hson-live/project-records/hson-c02-c07/INPUTS.sha256
```

All 74 entries matched. The manifest freezes the recovered bytes at intake. R02 `RUNS.json` independently matched all 12 witness hashes, two primary historical inputs and seven Deck sources. Parsed six native result rows. C01's 72 historical hashes and four practical input hashes matched. Deck was at `29780f796e95a7696b8c8ddc8e76490fef2473d7` with owner changes in `src/app2.ts` and `src/markup/parts.ts`. Preserve those working inputs. C01 `SOURCES.md` identifies three unavailable older originals for October triage, Locus and Facets. Those secondhand limits remain in force.

Use both investigations' `PROGRESS.md` for prior delegation, retries, incomplete attempts and native Goal accounting. R02 `REPRODUCE.md` and C01 `EVIDENCE.md` give execution contexts. Retained probes may assert adverse outcomes. Resolve imports against the intended build when deriving tests. C01 `distribution/archives.mjs` imports relative to a root module, so use module stdin from the isolated root if adapting it. R02 replay preparation mutates its inputs and belongs only in a disposable export. Keep the originals intact.

## Register conventions

There are 300 references, including aliases, prior decisions and positive controls. R02 contributes eight findings. C01 contributes 289 table rows (November 156, Programme 51, Native 26, Distribution 33, Deck 10 and P14 13), plus V1, V2 and N25 from prose. Keep N25 and P14-M tied to one repair. The two challenges supplement the source rows. The 31 linked cases and 35 diagnostic signatures retain their individual crosswalks in C01 `PROGRAMME.md` and `authority/types.tsv`.

C01 intake uses D1 resolved, D2 obsolete, D3 demonstrated defect, D4 concern, D5 incomplete qualification, D6 reserved decision. A route identifies where to reconcile a row. OBS and C02a–C07e refer to the [plan](PLAN.md). C08 means impact accounting only. `retain`, `superseded` and `reserved` carry historical evidence, removal and exclusions respectively. Recheck affected controls. Preserve the original fields. Complete the last two fields with outcome and evidence location or a specific reason for deferral. Split distinct outcomes within a grouped row by ID. Do not close a row on a general pass.

| Other route | Evidence or reason to carry forward |
| --- | --- |
| installed | R6 combines an authenticated production install, automatic browser, withheld acknowledgement, independent query, cached retry and single execution. Assess the available C05/C06 packed setup and identify missing conditions separately. |
| journey | One practical presenter/viewer journey, independent editable regions, grants, focus, reset, withdrawal, reopen, invalid selection and execution-time policy. Scope any deferral to missing approved route or environment. |
| example | T8 and Part P3 need the actual escaping example or obsolete token and host. Preserve uncertainty if unavailable. |
| desktop | ED-09 and tooling questions need relevant real editor, typing, recovery and source-range observations. Use an available reservation for applicable checks. No optional editor feature work. |
| M07 | PKG-05 requires the earlier exact archive or explicit supersession. A new qualified C02 VSIX has its own evidence. |
| release, platform | Separate intended release bytes, relevant compatibility and resource sampling, genuine history restoration and OS input. No publication or exhaustive matrix. |
| remote | SEC-05 lacks an authorized dated remote inventory. Local checks cannot close it. |
| worksheet | DOC-05 retains manual worksheet mapping for fragment, sequence, runtime identity and three raw whitespace cases. Preserve human verdicts. |

For each new verification attempt append the milestone, finding, revision and dirty state, inputs, command, environment, completion marker, failure or result, cleanup and evidence location. Link review findings and follow-up attempts. Keep final candidate eligibility distinct from installed and host coverage.
