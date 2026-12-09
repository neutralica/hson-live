# M04 evidence

The M01 `PROGRESS.md` M04 section and associated `EVIDENCE.md`, `measurements/bundles.json` and `probes/bundles.mjs` are retained at `5a0bc583` on `codex/hson-infrastructure-census`. The retained baseline VSIX established the starting notice gap. The paired replay below confirms it directly at integrated main.

## Reproduction identity

- Integrated base `67e88cbe03d61e5b65a2d24c0aa9cf4ee06290e0`, tree `9fcf019cdfcf97c4053a1a0ffbae0e3eb8740f6d`.
- Producer and verified documentation `aa72148551c026a7f4e9fee2620808e9407abedc`, tree `6351f15412642df87a2fdeb8cb81a83f4e29038c`. The next checkpoint adds this record.
- macOS 15.6.1 arm64, Node 22.20.0 and npm 11.7.0. Both builds used the root lock SHA-256 `70c6a2dabdfe24e5ff509187cbe6bbcf17c4717d456cfc5fe0cc83f35950b45d` and editor lock SHA-256 `a75fe0baa3602bd5494351de786e7b5a42a5acff1b008d969773c38dab75936c`. Dependencies were installed offline. Both revisions used the same disposable checkout path and local toolchain.
- Focused builds started after the concurrent M02/M06 run at `3a2e4999` finalized. No M04 full certification was started.

## Distribution inventory

The VSIX has the extension and TypeScript plugin bundles, their embedded-source maps, a local-host runner with its source map, the Oniguruma WASM file, 100 TypeScript standard library declarations, and the authored manifest, docs, license, language configuration, images, palettes, grammars and themes. Three packaged source maps exposed the upstream closure. The runner map contains project sources only. Its workspace runtime resolves the separate workspace installation at launch.

| Material | Redistributed in the VSIX | Notice and license carried |
| --- | --- | --- |
| TypeScript 5.9.3 | Extension and TypeScript server plugin bundles and sources, plus 100 unchanged `lib*.d.ts` files | Apache 2.0 license and TypeScript's full `ThirdPartyNoticeText.txt`. Available legal comments remain inline. |
| VS Code TextMate 9.3.2 | Extension bundle and embedded source | Microsoft copyright and MIT license from `LICENSE.md`. |
| VS Code Oniguruma 2.0.1 | Extension bundle and embedded source, plus unchanged `onig.wasm` | Microsoft copyright and MIT license, plus upstream `NOTICES.txt` identifying Oniguruma 6.9.5_rev1 and preserving its BSD 2-Clause terms for binary redistribution. |
| `@federicocarboni/saxe` 0.8.0 | Extension bundle and embedded source | Apache 2.0 license from the pinned npm distribution. That distribution supplies `LICENSE`. |
| DOMPurify 3.5.0 | Extension bundle and embedded source | The implementation uses the Apache 2.0 option offered by the upstream dual license. The notice carries the Cure53 and contributors copyright attribution and full upstream `LICENSE`. |

The upstream texts come from the exact installed versions. The VSIX retains HSON's own `LICENSE.txt`. The extension and TypeScript plugin bundles identify the HSON bundling and point to `dist/THIRD-PARTY-NOTICES.txt`. The build places the readable notice there. Archive validation compares the exact bytes against the installed upstream material, requires the three bundle maps, and reports any additional package identified by their source paths. Source authority includes the generator and the upstream manifests and legal files used as inputs. [TypeScript third-party notice](https://github.com/microsoft/TypeScript/blob/v5.9.3/ThirdPartyNoticeText.txt) · [TextMate MIT terms](https://github.com/microsoft/vscode-textmate/blob/main/LICENSE.md) · [Oniguruma upstream notice](https://raw.githubusercontent.com/microsoft/vscode-oniguruma/main/NOTICES.txt) · [DOMPurify Apache terms](https://raw.githubusercontent.com/cure53/DOMPurify/main/LICENSE)

