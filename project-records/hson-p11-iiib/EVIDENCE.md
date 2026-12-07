# P11 III-B evidence

The owner decision record, proposal and preparation witnesses are retained in
`audit-reports/p11-iii-b-css-simplification/` in the owner’s checkout. Git ignores
that directory. This worktree retains the implementation evidence and harness below.

## Baseline and review

- Integrated III-A `7cb22d987e6c6dea06ab0414b082f8bd3f66ea71`, tree `82c8e75f4780d2afcd077544dc2b47c52ab89eec`. The repository promotion check accepted the 72-phase receipt at `.git/validation-reports/2026-12-06T21-21-52.523Z-AvFuIv/certification.json`.
- Approved production source `320230f026bfa61fd33917d3f2ca8283ce48b25a`, tree `689fd7125dcc4abbda42f7e711f692fd6e370cf5`. Independent review recomputed SHA-256 `ba801a16c6824c51017082b33686ac04b87f3ce33454b3390321db67a0a8b997` over the binary diff from III-A for `src`, `package.json`, and `package-lock.json`. Including `editors/vscode-hson/src` gives `18c7de08aac3f969b17727012eedce8675b51d5eed32d468cb907046b7feebb7`.
- Focused native controls include 47 inline Chrome assertions and script-disabled first paint, 44 reconciliation/reentrancy assertions, all hosted continuation cases, stylesheet ingress, and Document CSS. Node and actual Worker runs include 31 SSR subject cases, 43 portable QUAD cases, 56 scoped effect cases, 30 hosted H3B cases, and 11 hosted CSS authority cases in each engine. The packed public entrypoint control passed 17 checks including both exact inline forms, both fluent setters, and private declaration isolation.
- The matching installed package receivers ran the actual Chrome Scout and Deck journeys. The candidate also ran overlapping structured rules in Chrome 158 and Firefox 161. Both native engines retained the exact moved element and accepted trusted input before and after current-cut replacement. The independently owned Data value survived. Both disposed their managed carriers.
- Firefox’s installed app invoked a stalled updater on early preflight launches. An APFS copy with a fresh profile reached the loopback page and exposed WebDriver BiDi. This launch method passed the production package witness. Safari 18.6 refused the WebDriver session because remote automation is disabled. Safari acceptance was unexecuted. The repository’s native browser certification schedule uses Chrome.

## Production changes

Git line accounting from III-A for `src` is +1,692 / −2,874, net −1,182.
Including editor production source gives +1,695 / −2,876, net −1,181.
Declared dependencies fell from six to five, including the retained type package
`@types/ws`. Executable direct dependencies fell from five to four. Runtime
lock entries fell from sixteen to thirteen. The platform’s locked root install
fell from 22 to 18 packages including development dependencies.

| III-A parser consumer | Responsibility eliminated |
| --- | --- |
| `inline-css.ts` and its `parse-style.ts` adapter | CSS-to-map recovery, runtime declaration grammar, duplicate folding and cascade-order inference |
| `css-identity-translation.ts` | Selector AST walks, hidden subject discovery and selector rewriting |
| `managed-css-lexical.ts` | Grammar equivalence, property catalogue recognition and parser-driven subject lookup |
| `relative-selector.ts` | General selector AST parsing and normalization |
| `complete-list.ts` | Complete selector and media grammar validation |
| `structured-css.ts` | Selector AST generation and general CSS grammar checks |
| `part-stylesheet-authoring.ts` | Arbitrary stylesheet rewriting, implicit inclusive-root selectors and generated native scope wrappers |

Deleted `inline-css.ts`, `parse-style.ts`, `complete-list.ts`,
`part-stylesheet-authoring.ts`, `css-tree-browser.d.ts`, and the
`css-property-inventory.mts` generator. The completion inventory is type-only.
Removed `css-tree`, `@types/css-tree`, `mdn-data`, and `source-map-js` from
the lock. The negative distribution assertion checks that the parser remains
absent. Remaining CSS-specific code bounds interpolated slots, qualifies owned
structure, and emits native text.

## Matched measurements

Each pin was archived, installed with its lock, built and packed in a disposable
environment. The harness used Node 22.20.0, esbuild 0.28.2, the same installed
consumer sources, and the same actual Chrome host. The [measurement runner](measurements/run.sh)
takes the production revision and an existing receipt directory. It uses the live
Scout interaction driver for both pins. `HSON_FIREFOX_BIN` optionally supplies
a working Firefox binary for the additional packed witness. Chrome performance
entries are actual encoded JavaScript bodies. Installed closures are esbuild
outputs compressed with gzip, separate from transfer receipts.

| Installed gzip bytes | III-A initial | III-B initial | III-A activated | III-B activated |
| --- | ---: | ---: | ---: | ---: |
| Standalone Data | 257,617 | 192,411 | 257,617 | 192,411 |
| Editable Document | 269,326 | 203,761 | 269,326 | 203,761 |
| Assembled receiver | 257,781 | 192,546 | 257,781 | 192,546 |
| Hosted | 392,802 | 326,456 | 423,713 | 357,215 |

| Chrome and packaged artifacts | III-A | III-B |
| --- | ---: | ---: |
| Actual managed Deck JavaScript gzip, 12 scripts | 498,459 | 431,612 |
| Deck initial SSR HTML bytes | 998 | 874 |
| Deck initial setup JSON bytes | 26,068 | 25,596 |
| Scout auto JavaScript gzip | 1,978 | 1,978 |
| Scout hosted JavaScript gzip | 433,536 | 366,247 |
| Both Scout assets gzip, also observed on transfer | 435,514 | 368,225 |
| Both Scout assets minified bytes | 1,433,003 | 1,203,788 |
| Both Scout assets Brotli bytes | 339,276 | 283,379 |

The paired Deck measurements contain five carriers at confirmation, after
movement and after replacement, then zero after disposal. In the four measured
intervals (confirmation, move, replacement, later Actions), baseline to
candidate stylesheet decoder calls were 70→17, 169→41, 36→9, and 90→21.
Managed CSS planner calls were 5, 2, 2, and 2 in each pin. Candidate selector
emissions were 14, 6, 4, and 6. Typed demand checks did more cheap lookups
(29→53 overall) while parser execution fell to zero. The raw coverage and
transfer receipts are in [measurements](measurements/).

## Cutover and promotion

The deployed host and both Scout assets come from the same build and use a
release-specific asset path. The Document cutover requires
`hson-document-css-2`, including for an empty stylesheet. Stale companions
reject the entire candidate. The preparation review found no actionable saved
artifact in the inspected repositories. Application storage remains outside
that inventory.

Run `npm run check:certify -- <exact-commit>`. The native schedule checks the
detached Git tree and stores its receipt under the Git common directory’s
`validation-reports`. Verify that receipt using
`promotionEligibility(report, { target: exactCommit, cwd })` from
`scripts/certify.mjs`. This is the integration boundary.
