# P13-M5-A ordinary Application access

The assignment starts at integrated local main `42cf8475c3c2c7aed6e2623f7188613a60a8f4da`, tree `bf40f2a5ab871cdbfe7603dbd91654625e8d2f6d`. The candidate is developed in the dedicated managed worktree on `codex/hson-p13-m5a`.

P13-E §6 records both supplied practical-authoring findings. P12-F02 showed that a shared Document could return HTTP 403. P12-F03 showed that a live recipient could follow changes while its button silently had no browser listener. P13-F's M5 design and bounded publication decisions govern this change. The standalone P12 report was unavailable in the project records reviewed for this assignment.

## Authoring comparison

Both applications keep the existing direct route and resident authority.

```js
app.bind(locus);
app.GET("/counter", locus.doc.must("counter"));
app.GET("/deck", locus.doc.must("page"));
```

Before this change, an ordinary author had to repeat each selected Library in a Locus projection authorization callback, explicitly return the interactions feature for interactive roles, and authorize remote execution on the Action declaration. Selecting a shared Document in a route did not itself authorize the recipient.

The provisional contract is one policy for the selected route and recipient, with a declaration of which host-directed Events are eligible. The names below denote roles and existing Actions. This table supplies the concrete authoring decisions without fixing public syntax.

| Selected Document | Shareable material | Recipient | Read and follow | Disclose eligible Events | Execute |
| --- | --- | --- | --- | --- | --- |
| Resident counter | Maintained display with public previous and current count | Writer | Yes | Operand-free Events for `INCREMENT` | `INCREMENT` |
| Same counter | Same display | Observer | Yes | Explicitly withheld | None |
| Same counter | Same display | Unrecognized recipient | Withheld | Withheld | None |
| Shared Deck | Assembled slides and controls from the same maintained presentation | Presenter | Yes | Operand-free Events for `NEXT_SLIDE` | `NEXT_SLIDE` |
| Same Deck | Same assembled slides and controls | Audience | Yes | Explicitly withheld | None |

The sample policies leave the counter Data, authored Part, Deck Data, Query and unapproved descriptors at the authority. The Deck uses the existing no-operand Next control. The current slide index stays in server state for these fixtures. The audience follows the assembled slide, with visible inert controls. The counter mutates a fixed resident state slot through the existing Action handler context.

Owner approval is still needed for where the policy is authored, how recipients and disclosure are expressed, how authors request a live policy refresh, and whether one rule may supply disclosure and execution as authoring shorthand. The internal route-binding names and field layout are implementation details.

## Authority and publication

- LiveHost takes the route's admitted identity and selected original Document, then derives the selected request and the interaction feature candidate. The route binding is server-only and holds a fixed Event eligibility list for that mount. The existing Application, origin, principal and continuation credential fences remain in force.
- Locus verifies ownership and Document mode, resolves read/follow and disclosure independently, and intersects any configured explicit Locus authorizer. Managed ordinary Sessions receive only the selected Document and no browser Document writing grant. Explicit sessions and existing ordinary deployments that use an explicit projection policy still use their existing paths.
- The effective projection serves first capture, live successors and current recovery. The same eligibility filter runs on both sides of a descriptor effect. Events with operands are withheld even if the Action name is eligible. A bounded, route-scoped developer diagnostic identifies unexpected omission without reporting operand data, descriptor keys, identity or credentials. An explicit negative disclosure decision is quiet.
- The retained ordinary Session independently authorizes named Locus Actions at admission and at the authority queue head. An affirmative route decision and the selected Document grant are required. When configured, the explicit Locus policy must still allow the selected Document while its replacement graph grant is pending. A configured Action authorizer can further restrict execution. Event delivery conveys no permission to execute. A denied read also blocks Actions.
- Recovery recalculates the effective grant. Known contraction uses the existing sequence and withdrawal machinery, and the browser continues through the verified receiver. Qualification exercises changes at recovery and through the existing trusted Session update control. Changing external policy alone does not notify an already connected feed. The authoring surface for triggering a refresh remains open.
- A failed or unclaimed first response releases the ordinary Session; the resident authority stays available. Existing authority-wide preparation precedes installation. Recipient-specific failure can interrupt an already accepted successor, and a fresh recovery cut still has to fit the existing transfer bounds. The bounded replay policy permits the counter's old and new display values. This evidence establishes no general final-only guarantee.

## Reproduction

Build with the root lockfile, then run the decoded and real Chrome witnesses.

```sh
npm run build
node --import=tsx --test tests/livehost-ordinary-access.dist.test.mjs
node --import=tsx --test tests/browser/livehost-ordinary-access.mjs
```

The decoded witness checks SSR ignition, selected recovery roots, successor operations, descriptor replacement, progress and withdrawal. It uses `17321`, `17322` and `17323` as public counter numbers and separate private sentinels in the Data, hidden descriptor operands and progress write. The maintained Deck supplies distinct public slide text and private source and Query sentinels. The browser witness uses separate Chrome profiles for each pair, checks trusted clicks, verifies the presence or absence of native click listeners, and observes managed narrowing and withdrawal.