The npm tarball ships HSON source and compiled modules, entrypoint and build tooling, HSON's own license, and the pinned SAX license. A member-by-member comparison found only `package/scripts/hosted-bootstrap-build.mjs` changed. The tarball contains no `node_modules` payload. SAX (Apache 2.0), DOMPurify (Apache 2.0 or MPL 2.0), ws (MIT), the MIT type packages `@types/node`, `@types/trusted-types`, `@types/ws` and `undici-types`, and the Apache 2.0 TypeScript peer are independently installed npm packages with their upstream legal files. SAX's Apache text is also included in the HSON tarball and was byte-matched to the pinned upstream copy.

LiveHost Node responds with the matched installed JavaScript asset, whose SHA-256 is included in its URL. The served module is self-contained and its esbuild output has no positively emitted upstream package inputs. The guard rejects emitted input outside the compiled HSON tree or inside `node_modules`. The existing packed test compares the rebuilt and packed module bytes. An installed HTTP fetch independently matched those bytes and their URL digest. The archive rereview found the served asset byte-identical to both the paired baseline and M01.

## Quantitative footprint

VSIX file and payload counts below exclude ZIP directory entries. Payload statistics count files under `extension/`. Gzip and Brotli sizes use levels 9 and 11.

| Measurement | Integrated base | M04 candidate | Delta |
| --- | ---: | ---: | ---: |
| VSIX archive, bytes | 20,475,334 | 20,496,587 | +21,253 (0.10%) |
| VSIX payload files | 123 | 124 | +1 |
| VSIX payload, unpacked bytes | 113,949,075 | 114,028,679 | +79,604 |
| VSIX source maps, compressed bytes | 12,315,534 | 12,315,550 | +16 |
| VSIX notice, raw / compressed bytes | 0 / 0 | 75,200 / 18,740 | +75,200 / +18,740 |
| npm tarball, bytes | 3,198,271 | 3,198,370 | +99 |
| npm payload, unpacked bytes | 15,611,301 | 15,611,664 | +363 |
| npm files | 2,753 | 2,753 | 0 |
| Hosted browser asset, raw / gzip / Brotli bytes | 1,018,296 / 300,793 / 246,467 | 1,018,296 / 300,793 / 246,467 | 0 / 0 / 0 |

The four pre-existing VSIX members changed by legal-comment preservation and bundling attribution are `extension.js`, `index.cjs`, and their two source maps. The runner and its source map match the paired build. Standard library declarations total 3,141,835 bytes and WASM is 473,151 bytes. The production library TypeScript source has zero changed lines. Packaging and checks added 176 lines and removed 14 across six files.

| Artifact | SHA-256 |
| --- | --- |
| Baseline VSIX | `b79c932a5ba20ebde803311e366de3163b77af7b784c1be2deb29e8c0376875b` |
| Candidate VSIX | `ceeb1dd310e3a59faf84069025545d294989ac294e6468a6c742e7806ecb9a4f` |
| Candidate VSIX third-party notice | `0b61727867536f68a2f677361c1c2776097a6867574e753ba89175da5ed37c36` |
| Baseline npm tarball | `6e77b4caff426ace475337d9f53fb45363f728d3980ec22383978a4e2a2c6b60` |
| Candidate npm tarball | `b6f423870e58f1dbe30efd679a46a1e9d4ed032c27de0d78f6aaf13d746e00ec` |
| Hosted browser asset in both revisions | `142db2516cf3c6ad9c0684a70a132f9c72cbbe19d6d01c8491c2bb98fca28e67` |

## Focused verification and rereview

The standard `npm run build`, `npm run pack:validation`, `npm run build:editor`, and `npm run vscode:package:built` succeeded. The editor packaging suite passed 34 checks. `tests/hosted-bootstrap.packed.test.mts` passed, including the self-contained asset and packed license checks.

A separate consumer installed the candidate tarball and pinned dependencies through offline `npm ci`. The corrected Action, Schema and Transform code blocks and three executable root README proposal snippets passed strict TypeScript 5.9.3 checking. Runtime controls established both staged Library updates from one Application Action, certification identity and materialized shape, both Data admission discriminators, literal-string rejection for the object Schema, retired `data` admission rejection, exact Transform entry order and signed zero, and current Data/Document selection. Installed internal observation confirmed empty and Data-only maps lacked the interaction store at construction, Document admission creates it, and explicit enablement is idempotent without a revision change.

