# P13 architecture and LOC census

The four snapshots are direct Git endpoints. Each of the six comparisons runs its own diff. The Wave 3 endpoint is the commit containing this record. Its production content is identical to the combined source commit `9aa23d25ea3a76f2fa87593adbc1faa1827a80a2`.

| Snapshot | Commit or reference | Tree |
| --- | --- | --- |
| Pre-P13 | `91d7b62befdbcb7255e1fba1c7cdf65ee1d8af51` | `4e8edca7d2ad568bf74512d11c41f4e892d1f0fb` |
| Wave 2 | `c091e2255b86c96766f63d0b5fc9ed0d4f6aae72` | `d96740a8b86cc7e8304ea8863ecece91e2413d0c` |
| M3 | `bb366b0854fe3364767e7f98677de89e123926a0` | `cbe9d9c58dee093549ef921b031b11b4b40a3f84` |
| Wave 3 | Commit containing this record | `git rev-parse HEAD^{tree}` in the candidate checkout |

## Counting method

Count tracked regular files in each tree. LOC means physical lines including blank and comment lines, with the last unterminated line included. Production is hand-maintained JavaScript and TypeScript under `src/` with the extensions `.js`, `.mjs`, `.cjs`, `.jsx`, `.ts`, `.mts`, `.cts` and `.tsx`. The named API subsystems use their directories under `src/api/`. Shared native realization is `src/internal/browser-realization/`. Other shared production includes the remaining product source, including cross-API internals, core and Transform. Source-contained tests use the test classification.

Tests include root and editor test trees, marked test and spec files, and text fixtures. Tooling includes root scripts and benchmarks, the checked-in pre-push hook and editor scripts. The new browser case is counted as tooling because it lives in the native qualification runner. Editor counts include maintained editor source, grammars, themes and configuration. Documentation is tracked Markdown, AsciiDoc, reStructuredText and plain text outside the project records. Project records include tracked text and source used to preserve decisions, reviews and technical measurements. Remaining recognized text configuration and lockfiles have a separate row. The [census script](../../scripts/p13-census.mjs) defines the extension and path rules.

Generated paths and `.generated.` files, installed dependencies, disposable artifacts, symlinks, binary assets and unclassified files are excluded. Endpoint deltas use Git Myers numstat with rename detection disabled. A file move can thus appear as an addition and deletion in the appropriate categories. Each run checks that every group's additions minus deletions equal the physical LOC difference, and that each file-count delta reconciles.

## Absolute LOC and files

Each cell is LOC / files.

| Category | Pre-P13 | Wave 2 | M3 | Wave 3 |
| --- | ---: | ---: | ---: | ---: |
| Production | 104,665 / 547 | 106,916 / 550 | 108,178 / 551 | 108,347 / 552 |
| LiveMap | 23,466 / 82 | 24,023 / 83 | 24,055 / 83 | 24,055 / 83 |
| LiveTree | 13,822 / 66 | 13,982 / 66 | 15,061 / 67 | 15,061 / 67 |
| Mirror | 2,950 / 6 | 3,229 / 6 | 3,229 / 6 | 3,229 / 6 |
| Echo | 4,990 / 26 | 5,017 / 26 | 5,025 / 26 | 5,025 / 26 |
| Locus | 7,484 / 36 | 7,585 / 36 | 7,585 / 36 | 7,712 / 36 |
| LiveHost | 2,777 / 11 | 2,800 / 11 | 2,801 / 11 | 2,814 / 11 |
| Hosted continuation | 1,531 / 11 | 1,666 / 11 | 1,762 / 11 | 1,762 / 11 |
| Shared native realization | 1,280 / 6 | 2,195 / 8 | 2,236 / 8 | 2,236 / 8 |
| Other shared production | 46,365 / 303 | 46,419 / 303 | 46,424 / 303 | 46,453 / 304 |
| Tests | 154,492 / 751 | 156,619 / 758 | 156,675 / 758 | 157,193 / 760 |
| Tooling | 6,874 / 50 | 7,210 / 51 | 7,543 / 52 | 7,767 / 53 |
| Editor | 22,181 / 66 | 22,181 / 66 | 22,181 / 66 | 22,181 / 66 |
| Documentation | 67,748 / 133 | 67,761 / 133 | 67,761 / 133 | 67,761 / 133 |
| Project records | 23,384 / 143 | 23,775 / 157 | 25,845 / 162 | 26,034 / 165 |
| Configuration | 12,255 / 8 | 12,255 / 8 | 12,255 / 8 | 12,255 / 8 |

## Direct changes

Each cell is additions / deletions / net LOC.

