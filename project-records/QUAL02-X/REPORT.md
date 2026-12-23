# QUAL02-X | Does HSON need Echo?

**Keep one client participation boundary for now. Describe Endpoint Echo as the finite use of that boundary. Reserve the question of a public Echo facade for LH.** Preserve every current API and qualification witness through QUAL02.

HSON needs a client that can act before it has a map. It also needs a way to decide whether a particular Session, feed and receiving map still belong together when a delivery or command completes. Those are separate capabilities. Neither requires another authority over application state.

| Question | Finding |
| --- | --- |
| Does Endpoint Echo earn separate architectural status? | **No.** Finite participation earns a distinct capability contract and an independently usable, measurable link. Endpoint Echo is the configuration that uses only that contract. No additional subsystem is justified. |
| Does Echo itself earn a boundary? | **Yes, for coordinated hosted participation.** Its distinctive job is to establish, fence and retire the relationship between an attachment and the state allowed to advance under it. The need is strongest for a public multi-Library client with governed commands. |
| Does HSON need an independent public Echo system for every receiver? | **No.** Applications served automatically can remain unaware of it. A purely local LiveMap has no use for it. Compatibility and safe composition support its present public shape. Other owners already handle data, rendering and execution. |

[Consumer and responsibility census](RESPONSIBILITIES.md) · [Smallest architecture without independent Echo](COUNTERFACTUAL.md) · [Economy, migration, tests and QUAL02 handoff](CONSEQUENCES.md)

## Three observations that decide the question

1. **A client can have rights to a receipt while graph access is unresolved.** In `tests/locus-hosted-multi-library-action-pipeline.test.mts:417–484`, reattachment succeeded while graph policy was held. Session capture was unavailable. Status succeeded and retry returned a cached acknowledgement with one total execution. A Document Action waited and was then forbidden. No recovery plan was required. This is a stronger reason for the finite capability than bundle size or export frequency.
2. **The state being coordinated has different owners.** In `tests/echo-init.test.mts:189–250,840–889` two clients with equal initial material could not exchange Session provenance. Independent values 12 and 20 survived recovery. Invisible progress advanced the authority cursor without a composed commit. A local edit advanced the composed revision without authority progress. In `tests/locus-hosted-cut-6e.test.mts:347–469`, two missed visible writes became one local reconciliation. Withheld continuity retired a subject even when its Library survived. Copying values and comparing revisions cannot reproduce these decisions.
3. **There is already a working division of responsibilities.** Automatic closed hosting calls the same private endpoint implementation as the rich participant, then uses a different recovery path and a closed LiveMap receiver. See `src/api/continuation/closed/browser-hosted.js:9–13,396–429,621–635` and `src/api/livemap/closed/canonical-receiver.js:105–146`. This is evidence against a universal public Echo object. The endpoint core and independent receiver checks that remain are evidence against reducing hosted participation to notification forwarding.

