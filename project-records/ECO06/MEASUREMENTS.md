# ECO06 cumulative measurements

These are distinct matched experiments unless called longitudinal. Do not add their percentages: cuts, workloads and sample methods differ. Original raw data and methods remain at the evidence locations listed in `provenance.json`.

## Physical code census

Fresh `git archive` census of tracked regular files with extensions `.js`, `.jsx`, `.mjs`, `.cjs`, `.ts`, `.tsx`, `.mts`, `.cts` under `src`, `tests`, `scripts`, `editors`; lines are newline counts plus a final non-newline-terminated line. `src` alone is the production-source boundary. Generated/untracked build output, docs and records are excluded. These numbers include unrelated work between widely separated cuts; they are not attributed exclusively to ARCH/ECO.

| Commit and scope | All four directories | src alone |
| --- | ---: | ---: |
| ARCH01 stocktaking `dcf08b58` | 314,547 | 128,539 |
| immediate pre-ARCH02 `a9490f25` | 331,483 | 134,924 |
| before ARCH01 A/B `8c8daee0` | 332,355 | 135,247 |
| retirement candidate `6ebf0ddc` | 330,044 | 134,282 |
| final `ae4eaef7` | 331,335 | 135,119 |

Thus stocktaking → final is **+16,788** code and **+6,580** src lines; pre-ARCH02 → final is **−148** code and **+195** src lines. The narrower A/B plus C-II-A retirement interval removes **2,311** net code and **965** net src lines. Neither consistent cumulative boundary supports a 6,000-line net reduction. `git diff --shortstat` independently gives 3,096 deleted and 785 added lines across the four directories on that narrower interval, including all file extensions. The final ARCH01-C-II-B report's slightly different 331,332 count uses its own JS/TS inventory boundary; its src 135,119 agrees.

## Delivery and strict resources

Final exact link raw/gzip-9/Brotli bytes: stock **324,434 / 102,715 / 88,270**; empty-extraction stock **301,105 / 96,822 / 83,238**; context-free Action **359,241 / 114,067 / 95,961**; informational packet **361,206 / 116,153 / 99,391**; unsigned scalar Query **367,506 / 118,290 / 101,167**; typed Part **385,593 / 123,965 / 105,914**; reviewed maintained graph **364,700 / 119,018 / 101,666**; visitor **394,059 / 127,155 / 108,446**. Final default stock is 2,715 gzip bytes above the approximate 100,000 direction; empty extraction is a separately approved envelope. Capability-specific paths omit unneeded scheduler/Part/rich/visitor modules as independently measured.

ECO01-B's matched context-free Action link was 136,668 → 113,095 gzip bytes; pointer packet 141,677 → 118,303. These are matched comparisons at that cut, not a claim that all final configured links have the same reduction. Strict final Locus default-gzip is **355,386** against **368,640**, leaving **13,254 bytes**. ECO01-A's matched Locus reconciliation-only → candidate was 377,514 → 353,234, restoring that earlier exceeded ceiling.

ECO03-B-II-B moderate 6,290,754-byte SSR pairs on Node 22.20 had baseline RSS growth 189.97–197.27 MiB and candidate 53.20–68.69 MiB; Node 22.12 candidate 58.66–68.64 MiB. These are independent paired observations, not heap-retention figures. Final exact three moderate candidate runs were 63.06, 56.73 and 59.56 MiB, all below the strict 190 MiB growth bound; four-scale and near-limit controls passed. The scheduled wider matrix remains open.

## Canon, composition and browser work

At 383 recipes, matched ECO03-B-II-A topology capture admission median **10,195.4 → 6,778.9 ms**, sampled cumulative allocation **13,044.2 → 7,520.0 MiB**, separate-process peak RSS **1,077.8 → 699.4 MiB**; capture/decode count 2 → 1. The later, separately paired ECO03-B-II-B codec experiment measured **4,628.3 → 1,188.3 ms**, sampled allocation **7,533.3 → 2,107.8 MiB**, and peak RSS **685.7 → 390.2 MiB**. They are not an end-to-end compounded estimate. Output fingerprints matched in each experiment.

ECO05's matched full Canon unrelated write reduced Part expansions **899 → 0**, median wall **184.94 → 1.64 ms** and sampled allocation **360.39 → 1.41 MiB**; unchanged write **319.87 → 151.57 ms**, allocation **696.23 → 338.21 MiB**. Scalar and rejected writes still expanded 1,798 Parts on both arms. Sparse admission copied overlay entries 404,550 → 0. Direct full-catalogue native attachment retained native peers; ordinary hosted delivery hit the 383-recipe encoded-size limit.

ECO02's matched 1,000-sibling changing wide fixture synchronous mean **24.17 → 10.67 ms** and allocation **79.32 → 28.21 MB/event**; Deck SVG instrument **1.53 → 0.98 ms**, **2.03 → 1.03 MB/event**. The structured-CSS Deck control remained near 1.68 → 1.66 ms because it falls outside the accounting proof. ECO04's separate matched wide control was **10.838 → 8.242 ms**, **28.250 → 20.616 MB/event**, retaining the same live scan counts. These observations are not additive. ECO05's visitor paired single-launch control was **7.55 → 1.40 ms** and **12.31 → 6.69 MiB/op**, with changing graph operations **38 → 18** and equal output **19 → 0**. Its six native visitor episodes matched output, peers, styles, listeners and ordered mutations.

ARCH02's matched 153-second outage generated **169 → 7** refused POSTs; restoration traffic had different issuer lease outcomes, so it is not a same-Session restoration comparison. A separate same-Session witness retained text nodes and listeners with zero new native peers. Final exact visitor replay matched six episodes; changing dispatch median **1.10 → 1.00 ms** and sampled allocation **325.02 → 319.58 MiB per 48 events** against its immediate parent. Equal dispatch mutations were zero on both arms.
