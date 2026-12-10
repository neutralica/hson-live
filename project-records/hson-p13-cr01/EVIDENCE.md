# P13-CR01 Implementation and evidence

The repair is based on local `main` at commit `91d7b62befdbcb7255e1fba1c7cdf65ee1d8af51` and tree `4e8edca7d2ad568bf74512d11c41f4e892d1f0fb`. The paired reproduction is recorded in the retained P13-B and P13-C reports, P13-E's `checkStagedCapture` witness and observations, and the P13-F decision record.

In the staged writer, a Document refinement appends an ordered shape assertion represented internally as a graph write. Automatic Locus preparation saw the assertion's scoped Library and enabled scoped mode. LiveMap then checked the shape through `candidate_for`, which registered a Document candidate. The assertion emitted no operation, so the candidate had no scoped preparation. Final capture treated the registered candidate as a flat capture target and hit the scoped capture guard before acceptance.

Locus now excludes Document shape assertions from automatic scoped effect selection. LiveMap checks each assertion against the existing candidate root when an earlier command produced one, or the installed root otherwise. Shape failures still reject in callback command order. The production footprint is the Locus selection condition and the LiveMap shape assertion branch. The staged writer, capture guard, mutation authority and wire codecs retain their existing contracts.

## Retained witnesses

- The Deck run compares no Document access, path selection, the original unused element refinement, and other read-only access. Each case has one authoritative commit for `privateNote` at revision 1 with memo `new`. The selected Echo applies exactly one 0-to-1 progress frame without private names or values and without a Document change.
- A direct governed scoped edit reaches the replica. One mixed transaction updates private Data, inserts a Document element, refines the newly present candidate position, edits it, and updates the maintained slide. Its three scoped effects have consecutive ordinals and matching fingerprints. Ordinary portable replay rejects that scoped operation shape.
- A valid standalone refinement is silent. An invalid root refinement, an expired writer location, a missing element after staged Data and Document edits, and an inadmissible attribute each reject. The Deck test checks authority state, replica state and wire delivery after rejection. Ordinary flat capture and direct managed-map mutation continue to reject.
- A flat root replacement follows the same ordinary rejection path with or without the unused scoped refinement. This distinguishes the two production changes. Avoiding the Document candidate alone would still let the assertion change the flat operation's preparation mode.

Before repair, the original pair produced revision 0 with memo `initial` when refined and revision 1 with memo `new` without the refinement. The text refinement independently produced the same failure. Document path selection, valid Data refinements and named Part selection each permitted the private write on the baseline. A separate terminal CSS case is recorded in [Decisions](DECISIONS.md).

All four groups of the ordinary working-tree gate passed, including native Chrome, Window and Worker trust ingress, stock tsserver and the Restricted Mode adapter. Twelve focused test files passed across the Deck, scope preparation and receiving, ownership, capture and replay, restoration, and the generated Document and Data capability fixtures. The scoped preparation, hosted, and Echo replay suites reported 50, 24, and 35 groups each in both Node and Worker.

The ordinary gate and exact-tree receipt use the current [validation policy](../../docs/tooling-validation.txt). The receipt is stored by commit and attempt under the shared Git directory's `integration-reports`.
