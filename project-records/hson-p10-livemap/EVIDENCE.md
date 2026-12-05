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
