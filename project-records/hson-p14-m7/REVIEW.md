# P14-M7 Closed Canonical Production Qualification

The opt-in candidate served one **83,812-byte gzip** JavaScript module for the built-in Document Schema and the matched custom Schema. LiveHost and Echo carried closed recovery and updates on the existing HTTP transport. The candidate uses 2,603 more gzip bytes than M6 and 59.3% fewer than M4A. Wider Schema provisioning, wire-policy limits, compact-ineligible Session evolution and the remaining lifetime tests require resolution before adoption.

The managed worktree is based on 69f26bd508a4f66d21f72a1bbff4271aa2b2b59f, tree 55cc0e17db0f21bbc58f30831361555fdebc58f7. The candidate is opt-in using HSON_P14_M7_CANDIDATE=1 for build and host. The wire and receiving APIs are private. Main remains at the pinned baseline.

## Architecture and routing

- **Locus and LiveHost** select closed or ordinary delivery before writing the HTML response. They reuse the authorized Document, SSR capture, retained Session credential, route access checks and historical ignition acceptance. An eligible closed capture carries the compact seal and the non-bearer Session binding. The profile belongs to that Session's ordinary scope. Unfamiliar definitions or an ineligible initial compact capture use ordinary delivery. The recovery ID has no role in profile selection.
- **Locus** queues typed closed cuts, incompatibility records and updates through its authority, ordered subscription and HTTP queue. The authority requests prepared graph endpoints only for closed subscriptions. The transferred seal can confirm an unchanged cut without resending the graph. Publications carry qualified operands directly from the authority.
- **Echo** shares Fetch capability, attachment generation, lease, control notices, stream framing and finite Action settlement with M4A. Closed recovery checks the Document, retained Session binding, invocation, authority, grant and position. Feed interruption can preserve the finite attachment. A lost reply is resolved by its original request identity.
- **LiveMap** independently admits operands, evaluates governing rules, checks explicit lineage and verifies intermediate and endpoint agreement before installing. The closed entry reuses LiveMap's graph planner and seals admitted Document roots. It carries the issued identity ledger across replacement cuts. The historical exact-value Event charge remains active where needed.
- **LiveTree** reuses browser planning, native kind and content-target checks, and the NativeEffects journal. It fences reentrant callbacks and qualifies presentation and Event resources before completing native installation. A smaller candidate coordinator still owns the peer and listener ledger. The explicit and fallback routes use the existing receiving attachment. The M6 translation path, loopback control adapter, duplicate graph planner and full-array Event receiver are outside the candidate's production link.

## Complete served assets

| Profile | Minified bytes | Gzip-9 bytes | Brotli-11 bytes |
|---|---:|---:|---:|
| Exact M4A baseline | 695,316 | 206,141 | 172,772 |
| M6 matched reference | 254,392 | 81,209 | 69,818 |
| M7 matched built-in and custom | 263,231 | **83,812** | 72,011 |
| M7 unfamiliar custom, ordinary fallback | 695,686 | 206,194 | 172,813 |

Each measured page loaded one self-contained, content-addressed module with zero runtime imports. Chrome captured the response and verified its digest. Compression sizes were calculated on those exact bytes. The local measurement transferred uncompressed bodies. The closed runtime excludes the Hson source tokenizer and authored conversion module. The recompiled M7 ordinary bundle is the paired control. The original pinned M4A was also served once per workload. [Asset modules and hashes](evidence/assets.json) · [Pinned M4A asset](evidence/m4a-asset.json) · [Fallback witness](evidence/qualification.json)

## Browser and issuer performance

Medians are from three rotated Chrome 159.0.8154.58 runs per workload and profile on arm64 and Node 22.20.0. Each page used a cold browser cache and a trusted Action. Rows compare M7 ordinary with M7 matched. Browser task CPU uses Chrome thread ticks. Issuer CPU covers the entire host process in the measured Action phase, including application work and the loopback measurement relay. The browser uses the built assets. The instrumented issuer runs the corresponding source through tsx.

