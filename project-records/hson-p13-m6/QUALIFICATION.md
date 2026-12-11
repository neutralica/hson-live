# P13-M6 dynamic ordinary authority and finite residency

The candidate starts from integrated local `main` at `e7560b97b06487ba38b24b80b9a1121b3e0540e0`, tree `7ab9248e63da7ab2bba4774abc6e0386375355ef`. It is developed in the dedicated managed worktree on `codex/hson-p13-m6`. P13-E's counter and registry probes and P13-F's approved M6 design supply the product boundary. M5-A supplies the route access and disclosure policy, M5-B supplies trusted participation and Action custody, and the third-wave baseline supplies the ordinary M3 receiver. [M5-A](../hson-p13-m5a/QUALIFICATION.md) · [M5-B](../hson-p13-m5b/QUALIFICATION.md) · [Third-wave qualification](../hson-p13-wave3-combined/QUALIFICATION.md)

## Issuance and routing

- The Node host runs existing request admission before invoking an internal Application selector. The selector supplies a server-side registry key and chooses an original governed Document from the acquired Locus. The finite registry takes exclusive Application ownership of an unbound Locus before publishing it. A repeated, already-owned, or directly mounted Locus cannot transfer ownership through a factory result. LiveHost verifies the selected Document belongs to the exact acquired entry, and Locus verifies its binding before and after awaited establishment policy.
- The direct Document route uses its existing fixed issuer. Both routes share first delivery, the selected-Library authorization ceiling, the same Session implementation, and finite and streamed HTTP handling. The dynamic mount uses the HTTP binder's exact decoded attach request to resolve the issued credential. The attachment token then addresses the established semantic attachment for recovery, synchronization, Actions and status. The mount rechecks original route, origin and principal, current registry entry and incarnation, and the Session's original trusted Document relationship at the relevant boundaries. A browser Library name, registry key, cursor or operand supplies no authority to select a mutation target.
- A dynamic mount issues serial, scoped MAC credentials using the same mechanism as default Locus credentials. A mount indexes only retained Sessions. Termination removes the index, and the mount can recognize exact old credentials as gone using a fixed-size secret and counter. It retains no per-visit tombstone or reference to a retired issuer. A new Locus under the same key cannot acquire an old credential, attachment or receipt. The fixed issuer keeps its existing Session credential handling, including configured generators. Dynamic ordinary Sessions use the mount issuer across all its Loci, including when a Locus configures a generator for other Sessions.
- The host uses its existing HTTP size ceiling before a dynamic issuer is known, then enforces the issuer's own wire limits. It retains one binder per mounted route with established delivery. Binder entries close on fencing or terminal Session operations. An HTTP cancellation may release the reply waiter while admitted authority work or terminal attachment cleanup continues.

## Custody and work

Concurrent eligible acquisitions of one key join one loading entry. Each request has its own cancellable claim. A canceled requester is removed from the shared loading waiters, and the registry does not begin delayed admission for an already canceled request. A running factory still owns its load until it returns. New unrelated visits can establish independently within the registry capacity.

The acquisition holds the exact registry entry through establishment and first response preparation. Locus Session activity begins before the request releases the acquisition. Until egress transfers responsibility, request abort or response failure abandons an unclaimed initial Session. A successfully sent response the browser never claims uses the existing first-attachment lease. Independent recipients each supply one retained Session claim. A detached retained Session holds the issuer through existing grace. Reattachment requalifies current policy, preserves the Session, advances the epoch and invalidates that attachment's old expiry callback. A processed terminal expiry releases the claim.

The registry considers whole-Locus retirement after the last acquisition, Session, connection, recovery, mutation and Action blocker is gone. It uses the exact entry and captured generation, checks blockers again at the disposal boundary, and rereads activity after reentrant notifications. The internal finite registry uses no independent idle window. The Application owns the pinned Deck through its direct binding and its own resource lifetime.

