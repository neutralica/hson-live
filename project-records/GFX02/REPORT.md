# GFX02 candidate for Astra

## Candidate and integration base

The production candidate is `56c9fd1b4e64b2ca14ae7f5a077c38073ce84f21`, tree `16f064f78ce362b024d91f8774501e82c4e7917e`, on `candidate/GFX02`. This report follows in a records-only commit. Astra review, Luna exact-commit qualification and guarded integration are pending.

The integrated local `main` began at the specified GFX01 close, `8cbbbad0614c2fa200d88f480427b5fd8bda2505`, tree `8e4df86ad961a0ac903b23db01dc653ca9239599`. The local remote-tracking `origin/main` was `dcf08b58e2fbb10320b3d5587cad3a2a2714f7ae`. The foreground index was clean. Its working tree had a modified `agents.md` and an untracked `docs/hson-events-reference.md`. The isolated candidate includes the entire integrated base and leaves both owner changes in the foreground checkout. No separately integrated LANG or ED10 revisions were present in the local refs. The parser uses the existing Hson identifier and GFX01 operand rules, and the editor observes that same parser for admission and diagnostics. TextMate scopes cover the new literal header pieces.

## A. Custom property ownership and realization

- Literal custom property names are case-sensitive and retain Unicode spelling. An association uses the existing double-quoted scalar composition, whole Part references and maintained choices. A bare Boolean contributes its CSS text. Bare null and missing optional values withdraw the declaration. Escaped property spellings in explicit inline CSS participate in conflict detection.
- Static lowering uses inline style. Authored Part source keeps the operand only through Part analysis and composition. Its result occupies the ordinary canonical style slot in graph storage, static HTML, snapshots and receiving. A recipe owns a fixed name on its occurrence element, including while the declaration is absent. Updates merge into the working declaration block and check containment before publication. Multiple properties on one element and the same property on different occurrences have separate scalar sources and lifetimes.
- An association rejects a duplicate declaration or a matching entry in explicit structured or opaque style. The opaque form must have a closed declaration boundary before it can share a slot with direct associations. Qualified ordinary inline writes can change sibling declarations while preserving maintained properties. The existing stylesheet and `CssMap` facilities preserve their usual native cascade relationship with inline declarations. Native realization applies the resulting style attribute using the existing graph effects and compensation path.
- The pointer fixture uses a trusted Event both as a direct scalar source and as an executable input. Its descendant consumes the inherited declarations for opacity and translation. The browser check exercises script-disabled first paint, two live occurrences, authority-driven absence with stylesheet inheritance, retirement of one occurrence, and exact native style restoration after an injected fault. The reviewed visitor fixture combines a bare and a composed declaration on a keyed Part and consumes them with an occurrence-owned `CssMap` rule.

## B. Attribute shorthand

The scanner admits one `#id` and ordered `.class` terms using literal Hson identifiers. It rejects mixing shorthand and explicit spelling for either attribute, including HTML case aliases. Values that happen to equal the attribute name, such as `#id` and `.class`, serialize explicitly and retain their values in native HTML. The distinct parser tests also verify mixed-case and repeated class tokens, legacy local-reference diagnostics, and quoted explicit attributes. Maintained individual class terms remain deferred.

The [declarative reference](../../docs/hson-declarative.md#122-element-header-shorthand-and-css-custom-properties), [header tests](../../tests/gfx02-element-headers.test.mts), [pointer application](../../tests/fixtures/maintained-graphics-application.mjs), and [hosted browser tests](../../tests/maintained-graphics.dist.test.mjs) contain the combined specimens.

## Measurements

The implementation adds 393 and removes 61 production lines under `src`. Editor production inputs add 14 and remove 2 lines, including the TextMate grammar. These are Git line counts against the integrated base.

Matched stock receiver builds use Node 22.20.0, the locked toolchain, and gzip level 9. The candidate hosted generation record SHA-256 is `c64157ae833e7322edd0e17f2af3dec9d76f2c526c31ccc067bb70da736e79dd`.

| Receiver | Baseline raw | Candidate raw | Raw delta | Baseline gzip | Candidate gzip | Gzip delta |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Public | 1,147,015 | 1,153,788 | +6,773 | 345,682 | 347,578 | +1,896 |
| Ordinary | 811,030 | 816,529 | +5,499 | 242,178 | 243,762 | +1,584 |
| Stock closed | 318,076 | 318,174 | +98 | 100,334 | 100,493 | +159 |

## Verification

- The four-part `npm run check` working-tree gate passed. Lockfiles were installed with `npm ci --offline` at the root and editor. After generating Schema fixtures, `npm run check:tests` also passed. Exact promotion certification is reserved for Luna.
- The focused source run passed 21 tests across the separate A and B fixtures, GFX01 maintained attributes, maintained Part text, and maintained text. The editor structural suite passed 101 checks. The targeted GFX02 standalone TextMate scope test and the GFX02 built tagged-template diagnostics and highlighting check passed.
- Chrome passed all 13 hosted checks across the pointer specimen, GFX01, ordinary Part execution, RC02 associations and reviewed iterators, BL07-A, BL08, standing declarations and styled visitor regions. The separate native inline-style and Document CSS reconciliation runners passed. The pointer and visitor checks exercise linked economical receiving. The stock public, ordinary and closed modules were built and measured separately.
- Supplemental suites retain existing failures. The source tokenizer's final attribute-quoting fixture uses the disallowed Library name `part 雪`. The standalone TextMate grammar suite stops at its `model:data` sending-scope assertion. Both reproduce on the integrated source. The built zero-Schema baseline also stops at its existing embedded Event token assertion, which reproduces with the foreground built fixture after its first five checks. The new GFX02 tagged diagnostic and highlighting check runs before that assertion and passes.

The public syntax uses literal custom property names and the existing CSS declaration containment rules. Exact promotion certification, publication and comparative runtime performance measurement remain outside this implementation candidate. The implementation checkout, lockfile installs, build outputs, browser profiles and disposable logs are removed after recording these results.
