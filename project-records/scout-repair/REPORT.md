# Scout repair return report

## Project identity

- Baseline `2f53ef14faa91be2ac092b1f58739aacd653f13d` on main. The final local candidate is the commit containing this report, on `codex/scout-repair`.
- Managed worktree `/Users/philliphanson/.codex/worktrees/hson-scout-repair/hson-live`.
- Main integration and remote publication are outside Stages 0–5. Keep the Scout worktree for the owner’s integration decision.

## Acceptance

| Requirement | Disposition and evidence |
| --- | --- |
| Automatic Action activation | Satisfied. In Chrome the baseline adopted and synchronized but trusted native input sent zero requests. Explicit continuation of the same authorized Event worked. The Scout candidate published the governed update automatically with no application activation switch. |
| Library-owned bootstrap | Satisfied. Standard delivery renders the hidden bootstrap from the same authorized capture. The Parts-free SSR fixture and Deck passed. The custom overload and advanced provider still passed their existing controls. |
| Useful diagnostics | Satisfied. Bootstrap, continuation, activation, extraction, resolution, authorization, admission, execution and uncertain transport were exercised. One fixed-text report per exercised failure, no unhandled rejection, quiet success and quiet denied descriptor projection. |
| Confidentiality and authority | Satisfied. Decoded ignition contained no descriptor system member for unrequested or denied projection. A separately denied remote request reached Locus and could not execute. In-browser diagnostics omit captured values and exception details. A remote application-handler exception is redacted in the finite response, status and cached retry, while local triggers retain their detail. |
| Runtime correctness | Satisfied. Published browser pair passed exact adoption, CSS and identity, duplicate owners, unsuccessful startup rollback, cancellation, expiry/revocation, persisted lifecycle recovery, one dispatch after reconnect and no dispatch after disposal. Explicit continuation and both HTTP and WebSocket advanced paths passed. |
| Deck Event to server mutation to browser | Satisfied in the isolated snapshot of the owner’s actual Deck sources. One trusted text input produced one executed FORM_INPUT acknowledgment, governed Document text publication, the visible result and fresh SSR with the result. Native input identity and checkbox behavior survived. |
| Controlled scope | Satisfied. Included the overload, activation and diagnostics at their existing owners. No dependencies or build redesign. The editor ticket and broader terminology and architecture remain separate. |
| Worktree isolation | Satisfied. Library source, dependencies, browser tests and package outputs ran in the managed worktree or disposable downstream environment. Main and the validation checkout were inspected read-only. The Deck owner’s working files and package link were not edited. |
| Independent review | Satisfied. Four independent reviewer assignments covered Stages 0–5. The cumulative source review and interaction ownership suite passed without blocking findings. See PROGRESS.md. |
| Verification | The Scout browser, source Action and SSR/lease regressions, Worker entrypoint and pinned Deck browser checks passed. The final checkpoint uses the normal staged gate and the committed full gate has its own immutable-candidate report when run. See the Git common directory’s validation-reports and match the final tree/commit. |
| Integration readiness | Candidate commit, inventory, downstream patch, measurements and known integration overlaps are recorded here. The owner decides the integration order after checking current main and validation. |

## Repair and responsibilities removed

Standard automatic Scout passes the existing activation option internally. The receiving projection remains authoritative for descriptor admission, and Locus still owns Action validation, authorization and execution. The listener controller observes the same store, including an empty authorized view, so activation need not depend on a capture-time grant. Existing startup, rollback and disposal continue to own their work.

The standard delivery overload uses the pre-existing origin-relative endpoint and module paths. The library emits the exact Scout element and loader already expected by the browser. The original custom overload retains governed Part, identity, CSS, payload and envelope validation. The two published JavaScript assets still deploy together. Static rendering remains independently available.

Default failure visibility is implemented at the existing Scout startup settlement and hosted listener failure observer. An explicit failure callback retains responsibility for its own presentation. The hosted diagnostic path only emits the Action name from the admitted descriptor and fixed text. The remote application execution outcome is redacted inside Locus before request deduplication retains it.

## Deck result and package identity

See DECK.md for the test protocol, exact packages, the verified patch and remaining application responsibilities. The baseline Deck route already requested and granted descriptors and allowed FORM_INPUT. It attached correctly and native text input sent zero Actions. Once the library-owned bootstrap was enabled the unchanged handler executed, separately confirming it had performed diagnostics only. The demonstration patch adds a governed mutation of an output element and publishes input length rather than storing the entered text.

Production delta is 136 added and 36 removed lines across eight modules. Public API change is one additive `deliver_scout(session, now, paths)` overload. No export or supported explicit option was removed. Default browser diagnostics and fixed remote application exception text are intended observable behavior changes. The Scout pair grows from 1,496,670 to 1,499,081 raw minified bytes. The bootstrap grows 561 bytes and its companion grows 1,850 bytes. The verified build still has two bootstrap static inputs and one native relative deferred import. No generated asset is checked in.

