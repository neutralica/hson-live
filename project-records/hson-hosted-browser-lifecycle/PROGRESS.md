# Hosted browser lifecycle progress

- Started in the Codex-managed worktree on `codex/hson-hosted-browser-lifecycle` from commit `8bc29afb49b00c7650236b3019d5a1ff9269dad9`, tree `9ba2977393381f4d08244f6af509340022291ff4`. The supplied full baseline passed 72/72 phases.
- Used the owner’s completed Scout investigation and executable probes in `audit-reports/scout-bootstrap-lifecycle-2026-12-07` and the committed P11 evidence.
- Stage 1 applies the ordinary delivery eligibility policy at the existing single-use server Session claim and requalifies every subsequent grant before publication. Startup fences cover cancellation and connection loss before readiness.
- Stage 1 checkpoint `6834155b9c70492e0f3f61775a6aa27ccdb87c58` passed the focused continuation and delivery gates. Independent review reproduced an asynchronously authorized withdrawal dropped across the delivery claim, loss during deferred-manager scheduling, and an unbounded detach wait on rollback. The reviewer verified the grant-race repair at `00fb5560`. Stage 2 carries the remaining repairs and the deterministic scheduling regression.
- Stage 2 replaces both Scout assets with one matched external module and moves permanent disposal and page suspension to hosted continuation.
