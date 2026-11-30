# Validation overhaul progress

## Current checkpoint

The approved Hop 1 checkpoint was `107496e51ce06f61784805fb50b57dcc06aa6ef0`. Independent review accepted Hop 2 after one dependency repair cycle. Focused verification passed. The commit containing this record is the Hop 2 development checkpoint when its normal staged hook and final Git verification pass.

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

Hop 2 separated root and editor producers from their consumers, replaced root build-reuse machinery, and isolated mutable fixtures. Focused external npm, native VS Code, installed VSIX, stock tsserver, compiler fixture and artifact checks passed. The failed-build controls showed the correct dependent and independent paths, including extended validation.

After the ordinary local checkpoint passes, verify its tree against the matching staged-hook report. Reread these records and current Git state before assigning Hop 3. Hop 3 adopts native discovery and positive completion while preserving the behavioral corpus and execution contexts. One full certification remains authorized for the independently reviewed Hop 5 commit.

## Resume after interruption

1. Reopen the same pinned desktop chat and inspect its Goal progress row. In the CLI, use `codex resume -C '<absolute project worktree>' <pilot-session-id>` to return to the exact CLI session. Keep the prior permission profile when available. Choose the saved worktree if prompted and inspect `/goal`.
2. Before substantive work, read these three records and inspect the worktree's branch, HEAD and `git --no-optional-locks status --porcelain=v2 --branch --untracked-files=all`. Compare the reviewed candidate, index and relevant evidence with the last checkpoint. Identify any surviving writer or owned process before replacement or cleanup. Treat partial evidence as incomplete.
3. If the existing Goal is paused, use the desktop resume control or `/goal resume` when supported. For fresh-session recovery, read the records and verify Git state first. The owner reactivates the same objective only after the earlier session is stopped and the current state is understood. Carry forward the repair count and current reviewer verdict. Avoid duplicate commit, certification and staging operations.
4. Resume the first unfinished step only when the recorded candidate and actual state agree. Escalate on unexpected changes or unresolved process/approval state. Record the interruption, recovery, and resulting boundary in `EVIDENCE.md`.
