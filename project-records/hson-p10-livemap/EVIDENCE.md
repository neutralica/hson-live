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

## Milestone 3 candidate and review

- The managed branch started at `0a31f4c2c905ec04452ab46bd4d8ea912d28bd10`, tree `75121f93aef49951d24df1786f853244a1a70e47`. It is a records-only child of `77331e691e79f713eee1bec34385ef145c3eae3f`, tree `6b512d0c4b58be709025a46775f69da15883191f`. Main and the working indexes were clean.
- The reviewed production candidate is `550faeebedfe198f26c77c2ad9b648fd8465fa21`, tree `5c5cf9f8c3927a304afaddb2e8a41ae51a683abf`. Independent reviewers reproduced three regressions on `7dd1088e`. Scoped CSS publication could retain the unowned submitted instruction and lose established selector normalization. Source lowering could discard misplaced metadata before original operand qualification. Cached scoped publication could derive its operation sequence from an ambient JSON transformation. The repair publishes owned normalized CSS, qualifies raw authored operands in their actual candidate slots and separates owned scoped effects from bounded serialization. Both reviews closed their production scope on `550faeeb`.
- The Document reviewer passed 13 focused test entries, including 72 scoped-composition and 56 scoped-effect cases in each of Node and Worker. The authority reviewer passed nine focused suites, including 50 scoped-preparation and 57 independent Echo replay groups in each runtime. Their controls also exercised reserved management grants, awaited FIFO behavior, hidden and visible successors, equal effects, coherent reentry and native identity.
- H3B had a pre-existing fixture setup defect. Its raw flat senders initialized protocol identity without explicitly opting into the exact-history evidence used by those assertions. The same failure reproduced on the starting commit. The fixture now requests the existing opt-in, and all 30 Node and 30 Worker groups passed. Other historical receiving assertions compare admitted semantic operations and exact projected values rather than expecting the receiver to produce an additional sender envelope.

## Transition and publication boundaries

- Direct Document authoring captures an owned instruction and enters the same candidate planner as staged edits. It no longer creates a speculative aggregate Document candidate before authored expansion. Direct CSS uses the same aggregate candidate and acceptance as staged CSS. Local scoped/flat edits retain structural, Schema, path, occurrence, CSS and Event validation. They avoid hosted fingerprints and portable graph-operation evidence unless a scoped publication or authenticated receiving path needs them.
- Semantic operations retain submitted indices and exact projected values for the existing controller. Echo converts received wire operations into private instructions and independently compares previous value, resulting value and complete operation evidence. Parts retain their whole-candidate admission. Flat and scoped received operations keep their owner, generation, attachment and revision fences plus complete companion verification.
- Locus builds the bounded authority envelope from a pending transition within the existing FIFO, then builds the appropriate portable authority-wide representation before reserving acceptance. The same checked representation serves all recipients. The interaction before/after witness spans installation only as needed. Recipient visibility, frame overflow, sink failure and recovery remain per-feed behavior after acceptance.
- Pending publication closures are released when the transition is accepted, rejected or discarded. Commit-positioned Document roots remain available through the observation wave, including reentrant updates. Data watches and feeds retain delivery-time reads. Native identity reservations remain pre-install requirements where applicable. Realization and observer failures retain their established post-install handling.

## Milestone 3 measurements

Matched browser ES2022 ESM source probes used esbuild 0.28.2, minification, tree shaking, no legal comments and gzip level 9. The same workload expressions reproduce the Milestone 2 baseline.

| Workload | Milestone 2 inputs / gzip bytes | Milestone 3 inputs / gzip bytes |
| --- | ---: | ---: |
| Public Data path edit | 219 / 278,534 | 219 / 278,486 |
| Public editable Document | 219 / 278,544 | 219 / 278,497 |
| Private canonical registry | 177 / 235,230 | 177 / 235,138 |
| Assembled Echo composition adapter | 214 / 272,809 | 214 / 272,775 |

A matched instrumented build counted calls at the codec function entries after construction. The standalone styled Event-bearing occurrence deletion went from one scoped effect capture and nine exact graph value encodings to zero of each. For one scoped Locus deletion with two grant projections, authority-wide scoped encodings fell from three to one. For a Data set with two projections, authority-wide ordinary encodings fell from two to one. The Locus envelope was built once in each hosted workload. The mixed public route still activates the Document composer and hosted codecs. These counts describe the measured workloads. Installed-package closure comparison remains part of final P10 verification.

