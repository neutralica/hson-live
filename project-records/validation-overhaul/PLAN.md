# HSON validation overhaul

## Decision and authority

Adopt Option C from the 27 November validation audit. Develop in the project worktree, run targeted checks, review, create an ordinary local Git checkpoint, certify a reviewed commit in an owned clean checkout, then seek separate approval for promotion or release. Git supplies the source identity. Keep a routine working-tree command and a separate exact-commit certification command. A focused check or a green commit hook is development evidence. Only complete certification of the exact commit authorizes its use as certification evidence. When releasing artifacts, identify the tested bytes and promote those bytes.

Bootstrap authorizes setup only. The owner's explicit activation of the Hop 1 Goal authorizes the pilot and its ordinary local checkpoint commits. Stop when Hop 1 succeeds or when an escalation condition is reached. Further hops, a final full certification, promotion, integration, push and worktree removal require separate authorization. The owner checkout is read-only for this project. Apply the worktree's `agents.md`, including owner control of README files and the library's API and runtime identity constraints.

Prefer standard Git, npm, Node, TypeScript and existing host drivers. Give each output one writer. Install each required package from its lockfile once per certification invocation and build each intended output configuration once. Discover ordinary tests by file convention, preserve their meaningful behavioral witnesses, and continue independent work when another group fails. Adding an ordinary test should ideally require one file. Option B may serve as a temporary migration state. The audit measured approximately 5,372 central administrative lines and estimated 450–1,000 for Option C. Evaluate actual overhead across code, test adapters, configuration and relocated logic. The estimates guide review and carry no pass/fail threshold or wall-time target.

Retire manual overlays, candidate manifests, source hashing, per-file registration, pinned reachability, generic scheduling, custom build caching and elaborate preflight as their consumers migrate. Keep only custom work needed for required results, phase and commit verdicts, or owned host supervision. Avoid moving administration into tests, adapters or configuration. Preserve independent oracles and meaningful behavior. Only a demonstrated equivalent warrants removing an invocation or assertion within this migration.

## Hop 1 — Exact commit and preparation

Reuse the committed path in `scripts/validate-staged.mjs` and the existing gate entry in `scripts/run-current-acceptance.mjs`. The current `check:full` snapshots HEAD. Add a supported exact-commit entry that resolves an explicit commit once and materializes its entire Git tree in an owned, initially clean checkout. Preserve appropriate checkout isolation and neutralize inherited Git index/ref overrides, developer output paths and target filters. Record the tested SHA, tree, toolchain and platform. Verify tracked cleanliness and identity before publishing terminal success. Document the commit-before-certification workflow and retire the exceptional copied-file and deletion overlay procedure.

Run locked root and editor preparation independently, using invocation-local writable npm cache and log paths and the intended tools and host. Keep outcomes separate. Let ready work continue independently, block actual dependents with a reason, and classify host availability at the scope that needs it. Reuse the current selection and useful positive completion evidence during migration. Preserve the hook's meaningful `check:source` witness in the replacement path. The existing staged hook can remain for the later cutover. Commit with normal checks and inspect a failed hook before any justified retry.

Focused pilot acceptance uses disposable source fixtures or a separate owned checkout. Use a real representative committed-checkout path and scoped fault controls instead of repeatedly launching the historical full gate.

| Evidence | Passing condition |
| --- | --- |
| Dirty initiating checkout | A caller with an unrelated dirty tracked file still exercises the committed bytes. The dirty file is a disposable fixture. |
| Exact tested identity | A successful focused run identifies the full resolved commit SHA and its tree, regardless of subsequent ref changes. Focused evidence carries its actual scope. |
| Moved promotion target | Promotion eligibility rejects a result when the intended target moves to another commit. |
| Independent preparation | Observe root and editor outcomes separately. Exercise failed preparation and show that dependent groups are blocked and unrelated ready work still executes. |
| Required completion | Missing, incomplete, skipped or interrupted required work cannot produce a successful terminal certificate. Show an actual positive completion witness in the control run. |
| Owner preservation | Compare read-only owner Git state and pre-existing changes before and after. Account for any owner-initiated change independently. |
| Autonomous cycle | Native delegated implementation, independent inspection, proportionate repair and re-review if defects warrant it, focused checks, normal local Git checkpoint, verified commit and index/worktree state, updated records, and a stop before Hop 2. |

## Hop 2 — Build and artifact ownership

Build and pack each root and editor output once per intended configuration. Preserve separate configurations where they serve distinct consumers. Give ready consumers the prepared bytes. Move build-mutating, generation, watch and invalidation scenarios to privately owned fixture inputs and outputs. Remove hidden rebuilds, wrapper substitutions, artifact publication and build reuse as output ownership replaces them.

In a clean checkout exercise a real packed external consumer and an editor integration with the prepared outputs. Verify the root build failure blocks its dependent consumers while independent source work runs. Verify fixture writes cannot mutate shared root or editor artifacts. Preserve CLI behavior, actual resolution outside the source tree, public declarations and negative type controls, generated evidence and watch/invalidation evidence. Compare like-toolchain bytes or size where those are actual contracts.

## Hop 3 — Native discovery and reporting

Discover ordinary files with native conventions. Preserve observable case names, assertions and required completion. Migrate native, legacy terminal-bearing, and opaque command-backed cases using their actual completed outcomes. Allow a narrow temporary adapter for remaining legacy emitters. Remove aliases, metadata and execution pins when a migrated family has one executing owner.

