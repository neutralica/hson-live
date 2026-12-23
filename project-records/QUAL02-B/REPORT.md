# QUAL02-B maintained-occurrence correctness

## Identity and scope

| Cut | Commit | Tree |
| --- | --- | --- |
| Verified integrated main | `963edef0a6ed0a5c7bff793a6cbd630b63feb314` | `1e655d82bb08450bf1cad6d556b1b6df405fbb3c` |
| Verified pre-LANG05 comparison identity | `76193385a295acb4e069d06ef1f2ce21810ad065` | `6f28e0ea72fa711cc80e894645d995ef7cb7fc7f` |
| Production and test candidate | `63ba0baaa98997273933e8759662701d22a712f7` | `46045fe3f855d69f3c15e0a773ca75a255f4e737` |

The candidate was built in an isolated local clone after the sandbox denied creation of a linked worktree in the owner repository. The clone used independent copies of the root and editor dependencies. The foreground initially had a clean tracked and untracked inventory on `owner/foreground-checkpoint-2026-12-22` at `6826409d63378f19f94140dfb94a8927da34f86a`. The comparison results from the pre-LANG05 cut are retained in [LANG-F qualification](../LANG-F/QUALIFICATION.md#maintained-occurrence-continuity-on-supported-paths). QUAL02-B reproduced all three failures on exact integrated main.

## Causal findings

The three witnesses reach the existing maintained-region planner with a qualified predecessor. The composer drops the direct-read shortcut when it admits an optional maintained Data value. The binding still holds its bound operand tree and the value is present. The previous occurrence lookup read only an iterator-local origin or that direct shortcut, so it lost the source path needed to reconcile the admitted layouts. The same lookup and qualifier behavior are present at the pre-LANG05 comparison.

- **Compound Deck turn.** The adjacent iterator lists arrive through transparent Queries and a nested Part connector. The predecessor and successor expose structured inputs at that connector. In the baseline trace, their source paths were unavailable, so the planner could qualify them only through graph equality. The text and optional-presence writes broke that comparison and the planner removed and reinserted the nested rows Part. The left move therefore lost a continuing lifetime. Recovered routes let the existing path transport follow both outer and inner moves and reject the explicitly replaced right row.
- **Equal-valued nested iteration.** Baseline observations carried ordinals with no source path. Equal row graphs matched the old ordinals and produced an empty Document plan, although the Data move had occurred. When item source paths reach reconciliation, the planner emits the existing `move-content` operation. Nested scalar ordinals follow their continuing parent. The existing scalar-ordinal rule still retires the two children on their own in-collection move.
- **Native occurrence display.** The Event turn updates two existing scalar members. The narrow fixed-text proof intentionally skips iterated leaves. The qualified predecessor reaches the same region planner, where the missing path causes a changed span to fail the ordinal graph-equality check and be replaced. The browser reproduces the failure after accepted publication. Restoring source evidence changes the authority plan to a text-carrier update, so the established realization path can keep both native peers. Native mutation, correspondence and rollback logic required no changes.

The observed failures arise before operation application or native realization. Both incorrect source operation plans and the browser replacement trace were collected with diagnostic probes in the disposable baseline. The probes were removed.

## Implementation

The existing operand tree can prove the source of a present value through qualifiers and lexical projections to a single maintained reference. The lookup rejects new evidence from alternatives, occurrence-local Event sources, constructed values and executable results. It preserves pre-existing direct-reference evidence, including a present primary arm of a maintained choice. Qualified Query resolution, source-path transport, retirement decisions, Event reconciliation and operation production use their existing paths.

Newly recovered routes are marked for occurrence matching. The marker survives lexical projection and the forwarding needed by nested iterators. Executable input lowering and hosted text route qualification continue to consume their previous evidence. The shared lookup lives with the Part operand representation and introduces no runtime import from region planning into the authoring composer.

This repair uses the existing authority and realization boundaries. It introduces no dependency on Echo’s independent ownership or public architecture. QUAL02-X remains a separate investigation. The four records are retained in a records-only commit after the candidate so that later certification can address the candidate SHA. No integration or release step accompanies this handoff.

[Qualification results](QUALIFICATION.md) · [Independent review](REVIEW.md) · [Measurements](MEASUREMENTS.md)
