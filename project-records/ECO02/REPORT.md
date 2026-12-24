# ECO02 — Incremental exact accounting

## Candidate and verified baseline

The candidate is `f4b664ec45cd62ac7a9db1b269688ce32b22c804`, tree `cbfe670ccf55318dae77fc5ea6dea3988e55d57c`. Its sole parent is integrated `main` at `b5b66c06e2fc3e0d19fadc584ceb7c43acb3c62a`, tree `c2d4f8eee73c456e017b5db8429f8b3064e43336`. The baseline receipt `attempt-xVMwBg` records a checked pass. The baseline came from the committed tree in the dedicated integration checkout. The foreground owner branch supplied only the data in historical reports. The Deck application was copied separately and identically for both measurement arms.

## Exact charge proof

The closed Document owner fully encodes a new cut with the exact graph codec. A full charge validates descriptor-owned canonical storage, invariants, contextual roles and parent edges, scalar types, and the codec's depth, expanded text depth, node count, and final UTF-8 byte bound. It also constructs the exact tagged representation and emits its canonical machine spelling. Budgeting a root is separate from emitting actual wire material and checking the closed agreement. Wire encoders, cuts, and agreement use the same pre-existing full paths.

The closed Document owner freezes each accepted state shell and stores the charge privately in a weak map keyed by that version. Accepted roots are privately owned and sealed. Compact cuts construct their own graph. Alternate readers and whole-root replacement take an owned descriptor copy, including when an offered outer shell is already frozen. A candidate can carry the charge only along the exact predecessor objects of the graph steps created by the shared planner. The planner path-copies the permitted edge and qualifies the operand and finished graph. Each intermediate root remains a transaction-local value until the ordinary completion checks pass. Observer callbacks receive frozen shell snapshots.

A proof step replaces the one string in an existing STR carrier, or sets a present attribute to a same-type string, finite number or boolean with the same attribute keys and equal other entries. The path, node roles, metadata, cardinalities, bag skeleton and tagged scalar form stay fixed. Their depth and occurrence counts therefore stay fixed. The byte change equals the new atom's UTF-8 length minus the prior atom's length, using the exact writer for quotes, escapes and numeric spelling. This preserves negative zero, exponent notation, empty strings and changing lengths. The existing Document checks still reject browser-untransportable strings and raw-text violations. A finite number is required at the shared planner and the proof boundary.

This covers flat and scoped steps, including existing SVG attributes and string-form CSS values on the same boundary. Attribute insertion/removal, type changes, structured CSS edits, unrelated object-valued attribute copies, changed content edges and plain unbudgeted writes lose the carry. When the original route requires a charge, it performs complete accounting. A fallback after a changed cut earns a new charge. The current authority and occurrence fences govern preparation and installation. The existing predecessor, successor, operation/operand, Schema, Document, native and resource checks continue. An over-cap successor takes the complete codec error path at the original check point, including batches that temporarily grow before shrinking.

## Differential and independent qualification

The five candidate tests shadow steps with the untouched full exact encoding oracle. They cover a 256 KiB string, terminal Unicode escapes, unpaired-surrogate and NUL rejection, negative zero, subnormal and scientific numeric spelling, exact and one-byte-under caps, custom equivalent node/depth boundaries, malformed operands, structured style fallback, forged or mutable offered storage, rollback, competing preparations, packed receivers, and retirement/readmission with identical graph bytes. Active native and recovery suites are recorded independently below.

Sol independently found and cleared two issues. The fix publishes frozen observer snapshots and preserves historical behavior for unchanged predecessor charges with focused non-integral limit overrides. The final independent replay used 96 flat/scoped batches and matched the full codec at the cap and one byte below through 190 incremental steps. Sol confirmed the shape/ownership proof and the unchanged native handoff. The reviewer recorded the conservative structured-style fallback and the extra capture for alternate-decoder cuts.

## Measurement method

The standalone drivers replay the original Deck application and widen a separate Deck copy with the retained passive `<p "other"/>` pattern at 0, 192, 500 and 1,000 siblings. The wide copy enables the retained temperature Part and gives the pointer throttle a 60-second window to make blocked events reproducible. The current unmodified Deck exercises graphics text, a maintained title, radius and CSS custom property. The same application’s instrument exercises SVG text, radius and transform. Both copies run the actual locally provisioned closed asset. Each checks asset identity, actual native values, continuity, and mutation records. Browser dispatch time and time through the maintained-result microtasks are separate. CDP heap sampling uses a 16 KiB interval and separate passes for GC events. Reported p95 describes the sampled sequence. The baseline counter pass adds counters only in a disposable copy and contributes no timing or size samples.

