# Guarded ECO02 and ECO01-B integration

## Identity and implementation correspondence

| Identity | Commit | Tree | Ordinary receipt |
| --- | --- | --- | --- |
| Opening main and integrated ECO02 | `f4b664ec45cd62ac7a9db1b269688ce32b22c804` | `cbfe670ccf55318dae77fc5ea6dea3988e55d57c` | `attempt-G32xiR` |
| Originally reviewed ECO01-B | `b691e6fe93cfeeff2775048d523f4689c1c64a89` | `24573952578ccd429c2c237431973b677f6706dc` | `attempt-grlxCB` |
| Reconciled successor | `5f89a4db318950a33d387823cae662ba15e59797` | `278eb002c3248975fddac993c158e37c0a9ba0e3` | `attempt-gdJZGx` |

The opening main in the dedicated checkout was already ECO02. Its latest exact receipt and eligibility were reverified. The common original base was `b5b66c06e2fc3e0d19fadc584ceb7c43acb3c62a`. ECO01-B was replayed with `cherry-pick -x` onto integrated ECO02. Its 20 paths and the five ECO02 paths are disjoint. Both patch directions were checked byte for byte, and all 2,183 paths in the combined tree matched the expected blob and mode from one original implementation or the common base. The replay required no substantive changes. The original reviews remain applicable to their exact implementation. The combined successor earned a fresh exact receipt.

The common boundary is `prepareDecodedDocument`. ECO01-B translates local text, attribute, and CSS consequences into the existing canonical operations and requests final Document budgeting. ECO02 carries an exact charge only through supported shared-planner steps from a charged predecessor. The combined differential used the actual ECO01-B presentation helper on flat and scoped Documents. It compared all eligible steps against complete UTF-8 encoding, asserted native-facing values and untouched peer identity, and restored the exact authoritative encoded value through fallback. String CSS batches used three incremental charges and no complete charge each way. The structured CSS batches used one incremental charge and one complete charge, including the conservative handling of a sibling object-valued attribute. The original five accounting differentials also passed.

Both originals remain independently recorded in `records/ECO02` at `ab2abd28e4af9b0d861eba530e56901aefb98df4` and `records/ECO01-B` at `519715edc247a3f9e6c745246541e89cefe7ecdc`.

## Browser, authority and delivery evidence

Both ECO02 and the combined successor passed all 28 focused tests. Coverage includes initially withheld and independently changed grants, late layouts, equal-value replacement, independent repeated occurrences, pending and successive results, withdrawal, recovery after temporary transport loss, consumed once registrations, native text and element identity, maintained SVG and CSS, and oversized rollback. The unsigned executable Query retains the documented string parameter and successive string result contract. The combined extended gate passed all 24 stages, including canonical receiving and installed-editor adapter controls.

The fresh matched deliveries below use exact locked esbuild output from the two trees. Sizes are raw, gzip level 9 and Brotli quality 11 bytes. `delivery.json` records output module contribution, relationship description size, embedded application code, and six matched HTML and layout probes. All served probe assets matched their own approved bytes. Capability checks proved that Action-only and informational links omit the rich, visitor, draft, return and executable modules they cannot require. Eligible scalar links retained the Part executor and Query scheduler, and all measured economical lanes retained ECO02 accounting. The rich and visitor fixtures retained their reviewed modules only where used.

| Receiver | ECO02 raw / gzip / Brotli | Combined raw / gzip / Brotli | Gzip delta |
| --- | ---: | ---: | ---: |
| Stock | 323,055 / 102,204 / 87,804 | 323,029 / 102,192 / 87,773 | -12 |
| Stock, empty extraction list | 299,726 / 96,355 / 82,689 | 299,700 / 96,339 / 82,731 | -16 |
| Context-free Actions | 425,508 / 137,208 / 115,010 | 357,908 / 113,593 / 95,751 | -23,615 |
| Informational packet | 438,934 / 142,227 / 119,273 | 370,645 / 118,800 / 101,425 | -23,427 |
| Informational packet, empty extraction list | 415,633 / 136,203 / 114,090 | 347,344 / 112,796 / 96,382 | -23,407 |
| Scalar Part | 439,288 / 142,386 / 119,394 | 385,939 / 123,978 / 105,827 | -18,408 |
| Scalar Part, empty extraction list | 415,987 / 136,360 / 114,329 | 362,638 / 117,996 / 100,866 | -18,364 |
| Scalar Query on late-capable route | 439,284 / 142,386 / 119,367 | 386,033 / 123,983 / 105,805 | -18,403 |
| Unsigned scalar Query | 439,350 / 142,466 / 119,676 | 367,495 / 118,304 / 101,072 | -24,162 |
| Maintained HTML and SVG | 439,355 / 142,349 / 119,263 | 386,006 / 123,973 / 105,905 | -18,376 |
| Rich graph and owned draft | 414,772 / 135,325 / 113,388 | 363,025 / 118,390 / 101,118 | -16,935 |
| Visitor, draft and return | 422,441 / 136,095 / 114,034 | 392,096 / 126,377 / 107,802 | -9,718 |
| Reviewed standing Part | 411,052 / 134,443 / 112,674 | 359,734 / 117,665 / 100,630 | -16,778 |

## Resource, distribution and custody checks

- The strict Locus bundle measured 1,168,200 raw and 353,501 default-gzip bytes in both arms with locked esbuild 0.25.9. The limit is 368,640 gzip bytes. The production dependency boundary suite passed all 13 results.
- Both Node 22.20.0 and the verified Node 22.12.0 floor passed the SSR moderate and near-limit tests in both trees. Moderate RSS growth was 58.06 → 69.31 MiB on 22.20.0 and 58.72 → 69.62 MiB on 22.12.0, against the unchanged 190 MiB ceiling.
- The exact npm archive `2be93201bdc4638c42cb5fe25c85ccdbb17c29f436bf1bfd7e11f72f90561368` passed inventory and official isolated install. The same archive passed 16 additional installed Action, graphics and accounting checks. All six standard packed files passed.
- The broader packed-full controls reproduced the two existing failures on both arms. The packaged Schema test still expects the obsolete anchored `MissingExact` diagnostic, while the archived source reports retired `exact` syntax. The packaged ordinary LiveHost test still expects an outcome-member diagnostic, while the archived source rejects multiple primary Event applications during tokenization. Both remain open at their prior qualification disposition.
- The inspected VSIX `ee0eae55f20dbfe9bbd5c739240d3e95474d906be58da4b65a1d3779d6875b31` had clean production provenance at `5f89a4db3189`. It passed the hidden installed Trusted and Restricted pilots using the pinned signed 1.148.0 workbench. Both npm consumers and the editor profiles were removed.
- Guarded integration rehearsed expected-old refusal and clean rollback in disposable storage. The actual candidate receipt lock covered the main and candidate checks, clean checkout preflight, index/worktree update and Git compare-and-swap. A follow-up verifier accepted the integrated main against `attempt-gdJZGx`.
- The dedicated main checkout is clean at the reconciled commit and tree. The committed ledger blob remains `8ede13799fbb9070e988b5c198f40c6a9d9e7a5f`. The separate owner branch, its working ledger, index dispositions and remote refs matched the opening inventory. This records-only successor retains the evidence separately from certified main.
