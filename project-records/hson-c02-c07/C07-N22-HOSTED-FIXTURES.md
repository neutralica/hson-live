# C07 · Supplemental hosted continuation and CSS fixtures

## N22 · H3B correspondence

Before repair, 26 flat cases passed and the first scoped case failed at `get_node_for_el(inserted)`. Instrumentation in an isolated copy compared the captured body, current children of the adopted `html`, canonical links and the receiving runtime’s QUID registry. The old selector read from the initial body retained by the fixture. Catch-up had replaced that body under the adopted `html`. The detached fragment still held its prior QUID attributes and neither old child had an active mapping. The current children had different QUIDs and exact mappings in the same runtime. The divergence was visible on return from continuation and persisted through traversal and QUAD alias disposal. This explains the synthetic failure independently of the actual Chrome continuation result.

The fixture now locates the current body and main by physical child position under the adopted root. It checks that the former right peer is outside that root and no longer mapped. It verifies the new peer’s canonical mapping, exact QUID lookup before and after tag traversal, and released subscriptions. The failure cases check recovered DOM before the injected fault and verify that rollback reinstalls the exact original body and children before retry.

## Hosted CSS queue revocation

A retained asynchronous rule write after terminal attachment disposal rejected because its LiveTree handle had lost the runtime subject. The prior test regex did not account for that exact error. The reentrant callback control then reached a second obsolete oracle. Explicit disposal released runtime issuance and mappings while leaving accepted owner and receiver state, pending claims and dispatch unchanged. The updated fixture requires both release and authority invariance. It runs the same-turn disposal control once. The in-flight completion, ordered publication and active Echo controls remain.

## Verification

```sh
node --import=tsx --test tests/hosted-continuation-h3b.full.test.mts tests/hosted-css-authority-repairs.test.mts
```

Both suites passed in the isolated composite. H3B passed 30 cases in Node and 30 in an actual Worker. The full CSS subject, authorization, restoration, ordering and queue tests passed through both hosts. The fixes are confined to the two supplemental fixtures.

The first tracked attempt ran during the shared distribution build and could not load the generated headless XML module. An unmodified rerun after the build passed both outer suites, including all 60 H3B cases and the complete CSS lane on both hosts. Fixture SHA-256 values were `ee52fd15f181d6be1c812b5ed89b02e17de3935862a6a11b00a043806ab32180` for H3B and `dd9f3dd48b7f3f7da1995a5b72c646d81718d897b6c0d3c4d58c9e62e69430c3` for CSS revocation.