For M7-B, a terminal relationship fences new admission and obsolete queued turns. A turn that has entered its authorized handler may finish governed staging and installation. The authority hold continues through terminal receipt recording, even when the initiating HTTP reply is canceled or its attachment is fenced. Delivery and historical status remain independently qualified. A FIFO becoming empty cannot by itself prove terminal receipt recording finished. If M7-B needs co-resident removal, it must apply that boundary to the exact targeted binding and its dependencies while preserving eligibility for unaffected scopes. Reconcile shared authority edits against the exact merged tree, especially selected binding requalification, withdrawal and receipt custody. M6 uses whole-Locus activity and makes no topology change. M4 and M6 use the integrated M3 delivery contract, with no M6 receiving-graph edits.

## Counter authoring and the Deck control

The counter atomically admits one private numeric Data value initialized to zero, a private governed Part with an output and an operand-free click Event, and a shared maintained Document. It uses one Application `INCREMENT` declaration. The handler checks M5-B's selected Document and increments its private `state.value` with the existing governed writer. The same declaration works for all the independently created Loci. The fixture chooses a fresh server key on every eligible full counter visit and a fixed server key only for intentionally shared recipients. The writer can follow and increment. The observer can follow the shared counter and receives no increment capability.

The author supplies composition, initial Data, the Action, access decisions and the intended selection or sharing rule. Infrastructure can supply atomic admission orchestration, default fresh selection, exclusive issuer binding, the selected projection, credential routing, transfer to the retained Session, grace and terminal eviction. The witness uses the Application disposal callback for registry shutdown. The Deck is an existing direct Document with its own retained private Data and Query. The presenter discloses and executes `NEXT_SLIDE` and the audience follows the maintained Document. It advances while there are zero Sessions.

Public View syntax, instance handles, registry vocabulary and further lifetime policy names remain owner decisions for M8 or separate approval. The example exercises private setup and the existing public Document, Part, Data and Action surfaces. [Counter and Deck Application](../../tests/fixtures/livehost-ordinary-dynamic.mjs)

## Qualification and reproduction

The decoded ordinary wire witness checks coalescing, parallel independent establishment, capacity, exact issuance, access denial and disclosure, refused foreign routing, both grace race orders, final expiry, canceled acquisition and establishment, failed atomic establishment and first delivery, abandoned initial egress, Action draining and receipt isolation after key reuse. Its two transport modes exercise real HTTP/1 and TLS HTTP/2 Session attachment, recovery, cancellation and terminal cleanup. A controlled clock invokes stale expiry callbacks without a wall-time delay. [Authority witnesses](../../tests/livehost-ordinary-dynamic.dist.test.mjs)

The Chrome witness uses two actual ordinary visits in separate profiles with the same principal. It dispatches trusted native clicks, observes each visit's own authoritative and rendered counts, cancels the left HTTP synchronization request and injects persisted lifecycle events to suspend and resume the same retained Session. Terminal revocation releases that authority while its peer continues. A new full GET starts at zero. The Deck advances before either browser visits it, then both presenter and audience follow the next slide through the ordinary receiver. [Chrome witnesses](../../tests/browser/livehost-ordinary-access.mjs)

Use Node 22 and both lockfiles. Run the ordinary gate, extended gate, exact ordinary certification and read-only promotion verifier separately.

```sh
npm run build
node --import=tsx --test tests/livehost-ordinary-dynamic.dist.test.mjs \
  tests/livehost-ordinary-access.dist.test.mjs tests/livehost-ordinary-participation.dist.test.mjs \
  tests/echo-http-binder-lifecycle.test.mts tests/locus-hosted-multi-library-session-activity.full.test.mts \
  tests/locus-hosted-multi-library-h5.test.mts
node --import=tsx --test tests/browser/livehost-ordinary-access.mjs
npm run check
npm run check:extended
npm run check:certify -- <candidate> --offline-cache <npm-cache>
npm run check:certify -- --verify-promotion refs/heads/codex/hson-p13-m6 <candidate>
```

Independent source review reproduced foreign-owner disposal, stale reentrant activity notifications, lingering canceled loading waiters and canceled terminal attachment cleanup in intermediate versions. It also checked that stale direct bindings cannot block unrelated registry creation, finite disposal still occurs after a failing observer, a closed host clears its binders, and the public generic registry's runtime surface stays compatible. The reviewer reran seven deterministic source and HTTP-binder probes on the repaired implementation and accepted it. The standalone Session activity suite exercises the retained generic registry error codes and initialization cleanup.
