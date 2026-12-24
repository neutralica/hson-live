# ECO05 dependency-directed evaluation and composition economy

| Custody | Commit | Tree | Ordinary receipt |
| --- | --- | --- | --- |
| Integrated main | `d180c716e1017547a1969baff867ed67aa536248` | `a11dc26650e347a7ef409ea88854b18cd1d6f54f` | `attempt-WOWMbn` |
| ECO05 candidate | `d124c523c7f0a28295686e454a041dbc0aafad8d` | `91e2ba061287b892d1da6dbd136db873b5961745` | `attempt-Zg8yq6` |

The candidate is the single child of the integrated baseline and is retained at `candidate/ECO05`. The ordinary receipt and its lock-scoped eligibility check passed. Sol cleared the exact candidate after remediation. The extended gate passed 23 of 24 stages. The final editor Local App process suite reported Darwin `kill EPERM` while inspecting an owned process group. The unchanged harness reproduced the refusal against integrated main. See [qualification terminals](QUALIFICATION.md).

## Evidence and proof boundaries

The investigation replayed retained Canon, Deck, wide-page and visitor specimens. It used the established complete implementation at the integrated baseline as its reference.

- Maintained Data and Query evaluation first checks accepted effects against all statically governed source arms and receiving destinations. Disjoint scalar effects must preserve canonical lookup and projection charges. Whole-object reads cover every descendant. Shape edits, movement, replacement, definition changes, withdrawal and receiving replay keep the full path. Query reuse follows the transitive Query graph, keeps installed lifetime and result ownership, and replays the charged work of the prior accepted evaluation. Selective Query reuse applies when no maintained Data plan participates. Guarded writes with Data receivers can still use the whole-pass disjointness proof.
- Direct maintained regions record the Libraries and paths they consulted, including availability reads and selected Part collections. A hit requires the same Library binding, live root content version and continuing region owner. It debits the original render charge. A wide read footprint broadens to a whole-Library dependency. Event and executable presentation, reviewed iterators, resource checks and uncertain Data changes use complete preparation. Region proofs carry lightweight path evidence and weak references to installed material.
- The reviewed browser receiver reuses the qualified visitor Document stage before Part result text. It requires the same authority position, disclosure, unchanged presentation operations, continuing row and branch placement, and exact immutable item material with verified scalar consequences. A new independent Document result also requires a disjoint receiving role and its exact predecessor child. The candidate prepares that small delta with the existing Document verifier. Changed layout and uncertain proofs use ordinary reconciliation. Native predecessor and successor checks remain in effect.
- Browser sampling shares ordered immutable material when each member has the exact same value and position. Each sample rebuilds provenance, withdrawal and producer evidence. Accepted result maps copy on mutation. Exact expanded material accounting charges repeated subvalues at their authored positions.
- Sparse identity admission registers ordered subject claims against one private overlay. Each claim is validated and fenced before the next one is allocated. The completed overlay, issuance ledger and effects enter the existing atomic Document transaction.

The full recipe and nested ingredient mutations still require both candidate and predecessor renders. Schema refusal retains the established error precedence because dependent preparation may itself refuse. The 383-recipe rejected write consequently performs both renders before reporting the same Schema error and exposing zero accepted effects. Unchanged writes still incur Data planning and final admission work.

## Canon

The public-API replay uses 1, 10, 50, 100, 200 and 383 recipes, including the complete pinned catalogue. The same source, Paths, Schema and Part definitions are used in both arms. All 30 mutation cases matched exact Hson and HTML digests, commit decisions, scoped effect counts, authority lifetimes and rejection behavior.

| 383-recipe operation | Part expansions | Median wall ms | Process CPU ms | Sampled allocation MiB |
| --- | ---: | ---: | ---: | ---: |
| Scalar recipe edit | 1,798 → 1,798 | 984.35 → 962.07 | 1792.96 → 1817.36 | 1792.91 → 1794.70 |
| Nested ingredient edit | 1,798 → 1,798 | 895.16 → 888.76 | 1401.98 → 1369.87 | 1776.94 → 1780.78 |
| Unrelated Data write | 899 → 0 | 184.94 → 1.64 | 295.96 → 1.87 | 360.39 → 1.41 |
| Unchanged recipe write | 899 → 0 | 319.87 → 151.57 | 550.39 → 181.04 | 696.23 → 338.21 |
| Rejected recipe write | 1,798 → 1,798 | 695.92 → 720.67 | 946.18 → 1123.91 | 1436.27 → 1471.28 |

The paired 383-recipe forced-GC runs ended after rejection at 474.72 → 487.17 MiB process peak RSS and 58.95 → 59.17 MiB retained V8 heap. Wall values are medians of three alternating pairs. Process CPU uses separate unprofiled pairs, allocation uses the V8 64 KiB sampler, and retained heap is captured after an event-loop turn and forced collection.

At 383 recipes, admission visited 404,550 copied sparse overlay entries on the baseline and zero on the candidate. The two admitted changing writes and the rejected write went from 2,694 to 897 copied entries each. The trace projected 23,172 canonical Data nodes for each unrelated and unchanged baseline write and zero for their candidate counterparts. The changing and rejected writes projected 46,344 nodes on both arms. See [all six sizes, CPU, allocation, RSS and heap](canon-summary.json).