| Workload | SSR observed ms | Ready ms | Action to visible ms | Recovery to visible ms | Issuer Action CPU ms | Browser initial / Action task CPU ms |
|---|---:|---:|---:|---:|---:|---:|
| Counter | 86.5 → 86.7 | 193.8 → 123.2 | 19.3 → 18.8 | 54.6 → 10.6 | 19.2 → 27.1 | 58.1 → 24.0 / 7.5 → 4.4 |
| Wide | 298.1 → 307.5 | 588.7 → 356.4 | 41.6 → 37.8 | 226.7 → 20.3 | 43.4 → 49.5 | 111.6 → 34.4 / 20.0 → 11.8 |
| Deep | 108.7 → 114.2 | 233.4 → 152.2 | 21.6 → 22.9 | 72.9 → 10.7 | 23.0 → 36.0 | 63.8 → 25.3 / 8.6 → 5.1 |
| Deck | 155.7 → 153.8 | 361.2 → 196.1 | 70.9 → 72.3 | 107.9 → 12.1 | 108.0 → 152.6 | 101.9 → 30.5 / 23.0 → 12.8 |
| Matched custom | 88.6 → 91.7 | 203.7 → 130.2 | 21.3 → 20.5 | 56.2 → 11.1 | 38.3 → 31.3 | 59.4 → 23.9 / 8.1 → 4.7 |

Initial traffic including SSR, asset and synchronization measured 267.7–274.7 kB on matched and 717.8–796.7 kB on ordinary. Deck Action sync traffic fell from 16,138 to 3,177 bytes. Other Action feeds fell from 1,425 to 489 bytes. Sampled heap high-water medians were 3.08–6.47 MB on matched and 7.33–18.53 MB on ordinary. After disposal and diagnostic GC they were 2.05–2.51 MB and 3.67–4.36 MB, respectively. These samples omit transient peaks. The matched route preserved focus and original peers on live Deck changes and left disposed controls inert. [Medians and counters](evidence/medians.json) · [Raw paired data](evidence/paired.json.gz) · [Pinned M4A samples](evidence/pinned-m4a.json.gz)

The Deck first Action took **44.6 ms** more median issuer CPU, with **18.8 ms** in direct publication. The authority still prepares the compatibility representation and runs its acceptance checks before serving closed subscribers. A separate profile of 12 alternating fully qualified Deck stage turns measured median issuer CPU of 45.5 ms on ordinary and 40.5 ms on closed. Records were 15,562 and 2,729 bytes, with a 5.2 ms median direct publisher. Samples included storage reflection, graph invariants, composition and hashing. The warm stage comparison and the first-Action measurements cover different phases. Isolating the cold increase requires profiling fresh processes across separate preparation, authorization and publication stages. [Issuer profile](evidence/issuer-work.json)

Cut packaging now reuses the same canonical terms for the payload and seal. The issuer caches rule offers by immutable Schema handle. The recipient uses the existing qualified fingerprint encoder and omits a repeated invariant traversal after the shared planner checked the candidate. A 600-element microbenchmark measured 9.47 → 3.53 ms per graph plan after sealing and 27.41 → 16.36 ms for the exact and qualified fingerprint encoders with equal output. Event charges carry across unchanged records or equal-width qualified path transport. Changed Event intent still requires independent rule evaluation and exact-graph charging. A graph-free charge needs a depth, count and byte differential. The sub-70 kB target remains open. [Graph and fingerprint measurements](evidence/graph-work.json)

## Qualification and independent comparison

