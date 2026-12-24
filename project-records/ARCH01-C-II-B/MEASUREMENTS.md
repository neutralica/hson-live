# Matched economy measurements

Baseline and candidate identities are bound in [the implementation report](REPORT.md). Both arms used Node 22.20.0, npm 11.7.0, arm64 Darwin, and the respective installed lockfiles. Chrome witnesses recorded Chrome 159.0.8154.113. [Raw measurements](measurements.json) retain individual replicates, exact receiver digests, and sampled allocation by module.

## Source and link economy

The tracked code inventory counts physical lines in JavaScript and TypeScript source under `src`, `tests`, `scripts` and `editors`. Production code counts the same extensions under `src`. Total code rose from 331,244 to 331,332 lines, with 398 additions and 310 removals. Production code rose from 135,064 to 135,119 lines, with 328 additions and 273 removals. Two new modules establish the runtime and authored-lowering boundaries. The source diff removes the synthetic browser applications, reverse read handles, per-attempt read map, and duplicate traversal and conversion paths. [Per-file diff totals](source-loc.tsv)

Receiver triples are raw, gzip level 9 and Brotli using Node's default quality. The existing linker emitted both arms. The witness collected positive esbuild minified byte contributions at the linker return. Native matches exercised the served configured receivers. The packet-only pointer specimen uses the same informational pointer capability and tests two successive displayed packet values and native text continuity. `/late` starts with an eligible typed catalog and realizes a Part after startup.

| Receiver | Integrated main | Candidate |
| --- | ---: | ---: |
| Stock | 324,430 / 102,711 / 88,217 | 324,434 / 102,715 / 88,270 |
| Stock with empty extraction | 301,101 / 96,817 / 83,111 | 301,105 / 96,822 / 83,238 |
| Context-free Actions | 359,240 / 114,067 / 96,071 | 359,241 / 114,067 / 95,961 |
| Informational pointer packet | 361,367 / 116,223 / 99,340 | 361,206 / 116,153 / 99,391 |
| Unsigned scalar Query | 368,850 / 118,778 / 101,478 | 367,506 / 118,290 / 101,167 |
| Typed scalar Part | 387,294 / 124,503 / 106,281 | 385,593 / 123,965 / 105,914 |
| Late-capable route | 387,388 / 124,508 / 106,299 | 385,687 / 123,970 / 105,946 |
| Reviewed maintained graph | 365,838 / 119,466 / 102,064 | 364,700 / 119,018 / 101,666 |
| Visitor composition | 395,557 / 127,669 / 108,830 | 394,059 / 127,155 / 108,446 |

Default stock gzip changed by 4 bytes and is 2,715 bytes above the approximate 100,000-byte direction. The separately approved empty extraction profile remains below 100,000 bytes.

| Capability | Positive retained contributions |
| --- | --- |
| Stock and context-free Actions | No positive scheduler, invocation, Query results, lexical Part execution, rich evaluator or visitor contributions. Context-free Actions retain their reviewed binder. |
| Informational packet | Query results and checked layout code. Scheduler and invocation stay at zero bytes, and lexical execution stays at zero bytes. |
| Unsigned Query | Query results, shared scheduler and typed invocation machinery. Lexical Part executor and rich evaluator stay at zero bytes. |
| Typed Part and eligible late layout | The layout reader, Query/Part execution and shared scheduler. Rich and visitor machinery stay at zero bytes. |
| Maintained graph and visitor | Shared scheduling plus maintained graph evaluation. Only the visitor specimen adds the reviewed visitor owner and its lexical and occurrence-return capabilities. |

The authored binder and editable LiveMap core contribute zero bytes in every selected receiver. The retained [baseline metafiles](baseline-receiver-metafiles.ndjson.gz) and [candidate metafiles](final-receiver-metafiles.ndjson.gz) give positive bytes by complete module name for all measured links, including additional layouts outside the table. Sol independently measured a packet-only/late-capable pair using the same linker.

## Scheduler, evaluation and native settlement

The paired graph driver executes 1,000 measured scalar changes and 200 measured changes across a 16-site typed graph after 40 warmups per process. The rich graph constructs exact ordered Data and forwards accepted results through dependent producers. Each observed result, total and publication count matches across the paired arms. Timings are the medians of three per-run medians in alternating arm order. The allocation pass uses V8 sampling at 4 KiB and records both collected and currently live objects. Classifications by leaf module are sampled attribution estimates and may move when execution moves between modules.

| Graph workload | Submission median, µs | Full settlement median, µs | Total sampled allocation, MiB |
| --- | ---: | ---: | ---: |
| Scalar | 1.17 → 1.12 | 6.33 → 5.62 | 7.43 → 6.94 |
| Rich 16-site | 93.54 → 86.04 | 2,092.17 → 1,893.42 | 854.80 → 798.08 |

Scalar scheduler and argument attribution was 2.92 → 2.85 MiB. In the rich run, scheduler and argument module attribution rose from 28.34 to 62.70 MiB while rich selection and construction fell from 418.80 to 379.54 MiB. The per-module attribution and overall allocation are separate observations.

The retained Chrome visitor replay matched six episodes across preview, row movement, settlement, authority movement, retirement and reinsertion. Native peers, measured output, styles and ordered mutation records matched. The 48 changing dispatches produced 144 attribute mutations on each arm. Equal dispatches produced zero mutations.

| Visitor workload | Median dispatch, ms | Median through microtask settlement, ms | Sampled allocation per 48 events, MiB |
| --- | ---: | ---: | ---: |
| Changing | 1.10 → 1.00 | 6.60 → 6.20 | 325.02 → 319.58 |
| Equal | 0.80 → 0.80 | 0.80 → 0.85 | 44.64 → 44.23 |

These measurements cover the named fixtures and workload sizes. They include process and timer variation. The complete sample data records batch sizes, output and per-phase counters.

## Strict Locus and SSR resources

The existing production dependency suite passed on both arms. Strict Locus initial output was 1,172,166 → 1,173,143 raw bytes and 355,038 → 355,386 default gzip bytes. The candidate remains below the 368,640-byte limit. The [strict bundle data](strict-assets.json) also retains gzip level 9 and Brotli sizes.

The 6,290,754-byte moderate SSR bootstrap batches used a 256 MiB V8 heap. Baseline peak growth was 54.53, 68.75 and 69.30 MiB. Candidate peak growth was 63.06, 56.73 and 59.56 MiB. All runs stayed below 190 MiB. Both arms also passed the existing four-scale and near-limit tests. The full Canon hosted encoded-size disposition remains recorded in [qualification](QUALIFICATION.md).

## Replay

The same existing fixture entrypoints are used on both arms. Run `replay/run-linked.sh` with the assignment root and arm name to regenerate link records. The separate `packet-pointer.mjs` uses the real Local App provisioning path. Run `replay/run-resource.sh` with the assignment root for strict bundle, SSR, and graph measurements. The root must contain exact built `baseline` and `final` checkouts and an `evidence` output directory. Run `replay/run-visitor.sh` from the same built arms for the retained ECO04/ECO05 browser measurements. Temporary browser profiles and generated probe files are disposable.
