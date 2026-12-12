# C03 maintained correctness evidence

12 December 2026 · R02-01–03 · [Plan](PLAN.md) · [Decisions](DECISIONS.md)

Work ran in the attached implementation checkout on the dirty candidate over `df5a48a15fac45677819ef6aaae5fd89e2b80610`, tree `3ce1e1a02d9cd2653cb554a732cf8d6cf7733dc8`. Node 22.20.0, npm 11.7.0 and Chrome 159.0.8154.58 on Darwin arm64.

## Trusted restoration and optional Event presence

- The original R02 reports and witnesses reproduce selected-save divergence for the encoded opening and missing structural demand for Event-only optional ancestry. The correction realizes trusted authored shells with the same construction checks as ordinary creation. Selected saved material then enters the existing scope, graph, text and resource qualification.
- A direct adapted R02 probe passed absent → present → absent against direct Data, two Queries and the Query plus text control. An absent consumer with the two-Query chain blocks retirement of the terminal Query. A selected portable Locus cut reopens on the corrected state.
- During this work a separate case still failed after the initial Event ancestry fix. A wholly missing forwarded Data or scalar value meant the receiving optional Part could not observe the live argument at all. Anchored connectors now retain the omitted demand with the enclosing occurrence. The ordinary required receiver still rejects missing input. A separate executable check also confirmed that unanchored maintained optional roots still reject with both absent and present inputs.
- The durable regressions in [hson-queries-deck-restore.test.mts](../../tests/hson-queries-deck-restore.test.mts) and [livemap-maintained-deck.test.mts](../../tests/livemap-maintained-deck.test.mts) cover literal and encoded opening, literal escaped question mark, unused Part, coherent Query and page writes, direct and JSON cuts, omitted page, and a separate Node process. Event-only cases exercise numeric zero payload, absent and present restore, stable banner, retired optional identity, CSS and Event release, and producer retirement refusal. Initial test used the browser Event `args` field for a host Event. It now checks the exact host `payload` field.

## Resource acceptance and restoration

The existing saved-region resource comparison also checks the completed candidate when proposed CSS or symbolic Events can affect a structurally maintained Document. It uses the already-rendered region and final resource ownership. No additional recipe render or persisted override is needed. Candidate diagnostics identify the Document, region path and disputed resource. Existing restore diagnostics and scope checks remain in force.

The focused regression rejects CSS clear, whole-sheet replacement and an inside symbolic Event during the Locus setup that previously accepted them. A staged private write plus clear rejects together. A separate local batch also rejects and can restore its unchanged capture. Locus revision, cut and subject remain intact. The accepted commit observer and local native consequence callback both report zero deliveries. Those counts establish absence of accepted consequences at their source. Accepted outside Event and independent CSS controls each delivered and survived portable restore.

A combined clear and source edit admits replacement contributions in either submitted order. Both cuts reopen and follow a further update. Static, text-only and structural-without-authored-CSS fixtures confirm available clear and takeover. Additional Events on static and text-only occurrences or outside the structural region survive reopen. The existing tampered-save, foreign CSS owner, scope and symbolic Event controls continue to apply.

## Maintenance after sibling movement

A moved Part whose enclosing occurrence chain has authored aliases can reopen at its admitted location. Restoration matches each alias in its own qualified namespace and requires the same immediate graph parent relative to the enclosing Part. The focused 14-case suite checks fresh standalone and Locus receivers with direct and JSON saves. It covers moving a nested control beside an ordinary alias while its enclosing Part maintains a heading, and swapping two indistinguishable nested controls by moving their enclosing Parts. Unequal updates distinguish correct ownership after restore. The Action, CSS and Event controls stay live, and altered alias, parent, stylesheet and Event evidence still refuses.

The historical comparison includes an unanchored text carrier inside an anchored Part. The move committed at revision 1, the anchor kept its coordinate and the heading update at revision 2 rendered `<p>Body</p><h2>Updated</h2>`. Fresh standalone and Locus receivers refused direct and JSON saves under unchanged definitions. For anonymous structural siblings, different initial outputs exposed a restore refusal and identical initial outputs concealed a switched producer until the next unequal update. [Anonymous movement witness](maintained/anonymous-movement.mjs)

The owner approved pre-acceptance refusal of an unprovable maintained assignment. The guard uses the same scoped restoration proof as a fresh receiver and checks the completed candidate against its original surviving maintenance. It compares producer assignments even when renderings are equal, and follows a generated replacement only through the specific recipe that produced it. Its live witness refuses the anonymous swaps and the independently displaced text carrier at revision 0. The durable tests also cover a move combined with a producer write, no publication on refusal, a move reversed within one transaction, movement of unrelated siblings, retirement of a displaced consumer, and a positional anonymous child carried by a verified enclosing alias.

```sh
node --import=tsx project-records/hson-c02-c07/maintained/anonymous-movement.mjs ./src/index.ts live
node --import=tsx project-records/hson-c02-c07/maintained/anonymous-movement.mjs /path/to/pinned-main/src/index.ts historical
```

## Test attempts