## Milestone 3 focused verification

- The candidate's fixture checkpoint is `0b7f9b64d67a07179cea7ead017f08ff0ea56bba`, tree `275317accd1899c653a8447a571af70e5d306ac6`. Its only changes after independent production review are two fixtures. The semantic checks compare the accepted Library identity, operation, exact Data effect and authority position with the admitted input.
- The repaired local run passed 23/23 TAP entries, including the four transition-consumer controls, the two-occurrence fixture in Node and Worker, exact-node, scoped composition/effects, Data foundation, local/native identity, Document atomic reconciliation and replacement effects. The 9 MiB Data write succeeds standalone and fails authoritative preflight before installation or notification. A smaller subsequent Locus write succeeds.
- Chrome passed hosted continuation and current-cut replacement for flat and scoped Documents, including revocation and reconnect. Chrome also passed receiving handoff with four aborting preflights per case and zero mutations, plus Document CSS reconciliation. The official build, Schema fixture build, source/type checks and public/Worker declarations passed.
- Node 22.20.0 loaded the packed root and LiveMap subpath with shared runtime identity. The installed package passed signed zero and Data writing without Web Crypto, Document attribute editing and a changed Locus stage. The tarball SHA-256 is `779b25d817a58c10866a652c68bce42c0693326d2ad5db85c32886aa9de7dd13`.
- The repaired hosted run passed 17/17 TAP entries, including finite Action settlement and retry, governed FIFO, recipient overflow, scoped preparation, projection, native continuation and hidden progress. Echo ran 13 fresh-installation, 126 reconciliation and 57 connected scoped replay groups in each of Node and Worker. Scoped Locus preparation passed 50 cases in each runtime.
- The production-build checks passed Part collections (97 Node and 97 Worker groups), scoped hosting (24 Node and 24 Worker groups), and projected Schema registry reuse (7 Node and 7 Worker groups, with no repeated admission at steady state).
- Independent static review closed the two-fixture delta at `0b7f9b64`. The tests preserve exact revision and authority fences, ordered operation and Library identity, projected values, byte-preservation and rejection assertions. The final fixture type check passed.
- The independent graph-mutation matrix passed 144 cases in Node and the same 144 in Worker. It covers exact Data, temporary Schema failure, submitted-index provenance, equal-value identity effects, scoped/flat receiving, stale or forged input, and observer/authority reentry. Document capability parity also passed in Node and Worker.
- Full 72-phase certification remains the final P10 integration gate. The local branch contains the implementation, fixtures and records. Main is clean at `df771cc4`. The managed worktree is retained for the next P10 milestone and disposable tests, builds, packages, profiles and probes were removed.

## Milestone 4

The managed implementation candidate is `e16f10f45ffb7c68c61200729eee5bd69da44be7`, tree `578e1bb440e031a7e0a3176952dd66229a24ff33`. Its starting tip `d72694b361959ff9a2c30ab3145bb41ff41b69a1` is the records-only child of the independently reviewed Milestone 3 implementation `0b7f9b64d67a07179cea7ead017f08ff0ea56bba`. Main remained at `df771cc469106a01ff5012b6a872b577d301d5b4`.

### Removed and retained contracts

- The production diff removes 837 lines and adds 83 across 12 source modules. It removes no complete source module. Deleted the public LiveMap-subpath `HostedLiveMapSnapshot`, exact aggregate capture, rewind and replay, their identity and provenance records, full-object proof serialization, the original-object snapshot/commit decoders, and the exact-history activation switch.
- Removed the full-before/after aggregate projector, two test-only cut string codecs, detached scoped preparation and enrichment methods, detached client restore/replay adapters, and the test-only scoped Echo reconciliation option. Hidden progress now requires a composed receiver and advances its authority cursor. The installed-position observers and connected Echo publication remain distinct.
- Current portable Library capture/restore, selected Locus cuts, connected effects, shared codecs, local Document identity proofs and the issued-QUID ledger remain. Locus still prepares mandatory publication before acceptance. Echo independently qualifies effects against its candidate and preserves client-local state. A simple compiled Schema handle is reused among identical sources at two portable installation ingress sites. Differently formatted source is still validated against the governing digest. Other verification steps can still compile Schema source on a complete receive path.
- Retired tests of whole-aggregate rewind, exact-object historical proof, and detached first-time enrichment. Migrated malformed effects, exact values, identity lifetimes, scoped companion correspondence, observer ordering and mixed-transaction rollback to currently installed graph and receiving paths. The standalone authored Event growth fixture now demonstrates that a local transition can exceed the default hosted root encoding bound. The matching Locus test still rejects before acceptance. Independently reproduced an inherited `quads` read on the Milestone 3 baseline. The existing own-field check now prevents that read during authored Document admission.

