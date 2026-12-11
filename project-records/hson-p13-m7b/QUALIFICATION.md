# P13-M7-B Governed Library and Query Retirement

The managed candidate branch is `codex/hson-p13-m7b`. It starts at local main `e7560b97b06487ba38b24b80b9a1121b3e0540e0`, tree `7ab9248e63da7ab2bba4774abc6e0386375355ef`. The decision basis is P13-E's ownership and custody account, P13-F's scoped retirement and bounded publication decisions, and the integrated M7-A, M2, M3 and M5-B contracts. [Local canonical retirement](../hson-p13-m7a/QUALIFICATION.md) · [Verified receiving transitions](../hson-p13-m2/DECISIONS.md) · [Ordinary single-graph reception](../hson-p13-m3/DECISIONS.md) · [Trusted participation](../hson-p13-m5b/QUALIFICATION.md) · [Third-wave combined qualification](../hson-p13-wave3-combined/QUALIFICATION.md)

## Governing the canonical transaction

The private Locus operation submits an exact Library and Query lifetime selection to the existing authority FIFO. It qualifies the manager, selected material and custody at the queue head and repeats the custody check after optional synchronous stage authoring. LiveMap prepares under the exact Locus management grant and validates the complete candidate with M7-A's planner. An edit targeting selected material, a stale or foreign selection, an invalid surviving write or a surviving consumer of a removed dependency rejects the whole operation. Owned Document Graph, CSS, Event, maintenance and scoped identity state follow the Document lifetime. Parts, Data and Queries retire only when expressly selected. Unselected Queries, detached values, surviving Library handles and their dependencies retain their existing semantics. The exact restore checks and issued QUID ledger remain part of canonical acceptance.

Preparation qualifies hosted effects before installation, with the successor registry derived from the same canonical surviving bindings. Library retirement and mixed retirement with effective writes produce one authority revision. Query-only retirement without public effects advances private obligations and returns the accepted selection at the current revision. The operation result concerns authoritative acceptance. Recovery, egress and realized display each retain their own completion boundaries. [Canonical preparation](../../src/api/livemap/livemap.core.ts) · [Managed queue](../../src/api/locus/locus.aggregate.ts)

## Work and lifetime

- An explicit owner retention claim pins one exact installed Library binding or Query lifetime until its idempotent release. A surviving canonical dependency is an independent blocker.
- M5-B ordinary Action admission uses the original server-selected Document, retained Session and attachment. A new admitted execution holds that exact binding from receipt reservation through terminal recording. Selected host Actions and built-in Document edits hold their exact Document. A co-resident Document's hold does not block unrelated retirement. General Application Actions without a selected binding keep their existing authority-level activity.
- A handler already executing may finish under the existing qualified hold. FIFO ordering lets work ahead finish. If a selected binding still has a hold at the retirement decision, including work already admitted behind that decision or pending terminal receipt recording, retirement rejects and the owner can resubmit. Work awaiting initial authorization has no execution hold. If retirement wins, the obsolete relationship fails qualification before execution. Retirement does not consume an Action receipt or confer result access.
- Acceptance makes every ordinary Session for the removed Document unavailable before any termination callback runs. Its first-egress claim, established attachment or disconnected grace uses existing Session termination, including credential retirement and LiveHost release. A qualified replacement attachment can resume while the original lifetime remains current. A replacement Library needs a new ordinary Session.
- A contracted explicit Session keeps its independently authorized survivors. It removes retired material from future recovery requests and bounds any later update by the surviving requested names at contraction. A fresh Session is required to widen beyond that bound, including to a same-name replacement. This keeps old name/path-only requests within the original authority relationship. The Session remembers prior grants only while their admitted lifetimes remain installed, so dropping a grant before retirement cannot bypass the same-name fence. [Authority and Action custody](../../src/api/locus/locus.aggregate.authority.ts) · [Session contraction and termination](../../src/api/locus/locus.session.ts)

## Publication and receiving

