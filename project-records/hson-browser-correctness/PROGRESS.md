# HSON implementation progress

## Repository

| Purpose | Branch | Managed worktree |
| --- | --- | --- |
| Packaging | `codex/hson-browser-packaging` | `~/.codex/worktrees/hson-browser-packaging/hson-live` |
| Correctness | `codex/hson-correctness` | `~/.codex/worktrees/hson-correctness/hson-live` |
| Combined candidate | `codex/hson-browser-correctness-integration` | `~/.codex/worktrees/hson-browser-correctness-integration/hson-live` |

All three branches start at the verified `4961cabf9ab48467d440bacce381af9ceca19b28`. The owner checkout is clean at this pin, ten commits ahead of the local `origin/main` reference. Existing Scout and validation checkouts remain outside this assignment. The active Goal covers local implementation, review and qualification.

| Packet | Initial status |
| --- | --- |
| Baseline and P04 | Certified baseline and real installed/browser environments qualified. Revised paired CSS and hosted journey passed eight cold/gated controls and independent review, with unchanged direct-dependency JS. Repeat on the combined package. |
| P06-A | Blocked on affected ingress semantics. Published v11 trial drops the unwanted closure and changes actual installed HTML and XML ingress. Published 10.1.0 retains the serializer and both decoder tables. |
| P06-B and maintenance | Finite docs, direct dependency and dev stub reviewed and checkpointed at `03bcb9f7`, `45b516b6` and `6bbd4ed13c5db37406c965984de8b647e5209130`. Packaging branch clean. |
| J1 | Reviewed and checkpointed at `b7dc13476a71397f1c2955948b9c18d6b7fc6c22`, tree `2626bf3ea2b72cc648e0569e158c710cf186b965`. |
| TODO 60 and J3 | Both reviewed and checkpointed at `4f6999e6abc4467bc6e45558602a3828c1a36c08` and `66bbda50fd707c5c49331f5471083d320869381a`. |
| J7 and J2 | Reviewed and checkpointed at `115a3196270ed7f0034f767f70b0c70fe40d173d` and `018bbcb12552ec5c9f4ead17ab5b91797903aec8`. Correctness branch clean. |
| F2, F3 and F8 | Retained F2 authored/Part and F3 text/native probes pass. Integrated JSON ingress suite passes. Keep affected F8 editor checks for the combined candidate. |
| Combined candidate | Correctness tip `018bbcb12552ec5c9f4ead17ab5b91797903aec8` followed by the packaging tip `6bbd4ed13c5db37406c965984de8b647e5209130`. The commit containing this record identifies the candidate. Run focused combined validation, package comparison and the exact certification before presenting it for approval. |