An installed LiveHost Node process served managed HTML and the exact matched module for both a direct Document and a handler selection. `.render` served the HTML-only route. The explicit SSR helper emitted a private, no-store response with its caller-selected module URL. The explicit state codec preserved the authorized composition with HTML and selected name handed off separately. In isolated headless Chrome 158.0.8127.108, the explicit SSR bootstrap published a subsequent authority update. Explicit continuation adopted the existing button and handled a trusted click with an Action registered through `interactions.registerActions` while keeping that native element.

The separate artifact rereview used ZIP and tar readers independent of the producer and validator. It located and byte-compared all seven upstream legal texts in the packaged notice, compared the copied WASM and declarations against their installed sources, checked the bundles' attribution, and compared both distributions and their source closures. The archive validator rejected the actual prior VSIX, the candidate with a missing notice, the candidate with altered text, and the candidate with an unreviewed package source substituted in the plugin map. The hosted builder independently rejected a fixture with a positively bundled package input. The scoped source rereview addressed plain TypeScript Schema typing, separate composition and HTML delivery, and preserved the editor-only fixture setup. No issues remained in these focused checks.

Coverage is limited to the audited distributions, their selected dependency versions, the listed package and installed checks, and one native browser replay for the explicit delivery cases. Future separately copied assets or vendored source outside package paths require review when they enter the distribution. Full certification and integration remain with programme coordination.

## Preparation against integrated main

The accepted checkpoint `dc1705bf3ff894e711d691f42240bc87c1da724d` remains on `codex/hson-m04-housekeeping`. All eight commits replayed cleanly onto `3a2e4999932cd39d8c05c69627e55fb10b009e9d` on `codex/hson-m04-housekeeping-prepared`. The two base-relative binary diffs were identical. The replayed implementation tested here was `0fe2f1e136582c23f1dc0993063e05301e5ec8a1`, tree `504a3149cca7f8b7f646b137b4d467d1c1923728`. The following commit records this review. The README proposals remain in [the owner review file](README-AMENDMENTS.md).

The separate source review confirmed that the changes on main are disjoint from M04's files and leave the package inputs and lockfiles in place. The current validation schedule runs the editor build and VSIX packager, whose archive validator checks the emitted notice and bundle maps. The packed npm test compares the built asset to its archive member and verifies the published license files. The original installed-browser run remains recorded against its original producer revision.

Fresh offline installs in a disposable exact checkout supported the four standard build and packaging commands, all 34 local editor packaging checks, and the packed hosted bootstrap test. Independent ZIP and tar inspection confirmed the same five upstream packages and seven legal texts, the unchanged copies of all 100 TypeScript declarations and Oniguruma WASM, HSON's own license, and the upstream SAX license in the npm archive. Copies of the fresh VSIX were rejected for a missing notice, changed notice text, and an unreviewed package in its TypeScript plugin source map. An isolated browser asset build was also rejected when a fixture dependency made a positive contribution.

| Prepared-build artifact | Bytes | SHA-256 |
| --- | ---: | --- |
| VSIX | 20,496,587 | `f1ed8f07dc72f8ff3e24884a7348fe6463db40544b87c95d556280104e148429` |
| VSIX third-party notice | 75,200 | `0b61727867536f68a2f677361c1c2776097a6867574e753ba89175da5ed37c36` |
| npm tarball | 3,198,370 | `b6f423870e58f1dbe30efd679a46a1e9d4ed032c27de0d78f6aaf13d746e00ec` |
| Hosted browser asset | 1,018,296 | `142db2516cf3c6ad9c0684a70a132f9c72cbbe19d6d01c8491c2bb98fca28e67` |

The VSIX archive has a fresh digest at the same size, with the notice bytes unchanged. An independent esbuild invocation reproduced the packed browser asset exactly and found 328 contributing HSON inputs, zero external imports, and zero third-party contributions. The asset therefore ships as the same single JavaScript module, with the existing build guard protecting that boundary. The preparation review used non-graphical checks. Full certification and integration await programme coordination alongside M03.
