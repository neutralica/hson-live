# P13-M4 public attachment checkpoint

Local main was verified at `e7560b97b06487ba38b24b80b9a1121b3e0540e0` with tree `7ab9248e63da7ab2bba4774abc6e0386375355ef`. The production checkpoint is `4416e6860f3ed349842c9f0abca7a44942ca69af`, tree `b316e8695cbb42e02ee6d6183c9e94b097971ece`, on `codex/hson-p13-m4`. The reentrant-witness successor is `2d54a1c63b7c5c291c5f91c8bb902912acb10542`, tree `55c0f7d539134bf18b84e961ac97bd91c42c2abf`. This checkpoint isolates projected realization from ordinary shipped startup. It awaits the public attachment decision.

## Proposed authoring contract

Use one browser attachment entry point on the existing LiveTree facade. The package browser umbrella exposes the same facade. An attachment returns `tree`, `status`, `realizedRevision`, `failure` and `dispose()`. The result owns a single native realization. The selected LiveMap Document remains the semantic owner. The same LiveTree class serves attached and standalone handles.

```ts
import { hsonLiveMap, hsonLiveTree } from "hson-live";

const map = hsonLiveMap.create({ page: { document: '<main <p "Ready"/>/>' } });
const page = map.doc.must("page");
const attachment = hsonLiveTree.attachDocument(page);

const paragraph = attachment.tree.find.byTag("p").first()!;
paragraph.attrs.set("title", "Ready"); // Synchronous edit of the local Document.
const native = paragraph.dom.el();

const { status, realizedRevision, failure } = attachment;
const independent = paragraph.cloneBranch();
attachment.dispose();
independent.attrs.set("title", "Independent copy");

const standalone = hsonLiveTree.fromHson('<main <p "Draft"/>/>');
standalone.find.byTag("p").first()!.attrs.set("title", "Local draft");
```

Omit the root to realize fresh native material. Use `hsonLiveTree.attachDocument(page, { root })` for exact adoption of a caller-selected Element that already contains SSR output. Keep the existing local Event configuration for exact adoption, including the optional authored dispatch and failure callbacks. Selection accepts the registered standalone, Locus and Echo Document families, including client-local Echo Documents, with their existing source capabilities. Schema-free Documents and compiler-refined Documents use the same entry point and retain their existing types at the selecting call site. Reserve one active attachment for the selected binding.

For explicit hosting, retain `continue_hosted_document(options)` as the Echo transport and Session startup operation. Its result retains `echo`, `map`, `tree` and continuation `dispose()`. Expose the same attachment result as `attachment` in place of `mirror`. The realized cursor only advances after native placement and companion checks have passed. Receiver acceptance and Action settlement have separate cursors and failure semantics.

```ts
const hosted = await continue_hosted_document({ now, credential, transport, root });
const button = hosted.attachment.tree.find.byTag("button").first()!;

// When the selected Echo Document has a current write grant.
await button.async.attrs.set("title", "Confirmed");
const realized = hosted.attachment.realizedRevision;
hosted.attachment.dispose(); // Independently ends native ownership.
```

Existing governed edits use the existing Echo queue-head authorization and current subject resolution. Paths come from qualified occurrences for that invocation. Local writes continue through the Document's normal acceptance. Approved asynchronous attribute, text, empty, removal and CSS operations retain their existing authority and exact lowerings. Form setters keep their authored-default semantics in linked mode. Ordinary hosted participants use authored Application Actions according to their grants. Disposing or withdrawing the attachment expires held handles and releases its resources. Independently owned clones and other runtime branches retain their lifetimes. A qualified presentation can remain static after normal disposal. Known read withdrawal removes the exact owned material.

## Caller and retirement inventory

| Caller or capability | Disposition |
| --- | --- |
| `hsonMirror`, `hson.mirror`, `reflect_document`, the Mirror subpath and the public reflection type witnesses | The facades are obsolete. Keep direct attachment to a selected established Document, with fresh realization and live native handles. |
| Locus and Echo governed wrappers resolved by the internal governed Document registry | Continuing selection and authority evidence. Use the exact registered Document and its source rights, including client-local ownership. |
| Attribute, text, empty, eligible removal, form/default and document-global CSS commands from linked LiveTree and AsyncLiveTree | Continuing product capability. Keep established lowering and authorization. Resolve the current qualified occurrence at submission and at an authorized queue head. Retire projected registrations as command targets. |
| Local `continue_document`, exact adoption, and optional Event configuration | Exact adoption and Event setup continue under the proposed attachment entry point. The public continuation wrapper and redundant aggregate selection are proposed for retirement. |
| `continue_portable_document_internal` | Production had no callers. Portable graft and universal CSS witnesses still exercise authenticated SSR carrier processing. Migrate those guarantees to the direct adopter before removing the wrapper. |
| Explicit `continue_hosted_document` | Keep explicit transport/session orchestration and independent mount disposal. Its projected adoption is historical. This checkpoint confines that dependency to the explicit entry point. |
| Ordinary `hosted-bootstrap` | The M3 direct attachment remains the realization owner. This checkpoint removes reachable projected planners and the dead projected ordinary withdrawal and recovery branches. The shared Mirror failure class and historical result-slot name still remain here. |
| `reflect_document_in_runtime`, `reflect_existing_document_in_runtime`, and the runtime diagnostic export used by identity, teardown, adoption and publication fixtures | Historical implementations and obsolete test seams. Migrate correctness witnesses for actual identity collision, native ownership, reentry, exact SSR, same-path replacement and disposal. Retire tests that assert only old planner shape or counters. |
| `projectedRoot`, stored projected QUID/path registrations, synthetic mutable carrier, root convergence, structural shadow replay, projected equality and projected graph rollback | Duplicate-graph machinery. Remove after the remaining callers migrate. Keep transient verified consequence material, exact native matching, actual native compensation, weak occurrence resolution and sparse identity checks. |
| Map identity observation and registration participants | Canonical identity issuance, proof of survival and cross-owner collision checks are correctness obligations. Projected registration preflight, its rollback and verification of mirrored claims are historical machinery. Preserve sparse local demand and accepted identity updates when moving the last linked callers. |
| Native callback registration, CSS anchors and order, Event dispatch and consumed-once state, withdrawal and retry | Correctness guarantees. Keep exact native custody and joint resource qualification. Keep semantic acceptance separate from revision realized in the browser and authorize all recovery. |
| Mirror status, realized cursor, failure, independent disposal and `diagnostics()` | Keep status, realized position, failure and independent disposal. Retire duplicate-planner counters and classifications. Owner decision covers the new public shape and the expiration of handles instead of leaving an editable projected copy after disposal. |
| Standalone LiveTree, clone, detach and graft | Continuing independent graph and resource ownership. Retain the current class and prototype. Reject transferring an attached handle. A detached independent clone is editable. |

