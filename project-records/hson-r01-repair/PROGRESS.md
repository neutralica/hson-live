# HSON R01 progress

- Baseline verified. Local `main` was clean at `57078d86a7dcd74f9892d007d9d9db82e8ff7877`, tree `414c54e5611091a3a35778616e2503cc44941530`. Its difference from the certified implementation is documentation and project records.
- Created and attached the managed repair worktree at `~/.codex/worktrees/hson-r01-repair/hson-live`. Attached the dedicated `codex/r01-repair` branch at the baseline.
- Implemented the bounded receipt, incarnation and Schema changes. Removed the approved internal wrappers and selector after checking consumers and updating the dependent test calls.
- Focused checks cover authority receipts, exact Action admission, semantic restore, and automatic Scout in Chrome. The browser gate observes an earlier real registration in both failure scenarios and exercises trusted native input, publication and disposal on that same node.
- Three independent reviewers examined checkpoint `7561d1db988c1bf5083271bb7c7525bdba7f0ecf`, tree `ba595e23eb355f7c28414f27ac77303e8ad334cd`. They reproduced two receipt defects and requested corrections to the Scout and restore witnesses and Echo guide. The revised candidate includes their bounded corrections.
- The exact-candidate review and certification results belong with the final receipt. See the evidence record for that location and the eligibility check.

[Plan](PLAN.md) · [Evidence](EVIDENCE.md)
