# P10 evidence

## Baseline

- Main and HEAD `df771cc469106a01ff5012b6a872b577d301d5b4`, tree `4d406e9f2647cdb97e41b8c7e527fb6c22a05406`. Clean index and working tree.
- The locked-console receipt is `validation-reports/2026-12-05T00-39-00.835Z-wrRnVz/certification.json` under the Git common directory.
- [Preparation I](../../audit-reports/p10-architectural-preparation-i/06-unified-findings.md)
- [R01 architecture](../../audit-reports/r01-integrated-review/01-architecture.md) and [footprint methodology](../../audit-reports/r01-integrated-review/05-quantitative-footprint.md)
- [P07 authority and Action evidence](../hson-p07-actions/EVIDENCE.md) and [P08/P09 continuity and restoration evidence](../hson-p08-p09-implementation/EVIDENCE.md)

The baseline receipt records 72 of 72 passing phases and removal of its certification checkout. No P10 full certificate was requested or run.

## Milestone 1 dependency evidence

- The named graph registry in `livemap.library` owns installed identities and application bindings. It has no stylesheet implementation import. Public selection, path facades and the staged writer read local bindings and the graph revision. Their ordinary paths no longer call `hostedRegistry` or `hostedPosition`.
- The Data installer receives an issued, single-use qualification that owns an exact root, fixed mode, projected overlay and authentic governing Schema. The public Data receiver and ordinary Data topology admission use that qualification and the existing engine. The legacy raw registry seam enters the same installer through a different input and cannot promote extra Part witnesses.
- `livemap.data-planner` supplies editing to the existing aggregate controller. It consumes owned ordered values, edits the current candidate and returns exact semantic effects. Its value imports avoid the hosted transport codec and source authoring. Runtime Data and Schema handle readers no longer import their authoring classes. Wire registry creation reads the authentic in-process compiled identity, and portable ingress still verifies source.
- A standalone edit with no exact-history opt-in leaves hosted commit evidence absent. Locus managed acceptance still constructs and bounds its representation before installation. The temporary exact-history and detached receiving paths can still explicitly request evidence. Standalone portable capture and topology descriptions still use their existing portable encoding.

An esbuild 0.28.2 source comparison used browser ES2022 ESM, minification, tree shaking, no legal comments, positive emitted input contributions and gzip level 9. These are single-output source bundles using the same runtime-supplied consumer expressions for each baseline/candidate pair. Installed-package activated closure certification remains a later milestone.

| Source workload | Baseline positive inputs / gzip bytes | Candidate positive inputs / gzip bytes |
| --- | ---: | ---: |
| Installed Data Schema evaluator via `validate_hson_schema_data` | 81 / 127,912 | 13 / 5,225 |
| Private Data qualification and consumption | — | 30 / 18,199 |
| Shared Data planning and instruction lowering | — | 24 / 9,381 |
| Public Data map and path set | 208 / 276,626 | 213 / 277,721 |
| Public editable Document and attribute set | 208 / 276,636 | 213 / 277,731 |

The isolated Data modules have no positive contribution from the HSON tokenizer, authored Schema compiler, portable Schema compiler, css-tree, Document composition, browser realization or LiveMap hosted and transport codecs. The public Data and Document workloads retain those contributors. Their common synchronous facade still supports source, authored topology, Document operations and portable and hosted capabilities. The public Data probe grew by 1,095 gzip bytes in this slice. It provides no public footprint reduction claim.

## Verification and review