The first two observations were replayed here in six focused Node files. A separate local Data probe verified observation and disposal without a DOM. No browser or extended qualification is claimed. The third is a source trace supported by retained ARCH/ECO evidence. The strongest application example is pinned TOWL, which acquires a Session before obtaining a projected game view. Deck and Canon instead ask LiveHost to serve a Document. The [census](RESPONSIBILITIES.md#applications-first) separates pinned application, historical experiment and qualification evidence. No census of external installations is claimed.

## How the responsibility grew

The owner's original receiver concept is a useful starting point. The earliest implementation evidence already contains more than a passive listener. These are Git objects on the baseline ancestry, inspectable with `git show <commit>:<path>`.

| Change | Architectural significance |
| --- | --- |
| `8b0b35ee:src/api/locus/locus.client.ts` and `3221036b^` at the same path, especially lines 925, 1048–1093 and 1106–1167 in the latter | Recovery, requests, Sessions and status existed on the client side before the Echo name. Removing that name would not remove their original cause. |
| `3221036b` moved the Locus client into Echo. `3aec2283:docs/echo/api-echo.md:3–28` describes the initial contract. | Exact complete replica, exclusive management, separate local map and serialized Reflect/Document Actions through completion. Even the first documented Echo had ordering work beyond receipt. |
| `3304f541`, `f4d9125c`, `392dba17`, `6b6b47cc` | Common endpoint extracted, replica capabilities separated, one public capability model and deferred replica implementation. Endpoint-only use emerged as a smaller composition. |
| `c9b1382f`, `19ed5440`, `e8bc6a81`, `2541fbc0`, `718b73c0` | Runtime-local identity, composed local and projected Libraries, per-Session visibility, authorized recovery and separate sync. An exact global copy ceased to describe the client. |
| `dd532f88`, `793b5ecc`, `17d330dd`, `5324f015`, `83a1b9b0`, `02db018f` | Semantic adapters and HTTP, governed access and namespacing, scoped replay and reconciliation. More implementation became visible under the name. Transport, state and authorization still have different owners. |
| `03bcb9f7`, `d4df88d6`, `d7c4c5fd`, `21d5f9d9`, `a889e74a` | Named finite import documented. Scout retired into browser mount ownership. Ordinary and closed delivery narrowed what they construct. Browser startup had a natural existing owner. A headless client can outlive or entirely lack any browser mount. |
| `5833f8b7`, `54e5c994`, `9a4fc12d` and `360af503` | Recovery must distinguish continuity, authority loss and local execution rights. Parser reachability also affects the endpoint ceiling. Neither makes Echo the owner of execution or language admission. |

## Endpoint Echo examined separately

`src/api/echo/echo.ts:29–79` has two overloads. The finite one returns immediately. It takes operations and attachment observation, supports Session control, exact Actions, retry and status, and has no map, graph subscription, `sync`, selectors or composed commits. HTTP may still maintain an attachment observation stream. It is not a stateless fetch helper.

The replica adds synchronization, admitted current state, a separate credential, exclusive management and readiness. New commands require caught-up state. Existing-request recovery can remain available while synchronization is down. `src/api/echo/echo.client.ts:39–154` and `echo.lazy.ts:125–155` share the same endpoint. The closed mount supplies its own readiness predicate directly. Thus a distinct **capability**, a useful **composition and packaging profile**, and a small **implementation specialization** are all real. A second public architectural owner is unnecessary. Today's single conditional `Echo` type already reflects that result.

## Headless LiveMap

A proprietary renderer can observe and mutate local LiveMap Data without Echo or LiveTree. Hosting adds a need for qualified receipt and perhaps commands and recovery. The same client coordination is useful when those capabilities must stay coupled. WebGL adds no independent requirement for Echo. See the [headless comparison](COUNTERFACTUAL.md#headless-browser-livemap).

## Disposition

| Option | Judgment |
| --- | --- |
| A · Retain Echo as proportionate | Retain its coordinating role. The evidence does not establish that every historical layer or standalone public concept is proportionate. |
| B · Cease treating Endpoint Echo as distinct | **Adopt conceptually.** Explain the finite capability within one client contract. Preserve independent startup, typed absence of graph operations, fallback-free use and the size gate. |
| C · Reduce Echo to internal receipt | Suitable for fixed hosted mounts. Insufficient for map-free Actions and explicit clients unless Session work and binding guarantees move elsewhere. |
| D · Consolidate with existing owners | Prefer selective consolidation of duplicated bookkeeping after proof. Locus owns decisions, LiveMap owns material, the mount owns realization. Moving all client responsibility into any one of them produces an awkward dependency or recreates the current client. |
| E · Reconsider public role during LH | **Yes.** Decide whether a client Session plus governed subscription can offer equal safety and a simpler user contract. Require a demonstrated reduction in responsibilities or user burden before breaking compatibility. |

**Strongest case against retention.** TOWL already coordinates room lifetime and calls the transport for capture. Hosted mounts already own browser lifetimes. LiveMap already qualifies installation and observes state. Even the main client protocol is Locus-specific. Assign finite state to the client side of Session and feed validity to its subscription, and a separate Echo may be mostly an elaborate forwarding facade. The public architecture could indeed shrink.

The limiting case is an application with no hosted mount that must recover local and projected Libraries together, serialize edits through progress and reject a stale completion after reattachment. Today one participant prevents mixing the wrong map, grant and Session. The [counterfactual](COUNTERFACTUAL.md) can preserve that safety only by retaining an indivisible binding and moving its failure and cleanup obligations. No evidence here shows that exposing the pieces would make that application simpler. This is a reason to retain the boundary now, with a real option to remove the facade later.

## Owner action and scope

- **QUAL02 can proceed independently.** Preserve the maintained lifetime, move and native peer failures, the separate LiveHost Session termination terminal and ARCH02 current-cut controls. Do not weaken them or infer Echo culpability from the delivery route. The endpoint has only **22 more gzip bytes** of permissible growth. See [repair implications](CONSEQUENCES.md#implications-for-qual02).
- **Safe maintenance direction** is to explain the two capabilities together, keep graph-free settlement independently tested and distinguish private fixture entry points from user contracts. Any implementation cleanup, change in authority, supported profile, export or qualification requires separate authorization. No retirement or LH design is commissioned by these findings.

Verified local `refs/heads/main` at `963edef0a6ed0a5c7bff793a6cbd630b63feb314`, tree `1e655d82bb08450bf1cad6d556b1b6df405fbb3c`. Foreground started clean, including untracked files, at `6826409d63378f19f94140dfb94a8927da34f86a` on `owner/foreground-checkpoint-2026-12-22`. Investigation used a separate clean worktree on `codex/qual02-x-records` based directly on verified main. No QUAL02-A candidate evidence, foreground build output or implementation change was used. Only these four assignment records are retained.
