# P14-0A runtime CSS retirement

The production repair is `25c2cb0bf1794f748fcab9f643f16c65a5002c23`. It follows the separately qualified [Event repair and supplemental migration](QUALIFICATION.md). The historical assertion and [isolated Chrome reproduction](reproduce-runtime-css-retirement.mjs) keep their original expectations.

The attachment uses accepted semantic correspondence to decide whether its native QUID claim continues. It queues retired subjects' CSS for the existing attachment release path without relying on a retained LiveTree handle or the fate of the native Element. A compensated native fault can leave the old Element in place after accepted semantic removal. The retired subject's CSS is still released, and continuing siblings keep their CSS until their own retirement.

The runtime manager releases declarations, selector and scoped rules, and owned keyframes for the retiring QUID. A selector rule records the QUID that authored it. A rule can target a different subject and still belong to the authoring QUID. Runtime-global rules, other owners' rules and managed Document styles stay isolated. Stylesheet publication verifies writes and retains its dirty state if a native write fails. Compatible fresh recovery qualifies the manager's exact host and styles, then reuses the host in the recovered Document.

## Actual Chrome controls

| Control | Observations |
| --- | --- |
| Semantic removal | The accepted revision is active, the exact retired Element detaches, the QUID disappears from lookup, runtime declarations disappear from the manager, snapshot and native CSSOM, and the managed Document style remains. |
| Movement and qualified replacement correspondence | The same semantic handle, QUID, Element, declarations, scoped rules and owned keyframes continue. The qualified replacement carries the accepted exact lineage and updates a native attribute. |
| Replacement without lineage | The old subject and Element retire. The fresh QUID and exact native Element get only the managed Document color. Previously saved scoped and animation handles cannot recreate retired rules. |
| Multiple owners and subtree removal | Retiring one subject clears declarations and keyframes belonging to it and selector rules it wrote against a peer. Rules the peer or runtime globals own survive even when they refer to the retired QUID. Retiring a subtree clears all three independently styled QUIDs, including a descendant with no retained handle. |
| Native rollback and compatible fresh recovery | An accepted removal with a native failure keeps the exact old Element through rollback while its retired CSS disappears. A later successful cut retires the old continuing occurrence and preserves the exact runtime stylesheet and unrelated durable rule. |
| Attachment disposal and native cleanup retry | Two attachments share a native Document and runtime stylesheet. An ineffective native write and a thrown write both leave cleanup retryable. After retry, only the retiring owner's CSS is gone from the manager and the same native stylesheet. The peer's CSS, managed Document carrier and independent native stylesheet survive. Adding a native head also preserves the connected fallback host originally installed in the body. |
| Hosted read withdrawal | The QUID rule is present in the manager and actual CSSOM before grant revocation, then absent from both with the subject disposed. Regrant does not revive the old realization. |

The original case-level [supplemental witness inventory](INVENTORY.md) remains the record of the migration. The wider inherited FakeElement, CSS-lazy and P14-E 0b classification limitations remain recorded in the [prior qualification](QUALIFICATION.md).

## Reproduction and certification

From this candidate with the root and editor lockfiles installed, run:

```sh
npm run check
npm run test:document-ssr-browser
npm run test:canonical-interactions-browser
npm run test:document-ssr-subjects-browser
npm run test:hosted-continuation-browser
node --import=tsx --test tests/canonical-interactions.test.mts tests/canonical-interactions-worker.test.mts tests/document-continuation.full.test.mts tests/hosted-document-continuation.test.mts tests/document-continuation-worker.test.mts tests/document-replacement-lineage.full.test.mts tests/livetree-css-public-api.dist.test.mts tests/livetree-runtime-scope.full.test.mts
node project-records/hson-p14-0a/reproduce-document-once.mjs
node project-records/hson-p14-0a/reproduce-runtime-css-retirement.mjs
npm run check:certify -- "$(git rev-parse HEAD)"
npm run check:certify -- --verify-promotion HEAD "$(git rev-parse HEAD)"
```

The ordinary exact receipt and the four witness outcomes are retained under the repository's common Git directory for the final reviewed commit. The original Event and migration receipts remain at their original commit addresses. [Validation policy and receipt format](../../docs/tooling-validation.txt)
