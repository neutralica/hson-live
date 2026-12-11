# P14-0A Event repair and witness migration qualification

This record preserves the Event repair and migration qualification at the point where SSR exposed runtime CSS retirement. The subsequent [runtime CSS retirement disposition](RUNTIME-CSS-RETIREMENT.md) records the fix and reruns.

The bounded production repair is `6533c9e16a1ae8deb295e859a14e542615ae5764`, tree `4807c59a434aaeaa09caf5f840aebe8bf04d088a`. The migration is a separate tests-and-evidence commit on top of that repair. P14-0A remains ineligible for integration because the supplemental SSR Chrome run exposes a baseline runtime CSS release defect.

## Document Event lifetime

The attachment retains Document registration ownership through compatible replacement. Root semantic occurrences and exact native callback bindings can expire independently. Reconciliation reinstalls active callbacks in canonical order, keeps consumed once records when ownership, native placement and intent continue, and drops those records when accepted Event evidence shows retirement or intent replacement. The accepted predecessor scopes the comparison to the delivered partition. No native work occurs during this intent-only observation. The shared native installer reserves retryable releases for attached callbacks before browser registration can reenter disposal. Standalone callback installation keeps its existing tracking path. [Event reconciliation](../../src/api/interactions/interactions.ts) · [Attachment](../../src/api/livetree/runtime/receiving-document-attachment.ts) · [Native callback release](../../src/api/livetree/managers/listener-builder.ts)

Independent review accepted the exact production commit. The reviewer exercised real Chrome at original and replacement roots, exact stale-wrapper fencing, reentrant replacement inside a once Action, fixed versus attachment-owned activation, actual same-ID readmission while native realization was failed, and native add/rollback reentry for callback and canonical routes. The repaired original probe observed **one once invocation and three persistent invocations** with the same Document, HTML Element and canonical descriptors at accepted and realized revision 3. A separate independent review of replacement lineage confirmed the retained canonical handle, QUID, exact native Element and native and branch listeners, plus the separate ordinary-replacement retirement assertions. The Node and Worker harnesses passed all seven groups per host. [Original count probe](reproduce-document-once.mjs) · [Chrome lifetime matrix](../../tests/browser/canonical-document-event-lifetime.mjs)

## Supplemental witnesses

| Witness | Result |
| --- | --- |
| Canonical Event Chrome | Passed, including consumed and unconsumed once, persistent ordering, repeated compatible replacement, changed intent, owner retirement and hosted withdrawal, fresh attachments, Libraries sharing a native Document, compatible recovery, incompatible replacement and exact native release after faults and reentry. |
| Canonical Event Node and Worker | 48 Node cases passed. Worker runs authored and hosted dispatch, selected listeners, exact input, mixed-stage movement and consumed state. |
| Local and explicit hosted SSR Node and Worker | Both Node entries passed. The dedicated Worker runs both entries and requires their completion. |
| Supplemental SSR Chrome | 182 of 183 checks passed, including hosted Document once through four recoveries, stale cut adoption, mismatch and rollback, release, authorized edits, managed CSS and withdrawal. The runtime QUID CSS release assertion stays enabled and fails the runner after the other cases execute. |
| Maintained portable SSR and hosted continuation Chrome | Both passed. Portable SSR reported 21 JavaScript-enabled adoption cases and JavaScript-disabled CSS controls. Hosted Chrome covered rejected correspondence and duplicate delivery with exact native state, compatible recovery, grant revocation and native failure. |
| Equivalent receiver-side controls | Independent focused flat correspondence controls passed both authored and disposable groups. Echo receiving handoff passed 24 groups per host, scoped replay passed, and multi-Library recovery fencing passed six groups. These qualify the supported boundaries that replace the private forged rebase injections. |

The wider H3B fixture reaches the flat correspondence groups and later fails on an inherited FakeElement identity lookup. The existing wider CSS-lazy runner also fails at an inherited fixture that attaches without a native Document. The migrated SSR Worker has a dedicated entry. The multi-Library local consequence classifier rejects a descriptor for a peer Library when both are attached to one map. P14-E 0b owns this receiving-side classification work. The historical retargeting case still runs with two canonical activations and two standalone native roots. The Chrome case additionally uses independently attached Libraries in the same native Document. [Case inventory](INVENTORY.md)

## Runtime CSS retirement blocker

A directly attached paragraph acquires a runtime QUID and a red runtime declaration over a blue managed Document rule. An accepted semantic removal retires the Tree subject and detaches its exact Element. The managed style stays present at the qualified revision. After synchronization, the retired QUID's declaration persists in the runtime manager, the LiveTree CSS snapshot and the actual native CSSOM. Full attachment disposal clears it. Independent Chrome runs reproduced the same behavior with source at `458348f9` and with the Event repair. [CSS cleanup contract](../../docs/hson-livetree.md#removal-and-disposal) · [Isolated CSS reproduction](reproduce-runtime-css-retirement.mjs)

## Reproduce validation

```sh
npm ci
npm --prefix editors/vscode-hson ci
npm run check
npm run test:canonical-interactions-browser
npm run test:document-ssr-browser
npm run test:document-ssr-subjects-browser
npm run test:hosted-continuation-browser
node --import=tsx --test tests/canonical-interactions.test.mts tests/canonical-interactions-worker.test.mts tests/document-continuation.full.test.mts tests/hosted-document-continuation.test.mts tests/document-continuation-worker.test.mts tests/document-replacement-lineage.full.test.mts
node project-records/hson-p14-0a/reproduce-document-once.mjs
node project-records/hson-p14-0a/reproduce-runtime-css-retirement.mjs
```

The ordinary working-tree gate passed. Exact ordinary promotion verification passed for the Event repair `6533c9e16a1ae8deb295e859a14e542615ae5764` (`attempt-WWXKCB`) and the migration `cc73ede88e5af39203d8b67540ff52873c247c5e` (`attempt-8WHmkY`). These are the original receipts. At the migration endpoint the supplemental SSR failure still required the CSS disposition. [Repository validation policy](../../docs/tooling-validation.txt)
