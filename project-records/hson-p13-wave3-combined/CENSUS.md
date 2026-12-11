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


## M4 checkpoint

This appendix measures the internal approval checkpoint at `2d54a1c63b7c5c291c5f91c8bb902912acb10542`, tree `55c0f7d539134bf18b84e961ac97bd91c42c2abf`. Its production content is identical to `4416e6860f3ed349842c9f0abca7a44942ca69af`. The integrated Wave 3 endpoint is `e7560b97b06487ba38b24b80b9a1121b3e0540e0`, tree `7ab9248e63da7ab2bba4774abc6e0386375355ef`. The Pre-P13 → Wave 3 deltas are in the original table above. [Capability and approval record](../hson-p13-m4/CHECKPOINT.md)

The endpoint cells are physical LOC / files. Delta cells show additions / deletions / net LOC and net files. The report uses the same Git classification, Myers diff and reconciliation as the original census.

| Category | Pre-P13 | Integrated Wave 3 | M4 checkpoint | Pre-P13 → checkpoint | Wave 3 → checkpoint |
| --- | ---: | ---: | ---: | ---: | ---: |
| Production | 104,665 / 547 | 108,347 / 552 | 108,327 / 553 | +4,256 / −594 / +3,662 (+6 files) | +76 / −96 / −20 (+1 files) |
| LiveMap | 23,466 / 82 | 24,055 / 83 | 24,055 / 83 | +704 / −115 / +589 (+1 files) | +0 / −0 / +0 (+0 files) |
| LiveTree | 13,822 / 66 | 15,061 / 67 | 15,061 / 67 | +1,412 / −173 / +1,239 (+1 files) | +0 / −0 / +0 (+0 files) |
| Mirror | 2,950 / 6 | 3,229 / 6 | 3,229 / 6 | +356 / −77 / +279 (+0 files) | +0 / −0 / +0 (+0 files) |
| Echo | 4,990 / 26 | 5,025 / 26 | 5,025 / 26 | +71 / −36 / +35 (+0 files) | +0 / −0 / +0 (+0 files) |
| Locus | 7,484 / 36 | 7,712 / 36 | 7,712 / 36 | +284 / −56 / +228 (+0 files) | +0 / −0 / +0 (+0 files) |
| LiveHost | 2,777 / 11 | 2,814 / 11 | 2,814 / 11 | +65 / −28 / +37 (+0 files) | +0 / −0 / +0 (+0 files) |
| Hosted continuation | 1,531 / 11 | 1,762 / 11 | 1,742 / 12 | +286 / −75 / +211 (+1 files) | +76 / −96 / −20 (+1 files) |
| Shared native realization | 1,280 / 6 | 2,236 / 8 | 2,236 / 8 | +970 / −14 / +956 (+2 files) | +0 / −0 / +0 (+0 files) |
| Other shared production | 46,365 / 303 | 46,453 / 304 | 46,453 / 304 | +108 / −20 / +88 (+1 files) | +0 / −0 / +0 (+0 files) |
| Tests | 154,492 / 751 | 157,193 / 760 | 157,200 / 760 | +2,758 / −50 / +2,708 (+9 files) | +11 / −4 / +7 (+0 files) |
| Tooling | 6,874 / 50 | 7,767 / 53 | 7,771 / 53 | +897 / −0 / +897 (+3 files) | +4 / −0 / +4 (+0 files) |

- **Eliminated.** The ordinary shipped module no longer includes the historical projected planners or the explicit projected adoption module. The ordinary lifecycle no longer retains duplicated projected withdrawal or failure branches. A build assertion rejects the old planner entering the shipped asset.
- **Relocated.** The still-public explicit hosted transport entry point supplies its existing exact projected adoption and linked-editing implementation through its lazy private composition module. The LiveMap semantic verification, shared native placement and LiveTree resource managers stay with their existing owners.
- **Continuing checks.** The same ordinary direct implementation qualifies current LiveMap occurrence resolution and native custody. The six production Mirror files still contain 3,229 lines for the remaining explicit callers. The ordinary bundle keeps the shared failure class at this checkpoint.