| Responsibility | Observed | Remaining |
|---|---|---|
| Incompatible cuts and synchronization | A real same-grant replacement with a deliberately invalid compiler association retained revision 0, the original native peers and an inert Action gate. A changed authorized grant removed the Document and produced a real incompatibility record and withdrawal. Current-cut proof, interruption and malformed update recovery were exercised on the same Document. | The same-grant fault changes an offered body. Naturally produced compact-ineligible material still needs a corpus across governing failure modes. Closed-specific overflow, terminal and stopped-recovery differentials remain. |
| Event lifetime and typed edits | Add, remove, replace and reorder through Chrome. A consumed-once registration remained consumed through current-cut reattachment, including a gated click during suspension. Movement retained the peer, unresolved targets resolved, and changed intent rearmed. Keyboard extraction and signed-zero payloads reached authority. Issuance collision exhaustion was refused. | A fresh endpoint cannot establish every missed retirement and readmission. Qualify missed ordered suffixes and cross-profile continuity. |
| Native custody and compensation | Modified SSR failed before activation. Unowned displacement and reentrant replacement stayed concealed and caused no additional Action. Thrown native text writes and insertion were compensated before recovery. Revocation during failed realization withdrew owned resources. No-JS links/forms and delayed enhancement preserved native form value, selection and focus. | Recovery stayed concealed when overlapping foreign content prevented safe removal. Expand the joint CSSOM, reentrant listener installation and failed guarded cleanup differential. |
| Finite Actions and lifetime | One lost successful reply settled by its original request status, with one authority invocation. Disposal, suspension and active capability reuse were exercised with the common HTTP owner. | Closed-specific prolonged uncertain settlement and resource exhaustion are not yet stress-qualified. |
| Rules and interchange | Refused wrong compiler and built-in associations and malformed rules. Rejected changed intermediate material with the same endpoint. Compound governed edits succeeded and Deck covered scoped effects, Event replacement and peer lineage. | The full historical replacement, root, ordered-suffix and recipient boundary corpus remains open. Unscoped root replacement outside the shared planner is not qualified. |

The four recovered Document-once, mixed native reentry, reentrant readmission and reentrant QUID witnesses matched pinned M4A. The comparison normalizes generated runtime CSS identities. These independent probes exercise the existing compatibility routes. The unsuitable-local-seed and governed-Part witnesses remain the admission comparators. The four-part ordinary gate passed against the candidate with lockfile-installed root and editor dependencies. The two assets rebuilt in the managed worktree matched the measured hashes. [Closed qualification](evidence/qualification.json) · [Native faults](evidence/faults.json) · [Typed Events](evidence/events.json) · [Progressive enhancement](evidence/enhancement.json) · [Historical comparisons](evidence/historical.json) · [Validation](evidence/validation.txt)

## Decisions for the owner

1. **Provisioning.** The built-in Document and Event program associations are fixed independently. The measured custom program is pinned by authored definition and rule digests using the M6 compiler revision. Approve who provisions pins, the rule/compiler version contract and how independently held pins authenticate the authored definition and selected Library binding. Keep unfamiliar Schemas on ordinary delivery during that work.
2. **Profile transitions.** Event-disclosure narrowing and regrant kept one asset, the retained Session and the native Document peer. Actual Document loss terminates presentation. Same-name readmission requires a fresh delivery under the new Library lifetime. A still-authorized Document that later needs material outside the closed contract is a legitimate potential profile transition. Approve its in-place handoff or fresh-delivery behavior and how it carries settlement and continuity proofs. [Routing witness](evidence/qualification.json)
3. **Envelope policy.** Keep semantic legality, rule checks and logical limits independent of the wire envelope. The candidate retains historical ignition acceptance and selected exact charges. The 16 MiB inner update parser sits behind the roughly 4 MiB issuer live-record ceiling, with a 64 MiB cut ceiling. Quoting compact text in NDJSON changes charged bytes. In the codec witness, the 120- and 124-level fixtures packed successfully but failed the historical exact-value representation. At 125 levels the legacy depth gate failed while the compact term still packed. A 4,194,304-character text payload likewise fit the compact parser and exceeded the historical 4 MiB value cap. These are codec comparisons using canonical Transform input. Decide which compatibility charges and versioned envelope limits to preserve, and qualify their recipient-level disposition before default routing. [Boundary witnesses](evidence/limits.json)

## Adoption sequence

1. Approve provisioning, wire limits and the disposition for a compact-ineligible Session.
2. Close the remaining native, acceptance, ordered continuity and resource differentials. Reprice the served asset and isolate cold first-Action issuer CPU on the approved profile.
3. Review an exact candidate commit and obtain its ordinary certification and promotion eligibility receipt.
4. After separate adoption and integration authorization, complete the relevant extended and release checks and follow the repository's integration guard. Remote updates require owner authorization.

## Replay

Run the replay script with the existing source repository containing the checked historical inputs and a new evidence directory. It requires Node 22 and local Chrome, builds the candidate and M4A in disposable directories, and removes those directories on exit. [Replay script](reproduce.sh)
