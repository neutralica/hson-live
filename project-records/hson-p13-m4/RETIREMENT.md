# P13-M4 Mirror retirement

The owner approved returning the ordinary `LiveTree` directly. The [approval checkpoint](CHECKPOINT.md) records the initial proposal and its historical measurements.

## Continuing capabilities

| Capability or caller | Disposition |
| --- | --- |
| Explicit local reflection | A selected LiveMap Document can be realized fresh, mounted into a supplied Element or adopted from exact SSR. These arrangements share the ordinary LiveTree prototype. |
| Governed links | Current paths are resolved through the selected Library. Local writes use LiveMap admission. Hosted asynchronous writes retain Echo queue-head grant and exact occurrence checks. Ordinary browser startup uses its Action grants. |
| Explicit hosted SSR continuation | `continue_hosted_document` prepares the replica at the delivered cut, verifies and adopts those native objects, then attaches and synchronizes. This lets an application adopt a stale server cut before synchronization changes the graph. `echo.create()` exposes an already synchronized replica. The result is `{ tree, echo }` and the two lifetimes can be ended independently. |
| Exact native qualification | LiveTree verifies DOM realm, placement, identity, CSS and Events independently of acceptance. Native failure keeps the already-accepted LiveMap revision. Authorized recovery can establish a new occurrence lifetime. |
| Status and disposal | `tree.realization`, `tree.currentRoot()` and `tree.disposeAttachment()` belong to the issued attachment owner. Ordinary aliases and descendant handles hold subjects only. Qualified adopted output can remain static. Fresh mounted output and known withdrawn output are released. |
| Standalone LiveTree | The existing tree owns its graph and resources. Cloning an attached branch makes an independent tree. An attached handle cannot transfer its Document's ownership. Standalone detach and graft still operate with exact ownership. |

## Production changes

- Removed the Mirror directory, public subpath and normal facade. Removed projected graph materialization, structural replay, graph equality verification, permanent projected registrations and indices, projected-graph rollback and duplicate-planner diagnostics.
- Retained exact native adoption, current correspondence, native compensation, independent resource lifetimes, sparse identity ownership and direct receiver registration. Moved the continuing command lowering into LiveTree's Document binding and routed standalone Document consequences into the established M3 attachment.
- Added owner-only lifecycle access, mount choice and checks, a local Document delivery borrow, sparse native identity issuer provenance, and exact static qualification at teardown. Integrated explicit hosted adoption with the ordinary direct startup path.
- Retained portable graft qualification through the owner-issued private handoff. The handoff has browser fixtures and does not constitute a public authoring route.

The package removes `hsonMirror`, `reflect_document`, `Mirror`, `DocumentMirror`, `DocumentMirrorStatus`, `DocumentMirrorError`, `DocumentMirrorErrorCode`, all 25 `DOCUMENT_MIRROR_…_ERROR_CODE` constants, `hson.mirror` and the `hson-live/mirror` subpath. The [checkpoint inventory](CHECKPOINT.md#caller-and-retirement-inventory) names each error suffix. Exact local adoption supersedes `continue_document` and `DocumentContinuation`. Hosted errors classify native realization with the `realization` phase.

## Authoring

```ts
const page = map.doc.must("page");
const tree = hsonLiveTree.attach(page, { mount: container });
tree.currentRoot()?.find.must.byTag("main").attrs.set("title", "Ready");
const status = tree.realization;
tree.disposeAttachment();

const { tree: hosted, echo } = await continue_hosted_document({ now, credential, transport, root });
await hosted.currentRoot()!.async.attrs.set("data-ready", "yes");
hosted.disposeAttachment();
echo.dispose();

const standalone = hsonLiveTree.fromHson('<main "Draft"/>');
standalone.attrs.set("title", "Draft");
```

To adopt exact existing SSR, use `hsonLiveTree.attach(page, { adopt: root })`. Omitting the second argument creates detached native material. The human-owned README still needs its mediator overview, Mirror section, package import and continuation list updated.

[Production counts and runtime measurements](../hson-p13-wave3-combined/CENSUS.md#m4-direct-attachment)

## Qualification

The independently reviewed source candidate is `cb263635b1f67e67ab8509aafdaef4788cf1e61a` with tree `13258d744300165b71ac1628ea00874701526ae5`. Exact ordinary certification passed and the receipt verifier accepted that same commit. Follow-up review cleared the initial withdrawal, static release, Event qualification and rollback custody findings. Its two last local withdrawal cases are covered by the 142-case native CSS run. Other checks exercise stale and same-path subjects, SSR namespace and ownership, native failure and authorized recovery, reentrant publication, consumed-once Events, read grants, repeated release, standalone destructive bulk teardown, clone and graft. The follow-up witness and records commit changes no production files.

The supplemental packed declaration suite stops at the pre-existing no-DOM LiveMap consumer error for `AbortSignal` in `dist/internal/ordinary-hosted-locus.d.ts`. It reproduces at the integrated Wave 3 commit with the same locked toolchain. Runtime package boundary and directly inspected package contents are separate evidence.

Some supplemental historical suites still call retired test seams or public wrappers. The remaining migrations include the old Document SSR, canonical interactions and Body stylesheet-ingress browser fixtures and mixed Node authority/projection fixtures. The named ordinary and extended gates use migrated witnesses. The fixture-only sparse linked constructor and exact continuation capture helper still serve old test seams. These are outstanding retirement cleanup, separate from the removal of the public Mirror package and its projected realization implementation.
