# C03 decision on maintained resources

At the pinned build, one Part button has an authored green stylesheet and symbolic click Event. Only the structurally maintained variant reads a number for its Event operand. The static and text-only controls use a fixed Event. All three have an independent input outside the Part.

| Accepted edit | Static and text-only | Structurally maintained |
| --- | --- | --- |
| Clear managed CSS | Reopens with no CSS | Immediate save cannot reopen. Changing the input Data restores the authored green rule. |
| Take over the whole sheet with a blue rule | Reopens with the blue rule | Immediate save cannot reopen. Changing the input Data restores the green contribution alongside the blue rule. |
| Add a symbolic input Event on the Part button | Reopens and retains the added Event | Immediate save cannot reopen. Changing the input Data removes the added Event. |
| Add a symbolic input Event on the independent input | Reopens and retains the added Event | Reopens and retains the added Event, including after the number changes. |

The baseline accepted every edit. A Data change and successful reopen after recomposition cannot repair an accepted revision already captured as a save. The whole-sheet takeover guarantee is documented in the styled Parts contract. For a structurally maintained occurrence, persisting a takeover or extra Event as a change to its obligations would require a rule for later recomposition and evidence distinguishing an accepted edit from an altered save.

Recommended bounded disposition. Refuse clear or takeover only when it would discard an authored stylesheet contribution of a surviving structurally maintained occurrence. Refuse an additional symbolic Event on such a region unless its ownership and later recomposition have an approved contract. Keep the compatible cases in the table, including static and text-only takeovers and independent Events outside the maintained region. If takeover or supplemental Events must survive within the region, choose their specific behavior before implementing it.

[Executable comparison](maintained/resource-policy.mjs) · [Observed results](maintained/resource-policy.json)

From the baseline with the locked build, run `node --unhandled-rejections=strict project-records/hson-c02-c07/maintained/resource-policy.mjs .`. The trace contains local stylesheet subject names for inspection. Compare semantic outcomes on replay and disregard generated names.
