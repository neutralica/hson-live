# P11 Phase II review and verification

## Starting position

Checked local `main` and the managed worktree at `6c0413024d72a21bc0063bacfc040f373aae3eb7`, tree `f355e3949db705189e2ce5d5aa8c614007da59ff`. Prior certificate is in the Git common directory under `validation-reports/2026-12-06T01-24-25.873Z-dX3NLL/certification.json`.

Consulted the integrated Phase I report and I1–I6. Its installed control was 257,020 / 268,794 / 257,175 / 434,726 gzip bytes for Data, editable Document, assembled receiver and supplied-transport hosted continuation. The separate P10 reported values are 257,022 / 268,803 / 257,173 / 434,858.

## II-A

A public API Node probe exercised two moves of addressed elements. The sequential case passed at revision 2. The Data-watch reentry reached graph revision 2 and both ordered commit observations, then failed the original Mirror at its first commit with `DOCUMENT_MIRROR_QUID_MISMATCH`. The candidate attaches the accepted overlay alongside the exact root and uses both throughout Mirror realization. The source regression passes both cases. Native Chrome separately checked original elements, observed order, CSS, Event dispatch and disposal through both variants.

Scout review traced the old capture receipt and final egress check to the retained Session key. The candidate guard compares the full capture disclosure with the current grant at entry and just before returning the constructed response. A pure expansion that retains the original contracts remains valid. Guard tests cover revocation of a captured feature with the Session still valid. The existing delayed graph-revision delivery remains a positive control. The old implementation was assessed statically for disclosure.

The first independent II-A review at `3aa86b33f8e49f39d24bc689bf6a7287cda38a4b` approved the Scout guard and found a Mirror regression. A synchronous, non-revisioned identity acquisition during a Data watch can precede publication of one or two pending attribute commits. On P10 the Mirror stayed active. In the first candidate its already realized registration exceeded the captured sparse overlay and realization failed. The repair folds the claim into pending states only where the already accepted path effects prove the subject remains at that path. Commit roots and authority positions stay paired. The Node regression now covers two pending commits and a valid, retained synchronous acquisition.

Independent II-A re-review approved `7a93d31530862c0c20ee720ca17637adb06c1579` (tree `0b753f1f2095654ddb41a12acfaf5e13a142bd26`). Ten focused TAP entries passed. The reviewer independently checked an unaffected subject during a pending structural move, acquisition between two queued Document observations and rejected acquisition of a moved subject at a stale coordinate. Mirror reached the correct revision and remained active in each control. All three Scout fixture groups passed at the previous checkpoint. Native Chrome passed 168 CSS/reconciliation checks at the first checkpoint, including both new ordered move cases.

## II-B

Action contracts and shared Library selectors now read the existing authenticated Schema handle directly. Exact Data state reads and encoding use the existing WeakMap and ordered JSON emitter. Canonical text serialization and explicit source admission live with existing HSON Data helpers. The public wrapper, brand and synchronous source factory retain the same owner and identity. Node passed 19 focused TAP entries covering source ingress, canonical Events and Action execution, receipts and contracts.

The package harness under `measurements` reproduces the four Phase I expressions. The baseline archive restored the P10 package hash `ab94d1ad2f8ec4353d8bd1fb34686768985d7a9b21104d83fd439ed9736e5a6a`. The source probes also record positive module contributions for the isolated Action, selector, encoder, Event extraction and activation workloads.

The first II-B review reproduced a stripped private re-export in the emitted declarations and identified that the encoder probe was following the class barrel. The repairs removed the re-exports, moved internal fixtures to the implemented owners and corrected the probe. Independent review approved `ff3978b89a99db58c087853015c4596a5306b960` (tree `fef82918222c506caa3d1ba5dd424be222df37d9`). The official build and both strict packed Data/Schema and LiveHost Action declaration suites passed. The exact setter ran all 29 cases plus Node/Worker parity. A stock Node consumer verified class and factory identity, signed zero, exact ordered encoding, forged-handle rejection, and Action requiredness.