Ordinary Sessions receive the existing qualified Session-ended withdrawal, or the existing terminal credential result at first attachment or reattachment. If the failed realization lost its stream before receiving termination, Echo requalifies the same credential once within the existing recovery window. Ambiguous attachment loss by itself never proves withdrawal. Known native withdrawal retries its exact remaining releases once and keeps any unverified material fenced. An affected explicit feed receives the established grant invalidation and reauthorizes a bounded, exact current cut. The cut contains surviving authorized roots, CSS and scoped companion state. Echo retains M2's predecessor, attachment and grant verification, and ordinary LiveHost still realizes its verified receiving graph through M3. An unaffected feed receives the projected accepted survivor effects or an effect-free revision advance. Its projected registry remains stable even though the authority registry changes.

The retirement slice discloses only the existing withdrawal signal, encoded authorized survivors or current cuts, and the ordinary progress metadata. A mixed edit can still disclose authorized ordered survivor effects through the existing protocol. Pre-install representability failures reject the canonical candidate. Recipient-specific encoding or egress failures end the affected feed and leave accepted authority and other feeds intact. Current-cut failure follows existing bounds and terminal recovery behavior. [Scoped publisher](../../src/api/locus/locus.aggregate.authority.ts) · [Receiving verification and withdrawal](../../src/api/echo/echo.aggregate-replica.ts)

## Proposed public retirement API

Use the same shape for standalone `map.retire` and governed `loc.retire`. The caller supplies original handles, and the proposed `queries.select(name)` supplies an opaque select-once lifetime token. An optional synchronous callback uses the existing staging writer for edits to surviving material. These examples are for owner approval.

```js
await loc.retire({ libraries: [loc.doc.must("page")] })

await loc.retire({
  libraries: [loc.doc.must("page"), loc.data.must("deckState")],
  queries: [loc.queries.select("presentation/activeSlide")],
})

const page = loc.doc.must("page")
const slide = page.q("current")
await loc.retire(
  {
    libraries: [loc.data.must("deckState")],
    queries: [loc.queries.select("presentation/activeSlide")],
  },
  stage => stage.doc.must("page").at(slide.path()).delete(),
)
```

Return an acceptance receipt with the authority revision and the exact selected lifetimes. Extend the established commit observation only for changes that advance the map revision. The direct result observes a Query-only retirement at the same revision. Settle delivery through the recipient's existing status. The owner still needs to approve the spelling, Query selection acquisition, staging callback shape and public observation.

## Qualification and integration

The focused suite exercises atomic and rejected retirement, shared peer maintenance, exact CSS and Event removal, detached Query results, wrong and stale selections, mixed structural and Data writes, same-name readmission, admission races, terminal receipt custody, reattachment from termination callbacks, first-egress custody, and recipient-specific egress failure. Decoding the ordinary ignition, recovery, successor and explicit recovery material checks granted Libraries, Event subjects and private source sentinels. The Chrome witness uses the shipped ordinary bootstrap, two maintained Documents in one Locus, and isolated browser profiles. It tests known withdrawal with fresh recovery paused after a native realization failure, one refused native release, removal of the exact managed style and click resources, preservation of independently owned native material, and continued peer delivery. The existing native placement witness forces both automatic release attempts to fail, then checks concealment and explicit cleanup. [Focused qualification](../../tests/locus-retirement.dist.test.mjs) · [Chrome qualification](../../tests/browser/locus-retirement.mjs)

Independent review identified reattachment reentry between affected Session terminations and the ability of an explicit Session update to reauthorize a replacement name. The implemented fences cover both findings. The reviewer independently traced canonical installation, FIFO and terminal receipt hold ordering, and the unchanged projected registry for unaffected feeds.

M6 is independently based on the same main. Its working changes overlap in the aggregate authority and Session manager. Reconcile original issuer generation checks with the binding-scoped fences and keep Session termination hooks attached to the issuing authority. M6 retains whole-Locus acquisition, pin, egress, Session, recovery, mutation and work custody. An exact M7-B retention claim governs scoped removal. An owner needing whole-Locus residency also holds the M6 acquisition or pin. Verify both receipt and original-issuer release paths together before integration. M4 owns public attachment consolidation. Reconcile its implementation of terminal native release with the private bounded cleanup retry in the continuation. M7-B uses the integrated M3 receiver. M8 remains a separate decision.

Validation uses the ordinary working-tree gate, extended checks, focused local and hosted witnesses, and exact-commit certification and promotion verification. Promotion verification examines the candidate branch and exact certification receipt. Integration is a separate owner decision.