The direct public LiveTree attachment qualified the full catalogue in Chrome. It retained 6,230 of 6,250 Elements and first-child peers on each changing write, and all 6,250 peers on unrelated, unchanged and refused operations. Browser text digests, realized revisions and ordered MutationObserver records matched. The ordinary hosted replay passed through 200 recipes on both arms. At 383 recipes the hosted SSR bootstrap hit its existing encoded-size limit under both delivery attempts. The full-catalogue native result comes from the local attachment path. See [native Canon evidence](canon-native.json).

## Visitor and controls

| Episode | Baseline graph operations | Candidate graph operations |
| --- | ---: | ---: |
| Independent preview | 20 | 3 |
| Row movement | 47 | 27 |
| Pending result settlement | 28 | 1 |
| Authority movement | 29 | 29 |
| Retirement | 40 | 13 |
| Reinsertion | 34 | 21 |

The six Chrome episodes matched native Elements, nested Elements, CSS, output, registrations and ordered MutationObserver records. Compatible recovery retained the draft, buffered publication and consumed once state. Reinsertion established a fresh occurrence. Sol’s two-holder witness caught deferred CSS validation changing the first diagnostic. The remediation restores per-region validation order on the complete path and matches CSS-first refusal after a speculative reuse attempt. See [visitor episodes](visitor-episodes.json) and [diagnostic replay](replay/visitor-diagnostic.mjs).

The many-reader control evaluated 193 baseline Queries on a selective edit and one on the candidate after warmup. Its unrelated and unchanged writes went from 193 evaluations to zero. The deep control’s sibling edit evaluated three Queries on the baseline and one on the candidate. The independent-region control exercised disjoint Parts in the same Document and Library. Observer output and order matched all three references. See [control measurements](control-summary.json).

Deck graphics, Deck SVG instrument and wide scalar controls at 0, 192, 500 and 1,000 passive siblings matched native effects and listener activity. The measured 1,000-sibling changing control retained 128 filtered character writes across 64 dispatches on each arm. Browser timing is descriptive for these paired single launches. The visitor changing batch went from 38 to 18 graph operations per dispatch and the equal-output batch from 19 to zero. See [browser samples](browser-summary.json).

| Changing browser control | Baseline mean ms | Candidate mean ms | Baseline allocation MiB/op | Candidate allocation MiB/op |
| --- | ---: | ---: | ---: | ---: | ---: |
| Deck graphics | 2.38 | 2.52 | 2.34 | 2.25 |
| Deck SVG | 1.32 | 1.21 | 1.00 | 0.99 |
| Wide with 0 siblings | 0.84 | 0.55 | 1.20 | 1.26 |
| Wide with 192 siblings | 2.17 | 2.17 | 5.32 | 5.30 |
| Wide with 500 siblings | 5.15 | 4.62 | 12.16 | 12.19 |
| Wide with 1,000 siblings | 8.64 | 8.49 | 23.47 | 23.30 |
| Nested visitor | 7.55 | 1.40 | 12.31 | 6.69 |

## Distribution and resources

| Asset | Baseline raw / gzip / Brotli | Candidate raw / gzip / Brotli |
| --- | ---: | ---: |
| Locus initial bundle | 1,168,200 / 352,468 / 291,622 | 1,172,166 / 354,002 / 292,678 |
| Public hosted | 1,193,269 / 360,221 / 296,245 | 1,197,059 / 361,716 / 297,572 |
| Closed hosted | 324,324 / 102,672 / 88,228 | 324,430 / 102,711 / 88,217 |
| Ordinary hosted | 852,631 / 255,256 / 213,562 | 853,187 / 255,497 / 213,948 |

Table compression uses gzip level 9 and Brotli. The strict Locus witness uses default gzip and measured 353,501 to 355,038 bytes against the 368,640 ceiling. The 13 strict controls passed on each arm with esbuild 0.25.9. Raw, gzip and Brotli sizes for linked applications are in [browser samples](browser-summary.json). The two near-limit SSR controls and the moderate ceiling passed in both arms. Across three 6 MiB pairs, moderate peak RSS growth ranged from 60.47–63.22 MiB on the baseline and 61.42–70.86 MiB on the candidate against the 190 MiB ceiling. See [assets](assets.json) and [SSR resources](ssr.json).

The configured 2,048-byte Chrome control matched across arms. Its oversized update recovered through a full authorized cut and the next small update retained the post-cut native Element and CSSAnimation. Dense RC, exact accounting and ARCH02 Node and Worker controls passed in the focused exact run. Exact npm and VSIX archives passed their installed pilots, with the VSIX tested in hidden Trusted and Restricted profiles on the pinned and signed 1.148.0 workbench. See [wire recovery](wire.json), [npm installation](npm-installed.json) and [VSIX installation](vsix-installed.json).

The existing packed Schema and ordinary LiveHost diagnostic obligations reproduced. The existing closed withdrawal witness reached zero admitted native peers and timed out waiting for Session termination. All three remain open in the handoff. The integrated ledger and foreground branch matched intake, including the owner’s working copy of the ledger. Main remains at the supplied baseline. The candidate and requested evidence are local.
