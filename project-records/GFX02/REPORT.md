# GFX02 candidate for Astra

The [final GFX02 corrections](#final-gfx02-corrections) identify the current production candidate.

## Candidate and integration base

The initial production candidate was `56c9fd1b4e64b2ca14ae7f5a077c38073ce84f21`, tree `16f064f78ce362b024d91f8774501e82c4e7917e`, on `candidate/GFX02`. This report follows in a records-only commit. Astra review, Luna exact-commit qualification and guarded integration are pending.

The integrated local `main` began at the specified GFX01 close, `8cbbbad0614c2fa200d88f480427b5fd8bda2505`, tree `8e4df86ad961a0ac903b23db01dc653ca9239599`. The local remote-tracking `origin/main` was `dcf08b58e2fbb10320b3d5587cad3a2a2714f7ae`. The foreground index was clean. Its working tree had a modified `agents.md` and an untracked `docs/hson-events-reference.md`. The isolated candidate includes the entire integrated base and leaves both owner changes in the foreground checkout. No separately integrated LANG or ED10 revisions were present in the local refs. The parser uses the existing Hson identifier and GFX01 operand rules, and the editor observes that same parser for admission and diagnostics. TextMate scopes cover the new literal header pieces.

## A. Custom property ownership and realization

- Literal custom property names are case-sensitive and retain Unicode spelling. An association uses the existing double-quoted scalar composition, whole Part references and maintained choices. A bare Boolean contributes its CSS text. Bare null and missing optional values withdraw the declaration. Escaped property spellings in explicit inline CSS participate in conflict detection.
- Static lowering uses inline style. Authored Part source keeps the operand only through Part analysis and composition. Its result occupies the ordinary canonical style slot in graph storage, static HTML, snapshots and receiving. A recipe owns a fixed name on its occurrence element, including while the declaration is absent. Updates merge into the working declaration block and check containment before publication. Multiple properties on one element and the same property on different occurrences have separate scalar sources and lifetimes.
- An association rejects a duplicate declaration or a matching entry in explicit structured or opaque style. The opaque form must have a closed declaration boundary before it can share a slot with direct associations. Qualified ordinary inline writes can change sibling declarations while preserving maintained properties. The existing stylesheet and `CssMap` facilities preserve their usual native cascade relationship with inline declarations. Native realization applies the resulting style attribute using the existing graph effects and compensation path.
- The pointer fixture uses a trusted Event both as a direct scalar source and as an executable input. Its descendant consumes the inherited declarations for opacity and translation. The browser check exercises script-disabled first paint, two live occurrences, authority-driven absence with stylesheet inheritance, retirement of one occurrence, and exact native style restoration after an injected fault. The reviewed visitor fixture combines a bare and a composed declaration on a keyed Part and consumes them with an occurrence-owned `CssMap` rule.

## B. Attribute shorthand

The scanner admits one `#id` and ordered `.class` terms using literal Hson identifiers. It rejects mixing shorthand and explicit spelling for either attribute, including HTML case aliases. Values that happen to equal the attribute name, such as `#id` and `.class`, serialize explicitly and retain their values in native HTML. The distinct parser tests also verify mixed-case and repeated class tokens, legacy local-reference diagnostics, and quoted explicit attributes. Maintained individual class terms remain deferred.

The [declarative reference](../../docs/hson-declarative.md#122-element-header-shorthand-and-css-custom-properties), [header tests](../../tests/gfx02-element-headers.test.mts), [pointer application](../../tests/fixtures/maintained-graphics-application.mjs), and [hosted browser tests](../../tests/maintained-graphics.dist.test.mjs) contain the combined specimens.

## Initial candidate measurements

The implementation adds 393 and removes 61 production lines under `src`. Editor production inputs add 14 and remove 2 lines, including the TextMate grammar. These are Git line counts against the integrated base.

Matched stock receiver builds use Node 22.20.0, the locked toolchain, and gzip level 9. The candidate hosted generation record SHA-256 is `c64157ae833e7322edd0e17f2af3dec9d76f2c526c31ccc067bb70da736e79dd`.

| Receiver | Baseline raw | Candidate raw | Raw delta | Baseline gzip | Candidate gzip | Gzip delta |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Public | 1,147,015 | 1,153,788 | +6,773 | 345,682 | 347,578 | +1,896 |
| Ordinary | 811,030 | 816,529 | +5,499 | 242,178 | 243,762 | +1,584 |
| Stock closed | 318,076 | 318,174 | +98 | 100,334 | 100,493 | +159 |

## Initial candidate verification

- The four-part `npm run check` working-tree gate passed. Lockfiles were installed with `npm ci --offline` at the root and editor. After generating Schema fixtures, `npm run check:tests` also passed. Exact promotion certification is reserved for Luna.
- The focused source run passed 21 tests across the separate A and B fixtures, GFX01 maintained attributes, maintained Part text, and maintained text. The editor structural suite passed 101 checks. The targeted GFX02 standalone TextMate scope test and the GFX02 built tagged-template diagnostics and highlighting check passed.
- Chrome passed all 13 hosted checks across the pointer specimen, GFX01, ordinary Part execution, RC02 associations and reviewed iterators, BL07-A, BL08, standing declarations and styled visitor regions. The separate native inline-style and Document CSS reconciliation runners passed. The pointer and visitor checks exercise linked economical receiving. The stock public, ordinary and closed modules were built and measured separately.
- Supplemental suites retain existing failures. The source tokenizer's final attribute-quoting fixture uses the disallowed Library name `part 雪`. The standalone TextMate grammar suite stops at its `model:data` sending-scope assertion. Both reproduce on the integrated source. The built zero-Schema baseline also stops at its existing embedded Event token assertion, which reproduces with the foreground built fixture after its first five checks. The new GFX02 tagged diagnostic and highlighting check runs before that assertion and passes.

The public syntax uses literal custom property names and the existing CSS declaration containment rules. Exact promotion certification, publication and comparative runtime performance measurement remain outside this implementation candidate. The implementation checkout, lockfile installs, build outputs, browser profiles and disposable logs are removed after recording these results.

## Review remediation

The remediated production candidate is `84abd3bb76520f6fad0c86beb2095ee6cdfd6032` with tree `a8a8afe8d9fe8d215fc6f364ca4655b24eda4432`. Its parent is the original records tip `118458b6adc8a123cc1a6c08143b05338be18f74`. This update follows in a records-only commit. Exact promotion qualification remains pending.

The new regression checks were first run against the starting implementation. All four reported failures reproduced.

| Finding | Reproduction and correction |
| --- | --- |
| R1 | A canonical `style` followed by an alias admitted an association that the browser's HTML parser could lose. The parser now checks all aliases independently of order, including on SVG parsed through HTML. The source regression covers both orders, multiple spellings, and opaque and structured style. |
| R2 | A valid unquoted URL containing a bracket was rejected at an apparent declaration boundary. The opaque scanner now recognizes URL tokens and their escaped closing characters, reusing CSS identifier escape decoding. Regressions cover case, an escaped function name, quoted and nested URLs, punctuation inside the URL, duplicate declaration rejection, and unclosed input. An authoritative update also preserves a URL introduced by an independent sibling style write. Chrome observes both the URL and the association. |
| R3 | An empty structured style became opaque and rejected fluent edits. The first native probe also reproduced a structured empty declaration suppressing a `var()` fallback. Style bags now stay structured, including an initially empty bag on a maintained occurrence. Fluent edits work and the structured serializer again omits empty values. The source regression exercises insertion and withdrawal while preserving a sibling declaration. Chrome computed opacity `1` before the fix and `0.5` afterward from the fallback. |
| R4 | Standalone TextMate missed flush-left shorthand and custom properties and missed a property separated from its assignment by a line comment. The new standalone grammar fixture checks all three terms, consecutive comment lines before the assignment, and the Part reference scope. Existing tagged-template coverage also passed. |

### Remediation verification

- The focused source selection passed 33 checks. The editor structural run passed 101 checks, both GFX02 standalone grammar tests passed, and the built GFX02 tagged-template check passed before the inherited embedded Event assertion. The three inherited supplemental failures were outside the remediation scope.
- All 12 hosted tests passed with serial file execution, including the GFX02 pointer and visitor checks and the new native URL and fallback check. The native inline-style and Document CSS reconciliation runners also passed. One concurrent Chrome run timed out during startup in the standing suite and passed on the serial rerun.
- The four-part ordinary `npm run check` gate passed with loopback access after the sandbox denied the initial authority-and-recovery listener. Schema fixtures were generated and `npm run check:tests` passed.

### Remediated receiver measurements

The remediated stock modules were built from the locked toolchain with Node 22.20.0 and measured with gzip level 9. The hosted generation record SHA-256 is `3bf5bd5c3e423f1b89f07693208f2603a992af0bf0054ff1649367daa668f253`. Deltas below compare with the initial GFX02 candidate measured above.

| Receiver | Raw bytes | Raw delta | Gzip bytes | Gzip delta |
| --- | ---: | ---: | ---: | ---: |
| Public | 1,154,236 | +448 | 347,742 | +164 |
| Ordinary | 816,977 | +448 | 243,935 | +173 |
| Stock closed | 318,135 | −39 | 100,481 | −12 |


## Independent review corrections

The production candidate is `9df49bd93374ccea0073a92ddca5ced2e900b8f9` with tree `20e6e37520b72e9981961b40fe673b7737283ded`. Its parent is the prior records tip `c95673481de7c71558a7d47f11b3bf70927d7c3d`. The implementation and its regression fixtures are in the production commit. This report follows in a records-only commit.

- **R5.** Structured storage realizes an empty association using a closed CSS comment in an existing typed declaration leaf. The owned value still compares as the original scalar, including whitespace. Ordinary empty structured leaves continue to be omitted and cannot replace a maintained empty association through an independent style write. Chrome computed opacity `1` for empty and whitespace-only associations, `0.25` for a nonempty `.25`, and `0.5` from the fallback after withdrawal. The native checks cover structured, opaque and absent sibling style.
- **R6.** Maintained recipes retain authored structured style presence through authority and browser realization. Withdrawal of the last property restores a present empty bag if authored and removes style synthesized solely for associations. Tests cover bare `style`, `style=<>`, opaque style, no authored style, repeated insertion and withdrawal, and continuity of the affected elements.
- **R7.** Standalone TextMate keeps assignments pending across comments and blank lines after the operator. Comments before the operator and directly after a completed value retain their comment scopes. The following shorthand and custom-property terms retain their header scopes.

### Receiver measurements after independent review

The stock modules were built with the locked toolchain and Node 22.20.0. Compressed sizes use Node zlib gzip level 9. The hosted generation record SHA-256 is `88cb65898c671a1632dfe44b1f66f2897d2e07012916ab89323bed38fd2b99e7`. Deltas compare with production commit `84abd3bb`.

| Receiver | Raw bytes | Raw delta | Gzip bytes | Gzip delta |
| --- | ---: | ---: | ---: | ---: |
| Public | 1,154,461 | +225 | 347,809 | +67 |
| Ordinary | 817,047 | +70 | 243,972 | +37 |
| Stock closed | 318,135 | 0 | 100,481 | 0 |

### Verification after independent review

- The four-part ordinary `npm run check` gate passed with loopback access. Schema fixture generation and `npm run check:tests` passed.
- The focused source run passed 25 tests. All three GFX02 standalone grammar tests and 101 editor structural checks passed. The built GFX02 tagged-template check passed before the inherited embedded Event token assertion.
- All 14 hosted Chrome tests passed with serial file execution. They cover GFX01 graphics continuity, GFX02 pointer and visitor behavior, rollback of a native style write, ordinary execution and Part results, reviewed receiving and iterators, and the new computed CSS and style presence matrix. The native inline-style runner and all 147 Document CSS reconciliation checks passed.
- Exact promotion qualification remains pending. The implementation checkout, locked installs, browser profiles and intermediate logs are disposable.

## Final GFX02 corrections

The production candidate is `d126be50c0413d41108408c8341bd3c35479cd87` with tree `60c77a3e762d2412bcc0f37258f28c7bfc2bd91c`. Its parent is the prior records tip `bb5258d3ddbc6ba6557cbb55ed6150177e631ad3`. The implementation, regression fixtures and declarative reference are in the production commit. This update follows in a records-only commit.

- **R8** shares the existing HTML attribute text check between the serializer, static association admission and maintained scalar lowering. A literal form feed is rejected before any representation can trim it or carry it to serialization. Empty strings and admitted whitespace still create a present empty CSS declaration. Ordinary structured leaves retain their previous omission behavior. The source matrix includes form feed alone, padded by spaces and adjacent to nonempty text, along with atomic rejection of an invalid authority update. The native matrix observes fallback, a present empty value and a nonempty value across authored structured, authored opaque and synthesized style.
- **R9** records authored style presence on the existing occurrence recipe before any association realizes. The recipe carries that fact through ordinary authority and browser operations regardless of the current style representation. The matrix covers bare and explicit empty bags, opaque style and absent style, rewrites in both directions, multiple maintained declarations, repeated withdrawal and reinsertion, independent sibling edits, and opaque blocks containing only leftover separators and whitespace. The hosted pointer and reviewed visitor cases exercise last-declaration withdrawal through authority, browser-local results and visitor Data on retained native elements. Existing retirement and rollback checks continue alongside them.
- **R10** keeps a bare maintained choice within its assignment through nested choices, quoted keys and fallback values, comments and blank lines. Standalone tests combine the same trivia with a static value, a Part reference and maintained choices, then check the remaining shorthand, custom property and ordinary attribute scopes. A source test composes the nested choice and observes its successor after an authority edit.

The three new failure cases reproduced on `9df49bd9` before passing on the repaired candidate. The [declarative reference](../../docs/hson-declarative.md#122-element-header-shorthand-and-css-custom-properties) describes the scalar and presence contracts.

### Final receiver measurements

The stock modules were rebuilt from both revisions with the root lockfile and Node 22.20.0. Compressed sizes use Node zlib gzip level 9. The candidate hosted generation record SHA-256 is `a23c789f0cac67581ba7cea8f97153f8e3c756be2e896b8bb45e1d277d6d59b2`.

| Receiver | Previous raw | Candidate raw | Raw delta | Previous gzip | Candidate gzip | Gzip delta |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Public | 1,154,461 | 1,154,861 | +400 | 347,809 | 348,001 | +192 |
| Ordinary | 817,047 | 817,447 | +400 | 243,972 | 244,085 | +113 |
| Stock closed | 318,135 | 318,135 | 0 | 100,481 | 100,481 | 0 |

### Final verification

- Root and editor lockfiles were installed offline. The four-part ordinary `npm run check` gate passed on the production candidate with loopback access. Schema fixture generation and `npm run check:tests` passed.
- All 36 focused source checks passed, including prior GFX02 remedies, maintained attributes, maintained Part text and compiled Queries. The four GFX02 standalone grammar checks and 101 editor structural checks passed. The built GFX02 tagged-template check, including the scalar rejection diagnostic, passed before the previously recorded embedded Event token assertion in the supplemental zero-Schema baseline.
- All 15 serial hosted Chrome checks passed across GFX01 and GFX02 graphics, RC02 associations and reviewed iterators, BL07-A execution, BL08 Part results, standing declarations and visitor regions. The native inline-style runner and all 147 Document CSS reconciliation checks passed.

The foreground index was clean when work began. Its modified `agents.md` and untracked `docs/hson-events-reference.md` were owner work. The candidate verification used a disposable worktree and baseline checkout. Exact promotion qualification remains with the independent reviewer.