## Terminology migration

| Surface | Current usage | Proposed disposition after validation integration |
| --- | --- | --- |
| Application and public APIs | `hson:event`, `host:` and `local:`, Locus `actions`, root `add_interaction`, `replace_interaction`, `remove_interaction`, `enable_interactions`, `activate_interactions` and `Interaction*` types | Keep executable definitions as **Actions**. Refer to realized descriptors as **Event bindings**. Rename, internalize or retire the low-level descriptor operations together according to whether P07 establishes a real application use. |
| Continuation | `interactions` on local and hosted options, plus `registerActions` and `onFailure` | Retain the name **Actions** for executable registration. Name any explicitly configurable binding concern **Event bindings**, or remove the switch if the eventual delivery contract always derives activation. |
| Portable projection | `LocusProjectionSystemFeature`, `systemFeatures: ["interactions"]`, snapshot `system.interactions`, descriptor targets and argument plans, `interactionAdds` | Use **Event bindings** for the authorized projected capability and payload. Treat the key changes as a coordinated versioned protocol change with compatible persisted/portable decoding as required by that contract. |
| Storage | `@hson/canonical-interactions`, `interaction-storage.ts`, LiveMap ownership and projected installation | Change internal symbols with the portable contract migration and preserve durable reader behavior. Keep arguments, target and trigger separate from the handler definition. |
| Documentation and tests | `docs/canonical-interactions.md`, continuation docs, canonical-interactions browser/worker fixtures, scoped activation and hosted continuation suites | Migrate after test discovery settles and verify discovery and protocol fixtures against the same version. |

No aliases or naming changes were added. The editor ticket for genuine Part Event collection template literals is deferred.

## Concurrent validation and integration

Scout behavioral changes are in `tests/browser/scout-hosted-actions.mjs`, `scripts/run-scout-auto-browser.mjs`, `tests/scout-delivery.cases.mts`, and `tests/entrypoints/worker/ssr-worker.ts`. The existing Scout browser command still reaches the same runner. `scripts/validation-config.mjs` updates the current runner’s reviewed source pin and records the statically imported behavior helper. There are no package, lockfile, builder, compiler or generated-artifact edits.

At the overlap check the validation worktree was at `3cd69fd37b47820bbfdfe78b984166fc09d95c10`. It already renamed the entrypoint suite and changed the certification/discovery system. It had active edits in both Scout browser runners, the hosted continuation runner/entry, package scripts, validation configuration and inventory. Preserve the behavioral helper and its actual runtime invocation when reconciling those changes. If native discovery removes the pin, retain the observed browser journey within the replacement Scout command. Confirm that the validation branch’s packed Scout entrypoint and Worker delivery compile against the new overload.

Before integrating, recheck main and both working states. If Scout integrates first, the validation branch should incorporate the exact Scout commit and verify renamed/rediscovered suites. If validation integrates first, reconcile the Scout runner against the new discovery and certification contract. Verify the combined commit and the actual packaged assets after the owner chooses the order.

## Architectural observations and roadmap

- Demonstrated in current code: Deck still assembles a projected session, chooses a capture, binds HTTP Echo routes and serves a matched module pair. The Scout Part was redundant because the server already required a single exact hidden envelope with an opaque payload.
- Demonstrated: continuation and Echo need shared control of catch-up, root ownership, native adoption and disposal. The request path can commit and publish after the finite response is lost. A replacement transport or host composition must preserve that distinction and request settlement.
- **P07** can move application Action definitions toward LiveHost while preserving the Locus read–execute–commit turn. Retire the interaction nomenclature as part of that design.
- **P08** still owns fresh-cut reconnect. Existing suspension/reattachment passed. Keep one binding lifetime and preserve unknown-outcome semantics when defining the fresh path.
- **P10** remains the place to consolidate graph and correspondence proof owners. The audit identified repeated installation checks. This project exercised the existing ones and did not establish that they can be removed.
- **P11** should continue to distinguish authorized delivery from descriptor projection and remote invocation. The present library bootstrap proves that delivery machinery can be owned separately from policy.
- **Final LiveHost composition** can take ownership of default asset routing and other infrastructure after its application delivery contract is settled. This is a recommendation from the remaining Deck steps.

## Orchestration and remaining work

Native managed worktree attachment and independent subagents supplied the different review roles. Goal status was available to query. The stage ledger, focused browser tests and normal Git gates were sufficient to drive this bounded project. The owner did not need to coordinate transitions. Sandbox escalation was scoped to the managed worktree, Git metadata and browser loopback. The process is suitable for later bounded projects when their integration boundaries are recorded and reviewers receive the exact candidate identity.

The owner’s Deck patch is ready for application after library integration. Deck’s typecheck still reports the same existing Schema mode and slide-array errors under both packages. Its Vite SSR build and full Chrome journey passed. Contextual editor support, broad terminology migration and the later architecture items remain deferred. No files in the human-owned README needed updates.
