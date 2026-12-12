# Passive observation in HSON 3.5.0

12 December 2026 · Early owner decision · Baseline `df5a48a15fac45677819ef6aaae5fd89e2b80610`

**Keep two observation capabilities.** Use accepted operations and their revision for work such as a change journal. Use a current read and subsequent notifications for a local view. The existing APIs approximate that division. Data `.feed()` carries operation evidence, while Data and Document `.watch()` expose current values. The watched-value comparison in the documentation disagrees with the tested implementation.

**Recommend hard retirement of LiveTree `.bind()`.** Genuine locations from the public standalone and governed surfaces fail its authenticity check before the initial callback. Its mapping, previous values and multi-source reads are expressible with explicit reads and watchers. Its distinctive convenience is automatic cleanup when the target LiveTree subject retires. A client-local use needs explicit teardown to replace that convenience. No independent production or Deck dependency on the public binding methods was found. Use Queries and maintained Parts for values the authority must maintain as part of accepting a change.

The owner decision is whether to approve that retirement and explicit local teardown. Resolve the documented watcher equality promise and the meaning of feed's delivery-time value before prescribing a tighter public observation contract. R02-05 remains open pending disposition.

## Actual current behavior

| Interface | Initial and subsequent delivery | Callback domain and context |
| --- | --- | --- |
| Data location `.feed()` | Registers without delivering. One notification for overlapping accepted Data operations from a commit. Standalone snapshot restore is silent. | One event with `op` (the first matching operation), ordered matching `ops`, subscribed `path`, detached current `value` or `undefined`, and `commit` with revisions and the public map-wide operation list. Present on standalone and Echo client-local Data paths. Governed and Echo projected Data paths expose `watch()` without `feed()`. |
| Data location `.watch()` | Registers without delivering. Read `snap()` explicitly. Later notifications use operation overlap or an explicit snapshot restore affecting the Library. | One detached Data value or `undefined`, with no operation or revision argument. Present on standalone, governed, Echo projected and Echo client-local paths. |
| Document location `.watch()` | Registers without delivering. Any accepted operation targeting the same Document Library can prompt a resample. Compatible local restore also delivers. | One value in the public `snap()` domain. At the tested element this is HTML markup such as `<article>x</article>`, and an absent location supplies `undefined`. Tested standalone, governed and through ordinary Echo. The internal raw location uses a graph or primitive domain. |
| LiveTree `.bind()` | Documented as synchronous initial apply followed by watch registration. Tested public calls with real locations fail before either action. A private raw location control reaches both. | A path callback receives target, current and previous. Multi-source callbacks receive current and previous tuples and refresh every location for each constituent notification. Formatting helpers apply text, attribute and CSS values. The first previous value is `undefined`. |

Document paths themselves lack `.feed()`. Standalone and governed Document Libraries expose `page.commits.observe(...)` for commit and snapshot observations. On one unrelated aggregate advance it delivered an empty, unchanged observation. That stream has its own scope. A QUAD handle follows the authored subject and lacks `.watch()` and `.feed()`. These surface differences matter when proposing equivalents.

## Transaction and lifetime comparisons

- A single equal Data set and equal Document attribute write left the revision unchanged and were silent. When real writes were accepted in one turn, Data `0 → 1 → 2` delivered one watch value `2` and two operations in a single feed event. Data `2 → 3 → 2` delivered one watch value `2` and both operations. A Document set followed by a remove delivered one watch notification with unchanged markup and a commit observation carrying both operations. Rejected Data staging did not notify.
- An unrelated Data path or peer Library did not notify the selected Data watcher. Explicit ancestor replacement preserving the observed child value did notify. An ancestor object merge lowered only to a sibling write and did not. A Document sibling edit notified both an unchanged watched element and an absent coordinate with `undefined`. Changes to a separate Library did not notify. A Data and Document batch also showed the feed's `ops` restricted to the Data path and its `commit.operations` containing a Document graph operation. That exceeds the declared Data-only operation type for the commit. The documented ordinary-watch comparison of exact values fails for both families. This is distinct from the documented restore notification.
- Data array movement and Document element movement changed the value seen at the same coordinate. Both supported watchers spanning absence and later presence. Source/target replacement is a different lifetime question. A Document subject followed its move while the positional watcher read the replacement occupant. Replacing its ancestor retired the subject handle. Restoring old markup did not revive that handle, while a fresh lookup found the restored subject. Data retirement removed subscriptions and a same-name admission supplied a new Library identity. Test-only standalone retirement used the existing internal acceptance seam. In the public ordinary Echo comparison, a grant update withdrew projected Data and Document. Old handles refused new subscriptions. After regrant, old watchers stayed silent and fresh watchers observed later changes.
- Standalone complete restore delivered once per active watcher for changed, equal and missing values. In the governed fresh restore comparison, old subscriptions stayed with the old authority and only subscriptions registered on the new authority observed its later writes.