### Matched measurements

Source probes used esbuild 0.28.2, browser ES2022 ESM, minification, tree shaking, no legal comments and gzip level 9. The exact Data workload reproduces the Milestone 3 result. The Document workload used the same attribute edit on both trees.

| Activated workload | Positive input count | Baseline minified / gzip bytes | Candidate minified / gzip bytes |
| --- | ---: | ---: | ---: |
| Public Data path edit | 219 | 951,774 / 278,486 | 935,001 / 274,647 |
| Public Document attribute edit | 219 | 951,798 / 278,496 | 935,025 / 274,655 |
| Private canonical registry | 177 | 815,800 / 235,138 | 799,031 / 231,220 |
| Assembled Echo composition adapter | 214 | 940,233 / 272,775 | 923,617 / 268,890 |

The measured public Data closure loses 3,839 gzip bytes and still activates the mixed-family authoring, CSS, Event and hosted modules. No forwarding adapter was kept for an unexpected supported production consumer. The surviving codecs are reached through current cuts, portable admission or connected publication. Installed-package activation and the public Data API decision remain Milestone 5 work.

A matched instrumented run counted `JSON.stringify` calls for own-format carriers after construction. On the baseline, exact capture added three aggregate snapshot and one registry serializations, then a local edit with exact history activated added two hosted commit serializations. Those paths are gone. Normal standalone Data edits produced zero formatted serializations on both trees. One ordinary Locus Data stage still produced one hosted and one portable commit serialization in each tree.

### Focused verification and independent review

- Node and Worker runs covered qualified Documents and the two-occurrence deletion/rollback, portable QUAD and CSS (43 groups each), client composition (5 groups each), Locus scoped preparation and FIFO (50 groups each), and receiving handoff (21 groups each). Nine focused Locus authority, Action, projection, wire and runtime suites passed. The focused Echo progress, recovery and continuation tests cover current grant, client-local preservation and replacement at unchanged authority revisions.
- Canonical Events, flat and scoped receiving handoff, and flat and scoped Hosted Continuation passed in real headless Chrome. The observation controls verify installed state before native realization, reentrant graph commits, both commit-positioned Document observations and correct listener targets. The hosted tests also exercised receiving rollback, revocation, current-cut replacement and subsequent live writes.
- The official production build and Schema fixture builds completed. Source and test types and all eight public/Worker entrypoint projects passed. Packed runtime, public declaration surface, Part collections (97 Node and 97 Worker groups) and scoped hosting (24 each) passed. The pack was built at `3f3ea11c`, whose complete package inputs match the implementation candidate. Tarball SHA-256 `0ead952fb12cfe97e6ca353c1b347626cf254c242011c8ea60de28664666c732`. A consumer extracted from the tarball confirmed root/subpath identity, signed zero and a synchronous Data edit with Web Crypto absent, and a changed Locus stage. Emitted declarations have no `HostedLiveMapSnapshot`.
- Two independent reviewers closed on `e16f10f4`. They reproduced stale fixture assumptions around pending scoped evidence, foreign versus wrong-family binding errors, and direct installed-position versus connected Echo publication. Repairs keep separate assertions for the current contracts and use actual authoritative scoped preparation for the mixed root replacement fixture. They independently rechecked 72 Node and 72 Worker scoped composition groups, the repaired reentrant cuts, exact-route closure, authority projection and composed Event evidence. No supported-route defects remained in either review.
- Broad graph verification passed all 144 Node and 144 Worker cases, including exact Data effects, candidate-relative operation indices, forged Event/Document effects, atomic rejection and observation. Scoped current-cut and connected reconciliation passed 126 Node and 126 Worker groups. The profiling fixture built from the modified benchmark script accepted a connected Echo edit after the current authorized cut.
- Verified the clean managed candidate and main independently. The 72-phase integration gate remains a Milestone 5 prerequisite.
