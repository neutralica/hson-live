# QUAL01-D2 preliminary cumulative clearance

20 December 2026

The qualifying predecessor was `candidate/QUAL01-D1` at `89ebb3171ef187be5a72da0d748098e70434e0b8`, tree `dc904872ea69673619f4dae11c9f9e96718eb960`. Integrated main remains `e8d9c906386e8d7a1960017eb6b0d17b60b08605`, tree `b872c06ecc30f4ee218f34bbabfc6d9a518ae8c9`. The initial foreground status was two unstaged tracked files and one untracked file, with an empty index delta.

## Bounded executions

The exact D1 replay used a repository-backed detached clone, Node 22.20.0 on arm64 macOS, npm 11.7.0, private offline root and editor lockfile installs, and a fresh library build. The controller ran one qualification lane at a time. It kept the 240-second Compiler Watch budget and the original 540/480/620-second source/full/distribution outer budgets. The D1 supplementary 150-second attempts remain separate historical outcomes. The full family also retained its committed 180-second file timeout. The supervisor required the runner's IPC terminal, the expected file count, exit zero and process cleanup for a positive schedule. Incremental Node file terminals identify completed files when a schedule cannot pass. File credit requires an owned native terminal.

| D1 lane | Bound | Observed execution |
| --- | ---: | --- |
| Compiler Watch | 240 s | 112.440 s, exit 0, 1/1 file, 30 native results. The test completed all 29 named controls, including safe terminal failure on a modified owned compiler configuration. |
| Distribution | 620 s | 407.031 s, exit 0, 28/28 files and 318 native results, including Compiler Watch again and all 19 historical discovery paths. |
| Source | 540 s | 541.005 s including termination, no IPC terminal. 129 file passes, four file failures, one interrupted file and seven unreached files. |
| Full | 480 s | 412.624 s, exit 1, 136/140 files passed. The exact fixture successor completed **140/140 files and 2,614 native results** in 413.167 s at the same bound, with exit 0 and a clean process group. |

[Supervisor terminals](runs.json), [file inventory and terminal status](terminals.tsv), [cumulative ledger](../ledger.json).

## Failure disposition and successor

The fixture successor is `c8c7fd7d4c66abd0df201e612b9543c284157a80`, tree `8be1af834c5dcf6ad277ff5e902a141805240a61`. All eight changed files are tests or test fixtures. Sol independently inspected the complete exact diff, repeated the seven-file focused run in 4.495 seconds with all terminals positive, and cleared the bounded repairs. The exact focused runner passed seven files and 78 native results in 4.241 seconds, including 22 Optional Part groups and eight inline-style groups in each of Node and Worker.

| D1 failure | Disposition and successor evidence |
| --- | --- |
| Three Node source attachments | The inline-style, commit-publication and transition-consumer fixtures were entered without a Document. The shared adapter now supplies the Node/Worker fixture only when a Document is absent. The tests retain their original semantic assertions. The exact focused receipts report 9, 16 and 6 native results respectively. |
| Three synthetic DOM full files | The attribute test now reuses the shared namespaced Element fixture, foreign-realm CharacterData supplies an empty child list, and the runtime-scope fixture reports a null parent after detachment. The exact focused receipts report 14, 6 and 26 results and preserve the original value, namespace, custody and lifetime assertions. |
| Optional Part quoted hash | The D1-era authored contract treats quoted `"#{x?}"` as literal text. The successor asserts the rendered literal, keeps four malformed active reference negatives, and checks that structural `<hson-part #{x}/>` rejects with `HSON_PART_REFERENCE_INVALID`. |
| ARCH02 cut-6e | The committed oracle first fails at the client map revision. An observational copy reaches the masked second assumption about an old projected handle after forced fallback. A second diagnostic terminal verifies existing wire, privacy, rendered material and client-local handle behavior while measuring both disputed observations. The ledger keeps this owner dependency open. |
| Toolkit boundaries | Exact D1 repeated both retained package graph failures under a separate 240-second allowance. The TK handoff identifies the paths, output contributions and owner review required. |

The source remainder completed 8/8 in 23.323 seconds within a separate 150-second bound, with 34 native results. The headline D1 source result stays incomplete with no family IPC terminal. Its 129 positive file results and the eight remainder terminals account for 137 files on the exact predecessor. Three failing source fixtures have positive matching executions on the test-only successor. The remaining negative is cut-6e. Positive broad-source qualification stays open pending its decision and a matching aggregate terminal. The quiet D1 source run also completed the graph-mutations file within the family window. Exact D1 full qualified the Git-backed editor introspection witness.

The initial test typecheck reported 197 diagnostics with missing generated Schema fixture declarations. After the repository's `npm run build:schema-fixtures` prepared both fixtures, the exact successor passed `npm run check:tests` without a source change. The isolated real-Chrome replay passed all 15 commit-publication and six transition-consumer checks. The adapter evidence and real-native receipts apply to their respective hosts.

## Owner and external obligations

[Decision brief](DECISIONS.md) contains the actual staged operand syntax, the three reader routes, the competing portability contracts and the recommended disposition. It identifies the precise ARCH02 revision qualification dependency and the scope of the existing transport evidence. [TK handoff](TK-HANDOFF.md) specifies the four changes required in the final cumulative cut and the artifact and graphical schedules. Exact D1 workbench preflight returned exit 1 on available Code 1.151.0 at `b0a88f1ae0e77a6c2f8c67a67ff4f514ab307a97`. The required arm64 identity is Microsoft-signed Code 1.148.0 at `661626d0e72f97806550790a98fb87116c9db825`. Preflight stopped before workbench launch.