### Matched hosted transfer and runtime

Both the counter and Deck used the retained P13-C route fixtures and Chrome 159.0.8154.58 with Node 22.20.0 and npm 11.7.0. A cold cache-disabled visit fetched one identity-encoded module. The served bytes matched each unmodified build by SHA-256. A separate instrumented load counted named sites and sampled V8 objects without changing the measured transfer asset.

| Measure for each fixture | Integrated Wave 3 | M4 checkpoint | Delta |
| --- | ---: | ---: | ---: |
| Hosted module body bytes | 1,125,214 | 1,064,859 | −60,355 |
| Resource Timing transfer bytes | 1,125,514 | 1,065,159 | −60,355 |
| CDP network bytes | 1,125,491 | 1,065,136 | −60,355 |

The build hashes were `d339475c2cdaed2b38dd0f52891f0752ce2772189f13be87d13fdf6d10296575` and `fb0cc40a48812d3726e129e4b2a9bdf15e58d519a89cabe30de2fece118bdf8b`, respectively. The body reduction was 5.36%.

| Settled position | Canonical nodes / projected nodes | Exact native peers | Sparse identities |
| --- | ---: | ---: | ---: |
| Counter initial | 18 / 0 | 10 | 1 |
| Counter increment | 18 / 0 | 10 | 1 |
| Deck initial | 41 / 0 | 24 | 8 |
| Deck slide replacement | 47 / 0 | 28 | 10 |
| Deck retained move | 47 / 0 | 28 | 10 |

| Work measured at each endpoint | Counter increment | Deck slide replacement | Deck retained move |
| --- | ---: | ---: | ---: |
| `clone_live_root` calls | 3 | 5 | 5 |
| `clone_node` calls | 16 | 68 | 42 |
| `clone_hson_node` calls | 97 | 1,267 | 1,269 |
| Browser plan calls | 7 | 7 | 4 |
| Browser plan Element visits | 49 | 118 | 72 |
| Profiled LiveTree subtree visits | 34 | 86 | 92 |
| Projected shadow applications | 0 | 0 | 0 |

The graph, clone and traversal counts match at both endpoints. The sampled retaining path reaches the accepted Library-state `root` through the attachment's aggregate. In each settled successor sample the previous root collected. Both fixtures accepted repeated disposal and retained their native body after release. After dropping diagnostic roots and forcing collection, no tracked initial or final graph, attachment, native correspondence, occurrence token or resource release object remained alive. The Deck startup sample recorded five weak occurrence tokens on Wave 3 and six on the checkpoint, with six at slide replacement and seven at retained move on both. Counts of live weak references can vary with collection timing. The raw file includes object and unshared backing byte samples for the selected groups. [Matched detailed measurements](../hson-p13-m4/MEASUREMENTS.json)

