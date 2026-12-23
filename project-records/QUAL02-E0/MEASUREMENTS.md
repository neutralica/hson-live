# QUAL02-E0 cumulative resource controls

The first measured assembly was `1dbe1f139f7015815836da2f9d2680d69b132234` / `5a7c7f1d68370c184b7d5f139bd1b4104e924755`. The build used Node 22.20.0, npm 11.7.0 and both repository lockfiles on Darwin 24.6.0 arm64. The residual fixes are qualification fixtures. The root generation is applicable to the final candidate when the packager revalidates identical root inputs, dependencies and output.

## Governing bundle check

`node scripts/run-node-tests.mjs --files tests/production-dependency-boundary.editor-dist.test.mts` passed all 13 checks on the actual cumulative build. It inspected 694 production files and linked the established entrypoint profiles with default Node gzip. The figures are measured on each respective cut.

| Profile | Main gzip bytes | B gzip bytes | C gzip bytes | Cumulative raw bytes | Cumulative gzip bytes | Ceiling |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Endpoint Echo | 89,977 | 89,979 | 89,990 | 303,371 | **89,989** | Strictly below 90,000 |
| Locus | 362,132 | 362,209 | 362,138 | 1,195,801 | **362,222** | 368,640 |

The strict Echo limit leaves at most 10 bytes of permissible growth. Locus has 6,418 bytes of headroom. No compensating production change was required. A fresh exact-candidate build during the extended gate reproduced all 13 checks and the same initial byte counts for each bundle.

The delivered ordinary, public and closed assets measured 866,140 / 1,215,091 / 324,941 raw bytes and 259,542 / 367,491 / 102,926 gzip-9 bytes. These files are distinct from the initial namespace bundle graphs measured above. The build preserved the shipped closed receiver, and the native receipt, graphics and material-budget witnesses exercised it without changing limits.

## SSR peak RSS growth and material budgets

Both existing SSR files ran serially on the assembled production build using their existing process isolation and workload. The table reports peak growth above baseline RSS, in MiB. The suite emitted a positive terminal for each file.

| Encoded bytes | Peak growth MiB | Ceiling MiB |
| ---: | ---: | ---: |
| 1,571,962 | 19.80 | 115 |
| 6,290,754 | 71.44 | 190 |
| 12,582,410 | 125.06 | 260 |
| 27,262,974 | 240.59 | 400 |
| 62,915,858 | 458.95 | 725 |

The complete maintained-graphics suite passed 11 native results, including the original 540,000-character Data disclosure rejection, the admitted 60,000-character fallback and its replacement, and atomic settled fallback/recovery on the View-state UTF-8 limit. The independent provisional material-budget result accepted exactly 4,194,304 code units across two destinations and rejected one additional code unit. These resource results apply to this toolchain and run. Scheduled `resource.periodic` and designated-release artifact qualification retain their separate scope.