- Implementation candidate `72cd32c96616a887f7c6c70a820778244b1b77cb`, tree `88f50c48caed1f6f975b282e3fb7018d09392ea4`. Its production source is identical to the built and packed checkpoint `8f1246529b031ec082cc355f0a9012c2051456b9`, tree `b1f19817b2d26bad12e597d30f98fcad024e4ddf`. The last commit changes one authored Event fixture. The later records commit adds this report.
- Six [Data foundation controls](../../tests/livemap-canonical-data-foundation.test.mts) cover public construction and navigation with Web Crypto absent, no eager interaction state, exact order and signed zero, genuine Schema reuse, candidate-relative edits, retained and retired handles, watches and atomic rejection. The same 9 MiB scalar transition accepts locally and rejects in Locus before its revision or observer changes because the wire envelope exceeds 16 MiB. The 100,000-operation check stays in hosted representation code.
- The official build, Schema fixture build, source check, public and Worker entrypoint declarations, and test type check passed on the production checkpoint. The npm pack consumer used the packed package directory and the repository dependency installation. Node 22.20.0 confirmed root/subpath runtime identity and the crypto-free Data write. The temporary tarball had SHA-256 `25cbccec4470ada05973a5816a98c733e0d9771057aadfd901b5363493f8fdf6`.
- Focused suites passed for Data ownership, graph reads, ordered setters, runtime identity and ABA prevention, issued QUIDs, Schema, observation, Locus acceptance and no-ops, P08/P09 semantic save and restore, Action routing, Echo progress and receiving, scoped topology, scoped effects, Document QUAD identity and composition, Parts, and authored Events. The final Parts run passed 97 groups in each of Node and Worker. Projected registry reuse passed seven groups in each runtime, with two first-use compilations for two portable bindings and zero cached recompilations. The graph-mutation checkpoint passed 144 Node cases and the Worker parity assertion. A separate 120-second capped rerun timed out, so it does not supply an exact-final parity receipt. No full browser or 72-phase certification was run for this milestone.
- Independent review found stale registry publication, overwritten interaction state during reentrant lazy initialization, inherited serialization changing a registry digest, and reentrant Web Crypto issuance returning a stale authority position. The fixes fence publication, preserve accepted inner state and the original digest bytes, and separate authority replacement from lazy issuance. Regression runs also caught internal forwarding exports surviving declaration emit, inadvertent trust of Parts witnesses at raw ingress, and the local loss of a fixed Parts Schema check previously supplied by the wire registry. The repaired declaration, Parts and scoped suites passed. Review closed through the production checkpoint, with the final authored Event fixture verified separately.
- The temporary build, packaged consumer, dependency links, test logs and source probes were disposable. The managed P10 worktree is retained for owner review and continued implementation, about 29 MiB of project source. The owner checkout and local main remain at the approved baseline. There was no remote push or main integration.

## Milestone 2 candidate and independent review

- Starting managed commit `eabd30c1d4174943504b39990f9673bf29541fd0`, tree `892a5927e06ea93b1894542211fdbc898db05c44`. It is a records-only child of `72cd32c96616a887f7c6c70a820778244b1b77cb`, tree `88f50c48caed1f6f975b282e3fb7018d09392ea4`. The starting index and working tree were clean.
- Milestone 1 independent follow-up closed through `8f124652`. That checkpoint includes the final lazy initialization, registry publication and authority issuance fixes. The production source comparison against `72cd32c9` was empty. The final authored Event fixture passed separately.
- Milestone 2 implementation candidate `77331e691e79f713eee1bec34385ef145c3eae3f`, tree `6b512d0c4b58be709025a46775f69da15883191f`. Independent review of `c48bcb09` reproduced two regressions. A later root getter could mutate a previously supplied Document before capture. A portable receiver could normalize a source carrier and validate supplied coordinates against the changed root. The repair captures exact roots and QUAD/scoped evidence before subsequent getter access and enforces canonical root coordinates at portable qualification. The reviewer rechecked the exact repair, including both flat and explicitly empty scoped variants and current-cut restoration. The reviewer’s focused Node, Worker and Schema run passed 46/46 TAP tests and found no remaining blocking issue.
- The test type check also caught six Editor imports pointing at the former locations of the two moved QUAD authoring helpers. Their imports now point at the authoring module. Source and Editor behavior remain covered by the focused checks below.

## Qualified installation and atomicity

- `livemap.document-material` owns a completed, connector-free canonical root, fixed Document mode, authentic governing Schema, flat or scoped associations, and validated CSS correspondence. A private single-use qualification prevents callers from forging or reusing an installation receipt. Portable admission rejects generated QUID claims. Explicitly empty scopes remain distinguishable from flat Documents.
- The canonical registry validates initial Event subjects against its Document bindings and binds destination identities, scopes and CSS with the same machinery used by topology additions and scoped current-cut replacement. Existing runtime identity fences and the acceptance controller still own installation. The fresh receiver uses fresh identities.
- The authored adapter owns completion and lowering of authored Part operands. The installed planner runs ordinary canonical edits without that adapter. Canonical QUAD lookup, Document validity, stylesheet correspondence and stylesheet ownership remain runtime responsibilities.
- The two-occurrence fixture runs in Node and Worker. One deletion retires the left retained handle and CSS contribution. The right handle preserves its QUID and occurrence lifetime as its logical path moves from `[1,0,1]` to `[1,0,0]`. Its Event preserves its descriptor ID and moves to the same surviving subject’s canonical path. Revision changes from 0 to 1 and the sole commit observer sees the coherent final state. The deleted occurrence’s QUID remains issued.
- The failed ordered batch deletes the first occurrence, stages a valid Data write and then fails a later Data Schema check. The original Data, Document and interaction roots, overlays, active handles, subject paths, scope/occurrence state, ordered CSS, Event descriptors and issued ledger are preserved. The revision stays at 0 and no commit observer fires. [Primary fixture](../../tests/fixtures/livemap-qualified-document-cases.mts)

