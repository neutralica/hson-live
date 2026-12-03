# HSON R01 repair plan

1. Verify the expected main commit and tree, the retained P08/P09 certificate, and the R01 evidence. Isolate the repair on `codex/r01-repair`.
2. Account for exact terminal Action receipt data with deterministic UTF-8 framing. Enforce the completion-based deadline and preserve other terminal receipts when an individual receipt cannot fit. Keep the existing numeric defaults.
3. Require internally generated authority incarnations backed by Web Crypto, including on selected-cut restoration. Remove the public incarnation override, the inert state Schema option and the receipt namespace. Correct the Echo Action Schema guide.
4. Verify consumers and remove only the approved internal machinery. Preserve active initialization, client receiving and transition publication guarantees.
5. Exercise authority receipt settlement, both Scout failure paths and late scoped Document restore rejection. Run focused checks, create a clean checkpoint, commission independent review and resolve demonstrated defects. Certify the reviewed exact commit and verify promotion eligibility. Keep main and the remote at their existing positions.

## P10 and LiveHost 1.0

Reduce LiveMap to its minimum coherent graph responsibilities and Locus to its minimum coherent authority responsibilities. Reconsider application runtime, hosting and delivery in light of LiveHost 1.0. P10 must examine these boundaries before reorganizing the graph engine. Manage infrastructure privately by default and require a demonstrated application or operational purpose for public exposure.

Carry forward the independently installed authenticated LiveHost journey as a LiveHost 1.0 acceptance requirement. The other exclusions in the assignment remain deferred, including exact hosted capture and replay, proof serialization, projection adapter migrations, identifier consolidation, receipt API redesign, Scout and Echo internalization, LiveTree and Mirror restructuring, Schema decomposition, portable delivery and protocol changes, uncertain outcome recovery, and deployment and build-system design.