The authoritative control stages writes on real LiveMap authority, publishes compact and exact closed packets, and installs them into the closed receiver. It contrasts a direct scalar Document write, a maintained structural replacement, a hidden authority change, and an equal write. It checks the wire kind, native-independent graph equality, continuing occurrence ownership, stale proposal refusal and fresh cuts. Canon's retained ECO03 probes use the ordinary authority and projected replica paths, outside this closed receiving boundary. This replay covers the affected receiver on actual authority packets and leaves the Canon census out of scope.

The resource window was shared with ECO01-B. All samples are collected serially from disposable Chrome profiles and Node processes. Stock receiver and linked asset rows are raw, gzip level 9 and default Brotli. The strict Locus bundle gate uses its existing default-gzip measurement. HTML compression varies with fresh grants. Authoritative wire compressed sizes can vary with the session's fresh authority fields.

In the four narrow text witnesses, synchronous mean improved 47–56% and sampled allocation fell 60–65%. The current Deck instrument improved about 36% synchronously while preserving three SVG mutations. The graphics control stayed near its existing time and allocation with one complete root encode per event because the structured style update falls outside the proof. At 1,000 siblings, the compact receiver's mean direct-scalar replay fell from 21.64 to 5.65 ms. The exact profile's mean fell from 44.41 to 31.31 ms while continuing to encode the committed root for agreement. These are fresh matched observations against the integrated machine codec and transaction indexes.

## Measured results

Each main browser row contains 192 changing events per arm across three launches. Allocation and GC use the separate passes, including each batch's warmup. The baseline-counted run supplies baseline full-pass counts. Full accounting and incremental counts track root accounting or proof steps, respectively. Byte counts in the table are full exact root encodes per event, excluding scalar operand charges.

| Witness | Synchronous mean ms | Synchronous p95 ms | Through microtasks mean ms | Full root bytes/event | Full / incremental passes | Sampled MB/event | Native qualifications/event |
| --- | ---: | ---: | ---: | ---: | --- | ---: | ---: |
| deck | 1.68 → 1.66 | 2.00 → 2.00 | 1.68 → 1.66 | 16,233 → 16,233 | 1 / 0 → 1 / 0 | 2.16 → 2.18 | 408 → 408 |
| deck-instrument | 1.53 → 0.98 | 1.80 → 1.20 | 1.53 → 0.99 | 16,236 → 0 | 1 / 0 → 0 / 3 | 2.03 → 1.03 | 408 → 408 |
| 0 | 1.29 → 0.68 | 1.50 → 0.80 | 2.52 → 1.30 | 35,316 → 0 | 2 / 0 → 0 / 2 | 3.64 → 1.46 | 836 → 836 |
| 192 | 5.66 → 2.74 | 6.30 → 3.20 | 11.13 → 5.30 | 177,780 → 0 | 2 / 0 → 0 / 2 | 17.99 → 6.49 | 5,060 → 5,060 |
| 500 | 12.53 → 5.71 | 13.30 → 6.10 | 24.68 → 11.05 | 406,316 → 0 | 2 / 0 → 0 / 2 | 41.40 → 14.87 | 11,836 → 11,836 |
| 1000 | 24.17 → 10.67 | 25.10 → 11.20 | 47.65 → 20.67 | 777,316 → 0 | 2 / 0 → 0 / 2 | 79.32 → 28.21 | 22,836 → 22,836 |

