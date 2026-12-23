# QUAL02-X | Economy, migration and qualification

[Recommendation](REPORT.md) · [Census](RESPONSIBILITIES.md) · [Counterfactual](COUNTERFACTUAL.md)

## What the byte figures measure

Final LANG figures come from `project-records/LANG-F/REPORT.md:54–60`, `LANG-F/QUALIFICATION.md:120` and `LANG-F1/REPORT.md:31–34`. The LANG-F1 production probe at `ab58916a` and `963edef0` have no diff in `src`, `scripts`, `package.json` or the root lockfile. Only the endpoint graph was freshly measured here.

| Link | Gzip bytes | Interpretation |
| --- | ---: | --- |
| Named finite Echo | 89,977 | Default gzip. Strictly below 90,000. Gap 23, maximum permissible growth **22**. Initial static closure with a supplied semantic transport. |
| Strict Locus | 362,132 | Default gzip. Strictly below 368,640. Gap 6,508, maximum growth **6,507**. Separate authority link. |
| Stock closed receiver | 102,929 | Gzip level 9. Delivered hosted program with selected receiving, Session, Action, native and Event support. |
| Ordinary / public hosted | 259,531 / 367,480 | Gzip level 9. Different feature sets. Neither delta isolates the cost of an Echo. |

### One narrow attribution check

Built in isolation, then reproduced the exact `livemap-echo-public.mjs` input and `browser_graph` settings in `tests/production-dependency-boundary.editor-dist.test.mts:119–190,216–261`. Node 22.20.0, esbuild 0.28.2, browser ES2022, minified split ESM. Walk from the entry through nonexternal static imports in order, concatenate each output with its newline, gzip once at default settings. Four initial outputs, 89 positive-contribution inputs, **303,355 raw / 89,977 gzip**. Sum esbuild `bytesInOutput` by input over those same outputs for the following **raw** observations.

| Initial contribution | Raw bytes |
| --- | ---: |
| All 12 `dist/api/echo/` inputs | 37,322 |
| Of those, `echo.endpoint.js` | 10,841 |
| Of those, HTTP internal and WebSocket modules together | 17,058 |
| Of those, `echo.client.js`, `echo.js` and `echo.facade.js` together | 3,314 |
| Transform parser `hson-scanner.js` alone | 105,721 |
| Five `api/livemap` utility modules | 14,899 |
| Two `api/locus` error and format modules | 398 |
| `api/livetree` | 0 |

The endpoint test provides a stub transport, yet both adapter implementations contribute through the frozen namespace in `src/api/echo/echo.facade.ts`. The deferred replica is absent from this initial closure. Echo-directory bytes account for about **12.3% of raw output**, including the core and adapters other profiles depend on. Shared admission, scanner and other dependencies matter more than the name. Some modules outside the directory may be reachable only through Echo in this link. Source attribution is neither marginal savings nor a gzip decomposition. Renaming paths could even mislead name-based exclusions.

**No defensible net gzip saving from retirement is established.** Removing just the public finite overload leaves the core needed for replicas and closed delivery. Deleting the whole entry invalidates its measurement. Splitting unused adapters could avoid some of the 17,058 raw bytes on a custom-transport link, subject to module structure, shared code and API compatibility. There is no corresponding estimate for stock delivery. Replacing the shared parser with a second reader to hit a ceiling would add a correctness obligation. Never subtract unlike links or add their savings.

## Which complexity could actually disappear?

`git ls-files src/api/echo | xargs wc -l` gives 30 files and 5,479 newline characters including declarations, comments and closed recovery. Of these, 1,254 lines are aggregate replica logic, 656 endpoint, 447 lazy shell, 439 HTTP internals, 361 WebSocket and 303 governed view. These counts include shared and required code. The public finite-specific connection wrapper is only `src/api/echo/echo.client.ts:131–143`. The protocol underneath it remains essential.