The cumulative ledger contains **104 obligations, 80 closed, 15 open, and 9 deferred**. All historical rows, predecessor cuts, execution results and deferrals are retained. All 435 original investigation rows stay byte-identical. The ledger validator and seven controls passed.

## Open ledger obligations

| ID | Owner | Clearance dependency |
| --- | --- | --- |
| `runtime.staged-typed-transport` | LiveMap Parts | Reviewed decision on public detached staged operand evidence. |
| `runtime.arch02-continuation` | ARCH02 | Owner/ARCH02 decision on newer equal projected material and old projected handle custody, plus reviewed matching cut-6e terminal. |
| `timing.broad-source` | QUAL | Owner/ARCH02 resolution and a complete exact broad source run under the existing bound. |
| `tk.build-provenance` | TK | Requires its own positive evidence on the matching artifact or host. Carry through the owning programme before applicable clearance. |
| `tk.archive-membership` | TK | Reviewed TK boundary changes/oracles and exact Node, Worker and graph terminals. |
| `tk.launcher` | TK | Requires its own positive evidence on the matching artifact or host. Carry through the owning programme before applicable clearance. |
| `tk.artifact-designation` | TK | Owner-designated release artifacts and TK provenance |
| `graphical.pin` | Editor | Signed arm64 Code 1.148.0 at 661626d0e72f97806550790a98fb87116c9db825. Installed 1.151.0 was refused. |
| `graphical.scratchpad-restart` | Editor | Separate qualified macOS desktop or session with normal startup |
| `graphical.workbench` | Editor | Pinned isolated host and development profiles |
| `archive.installed-npm` | TK | TK archive identity and isolated nested install |
| `archive.installed-vsix` | TK | TK archive identity, signed pinned host, and isolated install profiles |
| `resource.periodic` | ECO | Periodic/relevant-change scope and controlled resource environment |
| `extended.gate` | QUAL01-D | Repair confirmed supported defects and run the full QUAL01-D extended schedule on the final cumulative candidate. |
| `tk.vsix-payload-membership` | TK | Validate the full expected payload set and reject nested private sidecars before archive authority. TK found three extra sidecars and 124 matching common members. A clean archive inspection only qualifies its own members. |

## Remaining clearance schedule

1. Obtain the owner's dispositions for [staged operand authority and ARCH02](DECISIONS.md). Preserve a source-authored positive and detached-graph controls across delivery routes. For ARCH02, verify the accepted policy under equal projected material and a newer authority cut, unchanged revision reconnect, changed grant or projection, revocation or expiry, replacement and retry. Preserve the positive wire revision, scope, authorized mutation and retirement controls independently. Once the committed cut-6e oracle has the reviewed disposition, rerun it directly, then rerun the complete broad source schedule with its existing 540-second bound and report any bounded tail separately.
2. Obtain and independently review the four [TK changes](TK-HANDOFF.md#required-in-the-final-cumulative-cut) and any adopted owner-directed implementations or fixture changes. Incorporate their exact changes into the final cumulative source cut. Reconcile any failed or interrupted broad family and replay the affected source, full, distribution, Compiler Watch, and editor distribution or launcher witnesses at their existing applicable bounds.
3. Freeze the cumulative commit and tree. On a quiet, repository-backed disposable checkout, run one full committed `npm run check:extended` plan with its existing stage bounds, owned-process cleanup and native positive completions. Retain the fail-fast frontier and unreached tail if a stage fails. Re-run only identified bounded failures to diagnose them, retain the first attempt, and qualify any reviewed successor under the required plan.
4. Finish the [graphical development, durable Scratchpad, exact npm and exact VSIX schedules](TK-HANDOFF.md#remaining-schedules). The eligible host and TK provenance are independent prerequisites. Use reviewed, immutable archive bytes built from the final cut and keep per-profile and per-artifact positive receipts.
5. Finish controlled resource and compatibility qualification on the repository's relevant-change and periodic schedules. The tracked families are `echo-http-retry.test.mts`, `ssr-bootstrap-codec-memory.test.mts`, `hson-schema-composition-recursion.full.test.mts`, `hson-serializer.full.test.mts`, `json-ingress.full.test.mts` and `ssr-bootstrap-codec-memory-near-limit.full.test.mts`. Use the `resource` and `resource-full` selections. Preserve the affected engine and version matrices, and repeat the D1 isolated required and optional receiver comparison with matched builds and workloads before interpreting its reported timing signal.
6. Obtain separately authorized exact ordinary certification for the final reviewed SHA with `npm run check:certify -- <sha>`. Check the positive four-part receipt and exact eligibility with `--verify-promotion` at the authorized boundary. Promotion and main integration require their own authorization and guarded revalidation. Any remote push or publication remains separately owner-authorized.

The nine ledger deferrals retain their recorded owners and dependencies. Programme clearance additionally requires disposition of every open obligation and the final exact certification receipt. [Ledger](../ledger.json), [validation policy](../../../docs/tooling-validation.txt).