## II-C

Authority cut admission decodes each root once, and compiles each distinct admitted Schema source once per cut. The existing owned-snapshot receipt carries exact roots and Schema handles until one installation consumes them. Receiving binds the authenticated registry and compares actual installed material using those handles and roots. Echo startup and replacement avoid reconstructing a second portable aggregate and parsing it back. The genuine portable ingress path still performs its own qualification. Once installed, the snapshot receipt keeps the wire contract and compact registry. Reusing the same wire snapshot for an independent map reconstructs fresh material and issues fresh local identities.

Resolved flat CSS binds the already decoded stylesheet and checks carrier safety again when its text changes during destination identity translation. Fresh scoped binding removes the duplicate completeness check on the assembled graph and stylesheet; reconstruction still validates translated output. The initial and replacement Event paths reuse validation of the unchanged admitted descriptor root. Candidate-specific validation of a merged interaction root and independent native subject and lifetime checks remain.

Independent C review identified a separate 4 MiB encoded budget for the installed Event store, tighter than the projected cut envelope. The repair keeps that validation even when it reuses the validated Event descriptors. Integrated review independently found three internal functions leaking an already stripped type into declaration emit. The repair marks the functions internal, so the type stays out of emitted declarations. Integrated review also demonstrated that an inherited ambient `payload` property was incorrectly selecting the portable decoder for a private canonical root. Fresh and replacement routes now both dispatch on authenticated installation ownership. The mixed fixture covers this in Node and Worker. Follow-up review caught prototype inheritance turning an absent validation contract into an owned field. Admitted Library material is now stored without a prototype, and the registry builder consumes those records directly.

### Reproduction

Use the committed source at each pin, install its locked dependencies, run the production build and use `npm pack --ignore-scripts`. Extract the package into a clean downstream `node_modules/hson-live` with esbuild 0.28.2 and the locked runtime dependencies. Run `node measurements/bundles.mjs <consumer> <source-tree>` from the directory containing these records or supply the script's absolute path. The bundle model records independent entry, activation and reachable closures, compressing each selected output separately. Each source probe records selected positive module contributions.

Run `node --import tsx /absolute/path/to/measurements/receiving.mjs` from each source tree. The probes profile an equivalent fixture after its server capture, with Node precise coverage around the receiving turn. Current-cut replacement uses the production receiving adapter and management restoration boundary in both versions. Server capture, network transit and native rendering are outside this count. Baseline wire fixtures include a mixed flat/scoped four-Library cut and a separate granted Event.

Run `HSON_P11_MEASURE_BROWSER=1 node scripts/run-scout-auto-browser.mjs` after an exact production build with Chrome and loopback available. Apply the measurement-only browser runner and test fixture changes to a disposable baseline checkout to measure the same witness. The driver compresses the published asset pair, disables the browser cache, records the actual completed resource bytes at ready, trusted Action and reconnected Action, and checks those bytes against the server. Regular Scout certification runs its original uncompressed HTTP witness.

| Focused receiving probe | Exact root decodes | Portable Schema compiles | Complete Document checks | CSS decode calls |
| --- | ---: | ---: | ---: | ---: |
| Fresh four-Library cut | 33 → 4 | 16 → 2 | 11 → 8 | 94 → 57 |
| Current replacement of the same four Libraries | 36 → 4 | 32 → 2 | 5 → 5 | 91 → 47 |
| Fresh Document with a granted Event | 15 → 2 | 7 → 1 | 3 → 2 | 16 → 7 |

The granted Event's descriptor plan validation ran once, down from twice. For the mixed fresh cut, the common HSON parser ran six times, down from 49. Replacement ran six times, down from 68. Subject translation still ran twice in both mixed journeys. See [baseline counts](measurements/baseline-receiving.json) and [candidate counts](measurements/candidate-receiving.json).