## Milestone 2 dependency evidence

Matched `eabd30c1` and `77331e69` source probes use the same esbuild 0.28.2 settings as Milestone 1. The first number counts positive emitted input contributions. Minified and gzip 9 values are bytes.

| Workload | Starting inputs / minified / gzip | Milestone 2 inputs / minified / gzip |
| --- | ---: | ---: |
| Public Data map and path set | 213 / 950,586 / 277,721 | 219 / 953,127 / 278,534 |
| Public editable Document and attribute set | 213 / 950,611 / 277,731 | 219 / 953,152 / 278,544 |
| Private canonical registry | 178 / 854,564 / 247,203 | 177 / 817,388 / 235,230 |
| Private scoped Document operation planner | 128 / 588,960 / 172,150 | 53 / 119,337 / 35,584 |
| Private Document qualification and consumption | — | 60 / 318,881 / 92,867 |
| Existing assembled Echo composition adapter | 208 / 939,376 / 272,114 | 214 / 941,586 / 272,809 |

- The registry output loses the Document composer, authored completion and scoped stylesheet authoring. The scoped planner output also loses css-tree, source tokenization and the authored Schema compiler. The Document qualification workload retains css-tree for canonical stylesheet and CSS subject validation. Its positive inputs exclude the composer, authored completion, HSON tokenizer, authored Schema compiler and hosted codecs.
- The whole registry still activates the tokenizer and authored Event parsing through `livemap.parts` and `part-definition` for governed Part collections. The authored Schema compiler and hosted codecs also remain linked. Runtime Document shape/CSS validation still needs browser-realization checks that run without a DOM. These are remaining closure dependencies alongside the narrower runtime capability paths.
- The public Data workload grows by 813 gzip bytes at this checkpoint. The mixed constructor and topology surface link from the LiveMap subpath through `livemap.facade` to `livemap.libraries`, then to Document authoring, structured CSS, Events, Schema and hosted code. The assembled Echo adapter still shares `livemap.libraries`. These are source closure measurements. The packed consumer exercises actual exports, and the complete matched installed-package activation measurements remain planned for Milestone 5.
- The packed candidate's `hson-live/livemap` entrypoint yields 219 positive inputs for each workload. Data measures 953,138 minified and 278,479 gzip bytes. Document measures 953,163 minified and 278,489 gzip bytes. Both include the composer, authored adapter, tokenizer, Schema compiler, css-tree and hosted code. These are candidate-only package measurements. Use the matched source table for before/after comparisons.

## Milestone 2 focused verification

- The exact repaired source passes the new fixture's four Node cases and the Worker parity control. Independent authority controls pass governed same-batch Parts, atomic rejection of invalid scoped topology, Echo current replacement with local state retained, and connected scoped effects across separate receivers. The reviewer also confirmed a same-name CSS getter cannot alter the captured root.
- The official production build, source check, test type check and public/Worker entrypoint declarations passed. The focused Editor structural editing run passed 90/90 TAP tests. The packed Node 22.20.0 smoke test confirms root and LiveMap subpath runtime identity, signed zero and a synchronous Data write with Web Crypto unavailable, and public authored Document selection/editing. Package SHA-256 `3720be343166399a31de3fc6b6e3ad37ae1d00b374d444767e12d8929f9a3bab`.
- Native Chrome parser-closure and Document CSS/CssMap without JavaScript checks both passed. Full 72-phase certification remains the final P10 integration gate.
- Six additional focused suites passed on the repaired production build. They cover Document installation, exact setter ordering, scoped preparation and canonical activation, plus governed Part collections (97 Node and 97 Worker groups) and scoped hosting (24 Node and 24 Worker groups plus process restart). The prior review checkpoint also passed authored Event Worker execution, authority acceptance and projected registry reuse. Those three suites ran before the final admission repairs.
- The repaired source regression run passed 31/31 TAP entries. It includes all six Data foundation controls, exact-node admission, standalone Document runtime identity, Schema, interaction paths and Locus semantic save. Node and Worker agree on Document composition (106 cases each), QUAD (52 each), scoped composition (72 each), scoped effects (56 each), Locus topology (10 each), and Echo fresh initialization (13 each), current-cut reconciliation (126 each) and connected replay (57 each).
- The managed worktree is the retained project checkout for owner review and continuing P10 work, about 29 MiB. Disposable builds, probes, package copies, browser profiles, test logs and review checkouts were removed. Main is clean at `df771cc4`. The Milestone 2 implementation is confined to the managed local branch.