| Candidate | Why it merits scrutiny | Price of removal |
| --- | --- | --- |
| A separate architectural heading for Endpoint Echo | One overload, one shared implementation, no independent class or package. | Explain finite participation and its independent guarantees explicitly. No runtime saving expected. |
| Private sequence callback and sessionless mode | Whole-word `onSequence` appears only at `echo.endpoint.ts:89,287` in source and tests. Both production constructors pass `sessionRequired: true` at `echo.client.ts:52` and `src/api/continuation/closed/browser-hosted.js:627`. No current repository caller supplies false. | Check out-of-tree callers of private interfaces and retain readiness and terminal tests. Old Lab experiments used another interface. Small possible simplification. |
| Self-connecting internal aggregate, deferred creation from no map, alternative injection points | `echo.aggregate-replica.ts:144–166,869–881,959–970,1024–1046,1192–1195`. Registry and ordinary production callers supply a connection and installed receiver. Private fixtures also construct a client without either. | Best bounded deletion candidate. First prove the reachability boundary and move each unique bootstrap, empty projection, grant transition, reconnect, retirement and error witness. Some branches also handle real withdrawal and topology changes. No wholesale deletion inferred. |
| Private test access | `src/internal/governor-maps.ts:5–19` registers a reverse lookup read by fixtures. `echo.aggregate-replica.lifecycle.ts:46–51` wraps the general lifecycle for direct exercises. `echo.lazy.ts:409` exposes `rawSession` to `tests/helpers/replica-driver.mts:24`. | Reduce test-only production conveniences where the same assertions are possible through supported behavior or existing test helpers. Do not expose the raw managed map to compensate. |
| Layered readiness, failure and cursor state | Compare `echo.lazy.ts:166–326`, `echo.registry.ts:137–203`, `echo.aggregate-replica.lifecycle.ts:136–203` and `echo.aggregate-replica.ts:175–248`. | A single derivable diagnostic may replace a mirror. Keep loading failure before strategy creation, reconnect in flight, accepted map position, reentrant readiness and terminal loss distinguishable. Merging all four state machines loses decisions. |
| Broad facade and governed delegation | Local access forwards substantial LiveMap behavior. The governed Document queue and source restrictions protect real distinctions. | Removing promises, selectors or the queue is a public contract change. Moving the same guards to LiveMap alone is relocation. |

The precedent is concrete. `project-records/ARCH01-AB/assertion-disposition.md:3–21` transfers observations and retires private selection details. `project-records/ECO06/REPORT.md:5–9` records removal of those paths and older closed execution routes. `ECO06/MEASUREMENTS.md:15–23,35` gives 965 net source lines removed in a narrower interval, 102,715 gzip-9 for then-stock versus 96,822 for an approved empty-extraction envelope, and 169 → 7 refused POSTs in a matched outage. The restoration comparison had different lease outcomes. Same-Session peer retention was a separate witness. None of these is an Echo deletion experiment.

## Contract and migration cost