Independent II-C review and integrated re-review both approved `057faae625e9dbe8b1030ad26934e85d23d720fd` (tree `34095e1948948c55650b636c8456a6a01254ca63`). The exact handoff fixture passed 24 Node and 24 Worker cases. The reviewer rebuilt the official package and checked all 554 emitted declaration files for the internal symbols. Integrated review independently checked inherited optional fields and payload, separate ownership of repeat same-cut installations, and equal-revision reconciliation. The broader receiving/replacement/interaction run passed 11 top-level TAP entries.

### Installed comparison

The candidate package SHA-256 is `62dbf5f2b05d1c5036b4d6193136410490d7dcd8a2a2241c6b1971c240c86ad5`. Values below are per-chunk gzip-9 sums. [Baseline inputs](measurements/baseline-bundles.json) · [Candidate inputs](measurements/candidate-bundles.json)

| Installed workload | Initial gzip B | Active gzip B | Active contributing inputs |
| --- | ---: | ---: | ---: |
| Standalone Data | 257,020 → 257,617 | 257,020 → 257,617 | 212 → 213 |
| Editable authored Document | 268,794 → 269,326 | 268,794 → 269,326 | 219 → 220 |
| Narrow assembled receiver | 257,175 → 257,781 | 257,175 → 257,781 | 210 → 211 |
| Hosted with supplied transport | 392,358 → 392,581 | 434,726 → 435,211 | 355 → 356 |

The isolated Action contract fell from 128,403 to 4,766 gzip B, shared Library selectors from 128,281 to 583 B, and the exact encode-only path from 31,357 to 706 B. Those destination modules exclude the tokenizer and compiler. The isolated activation closure fell from 262,663 to 232,540 B while still emitting the tokenizer. The hosted closure still emits the composer, tokenizer, portable compiler and css-tree, so the isolated deltas do not predict its aggregate size.

Chrome transferred 447,460 → 447,925 gzip bytes of Scout JavaScript. Both measurements include the same 1,978-byte loader and count the published runtime once. The two JavaScript transfers were complete at the authorized continuation, trusted native Action and recovered Action milestones. Packed asset files matched the actual served byte sources. [Chrome resource receipt](measurements/browser-resources.json)

Production code under `src/` adds 431 lines and removes 236 for a net increase of 195. Source line accounting excludes tests, harnesses and records. The implementation replaces repeated conversion and processing on the ordinary Echo paths. The original narrow portable receiver remains available as an independent admission control, and source authoring and CSS/Schema wire roles remain on their existing surfaces.

### Exact-commit certification preflight

The first certification run reached the native VS Code keyboard gate and missed the transfer of a keystroke to its editor. The unchanged retry passed that gate, all source runtime tests and the native CSS reconciliation phase. Its full test TypeScript project found TS2532 in the locally acquired QUID fixture. The reviewed repair asserts the Document root is available as an element before mutating it in the Data watch. Independent integrated re-review approved `b223c52a6e762fc1dedc27f62dc943e0f010e72d` (tree `ad5d04a12685b560ccc68635308922dd60f9b973`). The full test project compiled with locked TypeScript 5.9.3 and all six focused transition tests passed. The change is outside the packed package and preserves the measured production tree. The final full certification receipt is keyed by its exact Git commit and tree in the repository's Git common directory under `validation-reports`.

### Phase III implications

Start with the activated installed workload. Its independently retained writable local Document path still pulls in the composer even when receiving an authoritative assembled cut with no local seeds. Isolate that path from ordinary delivery while preserving independently owned Data and an explicit decision about any surviving browser source workflows. A standalone compiled lookup or exact encoder cut cannot remove live hosted HSON or Schema decoding. Before working on CSS replacement, identify which HSON-specific identity, scope and placement work the browser must still do, and which can be removed under equivalent scoped moves, carrier order and revocation. Defer whole-engine ownership work and new public LiveHost authoring choices.