| Witness | Kind | Synchronous mean ms | p95 ms | Sampled kB/event | Native qualifications/event |
| --- | --- | ---: | ---: | ---: | ---: |
| deck | equal | 0.047 → 0.047 | 0.10 → 0.10 | 27.6 → 34.5 | 68 → 68 |
| deck | blocked | 0.069 → 0.067 | 0.10 → 0.10 | 42.6 → 47.0 | 136 → 136 |
| deck-instrument | equal | 0.050 → 0.048 | 0.10 → 0.10 | 31.3 → 31.2 | 68 → 68 |
| deck-instrument | blocked | 0.065 → 0.067 | 0.20 → 0.20 | 41.3 → 36.4 | 136 → 136 |
| 0 | equal | 0.053 → 0.051 | 0.10 → 0.10 | 34.7 → 34.3 | 76 → 76 |
| 0 | blocked | 0.072 → 0.071 | 0.20 → 0.20 | 51.2 → 45.2 | 152 → 152 |
| 192 | equal | 0.113 → 0.111 | 0.20 → 0.20 | 78.2 → 74.1 | 460 → 460 |
| 192 | blocked | 0.198 → 0.197 | 0.30 → 0.30 | 111.2 → 117.3 | 920 → 920 |
| 500 | equal | 0.208 → 0.212 | 0.30 → 0.30 | 102.1 → 100.2 | 1,076 → 1,076 |
| 500 | blocked | 0.385 → 0.397 | 0.50 → 0.50 | 187.7 → 188.6 | 2,152 → 2,152 |
| 1000 | equal | 0.364 → 0.374 | 0.40 → 0.50 | 130.8 → 134.0 | 2,076 → 2,076 |
| 1000 | blocked | 0.713 → 0.706 | 0.80 → 0.80 | 246.4 → 240.7 | 4,152 → 4,152 |

| Witness | Kind | Minor GC events/100 dispatches | Major GC events/100 dispatches | GC ms/100 dispatches |
| --- | --- | ---: | ---: | ---: |
| deck | changing | 51.3 → 51.3 | 0.0 → 0.0 | 4.2 → 4.3 |
| deck | equal | 1.3 → 1.3 | 0.0 → 0.0 | 0.2 → 0.2 |
| deck | blocked | 2.7 → 2.7 | 0.0 → 0.0 | 0.5 → 0.5 |
| deck-instrument | changing | 47.4 → 37.5 | 0.0 → 0.0 | 3.8 → 3.0 |
| deck-instrument | equal | 1.3 → 2.6 | 0.0 → 0.0 | 0.2 → 0.3 |
| deck-instrument | blocked | 2.7 → 2.7 | 0.0 → 0.0 | 0.4 → 0.5 |
| 0 | changing | 53.9 → 34.2 | 0.0 → 0.0 | 4.9 → 2.9 |
| 0 | equal | 1.3 → 1.3 | 0.0 → 0.0 | 0.2 → 0.2 |
| 0 | blocked | 2.7 → 2.7 | 0.0 → 0.0 | 0.3 → 0.3 |
| 192 | changing | 53.9 → 38.2 | 0.0 → 0.0 | 9.4 → 5.6 |
| 192 | equal | 1.3 → 1.3 | 0.0 → 0.0 | 0.2 → 0.2 |
| 192 | blocked | 5.4 → 2.7 | 0.0 → 0.0 | 0.5 → 0.4 |
| 500 | changing | 115.8 → 43.4 | 0.0 → 0.0 | 26.2 → 8.7 |
| 500 | equal | 3.9 → 4.6 | 0.0 → 0.0 | 0.4 → 0.4 |
| 500 | blocked | 8.1 → 12.2 | 0.0 → 0.0 | 0.7 → 0.9 |
| 1000 | changing | 224.3 → 85.5 | 2.6 → 0.0 | 80.5 → 24.0 |
| 1000 | equal | 6.6 → 6.6 | 0.0 → 0.0 | 0.6 → 0.6 |
| 1000 | blocked | 10.8 → 10.8 | 0.0 → 0.0 | 0.9 → 0.8 |

The equal and blocked paths spent zero bytes on exact root accounting and produced zero DOM mutation records. The graph and native counts below are observations.

| Witness | Graph operations/event | Attribute mutations/event | Character mutations/event |
| --- | ---: | ---: | ---: |
| deck | 4 | 3 | 1 |
| deck-instrument | 3 | 2 | 1 |
| 0 | 2 | 0 | 2 |
| 192 | 2 | 0 | 2 |
| 500 | 2 | 0 | 2 |
| 1000 | 2 | 0 | 2 |

### Delivery

