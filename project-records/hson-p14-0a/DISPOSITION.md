# P14-0A initial disposition

This record describes the first stop. [Current qualification](QUALIFICATION.md) records the authorized Event repair and the remaining CSS issue.

Baseline `5627ea6e92b0ca9a2cb747b77609c414f4042541`, tree `bd07b916a4b8846ab94ae25c27a1bcf89124a8e2`. The milestone stopped on a production Event lifetime defect. The worktree contains partial test migration and qualification records. There are no production changes.

## Document-owned once across compatible root replacement

A Document-owned canonical `once` listener fires again after accepted complete root replacement through the direct attachment. In Chrome 159.0.8154.58, the predecessor delivered one once invocation and two persistent invocations after two Events. The next Event after the compatible replacement delivered a second once invocation and a third persistent invocation. The expected counts are one and three.

The probe uses the public LiveMap, Document Event authoring, batch graph replacement and direct LiveTree attachment. Detached browser-parsed HTML supplies a real native Document and EventTarget. The same attachment stays active at accepted and realized revision 3, the same native Document and HTML Element remain, and the article is visible in the successor. A read of the canonical Event system verifies the descriptor graph before and after replacement. The persistent Document-owned listener serves as the dispatch-readiness control. [Isolated Chrome probe](reproduce-document-once.mjs) · [Canonical Event contract](../../docs/canonical-interactions.md#listener-realization)

At the replacement boundary, `ReceivingDocumentAttachment.retireDocumentListeners` retires native callbacks and replaces the Document listener binding object. Canonical reconciliation uses that object as record identity, drops the previous record and installs a fresh record with clear once state. The documented Document Event owner is the continuing Library realization and native placement. Disposition requires a decision about preserving that canonical lifetime through compatible replacement while retaining precise callback release and true owner retirement. The same boundary will need checks for persistent ordering, withdrawal, fresh attachment and a legitimately replaced descriptor. [Attachment replacement and release](../../src/api/livetree/runtime/receiving-document-attachment.ts#L702) · [Canonical reconciliation](../../src/api/interactions/interactions.ts#L208)

The independent reviewer reproduced the result in actual Chrome from source and from the built module. Their separate control compared the Event graph and verified the same native Document. They reviewed the retained Event, mixed-stage, SSR and replacement-lineage test changes. Follow-up checks assert that reentrant registration removes the exact late native wrapper and that failed identity writes roll back native metadata while retaining the accepted QUAD claim.

## Reproduce and verify

Use Node 22.20.0, npm 11.7.0 and Chrome 159.0.8154.58. Set `HSON_CHROME_BIN` when Chrome is installed outside the default macOS location.

```sh
npm ci
npm --prefix editors/vscode-hson ci
npm run check
npm run test:canonical-interactions-browser
npm run test:document-ssr-subjects-browser
node --import=tsx --test tests/canonical-interactions-worker.test.mts tests/document-continuation.full.test.mts tests/document-replacement-lineage.full.test.mts tests/document-ssr.test.mts tests/document-ssr-worker.test.mts
node project-records/hson-p14-0a/reproduce-document-once.mjs
```

| Command or check | Result at disposition |
| --- | --- |
| Ordinary working-tree validation | All four witness groups passed, including real headless Chrome and Window/Worker trust ingress. |
| Migrated canonical Event Chrome | Passed, including reentrant publication and disposal during native registration. |
| Maintained portable SSR Chrome | All 21 JavaScript-enabled adoption cases and JavaScript-disabled scoped CSS controls passed. |
| Retained Node and Worker commands | Five test files passed. Replacement-lineage covered seven groups per host. The local direct-adoption fixture separately passed from a repository TypeScript Worker entry. |
| Isolated Document-owned once Chrome probe | Fails on the final count assertion. All predecessor, native continuity, canonical Event graph and qualification controls pass. |
| Historical supplemental SSR Chrome | Pending. The baseline runner still references the retired adoption fault hook and synthetic constructor. An exploratory migration reached actual Chrome and was stopped before full qualification. |
| Historical hosted SSR Node and remaining canonical Event Node | Pending case migration or reviewed equivalence. |

The working-tree gate is separate from the full supplemental qualification. The partial endpoint is ineligible for integration. Exact promotion certification remains pending with the disposition and unfinished witnesses. [Case inventory](INVENTORY.md)