The proposal retires root exports `hsonMirror`, `reflect_document`, `Mirror`, `DocumentMirror`, `DocumentMirrorStatus` and `DocumentMirrorError`, the `hson.mirror` property on `HsonFacade`, and the `hson-live/mirror` subpath. The subpath additionally exposes `DocumentMirrorErrorCode` and these 25 constants, all named `DOCUMENT_MIRROR_<suffix>_ERROR_CODE`.

`REVISION_GAP`, `UNSUPPORTED_OPERATION`, `TARGET_MISSING`, `QUID_MISMATCH`, `NODE_KIND_MISMATCH`, `DOM_MAPPING_MISMATCH`, `UPDATE_FAILED`, `ALREADY_BOUND`, `DISPOSED`, `CONTENT_PATH_INVALID`, `CONTENT_INDEX_INVALID`, `CONTENT_MISMATCH`, `QUID_COLLISION`, `REUSE_INCOMPATIBLE`, `STRUCTURAL_UPDATE_FAILED`, `DELEGATION_UNSUPPORTED`, `DELEGATION_TARGET_INVALID`, `DELEGATION_ROOT_FORBIDDEN`, `ROOT_MATERIAL_MISSING`, `ROOT_KIND_MISMATCH`, `ROOT_QUID_CONFLICT`, `ROOT_VALIDATION_FAILED`, `ROOT_REPLACEMENT_FAILED`, `SNAPSHOT_REVISION_MISMATCH`, `SNAPSHOT_CAPTURE_FAILED`.

The local `continue_document` export and its `DocumentContinuation` type are also proposed for retirement. `HostedDocumentContinuation` remains with the attachment result. The historical `mirror` phase of `DocumentContinuationError` needs an attachment-oriented phase once the public contract is approved.

## Qualification and remaining work

- The four-part ordinary working-tree gate passed. The shipped bootstrap, M3 placement and counter, Deck and ordinary participation Chrome runners passed. They exercised exact SSR, obsolete handles, same-path replacement, wrong realm, failed native writes, CSS and Events, reentry, authorized recovery, known withdrawal while failed, independently owned branches, native release retry and standalone placement. The portable SSR Chrome runner passed all 21 graft checks. The explicit hosted Chrome runner passed with writable and revoked grants, local and authority updates, native/semantic correspondence and clean retries.
- Focused Node qualification passed six files covering explicit and local continuation, linked sparse identity, standalone and linked resource ownership, standalone identity boundaries and mixed client Libraries. The original reentrant fixture failed on the unmodified Wave 3 tree because it intercepted `replaceChildren` during an insertion. The repaired witness intercepts the actual `insertBefore`, verifies reentry and checks independently owned material after disposal.
- The retained matched Chrome measurements cover cold asset transfer, graph membership, clone and traversal counts, a heap path to the canonical Library root, superseded-root collection and repeated disposal. [Census and measurements](../hson-p13-wave3-combined/CENSUS.md#m4-checkpoint) · [Raw measurements](MEASUREMENTS.json)
- A proposed additional removal of the legacy projected lifecycle callbacks was rejected by automatic approval review because it touched resource qualification and failure propagation after a disposal test failed. Those callbacks remain. The matched baseline failure was corrected in the witness without changing the production callbacks.
- After public approval, move explicit and local attachment callers to direct owner resolution, port the applicable test witnesses, remove the projected graph machinery and Mirror exports, and verify the actual shipped outputs. Local direct attachment needs accepted-transition evidence for ordinary local edits, sparse QUID demand and local cut lifetimes. The existing M3 receiving borrow already provides that evidence for ordinary hosted selection. Full standalone bulk-teardown qualification is scoped to any shared runtime retirement changes in that implementation.
- The checkpoint received ordinary and targeted qualification. Independent review, the extended gate, exact-commit certification and eligibility verification apply to the final approved retirement candidate.
- The human-owned README needs the mediator overview, Mirror section, package import example and continuation list updated after approval. It was left untouched.