| Category | Pre-P13 → Wave 2 | Pre-P13 → M3 | Pre-P13 → Wave 3 | Wave 2 → M3 | Wave 2 → Wave 3 | M3 → Wave 3 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Production | +2,678 / −427 / +2,251 | +4,028 / −515 / +3,513 | +4,246 / −564 / +3,682 | +1,389 / −127 / +1,262 | +1,630 / −199 / +1,431 | +241 / −72 / +169 |
| LiveMap | +667 / −110 / +557 | +703 / −114 / +589 | +704 / −115 / +589 | +40 / −8 / +32 | +41 / −9 / +32 | +1 / −1 / +0 |
| LiveTree | +290 / −130 / +160 | +1,412 / −173 / +1,239 | +1,412 / −173 / +1,239 | +1,124 / −45 / +1,079 | +1,124 / −45 / +1,079 | +0 / −0 / +0 |
| Mirror | +356 / −77 / +279 | +356 / −77 / +279 | +356 / −77 / +279 | +0 / −0 / +0 | +0 / −0 / +0 | +0 / −0 / +0 |
| Echo | +50 / −23 / +27 | +71 / −36 / +35 | +71 / −36 / +35 | +21 / −13 / +8 | +21 / −13 / +8 | +0 / −0 / +0 |
| Locus | +130 / −29 / +101 | +130 / −29 / +101 | +284 / −56 / +228 | +0 / −0 / +0 | +176 / −49 / +127 | +176 / −49 / +127 |
| LiveHost | +32 / −9 / +23 | +34 / −10 / +24 | +65 / −28 / +37 | +2 / −1 / +1 | +34 / −20 / +14 | +32 / −19 / +13 |
| Hosted continuation | +166 / −31 / +135 | +276 / −45 / +231 | +276 / −45 / +231 | +136 / −40 / +96 | +136 / −40 / +96 | +0 / −0 / +0 |
| Shared native realization | +920 / −5 / +915 | +970 / −14 / +956 | +970 / −14 / +956 | +54 / −13 / +41 | +54 / −13 / +41 | +0 / −0 / +0 |
| Other shared production | +67 / −13 / +54 | +76 / −17 / +59 | +108 / −20 / +88 | +12 / −7 / +5 | +44 / −10 / +34 | +32 / −3 / +29 |
| Tests | +2,170 / −43 / +2,127 | +2,226 / −43 / +2,183 | +2,747 / −46 / +2,701 | +58 / −2 / +56 | +580 / −6 / +574 | +522 / −4 / +518 |
| Tooling | +336 / −0 / +336 | +669 / −0 / +669 | +893 / −0 / +893 | +347 / −14 / +333 | +571 / −14 / +557 | +225 / −1 / +224 |
| Editor | +0 / −0 / +0 | +0 / −0 / +0 | +0 / −0 / +0 | +0 / −0 / +0 | +0 / −0 / +0 | +0 / −0 / +0 |
| Documentation | +24 / −11 / +13 | +24 / −11 / +13 | +24 / −11 / +13 | +0 / −0 / +0 | +0 / −0 / +0 | +0 / −0 / +0 |
| Project records | +391 / −0 / +391 | +2,461 / −0 / +2,461 | +2,650 / −0 / +2,650 | +2,070 / −0 / +2,070 | +2,259 / −0 / +2,259 | +189 / −0 / +189 |
| Configuration | +0 / −0 / +0 | +0 / −0 / +0 | +0 / −0 / +0 | +0 / −0 / +0 | +0 / −0 / +0 | +0 / −0 / +0 |


## Architectural attribution

The largest recorded Wave 2 to M3 increases were in LiveTree for direct receiving attachment and in hosted continuation for ordinary orchestration. M3 removed use of the projected graph and shadow replay on the ordinary path. The Mirror directory itself had zero line changes during this cutover. Its retained code still serves explicit reflection and historical continuation. Shared native placement continued in the same subsystem and M3's direct attachment reuses it. The census makes no claim of source deletion for the retired ordinary execution path.

M3 to Wave 3 applies the M5-B delta. Production growth is concentrated in Locus admission, execution and egress qualification, LiveHost association, and shared trusted context and binding support. Native realization, LiveTree, Echo, Mirror and continuation source had no additional change. LiveMap adds the selected binding to Document delivery registration. See the [combined qualification](QUALIFICATION.md) for the remaining Mirror callers and the preserved [M3 measurements](../hson-p13-m3/MEASUREMENTS.json) for graph, traversal, clone, heap and transfer comparisons.

## Extend after the next milestone

Run from a local repository containing all of the commits. Substitute the exact next endpoint or append it as another argument. The output includes commit and tree identities, absolute file counts and line counts, and additions, deletions, net lines and file-count changes for every pair. Use the same classification rules for M4 and closure.

```sh
node scripts/p13-census.mjs \
  91d7b62befdbcb7255e1fba1c7cdf65ee1d8af51 \
  c091e2255b86c96766f63d0b5fc9ed0d4f6aae72 \
  bb366b0854fe3364767e7f98677de89e123926a0 \
  HEAD
```