## Delivery and resource ownership

Standalone delivery was synchronous inside the initiating write. A reentrant watcher accepted another write before later callbacks ran. A later watcher read revision 2 during the revision 1 fan-out. Feed still sent commit revisions 1 and 2 in order, with a current `value` of 2 for both. Attribute operation evidence to `commit.rev`. Treat the separate value as a current read at delivery. An existing repository test explicitly exercises this pairing. The comparison provides no reason to change synchronous activity notification ordering.

A governed write settled asynchronously. Reentry submitted a later turn and observers saw 1 followed by 2. In both standalone and governed traces, an observer removed during an already-snapshotted fan-out could still be invoked once. Later fan-outs omitted it. A new watcher registered inside the same watch fan-out first ran on the next accepted write. Thrown callbacks reported failures without suppressing siblings or undoing acceptance. Use these traces to understand the current behavior and treat cross-method ordering as an implementation observation.

Ordinary watch and feed subscriptions belong to their Library identity. The disposer stops later delivery and can be called repeatedly. Governed wrappers additionally qualify live readability. Locus disposal fences delivery. The returned stop remains the explicit release path for the backing subscription. LiveTree binding registers cleanup against its target subject, or its exact attached realization. The private control measured one subscription, one release on removal and an empty owner registry afterward. Its initial callback wrote a source value at a time when the source had zero registered watchers. The change was visible to a fresh read and was missed by the binding until the next write. This gap follows the read/apply/subscribe order even where a source passes authentication.

## Public binding rejection

The pinned compiled build rejected ordinary Data, ordinary Document, ordinary Document proxy, governed Data, governed Document, mixed tuples and fabricated lookalikes. No application mapper ran. The target's text stayed at its prior value. The live facades can read and watch the source. The guards test a private WeakMap and WeakSet that record older or raw handles. The public facade objects are distinct from the recorded handles. An empty tuple reached initial apply because it had no sources to classify. This result establishes reachability of that branch alone. The private raw control uses the actual internal factory, with a watcher forwarding real Document notifications, to exercise callback order and disposal separately from the public defect.

The binding guide also shows a raw Document graph domain for a public endpoint that returns serialized markup. The Data proxy example in the selected-Library guide names `state.proxy()`, which was absent on the tested selected Data Library. The standalone Document proxy returned the same facade as the coordinate. Record these as documentation discrepancies. The three interfaces remain reserved for owner disposition.

## Practical consumers and maintenance

A bounded search of production TypeScript found the LiveTree getter and helpers, plus the two calls into source `.watch()` for binding. No production call of the public `.bind.path/text/attr/css` family was found. The public entrypoint checks primarily establish assignability. A graft reentry fixture checks rejection, which public authenticity can produce independently. The issued-handle predicate for binding and live object/array helpers require care during the separate `linkTo()` deletion.

Current governed and Action read facades forward watchers and guard subscription lifetime. The aggregate's post-acceptance fan-out owns watcher and feed dispatch. Document realization uses its own positioned observation and receiving consequences. LiveHost/Echo transport feeds, Application `bind(locus)`, the canvas ResizeObserver `watch()`, and JavaScript's function binding are separate consumers. Deck's current runnable source uses Application binding for mounting. Its display and navigation are computed by Queries and maintained Parts in the authority, with Actions editing Data. The two modified Deck working files were read in place.

Queries and Parts participate while HSON prepares and validates a candidate. For example, Deck derives the active slide from the selected index and emits a maintained title and controls from the same candidate. Substituting a later watcher for that work would move it out of candidate validation, publication and restore. A passive observer can update local presentation or record an already accepted change.