The C03a focused source run reported 53 passing results in the five maintenance and save families below. Adding C03c's inert preparation fixture reported 55 passing results after C03b production edits. With all five new C03a/b regressions present, the following serial selection reported **58 tests, 58 passed, 0 failed, 0 skipped**. `git diff --check` passed on the listed paths.

```sh
node --import=tsx --test --test-concurrency=1 \
  tests/hson-queries-deck-restore.test.mts tests/livemap-maintained-deck.test.mts \
  tests/livemap-maintained-part-text.test.mts tests/livemap-query-obligations.test.mts \
  tests/locus-semantic-save.test.mts tests/locus-inert-scoped-preparation.test.mts
```

`npm run check:source` passed twice during C03a, including the complete forwarding correction. After C03b it reported two TS2345 diagnostics in the concurrent C07 `livemap.handle.ts` edit at lines 70 and 71. The path handle Core had lost methods required by the object and array helpers. No C03 source diagnostic was emitted. A separate native check initiated by the lead during partial edits saw a transitional missing export between the helper and aggregate. It was released to rerun after source imports and exports were coherent. Final candidate checking and independent cumulative review are separate.

## Hosted restart qualification

The assembled compiled C03a build preceded the C03b resource guard. An isolated copy of its `dist` retained the assembled public and ordinary bytes. Its freshly built closed asset used the existing opt-in with the default empty custom pin set. The image switch and Schema definition and pin overrides were unset. A separate rebuild of public and ordinary bundles in the copy produced different generated bytes. Before comparing behavior, both were replaced there with the actual assembled bytes whose hashes follow. The copy's compiled modules were byte-identical to assembled modules at comparison.

The candidate witness came from the retained R02 `witnesses/restart.mjs`. The two changes were importing `./scripts/pilot/chrome.mjs` from the overlay and requiring `Item 7` for both spellings. With package manifest, scripts and the matching locked dependency link in that isolated copy, the build command was `HSON_P14_M7_CANDIDATE=1 node scripts/build-hson-schema-cli.mjs`. The probe command was `node --unhandled-rejections=strict restart.mjs`. It used a real headless Chrome browser, loopback Node host and the existing profile driver. Each Action advanced private Data and an independently observed public marker.

| Recipient | Brace spelling | Outcome | Revision | Query | Authority | Browser |
| --- | --- | --- | --- | --- | --- | --- |
| Ordinary | Literal | Succeeded | 2 | 7 | Item 7 | Item 7 |
| Ordinary | Encoded | Succeeded | 2 | 7 | Item 7 | Item 7 |
| Closed | Literal | Succeeded | 2 | 7 | Item 7 | Item 7 |
| Closed | Encoded | Succeeded | 2 | 7 | Item 7 | Item 7 |

Both closed recipients reported ready with accepted and realized revisions 2 and an empty errors array. All four headless browser and application runs closed through their existing harness. The overlay, private asset, manifest and temporary witnesses were removed. No shared distribution bytes or installed user artifacts changed through this qualification.

| File | SHA-256 at browser run |
| --- | --- |
| Adapted `restart.mjs` | `74d772d4ce7e9fa29f68fc47d367f94d9137e22b453f6e981e14e1a0b66c6b53` |
| Assembled public bootstrap | `2561026e37827d44309cce8b77b8824744b0657caee9577eaf22c1632854c033` |
| Assembled ordinary bootstrap | `0a534bd15da6d587fb562d913e3a133a3d45fe96899c619295a717dcc46497d6` |
| Isolated closed bootstrap | `be95fe7519fe3d0a32653122a6271c462c014981b88f6c893afdbc9f7384b5e0` |
| Isolated closed pin manifest | `f3a67c293d38c7df2e487910b8992b9b6ee53de46bba684c134807a7825764a1` |

## Working file identities

The working files below were checked at the C03 delegation handoff. The aggregate file includes the lead's C03c change. Candidate source can change during review and the remaining packages.

| File | SHA-256 |
| --- | --- |
| `docs/contracts/styled-part-composition.md` | `7310968f09b14a166f1678cd595cd229c2e089eac73ed1d3e0e4393e69e65a1c` |
| `src/api/livemap/livemap.core.ts` | `d2dbcb63d6353db56e687328bafc9ddf8e521fc0bc9d78643588c846fb33c980` |
| `src/api/livemap/livemap.document.composition.ts` | `ce99e25260ae06ad639d84f78d6c254efe712efd4a88fcc34b267c0c0414371d` |
| `src/api/livemap/livemap.document.maintained.ts` | `2fb6fe13ea5b9bfa65eb20e9654aeb4964c1fa06930a4a54b980b1d62d3d43ac` |
| `src/api/livemap/livemap.document.scoped-portable.ts` | `1470655e7ba71351c7737433367410154a01a1bfe3dcbb03634f25437a141888` |
| `src/api/livemap/livemap.libraries.ts` | `72dc5f75c97e7482b952d9f400c121db00f10cba922edcc2c509f8c911144e99` |
| `tests/hson-queries-deck-restore.test.mts` | `fe5c9e562148f6d1fe6b492fc9854395084ed901e60d9932434032fca91ee8d2` |
| `tests/livemap-maintained-deck.test.mts` | `27b55f2034551680016f40eafa1b4d5dfcae777e90d075f5f593ec3320ba2839` |
