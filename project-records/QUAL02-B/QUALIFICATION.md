# QUAL02-B qualification

Production and test candidate `63ba0baaa98997273933e8759662701d22a712f7`, tree `46045fe3f855d69f3c15e0a773ca75a255f4e737`.

## Original witnesses

| Witness | Exact integrated main | Candidate expectation exercised |
| --- | --- | --- |
| `tests/livemap-maintained-deck.test.mts:798` | Wrong first adjacent row lifetime after the compound transaction | Left and right outer moves, nested move, interior writes, equal replacement and optional disappearance/recovery |
| `tests/livemap-complete-iterator.test.mts:774` | Empty Document operation list | One `move-content`; parent and child lifetimes and Event IDs move together; moving the scalar items themselves retires only those child ordinals |
| `tests/browser/livemap-occurrence-data.entry.mjs:153` | `display continuity iterated` on headless Chrome 159.0.8154.113 | 25 Event revisions retain output and text peers; the fault, recovery, unrelated drift and multiple-owner replacement arms also run |

The original assertions are unchanged. The pre-LANG05 failure comparison comes from [LANG-F qualification](../LANG-F/QUALIFICATION.md#maintained-occurrence-continuity-on-supported-paths).

## Added neighboring regressions

- Projected Data through a maintained local emits a move for equal rows while updating a forwarded scalar attribute and text. Event IDs move with the rows. An equal explicit replacement retires just the displaced occurrence and registration.
- A maintained choice with a present primary arm moves both authored sites on a primary move. Moving the inactive alternative emits no Document operations and preserves all lifetimes.
- A moved row whose nested Part executes against a lexical captured argument preserves its execution owners and captured input evidence across the movement.
- Native equal collection replacement retires the former iterated branch and preserves its output owner, unrelated paragraph peer and focused draft. The next Event updates the replacement's existing text peer.

## Exact candidate verification

- `npm run check` exited 0 after completing the ordinary public, state, web and editor groups. An earlier ordinary attempt on the first candidate was stopped by the editor build's changed-source guard while review remediation was underway. Only the stable successor run qualifies here.
- Terra independently ran the complete native occurrence runner on Chrome 159.0.8154.113. It reached the positive terminal with zero page requests, including display drift/reentry/disposal, complete-iterator native compensation, focus, selection, animation, scroll, consumed once registrations, deferred Event work and executable Query text.
- The hosted continuation Chrome run passed scoped and flat effects, replacement and movement, correspondence rejection, projection reduction and revocation.
- The production dependency graph, both delivery budgets and both SSR memory suites passed. See [measurements](MEASUREMENTS.md).
- The full source Deck and complete-iterator files passed all 58 cases, 18 Deck and 40 complete-iterator. The paired baseline passed 17/18 and 36/37 respectively.
- Reused source controls passed 12 selective-composition, 58 scoped-effect, seven recovery-fencing, 38 Echo scoped-replay, and two ARCH02 cut-6e cases. H3B agreement passed 30 Node cases and 30 actual Worker cases. The exact committed cut-6e test covers both continuous and interrupted lifetimes. Its historical different-cut failure remains distinct.
- Native RC02 associations passed 2/2 and BL07 maintained execution passed 1/1. These cover continuing and replaced associations, accepted visitor-local information, pending work and stale-result fencing in the exercised paths.

## Qualification limits

The unchanged maintained-graphics distribution suite passed 2/10 on both cuts. Its other eight cases stop in provisioning before their browser assertions with `Hosted Query inputs exceed the Data disclosure budget`. The common app registers a 540,000-character fallback input against a 65,536-character per-input limit. A paired diagnostic run temporarily omitted only that route from the disposable test app. Four unchanged native assertions then passed on both cuts, covering the unsigned Query, ordinary SVG/HTML updates, unchanged attributes and once state, and text-only updates preserving pending work. The unmodified suite still has eight nonpassing terminals. The scalar-budget fallback case remains blocked. No fixture modification was retained.

Native qualification here covers the committed headless Chrome paths. Exact cumulative certification, guarded integration, and broader periodic platform and release qualification remain separate.
