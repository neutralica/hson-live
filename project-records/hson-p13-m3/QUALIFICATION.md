# P13-M3 qualification

## Production and native evidence

Chrome 158.0.8127.108 passed the shipped hosted bootstrap lifecycle, the maintained Deck witness, the two-recipient ordinary access witness, and the expanded native placement runner. The native runner reported 29 named groups plus the separate elementary counter heap checkpoint.

- Exact startup preserved SSR root, button and display Text. The counter's trusted authored Event displayed 1 from 0 and preserved its original listener registration. A faulted next native write left authority and receiver at 2 while realization and visible Text remained at 1 in the controlled fault window.
- Deck passed sequential and arbitrary navigation, exact SSR adoption, maintained structural replacement, retained move, attribute and adjacent Text updates, private progress with zero native mutations, correct CSS sequence, and authored Event invocation. The shared M1 native cases include derived table owners, template receivers, SVG and realm boundaries. Chrome exercised browser-managed focus, selection and composition.
- Negative cases cover SSR structure and namespace, wrong placement and realm, external displacement, identical same-path replacement, terminal Text retirement, unauthorized attached mutation and transfer, reentrant publication and borrow expiry, before- and after-write faults, inverse refusal, CSS and Event faults including CSS displacement during Event registration, exact withdrawal while failed, and retry after a refused release.
- A failed native update and its successful fresh authorized cut at the same authority revision are separate observations. The cut gives retired handles no successor, qualifies new CSS and Events, and leaves the same reserved HTML Element where compatible. A superseded receiving borrow rejects subsequent reads. Known read withdrawal strips accepted root attributes and retains an independently owned branch even in the same LiveTree runtime.
- The ordinary access witness followed a shared counter and Deck with different recipient permissions. Interaction narrowing removed the Event resource and kept read access until known withdrawal. The shipped bootstrap witness includes withheld descriptors, consumed once state, authored Actions, lost acknowledgement following accepted publication, explicit historical continuation, resume, and permanent teardown preserving static native presentation.

Focused receiver and independent-capability qualification passed seven files. Scoped replay passed 37 groups each in Node and an actual Worker. Reconciliation passed 127 groups each. The scope, validation, wire, invalid suffix, collision, and superseded delivery checks remained in force. The focused set also exercised Deck maintenance, mixed authority and independently writable client-local Data, independent Documents and disposal, explicit linked editing, sparse QUID acquisition, detached and standalone editing, and portable graft. The direct mixed Chrome case also retained the local value across hosted Action delivery.

## Matched counter and Deck measurements

The [measurement record](MEASUREMENTS.json) compares the designated integrated base with the independently reviewed production head. It uses the retained P13-C counter and Deck fixtures, matched cold Chrome pages with loopback hosting, a separate in-memory instrumented asset for the census, and V8 forced-GC barriers. The measured production asset was served unmodified. Retained node counts are object identities reached from the semantic roots. Work counts are site invocations or visits and can overlap.

| Workload and position | Baseline canonical + projected nodes | Direct canonical + projected nodes | Direct canonical-backed native peers |
| --- | ---: | ---: | ---: |
| Counter initial | 18 + 18 | 18 + 0 | 10 |
| Counter increment | 18 + 18 | 18 + 0 | 10 |
| Deck initial | 41 + 41 | 41 + 0 | 24 |
| Deck slide replacement | 47 + 47 | 47 + 0 | 28 |
| Deck retained move | 47 + 47 | 47 + 0 | 28 |

The direct heap showed a strong Library-state `root` edge and exact canonical-to-native correspondence. It had no resident projected Document. The immediately preceding canonical root was absent at every settled successor census. The sparse overlay remained at one active identity for the counter and eight to ten for Deck. The measured direct mounts held two live occurrence tokens in the counter and six in Deck. The tested initial and final object groups, including the tracked native release records and correspondence indexes, all collected after each disposal barrier. This is tracking evidence for the sampled workloads.

| Work | Baseline counter / slide / move | Direct counter / slide / move |
| --- | ---: | ---: |
| `clone_live_root` calls | 4 / 6 / 6 | 3 / 5 / 5 |
| `clone_node` calls | 18 / 76 / 50 | 16 / 68 / 42 |
| `clone_hson_node` calls | 115 / 1,314 / 1,316 | 97 / 1,267 / 1,269 |
| Browser plans | 13 / 11 / 7 | 7 / 7 / 4 |
| Browser plan Element visits | 59 / 164 / 115 | 49 / 118 / 72 |
| Profiled LiveTree subtree visits | 179 / 719 / 669 | 34 / 86 / 92 |
| Projected shadow applications | 18 / 47 / 47 | 0 / 0 / 0 |

Both fixtures fetched one identity-encoded script. Its body grew from **1,094,337 to 1,125,189 bytes**. Chrome Resource Timing reported **1,094,637 to 1,125,489 transfer bytes**. The direct body SHA-256 was `fbdd2059a4879a0d90b18d617a84137dab2a4c52d5a2653e6dc56c79df70a018`. The matched decoded update carried a scoped Document operation for the counter and a scoped Document operation plus the authorized interaction-system operation for Deck. Private tally, navigation and Deck source were absent from those selected publication frames. The measurement gives no whole-subsystem size, allocation, latency, or untested-release claim.

## Reproduction

Run the root and editor locked installs and the ordinary and extended gates from the candidate checkout. Focused Chrome commands were `node --import=tsx --test scripts/run-native-placement-browser.mjs scripts/run-queries-deck-browser.mjs tests/browser/livehost-ordinary-access.mjs` and `node scripts/run-hosted-bootstrap-browser.mjs`. The focused receiver cases were `echo-scoped-replay`, `echo-scoped-reconciliation`, `locus-hosted-runtime-fallback`, `locus-hosted-runtime-replay`, `mirror-linked-no-mint-projection`, `livemap-maintained-deck`, and `document-portable-graft` through `scripts/run-node-tests.mjs`.

The quantitative run used the P13-C counters and heap reader on the same two fixtures and exact integrated baseline. On M3, the diagnostic reads the installed Library from the attachment's aggregate, counts mount-native and weak occurrence indexes, and omits projected-graph membership. The attachment counters and runtime-release objects were sampled at the same barriers. The retained raw summaries identify every counted site. No compiled assets, heap snapshots or browser profiles belong in this record.
