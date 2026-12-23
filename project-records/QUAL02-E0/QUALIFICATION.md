# QUAL02-E0 exact qualification

Production candidate `8b248356f4de92b5d13aae7df0589bdf60275a09`, tree `f4d53c1b2019de8a470ed1ad970f6a315a44f42e`. Initial assembled code was `1dbe1f139f7015815836da2f9d2680d69b132234`, tree `5a7c7f1d68370c184b7d5f139bd1b4104e924755`. Differences after the assembly are the installed pilot and source oracle fixtures. Verification used a private Git clone with offline root and editor lockfile installs, Node 22.20.0, npm 11.7.0 and Chrome 159.0.8154.113 on Darwin arm64. Native workbench verification used real hidden renderers, loopback access and separate profiles.

## Six-file baseline and full family

`node scripts/run-node-tests.mjs --files` with the six original files on assembly returned three failing and three passing file terminals. D's original main execution remains 151/157 in 372.578 s at the 540 s limit.

| Original exact file | Assembled trial | Cumulative coverage |
| --- | --- | --- |
| `client-library-composition-6a5.test.mts` | 1/2. Outer seed success arm accidentally hit the post-base stale-revision fence, `LIVEMAP_TRANSITION_INVALID` at original fixture line 145. | Corrected callback seams. Two native results, including five CSS groups each in Node and real Worker. Independent replay passed. |
| `data-source-consumers.test.mts` | 5/7. Invalid `d.label` path in `components/leaf` and failed enclosing suite. | Supported bare receivers and braced literal. Twelve native results with real Worker parity. |
| `ev02-b-structured.test.mts` | 10/12. Required `arr` failed at line 29 and old scalar expectation at line 174 did not throw. | Braced structured input and the quoted scalar positive/actual object negative. Twelve native results. |
| `livemap-complete-iterator.test.mts` | 40/40. Original line 774 move operation succeeds. | B continuity control passed on assembled tree and independent replay. |
| `livemap-maintained-deck.test.mts` | 18/18. Original line 798 adjacent owner identity succeeds. | B result includes unchanged original assertion. |
| `parts-members.test.mts` | 1/1 native umbrella. | Node/Worker producer controls passed. `transform-node-exact.test.mts` additionally passed 12 exact admission results. |

The exact E0 discovery counted **158 files**, comprising all 157 D baseline files plus D's tracked provisional graphics material budget witness. Inventory SHA-256 of the runner's ordered JSON array with two-space indentation is `51d319cde3b55040c790d08446e00e182ed292d45673818d1ac0fe4c2a56d20e`. Invocation was the existing serial `node scripts/run-node-tests.mjs source`, owned through `runChild` with IPC and its unchanged **540,000 ms** outer deadline. The command can be repeated via the D record's matching bounded replay wrapper. Compare its terminal count to `node scripts/run-node-tests.mjs --list source` on the frozen cut.

The source aggregate returned one IPC terminal, `{"status":"passed","files":158,"passed":158}`, in **366.037 seconds**. Exit was 0 with no signal, timeout, leftover or cleanup error. The final summaries cover every discovered file, including all six original files. This is an exact positive aggregate under the existing bound.

## Cumulative native and distribution coverage

