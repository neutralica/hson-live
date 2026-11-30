# Validation overhaul progress

## Current checkpoint

Hop 3 is independently approved after two bounded repair cycles. The normal checkpoint workflow verifies its staged inputs and checks the reviewed tree before committing. The ordinary local commit containing this progress update is the Hop 3 checkpoint when its staged hook passes. Its parent is the verified Hop 2 checkpoint `a0d79ad9c2c176f4ae1f7a3a06af677305b34194`.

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

Before assigning Hop 4, verify the actual Hop 3 checkpoint, ordinary hook report, clean branch and owner state, then reread the project records. Hop 4 owns real integration environments and diagnostic completeness. Resolve the Event diagnostic expectation discrepancy reproduced at exact Hop 2. The active corpus comparison passes. The separate historical manual ledger retains its pre-existing mapping discrepancy and human-authored inputs.

One full certification remains authorized for the independently reviewed Hop 5 commit.

## Resume after interruption

1. Reopen the same pinned desktop chat and inspect its Goal progress row. In the CLI, use `codex resume -C '<absolute project worktree>' <pilot-session-id>` to return to the exact CLI session. Keep the prior permission profile when available. Choose the saved worktree if prompted and inspect `/goal`.
2. Before substantive work, read these three records and inspect the worktree's branch, HEAD and `git --no-optional-locks status --porcelain=v2 --branch --untracked-files=all`. Compare the reviewed candidate, index and relevant evidence with the last checkpoint. Identify any surviving writer or owned process before replacement or cleanup. Treat partial evidence as incomplete.
3. If the existing Goal is paused, use the desktop resume control or `/goal resume` when supported. For fresh-session recovery, read the records and verify Git state first. The owner reactivates the same objective only after the earlier session is stopped and the current state is understood. Carry forward the repair count and current reviewer verdict. Avoid duplicate commit, certification and staging operations.
4. Resume the first unfinished step only when the recorded candidate and actual state agree. Escalate on unexpected changes or unresolved process/approval state. Record the interruption, recovery, and resulting boundary in `EVIDENCE.md`.