Use the existing [P13-C fixture and instrumented measurement record](../hson-p13-m3/QUALIFICATION.md#matched-counter-and-deck-measurements) for the workload and method. The checkpoint instrumentation inspects the current attachment's installed Document, native set, weak occurrence indexes and runtime-owned release callbacks. It counts the same named clone, browser plan and traversal sites. Each instrumented trial takes a V8 heap snapshot after installation, each Action or move, and after repeated disposal. The original asset is measured separately against the selected loopback route, with browser cache disabled.

## M4 direct attachment

The implementation and native qualification endpoint is `cb263635b1f67e67ab8509aafdaef4788cf1e61a` with tree `13258d744300165b71ac1628ea00874701526ae5`. Pre-P13 is `91d7b62befdbcb7255e1fba1c7cdf65ee1d8af51`. Integrated Wave 3 is `e7560b97b06487ba38b24b80b9a1121b3e0540e0`. This appendix uses the same tracked physical-line and file rules. Each endpoint cell gives LOC / files. Deltas give additions / deletions / net LOC and net files. [Retirement and capability inventory](../hson-p13-m4/RETIREMENT.md)

| Category | Pre-P13 | Integrated Wave 3 | M4 candidate | Pre-P13 → Wave 3 | Pre-P13 → M4 | Wave 3 → M4 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Production | 104,665 / 547 | 108,347 / 552 | 104,951 / 548 | +4,246 / −564 / +3,682 (+5 files) | +4,824 / −4,538 / +286 (+1 files) | +1,148 / −4,544 / −3,396 (−4 files) |
| LiveMap | 23,466 / 82 | 24,055 / 83 | 23,960 / 83 | +704 / −115 / +589 (+1 files) | +826 / −332 / +494 (+1 files) | +139 / −234 / −95 (+0 files) |
| LiveTree | 13,822 / 66 | 15,061 / 67 | 15,583 / 70 | +1,412 / −173 / +1,239 (+1 files) | +2,099 / −338 / +1,761 (+4 files) | +755 / −233 / +522 (+3 files) |
| Mirror | 2,950 / 6 | 3,229 / 6 | 0 / 0 | +356 / −77 / +279 (+0 files) | +0 / −2,950 / −2,950 (−6 files) | +0 / −3,229 / −3,229 (−6 files) |
| Echo | 4,990 / 26 | 5,025 / 26 | 5,025 / 26 | +71 / −36 / +35 (+0 files) | +81 / −46 / +35 (+0 files) | +11 / −11 / +0 (+0 files) |
| Locus | 7,484 / 36 | 7,712 / 36 | 7,712 / 36 | +284 / −56 / +228 (+0 files) | +284 / −56 / +228 (+0 files) | +0 / −0 / +0 (+0 files) |
| LiveHost | 2,777 / 11 | 2,814 / 11 | 2,814 / 11 | +65 / −28 / +37 (+0 files) | +65 / −28 / +37 (+0 files) | +0 / −0 / +0 (+0 files) |
| Hosted continuation | 1,531 / 11 | 1,762 / 11 | 1,142 / 9 | +276 / −45 / +231 (+0 files) | +334 / −723 / −389 (−2 files) | +185 / −805 / −620 (−2 files) |
| Shared native realization | 1,280 / 6 | 2,236 / 8 | 2,266 / 9 | +970 / −14 / +956 (+2 files) | +1,009 / −23 / +986 (+3 files) | +40 / −10 / +30 (+1 files) |
| Other shared production | 46,365 / 303 | 46,453 / 304 | 46,449 / 304 | +108 / −20 / +88 (+1 files) | +126 / −42 / +84 (+1 files) | +18 / −22 / −4 (+0 files) |

The six production Mirror files account for 3,229 removed LOC. The continuation deletions retire projected adoption, prior-shell reuse and the explicit projected hosted path. LiveMap drops projected registration preflight and the private Mirror observation sidecar. LiveTree keeps the linked command lowerings and adds local admission delivery, native attachment ownership and exact release checks. The new native work qualifies the existing graph and resource custody without a permanent duplicate semantic graph.

### Matched runtime

The same P13-C counter and Deck routes ran cold in Chrome 159.0.8154.58 on the same local host. Each fetched one uncached, identity-encoded shipped module. Hashes matched the served asset and the build. The runtime samples used separate instrumented loads. The production bootstrap input scan found zero Mirror modules. [Raw samples](../hson-p13-m4/MEASUREMENTS.json)

| Measure for each fixture | Integrated Wave 3 | M4 | Delta |
| --- | ---: | ---: | ---: |
| Hosted JavaScript body bytes | 1,125,214 | 1,073,621 | −51,593 |
| Resource Timing transfer bytes | 1,125,514 | 1,073,921 | −51,593 |
| CDP network bytes | 1,125,491 | 1,073,898 | −51,593 |

The M4 asset SHA-256 was `45ec6d0b2a0844995d4d3b2432217a111d0c45c5ed752019bc04e43e5649deb8`. Settled graph counts, clone and traversal work, and sampled V8 bytes matched Wave 3 in both workloads.

| Position | Canonical / projected / exact native / sparse identities | Shallow clone calls / deep clone entries / editor root clones | Traversal passes / visited nodes | V8 canonical objects / own bytes / backing bytes | V8 correspondence own / backing bytes |
| --- | ---: | ---: | ---: | ---: | ---: |
| counter initial | 18 / 0 / 10 / 1 | — | — | 38 / 528 / 2968 | 48 / 292 |
| counter increment | 18 / 0 / 10 / 1 | 16 / 97 / 3 | 2 / 34 | 38 / 712 / 224 | 48 / 292 |
| deck initial | 41 / 0 / 24 / 8 | — | — | 90 / 1244 / 7036 | 48 / 588 |
| deck slide | 47 / 0 / 28 / 10 | 68 / 1267 / 5 | 4 / 86 | 102 / 1948 / 600 | 48 / 668 |
| deck move | 47 / 0 / 28 / 10 | 42 / 1269 / 5 | 2 / 92 | 102 / 1948 / 600 | 48 / 668 |

At each settled position the V8 retaining path from the attachment ended at the selected LiveMap Library root. Both workloads collected their superseded semantic roots. After repeated normal disposal and GC, no tracked canonical nodes, attachments, correspondence indexes, overlays, occurrences or resource releases survived. The adopted native bodies remained as static presentations. The counter and Deck samples do not measure whole-process peak memory.

## Fourth-wave qualification

The exact input commits are the same pre-P13 and integrated Wave 3 endpoints above, M4 `2aff4fdff7a1c422315a3058c6b842726dcbfdbc`, M6 `fc0275baa55ebb1b9623e84a60d6b8fb81582993`, and M7-B `974f804870f136e18b7e3d9537f9587d5a640975`. The combined census endpoint is the commit containing this appendix. It retains the reviewed production tree from `41ff0726`. Counts follow the same physical-line rules and direct Git comparisons. [Qualified inputs and review](../hson-p13-wave4-combined/QUALIFICATION.md)

Absolute cells show physical LOC and tracked file count.

| Category | Pre-P13 | Integrated Wave 3 | Exact M4 | Exact M6 | Exact M7-B | Wave 4 combined |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Production | 104,665 / 547 | 108,347 / 552 | 104,951 / 548 | 108,624 / 554 | 108,625 / 553 | 105,432 / 551 |
| LiveMap | 23,466 / 82 | 24,055 / 83 | 23,960 / 83 | 24,055 / 83 | 24,071 / 83 | 23,976 / 83 |
| LiveTree | 13,822 / 66 | 15,061 / 67 | 15,583 / 70 | 15,061 / 67 | 15,061 / 67 | 15,502 / 70 |
| Mirror | 2,950 / 6 | 3,229 / 6 | 0 / 0 | 3,229 / 6 | 3,229 / 6 | 0 / 0 |
| Echo | 4,990 / 26 | 5,025 / 26 | 5,025 / 26 | 5,025 / 26 | 5,046 / 26 | 5,046 / 26 |
| Locus | 7,484 / 36 | 7,712 / 36 | 7,712 / 36 | 7,735 / 36 | 7,938 / 37 | 7,960 / 37 |
| LiveHost | 2,777 / 11 | 2,814 / 11 | 2,814 / 11 | 3,032 / 12 | 2,814 / 11 | 3,050 / 12 |
| Hosted continuation | 1,531 / 11 | 1,762 / 11 | 1,142 / 9 | 1,762 / 11 | 1,777 / 11 | 1,147 / 9 |
| Shared native realization | 1,280 / 6 | 2,236 / 8 | 2,266 / 9 | 2,236 / 8 | 2,236 / 8 | 2,266 / 9 |
| Other shared production | 46,365 / 303 | 46,453 / 304 | 46,449 / 304 | 46,489 / 305 | 46,453 / 304 | 46,485 / 305 |
| Tests | 154,492 / 751 | 157,193 / 760 | 153,957 / 751 | 157,888 / 762 | 157,846 / 763 | 154,668 / 756 |
| Tooling | 6,874 / 50 | 7,767 / 53 | 7,774 / 53 | 7,767 / 53 | 7,769 / 53 | 7,765 / 53 |
| Editor | 22,181 / 66 | 22,181 / 66 | 22,181 / 66 | 22,181 / 66 | 22,181 / 66 | 22,181 / 66 |
| Documentation | 67,748 / 133 | 67,761 / 133 | 67,728 / 133 | 67,761 / 133 | 67,761 / 133 | 67,728 / 133 |
| Project records | 23,384 / 143 | 26,034 / 165 | 27,887 / 168 | 26,085 / 166 | 26,092 / 166 | 28,156 / 173 |
| Configuration | 12,255 / 8 | 12,255 / 8 | 12,251 / 8 | 12,255 / 8 | 12,255 / 8 | 12,251 / 8 |

Endpoint deltas give LOC additions, deletions and signed net, followed by files added and removed. Each column uses its own endpoint diff.

| Category | Wave 3 → M4 | Wave 3 → M6 | Wave 3 → M7-B | Wave 3 → combined | Pre-P13 → combined | M4 → combined |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Production | +1,148 / −4,544 / −3,396 (+4 / −8) | +420 / −143 / +277 (+2 / +0) | +317 / −39 / +278 (+1 / +0) | +1,904 / −4,819 / −2,915 (+7 / −8) | +5,551 / −4,784 / +767 (+12 / −8) | +759 / −278 / +481 (+3 / +0) |
| LiveMap | +139 / −234 / −95 (+0 / +0) | +0 / +0 / +0 (+0 / +0) | +23 / −7 / +16 (+0 / +0) | +162 / −241 / −79 (+0 / +0) | +843 / −333 / +510 (+1 / +0) | +23 / −7 / +16 (+0 / +0) |
| LiveTree | +755 / −233 / +522 (+3 / +0) | +0 / +0 / +0 (+0 / +0) | +0 / +0 / +0 (+0 / +0) | +758 / −317 / +441 (+3 / +0) | +2,101 / −421 / +1,680 (+4 / +0) | +4 / −85 / −81 (+0 / +0) |
| Mirror | +0 / −3,229 / −3,229 (+0 / −6) | +0 / +0 / +0 (+0 / +0) | +0 / +0 / +0 (+0 / +0) | +0 / −3,229 / −3,229 (+0 / −6) | +0 / −2,950 / −2,950 (+0 / −6) | +0 / +0 / +0 (+0 / +0) |
| Echo | +11 / −11 / +0 (+0 / +0) | +0 / +0 / +0 (+0 / +0) | +22 / −1 / +21 (+0 / +0) | +33 / −12 / +21 (+0 / +0) | +102 / −46 / +56 (+0 / +0) | +22 / −1 / +21 (+0 / +0) |
| Locus | +0 / +0 / +0 (+0 / +0) | +65 / −42 / +23 (+0 / +0) | +246 / −20 / +226 (+1 / +0) | +309 / −61 / +248 (+1 / +0) | +587 / −111 / +476 (+1 / +0) | +309 / −61 / +248 (+1 / +0) |
| LiveHost | +0 / +0 / +0 (+0 / +0) | +319 / −101 / +218 (+1 / +0) | +0 / +0 / +0 (+0 / +0) | +337 / −101 / +236 (+1 / +0) | +397 / −124 / +273 (+1 / +0) | +337 / −101 / +236 (+1 / +0) |
| Hosted continuation | +185 / −805 / −620 (+0 / −2) | +0 / +0 / +0 (+0 / +0) | +26 / −11 / +15 (+0 / +0) | +211 / −826 / −615 (+0 / −2) | +350 / −734 / −384 (+0 / −2) | +28 / −23 / +5 (+0 / +0) |
| Shared native realization | +40 / −10 / +30 (+1 / +0) | +0 / +0 / +0 (+0 / +0) | +0 / +0 / +0 (+0 / +0) | +40 / −10 / +30 (+1 / +0) | +1,009 / −23 / +986 (+3 / +0) | +0 / +0 / +0 (+0 / +0) |
| Other shared production | +18 / −22 / −4 (+0 / +0) | +36 / +0 / +36 (+1 / +0) | +0 / +0 / +0 (+0 / +0) | +54 / −22 / +32 (+1 / +0) | +162 / −42 / +120 (+2 / +0) | +36 / +0 / +36 (+1 / +0) |
| Tests | +948 / −4,184 / −3,236 (+2 / −11) | +695 / +0 / +695 (+2 / +0) | +653 / +0 / +653 (+3 / +0) | +2,705 / −5,230 / −2,525 (+7 / −11) | +5,351 / −5,175 / +176 (+16 / −11) | +1,766 / −1,055 / +711 (+5 / +0) |
| Tooling | +37 / −30 / +7 (+0 / +0) | +0 / +0 / +0 (+0 / +0) | +4 / −2 / +2 (+0 / +0) | +68 / −70 / −2 (+0 / +0) | +932 / −41 / +891 (+3 / +0) | +31 / −40 / −9 (+0 / +0) |
| Editor | +0 / +0 / +0 (+0 / +0) | +0 / +0 / +0 (+0 / +0) | +0 / +0 / +0 (+0 / +0) | +0 / +0 / +0 (+0 / +0) | +0 / +0 / +0 (+0 / +0) | +0 / +0 / +0 (+0 / +0) |
| Documentation | +68 / −101 / −33 (+0 / +0) | +0 / +0 / +0 (+0 / +0) | +0 / +0 / +0 (+0 / +0) | +72 / −105 / −33 (+0 / +0) | +96 / −116 / −20 (+0 / +0) | +4 / −4 / +0 (+0 / +0) |
| Project records | +1,853 / +0 / +1,853 (+3 / +0) | +51 / +0 / +51 (+1 / +0) | +58 / +0 / +58 (+1 / +0) | +2,122 / +0 / +2,122 (+8 / +0) | +4,772 / +0 / +4,772 (+30 / +0) | +269 / +0 / +269 (+5 / +0) |
| Configuration | +0 / −4 / −4 (+0 / +0) | +0 / +0 / +0 (+0 / +0) | +0 / +0 / +0 (+0 / +0) | +0 / −4 / −4 (+0 / +0) | +0 / −4 / −4 (+0 / +0) | +0 / +0 / +0 (+0 / +0) |

The Mirror deletion is genuine retirement. The remaining continuation and LiveTree rows include relocated subject resolution, native custody, qualified edit and release responsibilities. The six old Mirror files account for 3,229 Wave 3 LOC. The subsequent fixture-only linked constructor and unused continuation capture also disappear. New machinery covers issuer selection and finite registry residency, retained binding dependencies, terminal work admission and custody, and targeted native withdrawal. Test, tooling, editor and documentation deltas are recorded separately. [Retirement and test disposition](../hson-p13-wave4-combined/RETIREMENT.md)

### Matched shipped transfer

Both the counter and co-resident Deck routes ran cold on Chrome 159.0.8154.58. Each loaded one uncached, identity-encoded shipped module. The Action probes advanced authority and presentation. [Combined raw transfer](../hson-p13-wave4-combined/TRANSFER.json), [M3 raw graph, clone, traversal, heap and disposal](../hson-p13-m3/MEASUREMENTS.json), [matched M4 raw samples](../hson-p13-m4/MEASUREMENTS.json)

| Bytes per route | Integrated Wave 3 | Exact M4 | Wave 4 combined | Wave 3 → combined | M4 → combined |
| --- | ---: | ---: | ---: | ---: | ---: |
| Shipped JavaScript body | 1,125,214 | 1,073,621 | 1,074,126 | −51,088 | +505 |
| Resource Timing transfer | 1,125,514 | 1,073,921 | 1,074,426 | −51,088 | +505 |
| CDP network | 1,125,491 | 1,073,898 | 1,074,403 | −51,088 | +505 |

The earlier matched graph and memory numbers apply to the given settled positions of the P13-C counter and Deck workloads. The sampled V8 sizes cover selected graph and correspondence objects, with GC samples after repeated disposal. They do not measure peak memory, whole-process retained size, all authored shapes or general workload latency. The combined placement checkpoint independently reproduced 18 canonical nodes, 10 exact native correspondences and one sparse identity for its receiving counter. Graph, traversal, clone and sampled heap results for M3 and M4 are retained with their original workload boundaries. The combined wave repeated transfer. Runtime effects beyond those witnesses remain unmeasured.