| Control | Result |
| --- | --- |
| Original native occurrence | `scripts/run-livemap-occurrence-data-browser.mjs` passed complete browser route with zero page requests. Covers the original iterated display witness, retained text and input focus, compensation, local Event and executable Query work. |
| Graphics and resources | Full maintained graphics 11 native results plus one exact provisional material limit result. SSR scale and near-limit both passed; see [MEASUREMENTS.md](MEASUREMENTS.md). |
| Closed custody and supervisor | `node --test tests/browser/closed-editable-custody.mjs` passed 8/8. Withdrawal retained revision 3 with zero peers, events and Sessions, one listener release and one authorized invocation. The observer matched same attachment epoch and goodbye. `native-completion.standalone.test.mjs` passed 10/10, including denied post-exit group inspection, fail-closed uncertainty, natural drain and forced cleanup. |
| C editor/producer | Exact Part completion 83, Part-reference diagnostics 116, exact Transform admission 12. Emitted Part producer and optional receiver controls passed in Parts-members. |
| Packed Schema | `hson-schema-packaged-types.packed-full.test.mts` passed seven native results including exact retired operation, adjacent range and anchor, and withdrawal/restoration. |
| Packed LiveHost | `livehost-ordinary-delivery.packed-full.test.mjs` passed both disposable installed tests. Both multiple-primary orders and single-primary destination controls passed. Full HTTP exercised retained ordered Native Event effects and binding/application, direct/static/sync/async selection, separate authority, ongoing commit/fresh cut, actual digest refusal and reviewed replacement. |
| Local npm | Official nested install/Chrome pilot passed, with CLI, declarations, notices, exact served asset and wrong profile, altered bytes and wrong URL digest negatives. |
| Working-tree extended | `npm run check:extended` passed all 24 stages on clean exact E0 source. The selected 25-file library stage completed in 150.469 seconds, including 30 compiler-watch native results. Editor Node source passed all nine files, including 121 structural editing checks. The separate Local App stage passed two files with nine native results, including owned process group restart/failure/disposal and denied-probe observation. The full command emitted its positive aggregate terminal and exited zero. |

Current Local App positive terminals, the original ECO05 denial and the supervisor result have distinct custodians. Reports preserve ECO05's inner failure with its missing call and process identity evidence.

## Exact installed VSIX and archive provenance

The host pin was reobtained as signed Microsoft arm64 VS Code 1.148.0 / `661626d0e72f97806550790a98fb87116c9db825`, Developer ID `UBF8T346G9`. Official ZIP SHA-256 `5a6d11ecf8bed45860f81379bc55d1551e561c37076cb4ab8e2c562b3017e183` matched the retained D/F2 records. The existing verifier passed strict signature and identity checks. It ran from a disposable path with no adjacent Portable Mode data.

- **Trusted passed.** Driver operated on the installed VSIX and matched the bytes, entered the pinned hidden renderer, exercised actual hosting and failed-build continuity, editor diagnostics, completion acceptance, undo/redo, two paint witnesses and the explicit Scratchpad partial declaration. The fixture text was restored.
- **Restricted passed.** A separate installed profile matched the payload and completed the same Scratchpad provider probe. Native query acceptance, undo/redo and process refusal passed. The process witness was absent as required.
- The official installed runner returned one positive terminal containing both profiles and removed its complete owned workspace and profile root. Archive inspection matched 124 assets and 100 standard libraries. Earlier D failure remains history. Terra's intermediate installed trial used a dirty test fixture in its build checkout and receives no exact-candidate credit; the main E0 replay built from the clean exact cumulative commit.

| Archive | Bytes and SHA-256 | Independent membership |
| --- | --- | --- |
| npm | 4,948,541 · `c253d6ec5d3ae32b3e8d64a3b7dc366704f165a573f427c0616c8476c8d88c30` | 3,522 files, kinds and bytes from producer outputs and package rules; official install and paired packed checks as above. |
| VSIX | 21,979,042 · `c9675ef3936c5aab669555d717b325e983abf44e18b9527e81c23804510fb77c` | 124 payload files plus exactly two envelope members; no nested sidecars. Exhaustive installed comparison preceded both launches. |

The independent inventory used the retained F2 archive-accounting replay on the validated producer checkout. Every member was a regular file. The npm CLI was the sole 0755 member, with 3,521 members at 0644. The VSIX carried 123 regular members at 0644 and three at 0664. The root generation `02e3abd2-cac4-4845-921b-79d78c3e1799` bound locked dependencies, compiler inputs and exact root distribution (receipt SHA-256 `349f23731711be26d305b7ef13a99dc6c664b7e0f663e31f90233335c5f436f2`). E0's post-assembly test edits do not enter this distribution. The packager verified root input and output equality. The clean editor generation `4d5280f5-b83d-4031-a671-a339d3b84fa5` names the cumulative commit and exact root generation (receipt SHA-256 `5b91e6772433a079fbe7397aabcef499cf63e2d196c64f1ad9affc95a19b59f7`). The official production verification reconciled the build and payload, with unchanged staging guard implementation and D's applicable negative evidence. These archives were validation artifacts. The originating binary files, downloaded workbench, logs and test profiles were disposable.