| Asset | Baseline raw / gzip / Brotli | Candidate raw / gzip / Brotli |
| --- | ---: | ---: |
| hosted-document | 1,193,245 / 360,215 / 296,105 | 1,193,269 / 360,221 / 296,245 |
| hosted-document-closed | 321,516 / 101,712 / 87,305 | 323,055 / 102,204 / 87,804 |
| hosted-document-ordinary | 852,609 / 255,248 / 213,760 | 852,631 / 255,256 / 213,562 |
| deck linked | 437,387 / 141,676 / 118,786 | 438,927 / 142,221 / 119,212 |
| 0 linked | 437,573 / 141,756 / 118,906 | 439,113 / 142,300 / 119,298 |
| 192 linked | 437,573 / 141,759 / 118,878 | 439,113 / 142,300 / 119,304 |
| 500 linked | 437,573 / 141,756 / 118,898 | 439,113 / 142,301 / 119,419 |
| 1000 linked | 437,573 / 141,757 / 118,886 | 439,113 / 142,300 / 119,338 |

### Authoritative transactions

Times are per accepted transaction. An equal authority write produces no frame. A hidden change advances authority with a progress frame. The published commitment still performs the exact or compact encoding configured for the route. The root budget columns count only exact Document budget work. Full replay data includes stage and publication p95 and compressed frame sizes.

| Profile | Passive siblings | Operation | Stage mean ms | Publish mean ms | Receiver mean ms | Receiver p95 ms | Full root bytes | Proof steps |
| --- | ---: | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| compact | 0 | changing | 0.78 → 0.84 | 0.25 → 0.21 | 0.32 → 0.18 | 0.71 → 0.35 | 1,398 → 0 | 1 |
| compact | 0 | maintained | 0.97 → 1.00 | 0.18 → 0.19 | 0.41 → 0.38 | 0.60 → 0.64 | 1,398 → 1,398 | 0 |
| compact | 0 | equal | 0.16 → 0.14 | — → — | — → — | — → — | 0 → — | — |
| compact | 0 | hidden | 0.26 → 0.28 | 0.14 → 0.16 | 0.01 → 0.01 | 0.01 → 0.01 | 0 → 0 | 0 |
| exact | 0 | changing | 0.54 → 0.54 | 0.22 → 0.22 | 0.27 → 0.20 | 0.29 → 0.22 | 1,398 → 0 | 1 |
| exact | 0 | maintained | 0.78 → 0.70 | 0.23 → 0.23 | 0.32 → 0.32 | 0.40 → 0.38 | 1,398 → 1,398 | 0 |
| exact | 0 | equal | 0.12 → 0.10 | — → — | — → — | — → — | 0 → — | — |
| exact | 0 | hidden | 0.13 → 0.16 | 0.20 → 0.22 | 0.00 → 0.00 | 0.00 → 0.00 | 0 → 0 | 0 |
| compact | 192 | changing | 5.79 → 5.80 | 2.07 → 2.20 | 4.02 → 1.10 | 4.16 → 1.12 | 59,382 → 0 | 1 |
| compact | 192 | maintained | 5.87 → 6.06 | 2.12 → 2.15 | 4.07 → 4.09 | 4.20 → 4.31 | 59,382 → 59,382 | 0 |
| compact | 192 | equal | 0.14 → 0.15 | — → — | — → — | — → — | 0 → — | — |
| compact | 192 | hidden | 0.19 → 0.20 | 2.13 → 2.11 | 0.01 → 0.01 | 0.01 → 0.01 | 0 → 0 | 0 |
| exact | 192 | changing | 5.80 → 5.87 | 6.36 → 6.32 | 8.24 → 5.63 | 8.46 → 5.91 | 59,382 → 0 | 1 |
| exact | 192 | maintained | 5.89 → 5.92 | 6.36 → 6.39 | 8.30 → 8.72 | 8.50 → 8.98 | 59,382 → 59,382 | 0 |
| exact | 192 | equal | 0.16 → 0.16 | — → — | — → — | — → — | 0 → — | — |
| exact | 192 | hidden | 0.21 → 0.21 | 6.29 → 6.36 | 0.01 → 0.01 | 0.01 → 0.01 | 0 → 0 | 0 |
| compact | 500 | changing | 15.58 → 15.71 | 5.79 → 5.75 | 10.53 → 2.72 | 10.92 → 2.81 | 152,398 → 0 | 1 |
| compact | 500 | maintained | 15.47 → 15.52 | 5.84 → 5.76 | 10.66 → 10.61 | 11.26 → 11.03 | 152,398 → 152,398 | 0 |
| compact | 500 | equal | 0.21 → 0.22 | — → — | — → — | — → — | 0 → — | — |
| compact | 500 | hidden | 0.27 → 0.27 | 5.63 → 5.73 | 0.01 → 0.01 | 0.01 → 0.01 | 0 → 0 | 0 |
| exact | 500 | changing | 15.51 → 15.48 | 16.85 → 17.07 | 21.93 → 15.68 | 22.90 → 16.31 | 152,398 → 0 | 1 |
| exact | 500 | maintained | 15.77 → 15.47 | 16.98 → 16.78 | 21.78 → 23.47 | 22.19 → 23.64 | 152,398 → 152,398 | 0 |
| exact | 500 | equal | 0.21 → 0.21 | — → — | — → — | — → — | 0 → — | — |
| exact | 500 | hidden | 0.27 → 0.27 | 16.91 → 17.16 | 0.02 → 0.01 | 0.01 → 0.01 | 0 → 0 | 0 |
| compact | 1000 | changing | 30.41 → 30.52 | 11.67 → 11.79 | 21.64 → 5.65 | 23.08 → 6.07 | 303,398 → 0 | 1 |
| compact | 1000 | maintained | 30.85 → 30.64 | 11.61 → 11.63 | 21.53 → 21.47 | 22.23 → 22.23 | 303,398 → 303,398 | 0 |
| compact | 1000 | equal | 0.24 → 0.24 | — → — | — → — | — → — | 0 → — | — |
| compact | 1000 | hidden | 0.29 → 0.29 | 11.73 → 12.33 | 0.01 → 0.01 | 0.02 → 0.02 | 0 → 0 | 0 |
| exact | 1000 | changing | 30.80 → 31.15 | 34.94 → 35.05 | 44.40 → 31.31 | 46.23 → 33.31 | 303,398 → 0 | 1 |
| exact | 1000 | maintained | 30.42 → 30.80 | 34.34 → 35.31 | 44.66 → 48.67 | 48.58 → 52.42 | 303,398 → 303,398 | 0 |
| exact | 1000 | equal | 0.24 → 0.24 | — → — | — → — | — → — | 0 → — | — |
| exact | 1000 | hidden | 0.30 → 0.31 | 35.65 → 35.58 | 0.01 → 0.01 | 0.01 → 0.02 | 0 → 0 | 0 |

