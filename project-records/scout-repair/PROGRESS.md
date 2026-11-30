# Scout repair progress

## Scope and boundaries

The November 29 handoff governs Stages 0–5. Advance after the stated stage exit and independent review. A stage permits at most two repair and re-review cycles. Stop for a consequential owner decision, unresolved blocking defects, required validation infrastructure redesign, or missing permissions. Stop after the final local checkpoint. Main integration, remote push and project worktree removal require separate authorization.

## Repository and orchestration

- Source repository: `/Users/philliphanson/Documents/Design/web/hson/hson-live`. Main and origin/main were at `2f53ef14faa91be2ac092b1f58739aacd653f13d`. Main's unstaged, staged and ordinary untracked sets were empty. The earlier reported owner edits are represented in the newer main commit.
- Managed Scout checkout: `/Users/philliphanson/.codex/worktrees/hson-scout-repair/hson-live`, clean at the same baseline when created. Branch `codex/scout-repair`.
- Validation: `/Users/philliphanson/.codex/worktrees/hson-validation-overhaul/hson-live`, `codex/validation-overhaul`, at `3cd69fd37b47820bbfdfe78b984166fc09d95c10` with active edits. Its merge base was the Scout baseline. Its three commits change exact-commit certification, package/build ownership and native Node discovery. Working changes include the Scout/hosted browser runners, package scripts and validation inventory/configuration. Committed fixture overlaps include Scout entrypoint, hosted continuation, Locus Action and SSR test renames. Scout owns production changes and behavioral fixtures. The existing Scout browser registration will receive only a minimal fixture integration and any source pin required by the current gate. No package, build, generated asset or certification script design changes are needed.
- Deck source: `/Users/philliphanson/Documents/Design/web/hson/hson-deck`, `d933339c3294090b695becb8cf74688385dbfceb` with owner edits and untracked form authoring. Read-only source for an isolated run. Its existing local package link targets main and must be left alone.
- Native Codex created and attached the managed worktree. Git branch creation required a narrowly scoped sandbox escalation for the shared ref. Writes and browser runs outside the default sandbox roots use isolated, scoped shell operations. Independent review uses native subagents assigned this exact worktree and candidate. Native Goal status was queried and had no active goal. Stage gates and this record drive project progress.
- Worktree-local npm installation, build and browser assets. Browser runners use ephemeral loopback listeners and disposable profiles. No global linking or shared hook/config changes. Git's normal checked-in pre-commit gate applies. The package build generates the two Scout assets from source.

## Stage ledger

| Stage | State | Evidence |
| --- | --- | --- |
| 0 Preparation | Passed | Independent source and projection review. Baseline Chrome explicit continuation passed, automatic control failed with zero requests and executions. |
| 1 Activation | Passed | Automatic provisioning enables the existing listener controller. Independent source review and independent Chrome run passed. |
| 2 Internal bootstrap | Passed | Independent SSR, Worker type and lease checks. Deck snapshot with no Scout Part dispatched its existing FORM_INPUT through the packed Stage 2 assets. |
| 3 Diagnostics | Passed | All eight Chrome stages verified. Independent source review and remote response, status, retry, local-message and Action/continuation regression probes passed. |
| 4 Browser and Deck | Passed | Independent package and harness review. Full Scout browser suite, exact packaged assets, authoritative Deck result, reconnect and disposal passed. See DECK.md. |
| 5 Final checkpoint | Reviewed | Independent cumulative review passed with no repairs. Full inventory preflight passed (478 suites, 307 full commands, nine staged commands). The normal hook verifies the staged tree and full certification verifies the committed tree. |

## Current investigation

`provision_automatic_scout` forwards ignition state, root and transport. Hosted continuation calls the existing activation controller only when `options.interactions` is defined. Deck currently grants requested `interactions` for its authorized libraries and allows the Action name `FORM_INPUT`. Its handler increments pulse diagnostics without a governed mutation. Baseline Chrome 158.0.8127.38 served fresh hson-live 3.5.0 assets built from the clean source. Explicit continuation published the same authored Event's extracted value through Locus. Automatic continuation removed the bootstrap, adopted the page and applied a subsequent authority mutation. Native trusted input then timed out with zero Action requests and zero handler executions. Both sessions had an authorized projected descriptor, and the Action was independently authorized. Independent reviewer confirmed the causal path, empty receiver descriptor state for no grant, and server-side authorization fences.

Baseline asset hashes and byte counts: scout-auto.js `81ed74c0a3e5783db1936d35fbdf3e77109bd2d9167031f3bcb527d5b8392170` (4,414 bytes), scout-hosted.js `842fab319c754060b14eaf00ff8c410cec0bc3c725e9edfc43a0cc45a5aea246` (1,492,256 bytes).

The historical browser atlas is absent from the committed baseline. It was available in the main checkout and inspected read-only after the current behavior had been reproduced. Findings are based on current source and published-asset tests.


Deck browser controls used the actual copied application source and LiveHost, with package installation from `npm pack` in a disposable downstream directory. The original form attached and trusted text input sent zero Actions. After removing the Scout Part and both delivery arguments, the packed Stage 2 package attached and the original handler returned an executed FORM_INPUT acknowledgment. Its handler still did not stage a mutation at this checkpoint.

Stage 3 review was against production diagnostic diff SHA-256 `c5cd2165a7be4cbdab5cd53f84f5992671411c35c89398c181565bc285f6fcd2` (excludes the earlier activation change in the Scout hosted module). The Chrome regression verified one sanitized warning per representative failure, no unhandled rejection, quiet success and denied projection, and publication when the acknowledgment was deliberately replaced with HTTP 503.


## Final verification evidence

The Stage 5 reviewer traced descriptor admission and the unchanged Locus authorization and settlement path, checked the standard delivery envelope and the existing governed Part and lease rules, and reviewed diagnostic redaction before request outcome storage. The reviewer independently ran the interaction ownership suite, including grant withdrawal/regrant, order, once state, and local/remote Action separation. The production diff SHA-256 reviewed was `316d9d6eedb10029ec95992230ecfa815a24d61b6467b4b4cdd86255f5a7fdf4`. No blocking findings or repair-and-re-review cycles were needed.

Identify the checkpoint with `git log -1 --format="%H %T" -- project-records/scout-repair/REPORT.md`. The authoritative gate reports record the staged tree or committed SHA and tree under the Git common directory’s `validation-reports` directory. This keeps the evidence bound to the exact commit without editing it after certification.