- **Public compatibility is high cost.** Preserve `/livemap` named and composed bindings, root facades, `/echo` types and errors, synchronous versus asynchronous overloads, transport implementer contracts, Session error identity, retry handles, read-only sync diagnostics and absence of retired constructors. `src/types/governor.types.ts` and `library-selectors.types.ts` encode source-specific handles. `src/index.ts:42–46,154–175`, `src/api/echo/index.ts` and `src/api/continuation/continuation.types.ts` bind root and continuation consumers. A replacement that returns a raw map broadens authority even if reads are identical.
- **Application migration varies.** No direct source change is indicated for automatic Deck/Canon delivery if hosted behavior stays compatible. TOWL would need two acquisition paths, room and credential handling, watcher disposal, uncertain requests and teardown replayed against an intentionally selected package. Keep its pin. Historical Lab/deployment clients are migration examples, not a reason to resurrect old factories. Unknown external callers remain a compatibility risk.
- **Private migration is moderate to high.** A source move changes lazy chunks, path-based ownership checks, browser build assertions and packed declaration reachability. Preserve browser/Worker independence, specialist error exports, the plain map's absence of hosted peers, authority exclusion of client runtime, and closed omission of editable and unselected executable paths. See `tests/public-entrypoint-surface.packed.test.mts:405–440,530–580`, `tests/production-dependency-boundary.editor-dist.test.mts:103–115,216–271` and `scripts/hosted-bootstrap-build.mjs:337`. Shared closed ignition encoding is a specific exception in the packed check.
- **Any authorized change needs equivalent witnesses.** Retain the [qualification groups](RESPONSIBILITIES.md#qualification-consumers), including negative type checks, actual HTTP/WebSocket and browser recovery, finite independent qualification, malformed/stale/reentrant delivery, source-qualified writes, local custody, CSS and identity, native readiness, Session termination and shipment budgets. Reassign assertions individually before retiring a private fixture. A compatibility wrapper is a migration cost while both paths exist.

## Focused checks performed here

Clean linked worktree at `963edef0`, local copy of root dependencies, isolated `TMPDIR`. First attempts at the first four files below stopped before tests with `ERR_MODULE_NOT_FOUND` for `dist/api/transform/parsers/html-source.headless.js`. Built with `npm run build` in that worktree, then ran each listed file with `node --import=tsx tests/<file>`. Each final process exited zero with its own positive terminal.

| File | Final reported results | Deciding observation |
| --- | ---: | --- |
| `echo-endpoint-core.test.mts` | 11 | Map-free operations, identity, fencing, uncertainty and one transport owner |
| `echo-authority-progress.test.mts` | 13 | Contiguity, projection mismatch, covering progress, reentrant acceptance |
| `echo-init.test.mts` | 1 umbrella | Different Sessions with identical material, evolving local values, reconnect and clocks |
| `locus-hosted-cut-6e.test.mts` | 2 | Current cuts, continuity withheld and change-back cases |
| `locus-hosted-multi-library-action-pipeline.test.mts` | 17 | Held graph policy, cached retry, one execution and denied Document write |
| `echo-transport-capabilities.test.mts` | 16 | Independent capabilities, cancellation, physical and logical loss |

A separate built `hson-live/livemap/data` Node probe created `state.x = 0`, registered `at(["x"]).watch` and `commits.observe`, set 1, disposed both subscriptions and set 2. The first probe incorrectly expected only changes from `watch`. The contract at `docs/livemap/handle-proxy.md:74–104` requires an immediate sample. Repeating with that assertion passed with watched values `[0,1]`, commit revisions `[1]`, final value and revision 2, and no global document. This tests local state only.

No production edit, comprehensive optimization, ordinary or extended gate, certification, installed package, browser or native qualification was performed here. All build and scratch material is disposable.

## Implications for QUAL02

1. Keep the three inherited occurrence failures with maintained execution and realization. Preserve `tests/livemap-maintained-deck.test.mts:798` (lost lifetime), `tests/livemap-complete-iterator.test.mts:774` (missing move) and `tests/browser/livemap-occurrence-data.entry.mjs:153` (iterated native continuity). Check logical origin, emitted operation and physical peers separately. Compare local and hosted behavior before attributing any divergence to receipt. See `project-records/LANG-F/QUALIFICATION.md:63–71` and `LANG-F1/REPORT.md:30–40`.
2. Keep `eco06.session-termination` open. `tests/browser/closed-editable-custody.mjs:116–124` first observes withdrawal and zero peers, then separately waits for zero retained Sessions. Trace the `attached && readySince !== undefined` goodbye condition, asynchronous settlement, teardown and issuer Session count at `src/api/continuation/closed/browser-hosted.js:185–218,626–634`. The cause remains unestablished. See `project-records/ECO06/QUALIFICATION.md:10,20` and `project-records/qualification/ledger.json:7165–7181`.
3. Preserve the current-cut comparison and withheld-continuity negative. This focused pass does not decide missed-publication policy or close the separate broad-source or extended aggregate gates. Compare the earlier and later evidence in `project-records/qualification/ledger.json:3789–3795,5997–6024,6166–6192`. The scoped representation and reconciliation timing entries have their own recorded positives at lines 5974–5995 and 6093–6114.
4. Check the exact named endpoint graph for changes to shared readers, Data admission, Events or transport. Keep the current exclusions and strict ceiling. Avoid combining an urgent repair with Echo renaming, profile migration or qualification deletion. No outcome of concurrent QUAL02 work is assumed.