Reconcile old and new executed files, execution contexts, extended/editor-only selections and flags such as SSR near-limit. Use the audit corpus index as a one-time worksheet. Verify a required empty selection, clean premature exit, missing child result, required skip and actual product failure are unsuccessful. Demonstrate that an independent file can pass after another file fails. Review intentional negative programs and test cases in the context of their parent assertions.

## Hop 4 — Integration environments and diagnostics

Carry forward real browser and network/HTTP/TLS, Worker and restart, packaged TypeScript, stock tsserver, real VS Code and installed extension evidence. Reuse existing host drivers and await the actual response and cleanup. Reconcile the audit's 35 extended-only suite paths, 27 editor-only suite paths and two manual corpus ledgers with current selections. Preserve restricted or untrusted editor modes, isolated host, old flag variants and installed VSIX where they provide distinct evidence. Resolve any certification scope change explicitly with the owner. Benchmark and manual maintenance commands remain separately identified.

Trace repository diagnostics from TypeScript, HSON and HSON Schema, tsserver and plugin, and extension manifest validation. Prove maintained sources have no unexplained diagnostics in their actual projects and hosts. Preserve individual diagnostic producer behavior tests as separate evidence. Keep exhaustive TypeScript project ownership and observability until source, tool, test and entrypoint projects, stock tsserver selection, unsaved diagnostics and deliberate negatives have replacement coverage.

The audit's two examples have source corrections at the pilot base. The VS Code manifest omits the redundant `onLanguage:hson` declaration and the public entrypoint negative Event fixture expects `HSON_TAGGED_TEMPLATE_REQUIRED` explicitly. Use disposable representative controls to demonstrate that reintroducing the redundant activation declaration or omitting a required diagnostic expectation is detectable by the relevant repository checks. Verify the clean base case as well.

## Hop 5 — Cutover and deletion

Reconcile actual executed outcomes with retained behavioral requirements and document coverage disposition. Delete superseded runner machinery, static inventory, pins, obsolete aliases and metadata, observers, sweeps, staged certification hooks and their infrastructure-only tests. Update maintained instructions while respecting repository ownership. Keep scoped failure controls for custom verdict logic. Count the resulting administration across all locations. Verify routine, targeted and certification workflows, clean worktree and correct terminal verdicts.

After bounded independent review and separate authorization, run one qualifying full certification against the final reviewed exact commit with required hosts available. Compare the executed results with retained baseline and migration evidence. Required unsuccessful, skipped, blocked, interrupted, unavailable or unknown work prevents qualification. Preserve the certificate and relevant failure or parity evidence. Integration into `main` is separate. Inspect intervening commits and conflicts, agree on a strategy and verify the integrated commit as its own identity before using certification for release. Preserve the project worktree through the integration and retention decision.

## Verdict and cleanup rules

Distinguish passed work, failed assertions, failed preparation, blocked dependents, unavailable required environments, missing results and interruption. Preserve the reason and dependency for each blocked result. Required families discover work and positively complete it. A result based only on process exit can miss empty selections, early clean exits or a silent host. Require actual host outcomes, collect independent failure results, supervise owned jobs with bounded cleanup and treat permission denial as unresolved cleanup. Publish terminal success only after verifying required execution, commit identity and cleanup. Use native results with a bounded compatibility bridge, with no hard-coded arbitrary test count.

At meaningful transitions update `PROGRESS.md` and `EVIDENCE.md`. Keep these three records with ordinary project commits as the work progresses. Retain relevant evidence and owner-authored work. Remove task-owned temporary clones, dependencies, builds, profiles, disposable logs, patches and experiments once their purpose is served. Keep the managed project worktree. If cleanup might remove owner work or if process ownership cannot be established, escalate with the exact paths or resources.

## Delegation, review and checkpoints

1. Verify Git top-level, branch, HEAD and current changes against `PROGRESS.md`. Define the authorized hop, candidate boundary and completion evidence. Hold a single implementation writer at a time. For each assignment provide the absolute worktree, specification, scope, write authority, expected evidence and stop conditions. Agents run all project operations with that explicit working directory.
2. Delegate implementation using the role recorded in `EVIDENCE.md`. Wait for the final result and inspect the actual candidate and its report. Use an independent read-only reviewer who sees the actual diff or commit and relevant results. Start with routine review and use specialist review for substantive architectural or correctness questions.
3. Require concrete findings tied to the approved contract, preferably with source or reproduced evidence. Apply bounded repairs. Re-review the affected scope independently. Use at most three repair cycles per hop and escalate if the same substantive defect persists through two attempts. Avoid asking for a full repeat review of a tiny correction. Record when review found no repairs necessary.
4. Complete focused verification. Delegate explicit staging and a normal local checkpoint commit to the Git operator. Avoid redundant checks that repeat the hook. Inspect a failing hook and its evidence before deciding on a single justified retry. Keep README and unrelated work outside staging. Account for all task files including agent-authored records. Verify the commit, staged/unstaged status and repository hygiene. Record outcomes in the project records and preserve a clear development checkpoint versus certification distinction. Use Git history for the identity of the commit that contains its own record.
5. Advance only to an owner-authorized hop. At the pilot finish, stop with Hop 1 complete and evidence recorded.

Escalate on unresolved consequential architecture/product decisions, unworkable Option C, loss of a required capability or permission, incompatible independent review findings, exhausted repair limits, threatened owner work, any weakening of criteria or meaningful evidence, resource/usage limits, or inability to establish safe resumption. State the problem, observed evidence, options, recommended resolution and exact resumption point. Preserve completed work. Routine determinate choices can proceed inside the authorized scope.
