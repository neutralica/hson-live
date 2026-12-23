# QUAL02-E1 cumulative measurements

All profiles and ceilings remain as previously established. No ceiling increase, profile substitution, or capability removal was made.

## Bundles and receiver controls

| Profile | Cumulative measurement | Ceiling | Result |
| --- | ---: | ---: | --- |
| Endpoint Echo | 89,989 gzip bytes | strictly below 90,000 | pass; 11 bytes below the exclusive bound |
| Locus | 362,222 gzip bytes | 368,640 | pass; 6,418 bytes of headroom |
| Closed hosted asset | 102,926 gzip-9 bytes | existing ceiling | pass in its distinct delivered-asset profile |

The exact cumulative dependency-boundary witness passed all 13 checks over 694 production files. Its component results and initial, ordinary, public and closed delivered assets remain distinct in `project-records/QUAL02-E0/MEASUREMENTS.md`.

## SSR memory

Both SSR suites passed on their existing workloads. Peak RSS growth remained below each established limit:

| Encoded bytes | Growth MiB | Ceiling MiB |
| ---: | ---: | ---: |
| 1,571,962 | 19.80 | 115 |
| 6,290,754 | 71.44 | 190 |
| 12,582,410 | 125.06 | 260 |
| 27,262,974 | 240.59 | 400 |
| 62,915,858 | 458.95 | 725 |

## Native graphics and material budget

The full maintained-graphics suite passed 11 native results, including disclosure rejection, admitted fallback and replacement, and atomic recovery. The material-budget control accepted exactly 4,194,304 code units across two destinations and rejected one additional code unit. The shipped closed receiver remained intact and passed its cumulative controls.

These results apply to the measured Node 22.20.0, npm 11.7.0, Darwin arm64 and browser/toolchain profile. `resource.periodic` retains its scheduled six-family host/tool/browser matrix.
