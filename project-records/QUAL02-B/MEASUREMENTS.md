# QUAL02-B economy and resources

Paired isolated builds used Node 22.20.0 and npm 11.7.0 on Darwin arm64. Baseline `963edef0a6ed0a5c7bff793a6cbd630b63feb314`, tree `1e655d82bb08450bf1cad6d556b1b6df405fbb3c`. Candidate `63ba0baaa98997273933e8759662701d22a712f7`, tree `46045fe3f855d69f3c15e0a773ca75a255f4e737`.

## Dependency graph and delivery

The governing comparison is `tests/production-dependency-boundary.editor-dist.test.mts`, which links the namespace profiles with esbuild and uses Node’s default gzip level. All 13 checks passed in both cuts.

| Profile | Baseline raw B | Candidate raw B | Baseline gzip B | Candidate gzip B | Change | Ceiling |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Endpoint Echo | 303,355 | 303,355 | 89,977 | 89,979 | +2 | Strictly below 90,000 |
| Locus | 1,195,421 | 1,195,785 | 362,132 | 362,209 | +77 | 368,640 |

Margins are 21 B for Endpoint Echo and 6,431 B for Locus. The plain LiveMap namespace measured 291,641 gzip B and the Data namespace 291,653 gzip B, each +113 B. The Data entrypoint still defers the authoring composer. No compensating economy change was needed.

The hosted distribution builds separately report the following profiles at gzip level 9. Raw bytes and gzip sizes were identical in both cuts.

| Hosted profile | Raw B | Gzip-9 B |
| --- | ---: | ---: |
| Ordinary | 866,124 | 259,531 |
| Public | 1,215,075 | 367,480 |
| Stock closed | 324,953 | 102,929 |

The cumulative production diff is 36 insertions and 9 deletions across composition, maintained-region reconciliation, and Part operands. These measurements describe the checked builds and workloads. Periodic platform and designated-release qualification remain separate.

## SSR codec peak RSS growth

Both `tests/ssr-bootstrap-codec-memory.test.mts` and `tests/ssr-bootstrap-codec-memory-near-limit.full.test.mts` passed on both cuts. Values are RSS growth in MiB, rounded to two decimals. All payload lengths match between builds. Variation between these runs does not establish a memory improvement.

| Encoded bytes | Baseline MiB | Candidate MiB | Ceiling MiB |
| ---: | ---: | ---: | ---: |
| 1,571,962 | 17.25 | 19.47 | 115 |
| 6,290,754 | 59.25 | 69.98 | 190 |
| 12,582,410 | 125.47 | 126.61 | 260 |
| 27,262,974 | 265.80 | 253.44 | 400 |
| 62,915,858 | 529.53 | 446.77 | 725 |