## Recommendation and owner decision

| Option | Assessment |
| --- | --- |
| Keep separate operation and current-value observation | Fits the distinct purposes demonstrated here. Keep the existing transition entry points and current-value watchers as the smallest coherent starting surface. Confirm whether ordinary watchers should deliver only exact value changes or may signal broader invalidation. Preserve explicit restore synchronization and fixed-coordinate semantics unless separately approved. |
| Consolidate feed and watch | A watcher cannot reconstruct accepted intermediate operations or their order. Deriving a universal watcher from public feed would need additional restore and Document handling, since public path feed is missing in those contexts. A consolidated interface with two modes would still need the two contracts. |
| Keep or replace binding | Repair would need endpoint qualification, a public value-domain decision, initial delivery ordering and lifetime rules for arbitrary callback code. So far, its unique target-owned cleanup has a straightforward application equivalent when the caller controls teardown. Consider a narrow replacement only if a real consumer needs target-owned installation that it cannot safely manage. |

Recommended owner disposition is hard retirement of `.bind()`, with no replacement once shared consumers are accounted for. Preserve the two passive capabilities. The observed watch and feed details above need their own contract decisions before a change. The report leaves those choices with the owner.

### An accepted-operation consumer

```ts
const stopLog = count.feed(({ commit, ops }) => {
  audit.record({ revision: commit.rev, operations: ops });
});
```

An accepted increment followed by its inverse can leave the same value while both operations matter to the journal. Using the matching operations also keeps their meaning clear during synchronous reentry.

### A current-value consumer

```ts
const initial = count.snap();
const paint = (value: number | undefined) => {
  label.text.set(value === undefined ? "No count" : String(value));
};
const stopPaint = count.watch(paint);
paint(initial);

// The local view owner runs this on teardown.
const disposeView = () => {
  stopPaint();
  label.remove();
};
```

This caller owns a separate local label. It reads once, subscribes without executing application code between the read and registration, then paints. A local multi-source view can subscribe to each location and resample the tuple on notification. The owner can make repeated paints inexpensive or suppress them at the destination. Change the authoritative Document by changing its Data and letting its maintained Part produce the title instead.

## Reproduction and independent check

From the pinned checkout with the locked Node 22.20.0 and npm 11.7.0 build, run the three scripts in [observation directory](observation/). Each takes the checkout path as its argument. Captured outputs accompany the scripts. The two control families use the same compiled entrypoint. The private binding and retirement controls are labeled in their scripts. Echo uses the ordinary in-memory HTTP transport and waits for the applied revision before reading. No browser-wide or closed-recipient observation contract is inferred.

```sh
npm ci --offline --no-audit --no-fund --logs-max=0
npm run build
p=project-records/hson-c02-c07/observation
node --unhandled-rejections=strict "$p/bind.mjs" .
node --unhandled-rejections=strict "$p/data.mjs" .
node --unhandled-rejections=strict "$p/document.mjs" .
node --import=tsx --test --test-name-pattern='a reentrant Data watch' tests/livemap-transition-consumers.test.mts
```

The named existing test passed. Running the full same file headlessly yielded four passes and two native attachment failures because it requires a Document. Recall those lifecycle cases under C07 with a native host. The lead corrected its initial harness assumption about the Data proxy and handled absence of governed feed as an observed capability difference. The final paired probes ran with the pinned build. An independent reader confirmed the reentrant feed trace, the unchanged Document sibling notification and the mixed map-wide operation list. A separate private control released the binding when its parent emptied. The receiving comparison exercises watch and feed surfaces. Source inspection suggests the same binding admission issue on receiving facades.

Tests and source links for the observations include the [current-value and feed guide](../../docs/livemap/handle-proxy.md#watching-current-values), [binding guide](../../docs/livetree/api-livetree.md#livemap-binding), [aggregate notification implementation](../../src/api/livemap/livemap.core.ts:2219), [selected Library wrappers](../../src/api/livemap/livemap.libraries.ts:1583), [binding implementation](../../src/api/livetree/methods/livetree.bind.ts:117) and [ownership registry](../../src/api/livetree/managers/lifecycle-registry.ts:186).