## Gate disposition

The exact ordinary certification and promotion-eligibility check passed on the candidate with receipt `attempt-G32xiR`. All 13 preparation and ordinary subprocess results completed with cleanup. The initial attempt `attempt-WWStdL` ended with `kill EPERM` in adapter-fixture process-group cleanup after that fixture reported success. The exact retry used the unchanged supervisor. Extended verification passed, including the hosted Chrome and editor controls. The focused differential file passed five results and the canonical iterator, receiving Data and associations files passed 54 results together.

Npm archive inventory and the six standard packed files passed. Both broader packed-full files reproduced their failures on the unchanged baseline. The packaged Schema fixture expects an anchored lowering diagnostic for `MissingExact`. Both trees report that the authored `exact` operation is retired. The ordinary installed LiveHost fixture expects an Event outcome-member diagnostic. Both trees reject multiple primary applications during Event tokenization. The packed-full family remains open on those baseline obligations.

The matched locked esbuild checks passed all 13 results per arm. Locus measured 353,500 → 353,501 default-gzip bytes against the strict 368,640-byte ceiling. Node 22.20.0 passed both original SSR memory files with moderate peak RSS growth of 58.67 → 61.03 MiB. The Node 22.12.0 supervisor returned incomplete positive-completion evidence despite two passing test counts on both trees. The unchanged tests were rerun directly through Node's serial TAP runner and both passed. The Node-floor moderate peak growth was 57.81 → 63.25 MiB against the unchanged <190 MiB ceiling. The near-limit test also passed on both Node versions and trees.

The candidate and its receipt are retained locally. The evidence lives in a separate records-only commit. The foreground and integration checkouts were preserved. Worktrees, test profiles, build outputs, archives, copied dependencies and the downloaded toolchain used for this task were disposable. [Qualification terminals](qualification.txt) · [Measurements](measurements.json) · [Replay](replay/REPLAY.md)
