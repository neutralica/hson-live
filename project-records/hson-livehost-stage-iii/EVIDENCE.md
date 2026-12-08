# LiveHost Stage III evidence

## Baseline probe

Node 22.20.0 on Darwin arm64, direct source through tsx after the normal build, one held Locus, 50 warm-ups and 2,000 equivalent server-issued ordinary Document responses. A deterministic scheduler removes cancelled callbacks. Retained heap is the difference after four event-loop turns with forced GC at each endpoint.

The baseline retained 2,050 terminal diagnostic rows, 100 of 100 sampled issuance contexts and 5,987,408 bytes. The 2,000 measured deliveries emitted 2,000 attached, 2,000 fenced and 2,000 revoked events. First transport attachment used epoch 2, recorded one fictitious fence and counted as a reattachment. A held disposed Locus still exposed 2,051 rows. The loop took 19,095 ms.

## Equivalent candidate probe

Both source probes used the investigation lockfile dependencies, an already-built source environment, a fixed single-Document grant, and the same script on the same machine. The independent package reconciliation and full certification use the integrated dependency lockfiles.

| Measure | Investigation baseline | Stage III |
| --- | ---: | ---: |
| Ordinary delivery churn after warm-up | 19,095 ms | 19,527 ms |
| Post-GC retained heap delta | +5,987,408 bytes | −46,144 bytes |
| Retained Session rows with Locus held | 2,050 | 0 |
| Reachable sampled issuance contexts | 100 of 100 | 0 of 100 |
| Lifecycle notifications during 2,000 tested abandons | 2,000 attached, 2,000 fenced, 2,000 revoked | 2,000 revoked |
| Epoch / fences / reattachments on first transport | 2 / 1 / 1 | 1 / 0 / 0 |
| Outstanding first-attachment timers after attach | 0 | 0 |
| Session rows with disposed Locus held | 2,051 | 0 |
| Construction and disposal of 200 Loci, median of 5 batches | 4,210 ms | 1,400 ms |
| 100 headless Data mutations, median of 5 batches | 7.30 ms | 7.94 ms |
| 100 connected Data mutations, median of 5 batches | 7.23 ms | 7.92 ms |

The negative heap delta is measurement noise at this scale. The earlier Stage III-A probe had +9,056 bytes and the same zero retained rows and issuance contexts. The measured churn time and small-graph mutation timings show no speedup. Connected recovery was established before each connected mutation batch.

The measured initializer configuration contained one local Data library. Policy builds fell from two to one per construction, local initializer canonicalization from two to one, and configured default qualification from four to one. The Stage III-A checkpoint, before construction consolidation, still took a median 4,203 ms per 200 constructions. The candidate omits the initializer's redundant full capture and output re-encoding in addition to the second policy build. The 2,810 ms median saving is end-to-end. Individual contributors were not timed in isolation.

Under the original implementation, issuing N pages while all previous first-attachment leases remain pending invokes their individual abandonment observers N(N−1)/2 times during issuance alone. This follows from registering each observer after its page's initial attached event and dispatching each new attached event to all previous listeners. Stage III installs no per-page lifecycle observers and emits no attached event during issuance. One active timer per delivered page is cancelled by first attachment or termination. Independent forced-GC replay verified that a custom scheduler holding a cancelled callback no longer holds the Session record.

Headless and local Action paths validate configuration eagerly and allocate no remote Session or receipt stores. An issued Session activates Session storage. A remote stable Action or status query activates receipt storage. A feed enrolls for publication immediately after fixing its cut. The first cut installs the commit observation and the last ending feed removes it. An install observer opening a new feed at the installed revision receives that revision in its cut and receives only later commits. Unconditional authoritative transport representation qualification remains in the pre-install contract. No replacement validator was introduced.

## Independent reviews

- III-A implementation and security reviewers reproduced exceptional teardown and retention or terminal-response gaps. Independent replay cleared throwing clock and disposer cleanup, scope and principal rejection before displacement, receipt custody, first attachment and replacement ordering, and collection with a retained scheduler callback. Echo replay distinguished a rejected unrelated credential from a rejected current credential. Standard HMAC parity was independently verified. Regression tests cover revocation during page authorization, transport activity and response publication.
- III-B reviewers reproduced getter-triggered identity leakage and a missing lazily initialized interaction binding in the first repair. Rereview cleared exact identity and management rollback, once-only getter reads, local initialization and restore, envelope acceptance, cut opening during a mutation and during its install observer, and next-commit ordering.
- III-C reviewers reproduced retention of a borrowed Locus through a disposed route binder and loss of custom authored route iteration. Rereview confirmed both repairs, forced-GC collection of unused handlers after Action drainage, collection of the borrowed Locus with its closed host held, and custody across competing or cancelled late selections. Borrowed Loci remained usable after shutdown.

## Runtime contract and deferred decisions

Default credential issue uses a monotonic per-authority serial with a 256-bit random HMAC key. Active lookup controls attachment. A missing credential can produce definitive terminal evidence only when its issuance proof matches the principal and, for ordinary hosted delivery, the route, origin and anonymity of the original admission. The custom ID option keeps an isolated set of issued IDs while Session admission is open. The custom credential option keeps an isolated ledger of credential and scope digests for non-reissue and qualified retirement, including after Session admission closes. The ledger retains no plaintext credentials or authorization contexts. Production use of these generators was not identified in this repository. Removing or changing the published generator options remains an owner decision.

The ordinary path no longer retains terminal rows, full Session or route authorization records, per-page observers, a separate issuance-context map, a trial management claim, redundant projection qualification, idle publication observation, or registration-only route indexes after host startup. Closed Applications clear handlers after admitted work drains. Their managed readiness function reports false after the disposal callback releases the authored receiver.

Compared with the integrated dependency parent, production source changed in 24 files with 829 insertions and 557 deletions, 1,386 gross changed lines and a net increase of 272. Dependency changes are excluded.
