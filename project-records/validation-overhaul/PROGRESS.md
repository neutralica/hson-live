# Validation overhaul progress

## Current checkpoint

Hop 3 is complete at checkpoint `3cd69fd37b47820bbfdfe78b984166fc09d95c10`. The unstaged Hop 4 candidate has positive focused evidence for both remaining required routes on the installed Chrome and VS Code. Independent focused review approved the candidate and both remaining required routes. The ordinary local Hop 4 checkpoint records these results. The 74-product-path candidate and empty index were verified.

| Identity | Value |
| --- | --- |
| Owner checkout | `/Users/philliphanson/Documents/Design/web/hson/hson-live` |
| Owner branch | `main` |
| Starting commit | `2f53ef14faa91be2ac092b1f58739aacd653f13d` |
| Starting tree | `2cac045ca145ea70fb2fe7a6a3fa8de2bb688809` |
| Project branch | `codex/validation-overhaul` |
| Project worktree | `/Users/philliphanson/.codex/worktrees/hson-validation-overhaul/hson-live` |
| Pinned desktop chat | **Bootstrap HSON agent workflow**, `01a22a20-c261-7f41-b823-c1c202624460` |
| Historical audit reference | `0814bc7e82793b19ad792e63e677b3665a74b976` |

The project worktree is attached to the pinned desktop chat. That chat still reported the projectless scratch directory during bootstrap. Use explicit worktree paths, including each subagent's shell working directory. Before edits or Git mutations, verify the canonical top-level, symbolic branch and expected HEAD. Read the audit in the owner checkout. Keep the chat pinned and unarchived until the project retention decision.

Bootstrap completed repository and audit reconciliation, managed worktree creation and attachment, branch verification, local role setup, a sequential read-only delegation experiment and permission probes. Bootstrap left the product tree at the starting commit. The earlier base `210fff1b` was used only for the first two read-only probes, before the owner's new commit was available.

## Current work and next boundary

Hop 4 has focused positive results for its non-graphical, real Chrome and real VS Code requirements. Earlier passes are retained. The final full editor route passed Trusted and Restricted modes with exact Schema definition and reference witnesses and native typing and Enter. The exact Hosted Continuation route passed the complete recovery matrix. The earlier retry exception did not recur in two diagnostic runs and its underlying error is still unknown. The test carries the active mode and error chain on any future retry failure. Retained evidence is under tmp/validation-timing/2026-11-30-hop4-recovery. Find this ordinary Hop 4 checkpoint in Git history. Hop 5 cutover and the single full certification follow this checkpoint.

One full certification remains authorized for the independently reviewed Hop 5 commit.

## Resume after interruption

1. Reopen the same pinned desktop chat and inspect its Goal progress row. In the CLI, use `codex resume -C '<absolute project worktree>' <pilot-session-id>` to return to the exact CLI session. Keep the prior permission profile when available. Choose the saved worktree if prompted and inspect `/goal`.
2. Before substantive work, read these three records and inspect the worktree's branch, HEAD and `git --no-optional-locks status --porcelain=v2 --branch --untracked-files=all`. Compare the reviewed candidate, index and relevant evidence with the last checkpoint. Identify any surviving writer or owned process before replacement or cleanup. Treat partial evidence as incomplete.
3. If the existing Goal is paused, use the desktop resume control or `/goal resume` when supported. For fresh-session recovery, read the records and verify Git state first. The owner reactivates the same objective only after the earlier session is stopped and the current state is understood. Carry forward the repair count and current reviewer verdict. Avoid duplicate commit, certification and staging operations.
4. Resume the first unfinished step only when the recorded candidate and actual state agree. Escalate on unexpected changes or unresolved process/approval state. Record the interruption, recovery, and resulting boundary in `EVIDENCE.md`.
